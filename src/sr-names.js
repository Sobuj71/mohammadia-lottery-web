// SR names: one login name per SR, whatever way a shop or entry spells it; one shop's rows

export const normSr = (v) => String(v || '').trim().toUpperCase();

// Shops and entries may carry the SR's name written differently ('Md. Milon', 'milon ', blank).
// srCanon turns any of those into the SR's login name (MILON): first the admin's own matches (settings.sr_alias),
// then an exact match, then the SR's name as a whole word inside a longer name.
export async function srCanon(db) {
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
export async function shopRows(db, key) {
  const [s, w, g] = await Promise.all([
    db.prepare('SELECT * FROM daily_sales WHERE retailer_key = ?').bind(key).all(),
    db.prepare('SELECT * FROM lottery_winners WHERE lookup_key = ?').bind(key).all(),
    db.prepare("SELECT * FROM offer_gift_status WHERE retailer_key = ? OR (instr(retailer_key, '|') > 0 AND substr(retailer_key, instr(retailer_key, '|') + 1) = ?)").bind(key, key).all()
  ]);
  return { sales: s.results || [], winners: w.results || [], gifts: g.results || [] };
}
export const keySr = (key) => { const m = String(key || '').match(/\[\s*([^\]\-]+?)\s*-/); return m ? m[1] : ''; };
