// Pull to refresh: drag down from the top of the page to load the latest data from the server.
// Works in the Android app (its WebView has no built-in pull to refresh) and in phone browsers.
// A page sets window.ptrRefresh = async () => {...}; without it the page reloads.
(function () {
  const START = 12, TRIGGER = 75, MAX = 120;
  let y0 = null, x0 = 0, pull = 0, busy = false, active = false;

  const css = document.createElement('style');
  css.textContent = `
    html, body { overscroll-behavior-y: contain; }
    #ptrBox { position: fixed; left: 50%; top: 0; z-index: 9999; transform: translate(-50%, -60px); pointer-events: none;
      width: 44px; height: 44px; border-radius: 50%; background: #fff; box-shadow: 0 4px 14px rgba(14,42,71,.25);
      display: flex; align-items: center; justify-content: center; font-size: 22px; color: #1E6FD9; font-weight: 800; }
    #ptrBox.ptr-ease { transition: transform .2s ease; }
    #ptrBox .ptr-ico { transition: transform .1s linear; line-height: 1; }
    #ptrBox.ptr-ready .ptr-ico { color: #F26B1D; }
    #ptrBox.ptr-spin .ptr-ico { animation: ptrSpin .8s linear infinite; }
    @keyframes ptrSpin { to { transform: rotate(360deg); } }
    #ptrMsg { position: fixed; left: 50%; top: 14px; transform: translateX(-50%); z-index: 9999; background: #0E2A47; color: #fff;
      font: 600 13px 'Hind Siliguri', sans-serif; padding: 7px 14px; border-radius: 999px; box-shadow: 0 4px 14px rgba(0,0,0,.25);
      opacity: 0; transition: opacity .25s; pointer-events: none; white-space: nowrap; }`;
  document.head.appendChild(css);
  const box = document.createElement('div'); box.id = 'ptrBox'; box.innerHTML = '<span class="ptr-ico">↻</span>';
  const msg = document.createElement('div'); msg.id = 'ptrMsg';
  const ico = () => box.firstChild;
  const mount = () => { document.body.appendChild(box); document.body.appendChild(msg); };
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

  const show = (px) => { box.style.transform = `translate(-50%, ${px - 50}px)`; };
  const toast = (t) => { msg.textContent = t; msg.style.opacity = '1'; clearTimeout(toast.t); toast.t = setTimeout(() => { msg.style.opacity = '0'; }, 1800); };

  // Only start when the page is at the very top, nothing inside is scrolled, and no popup is open
  function canStart(target) {
    if (busy || (window.scrollY || document.documentElement.scrollTop) > 0) return false;
    for (let el = target; el && el !== document.body; el = el.parentElement) {
      if (el.scrollTop > 0) return false;
      if (el.classList && el.classList.contains('fixed') && el.id !== 'mainPortal') {
        const nav = el.id === 'sideNav' ? !el.classList.contains('-translate-x-full') : true;
        if (nav) return false;
      }
    }
    return true;
  }

  addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || !canStart(e.target)) { y0 = null; return; }
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; pull = 0; active = false;
  }, { passive: true });

  addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    const dy = e.touches[0].clientY - y0, dx = Math.abs(e.touches[0].clientX - x0);
    if (!active) {
      if (dy < START) { if (dy < 0 || dx > START) y0 = null; return; }
      if (dx > dy) { y0 = null; return; }   // sideways swipe (tables), not a pull
      active = true; box.classList.remove('ptr-ease');
    }
    pull = Math.min(MAX, (dy - START) * 0.55);
    show(pull);
    ico().style.transform = `rotate(${pull * 3}deg)`;
    box.classList.toggle('ptr-ready', pull >= TRIGGER);
    if (e.cancelable) e.preventDefault();
  }, { passive: false });

  addEventListener('touchend', async () => {
    if (y0 == null || !active) { y0 = null; return; }
    y0 = null; active = false; box.classList.add('ptr-ease');
    if (pull < TRIGGER) { show(0); box.classList.remove('ptr-ready'); return; }
    busy = true; show(70); box.classList.remove('ptr-ready'); box.classList.add('ptr-spin'); ico().style.transform = '';
    let ok = true;
    try { if (typeof window.ptrRefresh === 'function') ok = (await window.ptrRefresh()) !== false; else { location.reload(); return; } }
    catch (_) { ok = false; }
    box.classList.remove('ptr-spin'); show(0); busy = false;
    toast(ok ? '✅ সার্ভার থেকে আপডেট হয়েছে' : '⚠️ আপডেট হয়নি — ইন্টারনেট দেখুন');
  });
})();
