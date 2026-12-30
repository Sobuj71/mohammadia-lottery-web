// "Alive" feel for the portal: figures count up and glow when they change, the page refreshes itself from the server,
// the header shows how fresh the data is, and the dashboard has a strip of the latest activity.
// Part of the portal page (index.html). Loaded after ui-prefs.js; wraps a few functions from core.js.

const LV_CALM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const LV_POLL_MS = 45000;       // how often an idle page asks the server for news
const LV_FIGURES = '#view-home .font-display, #view-home .tnum, #view-cash .font-display, #view-ledger .font-display, #view-incentive .font-display, #view-summary .font-display';
const lvEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lvBn = n => Number(n).toLocaleString('bn-BD');
let lvLastSync = 0, lvPrev = {}, lvSilent = false;

// ---------- count-up and change glow ----------
const lvTr = s => (typeof window.tr === 'function' ? window.tr(s) : s);   // the language layer: frames must be written already translated
function lvParse(t) {
  t = String(t).replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c));
  const m = String(t).match(/-?\d[\d,]*(?:\.\d+)?/); if (!m) return null;
  return { pre: t.slice(0, m.index), post: t.slice(m.index + m[0].length), n: parseFloat(m[0].replace(/,/g, '')), dec: (m[0].split('.')[1] || '').length };
}
function lvFigures() {
  document.querySelectorAll(LV_FIGURES).forEach((el, i) => {
    if (el.children.length || el.offsetParent === null) return;           // only plain text, and only what is on screen
    if (el._lvBusy && el.textContent === el._lvShown) return;            // our own count-up is still running
    cancelAnimationFrame(el._lvRaf); el._lvBusy = false;
    const txt = el.textContent, p = lvParse(txt); if (!p) return;
    const key = (el.id || (el.closest('[id]') || {}).id || 'x') + ':' + (el.id ? '' : i) + ':' + (el.previousElementSibling ? el.previousElementSibling.textContent.slice(0, 16) : '');
    const had = key in lvPrev, from = had ? lvPrev[key] : 0;
    lvPrev[key] = p.n;
    if (el._lvTxt === txt || p.n === from) { el._lvTxt = txt; return; }
    el._lvTxt = txt;
    if (had) { el.classList.remove('lv-flash'); void el.offsetWidth; el.classList.add('lv-flash'); }
    if (LV_CALM || Math.abs(p.n - from) < 1) return;
    const fmt = v => p.pre + v.toLocaleString('en-US', { minimumFractionDigits: p.dec, maximumFractionDigits: p.dec }) + p.post;
    const t0 = performance.now(), dur = had ? 700 : 900;
    el._lvBusy = true;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el._lvShown = el.textContent = lvTr(k >= 1 ? txt : fmt(from + (p.n - from) * e));
      if (k < 1) el._lvRaf = requestAnimationFrame(step); else el._lvBusy = false;
    };
    el._lvRaf = requestAnimationFrame(step);
  });
}

// ---------- page entrance: each block rises in, one after another ----------
function lvEnter(tab) {
  const v = document.getElementById('view-' + tab); if (!v || LV_CALM) return;
  v.classList.remove('lv-enter'); void v.offsetWidth; v.classList.add('lv-enter');
  clearTimeout(v._lvT); v._lvT = setTimeout(() => v.classList.remove('lv-enter'), 1100);
}

// ---------- freshness badge in the header ----------
function lvAgo(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 8) return 'এইমাত্র';
  if (s < 60) return lvBn(s) + ' সে. আগে';
  if (s < 3600) return lvBn(Math.floor(s / 60)) + ' মিনিট আগে';
  if (s < 86400) return lvBn(Math.floor(s / 3600)) + ' ঘণ্টা আগে';
  return lvBn(Math.floor(s / 86400)) + ' দিন আগে';
}
function lvBadge() {
  let b = document.getElementById('liveAge');
  if (!b) {
    const sync = document.getElementById('syncBadge'); if (!sync) return null;
    b = document.createElement('span'); b.id = 'liveAge'; b.className = 'live-age'; b.setAttribute('role', 'status');
    b.innerHTML = '<i class="live-dot" aria-hidden="true"></i><span class="live-txt"></span>';
    sync.insertAdjacentElement('afterend', b);
  }
  return b;
}
function lvTick() {
  const b = lvBadge(); if (!b) return;
  const off = /Offline|Failed/.test((document.getElementById('syncBadge') || {}).textContent || '');
  b.classList.toggle('is-off', off);
  b.querySelector('.live-txt').textContent = off ? 'অফলাইন' : (lvLastSync ? 'লাইভ · ' + lvAgo(Date.now() - lvLastSync) : 'লাইভ');
  b.title = off ? 'সার্ভারের সাথে যোগ নেই, আগের ডেটা দেখানো হচ্ছে' : 'ডেটা নিজে থেকেই আপডেট হয়। চাপলে এখনই আপডেট হবে।';
  document.querySelectorAll('[data-lvts]').forEach(el => { el.textContent = lvAgo(Date.now() - Number(el.dataset.lvts)); });
}

// ---------- small message at the bottom ----------
function lvToast(msg) {
  let t = document.getElementById('lvToast');
  if (!t) { t = document.createElement('div'); t.id = 'lvToast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.innerHTML = '<i class="live-dot" aria-hidden="true"></i>' + lvEsc(msg);
  t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), 3800);
}

// ---------- self-refresh ----------
function lvBusy() {
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;                   // someone is typing
  return !!document.querySelector('.fixed.inset-0:not(.hidden):not(#sideNavBackdrop)'); // a window is open
}
async function lvRefresh(manual) {
  if (typeof currentUser === 'undefined' || !currentUser || document.hidden) return;
  if (!manual && lvBusy()) return;
  const before = entries.length, qty = entries.reduce((s, e) => s + (Number(e.qty) || 0), 0);
  lvSilent = true;
  try { await loadPortalState(); } finally { lvSilent = false; }
  const add = entries.length - before, dq = entries.reduce((s, e) => s + (Number(e.qty) || 0), 0) - qty;
  if (add > 0) lvToast(`নতুন ${lvBn(add)}টি এন্ট্রি এসেছে`);
  else if (add < 0) lvToast('ডেটা আপডেট হয়েছে');
  else if (dq !== 0) lvToast('ডেটা আপডেট হয়েছে');
  else if (manual) lvToast('সব আপ-টু-ডেট');
}

// ---------- latest activity (admin only: the server sends the log only to admins) ----------
const LV_ACT = {
  SALE_ENTRY: 'নতুন সেল', ENTRY_EDIT: 'এন্ট্রি এডিট', ENTRY_DELETE: 'এন্ট্রি মুছেছে', HANDOVER_RECEIVE: 'ক্যাশ জমা নিয়েছে',
  INCENTIVE_PAYOUT: 'ইনসেনটিভ দিয়েছে', LOTTERY_SAVE: 'লটারির বিজয়ী', LOTTERY_DELIVERED: 'লটারির গিফট ডেলিভারি', GIFT_STATUS: 'গিফট স্ট্যাটাস',
  UPSERT_RETAILER: 'রিটেইলার আপডেট', RETAILER_TRANSFER: 'রিটেইলার ট্রান্সফার'
};
function lvFeed() {
  const box = document.getElementById('homeToday'); if (!box) return;
  let f = document.getElementById('homeFeed');
  if (!f) { f = document.createElement('div'); f.id = 'homeFeed'; box.insertAdjacentElement('afterend', f); }
  const rows = (typeof audits !== 'undefined' ? audits : []).filter(a => LV_ACT[a.action]).slice(0, 4);
  if (typeof isAdminUser === 'function' && !isAdminUser() || !rows.length) { f.innerHTML = ''; f.style.display = 'none'; return; }
  f.style.display = '';
  const key = rows[0].time + rows[0].action;
  const fresh = f.dataset.top && f.dataset.top !== key;
  f.dataset.top = key;
  f.innerHTML = '<div class="lv-feed-h"><i class="live-dot" aria-hidden="true"></i>লাইভ অ্যাক্টিভিটি</div><ul>' + rows.map((a, i) => {
    const ts = Date.parse(String(a.time).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(a.time) ? '' : 'Z'));
    const who = String(a.actor || '').replace(/^SR-/, '');
    const what = String(a.target || '').replace(/^[^-]*- /, '');
    return `<li class="${fresh && i === 0 ? 'lv-new' : ''}"><span class="lv-who">${lvEsc(who)}</span><span class="lv-what">${lvEsc(LV_ACT[a.action])}${what ? ' · ' + lvEsc(what) : ''}${a.details && a.action === 'SALE_ENTRY' ? ' <em>' + lvEsc(String(a.details).split('|')[0]) + '</em>' : ''}</span><span class="lv-when" ${isNaN(ts) ? '' : `data-lvts="${ts}"`}>${isNaN(ts) ? '' : lvAgo(Date.now() - ts)}</span></li>`;
  }).join('') + '</ul>';
}


// ---------- save celebration: confetti bursts from the Save button, the figures fly up to the live badge ----------
function lvOrigin(el) {
  const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
  if (r && r.width) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  return { x: innerWidth / 2, y: innerHeight - 90 };
}
function lvConfetti(o, count) {
  const cv = document.createElement('canvas'); cv.className = 'lv-confetti';
  const dpr = Math.min(2, devicePixelRatio || 1); cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  document.body.appendChild(cv);
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  const colors = ['#22D3EE', '#34D399', '#F472B6', '#FBBF24', '#818CF8', '#FB7185', /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#2563EB'];
  const ps = Array.from({ length: count }, () => {
    const a = -Math.PI / 2 + (Math.random() - .5) * Math.PI * 1.15, v = 7 + Math.random() * 11;
    return { x: o.x, y: o.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 5 + Math.random() * 6, h: 3 + Math.random() * 5, r: Math.random() * 6.28, vr: (Math.random() - .5) * .4,
      c: colors[(Math.random() * colors.length) | 0], round: Math.random() < .3, life: 90 + Math.random() * 70, age: 0, wob: Math.random() * 6.28 };
  });
  let last = performance.now();
  (function frame(now) {
    const dt = Math.min(2.5, (now - last) / 16.7); last = now;
    g.clearRect(0, 0, innerWidth, innerHeight);
    let alive = 0;
    ps.forEach(q => {
      q.age += dt; if (q.age > q.life || q.y > innerHeight + 30) return; alive++;
      q.vy += .38 * dt; q.vx *= Math.pow(.985, dt); q.vy *= Math.pow(.992, dt); q.wob += .18 * dt;
      q.x += (q.vx + Math.sin(q.wob) * .6) * dt; q.y += q.vy * dt; q.r += q.vr * dt;
      g.globalAlpha = Math.min(1, (q.life - q.age) / 30); g.fillStyle = q.c;
      g.save(); g.translate(q.x, q.y); g.rotate(q.r);
      if (q.round) { g.beginPath(); g.arc(0, 0, q.w / 2, 0, 6.28); g.fill(); } else g.fillRect(-q.w / 2, -q.h / 2, q.w, q.h);
      g.restore();
    });
    if (alive) requestAnimationFrame(frame); else cv.remove();
  })(last);
}
function lvFlyChips(o, chips) {
  const badge = document.getElementById('liveAge'), t = lvOrigin(badge && badge.offsetParent ? badge : null);
  const to = badge && badge.offsetParent ? t : { x: innerWidth - 60, y: 30 };
  let done = 0;
  chips.forEach((txt, i) => {
    const el = document.createElement('div'); el.className = 'lv-chip'; el.textContent = txt;
    el.style.left = o.x + 'px'; el.style.top = o.y + 'px'; document.body.appendChild(el);
    const dx = to.x - o.x, dy = to.y - o.y, side = (i - (chips.length - 1) / 2) * 70;
    const a = el.animate([
      { transform: 'translate(-50%,-50%) translate(0,0) scale(.5)', opacity: 0 },
      { transform: `translate(-50%,-50%) translate(${side}px,-84px) scale(1.12)`, opacity: 1, offset: .28 },
      { transform: `translate(-50%,-50%) translate(${side + (dx - side) * .55}px,${-84 + (dy + 84) * .45}px) scale(1)`, opacity: 1, offset: .65 },
      { transform: `translate(-50%,-50%) translate(${dx}px,${dy}px) scale(.35)`, opacity: 0 }
    ], { duration: 1500, delay: 120 + i * 170, easing: 'cubic-bezier(.3,.1,.3,1)', fill: 'both' });
    a.onfinish = () => {
      el.remove();
      if (++done === chips.length && badge) { badge.classList.remove('lv-bump'); void badge.offsetWidth; badge.classList.add('lv-bump'); }
    };
  });
}
// chips: texts that fly up (e.g. "+12 পিস"); origin: the Save button (or anything with a position); big: full confetti
function lvCelebrate(chips, origin, big) {
  try {
    if (typeof playUiSound === 'function') playUiSound('success');
    if (LV_CALM) return lvToast('সেভ হয়েছে');
    const o = lvOrigin(origin);
    lvConfetti(o, big ? 120 : 55);
    if (chips && chips.length) lvFlyChips(o, chips);
  } catch (_) {}
}

// ---------- hooks into the page's own functions ----------
(function () {
  const wrap = (name, after, before) => {
    const orig = window[name]; if (typeof orig !== 'function') return;
    window[name] = function () { if (before) before.apply(this, arguments); const r = orig.apply(this, arguments); if (after) after.apply(this, arguments); return r; };
  };
  wrap('refreshAllUI', () => { lvFeed(); lvFigures(); lvTick(); });
  wrap('renderTabOnly', t => { lvEnter(t); setTimeout(lvFigures, 80); });
  const orig = window.setSyncStatus;
  window.setSyncStatus = function (text, cls) {
    if (lvSilent && /Loading/.test(text)) return;                       // background refresh: no flicker
    orig.apply(this, arguments);
    if (/Live|Synced/.test(text)) lvLastSync = Date.now();
    lvTick();
  };
  document.addEventListener('DOMContentLoaded', () => {
    lvBadge(); lvTick(); lvEnter('home');
    const b = document.getElementById('liveAge'); if (b) b.addEventListener('click', () => lvRefresh(true));
    setInterval(lvTick, 1000);
    setInterval(() => lvRefresh(false), LV_POLL_MS);
    // coming back to the app after a while: refresh at once
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lvLastSync > 20000) lvRefresh(false); });
  });
})();
