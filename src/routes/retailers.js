// Retailers: add / edit, delete to the recycle bin, move to another SR; lottery winner delete; recycle bin
import { srCanon, shopRows, keySr } from '../sr-names.js';

export async function handleRetailersRoutes({ request, path, isPost, db, json, audit, nowTs, user, actor, adminOnly }) {
  // ----- Retailers (admin) -----
  if (path === '/api/retailer/upsert' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    const item = b.item || {};
    const key = item.lookupKey || `${item.name} [${item.dsr} - ${item.id || 'NO-ID'}]`;
    // Changing a shop's SR here would leave its old sales with the old SR; that goes through /api/retailer/transfer
    const cur = await db.prepare('SELECT dsr FROM retailers WHERE lookup_key = ?').bind(key).first();
    if (cur) { const { canon } = await srCanon(db); if (canon(cur.dsr) !== canon(item.dsr)) item.dsr = cur.dsr; }
    await db.prepare(`
      INSERT INTO retailers (lookup_key, retailer_id, dsr, name, market, owner, bkash, target, photo_url)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(lookup_key) DO UPDATE SET
        retailer_id = excluded.retailer_id, dsr = excluded.dsr, name = excluded.name,
        market = excluded.market, owner = excluded.owner, bkash = excluded.bkash,
        target = excluded.target, photo_url = CASE WHEN excluded.photo_url != '' THEN excluded.photo_url ELSE retailers.photo_url END
    `).bind(key, item.id || '', item.dsr || '', item.name || '', item.market || '', item.owner || '', item.bkash || '', Number(item.target) || 0, item.photoUrl || '').run();
    await audit(actor, 'UPSERT_RETAILER', key, `Target: ${Number(item.target) || 0}`);
    return json({ success: true });
  }

  // ----- Delete a retailer (admin): the shop and all its rows go to the recycle bin in one step -----
  if (path === '/api/retailer/delete' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    const key = String(b.lookupKey || '');
    const r = await db.prepare('SELECT * FROM retailers WHERE lookup_key = ?').bind(key).first();
    if (!r) return json({ error: 'Retailer not found' }, 404);
    const rows = await shopRows(db, key);
    const binId = 'BIN-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    const nowIso = new Date().toISOString();
    const title = `${r.name} (${r.dsr}) • ${rows.sales.length} এন্ট্রি`;
    await db.batch([
      db.prepare('INSERT INTO recycle_bin (id, kind, title, payload, deleted_by, deleted_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(binId, 'retailer', title, JSON.stringify({ retailer: r, ...rows }), actor, nowIso),
      db.prepare('DELETE FROM daily_sales WHERE retailer_key = ?').bind(key),
      db.prepare('DELETE FROM lottery_winners WHERE lookup_key = ?').bind(key),
      ...rows.gifts.map(g => db.prepare('DELETE FROM offer_gift_status WHERE retailer_key = ?').bind(g.retailer_key)),
      db.prepare('DELETE FROM retailers WHERE lookup_key = ?').bind(key)
    ]);
    await audit(actor, 'RETAILER_DELETE', key, `To recycle bin: ${rows.sales.length} entries, ${rows.winners.length} lottery, ${rows.gifts.length} gift`);
    return json({ success: true, binId, entries: rows.sales.length });
  }

  // ----- Move a retailer to another SR (admin): the shop, its sales, gifts and lottery rows all move -----
  if (path === '/api/retailer/transfer' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    const key = String(b.lookupKey || '');
    const { canon, names } = await srCanon(db);
    const toSr = canon(b.toSr);
    if (!names.includes(toSr)) return json({ error: 'Unknown SR' }, 400);
    const r = await db.prepare('SELECT * FROM retailers WHERE lookup_key = ?').bind(key).first();
    if (!r) return json({ error: 'Retailer not found' }, 404);
    const fromSr = canon(r.dsr || keySr(key));
    if (fromSr === toSr) return json({ error: 'Already with this SR' }, 400);
    // The key carries the SR's name ("Shop [MILON - RET-1]"), so it is rewritten for the new SR
    const newKey = /\[\s*[^\]\-]+?\s*-/.test(key) ? key.replace(/\[\s*[^\]\-]+?\s*-\s*/, `[${toSr} - `) : key;
    if (newKey !== key && await db.prepare('SELECT 1 FROM retailers WHERE lookup_key = ?').bind(newKey).first())
      return json({ error: 'A retailer with this name and ID already exists under ' + toSr }, 409);
    const rows = await shopRows(db, key);
    const stmts = [];
    if (newKey !== key) {
      stmts.push(db.prepare(`INSERT INTO retailers (lookup_key, retailer_id, dsr, name, market, owner, bkash, target, approved_sold, sale_amount, cash_paid, due_amount, photo_url)
        SELECT ?, retailer_id, ?, name, market, owner, bkash, target, approved_sold, sale_amount, cash_paid, due_amount, photo_url FROM retailers WHERE lookup_key = ?`).bind(newKey, toSr, key));
      stmts.push(db.prepare('DELETE FROM retailers WHERE lookup_key = ?').bind(key));
    } else {
      stmts.push(db.prepare('UPDATE retailers SET dsr = ? WHERE lookup_key = ?').bind(toSr, key));
    }
    stmts.push(db.prepare('UPDATE daily_sales SET retailer_key = ?, dsr = ? WHERE retailer_key = ?').bind(newKey, toSr, key));
    stmts.push(db.prepare('UPDATE lottery_winners SET lookup_key = ?, dsr = ? WHERE lookup_key = ?').bind(newKey, toSr, key));
    rows.gifts.forEach(g => {
      const k = g.retailer_key, nk = k === key ? newKey : k.slice(0, k.indexOf('|') + 1) + newKey;
      stmts.push(db.prepare('UPDATE offer_gift_status SET retailer_key = ? WHERE retailer_key = ?').bind(nk, k));
    });
    await db.batch(stmts);
    await audit(actor, 'RETAILER_TRANSFER', `${r.name}: ${fromSr} -> ${toSr}`, `${rows.sales.length} entries, ${rows.winners.length} lottery, ${rows.gifts.length} gift moved`);
    return json({ success: true, newKey, entries: rows.sales.length });
  }

  // ----- Remove a lottery winner picked by mistake (admin): the row goes to the recycle bin -----
  if (path === '/api/lottery/winner/delete' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    const w = await db.prepare('SELECT * FROM lottery_winners WHERE id = ?').bind(String(b.id || '')).first();
    if (!w) return json({ error: 'Winner not found' }, 404);
    const binId = 'BIN-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    await db.batch([
      db.prepare('INSERT INTO recycle_bin (id, kind, title, payload, deleted_by, deleted_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(binId, 'winner', `লটারি বিজয়ী: ${w.retailer_name} (${w.draw_date})`, JSON.stringify({ winners: [w] }), actor, new Date().toISOString()),
      db.prepare('DELETE FROM lottery_winners WHERE id = ?').bind(w.id)
    ]);
    await audit(actor, 'LOTTERY_WINNER_DELETE', `${w.draw_date} - ${w.retailer_name}`, `${w.tier_label ? '[' + w.tier_label + '] ' : ''}${w.prize} | ${w.status}`);
    return json({ success: true });
  }

  // ----- Recycle bin (admin) -----
  if (path === '/api/recycle/list' && request.method === 'GET') {
    const deny = adminOnly(); if (deny) return deny;
    const r = await db.prepare('SELECT * FROM recycle_bin ORDER BY deleted_at DESC').all();
    return json({ items: (r.results || []).map(x => {
      let p = {}; try { p = JSON.parse(x.payload); } catch (_) {}
      const sales = p.sales || [];
      return { id: x.id, kind: x.kind, title: x.title, deletedBy: x.deleted_by, deletedAt: x.deleted_at,
        name: p.retailer && p.retailer.name, dsr: p.retailer && p.retailer.dsr, market: p.retailer && p.retailer.market,
        entries: sales.length, pcs: sales.reduce((s, e) => s + (Number(e.sale_pcs) || 0), 0),
        sale: sales.reduce((s, e) => s + (Number(e.sale_amount) || 0), 0), paid: sales.reduce((s, e) => s + (Number(e.cash_paid) || 0), 0),
        winners: (p.winners || []).length,
        winner: x.kind === 'winner' && p.winners && p.winners[0] ? { name: p.winners[0].retailer_name, dsr: p.winners[0].dsr, market: p.winners[0].market,
          date: p.winners[0].draw_date, prize: p.winners[0].prize, tier: p.winners[0].tier_label || '', status: p.winners[0].status } : null };
    }) });
  }

  if (path === '/api/recycle/restore' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    const x = await db.prepare('SELECT * FROM recycle_bin WHERE id = ?').bind(b.id).first();
    if (!x) return json({ error: 'Not found in recycle bin' }, 404);
    const p = JSON.parse(x.payload);
    if (x.kind === 'winner') {
      const w = p.winners[0];
      if (await db.prepare('SELECT 1 FROM lottery_winners WHERE id = ?').bind(w.id).first())
        return json({ error: 'WINNER_EXISTS' }, 409);
      const cols = Object.keys(w).filter(c => /^[a-z_]+$/.test(c));
      await db.batch([
        db.prepare(`INSERT INTO lottery_winners (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).bind(...cols.map(c => w[c])),
        db.prepare('DELETE FROM recycle_bin WHERE id = ?').bind(x.id)
      ]);
      await audit(actor, 'LOTTERY_WINNER_RESTORE', `${w.draw_date} - ${w.retailer_name}`, '');
      return json({ success: true, kind: 'winner' });
    }
    if (await db.prepare('SELECT 1 FROM retailers WHERE lookup_key = ?').bind(p.retailer.lookup_key).first())
      return json({ error: 'A retailer with the same name, SR and ID exists now. Delete or rename it first.' }, 409);
    const ins = (table, row) => {
      const cols = Object.keys(row).filter(c => /^[a-z_]+$/.test(c));
      return db.prepare(`INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).bind(...cols.map(c => row[c]));
    };
    await db.batch([
      ins('retailers', p.retailer),
      ...(p.sales || []).map(e => ins('daily_sales', e)),
      ...(p.winners || []).map(w => ins('lottery_winners', w)),
      ...(p.gifts || []).map(g => ins('offer_gift_status', g)),
      db.prepare('DELETE FROM recycle_bin WHERE id = ?').bind(x.id)
    ]);
    await audit(actor, 'RETAILER_RESTORE', p.retailer.lookup_key, `${(p.sales || []).length} entries restored`);
    return json({ success: true });
  }

  if (path === '/api/recycle/purge' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    const x = b.all ? null : await db.prepare('SELECT id, title FROM recycle_bin WHERE id = ?').bind(b.id).first();
    if (!b.all && !x) return json({ error: 'Not found in recycle bin' }, 404);
    if (b.all) await db.prepare('DELETE FROM recycle_bin').run();
    else await db.prepare('DELETE FROM recycle_bin WHERE id = ?').bind(x.id).run();
    await audit(actor, 'RECYCLE_PURGE', b.all ? 'ALL' : x.id, b.all ? 'Recycle bin emptied' : `Deleted for good: ${x.title}`);
    return json({ success: true });
  }
  return null;
}
