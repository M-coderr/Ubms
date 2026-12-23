'use strict';
// Test attendance for trying out payroll: punches for every employee on days
// that have none yet. Every record is marked `testData: true`, so "remove"
// deletes exactly these and never a real punch. A backup is taken first.

const db = require('./db');
const engine = require('./payrollEngine');
const { httpError } = require('./auth');

const pad = (n) => String(n).padStart(2, '0');
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// small repeatable random numbers, so the same day gives the same punch
function rng(seed) {
  let h = 2166136261;
  for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; };
}

function staffIds() {
  const ids = new Set(db.list('payroll.staffSummary').map(s => s.staffId));
  for (const m of db.list('users.team')) ids.add(m.id);
  return [...ids].filter(id => {
    const m = db.get('users.team', id);
    if (m && (m.kind === 'kiosk' || m.role === 'gate_kiosk' || String(m.id).startsWith('KIOSK-'))) return false;
    return engine.profile(id).active;
  });
}

function fill(ctx, { from, to } = {}) {
  const start = from || '2026-10-01';
  const end = to || localDate(new Date(Date.now() - 24 * 3600 * 1000)); // up to yesterday
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end < start) throw httpError(400, 'Choose a valid date range');
  const backup = db.backup();
  const holidays = new Set(((require('./workflow').getSetting('holidays') || {}).list || []).map(h => h.date));
  const counts = { punches: 0, people: 0, skippedLocked: 0, kinds: {} };
  const ids = staffIds();
  db.tx(() => {
    for (const id of ids) {
      const p = engine.profile(id);
      let added = 0;
      for (let d = new Date(`${start}T12:00:00`); localDate(d) <= end; d.setDate(d.getDate() + 1)) {
        const date = localDate(d);
        const month = date.slice(0, 7);
        if (p.joinDate && date < p.joinDate) continue;
        if (p.leaveDate && date > p.leaveDate) continue;
        if (p.shift.weeklyOff.includes(d.getDay()) || holidays.has(date)) continue;
        if (engine.isLocked(month)) { counts.skippedLocked++; continue; }
        const run = engine.getRun(month);
        if (Number(date.slice(8)) <= 15 && run && run.half1 && run.half1[id]) continue; // 1–15 already paid
        const key = `${date}|${id}`;
        if (db.get('payroll.dailyAttendance', key)) continue; // never touch a real punch
        const r = rng(key);
        const x = r();
        const s = p.shift.start, e = p.shift.end;
        let kind, inM, outM;
        if (x < 0.06) kind = 'absent';
        else if (x < 0.14) { kind = 'late'; inM = s + 15 + Math.floor(r() * 46); outM = e + Math.floor(r() * 10); }
        else if (x < 0.19) { kind = 'early'; inM = s - 5 + Math.floor(r() * 8); outM = e - 20 - Math.floor(r() * 50); }
        else if (x < 0.22) { kind = 'half'; inM = s; outM = s + 180 + Math.floor(r() * 60); }
        else if (x < 0.29) { kind = 'overtime'; inM = s - 5 + Math.floor(r() * 8); outM = e + 60 + Math.floor(r() * 120); }
        else if (x < 0.30 && date >= end.slice(0, 7) + '-01') { kind = 'missed_out'; inM = s - 5 + Math.floor(r() * 10); outM = null; }
        else { kind = 'normal'; inM = s - 12 + Math.floor(r() * 20); outM = e + Math.floor(r() * 15); }
        counts.kinds[kind] = (counts.kinds[kind] || 0) + 1;
        if (kind === 'absent') continue; // absent = no punch
        db.put('payroll.dailyAttendance', {
          _id: key, date, staffId: id, staffName: p.name,
          checkIn: engine.toClock(inM), checkOut: outM === null ? '' : engine.toClock(outM),
          status: kind === 'half' ? 'Half Day' : 'Present', punchMethod: 'Test data', testData: true,
        }, ctx.username);
        added++;
      }
      if (added) counts.people++;
      counts.punches += added;
    }
    db.audit(ctx.username, 'test-data-fill', 'payroll', 'test-data', { by: ctx.name, from: start, to: end, punches: counts.punches, people: counts.people });
  });
  return { from: start, to: end, backup, ...counts };
}

function remove(ctx) {
  const rows = db.find('payroll.dailyAttendance', r => r.testData === true);
  db.tx(() => {
    for (const r of rows) db.remove('payroll.dailyAttendance', db.keyOf('payroll.dailyAttendance', r), ctx.username);
    db.audit(ctx.username, 'test-data-remove', 'payroll', 'test-data', { by: ctx.name, punches: rows.length });
  });
  return { removed: rows.length, lockedMonths: [...new Set(rows.map(r => r.date.slice(0, 7)))].filter(m => engine.isLocked(m)) };
}

function count() {
  const rows = db.find('payroll.dailyAttendance', r => r.testData === true);
  return { punches: rows.length, from: rows.reduce((a, r) => (!a || r.date < a ? r.date : a), null), to: rows.reduce((a, r) => (!a || r.date > a ? r.date : a), null) };
}

module.exports = { fill, remove, count };
