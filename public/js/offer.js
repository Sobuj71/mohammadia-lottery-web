// Oil offer slab gallery, gift stock and the offer table; shared helpers (esc, jq, saveSharedSetting)
// Part of the portal page (index.html); the files load in order and share one set of names.

// OFFER SLAB GALLERY & STOCK
function renderOfferSlabGallery(scopedRetailers) {
  const slabs = campaignSlabs().map((sl, i) => ({ key: slabPhotoKey(i), idx: i, title: `${BN_ORD[i]} স্ল্যাব (${sl.pcs} পিস)`, gift: giftText(sl.qty) }));
  document.getElementById('offerSlabGallery').innerHTML = slabs.map(s => {
    const count = scopedRetailers.filter(x => x.slabIdx === s.idx).length;
    const imgUrl = offerSlabPhotos[s.key] || '';
    const imgHtml = imgUrl ? `<img src="${imgUrl}" class="w-12 h-12 rounded-xl object-cover border border-white/30 shrink-0 bg-white" onerror="this.style.display='none'" />` : `<div class="w-12 h-12 rounded-xl bg-amber-400/20 border border-amber-300/40 flex items-center justify-center text-xl shrink-0">🛢️</div>`;
    return `
      <div class="bg-white/10 border border-white/15 p-2.5 rounded-xl flex items-center gap-2.5">
        ${imgHtml}
        <div class="min-w-0">
          <div class="text-[11px] text-amber-300 font-bold">${s.title}</div>
          <div class="font-extrabold text-white truncate">${s.gift}</div>
          <div class="text-[10px] text-emerald-200 mt-0.5">অর্জনকারী: <strong>${count} দোকান</strong></div>
        </div>
      </div>
    `;
  }).join('');
}

function openOfferGiftPhotoModal() {
  if (!isAdminUser()) return;
  ['5', '10', '20', '40'].forEach((k, i) => {
    const inp = document.getElementById('slabPhoto' + k);
    const prev = document.getElementById('slabPrev' + k);
    const url = offerSlabPhotos[slabPhotoKey(i)] || '';
    inp.value = url;
    if (url) { prev.src = url; prev.classList.remove('hidden'); }
    else prev.classList.add('hidden');
  });
  document.getElementById('offerPhotoModal').classList.remove('hidden');
}

function saveOfferSlabPhotos(ev) {
  ev.preventDefault();
  if (!isAdminUser()) return;
  ['5', '10', '20', '40'].forEach((k, i) => offerSlabPhotos[slabPhotoKey(i)] = (document.getElementById('slabPhoto' + k).value || '').trim());
  localStorage.setItem('md_offer_slab_photos', JSON.stringify(offerSlabPhotos));
  saveSharedSetting('offer_slab_photos', offerSlabPhotos);
  document.getElementById('offerPhotoModal').classList.add('hidden');
  renderOfferTable();
}

// Saves a setting on the server so every device sees the same value
async function saveSharedSetting(key, value) {
  setSyncStatus('Saving...', 'bg-amber-500');
  const res = await cfPost('/api/settings/save', { key, value, actor: currentUser });
  if (!res || res.error) { setSyncStatus('● Save Failed', 'bg-rose-600'); alert('সার্ভারে সেভ হয়নি: ' + ((res && res.error) || 'Network error')); return false; }
  setSyncStatus('● Cloudflare D1 Live', 'bg-emerald-600');
  return true;
}

// Escapes text for use inside onclick="fn('...')" (e.g. shop names with an apostrophe)
function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function jq(s) { return String(s ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;'); }

function updateOilStock() {
  if (!isAdminUser()) return;
  const val = prompt(`অফিসে মোট কত ${campaign.giftUnit || ''} ${campaign.giftName || 'গিফট'} স্টক আছে?`, oilStockTotal);
  if (val === null || isNaN(val)) return;
  oilStockTotal = Math.max(Number(val), 0);
  localStorage.setItem('md_oil_stock_total', String(oilStockTotal));
  saveSharedSetting('oil_stock_total', oilStockTotal);
  renderOfferTable();
}

function setOfferFilter(flt) { offerFilter = flt; renderOfferTable(); }

function renderOfferTable() {
  const admin = isAdminUser();
  const scoped = getScopedRetailers().map(r => {
    const st = getRetailerStats(r.lookupKey);
    const g = gifts[giftKey(r.lookupKey)] || { delivered: false };
    let statusCode = 'IN_PROGRESS';
    if (st.oil > 0) statusCode = g.delivered ? 'DELIVERED' : (st.due > 0 ? 'DUE_PENDING' : 'GIFT_PENDING');
    const remToNext = st.nextTarget > 0 ? st.nextTarget - st.offerQty : 0;
    return { ...st, g, statusCode, remToNext };
  });

  renderOfferSlabGallery(scoped);
  const totalEligibleOil = scoped.reduce((s, x) => s + x.oil, 0);
  const deliveredOil = scoped.filter(x => x.statusCode === 'DELIVERED').reduce((s, x) => s + x.oil, 0);
  const dueHoldOil = scoped.filter(x => x.statusCode === 'DUE_PENDING').reduce((s, x) => s + x.oil, 0);
  const readyPendingOil = scoped.filter(x => x.statusCode === 'GIFT_PENDING').reduce((s, x) => s + x.oil, 0);
  document.getElementById('oilTotalEligible').textContent = `${totalEligibleOil} ${campaign.giftUnit || ''}`;
  document.getElementById('oilDelivered').textContent = `${deliveredOil} ${campaign.giftUnit || ''}`;
  document.getElementById('oilDueHold').textContent = `${dueHoldOil} ${campaign.giftUnit || ''}`;
  document.getElementById('oilStockLeft').textContent = `${Math.max(oilStockTotal - deliveredOil, 0)} ${campaign.giftUnit || ''}`;
  document.getElementById('oilStockNote').textContent = `Total Stock: ${oilStockTotal} ${campaign.giftUnit || ''} • Ready Gift: ${readyPendingOil} ${campaign.giftUnit || ''}` +
    (admin && plOilPrice() ? ` • তেল খরচ (ডেলিভারি হওয়া): ৳${Math.round(deliveredOil * plOilPrice()).toLocaleString()}` : '');

  const rows = scoped.filter(x => {
    if (offerFilter === 'GIFT_PENDING') return x.statusCode === 'GIFT_PENDING';
    if (offerFilter === 'DUE_PENDING') return x.statusCode === 'DUE_PENDING';
    if (offerFilter === 'DELIVERED') return x.statusCode === 'DELIVERED';
    if (offerFilter === 'NEAR_SLAB') return x.remToNext > 0 && x.remToNext <= 5;
    return true;
  });

  document.getElementById('offerTableBody').innerHTML = rows.map(x => `
    <tr class="border-b hover:bg-slate-50">
      <td class="p-2 font-bold">${x.dsr}</td>
      <td class="p-2"><div class="font-bold">${x.name}</div><div class="text-[11px] text-slate-500">${x.market}</div></td>
      <td class="p-2 text-right font-extrabold">${x.offerQty} Pcs</td>
      <td class="p-2 text-center font-bold">${x.invCount}/${campaign.maxInvoices || 2}</td>
      <td class="p-2 text-right font-bold ${x.due > 0 ? 'text-rose-600' : 'text-emerald-700'}">৳${x.due.toLocaleString()}</td>
      <td class="p-2 font-bold text-blue-800">${x.oil > 0 ? `🎁 ${giftText(x.oil)}` : x.remToNext > 0 ? `আর ${x.remToNext} Pcs বাকি` : '-'}</td>
      <td class="p-2 text-center">${x.statusCode}</td>
      <td class="p-2 text-center space-x-1">
        ${admin && x.oil > 0 ? `<button onclick="toggleGiftDelivery('${jq(x.lookupKey)}')" class="bg-[#1E6FD9] text-white px-2 py-0.5 rounded font-bold">${x.g.delivered ? 'Undo' : 'Deliver'}</button>` : '-'}
      </td>
    </tr>
  `).join('');
}

function toggleGiftDelivery(lookupKey) {
  const gk = giftKey(lookupKey);
  const cur = gifts[gk] || { delivered: false };
  const nextState = !cur.delivered;
  const note = nextState ? (prompt('গিফট গ্রহণকারীর নাম/নোট লিখুন:', 'Delivered') || 'Delivered') : '';
  const dt = nextState ? todayBD() : '';
  gifts[gk] = { delivered: nextState, date: dt, note, updatedBy: currentUser };
  localStorage.setItem('md_cache_gifts', JSON.stringify(gifts));
  cfPost('/api/gift/status', { lookupKey: gk, delivered: nextState, date: dt, note, updatedBy: currentUser });
  renderOfferTable();
  if (typeof renderProfitLoss === 'function') renderProfitLoss();
}
