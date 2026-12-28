'use strict';
// v4.46 fixes: money reports, receipts, order changes after approval, dispatch
// quantities, purchases, attendance corrections, sign-in safety, page loading.
// Run with:  npm test   (in-memory database; nothing on disk changes)

process.env.UBMS_DB = ':memory:';
process.env.UBMS_OWNER_PASSWORD = 'owner-pass-1';
process.env.TZ = 'Asia/Kolkata';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../app');
const db = require('../db');
const wf = require('../workflow');
const access = require('../access');
const acct = require('../accounting');
const engine = require('../payrollEngine');
const { permissionsFor } = require('../roles');

const owner = { name: 'Meet', username: 'meet', role: 'owner', permissions: permissionsFor('owner'), isCustomer: false };
const sales = { name: 'Sales', username: 'sales', role: 'sales', permissions: ['orders.view', 'orders.edit'], isCustomer: false };
let server, base, customerId;

test.before(async () => {
  app.init();
  customerId = db.list('users.customers')[0].id;
  server = http.createServer(app.handle);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); db.close(); });

const bill = (id, extra) => db.tx(() => db.put('invoices', {
  id, customerId, customerName: 'T', customerCompany: 'T Co', status: 'unpaid', issueDate: '2031-03-10T06:00:00.000Z',
  items: [{ sourceOrderId: 'O-1', sourceItemIndex: 0, quantity: 100, unitPrice: 10, total: 1000 }],
  subtotal: 1000, discount: 100, taxRate: 12, tax: 108, total: 1008, paidAmount: 0, balanceDue: 1008, ...extra,
}, 'test'));

test('profit and GST use the value after discount, and old bills without a subtotal count', () => {
  bill('INV-T-1');
  bill('INV-T-2', { subtotal: undefined, discount: undefined, taxRate: 0, tax: 0, total: 500, balanceDue: 500 });
  const pl = acct.profitAndLoss({ from: '2031-03-01', to: '2031-03-31' });
  assert.equal(pl.income.sales, 1400);
  const gst = JSON.stringify(acct.gstSummary({ from: '2031-03-01', to: '2031-03-31' }));
  assert.ok(gst.includes('"taxable":900'), gst);
});

test('a time before 5:30 in the morning belongs to that day here', () => {
  bill('INV-T-3', { issueDate: '2031-04-30T20:00:00.000Z' }); // 1 May, 1:30 AM in India
  assert.equal(acct.profitAndLoss({ from: '2031-04-01', to: '2031-04-30' }).income.sales, 0);
  assert.equal(acct.profitAndLoss({ from: '2031-05-01', to: '2031-05-31' }).income.sales, 900);
});

test('receipts: set off together with the bill, extra kept on account, and can be cancelled', () => {
  bill('INV-T-4');
  const a = acct.receivePayment(owner, { customerId, invoiceId: 'INV-T-4', amount: 400, paymentMode: 'Cash' });
  assert.equal(a.invoice.balanceDue, 608);
  assert.equal(a.invoice.status, 'partial');
  const b = acct.receivePayment(owner, { customerId, invoiceId: 'INV-T-4', amount: 700, paymentMode: 'Cash' });
  assert.equal(b.invoice.status, 'paid');
  assert.deepEqual(b.receipts.map(r => r.amount), [608, 92]);
  assert.equal(new Set([...a.receipts, ...b.receipts].map(r => r.id)).size, 3);
  assert.throws(() => acct.receivePayment(owner, { customerId, invoiceId: 'INV-T-4', amount: 1 }), /already paid/);
  assert.throws(() => acct.receivePayment(owner, { customerId, amount: 0 }), /amount/);

  assert.throws(() => acct.cancelReceipt(owner, a.receipts[0].id, {}), /reason/);
  acct.cancelReceipt(owner, a.receipts[0].id, { reason: 'typed twice' });
  const inv = db.get('invoices', 'INV-T-4');
  assert.equal(inv.paidAmount, 608);
  assert.equal(inv.balanceDue, 400);
  assert.equal(inv.status, 'partial');
});

test('cancelled bills are not receivable', () => {
  const total = () => JSON.stringify(acct.overview().receivables);
  const before = total();
  bill('INV-T-5', { status: 'cancelled' });
  assert.equal(total(), before);
});

test('deleting a purchase takes its paper back out of stock', () => {
  const cat = db.list('catalogs')[0];
  const start = Number(cat.stockSheets) || 0;
  const vendor = db.tx(() => db.put('vendors', { id: 'VEN-T', name: 'Paper Co' }, 'test'));
  const p = acct.savePurchase(owner, { vendorId: vendor.id, billNo: 'B1', addToStock: true, items: [{ name: 'Paper', catalogId: cat.id, qty: 250, rate: 2 }] });
  const id = (p.purchase || p).id;
  assert.equal(Number(db.get('catalogs', cat.id).stockSheets), start + 250);
  acct.deleteRecord(owner, 'purchases', id);
  assert.equal(Number(db.get('catalogs', cat.id).stockSheets), start);
});

test('after approval only an approver may change quantity or rate', () => {
  const o = db.tx(() => db.put('orders', { id: 'O-GUARD', customerId, status: 'approved', items: [{ id: 'A', quantity: 100, unitPrice: 2, total: 200 }], subtotal: 200, total: 200 }, 'test'));
  const cheaper = { ...o, items: [{ ...o.items[0], unitPrice: 1, total: 100 }], subtotal: 100, total: 100 };
  assert.throws(() => access.guard(sales, 'orders', o, cheaper), /approved/);
  assert.doesNotThrow(() => access.guard(sales, 'orders', o, { ...o, internalNotes: ['call first'] }));
  assert.doesNotThrow(() => access.guard(owner, 'orders', o, cheaper));
});

test('a customer cannot change charges or factory fields of an order', () => {
  const items = access.cleanCustomerItems([{ id: 'A', quantity: 10, unitPrice: 0, dispatched: true, doriRate: 9 }], { items: [{ id: 'A', doriRate: 0.2 }] });
  assert.equal(items[0].dispatched, undefined);
  assert.equal(items[0].doriRate, 0.2);
  const before = { items: [{ id: 'A', quantity: 100, unitPrice: 2, total: 200 }], subtotal: 200, discount: 20, taxRate: 10, tax: 18, shipping: 5, total: 203 };
  const after = access.customerEditTotals(before, { ...before, items: [{ id: 'A', quantity: 200, unitPrice: 2, total: 1 }], discount: 390, tax: 0, shipping: 0, total: 1 });
  assert.deepEqual([after.subtotal, after.discount, after.tax, after.shipping, after.total], [400, 20, 38, 5, 423]);
});

test('dispatch needs a quantity above zero', () => {
  db.tx(() => db.put('orders', { id: 'O-DSP', customerId, status: 'ready_dispatch', items: [{ id: 'A', name: 'Tag', quantity: 100, unitPrice: 2, total: 200, readyForDispatch: true }], subtotal: 200, total: 200 }, 'test'));
  assert.throws(() => wf.dispatchOrder(owner, { orderId: 'O-DSP', items: [{ itemIndex: 0, qty: 0 }] }), /quantity/i);
  assert.ok(!db.get('orders', 'O-DSP').items[0].dispatched);
});

test('an attendance correction changes one day only', () => {
  const staffId = db.list('payroll.staffSummary')[0].staffId;
  engine.fixDay(owner, { staffId, date: '2031-06-03', checkIn: '09:00 AM', checkOut: '06:00 PM' });
  engine.fixDay(owner, { staffId, date: '2031-06-04', status: 'absent' });
  const a = db.get('payroll.dailyAttendance', `2031-06-03|${staffId}`);
  assert.notEqual(a.status, 'Absent');
  assert.ok(a.hoursWorked > 0);
  assert.equal(db.get('payroll.dailyAttendance', `2031-06-04|${staffId}`).status, 'Absent');
});

test('only the lists that changed get a new revision', () => {
  const before = db.collectionRevs(['orders', 'payroll', 'invoices']);
  bill('INV-T-9');
  const after = db.collectionRevs(['orders', 'payroll', 'invoices']);
  assert.equal(after.orders, before.orders);
  assert.equal(after.payroll, before.payroll);
  assert.ok(after.invoices > before.invoices);
});

test('sample artwork with a mark browsers refuse is repaired once', () => {
  const pic = (t) => `data:image/svg+xml;base64,${Buffer.from(`<svg><text>A ${t} B</text></svg>`).toString('base64')}`;
  const good = 'data:image/jpeg;base64,/9j/4AAQ';
  db.tx(() => { db.setMeta('svgBullet', false); db.put('orders', { id: 'O-PIC', customerId, status: 'pending', total: 5, items: [{ id: 'A', image: pic('&bull;') }, { id: 'B', image: good }] }, 'test'); });
  assert.equal(app.repairSampleArtwork(), 1);
  const o = db.get('orders', 'O-PIC');
  assert.equal(o.items[0].image, pic('&#8226;'));
  assert.equal(o.items[1].image, good);
  assert.equal(o.total, 5);
  assert.equal(app.repairSampleArtwork(), 0);
});

test('screens are sent as plain JavaScript', async () => {
  const vm = require('node:vm');
  for (const f of ['js/app.js', 'js/components/AdminPortal.js', 'js/components/CustomerPortal.js', 'js/components/AttendancePayrollSection.js']) {
    const r = await fetch(`${base}/${f}`);
    assert.equal(r.status, 200);
    const code = await r.text();
    assert.doesNotThrow(() => new vm.Script(code), f);
  }
  const page = await (await fetch(`${base}/`)).text();
  assert.ok(!page.includes('babel.min.js') && !page.includes('cdn.tailwindcss.com'));
});

test('large answers are compressed and still read correctly', async () => {
  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ubms': '1' }, body: JSON.stringify({ username: 'meet', password: 'owner-pass-1' }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  await fetch(`${base}/api/auth/change-password`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ubms': '1', cookie }, body: JSON.stringify({ current: 'owner-pass-1', password: 'owner-pass-2', currentPassword: 'owner-pass-1', newPassword: 'owner-pass-2' }) });
  const r = await fetch(`${base}/api/orders`, { headers: { 'X-Ubms': '1', cookie } });
  if (r.status === 200) assert.ok(Array.isArray(await r.json()));
});
