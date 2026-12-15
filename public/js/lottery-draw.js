// Lottery winners: congratulation message, spin, daily and final draws, gift delivery, editing, public link
// Part of the portal page (index.html); the files load in order and share one set of names.

// ---------- Congratulation message to a lottery winner (admin) ----------
let congratsWinner = null;
function congratsMessage(w) {
  const kind = w.tier ? `মেগা লটারি (${w.tier})` : 'ডেইলি রিটেইলার লটারি';
  return [
    '🎉 *অভিনন্দন!* 🎉',
    '',
    `প্রিয় ${w.retailerName}${w.market ? ` (${w.market})` : ''},`,
    `মোহাম্মাদীয়া ডিজিটালের "${campaign.name}" ${kind}-তে আপনি ${w.date} তারিখের বিজয়ী হয়েছেন!`,
    '',
    `🎁 পুরস্কার: ${w.prize || 'লটারি গিফট'}`,
    w.qualifiedQty ? `📦 অফারে আপনার কেনা: ${w.qualifiedQty} পিস` : '',
    '',
    `আপনার SR ${w.dsr} শীঘ্রই পুরস্কারটি আপনার দোকানে পৌঁছে দেবেন।`,
    'আমাদের সাথে থাকার জন্য আন্তরিক ধন্যবাদ। 🙏',
    '',
    '— মোহাম্মাদীয়া ডিজিটাল',
    'পরিবেশক: সিম্ফনি মোবাইল'
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
}
function openCongratsModal(idx) {
  if (!isAdminUser()) return;
  const w = lotteryWinners[idx];
  if (!w) return;
  congratsWinner = w;
  const r = retailers.find(x => x.lookupKey === w.lookupKey) || {};
  document.getElementById('congratsWho').innerHTML = `বিজয়ী: <strong class="text-[#0E2A47]">${esc(w.retailerName)}</strong> • ${esc(w.market || '')} • SR: ${esc(w.dsr)} • ${esc(w.date)}`;
  document.getElementById('congratsPhone').value = r.bkash || '';
  document.getElementById('congratsText').value = congratsMessage(w);
  document.getElementById('congratsModal').classList.remove('hidden');
}
function closeCongratsModal() { document.getElementById('congratsModal').classList.add('hidden'); }
async function sendCongrats(how) {
  const text = document.getElementById('congratsText').value.trim();
  if (!text) return alert('বার্তা লিখুন।');
  const digits = document.getElementById('congratsPhone').value.replace(/\D/g, '');
  if (how === 'copy') {
    try { await navigator.clipboard.writeText(text); alert('বার্তা কপি হয়েছে।'); }
    catch (_) { const t = document.getElementById('congratsText'); t.select(); document.execCommand('copy'); alert('বার্তা কপি হয়েছে।'); }
    return;
  }
  if (!digits) return alert('মোবাইল নম্বর লিখুন।');
  if (how === 'wa') {
    const waNum = digits.startsWith('01') ? '88' + digits : digits;
    window.open(`https://wa.me/${waNum}?text=${encodeURIComponent(text)}`, '_blank');
  } else {
    const local = digits.startsWith('8801') ? digits.slice(2) : digits;
    window.location.href = `sms:${local}?body=${encodeURIComponent(text.replace(/\*/g, ''))}`;
  }
}

function runLotterySpinAnimation(titleText, giftText, candidates, onComplete) {
  const modal = document.getElementById('lotterySpinnerModal');
  const titleEl = document.getElementById('spinnerTitle');
  const nameEl = document.getElementById('spinnerShopName');
  const metaEl = document.getElementById('spinnerShopMeta');
  const giftEl = document.getElementById('spinnerGiftText');

  if (!modal || !candidates || !candidates.length) {
    if (onComplete) onComplete();
    return;
  }

  titleEl.textContent = titleText || 'বিজয়ী নির্বাচন চলছে...';
  giftEl.textContent = giftText ? `🎁 গিফট: ${giftText}` : '';
  modal.classList.remove('hidden');

  let ticks = 0;
  const totalTicks = 24;
  const interval = setInterval(() => {
    const sample = candidates[Math.floor(Math.random() * candidates.length)];
    nameEl.textContent = sample.name || sample.retailerName || '---';
    metaEl.textContent = `SR: ${sample.dsr || ''} • ${sample.market || ''} • ${sample.monthQty ?? sample.soldQty ?? 0} Pcs`;
    ticks++;
    if (ticks >= totalTicks) {
      clearInterval(interval);
      setTimeout(() => {
        modal.classList.add('hidden');
        if (onComplete) onComplete();
      }, 600);
    }
  }, 105);
}

function drawDailyLotteryWinner() {
  if (!isAdminUser()) return;
  if (isLotteryPaused()) return alert('⛔ দৈনিক লটারি এখন বন্ধ আছে। উপরের "▶️ লটারি চালু করুন" চাপলে আবার ড্র করা যাবে।');
  const drawDate = document.getElementById('lotDrawDate').value || todayBD();
  if (campaign.megaDraw && drawDate === campaign.megaDraw) return drawDec31ExclusiveFourWinners();

  const autoGift = getAutoGiftForDate(drawDate);
  const prize = document.getElementById('lotPrizeInput').value.trim() || (autoGift && autoGift.name) || campaign.lotteryPrize || 'লটারি গিফট';
  const giftPhoto = document.getElementById('lotGiftPhotoInput').value.trim() || (autoGift && autoGift.photo) || '';
  const monthStr = drawDate.slice(0, 7);
  const lw = lotteryWindow(drawDate);

  if (lotteryWinners.some(w => w.date === drawDate && !w.tier) && !confirm(`${drawDate} তারিখের বিজয়ী ইতিমধ্যে নির্ধারিত আছে। পরিবর্তন করবেন?`)) return;

  const wonRegularKeys = new Set(
    lotteryWinners
      .filter(w => !w.tier && w.date !== drawDate && w.date >= lw.from && w.date <= lw.to)
      .map(w => w.lookupKey)
  );
  const pool = getEligibleLotteryRetailers(drawDate).filter(r => !wonRegularKeys.has(r.lookupKey));
  if (!pool.length) return alert(`${lw.label}-এ অন্তত ${lw.minPcs} পিস Approved কেনা এমন নতুন যোগ্য রিটেইলার নেই (যারা আগে রেগুলার গিফট পাননি)!`);

  const picked = pool[Math.floor(Math.random() * pool.length)];
  runLotterySpinAnimation(`🎰 রেগুলার লটারি (${drawDate})`, prize, pool, () => {
    saveLotteryRecord({
      date: drawDate, month: monthStr, tier: '',
      lookupKey: picked.lookupKey, dsr: picked.dsr, retailerName: picked.name, market: picked.market,
      qualifiedQty: picked.monthQty, prize, retailerPhoto: picked.photoUrl || '', giftPhoto,
      status: 'Selected', updatedBy: currentUser
    });
    alert(`🎉 রেগুলার বিজয়ী: ${picked.name} (${picked.dsr}) — ${picked.monthQty} Pcs\n🎁 গিফট: ${prize}`);
  });
}

function drawDec31ExclusiveFourWinners() {
  if (isLotteryPaused()) return alert('⛔ দৈনিক লটারি এখন বন্ধ আছে। উপরের "▶️ লটারি চালু করুন" চাপলে আবার ড্র করা যাবে।');
  if (!isAdminUser()) return;
  const drawDate = campaign.megaDraw;
  if (!drawDate) return alert('এই অফারে মেগা ড্র-এর তারিখ সেট করা নেই। "অফার সেটিং" থেকে তারিখ দিন।');
  const tiers = campaignSlabs().slice().reverse().map(sl => ({ minQty: sl.pcs, label: `${sl.pcs} পিস স্ল্যাব` }));
  if (!tiers.length) return alert('এই অফারে কোনো স্ল্যাব নেই, তাই মেগা ড্র হবে না।');

  const pickedKeysOnDec31 = new Set(lotteryWinners.filter(w => w.date === drawDate).map(w => w.lookupKey));
  const summaryLines = [];
  const allQualifiedCandidates = retailers.map(r => getRetailerStats(r.lookupKey)).filter(st => st.offerQty >= tiers[tiers.length - 1].minQty && st.due <= 0);

  const executeFourDraw = () => {
    tiers.forEach(t => {
      const slabGift = dec31ExclusiveGifts[String(t.minQty)] || { name: `${t.minQty} পিস এক্সক্লুসিভ গিফট`, photo: '' };
      const pool = retailers
        .map(r => getRetailerStats(r.lookupKey))
        .filter(st => st.offerQty >= t.minQty && st.due <= 0 && !pickedKeysOnDec31.has(st.lookupKey));

      if (pool.length) {
        const winner = pool[Math.floor(Math.random() * pool.length)];
        pickedKeysOnDec31.add(winner.lookupKey);
        saveLotteryRecord({
          date: drawDate, month: drawDate.slice(0, 7), tier: t.label,
          lookupKey: winner.lookupKey, dsr: winner.dsr, retailerName: winner.name, market: winner.market,
          qualifiedQty: winner.offerQty, prize: slabGift.name, retailerPhoto: winner.photoUrl || '', giftPhoto: slabGift.photo || '',
          status: 'Selected', updatedBy: currentUser
        });
        summaryLines.push(`✅ ${t.label}: ${winner.name} (${winner.dsr}) — ${winner.offerQty} Pcs, Due ৳0 → ${slabGift.name}`);
      } else {
        summaryLines.push(`⚠️ ${t.label}: যোগ্য রিটেইলার নেই (≥${t.minQty} Pcs ও Due ৳0 শর্তে)`);
      }
    });
    renderAdminLottery();
    alert('👑 ৩১ ডিসেম্বর ২০২৬ এক্সক্লুসিভ ৪-টিয়ার লটারি ফলাফল:\n\n' + summaryLines.join('\n'));
  };

  if (allQualifiedCandidates.length) {
    runLotterySpinAnimation('👑 ৩১ ডিসেম্বর এক্সক্লুসিভ ৪-টিয়ার লটারি (Due = ৳0)', '১৮০ / ৯০ / ৪৫ / ২৫ পিস স্ল্যাব গিফট', allQualifiedCandidates, executeFourDraw);
  } else {
    executeFourDraw();
  }
}

function openDec31GiftUploadModal() {
  if (!isAdminUser()) return;
  ['180', '90', '45', '25'].forEach(s => {
    const g = dec31ExclusiveGifts[s] || {};
    document.getElementById('dec31Name' + s).value = g.name || '';
    document.getElementById('dec31Photo' + s).value = g.photo || '';
    const prev = document.getElementById('dec31Prev' + s);
    if (g.photo) { prev.src = g.photo; prev.classList.remove('hidden'); }
    else prev.classList.add('hidden');
  });
  document.getElementById('dec31GiftModal').classList.remove('hidden');
}

function handleSaveDec31Gifts(ev) {
  ev.preventDefault();
  if (!isAdminUser()) return;
  ['180', '90', '45', '25'].forEach(s => {
    dec31ExclusiveGifts[s] = {
      ...dec31ExclusiveGifts[s],
      name: document.getElementById('dec31Name' + s).value.trim(),
      photo: document.getElementById('dec31Photo' + s).value.trim()
    };
  });
  localStorage.setItem('md_dec31_exclusive_gifts', JSON.stringify(dec31ExclusiveGifts));
  setSyncStatus('Saving 31 Dec Gifts...', 'bg-amber-500');
  cfPost('/api/lottery/gifts/dec31', { dec31Gifts: dec31ExclusiveGifts, actor: currentUser })
    .then(() => setSyncStatus('● Cloudflare D1 Live', 'bg-emerald-600'));
  document.getElementById('dec31GiftModal').classList.add('hidden');
  alert('✅ ৩১ ডিসেম্বরের ৪টি স্ল্যাবের গিফট ও ছবি সেভ হয়েছে! রিটেইলার ড্যাশবোর্ডের উপরে এটি দেখাবে।');
}

function openSrDeliveryModal(idx) {
  const w = lotteryWinners[idx];
  if (!w || !canManageLotteryRow(w)) return;
  document.getElementById('delivLotIdx').value = idx;
  document.getElementById('delivWinnerSummary').innerHTML = `
    <div>📅 তারিখ: ${w.date} • SR: ${w.dsr}</div>
    <div>🏪 দোকান: ${w.retailerName} (${w.market})</div>
    <div class="text-emerald-700">🎁 গিফট: ${w.prize}</div>
  `;
  const urlInp = document.getElementById('delivPhotoUrl');
  const prev = document.getElementById('delivPhotoPrev');
  urlInp.value = w.deliveryPhoto || '';
  if (w.deliveryPhoto) { prev.src = w.deliveryPhoto; prev.classList.remove('hidden'); }
  else prev.classList.add('hidden');
  document.getElementById('srDeliveryModal').classList.remove('hidden');
}

function handleConfirmGiftDelivery(ev) {
  ev.preventDefault();
  const idx = Number(document.getElementById('delivLotIdx').value);
  const w = lotteryWinners[idx];
  if (!w || !canManageLotteryRow(w)) return;
  const photoVal = document.getElementById('delivPhotoUrl').value.trim();
  if (!photoVal && !confirm('ছবি ছাড়াই কি গিফট Delivered মার্ক করতে চান?')) return;

  w.status = 'Delivered';
  w.deliveryPhoto = photoVal;
  w.deliveredBy = currentUser;
  w.updatedBy = currentUser;
  saveLotteryRecord(w);
  document.getElementById('srDeliveryModal').classList.add('hidden');
}

function openLotteryEditModal(idx) {
  if (!isAdminUser()) return;
  document.getElementById('editLotIdx').value = idx;
  const sel = document.getElementById('editLotRetailer');
  sel.innerHTML = retailers.map(r => `<option value="${r.lookupKey}">${r.lookupKey} — ${r.market}</option>`).join('');
  if (idx >= 0 && lotteryWinners[idx]) {
    const w = lotteryWinners[idx];
    document.getElementById('editLotDate').value = w.date;
    document.getElementById('editLotTier').value = w.tier || '';
    sel.value = w.lookupKey;
    document.getElementById('editLotQty').value = w.qualifiedQty;
    document.getElementById('editLotStatus').value = w.status || 'Selected';
    document.getElementById('editLotPrize').value = w.prize;
    document.getElementById('editLotRetPhoto').value = w.retailerPhoto || '';
    document.getElementById('editLotGiftPhoto').value = w.giftPhoto || '';
  } else {
    document.getElementById('editLotDate').value = document.getElementById('lotDrawDate').value || todayBD();
    document.getElementById('editLotTier').value = '';
    document.getElementById('editLotStatus').value = 'Selected';
    document.getElementById('editLotPrize').value = document.getElementById('lotPrizeInput').value || campaign.lotteryPrize || 'লটারি গিফট';
    document.getElementById('editLotGiftPhoto').value = document.getElementById('lotGiftPhotoInput').value || '';
    onPickEditLotRetailer();
  }
  document.getElementById('lotteryModal').classList.remove('hidden');
}

function onPickEditLotRetailer() {
  const key = document.getElementById('editLotRetailer').value;
  const r = retailers.find(x => x.lookupKey === key);
  const dt = document.getElementById('editLotDate').value || campaign.start;
  const m = dt.slice(0, 7);
  document.getElementById('editLotQty').value = entries.filter(e => e.lookupKey === key && e.status === 'Approved' && !isDiscSale(e) && e.date.startsWith(m)).reduce((s, e) => s + (Number(e.qty) || 0), 0);
  if (r) document.getElementById('editLotRetPhoto').value = r.photoUrl || '';
}

function handleSaveLotteryEdit(ev) {
  ev.preventDefault();
  if (!isAdminUser()) return;
  const key = document.getElementById('editLotRetailer').value;
  const r = retailers.find(x => x.lookupKey === key);
  if (!r) return;
  const drawDate = document.getElementById('editLotDate').value;
  saveLotteryRecord({
    date: drawDate, month: drawDate.slice(0, 7), tier: document.getElementById('editLotTier').value || '',
    lookupKey: r.lookupKey, dsr: r.dsr, retailerName: r.name, market: r.market,
    qualifiedQty: Number(document.getElementById('editLotQty').value) || 0,
    prize: document.getElementById('editLotPrize').value.trim(),
    retailerPhoto: document.getElementById('editLotRetPhoto').value.trim(),
    giftPhoto: document.getElementById('editLotGiftPhoto').value.trim(),
    status: document.getElementById('editLotStatus').value, updatedBy: currentUser
  });
  document.getElementById('lotteryModal').classList.add('hidden');
}

async function deleteLotteryWinner(idx) {
  if (!isAdminUser()) return;
  const w = lotteryWinners[idx]; if (!w) return;
  if (!w.id) { await loadPortalState(); return alert('তালিকা আপডেট হলো, আবার 🗑️ চাপুন।'); }
  const extra = w.status === 'Delivered' ? '\n\n⚠️ এই বিজয়ীর গিফট "Delivered" দেখানো আছে।' : '';
  if (!confirm(`${w.date} তারিখের লটারি বিজয়ী "${w.retailerName}" (${w.dsr})${w.tier ? ` — ${w.tier}` : ''} ডিলিট করবেন?${extra}\n\nএটি রিসাইকেল বিনে যাবে, দরকার হলে ফেরত আনা যাবে। দোকানটি আবার লটারিতে অংশ নিতে পারবে।`)) return;
  const res = await cfPost('/api/lottery/winner/delete', { id: w.id });
  if (!res || res.error) return alert('ডিলিট হয়নি: ' + ((res && res.error) || 'Network error'));
  lotteryWinners.splice(idx, 1);
  localStorage.setItem('md_cache_lottery', JSON.stringify(lotteryWinners));
  renderAdminLottery();
  if (!w.tier && confirm(`🗑️ বিজয়ী ডিলিট হয়েছে।\n\n${w.date} তারিখের জন্য এখনই আবার ড্র করবেন?`)) {
    document.getElementById('lotDrawDate').value = w.date;
    renderAdminLottery();
    drawDailyLotteryWinner();
  }
}

function saveLotteryRecord(item) {
  const existingIdx = lotteryWinners.findIndex(w =>
    item.tier ? (w.date === item.date && w.lookupKey === item.lookupKey) : (w.date === item.date && !w.tier)
  );
  if (existingIdx >= 0) lotteryWinners[existingIdx] = { ...lotteryWinners[existingIdx], ...item };
  else lotteryWinners.push(item);

  localStorage.setItem('md_cache_lottery', JSON.stringify(lotteryWinners));
  cfPost('/api/lottery/winner', { winner: item, actor: currentUser });
  renderAdminLottery();
}

function getLotteryLinkUrl(callback) {
  const buildUrl = (href) => {
    const base = (href && href.includes('/exec')) ? href.split('?')[0].replace(/\/+$/, '') : LOTTERY_EXEC_BASE_URL;
    return `${base}?page=lottery`;
  };
  if (typeof google !== 'undefined' && google.script && google.script.url && google.script.url.getLocation) {
    google.script.url.getLocation(loc => callback(buildUrl(loc && loc.href)));
    return;
  }
  callback(buildUrl(window.location.href));
}

// Public address of the retailer lottery page (works on the web and when shared from the Android app)
const PUBLIC_LOTTERY_URL = 'https://mohammadia-lottery-api.sksobuj7171.workers.dev/lottery.html';

function openRetailerLotteryPage() {
  // Opens in a NEW tab and never replaces the portal page.
  // (window.open with 'noopener' always returns null, so it can't be used to detect a blocked popup.)
  const a = document.createElement('a');
  a.href = PUBLIC_LOTTERY_URL;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function copyRetailerLotteryLink() {
  const lotUrl = PUBLIC_LOTTERY_URL;
  const ta = document.createElement('textarea');
  ta.value = lotUrl;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) {}
  document.body.removeChild(ta);
  if (ok) alert('রিটেইলার লটারি লিংক কপি হয়েছে:\n' + lotUrl);
  else window.prompt('নিচের লিংকটি কপি করুন:', lotUrl);
}
