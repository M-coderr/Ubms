'use strict';
// Office https: a self-signed certificate made on first start, kept in
// server-data/tls/. The uBMS Android apps trust it by its fingerprint (they ask
// once, "trust this server?"), so the camera works on the office Wi-Fi too:
// Android only allows the camera on https pages.
//
// The certificate is built here with Node's own crypto, so no openssl is needed.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// --- minimal DER encoder ------------------------------------------------------
function len(n) {
  if (n < 0x80) return Buffer.from([n]);
  const bytes = [];
  while (n > 0) { bytes.unshift(n & 0xff); n >>= 8; }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
const tlv = (tag, body) => Buffer.concat([Buffer.from([tag]), len(body.length), body]);
const seq = (...items) => tlv(0x30, Buffer.concat(items));
const set = (...items) => tlv(0x31, Buffer.concat(items));
function int(buf) {
  if (buf[0] & 0x80) buf = Buffer.concat([Buffer.from([0]), buf]);
  return tlv(0x02, buf);
}
function oid(str) {
  const p = str.split('.').map(Number);
  const out = [40 * p[0] + p[1]];
  for (const v of p.slice(2)) {
    const b = [v & 0x7f];
    for (let x = v >> 7; x > 0; x >>= 7) b.unshift(0x80 | (x & 0x7f));
    out.push(...b);
  }
  return tlv(0x06, Buffer.from(out));
}
const utf8 = (s) => tlv(0x0c, Buffer.from(s, 'utf8'));
const NULL = Buffer.from([0x05, 0x00]);
function time(d) {
  // UTCTime up to 2049, GeneralizedTime after
  const iso = d.toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z';
  return d.getUTCFullYear() < 2050 ? tlv(0x17, Buffer.from(iso.slice(2))) : tlv(0x18, Buffer.from(iso));
}
const ctx = (n, body) => tlv(0xa0 + n, body);
const bits = (buf) => tlv(0x03, Buffer.concat([Buffer.from([0]), buf]));

function makeCertificate(commonName, ips = []) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const sha256Rsa = seq(oid('1.2.840.113549.1.1.11'), NULL);
  const name = seq(set(seq(oid('2.5.4.3'), utf8(commonName))));
  const now = new Date(Date.now() - 24 * 3600 * 1000);
  const until = new Date(now.getTime() + 20 * 365 * 24 * 3600 * 1000);
  // subjectAltName: localhost + office IPs (the apps check the fingerprint, not the name)
  const alt = [tlv(0x82, Buffer.from('localhost'))];
  for (const ip of ips) {
    const parts = String(ip).split('.').map(Number);
    if (parts.length === 4 && parts.every(n => n >= 0 && n <= 255)) alt.push(tlv(0x87, Buffer.from(parts)));
  }
  const extensions = ctx(3, seq(
    seq(oid('2.5.29.17'), tlv(0x04, seq(...alt))),
    seq(oid('2.5.29.19'), tlv(0x04, seq())), // basicConstraints: not a CA
  ));
  const tbs = seq(
    ctx(0, int(Buffer.from([2]))),             // version 3
    int(crypto.randomBytes(16)),
    sha256Rsa, name, seq(time(now), time(until)), name,
    publicKey.export({ type: 'spki', format: 'der' }),
    extensions,
  );
  const signature = crypto.sign('sha256', tbs, privateKey);
  const der = seq(tbs, sha256Rsa, bits(signature));
  const b64 = der.toString('base64').match(/.{1,64}/g).join('\n');
  return {
    cert: `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`,
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  };
}

function fingerprint(certPem) {
  return new crypto.X509Certificate(certPem).fingerprint256; // AA:BB:...
}

// Loads server-data/tls/{cert,key}.pem, making them on first use.
function load(dataDir, ips) {
  const dir = path.join(dataDir, 'tls');
  const certFile = path.join(dir, 'cert.pem');
  const keyFile = path.join(dir, 'key.pem');
  let made = false;
  if (!fs.existsSync(certFile) || !fs.existsSync(keyFile)) {
    const { cert, key } = makeCertificate('uBMS office server', ips);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(keyFile, key, { mode: 0o600 });
    fs.writeFileSync(certFile, cert);
    made = true;
  }
  const cert = fs.readFileSync(certFile, 'utf8');
  return { cert, key: fs.readFileSync(keyFile, 'utf8'), fingerprint: fingerprint(cert), made };
}

module.exports = { makeCertificate, fingerprint, load };
