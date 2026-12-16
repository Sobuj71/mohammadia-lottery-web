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
function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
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
    if (st.oil > 0) statusCode = g.delivered ? 'DELIVERED' : g.submitted ? 'SUBMITTED' : (st.due > 0 ? 'DUE_PENDING' : 'GIFT_PENDING');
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
    (admin ? ` • তেল খরচ (ডেলিভারি হওয়া): ৳${Math.round(scoped.filter(x => x.statusCode === 'DELIVERED').reduce((s, x) => s + x.oil * shopOilPrice(x.lookupKey), 0)).toLocaleString()}` : '');

  const rows = scoped.filter(x => {
    if (offerFilter === 'GIFT_PENDING') return x.statusCode === 'GIFT_PENDING';
    if (offerFilter === 'DUE_PENDING') return x.statusCode === 'DUE_PENDING';
    if (offerFilter === 'DELIVERED') return x.statusCode === 'DELIVERED';
    if (offerFilter === 'SUBMITTED') return x.statusCode === 'SUBMITTED';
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
      ${admin ? `<td class="p-2 text-right">${x.oil > 0 ? `<input type="number" min="0" step="0.01" inputmode="decimal" value="${x.g.unitPrice || ''}" placeholder="${oilN(plOilPrice())}" onchange="setShopOilPrice('${jq(x.lookupKey)}', this.value)" class="w-16 border border-slate-300 rounded px-1 py-0.5 text-right text-xs font-bold bg-white" title="এই দোকানের তেলের দাম প্রতি লিটার">${x.oil > 0 ? `<div class="text-[10px] text-slate-500">খরচ ৳${Math.round(x.oil * shopOilPrice(x.lookupKey)).toLocaleString()}</div>` : ''}` : '-'}</td>` : ''}
      <td class="p-2 text-center">${x.statusCode === 'SUBMITTED' ? '<span class="font-bold text-fuchsia-700">SUBMITTED</span>' : x.statusCode}</td>
      <td class="p-2 text-center space-x-1 whitespace-nowrap">${offerActions(x, admin)}</td>
    </tr>
  `).join('');
}

// What each side can do with a shop's gift. SR: send the delivery photo (own shops). Admin: deliver (photo optional), confirm an SR's photo, undo.
function offerActions(x, admin) {
  if (!(x.oil > 0)) return '-';
  const k = jq(x.lookupKey), g = x.g, cam = '<svg class="ic ic-t" aria-hidden="true"><use href="#i-camera"/></svg>';
  const view = g.hasPhoto ? `<button onclick="viewGiftPhoto('${k}')" class="border border-slate-300 px-2 py-0.5 rounded font-bold">${cam}ছবি</button>` : '';
  if (admin) {
    if (g.delivered) return `${view}<button onclick="toggleGiftDelivery('${k}')" class="bg-slate-500 text-white px-2 py-0.5 rounded font-bold">Undo</button>`;
    if (g.submitted) return `${view}<button onclick="confirmGiftDelivery('${k}')" class="bg-emerald-600 text-white px-2 py-0.5 rounded font-bold">নিশ্চিত ✓</button><button onclick="toggleGiftDelivery('${k}',true)" class="border border-rose-300 text-rose-700 px-2 py-0.5 rounded font-bold">বাতিল</button>`;
    return `<button onclick="openGiftDelivery('${k}')" class="bg-[#1E6FD9] text-white px-2 py-0.5 rounded font-bold">Deliver</button>`;
  }
  if (g.delivered) return `<span class="text-emerald-700 font-bold">✓ দেওয়া হয়েছে</span>`;
  if (g.submitted) return `<span class="text-fuchsia-700 font-bold">ছবি পাঠানো হয়েছে, অ্যাডমিনের অপেক্ষায়</span>`;
  return `<button onclick="openGiftDelivery('${k}')" class="bg-[#1E6FD9] text-white px-2 py-0.5 rounded font-bold">${cam}তেল দিয়েছি, ছবি দিন</button>`;
}
async function saveGiftState(lookupKey, state) {
  const gk = giftKey(lookupKey);
  gifts[gk] = { ...(gifts[gk] || {}), ...state, updatedBy: currentUser };
  localStorage.setItem('md_cache_gifts', JSON.stringify(gifts));
}
// Admin: undo a delivery or throw away an SR's photo
function toggleGiftDelivery(lookupKey, discard) {
  const gk = giftKey(lookupKey);
  if (!confirm(discard ? 'SR-এর পাঠানো ছবি বাতিল করবেন?' : 'ডেলিভারি Undo করবেন?')) return;
  gifts[gk] = { delivered: false, submitted: false, hasPhoto: false, date: '', note: '', updatedBy: currentUser };
  localStorage.setItem('md_cache_gifts', JSON.stringify(gifts));
  cfPost('/api/gift/status', { lookupKey: gk, delivered: false, date: '', note: '' });
  renderOfferTable();
  if (typeof renderProfitLoss === 'function') renderProfitLoss();
}
// Admin accepts what the SR sent: from now on it counts as delivered (oil cost, stock, P&L)
async function confirmGiftDelivery(lookupKey) {
  const gk = giftKey(lookupKey), cur = gifts[gk] || {};
  const r = await cfPost('/api/gift/status', { lookupKey: gk, delivered: true, date: cur.date || todayBD(), note: cur.note || 'Delivered' });
  if (r && r.error) return alert('সংরক্ষণ হয়নি: ' + r.error);
  saveGiftState(lookupKey, { delivered: true, submitted: false, date: cur.date || todayBD() });
  renderOfferTable(); if (typeof renderProfitLoss === 'function') renderProfitLoss();
}
function openGiftDelivery(lookupKey) {
  const r = retailers.find(x => x.lookupKey === lookupKey); if (!r) return;
  const st = getRetailerStats(lookupKey), admin = isAdminUser();
  window._gdKey = lookupKey;
  oilDialog(`<div class="font-bold text-[#0E2A47]">তেল ডেলিভারি${admin ? '' : ': ছবি দিন'}</div>
    <div class="rounded-xl bg-slate-50 border p-3 text-xs font-bold text-[#0E2A47]">${esc(r.name)} <span class="font-normal text-slate-500">${esc(r.market || '')}</span><br>গিফট: ${esc(giftText(st.oil))}</div>
    <div class="text-xs"><label class="block font-bold mb-1">দোকানদারের হাতে তেল দেওয়ার ছবি${admin ? ' (ঐচ্ছিক)' : ' *'}</label>
      <input type="file" accept="image/*" capture="environment" onchange="handleImageUpload(this,'gdPhoto','gdPrev')" class="w-full text-[11px] mb-1">
      <input type="hidden" id="gdPhoto"><img id="gdPrev" class="hidden w-28 h-28 rounded-xl object-cover border mt-1" alt="">
      ${admin ? `<label class="block font-bold mt-2 mb-1">এই দোকানের তেলের দাম (প্রতি ${campaign.giftUnit || 'L'} ৳, না দিলে গড় ৳${oilN(plOilPrice())})</label><input id="gdPrice" type="number" min="0" step="0.01" inputmode="decimal" class="${oilIn}" value="${(gifts[giftKey(lookupKey)] || {}).unitPrice || ''}" placeholder="যেমন ২২০">` : ''}
      <label class="block font-bold mt-2 mb-1">নোট (কে নিলেন)</label><input id="gdNote" class="${oilIn}" placeholder="যেমন: মালিক নিজে নিয়েছেন"></div>
    <div class="flex gap-2"><button onclick="submitGiftDelivery()" class="flex-1 rounded-lg bg-emerald-700 text-white font-bold py-2">${admin ? 'ডেলিভারি হয়েছে' : 'ছবি পাঠান'}</button><button onclick="oilClose()" class="rounded-lg border border-slate-300 px-4 py-2">বাতিল</button></div>`);
}
async function submitGiftDelivery() {
  const lookupKey = window._gdKey, admin = isAdminUser(), photo = (document.getElementById('gdPhoto') || {}).value || '';
  if (!admin && !photo) return alert('আগে ছবি তুলুন বা বেছে নিন।');
  const note = (document.getElementById('gdNote') || {}).value || 'Delivered', date = todayBD();
  const gk = giftKey(lookupKey);
  const priceEl = document.getElementById('gdPrice'), body = { lookupKey: gk, delivered: true, date, note, photo };
  if (admin && priceEl && priceEl.value !== '') body.unitPrice = Number(priceEl.value) || 0;
  const r = await cfPost('/api/gift/status', body);
  if (r && r.error) return alert('সংরক্ষণ হয়নি: ' + r.error);
  oilClose();
  saveGiftState(lookupKey, admin ? { delivered: true, submitted: false, hasPhoto: !!photo, date, note, ...(body.unitPrice != null ? { unitPrice: body.unitPrice } : {}) } : { delivered: false, submitted: true, hasPhoto: true, date, note });
  renderOfferTable(); if (typeof renderProfitLoss === 'function') renderProfitLoss();
  if (typeof lvCelebrate === 'function') lvCelebrate([admin ? 'ডেলিভারি ✓' : 'ছবি পাঠানো হয়েছে'], null, false);
}
async function viewGiftPhoto(lookupKey) {
  const r = await cfGet('/api/gift/photo?key=' + encodeURIComponent(giftKey(lookupKey)));
  if (!r || !r.photo) return alert('ছবি পাওয়া যায়নি।');
  const shop = retailers.find(x => x.lookupKey === lookupKey) || {}, g = gifts[giftKey(lookupKey)] || {};
  oilDialog(`<div class="font-bold text-[#0E2A47]">${esc(shop.name || '')}: ডেলিভারির ছবি</div><img src="${r.photo}" class="w-full rounded-xl border" alt="">
    <div class="text-xs text-slate-600">${g.date ? bnDate(g.date) : ''} ${g.updatedBy ? '• ' + esc(g.updatedBy) : ''} ${g.note ? '• ' + esc(g.note) : ''}</div>
    <button onclick="oilClose()" class="w-full rounded-lg border border-slate-300 py-2">বন্ধ করুন</button>`);
}

// Admin types the oil price per liter for one shop (220, 210, 190...). Empty = average purchase price.
async function setShopOilPrice(lookupKey, val) {
  const price = Math.max(Number(val) || 0, 0), gk = giftKey(lookupKey);
  const r = await cfPost('/api/gift/price', { lookupKey: gk, unitPrice: price });
  if (r && r.error) return alert('সংরক্ষণ হয়নি: ' + r.error);
  gifts[gk] = { ...(gifts[gk] || { delivered: false }), unitPrice: price };
  localStorage.setItem('md_cache_gifts', JSON.stringify(gifts));
  renderOfferTable(); if (typeof renderProfitLoss === 'function') renderProfitLoss();
}
