// Tables and one-time data fixes, run once per worker start before any request
import { SEED_USERS } from './config.js';
import { hashPin, isWeakPin, toHex } from './security.js';

// ---------- auth tables ----------
export let authReady = false;
export async function ensureAuthTables(db, setupPin) {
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
        .bind(u.id, u.role, u.dsr, u.label, await hashPin(toHex(crypto.getRandomValues(new Uint8Array(32))))).run();   // a PIN nobody knows
    }
  }
  // Cash an SR hands over to the office: one row per handover, so there is a dated history
  await db.prepare(`CREATE TABLE IF NOT EXISTS cash_handovers (
    id TEXT PRIMARY KEY, sr TEXT NOT NULL, handover_date TEXT NOT NULL, amount REAL NOT NULL DEFAULT 0,
    received_by TEXT, note TEXT, created_at TEXT)`).run();
  await migrateOldHandoverTotals(db);
  // Regular meetings: one row per meeting (with a snapshot of the numbers that day), and the tasks given to SRs
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS meetings (
      id TEXT PRIMARY KEY, meet_date TEXT NOT NULL, title TEXT, agenda TEXT, notes TEXT, attendees TEXT, status TEXT DEFAULT 'Planned',
      snapshot TEXT, created_by TEXT, created_at TEXT, updated_at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS meeting_tasks (
      id TEXT PRIMARY KEY, meeting_id TEXT, sr TEXT NOT NULL, title TEXT NOT NULL, details TEXT, kind TEXT DEFAULT 'other', due_date TEXT,
      goal REAL DEFAULT 0, unit TEXT, shop_keys TEXT, baseline TEXT, status TEXT DEFAULT 'Pending', progress REAL DEFAULT 0, sr_note TEXT,
      admin_ok INTEGER DEFAULT 0, admin_note TEXT, created_by TEXT, created_at TEXT, updated_by TEXT, updated_at TEXT, done_at TEXT)`)
  ]);
  // Recycle bin: a deleted retailer and everything recorded for it, kept as JSON until restored or removed for good
  await db.prepare(`CREATE TABLE IF NOT EXISTS recycle_bin (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT, payload TEXT NOT NULL, deleted_by TEXT, deleted_at TEXT)`).run();
  // Payment method (Cash / bKash / Nagad / Bank) for each entry; added once to databases made before it existed
  try { await db.prepare("ALTER TABLE daily_sales ADD COLUMN pay_method TEXT DEFAULT 'Cash'").run(); } catch (_) {}
  // Failed-login counter per IP address and per unknown User ID, so guessing is slowed down without telling which IDs exist
  await db.prepare(`CREATE TABLE IF NOT EXISTS login_attempts (key TEXT PRIMARY KEY, count INTEGER DEFAULT 0, window_start TEXT, locked_until TEXT DEFAULT '')`).run();
  // Delivery proof for an offer gift: the photo an SR (or the admin) took when handing it over. 'Submitted' = SR sent a photo, waiting for the admin.
  try { await db.prepare("ALTER TABLE offer_gift_status ADD COLUMN delivery_photo TEXT DEFAULT ''").run(); } catch (_) {}
  // Price per liter of the oil given to this shop (it differs by purchase day: 220, 210, 190...). 0 = use the average purchase price.
  try { await db.prepare("ALTER TABLE offer_gift_status ADD COLUMN unit_price REAL DEFAULT 0").run(); } catch (_) {}
  // PIN status per user: '' = not known yet, 'default' = still a first/weak PIN, 'custom' = changed (shown in 🔑 PINs)
  try { await db.prepare("ALTER TABLE users ADD COLUMN pin_status TEXT DEFAULT ''").run(); } catch (_) {}
  // Fresh database: the first admin logs in once with SETUP_PIN and must pick their own PIN
  if ((!cnt || !cnt.n) && /^\d{6,8}$/.test(String(setupPin || '')) && !isWeakPin(setupPin)) {
    await db.prepare("UPDATE users SET pin_hash = ?, pin_status = 'temp' WHERE user_id = 'ADMIN'").bind(await hashPin(String(setupPin))).run();
  }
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
export async function migrateOldHandoverTotals(db) {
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
