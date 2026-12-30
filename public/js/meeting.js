// Meeting report (admin): how the month stands, who is behind, what to do, and a talking plan for the SR meeting.
// Shown full screen (good for a projector), printable as one pass of A4 pages, and copyable as a WhatsApp text.
// Part of the portal page (index.html); uses the data already loaded in the page.

const mtN = v => Math.round(Number(v) || 0).toLocaleString('en-US');
const mtT = v => '৳' + mtN(v);
const mtCap = s => s.charAt(0) + s.slice(1).toLowerCase();

function meetingData() {
  const today = todayBD(), month = today.slice(0, 7);
  const st = campaignStatus(today);
  const end = st.code === 'running' ? campaign.end : new Date(month.slice(0, 4), month.slice(5, 7), 0).toLocaleDateString('en-CA');
  // selling days left from today to the end, Fridays are off (no sale has ever been entered on a Friday)
  let daysLeft = 0;
  for (let d = new Date(today + 'T00:00:00'); d.toLocaleDateString('en-CA') <= end; d.setDate(d.getDate() + 1)) if (d.getDay() !== 5) daysLeft++;
  const monthEntries = entries.filter(e => e.status === 'Approved' && e.date.slice(0, 7) === month);
  const soldDays = new Set(monthEntries.filter(e => e.qty > 0).map(e => e.date)).size || 1;

  // which shops bought something this month
  const boughtKeys = new Set(monthEntries.filter(e => e.qty > 0).map(e => e.lookupKey));
  const shopStat = {}; retailers.forEach(r => { shopStat[r.lookupKey] = getRetailerStats(r.lookupKey); });

  const rows = FP_SRS.map(sr => {
    const shops = retailers.filter(r => r.dsr === sr);
    const target = srMonthTarget(sr), sold = srMonthSold(sr);
    const mine = monthEntries.filter(e => e.dsr === sr), m = moneyOf(mine);
    const dueNow = shops.reduce((s, r) => s + Math.max(shopStat[r.lookupKey].due, 0), 0);
    const pace = sold / soldDays, need = daysLeft ? Math.max(target - sold, 0) / daysLeft : 0;
    const zero = shops.filter(r => !boughtKeys.has(r.lookupKey)).sort((a, b) => b.target - a.target);
    return { sr, target, sold, pct: target ? sold / target * 100 : 0, remain: Math.max(target - sold, 0), need, pace, proj: sold + pace * daysLeft,
      projPct: target ? (sold + pace * daysLeft) / target * 100 : 0, bill: m.bill, cash: m.cash, disc: m.disc, collPct: m.bill ? m.cash / m.bill * 100 : 0,
      discQty: sumOf(mine.filter(isDiscSale), e => e.qty), dueNow, shops: shops.length, zero, zeroTarget: zero.reduce((s, r) => s + r.target, 0),
      topDue: shops.map(r => ({ r, s: shopStat[r.lookupKey] })).filter(x => x.s.due > 0).sort((a, b) => b.s.due - a.s.due).slice(0, 5) };
  });
  const sum = k => rows.reduce((s, r) => s + r[k], 0);
  const tot = { target: sum('target'), sold: sum('sold'), bill: sum('bill'), cash: sum('cash'), disc: sum('disc'), discQty: sum('discQty'), dueNow: sum('dueNow'), shops: sum('shops'), zero: rows.reduce((s, r) => s + r.zero.length, 0), zeroTarget: sum('zeroTarget'), proj: sum('proj') };
  tot.pct = tot.target ? tot.sold / tot.target * 100 : 0; tot.projPct = tot.target ? tot.proj / tot.target * 100 : 0;
  tot.need = daysLeft ? Math.max(tot.target - tot.sold, 0) / daysLeft : 0; tot.pace = tot.sold / soldDays; tot.collPct = tot.bill ? tot.cash / tot.bill * 100 : 0;

  const topDue = retailers.map(r => ({ r, s: shopStat[r.lookupKey] })).filter(x => x.s.due > 0).sort((a, b) => b.s.due - a.s.due).slice(0, 10);
  const sl = campaignSlabs();
  const nearSlab = retailers.map(r => ({ r, s: shopStat[r.lookupKey] })).filter(x => x.s.offerQty > 0 && x.s.nextTarget && x.s.nextTarget - x.s.offerQty <= 15)
    .map(x => ({ ...x, gap: x.s.nextTarget - x.s.offerQty, extraOil: Number((sl[x.s.slabIdx + 1] || {}).qty || 0) - x.s.oil })).sort((a, b) => a.gap - b.gap).slice(0, 12);
  return { today, month, daysLeft, end, running: st.code === 'running', soldDays, rows, tot, topDue, nearSlab };
}

function meetingAdvice(d) {
  const t = d.tot, out = [], behind = d.rows.filter(r => r.projPct < 100).sort((a, b) => a.projPct - b.projPct);
  if (t.projPct < 100) out.push(`এই গতিতে মাস শেষে টার্গেটের প্রায় ${mtN(t.projPct)}% (${mtN(t.proj)} পিস) হবে, প্রায় ${mtN(t.target - t.proj)} পিস কম। বাকি ${d.daysLeft} বিক্রির দিনে দিনে ${mtN(t.need)} পিস লাগবে, এখন দিনে ${mtN(t.pace)} পিস হচ্ছে।`);
  else out.push(`এই গতি ধরে রাখলে টার্গেট পূরণ হবে (আনুমানিক ${mtN(t.projPct)}%)।`);
  behind.slice(0, 3).forEach(r => out.push(`${mtCap(r.sr)}: দিনে ${mtN(r.need)} পিস লাগবে, এখন ${mtN(r.pace)} পিস। বাকি ${mtN(r.remain)} পিস, ${r.zero.length}টি দোকান এখনও কেনেনি।`));
  const weak = d.rows.filter(r => r.bill && r.collPct < t.collPct - 5).sort((a, b) => a.collPct - b.collPct);
  if (weak.length) out.push(`ক্যাশ আদায় কম: ${weak.map(r => `${mtCap(r.sr)} ${mtN(r.collPct)}%`).join(', ')} (মোট গড় ${mtN(t.collPct)}%)। বাকির তালিকা ধরে দোকানভিত্তিক আদায়ের দিন ঠিক করুন।`);
  const top3 = d.topDue.slice(0, 3), top3Sum = top3.reduce((s, x) => s + x.s.due, 0);
  if (top3.length) out.push(`সবচেয়ে বড় ৩ বাকি মিলে ${mtT(top3Sum)} (মোট বাকির ${t.dueNow ? mtN(top3Sum / t.dueNow * 100) : 0}%): ${top3.map(x => `${x.r.name} (${x.r.dsr})`).join(', ')}।`);
  if (t.zero) out.push(`${t.shops}টি দোকানের ${t.zero}টি এই মাসে কিছুই কেনেনি, এদের টার্গেট মিলে ${mtN(t.zeroTarget)} পিস। প্রতি SR-কে নিজের তালিকা ধরে দিনে ৫-৭টা ভিজিট দিন।`);
  if (t.sold && t.discQty / t.sold > .1) out.push(`${mtN(t.discQty)} পিস (${mtN(t.discQty / t.sold * 100)}%) ক্যাশ ডিসকাউন্টে গেছে, এগুলো তেল-অফার ও ইনসেনটিভে ধরা হয় না।`);
  if (d.nearSlab.length) out.push(`${d.nearSlab.length}টি দোকান পরের তেলের স্ল্যাব থেকে ১৫ পিসের মধ্যে আছে, এদের বললে সহজেই স্ল্যাব ধরবে।`);
  return out;
}


// Compare today's numbers with the numbers saved at the last meeting that was held (saved from the "মিটিং ও কাজ" tab)
function meetingPrev() {
  if (typeof mh === 'undefined' || !mh.loaded) return null;
  return mh.meetings.filter(m => m.status === 'Held' && m.snapshot).sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}
function meetingDelta(now, old, upGood, fmt) {
  const d = now - old, good = d === 0 ? null : (d > 0) === upGood;
  const c = good === null ? '#64748B' : good ? '#15803D' : '#B91C1C';
  return `<span style="color:${c};font-weight:700">${d > 0 ? '▲ +' : d < 0 ? '▼ −' : ''}${fmt(Math.abs(d))}</span>`;
}
function meetingCompareHtml(d) {
  const pm = meetingPrev();
  if (!pm) return `<h2>আগের মিটিংয়ের সাথে তুলনা</h2><div class="mt-note">এখনও তুলনার মতো আগের মিটিং নেই। "মিটিং ও কাজ" ট্যাবে মিটিং শেষে "সংরক্ষণ করুন" দিলে ওই দিনের সংখ্যা জমা থাকবে, পরের রিপোর্টে এখানে তুলনা আসবে।</div>`;
  const o = pm.snapshot, t = d.tot, days = dayDiff(pm.date, d.today);
  const tasks = mh.tasks.filter(x => x.meetingId === pm.id), done = tasks.filter(x => x.status === 'Done').length;
  const tile = (l, now, old, up, f) => `<div class="mt-tile"><div class="mt-tl">${l}</div><div class="mt-tv">${f(now)}</div><div class="mt-ts">আগে ${f(old)} • ${meetingDelta(now, old, up, f)}</div></div>`;
  const rows = d.rows.map(r => {
    const x = (o.rows || []).find(q => q.sr === r.sr);
    if (!x) return `<tr><td><b>${esc(mtCap(r.sr))}</b></td><td colspan="4" class="r">আগের মিটিংয়ে তথ্য নেই</td></tr>`;
    return `<tr><td><b>${esc(mtCap(r.sr))}</b></td><td class="r">${meetingDelta(r.sold, x.sold, true, mtN)}</td><td class="r">${meetingDelta(r.cash, x.cash, true, mtT)}</td><td class="r">${meetingDelta(r.dueNow, x.dueNow, false, mtT)}</td><td class="r">${meetingDelta(r.zero.length, x.zero, false, mtN)}</td></tr>`;
  }).join('');
  return `<h2>আগের মিটিংয়ের সাথে তুলনা</h2>
    <div class="mt-note" style="margin:0 0 6px">আগের মিটিং: ${esc(pm.title || 'মিটিং')}, ${bnDate(pm.date)} (${days} দিন আগে)${tasks.length ? ` • ওই মিটিংয়ে দেওয়া কাজ: ${done}/${tasks.length} শেষ` : ''} • সবুজ = ভালো, লাল = খারাপ দিকে</div>
    <div class="mt-tiles">${tile('মোট বিক্রি (পিস)', t.sold, o.sold, true, mtN)}${tile('টার্গেটের %', t.pct, o.pct, true, v => mtN(v) + '%')}${tile('ক্যাশ আদায়', t.cash, o.cash, true, mtT)}${tile('মোট বাকি', t.dueNow, o.dueNow, false, mtT)}${tile('না-কেনা দোকান', t.zero, o.zero, false, mtN)}</div>
    <table><thead><tr><th>SR</th><th class="r">বিক্রি (পিস)</th><th class="r">ক্যাশ</th><th class="r">বাকি</th><th class="r">না-কেনা দোকান</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function meetingHtml(d) {
  const t = d.tot, col = p => p >= 100 ? '#15803D' : p >= 70 ? '#B45309' : '#B91C1C', bar = p => `<div class="mt-bar"><i style="width:${Math.min(100, p)}%;background:${col(p)}"></i></div>`;
  const srRows = d.rows.map(r => `<tr><td><b>${esc(mtCap(r.sr))}</b></td><td class="r">${mtN(r.target)}</td><td class="r">${mtN(r.sold)}</td>
    <td class="r" style="color:${col(r.pct)};font-weight:700">${mtN(r.pct)}%${bar(r.pct)}</td><td class="r">${mtN(r.remain)}</td><td class="r"><b>${mtN(r.need)}</b></td><td class="r">${mtN(r.pace)}</td>
    <td class="r" style="color:${col(r.projPct)};font-weight:700">${mtN(r.projPct)}%</td><td class="r">${mtN(r.collPct)}%</td><td class="r">${mtT(r.dueNow)}</td><td class="r">${r.zero.length}/${r.shops}</td></tr>`).join('');
  const tile = (l, v, s, c) => `<div class="mt-tile"><div class="mt-tl">${l}</div><div class="mt-tv" style="color:${c || '#0f172a'}">${v}</div><div class="mt-ts">${s || ''}</div></div>`;
  const dueRows = d.topDue.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.r.name)}</td><td>${esc(mtCap(x.r.dsr))}</td><td>${esc(x.r.market || '')}</td><td class="r"><b>${mtT(x.s.due)}</b></td><td class="r">${x.s.dueAge} দিন</td></tr>`).join('');
  const slabRows = d.nearSlab.map(x => `<tr><td>${esc(x.r.name)}</td><td>${esc(mtCap(x.r.dsr))}</td><td class="r">${x.s.offerQty}</td><td class="r">${x.s.nextTarget}</td><td class="r"><b>আর ${x.gap} পিস</b></td><td class="r">${x.extraOil > 0 ? '+' + x.extraOil + ' ' + esc(campaign.giftUnit || '') : ''}</td></tr>`).join('');
  const zeroBlocks = d.rows.filter(r => r.zero.length).map(r => `<div class="mt-zero"><div class="mt-zh">${esc(mtCap(r.sr))}: কিছু কেনেনি ${r.zero.length}টি দোকান (টার্গেট ${mtN(r.zeroTarget)} পিস)</div>
    <div class="mt-zl">${r.zero.slice(0, 14).map(z => `<span>${esc(z.name)} <em>${z.target}</em></span>`).join('')}${r.zero.length > 14 ? `<span class="more">আরও ${r.zero.length - 14}টি…</span>` : ''}</div></div>`).join('');
  const srDue = d.rows.map(r => r.topDue.length ? `<div class="mt-zero"><div class="mt-zh">${esc(mtCap(r.sr))}: বাকি আদায়ের তালিকা (মোট বাকি ${mtT(r.dueNow)})</div><div class="mt-zl">${r.topDue.map(x => `<span>${esc(x.r.name)} <em>${mtT(x.s.due)}</em></span>`).join('')}</div></div>` : '').join('');
  return `<style>
    .mt{font-family:'Plus Jakarta Sans','Hind Siliguri',Arial,sans-serif;color:#0f172a;background:#fff;font-size:13px;line-height:1.45}
    .mt h1{font-size:22px;margin:0}.mt h2{font-size:15px;margin:18px 0 6px;color:#0E2A47;border-bottom:2px solid #0E2A47;padding-bottom:3px}
    .mt table{width:100%;border-collapse:collapse}.mt th,.mt td{border:1px solid #cbd5e1;padding:5px 7px;text-align:left}.mt th{background:#0E2A47;color:#fff;font-weight:600}.mt .r{text-align:right}
    .mt-head{display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:3px solid #F26B1D;padding-bottom:8px}.mt-head img{height:46px}
    .mt-tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px}.mt-tile{border:1px solid #e2e8f0;border-radius:10px;padding:8px 10px;background:#f8fafc}
    .mt-tl{font-size:11px;color:#64748b;font-weight:600}.mt-tv{font-size:22px;font-weight:800}.mt-ts{font-size:11px;color:#64748b}
    .mt-bar{height:5px;background:#e2e8f0;border-radius:3px;margin-top:3px}.mt-bar i{display:block;height:100%;border-radius:3px}
    .mt ul{margin:4px 0 0;padding-left:20px;list-style:disc}.mt li{margin:3px 0}
    .mt-zero{margin:6px 0;break-inside:avoid}.mt-zh{font-weight:700;color:#0E2A47}.mt-zl{display:flex;flex-wrap:wrap;gap:4px;margin-top:3px}
    .mt-zl span{border:1px solid #cbd5e1;border-radius:6px;padding:1px 6px;font-size:11.5px;background:#f8fafc}.mt-zl em{font-style:normal;font-weight:700;color:#B45309;margin-left:3px}.mt-zl .more{border:0;background:none;color:#64748b}
    .mt-agenda{display:grid;grid-template-columns:90px 1fr;gap:4px 10px}.mt-agenda b{color:#F26B1D}
    .mt-note{font-size:11px;color:#64748b;margin-top:6px}
    .mt.proj{font-size:19px}.mt.proj h1{font-size:32px}.mt.proj h2{font-size:23px}.mt.proj .mt-tv{font-size:34px}.mt.proj .mt-tl,.mt.proj .mt-ts{font-size:15px}
    @media (max-width:700px){.mt-tiles{grid-template-columns:repeat(2,1fr)}.mt table{font-size:11px}.mt{overflow-x:auto}}
    @media print{.mt h2{break-after:avoid}.mt table{break-inside:auto}.mt tr{break-inside:avoid}}
  </style>
  <div class="mt">
    <div class="mt-head"><div><h1>মিটিং রিপোর্ট: ${bnDate(d.today).replace(/ \d{4}$/, '')}</h1><div style="color:#64748b">${esc(campaign.name || 'মাসের টার্গেট')} • ${d.running ? `অফার শেষ হতে ${dayDiff(d.today, d.end)} দিন, শুক্রবার বাদে ${d.daysLeft}টি বিক্রির দিন` : `মাস শেষ হতে শুক্রবার বাদে ${d.daysLeft}টি বিক্রির দিন`}</div></div>
      <img src="${location.origin}/logo.png" alt="Mohammadia Digital"></div>
    <div class="mt-tiles">
      ${tile('মোট অর্জন', `${mtN(t.pct)}%`, `${mtN(t.sold)} / ${mtN(t.target)} পিস`, col(t.pct))}
      ${tile('এই গতিতে মাস শেষে', `${mtN(t.projPct)}%`, `আনুমানিক ${mtN(t.proj)} পিস`, col(t.projPct))}
      ${tile('দিনে লাগবে / এখন হচ্ছে', `${mtN(t.need)} / ${mtN(t.pace)}`, 'পিস, বিক্রির দিন ধরে')}
      ${tile('ক্যাশ ওঠা', `${mtN(t.collPct)}%`, `বিক্রি ${mtT(t.bill)} • ক্যাশ ${mtT(t.cash)}`, col(t.collPct + 30))}
      ${tile('মোট বাকি', mtT(t.dueNow), 'সব দোকান মিলিয়ে', '#B91C1C')}
      ${tile('না-কেনা দোকান', `${t.zero} / ${t.shops}`, `টার্গেট ${mtN(t.zeroTarget)} পিস`, '#B45309')}
      ${tile('ক্যাশ ডিসকাউন্টে', `${mtN(t.discQty)} পিস`, `ছাড় ${mtT(t.disc)}`)}
      ${tile('স্ল্যাবের কাছে', `${d.nearSlab.length} দোকান`, '১৫ পিসের মধ্যে')}
    </div>
    <h2>SR ভিত্তিক অবস্থা</h2>
    <table><thead><tr><th>SR</th><th class="r">টার্গেট</th><th class="r">বিক্রি</th><th class="r">অর্জন</th><th class="r">বাকি টার্গেট</th><th class="r">দিনে লাগবে</th><th class="r">এখন দিনে</th><th class="r">মাস শেষে</th><th class="r">ক্যাশ %</th><th class="r">বাকি টাকা</th><th class="r">না-কেনা</th></tr></thead>
      <tbody>${srRows}<tr style="font-weight:700;background:#f1f5f9"><td>মোট</td><td class="r">${mtN(t.target)}</td><td class="r">${mtN(t.sold)}</td><td class="r">${mtN(t.pct)}%</td><td class="r">${mtN(t.target - t.sold)}</td><td class="r">${mtN(t.need)}</td><td class="r">${mtN(t.pace)}</td><td class="r">${mtN(t.projPct)}%</td><td class="r">${mtN(t.collPct)}%</td><td class="r">${mtT(t.dueNow)}</td><td class="r">${t.zero}/${t.shops}</td></tr></tbody></table>
    <div class="mt-note">"এখন দিনে" = এ মাসে যত দিন বিক্রি হয়েছে (${d.soldDays} দিন) তার গড়। "মাস শেষে" = এই গড় গতি বাকি দিনে চললে যা হবে। শুক্রবার বিক্রির দিন ধরা হয়নি।</div>
    <h2>কী করা দরকার</h2><ul>${meetingAdvice(d).map(a => `<li>${esc(a)}</li>`).join('')}</ul>
    <h2>সবচেয়ে বড় বাকি (শীর্ষ ${d.topDue.length})</h2>
    <table><thead><tr><th>#</th><th>দোকান</th><th>SR</th><th>বাজার</th><th class="r">বাকি</th><th class="r">বাকির বয়স</th></tr></thead><tbody>${dueRows || '<tr><td colspan="6">কোনো বাকি নেই</td></tr>'}</tbody></table>
    ${d.nearSlab.length ? `<h2>পরের তেলের স্ল্যাবের কাছে থাকা দোকান</h2><table><thead><tr><th>দোকান</th><th>SR</th><th class="r">এখন</th><th class="r">স্ল্যাব</th><th class="r">বাকি</th><th class="r">বাড়তি ${esc(campaign.giftName || 'গিফট')}</th></tr></thead><tbody>${slabRows}</tbody></table>` : ''}
    <h2>SR-দের নিজের কাজের তালিকা</h2>${zeroBlocks || '<div>সব দোকান কিনেছে।</div>'}${srDue}
    <div class="mt-note">নামের পাশের সংখ্যা = ওই দোকানের টার্গেট (পিস)।</div>
    ${meetingCompareHtml(d)}
    <h2>মিটিংয়ের এজেন্ডা (৩০ মিনিট)</h2>
    <div class="mt-agenda"><b>৫ মিনিট</b><span>ভালো কাজের স্বীকৃতি আর মোট অবস্থা</span><b>১০ মিনিট</b><span>প্রত্যেকের টার্গেট ও দিনের লক্ষ্য (যারা পিছিয়ে তাদের আলাদা সময়)</span>
      <b>১০ মিনিট</b><span>বাকি আদায়: কে কোন দোকানে কবে যাবে, কত টাকা তুলবে</span><b>৫ মিনিট</b><span>না-কেনা দোকান আর তেলের স্ল্যাব: দিনে কয়টা ভিজিট, কাকে কী বলবে</span></div>
    <div class="mt-note" style="margin-top:14px">তৈরি: ${new Date().toLocaleString('bn-BD')} • Mohammadia Digital</div>
  </div>`;
}

function meetingText(d) {
  const t = d.tot, L = [];
  L.push(`*মিটিং রিপোর্ট: ${bnDate(d.today)}*`, '');
  L.push(`মোট অর্জন: ${mtN(t.pct)}% (${mtN(t.sold)}/${mtN(t.target)} পিস)`, `এই গতিতে মাস শেষে: ~${mtN(t.projPct)}%`, `দিনে লাগবে ${mtN(t.need)} পিস, এখন ${mtN(t.pace)} পিস`, `বিক্রি ${mtT(t.bill)}, ক্যাশ ${mtT(t.cash)} (${mtN(t.collPct)}%), মোট বাকি ${mtT(t.dueNow)}`, '');
  L.push('*SR অবস্থা*'); d.rows.forEach(r => L.push(`• ${mtCap(r.sr)}: ${mtN(r.pct)}% (${mtN(r.sold)}/${mtN(r.target)}), দিনে লাগবে ${mtN(r.need)}, ক্যাশ ${mtN(r.collPct)}%, বাকি ${mtT(r.dueNow)}, না-কেনা ${r.zero.length}টি`));
  const pm = meetingPrev();
  if (pm) { const o = pm.snapshot, sg = (n, f) => (n > 0 ? '+' : n < 0 ? '−' : '') + f(Math.abs(n));
    L.push('', `*আগের মিটিং (${bnDate(pm.date)}) থেকে বদল*`, `বিক্রি ${sg(t.sold - o.sold, mtN)} পিস, ক্যাশ ${sg(t.cash - o.cash, mtT)}, বাকি ${sg(t.dueNow - o.dueNow, mtT)}, না-কেনা দোকান ${sg(t.zero - o.zero, mtN)}`); }
  L.push('', '*কী করা দরকার*'); meetingAdvice(d).forEach(a => L.push('• ' + a));
  L.push('', '*বড় বাকি*'); d.topDue.slice(0, 6).forEach(x => L.push(`• ${x.r.name} (${mtCap(x.r.dsr)}): ${mtT(x.s.due)}, ${x.s.dueAge} দিন`));
  return L.join('\n');
}

let meetingNow = null;
function openMeetingReport() {
  if (!isAdminUser()) return;
  meetingNow = meetingData();
  document.getElementById('meetingBody').innerHTML = meetingHtml(meetingNow);
  document.getElementById('meetingModal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  // the comparison needs the saved meetings: load them if this tab was not opened yet, then redraw once
  if (typeof mh !== 'undefined' && !mh.loaded && typeof mhLoad === 'function') mhLoad().then(() => { if (meetingNow) document.getElementById('meetingBody').innerHTML = meetingHtml(meetingNow); });
}
function closeMeetingReport() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  document.getElementById('meetingModal').classList.add('hidden'); document.body.style.overflow = '';
}
function meetingProjector() {
  const m = document.getElementById('meetingModal'), box = m.querySelector('.mt'); if (!box) return;
  const on = !box.classList.contains('proj'); box.classList.toggle('proj', on);
  if (on && m.requestFullscreen) m.requestFullscreen().catch(() => {}); else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
function meetingPrint() {
  const w = window.open('', '_blank'); if (!w) return alert('প্রিন্ট উইন্ডো খোলা যায়নি। ব্রাউজারে Pop-up চালু করুন।');
  w.document.write(`<!DOCTYPE html><html lang="bn"><head><meta charset="UTF-8"><title>Meeting report ${meetingNow.today}</title><style>@page{size:A4;margin:12mm}body{margin:0}</style></head><body>${meetingHtml(meetingNow)}<script>window.onload=function(){setTimeout(function(){window.print();},400);}<\/script></body></html>`);
  w.document.close();
}
async function meetingCopy() {
  const txt = meetingText(meetingNow);
  try { await navigator.clipboard.writeText(txt); alert('কপি হয়েছে। WhatsApp-এ পেস্ট করে পাঠান।'); }
  catch (_) { prompt('কপি করুন:', txt); }
}
