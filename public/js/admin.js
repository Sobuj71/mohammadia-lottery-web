// Memo, PIN manager, adding / closing SRs
// Part of the portal page (index.html); the files load in order and share one set of names.

function showMemo(entryId) {
  const e = entries.find(x => x.id === entryId);
  if (!e) return;
  activeMemoEntry = e;
  const st = getRetailerStats(e.lookupKey);
  document.getElementById('memoContent').innerHTML = `
    <div class="flex justify-between"><span>Memo No:</span><strong>${e.invoiceNo}</strong></div>
    <div class="flex justify-between"><span>Date:</span><strong>${e.date}</strong></div>
    <div class="flex justify-between"><span>Retailer:</span><strong>${e.retailerName} (${e.market})</strong></div>
    <div class="flex justify-between"><span>SR:</span><strong>${e.dsr}</strong></div>
    <hr class="my-1"/>
    <div class="flex justify-between"><span>Sale Qty:</span><strong>${e.qty} Pcs</strong></div>
    <div class="flex justify-between"><span>Bill Amount:</span><strong>৳${e.saleAmount.toLocaleString()}</strong></div>
    <div class="flex justify-between"><span>Cash Paid:</span><strong class="text-emerald-700">৳${e.cashPaid.toLocaleString()}${e.cashPaid ? ` (${e.payMethod || 'Cash'})` : ''}</strong></div>
    ${discOf(e) ? `<div class="flex justify-between"><span>Cash Discount (ছাড়):</span><strong class="text-fuchsia-700">৳${discOf(e).toLocaleString()}</strong></div>` : ''}
    ${e.qty ? `<div class="flex justify-between"><span>Offer:</span><strong>${isDiscSale(e) ? '💸 ক্যাশ ডিসকাউন্ট' : '🛢️ তেল অফার'}</strong></div>` : ''}
    <div class="flex justify-between"><span>Total Due:</span><strong class="text-rose-600">৳${st.due.toLocaleString()}</strong></div>
  `;
  document.getElementById('memoModal').classList.remove('hidden');
}

function memoText(e) {
  const st = getRetailerStats(e.lookupKey);
  return `*মোহাম্মাদীয়া ডিজিটাল — মেমো*\nMemo: ${e.invoiceNo}\nদোকান: ${e.retailerName}\nপরিমাণ: ${e.qty} Pcs | বিল: ৳${e.saleAmount} | জমা: ৳${e.cashPaid}${e.cashPaid ? ` (${e.payMethod || 'Cash'})` : ''}${discOf(e) ? ` | ছাড়: ৳${discOf(e)}` : ''} | বাকি: ৳${st.due}`;
}
function shareMemoWhatsApp() {
  if (!activeMemoEntry) return;
  const e = activeMemoEntry;
  const r = retailers.find(x => x.lookupKey === e.lookupKey) || {};
  openWhatsApp(r.bkash, memoText(e));
}

async function openPinModal() {
  if (!isAdminUser()) return;
  const box = document.getElementById('pinListContainer');
  box.innerHTML = '<div class="text-xs text-slate-500 p-2">Loading...</div>';
  document.getElementById('pinModal').classList.remove('hidden');
  const res = await cfGet('/api/users');
  if (!res || res.error) { box.innerHTML = `<div class="text-xs text-rose-600 p-2">${(res && res.error) || 'Error'}</div>`; return; }
  const srIds = res.users.filter(u => u.role !== 'ADMIN').map(u => String(u.dsr || '').trim().toUpperCase());
  const opts = (sel) => '<option value="">— কোনো SR না —</option>' + srIds.map(x => `<option value="${x}" ${x === sel ? 'selected' : ''}>${x}</option>`).join('');
  const names = res.shopSrNames || [];
  const srBox = names.length ? `
    <div class="border-2 border-[#1E6FD9]/30 bg-[#EAF1FB] rounded-xl p-3 mb-3">
      <div class="font-bold text-[#0E2A47] text-sm">🏪 দোকানের SR নাম মিলানো</div>
      <div class="text-[11px] text-slate-600 mb-2">দোকানে SR-এর নাম যেভাবে লেখা আছে আর সেটা কোন SR আইডিতে দেখাবে। কোনোটা ভুল বা "— কোনো SR না —" হলে ঠিক SR বেছে "SR মিলানো সেভ" চাপুন।</div>
      ${names.map((n, i) => `<div class="flex items-center justify-between gap-2 py-1 border-t border-white">
        <div class="text-xs"><strong>${esc(n.raw)}</strong> <span class="text-slate-500">(${n.count} দোকান)</span></div>
        <select data-raw="${esc(n.raw)}" class="sr-alias-sel border rounded px-1.5 py-1 text-xs font-bold ${srIds.includes(n.mapped) ? 'text-emerald-700' : 'text-rose-600'}">${opts(srIds.includes(n.mapped) ? n.mapped : '')}</select>
      </div>`).join('')}
      <button onclick="saveSrAlias()" class="mt-2 w-full bg-[#1E6FD9] text-white font-bold py-1.5 rounded-lg text-xs">SR মিলানো সেভ</button>
    </div>` : '';
  const addBox = `
    <div class="border-2 border-emerald-300 bg-emerald-50 rounded-xl p-3 mb-3">
      <div class="font-bold text-emerald-900 text-sm">➕ নতুন SR যোগ করুন</div>
      <div class="text-[11px] text-slate-600 mb-2">নাম ইংরেজিতে (যেমন KARIM)। একটা শুরুর PIN দিন — SR প্রথমবার লগইন করলে নিজের নতুন PIN বানাতে হবে। এরপর "নতুন রিটেইলার" ফর্মে এই SR বেছে তার দোকান যোগ করা যাবে।</div>
      <div class="grid grid-cols-3 gap-1.5">
        <input id="newSrName" placeholder="SR নাম" maxlength="20" class="border rounded px-2 py-1.5 font-bold uppercase text-xs" />
        <input id="newSrPhone" placeholder="মোবাইল (ঐচ্ছিক)" inputmode="tel" class="border rounded px-2 py-1.5 text-xs" />
        <input id="newSrPin" type="password" inputmode="numeric" autocomplete="new-password" placeholder="শুরুর PIN" class="border rounded px-2 py-1.5 font-bold text-center text-xs" />
      </div>
      <button onclick="addNewSr()" class="mt-2 w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-1.5 rounded-lg text-xs">➕ SR যোগ করুন</button>
    </div>`;
  box.innerHTML = addBox + srBox + '<div class="text-[11px] text-slate-500 pb-1">নিরাপত্তার জন্য বর্তমান PIN দেখানো হয় না। নতুন PIN (৬–৮ সংখ্যা) লিখে Save করুন। PIN বদলালে ওই ইউজার সব ডিভাইস থেকে লগআউট হবে।</div>' +
    res.users.map(u => `
    <div class="flex items-center justify-between border p-2 rounded-lg">
      <div><strong>${u.id}</strong> (${u.label})${u.locked ? ' <span class="text-rose-600 text-[10px] font-bold">LOCKED</span>' : ''}
        <div class="text-[10px] font-bold ${u.pinStatus === 'custom' ? 'text-emerald-700' : u.pinStatus === 'default' ? 'text-rose-600' : 'text-slate-500'}">${u.pinStatus === 'custom' ? '✅ নতুন PIN সেট করা' : u.pinStatus === 'temp' ? '🆕 নতুন SR — প্রথম লগইনে নিজের PIN বানাবে' : u.pinStatus === 'default' ? '⚠️ পুরনো PIN — বন্ধ, এখান থেকে নতুন PIN দিন' : '❔ এখনো যাচাই হয়নি (লগইন করলে জানা যাবে)'}</div></div>
      <div class="flex items-center gap-1.5">
        <input type="password" inputmode="numeric" autocomplete="new-password" placeholder="নতুন PIN" id="pinInput-${u.id}" class="w-24 border rounded px-2 py-1 font-bold text-center" />
        <button onclick="saveUserPin('${jq(u.id)}')" class="bg-[#1E6FD9] text-white px-2.5 py-1 rounded font-bold">Save</button>
        ${u.role !== 'ADMIN' ? `<button onclick="renameUserId('${jq(u.id)}')" title="লগইন User ID বদলান" class="whitespace-nowrap bg-slate-50 text-slate-700 border border-slate-300 px-2 py-1 rounded font-bold">✏️ ID</button>` : ''}
        ${u.role !== 'ADMIN' ? `<button onclick="removeSr('${jq(u.id)}')" title="এই SR বন্ধ করুন" class="bg-rose-50 text-rose-700 border border-rose-200 px-2 py-1 rounded font-bold">🚫</button>` : ''}
      </div>
    </div>
  `).join('');
}

async function saveSrAlias() {
  const map = {};
  document.querySelectorAll('.sr-alias-sel').forEach(sel => { if (sel.dataset.raw !== '(খালি)' && sel.value) map[sel.dataset.raw] = sel.value; });
  const res = await cfPost('/api/settings/save', { key: 'sr_alias', value: map });
  if (!res || res.error) return alert('সেভ হয়নি: ' + ((res && res.error) || 'Error'));
  alert('✅ SR মিলানো সেভ হয়েছে। SR-রা অ্যাপ রিফ্রেশ করলেই নিজের দোকান দেখবে।');
  openPinModal(); loadPortalState();
}

async function addNewSr() {
  const name = document.getElementById('newSrName').value.trim().toUpperCase().replace(/\s+/g, ' ');
  const pin = document.getElementById('newSrPin').value.trim();
  const phone = document.getElementById('newSrPhone').value.trim();
  if (!/^[A-Z][A-Z0-9 .]{1,19}$/.test(name)) return alert('SR-এর নাম ইংরেজি অক্ষরে লিখুন (২–২০ অক্ষর, যেমন KARIM)।');
  if (!/^\d{6,8}$/.test(pin)) return alert('শুরুর PIN ৬ থেকে ৮ সংখ্যার হতে হবে।');
  if (!confirm(`নতুন SR "${name}" যোগ করবেন?\nলগইন আইডি হবে: SR-${name.replace(/[ .]+/g, '-')}`)) return;
  const res = await cfPost('/api/sr/add', { name, pin, phone });
  if (res && res.error === 'SR_EXISTS') return alert(`"${name}" নামে SR আগে থেকেই আছে।`);
  if (res && res.error === 'WEAK_PIN') return alert('এই PIN টি খুব সহজ (যেমন 111111, 123456)। অন্য একটি দিন।');
  if (res && res.error === 'SR_NAME') return alert('SR-এর নাম ঠিক নেই। ইংরেজি অক্ষরে লিখুন।');
  if (!res || res.error) return alert('SR যোগ হয়নি: ' + ((res && res.error) || 'Error'));
  alert(`✅ SR ${res.name} যোগ হয়েছে।\nলগইন আইডি: ${res.userId}\nশুরুর PIN SR-কে জানিয়ে দিন — প্রথম লগইনে সে নিজের PIN বানাবে।`);
  await loadPortalState(); openPinModal();
}

async function removeSr(uid) {
  if (!confirm(`${uid} বন্ধ করবেন? সে আর লগইন করতে পারবে না।\n(যার নামে দোকান আছে তাকে বন্ধ করা যায় না — আগে দোকানগুলো অন্য SR-এ ট্রান্সফার করুন।)`)) return;
  const res = await cfPost('/api/sr/remove', { userId: uid });
  if (res && res.error === 'SR_HAS_SHOPS') return alert(`এই SR-এর নামে ${res.count}টি দোকান আছে। আগে দোকানগুলো অন্য SR-এ ট্রান্সফার করুন (রিটেইলার এডিট → ট্রান্সফার)।`);
  if (!res || res.error) return alert('বন্ধ হয়নি: ' + ((res && res.error) || 'Error'));
  alert(`${uid} বন্ধ করা হয়েছে।`);
  await loadPortalState(); openPinModal();
}

// Change an SR's login User ID. Their name, shops, sales and PIN stay as they are; they log in again with the new ID.
async function renameUserId(uid) {
  const raw = prompt(`${uid}-এর নতুন লগইন User ID লিখুন:\n(ইংরেজি অক্ষর/সংখ্যা, - _ . চলবে, ৩–২৪ অক্ষর। যেমন SR-HABIB2 বা HABIB01)`, uid);
  if (raw == null) return;
  const newId = raw.trim().toUpperCase().replace(/\s+/g, '-');
  if (!newId || newId === uid) return;
  if (!/^[A-Z0-9][A-Z0-9_.-]{2,23}$/.test(newId)) return alert('User ID ঠিক নেই। ইংরেজি অক্ষর বা সংখ্যা দিয়ে ৩–২৪ অক্ষরের ID দিন (- _ . চলবে)।');
  if (!confirm(`${uid} → ${newId}\n\nএই SR এখনকার লগইন থেকে বের হয়ে যাবে, নতুন ID আর আগের PIN দিয়ে আবার লগইন করবে। দোকান, সেল ও হিসাব আগের মতোই থাকবে।`)) return;
  const res = await cfPost('/api/users/rename', { userId: uid, newId });
  if (res && res.error === 'ID_TAKEN') return alert(`"${newId}" ID আগে থেকেই আছে (বা আগে কেউ ব্যবহার করেছে)। অন্য ID দিন।`);
  if (res && res.error === 'BAD_ID') return alert('User ID ঠিক নেই।');
  if (res && res.error === 'ADMIN_ID') return alert('অ্যাডমিনের ID এখান থেকে বদলানো যায় না।');
  if (!res || res.error) return alert('ID বদলানো হয়নি: ' + ((res && res.error) || 'Error'));
  alert(`✅ নতুন লগইন ID: ${res.userId}\nSR-কে জানিয়ে দিন। PIN আগেরটাই থাকবে।`);
  await loadPortalState(); openPinModal();
}

async function saveUserPin(uid) {
  const inp = document.getElementById(`pinInput-${uid}`);
  const newPin = inp.value.trim();
  if (!/^\d{6,8}$/.test(newPin)) return alert('PIN অবশ্যই ৬ থেকে ৮ সংখ্যার হতে হবে।');
  const res = await cfPost('/api/users/pin', { userId: uid, newPin });
  if (res && res.error === 'WEAK_PIN') return alert('এই PIN টি খুব সহজ বা পুরনো ডিফল্ট PIN (যেমন 1111, 1234)। অন্য একটি দিন।');
  if (!res || res.error) return alert('PIN সেভ হয়নি: ' + ((res && res.error) || 'Error'));
  inp.value = '';
  openPinModal();
  alert(`${uid}-এর নতুন PIN সেভ হয়েছে।`);
}
