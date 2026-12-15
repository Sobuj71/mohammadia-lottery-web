// Daily automatic lottery draw (Cloudflare cron, 11:31-11:59 PM Bangladesh time)
import { lotteryPaused, loadCampaign } from './config.js';
import { ensureAuthTables } from './schema.js';

export async function dailyLotteryDraw(event, env, ctx) {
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
