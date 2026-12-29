/* Pull-cord lamp: tug it and the portal flips between night and day with a circle of light spreading from the lamp.
   Remembers the last night theme (default liquid) and the last day theme (default classic) on this device. */
(function () {
  const NIGHT = ['dark', 'liquid'], KN = 'md_night_theme', KD = 'md_day_theme';
  const css = `#uiLamp{position:fixed;top:52px;right:4px;z-index:34;width:30px;height:74px;cursor:pointer;-webkit-tap-highlight-color:transparent;user-select:none;touch-action:manipulation}
#uiLamp svg{display:block;width:30px;height:74px;overflow:visible}
#uiLamp .lp-cord{transform-origin:15px 16px;transition:transform .12s ease-out}
#uiLamp.pull .lp-cord{transform:translateY(12px)}
#uiLamp .lp-glow{opacity:0;transition:opacity .5s}
#uiLamp.day .lp-glow{opacity:1}
#uiLamp .lp-bulb{fill:#9aa6b8;transition:fill .5s}
#uiLamp.day .lp-bulb{fill:#FFD65A}
body:has(#loginGate:not(.hidden)) #uiLamp{display:none}
@media print{#uiLamp{display:none}}
::view-transition-old(root),::view-transition-new(root){animation:none;mix-blend-mode:normal}`;
  const html = `<svg viewBox="0 0 30 74" aria-hidden="true">
    <circle class="lp-glow" cx="15" cy="14" r="22" fill="rgba(255,214,90,.35)"/>
    <path d="M3 14a12 12 0 0 1 24 0z" fill="#334155"/><path d="M3 14a12 12 0 0 1 24 0z" fill="url(#lpg)" opacity=".55"/>
    <circle class="lp-bulb" cx="15" cy="16" r="4.2"/>
    <g class="lp-cord"><line x1="15" y1="19" x2="15" y2="56" stroke="#94a3b8" stroke-width="1.6"/><circle cx="15" cy="60" r="4.4" fill="#F26B1D"/></g>
    <defs><linearGradient id="lpg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs></svg>`;
  const isNight = () => NIGHT.includes(uiPrefs.theme);
  function paint(el) { el.classList.toggle('day', !isNight()); el.title = isNight() ? 'দিনের মোড' : 'রাতের মোড'; el.setAttribute('aria-label', el.title); el.setAttribute('role', 'button'); el.setAttribute('tabindex', '0'); }
  function flip(el, ev) {
    const to = isNight() ? (localStorage.getItem(KD) || 'classic') : (localStorage.getItem(KN) || 'liquid');
    localStorage.setItem(isNight() ? KN : KD, uiPrefs.theme);
    el.classList.add('pull'); setTimeout(() => el.classList.remove('pull'), 160);
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + 14;
    const apply = () => { uiPrefs.theme = to; applyUiPrefs(); try { renderUiPanel(); } catch (e) {} paint(el); };
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!document.startViewTransition || calm) { apply(); return; }
    const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const vt = document.startViewTransition(apply);
    vt.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${R}px at ${x}px ${y}px)`] },
      { duration: 750, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
  }
  function init() {
    if (document.getElementById('uiLamp') || typeof uiPrefs === 'undefined') return;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const el = document.createElement('div'); el.id = 'uiLamp'; el.innerHTML = html; el.setAttribute('data-i18n-skip', '1');
    el.addEventListener('click', e => flip(el, e));
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(el, e); } });
    document.body.appendChild(el); paint(el);
    new MutationObserver(() => paint(el)).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
