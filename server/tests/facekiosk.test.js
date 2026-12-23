'use strict';
// Registering faces on the gate tablet: an HR / manager signs in on the kiosk
// for 15 minutes (X-Face-Admin token) while the gate login stays signed in.
process.env.UBMS_DB = ':memory:';
process.env.UBMS_OWNER_PASSWORD = 'owner-pass-1';
process.env.TZ = 'Asia/Kolkata';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../app');
const db = require('../db');

let server, base, seeded;

function client() {
  let cookie = '';
  const call = async (method, url, body, extra = {}) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Ubms': '1', ...(cookie ? { Cookie: cookie } : {}), ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let data = null;
    try { data = await res.json(); } catch (e) {}
    return { status: res.status, data };
  };
  return { call, get: (u, h) => call('GET', u, undefined, h), post: (u, b, h) => call('POST', u, b ?? {}, h) };
}
const passwordFor = (u) => seeded.text.split('\n').find(l => l.includes(`username: ${u} `)).match(/password: (\S+)/)[1];
async function signIn(username, newPassword = 'secret-123') {
  const c = client();
  const pw = username === 'meet' ? 'owner-pass-1' : passwordFor(username);
  const r = await c.post('/api/auth/login', { username, password: pw });
  assert.equal(r.status, 200);
  if (r.data.me.mustChange) assert.equal((await c.post('/api/auth/change-password', { oldPassword: pw, newPassword })).status, 200);
  return c;
}
const vec = (seed) => Array.from({ length: 128 }, (_, i) => Math.sin(seed * 10 + i) / 10);

test.before(async () => {
  ({ seeded } = app.init());
  server = http.createServer(app.handle);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.closeAllConnections(); server.close(); db.close(); });

test('HR registers a face on the gate kiosk without signing the gate out', async () => {
  const owner = await signIn('meet');
  const k = await owner.post('/api/admin/kiosk-login', { username: 'gatetab2' });
  assert.equal(k.status, 200);
  const gate = client();
  assert.equal((await gate.post('/api/auth/login', { username: 'gatetab2', password: k.data.password })).status, 200);

  // a login that still has its temporary password, or cannot register faces, is refused
  assert.equal((await gate.post('/api/face/kiosk-admin', { username: 'niraj', password: passwordFor('niraj') })).status, 403);
  const op = await signIn('kanu');
  assert.ok(op);
  assert.equal((await gate.post('/api/face/kiosk-admin', { username: 'kanu', password: 'secret-123' })).status, 403);
  assert.equal((await gate.post('/api/face/kiosk-admin', { username: 'parth', password: 'wrong' })).status, 401);
  // only the gate tablet may ask
  assert.equal((await client().post('/api/face/kiosk-admin', { username: 'parth', password: 'x' })).status, 401);

  await signIn('parth'); // manager, sets own password
  const adm = await gate.post('/api/face/kiosk-admin', { username: 'parth', password: 'secret-123' });
  assert.equal(adm.status, 200, JSON.stringify(adm.data));
  const H = { 'X-Face-Admin': adm.data.token };
  assert.ok(new Date(adm.data.expires) - Date.now() <= 15 * 60000 + 1000);

  const me = await gate.get('/api/auth/me', H);
  assert.equal(me.data.me.name, 'Parth');
  const staff = await gate.get('/api/face/staff', H);
  assert.equal(staff.status, 200);
  const person = staff.data.staff.find(s => s.active && !s.enrolled);
  const en = await gate.post('/api/face/enroll', { staffId: person.staffId, descriptors: [vec(7), vec(7), vec(7)], consent: true }, H);
  assert.equal(en.status, 200, JSON.stringify(en.data));
  assert.equal(db.get('faces', person.staffId).enrolledBy, 'Parth');

  // the token does not work for anything else, and the gate is still signed in
  assert.equal((await client().get('/api/payroll/half?month=2026-12', H)).status, 401);
  assert.equal((await gate.get('/api/face/kiosk')).status, 200);
  const gm = await gate.get('/api/auth/me');
  assert.ok(gm.data.me.permissions.includes('kiosk.use'));

  // going back ends the token
  assert.equal((await gate.post('/api/face/kiosk-admin/end', {}, H)).status, 200);
  assert.equal((await gate.get('/api/face/staff', H)).status, 401);
});
