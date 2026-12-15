// SR cash handovers and the full backup download (admin)
import { mapHandover } from '../state.js';

export async function handleCashRoutes({ request, path, isPost, db, json, audit, nowTs, user, actor, adminOnly }) {
  // ----- SR cash handovers (admin) -----
  if (path === '/api/handover/save' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    const amount = Number(b.amount) || 0;
    const sr = String(b.sr || '').trim().toUpperCase();
    if (!sr || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) return json({ error: 'SR, date and an amount above 0 are needed.' }, 400);
    const old = b.id ? await db.prepare('SELECT * FROM cash_handovers WHERE id = ?').bind(b.id).first() : null;
    if (b.id && !old) return json({ error: 'Handover not found' }, 404);
    const id = old ? old.id : 'HO-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    if (old) {
      await db.prepare('UPDATE cash_handovers SET sr = ?, handover_date = ?, amount = ?, note = ?, received_by = ? WHERE id = ?')
        .bind(sr, b.date, amount, b.note || '', actor, id).run();
      await audit(actor, 'HANDOVER_EDIT', `${id} - ${sr}`, `Before: ${old.handover_date} ${old.sr} ৳${old.amount} -> After: ${b.date} ${sr} ৳${amount}`);
    } else {
      await db.prepare('INSERT INTO cash_handovers (id, sr, handover_date, amount, received_by, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(id, sr, b.date, amount, actor, b.note || '', new Date().toISOString()).run();
      await audit(actor, 'HANDOVER_RECEIVE', `${id} - ${sr}`, `${b.date} ৳${amount}${b.note ? ' | ' + b.note : ''}`);
    }
    const row = await db.prepare('SELECT * FROM cash_handovers WHERE id = ?').bind(id).first();
    return json({ success: true, handover: mapHandover(row) });
  }

  if (path === '/api/handover/delete' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    const old = await db.prepare('SELECT * FROM cash_handovers WHERE id = ?').bind(b.id).first();
    if (!old) return json({ error: 'Handover not found' }, 404);
    await db.prepare('DELETE FROM cash_handovers WHERE id = ?').bind(b.id).run();
    await audit(actor, 'HANDOVER_DELETE', `${old.id} - ${old.sr}`, `Deleted: ${old.handover_date} ৳${old.amount}`);
    return json({ success: true });
  }

  // ----- Full backup download (admin): every table, users without their PIN hashes -----
  if (path === '/api/admin/backup' && request.method === 'GET') {
    const deny = adminOnly(); if (deny) return deny;
    const tables = ['retailers', 'daily_sales', 'cash_handovers', 'offer_gift_status', 'incentive_payouts',
                    'lottery_gifts', 'lottery_winners', 'settings', 'srs', 'audit_log', 'recycle_bin'];
    const data = {};
    for (const t of tables) {
      try { data[t] = (await db.prepare(`SELECT * FROM ${t}`).all()).results || []; } catch (_) { data[t] = []; }
    }
    data.users = ((await db.prepare('SELECT user_id, role, dsr, label, active FROM users').all()).results) || [];
    const counts = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));
    await audit(actor, 'BACKUP_DOWNLOAD', 'D1', JSON.stringify(counts).slice(0, 200));
    return json({ app: 'mohammadia-lottery', exportedAt: new Date().toISOString(), exportedBy: actor, counts, data });
  }
  return null;
}
