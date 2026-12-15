// Daily retailer lottery page: gift pool, prize for each day, eligible shops, admin list
// Part of the portal page (index.html); the files load in order and share one set of names.

// GIFT POOL + AUTO SCHEDULE + DAILY & 31 DEC 4-TIER LOTTERY + SR DELIVERY
function persistGiftItemsToSheet() {
  localStorage.setItem('md_lottery_gift_items', JSON.stringify(lotteryGiftItems));
  setSyncStatus('Saving Gifts...', 'bg-amber-500');
  cfPost('/api/lottery/gifts/pool', { giftItems: lotteryGiftItems, actor: currentUser })
    .then(() => setSyncStatus('● Cloudflare D1 Live', 'bg-emerald-600'));
}

function handleAddLotteryGiftItem(ev) {
  ev.preventDefault();
  if (!isAdminUser()) return;
  const name = document.getElementById('newGiftName').value.trim();
  const qty = Math.max(parseInt(document.getElementById('newGiftQty').value, 10) || 0, 1);
  const photo = document.getElementById('newGiftPhoto').value.trim();
  if (!name) return;

  lotteryGiftItems.push({ id: 'GIFT-' + Date.now(), name, qty, photo });
  persistGiftItemsToSheet();

  document.getElementById('newGiftName').value = '';
  document.getElementById('newGiftQty').value = 5;
  document.getElementById('newGiftPhoto').value = '';
  document.getElementById('newGiftPrev').classList.add('hidden');
  onChangeLotDrawDate();
}

function removeLotteryGiftItem(idx) {
  if (!isAdminUser()) return;
  lotteryGiftItems.splice(idx, 1);
  persistGiftItemsToSheet();
  onChangeLotDrawDate();
}

function getAutoGiftForDate(targetDateStr) {
  if (!lotteryGiftItems.length || !targetDateStr) return null;
  const startStr = (document.getElementById('lotScheduleStart') && document.getElementById('lotScheduleStart').value) || campaign.start;
  const dTarget = new Date(targetDateStr + 'T00:00:00');
  const dStart = new Date(startStr + 'T00:00:00');
  const dayOffset = Math.floor((dTarget - dStart) / (1000 * 60 * 60 * 24));
  if (dayOffset < 0) return lotteryGiftItems[0];

  let cursor = 0;
  for (const item of lotteryGiftItems) {
    const q = Math.max(Number(item.qty) || 0, 0);
    if (dayOffset < cursor + q) return item;
    cursor += q;
  }
  return lotteryGiftItems[lotteryGiftItems.length - 1];
}

function onChangeLotDrawDate() {
  const drawDate = document.getElementById('lotDrawDate').value;
  const autoGift = getAutoGiftForDate(drawDate);
  const sel = document.getElementById('lotPrizeSelect');
  if (autoGift) {
    document.getElementById('lotPrizeInput').value = autoGift.name;
    document.getElementById('lotGiftPhotoInput').value = autoGift.photo || '';
    if (sel) sel.value = '__AUTO__';
  }
  renderAdminLottery();
}

function onSelectLotPrizeDropdown() {
  const sel = document.getElementById('lotPrizeSelect');
  const chosenName = sel.value;
  if (!chosenName || chosenName === '__AUTO__') {
    onChangeLotDrawDate();
    return;
  }
  const found = lotteryGiftItems.find(g => g.name === chosenName);
  document.getElementById('lotPrizeInput').value = chosenName;
  document.getElementById('lotGiftPhotoInput').value = (found && found.photo) ? found.photo : '';
}

function syncLotteryGiftDropdown() {
  const sel = document.getElementById('lotPrizeSelect');
  if (!sel) return;
  const curVal = sel.value;
  const drawDate = document.getElementById('lotDrawDate').value;
  const autoGift = getAutoGiftForDate(drawDate);
  const opts = [`<option value="__AUTO__">⚡ Auto (${autoGift ? autoGift.name : 'Default'})</option>`];
  lotteryGiftItems.forEach(g => opts.push(`<option value="${g.name}">${g.name} (Qty: ${g.qty})</option>`));
  sel.innerHTML = opts.join('');
  if (curVal && Array.from(sel.options).some(o => o.value === curVal)) sel.value = curVal;

  const totalGiftQty = lotteryGiftItems.reduce((s, g) => s + (Number(g.qty) || 0), 0);
  const listEl = document.getElementById('lotteryGiftItemsList');
  if (listEl) {
    listEl.innerHTML = lotteryGiftItems.length
      ? `<span class="font-bold text-slate-700 self-center">মোট গিফট পুল: ${totalGiftQty} দিন →</span>` + lotteryGiftItems.map((g, idx) => `
          <span class="inline-flex items-center gap-1.5 bg-white border border-slate-300 px-2.5 py-1 rounded-full font-bold">
            <span>🎁 ${g.name} (${g.qty})</span>
            <button type="button" onclick="removeLotteryGiftItem(${idx})" class="text-rose-600 font-extrabold">✕</button>
          </span>
        `).join('')
      : '<span class="text-slate-500">এখনো গিফট আইটেম ও Qty যোগ করা হয়নি।</span>';
  }
}

function getEligibleLotteryRetailers(date) {
  const w = lotteryWindow(date || todayBD());
  return retailers.map(r => {
    const qty = entries.filter(e => e.lookupKey === r.lookupKey && e.status === 'Approved' && !isDiscSale(e) && e.date >= w.from && e.date <= w.to && e.date <= (date || todayBD())).reduce((s, e) => s + (Number(e.qty) || 0), 0);
    return { ...r, monthQty: qty };
  }).filter(x => x.monthQty >= w.minPcs);
}

function canManageLotteryRow(w) {
  if (isAdminUser()) return true;
  const u = getUserObj();
  return u.role === 'SR' && w.dsr === u.dsr;
}

function renderAdminLottery() {
  renderLotteryPower();
  const admin = isAdminUser();
  const u = getUserObj();
  if (admin) {
    syncLotteryGiftDropdown();
    const dtEl = document.getElementById('lotDrawDate');
    const lw = lotteryWindow(dtEl.value || todayBD());
    const monthStr = lw.label;
    const eligible = getEligibleLotteryRetailers(dtEl.value || todayBD());
    document.getElementById('lotEligibleSummary').textContent = `Eligible (${monthStr}, ≥${lw.minPcs} Pcs): ${eligible.length} দোকান`;
  }

  const visibleWinners = lotteryWinners
    .map((w, realIdx) => ({ w, realIdx }))
    .filter(({ w }) => admin || w.dsr === u.dsr)
    .reverse();

  document.getElementById('adminLotteryBody').innerHTML = visibleWinners.map(({ w, realIdx }) => {
    const init = (w.retailerName || 'M').charAt(0).toUpperCase();
    const retThumb = w.retailerPhoto ? `<img src="${w.retailerPhoto}" class="w-9 h-9 rounded-lg object-cover border" onerror="this.style.display='none'" />` : `<div class="w-9 h-9 rounded-lg bg-[#0E2A47] text-amber-300 font-bold flex items-center justify-center">${init}</div>`;
    const giftThumb = w.giftPhoto ? `<img src="${w.giftPhoto}" class="w-9 h-9 rounded-lg object-cover border" onerror="this.style.display='none'" />` : `<div class="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center">🎁</div>`;
    const delivThumb = w.deliveryPhoto ? `<img src="${w.deliveryPhoto}" class="w-8 h-8 rounded object-cover border border-emerald-300 ml-1" onerror="this.style.display='none'" />` : '';

    return `
      <tr class="border-b hover:bg-slate-50">
        <td class="p-2 font-bold">${w.date}</td>
        <td class="p-2"><div class="flex items-center gap-2">${retThumb}<div><div class="font-bold">${w.retailerName}</div><div class="text-[11px] text-slate-500">${w.market}</div></div></div></td>
        <td class="p-2 font-bold">${w.dsr}</td>
        <td class="p-2 text-right font-bold text-emerald-700">${w.qualifiedQty} Pcs</td>
        <td class="p-2"><div class="flex items-center gap-2">${giftThumb}<span class="font-bold text-blue-900">${w.prize}</span>${delivThumb}</div></td>
        <td class="p-2 text-center"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${w.status === 'Delivered' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}">${w.status}</span></td>
        <td class="p-2 text-center space-x-1 whitespace-nowrap">
          ${admin ? `<button onclick="openCongratsModal(${realIdx})" class="bg-amber-500 text-[#0E2A47] px-2 py-0.5 rounded font-bold">🎉 অভিনন্দন</button>` : ''}
          ${admin ? `<button onclick="openLotteryEditModal(${realIdx})" class="bg-blue-700 text-white px-2 py-0.5 rounded font-bold">Edit</button>` : ''}
          ${admin ? `<button onclick="deleteLotteryWinner(${realIdx})" title="ভুল বিজয়ী ডিলিট" class="bg-rose-50 border border-rose-200 text-rose-700 px-2 py-0.5 rounded font-bold">🗑️</button>` : ''}
          ${canManageLotteryRow(w) ? `<button onclick="openSrDeliveryModal(${realIdx})" class="bg-emerald-600 text-white px-2 py-0.5 rounded font-bold">📸 Deliver</button>` : '-'}
        </td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="7" class="p-4 text-center text-slate-400">কোনো লটারি বিজয়ী রেকর্ড পাওয়া যায়নি</td></tr>';
}
