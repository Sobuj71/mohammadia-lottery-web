// Core: server address, page data, login and PINs, navigation between pages, who can see what
// Part of the portal page (index.html); the files load in order and share one set of names.

// PINs are checked on the server. The page only keeps a login token and the logged-in user's role.
const CF_API = (location.hostname.endsWith('.workers.dev') || location.port === '8787') ? location.origin : 'https://mohammadia-lottery-api.sksobuj7171.workers.dev';
const LOTTERY_EXEC_BASE_URL = CF_API;

function getAuthToken() { return localStorage.getItem('md_session_token') || ''; }

function handleAuthExpired() {
  if (!currentUser) return;
  alert('লগইন সেশন শেষ হয়ে গেছে। আবার লগইন করুন।');
  clearLocalSession();
  renderLoginGate();
}

async function cfRequest(method, path, bodyObj) {
  try {
    const headers = { 'Authorization': 'Bearer ' + getAuthToken() };
    if (bodyObj !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(CF_API + path, { method, headers, cache: 'no-store', body: bodyObj !== undefined ? JSON.stringify(bodyObj) : undefined });
    const data = await r.json().catch(() => ({ error: 'HTTP ' + r.status }));
    if (r.status === 401 && data.code === 'AUTH') handleAuthExpired();
    if (!r.ok && !data.error) data.error = 'HTTP ' + r.status;
    return data;
  } catch (e) { return { error: e.message }; }
}
const cfPost = (path, bodyObj) => cfRequest('POST', path, bodyObj || {});
const cfGet = (path) => cfRequest('GET', path);

// Logged-in user (role/dsr are for showing the right screens; the server enforces the real permissions)
let sessionInfo = JSON.parse(localStorage.getItem('md_session_info') || 'null');
let users = {};
let currentUser = (sessionInfo && getAuthToken()) ? sessionInfo.id : null;
let tabHistory = ['home'];
let retailers = [];
let entries = [];
// No approval step: admins enter sales directly, so a Pending entry counts as Approved.
const approveAll = (list) => list.map(e => (e.status === 'Pending' || !e.status) ? { ...e, status: 'Approved' } : e);
let gifts = {};
let lotteryWinners = JSON.parse(localStorage.getItem('md_cache_lottery') || '[]');
let lotteryGiftItems = JSON.parse(localStorage.getItem('md_lottery_gift_items') || '[]');
let dec31ExclusiveGifts = JSON.parse(localStorage.getItem('md_dec31_exclusive_gifts') || 'null') || {
  '180': { slab: '180', label: '৪র্থ স্ল্যাব (১৮০ পিস)', name: '১৮০ পিস এক্সক্লুসিভ মেগা গিফট', photo: '' },
  '90':  { slab: '90',  label: '৩য় স্ল্যাব (৯০ পিস)',  name: '৯০ পিস এক্সক্লুসিভ গিফট',  photo: '' },
  '45':  { slab: '45',  label: '২য় স্ল্যাব (৪৫ পিস)',  name: '৪৫ পিস এক্সক্লুসিভ গিফট',  photo: '' },
  '25':  { slab: '25',  label: '১ম স্ল্যাব (২৫ পিস)',  name: '২৫ পিস এক্সক্লুসিভ গিফট',  photo: '' }
};
let payouts = JSON.parse(localStorage.getItem('md_cache_payouts') || '[]');
let audits = JSON.parse(localStorage.getItem('md_cache_audits') || '[]');
let adminIds = ['ADMIN', 'MAMUN', 'CHANDAN']; // admin login IDs, from the server (SR IDs can be renamed)
let handovers = []; // SR cash handed over to the office, one row per handover (from the server)
let oilStockTotal = Number(localStorage.getItem('md_oil_stock_total') || '0');
let offerSlabPhotos = JSON.parse(localStorage.getItem('md_offer_slab_photos') || '{}');
const DEFAULT_CAMPAIGN = {
  id: 'BIJOY-2026', name: 'বিজয় ধামাকা অফার-২০২৬', active: true, start: '2026-12-01', end: '2026-12-30',
  giftName: 'সয়াবিন তেল', giftUnit: 'L', slabs: [{ pcs: 25, qty: 5 }, { pcs: 45, qty: 10 }, { pcs: 90, qty: 20 }, { pcs: 180, qty: 40 }], maxInvoices: 2,
  lottery: true, lotteryMinPcs: 5, lotteryPrize: 'ডিসেম্বর ধামাকা লটারি গিফট', megaDraw: '2026-12-31', history: []
};
let campaign = { ...DEFAULT_CAMPAIGN, ...JSON.parse(localStorage.getItem('md_campaign') || '{}') };
// Today's date in Bangladesh time (YYYY-MM-DD). toISOString() is UTC, which gave yesterday's date before 6 AM.
function todayBD() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }); }
let offerFilter = 'ALL';
let activeMemoEntry = null;

window.onload = function() {
  const todayStr = todayBD();
  document.getElementById('inpDate').value = todayStr;
  refreshAutoInvoice();
  document.getElementById('lotDrawDate').value = todayStr;
  renderDeadlineCountdown();
  setupBackNavigationGuard();
  if (currentUser) {
    document.getElementById('loginGate').classList.add('hidden');
    document.getElementById('mainPortal').classList.remove('hidden');
    applyUserPermissions();
    loadPortalState();
  } else {
    currentUser = null;
    renderLoginGate();
  }
};

// Every SR, from the server (new SRs added in 🔑 PINs show up everywhere); these four until the first load
let FP_SRS = JSON.parse(localStorage.getItem('md_cache_srs') || 'null') || ['HABIB', 'MILON', 'RANA', 'RUHUL'];
// Fill every SR drop-down from FP_SRS, keeping each one's current choice
function fillSrSelects() {
  const o = (v) => `<option value="${esc(v)}">${esc(v)}</option>`;
  [['inpSrFilter', '<option value="ALL">All SRs (সব SR)</option>'], ['recentSr', '<option value="ALL">All SR</option>'], ['discSr', '<option value="ALL">All SR</option>'], ['plSr', '<option value="ALL">All SR</option>'], ['retDsr', '']].forEach(([id, first]) => {
    const el = document.getElementById(id); if (!el) return;
    const keep = el.value;
    el.innerHTML = first + FP_SRS.map(o).join('');
    if ([...el.options].some(x => x.value === keep)) el.value = keep;
  });
}
async function loadPortalState() {
  setSyncStatus('Loading...', 'bg-amber-500');
  let res = await cfGet('/api/portal/state');
  // one quiet retry: a deploy or a network blip can return a broken reply once
  if (res && res.error && currentUser && !/^(Login|AUTH)/i.test(String(res.error))) { await new Promise(r => setTimeout(r, 1500)); res = await cfGet('/api/portal/state'); }
  if (res && !res.error) {
    retailers = (res.retailers || []).map((x, i) => ({
      ...x, dsr: normSr(x.dsr),
      rowIndex: x.rowIndex || (5 + i),
      lookupKey: x.lookupKey || `${x.name} [${x.dsr} - ${x.id || 'NO-ID'}]`
    }));
    entries = approveAll(res.entries || []).map(e => ({ ...e, dsr: normSr(e.dsr), offerType: e.offerType === 'DISC' ? 'DISC' : 'OIL', discount: Number(e.discount) || 0 }));
    gifts = res.gifts || {};
    if (res.winners) lotteryWinners = res.winners;
    if (res.giftItems) lotteryGiftItems = res.giftItems;
    if (res.dec31Gifts) dec31ExclusiveGifts = res.dec31Gifts;
    if (res.payouts) payouts = res.payouts;
    if (res.audits) audits = res.audits;
    const st = res.settings || {};
    if (st.oil_stock_total != null) oilStockTotal = Number(st.oil_stock_total) || 0;
    if (st.offer_slab_photos) offerSlabPhotos = st.offer_slab_photos;
    if (st.fp_targets) fpTargets = st.fp_targets;
    if (st.pl_settings) { plSettings = { ...PL_DEFAULTS, ...st.pl_settings }; localStorage.setItem('md_pl_settings', JSON.stringify(plSettings)); }
    if (st.campaign) { campaign = { ...DEFAULT_CAMPAIGN, ...st.campaign }; localStorage.setItem('md_campaign', JSON.stringify(campaign)); renderDeadlineCountdown(); }
    handovers = res.handovers || [];
    if (Array.isArray(res.adminIds) && res.adminIds.length) adminIds = res.adminIds;
    if (Array.isArray(res.srs) && res.srs.length) { FP_SRS = res.srs.map(normSr); localStorage.setItem('md_cache_srs', JSON.stringify(FP_SRS)); }
    fillSrSelects();
    localStorage.setItem('md_cache_retailers', JSON.stringify(retailers));
    localStorage.setItem('md_cache_entries', JSON.stringify(entries));
    setSyncStatus('● Cloudflare D1 Live', 'bg-emerald-600');
    if (currentUser) refreshAllUI();
    return;
  }
  if (!currentUser) return; // session expired: login screen already shown
  // Offline: show the last data this device loaded
  retailers = JSON.parse(localStorage.getItem('md_cache_retailers') || '[]');
  entries = approveAll(JSON.parse(localStorage.getItem('md_cache_entries') || '[]'));
  setSyncStatus('● Offline Cache', 'bg-rose-600');
  if (res && res.error && !window._stateErrShown) { window._stateErrShown = true; alert('⚠️ সার্ভার থেকে ডেটা আসেনি, ফোনে আগের সেভ করা ডেটা দেখানো হচ্ছে।\n' + res.error); }
  refreshAllUI();
}

function handleImageUpload(fileInput, targetInputId, previewImgId) {
  const file = fileInput && fileInput.files && fileInput.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = function() {
      const maxSize = 360;
      let w = img.width, h = img.height;
      if (w > h && w > maxSize) { h = Math.round((h * maxSize) / w); w = maxSize; }
      else if (h >= w && h > maxSize) { w = Math.round((w * maxSize) / h); h = maxSize; }
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
      const target = document.getElementById(targetInputId);
      if (target) target.value = dataUrl;
      const prev = document.getElementById(previewImgId);
      if (prev) { prev.src = dataUrl; prev.classList.remove('hidden'); }
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function renderDeadlineCountdown() {
  const st = campaignStatus();
  const c = campaign;
  const badge = document.getElementById('deadlineBadge');
  const banner = document.getElementById('deadlineAlertBanner');
  if (st.code === 'running') {
    badge.textContent = st.days > 0 ? `⏰ অফার শেষ হতে ${st.days} দিন` : '🚨 আজ অফারের শেষ দিন';
    if (banner) banner.textContent = `শর্তাবলি: সর্বোচ্চ ${c.maxInvoices || 2}টি ইনভয়েসে লিফটিং • ${bnDate(c.end)} (আর ${st.days} দিন)-এর মধ্যে বকেয়া পরিশোধ (Due = ৳0) সাপেক্ষে গিফট প্রযোজ্য।`;
  } else if (st.code === 'upcoming') {
    badge.textContent = `🗓️ অফার শুরু ${bnDate(c.start)}`;
    if (banner) banner.textContent = `${c.name} ${bnDate(c.start)} থেকে ${bnDate(c.end)} পর্যন্ত চলবে।`;
  } else if (st.code === 'ended') {
    badge.textContent = '⌛ অফার শেষ • নতুন অফার নেই';
    if (banner) banner.textContent = `অফার ${bnDate(c.end)}-এ শেষ হয়েছে। শুধু বাকি গিফট ডেলিভারির কাজ চলছে।`;
  } else {
    badge.textContent = '⏸️ কোনো অফার চালু নেই';
    if (banner) banner.textContent = 'এখন কোনো অফার চালু নেই।';
  }
  badge.className = `font-bold whitespace-nowrap ${st.code === 'running' ? 'text-[#C2410C]' : 'text-slate-500'}`;
  applyCampaignUI();
}

// The login screen: User ID + PIN only (no list of accounts on the screen). The last ID used on this device is filled in.
function renderLoginGate() {
  document.getElementById('loginGate').classList.remove('hidden');
  document.getElementById('mainPortal').classList.add('hidden');
  document.getElementById('gateSuccess').classList.add('hidden');
  document.getElementById('gateLoginForm').classList.remove('hidden');
  const idBox = document.getElementById('gateUserId');
  if (!idBox.value) idBox.value = localStorage.getItem('md_last_uid') || '';
  setTimeout(() => (idBox.value ? document.getElementById('gatePin') : idBox).focus(), 60);
}

async function handleGateLogin(ev) {
  ev.preventDefault();
  const uid = document.getElementById('gateUserId').value.trim().toUpperCase();
  const pin = document.getElementById('gatePin').value.trim();
  const btn = ev.target.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;
  let data = {};
  try {
    const r = await fetch(CF_API + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: uid, pin }) });
    data = await r.json().catch(() => ({ error: 'HTTP ' + r.status }));
  } catch (e) { data = { error: 'নেটওয়ার্ক সমস্যা: ' + e.message }; }
  if (btn) btn.disabled = false;
  document.getElementById('gatePin').value = '';
  if (data.mustChangePin) { showNewPinForm(uid, pin, data.user); return; }
  if (!data.token) {
    alert(data.error === 'Wrong User ID or PIN' ? 'ভুল User ID অথবা PIN দিয়েছেন।' : (data.error || 'লগইন হয়নি'));
    return;
  }
  finishLogin(data);
}

// A login with an old/simple PIN gets no session: the user sets their own PIN here first
let pendingPinLogin = null;
function showNewPinForm(uid, pin, user) {
  pendingPinLogin = { uid, pin };
  document.getElementById('newPinWho').textContent = (user && user.label) || uid;
  document.querySelector('#loginGate form[onsubmit^="handleGateLogin"]').classList.add('hidden');
  document.getElementById('newPinForm').classList.remove('hidden');
  document.getElementById('newPin1').value = ''; document.getElementById('newPin2').value = '';
  document.getElementById('newPin1').focus();
}
function cancelNewPin() {
  pendingPinLogin = null;
  document.getElementById('newPinForm').classList.add('hidden');
  document.querySelector('#loginGate form[onsubmit^="handleGateLogin"]').classList.remove('hidden');
}
async function handleNewPin(ev) {
  ev.preventDefault();
  if (!pendingPinLogin) return cancelNewPin();
  const a = document.getElementById('newPin1').value.trim(), b2 = document.getElementById('newPin2').value.trim();
  if (!/^\d{6,8}$/.test(a)) return alert('PIN অবশ্যই ৬ থেকে ৮ সংখ্যার হতে হবে।');
  if (a !== b2) return alert('দুইবার লেখা PIN মেলেনি। আবার লিখুন।');
  const btn = ev.target.querySelector('button[type="submit"]'); if (btn) btn.disabled = true;
  let data = {};
  try {
    const r = await fetch(CF_API + '/api/auth/change-pin', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: pendingPinLogin.uid, pin: pendingPinLogin.pin, newPin: a }) });
    data = await r.json().catch(() => ({ error: 'HTTP ' + r.status }));
  } catch (e) { data = { error: 'নেটওয়ার্ক সমস্যা: ' + e.message }; }
  if (btn) btn.disabled = false;
  if (!data.token) {
    if (data.error === 'WEAK_PIN') return alert('এই PIN টি খুব সহজ বা আগের PIN। অন্য একটি PIN দিন।');
    alert(data.error || 'PIN সেভ হয়নি'); return cancelNewPin();
  }
  pendingPinLogin = null;
  document.getElementById('newPin1').value = ''; document.getElementById('newPin2').value = '';
  cancelNewPin();
  alert('✅ নতুন PIN সেভ হয়েছে। এরপর থেকে এই PIN দিয়ে লগইন করবেন।');
  finishLogin(data);
}

function finishLogin(data) {
  localStorage.setItem('md_last_uid', data.user.id);
  // Liquid login screen: a short tick-mark before the dashboard opens
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (document.documentElement.getAttribute('data-login') === 'liquid' && !calm && !document.getElementById('loginGate').classList.contains('hidden')) {
    document.getElementById('gateLoginForm').classList.add('hidden');
    document.getElementById('newPinForm').classList.add('hidden');
    document.getElementById('gateSuccessWho').textContent = 'স্বাগতম, ' + ((data.user.label || data.user.id).replace(/\s*\(.*$/, ''));
    document.getElementById('gateSuccess').classList.remove('hidden');
    if (typeof playUiSound === 'function') playUiSound('toggle');
    setTimeout(() => openPortalAfterLogin(data), 1150);
    return;
  }
  openPortalAfterLogin(data);
}
function openPortalAfterLogin(data) {
  document.getElementById('gateSuccess').classList.add('hidden');
  document.getElementById('gateLoginForm').classList.remove('hidden');
  sessionInfo = data.user;
  currentUser = data.user.id;
  localStorage.setItem('md_session_token', data.token);
  localStorage.setItem('md_session_info', JSON.stringify(sessionInfo));
  localStorage.setItem('md_session_user', currentUser);
  document.getElementById('loginGate').classList.add('hidden');
  document.getElementById('mainPortal').classList.remove('hidden');
  tabHistory = ['home']; renderTabOnly('home');
  applyUserPermissions();
  loadPortalState();
}

// Forget the login and all business data cached on this device (important on shared phones)
function clearLocalSession() {
  currentUser = null;
  sessionInfo = null;
  ['md_session_token', 'md_session_info', 'md_session_user', 'md_users'].forEach(k => localStorage.removeItem(k));
  Object.keys(localStorage).filter(k => k.startsWith('md_cache_')).forEach(k => localStorage.removeItem(k));
  retailers = []; entries = []; gifts = {}; lotteryWinners = []; payouts = []; audits = [];
}

async function logoutToGate() {
  if (getAuthToken()) await cfPost('/api/auth/logout', {});
  clearLocalSession();
  document.getElementById('gatePin').value = '';
  renderLoginGate();
}

function closeAnyOpenModal() {
  const nav = document.getElementById('sideNav');
  if (nav && !nav.classList.contains('-translate-x-full') && window.innerWidth < 1024) { toggleSideNav(false); return true; }
  const modals = ['uiPanel', 'plSettingsModal', 'fpTargetModal', 'recycleModal', 'campaignModal', 'photoViewer', 'handoverModal', 'congratsModal', 'ledgerModal', 'entryEditModal', 'lotterySpinnerModal', 'srDeliveryModal', 'dec31GiftModal', 'lotteryModal', 'offerPhotoModal', 'retailerModal', 'closingModal', 'pinModal', 'memoModal'];
  for (const id of modals) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains('hidden')) { el.classList.add('hidden'); return true; }
  }
  return false;
}

function setupBackNavigationGuard() {
  try {
    history.replaceState({ appGuard: true, tab: 'home' }, '', location.href);
    history.pushState({ appGuard: true, tab: 'home' }, '', location.href);
  } catch (e) {}
  window.addEventListener('popstate', function() {
    if (closeAnyOpenModal()) { try { history.pushState({ appGuard: true }, '', location.href); } catch (e) {} return; }
    if (tabHistory.length > 1) {
      tabHistory.pop();
      const prevTab = tabHistory[tabHistory.length - 1] || 'home';
      renderTabOnly(prevTab);
      try { history.pushState({ appGuard: true, tab: prevTab }, '', location.href); } catch (e) {}
      return;
    }
    if (!confirm('আপনি কি অ্যাপ/ওয়েবসাইট থেকে বের হতে চান?')) {
      try { history.pushState({ appGuard: true, tab: 'home' }, '', location.href); } catch (e) {}
    }
  });
}

function renderTabOnly(tabName) {
  ['home', 'entry', 'lottery', 'offer', 'disc', 'pl', 'ledger', 'cash', 'msgs', 'meet', 'incentive', 'summary'].forEach(t => {
    document.getElementById(`view-${t}`).classList.toggle('hidden', t !== tabName);
    const btn = document.getElementById(`tab-${t}`);
    if (btn) btn.classList.toggle('active', t === tabName);
  });
  toggleSideNav(false);
  window.scrollTo({ top: 0 });
}

function toggleSideNav(open) {
  const nav = document.getElementById('sideNav');
  if (!nav) return;
  nav.classList.toggle('-translate-x-full', !open);
  document.getElementById('sideNavBackdrop').classList.toggle('hidden', !open);
  const who = document.getElementById('sideNavUser');
  if (who && typeof currentUser !== 'undefined') who.textContent = currentUser ? `Login: ${currentUser}` : '';
}

function switchTab(tabName) {
  renderTabOnly(tabName);
  if (tabHistory[tabHistory.length - 1] !== tabName) {
    tabHistory.push(tabName);
    try { history.pushState({ appGuard: true, tab: tabName }, '', location.href); } catch (e) {}
  }
}

function loadFromGoogleSheet() {
  if (typeof google !== 'undefined' && google.script && google.script.run) {
    google.script.run
      .withSuccessHandler(res => {
        retailers = (res.retailers || []).map((r, i) => ({
          ...r,
          rowIndex: r.rowIndex || (5 + i),
          lookupKey: `${r.name} [${r.dsr} - ${r.id || 'NO-ID'}]`
        }));
        entries = approveAll(res.entries || []);
        gifts = res.gifts || {};
        if (res.winners) lotteryWinners = res.winners;
        if (res.giftItems) lotteryGiftItems = res.giftItems;
        if (res.dec31Gifts) dec31ExclusiveGifts = res.dec31Gifts;
        if (res.payouts) payouts = res.payouts;
        if (res.audits) audits = res.audits;
        localStorage.setItem('md_cache_retailers', JSON.stringify(retailers));
        localStorage.setItem('md_cache_entries', JSON.stringify(entries));
        localStorage.setItem('md_cache_gifts', JSON.stringify(gifts));
        localStorage.setItem('md_cache_lottery', JSON.stringify(lotteryWinners));
        localStorage.setItem('md_lottery_gift_items', JSON.stringify(lotteryGiftItems));
        localStorage.setItem('md_dec31_exclusive_gifts', JSON.stringify(dec31ExclusiveGifts));
        localStorage.setItem('md_cache_payouts', JSON.stringify(payouts));
        localStorage.setItem('md_cache_audits', JSON.stringify(audits));
        setSyncStatus('● Live Synced', 'bg-emerald-600');
        if (currentUser) refreshAllUI();
      })
      .withFailureHandler(() => { loadFromLocalCache(); setSyncStatus('● Offline Cache', 'bg-rose-600'); })
      .getInitialData();
  } else {
    loadFromLocalCache();
    setSyncStatus('● Preview Mode', 'bg-blue-600');
  }
}

function loadFromLocalCache() {
  retailers = JSON.parse(localStorage.getItem('md_cache_retailers') || '[]');
  entries = approveAll(JSON.parse(localStorage.getItem('md_cache_entries') || '[]'));
  gifts = JSON.parse(localStorage.getItem('md_cache_gifts') || '{}');
  lotteryWinners = JSON.parse(localStorage.getItem('md_cache_lottery') || '[]');
  lotteryGiftItems = JSON.parse(localStorage.getItem('md_lottery_gift_items') || '[]');
  payouts = JSON.parse(localStorage.getItem('md_cache_payouts') || '[]');
  audits = JSON.parse(localStorage.getItem('md_cache_audits') || '[]');
  if (currentUser) refreshAllUI();
}

function setSyncStatus(text, cls) {
  const el = document.getElementById('syncBadge');
  el.textContent = text;
  el.className = `text-[11px] ${cls} text-white px-2 py-1 rounded-full font-semibold whitespace-nowrap hidden sm:inline-block`;
}

const normSr = (v) => String(v || '').trim().toUpperCase();
function getUserObj() { return (sessionInfo && sessionInfo.id === currentUser) ? { ...sessionInfo, dsr: normSr(sessionInfo.dsr) } : { role: 'SR', dsr: '__NONE__', label: 'SR' }; }
function isAdminUser() { return getUserObj().role === 'ADMIN'; }
function getScopedRetailers() { const u = getUserObj(); return u.role === 'ADMIN' ? retailers : retailers.filter(r => r.dsr === u.dsr); }
function getScopedEntries() { const u = getUserObj(); return u.role === 'ADMIN' ? entries : entries.filter(e => e.dsr === u.dsr); }

function applyUserPermissions() {
  const u = getUserObj();
  const admin = isAdminUser();
  document.getElementById('currentUserBadge').textContent = currentUser;
  document.getElementById('headerTitle').textContent = admin
    ? `Admin Portal`
    : `SR ড্যাশবোর্ড — ${u.dsr}`;
  document.getElementById('headerAvatar').textContent = (currentUser || '?').replace(/^SR-/, '').charAt(0);

  document.getElementById('btnManagePins').classList.toggle('hidden', !admin);
  document.getElementById('btnRecycle').classList.toggle('hidden', !admin);
  document.getElementById('btnBackup').classList.toggle('hidden', !admin);
  document.getElementById('tab-msgs').classList.toggle('hidden', !admin);
  document.getElementById('tab-pl').classList.toggle('hidden', !admin);
  const autoWA = document.getElementById('chkAutoWA'); if (autoWA) autoWA.checked = localStorage.getItem('md_auto_wa') !== '0';
  document.getElementById('btnAddRetailer').classList.toggle('hidden', !admin);
  document.getElementById('btnArchiveMonth').classList.toggle('hidden', !admin);
  document.getElementById('btnSetOilStock').classList.toggle('hidden', !admin);
  document.getElementById('btnOilBuys').classList.toggle('hidden', !admin);
  document.getElementById('thOilPrice').classList.toggle('hidden', !admin);
  document.getElementById('btnFltSubmitted').classList.toggle('hidden', !admin);
  document.getElementById('btnSetOfferPhotos').classList.toggle('hidden', !admin);
  document.getElementById('btnSetDec31Gifts').classList.toggle('hidden', !admin);
  document.getElementById('managerIncentiveSection').classList.toggle('hidden', !admin);
  document.getElementById('adminLotteryControls').classList.toggle('hidden', !admin);
  document.getElementById('auditSection').classList.toggle('hidden', !admin);

  const srSelect = document.getElementById('inpSrFilter');
  if (!admin) { srSelect.value = u.dsr; srSelect.disabled = true; }
  else { srSelect.disabled = false; }
  const saleFormEl = document.getElementById('saleForm');
  const inpQtyEl = document.getElementById('inpQty');
  const inpAmtEl = document.getElementById('inpSaleAmt');
  const inpCashEl = document.getElementById('inpCashPaid');
  const inpNoteEl = document.getElementById('inpNote');
  let lockBanner = document.getElementById('srReadOnlyBanner');
  if (!lockBanner && saleFormEl) {
    lockBanner = document.createElement('div');
    lockBanner.id = 'srReadOnlyBanner';
    lockBanner.className = 'hidden rounded-xl border-2 border-amber-400 bg-amber-50 text-amber-950 px-4 py-3 text-xs font-extrabold flex items-center justify-between gap-2';
    lockBanner.innerHTML = '<span>🔒 SR ভিউ-অনলি মোড: Sale Qty, Sale Amount এবং Cash Paid লক করা আছে। শুধুমাত্র Admin (ADMIN, MAMUN, CHANDAN) এন্ট্রি দিতে পারবেন।</span><span class="bg-amber-400 text-[#0E2A47] px-2 py-0.5 rounded text-[10px]">LOCKED</span>';
    saleFormEl.parentNode.insertBefore(lockBanner, saleFormEl);
  }
  if (lockBanner) lockBanner.classList.add('hidden');
  // SR: show only their own target/dashboard — hide the sale entry form and entry-mode buttons
  if (saleFormEl) saleFormEl.classList.toggle('hidden', !admin);
  const modeBtns = document.querySelector('#view-entry button[onclick="setEntryMode(\'sale\')"]');
  if (modeBtns && modeBtns.parentElement) modeBtns.parentElement.classList.toggle('hidden', !admin);

  [inpQtyEl, inpAmtEl, inpCashEl, inpNoteEl].forEach(el => {
    if (!el) return;
    el.readOnly = !admin;
    el.disabled = !admin;
    el.classList.toggle('bg-slate-100', !admin);
    el.classList.toggle('cursor-not-allowed', !admin);
  });

  if (saleFormEl) {
    saleFormEl.querySelectorAll('button[type="submit"]').forEach(btn => {
      btn.disabled = !admin;
      btn.classList.toggle('opacity-40', !admin);
      btn.classList.toggle('cursor-not-allowed', !admin);
    });
  }

}

function refreshAllUI() {
  if (!currentUser) return;
  // Each section renders on its own, so one error can't blank the rest of the page
  [fillSrSelects, populateRetailerDropdown, refreshAutoInvoice, renderKPIs, renderSrMyTarget, renderRecentEntries,
   renderAdminLottery, renderOfferTable, renderLedger, renderIncentives, renderSRSummary, renderLedgerModal, renderTodaySummary, renderHandovers, renderMessages, renderDiscount, renderProfitLoss, renderHome].forEach(fn => {
    try { fn(); } catch (err) { console.error('Render failed:', fn.name, err); }
  });
}
