'use strict';
// uBMS storage layer: SQLite (built into Node 22+, no npm install needed).
// Every business record is stored as one JSON document row, keyed by
// (collection, id). Writes are per-record and transactional, so two people
// saving at the same time no longer overwrite each other's work.

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.UBMS_DATA_DIR || path.join(ROOT, 'server-data');

// ---------------------------------------------------------------------------
// Collection catalogue
// ---------------------------------------------------------------------------
// `key`         field that identifies a record
// `newestFirst` legacy screens expect newest records at the top
// `shape`       'array' (plain list) or 'object' (legacy JSON was an object
//               whose array properties are stored as sub-collections)
const COLLECTIONS = {
  orders:            { key: 'id', newestFirst: true },
  production:        { key: 'jobId', newestFirst: true },
  invoices:          { key: 'id', newestFirst: true },
  payments:          { key: 'id', newestFirst: true },
  estimates:         { key: 'id', newestFirst: true },
  messages:          { key: 'threadId' },
  products:          { key: 'id' },
  label_types:       { key: 'id' },
  catalogs:          { key: 'id' },
  production_cycles: { key: 'id' },
  inventory:         { key: 'id' },
  // object-shaped legacy collections
  'users.team':      { key: 'id' },
  'users.customers': { key: 'id' },
  'payroll.shifts':          { key: 'shiftId' },
  'payroll.staffSummary':    { key: 'staffId' },
  'payroll.dailyAttendance': { key: (r) => r._id || `${r.date}|${r.staffId}` },
  'payroll.pieceRateLedger': { key: (r) => r.id || r._id, newestFirst: true },
  'payroll.loans':           { key: 'loanId' },
  // new modules
  production_logs:   { key: 'id', newestFirst: true },  // step entries (counts, staff, time)
  handwork:          { key: 'id', newestFirst: true },  // handwork batches per order item
  handwork_logs:     { key: 'id', newestFirst: true },  // karigar piece entries
  dispatches:        { key: 'id', newestFirst: true },
  punches:           { key: 'id', newestFirst: true },  // punch events (face kiosk)
  vendors:           { key: 'id' },
  expenses:          { key: 'id', newestFirst: true },
  purchases:         { key: 'id', newestFirst: true },
  cash_book:         { key: 'id', newestFirst: true },
  settings:          { key: 'id' },
  payroll_runs:      { key: 'id', newestFirst: true },  // one per month, approved/paid snapshot
  advances:          { key: 'id', newestFirst: true },  // salary advances, recovered from pay
  faces:             { key: 'id' },                     // face descriptors (id = staffId), never sent to browsers except the kiosk
  punch_photos:      { key: 'id', newestFirst: true },  // small snapshot per face punch (id = punch id)
  leave_requests:    { key: 'id', newestFirst: true },
  attendance_requests: { key: 'id', newestFirst: true },  // staff asking to correct a punch
  settlements:       { key: 'id', newestFirst: true },  // full & final settlements
};

const OBJECT_COLLECTIONS = {
  users:   ['team', 'customers'],
  payroll: ['shifts', 'staffSummary', 'dailyAttendance', 'pieceRateLedger', 'loans'],
};

function keyOf(coll, rec) {
  const def = COLLECTIONS[coll];
  if (!def) throw new Error(`Unknown collection ${coll}`);
  const k = typeof def.key === 'function' ? def.key(rec) : rec[def.key];
  return k === undefined || k === null || k === '' ? (rec._id || null) : String(k);
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------
let db = null;

function open(file) {
  if (db) return db;
  const dbFile = file || process.env.UBMS_DB || path.join(DATA_DIR, 'ubms.db');
  if (dbFile !== ':memory:') fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  db = new DatabaseSync(dbFile);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS docs (
      coll        TEXT NOT NULL,
      id          TEXT NOT NULL,
      data        TEXT NOT NULL,
      seq         INTEGER NOT NULL,
      rev         INTEGER NOT NULL,
      updated_at  TEXT NOT NULL,
      updated_by  TEXT,
      PRIMARY KEY (coll, id)
    );
    CREATE INDEX IF NOT EXISTS docs_coll_seq ON docs(coll, seq);

    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);

    CREATE TABLE IF NOT EXISTS accounts (
      id            TEXT PRIMARY KEY,
      username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
      pass_hash     TEXT NOT NULL,
      kind          TEXT NOT NULL CHECK (kind IN ('staff','customer')),
      role          TEXT NOT NULL,
      profile_id    TEXT NOT NULL,
      display_name  TEXT NOT NULL,
      active        INTEGER NOT NULL DEFAULT 1,
      must_change   INTEGER NOT NULL DEFAULT 1,
      created_at    TEXT NOT NULL,
      last_login    TEXT
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash  TEXT PRIMARY KEY,
      account_id  TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      created_at  TEXT NOT NULL,
      expires_at  TEXT NOT NULL,
      user_agent  TEXT
    );

    CREATE TABLE IF NOT EXISTS audit (
      id     INTEGER PRIMARY KEY AUTOINCREMENT,
      at     TEXT NOT NULL,
      who    TEXT,
      action TEXT NOT NULL,
      coll   TEXT,
      doc_id TEXT,
      detail TEXT
    );
  `);
  return db;
}

function close() {
  if (db) { db.close(); db = null; }
}

function getMeta(k, def = null) {
  const row = db.prepare('SELECT v FROM meta WHERE k = ?').get(k);
  return row ? JSON.parse(row.v) : def;
}
function setMeta(k, v) {
  db.prepare('INSERT INTO meta(k, v) VALUES(?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, JSON.stringify(v));
}

function nextRev() {
  const rev = getMeta('rev', 0) + 1;
  setMeta('rev', rev);
  return rev;
}
function currentRev() { return getMeta('rev', 0); }
// Revision of the last change in each collection, so browsers fetch again only
// the lists that really changed.
function collectionRevs(names) {
  return Object.fromEntries(names.map(n => [n, Math.max(...(OBJECT_COLLECTIONS[n] ? OBJECT_COLLECTIONS[n].map(p => `${n}.${p}`) : [n]).map(c => getMeta(`rev:${c}`, 0)))]));
}

function nextSeq() {
  const seq = getMeta('seq', 0) + 1;
  setMeta('seq', seq);
  return seq;
}

// Run fn inside one transaction (nested calls join the outer one).
let txDepth = 0;
function tx(fn) {
  if (txDepth > 0) return fn();
  db.exec('BEGIN IMMEDIATE');
  txDepth++;
  try {
    const out = fn();
    txDepth--;
    db.exec('COMMIT');
    return out;
  } catch (e) {
    txDepth--;
    try { db.exec('ROLLBACK'); } catch (_) {}
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Document API
// ---------------------------------------------------------------------------
function list(coll) {
  const def = COLLECTIONS[coll];
  const order = def && def.newestFirst ? 'DESC' : 'ASC';
  return db.prepare(`SELECT data FROM docs WHERE coll = ? ORDER BY seq ${order}`).all(coll).map(r => JSON.parse(r.data));
}

function get(coll, id) {
  const row = db.prepare('SELECT data FROM docs WHERE coll = ? AND id = ?').get(coll, String(id));
  return row ? JSON.parse(row.data) : null;
}

function find(coll, pred) {
  return list(coll).filter(pred);
}

let changeListener = null;
function onChange(fn) { changeListener = fn; }

function put(coll, rec, who = null) {
  const id = keyOf(coll, rec);
  if (!id) throw new Error(`Record in ${coll} has no id`);
  // Records whose key is derived get a stable _id so browsers can track them.
  if (typeof COLLECTIONS[coll].key === 'function' && !rec._id) rec._id = id;
  const now = new Date().toISOString();
  const existing = db.prepare('SELECT seq FROM docs WHERE coll = ? AND id = ?').get(coll, id);
  const rev = nextRev();
  if (existing) {
    db.prepare('UPDATE docs SET data = ?, rev = ?, updated_at = ?, updated_by = ? WHERE coll = ? AND id = ?')
      .run(JSON.stringify(rec), rev, now, who, coll, id);
  } else {
    db.prepare('INSERT INTO docs(coll, id, data, seq, rev, updated_at, updated_by) VALUES(?,?,?,?,?,?,?)')
      .run(coll, id, JSON.stringify(rec), nextSeq(), rev, now, who);
  }
  setMeta(`rev:${coll}`, rev);
  if (changeListener) changeListener(coll, id, rec);
  return rec;
}

function remove(coll, id, who = null) {
  const r = db.prepare('DELETE FROM docs WHERE coll = ? AND id = ?').run(coll, String(id));
  if (r.changes) {
    setMeta(`rev:${coll}`, nextRev());
    audit(who, 'delete', coll, id);
  }
  return r.changes > 0;
}

function audit(who, action, coll = null, docId = null, detail = null) {
  db.prepare('INSERT INTO audit(at, who, action, coll, doc_id, detail) VALUES(?,?,?,?,?,?)')
    .run(new Date().toISOString(), who, action, coll, docId, detail ? JSON.stringify(detail) : null);
}

// Sequential human-readable numbers (INV-2026-0001 etc.)
function nextNumber(name, prefix, pad = 4) {
  const key = `counter:${name}`;
  const n = getMeta(key, 0) + 1;
  setMeta(key, n);
  return `${prefix}${String(n).padStart(pad, '0')}`;
}

// ---------------------------------------------------------------------------
// First-run import of the legacy data/*.json files
// ---------------------------------------------------------------------------
function readLegacyJson(file) {
  const p = path.join(ROOT, 'data', file);
  if (!fs.existsSync(p)) return null;
  const raw = fs.readFileSync(p, 'utf8').replace(/^﻿/, '').trim();
  if (!raw) return null;
  return JSON.parse(raw);
}

function importLegacy() {
  if (getMeta('imported', false)) return false;
  tx(() => {
    const putAll = (coll, arr) => {
      if (!Array.isArray(arr)) return;
      const def = COLLECTIONS[coll];
      // Insert so that the stored order matches the file order when read back.
      const items = def.newestFirst ? [...arr].reverse() : arr;
      for (const rec of items) {
        if (!rec || typeof rec !== 'object') continue;
        if (!keyOf(coll, rec)) rec._id = `${coll}-${nextSeq()}`;
        put(coll, rec, 'import');
      }
    };
    for (const coll of ['orders', 'production', 'invoices', 'payments', 'estimates', 'messages',
      'products', 'label_types', 'catalogs', 'production_cycles']) {
      putAll(coll, readLegacyJson(`${coll}.json`));
    }
    // inventory.json was saved by PowerShell as { value: [...], Count: n }
    const inv = readLegacyJson('inventory.json');
    putAll('inventory', Array.isArray(inv) ? inv : (inv && Array.isArray(inv.value) ? inv.value : []));
    for (const [base, parts] of Object.entries(OBJECT_COLLECTIONS)) {
      const obj = readLegacyJson(`${base}.json`) || {};
      for (const part of parts) putAll(`${base}.${part}`, obj[part]);
    }
    setMeta('imported', true);
  });
  return true;
}

// Assemble an object-shaped legacy collection (users / payroll).
function assembleObject(base) {
  const out = {};
  for (const part of OBJECT_COLLECTIONS[base]) out[part] = list(`${base}.${part}`);
  return out;
}

// Online backup copy of the database file.
function backup(dir) {
  const target = dir || path.join(DATA_DIR, 'backups');
  fs.mkdirSync(target, { recursive: true });
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const file = path.join(target, `ubms-${day}.db`);
  // write beside it first: a failed backup must not cost today's good one
  const part = `${file}.part`;
  if (fs.existsSync(part)) fs.unlinkSync(part);
  db.exec(`VACUUM INTO '${part.replace(/'/g, "''")}'`);
  fs.renameSync(part, file);
  // keep the 14 most recent backups
  const files = fs.readdirSync(target).filter(f => /^ubms-.*\.db$/.test(f)).sort();
  while (files.length > 14) fs.unlinkSync(path.join(target, files.shift()));
  return file;
}

module.exports = {
  ROOT, DATA_DIR, COLLECTIONS, OBJECT_COLLECTIONS,
  open, close, tx, list, get, find, put, remove, keyOf, audit,
  getMeta, setMeta, currentRev, collectionRevs, nextNumber, importLegacy, assembleObject, backup, onChange,
  raw: () => db,
};
