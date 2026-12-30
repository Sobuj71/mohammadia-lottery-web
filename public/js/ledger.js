// Retailer ledger page, payment methods, today's summary, one shop's ledger (print / WhatsApp)
// Part of the portal page (index.html); the files load in order and share one set of names.

// ---------- Retailer ledger page: cards, due-age groups, filter, sort, print, Excel, share ----------
const AGE_BUCKETS = [
  { k: 'all', label: 'সব দোকান', test: () => true, cls: 'slate' },
  { k: 'a7', label: '০–৭ দিন', test: x => x.due > 0 && x.dueAge <= 7, cls: 'emerald' },
  { k: 'a15', label: '৮–১৫ দিন', test: x => x.due > 0 && x.dueAge >= 8 && x.dueAge <= 15, cls: 'amber' },
  { k: 'a30', label: '১৬–৩০ দিন', test: x => x.due > 0 && x.dueAge >= 16 && x.dueAge <= 30, cls: 'orange' },
  { k: 'a31', label: '৩০+ দিন', test: x => x.due > 0 && x.dueAge > 30, cls: 'rose' }
];
let ledgerAge = 'all';
let ledgerLimit = 60;
const ageColor = d => d > 30 ? 'bg-rose-600 text-white' : d > 15 ? 'bg-orange-500 text-white' : d > 7 ? 'bg-amber-400 text-[#0E2A47]' : 'bg-emerald-100 text-emerald-800';
const pctOf = x => x.target ? x.soldQty / x.target * 100 : 0;
const slabShort = x => x.oil ? x.slab.split(' (')[0] : '';

// Shops after search, SR and checkbox filters (before the age chip), then each shop's stats
function ledgerBaseRows() {
  const q = (document.getElementById('ledgerSearch').value || '').toLowerCase().trim();
  const sr = document.getElementById('ledgerSr').value;
  const onlyDue = document.getElementById('chkOnlyDue').checked;
  const zeroSale = document.getElementById('chkZeroSale').checked;
  return getScopedRetailers().map(r => getRetailerStats(r.lookupKey)).filter(x => {
    if (sr && x.dsr !== sr) return false;
    if (onlyDue && x.due <= 0) return false;
    if (zeroSale && x.soldQty > 0) return false;
    if (q && ![x.lookupKey, x.market, x.owner, x.bkash].some(v => String(v || '').toLowerCase().includes(q))) return false;
    return true;
  });
}
function ledgerRows() {
  const b = AGE_BUCKETS.find(b => b.k === ledgerAge) || AGE_BUCKETS[0];
  const rows = ledgerBaseRows().filter(b.test);
  const sort = document.getElementById('ledgerSort').value;
  const cmp = {
    due: (a, b) => b.due - a.due || b.dueAge - a.dueAge,
    age: (a, b) => b.dueAge - a.dueAge || b.due - a.due,
    sold: (a, b) => b.soldQty - a.soldQty,
    pctHigh: (a, b) => pctOf(b) - pctOf(a),
    pctLow: (a, b) => pctOf(a) - pctOf(b),
    name: (a, b) => a.name.localeCompare(b.name),
    sr: (a, b) => a.dsr.localeCompare(b.dsr) || b.due - a.due
  }[sort] || (() => 0);
  return rows.sort(cmp);
}
function setLedgerAge(k) { ledgerAge = k; ledgerLimit = 60; renderLedger(); }

function renderLedger() {
  const admin = isAdminUser();
  // SR choices (an SR only sees their own shops)
  const srSel = document.getElementById('ledgerSr');
  const srs = [...new Set(getScopedRetailers().map(r => r.dsr))].sort();
  const keep = srSel.value;
  srSel.innerHTML = (admin ? '<option value="">সব SR</option>' : '') + srs.map(s => `<option value="${esc(s)}">SR: ${esc(s)}</option>`).join('');
  srSel.value = srs.includes(keep) ? keep : (admin ? '' : srs[0] || '');
  srSel.classList.toggle('hidden', !admin);

  const base = ledgerBaseRows();
  const rows = ledgerRows();
  const sum = (l, k) => l.reduce((s, x) => s + x[k], 0);
  const withDue = base.filter(x => x.due > 0);
  const card = (label, val, sub, cls) => `<div class="bg-white border border-slate-200 rounded-xl p-2.5 shadow-sm"><div class="text-[11px] text-slate-500 font-semibold">${label}</div><div class="text-base font-extrabold ${cls}">${val}</div><div class="text-[10px] text-slate-400">${sub}</div></div>`;
  document.getElementById('ledgerCards').innerHTML =
    card('দোকান', base.length.toLocaleString(), 'ফিল্টার অনুযায়ী', 'text-[#0E2A47]') +
    card('মোট বিক্রি', `${sum(base, 'soldQty').toLocaleString()} Pcs`, `টার্গেট ${sum(base, 'target').toLocaleString()} Pcs`, 'text-emerald-700') +
    card('মোট বাকি', `৳${sum(withDue, 'due').toLocaleString()}`, `${withDue.length} টি দোকানে`, 'text-rose-600') +
    card('সবচেয়ে পুরোনো বাকি', withDue.length ? `${Math.max(...withDue.map(x => x.dueAge))} দিন` : '-', withDue.length ? 'বাকির বয়স' : 'কোনো বাকি নেই', 'text-orange-600') +
    card('০ বিক্রির দোকান', base.filter(x => x.soldQty === 0).length.toLocaleString(), 'এখনো কিছু নেয়নি', 'text-amber-600');

  const chipCls = { slate: 'border-slate-300', emerald: 'border-emerald-300', amber: 'border-amber-300', orange: 'border-orange-300', rose: 'border-rose-300' };
  document.getElementById('ledgerAgeChips').innerHTML = AGE_BUCKETS.map(b => {
    const l = base.filter(b.test); const on = ledgerAge === b.k;
    return `<button type="button" onclick="setLedgerAge('${b.k}')" class="text-left border-2 ${on ? 'border-[#0E2A47] bg-[#0E2A47] text-white' : chipCls[b.cls] + ' bg-white'} rounded-xl px-2.5 py-1.5">
      <div class="text-[11px] font-bold">${b.label}</div>
      <div class="text-sm font-extrabold">${l.length} <span class="text-[10px] font-semibold">দোকান</span></div>
      <div class="text-[10px] ${on ? 'text-slate-200' : 'text-rose-600'} font-semibold">${b.k === 'all' ? `বাকি ৳${sum(l.filter(x => x.due > 0), 'due').toLocaleString()}` : `৳${sum(l, 'due').toLocaleString()}`}</div></button>`;
  }).join('');

  const shown = rows.slice(0, ledgerLimit);
  document.getElementById('ledgerCount').textContent = `${rows.length} টি দোকান${rows.length > shown.length ? ` (প্রথম ${shown.length} টি দেখানো হচ্ছে)` : ''} • এই তালিকায় বাকি ৳${sum(rows.filter(x => x.due > 0), 'due').toLocaleString()}`;
  document.getElementById('ledgerMoreBtn').classList.toggle('hidden', rows.length <= shown.length);

  const photo = (x, size) => x.photoUrl
    ? `<img src="${esc(x.photoUrl)}" alt="" loading="lazy" onclick="event.stopPropagation(); openPhotoViewer('${jq(x.lookupKey)}')" class="${size} rounded-lg object-cover border border-slate-200 cursor-zoom-in shrink-0" />`
    : `<div class="${size} rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">🏪</div>`;
  const bar = x => { const p = pctOf(x); return `<div class="flex items-center gap-1.5"><div class="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden"><div class="h-full ${p >= 100 ? 'bg-emerald-500' : p >= 50 ? 'bg-amber-500' : 'bg-rose-400'}" style="width:${Math.min(p, 100)}%"></div></div><span class="font-bold text-[10px] w-9 text-right">${p.toFixed(0)}%</span></div>`; };
  const ageBadge = x => x.due > 0 ? `<span class="inline-block whitespace-nowrap px-1.5 py-0.5 rounded font-bold text-[10px] ${ageColor(x.dueAge)}">${x.dueAge} দিন</span>` : '-';
  const actions = x => `
    <button onclick="openLedgerModal('${jq(x.lookupKey)}')" class="row-btn">📒 লেজার</button>
    ${admin ? `<button onclick="quickCollectDue('${jq(x.lookupKey)}', ${x.due})" class="row-btn">+ Entry</button>` : ''}
    <button onclick="sendRetailerWA('${jq(x.lookupKey)}')" class="row-btn">WA</button>
    ${admin ? `<button onclick="openRetailerModal('${jq(x.lookupKey)}')" class="row-btn">Edit</button>` : ''}`;

  document.getElementById('ledgerTableBody').innerHTML = shown.map(x => `
    <tr class="border-b hover:bg-slate-50">
      <td class="p-2 font-bold">${esc(x.dsr)}</td>
      <td class="p-2"><div class="flex items-center gap-2">${photo(x, 'w-9 h-9')}<div><button type="button" onclick="openLedgerModal('${jq(x.lookupKey)}')" class="text-left font-bold text-[#0E2A47] hover:underline">${esc(x.name)}</button><div class="text-[10px] text-slate-500">${esc(x.owner || '')}</div></div></div></td>
      <td class="p-2 text-slate-600">${esc(x.market)} • ${esc(x.bkash || '-')}</td>
      <td class="p-2 text-right font-bold text-[#0E2A47]">${x.target}</td>
      <td class="p-2 text-right font-bold ${x.soldQty === 0 ? 'text-amber-600' : 'text-emerald-700'}">${x.soldQty}</td>
      <td class="p-2">${bar(x)}${slabShort(x) ? `<div class="text-[10px] text-emerald-700 font-bold">🎁 ${slabShort(x)}</div>` : ''}</td>
      <td class="p-2 text-right font-extrabold ${x.due > 0 ? 'text-rose-600' : 'text-slate-500'}">৳${x.due.toLocaleString()}</td>
      <td class="p-2 text-center">${ageBadge(x)}</td>
      <td class="p-2 text-center space-x-1 whitespace-nowrap">${actions(x)}</td>
    </tr>`).join('') || '<tr><td colspan="9" class="p-4 text-center text-slate-400">কোনো দোকান পাওয়া যায়নি</td></tr>';

  document.getElementById('ledgerCardList').innerHTML = shown.map(x => `
    <div class="border ${x.due > 0 && x.dueAge > 30 ? 'border-rose-300' : 'border-slate-200'} rounded-xl p-3 space-y-2 bg-white shadow-sm">
      <div class="flex gap-3">
        ${photo(x, 'w-14 h-14')}
        <div class="min-w-0 flex-1">
          <button type="button" onclick="openLedgerModal('${jq(x.lookupKey)}')" class="text-left font-extrabold text-sm text-[#0E2A47] leading-tight">${esc(x.name)}</button>
          <div class="text-[11px] text-slate-500">${esc(x.market)} • SR ${esc(x.dsr)}${x.owner ? ' • ' + esc(x.owner) : ''}</div>
          <div class="text-[11px] text-slate-500">📞 ${esc(x.bkash || '-')}</div>
        </div>
        <div class="text-right shrink-0">
          <div class="text-[10px] text-slate-500 font-semibold">বাকি</div>
          <div class="font-extrabold text-sm ${x.due > 0 ? 'text-rose-600' : 'text-slate-500'}">৳${x.due.toLocaleString()}</div>
          ${x.due > 0 ? ageBadge(x) : ''}
        </div>
      </div>
      <div class="text-[11px]"><div class="flex justify-between font-semibold text-slate-600 mb-0.5"><span>বিক্রি ${x.soldQty} / টার্গেট ${x.target} Pcs</span>${slabShort(x) ? `<span class="text-emerald-700 font-bold">🎁 ${slabShort(x)}</span>` : ''}</div>${bar(x)}</div>
      <div class="flex flex-wrap gap-1.5 text-[11px]">${actions(x)}</div>
    </div>`).join('') || '<div class="p-4 text-center text-xs text-slate-400 border border-dashed rounded-xl">কোনো দোকান পাওয়া যায়নি</div>';
}

// Shop photo, large
function openPhotoViewer(lookupKey) {
  const r = retailers.find(x => x.lookupKey === lookupKey);
  if (!r || !r.photoUrl) return;
  document.getElementById('photoViewerImg').src = r.photoUrl;
  document.getElementById('photoViewerCap').textContent = `${r.name} • ${r.market || ''} • SR ${r.dsr}`;
  document.getElementById('photoViewer').classList.remove('hidden');
}
function closePhotoViewer() { document.getElementById('photoViewer').classList.add('hidden'); }

function ledgerFilterLabel() {
  const b = AGE_BUCKETS.find(b => b.k === ledgerAge);
  const sr = document.getElementById('ledgerSr').value;
  return [sr ? `SR: ${sr}` : 'সব SR', ledgerAge !== 'all' ? `বাকির বয়স ${b.label}` : '', document.getElementById('chkOnlyDue').checked ? 'শুধু বাকি' : '', document.getElementById('chkZeroSale').checked ? '০ বিক্রি' : ''].filter(Boolean).join(' • ');
}

function printLedgerList() {
  const rows = ledgerRows();
  const tot = k => rows.reduce((s, x) => s + x[k], 0);
  const w = window.open('', '_blank');
  if (!w) return alert('প্রিন্ট উইন্ডো খোলা যায়নি। ব্রাউজারে Pop-up চালু করুন।');
  const tr = rows.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.dsr)}</td><td><b>${esc(x.name)}</b></td><td>${esc(x.market)}</td><td>${esc(x.bkash || '')}</td><td class="r">${x.target}</td><td class="r">${x.soldQty}</td><td class="r">${pctOf(x).toFixed(0)}%</td><td class="r"><b>${x.due ? '৳' + x.due.toLocaleString() : '-'}</b></td><td class="r">${x.due > 0 ? x.dueAge + ' দিন' : '-'}</td></tr>`).join('');
  w.document.write(`<!DOCTYPE html><html lang="bn"><head><meta charset="UTF-8"><title>Retailer list ${todayBD()}</title>
    <style>body{font-family:'Hind Siliguri',Arial,sans-serif;font-size:11px;color:#0f172a;margin:20px}h1{font-size:17px;margin:4px 0}table{width:100%;border-collapse:collapse;margin-top:10px}
    th,td{border:1px solid #cbd5e1;padding:4px 5px;text-align:left}th{background:#0E2A47;color:#fff}.r{text-align:right}.tot td{font-weight:bold;background:#f1f5f9}</style></head><body>
    <img src="${location.origin}/logo.png" alt="Mohammadia Digital" style="height:50px"><h1>রিটেইলার তালিকা — টার্গেট, বিক্রি ও বাকি</h1>
    <div>${esc(ledgerFilterLabel())} • প্রিন্টের তারিখ: ${todayBD()} • ${rows.length} টি দোকান</div>
    <table><thead><tr><th>#</th><th>SR</th><th>দোকান</th><th>বাজার</th><th>মোবাইল</th><th class="r">টার্গেট</th><th class="r">বিক্রি</th><th class="r">%</th><th class="r">বাকি</th><th class="r">বয়স</th></tr></thead>
    <tbody>${tr}<tr class="tot"><td colspan="5">মোট</td><td class="r">${tot('target')}</td><td class="r">${tot('soldQty')}</td><td></td><td class="r">৳${rows.filter(x => x.due > 0).reduce((s, x) => s + x.due, 0).toLocaleString()}</td><td></td></tr></tbody></table>
    <script>window.onload=function(){setTimeout(function(){window.print();},300);}<\/script></body></html>`);
  w.document.close();
}

function exportLedgerCSV() {
  const rows = ledgerRows();
  const head = ['SR', 'Retailer', 'Retailer ID', 'Market', 'Owner', 'Mobile', 'Target', 'Sold', 'Target %', 'Slab', 'Total Bill', 'Total Paid', 'Discount', 'Due', 'Due Age (days)'];
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [head.map(q).join(','), ...rows.map(x => [x.dsr, x.name, x.retailerId || x.id || '', x.market, x.owner, x.bkash, x.target, x.soldQty, pctOf(x).toFixed(1), slabShort(x), x.saleAmt, x.cashPaid, x.discount || 0, x.due, x.due > 0 ? x.dueAge : 0].map(q).join(','))];
  // BOM so Excel shows Bengali correctly
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `Retailer-Ledger-${todayBD()}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Shops that owe money in the current list, grouped by SR
function dueGroups() {
  const rows = ledgerRows().filter(x => x.due > 0).sort((a, b) => b.due - a.due);
  const by = {};
  rows.forEach(x => (by[x.dsr] = by[x.dsr] || []).push(x));
  return { rows, by };
}
function shareDueListText() {
  const { rows, by } = dueGroups();
  if (!rows.length) return alert('এই তালিকায় কোনো বাকি নেই।');
  const lines = [`*মোহাম্মাদীয়া ডিজিটাল — বাকির তালিকা*`, `তারিখ: ${todayBD()} • ${ledgerFilterLabel()}`, ''];
  Object.keys(by).sort().forEach(sr => {
    const l = by[sr];
    lines.push(`*SR: ${sr}* — ${l.length} দোকান • ৳${l.reduce((s, x) => s + x.due, 0).toLocaleString()}`);
    l.forEach((x, i) => lines.push(`${i + 1}. ${x.name} (${x.market}) — ৳${x.due.toLocaleString()} • ${x.dueAge} দিন`));
    lines.push('');
  });
  lines.push(`*মোট বাকি: ৳${rows.reduce((s, x) => s + x.due, 0).toLocaleString()}* (${rows.length} দোকান)`);
  openWhatsApp('', lines.join('\n'));
}

function drawDueListImage() {
  const { rows } = dueGroups();
  const W = 1240, headH = 170, colH = 64, rowH = 52, footH = 90;
  const H = headH + colH + rowH * rows.length + footH;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const F = (size, w = 'bold') => `${w} ${size}px "Hind Siliguri", "Noto Sans Bengali", "Segoe UI", Roboto, Arial, sans-serif`;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#B91C1C'; g.fillRect(0, 0, W, headH);
  if (brandMark.complete && brandMark.naturalWidth) {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(90, headH / 2, 62, 0, Math.PI * 2); g.fill();
    const sc = Math.min(92 / brandMark.naturalWidth, 92 / brandMark.naturalHeight);
    g.drawImage(brandMark, 90 - brandMark.naturalWidth * sc / 2, headH / 2 - brandMark.naturalHeight * sc / 2, brandMark.naturalWidth * sc, brandMark.naturalHeight * sc);
  }
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = F(52); g.fillText('Retailer Due List', W / 2 + 70, 62);
  g.font = F(28, '600'); g.fillText(`${todayBD()} • ${ledgerFilterLabel()}`, W / 2 + 70, 122);
  const cols = [{ t: '#', w: 70 }, { t: 'SR', w: 150 }, { t: 'Retailer', w: 420 }, { t: 'Market', w: 250 }, { t: 'Due (৳)', w: 200 }, { t: 'Age', w: 150 }];
  let x = 0; cols.forEach(cl => { g.fillStyle = '#0E2A47'; g.fillRect(x, headH, cl.w, colH); g.fillStyle = '#fff'; g.font = F(28); g.fillText(cl.t, x + cl.w / 2, headH + colH / 2); x += cl.w; });
  const fit = (txt, w, size) => { let s = size; g.font = F(s, '600'); while (s > 14 && g.measureText(txt).width > w - 16) g.font = F(--s, '600'); return txt; };
  rows.forEach((r, i) => {
    const y = headH + colH + i * rowH; let cx = 0;
    g.fillStyle = i % 2 ? '#fff' : '#F1F5F9'; g.fillRect(0, y, W, rowH);
    const vals = [i + 1, r.dsr, r.name, r.market, r.due.toLocaleString(), `${r.dueAge} দিন`];
    vals.forEach((v, j) => {
      const cl = cols[j]; fit(String(v), cl.w, 26);
      g.fillStyle = j === 4 ? '#BE123C' : j === 5 ? (r.dueAge > 30 ? '#BE123C' : r.dueAge > 15 ? '#C2410C' : r.dueAge > 7 ? '#B45309' : '#047857') : '#0F172A';
      if (j === 4 || j === 5) g.font = g.font.replace('600', 'bold');
      g.textAlign = j === 2 || j === 3 ? 'left' : 'center';
      g.fillText(String(v), j === 2 || j === 3 ? cx + 10 : cx + cl.w / 2, y + rowH / 2); cx += cl.w;
    });
    g.strokeStyle = '#E2E8F0'; g.beginPath(); g.moveTo(0, y + rowH); g.lineTo(W, y + rowH); g.stroke();
  });
  const fy = headH + colH + rowH * rows.length;
  g.fillStyle = '#7F1D1D'; g.fillRect(0, fy, W, footH);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = F(36);
  g.fillText(`মোট বাকি: ৳${rows.reduce((s, x) => s + x.due, 0).toLocaleString()} • ${rows.length} দোকান`, W / 2, fy + footH / 2);
  return c;
}
async function shareDueListImage() {
  if (!dueGroups().rows.length) return alert('এই তালিকায় কোনো বাকি নেই।');
  await shareCanvasImage(drawDueListImage(), `Due-List-${todayBD()}.png`, 'Retailer Due List');
}


// ---------- Payment methods ----------
const PAY_ICON = { Cash: '💵', bKash: '📱', Nagad: '📱', Bank: '🏦' };
const payLabel = (m) => `${PAY_ICON[m || 'Cash'] || '💵'} ${m || 'Cash'}`;
function methodTotals(list) {
  const t = { Cash: 0, bKash: 0, Nagad: 0, Bank: 0 };
  list.forEach(e => { if (e.cashPaid) t[e.payMethod in t ? e.payMethod : 'Cash'] += e.cashPaid; });
  return t;
}
const methodSplitText = (list) => Object.entries(methodTotals(list)).filter(([, v]) => v).map(([k, v]) => `${k} ৳${v.toLocaleString()}`).join(' • ');

// ---------- Today's summary under the entry form ----------
function renderTodaySummary() {
  const box = document.getElementById('todaySummaryBox');
  if (!box) return;
  const today = todayBD();
  const list = getScopedEntries().filter(e => e.date === today && e.status === 'Approved');
  const sales = list.filter(e => e.qty > 0 || e.saleAmount > 0);
  const cols = list.filter(e => !(e.qty > 0 || e.saleAmount > 0));
  const qty = list.reduce((s, e) => s + e.qty, 0), sale = list.reduce((s, e) => s + e.saleAmount, 0), cash = list.reduce((s, e) => s + e.cashPaid, 0);
  const colCash = cols.reduce((s, e) => s + e.cashPaid, 0);
  const disc = sumOf(list, discOf);
  // New due = only what the sale entries left unpaid. Cash and discount taken on old dues (collection entries) lower the OLD due, not today's new due.
  const saleM = moneyOf(sales), newDue = saleM.due, netChange = sale - cash - disc;
  const t = methodTotals(list);
  const bySr = {};
  list.forEach(e => { const r = bySr[e.dsr] || (bySr[e.dsr] = { qty: 0, sale: 0, cash: 0 }); r.qty += e.qty; r.sale += e.saleAmount; r.cash += e.cashPaid; });
  const tile = (label, val, cls) => `<div class="bg-white border border-slate-200 rounded-lg p-2"><div class="text-[11px] text-slate-500 font-semibold">${label}</div><div class="text-sm font-extrabold ${cls}">${val}</div></div>`;
  box.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="text-sm font-bold text-emerald-900">📅 আজকের সারসংক্ষেপ (${today})</h3>
      <span class="text-[11px] text-slate-500">${sales.length} টি সেল • ${cols.length} টি ডিউ কালেকশন</span>
    </div>
    <div class="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
      ${tile('আজকের সেল', `${qty.toLocaleString()} Pcs • ৳${sale.toLocaleString()}`, 'text-blue-700')}
      ${tile('আজকের মোট জমা', `৳${cash.toLocaleString()}`, 'text-emerald-700')}
      ${tile('এর মধ্যে ডিউ কালেকশন', `৳${colCash.toLocaleString()}`, 'text-amber-700')}
      ${tile('আজ নতুন বাকি', `৳${newDue.toLocaleString()}${saleM.disc ? `<div class="text-[10px] text-fuchsia-700">ছাড় ৳${saleM.disc.toLocaleString()} বাদে</div>` : ''}<div class="text-[10px] text-slate-500">মোট বাকি ${netChange > 0 ? 'বাড়ল' : 'কমল'}: ৳${Math.abs(netChange).toLocaleString()}</div>`, newDue > 0 ? 'text-rose-600' : 'text-emerald-700')}
      ${tile('জমার ধরন', Object.entries(t).filter(([, v]) => v).map(([k, v]) => `${k}: ৳${v.toLocaleString()}`).join('<br>') || '-', 'text-slate-700 text-xs')}
    </div>
    ${Object.keys(bySr).length ? `<div class="text-[11px] text-slate-600 flex flex-wrap gap-x-4 gap-y-1">${Object.entries(bySr).map(([sr, r]) => `<span><strong>${sr}</strong>: ${r.qty} Pcs • সেল ৳${r.sale.toLocaleString()} • জমা ৳${r.cash.toLocaleString()}</span>`).join('')}</div>` : '<div class="text-[11px] text-slate-400">আজ এখনো কোনো এন্ট্রি হয়নি</div>'}`;
}

// ---------- Ledger statement: print / PDF and WhatsApp ----------
function ledgerRowsWithBalance(key) {
  let bal = 0;
  return getScopedEntries().filter(e => e.lookupKey === key).sort(byOldest).map(e => {
    if (e.status === 'Approved') bal += e.saleAmount - e.cashPaid - discOf(e);
    return { ...e, balance: bal };
  });
}
function printLedger() {
  if (!activeLedgerKey) return;
  const st = getRetailerStats(activeLedgerKey);
  const rows = ledgerRowsWithBalance(activeLedgerKey);
  const tr = rows.map(e => `<tr${e.status === 'Approved' ? '' : ' style="text-decoration:line-through;color:#94a3b8"'}><td>${e.date}</td><td>${esc(e.invoiceNo)}</td><td class="r">${e.qty}</td><td class="r">${e.saleAmount ? '৳' + e.saleAmount.toLocaleString() : '-'}</td><td class="r">${e.cashPaid ? '৳' + e.cashPaid.toLocaleString() + ' (' + (e.payMethod || 'Cash') + ')' : '-'}${discOf(e) ? '<br>ছাড় ৳' + discOf(e).toLocaleString() : ''}</td><td class="r"><b>${balText(e.balance)}</b></td><td>${esc(e.note || '')}</td></tr>`).join('');
  const w = window.open('', '_blank');
  if (!w) return alert('প্রিন্ট উইন্ডো খোলা যায়নি। ব্রাউজারে Pop-up চালু করুন।');
  w.document.write(`<!DOCTYPE html><html lang="bn"><head><meta charset="UTF-8"><title>Ledger - ${esc(st.name)}</title>
    <style>body{font-family:'Hind Siliguri',Arial,sans-serif;font-size:12px;color:#0f172a;margin:24px}h1{font-size:18px;margin:0}table{width:100%;border-collapse:collapse;margin-top:12px}
    th,td{border:1px solid #cbd5e1;padding:5px 6px;text-align:left}th{background:#0E2A47;color:#fff}.r{text-align:right}.tot td{font-weight:bold;background:#f1f5f9}.sum{display:flex;gap:18px;flex-wrap:wrap;margin-top:8px}</style></head><body>
    <img src="${location.origin}/logo.png" alt="Mohammadia Digital" style="height:56px"><h1>মোহাম্মাদীয়া ডিজিটাল — রিটেইলার লেজার</h1>
    <div>পরিবেশক: সিম্ফনি মোবাইল • প্রিন্টের তারিখ: ${todayBD()}</div>
    <div class="sum"><span>দোকান: <b>${esc(st.name)}</b></span><span>বাজার: ${esc(st.market || '-')}</span><span>মালিক: ${esc(st.owner || '-')}</span><span>SR: ${esc(st.dsr || '-')}</span><span>মোবাইল: ${esc(st.bkash || '-')}</span></div>
    <table><thead><tr><th>তারিখ</th><th>মেমো</th><th class="r">পিস</th><th class="r">বিল</th><th class="r">জমা</th><th class="r">বাকি</th><th>নোট</th></tr></thead><tbody>${tr ||
      '<tr><td colspan="7">কোনো লেনদেন নেই</td></tr>'}
    <tr class="tot"><td colspan="2">মোট</td><td class="r">${st.soldQty}</td><td class="r">৳${st.saleAmt.toLocaleString()}</td><td class="r">৳${st.cashPaid.toLocaleString()}${st.discount ? '<br>ছাড় ৳' + st.discount.toLocaleString() : ''}</td><td class="r">${balText(st.due)}</td><td></td></tr></tbody></table>
    <script>window.onload=function(){setTimeout(function(){window.print();},300);}<\/script></body></html>`);
  w.document.close();
}
function shareLedgerWA() {
  if (!activeLedgerKey) return;
  const st = getRetailerStats(activeLedgerKey);
  const rows = ledgerRowsWithBalance(activeLedgerKey).filter(e => e.status === 'Approved');
  const last = rows.slice(-10);
  const lines = [`*মোহাম্মাদীয়া ডিজিটাল — লেজার স্টেটমেন্ট*`, `দোকান: ${st.name} (${st.market})`, `SR: ${st.dsr} • তারিখ: ${todayBD()}`, '----------------------------------'];
  if (rows.length > last.length) lines.push(`(শেষ ${last.length} টি লেনদেন)`);
  last.forEach(e => lines.push(`${e.date} | ${e.invoiceNo} | ${e.qty ? e.qty + ' Pcs, বিল ৳' + e.saleAmount.toLocaleString() + ' | ' : ''}জমা ৳${e.cashPaid.toLocaleString()}${discOf(e) ? ` | ছাড় ৳${discOf(e).toLocaleString()}` : ''} | বাকি ${balText(e.balance)}`));
  lines.push('----------------------------------', `মোট বিল: ৳${st.saleAmt.toLocaleString()}`, `মোট জমা: ৳${st.cashPaid.toLocaleString()}`, ...(st.discount ? [`মোট ছাড়: ৳${st.discount.toLocaleString()}`] : []), `*বর্তমান বাকি: ${balText(st.due)}*`);
  const phone = (st.bkash || '').replace(/\D/g, '');
  const waNum = phone.startsWith('01') ? '88' + phone : phone;
  window.open(`https://wa.me/${waNum}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank');
}

// ---------- Per-retailer ledger: every transaction with a running balance ----------
let activeLedgerKey = null;
function openLedgerModal(lookupKey) {
  activeLedgerKey = lookupKey;
  renderLedgerModal();
  document.getElementById('ledgerModal').classList.remove('hidden');
}
function closeLedgerModal() { activeLedgerKey = null; document.getElementById('ledgerModal').classList.add('hidden'); }
function ledgerAddEntry() {
  const key = activeLedgerKey; const due = getRetailerStats(key).due;
  closeLedgerModal(); quickCollectDue(key, due);
}

// A negative balance means the shop has paid in advance
const balText = (n) => n < 0 ? `৳${(-n).toLocaleString()} অগ্রিম` : `৳${n.toLocaleString()}`;

function renderLedgerModal() {
  if (!activeLedgerKey) return;
  const admin = isAdminUser();
  const st = getRetailerStats(activeLedgerKey);
  const tx = getScopedEntries().filter(e => e.lookupKey === activeLedgerKey).sort(byOldest);
  document.getElementById('ledgerModalTitle').textContent = `📒 লেজার: ${st.name || activeLedgerKey}`;
  document.getElementById('ledgerModalSub').textContent = `SR: ${st.dsr || '-'} • বাজার: ${st.market || '-'} • মালিক: ${st.owner || '-'} • bKash: ${st.bkash || '-'}`;
  const card = (label, val, cls) => `<div class="bg-slate-50 border border-slate-200 rounded-lg p-2"><div class="text-slate-500 font-semibold">${label}</div><div class="text-sm font-extrabold ${cls}">${val}</div></div>`;
  document.getElementById('ledgerModalCards').innerHTML =
    card('Target / Sold', `${st.target} / ${st.soldQty} Pcs`, 'text-[#0E2A47]') +
    card('মোট বিল (Sale)', `৳${st.saleAmt.toLocaleString()}`, 'text-blue-700') +
    card('মোট জমা (Paid)', `৳${st.cashPaid.toLocaleString()}${discNote(st.discount)}`, 'text-emerald-700') +
    card('বর্তমান বাকি (Due)', balText(st.due), st.due > 0 ? 'text-rose-600' : 'text-slate-600') +
    card('বাকির বয়স', st.due > 0 ? `${st.dueAge} দিন` : '-', 'text-rose-500');
  document.getElementById('ledgerAddBtn').classList.toggle('hidden', !admin);

  let bal = 0;
  const rows = tx.map(e => {
    const counted = e.status === 'Approved';
    if (counted) bal += e.saleAmount - e.cashPaid - discOf(e);
    return `
    <tr class="border-b hover:bg-slate-50 ${counted ? '' : 'line-through text-slate-400'}">
      <td class="p-2 whitespace-nowrap">${e.date}</td><td class="p-2 font-bold text-blue-800">${esc(e.invoiceNo)}</td>
      <td class="p-2 text-right font-bold">${e.qty}${isDiscSale(e) && e.qty ? '<div class="text-[10px] font-bold text-fuchsia-700">💸 ডিসকাউন্ট</div>' : ''}</td>
      <td class="p-2 text-right">${e.saleAmount ? '৳' + e.saleAmount.toLocaleString() : '-'}</td>
      <td class="p-2 text-right text-emerald-700 font-bold">${e.cashPaid ? '৳' + e.cashPaid.toLocaleString() + `<div class="text-[10px] font-semibold text-slate-500">${payLabel(e.payMethod)}</div>` : (discOf(e) ? '' : '-')}${discOf(e) ? `<div class="text-[10px] font-bold text-fuchsia-700">ছাড় ৳${discOf(e).toLocaleString()}</div>` : ''}</td>
      <td class="p-2 text-right font-extrabold ${bal > 0 ? 'text-rose-600' : 'text-slate-600'}">${balText(bal)}${counted ? '' : ' <span class="no-underline text-[10px]">(Rejected — হিসাবের বাইরে)</span>'}</td>
      <td class="p-2 text-slate-500">${esc(e.note || '')}</td>
      <td class="p-2 text-center space-x-1 whitespace-nowrap">
        <button onclick="showMemo('${e.id}')" class="row-btn">Memo</button>
        ${admin ? `<button onclick="openEntryEditModal('${e.id}')" class="row-btn">Edit</button><button onclick="deleteEntry('${e.id}')" class="row-btn row-btn-danger">Delete</button>` : ''}
      </td>
    </tr>`;
  });
  document.getElementById('ledgerModalBody').innerHTML = rows.join('') +
    (tx.length ? `<tr class="bg-slate-100 font-extrabold border-t-2 border-slate-300">
      <td class="p-2" colspan="2">মোট (${tx.length} টি লেনদেন)</td><td class="p-2 text-right">${st.soldQty}</td>
      <td class="p-2 text-right text-blue-700">৳${st.saleAmt.toLocaleString()}</td><td class="p-2 text-right text-emerald-700">৳${st.cashPaid.toLocaleString()}${discNote(st.discount)}</td>
      <td class="p-2 text-right ${st.due > 0 ? 'text-rose-600' : ''}">${balText(st.due)}</td><td colspan="2"></td></tr>`
      : '<tr><td colspan="8" class="p-4 text-center text-slate-400">এই রিটেইলারের কোনো লেনদেন নেই</td></tr>');
}

function dueReminderText(st) {
  return `*মোহাম্মাদীয়া ডিজিটাল — বকেয়া ও অফার রিমাইন্ডার*\nদোকান: ${st.name} (${st.market})\nSR: ${st.dsr}\nমোট লিফটিং: ${st.soldQty} Pcs\nমোট বিল: ৳${st.saleAmt.toLocaleString()}\nমোট জমা: ৳${st.cashPaid.toLocaleString()}${st.discount ? `\nমোট ছাড়: ৳${st.discount.toLocaleString()}` : ''}\n*বর্তমান বকেয়া: ৳${st.due.toLocaleString()}*${st.due > 0 && st.dueAge ? `\n(${st.dueAge} দিন ধরে বাকি)` : ''}\n\nঅনুগ্রহ করে দ্রুত বকেয়া পরিশোধ করুন। ধন্যবাদ।`;
}
function sendRetailerWA(lookupKey) {
  const st = getRetailerStats(lookupKey);
  openWhatsApp(st.bkash, dueReminderText(st));
}
