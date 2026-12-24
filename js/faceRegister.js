// Face registration screen for the uBMS Face app (registration tablet).
// Opened after an HR / manager login (face.enroll) signs in on /kiosk.
// Register, re-register or delete each person's face. Same rules as the
// office screen: consent first, 5 guided samples, look-alike check on the server.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const F = window.uBMSFace;
  const PROMPTS = ['Look straight at the camera', 'Turn your head slightly left', 'Turn your head slightly right', 'Lift your chin a little', 'Look straight again'];
  const state = { me: null, staff: [], filter: 'todo', q: '', note: null, stream: null };

  // Started from the gate kiosk ("Register face"): a 15-minute HR / manager
  // token instead of a login on this tablet. Going back ends it.
  const kioskAdmin = (() => { try { return JSON.parse(sessionStorage.getItem('ubmsFaceAdmin') || 'null'); } catch (e) { return null; } })();

  async function api(method, url, body) {
    const headers = { 'Content-Type': 'application/json', 'X-Ubms': '1' };
    if (kioskAdmin) headers['X-Face-Admin'] = kioskAdmin.token;
    const res = await fetch(url, { method, credentials: 'same-origin', cache: 'no-store', headers, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => null);
    if (!res.ok) { const e = new Error((data && data.error) || `Error ${res.status}`); e.status = res.status; throw e; }
    return data;
  }

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v === true) n.setAttribute(k, '');
      else if (v !== false && v != null) n.setAttribute(k, v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k);
    return n;
  }
  const render = (...nodes) => $('app').replaceChildren(...nodes.filter(n => n != null && n !== false));
  const msg = (kind, text) => el('div', { class: `msg ${kind}`, role: kind === 'err' ? 'alert' : 'status' }, text);
  const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  function stopCamera() { if (state.stream) { F.stopCamera(state.stream); state.stream = null; } }

  // ------------------------------------------------------------------ list
  async function listView() {
    stopCamera();
    try {
      const d = await api('GET', '/api/face/staff');
      state.staff = d.staff.filter(s => s.active);
    } catch (e) {
      if (e.status === 401) { if (kioskAdmin) return backToKiosk(); location.href = '/kiosk'; return; }
      return render(msg('err', e.message), el('button', { class: 'btn', onclick: listView }, 'Try again'));
    }
    drawList();
  }

  const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const svg = (d, size = 18) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    n.setAttribute('width', size); n.setAttribute('height', size); n.setAttribute('viewBox', '0 0 24 24');
    n.setAttribute('fill', 'none'); n.setAttribute('stroke', 'currentColor'); n.setAttribute('stroke-width', '2');
    n.setAttribute('stroke-linecap', 'round'); n.setAttribute('stroke-linejoin', 'round'); n.setAttribute('aria-hidden', 'true');
    n.innerHTML = d; // fixed icon paths from this file only
    return n;
  };
  const ICON_SEARCH = '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>';
  const ICON_TRASH = '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>';

  function drawList() {
    const done = state.staff.filter(s => s.enrolled).length;
    const total = state.staff.length;
    const q = state.q.trim().toLowerCase();
    const shown = state.staff
      .filter(s => state.filter === 'all' || (state.filter === 'todo' ? !s.enrolled : s.enrolled))
      .filter(s => !q || s.name.toLowerCase().includes(q) || String(s.role || '').toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
    const tab = (key, label, n) => el('button', { type: 'button', 'aria-pressed': String(state.filter === key), onclick: () => { state.filter = key; drawList(); } }, label, el('span', { class: 'n' }, String(n)));
    const search = el('input', { type: 'search', placeholder: 'Search name or role', 'aria-label': 'Search staff', value: state.q });
    search.addEventListener('input', () => { state.q = search.value; drawList(); const s = $('app').querySelector('input[type=search]'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); });
    const rows = shown.map(s => el('div', { class: 'person' },
      el('div', { class: `avatar ${s.enrolled ? 'yes' : ''}`, 'aria-hidden': 'true' }, initials(s.name)),
      el('div', { style: 'min-width:0' },
        el('div', { class: 'name' }, s.name),
        el('div', { class: 'sub' }, s.enrolled
          ? [el('span', { class: 'ok' }, 'Registered'), s.enrolledAt ? ` · ${new Date(s.enrolledAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : '']
          : (s.role || 'Not registered'))),
      el('div', { class: 'actions' },
        s.enrolled
          ? [el('button', { class: 'btn sm', type: 'button', onclick: () => consentView(s), 'aria-label': `Register ${s.name} again` }, 'Redo'),
            el('button', { class: 'btn danger icon', type: 'button', onclick: () => removeFace(s), 'aria-label': `Delete ${s.name}'s face data`, title: 'Delete face data' }, svg(ICON_TRASH))]
          : el('button', { class: 'btn primary sm', type: 'button', onclick: () => consentView(s) }, 'Register'))));
    const emptyText = q ? `No one matches "${state.q}".` : state.filter === 'todo' ? 'Everyone is registered.' : state.filter === 'done' ? 'No one is registered yet.' : 'No active staff.';
    render(
      state.note ? msg(state.note.kind, state.note.text) : null,
      el('div', { class: 'card' },
        el('div', { class: 'sum' }, el('h1', {}, 'Staff faces'), el('div', { class: 'count' }, el('b', {}, String(done)), ` of ${total} registered`)),
        el('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(done), 'aria-label': 'Registered' },
          el('span', { style: `width:${total ? Math.round(done / total * 100) : 0}%` })),
        el('div', { class: 'muted' }, 'Register in the same light as the gate.'),
        el('div', { class: 'tabs' }, tab('todo', 'To do', total - done), tab('done', 'Done', done), tab('all', 'All', total)),
        el('div', { class: 'search' }, svg(ICON_SEARCH), search)),
      el('div', { class: 'card people' }, rows.length ? rows : el('div', { class: 'empty' }, emptyText)));
    state.note = null;
  }

  async function removeFace(s) {
    if (!confirm(`Delete ${s.name}'s face data? They will not be able to punch at the gate until registered again.`)) return;
    try {
      await api('DELETE', `/api/face/${encodeURIComponent(s.staffId)}`);
      state.note = { kind: 'ok', text: `${s.name}'s face data deleted.` };
    } catch (e) { state.note = { kind: 'err', text: e.message }; }
    listView();
  }

  // ------------------------------------------------------------------ consent
  function consentView(person) {
    const box = el('input', { type: 'checkbox', id: 'agree' });
    const go = el('button', { class: 'btn primary', type: 'button', disabled: true, onclick: () => cameraView(person) }, 'Start camera');
    box.addEventListener('change', () => { go.disabled = !box.checked; });
    render(el('div', { class: 'card' },
      el('h1', {}, `Register face — ${person.name}`),
      el('p', {}, 'Read this to ', el('strong', {}, person.name), ':'),
      el('ul', { class: 'consent' },
        el('li', {}, 'The gate tablet will recognise your face to mark your attendance (IN and OUT).'),
        el('li', {}, 'We store only a set of numbers describing your face, not your photo. A small photo is saved with each punch for 90 days to check disputes.'),
        el('li', {}, 'It is used only for attendance and pay in this company.'),
        el('li', {}, 'You can ask HR to delete your face data at any time; it is deleted when you leave. Without face data, HR marks your attendance by hand.')),
      el('label', { class: 'check', for: 'agree' }, box, `${person.name} agrees to use face punch.`),
      el('div', { class: 'row' }, go, el('button', { class: 'btn', type: 'button', onclick: listView }, 'Cancel'))));
  }

  // ------------------------------------------------------------------ camera
  async function cameraView(person) {
    const samples = [];
    const video = el('video', { autoplay: true, muted: true, playsinline: true });
    const prompt = el('div', { class: 'prompt', role: 'status', 'aria-live': 'polite' }, 'Starting camera…');
    const dots = el('div', { class: 'dots', 'aria-hidden': 'true' }, PROMPTS.map(() => el('span')));
    const take = el('button', { class: 'btn primary', type: 'button', disabled: true }, `Take sample 1 of ${PROMPTS.length}`);
    const save = el('button', { class: 'btn good hidden', type: 'button' }, 'Save face');
    const again = el('button', { class: 'btn hidden', type: 'button' }, 'Start again');
    const cancel = el('button', { class: 'btn', type: 'button', onclick: listView }, 'Cancel');
    const warn = el('div');
    render(el('div', { class: 'card' },
      el('h1', {}, `Register face — ${person.name}`),
      el('div', { class: 'cam' },
        el('div', { class: 'video' }, video, el('div', { class: 'ring', 'aria-hidden': 'true' })),
        el('div', {}, prompt, dots, el('div', { class: 'row' }, take, save, again, cancel), warn))));

    const draw = () => {
      [...dots.children].forEach((d, i) => d.classList.toggle('on', i < samples.length));
      const full = samples.length >= PROMPTS.length;
      take.classList.toggle('hidden', full);
      save.classList.toggle('hidden', !full);
      again.classList.toggle('hidden', !samples.length);
      take.textContent = `Take sample ${samples.length + 1} of ${PROMPTS.length}`;
      prompt.textContent = full ? 'All samples taken. Tap Save face.' : PROMPTS[samples.length];
    };

    try {
      await F.prepare();
      state.stream = await F.startCamera(video, 'user');
    } catch (e) { prompt.textContent = F.cameraHelp ? F.cameraHelp(e) : e.message; return; }
    take.disabled = false;
    draw();

    take.addEventListener('click', async () => {
      take.disabled = true;
      try {
        const faces = await F.detectAll(video);
        if (faces.length !== 1) { prompt.textContent = faces.length ? 'Only one face should be in view' : 'No face found — come closer, face the light'; return; }
        if (faces[0].detection.score < 0.6) { prompt.textContent = 'Face not clear enough — face the light and hold still'; return; }
        samples.push(Array.from(faces[0].descriptor));
        if (navigator.vibrate) navigator.vibrate(60);
        draw();
      } catch (e) { prompt.textContent = e.message; } finally { take.disabled = false; }
    });
    again.addEventListener('click', () => { samples.length = 0; warn.replaceChildren(); draw(); });

    const doSave = async (force) => {
      save.disabled = true;
      try {
        await api('POST', '/api/face/enroll', { staffId: person.staffId, descriptors: samples, consent: true, force: !!force });
        state.note = { kind: 'ok', text: `${person.name} registered for face punch.` };
        listView();
      } catch (e) {
        if (e.status === 401) { if (kioskAdmin) { backToKiosk(); return; } location.href = '/kiosk'; return; }
        if (e.status === 409) {
          warn.replaceChildren(msg('warn', e.message), el('button', { class: 'btn', type: 'button', onclick: () => doSave(true) }, 'Save anyway'));
        } else { warn.replaceChildren(msg('err', e.message)); samples.length = 0; draw(); }
      } finally { save.disabled = false; }
    };
    save.addEventListener('click', () => doSave(false));
  }

  // ------------------------------------------------------------------ password
  function changePasswordView() {
    const field = (id, label, auto) => [el('label', { for: id, class: 'muted', style: 'display:block;margin:12px 0 4px;font-weight:700' }, label), el('input', { type: 'password', id, autocomplete: auto })];
    const err = el('div');
    const form = el('form', { class: 'card' },
      el('h1', {}, 'Choose your own password'),
      el('p', { class: 'muted' }, 'Your login has a temporary password. Choose a new one to continue.'),
      err,
      field('o', 'Temporary password', 'current-password'),
      field('n', 'New password (6+ characters)', 'new-password'),
      field('c', 'Repeat new password', 'new-password'),
      el('div', { class: 'row', style: 'margin-top:16px' }, el('button', { class: 'btn primary', type: 'submit' }, 'Save password')));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const n = $('n').value;
      if (n !== $('c').value) { err.replaceChildren(msg('err', 'The two new passwords are not the same')); return; }
      try {
        const r = await api('POST', '/api/auth/change-password', { oldPassword: $('o').value, newPassword: n });
        state.me = r.me || state.me;
        state.note = { kind: 'ok', text: 'Password changed.' };
        listView();
      } catch (ex) { err.replaceChildren(msg('err', ex.message)); }
    });
    render(form);
    $('o').focus();
  }

  // ------------------------------------------------------------------ start
  async function backToKiosk() {
    stopCamera();
    try { await api('POST', '/api/face/kiosk-admin/end', {}); } catch (e) { /* expires by itself */ }
    sessionStorage.removeItem('ubmsFaceAdmin');
    location.href = '/kiosk';
  }

  if (kioskAdmin) {
    $('signOut').textContent = '‹ Punching';
    $('signOut').setAttribute('aria-label', 'Back to punching');
    $('signOut').addEventListener('click', backToKiosk);
    // back to the kiosk after 3 idle minutes, or when the 15 minutes are up
    let idle;
    const touch = () => { clearTimeout(idle); idle = setTimeout(backToKiosk, 3 * 60000); };
    for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, touch, true);
    touch();
    setTimeout(backToKiosk, Math.max(0, new Date(kioskAdmin.expires) - Date.now()));
  } else {
    $('signOut').addEventListener('click', async () => {
      stopCamera();
      try { await api('POST', '/api/auth/logout', {}); } catch (e) { /* signed out anyway */ }
      location.href = '/kiosk';
    });
  }

  api('GET', '/api/auth/me').then(r => {
    if (!r.me || !r.me.permissions.includes('face.enroll')) { if (kioskAdmin) return backToKiosk(); location.href = '/kiosk'; return; }
    state.me = r.me;
    $('who').textContent = `${r.me.name}${r.me.roleLabel ? ` • ${r.me.roleLabel}` : ''}`;
    if (r.me.mustChange) changePasswordView(); else listView();
  }).catch(() => { if (kioskAdmin) backToKiosk(); else location.href = '/kiosk'; });
})();
