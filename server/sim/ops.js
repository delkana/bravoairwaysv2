// Operations: what actually flies this month, from the tail timetables. Shared by the turn and the planner.
import { ap, ac, regionalType, blockHours, distance } from './world.js';
import { P } from './params.js';
import { clamp, yearOf } from './util.js';
import { apAt } from './eras.js';
import { routeLegal, aircraftFits, slotControlled, needsRights, fareBounds, REG_T, allianceList } from './rules.js';
import { resolveCfg, cfgSeats } from './cabins.js';
import { serviceScore, leisureBonus, ffpPull, ffpAward, bagBias, bagBiasBiz, buyDown, loungeFit } from './policy.js';
import { hasChain, chainProblem, legsOf, dayCount, pairKey, toUtc, toLocal, todWeight, gatePeaks, connectionsAt, DAY } from './sched.js';

const SECONDARY = new Set(['DAL', 'MDW', 'SNA', 'BUR', 'LGB', 'YTZ', 'HOU', 'OAK']);
export const isConstrained = (a) => (a.ctry === 'US' || a.ctry === 'CA') && (a.hub === 'L' || a.slot || SECONDARY.has(a.id));
export const capScaleOf = (game, a) => (a.ctry === 'CA' ? game.world.capCA : a.ctry === 'US' ? game.world.capUS : Math.max(game.world.capUS, game.world.capCA));
/** pools only grow: the high-water mark is remembered per airport */
export function gatePool(game, a) {
  const v = Math.max(2, Math.round(apAt(a.id, game.t).gates * capScaleOf(game, a)));
  const hw = game.poolHW || (game.poolHW = {});
  if (!(hw[a.id] >= v)) hw[a.id] = v;
  return hw[a.id];
}
export const slotPool = (game, a) => Math.max(4, gatePool(game, a) * 5);
export function rmAt(t) { const y = yearOf(t); let r = P.rm[0]; for (const x of P.rm) if (y >= x.from) r = x; return r; }
export function gatesHeldByOthers(game, apId, exceptId) { let n = 0; for (const o of game.airlines) if (o.id !== exceptId && !o.dead) n += o.stations[apId]?.gates || 0; return n; }
export function slotsHeld(game, apId) { let n = 0; for (const o of game.airlines) if (!o.dead) n += o.slots[apId] || 0; return n; }
export function rightsHeld(game, apId, ctry) { let n = 0; for (const o of game.airlines) if (!o.dead && o.ctry === ctry) n += o.rights[apId] || 0; return n; }
export const stationRank = (air, id) => (air.stations[id]?.type === 'hub' ? 2 : air.stations[id]?.type === 'focus' ? 1 : 0);
export const isRegModel = (m) => typeof m === 'string' && /^R\d+$/.test(m);

/** Is the aircraft usable this month? */
export function planeActive(game, p, ev, air, t) {
  if (p.status !== 'active') return false;
  if (ev.ground.has(p.model)) return false;
  if (p.groundT === t) return false; // grounded for inspection after a maintenance finding
  const m = ac(p.model);
  if (m.stage === 2 && !p.hush && t >= (air.ctry === 'CA' ? REG_T.stage3CA : REG_T.stage3US)) return false;
  return true;
}

/** make sure a route record exists for every airport pair flown by a tail */
export function syncRoutes(game, air, t = game.t) {
  const have = new Map(air.routes.map((r) => [pairKey(r.a, r.b), r]));
  for (const p of air.fleet) {
    if (!hasChain(p)) continue;
    let from = p.base;
    for (const to of p.chain) {
      const k = pairKey(from, to);
      if (!have.has(k) && from !== to) {
        const r = { id: `r${(game.seq = (game.seq || 0) + 1).toString(36)}`, a: from, b: to, d: distance(from, to), reg: [], pL: 1, pB: 1, auto: true, openT: t,
          goodwill: !!(air.founding?.established && t <= air.founding.untilT), hist: [], stat: null };
        air.routes.push(r); have.set(k, r);
      }
      from = to;
    }
  }
  for (const r of air.routes) for (const end of [r.a, r.b]) if (!air.stations[end]) air.stations[end] = { type: 'station', gates: 0, since: t };
}

/** synthetic timetable for flying that has no tails: regional lines and planner what-ifs. Round trips from the higher-ranked end. */
function synthFlights(air, route, type, weekly, model, reg) {
  const out = []; if (!(weekly > 0)) return out;
  const hubId = stationRank(air, route.a) >= stationRank(air, route.b) ? route.a : route.b, other = hubId === route.a ? route.b : route.a;
  const hub = ap(hubId), st = air.stations[hubId];
  const n = Math.max(1, Math.round(weekly / 7)), w = weekly / 7 / n;
  const blockH = blockHours(route.d ?? (route.d = distance(route.a, route.b)), type.speed), block = Math.round(blockH * 60);
  const turn = reg ? 25 : 45;
  const banks = st?.bankT?.length ? st.bankT.slice().sort((x, y) => x - y) : null;
  for (let j = 0; j < n; j++) {
    let depL, backArrL;
    if (banks) {
      const b = banks[Math.floor(((j + 0.5) * banks.length) / n) % banks.length];
      depL = b + P.bankDepOffset + 5 * (j % 3);
      const ready = depL + 2 * block + turn;
      const nb = banks.find((x) => x - 10 >= ready);
      backArrL = nb != null && nb - 10 - ready <= 150 ? nb - 10 : ready;
    } else {
      depL = 6 * 60 + 30 + Math.round(((j + 0.5) * 14 * 60) / n);
      backArrL = depL + 2 * block + turn;
    }
    const dep = toUtc(((depL % DAY) + DAY) % DAY, hub), back = toUtc((((backArrL - block) % DAY) + DAY) % DAY, hub);
    out.push({ from: hubId, to: other, dep, arr: dep + block, w, model, planeId: null, blockH, reg });
    out.push({ from: other, to: hubId, dep: back, arr: back + block, w, model, planeId: null, blockH, reg });
  }
  return out;
}

/**
 * Compute what one airline operates in month t.
 * Returns { rows, deps:{raw}, gatesNeed, conn: Map(apIdx -> Map), flights, completion, notes, spares, cancelledTails, util, avgHold, nTails }
 *   rows: [{ route, lines:[{ line:{model,freq,cfg}, g:{type,reg,block,d}, eff, seats }], freq, qf, seats, block, turboprop, premSeats }]
 */
/**
 * The idle aircraft that flies a grounded aircraft's timetable: one of the same type if any, else a sister of the same family
 * that can fly every leg (the nearest in seats). Returns the aircraft from `pool`, or null.
 */
export function coverFor(air, p, pool, t) {
  const same = pool.find((q) => q.model === p.model); if (same) return same;
  const m = ac(p.model), fam = m?.family; if (!fam) return null;
  const sis = pool.filter((q) => ac(q.model)?.family === fam); if (!sis.length) return null;
  const legs = legsOf(air, p);
  return sis.filter((q) => legs.every((l) => aircraftFits(q.model, l.from, l.to, t, true, air.ctry).ok))
    .sort((x, y) => Math.abs(ac(x.model).seats - m.seats) - Math.abs(ac(y.model).seats - m.seats))[0] || null;
}

export function computeOps(game, air, ev, t = game.t, opts = {}) {
  const notes = [];
  // ---- which tails fly ----
  const spares = {}, down = [], idle = [];
  for (const p of air.fleet) {
    const act = planeActive(game, p, ev, air, t);
    if (act && !hasChain(p)) { spares[p.model] = (spares[p.model] || 0) + 1; idle.push(p); }
    if (!act && hasChain(p) && p.status !== 'sold') down.push(p);
  }
  // a spare of the same type covers first; then a sister of the same family that can fly the timetable (with its own seats)
  const sub = new Map(); let cancelledTails = 0;
  const take = (p, q) => { sub.set(p.id, q); idle.splice(idle.indexOf(q), 1); };
  for (const p of down) { const q = idle.find((x) => x.model === p.model); if (q) take(p, q); }
  for (const p of down) {
    if (sub.has(p.id)) continue;
    const q = coverFor(air, p, idle, t);
    if (q) take(p, q);
    else { cancelledTails++; notes.push({ text: `${ac(p.model).name} ${p.reg || ''} is out of service and no spare of its type or a sister type is free: its flights are cancelled this month.` }); }
  }
  const operating = (p) => planeActive(game, p, ev, air, t) || sub.has(p.id);
  const legsByPlane = new Map();
  let blockMin = 0, nTails = 0, holdMin = 0, nTurns = 0;
  for (const p of air.fleet) {
    if (!hasChain(p)) continue;
    const prob = chainProblem(air, p);
    if (prob) { notes.push({ text: `${p.reg || ac(p.model).name}: timetable ${prob}. It is not flying.` }); continue; }
    if (!operating(p)) continue;
    const legs = legsOf(air, p);
    let bad = null;
    for (const l of legs) { const fit = aircraftFits(p.model, l.from, l.to, t, true, air.ctry); const rl = routeLegal(air.ctry, l.from, l.to, t); if (!fit.ok || !rl.ok) { bad = `${l.from}–${l.to} cannot be flown (${fit.reason || rl.reason})`; break; } }
    if (bad) { notes.push({ text: `${p.reg || ac(p.model).name}: ${bad}` }); continue; }
    legsByPlane.set(p, legs);
    const wk = dayCount(p.days ?? 127) / 7; nTails += 1;
    for (const l of legs) { blockMin += l.block * wk; if (l.i > 0) { holdMin += l.hold; nTurns++; } }
  }
  // ---- flights of a typical day ----
  const routeByPair = new Map(air.routes.map((r) => [pairKey(r.a, r.b), r]));
  const flights = [];
  const agg = new Map(); // route.id -> Map(model -> { n one-way flights/week, g })
  const qf = new Map();  // route.id -> departures for the attractiveness-weighted frequency
  const year = yearOf(t), gen = air.pol.premiumGen || 1;
  const defCfg = (model, type) => resolveCfg(type, air.cfg[model] || 'std', year, gen);
  const addAgg = (r, model, type, reg, n, blockH, cfg) => {
    const m = agg.get(r.id) || agg.set(r.id, new Map()).get(r.id);
    const x = m.get(model) || m.set(model, { n: 0, seats: 0, F: 0, J: 0, W: 0, g: { type, reg, block: blockH, d: r.d ?? (r.d = distance(r.a, r.b)) } }).get(model);
    x.n += n;
    if (reg) x.seats += n * type.seats; else { x.seats += n * cfgSeats(cfg); x.F += n * (cfg.F || 0); x.J += n * (cfg.J || 0); x.W += n * (cfg.W || 0); x.dense = (x.dense || 0) + (cfg.dense ? n * (cfg.Y || 0) : 0); }
  };
  const addQ = (r, f) => { const a = qf.get(r.id) || qf.set(r.id, []).get(r.id); a.push({ from: f.from, dep: f.dep, w: f.w, tw: todWeight(toLocal(f.dep, ap(f.from)), f.blockH) }); };
  for (const [p, legs] of legsByPlane) {
    const fly = sub.get(p.id) || p, model = fly.model; // a covering spare flies the timetable with its own type and cabin
    const w = dayCount(p.days ?? 127) / 7, type = ac(model);
    const cfg = fly.cfg && typeof fly.cfg === 'object' ? fly.cfg : defCfg(model, type);
    for (const l of legs) {
      const r = routeByPair.get(pairKey(l.from, l.to)); if (!r || r.susp) continue;
      const dep = ((l.dep % DAY) + DAY) % DAY;
      const f = { from: l.from, to: l.to, dep, arr: dep + l.block, w, model, planeId: p.id, blockH: l.blockH, reg: false };
      flights.push(f); addAgg(r, model, type, false, w * 7, l.blockH, cfg); addQ(r, f);
    }
  }
  for (const r of air.routes) {
    if (r.susp) continue;
    const legal = routeLegal(air.ctry, r.a, r.b, t);
    if (!legal.ok) { if ((r.reg || []).length || agg.has(r.id)) notes.push({ route: r.id, text: `${r.a}–${r.b} cannot operate: ${legal.reason}` }); agg.delete(r.id); continue; }
    r.rightsAt = legal.rightsAt || null;
    const minRwy = Math.min(ap(r.a).rwy, ap(r.b).rwy);
    for (const ln of [...(r.reg || []), ...(r.plan || [])]) {
      const reg = isRegModel(ln.model);
      const type = reg ? regionalType(Number(ln.model.slice(1)), t, minRwy) : ac(ln.model);
      if (!type || !(ln.freq > 0)) continue;
      for (const f of synthFlights(air, r, type, ln.freq, ln.model, reg)) { flights.push(f); addQ(r, f); }
      addAgg(r, ln.model, type, reg, ln.freq * 2, blockHours(r.d ?? distance(r.a, r.b), type.speed), reg ? null : defCfg(ln.model, type));
    }
  }
  // ---- airport limits ----
  const raw = {};
  for (const f of flights) raw[f.from] = (raw[f.from] || 0) + f.w;
  const gatesNeed = gatePeaks(air, flights, legsByPlane);
  const scaleAt = {};
  if (!opts.noLimits) for (const apId of Object.keys(raw)) {
    const a = ap(apId); let f = 1; const st = air.stations[apId];
    if ((a.ctry === 'US' || a.ctry === 'CA') && slotControlled(a, t)) {
      const have = air.slots[apId] || 0;
      if (raw[apId] > have + 0.01) { f = Math.min(f, have / raw[apId]); notes.push({ ap: apId, text: `${apId}: only ${have} slots for ${raw[apId].toFixed(1)} daily departures — the excess is cancelled.` }); }
    }
    if (a.ctry !== air.ctry && needsRights(air.ctry, a, t)) {
      const have = air.rights[apId] || 0;
      if (raw[apId] > have + 0.01) { f = Math.min(f, have / raw[apId]); notes.push({ ap: apId, text: `${apId}: bilateral rights for ${have} daily flights, ${raw[apId].toFixed(1)} scheduled — the excess is cancelled.` }); }
    }
    if (isConstrained(a)) {
      const have = st?.gates || 0, need = gatesNeed[apId] || 0;
      if (need > have) { f = Math.min(f, have / Math.max(1, need)); notes.push({ ap: apId, text: `${apId}: the timetable needs ${need} gates at its peak but you hold ${have} — flights are being cancelled.` }); }
    }
    const cap = ev.caps.get(apId);
    if (cap != null && cap < 1) f = Math.min(f, cap);
    if (f < 1) scaleAt[apId] = Math.max(0, f);
  }
  const strike = air.strike ? (air.strike.group === 'pilots' ? 0 : 0.4) : 1;
  // ---- rows ----
  const rows = [];
  for (const r of air.routes) {
    const m = agg.get(r.id); if (!m) continue;
    const f = Math.min(scaleAt[r.a] ?? 1, scaleAt[r.b] ?? 1) * strike;
    const lines = []; let freq = 0, seats = 0, block = 0, prop = true, prem = 0, wide = 0, dense = 0; const cab = { F: 0, J: 0, W: 0 };
    for (const [model, x] of m) {
      const eff = (x.n / 2) * (x.g.reg && !air.pol.regionalOwned && strike < 1 ? f / strike : f); // weekly round trips (contract regionals fly through your strikes)
      const s = x.seats / x.n, pF = x.F / x.n, pJ = x.J / x.n, pW = x.W / x.n;
      lines.push({ line: { model, freq: x.n / 2, seats: s, premShare: s > 0 ? (pF * 2 + pJ * 1.5 + pW * 0.3) / s : 0 }, g: x.g, eff, seats: s, req: x.n / 2 });
      freq += eff; seats += eff * s; block += eff * x.g.block;
      if (!(x.g.reg && !x.g.type.jet)) prop = false;
      cab.F += eff * pF; cab.J += eff * pJ; cab.W += eff * pW; prem += eff * (pF + pJ); dense += eff * ((x.dense || 0) / x.n);
      if (!x.g.reg && x.g.type.cat === 'WB') wide += eff;
    }
    // attractiveness-weighted frequency: bad hours count less, and flights bunched within 40 minutes add little
    let q = 0; const list = (qf.get(r.id) || []).slice().sort((x, y) => (x.from < y.from ? -1 : x.from > y.from ? 1 : x.dep - y.dep));
    for (let i = 0; i < list.length; i++) { const cur = list[i], prev = list[i - 1]; const bunched = prev && prev.from === cur.from && cur.dep - prev.dep < 40; q += cur.w * cur.tw * (bunched ? 0.6 : 1); }
    const qfW = ((q * 7) / 2) * f;
    rows.push({ route: r, lines, rightsAt: r.rightsAt, freq, qf: Math.max(qfW, freq * 0.3), seats: freq > 0 ? seats / freq : 0, block: freq > 0 ? block / freq : 0, turboprop: prop, premSeats: freq > 0 ? prem / freq : 0, wide: wide > freq / 2, denseShare: seats > 0 ? dense / seats : 0,
      cab: freq > 0 ? { F: cab.F / freq, J: cab.J / freq, W: cab.W / freq } : { F: 0, J: 0, W: 0 } });
  }
  // ---- connections from the real timetable ----
  const conn = new Map();
  const idxOf = (id) => ap(id).idx;
  for (const [apId, st] of Object.entries(air.stations)) {
    if (st.type !== 'hub' && st.type !== 'focus') continue;
    const k = st.type === 'hub' ? 'hub' : 'focus';
    const m = connectionsAt(flights, apId, P.mct[k], P.maxWait[k], idxOf);
    if (m.size) conn.set(ap(apId).idx, m);
  }
  const nAct = air.fleet.filter((p) => planeActive(game, p, ev, air, t)).length;
  const util = nAct ? blockMin / 60 / nAct : 0; // block hours per aircraft per day across the active fleet
  const completion = clamp(0.988 - (nTails + cancelledTails ? (cancelledTails / (nTails + cancelledTails)) * 0.5 : 0), 0.6, 0.995);
  return { rows, deps: { raw, w: gatesNeed }, gatesNeed, conn, flights, completion, notes, spares, idle, cancelledTails, util, avgHold: nTurns ? holdMin / nTurns : 0, nTails };
}

/** Build the demand-sim inputs for all airlines. Returns { legs, alInfo, legRef: [{ai, row}] } */
export function buildDemandInputs(game, opsByAir, t = game.t) {
  const legs = [], legRef = [], alInfo = [];
  const live = game.airlines;
  const idxOf = new Map(live.map((a, i) => [a.id, i]));
  const alliances = allianceList();
  live.forEach((air, ai) => {
    const ops = opsByAir[ai];
    const lounge = new Map(), stQ = new Map();
    for (const [apId, st] of Object.entries(air.stations)) {
      const idx = ap(apId).idx;
      if (st.type === 'hub' || st.type === 'focus') stQ.set(idx, st.type === 'hub' ? 1 : 0.6);
      const fit = loungeFit(st); if (fit > 0) lounge.set(idx, 0.09 * fit);
    }
    const partners = new Set();
    for (const id of air.codeshares || []) if (idxOf.has(id)) partners.add(idxOf.get(id));
    let allianceHubs = null;
    if (air.alliance) {
      const al = alliances.find((x) => x.id === air.alliance);
      if (al) allianceHubs = new Set(al.hubs.map((h) => ap(h).idx));
      live.forEach((o, oi) => { if (oi !== ai && o.alliance === air.alliance && !o.dead) partners.add(oi); });
    }
    const bd = buyDown(air);
    const ffpAge = air.ffp.since != null ? clamp((t - air.ffp.since) / 24, 0.2, 1) : 0;
    alInfo.push({
      rep: air.rep, service: serviceScore(air), ontime: air.ontime, leisBonus: leisureBonus(air), bizFareBias: bagBiasBiz(air, t),
      connAdj: 0, ffpPull: ffpPull(air) * ffpAge,
      attract: 1 + (air.labor.staff.morale - 50) * 0.0015,
      depShare: new Map(Object.entries(air.metroShare || {}).map(([k, v]) => [Number(k), v])),
      lounge, conn: ops?.conn || new Map(), stQ, partners, allianceHubs, leisFareBias: bagBias(air, t),
    });
    if (air.dead || !ops) return;
    const rm = rmAt(t);
    const award = ffpAward(air) * ffpAge;
    const premGen = 0.7 + 0.2 * (air.pol.premiumGen || 1);
    for (const row of ops.rows) {
      if (row.freq <= 0) continue;
      const r = row.route;
      const [lo, hi] = fareBounds(air.ctry, r.a, r.b, t);
      legs.push({
        al: ai, a: ap(r.a).idx, b: ap(r.b).idx, freq: row.freq, qf: row.qf, seats: row.seats,
        capLF: rm.lf * (1 - award), prot: rm.prot,
        fareL: clamp(r.pL, lo, hi), fareB: clamp(r.pB, lo, hi) * (1 - bd) + clamp(r.pL, lo, hi) * 0.5 * bd, pL: clamp(r.pL, lo, hi), pB: clamp(r.pB, lo, hi),
        comfB: -(P.denseBiz * row.denseShare) - (row.premSeats < 1 && !row.turboprop ? P.noPremiumBiz : 0), comfL: -P.denseLeis * row.denseShare,
        block: row.block, turboprop: row.turboprop, age: r.goodwill || r._draft ? 99 : t - r.openT, // drafts are judged at maturity, not during ramp-up
        premium: row.seats > 0 && row.premSeats / row.seats > 0.04 ? premGen : 0,
      });
      legRef.push({ ai, row });
    }
  });
  return { legs, alInfo, legRef };
}
