// Mohammadia Digital — Cloudflare Worker API
// Security model:
//  * Login is checked here on the server (PINs are stored hashed in D1, never sent to the page).
//  * Every API call except login, the user list for the login screen and the public lottery feed
//    must carry "Authorization: Bearer <token>". Who is acting comes from that token, never from the request body.
//  * SR accounts only ever receive their own retailers, entries, winners and payouts.

const ADMIN_ROLE = 'ADMIN';
const SESSION_DAYS = 30;
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const PBKDF2_ITERATIONS = 100000;

// Used only once, to create the users table on a fresh database. Change these PINs from the portal (🔑 PINs).
const SEED_USERS = [
  { id: 'ADMIN',    role: 'ADMIN', dsr: 'ALL',   label: 'Main Admin',      pin: '1234' },
  { id: 'MAMUN',    role: 'ADMIN', dsr: 'ALL',   label: 'Mamun (Admin)',   pin: '5555' },
  { id: 'CHANDAN',  role: 'ADMIN', dsr: 'ALL',   label: 'Chandan (Admin)', pin: '6666' },
  { id: 'SR-MILON', role: 'SR',    dsr: 'MILON', label: 'MILON (SR)',      pin: '1111' },
  { id: 'SR-HABIB', role: 'SR',    dsr: 'HABIB', label: 'HABIB (SR)',      pin: '2222' },
  { id: 'SR-RANA',  role: 'SR',    dsr: 'RANA',  label: 'RANA (SR)',       pin: '3333' },
  { id: 'SR-RUHUL', role: 'SR',    dsr: 'RUHUL', label: 'RUHUL (SR)',      pin: '4444' }
];

const DEC31_DEFAULTS = () => ({
  '180': { slab: '180', label: '৪র্থ স্ল্যাব (১৮০ পিস)', name: '১৮০ পিস এক্সক্লুসিভ মেগা গিফট', photo: '' },
  '90':  { slab: '90',  label: '৩য় স্ল্যাব (৯০ পিস)',  name: '৯০ পিস এক্সক্লুসিভ গিফট',  photo: '' },
  '45':  { slab: '45',  label: '২য় স্ল্যাব (৪৫ পিস)',  name: '৪৫ পিস এক্সক্লুসিভ গিফট',  photo: '' },
  '25':  { slab: '25',  label: '১ম স্ল্যাব (২৫ পিস)',  name: '২৫ পিস এক্সক্লুসিভ গিফট',  photo: '' }
});

const normSr = (v) => String(v || '').trim().toUpperCase();

// Shops and entries may carry the SR's name written differently ('Md. Milon', 'milon ', blank).
// srCanon turns any of those into the SR's login name (MILON): first the admin's own matches (settings.sr_alias),
// then an exact match, then the SR's name as a whole word inside a longer name.
async function srCanon(db) {
  const [u, a] = await Promise.all([
    db.prepare("SELECT dsr FROM users WHERE role != 'ADMIN' AND active = 1").all(),
    db.prepare("SELECT value FROM settings WHERE key = 'sr_alias'").first().catch(() => null)
  ]);
  const names = [...new Set((u.results || []).map(x => normSr(x.dsr)).filter(Boolean))];
  let alias = {}; try { alias = JSON.parse((a && a.value) || '{}') || {}; } catch (_) {}
  const am = {}; Object.entries(alias).forEach(([k, v]) => { if (v) am[normSr(k)] = normSr(v); });
  const canon = (v) => {
    const n = normSr(v); if (!n) return '';
    if (am[n]) return am[n];
    if (names.includes(n)) return n;
    const words = n.split(/[^A-Z0-9ঀ-৿]+/);
    return names.find(x => words.includes(x)) || n;
  };
  return { canon, names, alias: am };
}
// Every row recorded for one shop: its sales, lottery wins and offer gifts (gift keys may carry a campaign prefix "ID|key")
async function shopRows(db, key) {
  const [s, w, g] = await Promise.all([
    db.prepare('SELECT * FROM daily_sales WHERE retailer_key = ?').bind(key).all(),
    db.prepare('SELECT * FROM lottery_winners WHERE lookup_key = ?').bind(key).all(),
    db.prepare("SELECT * FROM offer_gift_status WHERE retailer_key = ? OR (instr(retailer_key, '|') > 0 AND substr(retailer_key, instr(retailer_key, '|') + 1) = ?)").bind(key, key).all()
  ]);
  return { sales: s.results || [], winners: w.results || [], gifts: g.results || [] };
}
const keySr = (key) => { const m = String(key || '').match(/\[\s*([^\]\-]+?)\s*-/); return m ? m[1] : ''; };

// ---------- crypto helpers ----------
const enc = new TextEncoder();
const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const toHex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

async function pbkdf2(pin, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
}

async function hashPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await pbkdf2(pin, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toB64(salt)}$${toB64(bits)}`;
}

async function verifyPin(pin, stored) {
  const [scheme, iter, saltB64, hashB64] = String(stored || '').split('$');
  if (scheme !== 'pbkdf2') return false;
  const bits = new Uint8Array(await pbkdf2(pin, fromB64(saltB64), Number(iter)));
  const want = fromB64(hashB64);
  if (bits.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < bits.length; i++) diff |= bits[i] ^ want[i];
  return diff === 0;
}

const sha256Hex = async (s) => toHex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

// The first PINs are written in this (public) code, so they are not secret: a PIN equal to any of them,
// all one digit (1111) or a plain run (1234, 4321) is refused, and a login with one must set a new PIN first.
const SEED_PINS = new Set(SEED_USERS.map(u => u.pin));
function isWeakPin(pin) {
  const p = String(pin || '');
  if (SEED_PINS.has(p) || /^(\d)\1+$/.test(p)) return true;
  return '0123456789'.includes(p) || '9876543210'.includes(p);
}

// A sale is under the oil offer unless it was marked cash discount; a discount is never below 0
const offerTypeOf = (v) => (String(v || '').toUpperCase() === 'DISC' ? 'DISC' : 'OIL');
const discountOf = (v) => Math.max(0, Math.round((Number(v) || 0) * 100) / 100);

// ---------- auth tables ----------
let authReady = false;
async function ensureAuthTables(db) {
  if (authReady) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS users (
      user_id TEXT PRIMARY KEY, role TEXT NOT NULL, dsr TEXT NOT NULL, label TEXT,
      pin_hash TEXT NOT NULL, failed_count INTEGER DEFAULT 0, locked_until TEXT DEFAULT '', active INTEGER DEFAULT 1)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL)`),
    db.prepare('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT, updated_by TEXT, updated_at TEXT)')
  ]);
  const cnt = await db.prepare('SELECT COUNT(*) AS n FROM users').first();
  if (!cnt || !cnt.n) {
    for (const u of SEED_USERS) {
      await db.prepare('INSERT OR IGNORE INTO users (user_id, role, dsr, label, pin_hash) VALUES (?, ?, ?, ?, ?)')
        .bind(u.id, u.role, u.dsr, u.label, await hashPin(u.pin)).run();
    }
  }
  // Cash an SR hands over to the office: one row per handover, so there is a dated history
  await db.prepare(`CREATE TABLE IF NOT EXISTS cash_handovers (
    id TEXT PRIMARY KEY, sr TEXT NOT NULL, handover_date TEXT NOT NULL, amount REAL NOT NULL DEFAULT 0,
    received_by TEXT, note TEXT, created_at TEXT)`).run();
  await migrateOldHandoverTotals(db);
  // Recycle bin: a deleted retailer and everything recorded for it, kept as JSON until restored or removed for good
  await db.prepare(`CREATE TABLE IF NOT EXISTS recycle_bin (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT, payload TEXT NOT NULL, deleted_by TEXT, deleted_at TEXT)`).run();
  // Payment method (Cash / bKash / Nagad / Bank) for each entry; added once to databases made before it existed
  try { await db.prepare("ALTER TABLE daily_sales ADD COLUMN pay_method TEXT DEFAULT 'Cash'").run(); } catch (_) {}
  // PIN status per user: '' = not known yet, 'default' = still a first/weak PIN, 'custom' = changed (shown in 🔑 PINs)
  try { await db.prepare("ALTER TABLE users ADD COLUMN pin_status TEXT DEFAULT ''").run(); } catch (_) {}
  // Which offer a sale is under: 'OIL' (oil offer: slabs + lottery) or 'DISC' (cash discount, typed by hand per sale).
  // Every sale made before this existed is an oil-offer sale with no discount, so no old number changes.
  try { await db.prepare("ALTER TABLE daily_sales ADD COLUMN offer_type TEXT DEFAULT 'OIL'").run(); } catch (_) {}
  try { await db.prepare("ALTER TABLE daily_sales ADD COLUMN discount REAL DEFAULT 0").run(); } catch (_) {}
  // Admins enter every sale themselves, so there is no approval step: older entries left Pending are approved once.
  try { await db.prepare("UPDATE daily_sales SET status = 'Approved' WHERE status IS NULL OR status = '' OR status = 'Pending'").run(); } catch (_) {}
  authReady = true;
}

// Before the cash_handovers table, each SR's handovers were one running total in settings.cash_handovers.
// Those totals become one opening row per SR, once (marked by the handover_migrated setting).
async function migrateOldHandoverTotals(db) {
  const done = await db.prepare("SELECT value FROM settings WHERE key = 'handover_migrated'").first();
  if (done) return;
  const old = await db.prepare("SELECT value FROM settings WHERE key = 'cash_handovers'").first();
  let totals = {};
  try { totals = JSON.parse((old && old.value) || '{}') || {}; } catch (_) {}
  const now = new Date().toISOString();
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  const stmts = Object.entries(totals).filter(([, v]) => Number(v) > 0).map(([sr, v]) =>
    db.prepare('INSERT OR IGNORE INTO cash_handovers (id, sr, handover_date, amount, received_by, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind('HO-OPENING-' + sr, sr, day, Number(v), 'SYSTEM', 'আগের মোট জমা (পুরোনো হিসাব থেকে আনা)', now));
  stmts.push(db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_by, updated_at) VALUES ('handover_migrated', 'true', 'SYSTEM', ?)").bind(now));
  await db.batch(stmts);
}

const mapHandover = (h) => ({ id: h.id, sr: h.sr, date: h.handover_date, amount: Number(h.amount) || 0, receivedBy: h.received_by || '', note: h.note || '' });

async function getSessionUser(request, db) {
  const m = (request.headers.get('Authorization') || '').match(/^Bearer\s+([a-f0-9]{64})$/i);
  if (!m) return null;
  const row = await db.prepare(`
    SELECT u.user_id, u.role, u.dsr, u.label, s.expires_at FROM sessions s
    JOIN users u ON u.user_id = s.user_id WHERE s.token_hash = ? AND u.active = 1`).bind(await sha256Hex(m[1])).first();
  if (!row || row.expires_at < new Date().toISOString()) return null;
  return { id: row.user_id, role: row.role, dsr: normSr(row.dsr), label: row.label, isAdmin: row.role === ADMIN_ROLE };
}

// ---------- state ----------
async function buildState(db, user) {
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
    gifts[g.retailer_key] = { delivered: g.status === 'Delivered', date: g.delivery_date || '', note: g.receiver_note || '', updatedBy: g.updated_by || '' };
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

  const handovers = (hoR.results || []).map(mapHandover);
  // SR names for every list on the page: SR logins plus any SR a shop is under (an SR sees only their own)
  const srs = sr ? [sr] : [...new Set([...names, ...retailers.map(r => r.dsr).filter(Boolean)])].sort();
  return { retailers, entries, gifts, winners, giftItems, dec31Gifts, payouts, audits, settings, handovers, srs };
}

function splitGifts(rows) {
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

function mapWinner(w) {
  return {
    id: w.id, date: w.draw_date, month: w.month_str || String(w.draw_date || '').slice(0, 7), tier: w.tier_label || '',
    lookupKey: w.lookup_key, dsr: normSr(w.dsr), retailerName: w.retailer_name, market: w.market || '',
    qualifiedQty: Number(w.qualified_qty) || 0, prize: w.prize || '', retailerPhoto: w.retailer_photo || '',
    giftPhoto: w.gift_photo || '', status: w.status || 'Selected', updatedBy: w.updated_by || '', deliveryPhoto: w.delivery_photo || ''
  };
}

const PAY_METHODS = ['Cash', 'bKash', 'Nagad', 'Bank'];
const payMethodOf = (m) => PAY_METHODS.includes(m) ? m : 'Cash';

// ---------- main ----------
// The running offer: dates, slabs and lottery rules. Admin changes it in the portal (settings key 'campaign').
const DEFAULT_CAMPAIGN = {
  id: 'BIJOY-2026', name: 'বিজয় ধামাকা অফার-২০২৬', active: true, start: '2026-12-01', end: '2026-12-30',
  lottery: true, lotteryMinPcs: 5, lotteryPrize: 'ডিসেম্বর ধামাকা লটারি গিফট', megaDraw: '2026-12-31'
};
// The admin can switch the daily lottery off, optionally until a date (it is on again from that date)
const lotteryPaused = (c, today) => !!c.lotteryPaused && (!c.lotteryResume || today < c.lotteryResume);
async function loadCampaign(db) {
  const row = await db.prepare("SELECT value FROM settings WHERE key = 'campaign'").first().catch(() => null);
  try { return { ...DEFAULT_CAMPAIGN, ...(row && row.value ? JSON.parse(row.value) : {}) }; } catch (_) { return DEFAULT_CAMPAIGN; }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (!url.pathname.startsWith('/api/') && env.ASSETS) return env.ASSETS.fetch(request);

    const db = env.mohammadia_lottery_db_2026;
    const json = (obj, status = 200) => Response.json(obj, { status, headers: { ...cors, 'Cache-Control': 'no-store' } });
    const nowTs = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
    const audit = async (actor, action, target, details) => {
      try {
        await db.prepare('INSERT INTO audit_log (ts, user_id, action, target, details) VALUES (?, ?, ?, ?, ?)')
          .bind(nowTs(), actor || 'SYSTEM', action, target || '', details || '').run();
      } catch (_) {}
    };
    const path = url.pathname;
    const isPost = request.method === 'POST';

    try {
      await ensureAuthTables(db);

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

      // ===== Everything below needs a logged-in user =====
      const user = await getSessionUser(request, db);
      if (!user) return json({ error: 'Login required', code: 'AUTH' }, 401);
      const actor = user.id;
      const adminOnly = () => (user.isAdmin ? null : json({ error: 'Only Admin can do this.' }, 403));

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
        if (!/^\d{4,8}$/.test(newPin)) return json({ error: 'PIN must be 4 to 8 digits.' }, 400);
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

      // ----- SRs (admin): add a new SR login, or close one that has no shops -----
      if (path === '/api/sr/add' && isPost) {
        const deny = adminOnly(); if (deny) return deny;
        const b = await request.json().catch(() => ({}));
        const name = normSr(b.name).replace(/\s+/g, ' ');
        const pin = String(b.pin || '').trim();
        if (!/^[A-Z][A-Z0-9 .]{1,19}$/.test(name)) return json({ error: 'SR_NAME' }, 400);
        if (!/^\d{4,8}$/.test(pin)) return json({ error: 'PIN must be 4 to 8 digits.' }, 400);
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
        if (!['oil_stock_total', 'offer_slab_photos', 'cash_handovers', 'fp_targets', 'campaign', 'sr_alias'].includes(b.key)) return json({ error: 'Unknown setting' }, 400);
        await db.prepare(`
          INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at
        `).bind(b.key, JSON.stringify(b.value ?? null), actor, new Date().toISOString()).run();
        await audit(actor, 'SETTING_' + b.key.toUpperCase(), b.key, b.key === 'offer_slab_photos' ? 'Photos updated' : JSON.stringify(b.value).slice(0, 200));
        return json({ success: true });
      }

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

      // ----- Offer gift delivery (admin) -----
      if (path === '/api/gift/status' && isPost) {
        const deny = adminOnly(); if (deny) return deny;
        const b = await request.json();
        await db.prepare(`
          INSERT INTO offer_gift_status (retailer_key, status, delivery_date, receiver_note, updated_by)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(retailer_key) DO UPDATE SET status = excluded.status, delivery_date = excluded.delivery_date, receiver_note = excluded.receiver_note, updated_by = excluded.updated_by
        `).bind(b.lookupKey, b.delivered ? 'Delivered' : 'Pending', b.date || '', b.note || '', actor).run();
        await audit(actor, 'GIFT_STATUS', b.lookupKey, b.delivered ? 'Delivered' : 'Pending');
        return json({ success: true });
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

      return json({ error: 'Not found' }, 404);
    } catch (err) {
      return json({ error: err.message || 'Error' }, 500);
    }
  },

  async scheduled(event, env, ctx) {
    const nowDhaka = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Dhaka' }));
    const hour = nowDhaka.getHours();
    const minute = nowDhaka.getMinutes();
    const todayStr = nowDhaka.toISOString().slice(0, 10);
    const monthStr = todayStr.slice(0, 7);
    const db = env.mohammadia_lottery_db_2026;
    const camp = await loadCampaign(db);
    // Only while an offer with a lottery is running, and not on the final (mega) draw day
    if (lotteryPaused(camp, todayStr)) return;   // admin switched the daily lottery off
    if (!camp.active || !camp.lottery || todayStr < camp.start || todayStr > camp.end || todayStr === camp.megaDraw) return;
    if (!(hour === 23 && minute >= 31 && minute <= 59)) return;

    const existing = await db.prepare("SELECT id FROM lottery_winners WHERE draw_date = ? AND (tier_label IS NULL OR tier_label = '')").bind(todayStr).first();
    if (existing) return;

    // One regular win per shop per campaign
    const wonRows = await db.prepare("SELECT lookup_key FROM lottery_winners WHERE (tier_label IS NULL OR tier_label = '') AND draw_date BETWEEN ? AND ?").bind(camp.start, camp.end).all();
    const wonSet = new Set((wonRows.results || []).map(r => r.lookup_key));

    await ensureAuthTables(db);   // makes sure the offer_type column exists
    // Only oil-offer sales count for the lottery (cash-discount sales do not)
    const salesRows = await db.prepare("SELECT retailer_key, sale_pcs FROM daily_sales WHERE status = 'Approved' AND COALESCE(offer_type, 'OIL') != 'DISC' AND sale_date BETWEEN ? AND ?").bind(camp.start, todayStr).all();
    const qtyMap = {};
    (salesRows.results || []).forEach(s => { qtyMap[s.retailer_key] = (qtyMap[s.retailer_key] || 0) + (Number(s.sale_pcs) || 0); });

    const minPcs = Number(camp.lotteryMinPcs) || 5;
    const retRows = await db.prepare('SELECT * FROM retailers').all();
    const pool = (retRows.results || []).map(r => ({ ...r, monthQty: qtyMap[r.lookup_key] || 0 })).filter(r => r.monthQty >= minPcs && !wonSet.has(r.lookup_key));
    if (!pool.length) return;

    const picked = pool[Math.floor(Math.random() * pool.length)];
    await db.prepare(`
      INSERT INTO lottery_winners (id, draw_date, month_str, tier_label, lookup_key, dsr, retailer_name, market, qualified_qty, prize, retailer_photo, gift_photo, delivery_photo, status, updated_by)
      VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, '', '', 'Selected', 'CF-CRON (11:31-11:59)')
    `).bind(todayStr, todayStr, monthStr, picked.lookup_key, picked.dsr, picked.name, picked.market || '', picked.monthQty, camp.lotteryPrize || 'লটারি গিফট', picked.photo_url || '').run();
  }
};
