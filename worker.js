// Mohammadia Digital — Cloudflare Worker API
// Security model:
//  * Login is checked here on the server (PINs are stored hashed in D1, never sent to the page).
//  * Every API call except login and the public lottery feed
//    must carry "Authorization: Bearer <token>". Who is acting comes from that token, never from the request body.
//  * SR accounts only ever receive their own retailers, entries, winners and payouts.
//
// Code layout (src/): config, security (PINs, sessions), schema (tables), sr-names, state (page data),
// cron (daily draw) and routes/ (one file per group of API paths, tried in this order).

import { ensureAuthTables } from './src/schema.js';
import { getSessionUser } from './src/security.js';
import { dailyLotteryDraw } from './src/cron.js';
import { handlePublicRoutes } from './src/routes/public.js';
import { handleMeetingRoutes } from './src/routes/meetings.js';
import { handleAccountRoutes } from './src/routes/account.js';
import { handleCashRoutes } from './src/routes/cash.js';
import { handleSalesRoutes } from './src/routes/sales.js';
import { handleRetailersRoutes } from './src/routes/retailers.js';
import { handleLotteryRoutes } from './src/routes/lottery.js';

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
      await ensureAuthTables(db, env.SETUP_PIN);
      const ctx = { request, path, isPost, db, json, audit, nowTs };
      const open = await handlePublicRoutes(ctx);
      if (open) return open;

      // ===== Everything below needs a logged-in user =====
      const user = await getSessionUser(request, db);
      if (!user) return json({ error: 'Login required', code: 'AUTH' }, 401);
      const actor = user.id;
      const adminOnly = () => (user.isAdmin ? null : json({ error: 'Only Admin can do this.' }, 403));
      Object.assign(ctx, { user, actor, adminOnly });
      for (const handle of [handleAccountRoutes, handleCashRoutes, handleSalesRoutes, handleRetailersRoutes, handleLotteryRoutes, handleMeetingRoutes]) {
        const res = await handle(ctx);
        if (res) return res;
      }

      return json({ error: 'Not found' }, 404);
    } catch (err) {
      return json({ error: err.message || 'Error' }, 500);
    }
  },

  // Daily automatic lottery draw (see src/cron.js)
  async scheduled(event, env, ctx) {
    return dailyLotteryDraw(event, env, ctx);
  }
};
