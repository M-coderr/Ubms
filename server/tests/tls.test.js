'use strict';
// Office https certificate (server/tls.js) and the face-registration page route.
process.env.UBMS_DB = ':memory:';
process.env.UBMS_OWNER_PASSWORD = 'owner-pass-1';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const https = require('node:https');
const http = require('node:http');
const tls = require('../tls');
const app = require('../app');
const db = require('../db');

test.before(() => app.init());
test.after(() => db.close());

test('makes a valid self-signed certificate that serves https', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ubms-tls-'));
  const a = tls.load(dir, ['192.168.1.20']);
  assert.equal(a.made, true);
  const x = new crypto.X509Certificate(a.cert);
  assert.ok(x.verify(x.publicKey), 'self-signature checks out');
  assert.match(x.subjectAltName, /192\.168\.1\.20/);
  assert.ok(new Date(x.validTo) > new Date(Date.now() + 10 * 365 * 864e5));
  const b = tls.load(dir, []);
  assert.equal(b.made, false, 'kept on the next start');
  assert.equal(b.fingerprint, a.fingerprint);

  const server = https.createServer({ cert: a.cert, key: a.key }, app.handle);
  await new Promise(r => server.listen(0, r));
  const got = await new Promise((resolve, reject) => {
    https.get({ port: server.address().port, path: '/face-register', rejectUnauthorized: false, agent: false }, (res) => {
      const fp = res.socket.getPeerCertificate().fingerprint256;
      let body = ''; res.on('data', c => body += c);
      res.on('end', () => resolve({ status: res.statusCode, body, fp }));
    }).on('error', reject);
  });
  server.closeAllConnections(); server.close();
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(got.status, 200);
  assert.match(got.body, /Face Registration/);
  assert.equal(got.fp, a.fingerprint);
});

test('serves the native bridge script', async () => {
  const server = http.createServer(app.handle);
  await new Promise(r => server.listen(0, r));
  const res = await fetch(`http://localhost:${server.address().port}/js/native.js`);
  const text = await res.text();
  server.closeAllConnections(); server.close();
  assert.equal(res.status, 200);
  assert.match(text, /uBMSNative/);
});
