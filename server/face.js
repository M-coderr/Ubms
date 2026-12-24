'use strict';
// Face punch: registered face "fingerprints" (128 numbers per sample, never
// photos), the gate kiosk's punch endpoint, a small snapshot per punch for
// checking disputes, and the match report.
//
// Recognition runs on the gate tablet itself (lib/face, offline). The server
// only accepts punches from the dedicated gate-tablet login (kiosk.use), checks
// the reported match against the strictness settings and saves the snapshot.

const db = require('./db');
const { getSetting, round2 } = require('./workflow');
const { httpError } = require('./auth');
const pay = require('./payroll');

const MAX_SAMPLES = 10;
const MAX_PHOTO_BYTES = 120 * 1024;
const PHOTO_DAYS = 90; // snapshots are deleted after this many days

function dist(a, b) {
  let s = 0;
  for (let i = 0; i < 128; i++) { const d = a[i] - b[i]; s += d * d; }
  return Math.sqrt(s);
}

function cleanDescriptors(list) {
  if (!Array.isArray(list) || !list.length) throw httpError(400, 'No face samples received');
  if (list.length > MAX_SAMPLES) throw httpError(400, `At most ${MAX_SAMPLES} samples`);
  return list.map(d => {
    if (!Array.isArray(d) || d.length !== 128 || !d.every(x => Number.isFinite(Number(x)))) throw httpError(400, 'Face sample has the wrong format');
    return d.map(x => Math.round(Number(x) * 1e5) / 1e5);
  });
}

function enroll(ctx, { staffId, descriptors, consent, force }) {
  const member = db.get('users.team', staffId);
  if (!member) throw httpError(404, 'Staff member not found');
  if (consent !== true) throw httpError(400, 'The staff member must agree to face punch before registering');
  const clean = cleanDescriptors(descriptors);
  if (clean.length < 3) throw httpError(400, 'Take at least 3 samples (look straight, slightly left, slightly right)');
  // the samples must all be the same face
  for (let i = 1; i < clean.length; i++) {
    if (dist(clean[0], clean[i]) > 0.55) throw httpError(400, 'The samples do not look like the same person. Make sure only this person is in front of the camera and try again.');
  }
  // warn when someone already registered looks almost the same (brothers, twins)
  const threshold = Number(getSetting('face').matchThreshold) || 0.45;
  if (!force) {
    for (const other of db.list('faces')) {
      if (other.id === staffId) continue;
      let d = Infinity;
      for (const a of clean) for (const b of other.descriptors) d = Math.min(d, dist(a, b));
      if (d < threshold + 0.05) {
        throw httpError(409, `This face looks very similar to ${other.name}. The kiosk may mix them up. Register again in good light, or confirm to save anyway.`);
      }
    }
  }
  const rec = {
    id: staffId, name: member.name, descriptors: clean,
    enrolledAt: new Date().toISOString(), enrolledBy: ctx.name,
    consent: { given: true, at: new Date().toISOString(), recordedBy: ctx.name },
  };
  db.tx(() => db.put('faces', rec, ctx.username));
  db.audit(ctx.username, 'face-enroll', 'faces', staffId, { samples: clean.length });
  return { staffId, name: member.name, samples: clean.length, enrolledAt: rec.enrolledAt };
}

function remove(ctx, staffId) {
  const removed = db.tx(() => db.remove('faces', staffId, ctx.username));
  if (removed) db.audit(ctx.username, 'face-delete', 'faces', staffId);
  return removed;
}

function list() {
  const faces = new Map(db.list('faces').map(f => [f.id, f]));
  return db.list('users.team').map(m => {
    const f = faces.get(m.id);
    return { staffId: m.id, name: m.name, role: m.roleLabel || m.role, active: m.status !== 'Inactive',
      enrolled: !!f, samples: f ? f.descriptors.length : 0, enrolledAt: f ? f.enrolledAt : null, enrolledBy: f ? f.enrolledBy : null };
  });
}

// Everything the kiosk needs to recognise people.
function kioskData() {
  const active = new Set(db.list('users.team').filter(m => m.status !== 'Inactive').map(m => m.id));
  const s = getSetting('face');
  return {
    settings: { matchThreshold: s.matchThreshold, minMargin: s.minMargin, framesNeeded: s.framesNeeded, requireBlink: s.requireBlink, saveSnapshot: s.saveSnapshot, enabled: s.enabled, speakGreeting: s.speakGreeting !== false, voiceName: String(s.voiceName || ''), punchGapSeconds: pay.punchGapSeconds() },
    people: db.list('faces').filter(f => active.has(f.id)).map(f => ({ staffId: f.id, name: f.name, descriptors: f.descriptors })),
  };
}

function kioskPunch(ctx, body) {
  const s = getSetting('face');
  if (s.enabled === false) throw httpError(403, 'Face punch is switched off');
  const face = db.get('faces', body.staffId);
  const member = db.get('users.team', body.staffId);
  if (!face || !member || member.status === 'Inactive') throw httpError(404, 'This person is not registered for face punch');
  const distance = Number(body.distance);
  const margin = Number(body.margin);
  if (!(distance >= 0) || distance > Number(s.matchThreshold)) throw httpError(400, 'Face match is not strong enough');
  if (Number.isFinite(margin) && margin < Number(s.minMargin)) throw httpError(400, 'Face is too similar to another person');
  if (s.requireBlink && body.blink !== true) throw httpError(400, 'Blink check was not passed');
  let snapshot = null;
  if (body.snapshot) {
    if (typeof body.snapshot !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(body.snapshot)) throw httpError(400, 'Snapshot must be a JPEG image');
    if (body.snapshot.length > MAX_PHOTO_BYTES * 1.4) throw httpError(413, 'Snapshot too large');
    snapshot = body.snapshot;
  }
  const res = pay.recordPunch(ctx, {
    method: 'Face (gate kiosk)', siteId: 'KIOSK', siteName: 'Gate kiosk', locationVerified: true, lat: null, lng: null,
    device: ctx.name,
    match: {
      distance: round2(distance * 1000) / 1000, margin: Number.isFinite(margin) ? Math.round(margin * 1000) / 1000 : null,
      frames: Number(body.frames) || null, attempts: Number(body.attempts) || 1, seconds: round2((Number(body.durationMs) || 0) / 1000), blink: body.blink === true,
    },
  }, { id: member.id, name: member.name });
  if (snapshot && s.saveSnapshot !== false) {
    db.tx(() => db.put('punch_photos', { id: res.punch.id, staffId: member.id, at: res.punch.at, image: snapshot }, ctx.username));
  }
  const missed = res.punch.type === 'in' ? require('./hr').missedPunches(member.id) : [];
  return { type: res.punch.type, at: res.punch.at, name: member.name, staffId: member.id, punchId: res.punch.id, missedOut: missed.map(m => m.date) };
}

// Count recognition failures per day for the report (no photos kept).
function kioskEvent(ctx, { type }) {
  if (!['unrecognised', 'no_blink', 'two_faces'].includes(type)) throw httpError(400, 'Unknown event');
  const key = `face-stats:${pay.localDate()}`;
  db.tx(() => {
    const stats = db.getMeta(key, {});
    stats[type] = (stats[type] || 0) + 1;
    db.setMeta(key, stats);
  });
  return { ok: true };
}

// The gate tablet reports its text-to-speech voices so HR can pick one in
// setup (Face Punch → Recognition settings) when the automatic choice is wrong.
const clip = (v, n) => String(v == null ? '' : v).slice(0, n);
function reportVoices(ctx, body = {}) {
  const voices = (Array.isArray(body.voices) ? body.voices : []).slice(0, 300).map(v => ({
    name: clip(v && v.name, 80), lang: clip(v && v.lang, 20), net: !!(v && v.net), installed: v ? v.installed !== false : false, male: !!(v && v.male),
  })).filter(v => v.name);
  const rec = { engine: clip(body.engine, 80), chosen: clip(body.chosen, 80), maleFound: !!body.maleFound, voices, at: new Date().toISOString(), device: ctx.name };
  db.tx(() => db.setMeta('kiosk-voices', rec));
  return { ok: true };
}
function kioskVoices() { return db.getMeta('kiosk-voices', null); }

function report(month) {
  const punches = db.find('punches', p => p.date.startsWith(month) && p.match);
  const photos = new Set(db.list('punch_photos').map(p => p.id));
  const byStaff = {};
  for (const p of punches) {
    const r = byStaff[p.staffId] || (byStaff[p.staffId] = { staffId: p.staffId, name: p.name, punches: 0, distSum: 0, worst: 0, attempts: 0, seconds: 0 });
    r.punches++; r.distSum += p.match.distance; r.worst = Math.max(r.worst, p.match.distance);
    r.attempts += p.match.attempts || 1; r.seconds += p.match.seconds || 0;
  }
  const people = Object.values(byStaff).map(r => ({
    staffId: r.staffId, name: r.name, punches: r.punches,
    avgDistance: Math.round(r.distSum / r.punches * 1000) / 1000, worstDistance: r.worst,
    avgAttempts: round2(r.attempts / r.punches), avgSeconds: round2(r.seconds / r.punches),
    // 0 distance = identical; the strict limit is the threshold
    confidence: Math.max(0, Math.round((1 - (r.distSum / r.punches) / Number(getSetting('face').matchThreshold)) * 100)),
  }));
  const days = [];
  const [y, m] = month.split('-').map(Number);
  for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    const stats = db.getMeta(`face-stats:${date}`, null);
    const ok = punches.filter(p => p.date === date).length;
    if (stats || ok) days.push({ date, recognised: ok, ...(stats || {}) });
  }
  const totalOk = punches.length;
  const totalFail = days.reduce((a, d) => a + (d.unrecognised || 0), 0);
  return {
    month,
    totals: { recognised: totalOk, unrecognised: totalFail, noBlink: days.reduce((a, d) => a + (d.no_blink || 0), 0),
      firstTry: totalOk ? Math.round(punches.filter(p => (p.match.attempts || 1) === 1).length / totalOk * 100) : null },
    people, days,
    recent: punches.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200).map(p => ({ id: p.id, staffId: p.staffId, name: p.name, at: p.at, type: p.type, match: p.match, hasPhoto: photos.has(p.id) })),
  };
}

function photo(punchId) {
  const p = db.get('punch_photos', punchId);
  if (!p) throw httpError(404, 'No snapshot for this punch');
  return p;
}

// Delete snapshots older than PHOTO_DAYS.
function cleanupPhotos() {
  const cutoff = new Date(Date.now() - PHOTO_DAYS * 86400000).toISOString();
  let n = 0;
  db.tx(() => { for (const p of db.list('punch_photos')) if (p.at < cutoff) { db.remove('punch_photos', p.id, 'cleanup'); n++; } });
  return n;
}

module.exports = { enroll, remove, list, kioskData, kioskPunch, kioskEvent, reportVoices, kioskVoices, report, photo, cleanupPhotos, PHOTO_DAYS };
