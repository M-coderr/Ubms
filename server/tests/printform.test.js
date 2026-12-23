'use strict';
// Printing order form fields on job cards: die / butter new or repeat
// (worked out from earlier jobs, can be changed) and printing colour names.
// Run with:  npm test   (in-memory database; nothing on disk changes)

process.env.UBMS_DB = ':memory:';
process.env.UBMS_OWNER_PASSWORD = 'owner-pass-1';
process.env.TZ = 'Asia/Kolkata';

const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../app');
const db = require('../db');
const jobs = require('../jobs');
const { permissionsFor } = require('../roles');

const owner = { name: 'Meet', username: 'meet', role: 'owner', profileId: 'USR-ADM-01', permissions: permissionsFor('owner'), isCustomer: false };

test.before(() => { app.init(); });
test.after(() => { db.close(); });

function makeOrder(id, items) {
  db.tx(() => db.put('orders', {
    id, customerOrderId: id.split('-').pop(), customerId: 'CUST-001', customerName: 'Test', customerCompany: 'A2 Sons',
    status: 'approved', stage: 'approved', items, subtotal: 0, total: 0, timeline: [],
  }, 'test'));
}
const cards = (pcs) => ({ itemIndex: 0, pcs: pcs.map(p => ({ ups: 11, colours: 2, ...p })) });

test('first job: new die and new butter; same size later: repeat die; same item again: repeat butter', () => {
  makeOrder('TGRS63-ORD-2026-A2S01', [{ id: 'I1', itemCode: 'A2S_Tag_1', name: 'A2 Sons tag', quantity: 10000, unitPrice: 2, total: 20000,
    isMultiCard: true, cards: [{ title: 'Grey', dimension: '2.25X3.85 INCH' }, { title: 'White', dimension: '2.25X4.50 INCH' }] }]);
  const first = jobs.createJobCards(owner, { orderId: 'TGRS63-ORD-2026-A2S01', items: [cards([{}, { colourNames: 'Black' }])] }).jobs;
  assert.deepEqual(first.map(j => [j.dieStatus, j.butterStatus]), [['new', 'new'], ['new', 'new']]);
  assert.equal(first[0].issuedSheets, 946); // 10,000 + 400 wastage at 11 ups
  assert.equal(first[1].colourNames, 'Black');

  // a different item with the grey tag's size (written differently): the die exists, the artwork is new
  makeOrder('TGRS64-ORD-2026-A2S02', [{ id: 'I2', itemCode: 'A2S_Tag_2', name: 'Other tag', quantity: 5000, unitPrice: 2, total: 10000, dimension: '2.25 x 3.85' }]);
  const second = jobs.createJobCards(owner, { orderId: 'TGRS64-ORD-2026-A2S02', items: [cards([{}])] }).jobs;
  assert.equal(second[0].dieStatus, 'repeat');
  assert.equal(second[0].butterStatus, 'new');

  // repeat order of the first item: both repeat
  makeOrder('TGRS65-ORD-2026-A2S03', [{ id: 'I3', itemCode: 'A2S_Tag_1', name: 'A2 Sons tag', quantity: 10000, unitPrice: 2, total: 20000,
    isMultiCard: true, cards: [{ title: 'Grey', dimension: '2.25X3.85 INCH' }, { title: 'White', dimension: '2.25X4.50 INCH' }] }]);
  const third = jobs.createJobCards(owner, { orderId: 'TGRS65-ORD-2026-A2S03', items: [cards([{}, {}])] }).jobs;
  assert.deepEqual(third.map(j => [j.dieStatus, j.butterStatus]), [['repeat', 'repeat'], ['repeat', 'repeat']]);
});

test('form fields can be changed and are checked', () => {
  const job = db.find('production', j => j.orderId === 'TGRS64-ORD-2026-A2S02')[0];
  const [saved] = jobs.setPrintForm(owner, { pcs: [{ jobId: job.jobId, dieStatus: 'new', butterStatus: 'repeat', colourNames: 'Black and White' }] });
  assert.equal(saved.dieStatus, 'new');
  assert.equal(saved.butterStatus, 'repeat');
  assert.equal(db.get('production', job.jobId).colourNames, 'Black and White');
  assert.throws(() => jobs.setPrintForm(owner, { pcs: [{ jobId: job.jobId, dieStatus: 'old', butterStatus: 'new' }] }), /new or repeat/);
});

test('older job cards without the fields get them worked out on the board', () => {
  const all = db.list('production');
  const old = { ...all.find(j => j.orderId === 'TGRS65-ORD-2026-A2S03') };
  delete old.dieStatus; delete old.butterStatus;
  const filled = jobs.withPrintForm(old, all);
  assert.equal(filled.dieStatus, 'repeat');
  assert.equal(filled.butterStatus, 'repeat');
});
