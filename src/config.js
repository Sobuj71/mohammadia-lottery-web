// Fixed settings: limits, the first users, default gifts and offer, payment methods, offer types

export const ADMIN_ROLE = 'ADMIN';
export const SESSION_DAYS = 30;
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;
export const PBKDF2_ITERATIONS = 100000;
export const MAX_FAILED_PER_IP = 20;   // wrong PINs from one address per window, over all IDs
export const MIN_NEW_PIN = 6;           // a PIN somebody chooses now must be at least this long

// Used only once, to create the users table on a fresh database. No PINs are written here: the first admin gets the
// one in the Worker secret SETUP_PIN (npx wrangler secret put SETUP_PIN), everybody else gets theirs from an admin.
export const SEED_USERS = [
  { id: 'ADMIN',    role: 'ADMIN', dsr: 'ALL',   label: 'Main Admin' },
  { id: 'MAMUN',    role: 'ADMIN', dsr: 'ALL',   label: 'Mamun (Admin)' },
  { id: 'CHANDAN',  role: 'ADMIN', dsr: 'ALL',   label: 'Chandan (Admin)' },
  { id: 'SR-MILON', role: 'SR',    dsr: 'MILON', label: 'MILON (SR)' },
  { id: 'SR-HABIB', role: 'SR',    dsr: 'HABIB', label: 'HABIB (SR)' },
  { id: 'SR-RANA',  role: 'SR',    dsr: 'RANA',  label: 'RANA (SR)' },
  { id: 'SR-RUHUL', role: 'SR',    dsr: 'RUHUL', label: 'RUHUL (SR)' }
];

export const DEC31_DEFAULTS = () => ({
  '180': { slab: '180', label: '৪র্থ স্ল্যাব (১৮০ পিস)', name: '১৮০ পিস এক্সক্লুসিভ মেগা গিফট', photo: '' },
  '90':  { slab: '90',  label: '৩য় স্ল্যাব (৯০ পিস)',  name: '৯০ পিস এক্সক্লুসিভ গিফট',  photo: '' },
  '45':  { slab: '45',  label: '২য় স্ল্যাব (৪৫ পিস)',  name: '৪৫ পিস এক্সক্লুসিভ গিফট',  photo: '' },
  '25':  { slab: '25',  label: '১ম স্ল্যাব (২৫ পিস)',  name: '২৫ পিস এক্সক্লুসিভ গিফট',  photo: '' }
});

export const PAY_METHODS = ['Cash', 'bKash', 'Nagad', 'Bank'];
export const payMethodOf = (m) => PAY_METHODS.includes(m) ? m : 'Cash';

// A sale is under the oil offer unless it was marked cash discount; a discount is never below 0
export const offerTypeOf = (v) => (String(v || '').toUpperCase() === 'DISC' ? 'DISC' : 'OIL');
export const discountOf = (v) => Math.max(0, Math.round((Number(v) || 0) * 100) / 100);

// The running offer: dates, slabs and lottery rules. Admin changes it in the portal (settings key 'campaign').
export const DEFAULT_CAMPAIGN = {
  id: 'BIJOY-2026', name: 'বিজয় ধামাকা অফার-২০২৬', active: true, start: '2026-12-01', end: '2026-12-30',
  lottery: true, lotteryMinPcs: 5, lotteryPrize: 'ডিসেম্বর ধামাকা লটারি গিফট', megaDraw: '2026-12-31'
};
// The admin can switch the daily lottery off, optionally until a date (it is on again from that date)
export const lotteryPaused = (c, today) => !!c.lotteryPaused && (!c.lotteryResume || today < c.lotteryResume);
export async function loadCampaign(db) {
  const row = await db.prepare("SELECT value FROM settings WHERE key = 'campaign'").first().catch(() => null);
  try { return { ...DEFAULT_CAMPAIGN, ...(row && row.value ? JSON.parse(row.value) : {}) }; } catch (_) { return DEFAULT_CAMPAIGN; }
}
