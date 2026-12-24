'use strict';
// Wages, hourly cost rates, punch in/out (face kiosk) and the staff member's own payslip.

const crypto = require('node:crypto');
const db = require('./db');
const { getSetting, round2 } = require('./workflow');
const { httpError } = require('./auth');

// ---------------------------------------------------------------------------
// Staff wage profile
// ---------------------------------------------------------------------------
function staffProfile(staffId) {
  const member = db.get('users.team', staffId) || {};
  const pay = db.get('payroll.staffSummary', staffId) || {};
  const shift = db.get('payroll.shifts', pay.shiftId || member.shiftId) || db.list('payroll.shifts')[0] || {};
  const rules = getSetting('payroll_rules');
  const monthlySalary = Number(pay.monthlySalary) || 0;
  const dailyWage = Number(pay.dailyWage) || Number(shift.dailyWage) || 0;
  const wageType = pay.wageType
    || (shift.shiftType === 'Daily Basis' ? 'Daily Basis'
      : monthlySalary > 0 ? 'Monthly Basis'
        : dailyWage > 0 ? 'Daily Basis' : 'Piece-Rate Basis');
  return {
    staffId,
    name: member.name || pay.name || staffId,
    role: pay.role || member.roleLabel || member.role || '',
    department: pay.department || member.department || '',
    employeeType: pay.employeeType || '',
    shift,
    wageType,
    monthlySalary,
    dailyWage,
    workingDays: Number(pay.workingDays) || rules.defaultWorkingDays || 26,
    standardHours: Number(shift.standardHours) || rules.standardHours || 8,
    overtimeRatePerHour: Number(pay.overtimeRatePerHour) || Number(shift.overtimeRatePerHour) || 0,
    ratePerTag: Number(pay.ratePerTag) || 0,
  };
}

// Cost of one hour of this person's time, from their salary (see payrollEngine).
function hourlyRate(staffId, date) {
  return require('./payrollEngine').hourlyRate(staffId, date);
}

// ---------------------------------------------------------------------------
// Time helpers (server runs in the factory's time zone, see index.js)
// ---------------------------------------------------------------------------
const pad = (n) => String(n).padStart(2, '0');
function localDate(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function clock(d) {
  let h = d.getHours(); const m = d.getMinutes();
  const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return `${pad(h)}:${pad(m)} ${ap}`;
}
function parseClock(str) {
  const m = String(str || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!m) return null;
  let h = Number(m[1]);
  const ap = m[3] ? m[3].toUpperCase() : null;
  if (ap === 'PM' && h < 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  return h * 60 + Number(m[2]);
}

// ---------------------------------------------------------------------------
// Punch in / out
// ---------------------------------------------------------------------------
// Save one punch for ctx.profileId (face kiosk) and update attendance.
// The first punch of the day is IN, the next OUT, and so on.
/** Shortest time between two punches of one person, in seconds. */
function punchGapSeconds(cfg = getSetting('punch')) {
  const s = Number(cfg.minSecondsBetweenPunches);
  if (s > 0) return Math.round(s);
  return Math.round((Number(cfg.minMinutesBetweenPunches) || 2) * 60);
}

function recordPunch(ctx, details, staff = { id: ctx.profileId, name: ctx.name }) {
  const cfg = getSetting('punch');
  return db.tx(() => {
    const now = new Date();
    const date = localDate(now);
    if (require('./payrollEngine').isLocked(date.slice(0, 7))) throw httpError(409, 'Payroll for this month is closed');
    const today = db.find('punches', p => p.staffId === staff.id && p.date === date)
      .sort((a, b) => a.at.localeCompare(b.at));
    const last = today[today.length - 1];
    const gapSec = punchGapSeconds(cfg);
    if (last && now - new Date(last.at) < gapSec * 1000) {
      const wait = gapSec < 60 ? `${gapSec} seconds` : `${Math.round(gapSec / 60)} minutes`;
      throw httpError(409, `Already punched ${last.type.toUpperCase()} at ${clock(new Date(last.at))}. Wait ${wait} before punching again.`);
    }
    const type = last && last.type === 'in' ? 'out' : 'in';
    const rec = {
      id: `PUN-${now.getTime()}-${crypto.randomBytes(3).toString('hex')}`,
      staffId: staff.id, name: staff.name, type, at: now.toISOString(), date,
      ...details,
    };
    db.put('punches', rec, ctx.username);
    const attendance = rebuildAttendance(staff.id, date);
    return { punch: rec, attendance };
  });
}

// Write the day's punches into the attendance register row the payroll
// screens already use.
function rebuildAttendance(staffId, date) {
  const punches = db.find('punches', p => p.staffId === staffId && p.date === date).sort((a, b) => a.at.localeCompare(b.at));
  const prof = staffProfile(staffId);
  const key = `${date}|${staffId}`;
  const existing = db.get('payroll.dailyAttendance', key) || {};
  if (!punches.length) return existing;
  const firstIn = punches.find(p => p.type === 'in');
  const lastOut = [...punches].reverse().find(p => p.type === 'out');
  // worked minutes = sum of in→out pairs
  let mins = 0, openIn = null;
  for (const p of punches) {
    if (p.type === 'in') openIn = p;
    else if (openIn) { mins += (new Date(p.at) - new Date(openIn.at)) / 60000; openIn = null; }
  }
  const shift = prof.shift || {};
  const breakMin = lastOut ? Number(shift.breakMinutes) || 0 : 0;
  const hours = round2(Math.max(0, mins - (mins > 300 ? breakMin : 0)) / 60);
  const ot = round2(Math.max(0, hours - prof.standardHours));
  let status = 'Present';
  const start = parseClock(shift.startTime);
  if (firstIn && start !== null) {
    const d = new Date(firstIn.at);
    if (d.getHours() * 60 + d.getMinutes() > start + (Number(shift.gracePeriodMinutes) || 0)) status = 'Late';
  }
  if (lastOut && hours > 0 && hours < (Number(shift.halfDayMinHours) || 4)) status = 'Half Day';
  const last = punches[punches.length - 1];
  const row = {
    ...existing,
    _id: key, date, staffId, name: prof.name, role: prof.role, employeeType: prof.employeeType,
    shiftId: shift.shiftId || existing.shiftId || null, shiftName: shift.name || existing.shiftName || null,
    status,
    checkIn: firstIn ? clock(new Date(firstIn.at)) : existing.checkIn || null,
    checkOut: lastOut ? clock(new Date(lastOut.at)) : null,
    hoursWorked: hours,
    overtime: `${ot} hrs`,
    punchMethod: last.method,
    device: last.device,
    location: `${last.siteName || 'Gate'}${last.locationVerified ? ' (Verified GPS)' : last.lat !== null && last.lat !== undefined ? ` (${last.distanceM} m away)` : ''}`,
    locationVerified: punches.every(p => p.locationVerified),
    punches: punches.map(p => ({ type: p.type, at: p.at })),
  };
  db.put('payroll.dailyAttendance', row, 'punch');
  return row;
}

// ---------------------------------------------------------------------------
// Monthly payslip for one person: worked out by the payroll engine
// ---------------------------------------------------------------------------
function payslip(staffId, month) {
  return require('./payrollEngine').payslip(staffId, month);
}

function prevMonth(month) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

module.exports = {
  staffProfile, hourlyRate, recordPunch, punchGapSeconds, rebuildAttendance, payslip, prevMonth, localDate, clock,
};
