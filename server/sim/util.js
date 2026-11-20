// Shared helpers: time, math, RNG, geo. Pure functions only.

export const START_YEAR = 1981;
export const END_YEAR = 2031;

/** month index t: 0 = Jan 1981 */
export const tOf = (year, month0 = 0) => (year - START_YEAR) * 12 + month0;
export const yearOf = (t) => START_YEAR + Math.floor(t / 12);
export const monthOf = (t) => ((t % 12) + 12) % 12;
export const ymToT = (ym) => {
  if (typeof ym === 'number') return tOf(ym, 0);
  const [y, m] = String(ym).split('-').map(Number);
  return tOf(y, (m || 1) - 1);
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtT = (t) => `${MONTHS[monthOf(t)]} ${yearOf(t)}`;

export const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a, b, k) => a + (b - a) * k;
export const round = (x, d = 0) => { const p = 10 ** d; return Math.round(x * p) / p; };
export const sum = (arr, f = (x) => x) => { let s = 0; for (let i = 0; i < arr.length; i++) s += f(arr[i]); return s; };

/** Interpolate a year-keyed annual series at month t (value is centred mid-year). */
export function annualAt(series, t) {
  const y = yearOf(t), m = monthOf(t);
  const pos = y + (m + 0.5) / 12 - 0.5; // mid-year anchoring
  const y0 = Math.floor(pos), k = pos - y0;
  const lo = START_YEAR, hi = END_YEAR;
  const a = series[Math.min(hi, Math.max(lo, y0))], b = series[Math.min(hi, Math.max(lo, y0 + 1))];
  return a + (b - a) * k;
}

// ---- deterministic RNG (mulberry32); state is a single uint32 kept in game state ----
export function rngNext(holder) {
  let s = (holder.seed = (holder.seed + 0x6d2b79f5) | 0);
  let x = Math.imul(s ^ (s >>> 15), 1 | s);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}
export const rngRange = (h, lo, hi) => lo + (hi - lo) * rngNext(h);
export const rngInt = (h, lo, hi) => Math.floor(rngRange(h, lo, hi + 1));
export const rngPick = (h, arr) => arr[Math.floor(rngNext(h) * arr.length)];
export function rngNorm(h) { // approx standard normal
  let s = 0; for (let i = 0; i < 6; i++) s += rngNext(h); return (s - 3) / Math.sqrt(0.5);
}
export function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h | 0;
}

// ---- geo ----
const R_MI = 3958.8;
const rad = (d) => (d * Math.PI) / 180;
export function distMi(lat1, lon1, lat2, lon2) {
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_MI * Math.asin(Math.min(1, Math.sqrt(a)));
}
export const NM_PER_MI = 0.868976;

let _id = 0;
export const uid = (prefix = 'x') => `${prefix}${Date.now().toString(36)}${(_id++).toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

export const money = (x) => {
  const a = Math.abs(x), s = x < 0 ? '-' : '';
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(0)}K`;
  return `${s}$${a.toFixed(0)}`;
};
