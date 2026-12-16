// WhatsApp messages, today's message list, SR cash handover, backup download
// Part of the portal page (index.html); the files load in order and share one set of names.

// ---------- WhatsApp: one tap to open a ready message ----------
// A Bangladeshi mobile number in international form (8801XXXXXXXXX), or '' if there is none
function waNumber(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  if (/^01\d{9}$/.test(d)) return '88' + d;
  if (/^8801\d{9}$/.test(d)) return d;
  if (/^1\d{9}$/.test(d)) return '880' + d;
  return d.length >= 11 ? d : '';
}
// With no number, WhatsApp opens with the message and lets you pick the contact
function openWhatsApp(phone, text) {
  return window.open(`https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`, '_blank');
}

// Which messages were already sent (kept on this device)
let waSent = JSON.parse(localStorage.getItem('md_wa_sent') || '{}');
function markWaSent(key) {
  waSent[key] = Date.now();
  const cutoff = Date.now() - 60 * 86400000; // forget marks older than 60 days
  Object.keys(waSent).forEach(k => { if (waSent[k] < cutoff) delete waSent[k]; });
  localStorage.setItem('md_wa_sent', JSON.stringify(waSent));
}

// After saving an entry: open the memo in WhatsApp, and keep a button to send it again
function showLastEntryWA(entryId, autoOpen) {
  const box = document.getElementById('lastEntryWA');
  const e = entries.find(x => x.id === entryId);
  if (!box || !e) return;
  const r = retailers.find(x => x.lookupKey === e.lookupKey) || {};
  const has = !!waNumber(r.bkash);
  box.className = 'flex flex-wrap items-center justify-between gap-2 bg-emerald-50 border border-emerald-300 rounded-xl px-3 py-2 text-xs';
  box.innerHTML = `<span>✅ সেভ হয়েছে: <strong>${esc(e.invoiceNo)}</strong> • ${esc(e.retailerName)}${has ? '' : ' <span class="text-rose-600 font-bold">(দোকানের মোবাইল নম্বর নেই — WhatsApp-এ কন্টাক্ট বেছে নিন)</span>'}</span>
    <span class="flex gap-2"><button type="button" onclick="sendEntryMemoWA('${jq(e.id)}')" class="bg-emerald-600 text-white font-bold px-3 py-1.5 rounded-lg">📲 মেমো WhatsApp-এ পাঠান</button>
    <button type="button" onclick="document.getElementById('lastEntryWA').className='hidden'" class="px-2 text-slate-500 font-bold">&times;</button></span>`;
  if (autoOpen) sendEntryMemoWA(e.id);
}
function sendEntryMemoWA(entryId) {
  const e = entries.find(x => x.id === entryId);
  if (!e) return;
  const r = retailers.find(x => x.lookupKey === e.lookupKey) || {};
  openWhatsApp(r.bkash, memoText(e));
  markWaSent('memo:' + e.id);
  if (!document.getElementById('view-msgs').classList.contains('hidden')) renderMessages();
}

function handoverReceiptText(h) {
  const p = srCashPosition(h.sr);
  return `*মোহাম্মাদীয়া ডিজিটাল — ক্যাশ জমার রসিদ*\nSR: ${h.sr}\nতারিখ: ${h.date}\nজমা: ৳${h.amount.toLocaleString()}${h.note ? `\nনোট: ${h.note}` : ''}\nগ্রহণ করেছেন: ${h.receivedBy}\n\nআপনার এন্ট্রিতে মোট নগদ আদায়: ৳${p.collected.toLocaleString()}\nমোট অফিসে জমা: ৳${p.handed.toLocaleString()}\n*এখন হাতে আছে: ৳${p.inHand.toLocaleString()}*`;
}

// ---------- Today's messages page ----------
let msgQueue = {};
function renderMessages() {
  const box = document.getElementById('msgLists');
  if (!box || !isAdminUser()) return;
  const today = todayBD();
  const minDays = Number(document.getElementById('msgDueDays').value) || 7;
  const phoneOf = (key) => (retailers.find(r => r.lookupKey === key) || {}).bkash || '';
  const srPhones = JSON.parse(localStorage.getItem('md_sr_phones') || '{}');
  msgQueue = {};
  const groups = [
    { title: '🎉 আজকের লটারি বিজয়ী — অভিনন্দন', items: lotteryWinners.filter(w => w.date === today).map(w => ({
        key: `win:${w.date}:${w.lookupKey}`, who: w.retailerName, sub: `${w.market || ''} • SR ${w.dsr} • ${w.prize || ''}`, phone: phoneOf(w.lookupKey), text: congratsMessage(w) })) },
    { title: '🧾 আজকের মেমো', items: entries.filter(e => e.date === today && e.status === 'Approved').map(e => ({
        key: 'memo:' + e.id, who: e.retailerName, sub: `${e.invoiceNo} • বিল ৳${e.saleAmount.toLocaleString()} • জমা ৳${e.cashPaid.toLocaleString()}`, phone: phoneOf(e.lookupKey), text: memoText(e) })) },
    { title: `⏰ বাকির রিমাইন্ডার (${minDays} দিনের বেশি)`, items: retailers.map(r => getRetailerStats(r.lookupKey)).filter(st => st.due > 0 && st.dueAge > minDays)
        .sort((a, b) => b.due - a.due).map(st => ({
        key: `due:${st.lookupKey}:${today}`, who: st.name, sub: `বাকি ৳${st.due.toLocaleString()} • ${st.dueAge} দিন • SR ${st.dsr}`, phone: st.bkash, text: dueReminderText(st) })) },
    { title: '💵 আজকের SR ক্যাশ জমার রসিদ', items: handovers.filter(h => h.date === today).map(h => ({
        key: 'ho:' + h.id, who: h.sr, sub: `জমা ৳${h.amount.toLocaleString()}`, phone: srPhones[h.sr] || '', text: handoverReceiptText(h), sr: h.sr })) }
  ];
  box.innerHTML = groups.map((g, gi) => {
    const sent = g.items.filter(it => waSent[it.key]).length;
    return `
    <div>
      <div class="flex items-center justify-between mb-1.5"><h3 class="text-sm font-bold text-slate-700">${g.title}</h3>
        <span class="text-[11px] font-bold ${g.items.length && sent === g.items.length ? 'text-emerald-700' : 'text-slate-500'}">${sent}/${g.items.length} পাঠানো</span></div>
      <div class="space-y-1.5">${g.items.map((it, i) => { const id = `m${gi}_${i}`; msgQueue[id] = it; const done = !!waSent[it.key]; const num = waNumber(it.phone); return `
        <div class="flex flex-wrap items-center justify-between gap-2 border ${done ? 'border-emerald-200 bg-emerald-50/50' : 'border-slate-200'} rounded-lg px-3 py-2 text-xs">
          <div class="min-w-0"><div class="font-bold text-[#0E2A47]">${done ? '✅ ' : ''}${esc(it.who)}</div>
            <div class="text-slate-500">${esc(it.sub)} • ${num ? esc(it.phone) : `<span class="text-rose-600 font-semibold">নম্বর নেই</span>`}${it.sr ? ` <button type="button" onclick="setSrPhone('${jq(it.sr)}')" class="underline text-blue-700">${num ? 'নম্বর বদলান' : 'নম্বর দিন'}</button>` : ''}</div></div>
          <button type="button" onclick="sendQueued('${id}')" class="${done ? 'bg-slate-200 text-slate-700' : 'bg-emerald-600 text-white'} font-bold px-3 py-1.5 rounded-lg whitespace-nowrap">${done ? '↻ আবার পাঠান' : '📲 WhatsApp'}</button>
        </div>`; }).join('') || '<div class="text-xs text-slate-400 border border-dashed rounded-lg p-3 text-center">আজ এই ধরনের কোনো মেসেজ নেই</div>'}</div>
    </div>`;
  }).join('');
}
function sendQueued(id) {
  const it = msgQueue[id];
  if (!it) return;
  openWhatsApp(it.phone, it.text);
  markWaSent(it.key);
  renderMessages();
}
// SR numbers are not in the database, so they are kept on this device
function setSrPhone(sr) {
  const phones = JSON.parse(localStorage.getItem('md_sr_phones') || '{}');
  const val = prompt(`${sr}-এর WhatsApp নম্বর লিখুন (01XXXXXXXXX):`, phones[sr] || '');
  if (val === null) return;
  if (val.trim() && !waNumber(val)) return alert('সঠিক মোবাইল নম্বর লিখুন।');
  phones[sr] = val.trim();
  localStorage.setItem('md_sr_phones', JSON.stringify(phones));
  renderMessages();
}

// ---------- SR cash handover ----------
function handoverSrList() {
  const u = getUserObj();
  if (!isAdminUser()) return [u.dsr];
  const set = new Set(FP_SRS);
  retailers.forEach(r => r.dsr && set.add(r.dsr));
  handovers.forEach(h => h.sr && set.add(h.sr));
  return [...set];
}
// Who typed an entry: an SR login (user id "SR-...") or an admin. When an admin types the entry, the cash is
// taken to be already in the office (the SR handed it over at the time); when an SR types it, the cash stays
// in the SR's hand until the admin records a handover.
function isSrEntered(e) { const by = String(e.enteredBy || '').trim().toUpperCase(); return !!by && (/^SR-/.test(by) || !adminIds.includes(by)); }
// Cash in an SR's hand = cash (not bKash/Nagad/Bank) on approved entries the SR typed, minus what they handed over
function srCashPosition(sr) {
  const cashList = entries.filter(e => e.dsr === sr && e.status === 'Approved' && (e.payMethod || 'Cash') === 'Cash');
  const collected = cashList.filter(isSrEntered).reduce((s, e) => s + e.cashPaid, 0);
  const direct = cashList.filter(e => !isSrEntered(e)).reduce((s, e) => s + e.cashPaid, 0);
  const handed = handovers.filter(h => h.sr === sr).reduce((s, h) => s + h.amount, 0);
  const last = handovers.filter(h => h.sr === sr).sort((a, b) => b.date.localeCompare(a.date))[0];
  return { collected, direct, handed, inHand: collected - handed, lastDate: last ? last.date : '' };
}

function renderHandovers() {
  const cards = document.getElementById('handoverCards');
  if (!cards) return;
  const admin = isAdminUser();
  const srs = handoverSrList();
  document.getElementById('btnAddHandover').classList.toggle('hidden', !admin);
  const sel = document.getElementById('hoSr');
  const keep = sel.value || 'ALL';
  sel.innerHTML = (admin ? '<option value="ALL">All SR</option>' : '') + srs.map(sr => `<option value="${esc(sr)}">${esc(sr)}</option>`).join('');
  sel.value = srs.includes(keep) || keep === 'ALL' ? keep : sel.options[0].value;

  cards.innerHTML = srs.map(sr => {
    const p = srCashPosition(sr);
    return `
      <div class="border ${p.inHand > 0 ? 'border-rose-200 bg-rose-50/40' : 'border-slate-200 bg-slate-50'} rounded-xl p-3 space-y-1.5">
        <div class="flex justify-between items-center"><span class="font-extrabold text-sm text-[#0E2A47]">${esc(sr)}</span>
          <span class="text-[11px] font-bold ${p.inHand > 0 ? 'text-rose-600' : 'text-emerald-700'}">হাতে আছে: ৳${p.inHand.toLocaleString()}</span></div>
        <div class="text-xs text-slate-600">SR-এর এন্ট্রিতে নগদ আদায়: <strong>৳${p.collected.toLocaleString()}</strong></div>
        <div class="text-xs text-slate-600">অফিসে জমা: <strong class="text-emerald-700">৳${p.handed.toLocaleString()}</strong>${p.lastDate ? ` <span class="text-[10px] text-slate-400">(শেষ: ${p.lastDate})</span>` : ''}</div>
        ${p.direct ? `<div class="text-[11px] text-slate-500">অ্যাডমিনের এন্ট্রি (সরাসরি অফিসে): ৳${p.direct.toLocaleString()}</div>` : ''}
        ${admin ? `<button onclick="openHandoverModal(null, '${jq(sr)}')" class="mt-1 w-full bg-emerald-700 text-white text-xs font-bold py-1.5 rounded-lg">💵 Receive Cash</button>` : ''}
      </div>`;
  }).join('');

  const fSr = sel.value, from = document.getElementById('hoFrom').value, to = document.getElementById('hoTo').value;
  const list = handovers.filter(h => (fSr === 'ALL' || h.sr === fSr) && (!from || h.date >= from) && (!to || h.date <= to))
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id)));
  const total = list.reduce((s, h) => s + h.amount, 0);
  document.getElementById('handoverBody').innerHTML = list.map(h => `
    <tr class="border-b hover:bg-slate-50">
      <td class="p-2 whitespace-nowrap">${esc(h.date)}</td><td class="p-2 font-bold">${esc(h.sr)}</td>
      <td class="p-2 text-right font-bold text-emerald-700">৳${h.amount.toLocaleString()}</td>
      <td class="p-2">${esc(h.receivedBy)}</td><td class="p-2 text-slate-500">${esc(h.note)}</td>
      <td class="p-2 text-center space-x-1 whitespace-nowrap">${admin ? `<button onclick="openHandoverModal('${jq(h.id)}')" class="row-btn">Edit</button><button onclick="deleteHandover('${jq(h.id)}')" class="row-btn row-btn-danger">Delete</button>` : '-'}</td>
    </tr>`).join('') +
    (list.length ? `<tr class="bg-slate-100 font-extrabold"><td class="p-2" colspan="2">মোট (${list.length} টি)</td><td class="p-2 text-right text-emerald-700">৳${total.toLocaleString()}</td><td colspan="3"></td></tr>`
                 : '<tr><td colspan="6" class="p-4 text-center text-slate-400">কোনো হ্যান্ডওভার নেই</td></tr>');
}

function openHandoverModal(id, sr) {
  if (!isAdminUser()) return;
  const h = id ? handovers.find(x => x.id === id) : null;
  const srSel = document.getElementById('hoSrInput');
  srSel.innerHTML = handoverSrList().map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
  document.getElementById('handoverModalTitle').textContent = h ? '✏️ হ্যান্ডওভার এডিট করুন' : '💵 SR থেকে ক্যাশ গ্রহণ';
  document.getElementById('hoId').value = h ? h.id : '';
  srSel.value = h ? h.sr : (sr || srSel.options[0].value);
  document.getElementById('hoDate').value = h ? h.date : todayBD();
  document.getElementById('hoNote').value = h ? h.note : '';
  const inHand = srCashPosition(srSel.value).inHand;
  document.getElementById('hoAmount').value = h ? h.amount : (inHand > 0 ? inHand : '');
  updateHandoverHint();
  document.getElementById('handoverModal').classList.remove('hidden');
}
function closeHandoverModal() { document.getElementById('handoverModal').classList.add('hidden'); }
function updateHandoverHint() {
  const p = srCashPosition(document.getElementById('hoSrInput').value);
  document.getElementById('hoHint').textContent = `এই SR-এর হাতে এখন আছে: ৳${p.inHand.toLocaleString()} (SR-এর এন্ট্রিতে নগদ আদায় ৳${p.collected.toLocaleString()} − অফিসে জমা ৳${p.handed.toLocaleString()})`;
}

async function saveHandover(ev) {
  ev.preventDefault();
  const body = {
    id: document.getElementById('hoId').value || null,
    sr: document.getElementById('hoSrInput').value,
    date: document.getElementById('hoDate').value,
    amount: Number(document.getElementById('hoAmount').value) || 0,
    note: document.getElementById('hoNote').value.trim()
  };
  if (body.amount <= 0) return alert('টাকার পরিমাণ লিখুন।');
  const p = srCashPosition(body.sr);
  const prev = body.id ? (handovers.find(h => h.id === body.id) || {}).amount || 0 : 0;
  if (body.amount - prev > p.inHand && !confirm(`⚠️ ${body.sr}-এর হাতে আছে ৳${p.inHand.toLocaleString()}, কিন্তু ৳${(body.amount - prev).toLocaleString()} জমা নেওয়া হচ্ছে। তবুও সেভ করবেন?`)) return;
  setSyncStatus('Saving...', 'bg-amber-500');
  const res = await cfPost('/api/handover/save', body);
  if (!res || res.error || !res.handover) { setSyncStatus('● Save Failed', 'bg-rose-600'); return alert('সেভ হয়নি: ' + ((res && res.error) || 'Network error')); }
  handovers = handovers.filter(h => h.id !== res.handover.id).concat(res.handover);
  setSyncStatus('● Cloudflare D1 Live', 'bg-emerald-600');
  if (typeof lvCelebrate === 'function') lvCelebrate([`৳${body.amount.toLocaleString()} জমা`], ev.submitter || ev.target.querySelector('[type=submit]'), false);
  closeHandoverModal();
  refreshAllUI();
}

async function deleteHandover(id) {
  const h = handovers.find(x => x.id === id);
  if (!h || !confirm(`এই হ্যান্ডওভার ডিলিট করবেন?\n\n${h.date} • ${h.sr} • ৳${h.amount.toLocaleString()}`)) return;
  const res = await cfPost('/api/handover/delete', { id });
  if (!res || res.error) return alert('ডিলিট হয়নি: ' + ((res && res.error) || 'Network error'));
  handovers = handovers.filter(x => x.id !== id);
  refreshAllUI();
}

// ---------- Full backup download (admin) ----------
async function downloadBackup() {
  if (!isAdminUser()) return;
  setSyncStatus('Backup...', 'bg-amber-500');
  const res = await cfGet('/api/admin/backup');
  if (!res || res.error || !res.data) { setSyncStatus('● Backup Failed', 'bg-rose-600'); return alert('Backup হয়নি: ' + ((res && res.error) || 'Network error')); }
  const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `mohammadia-backup-${todayBD()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  setSyncStatus('● Cloudflare D1 Live', 'bg-emerald-600');
  const c = res.counts || {};
  alert(`✅ Backup ডাউনলোড হয়েছে।\n\nরিটেইলার: ${c.retailers || 0}\nএন্ট্রি: ${c.daily_sales || 0}\nহ্যান্ডওভার: ${c.cash_handovers || 0}\nলটারি বিজয়ী: ${c.lottery_winners || 0}\n\nফাইলটা নিরাপদ জায়গায় (Google Drive / কম্পিউটার) রেখে দিন।`);
}
