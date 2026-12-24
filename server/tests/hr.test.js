'use strict';
// Employees, salary changes, sandwich rule, leave, corrections, settlement, history.
process.env.UBMS_DB = ':memory:';
process.env.UBMS_OWNER_PASSWORD = 'owner-pass-1';
process.env.TZ = 'Asia/Kolkata';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../app');
const db = require('../db');
const engine = require('../payrollEngine');

let server, base, owner, worker, workerId, workerPw;
const pad = (n) => String(n).padStart(2, '0');
const ld = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ld(d); };

function client() {
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', 'X-Ubms': '1', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    let data = null; try { data = await res.json(); } catch (e) {}
    return { status: res.status, data };
  };
  return { get: (u) => call('GET', u), post: (u, b) => call('POST', u, b ?? {}) };
}
async function signIn(u, p, np) {
  const c = client();
  const r = await c.post('/api/auth/login', { username: u, password: p });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  if (r.data.me.mustChange) assert.equal((await c.post('/api/auth/change-password', { oldPassword: p, newPassword: np })).status, 200);
  return c;
}
function attend(id, date, i, o) { db.put('payroll.dailyAttendance', { _id: `${date}|${id}`, date, staffId: id, checkIn: i, checkOut: o, status: 'Present' }); }
const NOV = '2026-11'; const SUN = [1, 8, 15, 22, 29];

test.before(async () => {
  app.init();
  server = http.createServer(app.handle);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  owner = await signIn('meet', 'owner-pass-1', 'owner-new-1');
  db.put('payroll.shifts', { shiftId: 'SH-T', name: 'Test shift', startTime: '09:00 AM', endTime: '06:00 PM', standardHours: 8, breakMinutes: 60, gracePeriodMinutes: 10, halfDayMinHours: 4.5 });
  const a = await owner.post('/api/admin/staff', { name: 'Ravi Worker', role: 'staff', wageType: 'Monthly Basis', monthlySalary: 30000, shiftId: 'SH-T', username: 'ravi' });
  workerId = a.data.member.id; workerPw = a.data.login.password;
  worker = await signIn('ravi', workerPw, 'ravi-new-1');
  for (let d = 1; d <= 30; d++) if (!SUN.includes(d)) attend(workerId, `${NOV}-${pad(d)}`, '09:00 AM', '06:00 PM');
});
test.after(() => { server.close(); db.close(); });

test('profile: joining date, bank and UPI are validated and saved', async () => {
  const bad = await owner.post('/api/hr/profile', { staffId: workerId, bank: { ifsc: 'WRONG' } });
  assert.equal(bad.status, 400);
  const ok = await owner.post('/api/hr/profile', { staffId: workerId, joinDate: '2026-10-01', bank: { accountName: 'Ravi', accountNo: '1234 5678 90', ifsc: 'sbin0001234', bankName: 'SBI' }, upi: 'ravi@okaxis', phone: '9800000000' });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  const e = (await owner.get('/api/hr/employees')).data.employees.find(x => x.staffId === workerId);
  assert.equal(e.bank.accountNo, '1234567890');
  assert.equal(e.bank.ifsc, 'SBIN0001234');
  assert.equal(e.joinDate, '2026-10-01');
  assert.equal((await worker.get('/api/hr/employees')).status, 403, 'staff cannot see others');
});

test('salary raise from the 16th: each part of the month at its own rate', async () => {
  const r = await owner.post('/api/hr/salary', { staffId: workerId, from: `${NOV}-16`, wageType: 'Monthly Basis', monthlySalary: 36000, note: 'Annual raise' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const l = engine.staffMonth(workerId, NOV);
  assert.equal(l.attendance.paidDays, 30);
  assert.equal(l.earnings.base, 15 * 1000 + 15 * 1200);
  assert.equal(l.salaryChangedInMonth, true);
  assert.equal(l.monthlySalary, 36000);
  // costing hourly rate follows the date
  assert.equal(engine.hourlyRate(workerId, new Date(`${NOV}-10T12:00:00`)), 125);
  assert.equal(engine.hourlyRate(workerId, new Date(`${NOV}-20T12:00:00`)), 150);
});

test('sandwich rule (off by default): Sunday unpaid when absent Saturday and Monday', async () => {
  db.remove('payroll.dailyAttendance', `${NOV}-07|${workerId}`);
  db.remove('payroll.dailyAttendance', `${NOV}-09|${workerId}`);
  let l = engine.staffMonth(workerId, NOV);
  assert.equal(l.attendance.paidDays, 28, 'rule off: Sunday still paid');
  await owner.post('/api/settings/payroll_rules', { sandwichRule: true });
  l = engine.staffMonth(workerId, NOV);
  assert.equal(l.attendance.paidDays, 27);
  assert.equal(l.attendance.sandwich, 1);
  assert.equal(l.days.find(d => d.date === `${NOV}-08`).sandwich, true);
  await owner.post('/api/settings/payroll_rules', { sandwichRule: false });
  attend(workerId, `${NOV}-07`, '09:00 AM', '06:00 PM');
  attend(workerId, `${NOV}-09`, '09:00 AM', '06:00 PM');
});

test('leave: quota pro-rated for joining date, request from phone, HR approves', async () => {
  // uBMS ships with no paid leave (only Sundays paid); a company can still add paid types
  assert.deepEqual((await owner.get('/api/settings')).data.leave_policy.types.map(t => t.paid), [false]);
  await owner.post('/api/settings/leave_policy', { yearStartMonth: 4, types: [
    { key: 'PL', name: 'Paid leave', paid: true, perYear: 12, encash: true },
    { key: 'LWP', name: 'Leave (no pay)', paid: false, perYear: null, encash: false }] });
  const lv = await worker.get('/api/me/leave');
  assert.equal(lv.status, 200);
  const pl = lv.data.balances.types.find(t => t.key === 'PL');
  // joined 1 Oct; leave year April–March → 6 of 12 months left → 6 days
  assert.equal(pl.quota, 6);
  // two working days next week
  let from = addDays(7);
  while ([0].includes(new Date(`${from}T12:00:00`).getDay())) from = addDays(8);
  const to = from;
  const tooMany = await worker.post('/api/me/leave', { type: 'PL', from: addDays(7), to: addDays(40), reason: 'trip' });
  assert.equal(tooMany.status, 400);
  assert.match(tooMany.data.error, /left this year/);
  const req = await worker.post('/api/me/leave', { type: 'PL', from, to, reason: 'Family function' });
  assert.equal(req.status, 200, JSON.stringify(req.data));
  assert.equal(req.data.days, 1);
  assert.equal((await worker.post('/api/me/leave', { type: 'LWP', from, to })).status, 409, 'overlap refused');
  const bal = (await worker.get('/api/me/leave')).data.balances.types.find(t => t.key === 'PL');
  assert.equal(bal.pending, 1);
  const ok = await owner.post(`/api/hr/leave/${req.data.id}/decide`, { decision: 'approve' });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  const row = db.get('payroll.dailyAttendance', `${from}|${workerId}`);
  assert.equal(row.hrStatus, 'paid_leave');
  assert.equal(row.leaveType, 'PL');
  const after = (await worker.get('/api/me/leave')).data.balances.types.find(t => t.key === 'PL');
  assert.equal(after.used, 1);
  assert.equal(after.left, 5);
  // HR cancels → day cleared
  assert.equal((await owner.post(`/api/hr/leave/${req.data.id}/cancel`)).status, 200);
  assert.equal(db.get('payroll.dailyAttendance', `${from}|${workerId}`), null);
  // HR enters leave directly (approved at once)
  const direct = await owner.post('/api/hr/leave', { staffId: workerId, type: 'LWP', from, to, approve: true, reason: 'No call' });
  assert.equal(direct.data.status, 'approved');
  assert.equal(db.get('payroll.dailyAttendance', `${from}|${workerId}`).hrStatus, 'unpaid_leave');
});

test('missed OUT punch: reminder, staff asks for correction, HR approves', async () => {
  const day = addDays(-1);
  attend(workerId, day, '09:00 AM', null);
  const sum = await worker.get('/api/me/summary');
  assert.ok(sum.data.missedPunches.some(m => m.date === day));
  const r = await worker.post('/api/me/correction', { date: day, checkOut: '18:10', reason: 'Forgot to punch out' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await worker.get('/api/me/summary')).data.missedPunches.some(m => m.date === day), false, 'reminder gone once asked');
  assert.equal((await worker.post('/api/me/correction', { date: addDays(1), checkOut: '18:00' })).status, 400, 'future day refused');
  const d = await owner.post(`/api/hr/correction/${r.data.id}/decide`, { decision: 'approve' });
  assert.equal(d.status, 200, JSON.stringify(d.data));
  const row = db.get('payroll.dailyAttendance', `${day}|${workerId}`);
  assert.equal(row.checkOut, '06:10 PM');
  assert.match(row.hrNote, /Staff request/);
});

test('full & final: wages to last day, leave encashment, loan and advance recovered, login closed', async () => {
  db.put('payroll.loans', { loanId: 'L-R', staffId: workerId, staffName: 'Ravi Worker', principalAmount: 10000, disbursedDate: '2026-10-05', monthlyEmi: 2000, totalRepaid: 2000, remainingBalance: 8000, status: 'Active', repaymentHistory: [] });
  await owner.post('/api/payroll/advances', { staffId: workerId, amount: 1500, date: `${NOV}-10`, mode: 'Cash' });
  const pv = await owner.post('/api/hr/settlement/preview', { staffId: workerId, lastDay: `${NOV}-20`, encashLeave: true, deductions: [{ label: 'Uniform', amount: 500 }] });
  assert.equal(pv.status, 200, JSON.stringify(pv.data));
  assert.deepEqual(pv.data.months, [NOV]);
  // 1–15 at 1000/day (15 days incl. Sundays) + 16–20 at 1200/day (5 days)
  assert.equal(pv.data.wages, 15 * 1000 + 5 * 1200);
  assert.equal(pv.data.encashDays, 6);
  assert.equal(pv.data.encash, 6 * 1200);
  assert.equal(pv.data.loanBalance, 8000);
  assert.equal(pv.data.advanceBalance, 1500);
  assert.equal(pv.data.net, 21000 + 7200 - 8000 - 1500 - 500);
  const ok = await owner.post('/api/hr/settlement', { staffId: workerId, lastDay: `${NOV}-20`, encashLeave: true, deductions: [{ label: 'Uniform', amount: 500 }], reason: 'Resigned', mode: 'Bank Transfer', date: '2026-12-02' });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(db.get('payroll.loans', 'L-R').status, 'Closed');
  assert.equal(db.list('advances').find(a => a.staffId === workerId).status, 'recovered');
  assert.equal(db.get('users.team', workerId).status, 'Inactive');
  assert.equal((await worker.get('/api/auth/me')).data.me, null, 'signed out');
  assert.equal((await client().post('/api/auth/login', { username: 'ravi', password: 'ravi-new-1' })).status, 401, 'login disabled');
  const v = (await owner.get(`/api/payroll/month?month=${NOV}`)).data;
  assert.equal(v.lines.find(l => l.staffId === workerId), undefined, 'not paid again in November payroll');
  assert.equal((await owner.post('/api/hr/settlement/preview', { staffId: workerId, lastDay: `${NOV}-20` })).status, 409, 'cannot settle twice');
  const book = (await owner.get('/api/accounting/cashbook?from=2026-11-01&to=2026-12-31')).data;
  assert.ok(book.bank.entries.some(e => e.narration.includes('full & final') && e.amount === ok.data.net));
});

test('change history lists who changed what', async () => {
  const h = (await owner.get(`/api/hr/history?staffId=${workerId}`)).data.entries;
  const actions = new Set(h.map(e => e.action));
  for (const a of ['salary-change', 'employee-profile', 'leave-approved', 'leave-cancelled', 'correction-approved', 'attendance-fix', 'advance', 'settlement']) {
    assert.ok(actions.has(a), `history has ${a}`);
  }
  const fix = h.find(e => e.action === 'attendance-fix');
  assert.equal(fix.who, 'Meet');
  // edits from the older attendance screens are recorded too
  const r = await owner.post('/api/sync', { changes: [{ coll: 'payroll.shifts', upserts: [{ id: 'SH-T', set: { gracePeriodMinutes: 15 } }] }] });
  assert.equal(r.data.rejected.length, 0);
  const all = (await owner.get('/api/hr/history')).data.entries;
  assert.ok(all.some(e => e.action === 'sync' && e.ref === 'SH-T' && e.detail.changed.includes('gracePeriodMinutes')));
  assert.equal((await client().get('/api/hr/history')).status, 401);
});
