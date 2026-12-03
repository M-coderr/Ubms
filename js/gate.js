// Gate screen: shows a punch QR that changes every 30 seconds.
(function () {
  'use strict';
  const app = document.getElementById('app');
  const site = new URLSearchParams(location.search).get('site') || 'FACTORY1';

  async function api(method, url, body) {
    const res = await fetch(url, { method, credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-Ubms': '1' }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => null);
    if (!res.ok) { const e = new Error((data && data.error) || `Error ${res.status}`); e.status = res.status; throw e; }
    return data;
  }

  function el(tag, attrs = {}, text) {
    const e = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function login(error) {
    const form = el('form');
    form.append(el('h2', {}, 'Gate screen sign-in'), el('p', { class: 'muted' }, 'Sign in as the owner or HR. This screen stays signed in.'));
    if (error) form.append(el('p', { class: 'err', role: 'alert' }, error));
    const u = el('input', { autocomplete: 'username', 'aria-label': 'Username', placeholder: 'Username' });
    const p = el('input', { type: 'password', autocomplete: 'current-password', 'aria-label': 'Password', placeholder: 'Password' });
    form.append(u, p, el('button', { type: 'submit' }, 'Sign in'));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const r = await api('POST', '/api/auth/login', { username: u.value.trim(), password: p.value });
        if (r.me.mustChange) return login('Change your temporary password in the main uBMS app first.');
        start();
      } catch (err) { login(err.message); }
    });
    app.replaceChildren(form);
  }

  let lastToken = null;
  async function refresh(view) {
    try {
      const q = await api('GET', `/api/punch/qr?site=${encodeURIComponent(site)}`);
      if (q.token !== lastToken) {
        lastToken = q.token;
        const qr = window.qrcode(0, 'M');
        qr.addData(q.url);
        qr.make();
        view.qr.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
      }
      view.bar.style.width = `${(q.refreshInSec / 30) * 100}%`;
      view.err.textContent = '';
    } catch (e) {
      if (e.status === 401) return login();
      view.err.textContent = e.status === 403 ? 'This login cannot show the punch code. Sign in as owner or HR.' : `Connection problem: ${e.message}`;
    }
    try {
      const punches = await api('GET', '/api/punches');
      const latest = punches[0];
      if (latest && Date.now() - new Date(latest.at) < 60000) {
        view.recent.textContent = `✓ ${latest.name} punched ${latest.type.toUpperCase()} at ${new Date(latest.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
      } else view.recent.textContent = '';
    } catch (e) {}
  }

  function start() {
    const view = { qr: el('div', { id: 'qr', role: 'img', 'aria-label': 'Punch QR code' }), bar: el('div'), err: el('p', { class: 'err', role: 'alert' }), recent: el('div', { id: 'recent', role: 'status' }) };
    const clock = el('div', { class: 'clock' });
    const barWrap = el('div', { class: 'bar' });
    barWrap.append(view.bar);
    app.replaceChildren(el('h1', {}, 'Scan to punch IN / OUT'), clock, view.qr, barWrap,
      el('p', { class: 'muted' }, 'Open the phone camera or the uBMS staff app and scan. The code changes every 30 seconds.'), view.err, view.recent);
    const tickClock = () => { clock.textContent = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' }); };
    tickClock();
    setInterval(tickClock, 1000);
    refresh(view);
    setInterval(() => refresh(view), 3000);
    if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {});
  }

  api('GET', '/api/auth/me').then((r) => {
    if (!r.me) return login();
    if (r.me.mustChange) {
      app.replaceChildren(el('p', { class: 'err' }, 'Change your temporary password in the main uBMS app first, then reload this page.'));
      return;
    }
    start();
  }).catch(() => login());
})();
