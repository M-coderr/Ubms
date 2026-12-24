// Gate face-punch kiosk. Look at the tablet → recognised → blink or turn the
// head → punched IN/OUT. Recognition runs on the tablet (js/faceEngine.js).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const F = window.uBMSFace;
  const state = {
    people: [], settings: null, stream: null, busy: false,
    candidate: null,      // { staffId, frames, firstSeen, liveness }
    faceSince: null, unrecognisedSent: false, failedEpisodes: [],
    cooldown: new Map(),  // staffId → time until which the person is ignored
    lastPunched: null,    // the person just punched: not again until they step away
    noFaceSince: 0,
    lastFrameMs: 0,
  };
  // Start downloading the face models at once (usually from the tablet's
  // cache), while the page is still asking the server who is signed in.
  const modelsReady = F.prepare();
  // Start-up timing, written to the browser console (on the tablet: Android's log, tag "chromium").
  const T0 = performance.now();
  const timing = { pageToModels: null };
  modelsReady.then(() => { timing.pageToModels = Math.round(performance.now() - T0); }).catch(() => {});
  function logTiming(label, since) { try { console.info(`[uBMS timing] ${label}: ${Math.round(performance.now() - since)} ms`); } catch (e) {} }
  modelsReady.catch(() => {});

  async function api(method, url, body) {
    const res = await fetch(url, { method, credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-Ubms': '1' }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => null);
    if (!res.ok) { const e = new Error((data && data.error) || `Error ${res.status}`); e.status = res.status; throw e; }
    return data;
  }

  // ------------------------------------------------------------------ login
  function field(label, input) {
    const l = document.createElement('label'); l.textContent = label; l.append(input); return l;
  }
  function cardLogo() {
    const d = document.createElement('div'); d.className = 'card-logo';
    d.innerHTML = '<svg width="44" height="44" aria-hidden="true"><use href="#face" /></svg>';
    return d;
  }

  function showLogin(msg) {
    $('stage').classList.add('hidden');
    $('boot').classList.add('hidden');
    const box = $('login');
    box.classList.remove('hidden');
    box.replaceChildren();
    const form = document.createElement('form'); form.className = 'card';
    const h = document.createElement('h2'); h.textContent = 'Gate tablet sign-in';
    const p = document.createElement('p'); p.className = 'hint';
    p.textContent = 'Use the gate tablet login (uBMS → Attendance & Payroll → Setup → Face Punch). To only register faces, use an HR or manager login. This tablet stays signed in.';
    form.append(cardLogo(), h, p);
    if (msg) { const e = document.createElement('p'); e.className = 'err'; e.setAttribute('role', 'alert'); e.textContent = msg; form.append(e); }
    const u = document.createElement('input'); u.autocomplete = 'username'; u.autocapitalize = 'none';
    const pw = document.createElement('input'); pw.type = 'password'; pw.autocomplete = 'current-password';
    const b = document.createElement('button'); b.type = 'submit'; b.className = 'go'; b.textContent = 'Sign in';
    form.append(field('Username', u), field('Password', pw), b);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      window.__signInAt = performance.now();
      b.disabled = true; b.textContent = 'Signing in…';
      try {
        const r = await api('POST', '/api/auth/login', { username: u.value.trim(), password: pw.value });
        if (!r.me.permissions.includes('kiosk.use')) {
          if (r.me.permissions.includes('face.enroll')) { location.href = '/face-register'; return; }
          await api('POST', '/api/auth/logout', {});
          return showLogin('This login cannot run the gate kiosk or register faces. Use the gate tablet login, or an HR / manager login to register faces.');
        }
        start();
      } catch (err) { showLogin(err.message); }
    });
    box.append(form);
    u.focus();
  }

  // ------------------------------------------------------------------ screen
  function say(big, small = '') { $('pBig').textContent = big; $('pSmall').textContent = small; }
  function frame(cls) { $('frame').className = cls || ''; }
  function tickClock() {
    const d = new Date();
    $('clock').textContent = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    $('date').textContent = d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  }
  // ------------------------------------------------------------------ greeting
  // "Good morning, Meet" on screen and aloud, with a line for the time of day.
  function greeting(type, fullName, at) {
    const first = String(fullName || '').trim().split(/\s+/)[0] || '';
    const d = new Date(at || Date.now());
    const h = d.getHours();
    const day = d.getDay(); // 0 Sunday, 1 Monday … 6 Saturday
    if (type === 'in') {
      if (h >= 4 && h < 12) return { hello: `Good morning, ${first}`, line: day === 1 ? 'Have a great week!' : 'Have a great day!' };
      if (h >= 12 && h < 17) return { hello: `Good afternoon, ${first}`, line: 'Welcome!' };
      if (h >= 17 && h < 22) return { hello: `Good evening, ${first}`, line: 'Have a good shift!' };
      return { hello: `Hello, ${first}`, line: 'Have a good night shift!' };
    }
    if (day === 6 && h >= 12) return { hello: `Thank you, ${first}`, line: 'Enjoy your Sunday!' }; // only Sundays are off
    if (h >= 4 && h < 12) return { hello: `Goodbye, ${first}`, line: 'Take care!' };
    if (h >= 12 && h < 17) return { hello: `Goodbye, ${first}`, line: 'See you soon!' };
    if (h >= 17 && h < 21) return { hello: `Thank you, ${first}`, line: 'Have a lovely evening!' };
    return { hello: `Thank you, ${first}`, line: 'Good night, get home safe!' };
  }

  // The voice: a calm British man, a little slow (in the style of a film
  // butler-assistant). The tablet's voices are read from the app; the first
  // man's voice found in this order is used, unless HR picked one in setup.
  // Google "Speech Services" voice names (x-<id>): these ids are men.
  const MALE_IDS = ['en-gb-x-rjs', 'en-gb-x-gbd', 'en-gb-x-gbb', 'en-us-x-iom', 'en-us-x-iol', 'en-us-x-tpd',
    'en-au-x-aub', 'en-au-x-aud', 'en-in-x-end', 'en-in-x-ene'];
  const FEMALE_IDS = ['gba', 'gbc', 'gbg', 'iob', 'iog', 'tpc', 'tpf', 'sfg', 'aua', 'auc', 'ena', 'enc', 'female', '-language'];
  const BROWSER_MALE = /UK English Male|George|Ryan|Daniel|Arthur|Thomas|Oliver|Brian/i;
  function isMale(name) {
    const n = String(name).toLowerCase();
    if (MALE_IDS.some(id => n.startsWith(id))) return true;
    if (FEMALE_IDS.some(id => n.includes(id))) return false;
    return /smtm\d|(^|[^e])male/.test(n); // Samsung "…SMTm00…", or a name that says male
  }
  function maleRank(name) {
    const n = String(name).toLowerCase();
    const i = MALE_IDS.findIndex(id => n.startsWith(id));
    const base = i < 0 ? 50 : i;
    return base * 2 + (n.includes('network') ? 1 : 0); // offline first: the gate may lose internet
  }
  const voice = { list: null, engine: '', chosen: '', reported: '' };

  function nativeVoices() {
    const N = window.uBMSNative;
    if (!N || !N.voices || !N.canSpeak || !N.canSpeak()) return null;
    try { const o = JSON.parse(N.voices()); return Array.isArray(o.voices) ? o : null; } catch (e) { return null; }
  }

  // Works out the voice to use; reports the tablet's voices to the server once
  // (and again when the choice changes) so they show in Face Punch setup.
  function chooseVoice() {
    const o = voice.list ? { engine: voice.engine, voices: voice.list } : nativeVoices();
    if (!o) return;
    voice.list = o.voices; voice.engine = o.engine || '';
    const ok = o.voices.filter(v => v.installed !== false);
    const wanted = state.settings && state.settings.voiceName;
    const pick = (wanted && ok.find(v => v.name === wanted))
      || ok.filter(v => isMale(v.name)).sort((a, b) => maleRank(a.name) - maleRank(b.name))[0];
    voice.chosen = pick ? pick.name : '';
    const key = `${voice.chosen}|${ok.length}`;
    if (key !== voice.reported) {
      voice.reported = key;
      api('POST', '/api/face/kiosk-voices', {
        engine: voice.engine, chosen: voice.chosen, maleFound: ok.some(v => isMale(v.name)),
        voices: o.voices.map(v => ({ ...v, male: isMale(v.name) })),
      }).catch(() => { voice.reported = ''; });
    }
  }
  // the tablet's voice engine starts a moment after the app: look for it a few times
  (function waitForVoices(n) {
    if (window.uBMSNative && window.uBMSNative.voices && !voice.list) chooseVoice();
    if (!voice.list && n > 0) setTimeout(() => waitForVoices(n - 1), 1500);
  })(20);

  function voiceStyle() {
    const chosen = voice.chosen;
    const v = chosen && voice.list ? voice.list.find(x => x.name === chosen) : null;
    return {
      lang: v ? v.lang : 'en-GB',
      voices: chosen ? [chosen] : MALE_IDS.flatMap(id => [`${id}-local`, `${id}-network`]),
      avoid: FEMALE_IDS,
      pitch: !chosen || isMale(chosen) ? 0.9 : 1.0, // a lower woman's voice only sounds odd
      rate: 0.92,
    };
  }

  // Spoken with the tablet's own voice in the uBMS Face app, else the browser's.
  function speak(text) {
    if (!state.settings || state.settings.speakGreeting === false || !text) return;
    const N = window.uBMSNative;
    try {
      if (N && N.canSpeak && N.canSpeak()) {
        if (N.voices) chooseVoice();
        if (N.speakWith) N.speakWith(text, JSON.stringify(voiceStyle())); else N.speak(text);
        return;
      }
    } catch (e) { /* fall through */ }
    const S = window.speechSynthesis;
    if (!S || !window.SpeechSynthesisUtterance) return;
    try {
      S.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const voices = S.getVoices();
      const gb = voices.filter(x => /en[-_]GB/i.test(x.lang));
      const v = gb.find(x => BROWSER_MALE.test(x.name)) || gb[0] || voices.find(x => /^en/i.test(x.lang));
      if (v) u.voice = v;
      u.lang = v ? v.lang : 'en-GB';
      u.pitch = 0.9; u.rate = 0.92;
      S.speak(u);
    } catch (e) { /* no voice on this device */ }
  }
  if (window.speechSynthesis) window.speechSynthesis.getVoices(); // starts loading the voice list

  function showResult(kind, who, when, ms = 3500, voice = '') {
    const r = $('result');
    r.className = kind;
    $('rKind').textContent = kind === 'in' ? 'IN ✓' : kind === 'out' ? 'OUT ✓' : 'Not punched';
    $('rWho').textContent = who;
    $('rWhen').textContent = when;
    if (navigator.vibrate) navigator.vibrate(kind === 'err' ? [80, 60, 80] : 150);
    chime(kind);
    if (voice) setTimeout(() => speak(voice), 450); // just after the chime
    return new Promise(res => setTimeout(() => { r.className = ''; res(); }, ms));
  }
  // Punch sounds: a bright rising chime for IN, a falling one for OUT, and a
  // soft low double tone when it did not punch. Made in the browser, no files.
  let audio;
  function audioCtx() {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch (e) { audio = null; }
    return audio;
  }
  // browsers only allow sound after a first touch: get ready on any tap
  document.addEventListener('pointerdown', audioCtx, { once: true });
  function note(ctx, freq, at, len, type = 'sine', vol = 0.22) {
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.start(at); o.stop(at + len + 0.05);
  }
  const TUNES = {
    in: [[784, 0], [988, 0.11], [1319, 0.22]],   // G5 B5 E6, rising
    out: [[1319, 0], [988, 0.11], [784, 0.22]],  // E6 B5 G5, falling
    err: [[262, 0], [233, 0.2]],
  };
  function chime(kind) {
    const ctx = audioCtx();
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;
    const err = kind === 'err';
    for (const [f, d] of TUNES[kind] || TUNES.err) {
      const len = err ? 0.22 : d === 0.22 ? 0.6 : 0.3;
      note(ctx, f, t + d, len, err ? 'triangle' : 'sine', err ? 0.18 : 0.22);
      if (!err) note(ctx, f * 2, t + d, len * 0.6, 'sine', 0.05); // a little shine on top
    }
  }

  async function refreshPeople() {
    try {
      const d = await api('GET', '/api/face/kiosk');
      state.people = d.people; state.settings = d.settings;
      if (voice.list) chooseVoice(); // HR may have picked another voice in setup
      $('status').textContent = `${d.people.length} people registered • strictness ${d.settings.matchThreshold}`;
      return true;
    } catch (e) {
      if (e.status === 401) { showLogin(); return 'signed-out'; }
      $('status').textContent = `Connection problem: ${e.message}`;
      setTimeout(refreshPeople, 30 * 1000);
      return false;
    }
  }

  // ------------------------------------------------------------------ loop
  async function loop() {
    if (!state.stream) return;
    const t0 = performance.now();
    try { if (!state.busy && $('result').className === '') await step(); } catch (e) { $('status').textContent = `Error: ${e.message}`; }
    state.lastFrameMs = performance.now() - t0;
    setTimeout(loop, Math.max(30, 150 - state.lastFrameMs));
  }

  function resetCandidate() { state.candidate = null; frame(''); }

  async function step() {
    const video = $('video');
    if (!state.settings || !state.settings.enabled) { say('Face punch is switched off', 'Ask HR to mark your attendance'); return; }
    const faces = await F.detectAll(video);
    const now = Date.now();
    if (!faces.length) {
      // with a short gap between punches, someone who stays at the camera after
      // punching IN must not be punched OUT: they have to step away first
      if (!state.noFaceSince) state.noFaceSince = now;
      if (now - state.noFaceSince > 2000) state.lastPunched = null;
      if (state.faceSince && !state.candidate) state.failedEpisodes = state.failedEpisodes.filter(t => now - t < 60000);
      state.faceSince = null; state.unrecognisedSent = false;
      resetCandidate();
      say('Look at the camera to punch', state.people.length ? 'Stand inside the circle' : 'No faces registered yet');
      return;
    }
    state.noFaceSince = 0;
    if (faces.length > 1) { resetCandidate(); say('One person at a time', 'Please step forward alone'); return; }
    const f = faces[0];
    if (!state.faceSince) state.faceSince = now;
    const box = f.detection.box;
    if (box.width < video.videoWidth * 0.18) { resetCandidate(); say('Come closer', ''); frame('found'); return; }

    const { best, margin } = F.match(f.descriptor, state.people);
    const s = state.settings;
    const good = best && best.distance <= s.matchThreshold && margin >= s.minMargin;
    if (!good) {
      state.candidate = null;
      frame('found');
      if (now - state.faceSince > 4000) {
        say('Not recognised', 'Move into better light and try again, or ask HR');
        if (!state.unrecognisedSent) {
          state.unrecognisedSent = true;
          state.failedEpisodes.push(now);
          api('POST', '/api/face/event', { type: 'unrecognised' }).catch(() => {});
        }
      } else say('Checking…', 'Hold still');
      return;
    }
    const id = best.person.staffId;
    if (id === state.lastPunched || (state.cooldown.get(id) || 0) > now) { say(`${best.person.name}, already punched`, 'Step away from the camera'); frame('ok'); return; }

    if (!state.candidate || state.candidate.staffId !== id) {
      state.candidate = { staffId: id, name: best.person.name, frames: 0, firstSeen: state.faceSince, liveness: F.livenessTracker(), best: best.distance, margin, sinceLive: now };
    }
    const c = state.candidate;
    c.frames++;
    c.best = Math.min(c.best, best.distance);
    c.margin = Math.min(c.margin, margin);
    const live = c.liveness.update(f.landmarks);
    if (c.frames < s.framesNeeded) { say(`Hello ${c.name}`, 'Hold still…'); frame('found'); return; }
    if (s.requireBlink && !live.passed) {
      frame('found');
      say(`Hello ${c.name}`, 'Please blink, or turn your head a little');
      if (now - c.sinceLive > 8000) {
        api('POST', '/api/face/event', { type: 'no_blink' }).catch(() => {});
        c.sinceLive = now; c.liveness = F.livenessTracker();
      }
      return;
    }
    // recognised and live → punch
    frame('ok');
    state.busy = true;
    try {
      const snap = s.saveSnapshot ? F.snapshot($('video')) : null;
      const attempts = 1 + state.failedEpisodes.filter(t => now - t < 60000).length;
      const r = await api('POST', '/api/face/punch', {
        staffId: id, distance: c.best, margin: c.margin, frames: c.frames, blink: live.passed,
        attempts, durationMs: now - c.firstSeen, snapshot: snap,
      });
      state.cooldown.set(id, Date.now() + (Number(s.punchGapSeconds) || 10) * 1000);
      state.lastPunched = id;
      state.failedEpisodes = [];
      const g = greeting(r.type, r.name, r.at);
      const time = new Date(r.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
      const when = `${g.line} • ${r.type === 'in' ? 'IN' : 'OUT'} at ${time}`;
      const missed = (r.missedOut || []).length
        ? ` — You forgot to punch OUT on ${r.missedOut.map(d => new Date(d + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })).join(', ')}. Ask HR or use the staff app.`
        : '';
      // only the greeting is spoken; the rest is on the screen
      await showResult(r.type, g.hello, when + missed, missed ? 7000 : 3500, `${g.hello}.`);
    } catch (e) {
      if (e.status === 401) { state.busy = false; return showLogin(); }
      state.cooldown.set(id, Date.now() + 10 * 1000);
      await showResult('err', c.name, e.message, 4500);
    } finally {
      state.busy = false;
      resetCandidate();
      state.faceSince = null;
    }
  }

  // ------------------------------------------------------------------ start
  function mark(id, cls) { $(id).className = cls; }
  function bootFail(title, msg) {
    $('boot').classList.add('failed');
    $('bootTitle').textContent = title;
    $('bootSub').textContent = msg;
    $('bootRetry').classList.remove('hidden');
  }
  $('bootRetry').addEventListener('click', () => location.reload());

  // The camera, the face models and the staff list load at the same time.
  async function start() {
    const tStart = window.__signInAt || T0; // from Sign in, or from the page opening when already signed in
    logTiming('page open → start', T0);
    $('login').classList.add('hidden');
    const boot = $('boot');
    boot.classList.remove('hidden', 'gone', 'failed');
    $('bootSub').textContent = 'Getting the gate ready…';
    $('steps').classList.remove('hidden');
    tickClock(); setInterval(tickClock, 1000);
    audioCtx();
    const camera = F.startCamera($('video'), 'user').then(
      (s) => { state.stream = s; mark('stCamera', 'done'); logTiming('camera ready', tStart); },
      (e) => { mark('stCamera', 'fail'); throw e; });
    const models = modelsReady.then(
      () => { mark('stModels', 'done'); logTiming('face models ready', tStart); },
      (e) => { mark('stModels', 'fail'); throw e; });
    const people = refreshPeople().then((ok) => { mark('stPeople', ok ? 'done' : 'fail'); logTiming('staff list ready', tStart); return ok; });
    camera.catch(() => {}); models.catch(() => {});
    try { await camera; } catch (e) { return bootFail('Camera not available', F.cameraHelp(e)); }
    try { await models; } catch (e) { return bootFail('Could not load face recognition', `${e.message}. Check the connection to the uBMS server.`); }
    if ((await people) === 'signed-out') return;
    // the camera shows at once; the first real runs happen behind it
    $('stage').classList.remove('hidden');
    say('Getting ready…', '');
    boot.classList.add('gone');
    setTimeout(() => boot.classList.add('hidden'), 300);
    logTiming('punch screen shown', tStart);
    const shownAt = performance.now();
    await F.warmUp();
    logTiming('ready to punch (warmed up)', tStart);
    console.info(`[uBMS timing] models were ready ${timing.pageToModels} ms after the page opened`);
    // shown for a minute in the status line, so the start-up time can be read off the screen
    const sec = (ms) => (ms / 1000).toFixed(1);
    const before = $('status').textContent;
    $('status').textContent = `Ready ${sec(performance.now() - tStart)} s after ${window.__signInAt ? 'sign-in' : 'opening'} (camera screen at ${sec(shownAt - tStart)} s) • ${before}`;
    setTimeout(() => { if ($('status').textContent.startsWith('Ready ')) $('status').textContent = before; }, 60 * 1000);
    say('Look at the camera to punch', state.people.length ? 'Stand inside the circle' : 'No faces registered yet');
    setInterval(refreshPeople, 5 * 60 * 1000);
    if (navigator.wakeLock) {
      const lock = () => navigator.wakeLock.request('screen').catch(() => {});
      lock(); document.addEventListener('visibilitychange', () => { if (!document.hidden) lock(); });
    }
    loop();
  }

  // ------------------------------------------------------------------ register on this tablet
  // An HR / manager signs in here for 15 minutes to register faces; the gate
  // login stays signed in and the kiosk comes back afterwards.
  function showAdminLogin(msg) {
    state.busy = true;
    const box = $('admin');
    box.classList.remove('hidden');
    box.replaceChildren();
    const form = document.createElement('form'); form.className = 'card';
    const h = document.createElement('h2'); h.id = 'adminTitle'; h.textContent = 'Register faces';
    const p = document.createElement('p'); p.className = 'hint';
    p.textContent = 'HR, accountant, manager or owner: sign in with your own uBMS login. You are signed out again when you go back to punching, or after 15 minutes.';
    form.append(cardLogo(), h, p);
    if (msg) { const e = document.createElement('p'); e.className = 'err'; e.setAttribute('role', 'alert'); e.textContent = msg; form.append(e); }
    const u = document.createElement('input'); u.autocomplete = 'off'; u.autocapitalize = 'none';
    const pw = document.createElement('input'); pw.type = 'password'; pw.autocomplete = 'off';
    const row = document.createElement('div'); row.className = 'row';
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
    const ok = document.createElement('button'); ok.type = 'submit'; ok.className = 'go'; ok.textContent = 'Continue';
    row.append(cancel, ok);
    form.append(field('Your username', u), field('Your password', pw), row);
    cancel.addEventListener('click', closeAdmin);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      ok.disabled = true;
      try {
        const r = await api('POST', '/api/face/kiosk-admin', { username: u.value.trim(), password: pw.value });
        sessionStorage.setItem('ubmsFaceAdmin', JSON.stringify(r));
        if (state.stream) F.stopCamera(state.stream);
        location.href = '/face-register';
      } catch (err) {
        if (err.status === 401 && /signed in|Sign in/i.test(err.message)) return showLogin();
        showAdminLogin(err.message);
      }
    });
    box.append(form);
    u.focus();
  }
  function closeAdmin() { $('admin').classList.add('hidden'); $('admin').replaceChildren(); state.busy = false; }
  $('reg').addEventListener('click', () => showAdminLogin());
  // Voice check while setting up: tap the line at the bottom to hear the greeting voice.
  $('status').addEventListener('click', () => {
    if (state.busy) return;
    audioCtx();
    speak(`${greeting('in', '', Date.now()).hello.replace(/,\s*$/, '')}. Voice check.`);
  });

  $('fs').addEventListener('click', () => { (document.documentElement.requestFullscreen || function () {}).call(document.documentElement); });
  // In the uBMS Face app: already full screen; hold the clock 3 seconds for the
  // app settings (server address, sign out of this tablet).
  if (window.uBMSNative) {
    $('fs').classList.add('hidden');
    let hold = null;
    const clock = $('clockBox');
    clock.addEventListener('pointerdown', () => { hold = setTimeout(() => window.uBMSNative.openSettings(), 3000); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) clock.addEventListener(ev, () => clearTimeout(hold));
  }

  api('GET', '/api/auth/me').then(r => {
    if (!r.me) return showLogin();
    if (!r.me.permissions.includes('kiosk.use')) {
      if (r.me.permissions.includes('face.enroll')) { location.href = '/face-register'; return; }
      return showLogin(`Signed in as ${r.me.name}, which is not a gate tablet login. Sign in with the gate tablet login.`);
    }
    start();
  }).catch(() => showLogin());
})();
