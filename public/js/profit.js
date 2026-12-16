// Offer profit & loss (admin): the margin earned on sales against what the offers cost — oil gifts and cash discounts.
// Part of the portal page (index.html); the files load in order and share one set of names.
//
//  Margin (profit) = sales in the offer period × margin % (2.3% unless the admin changes it)
//  Oil cost        = oil already DELIVERED to the shop (liters) × oil price per liter (set by the admin, per offer).
//                    Oil a shop has earned but not yet received is shown as "pending" and is not counted until delivery.
//  Discount cost   = cash discounts given in the offer period
//  Net             = margin − oil cost − discount cost  (below 0 = loss)

const PL_DEFAULTS = { marginPct: 2.3, oilPrice: {} };
let plSettings = { ...PL_DEFAULTS, ...JSON.parse(localStorage.getItem('md_pl_settings') || '{}') };

function plMarginPct() { const v = Number(plSettings.marginPct); return v >= 0 ? v : PL_DEFAULTS.marginPct; }
// Oil is bought at a different price almost every day, so the cost per liter is the average of what was really paid
// (all purchases logged for this offer: total taka / total liters). The fixed price is only a fallback when nothing is logged.
function plOilBuys() { return ((plSettings.oilBuys || {})[campaign.id] || []); }
function plOilBuyTotals() { const b = plOilBuys(); const l = b.reduce((s, x) => s + (Number(x.liters) || 0), 0), a = b.reduce((s, x) => s + (Number(x.amount) || 0), 0); return { liters: l, amount: a, avg: l ? a / l : 0 }; }
function plOilPrice() { const t = plOilBuyTotals(); return t.avg || Number((plSettings.oilPrice || {})[campaign.id]) || 0; }
// Oil is not bought at one price: a shop can get oil at 220 a liter, another at 210 or 190. The admin types it per shop; otherwise the average purchase price is used.
function shopOilPrice(lookupKey) { const p = Number((gifts[giftKey(lookupKey)] || {}).unitPrice) || 0; return p > 0 ? p : plOilPrice(); }
function plMoney(n) { const r = Math.round(n); return (r < 0 ? '−৳' : '৳') + Math.abs(r).toLocaleString(); }
function plUnit() { return campaign.giftUnit || 'L'; }

// One shop's figures for the running offer
function shopProfitLoss(r) {
  const list = entries.filter(e => e.lookupKey === r.lookupKey && e.status === 'Approved' && e.date >= campaign.start && e.date <= campaign.end);
  const st = getRetailerStats(r.lookupKey);
  const pcs = sumOf(list, e => e.qty);
  const oilPcs = sumOf(list.filter(e => !isDiscSale(e)), e => e.qty);
  const sale = sumOf(list, e => e.saleAmount);
  const disc = sumOf(list, discOf);
  const margin = sale * plMarginPct() / 100;
  const oil = st.oil || 0;
  const delivered = oil > 0 && !!(gifts[giftKey(r.lookupKey)] || {}).delivered;
  const oilDone = delivered ? oil : 0, oilPending = oil - oilDone;
  const price = shopOilPrice(r.lookupKey);   // typed for this shop, else the average purchase price
  const oilCost = oilDone * price;
  return { key: r.lookupKey, dsr: r.dsr, name: r.name, market: r.market || '', pcs, oilPcs, discPcs: pcs - oilPcs, sale, margin,
    oil, delivered, oilDone, oilPending, pendingCost: oilPending * price, price, ownPrice: !!((gifts[giftKey(r.lookupKey)] || {}).unitPrice), oilCost, disc, cost: oilCost + disc, net: margin - oilCost - disc, slab: st.slab };
}
function profitLossRows() {
  return getScopedRetailers().map(shopProfitLoss).filter(x => x.pcs > 0 || x.sale > 0 || x.oil > 0 || x.disc > 0);
}
function plTotals(rows) {
  const t = { pcs: 0, sale: 0, margin: 0, oil: 0, oilDelivered: 0, oilPending: 0, pendingCost: 0, oilCost: 0, disc: 0, cost: 0, net: 0 };
  rows.forEach(x => { t.pcs += x.pcs; t.sale += x.sale; t.margin += x.margin; t.oil += x.oil; t.oilDelivered += x.oilDone;
    t.oilPending += x.oilPending; t.pendingCost += x.pendingCost;
    t.oilCost += x.oilCost; t.disc += x.disc; t.cost += x.cost; t.net += x.net; });
  return t;
}

function renderProfitLoss() {
  const body = document.getElementById('plShopBody');
  if (!body || !isAdminUser()) return;
  const all = profitLossRows();
  const T = plTotals(all), u = plUnit(), price = plOilPrice();
  document.getElementById('plPeriod').textContent = `${campaign.name || 'অফার'} • ${campaign.start} থেকে ${campaign.end} • মার্জিন ${plMarginPct()}% • তেলের দাম ${price ? `৳${price.toLocaleString()}/${u}` : 'সেট করা নেই'}`;
  const warn = document.getElementById('plWarn');
  warn.classList.toggle('hidden', !!price || !T.oil);
  warn.innerHTML = `⚠️ তেলের দাম সেট করা নেই, তাই তেলের খরচ ৳০ ধরা হচ্ছে (ডেলিভারি হয়েছে ${T.oilDelivered.toLocaleString()} ${u}, বাকি ${T.oilPending.toLocaleString()} ${u})। উপরের "⚙️ মার্জিন ও তেলের দাম" থেকে দাম দিন।`;

  const card = (label, val, sub, cls) => `<div class="bg-slate-50 border border-slate-200 rounded-xl p-3"><div class="text-[11px] text-slate-500 font-semibold">${label}</div><div class="text-base font-extrabold ${cls}">${val}</div><div class="text-[10px] text-slate-500">${sub}</div></div>`;
  const lossShops = all.filter(x => x.net < 0).length;
  document.getElementById('plCards').innerHTML =
    card('অফারে মোট বিক্রি', plMoney(T.sale), `${T.pcs.toLocaleString()} পিস • ${all.length} দোকান`, 'text-blue-700') +
    card(`মার্জিন লাভ (${plMarginPct()}%)`, plMoney(T.margin), 'মোট বিক্রির উপর', 'text-emerald-700') +
    card('তেল খরচ (ডেলিভারি হয়েছে)', plMoney(T.oilCost), `দেওয়া ${T.oilDelivered.toLocaleString()} ${u} • বাকি ${T.oilPending.toLocaleString()} ${u}${T.pendingCost ? ` (আরও ~${plMoney(T.pendingCost)})` : ''}`, 'text-amber-700') +
    card('ক্যাশ ডিসকাউন্ট খরচ', plMoney(T.disc), 'দোকানকে দেওয়া ছাড়', 'text-fuchsia-700') +
    card('মোট খরচ (লস)', plMoney(T.cost), 'তেল + ছাড়', 'text-rose-600') +
    card(T.net >= 0 ? 'নিট লাভ' : 'নিট ক্ষতি', plMoney(T.net), `ক্ষতির দোকান: ${lossShops} টি`, T.net >= 0 ? 'text-emerald-700' : 'text-rose-600');

  // Per SR
  const bySr = {};
  all.forEach(x => { (bySr[x.dsr] || (bySr[x.dsr] = [])).push(x); });
  const oilCell = (t) => `${t.oilDelivered.toLocaleString()} ${u}` + (t.oilPending ? `<div class="text-[10px] font-normal text-amber-700">বাকি ${t.oilPending.toLocaleString()} ${u}</div>` : '');
  const netCell = (n) => `<td class="p-2 text-right font-extrabold ${n >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${plMoney(n)}</td>`;
  const srRows = FP_SRS.filter(sr => bySr[sr]).concat(Object.keys(bySr).filter(sr => !FP_SRS.includes(sr)));
  document.getElementById('plSrBody').innerHTML = srRows.map(sr => { const t = plTotals(bySr[sr]); return `<tr class="border-b">
      <td class="p-2 font-bold">${esc(sr)}</td><td class="p-2 text-right">${t.pcs.toLocaleString()}</td><td class="p-2 text-right">${plMoney(t.sale)}</td>
      <td class="p-2 text-right text-emerald-700 font-bold">${plMoney(t.margin)}</td><td class="p-2 text-right">${oilCell(t)}</td>
      <td class="p-2 text-right text-amber-700">${plMoney(t.oilCost)}</td><td class="p-2 text-right text-fuchsia-700">${plMoney(t.disc)}</td>${netCell(t.net)}</tr>`; }).join('') +
    (srRows.length ? `<tr class="bg-slate-100 font-extrabold border-t-2 border-slate-300"><td class="p-2">মোট</td><td class="p-2 text-right">${T.pcs.toLocaleString()}</td><td class="p-2 text-right">${plMoney(T.sale)}</td>
      <td class="p-2 text-right text-emerald-700">${plMoney(T.margin)}</td><td class="p-2 text-right">${oilCell(T)}</td><td class="p-2 text-right text-amber-700">${plMoney(T.oilCost)}</td>
      <td class="p-2 text-right text-fuchsia-700">${plMoney(T.disc)}</td>${netCell(T.net)}</tr>` : '<tr><td colspan="8" class="p-4 text-center text-slate-400">অফারের সময়ে এখনো কোনো বিক্রি নেই</td></tr>');

  // Per retailer: biggest loss first
  const sr = document.getElementById('plSr').value || 'ALL', show = document.getElementById('plShow').value;
  const q = (document.getElementById('plSearch').value || '').toLowerCase().trim();
  const rows = all.filter(x => (sr === 'ALL' || x.dsr === sr) && (!q || `${x.name} ${x.market}`.toLowerCase().includes(q)) &&
    (show === 'all' || (show === 'loss' && x.net < 0) || (show === 'oil' && x.oil > 0) || (show === 'disc' && x.disc > 0))).sort((a, b) => a.net - b.net);
  body.innerHTML = rows.map(x => `<tr class="border-b hover:bg-slate-50">
      <td class="p-2 font-bold">${esc(x.dsr)}</td><td class="p-2"><div class="font-bold text-[#0E2A47]">${esc(x.name)}</div><div class="text-[10px] text-slate-500">${esc(x.market)}</div></td>
      <td class="p-2 text-right">${x.pcs}${x.discPcs ? `<div class="text-[10px] text-fuchsia-700">ছাড়ে ${x.discPcs}</div>` : ''}</td><td class="p-2 text-right">${plMoney(x.sale)}</td>
      <td class="p-2 text-right text-emerald-700 font-bold">${plMoney(x.margin)}</td>
      <td class="p-2">${x.oil ? `${x.oil} ${u} <span class="text-[10px] font-bold ${x.delivered ? 'text-emerald-700' : 'text-amber-700'}">${x.delivered ? '✓ দেওয়া হয়েছে' : 'দেওয়া বাকি'}</span>` : '-'}</td>
      <td class="p-2 text-right">${x.oil && x.price ? `<b>${plMoney(x.price)}</b><div class="text-[10px] ${x.ownPrice ? 'text-blue-700' : 'text-slate-500'}">${x.ownPrice ? 'নিজে দেওয়া' : 'গড় দাম'}</div>` : '-'}</td>
      <td class="p-2 text-right text-amber-700">${x.oilCost ? plMoney(x.oilCost) : (x.pendingCost ? `<span class="text-[10px] text-slate-500">ডেলিভারির পর ~${plMoney(x.pendingCost)}</span>` : '-')}</td><td class="p-2 text-right text-fuchsia-700">${x.disc ? plMoney(x.disc) : '-'}</td>${netCell(x.net)}
      <td class="p-2 text-center"><button onclick="openLedgerModal('${jq(x.key)}')" class="row-btn" title="লেজার">📒</button></td></tr>`).join('')
    || '<tr><td colspan="11" class="p-4 text-center text-slate-400">কোনো দোকান পাওয়া যায়নি</td></tr>';
}

function openPlSettings() {
  if (!isAdminUser()) return;
  document.getElementById('plMarginPct').value = plMarginPct();
  document.getElementById('plOilPrice').value = plOilPrice() || '';
  document.getElementById('plOilPriceLabel').textContent = `${campaign.giftName || 'তেল'}-এর দাম (প্রতি ${plUnit()} ৳)`;
  document.getElementById('plCampName').textContent = campaign.name || campaign.id;
  document.getElementById('plSettingsModal').classList.remove('hidden');
}
async function savePlSettings(ev) {
  ev.preventDefault();
  const pct = Number(document.getElementById('plMarginPct').value), price = Number(document.getElementById('plOilPrice').value) || 0;
  if (!(pct >= 0 && pct <= 100)) return alert('মার্জিন ০ থেকে ১০০-এর মধ্যে দিন।');
  if (!(price >= 0)) return alert('তেলের দাম ঠিকভাবে লিখুন।');
  const next = { ...plSettings, marginPct: pct, oilPrice: { ...(plSettings.oilPrice || {}), [campaign.id]: price } };
  const ok = await saveSharedSetting('pl_settings', next);
  if (ok === false) return;
  plSettings = next; localStorage.setItem('md_pl_settings', JSON.stringify(plSettings));
  document.getElementById('plSettingsModal').classList.add('hidden');
  renderProfitLoss();
}

function exportPlCSV() {
  const rows = profitLossRows().sort((a, b) => a.net - b.net);
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['SR', 'Retailer', 'Market', 'Pcs', 'Discount Pcs', 'Sale', `Margin ${plMarginPct()}%`, `Oil (${plUnit()})`, 'Oil Delivered', `Oil Price per ${plUnit()}`, 'Oil Cost (delivered)', 'Pending Oil Cost', 'Cash Discount', 'Net Profit/Loss'];
  const r2 = n => Math.round(n * 100) / 100;
  const lines = [head.map(q).join(','), ...rows.map(x => [x.dsr, x.name, x.market, x.pcs, x.discPcs, x.sale, r2(x.margin), x.oil, x.delivered ? 'Yes' : (x.oil ? 'No' : ''), x.oil ? r2(x.price) : '', r2(x.oilCost), r2(x.pendingCost), x.disc, r2(x.net)].map(q).join(','))];
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `Offer-Profit-Loss-${campaign.id}-${todayBD()}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
}
