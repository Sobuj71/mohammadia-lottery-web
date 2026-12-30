// Daily closing text, offer (campaign) settings, daily lottery on / off
// Part of the portal page (index.html); the files load in order and share one set of names.

function openClosingModal() {
  const dtInput = document.getElementById('closingDate');
  if (!dtInput.value) dtInput.value = document.getElementById('inpDate').value || todayBD();
  renderClosingText();
  document.getElementById('closingModal').classList.remove('hidden');
}

function renderClosingText() {
  const admin = isAdminUser();
  const u = getUserObj();
  const selDate = document.getElementById('closingDate').value || todayBD();
  const isCum = document.getElementById('closingCumulative').checked;
  const srs = admin ? FP_SRS : [u.dsr];
  let lines = [`*মোহাম্মাদীয়া ডিজিটাল — Daily Closing Summary*`, `তারিখ: ${selDate} (${isCum ? 'Cumulative Approved' : 'Selected Date'})`, `----------------------------------`];
  let gQty = 0, gInc = 0, gBill = 0, gCash = 0, gDisc = 0, gDue = 0;
  srs.forEach(sr => {
    const list = entries.filter(e => e.dsr === sr && e.status === 'Approved' && (isCum || e.date === selDate));
    const qty = list.reduce((s, e) => s + e.qty, 0);
    const bill = list.reduce((s, e) => s + e.saleAmount, 0);
    const cash = list.reduce((s, e) => s + e.cashPaid, 0);
    const disc = sumOf(list, discOf), inc = incQty(list);
    gQty += qty; gInc += inc; gBill += bill; gCash += cash; gDisc += disc; gDue += isCum ? srDueOf(sr) : (bill - cash - disc);
    lines.push(`*SR: ${sr}* | সেল: ${qty} Pcs (৳${bill.toLocaleString()}) | জমা: ৳${cash.toLocaleString()}${disc ? ` | ছাড়: ৳${disc.toLocaleString()}` : ''} | বাকি: ৳${(isCum ? srDueOf(sr) : bill - cash - disc).toLocaleString()} | ইনসেনটিভ: ৳${(inc * 2).toLocaleString()}${inc < qty ? ` (ছাড়ের ${qty - inc} পিস বাদে)` : ''}`);
  });
  if (admin) {
    lines.push(`----------------------------------`, `*মোট সেল:* ${gQty} Pcs (৳${gBill.toLocaleString()}) | *মোট জমা:* ৳${gCash.toLocaleString()}${gDisc ? ` | *ছাড়:* ৳${gDisc.toLocaleString()}` : ''} | *বাকি:* ৳${gDue.toLocaleString()}`, `Mamun (৳0.30/Pc): ৳${(gInc * 0.30).toFixed(2)} | Chandan (৳0.30/Pc): ৳${(gInc * 0.30).toFixed(2)}`);
  }
  try { // daily need to finish the month target (from the same numbers as the picture)
    const D = fpMonthData(selDate), rs = D.rows.filter(r => r.target && (admin || r.sr === u.dsr));
    if (rs.length) {
      lines.push(`----------------------------------`, `*প্রতিদিন কত পিস লাগবে (মাস শেষ করতে, শুক্রবার বাদে ${D.sellLeft} দিন)*`);
      rs.forEach(r => lines.push(`${r.sr}: বাকি ${r.rem.toLocaleString()} পিস → দিনে ${r.need.toLocaleString()} পিস`));
      if (admin) lines.push(`মোট: বাকি ${D.total.rem.toLocaleString()} পিস → দিনে ${D.total.need.toLocaleString()} পিস`);
    }
  } catch (e) {}
  document.getElementById('closingTextArea').value = lines.join('\n');
  renderClosingImage();
}

// ---------- Offer / campaign: dates, slabs and lottery rules (admin sets them; settings key 'campaign') ----------
const BN_ORD = ['১ম', '২য়', '৩য়', '৪র্থ', '৫ম', '৬ষ্ঠ'];
function bnDate(d) { return d ? new Date(d + 'T00:00:00').toLocaleDateString('bn-BD', { day: 'numeric', month: 'long', year: 'numeric' }) : ''; }
function dayDiff(a, b) { return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000); }
function campaignSlabs() { return (campaign.slabs || []).filter(s => s.pcs > 0).sort((a, b) => a.pcs - b.pcs); }
// running | upcoming | ended | off
function campaignStatus(today = todayBD()) {
  const c = campaign;
  if (!c.active) return { code: 'off' };
  if (today < c.start) return { code: 'upcoming', days: dayDiff(today, c.start) };
  if (today <= c.end) return { code: 'running', days: dayDiff(today, c.end) };
  return { code: 'ended', days: dayDiff(c.end, today) };
}
// Gift delivery and slab photos are kept per offer; the first offer keeps its old keys
const isFirstCampaign = () => campaign.id === 'BIJOY-2026';
function giftKey(lookupKey) { return isFirstCampaign() ? lookupKey : `${campaign.id}|${lookupKey}`; }
function slabPhotoKey(i) { return isFirstCampaign() ? ['5', '10', '20', '40'][i] : `${campaign.id}:${i}`; }
function giftText(q) { return `${q}${campaign.giftUnit || ''} ${campaign.giftName || 'গিফট'}`.trim(); }
function offerSlabOf(qty) {
  const sl = campaignSlabs();
  let idx = -1;
  sl.forEach((s, i) => { if (qty >= s.pcs) idx = i; });
  return {
    slabIdx: idx,
    slab: idx >= 0 ? `${BN_ORD[idx]} স্ল্যাব (${sl[idx].pcs} Pcs)` : 'No Slab Yet',
    oil: idx >= 0 ? Number(sl[idx].qty) || 0 : 0,
    nextTarget: sl[idx + 1] ? sl[idx + 1].pcs : 0
  };
}
// Lottery eligibility window: the offer period when the date is inside it, otherwise that calendar month
function lotteryWindow(date) {
  const c = campaign;
  if (c.active && c.lottery && date >= c.start && date <= c.end) return { from: c.start, to: c.end, label: c.name, minPcs: Number(c.lotteryMinPcs) || 5 };
  const m = date.slice(0, 7);
  return { from: m + '-01', to: m + '-31', label: m, minPcs: Number(c.lotteryMinPcs) || 5 };
}

// Header, banners and labels that name the offer
function applyCampaignUI() {
  const st = campaignStatus();
  const c = campaign;
  const sub = document.getElementById('headerSub');
  if (sub) sub.textContent = st.code === 'off' ? 'এখন কোনো অফার চালু নেই' : `${c.name} • ${bnDate(c.start)} – ${bnDate(c.end)}`;
  const title = document.getElementById('offerTitle');
  if (title) title.textContent = `🎁 ${c.name}${campaignSlabs().length ? ` (${c.giftName || 'গিফট'} গিফট ও স্টক)` : ''}`;
  const note = document.getElementById('offerStatusNote');
  if (note) {
    const msg = {
      running: '',
      upcoming: `🗓️ এই অফার ${bnDate(c.start)} থেকে শুরু হবে।`,
      ended: `⌛ এই অফার ${bnDate(c.end)}-এ শেষ হয়েছে। নিচে যাদের গিফট বাকি, তাদের ডেলিভারি দিন। নতুন অফার এলে "অফার সেটিং" থেকে সেট করুন — না এলে কিছু করতে হবে না, বিক্রি, বাকি ও টার্গেটের কাজ স্বাভাবিক চলবে।`,
      off: '⛔ অফার বন্ধ রাখা আছে। বিক্রি, বাকি, টার্গেট ও লেজারের কাজ স্বাভাবিক চলবে। নতুন অফার এলে "অফার সেটিং" থেকে চালু করুন।'
    }[st.code];
    note.textContent = msg;
    note.classList.toggle('hidden', !msg);
  }
  const lotNote = document.getElementById('lotteryStatusNote');
  if (lotNote) {
    const on = c.active && c.lottery && st.code === 'running' && !isLotteryPaused();
    lotNote.textContent = isLotteryPaused() ? `⛔ দৈনিক লটারি বন্ধ আছে${c.lotteryResume ? ` — ${bnDate(c.lotteryResume)} থেকে আবার চালু হবে` : ''}${c.lotteryPauseNote ? ` • ${c.lotteryPauseNote}` : ''}` : on ? `অটো ড্র চালু: ${bnDate(c.start)} – ${bnDate(c.end)} • যোগ্যতা: অফারের মধ্যে ≥${c.lotteryMinPcs} পিস • প্রতি দোকান একবার`
      : '⏸️ এখন অটো লটারি বন্ধ (কোনো চালু অফারে লটারি নেই)। চাইলে নিচ থেকে হাতে ড্র করা যাবে।';
    lotNote.className = `text-xs font-semibold rounded-xl px-3 py-2 ${isLotteryPaused() ? 'bg-rose-50 text-rose-800 border border-rose-200' : on ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-900 border border-amber-200'}`;
  }
  const mega = document.getElementById('btnMegaDraw');
  if (mega) { mega.classList.toggle('hidden', !c.megaDraw); mega.textContent = `👑 মেগা ড্র (${c.megaDraw ? bnDate(c.megaDraw) : '-'}, Due=0)`; }
  const lotStart = document.getElementById('lotScheduleStart');
  if (lotStart && !lotStart.dataset.touched) lotStart.value = c.start;
  const prize = document.getElementById('lotPrizeInput');
  if (prize && !prize.dataset.touched) prize.value = c.lotteryPrize || 'লটারি গিফট';
  document.querySelectorAll('.btn-campaign').forEach(b => b.classList.toggle('hidden', !isAdminUser()));
  renderLotteryPower();
}

// ---------- Daily lottery on/off ----------
function isLotteryPaused(today = todayBD()) { return !!campaign.lotteryPaused && (!campaign.lotteryResume || today < campaign.lotteryResume); }
function renderLotteryPower() {
  const card = document.getElementById('lotteryPowerCard'); if (!card) return;
  card.classList.toggle('hidden', !isAdminUser());
  const off = isLotteryPaused(), c = campaign;
  card.className = `${isAdminUser() ? '' : 'hidden '}rounded-xl border-2 p-3.5 space-y-3 ${off ? 'border-rose-300 bg-rose-50' : 'border-emerald-300 bg-emerald-50'}`;
  document.getElementById('lotPowerText').innerHTML = off
    ? `<span class="font-bold text-rose-700">⛔ বন্ধ আছে</span>${c.lotteryResume ? ` — ${bnDate(c.lotteryResume)} থেকে নিজে থেকে চালু হবে` : ' — আপনি চালু না করা পর্যন্ত কোনো ড্র হবে না'}`
    : '<span class="font-bold text-emerald-700">✅ চালু আছে</span> — ড্র করা যাবে';
  const btn = document.getElementById('btnLotPower');
  btn.textContent = off ? '▶️ লটারি চালু করুন' : '⛔ লটারি বন্ধ করুন';
  btn.className = `px-4 py-2 rounded-xl text-sm font-bold shadow text-white ${off ? 'bg-[#12A150] hover:bg-[#0E8A44]' : 'bg-[#D7263D] hover:bg-[#B91E32]'}`;
  document.getElementById('lotPauseFields').classList.toggle('hidden', off);
  const autoOn = !!c.lottery;
  document.getElementById('lotAutoText').textContent = off ? '(লটারি বন্ধ থাকায় অটো ড্রও হবে না)' : autoOn ? '— চালু: রাত ১১:৩০-এর মধ্যে Admin ড্র না করলে সিস্টেম নিজে ড্র করবে' : '— বন্ধ: শুধু Admin হাতে ড্র করবেন';
  const ab = document.getElementById('btnLotAuto');
  ab.textContent = autoOn ? '🤖 অটো ড্র বন্ধ করুন' : '🤖 অটো ড্র চালু করুন';
  ab.className = `px-3 py-1.5 rounded-lg text-xs font-bold border-2 ${autoOn ? 'border-rose-200 text-rose-700 hover:bg-rose-50' : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'} bg-white`;
  document.querySelectorAll('button[onclick="drawDailyLotteryWinner()"], #btnMegaDraw').forEach(b => { b.classList.toggle('opacity-40', off); b.title = off ? 'দৈনিক লটারি বন্ধ আছে' : ''; });
}
async function saveLotterySwitch(changes, okMsg) {
  const next = { ...campaign, ...changes };
  if (!(await saveSharedSetting('campaign', next))) return;
  campaign = next; localStorage.setItem('md_campaign', JSON.stringify(campaign));
  applyCampaignUI(); renderAdminLottery();
  if (okMsg) alert(okMsg);
}
async function toggleDailyLottery() {
  if (!isAdminUser()) return;
  if (isLotteryPaused()) {
    if (!confirm('দৈনিক লটারি আবার চালু করবেন?')) return;
    return saveLotterySwitch({ lotteryPaused: false, lotteryResume: '', lotteryPauseNote: '' }, '✅ দৈনিক লটারি চালু হয়েছে।');
  }
  const resume = document.getElementById('lotResumeDate').value, note = document.getElementById('lotPauseNote').value.trim();
  if (resume && resume <= todayBD()) return alert('"আবার চালু হবে" তারিখ আজকের পরের কোনো দিন দিন, অথবা খালি রাখুন।');
  if (!confirm(`দৈনিক লটারি বন্ধ করবেন?\n\n${resume ? bnDate(resume) + ' থেকে নিজে থেকে আবার চালু হবে।' : 'আপনি আবার চালু না করা পর্যন্ত বন্ধ থাকবে।'}\nবন্ধ থাকলে হাতে বা অটো কোনো ড্র হবে না। আগের বিজয়ীরা যেমন আছে থাকবে।`)) return;
  saveLotterySwitch({ lotteryPaused: true, lotteryResume: resume, lotteryPauseNote: note }, '⛔ দৈনিক লটারি বন্ধ করা হয়েছে।');
}
async function toggleAutoDraw() {
  if (!isAdminUser()) return;
  const on = !campaign.lottery;
  if (!confirm(on ? 'রাত ১১:৩১-এ অটো ড্র চালু করবেন? Admin ড্র না করলে সিস্টেম নিজে বিজয়ী বেছে নেবে।' : 'অটো ড্র বন্ধ করবেন? তখন শুধু Admin হাতে ড্র করবেন।')) return;
  saveLotterySwitch({ lottery: on }, on ? '🤖 অটো ড্র চালু হয়েছে।' : '🤖 অটো ড্র বন্ধ হয়েছে।');
}

function fillSlabRows(slabs) {
  const rows = [0, 1, 2, 3].map(i => slabs[i] || { pcs: '', qty: '' });
  document.getElementById('campSlabRows').innerHTML = '<div></div><div class="font-semibold text-slate-500">কত পিস কিনলে</div><div class="font-semibold text-slate-500">কত গিফট</div>' +
    rows.map((s, i) => `<div class="font-bold text-slate-600">${BN_ORD[i]}</div>
      <input type="number" min="1" id="campSlabPcs${i}" value="${s.pcs}" class="border border-slate-300 rounded-lg px-2 py-1.5" />
      <input type="number" min="0" step="any" id="campSlabQty${i}" value="${s.qty}" class="border border-slate-300 rounded-lg px-2 py-1.5" />`).join('');
}
function openCampaignModal() {
  if (!isAdminUser()) return;
  const c = campaign;
  document.getElementById('campIsNew').value = '';
  document.getElementById('campNewNote').classList.add('hidden');
  document.getElementById('campName').value = c.name;
  document.getElementById('campStart').value = c.start;
  document.getElementById('campEnd').value = c.end;
  document.getElementById('campGiftName').value = c.giftName || '';
  document.getElementById('campGiftUnit').value = c.giftUnit || '';
  document.getElementById('campMaxInv').value = c.maxInvoices || 2;
  document.getElementById('campLottery').checked = !!c.lottery;
  document.getElementById('campLotMin').value = c.lotteryMinPcs || 5;
  document.getElementById('campLotPrize').value = c.lotteryPrize || '';
  document.getElementById('campMegaDraw').value = c.megaDraw || '';
  fillSlabRows(c.slabs || []);
  const st = campaignStatus();
  document.getElementById('campModalStatus').textContent = { running: `চালু আছে • শেষ হতে ${st.days} দিন`, upcoming: `শুরু হবে ${st.days} দিন পর`, ended: `শেষ হয়েছে ${st.days} দিন আগে`, off: 'বন্ধ রাখা আছে' }[st.code];
  const tg = document.getElementById('btnCampToggle');
  tg.textContent = c.active ? '⛔ অফার বন্ধ করুন' : '▶️ আবার চালু করুন';
  tg.className = `px-3 py-2.5 rounded-xl font-bold border ${c.active ? 'border-rose-300 text-rose-700 bg-rose-50' : 'border-emerald-300 text-emerald-700 bg-emerald-50'}`;
  const hist = c.history || [];
  document.getElementById('campHistory').innerHTML = hist.length
    ? `<div class="font-bold text-slate-600 mb-1">পুরনো অফার</div>` + hist.slice().reverse().map(h => `<div class="flex justify-between text-slate-600 py-0.5"><span>${esc(h.name)}</span><span>${bnDate(h.start)} – ${bnDate(h.end)}</span></div>`).join('')
    : '';
  document.getElementById('campaignModal').classList.remove('hidden');
}
function closeCampaignModal() { document.getElementById('campaignModal').classList.add('hidden'); }
function startNewCampaignForm() {
  document.getElementById('campIsNew').value = '1';
  document.getElementById('campNewNote').classList.remove('hidden');
  const t = todayBD();
  const [y, m] = t.split('-').map(Number);
  document.getElementById('campName').value = '';
  document.getElementById('campStart').value = t;
  document.getElementById('campEnd').value = `${y}-${String(m).padStart(2, '0')}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
  document.getElementById('campMegaDraw').value = '';
  document.getElementById('campLotPrize').value = 'লটারি গিফট';
  document.getElementById('campName').focus();
}
async function saveCampaign(ev) {
  ev.preventDefault();
  if (!isAdminUser()) return;
  const v = id => document.getElementById(id).value.trim();
  const isNew = v('campIsNew') === '1';
  const slabs = [0, 1, 2, 3].map(i => ({ pcs: Number(v('campSlabPcs' + i)) || 0, qty: Number(v('campSlabQty' + i)) || 0 })).filter(s => s.pcs > 0);
  const next = {
    ...campaign,
    name: v('campName'), start: v('campStart'), end: v('campEnd'),
    giftName: v('campGiftName'), giftUnit: v('campGiftUnit'), slabs, maxInvoices: Number(v('campMaxInv')) || 2,
    lottery: document.getElementById('campLottery').checked, lotteryMinPcs: Number(v('campLotMin')) || 5,
    lotteryPrize: v('campLotPrize') || 'লটারি গিফট', megaDraw: v('campMegaDraw')
  };
  if (!next.name) return alert('অফারের নাম লিখুন।');
  if (next.end < next.start) return alert('শেষের তারিখ শুরুর তারিখের আগে হতে পারে না।');
  if (new Set(slabs.map(s => s.pcs)).size !== slabs.length) return alert('দুটি স্ল্যাবের পিস একই হতে পারে না।');
  if (next.megaDraw && next.megaDraw < next.start) return alert('মেগা ড্র-এর তারিখ অফার শুরুর আগে হতে পারে না।');
  if (isNew) {
    const old = campaign;
    const pending = retailers.map(r => getRetailerStats(r.lookupKey)).filter(x => x.oil > 0 && !(gifts[giftKey(x.lookupKey)] || {}).delivered);
    if (pending.length && !confirm(`"${old.name}"-এর ${pending.length} টি দোকানের গিফট এখনো ডেলিভারি দেওয়া হয়নি। নতুন অফার শুরু করলে অফার পেজে নতুন অফার দেখাবে। আগে ডেলিভারি শেষ করতে চাইলে Cancel চাপুন। তবুও নতুন অফার শুরু করবেন?`)) return;
    if (next.start <= old.end && old.active && !confirm(`আগের অফার "${old.name}" ${bnDate(old.end)} পর্যন্ত চলার কথা। নতুন অফার ${bnDate(next.start)} থেকে শুরু করলে আগেরটা সেখানেই থামবে। চালিয়ে যাবেন?`)) return;
    next.history = [...(old.history || []), { id: old.id, name: old.name, start: old.start, end: old.start <= next.start && next.start <= old.end ? (() => { const d = new Date(next.start + 'T00:00:00'); d.setDate(d.getDate() - 1); return d.toLocaleDateString('en-CA'); })() : old.end }];
    next.id = 'C-' + next.start + '-' + Date.now().toString(36);
    next.lotteryPaused = false; next.lotteryResume = ''; next.lotteryPauseNote = '';
    next.active = true;
  }
  if (await saveSharedSetting('campaign', next)) {
    campaign = next;
    localStorage.setItem('md_campaign', JSON.stringify(campaign));
    closeCampaignModal();
    renderDeadlineCountdown();
    refreshAllUI();
    alert(isNew ? `✅ নতুন অফার "${next.name}" সেট হয়েছে।` : '✅ অফার সেটিং সেভ হয়েছে।');
  }
}
async function toggleCampaignActive() {
  if (!isAdminUser()) return;
  const turnOff = campaign.active;
  if (turnOff && !confirm(`"${campaign.name}" বন্ধ করবেন? অটো লটারি থামবে। বিক্রি, বাকি ও টার্গেটের কাজ চলবে।`)) return;
  const next = { ...campaign, active: !turnOff };
  if (await saveSharedSetting('campaign', next)) {
    campaign = next;
    localStorage.setItem('md_campaign', JSON.stringify(campaign));
    closeCampaignModal(); renderDeadlineCountdown(); refreshAllUI();
  }
}
