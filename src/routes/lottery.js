// Offer gift delivery, incentive payouts, lottery winners and gift pools
import { srCanon } from '../sr-names.js';

// A photo is either empty, an https link, or a small jpeg/png/webp picture. Anything else (quotes, tags, javascript: ...)
// is refused, because these values are shown on the public lottery page and in the admin screens.
export const photoOk = (v) => v == null || v === '' || (typeof v === 'string' && (/^https:\/\/[^\s"'<>`\\]{1,1500}$/i.test(v) || (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length < 600000)));

export async function handleLotteryRoutes({ request, path, isPost, db, json, audit, nowTs, user, actor, adminOnly }) {
  // ----- Offer gift delivery -----
  // Admin: marks Delivered / undoes, with an optional photo. SR: only for their own shops, and only by sending a photo:
  // that makes it 'Submitted' (shown to the admin with the photo); it counts as delivered once the admin confirms it.
  const keyShop = k => String(k || '').split('|').pop();
  const isImg = v => typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(v) && v.length < 600000;
  const ownsShop = async (key) => {
    const r = await db.prepare('SELECT dsr FROM retailers WHERE lookup_key = ?').bind(keyShop(key)).first();
    if (!r) return false;
    const { canon } = await srCanon(db);
    return canon(r.dsr) === canon(user.dsr);
  };
  if (path === '/api/gift/status' && isPost) {
    const b = await request.json();
    if (!b.lookupKey) return json({ error: 'Missing shop' }, 400);
    if (b.photo && !isImg(b.photo)) return json({ error: 'Photo is not valid or too big' }, 400);
    const old = await db.prepare('SELECT * FROM offer_gift_status WHERE retailer_key = ?').bind(b.lookupKey).first();
    let status, photo, date = b.date || '', note = b.note || '';
    // price per liter of this shop's oil is admin-only; keep the saved one unless a new one is sent
    const price = user.isAdmin && b.unitPrice != null ? Math.max(Number(b.unitPrice) || 0, 0) : Number(old && old.unit_price) || 0;
    if (user.isAdmin) {
      status = b.delivered ? 'Delivered' : 'Pending';
      photo = !b.delivered ? '' : (b.photo || (old && old.delivery_photo) || '');
      if (b.delivered && !date) date = (old && old.delivery_date) || '';
    } else {
      if (!b.delivered || !b.photo) return json({ error: 'Send the delivery photo' }, 400);
      if (!(await ownsShop(b.lookupKey))) return json({ error: 'You can only send delivery for your own shops.' }, 403);
      if (old && old.status === 'Delivered') return json({ success: true, status: 'Delivered' });
      status = 'Submitted'; photo = b.photo;
    }
    await db.prepare(`
      INSERT INTO offer_gift_status (retailer_key, status, delivery_date, receiver_note, updated_by, delivery_photo, unit_price)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(retailer_key) DO UPDATE SET status = excluded.status, delivery_date = excluded.delivery_date, receiver_note = excluded.receiver_note, updated_by = excluded.updated_by, delivery_photo = excluded.delivery_photo, unit_price = excluded.unit_price
    `).bind(b.lookupKey, status, date, note, actor, photo, price).run();
    await audit(actor, 'GIFT_STATUS', b.lookupKey, status + (photo ? ' (photo)' : ''));
    return json({ success: true, status });
  }
  // Admin: type the oil price per liter for one shop (any time, before or after delivery)
  if (path === '/api/gift/price' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    const price = Math.max(Number(b.unitPrice) || 0, 0);
    if (!b.lookupKey) return json({ error: 'Missing shop' }, 400);
    await db.prepare(`INSERT INTO offer_gift_status (retailer_key, status, unit_price, updated_by) VALUES (?, 'Pending', ?, ?)
      ON CONFLICT(retailer_key) DO UPDATE SET unit_price = excluded.unit_price`).bind(b.lookupKey, price, actor).run();
    await audit(actor, 'GIFT_PRICE', b.lookupKey, `৳${price}/L`);
    return json({ success: true });
  }
  if (path === '/api/gift/photo' && request.method === 'GET') {
    const key = new URL(request.url).searchParams.get('key') || '';
    if (!user.isAdmin && !(await ownsShop(key))) return json({ error: 'Not allowed' }, 403);
    const row = await db.prepare('SELECT delivery_photo FROM offer_gift_status WHERE retailer_key = ?').bind(key).first();
    return json({ photo: (row && row.delivery_photo) || '' });
  }

  // ----- Incentive payouts (admin) -----
  if (path === '/api/payout/save' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    const p = b.payout || {};
    await db.prepare('INSERT INTO incentive_payouts (payout_id, payout_date, recipient, amount, paid_by, note) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(p.id, p.date, p.recipient, Number(p.amount) || 0, actor, p.note || '').run();
    await audit(actor, 'INCENTIVE_PAYOUT', p.recipient, `৳${p.amount}`);
    return json({ success: true });
  }

  // ----- Lottery winners (admin; SR may only mark delivery for their own winner) -----
  if (path === '/api/lottery/winner' && isPost) {
    const b = await request.json();
    const w = b.winner || {};
    if (![w.deliveryPhoto, w.retailerPhoto, w.giftPhoto].every(photoOk)) return json({ error: 'Photo must be an https link or an uploaded picture' }, 400);
    const d = String(w.date || '').slice(0, 10);
    const id = w.tier ? `${d}-${w.lookupKey}` : d;

    if (!user.isAdmin) {
      const existing = await db.prepare('SELECT * FROM lottery_winners WHERE id = ?').bind(id).first();
      if (!existing || (await srCanon(db)).canon(existing.dsr) !== (await srCanon(db)).canon(user.dsr)) return json({ error: 'You can only update delivery for your own winners.' }, 403);
      await db.prepare("UPDATE lottery_winners SET status = 'Delivered', delivery_photo = ?, updated_by = ? WHERE id = ?")
        .bind(w.deliveryPhoto || existing.delivery_photo || '', actor, id).run();
      await audit(actor, 'LOTTERY_DELIVERED', `${d} - ${existing.retailer_name}`, existing.prize);
      return json({ success: true });
    }

    const prizeWithTier = (w.tier && !String(w.prize || '').startsWith('[')) ? `[${w.tier}] ${w.prize}` : (w.prize || 'লটারি গিফট');
    await db.prepare(`
      INSERT INTO lottery_winners (id, draw_date, month_str, tier_label, lookup_key, dsr, retailer_name, market, qualified_qty, prize, retailer_photo, gift_photo, delivery_photo, status, updated_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        lookup_key = excluded.lookup_key, dsr = excluded.dsr, retailer_name = excluded.retailer_name,
        market = excluded.market, qualified_qty = excluded.qualified_qty, prize = excluded.prize,
        retailer_photo = excluded.retailer_photo, gift_photo = excluded.gift_photo,
        delivery_photo = excluded.delivery_photo, status = excluded.status, updated_by = excluded.updated_by
    `).bind(id, d, d.slice(0, 7), w.tier || '', w.lookupKey, w.dsr, w.retailerName, w.market || '', Number(w.qualifiedQty) || 0,
            prizeWithTier, w.retailerPhoto || '', w.giftPhoto || '', w.deliveryPhoto || '', w.status || 'Selected', actor).run();
    await audit(actor, 'LOTTERY_SAVE', `${d} - ${w.retailerName}`, prizeWithTier);
    return json({ success: true });
  }

  if (path === '/api/lottery/gifts/pool' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    if (!(b.giftItems || []).every(g => photoOk(g.photo))) return json({ error: 'Photo must be an https link or an uploaded picture' }, 400);
    const nowStr = nowTs();
    await db.prepare("DELETE FROM lottery_gifts WHERE id NOT LIKE 'DEC31-%'").run();
    const batch = (b.giftItems || []).map(g => db.prepare("INSERT INTO lottery_gifts (id, slab_key, name, qty, photo_url, updated_by, updated_at) VALUES (?, '', ?, ?, ?, ?, ?)")
      .bind(g.id || ('GIFT-' + Date.now()), g.name, Number(g.qty) || 0, g.photo || '', actor, nowStr));
    if (batch.length) await db.batch(batch);
    return json({ success: true });
  }

  if (path === '/api/lottery/gifts/dec31' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    if (!Object.values(b.dec31Gifts || {}).every(g => photoOk((g || {}).photo))) return json({ error: 'Photo must be an https link or an uploaded picture' }, 400);
    const nowStr = nowTs();
    const batch = ['180', '90', '45', '25'].map(s => {
      const item = (b.dec31Gifts && b.dec31Gifts[s]) || {};
      return db.prepare(`
        INSERT INTO lottery_gifts (id, slab_key, name, qty, photo_url, updated_by, updated_at)
        VALUES (?, ?, ?, 1, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET name = excluded.name, photo_url = excluded.photo_url, updated_by = excluded.updated_by, updated_at = excluded.updated_at
      `).bind('DEC31-' + s, s, item.name || (s + ' Pcs Exclusive Gift'), item.photo || '', actor, nowStr);
    });
    await db.batch(batch);
    return json({ success: true });
  }
  return null;
}
