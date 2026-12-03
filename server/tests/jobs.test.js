'use strict';
// Job cards per item, shop-floor start/end with helpers, karigar assignment,
// per-item dispatch with the tags-made alert, and the test user switch.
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

let server, base, seeded;

function client() {
  const jar = {};
  const call = async (method, url, body) => {
    const cookie = Object.entries(jar).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Ubms': '1', ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const set of res.headers.getSetCookie()) {
      const [pair] = set.split(';');
      const i = pair.indexOf('=');
      jar[pair.slice(0, i)] = pair.slice(i + 1);
    }
    let data = null;
    try { data = await res.json(); } catch (e) {}
    return { status: res.status, data };
  };
  return { call, jar, get: (u) => call('GET', u), post: (u, b) => call('POST', u, b ?? {}) };
}

function passwordFor(username) {
  const line = seeded.text.split('\n').find(l => l.includes(`username: ${username} `));
  return line.match(/password: (\S+)/)[1];
}

async function signIn(username) {
  const c = client();
  const pw = username === 'meet' ? 'owner-pass-1' : passwordFor(username);
  const r = await c.post('/api/auth/login', { username, password: pw });
  assert.equal(r.status, 200, `login ${username}: ${JSON.stringify(r.data)}`);
  if (r.data.me.mustChange) {
    const ch = await c.post('/api/auth/change-password', { oldPassword: pw, newPassword: 'secret-123' });
    assert.equal(ch.status, 200, JSON.stringify(ch.data));
  }
  return c;
}

const ok = (r, label) => { assert.equal(r.status, 200, `${label}: ${JSON.stringify(r.data)}`); return r.data; };

test.before(async () => {
  ({ seeded } = app.init());
  server = http.createServer(app.handle);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); db.close(); });

let owner, cutter, printer, puncher, helper, karigar, karigar2, orderId;

test('wastage: 200 per full 5,000, minimum 200', () => {
  assert.deepEqual([1000, 4999, 5000, 7500, 9999, 10000, 12000, 15000].map(wf.wastageFor), [200, 200, 200, 200, 200, 400, 400, 600]);
});

test('sign in', async () => {
  owner = await signIn('meet');
  cutter = await signIn('dilip');
  printer = await signIn('kanu');
  puncher = await signIn('shivakant');
  helper = await signIn('raju');
  karigar = await signIn('sumit');
  karigar2 = await signIn('sunita');
});

test('owner places and approves a 2-item order (item 1 has 2 pcs)', async () => {
  const r = ok(await owner.post('/api/orders/create', {
    order: {
      customerId: 'CUST-001',
      items: [
        { id: 'A', name: 'Two Pc Tag', itemCode: 'TPT', quantity: 10000, unitPrice: 2, total: 20000, dori: 'Regular', plastic: 'None', doriRate: 0.2,
          isMultiCard: true, cards: [{ title: '1st Pc', catalogCode: 'Paper #01', dimension: '2x4' }, { title: '2nd Pc', catalogCode: 'Paper #02', dimension: '2x3' }] },
        { id: 'B', name: 'Plain Card', quantity: 3000, unitPrice: 1, total: 3000, dori: 'None', plastic: 'None' },
      ],
      subtotal: 23000, total: 23000,
    },
  }), 'create order');
  orderId = r.order.id;
  ok(await owner.post('/api/sync', { changes: [{ coll: 'orders', upserts: [{ id: orderId, set: { status: 'approved' } }] }] }), 'approve');
});

test('plan shows pcs, wastage and paper for each item', async () => {
  const p = ok(await owner.get(`/api/production/plan/${encodeURIComponent(orderId)}`), 'plan');
  assert.equal(p.items.length, 2);
  assert.equal(p.items[0].pcs.length, 2);
  assert.equal(p.items[0].wastage, 400);
  assert.equal(p.items[0].productionQty, 10400);
  assert.equal(p.items[1].wastage, 200);
  assert.equal((await printer.get(`/api/production/plan/${encodeURIComponent(orderId)}`)).status, 403, 'operators cannot plan');
});

test('job cards: one number per item, one record per pc, no duplicates', async () => {
  const bad = await owner.post('/api/production/jobs', { orderId, items: [{ itemIndex: 0, pcs: [{ ups: 12, colours: 4 }] }] });
  assert.equal(bad.status, 400, 'must give every pc');
  const r = ok(await owner.post('/api/production/jobs', { orderId, items: [
    { itemIndex: 0, priority: 'urgent', note: 'Match shade', pcs: [{ ups: 12, colours: 4 }, { ups: 16, colours: 2, sheets: 700 }] },
    { itemIndex: 1, pcs: [{ ups: 20, colours: 1 }] },
  ] }), 'create jobs');
  assert.deepEqual(r.jobNumbers, ['JO-0001', 'JO-0002']);
  assert.deepEqual(r.jobs.map(j => j.jobId), ['JO-0001-P1', 'JO-0001-P2', 'JO-0002-P1']);
  const p1 = db.get('production', 'JO-0001-P1');
  assert.equal(p1.issuedSheets, Math.ceil(10400 / 12));
  assert.equal(db.get('production', 'JO-0001-P2').issuedSheets, 700, 'sheets can be overridden');
  assert.equal(p1.priority, 'urgent');
  assert.equal(db.get('orders', orderId).stage, 'cutting');
  const again = await owner.post('/api/production/jobs', { orderId, items: [{ itemIndex: 1, pcs: [{ ups: 20, colours: 1 }] }] });
  assert.equal(again.status, 409);
  assert.match(again.data.error, /JO-0002/);
});

test('cutting is one tap; printing needs start, helpers and end', async () => {
  ok(await cutter.post('/api/production/cut', { jobId: 'JO-0001-P1' }), 'cut');
  assert.equal(wf.jobStage(db.get('production', 'JO-0001-P1')), 'printing');

  // printing needs 3 people by default: operator + 2 helpers
  const few = await printer.post('/api/production/start', { jobId: 'JO-0001-P1', helperIds: ['USR-HLP-01'] });
  assert.equal(few.status, 400);
  assert.match(few.data.error, /at least 3/);
  ok(await printer.post('/api/production/start', { jobId: 'JO-0001-P1', helperIds: ['USR-HLP-01', 'USR-HLP-02'] }), 'start printing');

  // the helper sees it on their phone
  const work = ok(await helper.get('/api/me/work'), 'helper work');
  assert.equal(work.running.length, 1);
  assert.equal(work.running[0].jobId, 'JO-0001-P1');
  assert.equal(work.running[0].step, 'printing');

  // a busy helper cannot be picked for another job
  ok(await cutter.post('/api/production/cut', { jobId: 'JO-0002-P1' }), 'cut 2');
  const meBusy = await printer.post('/api/production/start', { jobId: 'JO-0002-P1', helperIds: ['USR-PNC-01', 'USR-CUT-01'] });
  assert.equal(meBusy.status, 409);
  assert.match(meBusy.data.error, /Kanu is busy/);
  const busy = await owner.post('/api/production/start', { jobId: 'JO-0002-P1', helperIds: ['USR-HLP-01', 'USR-PNC-01'] });
  assert.equal(busy.status, 409);
  assert.match(busy.data.error, /Raju is busy/);

  // only the operator who started (or a supervisor) can end
  assert.equal((await helper.post('/api/production/end', { jobId: 'JO-0001-P1', goodQty: 850 })).status, 403);
  const j = db.get('production', 'JO-0001-P1');
  db.put('production', { ...j, printing: { ...j.printing, running: { ...j.printing.running, startedAt: new Date(Date.now() - 45 * 60000).toISOString() } } });
  const end = ok(await printer.post('/api/production/end', { jobId: 'JO-0001-P1', goodQty: 850 }), 'end printing');
  assert.equal(end.job.printing.status, 'completed');
  assert.equal(end.job.printing.running, undefined);
  assert.ok(Math.abs(end.job.printing.hours - 0.75) < 0.02, `hours ${end.job.printing.hours}`);
  assert.equal(end.job.printing.manHours > 2.2, true, 'man-hours count all 3 people');
  assert.equal(ok(await helper.get('/api/me/work'), 'w').running.length, 0, 'gone from helper phone');
});

const runPunch = async (jobId, goodQty = 840) => {
  ok(await puncher.post('/api/production/start', { jobId, helperIds: ['USR-HLP-02'] }), `start punch ${jobId}`);
  ok(await puncher.post('/api/production/end', { jobId, goodQty }), `end punch ${jobId}`);
};
const runPrint = async (jobId, goodQty = 650) => {
  ok(await printer.post('/api/production/start', { jobId, helperIds: ['USR-HLP-01', 'USR-HLP-02'] }), `start print ${jobId}`);
  ok(await printer.post('/api/production/end', { jobId, goodQty }), `end print ${jobId}`);
};

test('handwork appears only once ALL pcs of the item are punched', async () => {
  await runPunch('JO-0001-P1');
  assert.equal(db.get('handwork', `HW-${orderId}-1`), null, 'P2 not done yet');
  ok(await cutter.post('/api/production/cut', { jobId: 'JO-0001-P2' }), 'cut P2');
  await runPrint('JO-0001-P2');
  await runPunch('JO-0001-P2');
  const batch = db.get('handwork', `HW-${orderId}-1`);
  assert.ok(batch, 'batch created');
  assert.equal(batch.limitQty, 10400);
});

test('hold blocks work; cancel frees the item for a new job card', async () => {
  ok(await owner.post('/api/production/hold', { jobNumber: 'JO-0002', onHold: true }), 'hold');
  const held = await printer.post('/api/production/start', { jobId: 'JO-0002-P1', helperIds: ['USR-HLP-01', 'USR-HLP-02'] });
  assert.equal(held.status, 409);
  assert.match(held.data.error, /on hold/);
  ok(await owner.post('/api/production/cancel', { jobNumber: 'JO-0002', reason: 'wrong paper' }), 'cancel');
  const r = ok(await owner.post('/api/production/jobs', { orderId, items: [{ itemIndex: 1, pcs: [{ ups: 20, colours: 1 }] }] }), 'recreate');
  assert.deepEqual(r.jobNumbers, ['JO-0003'], 'numbers are never reused');
});

test('manager assigns one karigar; only that karigar can enter tags made', async () => {
  const id = `HW-${orderId}-1`;
  assert.equal((await karigar.post('/api/handwork/assign', { batchId: id, karigarId: 'USR-LAB-01' })).status, 403);
  ok(await owner.post('/api/handwork/assign', { batchId: id, karigarId: 'USR-LAB-01' }), 'assign');
  assert.equal(ok(await karigar.get('/api/me/work'), 'w').handwork.length, 1);
  assert.equal(ok(await karigar2.get('/api/me/work'), 'w').handwork.length, 0);
  assert.equal((await karigar2.post('/api/me/handwork/done', { batchId: id, tagsMade: 100 })).status, 403);
  const other = await owner.post('/api/handwork/entry', { batchId: id, karigarId: 'USR-LAB-02', pieces: 10 });
  assert.equal(other.status, 400, 'supervisor cannot book it to another karigar');

  ok(await karigar.post('/api/me/handwork/done', { batchId: id, tagsMade: 10450 }), 'tags made');
  const b = db.get('handwork', id);
  assert.equal(b.status, 'completed');
  assert.equal(b.overLimit, true);
  const item = db.get('orders', orderId).items[0];
  assert.equal(item.producedQuantity, 10450);
  assert.equal(item.producedOverLimit, true);
  const ledger = db.list('payroll.pieceRateLedger').filter(l => l.jobId === id);
  assert.equal(ledger.length, 1, 'paid once for the whole item, not per pc');
  assert.equal(ledger[0].piecesCompleted, 10450);
});

test('a finished item is dispatched on its own; bill uses tags made and flags the excess', async () => {
  const q = ok(await owner.get('/api/dispatch/queue'), 'queue');
  const row = q.readyItems.find(r => r.orderId === orderId);
  assert.equal(row.itemIndex, 0);
  assert.equal(row.qty, 10450);
  assert.equal(row.overLimit, true);
  assert.ok(!q.readyItems.some(r => r.orderId === orderId && r.itemIndex === 1), 'item 2 still in production');

  const notReady = await owner.post('/api/dispatch', { orderId, itemIndexes: [1], carrier: 'DTDC' });
  assert.equal(notReady.status, 409);
  const d = ok(await owner.post('/api/dispatch', { orderId, itemIndexes: [0], carrier: 'DTDC', trackingNumber: 'D1' }), 'dispatch item 1');
  assert.notEqual(d.order.status, 'shipped', 'order not shipped while item 2 is pending');
  assert.equal(d.order.items[0].dispatched, true);
  assert.equal(d.invoice.items.length, 1);
  assert.equal(d.invoice.items[0].quantity, 10450);
  assert.equal(d.invoice.items[0].overLimit, true);
  assert.equal(d.invoice.qtyAlert, true);
  assert.equal(db.get('orders', orderId).stage, 'cutting', 'stage follows the remaining item');

  // finish item 2 (no dori/plastic -> straight to dispatch). 3,000 + 200 at
  // 20 ups = 160 sheets; 159 punched -> 3,180 tags counted from punching.
  ok(await cutter.post('/api/production/cut', { jobId: 'JO-0003-P1' }), 'cut');
  await runPrint('JO-0003-P1', 160);
  await runPunch('JO-0003-P1', 159);
  assert.equal(db.get('orders', orderId).status, 'ready_dispatch');
  const row2 = ok(await owner.get('/api/dispatch/queue'), 'queue').readyItems.find(r => r.orderId === orderId && r.itemIndex === 1);
  assert.equal(row2.madeQty, 3180);
  assert.equal(row2.qty, 3180);
  const d2 = ok(await owner.post('/api/dispatch', { orderId, carrier: 'DTDC' }), 'dispatch rest');
  assert.equal(d2.order.status, 'shipped');
  assert.equal(d2.invoice.items[0].quantity, 3180, 'billed at tags made from punching');
  assert.equal(d2.invoice.qtyAlert, false);
});

test('test user switch: owner only, can switch back, and can be turned off', async () => {
  assert.equal((await printer.get('/api/test/users')).status, 403);
  const list = ok(await owner.get('/api/test/users'), 'users');
  const sumit = list.users.find(u => u.username === 'sumit');
  const meetAcc = list.users.find(u => u.username === 'meet');
  const sw = ok(await owner.post('/api/test/switch', { accountId: sumit.id }), 'switch');
  assert.equal(sw.me.username, 'sumit');
  assert.ok(sw.me.testSwitch, 'switcher stays available');
  const me = ok(await owner.get('/api/auth/me'), 'me');
  assert.equal(me.me.username, 'sumit');
  assert.equal((await owner.get('/api/invoices')).status, 403, 'acts with the karigar\'s rights');
  // a user who never changed their temporary password still works while switched
  const parth = list.users.find(u => u.username === 'parth');
  ok(await owner.post('/api/test/switch', { accountId: parth.id }), 'switch to parth');
  assert.equal((await owner.get('/api/orders')).status, 200);
  const back = ok(await owner.post('/api/test/switch', { accountId: meetAcc.id }), 'back');
  assert.equal(back.me.username, 'meet');
  assert.equal(owner.jar.ubms_test_owner, '', 'owner cookie cleared');

  ok(await owner.post('/api/settings/testing', { userSwitch: false }), 'turn off');
  assert.equal((await owner.get('/api/test/users')).status, 403);
  assert.equal(ok(await owner.get('/api/auth/me'), 'me').me.testSwitch, null);
});
