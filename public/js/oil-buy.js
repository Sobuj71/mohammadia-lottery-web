// Oil purchases (admin): the oil price changes almost daily, so every purchase is logged (date, liters, total taka)
// and the cost per liter used in the profit and loss is the average of what was really paid.
// Also the small dialog used by the oil delivery photo screens (offer.js).
const oilIn = 'w-full border border-slate-300 rounded-lg px-2.5 py-2 text-sm bg-white text-slate-900';
function oilDialog(html) {
  let ov = document.getElementById('oilDlg');
  if (!ov) { ov = document.createElement('div'); ov.id = 'oilDlg'; ov.className = 'fixed inset-0 z-[80] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4'; document.body.appendChild(ov); }
  ov.innerHTML = `<div class="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg max-h-[92vh] overflow-y-auto p-4 space-y-3 border border-slate-200">${html}</div>`;
  ov.classList.remove('hidden'); ov.onclick = e => { if (e.target === ov) oilClose(); };
}
function oilClose() { const ov = document.getElementById('oilDlg'); if (ov) ov.classList.add('hidden'); }
const oilV = id => (document.getElementById(id) || {}).value;
const oilN = v => (Math.round(v * 100) / 100).toLocaleString('en-US');

function openOilBuys() {
  if (!isAdminUser()) return;
  const buys = plOilBuys().slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')), t = plOilBuyTotals(), u = plUnit();
  const dlv = Object.keys(gifts).filter(k => (gifts[k] || {}).delivered).length;
  oilDialog(`<div class="flex items-center justify-between"><div class="font-bold text-[#0E2A47]">তেল ক্রয় (${esc(campaign.name || campaign.id)})</div><button onclick="oilClose()" class="text-slate-400 text-xl font-bold">&times;</button></div>
    <div class="grid grid-cols-3 gap-2 text-center text-xs">
      <div class="rounded-xl border p-2"><div class="font-extrabold text-base">${oilN(t.liters)} ${u}</div>মোট কেনা</div>
      <div class="rounded-xl border p-2"><div class="font-extrabold text-base">৳${oilN(t.amount)}</div>মোট খরচ</div>
      <div class="rounded-xl border border-amber-300 bg-amber-50/70 p-2"><div class="font-extrabold text-base">৳${oilN(t.avg || plOilPrice())}</div>গড় দাম/${u}${t.avg ? '' : ' (নির্ধারিত)'}</div>
    </div>
    <div class="rounded-xl border border-slate-200 p-3 space-y-2">
      <div class="text-xs font-bold">নতুন ক্রয় যোগ করুন</div>
      <div class="grid grid-cols-3 gap-2">
        <label class="text-[11px] font-semibold">তারিখ<input id="obDate" type="date" class="${oilIn} mt-1" value="${todayBD()}"></label>
        <label class="text-[11px] font-semibold">কত ${u}<input id="obL" type="number" min="0" step="0.01" inputmode="decimal" oninput="obCalc()" class="${oilIn} mt-1"></label>
        <label class="text-[11px] font-semibold">মোট টাকা<input id="obA" type="number" min="0" step="0.01" inputmode="decimal" oninput="obCalc()" class="${oilIn} mt-1"></label>
      </div>
      <div id="obPer" class="text-xs font-bold text-amber-800">প্রতি ${u} ৳—</div>
      <input id="obNote" class="${oilIn}" maxlength="80" placeholder="নোট (কোথা থেকে কিনলেন, ঐচ্ছিক)">
      <button onclick="addOilBuy()" class="w-full rounded-lg bg-[#1E6FD9] text-white font-bold py-2 text-sm">ক্রয় সংরক্ষণ</button>
    </div>
    <div><div class="text-xs font-bold mb-1">আগের ক্রয় (${buys.length})</div>
      ${buys.length ? `<div class="space-y-1">${buys.map(b => `<div class="flex items-center gap-2 text-xs rounded-lg border border-slate-200 px-2 py-1.5"><div class="flex-1"><b>${bnDate(b.date)}</b> • ${oilN(b.liters)} ${u} • ৳${oilN(b.amount)}<div class="text-[11px] text-slate-500">প্রতি ${u} ৳${oilN(b.amount / b.liters)}${b.note ? ' • ' + esc(b.note) : ''}</div></div><button onclick="delOilBuy('${b.id}')" class="text-rose-600 font-bold px-2">মুছুন</button></div>`).join('')}</div>` : '<div class="text-xs text-slate-500">এখনও কোনো ক্রয় নেই। ক্রয় না থাকলে "মার্জিন ও তেলের দাম"-এ দেওয়া ঠিক-করা দাম ধরা হয়।</div>'}</div>
    <div class="text-[11px] text-slate-500">ক্রয় যোগ করলে মোট কেনা তেল স্টক হিসেবে বসে যায়, আর তেল খরচ গড় দামে ধরা হয়।</div>`);
}
function obCalc() { const l = Number(oilV('obL')), a = Number(oilV('obA')); document.getElementById('obPer').textContent = `প্রতি ${plUnit()} ৳${l > 0 && a > 0 ? oilN(a / l) : '—'}`; }
async function saveOilBuys(list) {
  const next = { ...plSettings, oilBuys: { ...(plSettings.oilBuys || {}), [campaign.id]: list } };
  const ok = await saveSharedSetting('pl_settings', next);
  if (ok === false) return false;
  plSettings = next; localStorage.setItem('md_pl_settings', JSON.stringify(plSettings));
  const t = plOilBuyTotals();
  if (t.liters > 0) { oilStockTotal = Math.round(t.liters * 100) / 100; localStorage.setItem('md_oil_stock_total', String(oilStockTotal)); saveSharedSetting('oil_stock_total', oilStockTotal); }
  renderOfferTable(); if (typeof renderProfitLoss === 'function') renderProfitLoss();
  return true;
}
async function addOilBuy() {
  const l = Number(oilV('obL')), a = Number(oilV('obA')), d = oilV('obDate');
  if (!(l > 0) || !(a > 0) || !d) return alert('তারিখ, কত লিটার ও মোট টাকা দিন।');
  const list = plOilBuys().concat([{ id: 'OB' + Date.now().toString(36), date: d, liters: l, amount: a, note: oilV('obNote').trim() }]);
  if (await saveOilBuys(list)) openOilBuys();
}
async function delOilBuy(id) {
  if (!confirm('এই ক্রয়টি মুছে ফেলবেন?')) return;
  if (await saveOilBuys(plOilBuys().filter(b => b.id !== id))) openOilBuys();
}
