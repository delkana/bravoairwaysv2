// Tail-level scheduling. Every aircraft has a base (where it overnights), a first departure time, operating days
// and a chain of airports it flies in order, returning to base:  plane.base, plane.dep0, plane.days, plane.chain, plane.holds
//   dep0  = first departure from base, UTC minute of day        days = bitmask (bit 0 = Monday; 127 = daily)
//   chain = [airport ids] flown in order after leaving base (must end at base)
//   holds = extra ground minutes before each leg (holds[0] unused)
import { ap, ac, blockHours, distance } from './world.js';
import { P } from './params.js';
import { turnMinutes } from './policy.js';
import { clamp } from './util.js';

export const DAY = 1440;
// ---- time zones: standard time, minutes from UTC. US states and Canadian provinces by their real zones (split states by where the
// line runs), other countries by their civil time; anything not listed falls back to its longitude. No daylight saving. ----
const zone = (list, v, o = {}) => { for (const k of list.split(' ')) o[k] = v; return o; };
const US_TZ = { ...zone('CT DC DE FL GA IN KY MA MD ME MI NC NH NJ NY OH PA RI SC VA VT WV', -300), ...zone('AL AR IA IL KS LA MN MO MS ND NE OK SD TN TX WI', -360),
  ...zone('AZ CO ID MT NM UT WY', -420), ...zone('CA NV OR WA', -480), AK: -540, HI: -600, PR: -240, VI: -240, GU: 600 };
const CA_TZ = { BC: -480, YT: -480, AB: -420, NT: -420, SK: -360, MB: -360, ON: -300, QC: -300, NB: -240, NS: -240, PE: -240, NL: -210 };
const CTRY_TZ = { ...zone('GB IE PT IS MA GH', 0), ...zone('NG FR NL BE DE CH AT ES IT DK SE NO PL CZ', 60), ...zone('GR FI TR IL EG JO ZA', 120), ...zone('RU SA QA ET KE', 180), AE: 240, IN: 330,
  ...zone('TH VN', 420), ...zone('SG CN HK TW PH', 480), ...zone('JP KR', 540), AU: 600, ...zone('NZ FJ', 720), ...zone('PF CK', -600), MX: -360, ...zone('CR GT SV HN BZ NI', -360),
  ...zone('BS JM CU KY TC HT PA CO EC PE', -300), ...zone('DO AW BB SX BM TT AG LC CW VE GY CL', -240), ...zone('AR BR UY', -180) };
const AP_TZ = { CUN: -300, CZM: -300, SJD: -420, MZT: -420 };
function zoneOf(a) {
  if (AP_TZ[a.id] != null) return AP_TZ[a.id];
  const lon = a.lon, lat = a.lat;
  if (a.ctry === 'US') {
    const s = a.sub;
    if (s === 'FL') return lon < -85.4 ? -360 : -300;            // the Panhandle west of the Apalachicola
    if (s === 'TN') return lon > -85.4 ? -300 : -360;            // East Tennessee
    if (s === 'KY') return lon < -86.3 ? -360 : -300;
    if (s === 'IN') return lon < -86.9 ? -360 : -300;            // the south-west and north-west corners
    if (s === 'MI') return lon < -87.6 && lat < 46.6 ? -360 : -300; // the four counties on the Wisconsin line
    if (s === 'TX') return lon < -104.9 ? -420 : -360;           // El Paso
    if (s === 'ND') return lon < -101.5 && lat < 47.5 ? -420 : -360;
    if (s === 'SD') return lon < -100.5 ? -420 : -360;
    if (s === 'NE') return lon < -101 ? -420 : -360;             // the Panhandle
    if (s === 'KS') return lon < -101.6 ? -420 : -360;
    if (s === 'ID') return lat > 45.6 ? -480 : -420;             // the north keeps Pacific time
    if (s === 'OR') return lon > -117.3 && lat < 44.5 ? -420 : -480;
    if (US_TZ[s] != null) return US_TZ[s];
  } else if (a.ctry === 'CA') {
    const s = a.sub;
    if (s === 'BC') return lon > -116.2 || (lat > 55 && lon > -123) ? -420 : -480; // the East Kootenays and the Peace River country
    if (s === 'ON') return lon < -90 ? -360 : -300;              // north-western Ontario
    if (s === 'NL') return lat < 52 && lon > -59.5 ? -210 : -240; // the island is half an hour ahead of Labrador
    if (s === 'NU') return lon > -85 ? -300 : lon > -102 ? -360 : -420;
    if (s === 'QC') return -300;
    if (CA_TZ[s] != null) return CA_TZ[s];
  } else if (CTRY_TZ[a.ctry] != null) return CTRY_TZ[a.ctry];
  return Math.round(lon / 15) * 60;
}
const tzCache = new Map();
export const tzOf = (a) => { let v = tzCache.get(a.id); if (v === undefined) { v = zoneOf(a); tzCache.set(a.id, v); } return v; };
/** the offsets games were saved with before real time zones (longitude, with Hawaii and Alaska by state): used once to keep every saved timetable at the local times its owner chose */
export const tzLegacy = (a) => (a.ctry === 'US' && a.sub === 'HI' ? -600 : a.ctry === 'US' && a.sub === 'AK' ? -540 : Math.round(a.lon / 15) * 60);
export const toLocal = (utcMin, a) => (((utcMin + tzOf(a)) % DAY) + DAY) % DAY;
export const toUtc = (localMin, a) => (((localMin - tzOf(a)) % DAY) + DAY) % DAY;
export const dayCount = (m) => { let n = 0; for (let i = 0; i < 7; i++) if (m & (1 << i)) n++; return n; };
export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const hasChain = (p) => !!(p.base && p.chain && p.chain.length);

export const minTurn = (air, model, blockH) => turnMinutes(air, model, blockH);

/** legs of a tail with times in UTC minutes counted from the start of its operating day (may exceed 1440) */
export function legsOf(air, p) {
  if (!hasChain(p)) return [];
  const m = ac(p.model), out = [];
  let from = p.base, t = p.dep0 ?? 0, prevBlockH = 0;
  for (let i = 0; i < p.chain.length; i++) {
    const to = p.chain[i];
    const blockH = blockHours(distance(from, to), m.speed), block = Math.round(blockH * 60);
    let turn = 0, hold = 0;
    if (i > 0) { turn = minTurn(air, p.model, Math.max(blockH, prevBlockH)); hold = Math.max(0, p.holds?.[i] || 0); t += turn + hold; }
    out.push({ i, from, to, dep: t, arr: t + block, block, blockH, turn, hold });
    t += block; from = to; prevBlockH = blockH;
  }
  return out;
}
/** minutes between the starts of consecutive operating days (1440 for daily) */
function dayGap(mask) {
  if ((mask & 127) === 127) return DAY;
  const days = []; for (let i = 0; i < 7; i++) if (mask & (1 << i)) days.push(i);
  if (!days.length) return 0;
  let g = 7; for (let i = 0; i < days.length; i++) { const d = (days[(i + 1) % days.length] - days[i] + 7) % 7 || 7; g = Math.min(g, d); }
  return g * DAY;
}
/** why this tail's timetable cannot be flown, or null */
export function chainProblem(air, p) {
  if (!hasChain(p)) return null;
  if (p.chain[p.chain.length - 1] !== p.base) return `does not return to its base ${p.base}`;
  const legs = legsOf(air, p), last = legs[legs.length - 1];
  const need = last.arr - legs[0].dep + minTurn(air, p.model, last.blockH);
  const gap = dayGap(p.days ?? 127);
  if (!gap) return 'has no operating days';
  if (need > gap) return (p.days ?? 127) === 127 ? `needs ${(need / 60).toFixed(1)} h but repeats every 24 h — fly it on alternate days or shorten it` : 'operating days are too close together for this rotation';
  return null;
}
export function tailStats(air, p) {
  const legs = legsOf(air, p); if (!legs.length) return { flights: 0, blockDay: 0, span: 0 };
  const n = dayCount(p.days ?? 127) / 7;
  let block = 0; for (const l of legs) block += l.block;
  return { flights: legs.length, blockDay: (block / 60) * n, span: (legs[legs.length - 1].arr - legs[0].dep) / 60 };
}

/** how attractive is a departure time (local minute of day)? */
export function todWeight(localDep, blockH) {
  const h = localDep / 60;
  if (h >= 6 && h < 22) return 1;
  if (blockH >= 4.5) return h >= 22 || h < 1.5 ? 0.95 : 0.7;   // overnight long haul is fine
  if (h >= 22 || (h >= 5 && h < 6)) return 0.7;
  return 0.35;
}

/** one-way flights per week on each airport pair by model: Map(pairKey -> Map(model -> flights)) */
export function pairFlights(air, activeOnly = null) {
  const by = new Map();
  for (const p of air.fleet) {
    if (!hasChain(p) || (activeOnly && !activeOnly(p))) continue;
    const n = dayCount(p.days ?? 127); let from = p.base;
    for (const to of p.chain) {
      const k = pairKey(from, to);
      const m = by.get(k) || by.set(k, new Map()).get(k);
      m.set(p.model, (m.get(p.model) || 0) + n);
      from = to;
    }
  }
  return by;
}
export const tailsOnPair = (air, a, b) => air.fleet.filter((p) => { if (!hasChain(p)) return false; let f = p.base; for (const to of p.chain) { if ((f === a && to === b) || (f === b && to === a)) return true; f = to; } return false; });

const DAY_END = 23 * 60 + 45; // local time by which a daily rotation should be home
const spanOK = (air, p) => !chainProblem(air, p);

/**
 * Add one round trip X–Y–X on a route, choosing a tail and a time automatically.
 * opts: { model, planeId }. Returns { ok, plane } or { ok:false, error }.
 */
/** would addRoundTrip succeed? (tries it and puts every timetable back) */
export function canAddRoundTrip(game, air, route, opts = {}) {
  const snap = air.fleet.map((p) => [p, p.base, p.dep0, p.chain, p.holds, p.days]);
  const copies = air.fleet.map((p) => [(p.chain || []).slice(), (p.holds || []).slice()]);
  let ok = false;
  try { ok = !!addRoundTrip(game, air, route, opts).ok; } finally { snap.forEach(([p, base, dep0, chain, holds, days], i) => { p.base = base; p.dep0 = dep0; p.chain = chain ? copies[i][0] : chain; p.holds = holds ? copies[i][1] : holds; p.days = days; }); }
  return ok;
}

export function addRoundTrip(game, air, route, opts = {}) {
  const hubby = (id) => (air.stations[id]?.type === 'hub' ? 2 : air.stations[id]?.type === 'focus' ? 1 : 0);
  const ends = hubby(route.a) >= hubby(route.b) ? [route.a, route.b] : [route.b, route.a];
  const usable = (p) => p.status === 'active' && (!opts.model || p.model === opts.model) && (!opts.planeId || p.id === opts.planeId) && (!opts.only || opts.only.has(p.id)) && (!p.lock || !!opts.planeId);
  // aircraft held back as spares are never picked automatically (naming a tail explicitly overrides this)
  const idleBy = {}; for (const p of air.fleet) if (p.status === 'active' && !hasChain(p)) idleBy[p.model] = (idleBy[p.model] || 0) + 1;
  const reserved = (p) => !opts.planeId && !hasChain(p) && idleBy[p.model] <= (air.spareTarget?.[p.model] || 0);
  let best = null;
  const consider = (p, trial, score) => { if (spanOK(air, trial) && (!best || score > best.score)) best = { p, trial, score }; };
  for (const p of air.fleet) {
    if (!usable(p)) continue;
    if (hasChain(p)) {
      if ((p.days ?? 127) !== 127) continue;
      // insert X-Y-X wherever the aircraft is at X (prefer the last visit: flights later in the day keep earlier connections intact)
      for (const [x, y] of [[ends[0], ends[1]], [ends[1], ends[0]]]) {
        const stops = [p.base, ...p.chain];
        for (let k = stops.length - 1; k >= 0; k--) {
          if (stops[k] !== x) continue;
          const chain = p.chain.slice(), holds = (p.holds || []).slice();
          while (holds.length < chain.length) holds.push(0);
          chain.splice(k, 0, y, x); holds.splice(k, 0, 0, 0);
          const trial = { ...p, chain, holds };
          const legs = legsOf(air, trial), base = ap(p.base);
          const endLocal = toLocal(legs[0].dep, base) + (legs[legs.length - 1].arr - legs[0].dep);
          if (endLocal > DAY_END + 90) continue;
          const lg = legs[k], w = todWeight(toLocal(lg.dep, ap(x)), lg.blockH) + todWeight(toLocal(legs[k + 1].dep, ap(y)), lg.blockH);
          consider(p, trial, w * 100 + 15 - (endLocal > DAY_END ? 40 : 0) + (x === ends[0] ? 3 : 0) + k * 0.1);
          break;
        }
      }
    } else if (!reserved(p)) {
      // idle tail: base it at the hub end (or the other end) and start a new rotation
      for (const base of ends) {
        const other = base === route.a ? route.b : route.a, a = ap(base), st = air.stations[base];
        const cands = st?.bankT?.length ? st.bankT.map((b) => toUtc(b + P.bankDepOffset, a)) : Array.from({ length: 21 }, (_, i) => toUtc(6 * 60 + i * 30 + (air.fleet.indexOf(p) % 3) * 10, a));
        for (const dep0 of cands) {
          const trial = { ...p, base, dep0, days: 127, chain: [other, base], holds: [0, 0] };
          const legs = legsOf(air, trial);
          let spread = 600;
          for (const q of air.fleet) if (q !== p && hasChain(q)) for (const l of legsOf(air, q)) if (l.from === base && l.to === other) { const dd = Math.abs((l.dep - dep0) % DAY); spread = Math.min(spread, dd, DAY - dd); }
          const w = todWeight(toLocal(dep0, a), legs[0].blockH) + todWeight(toLocal(legs[1].dep, ap(other)), legs[0].blockH);
          // also keep away from this base's other first departures so an unbanked station rolls through the day
          let crowd = 0; for (const q of air.fleet) if (q !== p && q.base === base && q.dep0 != null) { const dd = Math.abs(q.dep0 - dep0) % DAY; if (Math.min(dd, DAY - dd) < 20) crowd++; }
          consider(p, trial, w * 100 + Math.min(spread, 240) * 0.2 + (base === ends[0] ? 5 : 0) - toLocal(dep0, a) / 200 - (st?.bankT?.length ? 0 : crowd * 6));
        }
      }
    }
  }
  if (!best) return { ok: false, error: opts.planeId ? 'That aircraft cannot fit another round trip on this route.' : `No ${opts.model ? ac(opts.model).name : 'aircraft'} has room in its day for another ${route.a}–${route.b} round trip.` };
  const { p, trial } = best;
  p.base = trial.base; p.dep0 = trial.dep0; p.days = trial.days ?? 127; p.chain = trial.chain; p.holds = trial.holds;
  return { ok: true, plane: p };
}

/** remove one round trip on a pair from some tail (optionally of a model). Prefers the least attractive departure. */
export function removeRoundTrip(air, a, b, model = null) {
  let worst = null;
  for (const p of air.fleet) {
    if (!hasChain(p) || (model && p.model !== model)) continue;
    const stops = [p.base, ...p.chain], legs = legsOf(air, p);
    for (let k = 0; k + 2 < stops.length; k++) {
      if (stops[k] === stops[k + 2] && ((stops[k] === a && stops[k + 1] === b) || (stops[k] === b && stops[k + 1] === a))) {
        const w = todWeight(toLocal(legs[k].dep, ap(stops[k])), legs[k].blockH) + todWeight(toLocal(legs[k + 1].dep, ap(stops[k + 1])), legs[k].blockH) + (p.chain.length === 2 ? -0.5 : 0) + k * 0.001 + (p.lock ? 50 : 0); // a locked aircraft gives up a flight only when no other can
        if (!worst || w < worst.w) worst = { w, p, k };
      }
    }
  }
  if (!worst) return false;
  const { p, k } = worst;
  p.chain.splice(k, 2); if (p.holds) p.holds.splice(k, 2);
  if (!p.chain.length) clearTail(p);
  else if (p.holds) p.holds[0] = 0;
  return true;
}
export function clearTail(p) { p.base = null; p.chain = []; p.holds = []; p.dep0 = null; }
/** drop a pair from every chain (when a route is closed): removes X-Y-X detours, clears tails that cannot be repaired */
export function clearPairFromTails(air, a, b) {
  let guard = 0;
  while (removeRoundTrip(air, a, b) && guard++ < 500);
  for (const p of air.fleet) { if (!hasChain(p)) continue; let f = p.base; for (const to of p.chain) { if (pairKey(f, to) === pairKey(a, b)) { clearTail(p); break; } f = to; } }
}

/** default bank times (local minutes, "arrivals end at") for a hub */
export function defaultBanks(n) {
  const first = 6 * 60 + 30, last = 21 * 60;
  const out = [];
  for (let k = 0; k < n; k++) out.push(Math.round((first + (n === 1 ? 0 : (k * (last - first)) / (n - 1))) / 5) * 5);
  return out;
}

/**
 * Align schedules to banks at a hub. Bank times are local minutes at the hub at which arrivals end;
 * departures leave from bank + bankDepOffset. Arrivals/departures are staggered: at most `perSlot` per 5 minutes inside `window` minutes.
 * Holds are added at the hub (waiting for the departure wave) and at the previous stop (to arrive just in time).
 */
export function alignToBanks(game, air, hubId, opts = {}) {
  const st = air.stations[hubId]; const hub = ap(hubId);
  if (!st?.bankT?.length) return { moved: 0, off: 0 };
  const window = clamp(Number(opts.window) || Number(st.window) || 40, 15, 90), maxHold = 150;
  // size the waves to the traffic unless the player fixed it: enough 5-minute slots for every arrival if spread evenly over the banks
  let hubArr = 0; for (const p of air.fleet) if (hasChain(p)) { let f2 = p.base; for (const to of p.chain) { if (to === hubId) hubArr++; f2 = to; } }
  const auto = Math.max(2, Math.ceil((hubArr / st.bankT.length) * 1.25 / (window / 5)));
  const perSlot = clamp(opts.perSlot || Math.max(st.perSlot || 0, auto), 1, 12);
  st.perSlot = perSlot; st.window = window;
  const banks = []; for (let d = -1; d <= 2; d++) for (const b of st.bankT) banks.push(b + d * DAY);
  banks.sort((x, y) => x - y);
  const arrUse = new Map(), depUse = new Map();
  const slot = (use, bank, off) => { const k = `${((bank % DAY) + DAY) % DAY}|${off}`; return use.get(k) || 0; };
  const take = (use, bank, off) => { const k = `${((bank % DAY) + DAY) % DAY}|${off}`; use.set(k, (use.get(k) || 0) + 1); };
  // arrival offsets (minutes before the bank time) and departure offsets (after it), nearest first
  const arrOffs = [], depOffs = [];
  for (let o = 5; o <= window; o += 5) arrOffs.push(o);
  for (let o = P.bankDepOffset; o <= P.bankDepOffset + window; o += 5) depOffs.push(o);
  const hl = (utc) => utc + tzOf(hub); // hub-local continuous time
  let moved = 0, off = 0;
  const touching = air.fleet.filter((p) => hasChain(p) && (p.base === hubId || p.chain.includes(hubId)) && (p.days ?? 127) === 127);
  const locked = touching.filter((p) => p.lock).length;
  // locked aircraft keep their times: only the others are moved into the waves
  const tails = touching.filter((p) => !p.lock).sort((x, y) => (x.dep0 ?? 0) - (y.dep0 ?? 0));
  for (const p of tails) {
    const before = JSON.stringify([p.dep0, p.holds]);
    p.holds = p.chain.map(() => 0);
    const n = p.chain.length;
    for (let i = 0; i < n; i++) {
      let legs = legsOf(air, p), l = legs[i];
      if (l.from === hubId) {
        // leave in a departure wave: first free slot at or after the earliest possible departure
        const ready = hl(l.dep);
        let pick = null;
        for (const b of banks) { for (const o of depOffs) { const tt = b + o; if (tt >= ready && tt - ready <= maxHold && slot(depUse, b, o) < perSlot) { pick = { b, o, tt }; break; } } if (pick) break; }
        if (pick) { take(depUse, pick.b, pick.o); const delta = pick.tt - ready; if (i === 0) p.dep0 = (((p.dep0 + delta) % DAY) + DAY) % DAY; else p.holds[i] += delta; }
        else off++;
        legs = legsOf(air, p); l = legs[i];
      }
      if (l.to === hubId && i < n - 1) {
        // arrive just before a bank closes: delay the departure from the previous stop
        const arr = hl(l.arr);
        let pick = null;
        for (const b of banks) { if (b < arr) continue; for (const o of arrOffs) { const tt = b - o; if (tt >= arr && tt - arr <= maxHold && slot(arrUse, b, o) < perSlot) { pick = { b, o, tt }; break; } } if (pick) break; }
        if (pick) { take(arrUse, pick.b, pick.o); const delta = pick.tt - arr; if (i === 0) p.dep0 = (((p.dep0 + delta) % DAY) + DAY) % DAY; else p.holds[i] += delta; }
        else off++;
      }
    }
    // never leave a rotation that no longer fits its day: fall back to no holds
    if (chainProblem(air, p)) { p.holds = p.chain.map(() => 0); if (chainProblem(air, p)) { const [d0] = JSON.parse(before); p.dep0 = d0; } off++; }
    if (JSON.stringify([p.dep0, p.holds]) !== before) moved++;
  }
  return { moved, off, locked };
}
export function clearHolds(air, hubId = null) {
  let n = 0;
  for (const p of air.fleet) if (hasChain(p) && (!hubId || p.base === hubId || p.chain.includes(hubId))) { if ((p.holds || []).some((h) => h > 0)) n++; p.holds = p.chain.map(() => 0); }
  return n;
}

/**
 * All flights of an airline on a typical day: [{ from, to, dep, arr (UTC minutes of day; arr may exceed 1440), w, model, planeId, blockH, reg }]
 * `isActive(plane)` filters grounded aircraft; regional flights are passed in ready-made.
 */
export function dailyFlights(air, isActive = null, regional = null) {
  const out = [];
  for (const p of air.fleet) {
    if (!hasChain(p) || (isActive && !isActive(p)) || chainProblem(air, p)) continue;
    const w = dayCount(p.days ?? 127) / 7;
    for (const l of legsOf(air, p)) out.push({ from: l.from, to: l.to, dep: ((l.dep % DAY) + DAY) % DAY, arr: (((l.dep % DAY) + DAY) % DAY) + l.block, w, model: p.model, planeId: p.id, blockH: l.blockH, reg: false, turnAfter: null });
  }
  if (regional) for (const f of regional) out.push(f);
  return out;
}

/** peak number of gates in use at each airport on a typical day (aircraft parked for hours are towed off the gate) */
export function gatePeaks(air, flights, legsByPlane) {
  const ev = new Map(); // apId -> [[time, +w/-w]]
  const add = (apId, s, e, w) => { const a = ev.get(apId) || ev.set(apId, []).get(apId); const dur = Math.min(Math.max(e - s, 5), DAY - 1); s = ((s % DAY) + DAY) % DAY; e = s + dur; a.push([s, w], [Math.min(e, DAY), -w]); if (e > DAY) a.push([0, w], [e - DAY, -w]); };
  const G = P.gateDwell;
  for (const [p, legs] of legsByPlane) {
    const w = ac(p.model).cat === 'WB' ? P.wideGateUse : 1;
    for (let i = 0; i < legs.length; i++) {
      const l = legs[i], nxt = legs[i + 1];
      const until = nxt ? nxt.dep : legs[0].dep + DAY; // overnight at base until tomorrow's first departure
      const ground = until - l.arr;
      if (ground <= G * 2 + 20) add(l.to, l.arr, until, w);
      else { add(l.to, l.arr, l.arr + G, w); add(l.to, until - G, until, w); }
    }
  }
  for (const f of flights) if (f.reg) { add(f.to, f.arr, f.arr + 25, P.regionalGateUse); add(f.from, f.dep - 25, f.dep, P.regionalGateUse); }
  const peaks = {};
  for (const [apId, a] of ev) {
    a.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    let cur = 0, peak = 0; for (const [, d] of a) { cur += d; if (cur > peak) peak = cur; }
    peaks[apId] = Math.ceil(peak - 1e-6);
  }
  return peaks;
}

/**
 * Connections at a station from the real timetable: Map("fromApIdx|toApIdx" -> { n: quality-weighted connections per day, lay: average layover hours }).
 * An arriving flight connects to the first departure to each other city that leaves between the minimum connecting time and maxWait.
 */
export function connectionsAt(flights, apId, mct, maxWait, idxOf) {
  const arrs = [], deps = [];
  for (const f of flights) { if (f.to === apId) arrs.push(f); if (f.from === apId) deps.push(f); }
  const out = new Map();
  if (!arrs.length || !deps.length) return out;
  const depsByTo = new Map();
  for (const d of deps) (depsByTo.get(d.to) || depsByTo.set(d.to, []).get(d.to)).push(d);
  for (const list of depsByTo.values()) list.sort((x, y) => x.dep - y.dep);
  for (const a of arrs) {
    const ta = a.arr % DAY;
    for (const [to, list] of depsByTo) {
      if (to === a.from) continue;
      let best = null;
      for (const d of list) { let wait = d.dep - ta; if (wait < mct) wait += DAY; if (wait >= mct && wait <= maxWait && (!best || wait < best.wait)) best = { wait, d }; }
      if (!best) continue;
      const q = best.wait <= 75 ? 1 : 1 - 0.55 * ((best.wait - 75) / Math.max(1, maxWait - 75));
      const k = `${idxOf(a.from)}|${idxOf(to)}`;
      const e = out.get(k) || out.set(k, { n: 0, lay: 0, raw: 0 }).get(k);
      const w = Math.min(a.w, best.d.w);
      e.n += q * w; e.raw += w; e.lay += (best.wait / 60) * w;
    }
  }
  for (const e of out.values()) e.lay = e.raw > 0 ? e.lay / e.raw : 1.5;
  return out;
}
