// Runway congestion: every airline's arrivals and departures at an airport, in its busiest hour, against what its runways can
// handle. Near capacity, delays build at an accelerating rate, and every airline flying there loses punctuality, whoever caused
// it. Banked hubs that pile everyone into one hour congest first; spreading the bank (or a new runway) eases it.
//
// Runway capacity (server/data/airport_eras.js) is for all of an airport's traffic. The players' share of it scales with the
// number of airlines in the game, as the gate pools do: what the rest of the industry flies takes the rest.
import { P } from './params.js';
import { DAY } from './sched.js';
import { apAt } from './eras.js';
import { capScaleOf } from './ops.js';
import { ap } from './world.js';

const BUCKET = 15, NB = DAY / BUCKET, HOUR = 60 / BUCKET;

/** punctuality lost by flights at an airport this busy (share of flights on time), by use of its runway capacity */
export const delayAt = (u) => (u <= P.congest.free ? 0 : Math.min(P.congest.max, P.congest.k * (u - P.congest.free) ** 1.5));

/** the busiest hour (sliding, in 15-minute steps) of an average day's movements: { peak, at (UTC minutes) } */
function busiest(buckets) {
  let peak = 0, at = 0;
  for (let i = 0; i < NB; i++) { let s = 0; for (let j = 0; j < HOUR; j++) s += buckets[(i + j) % NB]; if (s > peak) { peak = s; at = i * BUCKET; } }
  return { peak, at };
}
const bucketOf = (min) => Math.floor((((min % DAY) + DAY) % DAY) / BUCKET);

/** players' share of an airport's runway capacity this month (movements an hour) */
export function runwayCap(game, id, t = game.t) {
  const a = ap(id); if (!a) return 0;
  return Math.max(4, apAt(id, t).cap * capScaleOf(game, a) * P.congest.share);
}

/**
 * Congestion this month from the airlines' typical-day flights.
 * → { at: { apId: { peak, cap, u, delay, at, mine: { airlineId: movements in that hour } } } (busy airports only),
 *     pen: Map(airlineId → punctuality lost), worst: Map(airlineId → apId) }
 * extra: { apId: delay } added on top (an airport moving this month).
 */
export function congestion(game, opsByAir, t = game.t, extra = {}) {
  const all = new Map(), byAir = new Map();
  game.airlines.forEach((air, i) => {
    const ops = opsByAir[i]; if (!ops) return;
    const mine = new Map(); byAir.set(air.id, mine);
    const add = (id, min, w) => {
      let b = all.get(id); if (!b) all.set(id, (b = new Float64Array(NB)));
      let m = mine.get(id); if (!m) mine.set(id, (m = new Float64Array(NB)));
      const k = bucketOf(min); b[k] += w; m[k] += w;
    };
    for (const f of ops.flights) { add(f.from, f.dep, f.w); add(f.to, f.arr, f.w); }
  });
  const at = {}, delay = new Map();
  for (const [id, b] of all) {
    const { peak, at: when } = busiest(b);
    const cap = runwayCap(game, id, t), u = peak / cap, d = delayAt(u) + (extra[id] || 0);
    delay.set(id, d);
    if (u >= 0.5 || d > 0) {
      const mine = {};
      for (const [aid, m] of byAir) { const bm = m.get(id); if (!bm) continue; let s = 0; for (let j = 0; j < HOUR; j++) s += bm[(bucketOf(when) + j) % NB]; if (s > 0.05) mine[aid] = Math.round(s * 10) / 10; }
      at[id] = { peak: Math.round(peak * 10) / 10, cap: Math.round(cap * 10) / 10, u: Math.round(u * 100) / 100, delay: Math.round(d * 1000) / 1000, at: when, mine };
    }
  }
  // an airline loses the delay of both ends of each of its flights, averaged over its flights
  const pen = new Map(), worst = new Map();
  game.airlines.forEach((air, i) => {
    const ops = opsByAir[i]; if (!ops) return;
    let s = 0, w = 0; const by = new Map();
    for (const f of ops.flights) {
      const d1 = delay.get(f.from) || 0, d2 = delay.get(f.to) || 0;
      s += f.w * (d1 + d2); w += f.w;
      if (d1) by.set(f.from, (by.get(f.from) || 0) + f.w * d1);
      if (d2) by.set(f.to, (by.get(f.to) || 0) + f.w * d2);
    }
    const p = w > 0 ? Math.min(P.congest.max, s / w) : 0;
    pen.set(air.id, p);
    if (p > 0) worst.set(air.id, [...by.entries()].sort((x, y) => y[1] - x[1])[0][0]);
  });
  return { at, pen, worst };
}

/** the busiest hour at one airport for one airline's flights (typical day): movements */
export function peakHourOf(flights, id) {
  const b = new Float64Array(NB);
  for (const f of flights) { if (f.from === id) b[bucketOf(f.dep)] += f.w; if (f.to === id) b[bucketOf(f.arr)] += f.w; }
  return busiest(b);
}
