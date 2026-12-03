// uBMS staff mobile app: punch with QR, own attendance & pay, work entries.
// Plain JavaScript (no build step) so it loads quickly on phones.
(function () {
  'use strict';

  // ---------------------------------------------------------------- helpers
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return el;
  }
  const $app = document.getElementById('app');
  const $tabs = document.getElementById('tabs');
  const $who = document.getElementById('who');
  const inr = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  const time = (d) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const dateStr = (d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  const localInput = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const can = (p) => state.me && state.me.permissions.includes(p);

  async function api(method, url, body) {
    const res = await fetch(url, {
      method, credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Ubms': '1' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) { const e = new Error((data && data.error) || `Error ${res.status}`); e.status = res.status; throw e; }
    return data;
  }

  function render(...nodes) { $app.replaceChildren(...nodes); window.scrollTo(0, 0); }
  function message(kind, text) { return h('div', { class: `msg ${kind}`, role: kind === 'err' ? 'alert' : 'status' }, text); }

  const state = { me: null, tab: 'punch', flash: null, pending: null };

  // ------------------------------------------------- QR link in the address
  const params = new URLSearchParams(location.search);
  if (params.get('s') && params.get('t')) {
    state.pending = { site: params.get('s'), token: params.get('t') };
    history.replaceState(null, '', '/staff');
  }

  // ------------------------------------------------------------- sign in
  function loginView(error) {
    const u = h('input', { autocomplete: 'username', autocapitalize: 'none', required: true, id: 'u' });
    const p = h('input', { type: 'password', autocomplete: 'current-password', required: true, id: 'p' });
    const btn = h('button', { class: 'big-btn', type: 'submit' }, 'Sign in');
    const form = h('form', {
      class: 'card', onsubmit: async (e) => {
        e.preventDefault();
        btn.disabled = true;
        try {
          const { me } = await api('POST', '/api/auth/login', { username: u.value.trim(), password: p.value });
          state.me = me; if (window.uBMS && window.uBMS.refreshTestSwitch) window.uBMS.refreshTestSwitch();
          start();
        } catch (err) { loginView(err.message); }
      }
    },
      h('h1', {}, 'Sign in'),
      h('p', { class: 'muted' }, state.pending ? 'Sign in once on this phone, then your punch is recorded.' : 'Use the username and password from the office.'),
      error ? message('err', error) : null,
      h('label', { for: 'u' }, 'Username'), u,
      h('label', { for: 'p' }, 'Password'), p,
      h('div', { style: 'height:14px' }), btn
    );
    $tabs.classList.add('hidden');
    $who.textContent = '';
    render(form);
    u.focus();
  }

  function changePasswordView(error) {
    const o = h('input', { type: 'password', autocomplete: 'current-password', id: 'o' });
    const n = h('input', { type: 'password', autocomplete: 'new-password', id: 'n' });
    const c = h('input', { type: 'password', autocomplete: 'new-password', id: 'c' });
    render(h('form', {
      class: 'card', onsubmit: async (e) => {
        e.preventDefault();
        if (n.value !== c.value) return changePasswordView('The two new passwords do not match');
        try {
          const { me } = await api('POST', '/api/auth/change-password', { oldPassword: o.value, newPassword: n.value });
          state.me = me; if (window.uBMS && window.uBMS.refreshTestSwitch) window.uBMS.refreshTestSwitch();
          start();
        } catch (err) { changePasswordView(err.message); }
      }
    },
      h('h1', {}, 'Set your own password'),
      h('p', { class: 'muted' }, 'Replace the temporary password you were given.'),
      error ? message('err', error) : null,
      h('label', { for: 'o' }, 'Temporary password'), o,
      h('label', { for: 'n' }, 'New password (6+ characters)'), n,
      h('label', { for: 'c' }, 'Repeat new password'), c,
      h('div', { style: 'height:14px' }), h('button', { class: 'big-btn', type: 'submit' }, 'Save')
    ));
  }

  // --------------------------------------------------------------- punch
  function getLocation() {
    return new Promise((resolve) => {
      if (!navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    });
  }

  async function doPunch(site, token) {
    render(h('div', { class: 'card' }, h('h1', {}, 'Recording punch…'), h('p', { class: 'muted' }, 'Getting your location. Allow location access if asked.')));
    const loc = await getLocation();
    try {
      const res = await api('POST', '/api/punch', { site, token, ...(loc || {}) });
      const p = res.punch;
      state.flash = message('ok', `Punched ${p.type.toUpperCase()} at ${time(p.at)}${p.locationVerified ? ' • inside factory' : ''}`);
      if (navigator.vibrate) navigator.vibrate(120);
    } catch (e) {
      state.flash = message('err', e.message + (loc ? '' : ' (location was not available)'));
    }
    state.tab = 'punch';
    show();
  }

  function parseQr(text) {
    try {
      const u = new URL(text, location.origin);
      const s = u.searchParams.get('s'), t = u.searchParams.get('t');
      return s && t ? { site: s, token: t } : null;
    } catch (e) { return null; }
  }

  let stream = null;
  function stopCamera() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } }

  async function scanView() {
    const video = h('video', { playsinline: true, muted: true, autoplay: true });
    const status = h('p', { class: 'muted' }, 'Point the camera at the QR code on the gate screen.');
    render(h('div', { class: 'card' }, h('h1', {}, 'Scan factory QR'), status, video,
      h('div', { style: 'height:10px' }), h('button', { class: 'btn', onclick: () => { stopCamera(); show(); } }, 'Cancel')));
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch (e) {
      status.textContent = location.protocol === 'https:' || location.hostname === 'localhost'
        ? 'Camera is blocked. Allow camera access, or scan the code with your phone camera app instead.'
        : 'The camera only works on the https:// address. Scan the code with your phone camera app instead.';
      return;
    }
    video.srcObject = stream;
    await video.play().catch(() => {});
    const detector = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const tick = async () => {
      if (!stream) return;
      let text = null;
      try {
        if (detector) {
          const codes = await detector.detect(video);
          if (codes.length) text = codes[0].rawValue;
        } else if (window.jsQR && video.videoWidth) {
          canvas.width = video.videoWidth; canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
          if (code) text = code.data;
        }
      } catch (e) {}
      const qr = text && parseQr(text);
      if (qr) { stopCamera(); doPunch(qr.site, qr.token); return; }
      if (text) status.textContent = 'That is not the uBMS punch code.';
      setTimeout(tick, 250);
    };
    tick();
  }

  async function punchTab() {
    const s = await api('GET', '/api/me/summary');
    const next = s.nextPunch;
    const nodes = [];
    if (state.flash) { nodes.push(state.flash); state.flash = null; }
    if (s.missedPunches && s.missedPunches.length) {
      nodes.push(h('div', { class: 'msg warn' },
        `You forgot to punch OUT on ${s.missedPunches.map(m => dateStr(m.date)).join(', ')}.`,
        h('div', { style: 'height:8px' }),
        h('button', { class: 'btn', onclick: () => correctionView(s.missedPunches[0]) }, 'Tell HR the time')));
    }
    nodes.push(h('div', { class: 'card' },
      h('div', { class: 'row between' }, h('h1', {}, 'Today'), h('span', { class: 'muted' }, new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }))),
      s.punches.length
        ? h('div', { class: 'list' }, s.punches.map(p => h('div', { class: 'row between' },
            h('span', { class: `pill ${p.type}` }, p.type.toUpperCase()),
            h('b', {}, time(p.at)),
            h('span', { class: 'muted' }, p.locationVerified ? 'inside factory' : (p.distanceM !== null ? `${p.distanceM} m away` : 'no location')))))
        : h('p', { class: 'muted' }, 'No punch yet today.'),
      s.attendance && s.attendance.hoursWorked ? h('p', { class: 'muted' }, `Worked ${s.attendance.hoursWorked} h • ${s.attendance.status}`) : null,
      h('div', { style: 'height:12px' }),
      h('button', { class: `big-btn ${next === 'in' ? 'in' : ''}`, onclick: scanView }, `Scan QR to punch ${next.toUpperCase()}`),
      h('p', { class: 'muted', style: 'margin-top:10px' }, 'You can also scan the gate code with the phone camera app.')
    ));
    if (!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)) {
      nodes.push(h('div', { class: 'card' }, h('h2', {}, 'Add to Home screen'),
        h('p', { class: 'muted' }, 'In the browser menu choose “Add to Home screen” or “Install app” so uBMS opens like an app.')));
    }
    render(...nodes);
  }

  // --------------------------------------------------------------- my pay
  const DAY_LABEL = { present: 'Present', half: 'Half day', absent: 'Absent', off: 'Weekly off', holiday: 'Holiday', paid_leave: 'Paid leave', unpaid_leave: 'Unpaid leave', missed_out: 'Missed OUT', in_progress: 'At work' };
  const hm = (min) => (min ? `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m` : '0');

  async function payTab(month) {
    const s = await api('GET', '/api/me/summary');
    const m = month || s.months[0];
    const p = await api('GET', `/api/me/payslip?month=${m}`);
    const a = p.attendance;
    const monthName = new Date(m + '-01T12:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const row = (label, value, bold) => h('tr', {}, h('td', {}, bold ? h('b', {}, label) : label), h('td', { class: 'r' }, bold ? h('b', {}, value) : value));
    const days = p.days.filter(d => DAY_LABEL[d.kind]);
    render(
      h('div', { class: 'row', style: 'margin-bottom:12px' }, s.months.map((x, i) =>
        h('button', { class: `btn ${x === m ? 'primary' : ''}`, onclick: () => payTab(x) }, i === 0 ? 'This month' : 'Last month'))),
      p.issues && p.issues.length ? message('warn', `You forgot to punch OUT on ${p.issues.map(i => dateStr(i.date)).join(', ')}. Tell HR.`) : null,
      h('div', { class: 'card' },
        h('h1', {}, monthName), h('p', { class: 'muted' }, p.status),
        h('div', { class: 'grid2', style: 'margin-top:10px' },
          h('div', { class: 'stat' }, h('span', { class: 'muted' }, 'Paid days'), h('b', {}, String(a.paidDays))),
          h('div', { class: 'stat' }, h('span', { class: 'muted' }, 'Absent'), h('b', {}, String(a.absent))),
          h('div', { class: 'stat' }, h('span', { class: 'muted' }, 'Late (min)'), h('b', {}, String(a.lateMinutes + a.earlyMinutes))),
          h('div', { class: 'stat' }, h('span', { class: 'muted' }, 'Overtime'), h('b', {}, hm(a.otApprovedMinutes)))
        ),
        a.otPendingMinutes ? h('p', { class: 'muted' }, `${hm(a.otPendingMinutes)} overtime waiting for approval`) : null),
      h('div', { class: 'card' }, h('h2', {}, 'Pay'),
        h('table', {}, h('tbody', {},
          row(`Basic (${inr(p.perDay)} × ${a.paidDays} days)`, inr(p.earnings.base)),
          row('Overtime', inr(p.earnings.overtime)),
          row(`Piece work (${p.earnings.pieces} pcs)`, inr(p.earnings.pieceRate)),
          p.earnings.bonus ? row('Bonus', inr(p.earnings.bonus)) : null,
          row('Late / early cut', `− ${inr(p.deductions.lateCut + p.deductions.earlyCut)}`),
          row('Advance', `− ${inr(p.deductions.advance)}`),
          row('Loan EMI', `− ${inr(p.deductions.emi)}`),
          p.deductions.other ? row(`Other (${p.deductions.otherNote})`, `− ${inr(p.deductions.other)}`) : null,
          row('Net pay', inr(p.net), true)
        ))),
      h('div', { class: 'card' }, h('h2', {}, 'Days'),
        days.length ? h('table', {}, h('tbody', {}, days.map(d => h('tr', {},
          h('td', {}, dateStr(d.date)), h('td', {}, (d.sandwich ? 'Weekly off (unpaid)' : DAY_LABEL[d.kind]) + (d.lateMinutes ? ` • ${d.lateMinutes}m late` : '')),
          h('td', {}, d.checkIn ? `${d.checkIn} → ${d.checkOut || '—'}` : ''), h('td', { class: 'r' }, d.workedMinutes ? hm(d.workedMinutes) : '')))))
          : h('p', { class: 'muted' }, 'No attendance yet.'))
    );
  }

  // ----------------------------------------------------------- work
  // Cutting: one tap "Mark cut". Printing / punching: Start (pick helpers),
  // then End (enter sheets). Helpers see the running job. Karigar: assigned
  // items, enter tags made.
  const STEP_NAME = { cutting: 'Cutting', printing: 'Printing', punching: 'Punching', done: 'Done' };
  const mins = (d) => Math.max(0, Math.round((Date.now() - new Date(d)) / 60000));
  const dur = (m) => `${Math.floor(m / 60)}h ${m % 60}m`;

  async function workTab() {
    const nodes = [];
    if (state.flash) { nodes.push(state.flash); state.flash = null; }
    const mine = await api('GET', '/api/me/work');

    // jobs I'm running or helping on
    mine.running.forEach(r => {
      const lead = r.startedById === state.me.profileId;
      nodes.push(h('div', { class: 'card', style: 'border:2px solid #0284c7' },
        h('div', { class: 'row between' }, h('b', {}, `${r.jobId}`), h('span', { class: 'pill in' }, `${STEP_NAME[r.step]} • ${dur(mins(r.startedAt))}`)),
        h('div', { class: 'muted' }, `${r.partyName || ''} • ${r.itemName || ''}${r.cardTitle ? ' — ' + r.cardTitle : ''}`),
        h('div', { class: 'muted' }, `Crew: ${r.staff.map(s => s.name).join(', ')}`),
        lead ? h('div', {}, h('div', { style: 'height:8px' }), h('button', { class: 'big-btn', onclick: () => endView(r) }, `End ${STEP_NAME[r.step]}`))
          : h('p', { class: 'muted' }, `You are helping ${r.startedBy}. They end the job.`)));
    });

    // karigar: assigned items
    if (mine.handwork.length) {
      nodes.push(h('div', { class: 'card' }, h('h1', {}, 'My handwork'),
        h('div', { class: 'list' }, mine.handwork.map(b => h('div', {},
          h('b', {}, b.itemName), h('div', { class: 'muted' }, `${b.customerOrderId} • ${b.customerCompany || ''}`),
          h('div', { class: 'muted' }, `${b.requiredQty} tags • dori: ${b.dori || 'none'} • plastic: ${b.plastic || 'none'}`),
          h('div', { style: 'height:6px' }),
          h('button', { class: 'btn primary', onclick: () => tagsView(b) }, 'Enter tags made'))))));
    }

    // operators / supervisors: the job list for their step
    if (can('production.update')) {
      const board = await api('GET', '/api/production/board');
      const myStep = ['cutting', 'printing', 'punching'].includes((state.me.profile || {}).role) ? state.me.profile.role : null;
      if (!state.step) state.step = myStep || 'cutting';
      const jobs = board.jobs.filter(j => j.status !== 'cancelled' && j.stage === state.step && !(j[j.stage] && j[j.stage].running))
        .sort((a, b) => ((b.priority === 'urgent') - (a.priority === 'urgent')) || String(a.jobId).localeCompare(String(b.jobId)));
      const chips = myStep ? null : h('div', { class: 'row', style: 'margin-bottom:8px;flex-wrap:wrap' }, ['cutting', 'printing', 'punching'].map(s =>
        h('button', { class: `btn${state.step === s ? ' primary' : ''}`, onclick: () => { state.step = s; workTab(); } }, STEP_NAME[s])));
      nodes.push(h('div', { class: 'card' }, h('h1', {}, `${STEP_NAME[state.step]} — to do`), chips,
        jobs.length ? h('div', { class: 'list' }, jobs.map(j => h('div', {},
          h('div', { class: 'row between' }, h('b', {}, j.jobId), j.onHold ? h('span', { class: 'pill out' }, 'on hold') : j.priority === 'urgent' ? h('span', { class: 'pill', style: 'background:#fee2e2;color:#991b1b' }, 'urgent') : null),
          h('div', { class: 'muted' }, `${j.partyName || ''} • ${j.itemName}${j.cardTitle ? ' — ' + j.cardTitle : ''}`),
          h('div', { class: 'muted' }, `${j.paperName} • ${j.ups} ups • ${state.step === 'cutting' ? j.issuedSheets : j.currentInput} sheets${j.numPrintingColors ? ` • ${j.numPrintingColors} colour(s)` : ''}`),
          j.note ? h('div', { class: 'muted' }, `Note: ${j.note}`) : null,
          h('div', { style: 'height:6px' }),
          j.onHold ? null : state.step === 'cutting'
            ? h('button', { class: 'btn primary', onclick: async (e) => {
                e.target.disabled = true;
                try { await api('POST', '/api/production/cut', { jobId: j.jobId }); state.flash = message('ok', `${j.jobId} cut — sent to printing`); }
                catch (ex) { state.flash = message('err', ex.message); }
                workTab();
              } }, 'Mark cut')
            : h('button', { class: 'btn primary', onclick: () => startView(j, board, mine.busy) }, `Start ${STEP_NAME[state.step]}`)
        ))) : h('p', { class: 'muted' }, 'Nothing waiting.')));
    }

    if (!nodes.length || (!mine.running.length && !mine.handwork.length && !can('production.update'))) {
      nodes.push(h('div', { class: 'card' }, h('p', { class: 'muted' }, 'No work assigned to you right now. A job shows here when an operator picks you as helper or the manager assigns you an item.'),
        h('button', { class: 'btn', onclick: workTab }, 'Refresh')));
    }
    render(...nodes);
  }

  function startView(job, board, busy) {
    const cfg = (board.stepConfig || []).find(s => s.key === job.stage) || { minStaff: 1 };
    const need = Math.max(0, (Number(cfg.minStaff) || 1) - 1);
    const me = state.me.profileId;
    const people = board.staff.filter(s => s.id !== me).sort((a, b) => (!!busy[a.id] - !!busy[b.id]) || a.name.localeCompare(b.name));
    const boxes = people.map(s => {
      const cb = h('input', { type: 'checkbox', value: s.id, disabled: !!busy[s.id] });
      return { cb, row: h('label', { style: busy[s.id] ? 'opacity:.5' : '' }, cb, s.name, h('span', { class: 'muted' }, busy[s.id] ? `busy ${busy[s.id]}` : (s.role || ''))) };
    });
    const err = h('div');
    render(h('form', { class: 'card', onsubmit: async (e) => {
      e.preventDefault();
      const helperIds = boxes.filter(b => b.cb.checked).map(b => b.cb.value);
      try {
        await api('POST', '/api/production/start', { jobId: job.jobId, helperIds });
        state.flash = message('ok', `${STEP_NAME[job.stage]} started for ${job.jobId}`);
        workTab();
      } catch (ex) { err.replaceChildren(message('err', ex.message)); }
    } },
      h('h1', {}, `Start ${STEP_NAME[job.stage]} — ${job.jobId}`),
      h('p', { class: 'muted' }, `${job.itemName}${job.cardTitle ? ' — ' + job.cardTitle : ''} • ${job.currentInput} sheets in`),
      err,
      h('label', {}, need ? `Your helpers (pick at least ${need})` : 'Your helpers'), h('div', { class: 'crew' }, boxes.map(b => b.row)),
      h('div', { style: 'height:12px' }),
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: workTab }, 'Back'), h('button', { class: 'big-btn', type: 'submit' }, 'Start now'))));
  }

  function endView(r) {
    const good = h('input', { type: 'number', inputmode: 'numeric', min: 0, id: 'gd', required: true });
    const waste = h('input', { type: 'number', inputmode: 'numeric', min: 0, id: 'ws', placeholder: 'empty = automatic' });
    const err = h('div');
    render(h('form', { class: 'card', onsubmit: async (e) => {
      e.preventDefault();
      try {
        await api('POST', '/api/production/end', { jobId: r.jobId, goodQty: Number(good.value), ...(waste.value !== '' ? { wasteQty: Number(waste.value) } : {}) });
        state.flash = message('ok', `${STEP_NAME[r.step]} finished for ${r.jobId} • ${dur(mins(r.startedAt))}`);
        workTab();
      } catch (ex) { err.replaceChildren(message('err', ex.message)); }
    } },
      h('h1', {}, `End ${STEP_NAME[r.step]} — ${r.jobId}`),
      h('p', { class: 'muted' }, `Started ${time(r.startedAt)} • ${dur(mins(r.startedAt))} • ${r.staff.map(s => s.name).join(', ')}`),
      err,
      h('label', { for: 'gd' }, `Sheets ${r.step === 'printing' ? 'printed' : 'punched'}`), good,
      h('label', { for: 'ws' }, 'Waste sheets'), waste,
      h('div', { style: 'height:12px' }),
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: workTab }, 'Back'), h('button', { class: 'big-btn', type: 'submit' }, 'End job'))));
    good.focus();
  }

  function tagsView(b) {
    const n = h('input', { type: 'number', inputmode: 'numeric', min: 1, id: 'tg', required: true });
    const err = h('div');
    render(h('form', { class: 'card', onsubmit: async (e) => {
      e.preventDefault();
      const v = Number(n.value);
      if (v > b.limitQty && !confirm(`${v} is more than ${b.limitQty} (order + wastage). Save anyway?`)) return;
      try {
        await api('POST', '/api/me/handwork/done', { batchId: b.id, tagsMade: v });
        state.flash = message('ok', `${v} tags saved for ${b.itemName}`);
        workTab();
      } catch (ex) { err.replaceChildren(message('err', ex.message)); }
    } },
      h('h1', {}, b.itemName), h('p', { class: 'muted' }, `${b.customerOrderId} • ordered ${b.requiredQty}`), err,
      h('label', { for: 'tg' }, 'Tags made'), n,
      h('div', { style: 'height:12px' }),
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: workTab }, 'Back'), h('button', { class: 'big-btn', type: 'submit' }, 'Save'))));
    n.focus();
  }

  // ---------------------------------------------------------------- leave
  async function leaveTab() {
    const d = await api('GET', '/api/me/leave');
    const nodes = [];
    if (state.flash) { nodes.push(state.flash); state.flash = null; }
    nodes.push(h('div', { class: 'card' }, h('h1', {}, 'My leave'), h('p', { class: 'muted' }, `Leave year ${d.balances.year.label}`),
      h('div', { class: 'grid2', style: 'margin-top:10px' }, d.balances.types.map(t =>
        h('div', { class: 'stat' }, h('span', { class: 'muted' }, t.name), h('b', {}, t.left === null ? `${t.used} used` : `${t.left} left`),
          t.pending ? h('span', { class: 'muted' }, ` ${t.pending} asked`) : null)))));
    const type = h('select', { id: 'lt' }, d.types.map(t => h('option', { value: t.key }, t.name)));
    const today = localInput().slice(0, 10);
    const from = h('input', { type: 'date', id: 'lf', value: today });
    const to = h('input', { type: 'date', id: 'lto', value: today });
    const reason = h('input', { id: 'lr', placeholder: 'Reason' });
    const err = h('div');
    nodes.push(h('form', { class: 'card', onsubmit: async (e) => {
      e.preventDefault();
      try {
        const r = await api('POST', '/api/me/leave', { type: type.value, from: from.value, to: to.value || from.value, reason: reason.value });
        state.flash = message('ok', `Request sent for ${r.days} day(s). HR will approve it.`);
        leaveTab();
      } catch (ex) { err.replaceChildren(message('err', ex.message)); }
    } },
      h('h2', {}, 'Ask for leave'), err,
      h('label', { for: 'lt' }, 'Type'), type,
      h('div', { class: 'grid2' }, h('div', {}, h('label', { for: 'lf' }, 'From'), from), h('div', {}, h('label', { for: 'lto' }, 'To'), to)),
      h('label', { for: 'lr' }, 'Reason'), reason,
      h('div', { style: 'height:12px' }), h('button', { class: 'big-btn', type: 'submit' }, 'Send request')));
    const all = [...d.requests.leave.map(r => ({ ...r, kind: 'leave' })), ...d.requests.corrections.map(r => ({ ...r, kind: 'corr' }))]
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)).slice(0, 15);
    nodes.push(h('div', { class: 'card' }, h('h2', {}, 'My requests'),
      all.length ? h('div', { class: 'list' }, all.map(r => h('div', {},
        h('div', { class: 'row between' },
          h('b', {}, r.kind === 'leave' ? `${r.typeName} • ${r.days} day(s)` : `Punch fix • ${dateStr(r.date)}`),
          h('span', { class: `pill ${r.status === 'approved' ? 'in' : 'out'}` }, r.status)),
        h('div', { class: 'muted' }, r.kind === 'leave' ? `${dateStr(r.from)}${r.to !== r.from ? ` – ${dateStr(r.to)}` : ''}` : `${r.checkIn ? `IN ${r.checkIn} ` : ''}${r.checkOut ? `OUT ${r.checkOut}` : ''}`),
        r.decisionNote ? h('div', { class: 'muted' }, r.decisionNote) : null,
        r.kind === 'leave' && r.status === 'pending' ? h('button', { class: 'btn', style: 'margin-top:6px', onclick: async () => { await api('POST', `/api/me/leave/${r.id}/cancel`, {}); leaveTab(); } }, 'Cancel') : null
      ))) : h('p', { class: 'muted' }, 'No requests yet.')));
    render(...nodes);
  }

  function correctionView(missed) {
    const out = h('input', { type: 'time', id: 'co' });
    const reason = h('input', { id: 'cr', placeholder: 'e.g. Phone battery was dead' });
    const err = h('div');
    render(h('form', { class: 'card', onsubmit: async (e) => {
      e.preventDefault();
      try {
        await api('POST', '/api/me/correction', { date: missed.date, checkOut: out.value, reason: reason.value });
        state.flash = message('ok', 'Sent to HR. Your attendance will be corrected once approved.');
        state.tab = 'punch'; show();
      } catch (ex) { err.replaceChildren(message('err', ex.message)); }
    } },
      h('h1', {}, `Forgot to punch OUT`), h('p', { class: 'muted' }, `${dateStr(missed.date)} • you punched IN at ${missed.checkIn}`), err,
      h('label', { for: 'co' }, 'What time did you leave?'), out,
      h('label', { for: 'cr' }, 'Reason'), reason,
      h('div', { style: 'height:12px' }),
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: show }, 'Back'), h('button', { class: 'big-btn', type: 'submit' }, 'Send to HR'))));
    out.focus();
  }

  // ------------------------------------------------------------- account
  function accountTab() {
    render(h('div', { class: 'card' },
      h('h1', {}, state.me.name), h('p', { class: 'muted' }, `${state.me.roleLabel} • ${state.me.username}`),
      h('div', { style: 'height:12px' }),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => changePasswordView() }, 'Change password'),
        h('button', { class: 'btn', onclick: async () => { await api('POST', '/api/auth/logout', {}).catch(() => {}); state.me = null; window.dispatchEvent(new CustomEvent('ubms:signed-out')); loginView(); } }, 'Sign out')),
      state.me.permissions.some(p => !p.startsWith('self.')) ? h('p', { class: 'muted', style: 'margin-top:14px' }, h('a', { href: '/' }, 'Open the full uBMS app')) : null
    ));
  }

  // ---------------------------------------------------------------- shell
  const TABS = [
    { key: 'punch', label: 'Punch', show: () => can('self.punch'), view: punchTab },
    { key: 'pay', label: 'My pay', show: () => can('self.payroll'), view: () => payTab() },
    { key: 'leave', label: 'Leave', show: () => can('self.payroll'), view: leaveTab },
    { key: 'work', label: 'Work', show: () => state.me.kind === 'staff', view: workTab },
    { key: 'me', label: 'Account', show: () => true, view: accountTab }
  ];

  function drawTabs() {
    $tabs.replaceChildren(...TABS.filter(t => t.show()).map(t =>
      h('button', { 'aria-current': state.tab === t.key ? 'page' : null, onclick: () => { stopCamera(); state.tab = t.key; show(); } }, t.label)));
    $tabs.classList.remove('hidden');
  }

  async function show() {
    drawTabs();
    const tab = TABS.find(t => t.key === state.tab && t.show()) || TABS.find(t => t.show());
    state.tab = tab.key;
    try { await tab.view(); } catch (e) {
      if (e.status === 401) { state.me = null; return loginView(); }
      render(message('err', e.message));
    }
  }

  function start() {
    if (state.me.mustChange) return changePasswordView();
    if (state.me.kind === 'customer') { location.href = '/'; return; }
    $who.textContent = `${state.me.name} • ${state.me.roleLabel}`;
    if (state.pending) { const p = state.pending; state.pending = null; drawTabs(); return doPunch(p.site, p.token); }
    show();
  }

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  api('GET', '/api/auth/me').then(r => { state.me = r.me; if (r.me) start(); else loginView(); }).catch(() => loginView());
})();
