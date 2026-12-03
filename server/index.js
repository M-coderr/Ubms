'use strict';
// uBMS server entry point.
//   node server/index.js            (port 8080)
//   set PORT=9000 && node server/index.js
// Requires Node.js 22.13 or newer (built-in SQLite). No npm install needed.

process.env.TZ = process.env.TZ || 'Asia/Kolkata';

const http = require('node:http');
const os = require('node:os');
const app = require('./app');
const db = require('./db');

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`uBMS needs Node.js 22.13 or newer. This computer has ${process.version}. Download the LTS version from https://nodejs.org`);
  process.exit(1);
}

const PORT = Number(process.env.PORT) || 8080;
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
    process.exit(1);
  }
  throw err;
});
server.listen(PORT, () => {
  const lan = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log('==========================================================');
  console.log('  uBMS server running');
  console.log(`  This computer : http://localhost:${PORT}/`);
  for (const ip of lan) console.log(`  Office Wi-Fi  : http://${ip}:${PORT}/`);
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
