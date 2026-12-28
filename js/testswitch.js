// uBMS test user switcher - a small floating dropdown on every screen.
// Shown only while Settings -> Testing -> "User switch dropdown" is on, and only
// to the owner (or someone the owner switched into). Pick a user and the page
// reloads as that user, with exactly their rights. Pick the owner to switch back.
(function () {
  'use strict';
  var call = function (method, url, body) {
    return fetch(url, {
      method: method, credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Ubms': '1' },
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error((d && d.error) || r.status); return d; }); });
  };
  var box = null;
  var onPhone = /^\/(staff|app)(\.html)?$/.test(location.pathname);
  // On a computer it sits at the top, clear of the action buttons at the bottom
  var place = function (up) { return onPhone ? 'bottom:76px' : window.innerWidth >= 1024 ? 'top:4px' : 'bottom:' + up + 'px'; };
  var open = false; // starts as a small pill so it does not cover buttons

  function remove() { if (box) { box.remove(); box = null; } }

  function render(me, users) {
    remove();
    if (!open) { renderPill(me, users); return; }
    box = document.createElement('div');
    box.id = 'ubms-test-switch';
    box.style.cssText = 'position:fixed;z-index:99999;left:50%;transform:translateX(-50%);' + place(10) +
      ';background:#fef3c7;border:1px solid #f59e0b;border-radius:10px;padding:6px 8px;font:12px system-ui,sans-serif;' +
      'color:#78350f;box-shadow:0 4px 14px rgba(0,0,0,.15);display:flex;gap:6px;align-items:center;width:max-content;max-width:calc(100vw - 20px)';
    var label = document.createElement('span');
    label.textContent = 'Test user';
    label.style.fontWeight = '700';
    var sel = document.createElement('select');
    sel.style.cssText = 'font:12px system-ui,sans-serif;padding:3px 4px;border:1px solid #f59e0b;border-radius:6px;background:#fff;max-width:190px';
    var groups = {};
    users.forEach(function (u) {
      var g = u.kind === 'customer' ? 'Customers' : 'Staff';
      if (!groups[g]) { groups[g] = document.createElement('optgroup'); groups[g].label = g; }
      var o = document.createElement('option');
      o.value = u.id;
      o.textContent = u.name + ' - ' + u.roleLabel;
      if (u.id === me.accountId) o.selected = true;
      groups[g].appendChild(o);
    });
    ['Staff', 'Customers'].forEach(function (g) { if (groups[g]) sel.appendChild(groups[g]); });
    sel.addEventListener('change', function () {
      sel.disabled = true;
      call('POST', '/api/test/switch', { accountId: sel.value })
        .then(function () { location.reload(); })
        .catch(function (e) { alert(e.message); sel.disabled = false; });
    });
    var link = document.createElement('a');
    link.href = onPhone ? '/' : '/staff.html';
    link.textContent = onPhone ? 'Office' : 'Phone';
    link.title = onPhone ? 'Open the office screen' : 'Open the phone (staff) app';
    link.style.cssText = 'color:#92400e;font-weight:700;text-decoration:underline';
    var hide = document.createElement('button');
    hide.textContent = '×';
    hide.title = 'Make small';
    hide.style.cssText = 'border:0;background:none;color:#92400e;font-size:15px;cursor:pointer;padding:0 2px';
    hide.addEventListener('click', function () { open = false; render(me, users); });
    box.appendChild(label); box.appendChild(sel);
    if (me.kind !== 'customer') box.appendChild(link);
    box.appendChild(hide);
    document.body.appendChild(box);
  }

  function renderPill(me, users) {
    box = document.createElement('button');
    box.id = 'ubms-test-switch';
    box.type = 'button';
    box.textContent = 'Test: ' + String(me.name || '').split(' ')[0];
    box.title = 'Switch test user';
    box.style.cssText = 'position:fixed;z-index:99999;left:50%;transform:translateX(-50%);' + place(6) +
      ';background:#fef3c7;border:1px solid #f59e0b;border-radius:999px;padding:4px 12px;font:600 12px system-ui,sans-serif;color:#78350f;cursor:pointer';
    box.addEventListener('click', function () { open = true; render(me, users); });
    document.body.appendChild(box);
  }

  function refresh() {
    call('GET', '/api/auth/me').then(function (r) {
      var me = r && r.me;
      if (!me || !me.testSwitch) { remove(); return; }
      return call('GET', '/api/test/users').then(function (l) { render(me, l.users); });
    }).catch(remove);
  }

  window.uBMS = window.uBMS || {};
  window.uBMS.refreshTestSwitch = refresh;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh);
  else refresh();
  // pick it up after sign-in / sign-out without a reload
  window.addEventListener('ubms:signed-in', refresh);
  window.addEventListener('ubms:signed-out', remove);
})();
