// Dashboard (home page)
// Part of the portal page (index.html); the files load in order and share one set of names.

// ---------- Dashboard (home) ----------
// Signal waves like the logo: three arcs, each one fills a third of the month's target
function signalSvg(pct, large) {
  const arcs = [32, 56, 80].map((r, i) => {
    const fill = Math.max(0, Math.min(1, (pct - i * 100 / 3) / (100 / 3))) * 100;
    const d = `M 18 ${100 - r} A ${r} ${r} 0 0 1 ${18 + r} 100`;
    return `<path d="${d}" fill="none" class="sig-track" stroke="#E2E8F0" stroke-width="13" stroke-linecap="round"/>` +
      (fill > 0 ? `<path d="${d}" fill="none" stroke="url(#sigGrad)" stroke-width="13" stroke-linecap="round" pathLength="100" stroke-dasharray="${fill.toFixed(1)} 100"/>` : '');
  }).join('');
  return `<svg viewBox="0 0 108 112" class="${large ? 'w-20 h-20' : 'w-11 h-11 sm:w-20 sm:h-20'} shrink-0" aria-hidden="true"><defs><linearGradient id="sigGrad" x1="0" y1="1" x2="1" y2="0"><stop offset="0" class="sig-from" stop-color="#F59E0B"/><stop offset="1" class="sig-to" stop-color="#E5482D"/></linearGradient></defs>${arcs}<circle class="sig-dot" cx="18" cy="100" r="9" fill="#1E6FD9"/></svg>`;
}

function renderHome() {
  const admin = isAdminUser();
  const today = todayBD();
  const u = getUserObj();
  const line = document.getElementById('homeDateLine');
  if (line) line.textContent = new Date(today + 'T00:00:00').toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  // Today at a glance
  const todayList = getScopedEntries().filter(e => e.date === today && e.status === 'Approved');
  const tQty = todayList.reduce((s, e) => s + e.qty, 0);
  const tCash = todayList.reduce((s, e) => s + e.cashPaid, 0);
  const due = getScopedRetailers().reduce((s, r) => { const d = getRetailerStats(r.lookupKey).due; return s + (d > 0 ? d : 0); }, 0);
  const big = (label, val, cls) => `<div class="rounded-xl bg-[#F3F6FA] px-2.5 sm:px-3 py-2.5 min-w-0"><div class="text-[11px] text-slate-500 font-semibold">${label}</div><div class="font-display text-[15px] sm:text-2xl font-bold tnum truncate ${cls}">${val}</div></div>`;
  const tb = document.getElementById('homeToday');
  if (tb) tb.innerHTML = big('আজ বিক্রি', `${tQty.toLocaleString()} পিস`, 'text-[#0E2A47]') + big('আজ জমা', `৳${tCash.toLocaleString()}`, 'text-[#12A150]') + big('মোট বাকি', `৳${due.toLocaleString()}`, 'text-[#D7263D]');

  // Shortcuts to the other pages
  const quick = [
    admin && ['entry', 'entry', 'নতুন এন্ট্রি', true],
    ['ledger', 'book', 'রিটেইলার ও বাকি'],
    ['lottery', 'ticket', 'লটারি'],
    ['cash', 'wallet', 'SR ক্যাশ'],
    admin && ['msgs', 'message', 'আজকের মেসেজ'],
    ['offer', 'gift', 'অফার'],
    ['disc', 'percent', 'ক্যাশ ডিসকাউন্ট'],
    admin && ['pl', 'trend', 'লাভ-ক্ষতি'],
    admin && ['meeting', 'users', 'মিটিং রিপোর্ট'],
    ['incentive', 'coins', 'ইনসেনটিভ'],
    ['summary', 'chart', 'সামারি']
  ].filter(Boolean);
  const qb = document.getElementById('homeQuick');
  if (qb) qb.innerHTML = quick.map(([t, ico, label, primary]) => `<button type="button" onclick="${t === 'meeting' ? 'openMeetingReport()' : `switchTab('${t}')`}" class="${primary ? 'bg-[#1E6FD9] text-white border-[#1E6FD9]' : 'bg-white text-[#0E2A47] border-slate-200 hover:border-[#1E6FD9]'} border rounded-xl px-3 py-3 text-sm font-semibold text-left flex items-center gap-3"><span class="w-8 h-8 rounded-lg ${primary ? 'bg-white/20' : 'bg-[#EAF1FB] text-[#185CB5]'} flex items-center justify-center text-base shrink-0">${icon(ico)}</span>${label}</button>`).join('');

  // This month's target, one signal card per SR
  const box = document.getElementById('homeFpTable');
  if (!box) return;
  const D = fpMonthData(today);
  const rows = admin ? D.rows : D.rows.filter(r => r.sr === u.dsr);
  box.innerHTML = rows.map(r => `
    <div class="${rows.length === 1 ? 'col-span-2 ' : ''}border ${r.pct >= 100 ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200'} rounded-xl p-2.5 sm:p-3 flex items-center gap-2 sm:gap-3">
      ${signalSvg(r.pct, rows.length === 1)}
      <div class="min-w-0 flex-1">
        <div class="flex items-baseline justify-between gap-2">
          <span class="font-display font-bold text-[#0E2A47] text-sm sm:text-base">${r.sr.charAt(0) + r.sr.slice(1).toLowerCase()}</span>
          <span class="font-display font-bold text-base sm:text-xl tnum ${r.pct >= 100 ? 'text-[#12A150]' : 'text-[#E5482D]'}">${r.pct.toFixed(0)}%</span>
        </div>
        <div class="text-[11px] sm:text-xs text-slate-600 tnum"><b class="text-[#0E2A47]">${r.ach.toLocaleString()}</b> / ${r.target.toLocaleString()} পিস</div>
        <div class="text-[10px] sm:text-[11px] text-slate-500 tnum leading-snug">${r.pct >= 100 ? '✓ টার্গেট পূর্ণ' : `বাকি ${r.rem.toLocaleString()} পিস`}${r.today ? ` • আজ <b class="text-[#12A150]">+${r.today.toLocaleString()}</b>` : ''}</div>
      </div>
    </div>`).join('');
  if (!D.total.target && admin) box.innerHTML = `<div class="col-span-2 xl:col-span-4 border border-dashed border-slate-300 rounded-xl p-4 text-center text-xs text-slate-600">${D.label}-এর টার্গেট এখনো সেট করা হয়নি। <button type="button" onclick="editFpTargets('${D.month}')" class="ml-1 bg-[#1E6FD9] text-white font-bold px-3 py-1.5 rounded-lg">🎯 টার্গেট সেট করুন</button></div>`;
  else if (!D.total.target) box.innerHTML = `<div class="col-span-2 xl:col-span-4 border border-dashed border-slate-300 rounded-xl p-4 text-center text-xs text-slate-500">${D.label}-এর টার্গেট এখনো সেট করা হয়নি।</div>`;
  const fa = document.getElementById('homeFpAdmin');
  if (fa) {
    fa.classList.toggle('hidden', !admin);
    if (admin) {
      const nm = nextMonthOf(D.month), nset = fpTargets[nm];
      const nTot = nset ? FP_SRS.reduce((a, sr) => a + (Number(nset[sr]) || 0), 0) : 0;
      fa.innerHTML = `<button type="button" onclick="editFpTargets('${D.month}')" class="bg-[#EAF1FB] hover:bg-[#DCE8F8] text-[#0E2A47] font-bold px-3 py-1.5 rounded-lg">🎯 ${monthNameBn(D.month).split(' ')[0]} মাসের টার্গেট বদলান</button>
        <button type="button" onclick="editFpTargets('${nm}')" class="${nset ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-[#1E6FD9] hover:bg-[#185CB5] text-white'} font-bold px-3 py-1.5 rounded-lg">${nset ? `✓ ${monthNameBn(nm).split(' ')[0]} মাসের টার্গেট সেট আছে (${nTot.toLocaleString()} পিস)` : `➕ ${monthNameBn(nm).split(' ')[0]} মাসের টার্গেট সেট করুন`}</button>`;
    }
  }
  const rem = admin ? D.total.rem : rows.reduce((s, r) => s + r.rem, 0);
  const note = document.getElementById('homeFpNote');
  if (note) note.innerHTML = `${D.label}${admin ? ` • মোট <b class="text-[#0E2A47] tnum">${D.total.ach.toLocaleString()} / ${D.total.target.toLocaleString()}</b> পিস (${D.total.pct.toFixed(1)}%)` : ''} • মাস শেষ হতে ${D.daysLeft} দিন${D.daysLeft > 0 && rem > 0 ? ` • প্রতিদিন দরকার ${Math.ceil(rem / D.daysLeft).toLocaleString()} পিস` : ''}`;
}

function toggleHeaderMenu(ev) {
  if (ev) ev.stopPropagation();
  const m = document.getElementById('headerMenu');
  const open = m.classList.contains('hidden');
  m.classList.toggle('hidden', !open);
  document.getElementById('btnHeaderMenu').setAttribute('aria-expanded', String(open));
}
document.addEventListener('click', e => {
  const m = document.getElementById('headerMenu');
  if (m && !m.classList.contains('hidden') && !m.contains(e.target)) toggleHeaderMenu();
});
