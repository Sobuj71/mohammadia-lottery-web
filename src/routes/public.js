// Open to everyone: login names, login / PIN change, the public lottery page
import { SESSION_DAYS, MAX_FAILED_LOGINS, LOCK_MINUTES, lotteryPaused, loadCampaign } from '../config.js';
import { normSr } from '../sr-names.js';
import { toHex, hashPin, verifyPin, sha256Hex, isWeakPin } from '../security.js';
import { splitGifts, mapWinner } from '../state.js';

export async function handlePublicRoutes({ request, path, isPost, db, json, audit, nowTs, user, actor, adminOnly }) {
  // ===== Public: names for the login screen (no PINs) =====
  if (path === '/api/auth/users' && request.method === 'GET') {
    const r = await db.prepare('SELECT user_id, label FROM users WHERE active = 1 ORDER BY role, user_id').all();
    return json({ users: (r.results || []).map(u => ({ id: u.user_id, label: u.label })) });
  }

  // ===== Public: login =====
  if ((path === '/api/auth/login' || path === '/api/auth/change-pin') && isPost) {
    const b = await request.json().catch(() => ({}));
    const uid = String(b.userId || '').trim().toUpperCase();
    const pin = String(b.pin || '').trim();
    const u = await db.prepare('SELECT * FROM users WHERE user_id = ? AND active = 1').bind(uid).first();
    const nowIso = new Date().toISOString();
    if (u && u.locked_until && u.locked_until > nowIso) {
      const mins = Math.ceil((new Date(u.locked_until) - new Date()) / 60000);
      return json({ error: `Too many wrong PINs. Try again in ${mins} minute(s).` }, 429);
    }
    if (!u || !pin || !(await verifyPin(pin, u.pin_hash))) {
      if (u) {
        const failed = (Number(u.failed_count) || 0) + 1;
        const lock = failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() : '';
        await db.prepare('UPDATE users SET failed_count = ?, locked_until = ? WHERE user_id = ?').bind(lock ? 0 : failed, lock, uid).run();
        if (lock) await audit(uid, 'LOGIN_LOCKED', uid, `${MAX_FAILED_LOGINS} wrong PINs`);
      }
      return json({ error: 'Wrong User ID or PIN' }, 401);
    }
    const stmts = [];
    if (path === '/api/auth/change-pin') {
      // The user proves the current PIN and picks their own new one; only then is a session made
      const newPin = String(b.newPin || '').trim();
      if (!/^\d{4,8}$/.test(newPin)) return json({ error: 'PIN must be 4 to 8 digits.' }, 400);
      if (newPin === pin || isWeakPin(newPin)) return json({ error: 'WEAK_PIN' }, 400);
      stmts.push(db.prepare("UPDATE users SET pin_hash = ?, pin_status = 'custom' WHERE user_id = ?").bind(await hashPin(newPin), uid));
      stmts.push(db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(uid));
      await audit(uid, 'PIN_CHANGE', uid, 'PIN changed by user');
    } else if (isWeakPin(pin) || u.pin_status === 'temp') {
      // A weak PIN, or the starting PIN an admin gave a new SR: the user must choose their own first
      await db.prepare("UPDATE users SET failed_count = 0, locked_until = '', pin_status = ? WHERE user_id = ?").bind(u.pin_status === 'temp' ? 'temp' : 'default', uid).run();
      return json({ mustChangePin: true, user: { id: u.user_id, label: u.label } });
    } else if (u.pin_status !== 'custom') {
      stmts.push(db.prepare("UPDATE users SET pin_status = 'custom' WHERE user_id = ?").bind(uid));
    }
    const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
    const token = toHex(tokenBytes);
    const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
    await db.batch([
      ...stmts,
      db.prepare("UPDATE users SET failed_count = 0, locked_until = '' WHERE user_id = ?").bind(uid),
      db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').bind(await sha256Hex(token), uid, nowIso, expires),
      db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(nowIso)
    ]);
    await audit(uid, 'LOGIN', uid, '');
    return json({ token, user: { id: u.user_id, role: u.role, dsr: normSr(u.dsr), label: u.label } });
  }

  // ===== Public: retailer lottery page (winners + gift names only) =====
  if (path === '/api/public/lottery' && request.method === 'GET') {
    const camp = await loadCampaign(db);
    const [winR, giftR, eligR] = await Promise.all([
      db.prepare('SELECT * FROM lottery_winners ORDER BY draw_date ASC').all(),
      db.prepare("SELECT * FROM lottery_gifts WHERE id LIKE 'DEC31-%'").all(),
      db.prepare("SELECT COUNT(*) AS n FROM (SELECT retailer_key FROM daily_sales WHERE status = 'Approved' AND COALESCE(offer_type, 'OIL') != 'DISC' AND sale_date BETWEEN ? AND ? GROUP BY retailer_key HAVING SUM(sale_pcs) >= ?)").bind(camp.start, camp.end, Number(camp.lotteryMinPcs) || 5).first()
    ]);
    const winners = (winR.results || []).map(mapWinner).map(w => ({
      date: w.date, tier: w.tier, dsr: w.dsr, retailerName: w.retailerName, market: w.market,
      qualifiedQty: w.qualifiedQty, prize: w.prize, retailerPhoto: w.retailerPhoto, giftPhoto: w.giftPhoto,
      deliveryPhoto: w.deliveryPhoto, status: w.status
    }));
    return json({ winners, dec31Gifts: splitGifts(giftR.results).dec31Gifts, eligibleCount: (eligR && eligR.n) || 0,
      campaign: { name: camp.name, active: camp.active, start: camp.start, end: camp.end, lottery: camp.lottery, lotteryMinPcs: camp.lotteryMinPcs, megaDraw: camp.megaDraw,
        paused: lotteryPaused(camp, new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })), resume: camp.lotteryResume || '', pauseNote: camp.lotteryPauseNote || '' } });
  }
  return null;
}
