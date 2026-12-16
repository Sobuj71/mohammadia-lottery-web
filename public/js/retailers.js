// Add / edit / transfer / delete a retailer, recycle bin, incentives, SR summary and leaderboard
// Part of the portal page (index.html); the files load in order and share one set of names.

function openRetailerModal(lookupKey) {
  if (!isAdminUser()) return;
  const prev = document.getElementById('retPhotoPreview');
  if (lookupKey) {
    const r = retailers.find(x => x.lookupKey === lookupKey);
    if (!r) return;
    document.getElementById('retailerModalTitle').textContent = 'রিটেইলার, টার্গেট ও ছবি এডিট করুন';
    document.getElementById('retRowIndex').value = r.rowIndex || '';
    document.getElementById('retSl').value = r.sl || '';
    document.getElementById('retDsr').value = r.dsr;
    document.getElementById('retCode').value = r.id || '';
    document.getElementById('retName').value = r.name;
    document.getElementById('retMarket').value = r.market;
    document.getElementById('retTarget').value = r.target;
    document.getElementById('retOwner').value = r.owner || '';
    document.getElementById('retBkash').value = r.bkash || '';
    document.getElementById('retPhotoUrl').value = r.photoUrl || '';
    if (r.photoUrl) { prev.src = r.photoUrl; prev.classList.remove('hidden'); } else prev.classList.add('hidden');
    editingRetailerKey = r.lookupKey;
    const sel = document.getElementById('retDsr');
    document.getElementById('retTransferTo').innerHTML = [...sel.options].map(o => o.value).filter(v => v !== normSr(r.dsr))
      .map(v => `<option value="${v}">${v}</option>`).join('');
    sel.disabled = true; sel.title = 'SR বদলাতে নিচের "অন্য SR-এ ট্রান্সফার" ব্যবহার করুন';
    document.getElementById('retAdminActions').classList.remove('hidden');
  } else {
    editingRetailerKey = null;
    document.getElementById('retDsr').disabled = false; document.getElementById('retDsr').title = '';
    document.getElementById('retAdminActions').classList.add('hidden');
    document.getElementById('retailerModalTitle').textContent = 'নতুন রিটেইলার যুক্ত করুন';
    document.getElementById('retRowIndex').value = ''; document.getElementById('retSl').value = '';
    fillSrSelects(); document.getElementById('retDsr').value = FP_SRS[0] || ''; document.getElementById('retCode').value = '';
    document.getElementById('retName').value = ''; document.getElementById('retMarket').value = '';
    document.getElementById('retTarget').value = 25; document.getElementById('retOwner').value = '';
    document.getElementById('retBkash').value = ''; document.getElementById('retPhotoUrl').value = '';
    prev.classList.add('hidden');
  }
  document.getElementById('retailerModal').classList.remove('hidden');
}

let editingRetailerKey = null;

function shopSummary(key) {
  const list = entries.filter(e => e.lookupKey === key);
  const st = getRetailerStats(key);
  return { n: list.length, pcs: list.reduce((s, e) => s + e.qty, 0), sale: list.reduce((s, e) => s + e.saleAmount, 0), due: st.due || 0,
    wins: lotteryWinners.filter(w => w.lookupKey === key).length, name: st.name, dsr: st.dsr };
}

async function transferRetailer() {
  const key = editingRetailerKey; if (!key || !isAdminUser()) return;
  const to = document.getElementById('retTransferTo').value; if (!to) return;
  const x = shopSummary(key);
  if (!confirm(`"${x.name}" দোকানটি ${x.dsr} থেকে ${to}-এর নামে ট্রান্সফার হবে।\n\nসাথে যাবে: ${x.n} টি এন্ট্রি (${x.pcs} পিস), বিক্রি ৳${x.sale.toLocaleString()}, বাকি ৳${x.due.toLocaleString()}${x.wins ? `, ${x.wins} টি লটারি` : ''}।\n\nএরপর এই দোকানের সব হিসাব (টার্গেট, বিক্রি, জমা, বাকি, ইনসেনটিভ) ${to}-এর হিসাবে দেখাবে। ট্রান্সফার করবেন?`)) return;
  setSyncStatus('Transferring...', 'bg-amber-500');
  const res = await cfPost('/api/retailer/transfer', { lookupKey: key, toSr: to });
  if (!res || res.error) { setSyncStatus('● Save Failed', 'bg-rose-600'); return alert('ট্রান্সফার হয়নি: ' + ((res && res.error) || 'Network error')); }
  closeRetailerModal();
  await loadPortalState();
  alert(`✅ "${x.name}" এখন ${to}-এর দোকান। ${res.entries} টি এন্ট্রিও সাথে গেছে।`);
}

async function deleteRetailer() {
  const key = editingRetailerKey; if (!key || !isAdminUser()) return;
  const x = shopSummary(key);
  if (!confirm(`"${x.name}" (${x.dsr}) ডিলিট করবেন?\n\nসাথে ডিলিট হবে: ${x.n} টি এন্ট্রি (${x.pcs} পিস, বিক্রি ৳${x.sale.toLocaleString()}, বাকি ৳${x.due.toLocaleString()})${x.wins ? `, ${x.wins} টি লটারি` : ''} ও অফার গিফটের হিসাব।\n\nসব রিসাইকেল বিনে থাকবে — ভুল হলে মেনু → 🗑️ রিসাইকেল বিন থেকে ফেরত আনা যাবে।`)) return;
  setSyncStatus('Deleting...', 'bg-amber-500');
  const res = await cfPost('/api/retailer/delete', { lookupKey: key });
  if (!res || res.error) { setSyncStatus('● Save Failed', 'bg-rose-600'); return alert('ডিলিট হয়নি: ' + ((res && res.error) || 'Network error')); }
  closeRetailerModal();
  await loadPortalState();
  alert(`🗑️ "${x.name}" রিসাইকেল বিনে গেছে।`);
}

async function openRecycleBin() {
  if (!isAdminUser()) return;
  const box = document.getElementById('recycleList');
  box.innerHTML = '<div class="text-slate-500 p-2">Loading...</div>';
  document.getElementById('recycleModal').classList.remove('hidden');
  const res = await cfGet('/api/recycle/list');
  if (!res || res.error) { box.innerHTML = `<div class="text-rose-600 p-2">${esc((res && res.error) || 'Error')}</div>`; return; }
  const items = res.items || [];
  document.getElementById('btnEmptyBin').classList.toggle('hidden', !items.length);
  box.innerHTML = items.length ? items.map(it => `
    <div class="border rounded-xl p-3 space-y-1.5">
      <div class="flex justify-between gap-2">
        <div><div class="font-bold text-sm text-[#0E2A47]">${esc((it.winner && it.winner.name) || it.name || it.title)}</div>
          <div class="text-slate-500">${esc((it.winner && it.winner.dsr) || it.dsr || '')} • ${esc((it.winner && it.winner.market) || it.market || '')}</div></div>
        <div class="text-right text-[10px] text-slate-500">ডিলিট: ${new Date(it.deletedAt).toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}<br>by ${esc(it.deletedBy || '')}</div>
      </div>
      ${it.winner ? `<div class="text-slate-600">🎰 লটারি বিজয়ী • ${esc(it.winner.date)}${it.winner.tier ? ' • ' + esc(it.winner.tier) : ''} • 🎁 ${esc(it.winner.prize)} • ${esc(it.winner.status)}</div>` : `<div class="text-slate-600">${it.entries} এন্ট্রি • ${it.pcs} পিস • বিক্রি ৳${Number(it.sale).toLocaleString()} • জমা ৳${Number(it.paid).toLocaleString()}${it.winners ? ` • ${it.winners} লটারি` : ''}</div>`}
      <div class="flex gap-2 pt-1">
        <button onclick="restoreRecycle('${jq(it.id)}')" class="flex-1 bg-[#12A150] hover:bg-[#0E8A44] text-white font-bold py-1.5 rounded-lg">↩️ ফেরত আনুন</button>
        <button onclick="purgeRecycle('${jq(it.id)}')" class="flex-1 border-2 border-rose-200 text-rose-700 hover:bg-rose-50 font-bold py-1.5 rounded-lg">❌ স্থায়ী ডিলিট</button>
      </div>
    </div>`).join('') : '<div class="text-center text-slate-500 py-8">🗑️ রিসাইকেল বিন খালি</div>';
}

async function restoreRecycle(id) {
  const res = await cfPost('/api/recycle/restore', { id });
  if (res && res.error === 'WINNER_EXISTS') return alert('ওই তারিখে এখন অন্য একজন বিজয়ী আছে। আগে তাকে ডিলিট করুন, তারপর ফেরত আনুন।');
  if (!res || res.error) return alert('ফেরত আনা যায়নি: ' + ((res && res.error) || 'Network error'));
  await loadPortalState(); openRecycleBin();
  alert(res.kind === 'winner' ? '✅ লটারি বিজয়ী ফিরে এসেছে।' : '✅ ফেরত আনা হয়েছে, সব হিসাব আগের মতো আছে।');
}

async function purgeRecycle(id) {
  if (!confirm(id ? 'এটি স্থায়ীভাবে মুছে যাবে, আর কখনো ফেরত আনা যাবে না। নিশ্চিত?' : 'রিসাইকেল বিনের সব কিছু স্থায়ীভাবে মুছে যাবে, আর কখনো ফেরত আনা যাবে না। নিশ্চিত?')) return;
  const res = await cfPost('/api/recycle/purge', id ? { id } : { all: true });
  if (!res || res.error) return alert('মোছা যায়নি: ' + ((res && res.error) || 'Network error'));
  openRecycleBin();
}

function closeRetailerModal() { document.getElementById('retailerModal').classList.add('hidden'); }

function handleSaveRetailer(ev) {
  ev.preventDefault();
  if (!isAdminUser()) return;
  const item = {
    rowIndex: document.getElementById('retRowIndex').value ? Number(document.getElementById('retRowIndex').value) : null,
    sl: document.getElementById('retSl').value ? Number(document.getElementById('retSl').value) : null,
    dsr: document.getElementById('retDsr').value, id: document.getElementById('retCode').value.trim(),
    name: document.getElementById('retName').value.trim(), market: document.getElementById('retMarket').value.trim(),
    target: Number(document.getElementById('retTarget').value) || 0, owner: document.getElementById('retOwner').value.trim(),
    bkash: document.getElementById('retBkash').value.trim(), photoUrl: document.getElementById('retPhotoUrl').value.trim()
  };
  // When editing, keep the original key so the retailer's existing sales stay linked
  const existing = item.rowIndex ? retailers.find(x => x.rowIndex === item.rowIndex) : null;
  item.lookupKey = existing ? existing.lookupKey : `${item.name} [${item.dsr} - ${item.id || 'NO-ID'}]`;
  if (!existing && retailers.some(x => x.lookupKey === item.lookupKey)) return alert('এই নাম, SR ও কোডের রিটেইলার আগে থেকেই আছে!');
  setSyncStatus('Saving Retailer...', 'bg-amber-500');
  cfPost('/api/retailer/upsert', { item, actor: currentUser }).then(res => {
    if (!res || res.error) { setSyncStatus('● Save Failed', 'bg-rose-600'); return alert('সেভ হয়নি: ' + ((res && res.error) || 'Network error')); }
    const idx = retailers.findIndex(x => x.lookupKey === item.lookupKey || (x.rowIndex === item.rowIndex && item.rowIndex));
    if (idx >= 0) retailers[idx] = { ...retailers[idx], ...item };
    else retailers.push({ ...item, sl: retailers.length + 1, rowIndex: 5 + retailers.length });
    localStorage.setItem('md_cache_retailers', JSON.stringify(retailers));
    setSyncStatus('● Cloudflare D1 Live', 'bg-emerald-600');
    closeRetailerModal();
    refreshAllUI();
  });
}

function quickCollectDue(lookupKey, dueAmt) {
  switchTab('entry');
  document.getElementById('inpRetailer').value = lookupKey;
  onSelectRetailer();
  if (dueAmt > 0) { setEntryMode('due'); document.getElementById('inpCashPaid').value = dueAmt; updateLiveCalc(); }
}

function getRecipientPaid(name) { return payouts.filter(p => p.recipient === name).reduce((s, p) => s + (Number(p.amount) || 0), 0); }

function renderIncentives() {
  const admin = isAdminUser();
  const u = getUserObj();
  const allCompanySold = incQty(entries.filter(e => e.status === 'Approved'));

  if (admin) {
    const admins = currentUser === 'MAMUN' ? ['MAMUN'] : (currentUser === 'CHANDAN' ? ['CHANDAN'] : ['MAMUN', 'CHANDAN']);
    document.getElementById('managerIncentiveCards').innerHTML = admins.map(name => {
      const earned = allCompanySold * 0.30;
      const paid = getRecipientPaid(name);
      const payable = Math.max(earned - paid, 0);
      return `
        <div class="border border-amber-300 bg-amber-50/70 rounded-xl p-4 flex justify-between items-center">
          <div>
            <div class="text-xs font-bold text-amber-900">👑 ${name} (৳0.30/Pc)</div>
            <div class="text-lg font-extrabold text-[#0E2A47]">Earned: ৳${earned.toFixed(2)}</div>
            <div class="text-xs text-slate-700">Paid: ৳${paid.toFixed(2)} • Payable: ৳${payable.toFixed(2)}</div>
          </div>
          <button onclick="recordPayout('${name}', ${payable.toFixed(2)})" class="bg-[#1E6FD9] text-white text-xs font-bold px-3 py-1.5 rounded-lg">+ Pay</button>
        </div>
      `;
    }).join('');
  }

  const srs = admin ? FP_SRS : [u.dsr];
  document.getElementById('incentiveLedgerBody').innerHTML = srs.map(sr => {
    const list = entries.filter(e => e.dsr === sr && e.status === 'Approved');
    const sold = incQty(list), discPcs = sumOf(list, e => e.qty) - sold;
    const earned = sold * 2;
    const paid = getRecipientPaid(sr);
    const payable = Math.max(earned - paid, 0);
    return `
      <tr class="border-b">
        <td class="p-2 font-extrabold text-[#0E2A47]">${sr}</td>
        <td class="p-2 text-right font-bold">${sold.toLocaleString()} Pcs${discPcs ? `<div class="text-[10px] font-normal text-fuchsia-700">ছাড়ের ${discPcs.toLocaleString()} পিস বাদ</div>` : ''}</td>
        <td class="p-2 text-right font-bold text-blue-800">৳${earned.toLocaleString()}</td>
        <td class="p-2 text-right text-emerald-700 font-bold">৳${paid.toLocaleString()}</td>
        <td class="p-2 text-right font-extrabold text-rose-600">৳${payable.toLocaleString()}</td>
        <td class="p-2 text-center">${admin ? `<button onclick="recordPayout('${sr}', ${payable})" class="bg-[#1E6FD9] text-white px-2 py-0.5 rounded font-bold">+ Pay</button>` : '-'}</td>
      </tr>
    `;
  }).join('');

  const scopedPayouts = admin ? payouts : payouts.filter(p => p.recipient === u.dsr);
  document.getElementById('payoutHistoryBody').innerHTML = scopedPayouts.slice().reverse().map(p => `
    <tr class="border-b">
      <td class="p-2">${p.date}</td><td class="p-2 font-bold">${p.recipient}</td>
      <td class="p-2 text-right font-bold text-emerald-700">৳${Number(p.amount).toLocaleString()}</td>
      <td class="p-2">${p.paidBy}</td><td class="p-2">${p.note || '-'}</td>
    </tr>
  `).join('') || '<tr><td colspan="5" class="p-3 text-center text-slate-400">কোনো পেমেন্ট রেকর্ড নেই</td></tr>';
}

function recordPayout(recipient, suggestedAmt) {
  if (!isAdminUser()) return;
  const val = prompt(`${recipient}-কে কত টাকা ইনসেনটিভ পেমেন্ট দিচ্ছেন?`, suggestedAmt);
  if (!val || isNaN(val) || Number(val) <= 0) return;
  const note = prompt('নোট:', 'Incentive Payment') || '';
  const item = { id: 'PAY-' + Date.now(), date: todayBD(), recipient, amount: Number(val), paidBy: currentUser, note };
  payouts.push(item);
  localStorage.setItem('md_cache_payouts', JSON.stringify(payouts));
  cfPost('/api/payout/save', { payout: item }).then(res => { if (res && !res.error && typeof lvCelebrate === 'function') lvCelebrate([`৳${item.amount.toLocaleString()} ইনসেনটিভ`], null, false); });
  renderIncentives();
}

function handleMonthArchive() {
  if (!isAdminUser()) return;
  const label = prompt('কোন মাসের আর্কাইভ হিসেবে সেভ করবেন?', new Date().toISOString().slice(0, 7).replace('-', '_'));
  if (!label || !confirm(`'${label}' আর্কাইভে পুরানো এন্ট্রি নিয়ে রিসেট করবেন?`)) return;
  if (typeof google !== 'undefined' && google.script && google.script.run) {
    entries = []; localStorage.setItem('md_cache_entries', '[]');
    google.script.run.withSuccessHandler(() => loadFromGoogleSheet()).archiveAndResetMonth(label, currentUser);
  } else {
    // On Cloudflare there is no server-side archive yet: don't pretend to wipe entries (they would come back on refresh)
    alert('মাসিক আর্কাইভ এই সার্ভারে এখনো চালু নেই। কোনো এন্ট্রি মুছে ফেলা হয়নি।\nরিপোর্ট রাখতে CSV বাটন দিয়ে ডাউনলোড করে নিন।');
  }
}

function exportCSVReport() {
  const rows = getScopedRetailers().map(r => getRetailerStats(r.lookupKey));
  const csvLines = [['SR', 'Retailer ID', 'Retailer Name', 'Market', 'Target', 'Sold', 'Sale', 'Paid', 'Due'].join(',')];
  rows.forEach(x => csvLines.push([x.dsr, x.id, `"${x.name}"`, `"${x.market}"`, x.target, x.soldQty, x.saleAmt, x.cashPaid, x.due].join(',')));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' }));
  a.download = `Mohammadia_Digital_${currentUser}.csv`;
  a.click();
}

function renderSRLeaderboardAndRecovery() {
  const admin = isAdminUser();
  const u = getUserObj();
  const srs = admin ? FP_SRS : [u.dsr];

  const ranked = srs.map(sr => {
    const tgt = srMonthTarget(sr);
    const app = entries.filter(e => e.dsr === sr && e.status === 'Approved');
    const sold = srMonthSold(sr);
    const bill = app.reduce((s, e) => s + e.saleAmount, 0);
    const cash = app.reduce((s, e) => s + e.cashPaid, 0);
    const disc = sumOf(app, discOf);
    const lotWins = lotteryWinners.filter(w => w.dsr === sr).length;
    const achPct = tgt ? (sold / tgt) * 100 : 0;
    const colPct = bill > 0 ? Math.min(((cash + disc) / bill) * 100, 100) : 100;
    return { sr, tgt, sold, bill, cash, due: bill - cash - disc, lotWins, achPct, colPct };
  }).sort((a, b) => b.achPct - a.achPct);

  document.getElementById('srLeaderboardBox').innerHTML = ranked.map((item, idx) => `
    <div class="bg-white border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2">
      <div>
        <div class="font-semibold text-[#0E2A47] flex items-center gap-2"><span class="w-6 h-6 rounded-md ${idx === 0 ? 'bg-[#1E6FD9] text-white' : 'bg-slate-100 text-slate-600'} text-xs tnum inline-flex items-center justify-center">${idx + 1}</span>${item.sr} — <span class="text-emerald-700">${item.achPct.toFixed(1)}% Target</span></div>
        <div class="text-[11px] text-slate-600">Sold: <strong>${item.sold}</strong>/${item.tgt} • Collection: <strong>${item.colPct.toFixed(0)}%</strong> • Lottery Wins: <strong>${item.lotWins}</strong></div>
      </div>
      <div class="text-right text-[11px] font-bold text-rose-600">Due: ৳${item.due.toLocaleString()}</div>
    </div>
  `).join('');

  const dueHolders = getScopedRetailers()
    .map(r => getRetailerStats(r.lookupKey))
    .filter(st => st.oil > 0 && st.due > 0)
    .sort((a, b) => b.due - a.due);

  document.getElementById('dueRecoveryListBox').innerHTML = dueHolders.length
    ? dueHolders.map(st => `
        <div class="bg-white border border-rose-200 rounded-xl p-2.5 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="font-bold text-[#0E2A47] truncate">${st.name} <span class="text-slate-500">(${st.dsr})</span></div>
            <div class="text-[11px] text-blue-800 font-semibold">${st.slab} (${giftText(st.oil)}) • বকেয়া: <span class="text-rose-600 font-extrabold">৳${st.due.toLocaleString()}</span></div>
          </div>
          <button onclick="sendRetailerWA('${jq(st.lookupKey)}')" class="bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 rounded-lg font-bold shrink-0">📲 Remind</button>
        </div>
      `).join('')
    : '<div class="text-slate-500 text-center py-4">স্ল্যাব পূর্ণ হয়ে বকেয়া বাকি আছে এমন কোনো দোকান নেই।</div>';
}

function renderSRSummary() {
  const admin = isAdminUser();
  const u = getUserObj();
  const srs = admin ? FP_SRS : [u.dsr];
  document.getElementById('srSummaryCards').innerHTML = srs.map(sr => {
    const tgt = srMonthTarget(sr);
    const app = entries.filter(e => e.dsr === sr && e.status === 'Approved');
    const sold = srMonthSold(sr);
    const bill = app.reduce((s, e) => s + e.saleAmount, 0);
    const cash = app.reduce((s, e) => s + e.cashPaid, 0);
    const disc = sumOf(app, discOf);
    const pct = tgt ? Math.min((sold / tgt) * 100, 100) : 0;
    return `
      <div class="border border-slate-200 rounded-xl p-4 space-y-2">
        <div class="flex justify-between items-center"><span class="font-extrabold text-base text-[#0E2A47]">${sr} <span class="text-xs font-semibold text-slate-500">(${monthLabelBn()})</span></span><span class="text-xs font-bold bg-blue-100 text-blue-900 px-2 py-0.5 rounded">${pct.toFixed(1)}% Done</span></div>
        <div class="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden"><div class="bg-emerald-600 h-full" style="width:${pct}%"></div></div>
        <div class="grid grid-cols-3 gap-2 text-xs pt-1">
          <div>Target: <strong>${tgt}</strong></div><div>Sold: <strong class="text-emerald-700">${sold}</strong></div><div>Rem: <strong>${Math.max(tgt - sold, 0)}</strong></div>
          <div>Bill: <strong>৳${bill.toLocaleString()}</strong></div><div>Cash: <strong class="text-emerald-700">৳${cash.toLocaleString()}</strong>${discNote(disc)}</div><div>Due: <strong class="text-rose-600">৳${(bill - cash - disc).toLocaleString()}</strong></div>
        </div>
      </div>
    `;
  }).join('');

  renderSRLeaderboardAndRecovery();

  if (admin) {
    document.getElementById('auditTableBody').innerHTML = audits.map(a => `
      <tr class="border-b"><td class="p-2">${a.time}</td><td class="p-2 font-bold">${a.actor}</td><td class="p-2 font-bold text-blue-800">${a.action}</td><td class="p-2">${a.target}</td><td class="p-2">${a.details}</td></tr>
    `).join('') || '<tr><td colspan="5" class="p-3 text-center text-slate-400">কোনো Audit লগ নেই</td></tr>';
  }
}
