// Sales entries: bulk sync, save, edit, delete (admin)
import { payMethodOf, offerTypeOf, discountOf } from '../config.js';

export async function handleSalesRoutes({ request, path, isPost, db, json, audit, nowTs, user, actor, adminOnly }) {
  // ----- Bulk sync (admin) -----
  if (path === '/api/portal/sync-all' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    if (Array.isArray(b.retailers) && b.retailers.length) {
      const stmt = db.prepare(`
        INSERT INTO retailers (lookup_key, retailer_id, dsr, name, market, owner, bkash, target, approved_sold, sale_amount, cash_paid, due_amount, photo_url)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?)
        ON CONFLICT(lookup_key) DO UPDATE SET
          retailer_id = excluded.retailer_id, dsr = excluded.dsr, name = excluded.name, market = excluded.market,
          owner = excluded.owner, bkash = excluded.bkash, target = excluded.target,
          photo_url = CASE WHEN excluded.photo_url != '' THEN excluded.photo_url ELSE retailers.photo_url END
      `);
      const batch = b.retailers.map(r => stmt.bind(
        r.lookupKey || `${r.name} [${r.dsr} - ${r.id || 'NO-ID'}]`, r.id || '', String(r.dsr || '').trim(), r.name || '',
        r.market || '', r.owner || '', r.bkash || '', Number(r.target) || 0, r.photoUrl || ''
      ));
      for (let i = 0; i < batch.length; i += 50) await db.batch(batch.slice(i, i + 50));
    }
    if (Array.isArray(b.entries) && b.entries.length) {
      const eStmt = db.prepare(`
        INSERT INTO daily_sales (entry_id, sale_date, retailer_key, retailer_id, dsr, retailer_name, market, sale_pcs, sale_amount, cash_paid, invoice_no, status, entered_by, approved_by, note, pay_method, offer_type, discount)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(entry_id) DO UPDATE SET status = excluded.status, approved_by = excluded.approved_by
      `);
      const eBatch = b.entries.map(e => eStmt.bind(
        e.id, e.date, e.lookupKey, e.retailerId || '', e.dsr || '', e.retailerName || '', e.market || '',
        Number(e.qty) || 0, Number(e.saleAmount) || 0, Number(e.cashPaid) || 0, e.invoiceNo || '',
        e.status === 'Rejected' ? 'Rejected' : 'Approved', e.enteredBy || actor, e.approvedBy || actor, e.note || '', payMethodOf(e.payMethod),
        offerTypeOf(e.offerType), discountOf(e.discount)
      ));
      for (let i = 0; i < eBatch.length; i += 50) await db.batch(eBatch.slice(i, i + 50));
    }
    await audit(actor, 'PORTAL_SYNC', 'D1', `Retailers: ${(b.retailers || []).length}, Entries: ${(b.entries || []).length}`);
    return json({ success: true });
  }

  // ----- Sales entries (admin) -----
  if (path === '/api/entry/save' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const p = await request.json();
    await db.prepare(`
      INSERT INTO daily_sales (entry_id, sale_date, retailer_key, retailer_id, dsr, retailer_name, market, sale_pcs, sale_amount, cash_paid, invoice_no, status, entered_by, approved_by, note, pay_method, offer_type, discount)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(p.id, p.date, p.lookupKey, p.retailerId || '', p.dsr, p.retailerName, p.market || '', Number(p.qty) || 0,
            Number(p.saleAmount) || 0, Number(p.cashPaid) || 0, p.invoiceNo || '', 'Approved', actor, actor, p.note || '', payMethodOf(p.payMethod),
            offerTypeOf(p.offerType), discountOf(p.discount)).run();
    await audit(actor, 'SALE_ENTRY', `${p.invoiceNo} - ${p.retailerName}`, `${p.qty} Pcs, ৳${p.saleAmount}${offerTypeOf(p.offerType) === 'DISC' ? ' | Cash discount' : ''}${discountOf(p.discount) ? `, Discount ৳${discountOf(p.discount)}` : ''}`);
    return json({ success: true });
  }

  if (path === '/api/entry/status' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    await db.prepare('UPDATE daily_sales SET status = ?, approved_by = ? WHERE entry_id = ?').bind(b.status, actor, b.entryId).run();
    await audit(actor, 'ENTRY_' + String(b.status || '').toUpperCase(), b.entryId, `Status: ${b.status}`);
    return json({ success: true });
  }

  if ((path === '/api/entry/update' || path === '/api/entry/delete') && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    const old = await db.prepare('SELECT * FROM daily_sales WHERE entry_id = ?').bind(b.entryId).first();
    if (!old) return json({ error: 'Entry not found' }, 404);
    const oldInfo = `${old.sale_date} | ${old.invoice_no} | ${old.sale_pcs} Pcs | Sale ${old.sale_amount} | Paid ${old.cash_paid} | Disc ${Number(old.discount) || 0} | ${offerTypeOf(old.offer_type)} | ${old.status}`;
    if (path === '/api/entry/delete') {
      await db.prepare('DELETE FROM daily_sales WHERE entry_id = ?').bind(b.entryId).run();
      await audit(actor, 'ENTRY_DELETE', `${b.entryId} - ${old.retailer_name}`, `Deleted: ${oldInfo}`);
      return json({ success: true });
    }
    const status = b.status === 'Rejected' ? 'Rejected' : 'Approved';
    // An entry made for the wrong shop can be moved to the right one; the shop details come from the retailers table
    let shop = { retailer_key: old.retailer_key, retailer_id: old.retailer_id, dsr: old.dsr, retailer_name: old.retailer_name, market: old.market };
    if (b.lookupKey && b.lookupKey !== old.retailer_key) {
      const r = await db.prepare('SELECT * FROM retailers WHERE lookup_key = ?').bind(b.lookupKey).first();
      if (!r) return json({ error: 'Retailer not found' }, 404);
      shop = { retailer_key: r.lookup_key, retailer_id: r.retailer_id || '', dsr: r.dsr, retailer_name: r.name, market: r.market || '' };
    }
    await db.prepare(`
      UPDATE daily_sales SET sale_date = ?, invoice_no = ?, sale_pcs = ?, sale_amount = ?, cash_paid = ?, status = ?, note = ?, approved_by = ?,
        retailer_key = ?, retailer_id = ?, dsr = ?, retailer_name = ?, market = ?, pay_method = ?, offer_type = ?, discount = ?
      WHERE entry_id = ?
    `).bind(b.date || old.sale_date, b.invoiceNo ?? old.invoice_no, Number(b.qty) || 0, Number(b.saleAmount) || 0,
            Number(b.cashPaid) || 0, status, b.note ?? old.note, actor,
            shop.retailer_key, shop.retailer_id, shop.dsr, shop.retailer_name, shop.market,
            payMethodOf(b.payMethod || old.pay_method), offerTypeOf(b.offerType ?? old.offer_type), discountOf(b.discount ?? old.discount), b.entryId).run();
    const moved = shop.retailer_key !== old.retailer_key ? ` | Shop: ${old.retailer_name} -> ${shop.retailer_name}` : '';
    await audit(actor, 'ENTRY_EDIT', `${b.entryId} - ${shop.retailer_name}`,
      `Before: ${oldInfo} -> After: ${b.date} | ${b.invoiceNo} | ${Number(b.qty) || 0} Pcs | Sale ${Number(b.saleAmount) || 0} | Paid ${Number(b.cashPaid) || 0} | Disc ${discountOf(b.discount ?? old.discount)} | ${offerTypeOf(b.offerType ?? old.offer_type)} | ${status}${moved}`);
    return json({ success: true });
  }
  return null;
}
