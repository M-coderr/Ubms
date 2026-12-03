'use strict';
// Wages, hourly cost rates, QR punch in/out and the staff member's own payslip.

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
// QR codes
// ---------------------------------------------------------------------------
const WINDOW_SEC = 30;

function site(siteId) {
  const s = (getSetting('punch').sites || []).find(x => x.id === siteId);
  if (!s) throw httpError(404, 'Unknown punch location');
  if (!s.secret) throw httpError(500, 'Punch location has no secret configured');
  return s;
}
const hmac = (secret, msg, len) => crypto.createHmac('sha256', secret).update(msg).digest('base64url').slice(0, len);

function rotatingToken(siteId, at = Date.now()) {
  const w = Math.floor(at / 1000 / WINDOW_SEC);
  return hmac(site(siteId).secret, `${siteId}|${w}`, 12);
}
function staticToken(siteId) {
  return hmac(site(siteId).secret, `${siteId}|static`, 16);
}

function verifyToken(siteId, token, at = Date.now()) {
  const s = site(siteId);
  const w = Math.floor(at / 1000 / WINDOW_SEC);
  // a code shown on the gate screen stays valid for about 2 minutes
  for (let i = 0; i <= 4; i++) if (hmac(s.secret, `${siteId}|${w - i}`, 12) === token) return 'rotating';
  if (s.allowStatic && staticToken(siteId) === token) return 'static';
  return null;
}

function distanceM(lat1, lng1, lat2, lng2) {
  const R = 6371000, toRad = (x) => x * Math.PI / 180;
  const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

// ---------------------------------------------------------------------------
// Punch in / out
// ---------------------------------------------------------------------------
function punch(ctx, { site: siteId, token, lat, lng, accuracy, userAgent }) {
  if (ctx.isCustomer) throw httpError(403, 'Customers cannot punch');
  const cfg = getSetting('punch');
  const s = site(siteId);
  const mode = verifyToken(siteId, String(token || ''));
  if (!mode) throw httpError(400, 'This QR code has expired. Scan the code on the gate screen again.');

  let distance = null, locationVerified = false;
  const hasFix = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && lat !== null && lng !== null;
  const siteHasLocation = s.lat !== null && s.lat !== undefined && s.lng !== null && s.lng !== undefined;
  if (siteHasLocation && hasFix) {
    distance = distanceM(Number(lat), Number(lng), Number(s.lat), Number(s.lng));
    const slack = Math.min(Number(accuracy) || 0, 100);
    locationVerified = distance <= (Number(s.radiusM) || 200) + slack;
  }
  const gpsNeeded = !!cfg.requireGps && siteHasLocation;
  if (gpsNeeded && !hasFix) throw httpError(400, 'Location is needed to punch. Allow location access and try again.');
  if (gpsNeeded && !locationVerified) throw httpError(403, `You are ${distance} m from ${s.name}. Punch only works inside the factory.`);

  return recordPunch(ctx, {
    method: mode === 'rotating' ? 'QR (gate screen)' : 'QR (printed)',
    siteId, siteName: s.name,
    lat: hasFix ? Number(lat) : null, lng: hasFix ? Number(lng) : null,
    accuracy: Number(accuracy) || null, distanceM: distance, locationVerified,
    device: String(userAgent || '').slice(0, 120),
  });
}

// Save one punch for ctx.profileId (QR, face kiosk…) and update attendance.
// The first punch of the day is IN, the next OUT, and so on.
function recordPunch(ctx, details, staff = { id: ctx.profileId, name: ctx.name }) {
  const cfg = getSetting('punch');
  return db.tx(() => {
    const now = new Date();
    const date = localDate(now);
    if (require('./payrollEngine').isLocked(date.slice(0, 7))) throw httpError(409, 'Payroll for this month is closed');
    const today = db.find('punches', p => p.staffId === staff.id && p.date === date)
      .sort((a, b) => a.at.localeCompare(b.at));
    const last = today[today.length - 1];
    const gapMin = Number(cfg.minMinutesBetweenPunches) || 2;
    if (last && now - new Date(last.at) < gapMin * 60000) {
      throw httpError(409, `Already punched ${last.type.toUpperCase()} at ${clock(new Date(last.at))}. Wait ${gapMin} minutes before punching again.`);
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
  staffProfile, hourlyRate, punch, recordPunch, rebuildAttendance, payslip, prevMonth,
  rotatingToken, staticToken, verifyToken, distanceM, localDate, clock, WINDOW_SEC,
};
