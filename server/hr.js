'use strict';
// Employee records: profile (joining date, bank/UPI), salary changes with an
// effective date, leave quotas / requests / balances, attendance correction
// requests from staff, and the change history of everything payroll-related.

const crypto = require('node:crypto');
const db = require('./db');
const { getSetting, round2 } = require('./workflow');
const { httpError } = require('./auth');
const engine = require('./payrollEngine');

const newId = (p) => `${p}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
const pad = (n) => String(n).padStart(2, '0');
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const WAGE_TYPES = ['Monthly Basis', 'Daily Basis', 'Piece-Rate Basis'];

function audit(ctx, action, staffId, detail = {}) {
  db.audit(ctx.username, action, 'payroll', staffId, { staffId, by: ctx.name, ...detail });
}

function staffRecord(staffId) {
  const s = db.get('payroll.staffSummary', staffId);
  const m = db.get('users.team', staffId);
  if (!s && !m) throw httpError(404, 'Employee not found');
  return { s: s || { staffId, name: m.name }, m };
}

// ---------------------------------------------------------------------------
// Profiles and salary
// ---------------------------------------------------------------------------
function employees() {
  const ids = new Set([...db.list('payroll.staffSummary').map(s => s.staffId), ...db.list('users.team').map(m => m.id)]);
  const today = localDate();
  return [...ids].map(id => {
    const s = db.get('payroll.staffSummary', id) || {};
    const m = db.get('users.team', id) || {};
    if (String(id).startsWith('KIOSK-')) return null;
    const p = engine.profile(id);
    const cur = engine.wageOn(p.history, today);
    const loans = db.find('payroll.loans', l => l.staffId === id && String(l.status || 'Active') === 'Active');
    const settlement = db.find('settlements', x => x.staffId === id)[0] || null;
    return {
      staffId: id, name: m.name || s.name || id, role: s.role || m.roleLabel || '', department: s.department || m.department || '',
      employeeType: s.employeeType || '', phone: m.phone || s.phone || '', email: m.email || '',
      active: m.status !== 'Inactive' && !s.leaveDate, joinDate: s.joinDate || null, leaveDate: s.leaveDate || null,
      shiftId: s.shiftId || null, shiftName: p.shift.name,
      wageType: cur.wageType, monthlySalary: Number(cur.monthlySalary) || 0, dailyWage: Number(cur.dailyWage) || 0, ratePerTag: Number(cur.ratePerTag) || 0,
      overtimeRatePerHour: Number(s.overtimeRatePerHour) || 0,
      salaryHistory: p.history, upcomingChange: p.history.find(h => h.from > today) || null,
      bank: s.bank || { accountName: '', accountNo: '', ifsc: '', bankName: '' }, upi: s.upi || '',
      loanBalance: round2(loans.reduce((a, l) => a + (Number(l.remainingBalance) || 0), 0)),
      advanceBalance: round2(db.find('advances', a => a.staffId === id).reduce((x, a) => x + a.amount - (a.recovered || 0), 0)),
      leave: leaveBalances(id, today),
      settlement: settlement ? { id: settlement.id, lastDay: settlement.lastDay, net: settlement.net } : null,
    };
  }).filter(Boolean).sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name));
}

function updateProfile(ctx, b) {
  const { s, m } = staffRecord(b.staffId);
  if (b.joinDate !== undefined && b.joinDate !== null && b.joinDate !== '' && !isDate(b.joinDate)) throw httpError(400, 'Joining date is not valid');
  if (b.bank && b.bank.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(String(b.bank.ifsc).trim())) throw httpError(400, 'IFSC should look like SBIN0001234');
  if (b.upi && !/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(String(b.upi).trim())) throw httpError(400, 'UPI ID should look like name@bank');
  return db.tx(() => {
    const next = { ...s };
    for (const k of ['joinDate', 'department', 'employeeType', 'shiftId']) if (b[k] !== undefined) next[k] = b[k] || null;
    if (b.overtimeRatePerHour !== undefined) next.overtimeRatePerHour = Number(b.overtimeRatePerHour) || 0;
    if (b.bank) next.bank = { accountName: String(b.bank.accountName || '').trim(), accountNo: String(b.bank.accountNo || '').replace(/\s/g, ''), ifsc: String(b.bank.ifsc || '').trim().toUpperCase(), bankName: String(b.bank.bankName || '').trim() };
    if (b.upi !== undefined) next.upi = String(b.upi || '').trim();
    if (next.shiftId) { const sh = db.get('payroll.shifts', next.shiftId); next.shiftName = sh ? sh.name : next.shiftName; }
    db.put('payroll.staffSummary', next, ctx.username);
    if (m && (b.phone !== undefined || b.department !== undefined)) db.put('users.team', { ...m, ...(b.phone !== undefined ? { phone: b.phone } : {}), ...(b.department !== undefined ? { department: b.department } : {}) }, ctx.username);
    const changed = Object.keys(b).filter(k => k !== 'staffId');
    audit(ctx, 'employee-profile', b.staffId, { changed: changed.map(k => (k === 'bank' ? 'bank details' : k)) });
    return next;
  });
}

function changeSalary(ctx, b) {
  const { s } = staffRecord(b.staffId);
  if (!isDate(b.from)) throw httpError(400, 'Choose the date the new salary starts');
  if (!WAGE_TYPES.includes(b.wageType)) throw httpError(400, 'Choose monthly, daily or piece rate');
  if (engine.isLocked(b.from.slice(0, 7))) throw httpError(409, `Payroll for ${b.from.slice(0, 7)} is approved; choose a start date in an open month`);
  const entry = {
    from: b.from, wageType: b.wageType,
    monthlySalary: b.wageType === 'Monthly Basis' ? Number(b.monthlySalary) || 0 : 0,
    dailyWage: b.wageType === 'Daily Basis' ? Number(b.dailyWage) || 0 : 0,
    ratePerTag: Number(b.ratePerTag) || 0,
    note: b.note || '', by: ctx.name, at: new Date().toISOString(),
  };
  if (entry.wageType === 'Monthly Basis' && !(entry.monthlySalary > 0)) throw httpError(400, 'Enter the monthly salary');
  if (entry.wageType === 'Daily Basis' && !(entry.dailyWage > 0)) throw httpError(400, 'Enter the daily wage');
  return db.tx(() => {
    const history = engine.salaryHistory(b.staffId).filter(h => h.from !== entry.from);
    const prev = engine.wageOn(history, b.from);
    history.push(entry);
    history.sort((x, y) => x.from.localeCompare(y.from));
    const next = { ...s, salaryHistory: history };
    if (entry.from <= localDate()) Object.assign(next, { wageType: entry.wageType, monthlySalary: entry.monthlySalary, dailyWage: entry.dailyWage, ratePerTag: entry.ratePerTag });
    db.put('payroll.staffSummary', next, ctx.username);
    audit(ctx, 'salary-change', b.staffId, { from: entry.from, before: prev ? `${prev.wageType} ${prev.monthlySalary || prev.dailyWage || prev.ratePerTag}` : null, after: `${entry.wageType} ${entry.monthlySalary || entry.dailyWage || entry.ratePerTag}`, note: entry.note });
    return history;
  });
}

function removeSalaryChange(ctx, staffId, from) {
  const { s } = staffRecord(staffId);
  if (engine.isLocked(String(from).slice(0, 7))) throw httpError(409, 'That month is approved');
  return db.tx(() => {
    const history = engine.salaryHistory(staffId).filter(h => h.from !== from);
    if (!history.length) throw httpError(400, 'At least one salary must remain');
    const cur = engine.wageOn(history, localDate());
    db.put('payroll.staffSummary', { ...s, salaryHistory: history, wageType: cur.wageType, monthlySalary: cur.monthlySalary, dailyWage: cur.dailyWage, ratePerTag: cur.ratePerTag }, ctx.username);
    audit(ctx, 'salary-change-removed', staffId, { from });
    return history;
  });
}

// ---------------------------------------------------------------------------
// Leave
// ---------------------------------------------------------------------------
function policy() {
  return getSetting('leave_policy');
}

function leaveYear(date) {
  const start = Number(policy().yearStartMonth) || 4;
  const [y, m] = date.split('-').map(Number);
  const fy = m >= start ? y : y - 1;
  const from = `${fy}-${pad(start)}-01`;
  const end = new Date(fy + 1, start - 1, 0);
  return { from, to: localDate(end), label: start === 1 ? String(fy) : `${fy}-${String(fy + 1).slice(2)}` };
}

const LEAVE_STATUS = (t) => (t.paid ? 'paid_leave' : 'unpaid_leave');
function typeOf(key) {
  const t = (policy().types || []).find(x => x.key === key);
  if (!t) throw httpError(400, 'Unknown leave type');
  return t;
}
// leave recorded on a day without a type (e.g. marked from Monthly Payroll)
const defaultType = (hrStatus) => {
  const types = policy().types || [];
  const paid = hrStatus === 'paid_leave';
  return (types.find(t => !!t.paid === paid) || {}).key;
};

function leaveBalances(staffId, date = localDate()) {
  const yr = leaveYear(date);
  const s = db.get('payroll.staffSummary', staffId) || {};
  const rows = db.find('payroll.dailyAttendance', r => r.staffId === staffId && r.date >= yr.from && r.date <= yr.to && ['paid_leave', 'unpaid_leave'].includes(r.hrStatus));
  const pending = db.find('leave_requests', q => q.staffId === staffId && q.status === 'pending' && q.from <= yr.to && q.to >= yr.from);
  return {
    year: yr,
    types: (policy().types || []).map(t => {
      let quota = t.perYear === null || t.perYear === undefined || t.perYear === '' ? null : Number(t.perYear);
      // joined during the year: quota for the remaining months only
      if (quota !== null && s.joinDate && s.joinDate > yr.from) {
        const [jy, jm] = s.joinDate.split('-').map(Number);
        const [ty, tm] = yr.to.split('-').map(Number);
        const monthsLeft = (ty - jy) * 12 + (tm - jm) + 1;
        quota = Math.floor(quota * Math.max(0, Math.min(12, monthsLeft)) / 12 * 2) / 2;
      }
      const used = rows.filter(r => (r.leaveType || defaultType(r.hrStatus)) === t.key).length;
      const pend = pending.filter(q => q.type === t.key).reduce((a, q) => a + q.days, 0);
      return { key: t.key, name: t.name, paid: !!t.paid, quota, used, pending: pend, left: quota === null ? null : round2(quota - used) };
    }),
  };
}

// Working days between two dates for this person (weekly offs and holidays skipped).
function workingDays(staffId, from, to) {
  const p = engine.profile(staffId);
  const hol = new Set((getSetting('holidays').list || []).map(h => h.date));
  const out = [];
  const d = new Date(`${from}T12:00:00`);
  const end = new Date(`${to}T12:00:00`);
  while (d <= end) {
    const ds = localDate(d);
    if (!p.shift.weeklyOff.includes(d.getDay()) && !hol.has(ds)) out.push(ds);
    d.setDate(d.getDate() + 1);
  }
  return out;
}

function requestLeave(ctx, b, { forStaff } = {}) {
  const staffId = forStaff ? b.staffId : ctx.profileId;
  staffRecord(staffId);
  if (!isDate(b.from) || !isDate(b.to || b.from)) throw httpError(400, 'Choose the dates');
  const to = b.to || b.from;
  if (to < b.from) throw httpError(400, 'End date is before start date');
  const t = typeOf(b.type);
  const days = workingDays(staffId, b.from, to);
  if (!days.length) throw httpError(400, 'Those dates are all weekly offs or holidays');
  if (days.length > 60) throw httpError(400, 'At most 60 days in one request');
  const overlap = db.find('leave_requests', q => q.staffId === staffId && ['pending', 'approved'].includes(q.status) && q.from <= to && q.to >= b.from);
  if (overlap.length) throw httpError(409, `Already requested: ${overlap[0].from} to ${overlap[0].to}`);
  if (t.paid) {
    const bal = leaveBalances(staffId, b.from).types.find(x => x.key === t.key);
    if (bal.left !== null && bal.left - bal.pending < days.length) throw httpError(400, `Only ${Math.max(0, bal.left - bal.pending)} ${t.name} day(s) left this year. Ask for Leave without pay for the rest.`);
  }
  const member = db.get('users.team', staffId) || {};
  const req = {
    id: newId('LVR'), staffId, name: member.name || staffId, type: t.key, typeName: t.name, paid: !!t.paid,
    from: b.from, to, days: days.length, dates: days, reason: String(b.reason || '').slice(0, 300),
    status: 'pending', requestedBy: ctx.name, requestedAt: new Date().toISOString(),
  };
  db.tx(() => db.put('leave_requests', req, ctx.username));
  audit(ctx, 'leave-request', staffId, { type: t.key, from: req.from, to: req.to, days: req.days });
  if (forStaff && b.approve) return decideLeave(ctx, req.id, { decision: 'approve', note: b.note || 'Entered by HR' });
  return req;
}

function decideLeave(ctx, id, { decision, note }) {
  const req = db.get('leave_requests', id);
  if (!req) throw httpError(404, 'Request not found');
  if (req.status !== 'pending') throw httpError(409, `Request is already ${req.status}`);
  if (!['approve', 'reject'].includes(decision)) throw httpError(400, 'decision must be approve or reject');
  return db.tx(() => {
    let applied = [];
    if (decision === 'approve') {
      const locked = req.dates.find(d => engine.isLocked(d.slice(0, 7)));
      if (locked) throw httpError(409, `Payroll for ${locked.slice(0, 7)} is approved; leave cannot be added there`);
      if (req.paid) {
        const bal = leaveBalances(req.staffId, req.from).types.find(x => x.key === req.type);
        if (bal.left !== null && bal.left < req.days) throw httpError(400, `Only ${bal.left} ${req.typeName} day(s) left this year`);
      }
      const p = engine.profile(req.staffId);
      for (const date of req.dates) {
        const key = `${date}|${req.staffId}`;
        const row = db.get('payroll.dailyAttendance', key);
        if (row && row.checkIn && !row.hrStatus) continue; // came to work that day
        db.put('payroll.dailyAttendance', {
          ...(row || { _id: key, date, staffId: req.staffId, name: p.name, role: p.role, shiftName: p.shift.name }),
          hrStatus: req.paid ? 'paid_leave' : 'unpaid_leave', leaveType: req.type, leaveRequestId: req.id,
          status: req.typeName, hrNote: req.reason ? `Leave: ${req.reason}` : 'Leave', hrBy: ctx.name, hrAt: new Date().toISOString(),
        }, ctx.username);
        applied.push(date);
      }
    }
    const next = { ...req, status: decision === 'approve' ? 'approved' : 'rejected', appliedDates: applied, decidedBy: ctx.name, decidedAt: new Date().toISOString(), decisionNote: note || '' };
    db.put('leave_requests', next, ctx.username);
    audit(ctx, `leave-${next.status}`, req.staffId, { type: req.type, from: req.from, to: req.to, days: applied.length || req.days, note });
    return next;
  });
}

function cancelLeave(ctx, id, { asHr }) {
  const req = db.get('leave_requests', id);
  if (!req) throw httpError(404, 'Request not found');
  if (!asHr && req.staffId !== ctx.profileId) throw httpError(403, 'Not your request');
  if (!asHr && req.status !== 'pending') throw httpError(409, 'Ask HR to cancel approved leave');
  if (!['pending', 'approved'].includes(req.status)) throw httpError(409, `Request is ${req.status}`);
  return db.tx(() => {
    if (req.status === 'approved') {
      for (const date of req.appliedDates || []) {
        if (engine.isLocked(date.slice(0, 7))) throw httpError(409, `Payroll for ${date.slice(0, 7)} is approved`);
        const key = `${date}|${req.staffId}`;
        const row = db.get('payroll.dailyAttendance', key);
        if (row && row.leaveRequestId === req.id) {
          const { hrStatus, leaveType, leaveRequestId, ...rest } = row;
          if (rest.checkIn || rest.checkOut) db.put('payroll.dailyAttendance', { ...rest, status: 'Present', hrNote: 'Leave cancelled' }, ctx.username);
          else db.remove('payroll.dailyAttendance', key, ctx.username);
        }
      }
    }
    const next = { ...req, status: 'cancelled', cancelledBy: ctx.name, cancelledAt: new Date().toISOString() };
    db.put('leave_requests', next, ctx.username);
    audit(ctx, 'leave-cancelled', req.staffId, { from: req.from, to: req.to });
    return next;
  });
}

// ---------------------------------------------------------------------------
// Attendance correction requests (e.g. "forgot to punch out at 6:10 PM")
// ---------------------------------------------------------------------------
function requestCorrection(ctx, b) {
  if (!isDate(b.date)) throw httpError(400, 'Choose the date');
  const today = localDate();
  if (b.date >= today) throw httpError(400, 'Corrections are for past days');
  const age = (new Date(today) - new Date(b.date)) / 86400000;
  if (age > 45) throw httpError(400, 'Too old; speak to HR');
  if (engine.isLocked(b.date.slice(0, 7))) throw httpError(409, 'Payroll for that month is already closed');
  if (!b.checkIn && !b.checkOut) throw httpError(400, 'Enter the IN or OUT time');
  for (const t of [b.checkIn, b.checkOut]) if (t && engine.toMinutes(t) === null) throw httpError(400, `Time "${t}" is not valid`);
  const dup = db.find('attendance_requests', q => q.staffId === ctx.profileId && q.date === b.date && q.status === 'pending');
  if (dup.length) throw httpError(409, 'You already asked for this day');
  const row = db.get('payroll.dailyAttendance', `${b.date}|${ctx.profileId}`) || {};
  const req = {
    id: newId('ATR'), staffId: ctx.profileId, name: ctx.name, date: b.date,
    current: { checkIn: row.checkIn || null, checkOut: row.checkOut || null },
    checkIn: b.checkIn ? engine.toClock(engine.toMinutes(b.checkIn)) : null,
    checkOut: b.checkOut ? engine.toClock(engine.toMinutes(b.checkOut)) : null,
    reason: String(b.reason || '').slice(0, 300), status: 'pending', requestedAt: new Date().toISOString(),
  };
  db.tx(() => db.put('attendance_requests', req, ctx.username));
  audit(ctx, 'correction-request', ctx.profileId, { date: req.date, checkIn: req.checkIn, checkOut: req.checkOut });
  return req;
}

function decideCorrection(ctx, id, { decision, note }) {
  const req = db.get('attendance_requests', id);
  if (!req) throw httpError(404, 'Request not found');
  if (req.status !== 'pending') throw httpError(409, `Request is already ${req.status}`);
  if (!['approve', 'reject'].includes(decision)) throw httpError(400, 'decision must be approve or reject');
  return db.tx(() => {
    if (decision === 'approve') {
      engine.fixDay(ctx, {
        staffId: req.staffId, date: req.date,
        ...(req.checkIn ? { checkIn: req.checkIn } : {}), ...(req.checkOut ? { checkOut: req.checkOut } : {}),
        note: `Staff request${req.reason ? `: ${req.reason}` : ''}`,
      });
    }
    const next = { ...req, status: decision === 'approve' ? 'approved' : 'rejected', decidedBy: ctx.name, decidedAt: new Date().toISOString(), decisionNote: note || '' };
    db.put('attendance_requests', next, ctx.username);
    audit(ctx, `correction-${next.status}`, req.staffId, { date: req.date, note });
    return next;
  });
}

// Days in the last 31 where the person punched IN but not OUT and has not
// asked for a correction yet.
function missedPunches(staffId) {
  const today = localDate();
  const from = localDate(new Date(Date.now() - 31 * 86400000));
  const asked = new Set(db.find('attendance_requests', q => q.staffId === staffId && q.status === 'pending').map(q => q.date));
  return db.find('payroll.dailyAttendance', r => r.staffId === staffId && r.date >= from && r.date < today && r.checkIn && engine.toMinutes(r.checkOut) === null && !r.hrStatus)
    .filter(r => !asked.has(r.date) && !engine.isLocked(r.date.slice(0, 7)))
    .map(r => ({ date: r.date, checkIn: r.checkIn }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

function requestsView(staffId) {
  const mine = (q) => !staffId || q.staffId === staffId;
  return {
    leave: db.list('leave_requests').filter(mine),
    corrections: db.list('attendance_requests').filter(mine),
  };
}

// ---------------------------------------------------------------------------
// Change history
// ---------------------------------------------------------------------------
const ACTION_TEXT = {
  'attendance-fix': 'Attendance changed', 'payroll-approve': 'Payroll month approved', 'payroll-reopen': 'Payroll month reopened',
  'payroll-paid': 'Salaries marked paid', 'test-data-fill': 'Test attendance added', 'test-data-remove': 'Test attendance removed', 'payroll-payment-undo': 'Salary payment taken back', 'payroll-hold': 'Salary put on hold', 'payroll-release': 'Salary hold released', 'payroll-arrears': 'Arrears added', 'payroll-recovery': 'Recovery added', 'payroll-correction-delete': 'Arrears / recovery removed', 'payroll-half-paid': '1–15 salary paid', 'payroll-half-undo': '1–15 payment taken back', 'payroll-adjust': 'Bonus / deduction changed', 'ot-decision': 'Overtime decided',
  'advance': 'Salary advance given', 'advance-edit': 'Salary advance changed', 'advance-delete': 'Salary advance deleted', 'employee-profile': 'Employee details changed', 'salary-change': 'Salary changed',
  'salary-change-removed': 'Salary change removed', 'leave-request': 'Leave requested', 'leave-approved': 'Leave approved',
  'leave-rejected': 'Leave rejected', 'leave-cancelled': 'Leave cancelled', 'correction-request': 'Correction requested',
  'correction-approved': 'Correction approved', 'correction-rejected': 'Correction rejected', 'settlement': 'Full & final settlement',
  'face-enroll': 'Face registered', 'face-delete': 'Face data deleted', 'sync': 'Changed on an older screen',
};

function history({ from, to, staffId, limit = 500 }) {
  let sql = `SELECT at, who, action, coll, doc_id, detail FROM audit WHERE (coll = 'payroll' OR coll LIKE 'payroll.%' OR coll IN ('payroll_runs','faces','advances')) AND NOT (coll = 'advances' AND action = 'delete') `;
  const args = [];
  if (from) { sql += 'AND at >= ? '; args.push(`${from}T00:00:00`); }
  if (to) { sql += 'AND at <= ? '; args.push(`${to}T23:59:59.999`); }
  sql += 'ORDER BY id DESC LIMIT ?';
  args.push(Math.min(2000, Number(limit) || 500));
  const names = new Map(db.list('users.team').map(m => [m.id, m.name]));
  return db.raw().prepare(sql).all(...args).map(r => {
    const detail = r.detail ? JSON.parse(r.detail) : {};
    const sid = detail.staffId || (String(r.doc_id || '').includes('|') ? String(r.doc_id).split('|')[1] : r.coll === 'faces' ? r.doc_id : null);
    return { at: r.at, who: detail.by || r.who, action: r.action, text: ACTION_TEXT[r.action] || r.action, staffId: sid, name: names.get(sid) || sid || '', ref: r.doc_id, detail };
  }).filter(x => !staffId || x.staffId === staffId);
}

module.exports = {
  WAGE_TYPES, employees, updateProfile, changeSalary, removeSalaryChange,
  policy, leaveYear, leaveBalances, workingDays, requestLeave, decideLeave, cancelLeave,
  requestCorrection, decideCorrection, missedPunches, requestsView, history,
};
