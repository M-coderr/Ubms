'use strict';
// Logins, password hashing and sessions.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const db = require('./db');
const { ROLES, roleFromLegacy, permissionsFor } = require('./roles');

const SESSION_DAYS = 30;
const COOKIE = 'ubms_sid';

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(pw), salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(pw, stored) {
  const [alg, saltHex, hashHex] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(String(pw), Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

function tempPassword() {
  // readable: no 0/O/1/l
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (const b of crypto.randomBytes(8)) s += chars[b % chars.length];
  return s;
}

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------
function getAccountByUsername(username) {
  return db.raw().prepare('SELECT * FROM accounts WHERE username = ?').get(String(username || '').trim());
}
function getAccount(id) {
  return db.raw().prepare('SELECT * FROM accounts WHERE id = ?').get(id);
}
function getAccountByProfile(profileId) {
  return db.raw().prepare('SELECT * FROM accounts WHERE profile_id = ?').get(profileId);
}
function listAccounts() {
  return db.raw().prepare('SELECT id, username, kind, role, profile_id, display_name, active, must_change, created_at, last_login FROM accounts ORDER BY kind DESC, display_name').all();
}

function createAccount({ username, password, kind, role, profileId, displayName, mustChange = true }) {
  if (!username || !password) throw httpError(400, 'Username and password are required');
  if (!ROLES[role]) throw httpError(400, `Unknown role ${role}`);
  if (String(password).length < 6) throw httpError(400, 'Password must be at least 6 characters');
  if (getAccountByUsername(username)) throw httpError(409, `Username "${username}" is already taken`);
  const id = `ACC-${crypto.randomBytes(6).toString('hex')}`;
  db.raw().prepare(`INSERT INTO accounts(id, username, pass_hash, kind, role, profile_id, display_name, active, must_change, created_at)
    VALUES(?,?,?,?,?,?,?,1,?,?)`).run(id, String(username).trim(), hashPassword(password), kind, role, profileId, displayName, mustChange ? 1 : 0, new Date().toISOString());
  return getAccount(id);
}

function updateAccount(id, { role, active, password, mustChange, username }) {
  const acc = getAccount(id);
  if (!acc) throw httpError(404, 'Account not found');
  if (role !== undefined) {
    if (!ROLES[role]) throw httpError(400, `Unknown role ${role}`);
    if (acc.kind === 'customer' && role !== 'customer') throw httpError(400, 'Customer logins always have the customer role');
    if (acc.kind === 'staff' && role === 'customer') throw httpError(400, 'Staff cannot be given the customer role');
    db.raw().prepare('UPDATE accounts SET role = ? WHERE id = ?').run(role, id);
  }
  if (username !== undefined && username !== acc.username) {
    if (getAccountByUsername(username)) throw httpError(409, `Username "${username}" is already taken`);
    db.raw().prepare('UPDATE accounts SET username = ? WHERE id = ?').run(String(username).trim(), id);
  }
  if (active !== undefined) {
    db.raw().prepare('UPDATE accounts SET active = ? WHERE id = ?').run(active ? 1 : 0, id);
    if (!active) db.raw().prepare('DELETE FROM sessions WHERE account_id = ?').run(id);
  }
  if (password !== undefined) {
    if (String(password).length < 6) throw httpError(400, 'Password must be at least 6 characters');
    db.raw().prepare('UPDATE accounts SET pass_hash = ?, must_change = ? WHERE id = ?')
      .run(hashPassword(password), mustChange === false ? 0 : 1, id);
    // a reset is also how a lost phone is locked out: sign out every device
    db.raw().prepare('DELETE FROM sessions WHERE account_id = ?').run(id);
  } else if (mustChange !== undefined) {
    db.raw().prepare('UPDATE accounts SET must_change = ? WHERE id = ?').run(mustChange ? 1 : 0, id);
  }
  return getAccount(id);
}

// Create a login for every existing staff member and customer on first run.
function seedAccounts() {
  const count = db.raw().prepare('SELECT COUNT(*) AS n FROM accounts').get().n;
  if (count > 0) return null;
  const lines = [];
  const used = new Set();
  const uniq = (base) => {
    let u = base.toLowerCase().replace(/[^a-z0-9]/g, '') || 'user';
    let n = u, i = 2;
    while (used.has(n)) n = `${u}${i++}`;
    used.add(n);
    return n;
  };
  for (const m of db.list('users.team')) {
    const role = roleFromLegacy(m);
    const username = uniq(String(m.name || m.id).split(' ')[0]);
    const pw = role === 'owner' && process.env.UBMS_OWNER_PASSWORD ? process.env.UBMS_OWNER_PASSWORD : tempPassword();
    createAccount({ username, password: pw, kind: 'staff', role, profileId: m.id, displayName: m.name || username });
    lines.push(`${(m.name || '').padEnd(20)} staff     ${ROLES[role].label.padEnd(36)} username: ${username.padEnd(14)} password: ${pw}`);
  }
  for (const c of db.list('users.customers')) {
    const username = uniq(c.abbr || c.company || c.name);
    const pw = tempPassword();
    createAccount({ username, password: pw, kind: 'customer', role: 'customer', profileId: c.id, displayName: c.company || c.name });
    lines.push(`${(c.company || c.name || '').padEnd(20)} customer  ${'Customer'.padEnd(36)} username: ${username.padEnd(14)} password: ${pw}`);
  }
  if (!lines.length) {
    const pw = process.env.UBMS_OWNER_PASSWORD || tempPassword();
    createAccount({ username: 'owner', password: pw, kind: 'staff', role: 'owner', profileId: 'USR-OWNER', displayName: 'Owner' });
    lines.push(`Owner                staff     Owner / Super Admin                  username: owner          password: ${pw}`);
  }
  const text = [
    'uBMS first-run logins. Everyone must change this temporary password at first login.',
    'Hand each person their own line, then DELETE this file.',
    '',
    ...lines, '',
  ].join('\n');
  const file = path.join(db.DATA_DIR, 'FIRST_LOGIN_PASSWORDS.txt');
  if (process.env.UBMS_DB !== ':memory:') {
    fs.mkdirSync(db.DATA_DIR, { recursive: true });
    fs.writeFileSync(file, text);
  }
  return { file, text };
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------
function createSession(accountId, userAgent, minutes = null) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = new Date();
  const exp = new Date(now.getTime() + (minutes ? minutes * 60000 : SESSION_DAYS * 86400000));
  db.raw().prepare('INSERT INTO sessions(token_hash, account_id, created_at, expires_at, user_agent) VALUES(?,?,?,?,?)')
    .run(sha(token), accountId, now.toISOString(), exp.toISOString(), String(userAgent || '').slice(0, 200));
  db.raw().prepare('UPDATE accounts SET last_login = ? WHERE id = ?').run(now.toISOString(), accountId);
  return { token, expires: exp };
}

function destroySession(token) {
  if (token) db.raw().prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token));
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

// Resolve the request's session into a context object used everywhere else.
function contextFromRequest(req, cookieName = COOKIE) {
  return contextFromToken(parseCookies(req.headers.cookie)[cookieName]);
}

function contextFromToken(token) {
  if (!token) return null;
  const row = db.raw().prepare(`SELECT a.*, s.expires_at FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = ?`).get(sha(token));
  if (!row || !row.active || new Date(row.expires_at) < new Date()) return null;
  return buildContext(row, token);
}

function buildContext(acc, token = null) {
  return {
    token,
    accountId: acc.id,
    username: acc.username,
    kind: acc.kind,
    role: acc.role,
    profileId: acc.profile_id,
    name: acc.display_name,
    mustChange: !!acc.must_change,
    permissions: permissionsFor(acc.role),
    isCustomer: acc.kind === 'customer',
  };
}

// Simple brute-force protection: 8 failures per username+IP per 15 minutes.
const failures = new Map();
function tooManyAttempts(key) {
  const now = Date.now();
  const list = (failures.get(key) || []).filter(t => now - t < 15 * 60000);
  failures.set(key, list);
  return list.length >= 8;
}
function recordFailure(key) {
  const list = failures.get(key) || [];
  list.push(Date.now());
  failures.set(key, list);
}

function login(username, password, ip, userAgent) {
  const key = `${String(username).toLowerCase()}|${ip}`;
  if (tooManyAttempts(key)) throw httpError(429, 'Too many failed attempts. Try again in 15 minutes.');
  const acc = getAccountByUsername(username);
  if (!acc || !acc.active || !verifyPassword(password, acc.pass_hash)) {
    recordFailure(key);
    throw httpError(401, 'Wrong username or password');
  }
  failures.delete(key);
  const session = createSession(acc.id, userAgent);
  db.audit(acc.username, 'login');
  return { session, ctx: buildContext(acc, session.token) };
}

// Face registration on the gate tablet: an HR / manager signs in on the kiosk
// for a short time without signing the gate login out. Returns a 15-minute
// token sent in the X-Face-Admin header (never a cookie).
const FACE_ADMIN_MINUTES = 15;
function faceAdminLogin(username, password, ip, userAgent) {
  const key = `${String(username).toLowerCase()}|${ip}`;
  if (tooManyAttempts(key)) throw httpError(429, 'Too many failed attempts. Try again in 15 minutes.');
  const acc = getAccountByUsername(username);
  if (!acc || !acc.active || !verifyPassword(password, acc.pass_hash)) {
    recordFailure(key);
    throw httpError(401, 'Wrong username or password');
  }
  failures.delete(key);
  const ctx = buildContext(acc);
  if (ctx.isCustomer || !ctx.permissions.includes('face.enroll')) throw httpError(403, 'This login cannot register faces. Use an HR, accountant, manager or owner login.');
  if (ctx.mustChange) throw httpError(403, 'This login still has its temporary password. Change it in uBMS first.');
  const session = createSession(acc.id, `face-admin ${String(userAgent || '')}`, FACE_ADMIN_MINUTES);
  db.audit(acc.username, 'face-admin-login');
  return { token: session.token, expires: session.expires.toISOString(), name: ctx.name };
}

function changePassword(ctx, oldPw, newPw) {
  const acc = getAccount(ctx.accountId);
  if (!verifyPassword(oldPw, acc.pass_hash)) throw httpError(400, 'Current password is wrong');
  if (String(newPw).length < 6) throw httpError(400, 'New password must be at least 6 characters');
  if (oldPw === newPw) throw httpError(400, 'Choose a different password');
  db.raw().prepare('UPDATE accounts SET pass_hash = ?, must_change = 0 WHERE id = ?').run(hashPassword(newPw), acc.id);
  // sign out other devices
  db.raw().prepare('DELETE FROM sessions WHERE account_id = ? AND token_hash != ?').run(acc.id, sha(ctx.token || ''));
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

module.exports = {
  COOKIE, SESSION_DAYS, hashPassword, verifyPassword, tempPassword,
  createAccount, updateAccount, listAccounts, getAccount, getAccountByProfile, seedAccounts,
  login, faceAdminLogin, destroySession, contextFromRequest, contextFromToken, createSession, buildContext, changePassword, parseCookies, httpError,
};
