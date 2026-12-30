// Daily entry (sale / due collection, oil offer or cash discount), cash discount page, shop stats, KPIs, recent entries
// Part of the portal page (index.html); the files load in order and share one set of names.

// DAILY ENTRY & RETAILER STATS
function refreshAutoInvoice() {
  const chk = document.getElementById('chkManualInv');
  const inp = document.getElementById('inpInvoice');
  if (!inp) return;
  if (chk && chk.checked) {
    inp.readOnly = false;
    return;
  }
  inp.readOnly = true;
  const dtEl = document.getElementById('inpDate');
  const dt = (dtEl && dtEl.value) ? dtEl.value : todayBD();
  const ym = dt.slice(2, 4) + dt.slice(5, 7);
  const qtyVal = Number(document.getElementById('inpQty')?.value) || 0;
  const amtVal = Number(document.getElementById('inpSaleAmt')?.value) || 0;
  const isDueOnly = (typeof entryMode !== 'undefined') ? entryMode === 'due' : (qtyVal === 0 && amtVal === 0);
  const prefix = isDueOnly ? `COL-${ym}-` : `MD-${ym}-`;

  let maxNum = 0;
  const allKnown = Array.isArray(entries) ? entries : [];
  allKnown.forEach(e => {
    const inv = String(e.invoiceNo || e.invoice_no || '').trim().toUpperCase();
    if (inv.startsWith(prefix)) {
      const tail = inv.slice(prefix.length).replace(/[^0-9]/g, '');
      const n = parseInt(tail, 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  });

  inp.value = prefix + String(maxNum + 1).padStart(4, '0');
  if (typeof checkEntryWarnings === 'function') checkEntryWarnings();
}

function toggleManualInvoice() {
  const chk = document.getElementById('chkManualInv').checked;
  const inp = document.getElementById('inpInvoice');
  inp.readOnly = !chk;
  if (!chk) refreshAutoInvoice(); else inp.focus();
}

// Two ways to enter: a sale (qty + bill + cash), or a due collection (cash only, no new sale)
let entryMode = 'sale';
document.addEventListener('DOMContentLoaded', () => { try { setEntryMode('sale', { silent: true }); } catch (e) { console.error(e); } });
function setEntryMode(mode, opts) {
  entryMode = mode === 'due' ? 'due' : 'sale';
  const due = entryMode === 'due';
  const on = 'bg-[#1E6FD9] text-white border-[#1E6FD9] ring-2 ring-offset-1 ring-[#1E6FD9]';
  const offSale = 'bg-white text-[#0E2A47] border-slate-300';
  const offDue = 'bg-amber-100 text-amber-900 border-amber-300';
  const base = 'px-3 py-2 rounded-xl text-xs font-bold border ';
  const onDue = 'bg-amber-500 text-[#0E2A47] border-amber-600 ring-2 ring-offset-1 ring-amber-500';
  document.getElementById('btnModeSale').className = base + (due ? offSale : on);
  document.getElementById('btnModeDue').className = base + (due ? onDue : offDue);
  // A due collection has no new sale: qty and bill are 0 and hidden
  document.getElementById('wrapQty').classList.toggle('hidden', due);
  document.getElementById('wrapSaleAmt').classList.toggle('hidden', due);
  if (due) { document.getElementById('inpQty').value = 0; document.getElementById('inpSaleAmt').value = 0; }
  applyOfferTypeUI();
  document.getElementById('lblCashPaid').textContent = due ? 'ডিউ কালেকশন — জমার টাকা (৳) *' : 'Cash / bKash Paid (নগদ জমা ৳) *';
  const banner = document.getElementById('entryModeBanner');
  banner.className = 'rounded-lg px-3 py-2 text-xs font-bold border ' + (due ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-slate-50 border-slate-200 text-[#0E2A47]');
  banner.textContent = due
    ? '💰 Due Collection মোড: নতুন সেল ছাড়া শুধু আগের বাকির টাকা জমা নিন। রিটেইলার বেছে জমার টাকা লিখে Save করুন।'
    : '🧾 Sale + Cash মোড: নতুন সেলের পিস, মোট বিল আর নগদ জমা লিখে Save করুন।';
  refreshAutoInvoice(); updateLiveCalc();
  if (opts && opts.silent) return;
  document.getElementById('saleForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  const focusEl = document.getElementById(due ? 'inpCashPaid' : 'inpQty');
  if (focusEl && !focusEl.disabled) setTimeout(() => { focusEl.focus(); focusEl.select && focusEl.select(); }, 250);
}

// Oil offer or cash discount for a sale. A due collection can carry a discount too (the shop pays less).
function setOfferType(t) {
  document.getElementById('inpOfferType').value = t === 'DISC' ? 'DISC' : 'OIL';
  applyOfferTypeUI(); updateLiveCalc();
}
function applyOfferTypeUI() {
  const due = typeof entryMode !== 'undefined' && entryMode === 'due';
  const disc = document.getElementById('inpOfferType').value === 'DISC';
  document.getElementById('wrapOfferType').classList.toggle('hidden', due);
  document.getElementById('wrapDiscount').classList.toggle('hidden', !(due || disc));
  if (!due && !disc) document.getElementById('inpDiscount').value = 0;
  // The chosen offer is marked the same way for both: accent border on a soft accent surface
  const on = 'bg-[#EAF1FB] text-[#0E2A47] border-[#1E6FD9] ring-1 ring-[#1E6FD9]', off = 'bg-white text-[#0E2A47] border-slate-300 hover:border-[#1E6FD9]';
  document.getElementById('btnOfferOil').className = 'rounded-xl border px-3 py-2 text-left text-xs font-semibold ' + (disc ? off : on);
  document.getElementById('btnOfferDisc').className = 'rounded-xl border px-3 py-2 text-left text-xs font-semibold ' + (disc ? on : off);
}

// ---------- Cash discount page ----------
// An entry belongs here if it was sold under cash discount or carries a discount (a discount given on a collection)
function isDiscEntry(e) { return isDiscSale(e) || discOf(e) > 0; }
function renderDiscount() {
  const body = document.getElementById('discShopBody');
  if (!body) return;
  document.getElementById('btnDiscEntry').classList.toggle('hidden', !isAdminUser());
  const sr = document.getElementById('discSr').value || 'ALL';
  const q = (document.getElementById('discSearch').value || '').toLowerCase().trim();
  const from = document.getElementById('discFrom').value, to = document.getElementById('discTo').value;
  const list = getScopedEntries().filter(e => e.status === 'Approved' && isDiscEntry(e) &&
    (sr === 'ALL' || e.dsr === sr) && (!from || e.date >= from) && (!to || e.date <= to) &&
    (!q || `${e.retailerName} ${e.market || ''} ${e.invoiceNo}`.toLowerCase().includes(q))).sort(byNewest);
  const pcs = sumOf(list.filter(isDiscSale), e => e.qty);
  const m = moneyOf(list.filter(isDiscSale));
  const disc = sumOf(list, discOf);
  const shops = {};
  list.forEach(e => {
    const x = shops[e.lookupKey] || (shops[e.lookupKey] = { key: e.lookupKey, dsr: e.dsr, name: e.retailerName, market: e.market || '', pcs: 0, bill: 0, disc: 0 });
    if (isDiscSale(e)) { x.pcs += e.qty; x.bill += e.saleAmount; }
    x.disc += discOf(e);
  });
  const rows = Object.values(shops).sort((a, b) => b.pcs - a.pcs || b.disc - a.disc);
  const card = (label, val, cls) => `<div class="bg-slate-50 border border-slate-200 rounded-xl p-3"><div class="text-[11px] text-slate-500 font-semibold">${label}</div><div class="text-base font-extrabold ${cls}">${val}</div></div>`;
  document.getElementById('discCards').innerHTML =
    card('ডিসকাউন্টে বিক্রি', `${pcs.toLocaleString()} পিস`, 'text-[#0E2A47]') +
    card('ডিসকাউন্ট সেলের বিল', `৳${m.bill.toLocaleString()}`, 'text-blue-700') +
    card('মোট ছাড় দেওয়া', `৳${disc.toLocaleString()}`, 'text-fuchsia-700') +
    card('দোকান', `${rows.length} টি`, 'text-[#0E2A47]') +
    card('গড় ছাড় / পিস', pcs ? `৳${(disc / pcs).toFixed(1)}` : '-', 'text-slate-700');
  body.innerHTML = rows.map(x => {
    const st = getRetailerStats(x.key);
    return `<tr class="border-b hover:bg-slate-50">
      <td class="p-2 font-bold">${esc(x.dsr)}</td><td class="p-2"><div class="font-bold text-[#0E2A47]">${esc(x.name)}</div><div class="text-[10px] text-slate-500">${esc(x.market)}</div></td>
      <td class="p-2 text-right font-bold">${x.pcs}</td><td class="p-2 text-right">৳${x.bill.toLocaleString()}</td>
      <td class="p-2 text-right font-extrabold text-fuchsia-700">৳${x.disc.toLocaleString()}</td><td class="p-2 text-right text-amber-700 font-bold">${st.offerQty}</td>
      <td class="p-2 text-right font-bold ${st.due > 0 ? 'text-rose-600' : 'text-slate-500'}">৳${st.due.toLocaleString()}</td>
      <td class="p-2 text-center"><button onclick="openLedgerModal('${jq(x.key)}')" class="row-btn" title="লেজার">📒</button></td></tr>`;
  }).join('') || '<tr><td colspan="8" class="p-4 text-center text-slate-400">এখনো কোনো ক্যাশ ডিসকাউন্ট এন্ট্রি নেই। "Daily Entry"-তে "💸 ক্যাশ ডিসকাউন্ট" বেছে সেল এন্ট্রি দিন।</td></tr>';
  const admin = isAdminUser();
  document.getElementById('discEntryBody').innerHTML = list.map(e => `<tr class="border-b hover:bg-slate-50">
      <td class="p-2 whitespace-nowrap">${e.date}</td><td class="p-2 font-bold text-blue-800">${esc(e.invoiceNo)}</td><td class="p-2 font-bold">${esc(e.dsr)}</td>
      <td class="p-2"><button type="button" onclick="openLedgerModal('${jq(e.lookupKey)}')" class="text-left hover:underline">${esc(e.retailerName)}</button>${isDiscSale(e) && e.qty ? '' : '<div class="text-[10px] text-amber-700 font-bold">কালেকশনে ছাড়</div>'}</td>
      <td class="p-2 text-right font-bold">${e.qty}</td><td class="p-2 text-right">৳${e.saleAmount.toLocaleString()}</td><td class="p-2 text-right text-emerald-700">৳${e.cashPaid.toLocaleString()}</td>
      <td class="p-2 text-right font-extrabold text-fuchsia-700">৳${discOf(e).toLocaleString()}</td>
      <td class="p-2 text-center whitespace-nowrap space-x-1"><button onclick="showMemo('${e.id}')" class="row-btn">Memo</button>${admin ? `<button onclick="openEntryEditModal('${e.id}')" class="row-btn">Edit</button>` : ''}</td></tr>`).join('')
    || '<tr><td colspan="9" class="p-4 text-center text-slate-400">কোনো এন্ট্রি নেই</td></tr>';
}
function startDiscountEntry() {
  switchTab('entry'); setEntryMode('sale', { silent: true }); setOfferType('DISC');
  document.getElementById('saleForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function populateRetailerDropdown() {
  const srFlt = document.getElementById('inpSrFilter').value;
  const q = (document.getElementById('inpSearchShop').value || '').toLowerCase();
  const sel = document.getElementById('inpRetailer');
  const list = getScopedRetailers().filter(r => (srFlt === 'ALL' || r.dsr === srFlt) && (!q || r.lookupKey.toLowerCase().includes(q) || r.market.toLowerCase().includes(q)));
  sel.innerHTML = list.map(r => `<option value="${r.lookupKey}">${r.lookupKey} — ${r.market}</option>`).join('');
  onSelectRetailer();
}

function calcDueAgeDays(lookupKey) {
  const shopEntries = entries.filter(e => e.lookupKey === lookupKey && e.status !== 'Rejected' && e.date);
  if (!shopEntries.length) return 0;
  const earliest = shopEntries.map(e => new Date(e.date + 'T00:00:00')).sort((a, b) => a - b)[0];
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.max(Math.floor((today - earliest) / (1000 * 60 * 60 * 24)), 0);
}

// Two offers run side by side. Each sale is under one of them:
//  'OIL'  = oil offer: its pieces count for the slab gift and the lottery
//  'DISC' = cash discount: the shop gets a discount (typed by hand), no slab gift, no lottery
// Every piece of both counts for the SR target. A discount lowers the shop's due but is not cash.
function discOf(e) { return Number(e.discount) || 0; }
function isDiscSale(e) { return e.offerType === 'DISC'; }
function sumOf(list, f) { return list.reduce((s, e) => s + (Number(f(e)) || 0), 0); }
// Incentive is paid only on oil-offer pieces: cash-discount sales earn no incentive (SR ৳2/pc, Mamun & Chandan ৳0.30/pc)
function incQty(list) { return sumOf(list.filter(e => !isDiscSale(e)), e => e.qty); }
// Bill, cash, discount and due of a list of approved entries
function moneyOf(list) {
  const bill = sumOf(list, e => e.saleAmount), cash = sumOf(list, e => e.cashPaid), disc = sumOf(list, discOf);
  return { bill, cash, disc, due: bill - cash - disc };
}
// What an SR's shops still owe (each shop's positive balance, like the home page); a shop that paid extra is an advance, not a negative due
function srDueOf(sr) { return retailers.filter(r => r.dsr === sr).reduce((s, r) => { const d = getRetailerStats(r.lookupKey).due; return s + (d > 0 ? d : 0); }, 0); }
function discNote(v) { return v ? ` <span class="text-[10px] font-bold text-fuchsia-700">+ ছাড় ৳${Number(v).toLocaleString()}</span>` : ''; }

function getRetailerStats(lookupKey) {
  const r = retailers.find(x => x.lookupKey === lookupKey) || { target: 0, market: '-', owner: '-', dsr: '', name: '', bkash: '', photoUrl: '' };
  const approved = entries.filter(e => e.lookupKey === lookupKey && e.status === 'Approved');
  const soldQty = approved.reduce((s, e) => s + e.qty, 0);
  const { bill: saleAmt, cash: cashPaid, disc: discount, due } = moneyOf(approved);
  const dueAge = due > 0 ? calcDueAgeDays(lookupKey) : 0;
  // Only oil-offer sales count for the slab gift (and the lottery)
  const inOffer = approved.filter(e => !isDiscSale(e) && e.date >= campaign.start && e.date <= campaign.end);
  const offerQty = inOffer.reduce((s, e) => s + e.qty, 0);
  const discQty = sumOf(approved.filter(isDiscSale), e => e.qty);
  const invoices = new Set(inOffer.filter(e => e.qty > 0 && e.invoiceNo).map(e => e.invoiceNo));
  const { slab, oil, nextTarget, slabIdx } = offerSlabOf(offerQty);
  return { ...r, soldQty, offerQty, discQty, saleAmt, cashPaid, discount, due, dueAge, invCount: invoices.size, slab, oil, nextTarget, slabIdx };
}

function onSelectRetailer() {
  const key = document.getElementById('inpRetailer').value;
  if (!key) return;
  const st = getRetailerStats(key);
  document.getElementById('infoMarket').textContent = st.market;
  document.getElementById('infoOwner').textContent = st.owner || '-';
  document.getElementById('infoTargetSold').textContent = `${st.target} / ${st.soldQty} Pcs`;
  document.getElementById('infoDue').textContent = `৳${st.due.toLocaleString()}${st.due > 0 ? ` (${st.dueAge}d)` : ''}`;
  document.getElementById('infoOffer').textContent = !campaignSlabs().length ? 'এই অফারে স্ল্যাব গিফট নেই' : st.oil > 0 ? `${st.slab} → ${giftText(st.oil)}` : `আর ${campaignSlabs()[0].pcs - st.offerQty} Pcs বাকি (${giftText(campaignSlabs()[0].qty)})`;
  updateLiveCalc();
}

function fillFullDue() {
  const key = document.getElementById('inpRetailer').value;
  const due = key ? getRetailerStats(key).due : 0;
  if (due > 0) { document.getElementById('inpCashPaid').value = due; updateLiveCalc(); }
}

function updateLiveCalc() {
  const key = document.getElementById('inpRetailer').value;
  const st = key ? getRetailerStats(key) : { due: 0 };
  const saleAmt = Number(document.getElementById('inpSaleAmt').value) || 0;
  const cashPaid = Number(document.getElementById('inpCashPaid').value) || 0;
  const entryDue = saleAmt - cashPaid - (Number(document.getElementById('inpDiscount').value) || 0);
  document.getElementById('calcEntryDue').textContent = `৳${entryDue.toLocaleString()}`;
  document.getElementById('calcNewTotalDue').textContent = `৳${(st.due + entryDue).toLocaleString()}`;
  const fillBtn = document.getElementById('btnFillDue');
  if (fillBtn) {
    const show = typeof entryMode !== 'undefined' && entryMode === 'due' && st.due > 0;
    fillBtn.classList.toggle('hidden', !show);
    fillBtn.textContent = `পুরো বাকি জমা নিন: ৳${(st.due || 0).toLocaleString()}`;
  }
  refreshAutoInvoice();
  checkEntryWarnings();
}

function checkEntryWarnings() {
  const key = document.getElementById('inpRetailer').value;
  const st = key ? getRetailerStats(key) : { due: 0 };
  const inv = (document.getElementById('inpInvoice').value || '').trim();
  const saleAmt = Number(document.getElementById('inpSaleAmt').value) || 0;
  const cashPaid = (Number(document.getElementById('inpCashPaid').value) || 0) + (Number(document.getElementById('inpDiscount').value) || 0);
  const allowedMaxCash = Math.max(st.due, 0) + saleAmt;
  const warnings = [];
  if (inv && entries.some(e => e.invoiceNo && e.invoiceNo.toLowerCase() === inv.toLowerCase() && e.status !== 'Rejected')) {
    warnings.push(`🚫 ডুপ্লিকেট ইনভয়েস সতর্কতা: "${inv}" নম্বরটি ইতিমধ্যে ব্যবহৃত হয়েছে!`);
  }
  if (cashPaid > allowedMaxCash) {
    warnings.push(`⚠️ অতিরিক্ত জমা সতর্কতা (জমা + ছাড়): মোট পাওনা (৳${allowedMaxCash.toLocaleString()}) থেকে ৳${(cashPaid - allowedMaxCash).toLocaleString()} বেশি জমা হচ্ছে!`);
  }
  const box = document.getElementById('entryAlertBox');
  if (warnings.length) { box.innerHTML = warnings.map(w => `<div>${w}</div>`).join(''); box.classList.remove('hidden'); }
  else box.classList.add('hidden');
  return warnings;
}

let lastEntrySaveAt = 0;
function handleSaveEntry(ev) {
  ev.preventDefault();
  if (Date.now() - lastEntrySaveAt < 2000) return; // a second click on Save within 2 seconds is ignored
  if (!isAdminUser()) { alert('🚫 অনুমতি নেই: SR অ্যাকাউন্ট থেকে Sale, Qty বা Cash এন্ট্রি লক করা আছে। শুধুমাত্র Admin ইনপুট দিতে পারবেন।'); return; }
  const key = document.getElementById('inpRetailer').value;
  const r = retailers.find(x => x.lookupKey === key);
  if (!r) return alert('দয়া করে একটি রিটেইলার নির্বাচন করুন!');
  if (entryMode === 'due') {
    document.getElementById('inpQty').value = 0; document.getElementById('inpSaleAmt').value = 0;
    if (!(Number(document.getElementById('inpCashPaid').value) > 0) && !(Number(document.getElementById('inpDiscount').value) > 0)) return alert('Due Collection-এ জমার টাকা (৳) বা ছাড় লিখুন।');
  } else if (!(Number(document.getElementById('inpQty').value) > 0) && !(Number(document.getElementById('inpSaleAmt').value) > 0)) {
    return alert('Sale-এর পিস বা বিলের টাকা লিখুন। শুধু বাকি জমা নিতে চাইলে "+ Due Collection Only" চাপুন।');
  }
  const warnings = checkEntryWarnings();
  if (warnings.length && !confirm(`${warnings.join('\n')}\n\nতবুও কি এন্ট্রিটি সেভ করতে চান?`)) return;

  const admin = isAdminUser();
  const payload = {
    id: 'TXN-' + Date.now(), date: document.getElementById('inpDate').value, lookupKey: r.lookupKey,
    retailerId: r.id, dsr: r.dsr, retailerName: r.name, market: r.market,
    qty: Number(document.getElementById('inpQty').value) || 0,
    saleAmount: Number(document.getElementById('inpSaleAmt').value) || 0,
    cashPaid: Number(document.getElementById('inpCashPaid').value) || 0,
    invoiceNo: document.getElementById('inpInvoice').value.trim(),
    status: 'Approved', enteredBy: currentUser, approvedBy: currentUser,
    note: document.getElementById('inpNote').value.trim(),
    payMethod: document.getElementById('inpPayMethod').value || 'Cash',
    discount: Math.max(Number(document.getElementById('inpDiscount').value) || 0, 0)
  };
  // A sale is under the offer chosen above; a due collection is marked cash discount only when it carries a discount
  payload.offerType = entryMode === 'due' ? (payload.discount > 0 ? 'DISC' : 'OIL') : document.getElementById('inpOfferType').value === 'DISC' ? 'DISC' : 'OIL';
  if (entryMode !== 'due' && payload.offerType === 'OIL') payload.discount = 0;
  lastEntrySaveAt = Date.now();
  const saveBtn = ev.submitter || ev.target.querySelector('[type=submit]');
  entries.unshift(payload);
  localStorage.setItem('md_cache_entries', JSON.stringify(entries));
  setSyncStatus('Saving...', 'bg-amber-500');
  cfPost('/api/entry/save', payload).then(res => {
    if (res && !res.error) {
      setSyncStatus('● Cloudflare D1 Live', 'bg-emerald-600');
      if (typeof lvCelebrate === 'function') lvCelebrate([payload.qty > 0 && `+${payload.qty.toLocaleString()} পিস`, payload.saleAmount > 0 && `৳${payload.saleAmount.toLocaleString()} বিক্রি`, payload.cashPaid > 0 && `৳${payload.cashPaid.toLocaleString()} জমা`].filter(Boolean), saveBtn, true);
      return;
    }
    // The server did not keep it: take it off the page too and say why
    entries = entries.filter(x => x.id !== payload.id);
    localStorage.setItem('md_cache_entries', JSON.stringify(entries));
    setSyncStatus('● Save Failed', 'bg-rose-600');
    refreshAllUI();
    alert('⚠️ এন্ট্রি সেভ হয়নি: ' + ((res && res.error) || 'Network error') + '\n\nআবার চেষ্টা করুন।');
  });
  document.getElementById('inpQty').value = 0; document.getElementById('inpSaleAmt').value = 0; document.getElementById('inpCashPaid').value = 0; document.getElementById('inpDiscount').value = 0; document.getElementById('inpNote').value = '';
  refreshAllUI();
  if (window._printAfterSave) showMemo(payload.id);
  showLastEntryWA(payload.id, document.getElementById('chkAutoWA')?.checked);
}

function renderKPIs() {
  const rList = getScopedRetailers();
  const eList = getScopedEntries();
  const approved = eList.filter(e => e.status === 'Approved');
  const kSrs = isAdminUser() ? FP_SRS : [getUserObj().dsr];
  const totTarget = kSrs.reduce((s, sr) => s + srMonthTarget(sr), 0);
  const monthSold = kSrs.reduce((s, sr) => s + srMonthSold(sr), 0);
  const totSold = approved.reduce((s, e) => s + e.qty, 0);
  const totSale = approved.reduce((s, e) => s + e.saleAmount, 0);
  const totCash = approved.reduce((s, e) => s + e.cashPaid, 0);
  const totDisc = sumOf(approved, discOf);
  let maxAge = 0;
  rList.forEach(r => { const st = getRetailerStats(r.lookupKey); if (st.due > 0 && st.dueAge > maxAge) maxAge = st.dueAge; });

  document.getElementById('kpiTarget').textContent = `${totTarget.toLocaleString()} Pcs`;
  document.getElementById('kpiShops').textContent = `${monthLabelBn()} মাস • ${rList.length} Retailers`;
  document.getElementById('kpiSold').textContent = `${monthSold.toLocaleString()} Pcs`; // this month, so Target − Sold = Remaining
  document.getElementById('kpiRem').textContent = `${Math.max(totTarget - monthSold, 0).toLocaleString()} Pcs`;
  document.getElementById('kpiAchPct').textContent = `${totTarget ? ((monthSold / totTarget) * 100).toFixed(1) : 0}% Achieved (এই মাসে ${monthSold.toLocaleString()} পিস)`;
  document.getElementById('kpiSaleAmt').textContent = `৳${totSale.toLocaleString()}`;
  document.getElementById('kpiCashAmt').textContent = `Cash: ৳${totCash.toLocaleString()}` + (totDisc ? ` • ছাড়: ৳${totDisc.toLocaleString()}` : '');
  // Due = what shops still owe (sum of each shop's positive balance, same as the home page and the due list). A shop that paid extra is an advance, shown apart.
  let totDue = 0, totAdvance = 0;
  rList.forEach(r => { const d = getRetailerStats(r.lookupKey).due; if (d > 0) totDue += d; else totAdvance -= d; });
  const totCollected = totCash;
  document.getElementById('kpiDueAmt').textContent = `৳${totDue.toLocaleString()}`;
  document.getElementById('kpiCollectAmt').textContent = `৳${totCollected.toLocaleString()}`;
  document.getElementById('kpiCollectPct').textContent = `${totDisc ? 'Cash ÷ Sale' : 'Sale − Due'} • ${totSale ? ((totCollected / totSale) * 100).toFixed(1) : '0.0'}%`;
  document.getElementById('kpiMaxAge').textContent = `Max Due Age: ${maxAge}d` + (totAdvance ? ` • অগ্রিম ৳${totAdvance.toLocaleString()}` : '');
  const pendEl = document.getElementById('kpiPendingQty');
  if (pendEl) pendEl.textContent = `${approved.length} Entries`;

  const allCompanySold = incQty(entries.filter(e => e.status === 'Approved'));
  const myIncQty = incQty(approved);
  if (currentUser === 'MAMUN' || currentUser === 'CHANDAN') {
    document.getElementById('kpiIncLabel').textContent = `${currentUser} Incentive (৳0.30/Pc)`;
    document.getElementById('kpiIncAmt').textContent = `৳${(allCompanySold * 0.30).toLocaleString(undefined, {minimumFractionDigits: 2})}`;
    document.getElementById('kpiIncSub').textContent = `Company Sold: ${allCompanySold} Pcs (ছাড়ের বিক্রি বাদে)`;
  } else if (currentUser === 'ADMIN') {
    document.getElementById('kpiIncLabel').textContent = `Total SR Incentive (৳2/Pc)`;
    document.getElementById('kpiIncAmt').textContent = `৳${(allCompanySold * 2).toLocaleString()}`;
    document.getElementById('kpiIncSub').textContent = `Mamun & Chandan: ৳${(allCompanySold * 0.30).toFixed(2)} each`;
  } else {
    document.getElementById('kpiIncLabel').textContent = `My Incentive (৳2.00/Pc)`;
    document.getElementById('kpiIncAmt').textContent = `৳${(myIncQty * 2).toLocaleString()}`;
    document.getElementById('kpiIncSub').textContent = `Approved Sold: ${myIncQty} Pcs` + (totSold > myIncQty ? ` (ছাড়ের ${totSold - myIncQty} পিস বাদ)` : '');
  }
}

const RECENT_PAGE = 50;
let recentLimit = RECENT_PAGE;
function resetRecentPaging() { recentLimit = RECENT_PAGE; renderRecentEntries(); }
function showMoreRecent() { recentLimit += RECENT_PAGE; renderRecentEntries(); }
// Newest first: by date, then by when the entry was made
const byNewest = (a, b) => (b.date || '').localeCompare(a.date || '') || String(b.id).localeCompare(String(a.id));
const byOldest = (a, b) => -byNewest(a, b);

function renderRecentEntries() {
  const q = (document.getElementById('recentSearch')?.value || '').toLowerCase().trim();
  const sr = document.getElementById('recentSr')?.value || 'ALL';
  const from = document.getElementById('recentFrom')?.value || '';
  const to = document.getElementById('recentTo')?.value || '';
  const list = getScopedEntries().filter(e =>
    (sr === 'ALL' || e.dsr === sr) && (!from || e.date >= from) && (!to || e.date <= to) &&
    (!q || `${e.retailerName} ${e.invoiceNo} ${e.market || ''} ${e.lookupKey}`.toLowerCase().includes(q))
  ).sort(byNewest);
  const counted = list.filter(e => e.status === 'Approved');
  const sumQty = counted.reduce((s, e) => s + e.qty, 0), sumSale = counted.reduce((s, e) => s + e.saleAmount, 0), sumCash = counted.reduce((s, e) => s + e.cashPaid, 0), sumDisc = sumOf(counted, discOf);
  document.getElementById('recentSummary').innerHTML =
    `মোট ${list.length} টি এন্ট্রি • Qty: <strong>${sumQty.toLocaleString()}</strong> Pcs • Sale: <strong class="text-blue-700">৳${sumSale.toLocaleString()}</strong> • Paid: <strong class="text-emerald-700">৳${sumCash.toLocaleString()}</strong>${sumDisc ? ` • ছাড়: <strong class="text-fuchsia-700">৳${sumDisc.toLocaleString()}</strong>` : ''} • Due: <strong class="text-rose-600">৳${(sumSale - sumCash - sumDisc).toLocaleString()}</strong>` +
    (sumCash ? ` <span class="text-slate-500">(${methodSplitText(counted)})</span>` : '') +
    (list.length > recentLimit ? ` <span class="text-slate-400">(প্রথম ${recentLimit} টি দেখানো হচ্ছে)</span>` : '');
  const moreBtn = document.getElementById('recentMoreBtn');
  if (moreBtn) moreBtn.classList.toggle('hidden', list.length <= recentLimit);
  document.getElementById('recentEntryBody').innerHTML = list.slice(0, recentLimit).map(e => `
    <tr class="border-b hover:bg-slate-50">
      <td class="p-2">${e.date}</td><td class="p-2 font-bold text-blue-800">${e.invoiceNo}</td><td class="p-2 font-bold">${e.dsr}</td><td class="p-2"><button type="button" onclick="openLedgerModal('${jq(e.lookupKey)}')" class="text-left hover:underline">${e.retailerName}</button></td>
      <td class="p-2 text-right font-bold">${e.qty}${isDiscSale(e) && e.qty ? '<div class="text-[10px] font-bold text-fuchsia-700">💸 ডিসকাউন্ট</div>' : ''}</td><td class="p-2 text-right">৳${e.saleAmount.toLocaleString()}</td><td class="p-2 text-right text-emerald-700 font-bold">৳${e.cashPaid.toLocaleString()}${e.cashPaid ? `<div class="text-[10px] font-semibold text-slate-500">${payLabel(e.payMethod)}</div>` : ''}${discOf(e) ? `<div class="text-[10px] font-bold text-fuchsia-700">ছাড় ৳${discOf(e).toLocaleString()}</div>` : ''}</td>
      <td class="p-2 text-center"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${e.status === 'Approved' ? 'bg-emerald-100 text-emerald-800' : (e.status === 'Rejected' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800')}">${e.status}</span></td>
      <td class="p-2 text-center space-x-1 whitespace-nowrap">
        <button onclick="showMemo('${e.id}')" class="row-btn">Memo</button>
        ${isAdminUser() ? `<button onclick="openEntryEditModal('${e.id}')" class="row-btn">Edit</button><button onclick="deleteEntry('${e.id}')" class="row-btn row-btn-danger">Delete</button>` : ''}
      </td>
    </tr>
  `).join('') || '<tr><td colspan="9" class="p-4 text-center text-slate-400">কোনো এন্ট্রি পাওয়া যায়নি</td></tr>';
}

function openEntryEditModal(id) {
  if (!isAdminUser()) return;
  const e = entries.find(x => x.id === id);
  if (!e) return;
  document.getElementById('editEntryId').value = e.id;
  document.getElementById('editEntryShop').textContent = `${e.retailerName} (${e.dsr})`;
  document.getElementById('editEntryDate').value = e.date || '';
  document.getElementById('editEntryInvoice').value = e.invoiceNo || '';
  document.getElementById('editEntryQty').value = e.qty || 0;
  document.getElementById('editEntrySale').value = e.saleAmount || 0;
  document.getElementById('editEntryCash').value = e.cashPaid || 0;
  document.getElementById('editEntryNote').value = e.note || '';
  document.getElementById('editEntryPayMethod').value = e.payMethod || 'Cash';
  document.getElementById('editEntryOfferType').value = isDiscSale(e) ? 'DISC' : 'OIL';
  document.getElementById('editEntryDiscount').value = discOf(e);
  document.getElementById('editEntryShopSearch').value = '';
  fillEditRetailerOptions(e.lookupKey);
  document.getElementById('entryEditModal').classList.remove('hidden');
}

function fillEditRetailerOptions(selectedKey) {
  const sel = document.getElementById('editEntryRetailer');
  const keep = selectedKey || sel.value;
  const q = (document.getElementById('editEntryShopSearch').value || '').toLowerCase();
  let list = retailers.filter(r => !q || r.lookupKey.toLowerCase().includes(q) || (r.market || '').toLowerCase().includes(q));
  const cur = retailers.find(r => r.lookupKey === keep);
  if (cur && !list.includes(cur)) list = [cur, ...list];
  sel.innerHTML = list.map(r => `<option value="${esc(r.lookupKey)}">${esc(r.lookupKey)} — ${esc(r.market || '')}</option>`).join('');
  if (keep) sel.value = keep;
}

function closeEntryEditModal() { document.getElementById('entryEditModal').classList.add('hidden'); }

async function handleSaveEntryEdit(ev) {
  ev.preventDefault();
  if (!isAdminUser()) return;
  const id = document.getElementById('editEntryId').value;
  const idx = entries.findIndex(x => x.id === id);
  if (idx === -1) return;
  const changes = {
    date: document.getElementById('editEntryDate').value,
    invoiceNo: document.getElementById('editEntryInvoice').value.trim(),
    qty: Number(document.getElementById('editEntryQty').value) || 0,
    saleAmount: Number(document.getElementById('editEntrySale').value) || 0,
    cashPaid: Number(document.getElementById('editEntryCash').value) || 0,
    status: 'Approved',
    note: document.getElementById('editEntryNote').value.trim(),
    payMethod: document.getElementById('editEntryPayMethod').value || 'Cash',
    offerType: document.getElementById('editEntryOfferType').value === 'DISC' ? 'DISC' : 'OIL',
    discount: Math.max(Number(document.getElementById('editEntryDiscount').value) || 0, 0)
  };
  const shop = retailers.find(r => r.lookupKey === document.getElementById('editEntryRetailer').value);
  if (shop && shop.lookupKey !== entries[idx].lookupKey) {
    Object.assign(changes, { lookupKey: shop.lookupKey, retailerId: shop.id, dsr: shop.dsr, retailerName: shop.name, market: shop.market });
  }
  setSyncStatus('Saving...', 'bg-amber-500');
  const res = await cfPost('/api/entry/update', { entryId: id, ...changes, actor: currentUser });
  if (!res || res.error) { setSyncStatus('● Save Failed', 'bg-rose-600'); return alert('সেভ হয়নি: ' + ((res && res.error) || 'Network error')); }
  entries[idx] = { ...entries[idx], ...changes };
  localStorage.setItem('md_cache_entries', JSON.stringify(entries));
  setSyncStatus('● Cloudflare D1 Live', 'bg-emerald-600');
  closeEntryEditModal();
  refreshAllUI();
}

async function deleteEntry(id) {
  if (!isAdminUser()) return;
  const e = entries.find(x => x.id === id);
  if (!e) return;
  if (!confirm(`এই এন্ট্রিটি স্থায়ীভাবে ডিলিট করবেন?\n\n${e.date} • ${e.invoiceNo} • ${e.retailerName}\nQty: ${e.qty} • Sale: ৳${e.saleAmount} • Paid: ৳${e.cashPaid}`)) return;
  setSyncStatus('Deleting...', 'bg-amber-500');
  const res = await cfPost('/api/entry/delete', { entryId: id, actor: currentUser });
  if (!res || res.error) { setSyncStatus('● Delete Failed', 'bg-rose-600'); return alert('ডিলিট হয়নি: ' + ((res && res.error) || 'Network error')); }
  entries = entries.filter(x => x.id !== id);
  localStorage.setItem('md_cache_entries', JSON.stringify(entries));
  setSyncStatus('● Cloudflare D1 Live', 'bg-emerald-600');
  refreshAllUI();
}

function renderSrMyTarget() {
  const box = document.getElementById('srMyTargetBox');
  if (!box) return;
  if (isAdminUser()) { box.classList.add('hidden'); return; }
  const u = getUserObj();
  const tgt = srMonthTarget(u.dsr);
  const app = getScopedEntries().filter(e => e.status === 'Approved');
  const sold = srMonthSold(u.dsr);
  const bill = app.reduce((s, e) => s + e.saleAmount, 0);
  const cash = app.reduce((s, e) => s + e.cashPaid, 0);
  const disc = sumOf(app, discOf);
  const pct = tgt ? Math.min((sold / tgt) * 100, 100) : 0;
  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="flex justify-between items-center">
      <span class="font-extrabold text-base text-[#0E2A47]">🎯 আমার টার্গেট — ${u.dsr} <span class="text-xs font-semibold text-slate-500">(${monthLabelBn()})</span></span>
      <span class="text-xs font-bold bg-blue-100 text-blue-900 px-2 py-0.5 rounded">${pct.toFixed(1)}% Done</span>
    </div>
    <div class="w-full bg-slate-200 h-3 rounded-full overflow-hidden"><div class="bg-emerald-600 h-full" style="width:${pct}%"></div></div>
    <div class="grid grid-cols-3 gap-2 text-xs pt-1">
      <div>Target: <strong>${tgt} Pcs</strong></div><div>Sold: <strong class="text-emerald-700">${sold} Pcs</strong></div><div>বাকি: <strong>${Math.max(tgt - sold, 0)} Pcs</strong></div>
      <div>Bill: <strong>৳${bill.toLocaleString()}</strong></div><div>Cash: <strong class="text-emerald-700">৳${cash.toLocaleString()}</strong>${discNote(disc)}</div><div>Due: <strong class="text-rose-600">৳${srDueOf(u.dsr).toLocaleString()}</strong></div>
    </div>`;
}

function decideEntry(id, status) {
  const idx = entries.findIndex(e => e.id === id);
  if (idx === -1) return;
  entries[idx].status = status; entries[idx].approvedBy = currentUser;
  localStorage.setItem('md_cache_entries', JSON.stringify(entries));
  cfPost('/api/entry/status', { entryId: id, status, adminId: currentUser });
  refreshAllUI();
}
