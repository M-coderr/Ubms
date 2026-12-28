'use strict';
// HTTP routes. Every /api route except login requires a signed-in session and
// checks the caller's role permissions on the server.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const db = require('./db');
const auth = require('./auth');
const access = require('./access');
const wf = require('./workflow');
const ops = require('./operations');
const acct = require('./accounting');
const pay = require('./payroll');
const engine = require('./payrollEngine');
const face = require('./face');
const hr = require('./hr');
const settlement = require('./settlement');
const jobs = require('./jobs');
const { ROLES, PERMISSIONS, can, permissionsFor } = require('./roles');

const { httpError } = auth;
const MAX_BODY = 30 * 1024 * 1024; // artwork images are sent inline

// ---------------------------------------------------------------------------
// Static files: only the app's own folders are served (never data/ or the db)
// ---------------------------------------------------------------------------
const STATIC_ROOTS = ['css', 'js', 'lib', 'icons'];
const STATIC_FILES = ['index.html', 'staff.html', 'kiosk.html', 'face-register.html', 'manifest.webmanifest', 'sw.js'];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.bin': 'application/octet-stream',
};

// Text files are sent gzipped (face-api.js shrinks from 1.3 MB to about 0.3 MB);
// the compressed copy is kept in memory until the file changes.
const GZIP_EXT = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg']);
const gzipCache = new Map(); // file -> { tag, body }

// The screens are written in JSX. The server turns them into plain JavaScript
// once (and again only when a file changes), so phones and slow PCs no longer
// download the compiler and do this work on every page load.
const isScreen = (rel) => rel === 'js/app.js' || /^js\/components\/[\w.-]+\.js$/.test(rel);
const compiled = new Map(); // file -> { tag, code }
let babel = null;
function compileScreen(file, tag) {
  const hit = compiled.get(file);
  if (hit && hit.tag === tag) return hit.code;
  if (!babel) babel = require('../lib/babel.min.js');
  const out = babel.transform(fs.readFileSync(file, 'utf8'), { presets: ['react'], sourceType: 'script', compact: true, comments: false, filename: path.basename(file) });
  const code = Buffer.from(out.code, 'utf8');
  compiled.set(file, { tag, code });
  return code;
}
const fileTag = (stat, extra = '') => `"${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}${extra}"`;

// Compile every screen just after start, one at a time, so the first person
// to open uBMS does not wait for it.
function warmScreens() {
  const files = [path.join(db.ROOT, 'js', 'app.js'), ...fs.readdirSync(path.join(db.ROOT, 'js', 'components')).filter(f => f.endsWith('.js')).map(f => path.join(db.ROOT, 'js', 'components', f))];
  const next = () => {
    const f = files.shift();
    if (!f) return;
    try { compileScreen(f, fileTag(fs.statSync(f), '-c')); } catch (e) { console.error(`Could not prepare ${path.basename(f)}: ${e.message}`); }
    setImmediate(next);
  };
  setImmediate(next);
}

function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath).replace(/^\/+/, '');
  if (rel === '') rel = 'index.html';
  if (rel === 'staff' || rel === 'app') rel = 'staff.html';
  if (rel === 'kiosk') rel = 'kiosk.html';
  if (rel === 'face-register') rel = 'face-register.html';
  const top = rel.split('/')[0];
  if (!(STATIC_FILES.includes(rel) || (STATIC_ROOTS.includes(top) && rel.includes('/')))) return false;
  const file = path.normalize(path.join(db.ROOT, rel));
  if (!file.startsWith(db.ROOT + path.sep) || !fs.existsSync(file)) return false;
  const stat = fs.statSync(file);
  if (!stat.isFile()) return false;
  const ext = path.extname(file).toLowerCase();
  const screen = isScreen(rel);
  const tag = fileTag(stat, screen ? '-c' : '');
  // lib/ holds third-party files and face models that never change between
  // updates: the tablets keep them for a month (and check with the ETag after).
  const cache = ext === '.html' || rel === 'sw.js' ? 'no-cache'
    : top === 'lib' ? 'public, max-age=2592000' : 'public, max-age=300';
  const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache, ETag: tag, 'Last-Modified': stat.mtime.toUTCString() };
  if (req.headers['if-none-match'] === tag) { res.writeHead(304, headers); res.end(); return true; }
  const gzip = GZIP_EXT.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (gzip) {
    let hit = gzipCache.get(file);
    if (!hit || hit.tag !== tag) {
      hit = { tag, body: zlib.gzipSync(screen ? compileScreen(file, tag) : fs.readFileSync(file), { level: 6 }) };
      gzipCache.set(file, hit);
    }
    res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': hit.body.length, Vary: 'Accept-Encoding' });
    res.end(req.method === 'HEAD' ? undefined : hit.body);
    return true;
  }
  if (screen) {
    const code = compileScreen(file, tag);
    res.writeHead(200, { ...headers, 'Content-Length': code.length, Vary: 'Accept-Encoding' });
    res.end(req.method === 'HEAD' ? undefined : code);
    return true;
  }
  res.writeHead(200, { ...headers, 'Content-Length': stat.size, ...(GZIP_EXT.has(ext) ? { Vary: 'Accept-Encoding' } : {}) });
  if (req.method === 'HEAD') { res.end(); return true; }
  fs.createReadStream(file).pipe(res);
  return true;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function send(res, status, body, headers = {}) {
  const data = JSON.stringify(body);
  const head = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers };
  const plain = () => { res.writeHead(status, head); res.end(data); };
  if (data.length < 4096 || !/\bgzip\b/.test(String((res.req && res.req.headers['accept-encoding']) || ''))) return plain();
  // long lists (orders with their artwork) travel much smaller
  zlib.gzip(data, { level: 1 }, (err, small) => {
    if (res.destroyed || res.headersSent) return;
    if (err) return plain();
    res.writeHead(status, { ...head, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
    res.end(small);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(httpError(413, 'Request too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').replace(/^﻿/, '');
      if (!raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(httpError(400, 'Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function require_(ctx, ...perms) {
  if (!ctx) throw httpError(401, 'Please sign in');
  if (ctx.mustChange) throw httpError(403, 'Change your temporary password first');
  if (perms.length && !can(ctx, ...perms)) throw httpError(403, 'Your role does not allow this');
}
function requireStaff(ctx, ...perms) {
  require_(ctx, ...perms);
  if (ctx.isCustomer) throw httpError(403, 'Staff only');
}

function isSecure(req) {
  return req.socket.encrypted || String(req.headers['x-forwarded-proto'] || '').includes('https');
}

function sessionCookie(req, token, maxAgeSec) {
  return `${auth.COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${isSecure(req) ? '; Secure' : ''}`;
}

function clientIp(req) {
  // the forwarded address is believed only from the tunnel on this computer;
  // anyone else could make one up to get past the sign-in attempt limit
  const from = String(req.socket.remoteAddress || '');
  const local = /^(::1|(::ffff:)?127\.)/.test(from);
  return String((local && (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'])) || from).split(',')[0].trim();
}

function meInfo(ctx) {
  let profile = null;
  if (ctx.isCustomer) profile = db.get('users.customers', ctx.profileId);
  else profile = db.get('users.team', ctx.profileId);
  return {
    accountId: ctx.accountId, username: ctx.username, name: ctx.name, kind: ctx.kind, role: ctx.role,
    roleLabel: (ROLES[ctx.role] || {}).label, permissions: ctx.permissions, profileId: ctx.profileId,
    mustChange: ctx.mustChange, profile,
    testSwitch: canTestSwitch(ctx) ? { by: ctx.switchedBy || ctx.name } : null,
  };
}

// ---------------------------------------------------------------------------
// Test user switch (owner only, while Settings > testing.userSwitch is on).
// The owner's own session is kept in a second cookie so they can switch back.
// ---------------------------------------------------------------------------
const TEST_OWNER_COOKIE = 'ubms_test_owner';

function canTestSwitch(ctx) {
  if (!ctx || wf.getSetting('testing').userSwitch === false) return false;
  return !!ctx.switchedBy || ctx.role === 'owner';
}

function applyTestSwitch(req, ctx) {
  if (!ctx) return ctx;
  const ownerToken = auth.parseCookies(req.headers.cookie)[TEST_OWNER_COOKIE];
  if (!ownerToken || ownerToken === ctx.token) return ctx;
  const owner = auth.contextFromToken(ownerToken);
  if (!owner || owner.role !== 'owner' || wf.getSetting('testing').userSwitch === false) return ctx;
  return { ...ctx, switchedBy: owner.name, ownerToken, mustChange: false };
}

function testCookie(req, token, maxAgeSec) {
  return `${TEST_OWNER_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${isSecure(req) ? '; Secure' : ''}`;
}

function switchUser(req, ctx, accountId) {
  if (!canTestSwitch(ctx)) throw httpError(403, 'User switching is off');
  const ownerToken = ctx.switchedBy ? ctx.ownerToken : ctx.token;
  const owner = auth.contextFromToken(ownerToken);
  const target = auth.getAccount(accountId);
  if (!target || !target.active) throw httpError(404, 'Login not found or disabled');
  if (ctx.switchedBy) auth.destroySession(ctx.token);
  const maxAge = auth.SESSION_DAYS * 86400;
  if (owner && target.id === owner.accountId) {
    return { me: meInfo(owner), cookies: [sessionCookie(req, ownerToken, maxAge), testCookie(req, '', 0)] };
  }
  const session = auth.createSession(target.id, `test-switch by ${owner ? owner.username : '?'}`);
  db.audit(owner ? owner.username : ctx.username, 'test-switch-user', 'accounts', target.id);
  const next = { ...auth.buildContext(target, session.token), switchedBy: owner ? owner.name : ctx.name, ownerToken, mustChange: false };
  return { me: meInfo(next), cookies: [sessionCookie(req, session.token, maxAge), testCookie(req, ownerToken, maxAge)] };
}

// ---------------------------------------------------------------------------
// Order creation with sequential IDs (TGRSnn-ORD-YYYY-ABCnn)
// ---------------------------------------------------------------------------
function abbrFor(company, given) {
  if (given) return String(given).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const clean = String(company || '').replace(/[^a-zA-Z0-9\s]/g, '').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length > 1) return words.map(w => w[0].toUpperCase()).join('');
  return (clean.slice(0, 3) || 'ITM').toUpperCase();
}

function createOrder(ctx, incoming) {
  return db.tx(() => {
    const order = { ...incoming };
    let customer = null;
    if (ctx.isCustomer) {
      customer = db.get('users.customers', ctx.profileId);
      if (!customer) throw httpError(400, 'Customer profile missing');
    } else {
      customer = db.get('users.customers', order.customerId) || null;
    }
    if (customer) {
      Object.assign(order, {
        customerId: customer.id, customerName: customer.name, customerCompany: customer.company,
        customerEmail: customer.email, customerPhone: customer.phone,
      });
    }
    if (!order.customerId) throw httpError(400, 'Choose a customer');
    if (!Array.isArray(order.items) || !order.items.length) throw httpError(400, 'An order needs at least one item');
    order.status = 'pending';
    order.stage = 'pending';
    if (ctx.isCustomer) {
      delete order.internalNotes; delete order.assignedTo; delete order.expectedDelivery;
      // the rate is entered by whoever approves the order, not by the customer
      order.items = access.cleanCustomerItems(order.items.map(it => ({ ...it, unitPrice: 0 })));
      for (const k of ['adminReview', 'costing', 'tracking', 'approvedBy', 'createdAt']) delete order[k];
      Object.assign(order, { subtotal: 0, discount: 0, tax: 0, shipping: 0, total: 0, priority: 'normal' });
    }
    else if (!Array.isArray(order.internalNotes)) delete order.internalNotes;

    const all = db.list('orders');
    // last rate of a repeated item, from this party's earlier orders (a hint for approval)
    const lastRates = new Map();
    for (const prev of all.filter(x => x.customerId === order.customerId).sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))) {
      for (const it of prev.items || []) if (it.itemCode && Number(it.unitPrice) > 0) lastRates.set(it.itemCode, Number(it.unitPrice));
    }
    order.items = order.items.map(it => {
      const c = { ...it };
      delete c.lastRate;
      if (c.itemCode && lastRates.has(c.itemCode)) c.lastRate = lastRates.get(c.itemCode);
      return c;
    });
    let maxGlobal = 0;
    for (const o of all) { const m = String(o.id).match(/^TGRS(\d+)/); if (m) maxGlobal = Math.max(maxGlobal, Number(m[1])); }
    const abbr = abbrFor(order.customerCompany, (customer && customer.abbr) || order.customerAbbr);
    let maxCust = 0;
    const re = new RegExp(`(?:^|[-_])${abbr}[-_]?(\\d+)$`);
    for (const o of all) { const m = String(o.customerOrderId || o.id).match(re); if (m) maxCust = Math.max(maxCust, Number(m[1])); }
    const custId = `${abbr}${String(maxCust + 1).padStart(2, '0')}`;
    const year = new Date().getFullYear();
    let g = maxGlobal + 1;
    while (db.get('orders', `TGRS${String(g).padStart(2, '0')}-ORD-${year}-${custId}`)) g++;
    order.id = `TGRS${String(g).padStart(2, '0')}-ORD-${year}-${custId}`;
    order.customerOrderId = custId;
    order.createdAt = order.createdAt || new Date().toISOString();
    order.createdBy = ctx.name;
    db.put('orders', order, ctx.username);
    return ctx.isCustomer ? access.customerOrderView(order) : order;
  });
}

// ---------------------------------------------------------------------------
// Staff / customer onboarding (Users & Access screen)
// ---------------------------------------------------------------------------
function adminAccounts() {
  const accounts = auth.listAccounts();
  const byProfile = new Map(accounts.map(a => [a.profile_id, a]));
  return {
    roles: Object.entries(ROLES).map(([key, r]) => ({ key, label: r.label, permissions: r.permissions })),
    permissions: PERMISSIONS,
    accounts,
    staffWithoutLogin: db.list('users.team').filter(m => !byProfile.has(m.id)).map(m => ({ id: m.id, name: m.name, roleLabel: m.roleLabel })),
    customersWithoutLogin: db.list('users.customers').filter(c => !byProfile.has(c.id)).map(c => ({ id: c.id, name: c.name, company: c.company })),
  };
}

function createLogin(ctx, { profileId, kind, username, role }) {
  const profile = kind === 'customer' ? db.get('users.customers', profileId) : db.get('users.team', profileId);
  if (!profile) throw httpError(404, 'Profile not found');
  if (auth.getAccountByProfile(profileId)) throw httpError(409, 'This person already has a login');
  const password = auth.tempPassword();
  const acc = auth.createAccount({
    username, password, kind, role: kind === 'customer' ? 'customer' : role,
    profileId, displayName: kind === 'customer' ? (profile.company || profile.name) : profile.name,
  });
  db.audit(ctx.username, 'create-login', 'accounts', acc.id, { username, role: acc.role });
  const { pass_hash, ...safe } = acc;
  return { account: safe, password };
}

function addStaff(ctx, b) {
  if (!b.name) throw httpError(400, 'Name is required');
  if (!ROLES[b.role] || b.role === 'customer') throw httpError(400, 'Choose a role');
  return db.tx(() => {
    const id = `USR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const member = {
      id, name: b.name.trim(), email: b.email || '', phone: b.phone || '', role: b.role, roleLabel: ROLES[b.role].label,
      department: b.department || '', status: 'Active', avatar: b.name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase(),
    };
    db.put('users.team', member, ctx.username);
    const shift = db.get('payroll.shifts', b.shiftId) || db.list('payroll.shifts')[0] || {};
    db.put('payroll.staffSummary', {
      staffId: id, name: member.name, role: member.roleLabel, employeeType: b.employeeType || 'Machine Operator',
      department: member.department, shiftId: shift.shiftId || null, shiftName: shift.name || null,
      wageType: b.wageType || 'Monthly Basis', monthlySalary: Number(b.monthlySalary) || 0, dailyWage: Number(b.dailyWage) || 0,
      ratePerTag: Number(b.ratePerTag) || 0, workingDays: 26, presentDays: 0, leavesTaken: 0, overtimeHours: 0,
      overtimeRatePerHour: Number(b.overtimeRatePerHour) || 0, bonus: 0, deductions: 0, netPayable: 0, status: 'Pending',
    }, ctx.username);
    let login = null;
    if (b.username) login = createLogin(ctx, { profileId: id, kind: 'staff', username: b.username, role: b.role });
    return { member, login };
  });
}

function addCustomer(ctx, b) {
  if (!b.company && !b.name) throw httpError(400, 'Company or contact name is required');
  if (b.username && !can(ctx, 'users.manage')) throw httpError(403, 'Your role cannot create logins');
  const key = (v) => String(v || '').trim().toLowerCase();
  const same = db.list('users.customers').find(c => key(c.company) && key(c.company) === key(b.company || b.name));
  if (same) throw httpError(409, `${same.company} is already a party`);
  return db.tx(() => {
    const id = `CUST-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const c = {
      id, name: b.name || b.company, company: b.company || b.name, email: b.email || '', phone: b.phone || '',
      address: b.address || '', gstin: b.gstin || '', brands: Array.isArray(b.brands) ? b.brands : [],
      abbr: abbrFor(b.company || b.name, b.abbr), totalOrders: 0, spentTotal: 0,
      avatar: String(b.name || b.company).split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase(),
    };
    db.put('users.customers', c, ctx.username);
    let login = null;
    if (b.username) login = createLogin(ctx, { profileId: id, kind: 'customer', username: b.username });
    return { customer: c, login };
  });
}

function saveSettings(ctx, id, body) {
  if (!wf.DEFAULT_SETTINGS[id] && id !== 'accounts_opening') throw httpError(404, 'Unknown settings');
  return db.tx(() => {
    const current = db.get('settings', id) || { id };
    const next = { ...current, ...body, id };
    if (id === 'payroll_rules') {
      const num = (k, min, max) => { if (body[k] !== undefined) next[k] = Math.min(max, Math.max(min, Number(body[k]) || 0)); };
      num('otAfterMinutes', 0, 240); num('otStepMinutes', 1, 120); num('otMultiplier', 0, 3); num('defaultGraceMinutes', 0, 120);
      num('halfDayMinHours', 0, 12); num('emiMaxPercent', 0, 100); num('standardHours', 1, 16);
      if (body.salaryBasis !== undefined && !['calendar', 'fixed26', 'fixed30'].includes(body.salaryBasis)) throw httpError(400, 'Unknown salary basis');
      for (const k of ['lateRule', 'earlyLeaveRule']) if (body[k] !== undefined && !['minutes', 'none'].includes(body[k])) throw httpError(400, `Unknown ${k}`);
      if (body.weeklyOffDays !== undefined) next.weeklyOffDays = [...new Set((body.weeklyOffDays || []).map(Number).filter(d => d >= 0 && d <= 6))];
      next.otNeedsApproval = body.otNeedsApproval !== undefined ? !!body.otNeedsApproval : current.otNeedsApproval;
    }
    if (id === 'holidays') {
      next.list = (body.list || []).filter(h => /^\d{4}-\d{2}-\d{2}$/.test(h.date)).map(h => ({ date: h.date, name: String(h.name || 'Holiday').slice(0, 60) }))
        .sort((a, b) => a.date.localeCompare(b.date));
    }
    if (id === 'leave_policy') {
      next.yearStartMonth = [1, 4].includes(Number(body.yearStartMonth)) ? Number(body.yearStartMonth) : (current.yearStartMonth || 4);
      next.types = (body.types || current.types || []).filter(t => t && t.key && t.name).map(t => ({
        key: String(t.key).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6), name: String(t.name).slice(0, 40), paid: !!t.paid,
        perYear: t.perYear === null || t.perYear === '' || t.perYear === undefined ? null : Math.max(0, Number(t.perYear) || 0), encash: !!t.encash,
      }));
      if (!next.types.length) throw httpError(400, 'Keep at least one leave type');
      if (new Set(next.types.map(t => t.key)).size !== next.types.length) throw httpError(400, 'Leave type codes must be different');
    }
    if (id === 'testing') next.userSwitch = !!body.userSwitch;
    if (id === 'face') {
      next.matchThreshold = Math.min(0.6, Math.max(0.3, Number(next.matchThreshold) || 0.45));
      next.minMargin = Math.min(0.3, Math.max(0, Number(next.minMargin) || 0));
      next.framesNeeded = Math.min(10, Math.max(1, Math.round(Number(next.framesNeeded) || 3)));
      next.voiceName = String(next.voiceName || '').slice(0, 80);
    }
    if (id === 'production_steps') {
      next.steps = (body.steps || []).filter(s => wf.PROD_STEPS.includes(s.key)).map(s => ({ key: s.key, label: s.label || s.key, minStaff: Math.max(1, Number(s.minStaff) || 1) }));
    }
    db.put('settings', next, ctx.username);
    return next;
  });
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------
const routes = [];
const route = (method, pattern, handler, opts = {}) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler, opts });
};

// --- auth -------------------------------------------------------------------
// Version check: the version this server started with, and the one now on disk.
// They differ when the files were updated but the server was not restarted.
const pkgVersion = () => { try { return JSON.parse(fs.readFileSync(path.join(db.ROOT, 'package.json'), 'utf8')).version; } catch (e) { return null; } };
const STARTED_VERSION = pkgVersion();
route('GET', '/api/version', async (req, res) => {
  const onDisk = pkgVersion();
  send(res, 200, { running: STARTED_VERSION, onDisk, restartNeeded: !!onDisk && onDisk !== STARTED_VERSION });
});

route('POST', '/api/auth/login', async (req, res, { body }) => {
  const { session, ctx } = auth.login(body.username, body.password, clientIp(req), req.headers['user-agent']);
  send(res, 200, { me: meInfo(ctx) }, { 'Set-Cookie': sessionCookie(req, session.token, auth.SESSION_DAYS * 86400) });
}, { public: true });

route('POST', '/api/auth/logout', async (req, res, { ctx }) => {
  if (ctx) auth.destroySession(ctx.token);
  send(res, 200, { ok: true }, { 'Set-Cookie': [sessionCookie(req, '', 0), testCookie(req, '', 0)] });
}, { public: true });

// --- test user switch -------------------------------------------------------
route('GET', '/api/test/users', async (req, res, { ctx }) => {
  if (!canTestSwitch(ctx)) throw httpError(403, 'User switching is off');
  const users = auth.listAccounts().filter(a => a.active).map(a => ({
    id: a.id, username: a.username, name: a.display_name, kind: a.kind, role: a.role, roleLabel: (ROLES[a.role] || {}).label || a.role,
  }));
  send(res, 200, { users, current: ctx.accountId });
});
route('POST', '/api/test/switch', async (req, res, { ctx, body }) => {
  const out = switchUser(req, ctx, body.accountId);
  send(res, 200, { me: out.me }, { 'Set-Cookie': out.cookies });
});

route('GET', '/api/auth/me', async (req, res, { ctx }) => {
  // 200 with me: null keeps the browser console clean on the sign-in page
  send(res, 200, { me: ctx ? meInfo(ctx) : null });
}, { public: true });

route('POST', '/api/auth/change-password', async (req, res, { ctx, body }) => {
  if (!ctx) throw httpError(401, 'Please sign in');
  auth.changePassword(ctx, body.oldPassword, body.newPassword);
  const acc = auth.getAccount(ctx.accountId);
  send(res, 200, { me: meInfo(auth.buildContext(acc, ctx.token)) });
}, { public: true });

// --- generic data (used by the existing screens) ------------------------------
const SCREEN_LISTS = ['orders', 'users', 'products', 'estimates', 'invoices', 'payments', 'production', 'payroll', 'messages', 'label_types', 'catalogs', 'inventory', 'production_cycles'];
route('GET', '/api/rev', async (req, res, { ctx }) => { require_(ctx); send(res, 200, { rev: db.currentRev(), lists: db.collectionRevs(SCREEN_LISTS) }); });

// Company details printed on bills: customers print their own bills too, so
// any signed-in user may read these five fields (and nothing else).
route('GET', '/api/company', async (req, res, { ctx }) => {
  require_(ctx);
  const c = wf.getSetting('company');
  send(res, 200, Object.fromEntries(['name', 'address', 'phone', 'email', 'gstin'].map(k => [k, String(c[k] || '').trim()])));
});

route('POST', '/api/sync', async (req, res, { ctx, body }) => {
  require_(ctx);
  send(res, 200, access.applySync(ctx, body.changes, wf.afterWrite));
});

route('POST', '/api/orders/create', async (req, res, { ctx, body }) => {
  require_(ctx);
  if (!ctx.isCustomer && !can(ctx, 'orders.create')) throw httpError(403, 'Your role cannot place orders');
  send(res, 200, { order: createOrder(ctx, body.order || body) });
});

route('GET', '/api/orders/:id/progress', async (req, res, { ctx, params }) => {
  require_(ctx);
  const o = db.get('orders', params.id);
  if (!o || (ctx.isCustomer && o.customerId !== ctx.profileId)) throw httpError(404, 'Order not found');
  if (!ctx.isCustomer && !can(ctx, 'orders.view', 'production.view', 'dispatch.manage', 'billing.view')) throw httpError(403, 'Not allowed');
  send(res, 200, wf.progressFor(o));
});

// Dashboard: counts the browser cannot work out from the lists it already has.
// Each one only for people who can act on it.
route('GET', '/api/dashboard', async (req, res, { ctx }) => {
  requireStaff(ctx, 'orders.view');
  const out = {};
  if (can(ctx, 'dispatch.manage')) {
    const ready = jobs.readyItems();
    out.readyItems = ready.length;
    out.readyOrders = new Set(ready.map(x => x.orderId)).size;
  }
  if (can(ctx, 'ot.approve')) out.overtime = engine.monthView(pay.localDate().slice(0, 7)).pendingOt.length;
  if (can(ctx, 'payroll.manage')) {
    const asked = hr.requestsView();
    out.leave = asked.leave.filter(q => q.status === 'pending').length;
    out.corrections = asked.corrections.filter(q => q.status === 'pending').length;
  }
  send(res, 200, out);
});

// --- production ----------------------------------------------------------------
route('GET', '/api/production/board', async (req, res, { ctx }) => { requireStaff(ctx, 'production.view'); send(res, 200, ops.board(ctx)); });
route('POST', '/api/production/entry', async (req, res, { ctx, body }) => { requireStaff(ctx, 'production.update'); send(res, 200, ops.recordEntry(ctx, body)); });
route('POST', '/api/production/materials', async (req, res, { ctx, body }) => { requireStaff(ctx, 'production.update', 'production.costing'); send(res, 200, ops.setJobMaterials(ctx, body)); });
// job cards and the shop floor (server/jobs.js)
route('GET', '/api/production/plan/:orderId', async (req, res, { ctx, params }) => { requireStaff(ctx, 'production.plan'); send(res, 200, jobs.plan(params.orderId)); });
route('POST', '/api/production/jobs', async (req, res, { ctx, body }) => { requireStaff(ctx, 'production.plan'); send(res, 200, jobs.createJobCards(ctx, body)); });
route('GET', '/api/production/order-form/:jobNumber', async (req, res, { ctx, params }) => { requireStaff(ctx, 'production.view', 'production.update', 'production.plan'); send(res, 200, jobs.orderForm(params.jobNumber)); });
route('POST', '/api/production/print-form', async (req, res, { ctx, body }) => { requireStaff(ctx, 'production.plan'); send(res, 200, { jobs: jobs.setPrintForm(ctx, body) }); });
route('POST', '/api/production/hold', async (req, res, { ctx, body }) => { requireStaff(ctx, 'production.plan'); send(res, 200, jobs.setHold(ctx, body)); });
route('POST', '/api/production/cancel', async (req, res, { ctx, body }) => { requireStaff(ctx, 'production.plan'); send(res, 200, jobs.cancelJob(ctx, body)); });
route('POST', '/api/production/cut', async (req, res, { ctx, body }) => { requireStaff(ctx, 'production.update'); send(res, 200, jobs.markCut(ctx, body)); });
route('POST', '/api/production/start', async (req, res, { ctx, body }) => { requireStaff(ctx, 'production.update'); send(res, 200, jobs.startStep(ctx, body)); });
route('POST', '/api/production/end', async (req, res, { ctx, body }) => { requireStaff(ctx, 'production.update'); send(res, 200, jobs.endStep(ctx, body)); });
route('POST', '/api/handwork/assign', async (req, res, { ctx, body }) => { requireStaff(ctx, 'handwork.update', 'production.plan'); send(res, 200, jobs.assignKarigar(ctx, body)); });
route('GET', '/api/me/work', async (req, res, { ctx }) => { requireStaff(ctx); send(res, 200, jobs.myWork(ctx)); });
route('POST', '/api/me/handwork/done', async (req, res, { ctx, body }) => { requireStaff(ctx); send(res, 200, jobs.karigarDone(ctx, body)); });
route('GET', '/api/production/costing', async (req, res, { ctx }) => { requireStaff(ctx, 'production.costing'); send(res, 200, { jobs: ops.productionCosting() }); });

// --- handwork ------------------------------------------------------------------
route('GET', '/api/handwork/board', async (req, res, { ctx }) => { requireStaff(ctx, 'handwork.view'); send(res, 200, ops.handworkBoard(ctx)); });
route('POST', '/api/handwork/entry', async (req, res, { ctx, body }) => { requireStaff(ctx, 'handwork.update'); send(res, 200, ops.recordHandwork(ctx, body)); });
route('POST', '/api/handwork/complete', async (req, res, { ctx, body }) => { requireStaff(ctx, 'handwork.update'); send(res, 200, ops.completeHandwork(ctx, body)); });
route('POST', '/api/handwork/materials', async (req, res, { ctx, body }) => { requireStaff(ctx, 'handwork.costing'); send(res, 200, ops.setHandworkMaterials(ctx, body)); });
route('GET', '/api/handwork/costing', async (req, res, { ctx }) => { requireStaff(ctx, 'handwork.costing'); send(res, 200, { batches: ops.handworkCosting() }); });

// --- dispatch & billing --------------------------------------------------------
route('GET', '/api/dispatch/queue', async (req, res, { ctx }) => { requireStaff(ctx, 'dispatch.manage'); send(res, 200, ops.dispatchQueue()); });
route('POST', '/api/dispatch', async (req, res, { ctx, body }) => { requireStaff(ctx, 'dispatch.manage'); send(res, 200, wf.dispatchOrder(ctx, body)); });
route('POST', '/api/invoices/:id/finalize', async (req, res, { ctx, body, params }) => {
  requireStaff(ctx, 'billing.manage'); send(res, 200, { invoice: wf.finalizeInvoice(ctx, params.id, body) });
});
route('POST', '/api/payments/receive', async (req, res, { ctx, body }) => { requireStaff(ctx, 'billing.manage'); send(res, 200, acct.receivePayment(ctx, body)); });
route('POST', '/api/payments/:id/cancel', async (req, res, { ctx, body, params }) => {
  requireStaff(ctx);
  if (ctx.role !== 'owner') throw httpError(403, 'Only the owner can cancel a receipt');
  send(res, 200, acct.cancelReceipt(ctx, params.id, body));
});
route('POST', '/api/orders/:id/mark-delivered', async (req, res, { ctx, params }) => {
  requireStaff(ctx, 'dispatch.manage');
  const o = db.get('orders', params.id);
  if (!o) throw httpError(404, 'Order not found');
  if (o.status !== 'shipped') throw httpError(409, 'Only dispatched orders can be marked delivered');
  const next = db.tx(() => db.put('orders', { ...o, status: 'delivered', stage: 'delivered', tracking: { ...(o.tracking || {}), status: 'Delivered', lastUpdate: wf.nowLabel() },
    timeline: [...(o.timeline || []), { stage: 'delivered', title: 'Delivered', description: 'Order delivered to customer.', timestamp: wf.nowLabel(), author: ctx.name }] }, ctx.username));
  send(res, 200, { order: next });
});

// --- accounting ----------------------------------------------------------------
const range = (url) => ({ from: url.searchParams.get('from') || null, to: url.searchParams.get('to') || null });
route('GET', '/api/accounting/meta', async (req, res, { ctx }) => { requireStaff(ctx, 'accounting.view'); send(res, 200, { expenseCategories: acct.EXPENSE_CATEGORIES, payModes: acct.PAY_MODES, opening: wf.getSetting('accounts_opening') }); });
route('GET', '/api/accounting/overview', async (req, res, { ctx, url }) => { requireStaff(ctx, 'accounting.view'); send(res, 200, acct.overview(range(url))); });
route('GET', '/api/accounting/cashbook', async (req, res, { ctx, url }) => { requireStaff(ctx, 'accounting.view'); send(res, 200, acct.cashBook(range(url))); });
route('GET', '/api/accounting/pnl', async (req, res, { ctx, url }) => { requireStaff(ctx, 'accounting.view'); send(res, 200, acct.profitAndLoss(range(url))); });
route('GET', '/api/accounting/gst', async (req, res, { ctx, url }) => { requireStaff(ctx, 'accounting.view'); send(res, 200, acct.gstSummary(range(url))); });
route('GET', '/api/accounting/order-profit', async (req, res, { ctx }) => { requireStaff(ctx, 'accounting.view'); send(res, 200, { orders: acct.orderProfit() }); });
route('POST', '/api/accounting/vendors', async (req, res, { ctx, body }) => { requireStaff(ctx, 'accounting.manage'); send(res, 200, acct.saveVendor(ctx, body)); });
route('POST', '/api/accounting/purchases', async (req, res, { ctx, body }) => { requireStaff(ctx, 'accounting.manage'); send(res, 200, acct.savePurchase(ctx, body)); });
route('POST', '/api/accounting/purchases/:id/pay', async (req, res, { ctx, body, params }) => { requireStaff(ctx, 'accounting.manage'); send(res, 200, acct.payPurchase(ctx, params.id, body)); });
route('POST', '/api/accounting/expenses', async (req, res, { ctx, body }) => { requireStaff(ctx, 'accounting.manage'); send(res, 200, acct.saveExpense(ctx, body)); });
route('POST', '/api/accounting/cashbook', async (req, res, { ctx, body }) => { requireStaff(ctx, 'accounting.manage'); send(res, 200, acct.saveCashEntry(ctx, body)); });
route('DELETE', '/api/accounting/:coll/:id', async (req, res, { ctx, params }) => { requireStaff(ctx, 'accounting.manage'); send(res, 200, { deleted: acct.deleteRecord(ctx, params.coll, params.id) }); });

// --- me (every staff member) ---------------------------------------------------
route('GET', '/api/me/payslip', async (req, res, { ctx, url }) => {
  requireStaff(ctx, 'self.payroll');
  const month = url.searchParams.get('month') || pay.localDate().slice(0, 7);
  send(res, 200, pay.payslip(ctx.profileId, month));
});
route('GET', '/api/me/summary', async (req, res, { ctx }) => {
  requireStaff(ctx);
  const today = pay.localDate();
  const punches = db.find('punches', p => p.staffId === ctx.profileId && p.date === today).sort((a, b) => a.at.localeCompare(b.at));
  const month = today.slice(0, 7);
  send(res, 200, {
    me: meInfo(ctx), today, punches,
    nextPunch: punches.length && punches[punches.length - 1].type === 'in' ? 'out' : 'in',
    attendance: db.get('payroll.dailyAttendance', `${today}|${ctx.profileId}`),
    months: [month, pay.prevMonth(month)],
    handwork: db.find('handwork_logs', l => l.karigarId === ctx.profileId && l.date.startsWith(month)),
    missedPunches: hr.missedPunches(ctx.profileId),
    pendingRequests: db.find('leave_requests', q => q.staffId === ctx.profileId && q.status === 'pending').length + db.find('attendance_requests', q => q.staffId === ctx.profileId && q.status === 'pending').length,
  });
});
// --- payroll (monthly engine) -------------------------------------------------
const monthParam = (url) => url.searchParams.get('month') || pay.localDate().slice(0, 7);
route('GET', '/api/payroll/month', async (req, res, { ctx, url }) => { requireStaff(ctx, 'payroll.view'); send(res, 200, engine.monthView(monthParam(url))); });
route('GET', '/api/payroll/range', async (req, res, { ctx, url }) => {
  requireStaff(ctx, 'payroll.view');
  send(res, 200, engine.rangeView(url.searchParams.get('from'), url.searchParams.get('to')));
});
route('GET', '/api/payroll/ot-pending', async (req, res, { ctx, url }) => {
  requireStaff(ctx, 'ot.approve');
  const v = engine.monthView(monthParam(url));
  send(res, 200, { month: v.month, status: v.status, pendingOt: v.pendingOt, rules: { otAfterMinutes: v.rules.otAfterMinutes, otStepMinutes: v.rules.otStepMinutes } });
});
route('POST', '/api/payroll/ot', async (req, res, { ctx, body }) => { requireStaff(ctx, 'ot.approve'); send(res, 200, engine.decideOt(ctx, body)); });
route('POST', '/api/payroll/day', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, engine.fixDay(ctx, body)); });
route('POST', '/api/payroll/adjust', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, engine.setAdjustment(ctx, body.month, body.staffId, body)); });
route('POST', '/api/payroll/approve', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); engine.approveMonth(ctx, body.month); send(res, 200, engine.monthView(body.month)); });
route('POST', '/api/payroll/reopen', async (req, res, { ctx, body }) => {
  requireStaff(ctx);
  if (ctx.role !== 'owner') throw httpError(403, 'Only the owner can reopen an approved month');
  engine.reopenMonth(ctx, body.month);
  send(res, 200, engine.monthView(body.month));
});
route('POST', '/api/payroll/pay', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); engine.payMonth(ctx, body.month, body); send(res, 200, engine.monthView(body.month)); });
route('POST', '/api/payroll/pay/undo', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, engine.undoPayment(ctx, String(body.month || ''), body.staffId)); });
route('POST', '/api/payroll/hold', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, engine.setHold(ctx, String(body.month || ''), body.staffId, body)); });
route('POST', '/api/payroll/correction', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, engine.addCorrection(ctx, body)); });
route('POST', '/api/payroll/correction/delete', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, engine.removeCorrection(ctx, body)); });
route('GET', '/api/payroll/bank-sheet', async (req, res, { ctx, url }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, engine.bankSheet(monthParam(url), url.searchParams.get('part'))); });
// Test attendance for trying payroll (owner only); marked so it can be removed again
route('GET', '/api/admin/test-data', async (req, res, { ctx }) => { requireStaff(ctx); if (ctx.role !== 'owner') throw httpError(403, 'Only the owner can do this'); send(res, 200, require('./testData').count()); });
route('POST', '/api/admin/test-data', async (req, res, { ctx, body }) => {
  requireStaff(ctx);
  if (ctx.role !== 'owner') throw httpError(403, 'Only the owner can do this');
  const t = require('./testData');
  send(res, 200, body.action === 'remove' ? t.remove(ctx) : t.fill(ctx, body));
});
route('GET', '/api/payroll/half', async (req, res, { ctx, url }) => { requireStaff(ctx, 'payroll.view'); send(res, 200, engine.halfView(monthParam(url))); });
route('POST', '/api/payroll/half/pay', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, engine.payHalf(ctx, String(body.month || ''), body)); });
route('POST', '/api/payroll/half/undo', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, engine.undoHalf(ctx, String(body.month || ''), body.staffId)); });
route('POST', '/api/payroll/advances', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, engine.giveAdvance(ctx, body)); });
route('POST', '/api/payroll/advances/update', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, engine.updateAdvance(ctx, body)); });
route('POST', '/api/payroll/advances/delete', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, engine.deleteAdvance(ctx, body.id)); });

// --- employees, leave, staff requests, settlement, history ------------------------
route('GET', '/api/hr/employees', async (req, res, { ctx }) => { requireStaff(ctx, 'payroll.view'); send(res, 200, { employees: hr.employees(), policy: hr.policy() }); });
route('POST', '/api/hr/profile', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, hr.updateProfile(ctx, body)); });
route('POST', '/api/hr/salary', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, { history: hr.changeSalary(ctx, body) }); });
route('POST', '/api/hr/salary/remove', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, { history: hr.removeSalaryChange(ctx, body.staffId, body.from) }); });
route('GET', '/api/hr/requests', async (req, res, { ctx }) => { requireStaff(ctx, 'payroll.view'); send(res, 200, hr.requestsView()); });
route('GET', '/api/hr/leave-balances', async (req, res, { ctx, url }) => {
  requireStaff(ctx, 'payroll.view');
  const date = url.searchParams.get('date') || pay.localDate();
  send(res, 200, { year: hr.leaveYear(date), people: hr.employees().filter(e => e.active).map(e => ({ staffId: e.staffId, name: e.name, ...hr.leaveBalances(e.staffId, date) })) });
});
route('POST', '/api/hr/leave', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, hr.requestLeave(ctx, body, { forStaff: true })); });
route('POST', '/api/hr/leave/:id/decide', async (req, res, { ctx, body, params }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, hr.decideLeave(ctx, params.id, body)); });
route('POST', '/api/hr/leave/:id/cancel', async (req, res, { ctx, params }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, hr.cancelLeave(ctx, params.id, { asHr: true })); });
route('POST', '/api/hr/correction/:id/decide', async (req, res, { ctx, body, params }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, hr.decideCorrection(ctx, params.id, body)); });
route('POST', '/api/hr/settlement/preview', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, settlement.compute(body.staffId, body.lastDay, body)); });
route('POST', '/api/hr/settlement', async (req, res, { ctx, body }) => { requireStaff(ctx, 'payroll.manage'); send(res, 200, settlement.confirm(ctx, body)); });
route('GET', '/api/hr/history', async (req, res, { ctx, url }) => {
  requireStaff(ctx, 'payroll.view');
  send(res, 200, { entries: hr.history({ from: url.searchParams.get('from'), to: url.searchParams.get('to'), staffId: url.searchParams.get('staffId') || null }) });
});
// staff themselves
route('GET', '/api/me/leave', async (req, res, { ctx }) => {
  requireStaff(ctx, 'self.payroll');
  send(res, 200, { balances: hr.leaveBalances(ctx.profileId), types: hr.policy().types, requests: hr.requestsView(ctx.profileId), missedPunches: hr.missedPunches(ctx.profileId) });
});
route('POST', '/api/me/leave', async (req, res, { ctx, body }) => { requireStaff(ctx, 'self.payroll'); send(res, 200, hr.requestLeave(ctx, body)); });
route('POST', '/api/me/leave/:id/cancel', async (req, res, { ctx, params }) => { requireStaff(ctx, 'self.payroll'); send(res, 200, hr.cancelLeave(ctx, params.id, { asHr: false })); });
route('POST', '/api/me/correction', async (req, res, { ctx, body }) => { requireStaff(ctx, 'self.payroll'); send(res, 200, hr.requestCorrection(ctx, body)); });

// --- face punch ---------------------------------------------------------------
route('GET', '/api/face/staff', async (req, res, { ctx }) => { requireStaff(ctx, 'face.enroll', 'payroll.view'); send(res, 200, { staff: face.list(), settings: wf.getSetting('face'), kioskVoices: face.kioskVoices() }); });
route('POST', '/api/face/enroll', async (req, res, { ctx, body }) => { requireStaff(ctx, 'face.enroll'); send(res, 200, face.enroll(ctx, body)); });
route('DELETE', '/api/face/:staffId', async (req, res, { ctx, params }) => { requireStaff(ctx, 'face.enroll'); send(res, 200, { deleted: face.remove(ctx, params.staffId) }); });
// HR / manager signs in on the gate kiosk to register faces (gate login stays)
route('POST', '/api/face/kiosk-admin', async (req, res, { ctx, body }) => {
  requireStaff(ctx, 'kiosk.use');
  send(res, 200, auth.faceAdminLogin(String(body.username || '').trim(), String(body.password || ''), clientIp(req), req.headers['user-agent']));
});
route('POST', '/api/face/kiosk-admin/end', async (req, res) => {
  auth.destroySession(String(req.headers['x-face-admin'] || ''));
  send(res, 200, { ok: true });
}, { public: true });
route('GET', '/api/face/kiosk', async (req, res, { ctx }) => { requireStaff(ctx, 'kiosk.use'); send(res, 200, face.kioskData()); });
route('POST', '/api/face/punch', async (req, res, { ctx, body }) => { requireStaff(ctx, 'kiosk.use'); send(res, 200, face.kioskPunch(ctx, body)); });
route('POST', '/api/face/event', async (req, res, { ctx, body }) => { requireStaff(ctx, 'kiosk.use'); send(res, 200, face.kioskEvent(ctx, body)); });
route('POST', '/api/face/kiosk-voices', async (req, res, { ctx, body }) => { requireStaff(ctx, 'kiosk.use'); send(res, 200, face.reportVoices(ctx, body)); });
route('GET', '/api/face/report', async (req, res, { ctx, url }) => { requireStaff(ctx, 'payroll.view', 'face.enroll'); send(res, 200, face.report(monthParam(url))); });
route('GET', '/api/face/photo/:punchId', async (req, res, { ctx, params }) => { requireStaff(ctx, 'payroll.view'); send(res, 200, face.photo(params.punchId)); });
route('POST', '/api/admin/kiosk-login', async (req, res, { ctx, body }) => {
  requireStaff(ctx, 'users.manage');
  const password = auth.tempPassword() + auth.tempPassword().slice(0, 4);
  const acc = auth.createAccount({ username: body.username || 'gate', password, kind: 'staff', role: 'gate_kiosk',
    profileId: `KIOSK-${crypto.randomBytes(3).toString('hex')}`, displayName: body.name || 'Gate Tablet', mustChange: false });
  db.audit(ctx.username, 'create-kiosk-login', 'accounts', acc.id);
  const { pass_hash, ...safe } = acc;
  send(res, 200, { account: safe, password });
});

// --- settings & users -------------------------------------------------------------
route('GET', '/api/settings', async (req, res, { ctx }) => {
  requireStaff(ctx);
  const out = {};
  for (const id of [...Object.keys(wf.DEFAULT_SETTINGS), 'accounts_opening']) {
    if (id === 'accounts_opening' && !can(ctx, 'accounting.view')) continue; // cash and bank balances
    const s = wf.getSetting(id);
    out[id] = s;
  }
  send(res, 200, out);
});
route('POST', '/api/settings/:id', async (req, res, { ctx, body, params }) => {
  const id = params.id;
  if (id === 'accounts_opening') requireStaff(ctx, 'accounting.manage');
  else if (id === 'holidays' || id === 'leave_policy') requireStaff(ctx, 'payroll.manage', 'settings.manage');
  else requireStaff(ctx, 'settings.manage');
  const saved = saveSettings(ctx, id, body);
  send(res, 200, saved);
});
route('GET', '/api/admin/accounts', async (req, res, { ctx }) => { requireStaff(ctx, 'users.manage'); send(res, 200, adminAccounts()); });
route('POST', '/api/admin/accounts', async (req, res, { ctx, body }) => { requireStaff(ctx, 'users.manage'); send(res, 200, createLogin(ctx, body)); });
route('POST', '/api/admin/accounts/:id', async (req, res, { ctx, body, params }) => {
  requireStaff(ctx, 'users.manage');
  if (params.id === ctx.accountId && (body.role !== undefined && body.role !== ctx.role || body.active === false)) {
    throw httpError(400, 'You cannot change your own role or disable yourself');
  }
  const out = {};
  const patch = { role: body.role, active: body.active, username: body.username };
  if (body.resetPassword) {
    out.password = auth.tempPassword(); patch.password = out.password;
    // the gate tablet has nobody to choose a new password
    patch.mustChange = (auth.getAccount(params.id) || {}).role !== 'gate_kiosk';
  }
  out.account = auth.updateAccount(params.id, patch);
  delete out.account.pass_hash;
  db.audit(ctx.username, 'update-login', 'accounts', params.id, { role: body.role, active: body.active, reset: !!body.resetPassword });
  send(res, 200, out);
});
route('POST', '/api/admin/staff', async (req, res, { ctx, body }) => { requireStaff(ctx, 'users.manage'); send(res, 200, addStaff(ctx, body)); });
route('POST', '/api/admin/customers', async (req, res, { ctx, body }) => { requireStaff(ctx, 'users.manage', 'orders.create'); send(res, 200, addCustomer(ctx, body)); });
route('POST', '/api/admin/backup', async (req, res, { ctx }) => { requireStaff(ctx, 'settings.manage'); send(res, 200, { file: path.basename(db.backup()) }); });

// --- legacy collection reads: GET /api/{collection} -------------------------------
route('GET', '/api/:name', async (req, res, { ctx, params }) => {
  require_(ctx);
  const data = access.readLegacy(ctx, params.name);
  if (data === undefined) throw httpError(404, 'Unknown collection');
  if (data === null) throw httpError(403, 'Your role cannot see this');
  if (params.name === 'settings' && !can(ctx, 'accounting.view')) return send(res, 200, data.filter(x => x.id !== 'accounts_opening'));
  // advances: which salary payment each one is (or will be) cut from
  if (params.name === 'advances' && Array.isArray(data)) {
    return send(res, 200, data.map(a => ({ ...a, cutFrom: Number(a.amount) - (Number(a.recovered) || 0) > 0 ? engine.advancePeriod(a) : (a.fromPeriod || null) })));
  }
  send(res, 200, data);
});

// ---------------------------------------------------------------------------
const FACE_ADMIN_PATHS = /^\/api\/(face\/(staff|enroll|kiosk-admin\/end)$|face\/(?!kiosk|punch|event|report|photo)[^/]+$|auth\/me$)/;

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  try {
    if (!url.pathname.startsWith('/api/')) {
      if (req.method === 'GET' || req.method === 'HEAD') {
        if (serveStatic(req, res, url.pathname)) return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('Not found');
    }
    // Cross-site request protection: browsers cannot set this header cross-origin
    // without a CORS preflight, which this server never approves.
    if (req.method !== 'GET' && req.headers['x-ubms'] !== '1') throw httpError(403, 'Missing request header');
    const r = routes.find(x => x.method === req.method && x.re.test(url.pathname));
    if (!r) throw httpError(404, 'Not found');
    const m = url.pathname.match(r.re);
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    // Face registration started on the gate kiosk: the HR / manager's short
    // token is used for the face registration calls only.
    const faceAdmin = req.headers['x-face-admin'];
    const ctx = faceAdmin && FACE_ADMIN_PATHS.test(url.pathname)
      ? auth.contextFromToken(String(faceAdmin))
      : applyTestSwitch(req, auth.contextFromRequest(req));
    const body = req.method === 'GET' ? {} : await readBody(req);
    await r.handler(req, res, { ctx, body, params, url });
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error(`[${new Date().toISOString()}] ${req.method} ${req.url}`, e);
    if (!res.headersSent) send(res, status, { error: status >= 500 ? 'Server error. Check the server window for details.' : e.message });
    else res.end();
  }
}

// One-time setup on start.
// v4.47, once: the first sample artwork used "&bull;", which is not allowed in
// an SVG picture, so browsers showed a broken image. Only that mark is changed.
function repairSampleArtwork() {
  if (db.getMeta('svgBullet', false)) return 0;
  const fix = (text) => text.replace(/(data:image\/svg\+xml;base64,)([A-Za-z0-9+/=]+)/g, (all, head, b64) => {
    const svg = Buffer.from(b64, 'base64').toString('utf8');
    return svg.includes('&bull;') ? head + Buffer.from(svg.split('&bull;').join('&#8226;'), 'utf8').toString('base64') : all;
  });
  let n = 0;
  db.tx(() => {
    for (const coll of ['orders', 'invoices', 'production', 'products', 'estimates']) {
      for (const rec of db.list(coll)) {
        const before = JSON.stringify(rec);
        const after = fix(before);
        if (after !== before) { db.put(coll, JSON.parse(after), 'system'); n++; }
      }
    }
    db.setMeta('svgBullet', true);
  });
  return n;
}

function init() {
  db.open();
  const imported = db.importLegacy();
  db.tx(() => {
    wf.ensureSettings();
    for (const o of db.list('orders')) wf.reconcileOrder(o.id);
  });
  repairSampleArtwork();
  const seeded = auth.seedAccounts();
  engine.migrateAdvancePeriods();
  require('./payroll').migratePunchPairs();
  // v4.28: only Sundays are paid off. Once: leave types -> one unpaid type, no extra holidays.
  if (!db.getMeta('noPaidLeave', false)) {
    db.tx(() => {
      const pol = wf.getSetting('leave_policy');
      db.put('settings', { ...pol, types: [{ key: 'LWP', name: 'Leave (no pay)', paid: false, perYear: null, encash: false }] }, 'system');
      db.put('settings', { ...wf.getSetting('holidays'), list: [] }, 'system');
      db.setMeta('noPaidLeave', true);
    });
  }
  return { imported, seeded };
}

module.exports = { handle, init, repairSampleArtwork, warmScreens, createOrder, routes, permissionsFor };
