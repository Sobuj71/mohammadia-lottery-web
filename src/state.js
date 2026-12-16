// Everything the portal page needs in one answer (an SR gets only their own shops and rows)
import { DEC31_DEFAULTS, offerTypeOf } from './config.js';
import { normSr, srCanon, keySr } from './sr-names.js';

export const mapHandover = (h) => ({ id: h.id, sr: h.sr, date: h.handover_date, amount: Number(h.amount) || 0, receivedBy: h.received_by || '', note: h.note || '' });

// ---------- state ----------
export async function buildState(db, user) {
  const { canon, names } = await srCanon(db);
  const sr = user.isAdmin ? null : canon(user.dsr);
  const q = (sqlAll, sqlSr, ...binds) => (sr ? db.prepare(sqlSr).bind(sr, ...binds) : db.prepare(sqlAll)).all();
  const [retR, entR, giftR, winR, giftPoolR, payR, audR, setR, hoR] = await Promise.all([
    db.prepare('SELECT * FROM retailers').all(),
    db.prepare('SELECT * FROM daily_sales ORDER BY sale_date DESC, entry_id DESC').all(),
    db.prepare('SELECT * FROM offer_gift_status').all(),
    db.prepare('SELECT * FROM lottery_winners ORDER BY draw_date ASC').all(),
    db.prepare('SELECT * FROM lottery_gifts').all(),
    q('SELECT * FROM incentive_payouts ORDER BY payout_date ASC', 'SELECT * FROM incentive_payouts WHERE UPPER(TRIM(recipient)) = ? ORDER BY payout_date ASC'),
    sr ? Promise.resolve({ results: [] }) : db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 60').all(),
    db.prepare('SELECT key, value FROM settings').all().catch(() => ({ results: [] })),
    q('SELECT * FROM cash_handovers ORDER BY handover_date DESC, created_at DESC', 'SELECT * FROM cash_handovers WHERE UPPER(TRIM(sr)) = ? ORDER BY handover_date DESC, created_at DESC')
  ]);

  // Every shop gets its SR's login name; an SR then sees only their own shops and those shops' sales
  const allRetailers = (retR.results || []).map(r => ({ ...r, dsr: canon(r.dsr || keySr(r.lookup_key)) }));
  const srByKey = {}; allRetailers.forEach(r => { srByKey[r.lookup_key || `${r.name} [${r.dsr} - ${r.retailer_id || 'NO-ID'}]`] = r.dsr; });
  const entrySr = (e) => { const d = canon(e.dsr || keySr(e.retailer_key)); return names.includes(d) ? d : (srByKey[e.retailer_key] || d); };
  retR.results = sr ? allRetailers.filter(r => r.dsr === sr) : allRetailers;
  entR.results = (entR.results || []).map(e => ({ ...e, dsr: entrySr(e) })).filter(e => !sr || e.dsr === sr || srByKey[e.retailer_key] === sr);
  winR.results = (winR.results || []).map(w => ({ ...w, dsr: canon(w.dsr) })).filter(w => !sr || w.dsr === sr);
  if (sr) giftR.results = (giftR.results || []).filter(g => { const k = String(g.retailer_key || ''); return srByKey[k.includes('|') ? k.slice(k.indexOf('|') + 1) : k] === sr; });

  const retailers = (retR.results || []).map((r, i) => ({
    rowIndex: 5 + i, sl: i + 1, id: r.retailer_id || '', dsr: r.dsr || '', name: r.name || '',
    market: r.market || '', owner: r.owner || '', bkash: r.bkash || '', target: Number(r.target) || 0,
    photoUrl: r.photo_url || '', lookupKey: r.lookup_key || `${r.name} [${r.dsr} - ${r.retailer_id || 'NO-ID'}]`
  }));

  const entries = (entR.results || []).map(e => ({
    id: e.entry_id, date: e.sale_date, lookupKey: e.retailer_key, retailerId: e.retailer_id || '',
    dsr: e.dsr || '', retailerName: e.retailer_name || '', market: e.market || '',
    qty: Number(e.sale_pcs) || 0, saleAmount: Number(e.sale_amount) || 0, cashPaid: Number(e.cash_paid) || 0,
    invoiceNo: e.invoice_no || '', status: e.status || 'Approved', enteredBy: e.entered_by || '',
    approvedBy: e.approved_by || '', note: e.note || '', payMethod: e.pay_method || 'Cash',
    offerType: offerTypeOf(e.offer_type), discount: Number(e.discount) || 0
  }));

  const gifts = {};
  (giftR.results || []).forEach(g => {
    gifts[g.retailer_key] = { delivered: g.status === 'Delivered', submitted: g.status === 'Submitted', hasPhoto: !!g.delivery_photo, unitPrice: sr ? 0 : Number(g.unit_price) || 0, date: g.delivery_date || '', note: g.receiver_note || '', updatedBy: g.updated_by || '' };
  });

  const { giftItems, dec31Gifts } = splitGifts(giftPoolR.results);
  const winners = (winR.results || []).map(mapWinner);

  const payouts = (payR.results || []).map(p => ({
    id: p.payout_id, date: p.payout_date, recipient: p.recipient, amount: Number(p.amount) || 0, paidBy: p.paid_by || '', note: p.note || ''
  }));
  const audits = (audR.results || []).map(a => ({ time: a.ts, actor: a.user_id, action: a.action, target: a.target, details: a.details }));

  const settings = {};
  (setR.results || []).forEach(s => { try { settings[s.key] = JSON.parse(s.value); } catch (_) {} });
  if (sr && settings.cash_handovers) settings.cash_handovers = { [sr]: settings.cash_handovers[sr] || 0 };
  if (sr) delete settings.pl_settings;   // margin and oil price are for admins only

  const handovers = (hoR.results || []).map(mapHandover);
  // Admin login IDs: a sale typed by anyone else was typed by an SR (SR IDs can be renamed, so no "SR-" prefix check)
  const adminIds = ((await db.prepare("SELECT user_id FROM users WHERE role = 'ADMIN'").all().catch(() => ({ results: [] }))).results || []).map(u => String(u.user_id).toUpperCase());
  // SR names for every list on the page: SR logins plus any SR a shop is under (an SR sees only their own)
  const srs = sr ? [sr] : [...new Set([...names, ...retailers.map(r => r.dsr).filter(Boolean)])].sort();
  return { retailers, entries, gifts, winners, giftItems, dec31Gifts, payouts, audits, settings, handovers, srs, adminIds };
}

export function splitGifts(rows) {
  const dec31Gifts = DEC31_DEFAULTS();
  const giftItems = [];
  (rows || []).forEach(g => {
    if (String(g.id || '').startsWith('DEC31-')) {
      const k = String(g.id).replace('DEC31-', '');
      if (dec31Gifts[k]) { dec31Gifts[k].name = g.name || dec31Gifts[k].name; dec31Gifts[k].photo = g.photo_url || ''; }
    } else {
      giftItems.push({ id: g.id, name: g.name, qty: Number(g.qty) || 0, photo: g.photo_url || '' });
    }
  });
  return { giftItems, dec31Gifts };
}

export function mapWinner(w) {
  return {
    id: w.id, date: w.draw_date, month: w.month_str || String(w.draw_date || '').slice(0, 7), tier: w.tier_label || '',
    lookupKey: w.lookup_key, dsr: normSr(w.dsr), retailerName: w.retailer_name, market: w.market || '',
    qualifiedQty: Number(w.qualified_qty) || 0, prize: w.prize || '', retailerPhoto: w.retailer_photo || '',
    giftPhoto: w.gift_photo || '', status: w.status || 'Selected', updatedBy: w.updated_by || '', deliveryPhoto: w.delivery_photo || ''
  };
}
