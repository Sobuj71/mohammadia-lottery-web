// PINs (hashed, never stored plain), weak-PIN rule, and the logged-in user from the session token
import { ADMIN_ROLE, PBKDF2_ITERATIONS, SEED_USERS } from './config.js';
import { normSr } from './sr-names.js';

// ---------- crypto helpers ----------
export const enc = new TextEncoder();
export const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
export const fromB64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const toHex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

export async function pbkdf2(pin, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
}

export async function hashPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await pbkdf2(pin, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toB64(salt)}$${toB64(bits)}`;
}

export async function verifyPin(pin, stored) {
  const [scheme, iter, saltB64, hashB64] = String(stored || '').split('$');
  if (scheme !== 'pbkdf2') return false;
  const bits = new Uint8Array(await pbkdf2(pin, fromB64(saltB64), Number(iter)));
  const want = fromB64(hashB64);
  if (bits.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < bits.length; i++) diff |= bits[i] ^ want[i];
  return diff === 0;
}

export const sha256Hex = async (s) => toHex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

// The first PINs are written in this (public) code, so they are not secret: a PIN equal to any of them,
// all one digit (1111) or a plain run (1234, 4321) is refused, and a login with one must set a new PIN first.
export const SEED_PINS = new Set(SEED_USERS.map(u => u.pin));
export function isWeakPin(pin) {
  const p = String(pin || '');
  if (SEED_PINS.has(p) || /^(\d)\1+$/.test(p)) return true;
  return '0123456789'.includes(p) || '9876543210'.includes(p);
}

export async function getSessionUser(request, db) {
  const m = (request.headers.get('Authorization') || '').match(/^Bearer\s+([a-f0-9]{64})$/i);
  if (!m) return null;
  const row = await db.prepare(`
    SELECT u.user_id, u.role, u.dsr, u.label, s.expires_at FROM sessions s
    JOIN users u ON u.user_id = s.user_id WHERE s.token_hash = ? AND u.active = 1`).bind(await sha256Hex(m[1])).first();
  if (!row || row.expires_at < new Date().toISOString()) return null;
  return { id: row.user_id, role: row.role, dsr: normSr(row.dsr), label: row.label, isAdmin: row.role === ADMIN_ROLE };
}
