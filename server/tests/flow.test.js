'use strict';
// End-to-end test of the automated order flow, roles and modules.
// Run with:  node --test server/tests/
// Uses an in-memory database seeded from data/*.json; nothing on disk changes.

process.env.UBMS_DB = ':memory:';
process.env.UBMS_OWNER_PASSWORD = 'owner-pass-1';
process.env.TZ = 'Asia/Kolkata';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../app');
const db = require('../db');
const pay = require('../payroll');

let server, base, seeded;

function client() {
  let cookie = '';
  const call = async (method, url, body, extraHeaders = {}) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Ubms': '1', ...(cookie ? { Cookie: cookie } : {}), ...extraHeaders },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let data = null;
    try { data = await res.json(); } catch (e) {}
    return { status: res.status, data };
  };
  return { call, get: (u) => call('GET', u), post: (u, b) => call('POST', u, b ?? {}) };
}

function passwordFor(username) {
  const line = seeded.text.split('\n').find(l => l.includes(`username: ${username} `));
  return line.match(/password: (\S+)/)[1];
}

async function signIn(username, newPassword = 'secret-123') {
  const c = client();
  const pw = username === 'meet' ? 'owner-pass-1' : passwordFor(username);
  const r = await c.post('/api/auth/login', { username, password: pw });
  assert.equal(r.status, 200, `login ${username}: ${JSON.stringify(r.data)}`);
  if (r.data.me.mustChange) {
    const ch = await c.post('/api/auth/change-password', { oldPassword: pw, newPassword });
    assert.equal(ch.status, 200, JSON.stringify(ch.data));
  }
  return c;
}

test.before(async () => {
  ({ seeded } = app.init());
  server = http.createServer(app.handle);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); db.close(); });

let owner, customer, operator, karigar;

test('first run imports data and creates logins', async () => {
  assert.ok(db.list('orders').length >= 4);
  assert.ok(seeded.text.includes('username: meet'));
  assert.ok(seeded.text.includes('username: mgc'));
});

test('everything needs a login; data folder is not public', async () => {
  const c = client();
  assert.equal((await c.get('/api/orders')).status, 401);
  assert.equal((await c.get('/data/orders.json')).status, 404);
  assert.equal((await c.get('/server-data/ubms.db')).status, 404);
  assert.equal((await c.get('/server/db.js')).status, 404);
  const bad = await c.post('/api/auth/login', { username: 'meet', password: 'wrong' });
  assert.equal(bad.status, 401);
  // missing X-Ubms header on a write is refused (cross-site protection)
  const res = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(res.status, 403);
});

test('temporary password must be changed first', async () => {
  const c = client();
  await c.post('/api/auth/login', { username: 'parth', password: passwordFor('parth') });
  const r = await c.get('/api/orders');
  assert.equal(r.status, 403);
  assert.match(r.data.error, /temporary password/);
});

test('sign in everyone used below', async () => {
  owner = await signIn('meet');
  customer = await signIn('mgc');
  operator = await signIn('kanu');
  karigar = await signIn('sumit');
  const me = await owner.get('/api/auth/me');
  assert.equal(me.data.me.role, 'owner');
  assert.equal((await operator.get('/api/auth/me')).data.me.role, 'operator');
});

test('customers see only their own orders, without internal notes', async () => {
  const r = await customer.get('/api/orders');
  assert.equal(r.status, 200);
  assert.ok(r.data.length > 0);
  for (const o of r.data) {
    assert.equal(o.customerId, 'CUST-001');
    assert.equal(o.internalNotes, undefined);
  }
  assert.equal((await customer.get('/api/payroll')).status, 403);
  assert.equal((await customer.get('/api/production')).status, 403);
  const users = await customer.get('/api/users');
  assert.equal(users.data.customers.length, 1);
});

test('operators cannot see accounts, payroll or approve orders', async () => {
  assert.equal((await operator.get('/api/invoices')).status, 403);
  assert.equal((await operator.get('/api/payroll')).status, 403);
  assert.equal((await operator.get('/api/accounting/overview')).status, 403);
  const pending = db.list('orders').find(o => o.status === 'pending');
  const r = await operator.post('/api/sync', { changes: [{ coll: 'orders', upserts: [{ id: pending.id, set: { status: 'approved' } }] }] });
  assert.equal(r.data.rejected.length, 1);
});

let orderId;
test('customer places an order and gets sequential IDs', async () => {
  const r = await customer.post('/api/orders/create', {
    order: {
      customerId: 'CUST-999', // ignored: customers always order for themselves
      items: [
        { id: 'IT-A', name: 'Hang Tag A', quantity: 1000, unitPrice: 2.5, total: 2500, dori: 'Cotton Cord', plastic: 'None', doriRate: 0.2, plasticRate: 0, image: 'data:image/png;base64,AAAA' },
        { id: 'IT-B', name: 'Price Card B', quantity: 500, unitPrice: 1.2, total: 600, dori: 'None', plastic: 'None', doriRate: 0, plasticRate: 0 },
      ],
      subtotal: 3100, tax: 0, total: 3100, timeline: [], status: 'approved',
    },
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  orderId = r.data.order.id;
  assert.match(orderId, /^TGRS05-ORD-\d{4}-MGC05$/);
  assert.equal(r.data.order.customerId, 'CUST-001');
  assert.equal(r.data.order.status, 'pending');
});

test('customer may edit while pending but cannot approve', async () => {
  const ok = await customer.post('/api/sync', { changes: [{ coll: 'orders', upserts: [{ id: orderId, set: { customerNotes: 'Pack in 100s' } }] }] });
  assert.equal(ok.data.rejected.length, 0);
  const bad = await customer.post('/api/sync', { changes: [{ coll: 'orders', upserts: [{ id: orderId, set: { status: 'approved' } }] }] });
  assert.equal(bad.data.rejected.length, 1);
});

test('two people editing different fields at once do not overwrite each other', async () => {
  const a = owner.post('/api/sync', { changes: [{ coll: 'orders', upserts: [{ id: orderId, set: { internalNotes: ['check paper stock'] } }] }] });
  const b = customer.post('/api/sync', { changes: [{ coll: 'orders', upserts: [{ id: orderId, set: { expectedDelivery: '2026-12-20' } }] }] });
  await Promise.all([a, b]);
  const o = db.get('orders', orderId);
  assert.deepEqual(o.internalNotes, ['check paper stock']);
  assert.equal(o.expectedDelivery, '2026-12-20');
  assert.equal(o.customerNotes, 'Pack in 100s');
});

test('creating a record with an id someone else already used is refused', async () => {
  const r = await owner.post('/api/sync', { changes: [{ coll: 'orders', upserts: [{ id: orderId, isNew: true, set: { id: orderId, status: 'pending', items: [] } }] }] });
  assert.equal(r.data.rejected.length, 1);
  assert.match(r.data.rejected[0].reason, /already exists/);
});

test('owner approves; job cards created; stage follows production', async () => {
  // the customer's rates are not kept: approval is refused until the owner enters them
  let r = await owner.post('/api/sync', { changes: [{ coll: 'orders', upserts: [{ id: orderId, set: { status: 'approved' } }] }] });
  assert.equal(r.data.rejected.length, 1);
  assert.match(r.data.rejected[0].reason, /Enter the rate/);
  const priced = db.get('orders', orderId).items.map(it => ({ ...it, unitPrice: it.id === 'IT-A' ? 2.5 : 1.2, total: it.id === 'IT-A' ? 2500 : 600 }));
  r = await owner.post('/api/sync', { changes: [{ coll: 'orders', upserts: [{ id: orderId, set: { status: 'approved', items: priced, subtotal: 3100, total: 3100 } }] }] });
  assert.equal(r.data.rejected.length, 0, JSON.stringify(r.data.rejected));
  assert.equal(db.get('orders', orderId).stage, 'approved');
  const steps = ['cutting', 'printing', 'punching', 'handwork', 'dispatch'].map(k => ({ key: k }));
  const job = (id, itemIndex, qty) => ({
    jobId: id, orderId, customerOrderId: 'MGC05', itemIndex, itemName: itemIndex ? 'Price Card B' : 'Hang Tag A', partyName: 'MG Creation',
    paperName: 'Paper #01', catalogCode: 'Paper #01', orderQty: qty, productionQty: qty, ups: 10, issuedSheets: qty / 10 + 4, targetSheets: qty / 10 + 4,
    cycleSteps: steps, currentStage: 'cutting',
    cutting: { status: 'pending' }, printing: { status: 'locked' }, punching: { status: 'locked' }, handwork: { status: 'locked' }, dispatch: { status: 'locked' },
  });
  r = await owner.post('/api/sync', { changes: [
    { coll: 'production', upserts: [{ id: 'JO_90_P1', isNew: true, set: job('JO_90_P1', 0, 1000) }, { id: 'JO_91_P1', isNew: true, set: job('JO_91_P1', 1, 500) }] },
    { coll: 'orders', upserts: [{ id: orderId, set: { status: 'in_production' } }] },
  ] });
  assert.equal(r.data.rejected.length, 0, JSON.stringify(r.data.rejected));
  assert.equal(db.get('orders', orderId).stage, 'cutting');
});

const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();

test('production entries need the minimum crew and move the order on', async () => {
  const tooFew = await operator.post('/api/production/entry', { jobId: 'JO_90_P1', step: 'printing', staffIds: ['USR-PRN-01'], startTime: hoursAgo(2), endTime: hoursAgo(1), goodQty: 100, complete: true });
  assert.equal(tooFew.status, 409); // job is still at cutting
  const crew = ['USR-PRN-01', 'USR-PNC-01', 'USR-ADM-02'];
  const run = async (jobId, step, good, staff = crew) => {
    const r = await operator.post('/api/production/entry', { jobId, step, staffIds: staff, startTime: hoursAgo(2), endTime: hoursAgo(1), goodQty: good, complete: true });
    assert.equal(r.status, 200, `${jobId} ${step}: ${JSON.stringify(r.data)}`);
    return r.data;
  };
  const printingShort = await operator.post('/api/production/entry', { jobId: 'JO_90_P1', step: 'cutting', staffIds: [], startTime: hoursAgo(2), endTime: hoursAgo(1), goodQty: 104, complete: true });
  assert.equal(printingShort.status, 400);
  assert.match(printingShort.data.error, /at least 1/);

  const cut = await run('JO_90_P1', 'cutting', 104, ['USR-PRN-01']);
  assert.equal(cut.job.currentStage, 'printing');
  assert.equal(cut.entry.labourCost, undefined, 'operators do not see cost');

  const two = await operator.post('/api/production/entry', { jobId: 'JO_90_P1', step: 'printing', staffIds: ['USR-PRN-01', 'USR-PNC-01'], startTime: hoursAgo(2), endTime: hoursAgo(1), goodQty: 100, complete: true });
  assert.equal(two.status, 400);
  assert.match(two.data.error, /at least 3/);

  const pr = await run('JO_90_P1', 'printing', 101);
  assert.equal(pr.job.printing.wasteSheets, 3, 'waste worked out automatically');
  await run('JO_90_P1', 'punching', 100, ['USR-PRN-01', 'USR-PNC-01']);
  // item A needs dori → handwork; item B still in cutting → order stays at cutting
  assert.equal(db.get('orders', orderId).stage, 'cutting');
  assert.ok(db.get('handwork', `HW-${orderId}-1`), 'handwork batch auto-created');
  await run('JO_91_P1', 'cutting', 54, ['USR-PRN-01']);
  assert.equal(db.get('orders', orderId).stage, 'printing');
  await run('JO_91_P1', 'printing', 52);
  await run('JO_91_P1', 'punching', 50, ['USR-PRN-01', 'USR-PNC-01']);
  assert.equal(db.get('orders', orderId).stage, 'handwork');
  assert.equal(db.get('handwork', `HW-${orderId}-2`), null, 'no handwork for item without dori/plastic');
});

test('customer sees the stage but not production detail', async () => {
  const r = await customer.get(`/api/orders/${encodeURIComponent(orderId)}/progress`);
  assert.equal(r.data.stage, 'handwork');
  assert.ok(r.data.steps.some(s => s.key === 'handwork' && s.state === 'current'));
  const list = await customer.get('/api/orders');
  const mine = list.data.find(o => o.id === orderId);
  assert.equal(mine.stage, 'handwork');
  assert.equal(mine.internalNotes, undefined);
  assert.ok(mine.timeline.some(t => /Printing/.test(t.title)), 'timeline shows stage moves');
});

test('costing register: paper + labour from crew salary', async () => {
  const r = await owner.get('/api/production/costing');
  const j = r.data.jobs.find(x => x.jobId === 'JO_90_P1');
  assert.ok(j.paperCost > 0);
  assert.equal(j.steps.printing.staff.length, 3);
  const expected = 1 * (pay.hourlyRate('USR-PRN-01') + pay.hourlyRate('USR-PNC-01') + pay.hourlyRate('USR-ADM-02'));
  assert.ok(Math.abs(j.steps.printing.cost - expected) < 0.05, `${j.steps.printing.cost} vs ${expected}`);
  assert.equal(j.totalCost, Math.round((j.paperCost + j.materialCost + j.labourCost) * 100) / 100);
  assert.equal((await operator.get('/api/production/costing')).status, 403);
});

test('handwork entries complete the batch; piece work is not part of attendance payroll', async () => {
  const id = `HW-${orderId}-1`;
  const part = await owner.post('/api/handwork/entry', { batchId: id, karigarId: 'USR-LAB-01', pieces: 600 });
  assert.equal(part.status, 200, JSON.stringify(part.data));
  assert.equal(db.get('orders', orderId).stage, 'handwork');
  await owner.post('/api/handwork/entry', { batchId: id, karigarId: 'USR-LAB-01', pieces: 400 });
  assert.equal(db.get('handwork', id).status, 'completed');
  const o = db.get('orders', orderId);
  assert.equal(o.stage, 'ready_dispatch');
  assert.equal(o.status, 'ready_dispatch');
  const slip = await karigar.get(`/api/me/payslip?month=${pay.localDate().slice(0, 7)}`);
  assert.equal(slip.status, 200);
  assert.equal(slip.data.earnings.pieceRate, undefined, 'handwork is paid separately');
  assert.equal(slip.data.earnings.gross, slip.data.earnings.base + slip.data.earnings.overtime + slip.data.earnings.bonus);
  const cost = await owner.get('/api/handwork/costing');
  assert.equal(cost.data.batches.find(b => b.id === id).completedQty, 1000);
});

let draftId;
test('dispatch creates a draft bill; customer sees it only once final', async () => {
  const d = await owner.post('/api/dispatch', { orderId, carrier: 'Self', packages: 2, items: [{ itemIndex: 0, qty: 990 }, { itemIndex: 1, qty: 500 }] });
  assert.equal(d.status, 200, JSON.stringify(d.data));
  assert.equal(d.data.order.status, 'shipped');
  draftId = d.data.invoice.id;
  assert.equal(d.data.invoice.status, 'draft');
  assert.equal(d.data.invoice.items[0].quantity, 990);
  assert.equal(d.data.invoice.items[0].image, 'data:image/png;base64,AAAA');
  assert.equal(d.data.invoice.subtotal, 990 * 2.5 + 500 * 1.2);
  assert.ok(!(await customer.get('/api/invoices')).data.some(i => i.id === draftId));
  const f = await owner.post(`/api/invoices/${draftId}/finalize`, { taxRate: 18 });
  assert.equal(f.data.invoice.status, 'unpaid');
  assert.equal(f.data.invoice.tax, Math.round(f.data.invoice.subtotal * 0.18 * 100) / 100);
  assert.ok((await customer.get('/api/invoices')).data.some(i => i.id === draftId));
  const again = await owner.post('/api/dispatch', { orderId });
  assert.equal(again.status, 409);
});

test('punch in/out toggle and own payslip (QR punch removed)', async () => {
  // the QR punch endpoints are gone
  assert.equal((await owner.get('/api/punch/qr')).status, 404);
  assert.equal((await operator.post('/api/punch', { site: 'FACTORY1', token: 'x' })).status, 404);
  const settings = await owner.get('/api/settings');
  assert.equal(settings.data.punch.sites, undefined, 'no QR sites or secrets in settings');

  const me = (await operator.get('/api/me/summary')).data.me;
  const ctx = { profileId: me.profileId, name: me.name, username: me.username };
  const inP = pay.recordPunch(ctx, { method: 'Face (gate kiosk)', siteId: 'KIOSK', siteName: 'Gate kiosk' });
  assert.equal(inP.punch.type, 'in');
  assert.throws(() => pay.recordPunch(ctx, { method: 'Face (gate kiosk)' }), /Already punched/);
  // pretend the IN was 9 hours ago, then punch OUT
  const nineAgo = new Date(Date.now() - 9 * 3600000);
  db.put('punches', { ...db.get('punches', inP.punch.id), at: nineAgo.toISOString(), date: pay.localDate(nineAgo) });
  const out = pay.recordPunch(ctx, { method: 'Face (gate kiosk)', siteId: 'KIOSK', siteName: 'Gate kiosk' });
  if (pay.localDate(nineAgo) === pay.localDate()) {
    assert.equal(out.punch.type, 'out');
    assert.ok(out.attendance.hoursWorked >= 7.9);
  }
  const summary = await operator.get('/api/me/summary');
  assert.equal(summary.status, 200);
  assert.equal(summary.data.months.length, 2);
  const slip = await operator.get(`/api/me/payslip?month=${pay.localDate().slice(0, 7)}`);
  assert.ok(slip.data.attendance.present >= 1);
  assert.ok(slip.data.earnings.base > 0);
  // other people's payslips are not reachable
  assert.equal((await customer.get('/api/me/payslip')).status, 403);
});

test('accounting: expenses, purchases add stock, P&L and order profit', async () => {
  const cat = db.list('catalogs')[0];
  const before = Number(cat.stockSheets);
  const v = await owner.post('/api/accounting/vendors', { name: 'Century Paper' });
  const pur = await owner.post('/api/accounting/purchases', { vendorId: v.data.id, billNo: 'CP-1', taxRate: 12, paidAmount: 1000, paymentMode: 'Bank Transfer',
    items: [{ catalogId: cat.id, name: 'Board', qty: 500, rate: 30 }] });
  assert.equal(pur.status, 200, JSON.stringify(pur.data));
  assert.equal(pur.data.total, 500 * 30 * 1.12);
  assert.equal(db.get('catalogs', cat.id).stockSheets, before + 500);
  await owner.post(`/api/accounting/purchases/${pur.data.id}/pay`, { amount: pur.data.balance });
  assert.equal(db.get('purchases', pur.data.id).status, 'paid');
  await owner.post('/api/accounting/expenses', { category: 'Electricity', amount: 4200, mode: 'Bank Transfer' });
  const ov = await owner.get('/api/accounting/overview');
  assert.equal(ov.status, 200);
  assert.ok(ov.data.pnl.income.sales > 0);
  assert.equal(ov.data.pnl.expenses.byCategory.Electricity, 4200);
  assert.equal(ov.data.payables, 0);
  const book = await owner.get('/api/accounting/cashbook');
  assert.ok(book.data.bank.entries.some(e => e.source === 'Supplier payment'));
  const prof = await owner.get('/api/accounting/order-profit');
  const row = prof.data.orders.find(o => o.orderId === orderId);
  assert.equal(row.revenueBasis, 'invoiced');
  assert.ok(row.totalCost > 0);
  assert.equal(row.profit, Math.round((row.revenue - row.totalCost) * 100) / 100);
  const gst = await owner.get('/api/accounting/gst');
  assert.ok(gst.data.outputTax > 0);
  assert.equal((await customer.get('/api/accounting/overview')).status, 403);
});

test('owner manages logins; others cannot', async () => {
  assert.equal((await operator.get('/api/admin/accounts')).status, 403);
  const add = await owner.post('/api/admin/staff', { name: 'Ramesh Patel', role: 'operator', wageType: 'Daily Basis', dailyWage: 800, username: 'ramesh' });
  assert.equal(add.status, 200, JSON.stringify(add.data));
  assert.ok(add.data.login.password);
  assert.equal(add.data.login.account.pass_hash, undefined);
  const c = client();
  const r = await c.post('/api/auth/login', { username: 'ramesh', password: add.data.login.password });
  assert.equal(r.status, 200);
  assert.equal(r.data.me.mustChange, true);
  assert.equal(pay.hourlyRate(add.data.member.id), 100); // 800 / 8 h
  const acc = (await owner.get('/api/admin/accounts')).data.accounts.find(a => a.username === 'ramesh');
  await owner.post(`/api/admin/accounts/${acc.id}`, { active: false });
  assert.equal((await c.get('/api/auth/me')).data.me, null, 'disabled login is signed out');
  const self = (await owner.get('/api/admin/accounts')).data.accounts.find(a => a.username === 'meet');
  assert.equal((await owner.post(`/api/admin/accounts/${self.id}`, { role: 'staff' })).status, 400);
});

test('new party from the order form: added once, sales may add, operator / customer may not', async () => {
  const add = await owner.post('/api/admin/customers', { company: 'Shree Labels', name: 'Ravi', phone: '98200 00000' });
  assert.equal(add.status, 200, JSON.stringify(add.data));
  assert.equal(add.data.customer.company, 'Shree Labels');
  assert.equal(add.data.customer.abbr, 'SL');
  const dup = await owner.post('/api/admin/customers', { company: '  shree labels ' });
  assert.equal(dup.status, 409);
  assert.match(dup.data.error, /already a party/);
  assert.equal((await operator.post('/api/admin/customers', { company: 'X Prints' })).status, 403);
  assert.equal((await customer.post('/api/admin/customers', { company: 'Y Prints' })).status, 403);
  // order desk (sales) can add a party but not a customer login
  const s = await owner.post('/api/admin/staff', { name: 'Desk Person', role: 'sales', wageType: 'Monthly', monthlySalary: 15000, username: 'desk1' });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  const desk = client();
  await desk.post('/api/auth/login', { username: 'desk1', password: s.data.login.password });
  await desk.post('/api/auth/change-password', { oldPassword: s.data.login.password, newPassword: 'secret-123' });
  assert.equal((await desk.post('/api/admin/customers', { company: 'Desk Party' })).status, 200);
  assert.equal((await desk.post('/api/admin/customers', { company: 'Desk Party 2', username: 'dp2' })).status, 403);
});

test('dashboard counts: only for the office, and only what the role can act on', async () => {
  const boss = (await owner.get('/api/dashboard')).data;
  assert.deepEqual(Object.keys(boss).sort(), ['corrections', 'leave', 'overtime', 'readyItems', 'readyOrders']);
  assert.ok(Object.values(boss).every(n => Number.isInteger(n) && n >= 0));
  assert.equal((await customer.get('/api/dashboard')).status, 403);
  assert.equal((await operator.get('/api/dashboard')).status, 403);
  const s = await owner.post('/api/admin/staff', { name: 'Dispatch Desk', role: 'dispatch', username: 'dispatch1' });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  const d = client();
  await d.post('/api/auth/login', { username: 'dispatch1', password: s.data.login.password });
  await d.post('/api/auth/change-password', { oldPassword: s.data.login.password, newPassword: 'secret-123' });
  assert.deepEqual(Object.keys((await d.get('/api/dashboard')).data).sort(), ['readyItems', 'readyOrders']);
});
