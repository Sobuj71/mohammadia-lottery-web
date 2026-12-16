// "মিটিং ও কাজ" tab: regular meetings, tasks for SRs, and the SRs' own updates.
// Admin plans the meeting, gives tasks (by hand or from suggestions made out of the live numbers), saves a snapshot of the numbers
// and next time sees what changed. An SR sees only their own tasks and marks them Pending / Doing / Done with progress and a note.
let mh = { meetings: [], tasks: [], loaded: false, busy: false, edit: null, sel: '' };
const mhE = s => esc(String(s == null ? '' : s));
const mhSt = { Pending: ['বাকি', 'bg-slate-100 text-slate-700'], Doing: ['চলছে', 'bg-amber-100 text-amber-800'], Done: ['শেষ', 'bg-emerald-100 text-emerald-800'] };
const mhKind = { due: 'বাকি আদায়', visit: 'দোকান ভিজিট', slab: 'স্ল্যাব', target: 'টার্গেট', other: 'অন্যান্য' };
const mhUnit = { due: '৳', visit: 'টি দোকান', slab: 'টি দোকান', target: 'পিস', other: '' };

async function mhLoad(force) {
  if (!currentUser || mh.busy) return;
  mh.busy = true;
  try {
    const r = await cfGet('/api/meeting/state');
    mh.meetings = r.meetings || []; mh.tasks = r.tasks || []; mh.loaded = true;
  } catch (e) { console.error('meeting load', e); } finally { mh.busy = false; }
  mhRender(); mhBadge();
}
const mhOverdue = t => t.status !== 'Done' && t.dueDate && t.dueDate < todayBD();
const mhOpen = () => mh.tasks.filter(t => t.status !== 'Done');
function mhBadge() {
  const n = mhOpen().length, od = mh.tasks.filter(mhOverdue).length;
  const b = document.getElementById('meetBadge'); if (!b) return;
  b.textContent = od ? od : n; b.classList.toggle('hidden', !n); b.className = 'ml-auto text-[10px] font-bold rounded-full px-1.5 py-0.5 ' + (od ? 'bg-rose-500 text-white' : 'bg-amber-400 text-slate-900') + (n ? '' : ' hidden');
}
// Progress we can work out ourselves from the shop data (the SR may still enter it by hand)
function mhAuto(t) {
  const keys = t.shopKeys || [], since = (t.createdAt || '').slice(0, 10);
  if (!keys.length) return null;
  if (t.kind === 'due') {
    const base = t.baseline && t.baseline.due || {};
    const got = keys.reduce((s, k) => { const b = Number(base[k]) || 0; if (!retailers.some(r => r.lookupKey === k)) return s; return s + Math.max(b - Math.max(getRetailerStats(k).due, 0), 0); }, 0);
    return { val: Math.round(got), unit: '৳' };
  }
  if (t.kind === 'visit') {
    const n = keys.filter(k => entries.some(e => e.lookupKey === k && e.status === 'Approved' && e.qty > 0 && e.date >= since)).length;
    return { val: n, unit: 'টি দোকান' };
  }
  if (t.kind === 'slab') {
    const base = t.baseline && t.baseline.slab || {};
    const n = keys.filter(k => { const s = getRetailerStats(k); return base[k] != null && s.slabIdx > base[k]; }).length;
    return { val: n, unit: 'টি দোকান' };
  }
  return null;
}
function mhPct(t) {
  if (t.status === 'Done') return 100;
  const g = Number(t.goal) || 0; if (!g) return t.status === 'Doing' ? 50 : 0;
  return Math.min(100, Math.round((Number(t.progress) || 0) / g * 100));
}
const mhBar = (p, c) => `<div class="h-2 rounded-full bg-slate-200 overflow-hidden"><div class="h-full rounded-full ${c || 'bg-emerald-500'}" style="width:${p}%"></div></div>`;

function mhTaskCard(t, admin) {
  const [lab, cls] = mhSt[t.status] || mhSt.Pending, od = mhOverdue(t), p = mhPct(t), auto = mhAuto(t);
  const unit = t.unit || mhUnit[t.kind] || '';
  const shops = (t.shopKeys || []).map(k => (retailers.find(r => r.lookupKey === k) || {}).name).filter(Boolean);
  return `<div class="rounded-xl border ${od ? 'border-rose-300 bg-rose-50/60' : 'border-slate-200 bg-white'} p-3 space-y-2" data-task="${mhE(t.id)}">
    <div class="flex flex-wrap items-start gap-2">
      <div class="flex-1 min-w-[12rem]">
        <div class="font-bold text-[#0E2A47] text-sm">${mhE(t.title)}</div>
        <div class="text-[11px] text-slate-500 mt-0.5">${admin ? `<b>${mhE(mtCap(t.sr))}</b> · ` : ''}${mhKind[t.kind] || ''}${t.dueDate ? ` · শেষ তারিখ ${bnDate(t.dueDate)}` : ''}${od ? ' · <b class="text-rose-600">দেরি হয়ে গেছে</b>' : ''}</div>
      </div>
      <span class="text-[11px] font-bold rounded-full px-2 py-0.5 ${cls}">${lab}</span>
      ${t.adminOk ? '<span class="text-[11px] font-bold rounded-full px-2 py-0.5 bg-blue-100 text-blue-800">অ্যাডমিন যাচাই ✓</span>' : (t.status === 'Done' ? '<span class="text-[11px] rounded-full px-2 py-0.5 bg-slate-100 text-slate-600">যাচাইয়ের অপেক্ষায়</span>' : '')}
    </div>
    ${t.details ? `<div class="text-xs text-slate-600 whitespace-pre-line">${mhE(t.details)}</div>` : ''}
    ${shops.length ? `<div class="text-[11px] text-slate-500">দোকান: ${shops.slice(0, 8).map(mhE).join(', ')}${shops.length > 8 ? ` +${shops.length - 8}` : ''}</div>` : ''}
    ${t.goal ? `<div class="flex items-center gap-2 text-[11px] text-slate-600"><div class="flex-1">${mhBar(p, p >= 100 ? 'bg-emerald-500' : 'bg-blue-500')}</div><span class="font-semibold whitespace-nowrap">${mtN(t.progress)} / ${mtN(t.goal)} ${mhE(unit)}</span></div>` : ''}
    ${auto ? `<div class="text-[11px] text-blue-700">সিস্টেম হিসাব: ${mtN(auto.val)} ${auto.unit} ${auto.val !== Number(t.progress) && t.status !== 'Done' ? `<button class="underline font-semibold ml-1" onclick="mhSetProgress('${t.id}',${auto.val})">এটা বসান</button>` : ''}</div>` : ''}
    ${t.srNote ? `<div class="text-xs rounded-lg bg-slate-50 border border-slate-200 p-2"><b>SR-এর নোট:</b> ${mhE(t.srNote)}</div>` : ''}
    ${t.adminNote ? `<div class="text-xs rounded-lg bg-blue-50 border border-blue-200 p-2"><b>অ্যাডমিনের মন্তব্য:</b> ${mhE(t.adminNote)}</div>` : ''}
    <div class="flex flex-wrap items-center gap-1.5 pt-1">
      ${['Pending', 'Doing', 'Done'].map(s => `<button onclick="mhSetStatus('${t.id}','${s}')" class="text-xs font-semibold rounded-lg border px-2.5 py-1.5 ${t.status === s ? 'bg-[#1E6FD9] text-white border-[#1E6FD9]' : 'bg-white text-slate-700 border-slate-300'}">${mhSt[s][0]}</button>`).join('')}
      <button onclick="mhUpdateDialog('${t.id}')" class="text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 px-2.5 py-1.5">আপডেট / নোট</button>
      ${admin ? `<button onclick="mhVerify('${t.id}')" class="text-xs font-semibold rounded-lg border border-blue-300 bg-blue-50 text-blue-800 px-2.5 py-1.5">${t.adminOk ? 'যাচাই তুলুন' : 'যাচাই ✓'}</button>
        <button onclick="mhTaskForm('${t.id}')" class="text-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">সম্পাদনা</button>
        <button onclick="mhTaskDel('${t.id}')" class="text-xs rounded-lg border border-rose-300 bg-white text-rose-700 px-2.5 py-1.5">মুছুন</button>` : ''}
    </div></div>`;
}

function mhStats(list) {
  const done = list.filter(t => t.status === 'Done').length, od = list.filter(mhOverdue).length;
  return { n: list.length, done, od, doing: list.filter(t => t.status === 'Doing').length, ok: list.filter(t => t.adminOk).length, pct: list.length ? Math.round(done / list.length * 100) : 0 };
}
function mhNextMeeting() {
  const t = todayBD();
  return mh.meetings.filter(m => m.status !== 'Held' && m.date >= t).sort((a, b) => a.date.localeCompare(b.date))[0] || null;
}
function mhLastHeld(beforeId) {
  return mh.meetings.filter(m => m.status === 'Held' && m.snapshot && m.id !== beforeId).sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}
function mhRender() {
  const el = document.getElementById('meetBody'); if (!el) return;
  if (!currentUser) return;
  if (!mh.loaded) { el.innerHTML = '<div class="text-sm text-slate-500 p-4">লোড হচ্ছে…</div>'; return; }
  el.innerHTML = isAdminUser() ? mhAdminHtml() : mhSrHtml();
}

// ---------------- SR view ----------------
function mhSrHtml() {
  const s = mhStats(mh.tasks), next = mhNextMeeting();
  const open = mh.tasks.filter(t => t.status !== 'Done').sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9'));
  const done = mh.tasks.filter(t => t.status === 'Done').slice(0, 20);
  return `<div class="space-y-4">
    ${next ? mhNextCard(next, false) : '<div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">পরের মিটিং এখনও ঠিক হয়নি।</div>'}
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
      ${[['মোট কাজ', s.n], ['শেষ', s.done], ['বাকি', s.n - s.done], ['দেরি', s.od]].map(([l, v], i) => `<div class="rounded-xl border ${i === 3 && v ? 'border-rose-300 bg-rose-50/60' : 'border-slate-200 bg-white'} p-3 text-center"><div class="text-2xl font-extrabold text-[#0E2A47]">${v}</div><div class="text-[11px] text-slate-500">${l}</div></div>`).join('')}
    </div>
    <div class="rounded-xl border border-slate-200 bg-white p-3"><div class="flex justify-between text-xs font-semibold mb-1"><span>আমার অগ্রগতি</span><span>${s.pct}%</span></div>${mhBar(s.pct)}</div>
    <div><div class="text-sm font-bold text-[#0E2A47] mb-2">আমার কাজ (${open.length})</div>
      <div class="space-y-2">${open.length ? open.map(t => mhTaskCard(t, false)).join('') : '<div class="text-sm text-slate-500 rounded-xl border border-dashed border-slate-300 p-4 text-center">কোনো বাকি কাজ নেই। 👏</div>'}</div></div>
    ${done.length ? `<details class="rounded-xl border border-slate-200 bg-white p-3"><summary class="text-sm font-bold cursor-pointer">শেষ করা কাজ (${done.length})</summary><div class="space-y-2 mt-2">${done.map(t => mhTaskCard(t, false)).join('')}</div></details>` : ''}
  </div>`;
}
function mhNextCard(m, admin) {
  const d = dayDiff(todayBD(), m.date);
  const when = d === 0 ? 'আজ' : d === 1 ? 'আগামীকাল' : `${d} দিন পরে`;
  return `<div class="rounded-2xl border border-blue-200 bg-blue-50/70 p-3 sm:p-4">
    <div class="flex flex-wrap items-center gap-2"><div class="text-xs font-bold text-blue-800">পরের মিটিং</div><span class="text-[11px] font-bold rounded-full bg-blue-600 text-white px-2 py-0.5">${when}</span></div>
    <div class="font-extrabold text-[#0E2A47] mt-1">${mhE(m.title || 'নিয়মিত মিটিং')} · ${bnDate(m.date)}</div>
    ${m.agenda ? `<div class="text-xs text-slate-700 whitespace-pre-line mt-1">${mhE(m.agenda)}</div>` : ''}
    ${admin ? `<div class="flex flex-wrap gap-2 mt-2"><button onclick="mhMeetingForm('${m.id}')" class="text-xs font-semibold rounded-lg border border-blue-300 bg-white px-2.5 py-1.5">সম্পাদনা</button><button onclick="mhHold('${m.id}')" class="text-xs font-semibold rounded-lg bg-[#1E6FD9] text-white px-2.5 py-1.5">মিটিং হয়ে গেছে, সংরক্ষণ করুন</button><button onclick="openMeetingReport()" class="text-xs font-semibold rounded-lg border border-blue-300 bg-white px-2.5 py-1.5">রিপোর্ট দেখুন</button></div>` : ''}
  </div>`;
}

// ---------------- Admin view ----------------
function mhAdminHtml() {
  const next = mhNextMeeting(), all = mhStats(mh.tasks);
  const srs = FP_SRS;
  const sel = mh.sel || '';
  const shown = mh.tasks.filter(t => !sel || t.sr === sel);
  const open = shown.filter(t => t.status !== 'Done').sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9'));
  const done = shown.filter(t => t.status === 'Done').sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const toCheck = mh.tasks.filter(t => t.status === 'Done' && !t.adminOk).length;
  const held = mh.meetings.filter(m => m.status === 'Held').sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="space-y-4">
    <div class="flex flex-wrap gap-2">
      <button onclick="mhMeetingForm()" class="text-sm font-semibold rounded-xl bg-[#1E6FD9] text-white px-3 py-2">+ নতুন মিটিং</button>
      <button onclick="mhDaily()" class="text-sm font-semibold rounded-xl border border-emerald-400 bg-emerald-50 text-emerald-800 px-3 py-2">আজকের দৈনিক মিটিং</button>
      <button onclick="mhSuggest()" class="text-sm font-semibold rounded-xl border border-blue-300 bg-blue-50 text-blue-800 px-3 py-2">সিস্টেম থেকে কাজ প্রস্তাব</button>
      <button onclick="mhTaskForm()" class="text-sm font-semibold rounded-xl border border-slate-300 bg-white px-3 py-2">+ নিজে কাজ দিন</button>
      <button onclick="openMeetingReport()" class="text-sm font-semibold rounded-xl border border-slate-300 bg-white px-3 py-2">মিটিং রিপোর্ট</button>
    </div>
    ${next ? mhNextCard(next, true) : `<div class="rounded-xl border border-dashed border-slate-300 p-3 text-sm text-slate-600">পরের মিটিং ঠিক করা নেই। "নতুন মিটিং" দিয়ে তারিখ দিন, SR-রা নিজেদের ট্যাবে তা দেখবে।</div>`}
    <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
      ${[['মোট কাজ', all.n, ''], ['শেষ', all.done, ''], ['চলছে', all.doing, ''], ['দেরি', all.od, all.od ? 'rose' : ''], ['যাচাই বাকি', toCheck, toCheck ? 'amber' : '']].map(([l, v, c]) => `<div class="rounded-xl border ${c === 'rose' ? 'border-rose-300 bg-rose-50/60' : c === 'amber' ? 'border-amber-300 bg-amber-50/60' : 'border-slate-200 bg-white'} p-3 text-center"><div class="text-2xl font-extrabold text-[#0E2A47]">${v}</div><div class="text-[11px] text-slate-500">${l}</div></div>`).join('')}
    </div>
    <div>
      <div class="text-sm font-bold text-[#0E2A47] mb-2">SR অনুযায়ী কাজের অবস্থা</div>
      <div class="grid sm:grid-cols-2 gap-2">${srs.map(sr => {
        const l = mh.tasks.filter(t => t.sr === sr), s = mhStats(l);
        return `<button onclick="mhFilter('${sr}')" class="text-left rounded-xl border ${sel === sr ? 'border-[#1E6FD9] ring-2 ring-blue-200' : 'border-slate-200'} bg-white p-3">
          <div class="flex justify-between text-sm font-bold"><span>${mtCap(sr)}</span><span>${s.pct}%</span></div>
          <div class="my-1.5">${mhBar(s.pct)}</div>
          <div class="text-[11px] text-slate-500">${s.n ? `${s.done}/${s.n} শেষ${s.doing ? ` · ${s.doing} চলছে` : ''}${s.od ? ` · <b class="text-rose-600">${s.od} দেরি</b>` : ''}` : 'কোনো কাজ দেওয়া নেই'}</div></button>`;
      }).join('')}</div>
      ${sel ? `<div class="flex gap-2 mt-2"><button onclick="mhFilter('')" class="text-xs underline">সব SR দেখুন</button><button onclick="mhWhatsApp('${sel}')" class="text-xs font-semibold rounded-lg border border-emerald-400 bg-emerald-50 text-emerald-800 px-2.5 py-1">${mtCap(sel)}-কে WhatsApp এ কাজের তালিকা</button></div>` : ''}
    </div>
    <div><div class="text-sm font-bold text-[#0E2A47] mb-2">চলমান কাজ (${open.length})</div>
      <div class="space-y-2">${open.length ? open.map(t => mhTaskCard(t, true)).join('') : '<div class="text-sm text-slate-500 rounded-xl border border-dashed border-slate-300 p-4 text-center">কোনো চলমান কাজ নেই</div>'}</div></div>
    ${done.length ? `<details class="rounded-xl border border-slate-200 bg-white p-3" ${toCheck ? 'open' : ''}><summary class="text-sm font-bold cursor-pointer">শেষ হওয়া কাজ (${done.length})</summary><div class="space-y-2 mt-2">${done.slice(0, 40).map(t => mhTaskCard(t, true)).join('')}</div></details>` : ''}
    <div><div class="text-sm font-bold text-[#0E2A47] mb-2">মিটিংয়ের ইতিহাস (${held.length})</div>
      <div class="space-y-2">${held.length ? held.map(mhHeldCard).join('') : '<div class="text-sm text-slate-500 rounded-xl border border-dashed border-slate-300 p-4 text-center">এখনও কোনো মিটিং সংরক্ষণ করা হয়নি। মিটিং শেষে "সংরক্ষণ করুন" দিলে ওই দিনের সংখ্যা জমা থাকবে, পরের মিটিংয়ে তুলনা দেখা যাবে।</div>'}</div></div>
  </div>`;
}
function mhHeldCard(m) {
  const prev = mh.meetings.filter(x => x.status === 'Held' && x.snapshot && x.date < m.date).sort((a, b) => b.date.localeCompare(a.date))[0];
  const s = m.snapshot, p = prev && prev.snapshot;
  const tasks = mh.tasks.filter(t => t.meetingId === m.id), st = mhStats(tasks);
  let cmp = '';
  if (s && p) {
    const dl = (a, b, f) => { const d = a - b; return `<span class="${d >= 0 ? 'text-emerald-700' : 'text-rose-600'} font-semibold">${d >= 0 ? '+' : '−'}${f(Math.abs(d))}</span>`; };
    cmp = `<div class="text-[11px] text-slate-600 mt-1">আগের মিটিং (${bnDate(prev.date)}) থেকে: পিস ${dl(s.sold, p.sold, mtN)} · ক্যাশ ${dl(s.cash, p.cash, mtT)} · বাকি ${dl(-s.dueNow, -p.dueNow, mtT)} <span class="text-slate-400">(বাকি কমলে সবুজ)</span></div>`;
  }
  return `<div class="rounded-xl border border-slate-200 bg-white p-3">
    <div class="flex flex-wrap items-center gap-2"><div class="font-bold text-sm text-[#0E2A47]">${mhE(m.title || 'মিটিং')} · ${bnDate(m.date)}</div>
      <span class="text-[11px] text-slate-500">${st.n ? `কাজ ${st.done}/${st.n} শেষ` : 'কোনো কাজ নেই'}</span>
      <button onclick="mhMeetingForm('${m.id}')" class="ml-auto text-xs underline">নোট দেখুন / সম্পাদনা</button></div>
    ${s ? `<div class="text-[11px] text-slate-600 mt-1">ওই দিন: ${mtN(s.sold)}/${mtN(s.target)} পিস (${mtN(s.pct)}%) · ক্যাশ ${mtT(s.cash)} · বাকি ${mtT(s.dueNow)} · না-কেনা দোকান ${s.zero}টি</div>` : ''}
    ${cmp}
    ${m.attendees.length ? `<div class="text-[11px] text-slate-500 mt-1">উপস্থিত: ${m.attendees.map(a => mtCap(a)).join(', ')}</div>` : ''}
    ${m.notes ? `<div class="text-xs text-slate-700 whitespace-pre-line mt-1 rounded-lg bg-slate-50 border border-slate-200 p-2">${mhE(m.notes)}</div>` : ''}
  </div>`;
}
function mhFilter(sr) { mh.sel = sr; mhRender(); }

// ---------------- Dialog helper ----------------
function mhDialog(html, onReady) {
  let ov = document.getElementById('mhDlg');
  if (!ov) { ov = document.createElement('div'); ov.id = 'mhDlg'; ov.className = 'fixed inset-0 z-[80] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4'; document.body.appendChild(ov); }
  ov.innerHTML = `<div class="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-xl max-h-[92vh] overflow-y-auto p-4 space-y-3 border border-slate-200">${html}</div>`;
  ov.classList.remove('hidden');
  ov.onclick = e => { if (e.target === ov) mhClose(); };
  if (onReady) onReady(ov);
}
function mhClose() { const ov = document.getElementById('mhDlg'); if (ov) ov.classList.add('hidden'); }
const mhIn = 'w-full border border-slate-300 rounded-lg px-2.5 py-2 text-sm bg-white text-slate-900';
const mhV = id => (document.getElementById(id) || {}).value;

// ---------------- Task actions ----------------
async function mhPost(path, body, okMsg) {
  try {
    const r = await cfPost(path, body);
    if (r && r.error) { alert('সংরক্ষণ হয়নি: ' + r.error); return null; }
    await mhLoad(true); 
    return r;
  } catch (e) { alert('সংযোগ সমস্যা, আবার চেষ্টা করুন'); return null; }
}
async function mhSetStatus(id, status) {
  const t = mh.tasks.find(x => x.id === id); if (!t) return;
  const r = await mhPost('/api/task/update', { id, status });
  if (r && status === 'Done' && typeof lvCelebrate === 'function') lvCelebrate(['কাজ শেষ ✓'], null, false);
}
async function mhSetProgress(id, progress) {
  const t = mh.tasks.find(x => x.id === id); if (!t) return;
  const status = t.status === 'Pending' && progress > 0 ? 'Doing' : t.status;
  await mhPost('/api/task/update', { id, progress, status });
}
function mhUpdateDialog(id) {
  const t = mh.tasks.find(x => x.id === id); if (!t) return;
  const admin = isAdminUser();
  mhDialog(`<div class="font-bold text-[#0E2A47]">${mhE(t.title)}</div>
    ${t.goal ? `<label class="block text-xs font-semibold">এখন পর্যন্ত কতটুকু হয়েছে (লক্ষ্য ${mtN(t.goal)} ${mhE(t.unit || mhUnit[t.kind] || '')})<input id="mhProg" type="number" min="0" inputmode="decimal" class="${mhIn} mt-1" value="${Number(t.progress) || 0}"></label>` : ''}
    <label class="block text-xs font-semibold">আপনার নোট (কী করলেন, কী সমস্যা)<textarea id="mhNote" rows="3" class="${mhIn} mt-1" maxlength="600">${mhE(t.srNote)}</textarea></label>
    ${admin ? `<label class="block text-xs font-semibold">অ্যাডমিনের মন্তব্য<textarea id="mhANote" rows="2" class="${mhIn} mt-1" maxlength="400">${mhE(t.adminNote)}</textarea></label>` : ''}
    <div class="flex gap-2"><button onclick="mhUpdateSave('${id}')" class="flex-1 rounded-lg bg-[#1E6FD9] text-white font-semibold py-2">সংরক্ষণ</button><button onclick="mhClose()" class="rounded-lg border border-slate-300 px-4 py-2">বাতিল</button></div>`);
}
async function mhUpdateSave(id) {
  const t = mh.tasks.find(x => x.id === id); if (!t) return;
  const body = { id, srNote: mhV('mhNote') };
  if (t.goal) { body.progress = Number(mhV('mhProg')) || 0; if (t.status === 'Pending' && body.progress > 0) body.status = 'Doing'; if (t.goal && body.progress >= t.goal && t.status !== 'Done') body.status = 'Done'; }
  if (isAdminUser() && document.getElementById('mhANote')) body.adminNote = mhV('mhANote');
  mhClose();
  const r = await mhPost('/api/task/update', body);
  if (r && body.status === 'Done' && typeof lvCelebrate === 'function') lvCelebrate(['কাজ শেষ ✓'], null, false);
}
async function mhVerify(id) { const t = mh.tasks.find(x => x.id === id); if (t) await mhPost('/api/task/update', { id, adminOk: !t.adminOk }); }
async function mhTaskDel(id) { if (confirm('এই কাজটি মুছে ফেলবেন?')) await mhPost('/api/task/delete', { id }); }

function mhShopOptions(sr) { return retailers.filter(r => !sr || r.dsr === sr); }
function mhTaskForm(id) {
  const t = id ? mh.tasks.find(x => x.id === id) : null;
  const next = mhNextMeeting();
  mhDialog(`<div class="font-bold text-[#0E2A47]">${t ? 'কাজ সম্পাদনা' : 'নতুন কাজ'}</div>
    <label class="block text-xs font-semibold">কোন SR<select id="mtSr" class="${mhIn} mt-1">${FP_SRS.map(s => `<option value="${s}" ${t && t.sr === s ? 'selected' : ''}>${mtCap(s)}</option>`).join('')}</select></label>
    <label class="block text-xs font-semibold">কাজ<input id="mtTitle" class="${mhIn} mt-1" maxlength="200" value="${mhE(t ? t.title : '')}" placeholder="যেমন: বড় ৫ বাকি আদায়"></label>
    <label class="block text-xs font-semibold">বিস্তারিত<textarea id="mtDet" rows="2" class="${mhIn} mt-1">${mhE(t ? t.details : '')}</textarea></label>
    <div class="grid grid-cols-3 gap-2">
      <label class="block text-xs font-semibold">ধরন<select id="mtKind" class="${mhIn} mt-1">${Object.keys(mhKind).map(k => `<option value="${k}" ${t && t.kind === k ? 'selected' : ''}>${mhKind[k]}</option>`).join('')}</select></label>
      <label class="block text-xs font-semibold">লক্ষ্য (সংখ্যা)<input id="mtGoal" type="number" min="0" class="${mhIn} mt-1" value="${t ? t.goal || '' : ''}"></label>
      <label class="block text-xs font-semibold">শেষ তারিখ<input id="mtDue" type="date" class="${mhIn} mt-1" value="${t ? t.dueDate : (next ? next.date : '')}"></label>
    </div>
    <div class="flex gap-2"><button onclick="mhTaskSave('${t ? t.id : ''}')" class="flex-1 rounded-lg bg-[#1E6FD9] text-white font-semibold py-2">সংরক্ষণ</button><button onclick="mhClose()" class="rounded-lg border border-slate-300 px-4 py-2">বাতিল</button></div>`);
}
async function mhTaskSave(id) {
  const old = id ? mh.tasks.find(x => x.id === id) : null;
  const body = { id: id || undefined, sr: mhV('mtSr'), title: mhV('mtTitle'), details: mhV('mtDet'), kind: mhV('mtKind'), goal: Number(mhV('mtGoal')) || 0, dueDate: mhV('mtDue'),
    meetingId: old ? old.meetingId : '', shopKeys: old ? old.shopKeys : [], baseline: old ? old.baseline : {}, unit: old ? old.unit : '' };
  if (!body.title.trim()) { alert('কাজের নাম লিখুন'); return; }
  mhClose(); await mhPost('/api/task/save', body, 'কাজ সংরক্ষিত');
}

// ---------------- Suggestions made from the live numbers ----------------
function mhSuggest() {
  const d = meetingData(), next = mhNextMeeting(), due = next ? next.date : '';
  const have = new Set(mh.tasks.filter(t => t.status !== 'Done').map(t => t.sr + '|' + t.kind));
  const sug = [];
  d.rows.forEach(r => {
    const top = r.topDue.slice(0, 5);
    if (top.length) sug.push({ sr: r.sr, kind: 'due', title: `বড় ${top.length}টি বাকি আদায়: ${top.map(x => x.r.name).slice(0, 3).join(', ')}${top.length > 3 ? '…' : ''}`, details: top.map(x => `${x.r.name}: ${mtT(x.s.due)} (${x.s.dueAge} দিন)`).join('\n'), goal: Math.round(top.reduce((s, x) => s + x.s.due, 0) * .6), unit: '৳', shopKeys: top.map(x => x.r.lookupKey), baseline: { due: Object.fromEntries(top.map(x => [x.r.lookupKey, Math.round(x.s.due)])) } });
    const z = r.zero.slice(0, 8);
    if (z.length) sug.push({ sr: r.sr, kind: 'visit', title: `এই মাসে কেনেনি এমন ${z.length}টি দোকানে ভিজিট`, details: z.map(x => `${x.name} (টার্গেট ${x.target})`).join('\n'), goal: Math.min(z.length, 5), unit: 'টি দোকান', shopKeys: z.map(x => x.lookupKey), baseline: {} });
    if (r.projPct < 100) sug.push({ sr: r.sr, kind: 'target', title: `দিনে ${mtN(r.need)} পিস বিক্রির লক্ষ্য`, details: `বাকি ${mtN(r.remain)} পিস, ${d.daysLeft} বিক্রির দিন। এখন দিনে ${mtN(r.pace)} পিস।`, goal: Math.round(r.remain), unit: 'পিস', shopKeys: [], baseline: {} });
  });
  const ns = d.nearSlab.filter(x => x.r.dsr);
  FP_SRS.forEach(sr => {
    const l = ns.filter(x => x.r.dsr === sr).slice(0, 4);
    if (l.length) sug.push({ sr, kind: 'slab', title: `${l.length}টি দোকানকে পরের তেলের স্ল্যাবে তুলুন`, details: l.map(x => `${x.r.name}: আর ${x.gap} পিস`).join('\n'), goal: l.length, unit: 'টি দোকান', shopKeys: l.map(x => x.r.lookupKey), baseline: { slab: Object.fromEntries(l.map(x => [x.r.lookupKey, x.s.slabIdx])) } });
  });
  window._mhSug = sug;
  mhDialog(`<div class="font-bold text-[#0E2A47]">সিস্টেমের প্রস্তাবিত কাজ</div>
    <div class="text-xs text-slate-600">আজকের সংখ্যা দেখে বানানো। যেগুলো দিতে চান টিক দিন, শেষ তারিখ ঠিক করুন।</div>
    <label class="block text-xs font-semibold">শেষ তারিখ<input id="mhSugDue" type="date" class="${mhIn} mt-1" value="${due}"></label>
    <div class="space-y-2">${sug.length ? sug.map((s, i) => `<label class="flex gap-2 items-start rounded-lg border border-slate-200 p-2 text-sm"><input type="checkbox" class="mt-1" data-i="${i}" ${have.has(s.sr + '|' + s.kind) ? '' : 'checked'}><span><b>${mtCap(s.sr)}</b> · ${mhKind[s.kind]}<br><span class="text-slate-700">${mhE(s.title)}</span>${have.has(s.sr + '|' + s.kind) ? '<br><span class="text-[11px] text-amber-700">এই ধরনের একটি কাজ আগেই চলছে</span>' : ''}</span></label>`).join('') : '<div class="text-sm text-slate-500">এখন কোনো প্রস্তাব নেই।</div>'}</div>
    <div class="flex gap-2"><button onclick="mhSugGive()" class="flex-1 rounded-lg bg-[#1E6FD9] text-white font-semibold py-2">টিক দেওয়াগুলো SR-দের দিন</button><button onclick="mhClose()" class="rounded-lg border border-slate-300 px-4 py-2">বাতিল</button></div>`);
}
async function mhSugGive() {
  const due = mhV('mhSugDue'), next = mhNextMeeting();
  const picks = [...document.querySelectorAll('#mhDlg input[data-i]:checked')].map(c => window._mhSug[+c.dataset.i]);
  if (!picks.length) { alert('কমপক্ষে একটি বেছে নিন'); return; }
  mhClose();
  await mhPost('/api/task/save', { tasks: picks.map(p => ({ ...p, dueDate: due || '', meetingId: next ? next.id : '' })) }, `${picks.length}টি কাজ দেওয়া হয়েছে`);
}

// ---------------- Meetings ----------------

// Meeting kinds: weekly stays the default. Daily is a short stand-up for today (or the next selling day).
const MH_FREQ = {
  daily: { label: 'দৈনিক (আজকের ছোট মিটিং)', title: 'দৈনিক মিটিং', days: 0 },
  weekly: { label: 'সাপ্তাহিক', title: 'সাপ্তাহিক মিটিং', days: 7 },
  biweekly: { label: '১৫ দিনে একবার', title: '১৫ দিনের মিটিং', days: 15 },
  monthly: { label: 'মাসিক', title: 'মাসিক মিটিং', days: 30 }
};
function mhFreqDate(f) {
  const t = new Date(todayBD() + 'T00:00:00'), n = MH_FREQ[f].days;
  if (f === 'daily') { if (t.getDay() === 5) t.setDate(t.getDate() + 1); } else t.setDate(t.getDate() + n);
  return t.toLocaleDateString('en-CA');
}
function mhDailyAgenda() {
  const t = todayBD(), y = new Date(t + 'T00:00:00'); y.setDate(y.getDate() - (y.getDay() === 6 ? 2 : 1));
  const yd = y.toLocaleDateString('en-CA'), q = entries.filter(e => e.status === 'Approved' && e.date === yd && e.qty > 0);
  const open = mhOpen().length, od = mh.tasks.filter(mhOverdue).length;
  return `১. গতকালের বিক্রি: ${mtN(q.reduce((s, e) => s + e.qty, 0))} পিস, ${new Set(q.map(e => e.lookupKey)).size}টি দোকান\n২. আজকের লক্ষ্য ও কোন দোকানে যাবেন\n৩. চলমান কাজ: ${open}টি বাকি${od ? `, ${od}টি দেরি` : ''}\n৪. আজ কার কী সমস্যা`;
}
function mhFreqChange() {
  const f = mhV('mmFreq'); if (!MH_FREQ[f]) return;
  document.getElementById('mmDate').value = mhFreqDate(f);
  document.getElementById('mmTitle').value = MH_FREQ[f].title;
  if (f === 'daily') document.getElementById('mmAgenda').value = mhDailyAgenda();
  else if (/^১\. (গতকালের)/.test(mhV('mmAgenda'))) document.getElementById('mmAgenda').value = '১. টার্গেট ও আদায়ের অবস্থা\n২. বড় বাকি ও না-কেনা দোকান\n৩. কাজ ভাগ করা';
}
// One tap: today's daily meeting (reuses it if it already exists)
function mhDaily() {
  const d = mhFreqDate('daily'), ex = mh.meetings.find(m => m.date === d && m.title === MH_FREQ.daily.title);
  if (ex) return mhMeetingForm(ex.id);
  mhMeetingForm(); document.getElementById('mmFreq').value = 'daily'; mhFreqChange();
}
function mhMeetingForm(id) {
  const m = id ? mh.meetings.find(x => x.id === id) : null;
  const t = new Date(todayBD() + 'T00:00:00'); t.setDate(t.getDate() + 7);
  const rec = mhLastHeld(id);
  const last = rec ? mh.tasks.filter(x => x.meetingId === rec.id) : [];
  mhDialog(`<div class="font-bold text-[#0E2A47]">${m ? 'মিটিং সম্পাদনা' : 'নতুন মিটিং'}</div>
    ${m ? '' : `<label class="block text-xs font-semibold">মিটিংয়ের ধরন<select id="mmFreq" onchange="mhFreqChange()" class="${mhIn} mt-1">${Object.entries(MH_FREQ).map(([k, v]) => `<option value="${k}" ${k === 'weekly' ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>`}
    <div class="grid grid-cols-2 gap-2">
      <label class="block text-xs font-semibold">তারিখ<input id="mmDate" type="date" class="${mhIn} mt-1" value="${m ? m.date : t.toLocaleDateString('en-CA')}"></label>
      <label class="block text-xs font-semibold">নাম<input id="mmTitle" class="${mhIn} mt-1" maxlength="120" value="${mhE(m ? m.title : 'সাপ্তাহিক মিটিং')}"></label>
    </div>
    <label class="block text-xs font-semibold">আলোচনার বিষয় (SR-রাও দেখবে)<textarea id="mmAgenda" rows="3" class="${mhIn} mt-1">${mhE(m ? m.agenda : (rec ? `১. আগের মিটিংয়ের কাজের হিসাব${last.length ? ` (${last.filter(x => x.status === 'Done').length}/${last.length} শেষ)` : ''}\n২. এই সপ্তাহের টার্গেট ও আদায়\n৩. বড় বাকি ও না-কেনা দোকান\n৪. পরের কাজ ভাগ করা` : '১. টার্গেট ও আদায়ের অবস্থা\n২. বড় বাকি ও না-কেনা দোকান\n৩. কাজ ভাগ করা'))}</textarea></label>
    <div class="text-xs font-semibold">উপস্থিত (মিটিং শেষে টিক দিন)<div class="flex flex-wrap gap-3 mt-1">${FP_SRS.map(s => `<label class="flex items-center gap-1 font-normal"><input type="checkbox" class="mmAtt" value="${s}" ${m && m.attendees.includes(s) ? 'checked' : ''}> ${mtCap(s)}</label>`).join('')}</div></div>
    <label class="block text-xs font-semibold">মিটিংয়ের নোট ও সিদ্ধান্ত<textarea id="mmNotes" rows="4" class="${mhIn} mt-1">${mhE(m ? m.notes : '')}</textarea></label>
    <div class="flex flex-wrap gap-2"><button onclick="mhMeetingSave('${m ? m.id : ''}','Planned')" class="flex-1 rounded-lg bg-[#1E6FD9] text-white font-semibold py-2">${m && m.status === 'Held' ? 'সংরক্ষণ' : 'পরিকল্পনা সংরক্ষণ'}</button>
      ${m ? `<button onclick="mhMeetingDel('${m.id}')" class="rounded-lg border border-rose-300 text-rose-700 px-3 py-2">মুছুন</button>` : ''}<button onclick="mhClose()" class="rounded-lg border border-slate-300 px-4 py-2">বাতিল</button></div>`);
}
async function mhMeetingSave(id, status, snap) {
  const old = id ? mh.meetings.find(x => x.id === id) : null;
  const body = { id: id || undefined, date: mhV('mmDate'), title: mhV('mmTitle'), agenda: mhV('mmAgenda'), notes: mhV('mmNotes'), status: old && old.status === 'Held' ? 'Held' : status,
    attendees: [...document.querySelectorAll('#mhDlg .mmAtt:checked')].map(c => c.value) };
  if (snap) body.snapshot = snap;
  if (!body.date) { alert('তারিখ দিন'); return; }
  mhClose(); await mhPost('/api/meeting/save', body, 'মিটিং সংরক্ষিত');
}
async function mhMeetingDel(id) { if (confirm('মিটিংটি মুছে ফেলবেন? এর কাজগুলো থেকে যাবে।')) { mhClose(); await mhPost('/api/meeting/delete', { id }); } }
// Meeting is over: open the form on the notes, keep the numbers of today for next time's comparison
function mhHold(id) {
  mhMeetingForm(id);
  const btn = document.querySelector('#mhDlg button[onclick^="mhMeetingSave"]');
  if (btn) { btn.textContent = 'মিটিং হয়ে গেছে, সংখ্যাসহ সংরক্ষণ'; btn.setAttribute('onclick', `mhHeldSave('${id}')`); }
}
function mhHeldSave(id) {
  const d = meetingData(), t = d.tot;
  const snap = { date: d.today, sold: t.sold, target: t.target, pct: t.pct, bill: t.bill, cash: t.cash, dueNow: t.dueNow, zero: t.zero, rows: d.rows.map(r => ({ sr: r.sr, sold: r.sold, target: r.target, cash: r.cash, dueNow: r.dueNow, zero: r.zero.length })) };
  mhMeetingSave(id, 'Held', snap);
}

function mhWhatsApp(sr) {
  const l = mh.tasks.filter(t => t.sr === sr && t.status !== 'Done');
  const lines = [`*${mtCap(sr)}, আপনার কাজ*`, ''];
  if (!l.length) lines.push('এখন কোনো বাকি কাজ নেই।');
  l.forEach((t, i) => lines.push(`${i + 1}. ${t.title}${t.goal ? ` (লক্ষ্য ${mtN(t.goal)} ${t.unit || mhUnit[t.kind] || ''})` : ''}${t.dueDate ? ` — ${bnDate(t.dueDate)} এর মধ্যে` : ''}`));
  lines.push('', 'কাজ শেষ হলে পোর্টালের "মিটিং ও কাজ" ট্যাবে আপডেট দিন।');
  window.open(`https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`, '_blank');
}

// ---------------- Home banner for SR ----------------
function mhHomeBanner() {
  const h = document.getElementById('meetHomeBanner'); if (!h) return;
  if (isAdminUser() || !mh.loaded) { h.classList.add('hidden'); return; }
  const open = mhOpen(), od = mh.tasks.filter(mhOverdue).length;
  if (!open.length) { h.classList.add('hidden'); return; }
  h.classList.remove('hidden');
  h.innerHTML = `<button onclick="switchTab('meet')" class="w-full text-left rounded-xl border ${od ? 'border-rose-300 bg-rose-50/70' : 'border-amber-300 bg-amber-50/70'} p-3 text-sm"><b>আপনার ${open.length}টি কাজ বাকি</b>${od ? `, <b class="text-rose-600">${od}টি দেরি</b>` : ''}. দেখতে ও আপডেট দিতে এখানে চাপুন।</button>`;
}

// Hooks: load when the tab opens, and keep the badge fresh with the live refresh
(function () {
  const sw = window.switchTab;
  window.switchTab = function (t) { sw.apply(this, arguments); if (t === 'meet') mhLoad(true); };
  const lp = window.loadPortalState;
  if (typeof lp === 'function') window.loadPortalState = async function () { const r = await lp.apply(this, arguments); if (currentUser) mhLoad().then(mhHomeBanner); return r; };
})();
