// Macro and local events: demand multipliers, capacity caps, costs, groundings, used-market dumps.
import { W, HIST } from './world.js';
import { ymToT, rngRange, rngNext, rngInt, rngPick, clamp, tOf, yearOf, fmtT } from './util.js';

const DUMP_ALIAS = { D10: 'DC101', D13: 'DC103', DC86: 'DC861', DC87: 'DC871', B76E: 'B762ER', DC10: 'DC101' };

/** Build the per-game event schedule (applies Echoes jitter). */
export function buildSchedule(game) {
  const mode = game.settings.eventMode; // 'echoes' | 'historical' | 'calm'
  const rng = { seed: game.seed ^ 0x5eed };
  const out = [];
  for (const e of HIST.EVENTS) {
    let start = ymToT(e.start), mag = 1;
    const shock = e.kind === 'shock';
    if (shock && mode === 'calm') continue;
    if (shock && mode === 'echoes') {
      start += rngInt(rng, -24, 24); mag = rngRange(rng, 0.7, 1.3);
      if (start < 3) start = 3 + rngInt(rng, 0, 12);
    }
    const adj = (m) => (m == null ? 1 : 1 + (m - 1) * mag);
    out.push({ id: e.id, title: e.title, text: e.text, kind: e.kind, start, months: e.months, scope: e.scope,
      biz: clamp(adj(e.demandBiz), 0.03, 2), leis: clamp(adj(e.demandLeis), 0.03, 2), costMult: e.costMult || null,
      cap: e.capacityCap ?? null, ground: e.groundTypes || null, shifted: start !== ymToT(e.start) });
  }
  // random shocks for the open future (2026+) and a few extra in echoes mode
  const first = tOf(2026, 0), last = tOf(2031, 11);
  let t = first + rngInt(rng, 6, 30);
  while (t < last && mode !== 'calm') {
    const kinds = [
      { title: 'Economic slowdown', biz: 0.9, leis: 0.94, months: 18, text: 'A mild recession trims travel budgets; business demand falls about 10% and recovers over a year and a half.' },
      { title: 'Oil supply shock', biz: 0.97, leis: 0.95, months: 10, fuel: 1.35, text: 'A supply disruption sends jet fuel up by a third for most of a year.' },
      { title: 'Travel boom', biz: 1.04, leis: 1.08, months: 12, text: 'Consumer confidence is high and leisure travel runs about 8% above trend for a year.' },
      { title: 'Financial market scare', biz: 0.88, leis: 0.95, months: 14, text: 'Credit markets seize up; corporate travel is cut about 12% and recovers over a year.' },
    ];
    const k = rngPick(rng, kinds);
    out.push({ id: `rnd-${t}`, title: k.title, text: k.text, kind: 'shock', start: t, months: k.months, scope: 'ALL', biz: k.biz, leis: k.leis,
      costMult: k.fuel ? { fuel: k.fuel } : null, cap: null, ground: null });
    t += rngInt(rng, 14, 40);
  }
  out.sort((a, b) => a.start - b.start);
  return out;
}

const inScope = (scope, m) => {
  if (scope === 'ALL') return true;
  if (scope.regions) return scope.regions.includes(m.region);
  if (scope.countries) return scope.countries.includes(m.ctry);
  if (scope.airports) return m.airports.some((i) => scope.airports.includes(W.airports[i].id));
  return false;
};

/** Everything the turn needs to know about events active at t. */
export function eventsAt(game, t) {
  const active = [];
  let gB = 1, gL = 1, fuel = 1, security = 0, insurance = 1;
  const caps = new Map(); const ground = new Set(); const started = [];
  for (const e of game.schedule) {
    if (t < e.start || t >= e.start + e.months) continue;
    const k = e.months <= 1 ? 1 : 1 - (t - e.start) / e.months; // linear recovery
    const b = 1 + (e.biz - 1) * k, l = 1 + (e.leis - 1) * k;
    if (t === e.start) started.push(e);
    if (e.costMult) {
      if (e.costMult.fuel) fuel *= 1 + (e.costMult.fuel - 1) * k;
      if (e.costMult.security) security += e.costMult.security;
      if (e.costMult.insurance) insurance *= 1 + (e.costMult.insurance - 1) * k;
    }
    if (e.cap != null && e.scope.airports) for (const a of e.scope.airports) caps.set(a, Math.min(caps.get(a) ?? 1, e.cap + (1 - e.cap) * (1 - k) * 0.8));
    if (e.ground) for (const g of e.ground) ground.add(g);
    if (b === 1 && l === 1) continue;
    if (e.scope === 'ALL') { gB *= b; gL *= l; continue; }
    const mask = new Uint8Array(W.M);
    for (const m of W.metros) if (inScope(e.scope, m)) mask[m.idx] = 1;
    active.push({ mask, b, l });
  }
  // security fees become a permanent part of the cost base after 2002
  if (yearOf(t) >= 2002 && security === 0) security = 2.5;
  const evMult = (mi, mj) => {
    let b = gB, l = gL;
    for (const a of active) if (a.mask[mi] || a.mask[mj]) { b *= a.b; l *= a.l; }
    return [b, l];
  };
  return { evMult, fuel, security, insurance, caps, ground, started, globalB: gB, globalL: gL };
}

/** used-market dump events starting at t */
export function dumpsAt(game, t) {
  const out = [];
  for (const d of HIST.USED_DUMPS) {
    let dt = ymToT(d.ym) + (game.dumpShift?.[d.ym] || 0);
    if (dt !== t) continue;
    const types = {};
    for (const [k, v] of Object.entries(d.types)) { const id = DUMP_ALIAS[k] || k; if (W.acById.has(id)) types[id] = (types[id] || 0) + v; }
    out.push({ ...d, types });
  }
  return out;
}

export function fuelNoiseStep(game) {
  // mean-reverting random walk on top of history (none in historical mode)
  if (game.settings.eventMode === 'historical') { game.world.fuelNoise = 1; return; }
  const z = (rngNext(game) + rngNext(game) + rngNext(game) - 1.5) * 0.07;
  const cur = Math.log(game.world.fuelNoise || 1);
  game.world.fuelNoise = Math.exp(clamp(cur * 0.94 + z, -0.45, 0.45));
}
export { fmtT };
