// Logged-in user: logout, me, page data; admin: users and PINs, adding / closing SRs, settings
import { normSr, srCanon, keySr } from '../sr-names.js';
import { hashPin, sha256Hex, isWeakPin } from '../security.js';
import { buildState } from '../state.js';
import { MIN_NEW_PIN } from '../config.js';

export async function handleAccountRoutes({ request, path, isPost, db, json, audit, nowTs, user, actor, adminOnly }) {
  if (path === '/api/auth/logout' && isPost) {
    const m = (request.headers.get('Authorization') || '').match(/^Bearer\s+(\S+)$/i);
    if (m) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(m[1])).run();
    return json({ success: true });
  }

  if (path === '/api/auth/me' && request.method === 'GET') {
    return json({ user: { id: user.id, role: user.role, dsr: user.dsr, label: user.label } });
  }

  if (path === '/api/portal/state' && request.method === 'GET') {
    return json(await buildState(db, user));
  }

  // ----- Users & PINs (admin) -----
  if (path === '/api/users' && request.method === 'GET') {
    const deny = adminOnly(); if (deny) return deny;
    const r = await db.prepare('SELECT user_id, role, dsr, label, locked_until, pin_status FROM users WHERE active = 1 ORDER BY role, user_id').all();
    const { canon, alias } = await srCanon(db);
    const sn = await db.prepare("SELECT dsr, lookup_key FROM retailers").all();
    const cnt = {}; (sn.results || []).forEach(x => { const raw = String(x.dsr || '').trim() || keySr(x.lookup_key) || '(খালি)'; cnt[raw] = (cnt[raw] || 0) + 1; });
    const shopSrNames = Object.entries(cnt).map(([raw, count]) => ({ raw, count, mapped: raw === '(খালি)' ? '' : canon(raw), manual: alias[normSr(raw)] || '' }));
    return json({ shopSrNames, users: (r.results || []).map(u => ({ id: u.user_id, role: u.role, dsr: u.dsr, label: u.label, pinStatus: u.pin_status || '', locked: !!(u.locked_until && u.locked_until > new Date().toISOString()) })) });
  }

  if (path === '/api/users/pin' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    const uid = String(b.userId || '').trim().toUpperCase();
    const newPin = String(b.newPin || '').trim();
    if (!new RegExp(`^\\d{${MIN_NEW_PIN},8}$`).test(newPin)) return json({ error: `PIN must be ${MIN_NEW_PIN} to 8 digits.` }, 400);
    if (isWeakPin(newPin)) return json({ error: 'WEAK_PIN' }, 400);
    const target = await db.prepare('SELECT user_id FROM users WHERE user_id = ?').bind(uid).first();
    if (!target) return json({ error: 'User not found' }, 404);
    await db.batch([
      db.prepare("UPDATE users SET pin_hash = ?, failed_count = 0, locked_until = '', pin_status = 'custom' WHERE user_id = ?").bind(await hashPin(newPin), uid),
      // Sign that user out everywhere (keeps the admin's own current session if they changed their own PIN)
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(uid, await sha256Hex((request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')))
    ]);
    await audit(actor, 'PIN_CHANGE', uid, 'PIN changed');
    return json({ success: true });
  }

  // ----- Change an SR's login User ID (admin). The SR name, shops, sales and PIN stay the same. -----
  if (path === '/api/users/rename' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json().catch(() => ({}));
    const uid = String(b.userId || '').trim().toUpperCase();
    const nid = String(b.newId || '').trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9_.-]{2,23}$/.test(nid)) return json({ error: 'BAD_ID' }, 400);
    if (nid === uid) return json({ error: 'SAME_ID' }, 400);
    const u = await db.prepare("SELECT user_id, role FROM users WHERE user_id = ? AND active = 1").bind(uid).first();
    if (!u) return json({ error: 'User not found' }, 404);
    if (u.role === 'ADMIN') return json({ error: 'ADMIN_ID' }, 400);
    // Any row with that ID, even a closed SR's, blocks it: one ID must never point at two people
    const taken = await db.prepare('SELECT user_id FROM users WHERE UPPER(user_id) = ?').bind(nid).first();
    if (taken) return json({ error: 'ID_TAKEN' }, 400);
    await db.batch([
      db.prepare('UPDATE users SET user_id = ? WHERE user_id = ?').bind(nid, uid),
      // The SR is signed out and logs in again with the new ID
      db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(uid),
      // Entries this SR typed keep pointing at them, so "SR-entered cash" still counts right
      db.prepare('UPDATE daily_sales SET entered_by = ? WHERE entered_by = ?').bind(nid, uid)
    ]);
    await audit(actor, 'USER_ID_CHANGE', nid, `${uid} → ${nid}`);
    return json({ success: true, userId: nid });
  }

  // ----- SRs (admin): add a new SR login, or close one that has no shops -----
  if (path === '/api/sr/add' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json().catch(() => ({}));
    const name = normSr(b.name).replace(/\s+/g, ' ');
    const pin = String(b.pin || '').trim();
    if (!/^[A-Z][A-Z0-9 .]{1,19}$/.test(name)) return json({ error: 'SR_NAME' }, 400);
    if (!new RegExp(`^\\d{${MIN_NEW_PIN},8}$`).test(pin)) return json({ error: `PIN must be ${MIN_NEW_PIN} to 8 digits.` }, 400);
    if (isWeakPin(pin)) return json({ error: 'WEAK_PIN' }, 400);
    const uid = 'SR-' + name.replace(/[ .]+/g, '-');
    const { names } = await srCanon(db);
    const old = await db.prepare('SELECT user_id, active FROM users WHERE user_id = ?').bind(uid).first();
    if (names.includes(name) || (old && old.active)) return json({ error: 'SR_EXISTS' }, 400);
    const phone = String(b.phone || '').trim().slice(0, 20);
    const label = `${name} (SR)` + (phone ? ` ${phone}` : '');
    if (old) {
      await db.prepare("UPDATE users SET role = 'SR', dsr = ?, label = ?, pin_hash = ?, failed_count = 0, locked_until = '', active = 1, pin_status = 'temp' WHERE user_id = ?")
        .bind(name, label, await hashPin(pin), uid).run();
    } else {
      await db.prepare("INSERT INTO users (user_id, role, dsr, label, pin_hash, pin_status) VALUES (?, 'SR', ?, ?, ?, 'temp')")
        .bind(uid, name, label, await hashPin(pin)).run();
    }
    await audit(actor, 'SR_ADD', uid, label);
    return json({ success: true, userId: uid, name });
  }
  if (path === '/api/sr/remove' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json().catch(() => ({}));
    const uid = String(b.userId || '').trim().toUpperCase();
    const u = await db.prepare("SELECT * FROM users WHERE user_id = ? AND role != 'ADMIN' AND active = 1").bind(uid).first();
    if (!u) return json({ error: 'User not found' }, 404);
    const { canon } = await srCanon(db);
    const sr = normSr(u.dsr);
    const shops = (await db.prepare('SELECT dsr, lookup_key FROM retailers').all()).results || [];
    const n = shops.filter(r => canon(r.dsr || keySr(r.lookup_key)) === sr).length;
    if (n) return json({ error: 'SR_HAS_SHOPS', count: n }, 400);
    await db.batch([
      db.prepare('UPDATE users SET active = 0 WHERE user_id = ?').bind(uid),
      db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(uid)
    ]);
    await audit(actor, 'SR_REMOVE', uid, u.label || '');
    return json({ success: true });
  }

  // ----- Settings (admin) -----
  if (path === '/api/settings/save' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json();
    if (!['oil_stock_total', 'offer_slab_photos', 'cash_handovers', 'fp_targets', 'campaign', 'sr_alias', 'pl_settings'].includes(b.key)) return json({ error: 'Unknown setting' }, 400);
    await db.prepare(`
      INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at
    `).bind(b.key, JSON.stringify(b.value ?? null), actor, new Date().toISOString()).run();
    await audit(actor, 'SETTING_' + b.key.toUpperCase(), b.key, b.key === 'offer_slab_photos' ? 'Photos updated' : JSON.stringify(b.value).slice(0, 200));
    return json({ success: true });
  }
  return null;
}
