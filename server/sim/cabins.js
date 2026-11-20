// Cabin layouts. Every aircraft carries a seat map { F, J, W, Y, dense } limited by its floor area.
//   F = First, J = Business, W = Premium Economy / extra-legroom, Y = Economy; dense = tight-pitch economy.
// Floor area is measured in "dense economy seats": the type's high-density maximum (seatsMax).
import { clamp } from './util.js';

export const CABIN_NAMES = { F: 'First', J: 'Business', W: 'Premium Economy', Y: 'Economy' };
/** floor area one seat takes, in dense-economy seats */
export function seatArea(m, premiumGen = 1) {
  if (m.cat === 'WB') return { F: 4.2, J: 2.5 + 0.25 * (premiumGen - 1), W: 1.5, Y: 1.12, Yd: 1.0 };
  return { F: 1.9, J: 2.6, W: 1.2, Y: 1.1, Yd: 1.0 }; // narrowbody "First" is a domestic recliner; J is a transcon-style flat seat
}
export const floorArea = (m) => m.seatsMax;
export function cfgArea(m, c, gen = 1) {
  const a = seatArea(m, gen);
  return (c.F || 0) * a.F + (c.J || 0) * a.J + (c.W || 0) * a.W + (c.Y || 0) * (c.dense ? a.Yd : a.Y);
}
export const cfgSeats = (c) => (c.F || 0) + (c.J || 0) + (c.W || 0) + (c.Y || 0);

/** fill the rest of the floor with economy */
function fill(m, c, gen) {
  const a = seatArea(m, gen);
  const used = (c.F || 0) * a.F + (c.J || 0) * a.J + (c.W || 0) * a.W;
  return { F: c.F || 0, J: c.J || 0, W: c.W || 0, Y: Math.max(0, Math.floor((floorArea(m) - used) / (c.dense ? a.Yd : a.Y) + 1e-6)), dense: !!c.dense };
}

/** ready-made layouts for a type in a given year */
export function cabinPresets(m, year = 1981, gen = 1) {
  const A = floorArea(m), a = seatArea(m, gen);
  const n = (share, area) => Math.max(0, Math.round((A * share) / area));
  const out = [{ id: 'dense', label: 'All economy, tight pitch', cfg: fill(m, { dense: true }, gen) }, { id: 'eco', label: 'All economy', cfg: fill(m, {}, gen) }];
  if (m.cat === 'WB') {
    out.push({ id: 'std', label: 'Two-class: Business + Economy', cfg: fill(m, { J: n(0.24, a.J) }, gen) });
    out.push({ id: 'three', label: 'Three-class: First + Business + Economy', cfg: fill(m, { F: n(0.08, a.F), J: n(0.2, a.J) }, gen) });
    if (year >= 2000) out.push({ id: 'four', label: 'Business + Premium Economy + Economy', cfg: fill(m, { J: n(0.24, a.J), W: n(0.1, a.W) }, gen) });
    out.push({ id: 'prem', label: 'Premium-heavy', cfg: fill(m, { F: year < 2012 ? n(0.08, a.F) : 0, J: n(0.36, a.J), W: year >= 2000 ? n(0.1, a.W) : 0 }, gen) });
  } else {
    out.push({ id: 'std', label: 'Two-class: First + Economy', cfg: fill(m, { F: n(0.125, a.F) }, gen) });
    if (year >= 1999) out.push({ id: 'comfort', label: 'First + extra-legroom + Economy', cfg: fill(m, { F: n(0.125, a.F), W: n(0.2, a.W) }, gen) });
    out.push({ id: 'prem', label: 'Premium-heavy', cfg: fill(m, { F: n(0.22, a.F), W: year >= 1999 ? n(0.15, a.W) : 0 }, gen) });
    if (year >= 1999 && m.range >= 2400) out.push({ id: 'transcon', label: 'Transcontinental flat-bed', cfg: fill(m, { J: n(0.26, a.J), W: n(0.15, a.W) }, gen) });
  }
  return out;
}
/** resolve a config given as an object or a preset id */
export function resolveCfg(m, cfg, year = 1981, gen = 1) {
  if (cfg && typeof cfg === 'object') return cfg;
  const ps = cabinPresets(m, year, gen);
  return (ps.find((p) => p.id === cfg) || ps.find((p) => p.id === 'std')).cfg;
}
/** clean and validate a player-entered layout; returns { ok, cfg } or { ok:false, error } */
export function checkCfg(m, raw, year, gen = 1) {
  const c = { F: clamp(Math.floor(raw.F || 0), 0, 400), J: clamp(Math.floor(raw.J || 0), 0, 400), W: clamp(Math.floor(raw.W || 0), 0, 600), Y: clamp(Math.floor(raw.Y || 0), 0, 900), dense: !!raw.dense };
  if (c.W > 0 && year < 1999) return { ok: false, error: 'Premium economy and extra-legroom cabins do not exist before 1999.' };
  if (cfgSeats(c) < 10) return { ok: false, error: 'A layout needs at least 10 seats.' };
  const area = cfgArea(m, c, gen);
  if (area > floorArea(m) + 0.5) return { ok: false, error: `That layout needs ${Math.round(area)} units of floor; the ${m.name} has ${floorArea(m)}.` };
  return { ok: true, cfg: c };
}
export function seatsFor(m, cfg, year, gen) { return cfgSeats(resolveCfg(m, cfg, year, gen)); }
export function premiumSeats(m, cfg, year, gen) { const c = resolveCfg(m, cfg, year, gen); return (c.F || 0) + (c.J || 0); }
export const cfgLabel = (c) => ['F', 'J', 'W', 'Y'].filter((k) => c[k]).map((k) => `${k}${c[k]}`).join(' ') + (c.dense ? ' (tight)' : '');

/**
 * Who buys the premium cabins. Returns, per cabin, the share of business and leisure passengers on a flight who will pay for it,
 * and the fare premium as a multiple of the reference fare (on top of what they would have paid in economy).
 */
export function cabinDemand(d, year, wide, gen = 1) {
  const long = clamp((d - 500) / 3500, 0, 1);
  if (wide) {
    const fFade = year < 2000 ? 1 : clamp(1 - (year - 2000) / 20, 0.25, 1); // international First gives way to flat-bed Business
    return {
      F: { biz: (0.015 + 0.035 * long) * fFade, leis: 0.002, premium: 1.2 + 3.4 * long },
      J: { biz: (0.07 + 0.2 * long) * (0.8 + 0.12 * gen), leis: 0.004 + 0.012 * long, premium: 0.5 + 1.6 * long + 0.12 * (gen - 1) * long },
      W: { biz: 0.1, leis: 0.03 + 0.03 * long, premium: 0.22 + 0.4 * long },
    };
  }
  return {
    F: { biz: 0.07 + 0.09 * long, leis: 0.004, premium: 0.55 + 0.9 * long },
    J: { biz: 0.1 + 0.25 * long, leis: 0.01, premium: 0.9 + 1.8 * long },
    W: { biz: 0.12, leis: 0.04, premium: 0.12 + 0.12 * long },
  };
}
