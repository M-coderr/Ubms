'use strict';
// uBMS server entry point.
//   node server/index.js            (port 8080)
//   set PORT=9000 && node server/index.js
// Requires Node.js 22.13 or newer (built-in SQLite). No npm install needed.

process.env.TZ = process.env.TZ || 'Asia/Kolkata';

const fs = require('node:fs');
const path = require('node:path');
const LOG_FILE = path.join(process.env.UBMS_DATA_DIR || path.join(__dirname, '..', 'server-data'), 'server-log.txt');
function logLine(text) {
  try { fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true }); fs.appendFileSync(LOG_FILE, `[${new Date().toLocaleString('en-IN')}] ${text}\n`); } catch (e) { /* logging must never stop the server */ }
}
const EXIT_NO_RESTART = 3; // port busy or Node too old: restarting would not help

// ---------------------------------------------------------------------------
// Supervisor: the real server runs as a child process. If it stops without
// being asked to (a crash), the reason is written to server-data/server-log.txt
// and it is started again, so the office is not left without uBMS.
// ---------------------------------------------------------------------------
if (!process.env.UBMS_WORKER && !process.env.UBMS_NO_SUPERVISOR) {
  const { spawn } = require('node:child_process');
  let stopping = false;
  const recent = [];
  const start = () => {
    const child = spawn(process.execPath, [...process.execArgv, __filename, ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, UBMS_WORKER: '1' } });
    child.on('exit', (code, signal) => {
      if (stopping || code === 0 || code === EXIT_NO_RESTART) process.exit(code || 0);
      const hex = code != null && code > 255 ? ` / 0x${(code >>> 0).toString(16).toUpperCase()}` : '';
      const why = `uBMS server stopped unexpectedly (exit code ${code}${hex}${signal ? `, ${signal}` : ''}).`;
      logLine(why);
      const now = Date.now();
      recent.push(now);
      while (recent.length && now - recent[0] > 2 * 60 * 1000) recent.shift();
      console.error('==========================================================');
      console.error(`  ${why}`);
      if (recent.length > 5) {
        console.error('  It keeps stopping, so it is not started again.');
        console.error(`  Details are in ${LOG_FILE}`);
        console.error('  Send a photo of this window (and that file) to get it fixed.');
        console.error('==========================================================');
        process.exit(1);
      }
      console.error('  Starting it again in 3 seconds... (details in server-data\\server-log.txt)');
      console.error('==========================================================');
      setTimeout(start, 3000);
    });
  };
  // Ctrl+C reaches the server too; wait for it to close cleanly
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, () => { stopping = true; });
  start();
  return;
}

process.on('uncaughtException', (err) => {
  logLine(`Error: ${err && err.stack || err}`);
  console.error(err);
  process.exit(1);
});
process.on('unhandledRejection', (err) => {
  logLine(`Error (promise): ${err && err.stack || err}`);
  console.error(err);
  process.exit(1);
});

const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const app = require('./app');
const db = require('./db');

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`uBMS needs Node.js 22.13 or newer. This computer has ${process.version}. Download the LTS version from https://nodejs.org`);
  process.exit(EXIT_NO_RESTART);
}

const PORT = Number(process.env.PORT) || 8080;
// Office https for the Android apps (camera needs https). HTTPS_PORT=0 turns it off.
const HTTPS_PORT = process.env.HTTPS_PORT === undefined ? 8443 : Number(process.env.HTTPS_PORT);
const { imported, seeded } = app.init();

const server = http.createServer(app.handle);
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error('==========================================================');
    console.error(`  Port ${PORT} is already in use, so uBMS could not start.`);
    console.error('  Most likely uBMS is already running in another window:');
    console.error('  close that window, then start uBMS again.');
    console.error(`  (Or another program uses port ${PORT}: set PORT=9000 to use another port.)`);
    console.error('==========================================================');
    process.exit(EXIT_NO_RESTART);
  }
  throw err;
});
const lan = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
let tlsInfo = null;
if (HTTPS_PORT) {
  try {
    tlsInfo = require('./tls').load(db.DATA_DIR, lan);
    const secure = https.createServer({ cert: tlsInfo.cert, key: tlsInfo.key }, app.handle);
    secure.on('error', (err) => {
      console.error(`  Office https could not start on port ${HTTPS_PORT} (${err.code || err.message}). The apps can still use the outside address.`);
      logLine(`https not started: ${err.code || err.message}`);
    });
    secure.listen(HTTPS_PORT);
  } catch (e) {
    console.error('  Office https could not start:', e.message);
    logLine(`https not started: ${e.message}`);
  }
}
server.listen(PORT, () => {
  app.warmScreens();
  console.log('==========================================================');
  logLine(`Server started (v${require('../package.json').version}, Node ${process.version})`);
  console.log('  uBMS server running');
  console.log(`  This computer : http://localhost:${PORT}/`);
  for (const ip of lan) console.log(`  Office Wi-Fi  : http://${ip}:${PORT}/`);
  if (tlsInfo) {
    for (const ip of lan) console.log(`  Android apps  : https://${ip}:${HTTPS_PORT}/`);
    console.log(`  App check code: ${tlsInfo.fingerprint.replace(/:/g, '').slice(0, 16).match(/.{4}/g).join(' ')}`);
    if (tlsInfo.made) console.log('  (New office certificate made in server-data\\tls. The apps ask once to trust it.)');
  }
  console.log(`  Data          : ${db.DATA_DIR}`);
  if (imported) console.log('  Imported existing data from data/*.json (first run).');
  if (seeded) {
    console.log('----------------------------------------------------------');
    console.log(seeded.text);
    console.log(`  Saved to ${seeded.file}`);
  }
  console.log('==========================================================');
});

// Daily backup (keeps the last 14 days in server-data/backups)
function backupNow() {
  try { console.log(`Backup written: ${db.backup()}`); } catch (e) { console.error('Backup failed', e.message); }
  try { const n = require('./face').cleanupPhotos(); if (n) console.log(`Deleted ${n} punch snapshot(s) older than 90 days`); } catch (e) { console.error('Snapshot cleanup failed', e.message); }
}
setTimeout(backupNow, 60 * 1000);
setInterval(backupNow, 24 * 3600 * 1000);

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => { server.close(); db.close(); process.exit(0); });
}
