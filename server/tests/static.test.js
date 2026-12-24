'use strict';
// Static files: the face models are cached by the tablets, text is gzipped,
// and an unchanged file answers 304 so a restart downloads almost nothing.
process.env.UBMS_DB = ':memory:';
process.env.UBMS_OWNER_PASSWORD = 'owner-pass-1';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const zlib = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');
const app = require('../app');
const db = require('../db');

let server, port;
test.before(async () => {
  app.init();
  server = http.createServer(app.handle);
  await new Promise(r => server.listen(0, r));
  port = server.address().port;
});
test.after(() => { server.closeAllConnections(); server.close(); db.close(); });

function get(p, headers = {}) {
  return new Promise((resolve, reject) => {
    http.get({ port, path: p, headers, agent: false }, (res) => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

test('face models are cached for a month and revalidate with 304', async () => {
  const a = await get('/lib/face/tiny_face_detector_model.bin');
  assert.equal(a.status, 200);
  assert.match(a.headers['cache-control'], /max-age=2592000/);
  assert.ok(a.headers.etag);
  assert.equal(a.body.length, fs.statSync(path.join(__dirname, '..', '..', 'lib/face/tiny_face_detector_model.bin')).size);
  const b = await get('/lib/face/tiny_face_detector_model.bin', { 'If-None-Match': a.headers.etag });
  assert.equal(b.status, 304);
  assert.equal(b.body.length, 0);
});

test('scripts are gzipped when the browser accepts it', async () => {
  const plain = await get('/lib/face/face-api.js');
  const gz = await get('/lib/face/face-api.js', { 'Accept-Encoding': 'gzip, deflate, br' });
  assert.equal(gz.headers['content-encoding'], 'gzip');
  assert.ok(gz.body.length < plain.body.length / 2, `gzip ${gz.body.length} vs ${plain.body.length}`);
  assert.ok(zlib.gunzipSync(gz.body).equals(plain.body));
});

test('pages are never kept stale and the kiosk page is served', async () => {
  const k = await get('/kiosk', { 'Accept-Encoding': 'gzip' });
  assert.equal(k.status, 200);
  assert.equal(k.headers['cache-control'], 'no-cache');
  assert.match(zlib.gunzipSync(k.body).toString(), /id="boot"/);
  const again = await get('/kiosk', { 'If-None-Match': k.headers.etag });
  assert.equal(again.status, 304);
});
