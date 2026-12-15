// Look and sound, kept on each device: theme, accent colour, click sounds (on/off, volume).
// Part of the portal page (index.html). The theme is put on <html> by a tiny script in <head>, before the page draws.

const UI_THEMES = [
  { id: 'paper',   name: 'কাঠ ও কাগজ', note: 'চামড়ার সাইডবার, কাগজের কার্ড', sw: ['#4E3324', '#E9E1D3', '#FFFCF6', '#2F6B4F'], meta: '#4E3324' },
  { id: 'classic', name: 'ক্লাসিক নীল', note: 'আগের ডিজাইন',                 sw: ['#0E2A47', '#F3F6FA', '#FFFFFF', '#1E6FD9'], meta: '#0E2A47' },
  { id: 'sage',    name: 'সবুজ বাগান',  note: 'হালকা সবুজ, শান্ত',             sw: ['#1F3D2E', '#EEF3EE', '#FFFFFF', '#2F7A55'], meta: '#1F3D2E' },
  { id: 'dark',    name: 'রাতের মোড',   note: 'চোখের আরাম, অন্ধকারে',          sw: ['#0B1220', '#0F172A', '#182235', '#3B82F6'], meta: '#0B1220' },
  { id: 'receipt', name: 'পরিষ্কার রসিদ', note: 'সাদা কাগজ, পাতলা রেখা, কালো লেখা', sw: ['#FFFFFF', '#F4F4F5', '#E4E4E7', '#18181B'], meta: '#FFFFFF' },
  { id: 'glass',   name: 'লিকুইড গ্লাস',  note: 'ছবির উপর ঘষা কাচ, নিজের ছবিও দেওয়া যায়',
    sw: ['rgba(255,255,255,.45)', 'linear-gradient(180deg,#F3D9B8,#D9A27C 55%,#7A5E4C)', 'rgba(255,255,255,.6)', '#1C1917'], meta: '#C9A27E' }
];
// Liquid glass: the picture behind the glass. A photo the user picks is made smaller and kept on this device only.
const GLASS_BG_KEY = 'md_ui_bg';
function applyGlassPhoto() {
  const root = document.documentElement, img = uiPrefs.theme === 'glass' ? localStorage.getItem(GLASS_BG_KEY) : '';
  if (img) root.style.setProperty('--glass-photo', `url("${img}")`); else root.style.removeProperty('--glass-photo');
}
function pickGlassPhoto(input) {
  const f = input.files && input.files[0]; if (!f) return;
  const url = URL.createObjectURL(f), im = new Image();
  im.onload = () => {
    const scale = Math.min(1, 1600 / Math.max(im.width, im.height));
    const c = document.createElement('canvas'); c.width = Math.round(im.width * scale); c.height = Math.round(im.height * scale);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    try { localStorage.setItem(GLASS_BG_KEY, c.toDataURL('image/jpeg', 0.72)); } catch (e) { return alert('ছবিটা অনেক বড়, ছোট একটা ছবি দিন।'); }
    applyGlassPhoto(); renderUiPanel();
  };
  im.onerror = () => { URL.revokeObjectURL(url); alert('ছবিটা খোলা গেল না।'); };
  im.src = url;
}
function resetGlassPhoto() { localStorage.removeItem(GLASS_BG_KEY); applyGlassPhoto(); renderUiPanel(); }
const UI_ACCENTS = ['', '#2F6B4F', '#1E6FD9', '#0F766E', '#7C3AED', '#C2410C', '#BE123C', '#B45309', '#334155'];
const UI_DEFAULTS = { theme: 'paper', accent: '', sound: true, volume: 60, login: 'liquid' };
let uiPrefs = { ...UI_DEFAULTS, ...(() => { try { return JSON.parse(localStorage.getItem('md_ui') || '{}'); } catch (_) { return {}; } })() };

// ---------- colours ----------
function hexMix(hex, other, t) {   // mix two #RRGGBB colours, t = share of "other"
  const a = hex.match(/\w\w/g).map(x => parseInt(x, 16)), b = other.match(/\w\w/g).map(x => parseInt(x, 16));
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function accentVars(hex) {
  if (!hex) return {};
  const dark = uiPrefs.theme === 'dark';
  return { '--accent': hex, '--accent-dark': hexMix(hex, '#000000', .18),
    '--accent-soft': dark ? hexMix(hex, '#0F172A', .78) : hexMix(hex, '#FFFFFF', .88), '--accent-soft-2': dark ? hexMix(hex, '#0F172A', .68) : hexMix(hex, '#FFFFFF', .8) };
}
function applyUiPrefs() {
  const root = document.documentElement;
  const theme = UI_THEMES.find(t => t.id === uiPrefs.theme) || UI_THEMES[0];
  root.setAttribute('data-theme', theme.id);
  root.setAttribute('data-login', uiPrefs.login === 'plain' ? 'plain' : 'liquid');
  applyGlassPhoto();
  ['--accent', '--accent-dark', '--accent-soft', '--accent-soft-2'].forEach(k => root.style.removeProperty(k));
  const vars = accentVars(uiPrefs.accent);
  Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', theme.meta);
  localStorage.setItem('md_ui', JSON.stringify({ ...uiPrefs, vars }));
  const btn = document.getElementById('btnSound');
  if (btn) { btn.textContent = uiPrefs.sound ? '🔊' : '🔇'; btn.title = uiPrefs.sound ? 'সাউন্ড চালু — বন্ধ করতে চাপুন' : 'সাউন্ড বন্ধ — চালু করতে চাপুন'; }
}
function setUiPref(k, v) { uiPrefs[k] = v; applyUiPrefs(); renderUiPanel(); }

// ---------- click sounds (made in the browser, no files) ----------
let uiAudio = null;
function audioCtx() {
  if (!uiAudio) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; uiAudio = new AC(); }
  if (uiAudio.state === 'suspended') uiAudio.resume();
  return uiAudio;
}
function tone(ctx, { f1, f2, dur, type = 'sine', gain, at = 0 }) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f1, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(ctx, { dur, freq, q = 1, gain, at = 0 }) {
  const t = ctx.currentTime + at, len = Math.ceil(ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = gain;
  src.connect(f).connect(g).connect(ctx.destination); src.start(t);
}
// tap: small button • press: main / save button • nav: menu page turn • toggle: switch / checkbox • open: menus and windows
function playUiSound(kind = 'tap', force) {
  if (!uiPrefs.sound && !force) return;
  const ctx = audioCtx(); if (!ctx) return;
  const v = Math.max(0, Math.min(100, Number(uiPrefs.volume) || 0)) / 100 * 0.5;
  if (!v) return;
  if (kind === 'press') { tone(ctx, { f1: 220, f2: 110, dur: 0.09, gain: v * .9 }); noise(ctx, { dur: 0.02, freq: 3200, q: .7, gain: v * .5 }); }
  else if (kind === 'nav') { noise(ctx, { dur: 0.12, freq: 1800, q: .6, gain: v * .55 }); tone(ctx, { f1: 660, f2: 520, dur: 0.06, gain: v * .25, at: .02 }); }
  else if (kind === 'toggle') { tone(ctx, { f1: 880, dur: 0.045, gain: v * .45 }); tone(ctx, { f1: 1320, dur: 0.05, gain: v * .4, at: .055 }); }
  else if (kind === 'open') { tone(ctx, { f1: 520, f2: 780, dur: 0.09, gain: v * .35 }); }
  else { tone(ctx, { f1: 1400, f2: 700, dur: 0.035, gain: v * .45 }); noise(ctx, { dur: 0.015, freq: 4000, q: .8, gain: v * .25 }); }
}
function soundKindFor(el) {
  if (el.matches('.side-item, [onclick^="switchTab"]')) return 'nav';
  if (el.matches('input[type=checkbox], input[type=radio], label')) return 'toggle';
  if (el.matches('[type=submit], .bg-\\[\\#1E6FD9\\], .bg-emerald-700, .bg-emerald-600')) return 'press';
  if (el.matches('[onclick*="open"], [onclick*="toggleHeaderMenu"], [onclick*="toggleSideNav(true)"]')) return 'open';
  return 'tap';
}
document.addEventListener('pointerdown', ev => {
  if (!uiPrefs.sound || ev.button > 0) return;
  const el = ev.target.closest('button, a, [onclick], select, input[type=checkbox], input[type=radio], label');
  if (!el || el.disabled || el.id === 'btnSound') return;
  playUiSound(soundKindFor(el));
}, true);
function toggleSound() {
  uiPrefs.sound = !uiPrefs.sound; applyUiPrefs(); renderUiPanel();
  if (uiPrefs.sound) playUiSound('toggle');
}

// ---------- settings window ----------
function openUiPanel() {
  const m = document.getElementById('uiPanel'); if (!m) return;
  renderUiPanel(); m.classList.remove('hidden');
  const menu = document.getElementById('headerMenu'); if (menu) menu.classList.add('hidden');
}
function closeUiPanel() { const m = document.getElementById('uiPanel'); if (m) m.classList.add('hidden'); }
function renderUiPanel() {
  const box = document.getElementById('uiPanelBody'); if (!box) return;
  const themeCard = t => `<button type="button" onclick="setUiPref('theme','${t.id}')" class="text-left rounded-xl border-2 p-2 ${uiPrefs.theme === t.id ? 'border-[#1E6FD9] ring-2 ring-[#1E6FD9]' : 'border-slate-200'}">
      <div class="flex h-10 rounded-lg overflow-hidden border border-black/10">
        <div style="background:${t.sw[0]};width:26%"></div><div style="background:${t.sw[1]};flex:1" class="flex items-center justify-center gap-1 p-1">
          <div style="background:${t.sw[2]}" class="h-6 flex-1 rounded shadow-sm"></div><div style="background:${t.sw[3]}" class="h-3 w-5 rounded-full"></div></div>
      </div>
      <div class="font-bold text-xs mt-1.5 text-[#0E2A47]">${uiPrefs.theme === t.id ? '✓ ' : ''}${t.name}</div><div class="text-[10px] text-slate-500">${t.note}</div></button>`;
  const sw = c => `<button type="button" onclick="setUiPref('accent','${c}')" title="${c || 'থিমের নিজস্ব রং'}" class="w-8 h-8 rounded-full border-2 ${uiPrefs.accent === c ? 'border-[#0E2A47] ring-2 ring-offset-1 ring-[#1E6FD9]' : 'border-white shadow'} flex items-center justify-center text-[10px] font-bold"
      style="background:${c || 'conic-gradient(#2F6B4F,#1E6FD9,#7C3AED,#C2410C,#2F6B4F)'}">${uiPrefs.accent === c ? '<span style="color:#fff;text-shadow:0 0 2px #000">✓</span>' : ''}</button>`;
  box.innerHTML = `
    <div class="text-xs font-bold text-slate-700 mb-1.5">থিম</div>
    <div class="grid grid-cols-2 gap-2">${UI_THEMES.map(themeCard).join('')}</div>
    ${uiPrefs.theme === 'glass' ? `<div class="text-xs font-bold text-slate-700 mt-4 mb-1.5">কাচের পেছনের ছবি</div>
    <div class="flex items-center gap-2">
      <label class="flex-1 text-center bg-white border border-slate-300 rounded-lg py-1.5 text-xs font-bold cursor-pointer">🖼️ নিজের ছবি বাছুন
        <input type="file" accept="image/*" class="sr-only" onchange="pickGlassPhoto(this)"></label>
      ${localStorage.getItem(GLASS_BG_KEY) ? '<button type="button" onclick="resetGlassPhoto()" class="flex-1 bg-white border border-slate-300 rounded-lg py-1.5 text-xs font-bold">ডিফল্ট দৃশ্য</button>' : ''}
    </div>
    <div class="text-[10px] text-slate-500 mt-1">ছবি না দিলে সূর্যাস্তের একটা দৃশ্য থাকে। ছবিটা শুধু এই ফোন/কম্পিউটারে থাকে।</div>` : ''}
    <div class="text-xs font-bold text-slate-700 mt-4 mb-1.5">লগইন স্ক্রিন</div>
    <div class="grid grid-cols-2 gap-2">
      ${[['liquid', 'লিকুইড অ্যানিমেশন', 'নড়াচড়া করা রঙিন আলো, কাচের কার্ড, লগইনে টিক চিহ্ন', 'radial-gradient(circle at 25% 30%,#22D3EE 0 22%,transparent 23%),radial-gradient(circle at 78% 72%,#D946EF 0 20%,transparent 21%),radial-gradient(circle at 70% 25%,#34D399 0 14%,transparent 15%),#070B1A'],
         ['plain', 'সাধারণ', 'থিমের রঙে সাদা কার্ড, কোনো অ্যানিমেশন নেই', '#0E2A47']].map(([id, name, note, bg]) => `
      <button type="button" onclick="setUiPref('login','${id}')" class="text-left rounded-xl border-2 p-2 ${uiPrefs.login === id ? 'border-[#1E6FD9] ring-2 ring-[#1E6FD9]' : 'border-slate-200'}">
        <div class="h-10 rounded-lg border border-black/10 flex items-center justify-center" style="background:${bg}"><div class="w-8 h-6 rounded ${id === 'liquid' ? 'bg-white/20 border border-white/40' : 'bg-white'}"></div></div>
        <div class="font-bold text-xs mt-1.5 text-[#0E2A47]">${uiPrefs.login === id ? '✓ ' : ''}${name}</div><div class="text-[10px] text-slate-500">${note}</div></button>`).join('')}
    </div>
    <div class="text-[10px] text-slate-500 mt-1">লগআউট করলে লগইন স্ক্রিনে দেখা যাবে।</div>
    <div class="text-xs font-bold text-slate-700 mt-4 mb-1.5">মূল রং (বোতাম ও হাইলাইট)</div>
    <div class="flex flex-wrap gap-2 items-center">${UI_ACCENTS.map(sw).join('')}
      <label class="w-8 h-8 rounded-full border-2 border-dashed border-slate-300 flex items-center justify-center cursor-pointer text-sm" title="নিজের রং বাছুন">🎨
        <input type="color" class="sr-only" value="${uiPrefs.accent || '#2F6B4F'}" onchange="setUiPref('accent', this.value.toUpperCase())"></label>
    </div>
    <div class="text-[10px] text-slate-500 mt-1">প্রথম গোল বোতামটা = থিমের নিজস্ব রং।</div>
    <div class="text-xs font-bold text-slate-700 mt-4 mb-1.5">ক্লিক সাউন্ড</div>
    <div class="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
      <button type="button" onclick="toggleSound()" class="px-3 py-1.5 rounded-lg text-xs font-bold ${uiPrefs.sound ? 'bg-[#1E6FD9] text-white' : 'bg-slate-200 text-slate-700'}">${uiPrefs.sound ? '🔊 চালু' : '🔇 বন্ধ'}</button>
      <input type="range" min="0" max="100" step="5" value="${uiPrefs.volume}" ${uiPrefs.sound ? '' : 'disabled'} oninput="uiPrefs.volume=Number(this.value);applyUiPrefs();this.nextElementSibling.textContent=this.value+'%'" onchange="playUiSound('press')" class="flex-1" />
      <span class="text-xs font-bold w-10 text-right">${uiPrefs.volume}%</span>
    </div>
    <div class="flex gap-2 mt-2">
      ${['tap', 'press', 'nav', 'toggle'].map((k, i) => `<button type="button" onclick="playUiSound('${k}', true)" class="flex-1 bg-white border border-slate-200 rounded-lg py-1.5 text-[11px] font-bold">▶ ${['ক্লিক', 'সেভ', 'মেনু', 'সুইচ'][i]}</button>`).join('')}
    </div>
    <div class="text-[10px] text-slate-500 mt-3">এই সেটিং শুধু এই ফোন/কম্পিউটারে থাকে — প্রত্যেকে নিজের মতো রাখতে পারবেন।</div>`;
}
(function initUiPanel() {
  const div = document.createElement('div');
  div.id = 'uiPanel'; div.className = 'hidden fixed inset-0 bg-black/60 z-[70] flex items-center justify-center p-4';
  div.innerHTML = `<div class="bg-white rounded-2xl w-full max-w-md p-5 max-h-[90vh] overflow-y-auto">
      <div class="flex items-center justify-between border-b pb-2 mb-3"><h3 class="font-bold text-base text-[#0E2A47]">🎨 থিম, রং ও সাউন্ড</h3>
        <button type="button" onclick="closeUiPanel()" class="text-slate-400 text-xl font-bold">&times;</button></div>
      <div id="uiPanelBody"></div></div>`;
  div.addEventListener('click', e => { if (e.target === div) closeUiPanel(); });
  document.body.appendChild(div);
  applyUiPrefs();
})();
