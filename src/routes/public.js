// Open to everyone: login / PIN change, the public lottery page
import { SESSION_DAYS, MAX_FAILED_LOGINS, LOCK_MINUTES, MAX_FAILED_PER_IP, MIN_NEW_PIN, lotteryPaused, loadCampaign } from '../config.js';
import { normSr } from '../sr-names.js';
import { toHex, hashPin, verifyPin, sha256Hex, isWeakPin, pbkdf2, enc } from '../security.js';
import { splitGifts, mapWinner } from '../state.js';

export async function handlePublicRoutes({ request, path, isPost, db, json, audit, nowTs, user, actor, adminOnly }) {
  // (The login screen no longer lists accounts, so User IDs are not handed out to anyone who asks.)

  // ===== Public: login =====
  if ((path === '/api/auth/login' || path === '/api/auth/change-pin') && isPost) {
    const b = await request.json().catch(() => ({}));
    const uid = String(b.userId || '').trim().toUpperCase();
    const pin = String(b.pin || '').trim();
    const u = await db.prepare('SELECT * FROM users WHERE user_id = ? AND active = 1').bind(uid).first();
    const nowIso = new Date().toISOString();
    const lockMsg = (until) => json({ error: `Too many wrong PINs. Try again in ${Math.max(1, Math.ceil((new Date(until) - new Date()) / 60000))} minute(s).` }, 429);
    // Wrong-PIN counters: one per IP address (all IDs together) and one per ID that does not exist.
    // An ID that does not exist is answered exactly like a real one (same message, same lock, same time taken), so IDs cannot be found out by guessing.
    const ipKey = 'ip:' + (request.headers.get('CF-Connecting-IP') || 'local'), idKey = 'id:' + uid;
    const ipRow = await db.prepare('SELECT * FROM login_attempts WHERE key = ?').bind(ipKey).first();
    if (ipRow && ipRow.locked_until > nowIso) return lockMsg(ipRow.locked_until);
    const bump = async (key, max, row) => {
      const fresh = !row || !row.window_start || (Date.now() - new Date(row.window_start).getTime()) > LOCK_MINUTES * 60000;
      const count = (fresh ? 0 : row.count) + 1, lock = count >= max ? new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() : '';
      await db.prepare(`INSERT INTO login_attempts (key, count, window_start, locked_until) VALUES (?, ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET count = excluded.count, window_start = excluded.window_start, locked_until = excluded.locked_until`)
        .bind(key, lock ? 0 : count, fresh ? nowIso : row.window_start, lock).run();
      return lock;
    };
    if (!u) {
      const idRow = await db.prepare('SELECT * FROM login_attempts WHERE key = ?').bind(idKey).first();
      if (idRow && idRow.locked_until > nowIso) return lockMsg(idRow.locked_until);
      await pbkdf2(pin || '0', enc.encode('0123456789abcdef'), 100000);   // same work as a real check
      await bump(idKey, MAX_FAILED_LOGINS, idRow); await bump(ipKey, MAX_FAILED_PER_IP, ipRow);
      return json({ error: 'Wrong User ID or PIN' }, 401);
    }
    if (u.locked_until && u.locked_until > nowIso) return lockMsg(u.locked_until);
    if (!pin || !(await verifyPin(pin, u.pin_hash))) {
      const failed = (Number(u.failed_count) || 0) + 1;
      const lock = failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() : '';
      await db.prepare('UPDATE users SET failed_count = ?, locked_until = ? WHERE user_id = ?').bind(lock ? 0 : failed, lock, uid).run();
      if (lock) await audit(uid, 'LOGIN_LOCKED', uid, `${MAX_FAILED_LOGINS} wrong PINs`);
      await bump(ipKey, MAX_FAILED_PER_IP, ipRow);
      return json({ error: 'Wrong User ID or PIN' }, 401);
    }
    if (isWeakPin(pin)) {
      // A first or simple PIN is no proof of identity, so it opens nothing here, not even "set a new PIN":
      // otherwise anybody who knows it could take the account over. An admin gives this user a new PIN (🔑 PINs).
      await db.prepare("UPDATE users SET pin_status = 'default' WHERE user_id = ?").bind(uid).run();
      await bump(ipKey, MAX_FAILED_PER_IP, ipRow);
      await audit(uid, 'WEAK_PIN_BLOCKED', uid, 'Login with a first/simple PIN refused');
      return json({ error: 'এই পুরনো বা সহজ PIN দিয়ে আর লগইন হবে না। অ্যাডমিনের কাছ থেকে নতুন PIN নিন।', code: 'PIN_RESET_NEEDED' }, 403);
    }
    const stmts = [];
    if (path === '/api/auth/change-pin') {
      // The user proves the current PIN and picks their own new one; only then is a session made
      const newPin = String(b.newPin || '').trim();
      if (!new RegExp(`^\\d{${MIN_NEW_PIN},8}$`).test(newPin)) return json({ error: `PIN must be ${MIN_NEW_PIN} to 8 digits.` }, 400);
      if (newPin === pin || isWeakPin(newPin)) return json({ error: 'WEAK_PIN' }, 400);
      stmts.push(db.prepare("UPDATE users SET pin_hash = ?, pin_status = 'custom' WHERE user_id = ?").bind(await hashPin(newPin), uid));
      stmts.push(db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(uid));
      await audit(uid, 'PIN_CHANGE', uid, 'PIN changed by user');
    } else if (u.pin_status === 'temp') {
      // The starting PIN an admin gave: the user must choose their own first
      await db.prepare("UPDATE users SET failed_count = 0, locked_until = '' WHERE user_id = ?").bind(uid).run();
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
