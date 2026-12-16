// SR monthly targets, Target vs Achievement image, sharing pictures
// Part of the portal page (index.html); the files load in order and share one set of names.

// ---------- Target vs Achievement image (for the SR WhatsApp group) ----------
// Monthly FeaturePhone targets per SR, by month ('2026-12': { HABIB: 1395, ... }); admin sets them
let fpTargets = { '2026-12': { HABIB: 1395, MILON: 1710, RANA: 3140, RUHUL: 1200 } };

// One target per SR everywhere: the SR's monthly target set by Admin; a month with none falls back to the SR's shop targets
function srMonthTarget(sr, month = todayBD().slice(0, 7)) {
  const t = Number((fpTargets[month] || {})[sr]);
  return t > 0 ? t : retailers.filter(r => r.dsr === sr).reduce((s, r) => s + r.target, 0);
}
function srMonthSold(sr, month = todayBD().slice(0, 7)) {
  return entries.filter(e => e.dsr === sr && e.status === 'Approved' && e.date.slice(0, 7) === month).reduce((s, e) => s + e.qty, 0);
}
const monthLabelBn = (month = todayBD().slice(0, 7)) => new Date(month + '-01T00:00:00').toLocaleDateString('bn-BD', { month: 'long' });

function fpMonthData(selDate) {
  const month = selDate.slice(0, 7);
  const tg = fpTargets[month] || {};
  const rows = FP_SRS.map(sr => {
    const list = entries.filter(e => e.dsr === sr && e.status === 'Approved' && e.date.slice(0, 7) === month && e.date <= selDate);
    const ach = list.reduce((s, e) => s + e.qty, 0);
    const today = list.filter(e => e.date === selDate).reduce((s, e) => s + e.qty, 0);
    const target = Number(tg[sr]) || 0;
    return { sr, target, today, ach, rem: Math.max(target - ach, 0), pct: target ? ach / target * 100 : 0 };
  });
  const sum = k => rows.reduce((s, r) => s + r[k], 0);
  const total = { sr: 'Total', target: sum('target'), today: sum('today'), ach: sum('ach'), rem: sum('rem') };
  total.pct = total.target ? total.ach / total.target * 100 : 0;
  const [y, m, d] = selDate.split('-').map(Number);
  const daysLeft = new Date(y, m, 0).getDate() - d; // calendar days after the selected date
  // selling days left: Fridays are off (no sale is ever entered on a Friday)
  let sellLeft = 0; for (let k = d + 1; k <= d + daysLeft; k++) if (new Date(y, m - 1, k).getDay() !== 5) sellLeft++;
  const need = r => sellLeft > 0 ? Math.ceil(r.rem / sellLeft) : r.rem;
  rows.forEach(r => { r.need = need(r); }); total.need = need(total);
  return { month, rows, total, daysLeft, sellLeft, label: new Date(y, m - 1, 1).toLocaleString('en-US', { month: 'long' }) + "'" + String(y).slice(2) };
}

function drawClosingImage(selDate) {
  const D = fpMonthData(selDate);
  const W = 1420, headH = 210, colH = 120, rowH = 62, totH = 76, footH = 120;
  const H = headH + colH + rowH * D.rows.length + totH + footH;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const F = (size, w = 'bold') => `${w} ${size}px "Segoe UI", Roboto, "Noto Sans Bengali", "Noto Sans", Arial, sans-serif`;
  const cols = [
    { k: 'sr', t: ['DSR', 'NAME'], w: 220, bg: '#232B38' },
    { k: 'target', t: ['TARGET', 'QTY'], w: 200, bg: '#1F4E79' },
    { k: 'today', t: ['TODAY', 'SALE'], w: 170, bg: '#232B38' },
    { k: 'ach', t: ['ACHIEVEMENT'], w: 240, bg: '#1F4E79' },
    { k: 'rem', t: ['REMAINING', 'TARGET'], w: 240, bg: '#232B38' },
    { k: 'pct', t: ['ACH %'], w: 170, bg: '#1F4E79' },
    { k: 'need', t: ['NEED', 'PER DAY'], w: 180, bg: '#C2410C' }
  ];
  const cell = (x, y, w, h, bg, text, font, color = '#000') => {
    g.fillStyle = bg; g.fillRect(x, y, w, h);
    g.strokeStyle = '#555'; g.lineWidth = 2; g.strokeRect(x, y, w, h);
    const lines = Array.isArray(text) ? text : [String(text)];
    g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
    // Shrink the font until the widest line fits inside the cell
    let size = parseInt(font.match(/(\d+)px/)[1]);
    const fontAt = sz => font.replace(/\d+px/, sz + 'px');
    g.font = fontAt(size);
    while (size > 14 && Math.max(...lines.map(l => g.measureText(l).width)) > w - 20) g.font = fontAt(--size);
    const lh = size * 1.15;
    lines.forEach((ln, i) => g.fillText(ln, x + w / 2, y + h / 2 + (i - (lines.length - 1) / 2) * lh));
  };
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  // Title
  g.fillStyle = '#FF0000'; g.fillRect(0, 0, W, headH);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = F(60); g.fillText('FeaturePhone Target vs Achievement', W / 2 + 90, 70);
  g.font = F(56); g.fillText(D.label, W / 2 + 90, 145);
  g.font = F(26, '600'); g.fillText(`As of ${selDate}`, W / 2 + 90, 190);
  if (brandMark.complete && brandMark.naturalWidth) {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(105, headH / 2, 80, 0, Math.PI * 2); g.fill();
    const sc = Math.min(120 / brandMark.naturalWidth, 120 / brandMark.naturalHeight);
    const bw = brandMark.naturalWidth * sc, bh = brandMark.naturalHeight * sc;
    g.drawImage(brandMark, 105 - bw / 2, headH / 2 - bh / 2, bw, bh);
  }
  // Column heads
  let x = 0;
  cols.forEach(cl => { cell(x, headH, cl.w, colH, cl.bg, cl.t, F(42), '#fff'); x += cl.w; });
  // SR rows
  const fmt = (r, k) => k === 'sr' ? r.sr.charAt(0) + r.sr.slice(1).toLowerCase() : k === 'pct' ? r.pct.toFixed(1) + '%' : r[k].toLocaleString();
  D.rows.forEach((r, i) => {
    let cx = 0; const y = headH + colH + i * rowH;
    cols.forEach(cl => {
      const color = cl.k === 'need' ? (r.need ? '#C2410C' : '#047857') : cl.k === 'pct' ? (r.pct >= 100 ? '#047857' : r.pct >= 60 ? '#B45309' : '#BE123C') : cl.k === 'today' && r.today ? '#047857' : '#000';
      cell(cx, y, cl.w, rowH, i % 2 ? '#fff' : '#E7E7E7', fmt(r, cl.k), F(40), color); cx += cl.w;
    });
  });
  // Total row
  const totBg = { sr: '#0B1F5C', target: '#0B1F5C', today: '#047857', ach: '#0070C0', rem: '#7030A0', pct: '#0B1F5C', need: '#C2410C' };
  let tx = 0; const ty = headH + colH + rowH * D.rows.length;
  cols.forEach(cl => { cell(tx, ty, cl.w, totH, totBg[cl.k], fmt(D.total, cl.k), F(cl.k === 'sr' ? 54 : 48), '#fff'); tx += cl.w; });
  // Footer: how much is needed per day to finish the month
  const fy = ty + totH;
  g.fillStyle = '#F1F5F9'; g.fillRect(0, fy, W, footH);
  g.fillStyle = '#0E2A47'; g.textAlign = 'center'; g.font = F(34);
  const perDay = D.total.need;
  g.fillText(D.sellLeft > 0 ? `Selling days left: ${D.sellLeft} (Fri off)  •  Need per day: ${perDay.toLocaleString()} pcs` : `Month end  •  Remaining: ${D.total.rem.toLocaleString()} pcs`, W / 2, fy + 42);
  g.font = F(26, '600'); g.fillStyle = '#475569';
  g.fillText('Mohammadia Digital — Symphony Distributor', W / 2, fy + 88);
  return c;
}

let closingImgCanvas = null;
const brandMark = new Image();
brandMark.onload = () => { if (!document.getElementById('closingModal').classList.contains('hidden')) renderClosingImage(); };
brandMark.src = '/logo-mark.png';
function renderClosingImage() {
  const selDate = document.getElementById('closingDate').value || todayBD();
  closingImgCanvas = drawClosingImage(selDate);
  document.getElementById('closingImgPreview').src = closingImgCanvas.toDataURL('image/png');
  document.getElementById('btnFpTargets').classList.toggle('hidden', !isAdminUser());
}
function closingImgName() { return `Target-vs-Achievement-${document.getElementById('closingDate').value || todayBD()}.png`; }

async function shareClosingImage() {
  if (!closingImgCanvas) renderClosingImage();
  await shareCanvasImage(closingImgCanvas, closingImgName(), 'Target vs Achievement');
}
// Shares a picture: Android app → share sheet, phone browser → Web Share, computer → download
async function shareCanvasImage(canvas, name, title) {
  const dataUrl = canvas.toDataURL('image/png');
  const cap = window.Capacitor;
  // Inside the Android app: save to the app cache, then open Android's share sheet (pick WhatsApp → group)
  if (cap && cap.isNativePlatform && cap.isNativePlatform()) {
    const fs = cap.Plugins && cap.Plugins.Filesystem, sh = cap.Plugins && cap.Plugins.Share;
    if (!fs || !sh) return alert('ছবি শেয়ার করতে অ্যাপের নতুন সংস্করণ (APK) ইনস্টল করুন। ততক্ষণ ব্রাউজার থেকে সাইট খুলে শেয়ার করুন।');
    try {
      const w = await fs.writeFile({ path: name, data: dataUrl.split(',')[1], directory: 'CACHE' });
      await sh.share({ title, files: [w.uri], dialogTitle: 'WhatsApp গ্রুপে পাঠান' });
    } catch (e) { if (!/cancel/i.test(String(e && e.message))) alert('শেয়ার হয়নি: ' + (e && e.message || e)); }
    return;
  }
  // Phone browsers: share the image file straight to WhatsApp
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); } catch (e) { if (e.name !== 'AbortError') alert('শেয়ার হয়নি: ' + e.message); }
    return;
  }
  // Computers: download the image, then attach it in WhatsApp (Web/Desktop)
  const a = document.createElement('a'); a.href = dataUrl; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  alert('ছবিটি ডাউনলোড হয়েছে। WhatsApp-এ গ্রুপ খুলে 📎 দিয়ে ছবিটি পাঠান।');
}
function downloadClosingImage() {
  if (!closingImgCanvas) renderClosingImage();
  const a = document.createElement('a');
  a.href = closingImgCanvas.toDataURL('image/png'); a.download = closingImgName();
  document.body.appendChild(a); a.click(); a.remove();
}

const nextMonthOf = (m) => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`; };
const monthNameBn = (m) => new Date(m + '-01T00:00:00').toLocaleDateString('bn-BD', { month: 'long', year: 'numeric' });

// Opens the monthly SR target form; with no month it picks this month if unset, else next month
function editFpTargets(forMonth) {
  if (!isAdminUser()) return;
  const cur = todayBD().slice(0, 7);
  document.getElementById('fpMonth').value = forMonth || (fpTargets[cur] ? nextMonthOf(cur) : cur);
  fillFpTargetForm();
  document.getElementById('fpTargetModal').classList.remove('hidden');
}
function fillFpTargetForm() {
  const m = document.getElementById('fpMonth').value; if (!m) return;
  const set = fpTargets[m];
  const prevKey = Object.keys(fpTargets).filter(k => k < m).sort().pop();
  const base = set || (prevKey ? fpTargets[prevKey] : {});
  const note = document.getElementById('fpMonthNote');
  note.innerHTML = set ? `<span class="text-emerald-700 font-bold">✓ ${monthNameBn(m)}-এর টার্গেট সেট আছে — বদলে সেভ করতে পারেন</span>`
    : `<span class="text-amber-700 font-bold">${monthNameBn(m)}-এর টার্গেট এখনো সেট হয়নি</span>${prevKey ? ` — ${monthNameBn(prevKey)}-এর সংখ্যা বসানো আছে, দরকারমতো বদলান` : ''}`;
  document.getElementById('fpRows').innerHTML = FP_SRS.map(sr => {
    const shop = retailers.filter(r => r.dsr === sr).reduce((a, r) => a + r.target, 0);
    return `<div class="grid grid-cols-[1fr_8rem] items-center gap-2">
      <div><div class="font-bold text-sm text-[#0E2A47]">${sr}</div><div class="text-[10px] text-slate-500">দোকানের টার্গেট যোগফল: ${shop.toLocaleString()}</div></div>
      <input type="number" min="0" inputmode="numeric" required id="fpIn-${sr}" value="${base[sr] ?? ''}" oninput="fpSumUpdate()" class="border border-slate-300 rounded-lg px-2.5 py-2 font-extrabold text-right text-[#0E2A47]" />
    </div>`; }).join('');
  fpSumUpdate();
  document.getElementById('fpSavedList').innerHTML = Object.keys(fpTargets).length
    ? '<div class="font-bold text-[#0E2A47]">সেট করা মাসগুলো:</div>' + Object.keys(fpTargets).sort().reverse().map(k => `<div>• ${monthNameBn(k)}: ${FP_SRS.map(sr => `${sr} ${Number(fpTargets[k][sr]) || 0}`).join(', ')}</div>`).join('') : '';
}
function fpSumUpdate() {
  const t = FP_SRS.reduce((a, sr) => a + (Number(document.getElementById('fpIn-' + sr).value) || 0), 0);
  document.getElementById('fpTotal').textContent = `${t.toLocaleString()} পিস`;
}
async function saveFpTargetForm(ev) {
  ev.preventDefault();
  if (!isAdminUser()) return;
  const m = document.getElementById('fpMonth').value;
  const next = {}; FP_SRS.forEach(sr => { next[sr] = Number(document.getElementById('fpIn-' + sr).value) || 0; });
  const all = { ...fpTargets, [m]: next };
  if (!(await saveSharedSetting('fp_targets', all))) return;
  fpTargets = all;
  document.getElementById('fpTargetModal').classList.add('hidden');
  renderClosingImage(); refreshAllUI(); renderHome();
  alert(`✅ ${monthNameBn(m)}-এর টার্গেট সেভ হয়েছে।`);
}

function copyClosingText() {
  const txt = document.getElementById('closingTextArea').value;
  if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => alert('কপি হয়েছে!'));
}
function shareClosingWhatsApp() { window.open(`https://wa.me/?text=${encodeURIComponent(document.getElementById('closingTextArea').value)}`, '_blank'); }
