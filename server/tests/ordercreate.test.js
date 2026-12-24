'use strict';
// Order booking rules: rate entered at approval, notes stay internal,
// placeholder pictures are not artwork, die new/repeat without a size.
// Run with:  npm test   (in-memory database; nothing on disk changes)

process.env.UBMS_DB = ':memory:';
process.env.UBMS_OWNER_PASSWORD = 'owner-pass-1';
process.env.TZ = 'Asia/Kolkata';

const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../app');
const db = require('../db');
const access = require('../access');
const wf = require('../workflow');
const jobs = require('../jobs');
const { permissionsFor } = require('../roles');

const owner = { name: 'Meet', username: 'meet', role: 'owner', profileId: 'USR-ADM-01', permissions: permissionsFor('owner'), isCustomer: false };

test.before(() => { app.init(); });
test.after(() => { db.close(); });

const item = (over = {}) => ({ id: 'I1', itemCode: 'MGC_Tag_9', name: 'MGC_Tag_9', type: 'Tag', quantity: 5000, unitPrice: 0, total: 0, dori: 'Regular', plastic: 'None', image: '', ...over });

test('admin booking keeps production notes internal and has no prices', () => {
  const o = app.createOrder(owner, {
    customerId: 'CUST-001', priority: 'urgent', items: [item()], subtotal: 0, total: 0,
    internalNotes: [{ id: 'N-1', author: 'Meet', text: 'Bundle in 100s' }], customerNotes: '',
  });
  assert.equal(o.status, 'pending');
  assert.equal(o.priority, 'urgent');
  assert.equal(o.internalNotes[0].text, 'Bundle in 100s');
  assert.equal(access.customerOrderView(o).internalNotes, undefined, 'customer does not see production notes');
  assert.equal(o.expectedDelivery, undefined);
});

test('an order cannot be approved while an item has no rate', () => {
  const o = db.find('orders', x => x.items && x.items[0] && x.items[0].itemCode === 'MGC_Tag_9')[0];
  assert.throws(() => access.guard(owner, 'orders', o, { ...o, status: 'approved' }), /Enter the rate for MGC_Tag_9/);
  assert.throws(() => access.guard(owner, 'orders', o, { ...o, status: 'confirmed' }), /Enter the rate/);
  const priced = { ...o, status: 'approved', items: o.items.map(i => ({ ...i, unitPrice: 2.5, total: 12500 })) };
  assert.doesNotThrow(() => access.guard(owner, 'orders', o, priced));
  // saving rates without approving is fine
  assert.doesNotThrow(() => access.guard(owner, 'orders', o, { ...o, items: priced.items }));
});

test('placeholder pictures are not artwork', () => {
  assert.equal(wf.itemImage({}, { image: 'https://placehold.co/120x120/1e293b/ffffff?text=Tag' }), null);
  assert.equal(wf.itemImage({ artwork: 'data:image/png;base64,AA' }, { image: 'https://placehold.co/1x1' }), 'data:image/png;base64,AA');
});

test('die is new / repeat by the same item and pc when the order has no size', () => {
  const earlier = [{ jobId: 'JO-1-P1', itemCode: 'A', pcNo: 1, size: '', createdAt: '2026-01-01' }];
  const now = { jobId: 'JO-2-P1', itemCode: 'A', pcNo: 1, size: '', createdAt: '2026-02-01' };
  assert.equal(jobs.printFormDefaults(now, earlier).dieStatus, 'repeat');
  assert.equal(jobs.printFormDefaults({ ...now, itemCode: 'B' }, earlier).dieStatus, 'new');
});
