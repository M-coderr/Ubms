'use strict';
// Billing rules: auto bills carry the order's discount and GST, finalizing a
// bill keeps money already received, and dispatched / delivered can only be
// set through Dispatch (not by editing an order's status).
// Run with:  npm test   (in-memory database; nothing on disk changes)

process.env.UBMS_DB = ':memory:';
process.env.UBMS_OWNER_PASSWORD = 'owner-pass-1';
process.env.TZ = 'Asia/Kolkata';

const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../app');
const db = require('../db');
const wf = require('../workflow');
const access = require('../access');
const { permissionsFor } = require('../roles');

const owner = { name: 'Meet', username: 'meet', role: 'owner', permissions: permissionsFor('owner'), isCustomer: false };

test.before(() => { app.init(); });
test.after(() => { db.close(); });

const order = (extra) => ({
  id: 'TGRS90-ORD-2026-TST01', customerOrderId: 'TST01', customerId: 'CUST-001', customerName: 'Test', customerCompany: 'Test Co',
  status: 'ready_dispatch', stage: 'ready_dispatch',
  items: [
    { id: 'A', name: 'Tag A', quantity: 1000, unitPrice: 2, total: 2000 },
    { id: 'B', name: 'Tag B', quantity: 1000, unitPrice: 3, total: 3000 },
  ],
  subtotal: 5000, discount: 500, tax: 810, total: 5310, // 18% on 4500
  ...extra,
});
const dispatch = (lines) => ({ id: 'DSP-TEST-1', items: lines.map(([itemIndex, qty]) => ({ itemIndex, qty, madeQty: qty, limitQty: qty + 200 })) });

test('auto bill shares the order discount and keeps the GST rate it was booked with', () => {
  const full = wf.createDraftInvoice(order(), dispatch([[0, 1000], [1, 1000]]), owner);
  assert.equal(full.subtotal, 5000);
  assert.equal(full.discount, 500);
  assert.equal(full.taxRate, 18);
  assert.equal(full.tax, 810);
  assert.equal(full.total, 5310);
  assert.deepEqual(full.items.map(i => i.sourceItemIndex), [0, 1]);

  // only item B dispatched: it carries 3000/5000 of the discount
  const part = wf.createDraftInvoice(order(), dispatch([[1, 1000]]), owner);
  assert.equal(part.subtotal, 3000);
  assert.equal(part.discount, 300);
  assert.equal(part.tax, 486);
  assert.equal(part.total, 3186);
});

test('finalizing a bill keeps money already received against it', () => {
  const draft = wf.createDraftInvoice(order({ discount: 0, tax: 0, taxRate: 0 }), dispatch([[0, 1000]]), owner);
  db.tx(() => db.put('invoices', { ...draft, paidAmount: 500, balanceDue: draft.total - 500 }, 'test'));
  const fin = wf.finalizeInvoice(owner, draft.id, { taxRate: 0 });
  assert.equal(fin.total, 2000);
  assert.equal(fin.paidAmount, 500);
  assert.equal(fin.balanceDue, 1500);
  assert.equal(fin.status, 'partial');
});

test('dispatched / delivered cannot be set by editing the status', () => {
  const before = order();
  assert.throws(() => access.guard(owner, 'orders', before, { ...before, status: 'shipped' }), /through Dispatch/);
  assert.throws(() => access.guard(owner, 'orders', { ...before, status: 'shipped' }, { ...before, status: 'delivered' }), /through Dispatch/);
  // other fields of an already dispatched order can still be saved
  const shipped = { ...before, status: 'shipped' };
  assert.doesNotThrow(() => access.guard(owner, 'orders', shipped, { ...shipped, internalNotes: ['x'] }));
});

test('company details for bills: any signed-in user, only the printed fields', async () => {
  const http = require('node:http');
  const auth = require('../auth');
  const before = wf.getSetting('company');
  const server = http.createServer(app.handle);
  await new Promise(r => server.listen(0, r));
  const url = `http://127.0.0.1:${server.address().port}/api/company`;
  try {
    assert.equal((await fetch(url)).status, 401);
    const login = await fetch(url.replace('/company', '/auth/login'), {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ubms': '1' }, body: JSON.stringify({ username: 'meet', password: 'owner-pass-1' }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    const changed = await fetch(url.replace('/company', '/auth/change-password'), {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ubms': '1', cookie }, body: JSON.stringify({ oldPassword: 'owner-pass-1', newPassword: 'owner-pass-2' }),
    });
    assert.equal(changed.status, 200);
    const c = await (await fetch(url, { headers: { cookie } })).json();
    assert.deepEqual(Object.keys(c), ['name', 'address', 'phone', 'email', 'gstin']);
    assert.equal(c.name, before.name);
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)); }
});
