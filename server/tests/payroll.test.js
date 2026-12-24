'use strict';
// Payroll rules and face kiosk tests. Run with: npm test
process.env.UBMS_DB = ':memory:';
process.env.UBMS_OWNER_PASSWORD = 'owner-pass-1';
process.env.TZ = 'Asia/Kolkata';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../app');
const db = require('../db');
const engine = require('../payrollEngine');

let server, base, seeded, owner;

function client() {
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, {
      method, headers: { 'Content-Type': 'application/json', 'X-Ubms': '1', ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let data = null; try { data = await res.json(); } catch (e) {}
    return { status: res.status, data };
  };
  return { get: (u) => call('GET', u), post: (u, b) => call('POST', u, b ?? {}), del: (u) => call('DELETE', u) };
}
async function signIn(username, password, newPassword) {
  const c = client();
  const r = await c.post('/api/auth/login', { username, password });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  if (r.data.me.mustChange) assert.equal((await c.post('/api/auth/change-password', { oldPassword: password, newPassword })).status, 200);
  return c;
}

const MONTH = '2026-11'; // 30 days, Sundays: 1, 8, 15, 22, 29
const SUNDAYS = [1, 8, 15, 22, 29];
const day = (d) => `${MONTH}-${String(d).padStart(2, '0')}`;
let monthly, daily;

function attend(staffId, d, checkIn, checkOut, extra = {}) {
  db.put('payroll.dailyAttendance', { _id: `${day(d)}|${staffId}`, date: day(d), staffId, checkIn, checkOut, status: 'Present', ...extra });
}

test.before(async () => {
  ({ seeded } = app.init());
  server = http.createServer(app.handle);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  owner = await signIn('meet', 'owner-pass-1', 'owner-new-1');
  // shift 09:00–18:00, 8 h, 1 h break, 10 min grace
  db.put('payroll.shifts', { shiftId: 'SH-T', name: 'Test shift', startTime: '09:00 AM', endTime: '06:00 PM', standardHours: 8, breakMinutes: 60, gracePeriodMinutes: 10, halfDayMinHours: 4.5 });
  const a = await owner.post('/api/admin/staff', { name: 'Monthly Worker', role: 'operator', wageType: 'Monthly Basis', monthlySalary: 30000, shiftId: 'SH-T' });
  const b = await owner.post('/api/admin/staff', { name: 'Daily Worker', role: 'staff', wageType: 'Daily Basis', dailyWage: 800, shiftId: 'SH-T' });
  monthly = a.data.member.id;
  daily = b.data.member.id;
  for (let d = 1; d <= 30; d++) {
    if (SUNDAYS.includes(d)) continue;
    attend(monthly, d, '09:00 AM', '06:00 PM');
    attend(daily, d, '08:55 AM', '06:00 PM');
  }
});
test.after(() => { server.close(); db.close(); });

const line = (view, id) => view.lines.find(l => l.staffId === id);

test('full month: salary ÷ 30 days, Sundays paid', () => {
  const l = engine.staffMonth(monthly, MONTH);
  assert.equal(l.attendance.present, 25);
  assert.equal(l.attendance.off, 5);
  assert.equal(l.attendance.paidDays, 30);
  assert.equal(l.earnings.base, 30000);
  assert.equal(l.hourly, 125); // 30000 / 30 / 8
  assert.equal(l.net, 30000);
});

test('daily wage: paid only for days worked', () => {
  const l = engine.staffMonth(daily, MONTH);
  assert.equal(l.attendance.paidDays, 25);
  assert.equal(l.earnings.base, 25 * 800);
});

test('absent day, late minutes, early leaving, half day', () => {
  db.remove('payroll.dailyAttendance', `${day(2)}|${monthly}`);  // absent
  attend(monthly, 3, '09:25 AM', '06:00 PM');                    // 25 min late (grace 10 passed)
  attend(monthly, 4, '09:08 AM', '06:00 PM');                    // within grace: not late
  attend(monthly, 5, '09:00 AM', '05:30 PM');                    // left 30 min early
  attend(monthly, 6, '09:00 AM', '12:30 PM');                    // 3.5 h → half day
  const l = engine.staffMonth(monthly, MONTH);
  assert.equal(l.attendance.absent, 1);
  assert.equal(l.attendance.half, 1);
  assert.equal(l.attendance.lateMinutes, 25);
  assert.equal(l.attendance.earlyMinutes, 30);
  assert.equal(l.attendance.paidDays, 28.5);
  assert.equal(l.earnings.base, 28500);
  assert.equal(l.deductions.lateCut, 52.08);   // 25/60 × 125
  assert.equal(l.deductions.earlyCut, 62.5);   // 30/60 × 125
});

test('several punches in a day: only IN→OUT pairs are paid', () => {
  const pr = require('../payroll');
  const date = '2026-10-06'; // a Tuesday in another month, so the month tests are untouched
  const put = (times) => {
    for (const x of db.find('punches', q => q.date === date && q.staffId === daily)) db.remove('punches', x.id);
    times.forEach((t, i) => db.put('punches', { id: `PP-${i}`, staffId: daily, name: 'Daily Worker', type: i % 2 ? 'out' : 'in', at: new Date(`${date}T${t}:00`).toISOString(), date }));
    pr.rebuildAttendance(daily, date);
    return engine.evaluateDay(engine.profile(daily), date, db.get('payroll.dailyAttendance', `${date}|${daily}`), '2026-12-31');
  };
  // 10–2 and 4–8: 8 h, the 2 h outside is not paid (and covers the 1 h break)
  let d = put(['10:00', '14:00', '16:00', '20:00']);
  assert.equal(d.workedMinutes, 480); assert.equal(d.outsideMinutes, 120);
  // out for 4 hours in the middle: 5 h, not a full 8
  d = put(['09:00', '11:00', '15:00', '18:00']);
  assert.equal(d.workedMinutes, 300);
  // 20 min out: the 1 h break already covers it
  d = put(['09:00', '12:30', '12:50', '18:00']);
  assert.equal(d.workedMinutes, 480);
  assert.equal(d.punches.length, 4);
  // came back in and never punched out: HR has to fix it
  d = put(['09:00', '13:00', '14:00']);
  assert.equal(d.kind, 'missed_out');
  for (const x of db.find('punches', q => q.date === date)) db.remove('punches', x.id);
  db.remove('payroll.dailyAttendance', `${date}|${daily}`);
});

test('overtime counts after 30 min, in 30-min steps, only when approved', async () => {
  attend(monthly, 9, '09:00 AM', '06:20 PM');   // 20 min extra → no OT
  attend(monthly, 10, '09:00 AM', '08:10 PM');  // 130 min extra → 120 OT
  attend(monthly, 15, '10:00 AM', '02:00 PM');  // Sunday work: 4 h all OT
  let l = engine.staffMonth(monthly, MONTH);
  assert.equal(l.attendance.otMinutes, 120 + 240);
  assert.equal(l.attendance.otPendingMinutes, 360);
  assert.equal(l.earnings.overtime, 0, 'not paid before approval');
  const op = await signIn('kanu', seeded.text.match(/username: kanu\s+password: (\S+)/)[1], 'kanu-new-1');
  assert.equal((await op.post('/api/payroll/ot', { staffId: monthly, date: day(10), decision: 'approve' })).status, 403, 'operators cannot approve OT');
  assert.equal((await owner.post('/api/payroll/ot', { staffId: monthly, date: day(10), decision: 'approve' })).status, 200);
  assert.equal((await owner.post('/api/payroll/ot', { staffId: monthly, date: day(15), decision: 'approve', minutes: 180 })).status, 200);
  l = engine.staffMonth(monthly, MONTH);
  assert.equal(l.attendance.otApprovedMinutes, 300);
  assert.equal(l.earnings.overtime, 625); // 5 h × 125 × 1
  assert.equal(l.attendance.paidDays, 28.5, 'working on Sunday does not add a paid day');
});

test('missed OUT punch blocks approval until HR fixes it', async () => {
  attend(monthly, 11, '09:00 AM', null);
  let v = (await owner.get(`/api/payroll/month?month=${MONTH}`)).data;
  const mine = v.issues.filter(i => i.staffId === monthly);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].date, day(11));
  // the sample data has one more: Sumit's OUT on 3 Nov is "--:--"
  assert.ok(v.issues.some(i => i.staffId === 'USR-LAB-01' && i.date === '2026-11-03'));
  assert.equal((await owner.post('/api/payroll/day', { staffId: 'USR-LAB-01', date: '2026-11-03', status: 'half', note: 'left early, no out punch' })).status, 200);
  const r = await owner.post('/api/payroll/approve', { month: MONTH });
  assert.equal(r.status, 409);
  assert.match(r.data.error, /missed punch/);
  const fix = await owner.post('/api/payroll/day', { staffId: monthly, date: day(11), checkOut: '18:00', note: 'forgot to punch' });
  assert.equal(fix.status, 200, JSON.stringify(fix.data));
  assert.equal(fix.data.kind, 'present');
  const leave = await owner.post('/api/payroll/day', { staffId: monthly, date: day(2), status: 'paid_leave', note: 'sick' });
  assert.equal(leave.data.kind, 'paid_leave');
  v = (await owner.get(`/api/payroll/month?month=${MONTH}`)).data;
  assert.equal(v.issues.length, 0);
  assert.equal(line(v, monthly).attendance.paidDays, 29.5);
});

test('advance can be changed or deleted before anything is cut', async () => {
  const adv = (await owner.post('/api/payroll/advances', { staffId: daily, amount: 900, date: day(5), mode: 'Cash', note: 'typo' })).data;
  const up = await owner.post('/api/payroll/advances/update', { id: adv.id, staffId: monthly, amount: 700, date: day(6), mode: 'UPI', note: 'fixed' });
  assert.equal(up.status, 200, JSON.stringify(up.data));
  assert.equal(db.get('advances', adv.id).amount, 700);
  assert.equal(db.get('advances', adv.id).staffId, monthly);
  assert.equal((await owner.post('/api/payroll/advances/update', { id: adv.id, amount: 0 })).status, 400);
  assert.equal((await owner.post('/api/payroll/advances/delete', { id: adv.id })).status, 200);
  assert.equal(db.get('advances', adv.id), null);
  assert.equal((await owner.post('/api/payroll/advances/delete', { id: adv.id })).status, 404);

  // given early next month, cut from this month's salary (not yet paid)
  const [y, m] = MONTH.split('-').map(Number);
  const next = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}`;
  const early = (await owner.post('/api/payroll/advances', { staffId: daily, amount: 300, date: `${next}-03`, fromMonth: MONTH })).data;
  assert.equal(early.fromPeriod, `${MONTH}-B`);
  assert.equal(engine.staffMonth(daily, MONTH).deductions.advanceDue, 300, 'counted in the chosen month');
  assert.equal(engine.staffMonth(daily, next).deductions.advanceDue, 0, 'not counted twice');
  // nothing chosen: given on the 3rd, before last month was paid -> last month's month-end payment
  const plain = (await owner.post('/api/payroll/advances', { staffId: daily, amount: 200, date: `${next}-03` })).data;
  assert.equal(engine.advancePeriod(plain), `${MONTH}-B`);
  assert.equal(engine.staffMonth(daily, MONTH).deductions.advanceDue, 500, 'next payment after it');
  // given on the 10th -> that month's 1–15 payment
  const later = (await owner.post('/api/payroll/advances', { staffId: daily, amount: 100, date: `${next}-10` })).data;
  assert.equal(engine.advancePeriod(later), `${next}-A`);
  assert.equal(engine.staffMonth(daily, next, {}, { half: true }).deductions.advanceDue, 100);
  await owner.post('/api/payroll/advances/delete', { id: later.id });
  // given on the 23rd, before the 1–15 payment of that month is made -> that 1–15 payment
  const late = (await owner.post('/api/payroll/advances', { staffId: daily, amount: 50, date: `${next}-23` })).data;
  assert.equal(late.fromPeriod, undefined, 'worked out each time, not stored');
  assert.equal(engine.advancePeriod(late), `${next}-A`);
  assert.equal(engine.staffMonth(daily, next, {}, { half: true }).deductions.advanceDue, 50);
  await owner.post('/api/payroll/advances/delete', { id: late.id });
  assert.equal((await owner.post('/api/payroll/advances', { staffId: daily, amount: 1, fromMonth: 'nov' })).status, 400);
  await owner.post('/api/payroll/advances/delete', { id: early.id });
  await owner.post('/api/payroll/advances/delete', { id: plain.id });
});

test('advance cut in full; loan EMI capped at 50% of pay', async () => {
  const adv = await owner.post('/api/payroll/advances', { staffId: monthly, amount: 2000, date: day(12), mode: 'Cash' });
  assert.equal(adv.status, 200);
  db.put('payroll.loans', { loanId: 'L-T', staffId: monthly, staffName: 'Monthly Worker', principalAmount: 50000, disbursedDate: '2026-10-01', monthlyEmi: 3000, totalRepaid: 0, remainingBalance: 50000, status: 'Active', repaymentHistory: [] });
  db.put('payroll.loans', { loanId: 'L-D', staffId: daily, staffName: 'Daily Worker', principalAmount: 50000, disbursedDate: '2026-10-01', monthlyEmi: 15000, totalRepaid: 0, remainingBalance: 50000, status: 'Active', repaymentHistory: [] });
  const l = engine.staffMonth(monthly, MONTH);
  assert.equal(l.deductions.advance, 2000);
  assert.equal(l.deductions.emi, 3000);
  const d = engine.staffMonth(daily, MONTH);
  assert.equal(d.deductions.emi, 10000, '15000 EMI capped at 50% of 20000');
  assert.equal(d.deductions.emiCapped, true);
  await owner.post('/api/payroll/adjust', { month: MONTH, staffId: daily, skipEmi: true, note: 'festival' });
  assert.equal(engine.staffMonth(daily, MONTH, engine.getRun(MONTH).adjustments).deductions.emi, 0);
});

test('1–15 payment: exact days 1–15, advance cut, month end pays the rest', async () => {
  const fullBefore = engine.staffMonth(monthly, MONTH, engine.getRun(MONTH).adjustments);
  const hv = (await owner.get(`/api/payroll/half?month=${MONTH}`)).data;
  assert.equal(hv.canPay, true);
  const h = hv.lines.find(x => x.staffId === monthly);
  const onlyFirst = h.days === undefined && h.attendance;
  assert.ok(onlyFirst);
  assert.ok(h.earned > 0 && h.earned < fullBefore.earnings.gross, 'only days 1–15 counted');
  assert.equal(h.deductions.advance, 2000, 'advance given on the 12th is cut from the 1–15 payment');
  assert.equal(h.deductions.emi, 0, 'loan EMI only at month end');
  assert.equal(h.net, h.earned - 2000);
  const paid = await owner.post('/api/payroll/half/pay', { month: MONTH, staffIds: [monthly], mode: 'Cash', date: '2026-11-16' });
  assert.equal(paid.status, 200, JSON.stringify(paid.data));
  assert.equal((await owner.post('/api/payroll/half/pay', { month: MONTH, staffIds: [monthly] })).status, 409, 'cannot pay twice');
  assert.equal(db.list('advances').find(a => a.staffId === monthly).status, 'recovered');
  // month end = whole month less what was paid for 1–15; the advance is not cut again
  const end = engine.staffMonth(monthly, MONTH, engine.getRun(MONTH).adjustments);
  assert.equal(end.firstHalf.earned, h.earned);
  assert.equal(end.deductions.advance, 0);
  assert.equal(end.net + end.deductions.emi + h.earned, fullBefore.net + fullBefore.deductions.emi + fullBefore.deductions.advance);
  // undo puts the advance back, pay again
  assert.equal((await owner.post('/api/payroll/half/undo', { month: MONTH, staffId: monthly })).status, 200);
  assert.equal(db.list('advances').find(a => a.staffId === monthly).recovered, 0);
  assert.equal((await owner.post('/api/payroll/half/pay', { month: MONTH, staffIds: [monthly], mode: 'Cash', date: '2026-11-16' })).status, 200);
  const book = (await owner.get('/api/accounting/cashbook?from=2026-11-01&to=2026-11-30')).data;
  assert.ok(book.cash.entries.some(e => e.source === 'Salary' && e.amount === h.net && e.date === '2026-11-16'));
  // an advance cannot be put on a payment already made
  assert.equal((await owner.post('/api/payroll/advances', { staffId: monthly, amount: 10, fromPeriod: `${MONTH}-A` })).status, 409);
});

test('approve locks the month; pay recovers advance and loan; accounts updated', async () => {
  const before = line((await owner.get(`/api/payroll/month?month=${MONTH}`)).data, monthly);
  const ap = await owner.post('/api/payroll/approve', { month: MONTH });
  assert.equal(ap.status, 200, JSON.stringify(ap.data));
  assert.equal(ap.data.status, 'approved');
  assert.equal((await owner.post('/api/payroll/day', { staffId: monthly, date: day(12), status: 'absent' })).status, 409);
  const sync = await owner.post('/api/sync', { changes: [{ coll: 'payroll.dailyAttendance', upserts: [{ id: `${day(12)}|${monthly}`, set: { checkIn: '11:00 AM' } }] }] });
  assert.equal(sync.data.rejected.length, 1, 'attendance locked after approval');
  // pay one person first (cash, own date), then everyone else
  const one = await owner.post('/api/payroll/pay', { month: MONTH, staffIds: [monthly], mode: 'Cash', date: '2026-12-01' });
  assert.equal(one.status, 200, JSON.stringify(one.data));
  assert.equal(one.data.status, 'approved', 'others still unpaid');
  assert.equal(line(one.data, monthly).payment.mode, 'Cash');
  assert.ok(one.data.lines.some(x => !x.payment && x.net > 0));
  assert.equal((await owner.post('/api/payroll/pay', { month: MONTH, staffIds: [monthly], mode: 'Cash' })).status, 409, 'cannot pay twice');
  assert.equal((await owner.post('/api/payroll/pay', { month: MONTH, staffIds: [] })).status, 400);
  // taking a payment back returns the advance and EMI cut with it
  const undo = await owner.post('/api/payroll/pay/undo', { month: MONTH, staffId: monthly });
  assert.equal(undo.status, 200, JSON.stringify(undo.data));
  assert.equal(line(undo.data, monthly).paid, 0);
  assert.equal(db.list('advances').find(a => a.staffId === monthly).recovered, 2000, 'cut in the 1–15 payment, which stays');
  assert.equal(db.get('payroll.loans', 'L-T').remainingBalance, 50000, 'EMI given back');
  assert.equal((await owner.post('/api/payroll/pay', { month: MONTH, staffIds: [monthly], mode: 'Cash', date: '2026-12-01' })).status, 200);
  // hold: pay all skips the person; paying them directly is refused
  assert.equal((await owner.post('/api/payroll/hold', { month: MONTH, staffId: daily, hold: true })).status, 400, 'reason needed');
  assert.equal((await owner.post('/api/payroll/hold', { month: MONTH, staffId: daily, hold: true, note: 'documents pending' })).status, 200);
  assert.equal((await owner.post('/api/payroll/pay', { month: MONTH, staffIds: [daily] })).status, 409);
  const others = await owner.post('/api/payroll/pay', { month: MONTH, mode: 'Bank Transfer', date: '2026-12-02' });
  assert.equal(line(others.data, daily).paid || 0, 0, 'pay all skips a held salary');
  assert.equal(line(others.data, daily).payment, undefined);
  assert.equal((await owner.post('/api/payroll/hold', { month: MONTH, staffId: daily, hold: false })).status, 200);
  // part payment: 1000 in cash now, the rest by bank
  const dNet = line((await owner.get(`/api/payroll/month?month=${MONTH}`)).data, daily).net;
  assert.equal((await owner.post('/api/payroll/pay', { month: MONTH, amount: 1000 })).status, 400, 'part payment for one person');
  assert.equal((await owner.post('/api/payroll/pay', { month: MONTH, staffIds: [daily], amount: dNet + 1 })).status, 400, 'more than due');
  const part = await owner.post('/api/payroll/pay', { month: MONTH, staffIds: [daily], amount: 1000, mode: 'Cash', date: '2026-12-01' });
  assert.equal(part.status, 200, JSON.stringify(part.data));
  assert.equal(part.data.status, 'approved');
  const sheet = (await owner.get(`/api/payroll/bank-sheet?month=${MONTH}`)).data;
  assert.equal(sheet.rows.find(r => r.staffId === daily).amount, dNet - 1000, 'bank sheet has what is left');
  const paid = await owner.post('/api/payroll/pay', { month: MONTH, mode: 'Bank Transfer', date: '2026-12-02' });
  const dl = line(paid.data, daily);
  assert.equal(dl.payments.length, 2);
  assert.equal(dl.payment.mode, 'Cash + Bank Transfer');
  assert.equal(dl.due, 0);
  assert.equal(paid.data.status, 'paid');
  const l = line(paid.data, monthly);
  assert.equal(l.net, before.net);
  assert.equal(l.payment.date, '2026-12-01', 'first payment kept');
  assert.equal(db.get('payroll.loans', 'L-T').remainingBalance, 47000);
  assert.equal(db.list('advances').find(a => a.staffId === monthly).status, 'recovered');
  const cut = db.list('advances').find(a => a.staffId === monthly);
  assert.equal((await owner.post('/api/payroll/advances/update', { id: cut.id, amount: 1 })).status, 409, 'recovered advance is locked');
  assert.equal((await owner.post('/api/payroll/advances/delete', { id: cut.id })).status, 409);
  assert.equal(db.get('payroll.loans', 'L-D').remainingBalance, 50000, 'EMI skipped for the daily worker');
  const book = (await owner.get('/api/accounting/cashbook?from=2026-11-01&to=2026-12-31')).data;
  assert.ok(book.cash.entries.some(e => e.source === 'Salary' && e.amount === l.net && e.date === '2026-12-01'), 'paid in cash on its own date');
  assert.ok(book.bank.entries.some(e => e.source === 'Salary'), 'the rest by bank');
  assert.ok(book.cash.entries.some(e => e.source === 'Advance' && e.amount === 2000));
  assert.ok(book.cash.entries.some(e => e.source === 'Salary' && e.amount === 1000 && e.date === '2026-12-01'), 'part paid in cash');
  assert.ok(book.bank.entries.some(e => e.source === 'Salary' && e.amount === dNet - 1000), 'rest by bank');
  // arrears / recovery for the closed month go into the next open month
  assert.equal((await owner.post('/api/payroll/correction', { staffId: daily, forMonth: MONTH, amount: 500 })).status, 400, 'reason needed');
  const arr = await owner.post('/api/payroll/correction', { staffId: daily, forMonth: MONTH, amount: 500, note: 'Missed day 12' });
  assert.equal(arr.status, 200, JSON.stringify(arr.data));
  const rec = (await owner.post('/api/payroll/correction', { staffId: daily, forMonth: MONTH, amount: -200, note: 'Paid twice' })).data;
  const nextM = arr.data.month;
  assert.ok(nextM > MONTH);
  const dec = engine.staffMonth(daily, nextM, engine.getRun(nextM).adjustments);
  assert.equal(dec.earnings.arrears, 500);
  assert.equal(dec.deductions.recovery, 200);
  await owner.post('/api/payroll/adjust', { month: nextM, staffId: daily, bonus: 100 });
  assert.equal(engine.getRun(nextM).adjustments[daily].corrections.length, 2, 'bonus change keeps the arrears');
  assert.equal((await owner.post('/api/payroll/correction/delete', { month: nextM, staffId: daily, id: rec.id })).status, 200);
  assert.equal(engine.staffMonth(daily, nextM, engine.getRun(nextM).adjustments).deductions.recovery, 0);
  const slip = await (await signIn('kanu', 'kanu-new-1')).get(`/api/me/payslip?month=${MONTH}`);
  assert.equal(slip.status, 200);
  assert.equal((await owner.post('/api/payroll/reopen', { month: MONTH })).status, 409, 'paid month cannot be reopened');
});

test('current month cannot be approved yet', async () => {
  const now = new Date();
  const m = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  assert.equal((await owner.post('/api/payroll/approve', { month: m })).status, 409);
});

test('face kiosk: separate login, consent, strict match, blink, snapshot', async () => {
  const k = await owner.post('/api/admin/kiosk-login', { username: 'gatetab' });
  assert.equal(k.status, 200);
  const kiosk = await signIn('gatetab', k.data.password);
  assert.equal((await kiosk.get('/api/payroll')).status, 403, 'kiosk sees no payroll');
  assert.equal((await kiosk.get('/api/orders')).status, 403);
  assert.equal((await kiosk.get('/api/face/staff')).status, 403);
  const vec = (seed) => Array.from({ length: 128 }, (_, i) => Math.sin(i * seed) / 10);
  const samples = (seed) => [vec(seed), vec(seed).map(x => x + 0.002), vec(seed).map(x => x - 0.002)];
  const noConsent = await owner.post('/api/face/enroll', { staffId: daily, descriptors: samples(1) });
  assert.equal(noConsent.status, 400);
  const mixed = await owner.post('/api/face/enroll', { staffId: daily, descriptors: [vec(1), vec(2), vec(3)], consent: true });
  assert.equal(mixed.status, 400, 'samples of different faces refused');
  const en = await owner.post('/api/face/enroll', { staffId: daily, descriptors: samples(1), consent: true });
  assert.equal(en.status, 200, JSON.stringify(en.data));
  const twin = await owner.post('/api/face/enroll', { staffId: monthly, descriptors: samples(1).map(v => v.map(x => x + 0.003)), consent: true });
  assert.equal(twin.status, 409, 'look-alike warned');
  assert.match(twin.data.error, /very similar to Daily Worker/);
  const data = (await kiosk.get('/api/face/kiosk')).data;
  assert.equal(data.people.length, 1);
  assert.equal(data.people[0].descriptors.length, 3);
  // owner screens never receive descriptors
  assert.equal((await owner.get('/api/faces')).status, 403);
  assert.equal((await owner.get('/api/face/staff')).data.staff.find(s => s.staffId === daily).descriptors, undefined);

  assert.equal((await kiosk.post('/api/face/punch', { staffId: daily, distance: 0.55, margin: 0.2, blink: true })).status, 400, 'weak match refused');
  // the blink / head-turn check is off by default (v4.28) and still works when switched on
  assert.equal(data.settings.requireBlink, false);
  assert.equal((await owner.post('/api/settings/face', { requireBlink: true })).status, 200);
  assert.equal((await kiosk.post('/api/face/punch', { staffId: daily, distance: 0.3, margin: 0.2, blink: false })).status, 400, 'blink required');
  assert.equal((await kiosk.post('/api/face/punch', { staffId: monthly, distance: 0.3, margin: 0.2, blink: true })).status, 404, 'not registered');
  const ok = await kiosk.post('/api/face/punch', { staffId: daily, distance: 0.31, margin: 0.18, blink: true, frames: 3, attempts: 1, durationMs: 1800, snapshot: 'data:image/jpeg;base64,/9j/AAAA' });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.type, 'in');
  const again = await kiosk.post('/api/face/punch', { staffId: daily, distance: 0.3, margin: 0.2, blink: true });
  assert.equal(again.status, 409, 'double punch blocked');
  assert.match(again.data.error, /Wait 10 seconds/, 'gap is 10 seconds (v4.32)');
  assert.equal((await kiosk.get('/api/face/kiosk')).data.settings.punchGapSeconds, 10);
  assert.equal((await kiosk.get('/api/face/kiosk')).data.settings.speakGreeting, true, 'greets aloud by default (v4.33)');
  // v4.35: the gate tablet reports its voices; HR sees them and can pick one
  const voiceRep = await kiosk.post('/api/face/kiosk-voices', { engine: 'com.google.android.tts', chosen: 'en-gb-x-rjs-local', maleFound: true,
    voices: [{ name: 'en-gb-x-rjs-local', lang: 'en-GB', net: false, installed: true, male: true }, { name: 'en-GB-language', lang: 'en-GB' }] });
  assert.equal(voiceRep.status, 200);
  assert.equal((await owner.post('/api/face/kiosk-voices', { voices: [] })).status, 403, 'only the gate tablet reports voices');
  const kv = (await owner.get('/api/face/staff')).data.kioskVoices;
  assert.equal(kv.chosen, 'en-gb-x-rjs-local');
  assert.equal(kv.voices.length, 2);
  assert.equal(kv.voices[0].male, true);
  assert.equal((await owner.post('/api/settings/face', { voiceName: 'en-gb-x-gbd-network' })).status, 200);
  assert.equal((await kiosk.get('/api/face/kiosk')).data.settings.voiceName, 'en-gb-x-gbd-network');
  await kiosk.post('/api/face/event', { type: 'unrecognised' });
  const m = ok.data.at.slice(0, 7);
  const rep = (await owner.get(`/api/face/report?month=${m}`)).data;
  assert.equal(rep.totals.recognised, 1);
  assert.equal(rep.totals.unrecognised, 1);
  assert.equal(rep.recent[0].hasPhoto, true);
  assert.equal((await owner.get(`/api/face/photo/${ok.data.punchId}`)).data.image.startsWith('data:image/jpeg'), true);
  const att = db.get('payroll.dailyAttendance', `${ok.data.at.slice(0, 10)}|${daily}`) || db.find('payroll.dailyAttendance', r => r.staffId === daily && r.punchMethod)[0];
  assert.equal(att.punchMethod, 'Face (gate kiosk)');
  assert.equal((await owner.del(`/api/face/${daily}`)).data.deleted, true, 'face data can be deleted');
});

test('test punches: only on empty days, marked, removed again', async () => {
  const real = db.list('payroll.dailyAttendance').length;
  const r = await owner.post('/api/admin/test-data', { action: 'fill', from: '2026-12-01', to: '2026-12-10' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(r.data.punches > 0);
  const rows = db.find('payroll.dailyAttendance', x => x.testData);
  assert.equal(rows.length, r.data.punches);
  assert.ok(rows.every(x => new Date(x.date + 'T12:00:00').getDay() !== 0), 'no Sundays');
  assert.ok(rows.every(x => x.date >= '2026-12-01' && x.date <= '2026-12-10'));
  const again = await owner.post('/api/admin/test-data', { action: 'fill', from: '2026-12-01', to: '2026-12-10' });
  assert.equal(again.data.punches, 0, 'days with a punch are left alone');
  assert.equal((await owner.get('/api/admin/test-data')).data.punches, r.data.punches);
  const kanu = await signIn('kanu', 'kanu-new-1');
  assert.equal((await kanu.post('/api/admin/test-data', { action: 'remove' })).status, 403, 'owner only');
  const rm = await owner.post('/api/admin/test-data', { action: 'remove' });
  assert.equal(rm.data.removed, r.data.punches);
  assert.equal(db.list('payroll.dailyAttendance').length, real, 'real punches untouched');
});

test('yearly summary: month by month per person', async () => {
  const r = await owner.get(`/api/payroll/range?from=2026-10&to=${MONTH}`);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.months, ['2026-10', '2026-11']);
  const p = r.data.people.find(x => x.staffId === monthly);
  assert.equal(p.months[MONTH].status, 'paid');
  assert.equal(p.months[MONTH].net, engine.getRun(MONTH).lines.find(l => l.staffId === monthly).net);
  assert.equal((await owner.get('/api/payroll/range?from=2026-11&to=2026-10')).status, 400);
});
