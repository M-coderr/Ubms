'use strict';
// Monthly payroll engine.
//
// Every day of the month is classified for every person from their punches
// (or HR corrections), then pay is worked out with the company rules:
//   - monthly salary ÷ days in month; Sundays (weekly off) and holidays paid
//   - late arrival and early leaving: exact minutes cut at the hourly rate
//   - overtime: counted after 30 min extra, in 30-min steps, 1× hourly rate,
//     paid only when a supervisor approves it
//   - forgotten OUT punch: HR must fix the day before the month can be approved
//   - salary advance cut in full; loan EMI cut but never more than 50% of pay
// A month is then approved (locked) and marked paid; payments go to accounts.

const crypto = require('node:crypto');
const db = require('./db');
const { getSetting, round2 } = require('./workflow');
const { httpError } = require('./auth');

const pad = (n) => String(n).padStart(2, '0');
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shiftMonth = (m, k) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + k, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const DAY_KINDS = ['present', 'half', 'absent', 'off', 'holiday', 'paid_leave', 'unpaid_leave', 'missed_out', 'in_progress', 'future', 'not_employed'];

// "09:05 AM", "9:05", "21:30" → minutes after midnight
function toMinutes(str) {
  const m = String(str || '').trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return null;
  let h = Number(m[1]);
  const ap = m[3] ? m[3].toUpperCase() : null;
  if (ap === 'PM' && h < 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  if (h > 23 || Number(m[2]) > 59) return null;
  return h * 60 + Number(m[2]);
}
function toClock(min) {
  let h = Math.floor(min / 60) % 24; const m = min % 60;
  const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return `${pad(h)}:${pad(m)} ${ap}`;
}

function rules() {
  return getSetting('payroll_rules');
}
function holidays() {
  return (getSetting('holidays').list || []);
}

function monthInfo(month) {
  if (!/^\d{4}-\d{2}$/.test(String(month))) throw httpError(400, 'month must be YYYY-MM');
  const [y, m] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  return { y, m, days, from: `${month}-01`, to: `${month}-${pad(days)}` };
}

// ---------------------------------------------------------------------------
// Staff profile (wages + shift)
// ---------------------------------------------------------------------------
function profile(staffId) {
  const member = db.get('users.team', staffId) || {};
  const pay = db.get('payroll.staffSummary', staffId) || {};
  const shifts = db.list('payroll.shifts');
  const shift = shifts.find(s => s.shiftId === (pay.shiftId || member.shiftId)) || shifts[0] || {};
  const r = rules();
  const monthlySalary = Number(pay.monthlySalary) || 0;
  const dailyWage = Number(pay.dailyWage) || Number(shift.dailyWage) || 0;
  const wageType = pay.wageType
    || (shift.shiftType === 'Daily Basis' ? 'Daily Basis'
      : monthlySalary > 0 ? 'Monthly Basis' : dailyWage > 0 ? 'Daily Basis' : 'Piece-Rate Basis');
  const start = toMinutes(shift.startTime);
  const end = toMinutes(shift.endTime);
  return {
    staffId, name: member.name || pay.name || staffId,
    role: pay.role || member.roleLabel || '', department: pay.department || member.department || '',
    active: member.status !== 'Inactive',
    joinDate: pay.joinDate || member.joinDate || null, leaveDate: pay.leaveDate || member.leaveDate || null,
    wageType, monthlySalary, dailyWage,
    history: salaryHistory(staffId),
    shift: {
      id: shift.shiftId || null, name: shift.name || 'Default',
      start: start === null ? 9 * 60 : start, end: end === null ? 18 * 60 : end,
      standardHours: Number(shift.standardHours) || Number(r.standardHours) || 8,
      breakMinutes: Number(shift.breakMinutes) || 0,
      graceMinutes: shift.gracePeriodMinutes !== undefined ? Number(shift.gracePeriodMinutes) : Number(r.defaultGraceMinutes) || 10,
      halfDayMinHours: Number(shift.halfDayMinHours) || Number(r.halfDayMinHours) || 4.5,
      weeklyOff: Array.isArray(shift.weeklyOff) ? shift.weeklyOff.map(Number) : (r.weeklyOffDays || [0]).map(Number),
    },
  };
}

// Salary history: [{ from: 'YYYY-MM-DD', wageType, monthlySalary, dailyWage, ratePerTag }]
// The entry in force on a day decides that day's pay. Without history the
// current salary applies to every day.
function salaryHistory(staffId) {
  const pay = db.get('payroll.staffSummary', staffId) || {};
  const list = Array.isArray(pay.salaryHistory) && pay.salaryHistory.length ? [...pay.salaryHistory] : null;
  if (list) return list.sort((x, y) => x.from.localeCompare(y.from));
  const shifts = db.list('payroll.shifts');
  const shift = shifts.find(sh => sh.shiftId === pay.shiftId) || shifts[0] || {};
  const monthlySalary = Number(pay.monthlySalary) || 0;
  const dailyWage = Number(pay.dailyWage) || Number(shift.dailyWage) || 0;
  const wageType = pay.wageType || (shift.shiftType === 'Daily Basis' ? 'Daily Basis' : monthlySalary > 0 ? 'Monthly Basis' : dailyWage > 0 ? 'Daily Basis' : 'Piece-Rate Basis');
  return [{ from: '0000-01-01', wageType, monthlySalary, dailyWage, ratePerTag: Number(pay.ratePerTag) || 0 }];
}

function wageOn(history, date) {
  let cur = history[0];
  for (const h of history) if (h.from <= date) cur = h;
  return cur;
}

function basisDays(month) {
  const r = rules();
  return r.salaryBasis === 'fixed26' ? 26 : r.salaryBasis === 'fixed30' ? 30 : monthInfo(month).days;
}

function dayRate(entry, month) {
  if (entry.wageType === 'Daily Basis') return Number(entry.dailyWage) || 0;
  if (entry.wageType === 'Monthly Basis') return (Number(entry.monthlySalary) || 0) / basisDays(month);
  return 0;
}

// kept for callers that want "the" rate of a month (uses the rate on the 1st)
function perDayRate(p, month) {
  return dayRate(wageOn(p.history || salaryHistory(p.staffId), `${month}-01`), month);
}

// Cost of one hour of this person's time (used by production costing too).
function hourlyRate(staffId, date = new Date()) {
  const p = profile(staffId);
  const d = localDate(date);
  return round2(dayRate(wageOn(p.history, d), d.slice(0, 7)) / p.shift.standardHours);
}

// ---------------------------------------------------------------------------
// One day for one person
// ---------------------------------------------------------------------------
function legacyStatusToKind(status) {
  const s = String(status || '').toLowerCase();
  if (!s) return null;
  if (s.includes('unpaid')) return 'unpaid_leave';
  if (s.includes('leave')) return 'paid_leave';
  if (s.includes('absent')) return 'absent';
  if (s.includes('off')) return 'off';
  if (s.includes('holiday')) return 'holiday';
  return null;
}

function evaluateDay(p, date, row, today) {
  const r = rules();
  const weekday = new Date(`${date}T12:00:00`).getDay();
  const hol = holidays().find(h => h.date === date);
  const isOff = p.shift.weeklyOff.includes(weekday);
  const base = { date, weekday, holiday: hol ? hol.name : null, weeklyOff: isOff, kind: null, workedMinutes: 0, lateMinutes: 0, earlyMinutes: 0, otMinutes: 0, otStatus: null, otApprovedMinutes: 0, checkIn: null, checkOut: null, note: null, hrFixed: false, issue: null };

  if ((p.joinDate && date < p.joinDate) || (p.leaveDate && date > p.leaveDate)) return { ...base, kind: 'not_employed' };

  row = row || null;
  const hrStatus = row && row.hrStatus;
  if (row) { base.punches = Array.isArray(row.punches) && row.punches.length > 1 ? row.punches.map(x => ({ type: x.type, time: toClock(new Date(x.at).getHours() * 60 + new Date(x.at).getMinutes()) })) : null; base.checkIn = row.checkIn || null; base.checkOut = row.checkOut || null; base.note = row.hrNote || null; base.hrFixed = !!hrStatus || !!row.hrEdited; }

  // HR decision wins (leave, absent, off, half day, present without times)
  if (hrStatus && ['absent', 'paid_leave', 'unpaid_leave', 'off', 'holiday'].includes(hrStatus)) return { ...base, kind: hrStatus };

  const inMin = row ? toMinutes(row.checkIn) : null;
  let outMin = row ? toMinutes(row.checkOut) : null;

  if (inMin === null) {
    const legacy = row && !hrStatus ? legacyStatusToKind(row.status) : null;
    if (legacy) return { ...base, kind: legacy };
    if (hrStatus === 'present') return { ...base, kind: 'present', workedMinutes: p.shift.standardHours * 60 };
    if (hrStatus === 'half') return { ...base, kind: 'half', workedMinutes: p.shift.standardHours * 30 };
    if (date > today) return { ...base, kind: 'future' };
    if (hol) return { ...base, kind: 'holiday' };
    if (isOff) return { ...base, kind: 'off' };
    return { ...base, kind: date === today ? 'future' : 'absent' };
  }

  if (outMin === null) {
    if (hrStatus === 'present') return { ...base, kind: 'present', workedMinutes: p.shift.standardHours * 60 };
    if (hrStatus === 'half') return { ...base, kind: 'half', workedMinutes: p.shift.standardHours * 30 };
    if (date >= today) return { ...base, kind: 'in_progress' };
    return { ...base, kind: 'missed_out', issue: 'Punched IN but no OUT. HR must enter the out time or mark the day.' };
  }

  if (outMin <= inMin) outMin += 24 * 60; // night shift past midnight
  const gross = outMin - inMin;
  // only IN→OUT pairs are paid: time punched out in between is cut; the shift
  // break is cut only for the part not already spent punched out
  const outside = Math.max(0, Number(row.outsideMinutes) || 0);
  const worked = Math.max(0, gross - Math.max(outside, gross > 5 * 60 ? p.shift.breakMinutes : 0));
  base.outsideMinutes = outside;
  const offDay = isOff || !!hol;
  const day = { ...base, workedMinutes: worked };

  if (offDay) {
    // working on a Sunday / holiday: the day itself is already paid, every
    // hour worked counts as overtime
    day.kind = hol ? 'holiday' : 'off';
    day.workedOnOffDay = true;
    day.otMinutes = otFrom(worked);
  } else {
    day.kind = hrStatus === 'half' || worked < p.shift.halfDayMinHours * 60 ? 'half' : 'present';
    if (hrStatus === 'present') day.kind = 'present';
    if (day.kind === 'present') {
      if (r.lateRule !== 'none' && inMin > p.shift.start + p.shift.graceMinutes) day.lateMinutes = inMin - p.shift.start;
      let end = p.shift.end; if (end <= p.shift.start) end += 24 * 60;
      if (r.earlyLeaveRule !== 'none' && outMin < end) day.earlyMinutes = end - outMin;
      day.otMinutes = otFrom(worked - p.shift.standardHours * 60);
    }
  }
  if (day.otMinutes > 0) {
    day.otStatus = row.otStatus || (r.otNeedsApproval === false ? 'approved' : 'pending');
    day.otApprovedMinutes = day.otStatus === 'approved'
      ? Math.min(day.otMinutes, row.otApprovedMinutes !== undefined && row.otApprovedMinutes !== null ? Number(row.otApprovedMinutes) : day.otMinutes)
      : 0;
  }
  return day;
}

function otFrom(extraMinutes) {
  const r = rules();
  const after = Number(r.otAfterMinutes ?? 30);
  const step = Math.max(1, Number(r.otStepMinutes) || 30);
  if (extraMinutes < after || extraMinutes <= 0) return 0;
  return Math.floor(extraMinutes / step) * step;
}

// Sandwich rule: a weekly off / holiday is not paid when the working days on
// both sides of it (skipping other offs and holidays) are absences.
function applySandwich(p, days, rows, today) {
  const r = rules();
  const isGap = (k) => k === 'off' || k === 'holiday';
  const unpaid = (k) => k === 'absent' || k === 'unpaid_leave';
  const neighbour = (date, step) => {
    const d = new Date(`${date}T12:00:00`);
    for (let i = 0; i < 10; i++) {
      d.setDate(d.getDate() + step);
      const ds = localDate(d);
      const inMonth = days.find(x => x.date === ds);
      const day = inMonth || evaluateDay(p, ds, db.get('payroll.dailyAttendance', `${ds}|${p.staffId}`), today);
      if (day.kind === 'future' || day.kind === 'not_employed') return null;
      if (!isGap(day.kind)) return day;
    }
    return null;
  };
  for (const d of days) {
    if (!isGap(d.kind) || d.workedMinutes > 0) continue;
    if (d.kind === 'holiday' && r.sandwichHolidays === false) continue;
    const before = neighbour(d.date, -1);
    const after = neighbour(d.date, +1);
    if (before && after && unpaid(before.kind) && unpaid(after.kind)) d.sandwich = true;
  }
}

// ---------------------------------------------------------------------------
// One month for one person
// ---------------------------------------------------------------------------
function staffMonth(staffId, month, adjustments = {}, opts = {}) {
  const r = rules();
  const p = profile(staffId);
  if (opts.leaveDate) p.leaveDate = opts.leaveDate;
  const info = monthInfo(month);
  const today = opts.today || localDate();
  const rows = new Map(db.find('payroll.dailyAttendance', x => x.staffId === staffId && x.date >= info.from && x.date <= info.to).map(x => [x.date, x]));
  const days = [];
  const lastDay = opts.half ? HALF_DAY : info.days; // the 1–15 payment counts days 1–15 only
  for (let d = 1; d <= lastDay; d++) {
    const date = `${month}-${pad(d)}`;
    days.push(evaluateDay(p, date, rows.get(date), today));
  }
  const count = (k) => days.filter(d => d.kind === k).length;
  const present = count('present') + count('in_progress');
  const half = count('half');
  const off = count('off');
  const hol = count('holiday');
  const paidLeave = count('paid_leave');
  const lateMinutes = days.reduce((a, d) => a + d.lateMinutes, 0);
  const earlyMinutes = days.reduce((a, d) => a + d.earlyMinutes, 0);
  const otMinutes = days.reduce((a, d) => a + d.otMinutes, 0);
  const otApproved = days.reduce((a, d) => a + d.otApprovedMinutes, 0);
  const otPending = days.filter(d => d.otStatus === 'pending').reduce((a, d) => a + d.otMinutes, 0);
  const workedMinutes = days.reduce((a, d) => a + d.workedMinutes, 0);

  if (r.sandwichRule) applySandwich(p, days, rows, today);

  // pay day by day with the salary in force on that day
  const fixedBasis = r.salaryBasis === 'fixed26' || r.salaryBasis === 'fixed30';
  let base = 0, paidDays = 0, monthlyPart = 0, monthlyDays = 0, lateCutRaw = 0, earlyCutRaw = 0, otPayRaw = 0;
  const ratesUsed = new Map();
  for (const d of days) {
    const entry = wageOn(p.history, d.date);
    const rate = dayRate(entry, month);
    const hourlyDay = p.shift.standardHours ? rate / p.shift.standardHours : 0;
    d.wageType = entry.wageType;
    if (d.kind !== 'not_employed') ratesUsed.set(entry.from, { from: entry.from, wageType: entry.wageType, monthlySalary: entry.monthlySalary, dailyWage: entry.dailyWage, perDay: round2(rate) });
    let w = 0;
    if (d.sandwich) { /* weekly off / holiday not paid under the sandwich rule */ }
    else if (entry.wageType === 'Monthly Basis') {
      w = { present: 1, in_progress: 1, half: 0.5, paid_leave: 1, holiday: 1, off: r.salaryBasis === 'fixed26' ? 0 : 1 }[d.kind] || 0;
    } else if (entry.wageType === 'Daily Basis') {
      w = { present: 1, in_progress: 1, half: 0.5, paid_leave: 1, holiday: r.dailyPaidHolidays ? 1 : 0 }[d.kind] || 0;
    }
    d.paidWeight = w;
    base += w * rate;
    paidDays += w;
    if (entry.wageType === 'Monthly Basis') { monthlyPart += w * rate; monthlyDays += w; }
    if (entry.wageType !== 'Piece-Rate Basis') {
      lateCutRaw += d.lateMinutes / 60 * hourlyDay;
      earlyCutRaw += d.earlyMinutes / 60 * hourlyDay;
      otPayRaw += d.otApprovedMinutes / 60 * hourlyDay;
    }
  }
  // 26 / 30-day rules: never more than that many days of monthly salary
  if (fixedBasis && monthlyDays > 0) {
    const employed = days.filter(d => d.kind !== 'not_employed').length;
    const cap = basisDays(month) * employed / info.days;
    if (monthlyDays > cap) { base -= monthlyPart * (1 - cap / monthlyDays); paidDays -= monthlyDays - cap; }
  }
  base = round2(base);
  const lastEmployed = [...days].reverse().find(d => d.kind !== 'not_employed') || days[days.length - 1];
  const curEntry = wageOn(p.history, lastEmployed.date > today ? today : lastEmployed.date);
  const perDay = dayRate(curEntry, month);
  const hourly = p.shift.standardHours ? perDay / p.shift.standardHours : 0;
  const pWage = { wageType: curEntry.wageType, monthlySalary: Number(curEntry.monthlySalary) || 0, dailyWage: Number(curEntry.dailyWage) || 0 };
  // handwork piece work is paid separately (Handwork), not through attendance payroll
  const lateCut = r.lateRule !== 'minutes' ? 0 : round2(lateCutRaw);
  const earlyCut = r.earlyLeaveRule !== 'minutes' ? 0 : round2(earlyCutRaw);
  const otRate = Number(r.otMultiplier) || 1;
  const overtime = round2(otPayRaw * otRate);
  // bonus and other deductions belong to the month-end payment
  const adj = opts.half ? {} : (adjustments[staffId] || {});
  const bonus = round2(Number(adj.bonus) || 0);
  const otherDeduction = round2(Number(adj.deduction) || 0);
  // corrections for months already closed: arrears (+) are paid, recoveries (−) cut, in this month
  const corrections = (adj.corrections || []).map(c => ({ ...c, amount: round2(Number(c.amount) || 0) }));
  const arrears = round2(corrections.filter(c => c.amount > 0).reduce((a, c) => a + c.amount, 0));
  const recovery = round2(-corrections.filter(c => c.amount < 0).reduce((a, c) => a + c.amount, 0));
  const gross = round2(base + overtime + bonus + arrears);
  const earnedAll = Math.max(0, round2(gross - lateCut - earlyCut - otherDeduction - recovery));
  // month end: what was earned for 1–15 is not paid again, but any part of the
  // 1–15 payment still unpaid is added here
  const h1 = opts.half || opts.noFirstHalf ? null : firstHalfPaid(staffId, month);
  const firstHalf = h1 ? { earned: h1.earned, net: h1.net, paid: paidOf(h1), left: dueOf(h1), payments: paymentsOf(h1), payment: h1.payment || null } : null;
  let available = Math.max(0, round2(earnedAll - (firstHalf ? firstHalf.earned - firstHalf.left : 0)));

  // salary advances: cut in full from the payment the advance belongs to (the
  // next payment after it was given, or the one chosen); if that payment is
  // already made, the next one. What does not fit waits for the next payment.
  const periods = opts.half ? [`${month}-A`] : firstHalf ? [`${month}-B`] : [`${month}-A`, `${month}-B`];
  const openAdvances = db.find('advances', a => a.staffId === staffId && round2(a.amount - (a.recovered || 0)) > 0 && periods.includes(advancePeriod(a)));
  const inApproved = round2(db.list('payroll_runs').filter(r => r.status === 'approved' && r.month < month)
    .reduce((x, r) => x + (((r.lines || []).find(l => l.staffId === staffId && !l.payment) || {}).deductions || {}).advance || 0, 0));
  const advanceDue = Math.max(0, round2(openAdvances.reduce((a, x) => a + x.amount - (x.recovered || 0), 0) - inApproved));
  const advance = opts.noRecoveries ? 0 : round2(Math.min(advanceDue, available));
  available = round2(available - advance);

  // loan EMIs, capped at a share of pay
  const loans = db.find('payroll.loans', l => l.staffId === staffId && String(l.status || 'Active') === 'Active' && Number(l.remainingBalance) > 0 && String(l.disbursedDate || '') <= info.to);
  const emiDue = adj.skipEmi || opts.noRecoveries || opts.half ? 0 : round2(loans.reduce((a, l) => a + Math.min(Number(l.monthlyEmi) || 0, Number(l.remainingBalance) || 0), 0));
  const cap = round2(earnedAll * (Number(r.emiMaxPercent ?? 50) / 100));
  const emi = round2(Math.min(emiDue, cap, available));
  const net = round2(available - emi);

  const issues = days.filter(d => d.kind === 'missed_out').map(d => ({ type: 'missed_out', date: d.date, text: d.issue }));
  return {
    staffId, name: p.name, role: p.role, department: p.department, wageType: pWage.wageType,
    period: opts.half ? `${month}-A` : month, earned: opts.half ? earnedAll : undefined,
    firstHalf: firstHalf || undefined,
    monthlySalary: pWage.monthlySalary, dailyWage: pWage.dailyWage, shift: p.shift.name,
    perDay: round2(perDay), hourly: round2(hourly),
    rates: [...ratesUsed.values()], salaryChangedInMonth: ratesUsed.size > 1,
    joinDate: p.joinDate, leaveDate: p.leaveDate,
    attendance: {
      present, half, absent: count('absent'), off, holidays: hol, paidLeave, unpaidLeave: count('unpaid_leave'), sandwich: days.filter(d => d.sandwich).length,
      missedOut: count('missed_out'), paidDays: round2(paidDays), workedHours: round2(workedMinutes / 60),
      lateMinutes, lateDays: days.filter(d => d.lateMinutes > 0).length, earlyMinutes,
      otMinutes, otApprovedMinutes: otApproved, otPendingMinutes: otPending,
    },
    earnings: { base, overtime, bonus, arrears, gross },
    corrections,
    deductions: {
      lateCut, earlyCut, advance, advanceDue, emi, emiDue, emiCapped: emi < emiDue, skipEmi: !!adj.skipEmi,
      other: otherDeduction, otherNote: adj.note || '', recovery, total: round2(lateCut + earlyCut + advance + emi + otherDeduction + recovery),
    },
    net,
    issues,
    days,
  };
}

// ---------------------------------------------------------------------------
// Whole month (all staff) and month closing
// ---------------------------------------------------------------------------
function staffIdsFor(month) {
  const info = monthInfo(month);
  const ids = new Set(db.list('payroll.staffSummary').map(s => s.staffId));
  for (const m of db.list('users.team')) ids.add(m.id);
  // drop people who left before the month or joined after it
  return [...ids].filter(id => {
    const p = profile(id);
    if (p.joinDate && p.joinDate > info.to) return false;
    if (p.leaveDate && p.leaveDate < info.from) return false;
    // paid through a full & final settlement
    if (db.find('settlements', x => x.staffId === id && (x.months || []).includes(month)).length) return false;
    if (!p.active && !db.find('payroll.dailyAttendance', r => r.staffId === id && r.date >= info.from && r.date <= info.to).length) return false;
    return true;
  });
}

// ---------------------------------------------------------------------------
// Two payments a month: "A" = days 1–15 (paid from the 16th), "B" = the rest of
// the month (paid after the month ends). A period is written "2026-11-A".
// ---------------------------------------------------------------------------
const HALF_DAY = 15;
const PAY_WINDOW = 7; // days after a period ends in which its salary is usually paid
const nextPeriod = (p) => (p.endsWith('-A') ? `${p.slice(0, 7)}-B` : `${shiftMonth(p.slice(0, 7), 1)}-A`);
const prevPeriod = (p) => (p.endsWith('-B') ? `${p.slice(0, 7)}-A` : `${shiftMonth(p.slice(0, 7), -1)}-B`);
const periodOf = (date) => `${String(date).slice(0, 7)}-${Number(String(date).slice(8, 10)) <= HALF_DAY ? 'A' : 'B'}`;
// A salary line can be paid in parts. `payments` holds the parts; `payment`
// is set once it is fully paid (older records only have `payment`).
const paymentsOf = (l) => l.payments || (l.payment ? [{ ...l.payment, amount: l.net }] : []);
const paidOf = (l) => round2(paymentsOf(l).reduce((a, x) => a + (Number(x.amount) || 0), 0));
const dueOf = (l) => Math.max(0, round2(l.net - paidOf(l)));
const holdOf = (run, staffId) => (run && run.holds && run.holds[staffId]) || null;
const PAY_MODES = ['Cash', 'Bank Transfer', 'UPI', 'Cheque'];
function payPart(ctx, line, { amount, mode, date, ref }) {
  const due = dueOf(line);
  const amt = amount === undefined || amount === null || amount === '' ? due : round2(Number(amount));
  if (!(amt > 0)) throw httpError(400, 'Enter the amount paid');
  if (amt > due + 0.005) throw httpError(400, `Only ${due} is left to pay to ${line.name}`);
  if (date !== undefined && date !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw httpError(400, 'Choose the payment date');
  const m = PAY_MODES.includes(mode) ? mode : 'Bank Transfer';
  const part = { id: `SP-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`, date: date || localDate(), amount: amt, mode: m, ref: ref || '', by: ctx.name, at: new Date().toISOString() };
  const payments = [...paymentsOf(line), part];
  const next = { ...line, payments, paid: round2(payments.reduce((a, x) => a + x.amount, 0)) };
  if (dueOf(next) <= 0) next.payment = { date: part.date, mode: [...new Set(payments.map(x => x.mode))].join(' + '), ref: part.ref, by: ctx.name };
  return { next, part, first: paymentsOf(line).length === 0 };
}
function firstHalfPaid(staffId, month) {
  const run = getRun(month);
  return (run && run.half1 && run.half1[staffId]) || null;
}
// a payment that can no longer take an advance for this person
function periodClosed(period, staffId) {
  const month = period.slice(0, 7);
  if (isLocked(month)) return true;
  return period.endsWith('-A') && !!firstHalfPaid(staffId, month);
}
// the payment an advance starts in: chosen, or the next payment made after it was given
function startPeriod(a) {
  if (a.fromPeriod) return a.fromPeriod;
  if (a.fromMonth) return `${a.fromMonth}-B`;
  return autoPeriod(a.date, a.staffId);
}
// "Next payment after it": the payment just before the advance's own half if
// that payment has not been made yet, otherwise its own half.
//  - given 16th–end: the 1–15 payment of the same month, until it is paid
//  - given in the first week: last month's month-end payment, until it is approved
function autoPeriod(date, staffId) {
  const own = periodOf(date);
  const prev = prevPeriod(own);
  const day = Number(String(date).slice(8, 10));
  if (own.endsWith('-B')) return periodClosed(prev, staffId) ? own : prev;
  return day <= PAY_WINDOW && !periodClosed(prev, staffId) ? prev : own;
}
// v4.17 and before stored the default payment on every advance; drop it (once)
// from advances not yet cut, so the rule above decides.
function migrateAdvancePeriods() {
  if (db.getMeta('advanceAutoPeriod', false)) return 0;
  let n = 0;
  db.tx(() => {
    for (const a of db.list('advances')) {
      if (!a.fromPeriod || a.fromPeriodChosen || (Number(a.recovered) || 0) > 0) continue;
      const own = periodOf(a.date);
      if (a.fromPeriod !== own && a.fromPeriod !== prevPeriod(own)) continue;
      const next = { ...a }; delete next.fromPeriod;
      db.put('advances', next, 'system');
      n++;
    }
    db.setMeta('advanceAutoPeriod', true);
  });
  return n;
}
function advancePeriod(a) {
  let p = startPeriod(a);
  for (let i = 0; i < 240 && periodClosed(p, a.staffId); i++) p = nextPeriod(p);
  return p;
}
function checkFromPeriod(p, staffId) {
  if (p === undefined || p === null || p === '') return undefined;
  if (/^\d{4}-\d{2}$/.test(String(p))) p = `${p}-B`;
  if (!/^\d{4}-\d{2}-[AB]$/.test(String(p))) throw httpError(400, 'Choose the salary payment to cut the advance from');
  if (periodClosed(p, staffId)) throw httpError(409, 'That salary payment is already made or approved; choose a later one');
  return p;
}

function getRun(month) {
  return db.get('payroll_runs', month);
}
function isLocked(month) {
  const run = getRun(month);
  return !!run && ['approved', 'paid'].includes(run.status);
}

function monthView(month, { withDays = true } = {}) {
  const info = monthInfo(month);
  const run = getRun(month);
  let lines;
  if (run && ['approved', 'paid'].includes(run.status)) {
    lines = run.lines;
  } else {
    const adj = (run && run.adjustments) || {};
    lines = staffIdsFor(month).map(id => staffMonth(id, month, adj));
  }
  const issues = [];
  const pendingOt = [];
  for (const l of lines) {
    for (const i of l.issues || []) issues.push({ ...i, staffId: l.staffId, name: l.name });
    for (const d of l.days || []) if (d.otStatus === 'pending') pendingOt.push({ staffId: l.staffId, name: l.name, date: d.date, otMinutes: d.otMinutes, workedMinutes: d.workedMinutes, checkIn: d.checkIn, checkOut: d.checkOut });
  }
  const sum = (f) => round2(lines.reduce((a, l) => a + f(l), 0));
  return {
    month, from: info.from, to: info.to, daysInMonth: info.days,
    status: run ? run.status : 'open',
    approvedBy: run && run.approvedBy, approvedAt: run && run.approvedAt,
    canApprove: month < localDate().slice(0, 7),
    rules: rules(),
    issues, pendingOt,
    totals: { gross: sum(l => l.earnings.gross), deductions: sum(l => l.deductions.total), net: sum(l => l.net), paid: sum(l => paidOf(l)) },
    lines: lines.map(({ days, ...rest }) => ({ ...rest, ...(withDays ? { days } : {}), paid: paidOf(rest), due: dueOf(rest), payments: paymentsOf(rest), hold: holdOf(run, rest.staffId) })),
  };
}

function setAdjustment(ctx, month, staffId, { bonus, deduction, note, skipEmi }) {
  if (isLocked(month)) throw httpError(409, 'This month is approved and locked');
  return db.tx(() => {
    const run = getRun(month) || { id: month, month, status: 'draft', adjustments: {} };
    const cur = (run.adjustments || {})[staffId] || {};
    run.adjustments = { ...(run.adjustments || {}), [staffId]: { ...cur, bonus: Number(bonus) || 0, deduction: Number(deduction) || 0, note: note || '', skipEmi: !!skipEmi, by: ctx.name } };
    db.put('payroll_runs', run, ctx.username);
    db.audit(ctx.username, 'payroll-adjust', 'payroll', staffId, { staffId, by: ctx.name, month, bonus: Number(bonus) || 0, deduction: Number(deduction) || 0, note, skipEmi: !!skipEmi });
    return run.adjustments[staffId];
  });
}

function approveMonth(ctx, month) {
  return db.tx(() => {
    if (isLocked(month)) throw httpError(409, 'Already approved');
    if (month >= localDate().slice(0, 7)) throw httpError(409, 'A month can be approved only after it has ended');
    const view = monthView(month);
    if (view.issues.length) {
      throw httpError(409, `${view.issues.length} day(s) have a missed punch. Fix them first: ${view.issues.slice(0, 5).map(i => `${i.name} ${i.date}`).join(', ')}${view.issues.length > 5 ? '…' : ''}`);
    }
    const run = getRun(month) || { id: month, month, adjustments: {} };
    const next = { ...run, status: 'approved', approvedBy: ctx.name, approvedAt: new Date().toISOString(), lines: view.lines, pendingOtAtApproval: view.pendingOt.length };
    db.put('payroll_runs', next, ctx.username);
    db.audit(ctx.username, 'payroll-approve', 'payroll_runs', month, { by: ctx.name, month, net: round2(view.lines.reduce((a, l) => a + l.net, 0)) });
    return next;
  });
}

function reopenMonth(ctx, month) {
  return db.tx(() => {
    const run = getRun(month);
    if (!run || run.status === 'open' || run.status === 'draft') throw httpError(409, 'Month is not approved');
    if (run.lines.some(l => paidOf(l) > 0)) throw httpError(409, 'Salaries of this month are already paid; it cannot be reopened');
    const next = { ...run, status: 'draft', lines: undefined, reopenedBy: ctx.name, reopenedAt: new Date().toISOString() };
    delete next.lines;
    db.put('payroll_runs', next, ctx.username);
    db.audit(ctx.username, 'payroll-reopen', 'payroll_runs', month, { by: ctx.name, month });
    return next;
  });
}

// Record a salary payment for the month end. One person can be paid in parts
// (e.g. some cash now, the rest by bank); "pay all" pays what is left to everyone
// not on hold. Advances and loan EMIs are recovered with the first part.
function recoverAdvancesAndLoans(ctx, staffId, month, line, payDate, period) {
  let left = line.deductions.advance;
  for (const a of db.find('advances', a => a.staffId === staffId && round2(a.amount - (a.recovered || 0)) > 0).sort((x, y) => x.date.localeCompare(y.date))) {
    if (left <= 0) break;
    const take = Math.min(left, round2(a.amount - (a.recovered || 0)));
    left = round2(left - take);
    const recovered = round2((a.recovered || 0) + take);
    db.put('advances', { ...a, recovered, recoveries: [...(a.recoveries || []), period ? { month, period, amount: take } : { month, amount: take }], status: recovered >= a.amount ? 'recovered' : 'part-recovered' }, ctx.username);
  }
  if (period) return;
  let emiLeft = line.deductions.emi;
  for (const loan of db.find('payroll.loans', x => x.staffId === staffId && String(x.status || 'Active') === 'Active' && Number(x.remainingBalance) > 0)) {
    if (emiLeft <= 0) break;
    const take = round2(Math.min(emiLeft, Number(loan.monthlyEmi) || 0, Number(loan.remainingBalance) || 0));
    if (take <= 0) continue;
    emiLeft = round2(emiLeft - take);
    const remaining = round2(Number(loan.remainingBalance) - take);
    const history = loan.repaymentHistory || [];
    db.put('payroll.loans', {
      ...loan,
      totalRepaid: round2((Number(loan.totalRepaid) || 0) + take), remainingBalance: remaining, status: remaining <= 0 ? 'Closed' : 'Active',
      repaymentHistory: [...history, { emiNo: history.length + 1, date: payDate, amount: take, method: 'Salary deduction', note: `${month} salary` }],
    }, ctx.username);
  }
}
// undo of the above, when every part of a payment is taken back
function returnAdvancesAndLoans(ctx, staffId, month, period) {
  const mine = (r) => r.month === month && (period ? r.period === period : !r.period);
  for (const a of db.find('advances', a => a.staffId === staffId && (a.recoveries || []).some(mine))) {
    const back = round2(a.recoveries.filter(mine).reduce((x, r) => x + r.amount, 0));
    const recovered = round2((a.recovered || 0) - back);
    db.put('advances', { ...a, recovered, recoveries: a.recoveries.filter(r => !mine(r)), status: recovered <= 0 ? 'open' : 'part-recovered' }, ctx.username);
  }
  if (period) return;
  for (const loan of db.find('payroll.loans', x => x.staffId === staffId && (x.repaymentHistory || []).some(h => h.method === 'Salary deduction' && h.note === `${month} salary`))) {
    const back = round2(loan.repaymentHistory.filter(h => h.method === 'Salary deduction' && h.note === `${month} salary`).reduce((x, h) => x + Number(h.amount), 0));
    const remaining = round2(Number(loan.remainingBalance) + back);
    db.put('payroll.loans', {
      ...loan, totalRepaid: round2((Number(loan.totalRepaid) || 0) - back), remainingBalance: remaining, status: 'Active',
      repaymentHistory: loan.repaymentHistory.filter(h => !(h.method === 'Salary deduction' && h.note === `${month} salary`)),
    }, ctx.username);
  }
}

function payMonth(ctx, month, { staffIds, mode, date, ref, amount }) {
  return db.tx(() => {
    const run = getRun(month);
    if (!run || run.status === 'draft') throw httpError(409, 'Approve the month before paying');
    if (staffIds !== undefined && (!Array.isArray(staffIds) || !staffIds.length)) throw httpError(400, 'Choose who to pay');
    if (amount !== undefined && amount !== null && amount !== '' && !(staffIds && staffIds.length === 1)) throw httpError(400, 'A part payment is for one person at a time');
    if (staffIds) {
      for (const id of staffIds) if (holdOf(run, id)) throw httpError(409, `${(run.lines.find(l => l.staffId === id) || {}).name || 'This person'}'s salary is on hold. Release the hold first`);
      const open = staffIds.filter(id => { const l = run.lines.find(x => x.staffId === id); return l && dueOf(l) > 0; });
      if (!open.length) throw httpError(409, 'Already paid for this month');
    }
    let people = 0;
    const lines = run.lines.map(l => {
      if (dueOf(l) <= 0 || holdOf(run, l.staffId) || (staffIds && !staffIds.includes(l.staffId))) return l;
      const { next, part, first } = payPart(ctx, l, { amount: staffIds ? amount : undefined, mode, date, ref });
      if (first) recoverAdvancesAndLoans(ctx, l.staffId, month, l, part.date);
      people++;
      return next;
    });
    if (!people) throw httpError(409, 'Nobody is left to pay (paid already, or on hold)');
    const allPaid = lines.every(l => dueOf(l) <= 0);
    const next = { ...run, lines, status: allPaid ? 'paid' : 'approved' };
    db.put('payroll_runs', next, ctx.username);
    db.audit(ctx.username, 'payroll-paid', 'payroll_runs', month, { by: ctx.name, month, mode: mode || 'Bank Transfer', date: date || localDate(), people, amount: staffIds && amount ? Number(amount) : undefined });
    return next;
  });
}

// Take back the last payment part of one person (entered by mistake).
function undoPayment(ctx, month, staffId) {
  return db.tx(() => {
    const run = getRun(month);
    const i = run && run.lines ? run.lines.findIndex(l => l.staffId === staffId) : -1;
    if (i < 0) throw httpError(404, 'No salary line found');
    const l = run.lines[i];
    const parts = paymentsOf(l);
    if (!parts.length) throw httpError(409, 'Nothing has been paid yet');
    const last = parts[parts.length - 1];
    const payments = parts.slice(0, -1);
    const line = { ...l, payments, paid: round2(payments.reduce((a, x) => a + x.amount, 0)) };
    delete line.payment;
    if (!payments.length) returnAdvancesAndLoans(ctx, staffId, month);
    const lines = run.lines.slice(); lines[i] = line;
    db.put('payroll_runs', { ...run, lines, status: 'approved' }, ctx.username);
    db.audit(ctx.username, 'payroll-payment-undo', 'payroll_runs', month, { staffId, by: ctx.name, month, amount: last.amount, date: last.date, mode: last.mode });
    return monthView(month);
  });
}

// Hold a person's salary for a month (both payments): "pay all" skips them.
function setHold(ctx, month, staffId, { hold, note }) {
  monthInfo(month);
  return db.tx(() => {
    const run = getRun(month) || { id: month, month, status: 'draft', adjustments: {} };
    const holds = { ...(run.holds || {}) };
    if (hold) {
      if (!String(note || '').trim()) throw httpError(400, 'Write why the salary is held');
      holds[staffId] = { note: String(note).trim().slice(0, 200), by: ctx.name, at: new Date().toISOString() };
    } else delete holds[staffId];
    db.put('payroll_runs', { ...run, holds }, ctx.username);
    db.audit(ctx.username, hold ? 'payroll-hold' : 'payroll-release', 'payroll', staffId, { staffId, by: ctx.name, month, note: note || '' });
    return { month, staffId, hold: holds[staffId] || null };
  });
}

// Arrears (+) or recovery (−) for a month that is already closed, added to the
// pay of the first month after it that is still open (or the month chosen).
function addCorrection(ctx, { staffId, forMonth, month, amount, note }) {
  monthInfo(forMonth);
  const amt = round2(Number(amount));
  if (!amt) throw httpError(400, 'Enter the amount (minus for a recovery)');
  if (!String(note || '').trim()) throw httpError(400, 'Write the reason');
  if (!db.get('users.team', staffId) && !db.get('payroll.staffSummary', staffId)) throw httpError(404, 'Staff member not found');
  let target = month;
  if (target) { monthInfo(target); if (isLocked(target)) throw httpError(409, `${target} is already approved; choose a later month`); }
  else { target = shiftMonth(forMonth, 1); for (let i = 0; i < 24 && isLocked(target); i++) target = shiftMonth(target, 1); }
  return db.tx(() => {
    const run = getRun(target) || { id: target, month: target, status: 'draft', adjustments: {} };
    const cur = (run.adjustments || {})[staffId] || {};
    const rec = { id: `COR-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`, forMonth, amount: amt, note: String(note).trim().slice(0, 200), by: ctx.name, at: new Date().toISOString() };
    run.adjustments = { ...(run.adjustments || {}), [staffId]: { ...cur, corrections: [...(cur.corrections || []), rec] } };
    db.put('payroll_runs', run, ctx.username);
    db.audit(ctx.username, amt > 0 ? 'payroll-arrears' : 'payroll-recovery', 'payroll', staffId, { staffId, by: ctx.name, month: target, forMonth, amount: amt, note: rec.note });
    return { ...rec, month: target };
  });
}
function removeCorrection(ctx, { month, staffId, id }) {
  if (isLocked(month)) throw httpError(409, 'This month is approved and locked');
  return db.tx(() => {
    const run = getRun(month);
    const cur = run && run.adjustments && run.adjustments[staffId];
    const c = cur && (cur.corrections || []).find(x => x.id === id);
    if (!c) throw httpError(404, 'Correction not found');
    run.adjustments = { ...run.adjustments, [staffId]: { ...cur, corrections: cur.corrections.filter(x => x.id !== id) } };
    db.put('payroll_runs', run, ctx.username);
    db.audit(ctx.username, 'payroll-correction-delete', 'payroll', staffId, { staffId, by: ctx.name, month, amount: c.amount, note: c.note });
    return { deleted: id };
  });
}

// What is left to pay, with bank details, for a bank upload sheet.
function bankSheet(month, part) {
  const run = getRun(month);
  const lines = part === 'half' ? halfView(month).lines : (run && run.lines ? run.lines : []);
  const rows = [];
  for (const l of lines) {
    const due = dueOf(l);
    if (due <= 0 || holdOf(run, l.staffId)) continue;
    const s = db.get('payroll.staffSummary', l.staffId) || {};
    const bank = s.bank || {};
    rows.push({ staffId: l.staffId, name: l.name, amount: due, accountName: bank.accountName || l.name, accountNo: bank.accountNo || '', ifsc: bank.ifsc || '', bankName: bank.bankName || '', upi: s.upi || '' });
  }
  return { month, part: part === 'half' ? 'half' : 'end', rows };
}

// ---------------------------------------------------------------------------
// The 1–15 payment: exactly what each person earned on days 1–15, less any
// advance that belongs to this payment. Paid from the 16th; the month-end
// payment is the full month less what was paid here.
// ---------------------------------------------------------------------------
function halfLine(staffId, month) {
  const run = getRun(month);
  const paid = run && run.half1 && run.half1[staffId];
  if (paid) return paid;
  const { days, ...line } = staffMonth(staffId, month, {}, { half: true });
  return line;
}
function halfView(month) {
  const info = monthInfo(month);
  const locked = isLocked(month);
  const ids = new Set(staffIdsFor(month));
  const run = getRun(month);
  for (const id of Object.keys((run && run.half1) || {})) ids.add(id);
  const lines = [...ids].map(id => halfLine(id, month)).filter(l => paidOf(l) > 0 || l.earned > 0 || l.attendance.paidDays > 0)
    .map(l => ({ ...l, paid: paidOf(l), due: dueOf(l), payments: paymentsOf(l), hold: holdOf(run, l.staffId) }));
  const sum = (f) => round2(lines.reduce((a, l) => a + f(l), 0));
  return {
    month, from: info.from, to: `${month}-${pad(HALF_DAY)}`, locked,
    canPay: !locked && localDate() > `${month}-${pad(HALF_DAY)}`,
    totals: { earned: sum(l => l.earned), advance: sum(l => l.deductions.advance), net: sum(l => l.net), paid: sum(l => l.paid) },
    lines,
  };
}

// Pay the 1–15 salary: everyone (what is left), or one person (in parts if wanted).
function payHalf(ctx, month, { staffIds, mode, date, ref, amount } = {}) {
  monthInfo(month);
  return db.tx(() => {
    if (isLocked(month)) throw httpError(409, 'This month is already approved; pay the rest with the month-end payment');
    if (localDate() <= `${month}-${pad(HALF_DAY)}`) throw httpError(409, 'The 1–15 payment can be made from the 16th');
    if (staffIds !== undefined && (!Array.isArray(staffIds) || !staffIds.length)) throw httpError(400, 'Choose who to pay');
    const one = amount !== undefined && amount !== null && amount !== '';
    if (one && !(staffIds && staffIds.length === 1)) throw httpError(400, 'A part payment is for one person at a time');
    const run = getRun(month) || { id: month, month, status: 'draft', adjustments: {} };
    const half1 = { ...(run.half1 || {}) };
    const ids = staffIds || staffIdsFor(month);
    let count = 0;
    for (const id of ids) {
      const line = half1[id] || halfLine(id, month);
      if (!(line.earned > 0) || dueOf(line) <= 0) continue;
      if (holdOf(run, id)) { if (staffIds) throw httpError(409, `${line.name}'s salary is on hold. Release the hold first`); continue; }
      const issue = (line.issues || [])[0];
      if (issue && !half1[id]) throw httpError(409, `${line.name} has a missed punch on ${issue.date}. Fix it first`);
      const { next, first } = payPart(ctx, line, { amount: one ? amount : undefined, mode, date, ref });
      if (first) recoverAdvancesAndLoans(ctx, id, month, line, next.payments[0].date, 'A');
      half1[id] = next;
      count++;
    }
    if (!count) throw httpError(409, staffIds ? 'Already paid for 1–15, on hold, or nothing earned' : 'Nobody is left to pay for 1–15');
    db.put('payroll_runs', { ...run, half1 }, ctx.username);
    db.audit(ctx.username, 'payroll-half-paid', 'payroll_runs', month, { by: ctx.name, month, mode: mode || 'Bank Transfer', date: date || localDate(), people: count, amount: one ? Number(amount) : undefined });
    return halfView(month);
  });
}

// Take back the last 1–15 payment part of one person (only while the month is open).
function undoHalf(ctx, month, staffId) {
  return db.tx(() => {
    if (isLocked(month)) throw httpError(409, 'This month is approved; reopen it first');
    const run = getRun(month);
    const line = run && run.half1 && run.half1[staffId];
    if (!line) throw httpError(404, 'No 1–15 payment found');
    const parts = paymentsOf(line);
    const last = parts[parts.length - 1];
    const half1 = { ...run.half1 };
    if (parts.length <= 1) {
      returnAdvancesAndLoans(ctx, staffId, month, 'A');
      delete half1[staffId];
    } else {
      const payments = parts.slice(0, -1);
      const next = { ...line, payments, paid: round2(payments.reduce((a, x) => a + x.amount, 0)) };
      delete next.payment;
      half1[staffId] = next;
    }
    db.put('payroll_runs', { ...run, half1 }, ctx.username);
    db.audit(ctx.username, 'payroll-half-undo', 'payroll_runs', month, { staffId, by: ctx.name, month, amount: last ? last.amount : line.net });
    return halfView(month);
  });
}

// ---------------------------------------------------------------------------
// HR corrections and OT approval
// ---------------------------------------------------------------------------
const HR_STATUSES = ['present', 'half', 'absent', 'paid_leave', 'unpaid_leave', 'off', 'holiday'];

function fixDay(ctx, { staffId, date, status, checkIn, checkOut, note }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw httpError(400, 'Date is required');
  if (isLocked(date.slice(0, 7))) throw httpError(409, 'This month is approved and locked');
  if (!db.get('users.team', staffId) && !db.get('payroll.staffSummary', staffId)) throw httpError(404, 'Staff member not found');
  if (status && !HR_STATUSES.includes(status)) throw httpError(400, 'Unknown status');
  const norm = (v) => {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    const m = toMinutes(v);
    if (m === null) throw httpError(400, `Time "${v}" is not valid (use 09:15 or 09:15 AM)`);
    return toClock(m);
  };
  return db.tx(() => {
    const key = `${date}|${staffId}`;
    const p = profile(staffId);
    const row = db.get('payroll.dailyAttendance', key) || { _id: key, date, staffId, name: p.name, role: p.role, shiftName: p.shift.name };
    const next = { ...row };
    const ci = norm(checkIn), co = norm(checkOut);
    if (ci !== undefined) next.checkIn = ci;
    if (co !== undefined) next.checkOut = co;
    if (ci !== undefined || co !== undefined) next.hrEdited = true;
    next.hrStatus = status || null;
    if (note !== undefined) next.hrNote = note || '';
    next.hrBy = ctx.name;
    next.hrAt = new Date().toISOString();
    if (status) next.status = { present: 'Present', half: 'Half Day', absent: 'Absent', paid_leave: 'Paid Leave', unpaid_leave: 'Unpaid Leave', off: 'Weekly Off', holiday: 'Holiday' }[status];
    // what the attendance screen shows for the day, from the same rules as pay
    const day = evaluateDay(p, date, next, localDate());
    if (!status) next.status = day.kind === 'half' ? 'Half-Day' : day.lateMinutes > 0 ? 'Late' : next.checkIn ? 'Present' : 'Absent';
    next.hoursWorked = round2(day.workedMinutes / 60);
    next.overtime = `${round2(day.otMinutes / 60)} hrs`;
    db.put('payroll.dailyAttendance', next, ctx.username);
    db.audit(ctx.username, 'attendance-fix', 'payroll.dailyAttendance', key, { staffId, by: ctx.name, date, status, checkIn: ci, checkOut: co, before: { checkIn: row.checkIn || null, checkOut: row.checkOut || null, hrStatus: row.hrStatus || null }, note });
    return day;
  });
}

function decideOt(ctx, { staffId, date, decision, minutes }) {
  if (!['approve', 'reject'].includes(decision)) throw httpError(400, 'decision must be approve or reject');
  if (isLocked(String(date).slice(0, 7))) throw httpError(409, 'This month is approved and locked');
  return db.tx(() => {
    const key = `${date}|${staffId}`;
    const row = db.get('payroll.dailyAttendance', key);
    if (!row) throw httpError(404, 'No attendance for that day');
    const day = evaluateDay(profile(staffId), date, row, localDate());
    if (!day.otMinutes) throw httpError(400, 'No overtime on that day');
    const approved = decision === 'approve' ? Math.min(day.otMinutes, minutes !== undefined && minutes !== '' ? Math.max(0, Number(minutes)) : day.otMinutes) : 0;
    db.put('payroll.dailyAttendance', { ...row, otStatus: decision === 'approve' ? 'approved' : 'rejected', otApprovedMinutes: approved, otBy: ctx.name, otAt: new Date().toISOString() }, ctx.username);
    db.audit(ctx.username, 'ot-decision', 'payroll', staffId, { staffId, by: ctx.name, date, decision, minutes: approved, of: day.otMinutes });
    return { staffId, date, otMinutes: day.otMinutes, approvedMinutes: approved };
  });
}

// ---------------------------------------------------------------------------
// Salary advances
// ---------------------------------------------------------------------------
function giveAdvance(ctx, { staffId, amount, date, mode, note, fromMonth, fromPeriod }) {
  const amt = round2(Number(amount));
  if (!(amt > 0)) throw httpError(400, 'Enter an amount');
  const p = profile(staffId);
  if (!db.get('users.team', staffId) && !db.get('payroll.staffSummary', staffId)) throw httpError(404, 'Staff member not found');
  const rec = {
    id: `ADV-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`, staffId, name: p.name, amount: amt,
    date: date || localDate(), mode: mode || 'Cash', note: note || '', recovered: 0, status: 'open', givenBy: ctx.name,
  };
  // a chosen payment is kept; otherwise the next payment after it is worked out each time
  const chosen = checkFromPeriod(fromPeriod || fromMonth, staffId);
  if (chosen) { rec.fromPeriod = chosen; rec.fromPeriodChosen = true; }
  return db.tx(() => {
    db.put('advances', rec, ctx.username);
    db.audit(ctx.username, 'advance', 'advances', rec.id, { staffId, by: ctx.name, amount: amt, date: rec.date });
    return rec;
  });
}

// An advance can be changed or deleted only while nothing of it has been cut
// and no approved payroll month is already counting it.
function editableAdvance(id) {
  const a = db.get('advances', id);
  if (!a) throw httpError(404, 'Advance not found');
  if ((Number(a.recovered) || 0) > 0) throw httpError(409, 'Part of this advance has already been cut from salary, so it cannot be changed');
  const run = db.list('payroll_runs').find(r => r.status === 'approved' && r.month >= startPeriod(a).slice(0, 7)
    && (r.lines || []).some(l => l.staffId === a.staffId && !l.payment && (l.deductions.advance || 0) > 0));
  if (run) throw httpError(409, `The approved payroll for ${run.month} already cuts this advance. Reopen that month first`);
  return a;
}

function updateAdvance(ctx, { id, staffId, amount, date, mode, note, fromMonth, fromPeriod }) {
  return db.tx(() => {
    const a = editableAdvance(id);
    const amt = amount === undefined ? a.amount : round2(Number(amount));
    if (!(amt > 0)) throw httpError(400, 'Enter an amount');
    const sid = staffId || a.staffId;
    if (!db.get('users.team', sid) && !db.get('payroll.staffSummary', sid)) throw httpError(404, 'Staff member not found');
    if (date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw httpError(400, 'Date is required');
    const next = { ...a, staffId: sid, name: profile(sid).name, amount: amt, date: date || a.date, mode: mode || a.mode, note: note ?? a.note, editedBy: ctx.name };
    const fp = fromPeriod !== undefined ? fromPeriod : fromMonth;
    if (fp !== undefined) {
      delete next.fromMonth;
      const chosen = checkFromPeriod(fp, sid);
      if (chosen) { next.fromPeriod = chosen; next.fromPeriodChosen = true; } else { delete next.fromPeriod; delete next.fromPeriodChosen; }
    }
    db.put('advances', next, ctx.username);
    db.audit(ctx.username, 'advance-edit', 'advances', id, { staffId: sid, by: ctx.name, before: `${a.name} ${a.amount} on ${a.date}`, after: `${next.name} ${amt} on ${next.date}` });
    return next;
  });
}

function deleteAdvance(ctx, id) {
  return db.tx(() => {
    const a = editableAdvance(id);
    db.remove('advances', id, ctx.username);
    db.audit(ctx.username, 'advance-delete', 'advances', id, { staffId: a.staffId, by: ctx.name, amount: a.amount, date: a.date });
    return { deleted: id };
  });
}

// Payslip for the staff member's own screen.
function payslip(staffId, month) {
  const view = getRun(month);
  let line;
  if (view && ['approved', 'paid'].includes(view.status)) line = view.lines.find(l => l.staffId === staffId);
  if (!line) line = staffMonth(staffId, month, (view && view.adjustments) || {});
  const isCurrent = month === localDate().slice(0, 7);
  return {
    ...line,
    month,
    status: line.payment ? `Paid on ${line.payment.date}` : paidOf(line) > 0 ? `Part paid: ${paidOf(line)} of ${line.net}` : view && view.status === 'approved' ? 'Approved, payment pending' : isCurrent ? 'Running (month not closed)' : 'Not yet approved',
  };
}

// Month-by-month summary per person for a range of months (yearly report).
function rangeView(fromMonth, toMonth) {
  monthInfo(fromMonth); monthInfo(toMonth);
  if (toMonth < fromMonth) throw httpError(400, 'End month is before start month');
  const months = [];
  let [y, m] = fromMonth.split('-').map(Number);
  const current = localDate().slice(0, 7);
  while (true) {
    const key = `${y}-${pad(m)}`;
    if (key > toMonth || key > current) break;
    months.push(key);
    if (months.length > 24) throw httpError(400, 'Choose at most 24 months');
    m++; if (m > 12) { m = 1; y++; }
  }
  const people = new Map();
  for (const month of months) {
    const v = monthView(month, { withDays: false });
    for (const l of v.lines) {
      const p = people.get(l.staffId) || { staffId: l.staffId, name: l.name, role: l.role, wageType: l.wageType, months: {} };
      p.months[month] = {
        status: v.status, paidDays: l.attendance.paidDays, absent: l.attendance.absent, lateMinutes: l.attendance.lateMinutes,
        earlyMinutes: l.attendance.earlyMinutes, otMinutes: l.attendance.otApprovedMinutes, gross: l.earnings.gross,
        overtime: l.earnings.overtime, deductions: l.deductions.total, net: l.net, paid: !!l.payment,
      };
      people.set(l.staffId, p);
    }
  }
  return { from: fromMonth, to: toMonth, months, people: [...people.values()] };
}

module.exports = {
  rangeView, salaryHistory, wageOn, dayRate,
  DAY_KINDS, HR_STATUSES, toMinutes, toClock, profile, hourlyRate, evaluateDay, staffMonth, monthView,
  setAdjustment, approveMonth, reopenMonth, payMonth, fixDay, decideOt, giveAdvance, updateAdvance, advancePeriod, migrateAdvancePeriods, halfView, payHalf, undoHalf, undoPayment, setHold, addCorrection, removeCorrection, bankSheet, paidOf, dueOf, paymentsOf, deleteAdvance, payslip, isLocked, getRun, monthInfo,
};
