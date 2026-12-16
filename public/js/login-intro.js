// Login intro (plays once per visit): a little delivery man walks in carrying a can of oil, swings it, a splash bursts,
// and the login card appears where it landed. He waves, then walks off. Tap anywhere to skip. Skipped with "reduce motion".
const GI_SEEN = 'md_intro_seen';
const GI_SVG = `<svg viewBox="0 0 120 176" class="gi-svg" aria-hidden="true">
  <ellipse cx="60" cy="170" rx="30" ry="5" fill="rgba(0,0,0,.28)"/>
  <g class="gi-leg gi-legB"><rect x="52" y="104" width="13" height="56" rx="6" fill="#1B2A49"/><rect x="50" y="154" width="22" height="12" rx="6" fill="#0B1220"/></g>
  <g class="gi-leg gi-legF"><rect x="56" y="104" width="13" height="56" rx="6" fill="#26385F"/><rect x="54" y="154" width="22" height="12" rx="6" fill="#111A2E"/></g>
  <g class="gi-armB"><rect x="40" y="70" width="11" height="40" rx="5.5" fill="#1E6FD9" transform="rotate(8 45 72)"/></g>
  <rect x="42" y="64" width="40" height="52" rx="14" fill="var(--gi-shirt,#1E6FD9)"/>
  <path d="M50 98l8-12 6 8 6-8 8 12" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity=".92"/>
  <rect x="38" y="108" width="48" height="8" rx="4" fill="#0B1220" opacity=".35"/>
  <g class="gi-head"><circle cx="62" cy="40" r="22" fill="#F1C7A0"/><path d="M40 38c0-16 10-24 24-24s20 8 20 20c-6-8-14-10-22-10s-16 4-22 14z" fill="#1F1A17"/>
    <circle cx="70" cy="42" r="2.6" fill="#1F1A17"/><path d="M63 52q7 5 14 0" fill="none" stroke="#7A3E22" stroke-width="2.4" stroke-linecap="round"/><rect x="52" y="60" width="20" height="8" rx="4" fill="#E5B58C"/></g>
  <g class="gi-arm"><rect x="74" y="68" width="11" height="38" rx="5.5" fill="#2D80F0" transform="rotate(-18 80 70)"/>
    <g class="gi-can"><rect x="82" y="96" width="30" height="34" rx="6" fill="#F6C026"/><rect x="88" y="90" width="12" height="8" rx="3" fill="#C99A12"/><rect x="82" y="108" width="30" height="9" fill="#E5482D"/><circle cx="97" cy="112.5" r="3" fill="#fff"/><path d="M112 102q8 0 8 10" fill="none" stroke="#C99A12" stroke-width="4" stroke-linecap="round"/></g>
    <circle cx="83" cy="106" r="6" fill="#F1C7A0"/></g>
</svg>`;
let giTimers = [];
const giAfter = (ms, fn) => { giTimers.push(setTimeout(fn, ms)); };

function giFinish() {
  giTimers.forEach(clearTimeout); giTimers = [];
  const g = document.getElementById('loginGate'), el = document.getElementById('gateIntro');
  if (g) { g.classList.remove('gi-hold'); g.classList.add('gi-reveal'); setTimeout(() => g.classList.remove('gi-reveal'), 800); }
  if (el) el.remove();
  const pin = document.getElementById('gatePin'), id = document.getElementById('gateUserId');
  const t = id && !id.value ? id : pin; if (t && document.activeElement !== t) { try { t.focus({ preventScroll: true }); } catch (e) {} }
}

function giPlay() {
  const g = document.getElementById('loginGate');
  if (!g || document.getElementById('gateIntro')) return;
  try { if (sessionStorage.getItem(GI_SEEN)) return; sessionStorage.setItem(GI_SEEN, '1'); } catch (e) {}
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const stop = Math.round(Math.min(innerWidth * .5 - 50, 190));  // where he stops, in px from the screen centre line
  const drops = Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2 + Math.random() * .3, d = 90 + Math.random() * 110;
    return `<i class="gi-drop" style="--dx:${Math.round(Math.cos(a) * d)}px;--dy:${Math.round(Math.sin(a) * d - 40)}px;--c:${['#22D3EE', '#F6C026', '#2D80F0', '#F26B1D'][i % 4]};--s:${6 + Math.round(Math.random() * 8)}px"></i>`; }).join('');
  const el = document.createElement('div');
  el.id = 'gateIntro'; el.className = 'gi';
  el.innerHTML = `<div class="gi-ground"></div><div class="gi-walker gi-walking">${GI_SVG}</div><div class="gi-splash"><b class="gi-ring"></b>${drops}</div><div class="gi-skip">ছেড়ে যান</div>`;
  g.classList.add('gi-hold'); g.appendChild(el);
  el.style.setProperty('--gi-stop', stop + 'px');
  const w = el.querySelector('.gi-walker');
  el.onclick = giFinish;
  giAfter(1500, () => { w.classList.remove('gi-walking'); w.classList.add('gi-throw'); });      // stops and swings the can
  giAfter(1850, () => { el.classList.add('gi-burst'); });                                        // splash
  giAfter(2000, () => { g.classList.remove('gi-hold'); g.classList.add('gi-reveal'); });         // the card appears
  giAfter(2800, () => { w.classList.remove('gi-throw'); w.classList.add('gi-wave'); });          // waves
  giAfter(3600, () => { w.classList.remove('gi-wave'); w.classList.add('gi-walking', 'gi-out'); }); // walks off
  giAfter(4900, giFinish);
}

(function () {
  const rl = window.renderLoginGate;
  if (typeof rl === 'function') window.renderLoginGate = function () { const r = rl.apply(this, arguments); giPlay(); return r; };
})();
