// Bridge to the uBMS Android apps. Does nothing in a normal browser.
// Inside the app (window.uBMSNative exists) it makes three browser features work:
//   • window.print()          → Android print / Save as PDF
//   • window.open('') popups   → payslips, letters, reports open in a hidden
//                                frame and print through Android
//   • file downloads (CSV …)   → saved to the phone's Downloads folder
(function () {
  'use strict';
  const N = window.uBMSNative;
  if (!N) return;
  window.uBMSApp = (() => { try { return JSON.parse(N.info()); } catch (e) { return { app: 'ubms' }; } })();

  const title = () => (document.title || 'uBMS').replace(/[\\/:*?"<>|]+/g, ' ').trim();

  // ---- print -----------------------------------------------------------------
  window.print = function () { N.printPage(title()); };

  // Popup windows written with document.write / DOM and then printed.
  const realOpen = window.open;
  window.open = function (url, target, features) {
    if (url && url !== 'about:blank') {
      const abs = new URL(url, location.href);
      if (abs.origin === location.origin) { location.href = abs.href; return null; }
      N.openExternal(abs.href);
      return null;
    }
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:800px;height:1000px;border:0;';
    document.body.appendChild(frame);
    const w = frame.contentWindow;
    const doPrint = () => {
      const d = w.document;
      N.printHtml('<!DOCTYPE html>' + d.documentElement.outerHTML, (d.title || title()));
      setTimeout(() => frame.remove(), 60000);
    };
    w.print = doPrint;
    w.close = () => frame.remove();
    w.focus = () => {};
    return w;
  };
  window.open.native = realOpen;

  // ---- downloads -----------------------------------------------------------------
  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }
  async function save(a) {
    const name = a.getAttribute('download') || 'download';
    try {
      const blob = await (await fetch(a.href)).blob();
      N.saveFile(name, blob.type || 'application/octet-stream', await blobToBase64(blob));
    } catch (e) { alert(`Could not save ${name}: ${e.message}`); }
  }
  const isDownload = (a) => a && a.hasAttribute && a.hasAttribute('download') && /^(blob:|data:)/.test(a.href || '');
  const realClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (isDownload(this)) { save(this); return; }
    return realClick.call(this);
  };
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest && e.target.closest('a');
    if (isDownload(a)) { e.preventDefault(); save(a); }
  }, true);
})();
