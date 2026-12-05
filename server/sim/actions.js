// Player actions: validate and apply. Every action returns { ok, error?, message?, warnings? }.
import { W, ap, ac, cpi, baseRate, distance, regionalType, HIST } from './world.js';
import { P } from './params.js';
import { clamp, yearOf, money, fmtT, ymToT } from './util.js';
import { routeLegal, aircraftFits, slotControlled, allianceList, fareBounds } from './rules.js';
import { computeOps, syncRoutes, isConstrained, isRegModel, stationRank, gatePool } from './ops.js';
import { eventsAt } from './events.js';
import { foundAirline, draftNetwork, grantFounding, airlineIdent, cleanLivery, seedRoi } from './state.js';
import { addRoundTrip, removeRoundTrip, clearPairFromTails, clearTail, hasChain, chainProblem, legsOf, toUtc, defaultBanks, alignToBanks, clearHolds, pairKey, dayCount } from './sched.js';
import { placeOrder, takeLoan, disposePlane, saleLeaseback, hushkit, convert, addListing, nid, lessorCap } from './market.js';
import { aircraftValue, newPrice, totalDebt, creditSpread, loanPayment } from './econ.js';
import { checkCfg, resolveCfg, cabinPresets } from './cabins.js';
import { setPolicyValue, LIMITS, IFE, hasLounge } from './policy.js';
import { proposeLabor, windowOf } from './labor.js';
import { bidError, slotAppraisal, rightAppraisal } from './docket.js';
import { apAt } from './eras.js';

const fail = (error) => ({ ok: false, error });
const done = (message, extra = {}) => ({ ok: true, message, ...extra });
const inLobby = (game) => game.phase === 'lobby';
const founding = (game, air) => inLobby(game) || (air.founding && game.t <= air.founding.untilT);

/** after any timetable change: create missing routes/stations, hand out founding allowances, report what is short */
export function afterSchedule(game, air, keepUndo = false) {
  if (!keepUndo) { air.alignUndo = null; air.draftUndo = null; }
  syncRoutes(game, air);
  const ops = computeOps(game, air, eventsAt(game, game.t), game.t, { noLimits: true });
  const got = grantFounding(game, air, ops);
  leaseGatesNow(game, air, ops);
  const warnings = [];
  for (const apId of Object.keys(ops.deps.raw)) {
    const a = ap(apId);
    if ((a.ctry === 'US' || a.ctry === 'CA') && slotControlled(a, game.t) && ops.deps.raw[apId] > (air.slots[apId] || 0) + 0.01) warnings.push(`${apId}: ${ops.deps.raw[apId].toFixed(1)} daily departures but only ${air.slots[apId] || 0} slots — the excess will be cancelled. Slots are sold on the docket or by other airlines.`);
    if (a.ctry !== air.ctry) { const leg = routeLegal(air.ctry, air.home, apId, game.t); if (leg.ok && leg.rightsAt && ops.deps.raw[apId] > (air.rights[apId] || 0) + 0.01) warnings.push(`${apId}: bilateral rights for ${air.rights[apId] || 0} daily flights, ${ops.deps.raw[apId].toFixed(1)} scheduled.`); }
    if (isConstrained(a)) {
      const free = gatePool(game, a) - game.airlines.reduce((s, o) => s + (o.dead ? 0 : o.stations[apId]?.gates || 0), 0);
      const short = (ops.gatesNeed[apId] || 0) - (air.stations[apId]?.gates || 0);
      if (short > free) warnings.push(`${apId}: the timetable peaks at ${ops.gatesNeed[apId]} gates; only ${free} more are free at the airport.`);
    }
  }
  for (const p of air.fleet) { const pr = chainProblem(air, p); if (pr) warnings.push(`${p.reg}: timetable ${pr}.`); }
  if (got.length) warnings.unshift(`Founding allowance granted: ${got.join(', ')}.`);
  return { ops, warnings };
}

/** lease the gates the timetable needs right away when the airport's pool can cover them (a full airport is settled at month end, smallest holder first) */
export function leaseGatesNow(game, air, ops) {
  let n = 0;
  for (const [apId, st] of Object.entries(air.stations)) {
    const a = ap(apId); if (!a || !isConstrained(a)) continue;
    const need = ops.gatesNeed[apId] || 0, have = st.gates || 0;
    if (need <= have) continue;
    const free = gatePool(game, a) - game.airlines.reduce((s2, o) => s2 + (o.dead ? 0 : o.stations[apId]?.gates || 0), 0);
    const add = Math.max(0, Math.min(need - have, free));
    if (add > 0) { st.gates = have + add; n += add; }
  }
  return n;
}

function ensureRoute(game, air, a, b) {
  const k = pairKey(a, b);
  let r = air.routes.find((x) => pairKey(x.a, x.b) === k);
  if (r) return { r };
  const legal = routeLegal(air.ctry, a, b, game.t);
  if (!legal.ok) return { error: legal.reason };
  r = { id: nid(game, 'r'), a, b, d: legal.d, reg: [], pL: 1, pB: 1, auto: true, openT: game.t, goodwill: !!(air.founding?.established && founding(game, air)), hist: [], stat: null };
  air.routes.push(r);
  let fee = 0;
  if (ap(a).ctry === 'CA' && ap(b).ctry === 'CA' && game.t < ymToT(HIST.REGULATION.caDeregulation) && !inLobby(game)) { fee = 250e3 * cpi(game.t); air.cash -= fee; air.fin.oneTime += fee; }
  return { r, isNew: true, undo: () => { const i = air.routes.indexOf(r); if (i >= 0) air.routes.splice(i, 1); air.cash += fee; air.fin.oneTime -= fee; } };
}

function regionalCheck(game, air, r, lines) {
  const t = game.t;
  if (!lines.length) return null;
  if (!(stationRank(air, r.a) > 0 || stationRank(air, r.b) > 0)) return 'Regional flying must touch one of your hubs or focus cities.';
  const minRwy = Math.min(ap(r.a).rwy, ap(r.b).rwy), d = r.d ?? distance(r.a, r.b);
  let add = 0;
  for (const ln of lines) {
    const cls = Number(ln.model.slice(1));
    const type = regionalType(cls, t, minRwy);
    if (!type) return `No ${cls}-seat regional aircraft is available${minRwy < 2 ? ' for that runway' : ' yet'}.`;
    const lim = type.jet ? (cls >= 76 ? P.regionalStage.jet76 : P.regionalStage.jet50) : P.regionalStage[cls];
    if (d > lim) return `${Math.round(d)} miles is beyond the ${lim}-mile stage limit for a ${type.name}.`;
    const g = air.labor.pilots;
    if (g.union && cls > P.scopeLevels[g.scope].maxCls) return `Your pilot scope clause allows regional aircraft up to ${P.scopeLevels[g.scope].maxCls} seats.`;
    const old = (r.reg || []).find((x) => x.model === ln.model)?.freq || 0;
    add += Math.max(0, ln.freq - old) * 2 * (d / type.speed / 0.87 + 0.9) / (7 * 9); // aircraft-equivalents
  }
  if ((air.regionalAdds || 0) + add > 8 && !inLobby(game)) return 'Regional partners can add at most 8 aircraft-worth of flying per quarter.';
  // scope: share of block hours
  const g = air.labor.pilots;
  if (g.union) {
    let regBH = 0, mainBH = 0;
    for (const x of air.routes) { const dd = x.d ?? distance(x.a, x.b); for (const ln of x === r ? lines : x.reg || []) regBH += ln.freq * 2 * (dd / 300 + 0.4); }
    for (const p of air.fleet) if (hasChain(p)) for (const l of legsOf(air, p)) mainBH += (l.block / 60) * dayCount(p.days ?? 127);
    const share = regBH / Math.max(1, regBH + mainBH);
    if (share > P.scopeLevels[g.scope].share + 0.005 && regBH > 0) return `That would put regional flying at ${Math.round(share * 100)}% of block hours; the scope clause allows ${Math.round(P.scopeLevels[g.scope].share * 100)}%.`;
  }
  air.regionalAdds = (air.regionalAdds || 0) + add;
  return null;
}

function appraise(game, air, side) {
  const t = game.t; let v = side.cash || 0;
  for (const [id, n] of Object.entries(side.slots || {})) v += slotAppraisal(ap(id), t) * n;
  for (const [id, n] of Object.entries(side.rights || {})) v += rightAppraisal(ap(id), t) * n;
  for (const [id, n] of Object.entries(side.gates || {})) v += 12 * P.gateRent * apAt(id, t).cost * cpi(t) * n;
  for (const pid of side.planes || []) { const p = air.fleet.find((x) => x.id === pid); if (p) v += aircraftValue(game, p, t); }
  for (const rid of side.routes || []) { const r = air.routes.find((x) => x.id === rid); if (r) v += 12 * Math.max(0, r.stat?.profit || 0); }
  return v;
}
function hasAssets(air, side) {
  if ((side.cash || 0) > air.cash + Math.max(0, air.revolver.limit - air.revolver.drawn)) return 'not enough cash';
  for (const [id, n] of Object.entries(side.slots || {})) if ((air.slots[id] || 0) < n) return `not enough slots at ${id}`;
  for (const [id, n] of Object.entries(side.rights || {})) if ((air.rights[id] || 0) < n) return `not enough rights at ${id}`;
  for (const [id, n] of Object.entries(side.gates || {})) if ((air.stations[id]?.gates || 0) < n) return `not enough gates at ${id}`;
  for (const pid of side.planes || []) { const p = air.fleet.find((x) => x.id === pid); if (!p || p.own !== 'own') return 'an aircraft in the deal is not owned by the seller'; }
  for (const rid of side.routes || []) if (!air.routes.some((x) => x.id === rid)) return 'a route in the deal no longer exists';
  return null;
}
function transfer(game, from, to, side) {
  const t = game.t;
  if (side.cash) { from.cash -= side.cash; to.cash += side.cash; }
  for (const [id, n] of Object.entries(side.slots || {})) { from.slots[id] -= n; to.slots[id] = (to.slots[id] || 0) + n; }
  for (const [id, n] of Object.entries(side.rights || {})) { if (from.ctry !== to.ctry) continue; from.rights[id] -= n; to.rights[id] = (to.rights[id] || 0) + n; }
  for (const [id, n] of Object.entries(side.gates || {})) { from.stations[id].gates -= n; if (!to.stations[id]) to.stations[id] = { type: 'station', gates: 0, since: t }; to.stations[id].gates = (to.stations[id].gates || 0) + n; }
  for (const pid of side.planes || []) { const i = from.fleet.findIndex((x) => x.id === pid); if (i < 0) continue; const p = from.fleet.splice(i, 1)[0]; clearTail(p); p.cfg = p.cfg || resolveCfg(ac(p.model), from.cfg[p.model] || 'std', yearOf(t)); p.acqT = t; to.fleet.push(p); if (!to.cfg[p.model]) to.cfg[p.model] = 'std'; }
  for (const rid of side.routes || []) {
    const i = from.routes.findIndex((x) => x.id === rid); if (i < 0) continue;
    const r = from.routes.splice(i, 1)[0]; clearPairFromTails(from, r.a, r.b);
    if (!to.routes.some((x) => pairKey(x.a, x.b) === pairKey(r.a, r.b))) { to.routes.push({ ...r, id: nid(game, 'r'), reg: [], goodwill: true, hist: [], stat: null, openT: t }); for (const e of [r.a, r.b]) if (!to.stations[e]) to.stations[e] = { type: 'station', gates: 0, since: t }; }
  }
}
const cleanQty = (o) => { const out = {}; for (const [k, v] of Object.entries(o && typeof o === 'object' ? o : {})) { const n = Math.floor(Number(v)); if (ap(k) && Number.isFinite(n) && n >= 1 && n <= 500) out[k] = n; } return out; };
const cleanIds = (a) => (Array.isArray(a) ? [...new Set(a.filter((x) => typeof x === 'string'))].slice(0, 200) : []);
const cleanSide = (s = {}) => ({ cash: clamp(Math.round(Number(s.cash) || 0), 0, 1e12), slots: cleanQty(s.slots), rights: cleanQty(s.rights), gates: cleanQty(s.gates), planes: cleanIds(s.planes), routes: cleanIds(s.routes) });
const sideEmpty = (s) => !Object.keys(s.slots).length && !Object.keys(s.rights).length && !Object.keys(s.gates).length && !s.planes.length && !s.routes.length;

export function cardOffers(game, air) {
  const y = yearOf(game.t);
  if (y < HIST.REGULATION.cobrandFrom || air.card || (air.pol.ffpPct || 0) < 0.012) return [];
  const rev = (air.fin.m.at(-1)?.paxRev || 0) * 12, era = clamp(0.012 + (y - 1987) * 0.0018, 0.012, 0.075);
  return [
    { id: 'bonus', label: 'Signing bonus', text: `${money(rev * era * 0.75 * 0.8)} up front, then 75% of the standard rate for 6 years.`, bonus: rev * era * 0.75 * 0.8, rate: 0.75, term: 72 },
    { id: 'rate', label: 'Full rate', text: 'No bonus; the full rate for 5 years.', bonus: 0, rate: 1, term: 60 },
  ];
}

export function applyAction(game, air, user, a) {
  const cash0 = air.cash;
  const r = applyActionInner(game, air, user, a || {});
  if (!Number.isFinite(air.cash)) { air.cash = cash0; return fail('That order had an invalid number in it and was ignored.'); } // last line of defence
  return r;
}
function applyActionInner(game, air, user, a) {
  const t = game.t, who = user?.name || 'system';
  const log = (text) => air.log.push({ t, who, text });
  const role = air.members.find((m) => m.user === user?.id)?.role;
  if (role === 'observer') return fail('Observers cannot give orders.');
  air.lastActT = t; air.away = false;
  const planes = (ids) => (ids || []).map((id) => air.fleet.find((p) => p.id === id)).filter(Boolean);
  switch (a.type) {
    // ---------------- timetable ----------------
    case 'tailSet': {
      const p = air.fleet.find((x) => x.id === a.planeId); if (!p) return fail('Unknown aircraft.');
      const base = ap(a.base); if (!base) return fail('Pick a base airport.');
      const chain = (a.chain || []).filter((id) => ap(id));
      if (!chain.length) { clearTail(p); const r0 = afterSchedule(game, air); return done(`${p.reg}: timetable cleared.`, { warnings: r0.warnings }); }
      let from = base.id;
      for (const to of chain) { // validate everything before anything is created
        if (to === from) return fail(`Two stops in a row at ${to}.`);
        const fit = aircraftFits(p.model, from, to, t, p.hush, air.ctry); if (!fit.ok) return fail(`${from}–${to}: ${fit.reason}`);
        const rl = routeLegal(air.ctry, from, to, t); if (!rl.ok) return fail(`${from}–${to}: ${rl.reason}`);
        from = to;
      }
      const old = { base: p.base, dep0: p.dep0, days: p.days, chain: p.chain, holds: p.holds };
      p.base = base.id; p.chain = chain; p.days = (Number(a.days) & 127) || 127;
      const depL = Number(a.depLocal ?? 420);
      p.dep0 = toUtc(clamp(Math.round(Number.isFinite(depL) ? depL : 420), 0, 1439), base);
      p.holds = chain.map((_, i) => (i === 0 ? 0 : clamp(Math.round(Number(a.holds?.[i]) || 0), 0, 600)));
      const prob = chainProblem(air, p);
      if (prob && !a.force) { Object.assign(p, old); return fail(`${p.reg}: timetable ${prob}.`); }
      from = base.id; for (const to of chain) { ensureRoute(game, air, from, to); from = to; }
      const res = afterSchedule(game, air);
      log(`${p.reg}: ${base.id}–${chain.join('–')}`);
      return done(`${p.reg} scheduled.`, { warnings: res.warnings });
    }
    case 'tailClear': { const ps = planes(a.planeIds); for (const p of ps) clearTail(p); afterSchedule(game, air); log(`Cleared timetables of ${ps.length} aircraft.`); return done(`${ps.length} timetable${ps.length === 1 ? '' : 's'} cleared.`); }
    case 'tailCopy': {
      const src = air.fleet.find((x) => x.id === a.from); if (!src || !hasChain(src)) return fail('Pick a scheduled aircraft to copy from.');
      let n = 0;
      for (const p of planes(a.to)) { if (p.model !== src.model || p === src) continue; p.base = src.base; p.chain = src.chain.slice(); p.holds = (src.holds || []).slice(); p.days = src.days; p.dep0 = (((src.dep0 + (a.shift == null ? 30 : clamp(Math.round(Number(a.shift)) || 0, -720, 720)) * (n + 1)) % 1440) + 1440) % 1440; n++; }
      const res = afterSchedule(game, air);
      return done(`Timetable copied to ${n} aircraft.`, { warnings: res.warnings });
    }
    case 'spares': { // how many aircraft of a type to hold back as spares
      if (!ac(a.model) || !air.fleet.some((p) => p.model === a.model)) return fail('You do not fly that type.');
      const keep = clamp(Math.round(Number(a.keep) || 0), 0, 20);
      air.spareTarget = air.spareTarget || {}; air.spareTarget[a.model] = keep;
      const idle = air.fleet.filter((p) => p.model === a.model && p.status === 'active' && !hasChain(p)).length;
      return done(`${ac(a.model).name}: keep ${keep} spare${keep === 1 ? '' : 's'}. Automatic scheduling will not use them${idle < keep ? ` — you have ${idle} idle now; use "Free up a spare" or add aircraft` : ''}.`);
    }
    case 'spareFree': { // take the least-used tail of a type out of service and re-time its flying onto sister ships where it fits
      const sched = air.fleet.filter((p) => p.model === a.model && p.status === 'active' && hasChain(p));
      if (!sched.length) return fail('No scheduled aircraft of that type.');
      const load = (p) => legsOf(air, p).reduce((x, l) => x + l.block, 0) * dayCount(p.days ?? 127);
      const p = sched.sort((x, y) => load(x) - load(y))[0];
      const trips = []; let from = p.base; const stops = [p.base, ...p.chain];
      for (let k = 0; k + 2 < stops.length; k += 2) if (stops[k] === stops[k + 2]) trips.push([stops[k], stops[k + 1]]);
      const whole = trips.length * 2 === p.chain.length; // a simple out-and-back rotation can be re-homed trip by trip
      air.spareTarget = air.spareTarget || {}; air.spareTarget[a.model] = Math.max(air.spareTarget[a.model] || 0, air.fleet.filter((q) => q.model === a.model && q.status === 'active' && !hasChain(q)).length + 1);
      const old = { base: p.base, dep0: p.dep0, days: p.days, chain: p.chain.slice(), holds: (p.holds || []).slice() };
      clearTail(p);
      let moved = 0; const lost = [];
      if (whole) for (const [x, y] of trips) { const r = air.routes.find((q) => pairKey(q.a, q.b) === pairKey(x, y)); if (r && addRoundTrip(game, air, r, { model: a.model }).ok) moved++; else lost.push(`${x}–${y}`); }
      else for (let k = 0; k < old.chain.length; k++) lost.push(`${k ? old.chain[k - 1] : old.base}–${old.chain[k]}`);
      const res = afterSchedule(game, air); log(`Freed ${p.reg} as a spare.`);
      return done(`${p.reg} is now a spare ${ac(a.model).name}. ${moved ? `${moved} of its daily round trips were re-timed onto sister ships. ` : ''}${lost.length ? `Dropped: ${[...new Set(lost)].slice(0, 8).join(', ')}.` : 'Nothing was dropped.'}`, { warnings: res.warnings });
    }
    case 'fleetSwap': { // bulk fleet replacement: hand the timetables of many aircraft to idle aircraft of another type
      const to = ac(a.toModel); if (!to) return fail('Pick the replacement type.');
      const src = (a.planeIds ? planes(a.planeIds) : air.fleet.filter((p) => p.model === a.fromModel)).filter((p) => p.status === 'active' && hasChain(p) && p.model !== a.toModel)
        .sort((x, y) => x.builtT - y.builtT); // oldest first
      if (!src.length) return fail('No scheduled aircraft to replace.');
      const keepSpare = a.useSpares ? 0 : air.spareTarget?.[a.toModel] || 0;
      const pool = air.fleet.filter((p) => p.model === a.toModel && p.status === 'active' && !hasChain(p)).sort((x, y) => y.builtT - x.builtT);
      const usable = pool.slice(0, Math.max(0, pool.length - keepSpare));
      const plan = [], failed = [];
      for (const p of src) {
        const dst = usable[plan.length];
        if (!dst) { failed.push({ reg: p.reg, why: `no idle ${to.name} left${keepSpare ? ` (keeping ${keepSpare} as spare${keepSpare > 1 ? 's' : ''})` : ''}` }); continue; }
        let from = p.base, why = null;
        for (const x of p.chain) { const fit = aircraftFits(a.toModel, from, x, t, dst.hush, air.ctry); if (!fit.ok) { why = `${from}–${x}: ${fit.reason}`; break; } from = x; }
        if (!why) { const trial = { ...dst, base: p.base, dep0: p.dep0, days: p.days, chain: p.chain, holds: p.holds }; const pr = chainProblem(air, trial); if (pr) why = `its day ${pr} at the ${to.name}'s speed and turn time`; }
        if (why) { failed.push({ reg: p.reg, why }); continue; }
        plan.push({ p, dst });
      }
      const seatsDelta = plan.length ? Math.round((to.seats - ac(plan[0].p.model).seats)) : 0;
      if (a.preview) return done(`${plan.length} of ${src.length} timetables can move to the ${to.name}.`, { preview: true, movable: plan.length, total: src.length, idle: pool.length, kept: keepSpare, failed, seatsDelta });
      if (!plan.length) return fail(failed[0] ? `Nothing could be moved: ${failed[0].reg} — ${failed[0].why}.` : 'Nothing could be moved.');
      let proceeds = 0, sold = 0, returned = 0;
      for (const { p, dst } of plan) {
        Object.assign(dst, { base: p.base, dep0: p.dep0, days: p.days, chain: p.chain.slice(), holds: (p.holds || []).slice() });
        clearTail(p);
        if (a.dispose === 'sell' && p.own === 'own') { const r = disposePlane(game, air, p, t, 'dealer'); if (r.ok) { proceeds += r.proceeds || 0; sold++; } }
        else if (a.dispose === 'return' && p.own === 'lease') { if (p.lease.endT - t <= 6) { disposePlane(game, air, p, t); returned++; } else p.returnAtEnd = true; }
      }
      const res = afterSchedule(game, air); log(`Replaced ${plan.length} aircraft on timetables with ${to.name}s.`);
      return done(`${plan.length} timetable${plan.length > 1 ? 's' : ''} moved to ${to.name}s${failed.length ? `; ${failed.length} could not move (${failed[0].reg}: ${failed[0].why}${failed.length > 1 ? ', …' : ''})` : ''}.${sold ? ` Sold ${sold} old aircraft for ${money(proceeds)}.` : ''}${returned ? ` Returned ${returned} to lessors.` : ''}`, { warnings: res.warnings, moved: plan.length, failed });
    }
    case 'tailMove': { // hand a whole timetable to another aircraft (any model that can fly it): the fleet-replacement tool
      const src = air.fleet.find((x) => x.id === a.from), dst = air.fleet.find((x) => x.id === a.to);
      if (!src || !dst || !hasChain(src)) return fail('Pick a scheduled aircraft and a destination aircraft.');
      if (hasChain(dst)) return fail(`${dst.reg} already has a timetable; clear it first.`);
      let from = src.base; for (const to of src.chain) { const fit = aircraftFits(dst.model, from, to, t, dst.hush, air.ctry); if (!fit.ok) return fail(`${dst.reg} cannot fly ${from}–${to}: ${fit.reason}`); from = to; }
      const keep = { base: dst.base, dep0: dst.dep0, days: dst.days, chain: dst.chain, holds: dst.holds };
      Object.assign(dst, { base: src.base, dep0: src.dep0, days: src.days, chain: src.chain.slice(), holds: (src.holds || []).slice() });
      const prob = chainProblem(air, dst);
      if (prob) { Object.assign(dst, keep); return fail(`${dst.reg}: the timetable ${prob} at this aircraft's speed and turn time.`); }
      clearTail(src); const res = afterSchedule(game, air); log(`Moved the timetable of ${src.reg} to ${dst.reg}.`);
      return done(`${dst.reg} now flies ${src.reg}'s timetable; ${src.reg} is free.`, { warnings: res.warnings });
    }
    case 'rtAdd': {
      const er = ensureRoute(game, air, a.a, a.b); if (er.error) return fail(er.error);
      const nWant = clamp(Math.round(a.n || 1), 1, 12); let ok = 0, err = null;
      if (a.model && !aircraftFits(a.model, a.a, a.b, t, true, air.ctry).ok) { const f = aircraftFits(a.model, a.a, a.b, t, true, air.ctry); if (er.isNew) er.undo(); return fail(f.reason); }
      for (let i = 0; i < nWant; i++) {
        let res2 = null;
        if (a.model || a.planeId) res2 = addRoundTrip(game, air, er.r, { model: a.model, planeId: a.planeId });
        else for (const m of [...new Set(air.fleet.map((p) => p.model))].map((id) => ac(id)).sort((x, y) => x.seats - y.seats)) { if (!aircraftFits(m.id, a.a, a.b, t, true, air.ctry).ok) continue; res2 = addRoundTrip(game, air, er.r, { model: m.id }); if (res2.ok) break; }
        if (res2?.ok) ok++; else { err = res2?.error || 'No aircraft in your fleet can fly this route.'; break; }
      }
      if (!ok) { if (er.isNew && !(er.r.reg || []).length) er.undo(); return fail(err); }
      const res = afterSchedule(game, air);
      log(`Added ${ok} daily round trip${ok > 1 ? 's' : ''} ${a.a}–${a.b}.`);
      return done(`Added ${ok} daily round trip${ok > 1 ? 's' : ''} on ${a.a}–${a.b}${ok < nWant ? ` (${err})` : ''}.`, { warnings: res.warnings });
    }
    case 'rtRemove': {
      let n = 0; for (let i = 0; i < clamp(Math.round(a.n || 1), 1, 30); i++) if (removeRoundTrip(air, a.a, a.b, a.model || null)) n++;
      if (!n) return fail('No round trip on that route could be removed (edit the aircraft timetable directly).');
      afterSchedule(game, air); log(`Removed ${n} round trip(s) ${a.a}–${a.b}.`);
      return done(`Removed ${n} daily round trip${n > 1 ? 's' : ''}.`);
    }
    case 'routeSet': {
      const ids = a.ids || [a.routeId]; let n = 0;
      for (const id of ids) {
        const r = air.routes.find((x) => x.id === id); if (!r) continue;
        const [lo, hi] = fareBounds(air.ctry, r.a, r.b, t);
        if (a.pL != null && Number.isFinite(Number(a.pL))) r.pL = clamp(Number(a.pL), lo, hi);
        if (a.pB != null && Number.isFinite(Number(a.pB))) r.pB = clamp(Number(a.pB), lo, hi);
        if (a.auto != null) r.auto = !!a.auto;
        if (a.lfRule != null) r.lfRule = !!a.lfRule;
        if (a.reg && ids.length === 1) {
          const lines = a.reg.filter((x) => isRegModel(x.model) && x.freq > 0).map((x) => ({ model: x.model, freq: clamp(Math.round(x.freq), 1, 140) }));
          const err = regionalCheck(game, air, r, lines); if (err) return fail(err);
          r.reg = lines;
        }
        n++;
      }
      const res = afterSchedule(game, air);
      return done(n > 1 ? `${n} routes updated.` : 'Route updated.', { warnings: res.warnings });
    }
    case 'routeOpen': { // a route with only regional flying (or to be scheduled later)
      const er = ensureRoute(game, air, a.a, a.b); if (er.error) return fail(er.error);
      if (a.reg) { const lines = a.reg.filter((x) => isRegModel(x.model) && x.freq > 0).map((x) => ({ model: x.model, freq: clamp(Math.round(x.freq), 1, 140) })); const err = regionalCheck(game, air, er.r, lines); if (err) { if (er.isNew) er.undo(); return fail(err); } er.r.reg = lines; }
      const res = afterSchedule(game, air); log(`Opened ${a.a}–${a.b}.`);
      return done(`Route ${a.a}–${a.b} opened.`, { warnings: res.warnings, routeId: er.r.id });
    }
    case 'routeClose': {
      const ids = a.ids || [a.routeId]; let n = 0;
      for (const id of ids) { const i = air.routes.findIndex((x) => x.id === id); if (i < 0) continue; const r = air.routes[i]; clearPairFromTails(air, r.a, r.b); air.routes.splice(i, 1); n++; }
      afterSchedule(game, air); log(`Closed ${n} route(s).`);
      return done(`${n} route${n === 1 ? '' : 's'} closed.`);
    }
    case 'station': {
      const x = ap(a.ap); if (!x) return fail('Unknown airport.');
      if (!['station', 'focus', 'hub', 'close'].includes(a.kind)) return fail('Unknown station type.');
      if (a.kind === 'close') { if (air.routes.some((r) => r.a === x.id || r.b === x.id)) return fail('Close the routes first.'); delete air.stations[x.id]; return done(`${x.id} station closed.`); }
      const st = air.stations[x.id] || (air.stations[x.id] = { type: 'station', gates: 0, since: t });
      if (a.kind !== 'station' && x.ctry !== air.ctry) return fail('Hubs and focus cities must be in your home country.');
      st.type = a.kind; if (a.kind === 'station') { st.bankT = null; }
      log(`${x.id} is now a ${a.kind === 'focus' ? 'focus city' : a.kind}.`);
      return done(`${x.id} is now a ${a.kind === 'focus' ? 'focus city' : a.kind}.`);
    }
    case 'banks': {
      const st = air.stations[a.ap]; if (!st || st.type === 'station') return fail('Bank times can be set at hubs and focus cities.');
      const times = a.preset ? defaultBanks(clamp(Math.round(a.preset), 1, 12)) : (a.times || []).map((x) => clamp(Math.round(Number(x)), 0, 1439)).filter((x, i, arr) => arr.indexOf(x) === i).sort((x, y) => x - y).slice(0, 14);
      st.bankT = times.length ? times : null;
      return done(times.length ? `${a.ap}: ${times.length} banks set.` : `${a.ap}: banks cleared.`);
    }
    case 'align': {
      const st = air.stations[a.ap]; if (!st?.bankT?.length) return fail('Set bank times first.');
      // remember the timetables this touches so the player can undo it
      air.alignUndo = { ap: a.ap, t, tails: air.fleet.filter((p) => hasChain(p) && (p.base === a.ap || p.chain.includes(a.ap))).map((p) => ({ id: p.id, dep0: p.dep0, holds: (p.holds || []).slice() })) };
      const r = alignToBanks(game, air, a.ap, { perSlot: a.perSlot, window: a.window });
      const res = afterSchedule(game, air, true); log(`Aligned timetables to banks at ${a.ap}.`);
      return done(`${r.moved} aircraft retimed to the banks at ${a.ap}${r.off ? `; ${r.off} flights could not be fitted into a bank` : ''}${r.locked ? `; ${r.locked} locked aircraft left as ${r.locked === 1 ? 'it is' : 'they are'}` : ''}.`, { warnings: res.warnings });
    }
    case 'alignUndo': {
      const u = air.alignUndo; if (!u) return fail('Nothing to undo.');
      let n = 0; for (const x of u.tails) { const p = air.fleet.find((q) => q.id === x.id); if (p && hasChain(p) && p.chain.length === x.holds.length) { p.dep0 = x.dep0; p.holds = x.holds; n++; } }
      air.alignUndo = null; afterSchedule(game, air);
      return done(`Restored the previous timetable of ${n} aircraft at ${u.ap}.`);
    }
    case 'deputyPreset': { // one choice instead of seven switches
      const d = air.pol.deputies, k = String(a.preset);
      if (k === 'handsoff') Object.assign(d, { pricing: true, lfRule: true, leaseRenew: true, fleet: true, solvency: true, growth: d.growth ?? 0, renew: d.renew ?? 24 });
      else if (k === 'balanced') Object.assign(d, { pricing: true, lfRule: true, leaseRenew: true, fleet: true, solvency: true, growth: null, renew: null });
      else if (k === 'handson') Object.assign(d, { pricing: false, lfRule: false, leaseRenew: true, fleet: false, solvency: true, growth: null, renew: null });
      else return fail('Unknown preset.');
      for (const r of air.routes) { if (k === 'handson') r.auto = false; else { r.auto = true; if (k === 'handsoff') r.lfRule = true; } }
      return done(k === 'handsoff' ? 'Deputies run the airline: fares, frequencies, new routes, fleet renewal and leases. You can still change anything yourself.' : k === 'balanced' ? 'Deputies set fares and frequencies and keep the airline solvent; opening routes and renewing the fleet are yours.' : 'You set fares and frequencies yourself. Deputies only renew leases and step in if the airline is about to run out of cash.');
    }
    case 'tailLock': { // a locked aircraft keeps its timetable: bank alignment and the automatic assign tools pass it by (editing it by hand still works)
      const ids = new Set(Array.isArray(a.planeIds) ? a.planeIds.map(String) : a.planeId ? [String(a.planeId)] : []);
      const list = air.fleet.filter((p) => ids.has(p.id)); if (!list.length) return fail('Pick an aircraft.');
      const on = a.on !== false && a.on !== 0;
      for (const p of list) { if (on) p.lock = true; else delete p.lock; }
      return done(list.length === 1 ? `${list[0].reg} ${on ? 'locked: bank alignment and automatic tools will not change its timetable' : 'unlocked'}.` : `${list.length} aircraft ${on ? 'locked' : 'unlocked'}.`);
    }
    case 'clearHolds': { const n = clearHolds(air, a.ap || null); afterSchedule(game, air); return done(`Holds cleared on ${n} aircraft.`); }
    case 'gates': {
      const x = ap(a.ap); const st = air.stations[a.ap]; if (!x || !st) return fail('No station there.');
      if (!isConstrained(x)) return fail('Gates are leased automatically at this airport.');
      const req = clamp(Math.round(Number(a.req) || 0), 0, 400);
      if (req < (st.gates || 0)) { const n = st.gates - req; st.gates = req; st.req = req; log(`Released ${n} gates at ${a.ap}.`); return done(`Released ${n} gate${n > 1 ? 's' : ''} at ${a.ap}.`); }
      st.req = req; return done(`Gate reservation at ${a.ap} set to ${req}. Extra gates beyond 125% of what your timetable needs (+2) are not granted.`);
    }
    case 'lounge': {
      const x = ap(a.ap), st = air.stations[a.ap]; if (!x || !st) return fail('No station there.');
      const seats = clamp(Math.round(Number(a.seats) || 0), 0, 800);
      const add = Math.max(0, seats - (st.lounge || 0)), cost = add * P.loungeSeat * 9 * apAt(a.ap, t).cost * cpi(t);
      if (cost > air.cash + Math.max(0, air.revolver.limit - air.revolver.drawn)) return fail(`Fitting out ${add} lounge seats costs ${money(cost)}.`);
      air.cash -= cost; air.fin.oneTime += cost; st.lounge = seats;
      log(`${a.ap} lounge set to ${seats} seats.`);
      return done(seats ? `${a.ap} lounge: ${seats} seats${add ? ` (fit-out ${money(cost)})` : ''}.` : `${a.ap} lounge closed.`);
    }
    case 'draft': {
      const x = ap(a.hub); if (!x || x.ctry !== air.ctry) return fail('Pick a hub in your home country.');
      // remember everything a draft can touch, so it can be previewed (run, described, put back) and undone
      const snap = { routes: JSON.stringify(air.routes), routeIds: air.routes.map((r) => r.id), tails: air.fleet.map((p) => ({ id: p.id, base: p.base ?? null, dep0: p.dep0 ?? null, chain: (p.chain || []).slice(), holds: (p.holds || []).slice(), days: p.days ?? null })),
        stations: JSON.stringify(air.stations), slots: { ...air.slots }, rights: { ...air.rights }, founding: air.founding ? { ...air.founding } : null, roi: a.preview ? JSON.stringify(game.roi) : null };
      const n = draftNetwork(game, air, x.id, clamp(Math.round(a.max || 99), 1, 99));
      const had = new Set(snap.routeIds);
      const made = air.routes.filter((r) => !had.has(r.id)).map((r) => {
        const other = r.a === x.id ? r.b : r.a; const by = {}; let daily = 0;
        for (const p of air.fleet) { if (!hasChain(p)) continue; let prev = p.base; for (const s of p.chain) { if (prev === x.id && s === other) { daily++; by[p.model] = (by[p.model] || 0) + 1; } prev = s; } }
        return { a: x.id, b: other, d: Math.round(r.d), daily, types: Object.entries(by).map(([m, k]) => ({ model: m, name: ac(m)?.name || m, daily: k })) };
      }).sort((p, q) => q.daily - p.daily || q.d - p.d);
      const idleBy = {}; for (const p of air.fleet) if (p.status === 'active' && !hasChain(p)) idleBy[p.model] = (idleBy[p.model] || 0) + 1;
      const idle = Object.entries(idleBy).map(([m, k]) => ({ model: m, name: ac(m)?.name || m, n: k }));
      const used = air.fleet.filter((p) => hasChain(p)).length - snap.tails.filter((s) => s.chain.length > 0).length;
      const idleN = idle.reduce((s, i) => s + i.n, 0);
      const idleText = idle.length ? ` ${idleN} aircraft ${idleN === 1 ? 'is' : 'are'} still idle (${idle.map((i) => `${i.n} ${i.name}`).join(', ')}): nothing from ${x.id} would fill ${idleN === 1 ? 'it' : 'them'} yet — try another hub, schedule them by hand, or lease them out or sell them.` : '';
      if (a.preview) {
        // put everything back exactly as it was
        air.routes = JSON.parse(snap.routes); air.stations = JSON.parse(snap.stations); air.slots = snap.slots; air.rights = snap.rights; air.founding = snap.founding; if (snap.roi) game.roi = JSON.parse(snap.roi);
        const byId = new Map(snap.tails.map((s) => [s.id, s])); for (const p of air.fleet) { const s = byId.get(p.id); if (!s) continue; p.base = s.base; p.dep0 = s.dep0; p.chain = s.chain; p.holds = s.holds; if (s.days != null) p.days = s.days; }
        game._markets = null; game._book = null;
        return done(n ? `The draft would open ${n} routes from ${x.id} with ${used} aircraft.` : 'No idle aircraft could be put to work from there.', { preview: { hub: x.id, routes: made, aircraft: used, idle } });
      }
      const res = afterSchedule(game, air); log(`Drafted ${n} routes from ${x.id}.`);
      if (n) air.draftUndo = { t, hub: x.id, n, routeIds: snap.routeIds, tails: snap.tails, stations: snap.stations, slots: snap.slots, rights: snap.rights, founding: snap.founding };
      return done(n ? `Drafted ${n} routes from ${x.id} with ${used} aircraft.${idleText} You can undo the draft until you change a timetable or the month runs.` : 'No idle aircraft could be put to work from there.', { warnings: res.warnings, drafted: { hub: x.id, routes: made, aircraft: used, idle } });
    }
    case 'draftUndo': {
      const u = air.draftUndo; if (!u) return fail('There is no draft to undo: a timetable has changed or the month has run since.');
      const keep = new Set(u.routeIds), byId = new Map(u.tails.map((s) => [s.id, s]));
      let nT = 0; for (const p of air.fleet) { const s = byId.get(p.id); if (!s) continue; if ((p.chain || []).length > 0 && s.chain.length === 0) nT++; p.base = s.base; p.dep0 = s.dep0; p.chain = s.chain; p.holds = s.holds; if (s.days != null) p.days = s.days; }
      const nR = air.routes.filter((r) => !keep.has(r.id)).length;
      air.routes = air.routes.filter((r) => keep.has(r.id));
      const old = JSON.parse(u.stations);
      for (const id of Object.keys(air.stations)) { if (!old[id] && !air.routes.some((r) => r.a === id || r.b === id)) delete air.stations[id]; else if (old[id] && id === u.hub) { if (old[id].bankT) air.stations[id].bankT = old[id].bankT; else delete air.stations[id].bankT; } }
      // hand back what the founding allowance granted for the drafted flights
      if (air.founding && u.founding) {
        let dR = Math.max(0, (u.founding.rights || 0) - (air.founding.rights || 0)), dS = Math.max(0, (u.founding.slots || 0) - (air.founding.slots || 0));
        for (const id of Object.keys(air.rights)) { const g = Math.min(dR, Math.max(0, air.rights[id] - (u.rights[id] || 0))); if (g > 0) { air.rights[id] -= g; if (!air.rights[id]) delete air.rights[id]; air.founding.rights += g; dR -= g; const k = `${id}|${air.ctry}`; if (game.rightsIssued?.[k]) { game.rightsIssued[k] = Math.max(0, game.rightsIssued[k] - g); if (!game.rightsIssued[k]) delete game.rightsIssued[k]; } } }
        for (const id of Object.keys(air.slots)) { const g = Math.min(dS, Math.max(0, air.slots[id] - (u.slots[id] || 0))); if (g > 0) { air.slots[id] -= g; if (!air.slots[id]) delete air.slots[id]; air.founding.slots += g; dS -= g; } }
      }
      afterSchedule(game, air);
      if (inLobby(game)) { game.roi = {}; seedRoi(game); } // before the game starts the industry is re-seated around the networks that remain
      return done(`Draft from ${u.hub} undone: ${nR} routes removed, ${nT} aircraft idle again.`);
    }
    // ---------------- fleet ----------------
    case 'order': {
      if (a.finance === 'lease') {
        const m = ac(a.model), y = yearOf(t); if (!m || y < m.from || y > m.to) return fail('That type is not in production.');
        if (y < 1988) return fail('Lessors only start ordering new aircraft for airlines in 1988.');
        if (air.bankrupt && t < air.bankrupt.untilT) return fail('No new-aircraft orders while in bankruptcy protection.');
        const qty = clamp(Math.round(a.qty || 1), 1, 20); const cap = Math.max(0, lessorCap(t) - (air.leasedThisYear || 0));
        if (qty > cap) return fail(`Lessors will place ${cap} more aircraft with you this year.`);
        air.leasedThisYear = (air.leasedThisYear || 0) + qty;
        for (let i = 0; i < qty; i++) air.orders.push({ id: nid(game, 'o'), model: a.model, t: t + 7 + (i % 3), price: newPrice(m, t), deposit: 0, finance: 'lease', orderedT: t });
        log(`Lessor order: ${qty} × ${m.name}.`); return done(`${qty} × ${m.name} will arrive on lease in 7–9 months.`);
      }
      const r = placeOrder(game, air, a.model, a.qty, a.finance, t); if (!r.ok) return r;
      log(`Ordered ${a.qty} × ${ac(a.model).name}.`);
      return done(`Ordered ${a.qty} × ${ac(a.model).name} at ${money(r.price)} each; first delivery in ${r.lead} months. Deposit ${money(r.deposit)}.`);
    }
    case 'orderCancel': { const i = air.orders.findIndex((o) => o.id === a.orderId); if (i < 0) return fail('Unknown order.'); const o = air.orders.splice(i, 1)[0]; air.fin.oneTime += o.deposit; log(`Cancelled an order for a ${ac(o.model).name}.`); return done(`Order cancelled; the ${money(o.deposit)} deposit is forfeited.`); }
    case 'offer': {
      const L = game.market.used.find((x) => x.id === a.listingId); if (!L) return fail('That aircraft is no longer listed.');
      if (L.seller === air.id) return fail('That is your own listing.');
      const mode = a.mode === 'lease' ? 'lease' : 'buy';
      if (mode === 'lease' && !L.leasable) return fail('That aircraft is for sale only.');
      const amount = Math.round(Number(a.amount) || L.ask);
      if (!Number.isFinite(amount) || amount > Math.max(L.ask, L.value * 1.5)) return fail('That offer is far above what the aircraft is worth (bids are limited to 1.5× appraisal).');
      if (mode === 'buy' && amount < L.ask) return fail(`The asking price is ${money(L.ask)}.`);
      const first = !Object.keys(L.offers).length;
      L.offers[air.id] = { mode, amount, finance: a.finance === 'loan' ? 'loan' : 'cash', term: clamp(Math.round(a.term || 60), 36, 120) };
      if (first && t >= L.firmT && !inLobby(game)) L.firmT = t + Math.max(1, Math.floor(windowOf(game) / 4)); // a stale listing gives rivals a short window to respond
      if (L.expT <= L.firmT) L.expT = L.firmT + 1;
      return done(`Offer placed. It will be decided ${t >= L.firmT ? 'at month end' : `in ${fmtT(L.firmT)}`}; the best offer at or above the asking price wins.`);
    }
    case 'offerCancel': { const L = game.market.used.find((x) => x.id === a.listingId); if (L) delete L.offers[air.id]; return done('Offer withdrawn.'); }
    case 'standingAdd': {
      if (!ac(a.model)) return fail('Unknown type.');
      if (air.standing.length >= 8) return fail('At most 8 standing orders.');
      air.standing.push({ id: nid(game, 's'), model: a.model, maxAge: clamp(Number(a.maxAge) || 15, 1, 40), maxPrice: Math.max(0, Number(a.maxPrice) || 0), qty: clamp(Math.round(a.qty || 1), 1, 20), mode: a.mode === 'lease' ? 'lease' : 'buy', finance: a.finance === 'loan' ? 'loan' : 'cash', term: 60 });
      return done('Standing order placed: matching listings will be bid at their asking price.');
    }
    case 'standingDel': { air.standing = air.standing.filter((s) => s.id !== a.id); return done('Standing order removed.'); }
    case 'sell': {
      const ps = planes(a.planeIds); if (!ps.length) return fail('Select aircraft.');
      let total = 0, n = 0;
      for (const p of ps) {
        if (p.own !== 'own') continue;
        if (a.how === 'list') {
          const i = air.fleet.indexOf(p); air.fleet.splice(i, 1); clearTail(p);
          const L = addListing(game, p.model, (t - p.builtT) / 12, t, { seller: air.id }); L.plane = { ...p }; L.book = p.book; L.ask = clamp(Math.round(Number(a.ask) || L.value), 1e4, Math.round(L.value * 1.5)); L.expT = t + 24; n++;
        } else { clearTail(p); const r = disposePlane(game, air, p, t, 'dealer'); if (r.ok) { total += r.proceeds; n++; } }
      }
      afterSchedule(game, air); log(`${a.how === 'list' ? 'Listed' : 'Sold'} ${n} aircraft.`);
      return done(a.how === 'list' ? `${n} aircraft listed for sale.` : `Sold ${n} aircraft to dealers for ${money(total)}.`);
    }
    case 'unlist': {
      const i = game.market.used.findIndex((x) => x.id === a.listingId && x.seller === air.id); if (i < 0) return fail('Not your listing.');
      const L = game.market.used.splice(i, 1)[0]; air.fleet.push({ ...L.plane, status: 'active' }); return done('Listing withdrawn; the aircraft is back in your fleet.');
    }
    case 'returnLease': {
      let pen = 0, n = 0; for (const p of planes(a.planeIds)) { if (p.own !== 'lease') continue; clearTail(p); const r = disposePlane(game, air, p, t); if (r.ok) { pen += r.penalty || 0; n++; } }
      afterSchedule(game, air); log(`Returned ${n} leased aircraft.`);
      return done(`Returned ${n} leased aircraft${pen ? `; early-return charges ${money(pen)}` : ''}.`);
    }
    case 'slb': { let cash = 0, n = 0, err = null; for (const p of planes(a.planeIds)) { const r = saleLeaseback(game, air, p, t); if (r.ok) { cash += r.cash; n++; } else err = r.error; } if (!n) return fail(err || 'Select owned aircraft.'); log(`Sale-leaseback of ${n} aircraft.`); return done(`Sold and leased back ${n} aircraft for ${money(cash)}.`); }
    case 'flag': { for (const p of planes(a.planeIds)) { if (a.retireAtCheck != null) p.retireAtCheck = !!a.retireAtCheck; if (a.returnAtEnd != null) p.returnAtEnd = !!a.returnAtEnd; } return done('Updated.'); }
    case 'hushkit': { let n = 0, cost = 0, err = null; for (const p of planes(a.planeIds)) { const r = hushkit(game, air, p, t); if (r.ok) { n++; cost += r.cost; } else err = r.error; } return n ? done(`Hush-kitted ${n} aircraft for ${money(cost)}.`) : fail(err || 'Nothing to hush-kit.'); }
    case 'convert': { let n = 0, cost = 0, err = null, name = ''; for (const p of planes(a.planeIds)) { const r = convert(game, air, p, t); if (r.ok) { n++; cost += r.cost; name = r.to.name; } else err = r.error; } if (n) { afterSchedule(game, air); log(`Converted ${n} aircraft to ${name}.`); } return n ? done(`${n} aircraft re-engined as ${name} for ${money(cost)}.`) : fail(err || 'Nothing to convert.'); }
    case 'cfg': {
      const y = yearOf(t), gen = air.pol.premiumGen || 1;
      const ps = a.planeIds ? planes(a.planeIds) : air.fleet.filter((p) => p.model === a.model);
      const m = ac(a.model || ps[0]?.model); if (!m) return fail('Pick aircraft.');
      let cfg;
      if (typeof a.cfg === 'string') { const pr = cabinPresets(m, y, gen).find((x) => x.id === a.cfg); if (!pr) return fail('Unknown layout.'); cfg = pr.cfg; }
      else { const c = checkCfg(m, a.cfg || {}, y, gen); if (!c.ok) return c; cfg = c.cfg; }
      const targets = ps.filter((p) => p.model === m.id && JSON.stringify(p.cfg || null) !== JSON.stringify(cfg));
      const cost = founding(game, air) ? 0 : targets.length * newPrice(m, t) * P.reconfigPct;
      if (cost > air.cash + Math.max(0, air.revolver.limit - air.revolver.drawn)) return fail(`Refitting ${targets.length} aircraft costs ${money(cost)}.`);
      air.cash -= cost; air.fin.oneTime += cost;
      for (const p of targets) p.cfg = { ...cfg };
      if (!a.planeIds) air.cfg[m.id] = { ...cfg };
      log(`Refitted ${targets.length} × ${m.name}.`);
      return done(`${targets.length} × ${m.name} refitted${cost ? ` for ${money(cost)}` : ''}.`);
    }
    // ---------------- policies ----------------
    case 'policy': {
      const k = String(a.key || ''), v = a.value;
      if (!k) return fail('Unknown policy.');
      if (k.startsWith('deputies.')) {
        const d = k.slice(9); if (!['pricing', 'lfRule', 'leaseRenew', 'growth', 'fleet', 'solvency', 'renew'].includes(d)) return fail('Unknown deputy.');
        if (d === 'growth') air.pol.deputies.growth = v == null || v === false ? null : Math.max(0, Number(v) || 0);
        else if (d === 'renew') air.pol.deputies.renew = v == null || v === false ? null : clamp(Math.round(Number(v) || 24), 10, 40); // replace aircraft older than this many years
        else air.pol.deputies[d] = !!v;
        return done(d === 'renew' && air.pol.deputies.renew ? `Fleet renewal on: aircraft older than ${air.pol.deputies.renew} years will be replaced as younger ones become available.` : 'Updated.');
      }
      if (k === 'ife') { const lv = clamp(Math.round(Number(v)), 0, 3); if (yearOf(t) < IFE[lv].from) return fail(`${IFE[lv].label} arrives in ${IFE[lv].from}.`); const cost = Math.max(0, lv - (air.pol.product.ife || 0)) * air.fleet.length * 0.35e6 * cpi(t); if (cost > air.cash) return fail(`Fitting the fleet costs ${money(cost)}.`); air.cash -= cost; air.fin.oneTime += cost; air.pol.product.ife = lv; return done(`In-flight entertainment: ${IFE[lv].label}${cost ? ` (${money(cost)})` : ''}.`); }
      if (k === 'premiumGen') { const lv = clamp(Math.round(Number(v)), 1, 4); if (yearOf(t) < P.premiumGens[lv].from) return fail(`${P.premiumGens[lv].label} arrive in ${P.premiumGens[lv].from}.`); if (lv <= (air.pol.premiumGen || 1)) return fail('Already fitted.'); const cost = air.fleet.filter((p) => ac(p.model).cat === 'WB').reduce((s, p) => s + newPrice(ac(p.model), t) * 0.02, 0); if (cost > air.cash) return fail(`Refitting the widebodies costs ${money(cost)}.`); air.cash -= cost; air.fin.oneTime += cost; air.pol.premiumGen = lv; return done(`Premium cabins upgraded to ${P.premiumGens[lv].label}${cost ? ` for ${money(cost)}` : ''}. Flat seats take more floor: check your layouts.`); }
      if (k === 'regionalOwned') { if (v && !air.pol.regionalOwned) { const cost = P.regionalOwnedSetup * cpi(t); if (cost > air.cash) return fail(`Setting up a subsidiary costs ${money(cost)}.`); air.cash -= cost; air.fin.oneTime += cost; } air.pol.regionalOwned = !!v; return done(v ? 'Regional subsidiary established: lower rates, fixed overhead, and it strikes when your pilots do.' : 'Regional flying returned to contract carriers.'); }
      if (k === 'ffpPct' && t < ymToT(HIST.REGULATION.ffpFrom)) return fail('Frequent-flyer programmes arrive in May 1981.');
      try { if (!setPolicyValue(air, k, v)) return fail('Unknown policy.'); } catch (e) { return fail(e.message); }
      if (k === 'turnNB' || k === 'turnWB') { const res = afterSchedule(game, air); return done('Turn times updated; timetables were recalculated.', { warnings: res.warnings }); }
      return done('Updated.');
    }
    case 'hedge': {
      if (yearOf(t) < HIST.REGULATION.hedgingFrom) return fail(`Fuel hedging becomes available in ${HIST.REGULATION.hedgingFrom}.`);
      const pct = clamp(Number(a.pct) || 0, 0, LIMITS.hedgePct[1]), months = clamp(Math.round(a.months || 12), 3, 24);
      if (air.pol.hedge && t < air.pol.hedge.untilT && pct < air.pol.hedge.pct) return fail('Existing hedges run to their end date.');
      if (!pct) return done('No new hedge.');
      const price = game.world.fuel * (1.02 + 0.002 * months);
      air.pol.hedge = { pct, price, untilT: t + months }; log(`Hedged ${Math.round(pct * 100)}% of fuel for ${months} months.`);
      return done(`Hedged ${Math.round(pct * 100)}% of fuel at $${price.toFixed(2)}/gal for ${months} months.`);
    }
    // ---------------- finance ----------------
    case 'borrow': {
      const amount = Math.round(Number(a.amount) || 0); if (amount <= 0) return fail('Enter an amount.');
      let coll = 0; for (const p of air.fleet) if (p.own === 'own') coll += aircraftValue(game, p, t);
      const secured = air.loans.reduce((s, l) => s + l.principal, 0);
      const room = coll * P.refiPct - secured;
      if (amount > room) return fail(`Lenders will advance up to ${money(Math.max(0, room))} against your unencumbered aircraft.`);
      const fee = amount * P.refiFee; takeLoan(game, air, amount, 96, 'secured', t); air.cash -= fee; air.fin.oneTime += fee;
      log(`Borrowed ${money(amount)}.`); return done(`Borrowed ${money(amount)} over 8 years at ${((baseRate(t) + creditSpread(air)) * 100).toFixed(1)}% (fee ${money(fee)}).`);
    }
    case 'repay': {
      const l = air.loans.find((x) => x.id === a.loanId); if (!l) return fail('Unknown loan.');
      if (a.amount != null && !(Number(a.amount) > 0)) return fail('Enter an amount to repay.');
      const amt = Math.min(l.principal, Math.max(0, Number(a.amount) || l.principal), Math.max(0, air.cash)); if (amt <= 0) return fail('No cash to repay with.');
      l.principal -= amt; air.cash -= amt; if (l.principal > 1) l.pay = loanPayment(l.principal, l.rate, Math.max(1, l.months)); else air.loans = air.loans.filter((x) => x !== l);
      return done(`Repaid ${money(amt)}.`);
    }
    case 'dividend': { // idle cash is only half-valued in the company's worth; paid out, it counts in full toward the founders' return
      if (role !== 'owner') return fail('Only the owner can declare a dividend.');
      const amount = Math.round(Number(a.amount));
      if (!Number.isFinite(amount) || amount < 1e5) return fail('Enter an amount of at least $100K.');
      if (air.bankrupt && t < air.bankrupt.untilT) return fail('No dividends while in bankruptcy protection.');
      if ((air.revolver?.drawn || 0) > 0) return fail('Repay the credit line before paying a dividend.');
      const last12 = air.fin.m.slice(-12), cost12 = last12.reduce((s, m) => s + (m.rev - m.net), 0), keep = Math.max(5e6 * cpi(t), (cost12 / Math.max(1, last12.length)) * 4);
      if (amount > air.cash - keep) return fail(`The board keeps four months of costs in hand (${money(keep)}): at most ${money(Math.max(0, air.cash - keep))} can be paid out.`);
      air.cash -= amount;
      const toFounders = amount * (air.shares.founders / air.shares.total);
      air.divReal = (air.divReal || 0) + toFounders / cpi(t) * cpi(0); // carried in 1981 dollars
      air.divPaid = (air.divPaid || 0) + amount;
      log(`Paid a dividend of ${money(amount)}.`);
      return done(`Dividend of ${money(amount)} paid. ${money(toFounders)} of it goes to the founders and is added to your index and decade score in full.`);
    }
    case 'issue': {
      if (role !== 'owner') return fail('Only the owner can issue shares.');
      const pct = clamp(Number(a.pct) || 0, 0.01, P.maxIssuePct);
      if ((air.issuedThisYear || 0) + pct > P.maxIssuePct + 1e-9) return fail(`At most ${Math.round(P.maxIssuePct * 100)}% of the shares can be issued in a year.`);
      const n = air.shares.total * pct, cash = n * (air.price || air.stake0 / air.shares.total) * (1 - P.issueDiscount);
      air.shares.total += n; air.cash += cash; air.issuedThisYear = (air.issuedThisYear || 0) + pct;
      log(`Issued ${Math.round(pct * 100)}% new shares for ${money(cash)}.`);
      return done(`Raised ${money(cash)} by issuing new shares. Founders now hold ${Math.round((air.shares.founders / air.shares.total) * 100)}%.`);
    }
    case 'labor': { if (!air.labor[a.group]) return fail('Unknown employee group.'); const r = proposeLabor(game, air, a.group, a, who); return r.ok ? done(r.message, { signed: r.signed }) : r; }
    case 'card': {
      const o = cardOffers(game, air).find((x) => x.id === a.option); if (!o) return fail('No such offer.');
      air.card = { rate: o.rate, endT: t + o.term }; if (o.bonus) air.cardBonus = (air.cardBonus || 0) + o.bonus;
      log(`Signed a co-brand card deal (${o.label}).`); return done(`Card deal signed${o.bonus ? `: ${money(o.bonus)} arrives with this month's revenue` : ''}.`);
    }
    // ---------------- docket ----------------
    case 'bid': {
      const lot = game.docket.lots.find((x) => x.id === a.lotId); if (!lot) return fail('That lot has closed.');
      const err = bidError(game, air, lot, a); if (err) return fail(err);
      lot.bids[air.id] = { price: Math.round(Number(a.price)), qty: clamp(Math.floor(Number(a.qty || 1)), 1, lot.qty) };
      return done(`Sealed bid recorded for ${lot.title}. It is decided in ${fmtT(lot.closeT)}.`);
    }
    case 'bidCancel': { const lot = game.docket.lots.find((x) => x.id === a.lotId); if (lot) delete lot.bids[air.id]; return done('Bid withdrawn.'); }
    // ---------------- trades and partnerships ----------------
    case 'tradeOffer': {
      const to = game.airlines.find((x) => x.id === a.to && !x.dead && x !== air); if (!to) return fail('Pick another airline.');
      const give = cleanSide(a.give), get = cleanSide(a.get);
      if (sideEmpty(give) && sideEmpty(get)) return fail('Cash can only change hands as part of a deal that includes assets.');
      const scarce = (x) => Object.keys(x.slots).length || Object.keys(x.rights).length || Object.keys(x.gates).length;
      if (scarce(give) && founding(game, air)) return fail('Slots, rights and gates granted for your founding network cannot be sold until the founding period ends.');
      if (scarce(get) && founding(game, to)) return fail(`${to.name} is still in its founding period and cannot sell slots, rights or gates yet.`);
      const e = hasAssets(air, give); if (e) return fail(`You have ${e}.`);
      const vGive = appraise(game, air, give), vGet = appraise(game, to, get);
      game.trades.push({ id: nid(game, 'x'), t, from: air.id, to: to.id, give, get, vGive: Math.round(vGive), vGet: Math.round(vGet), status: 'open', note: String(a.note || '').slice(0, 200) });
      to.inbox.push({ t, kind: 'trade', pri: 2, text: `${air.name} has sent you a trade offer.` });
      return done(`Offer sent to ${to.name}. It expires in ${windowOf(game)} months.`);
    }
    case 'tradeAccept': {
      const tr = game.trades.find((x) => x.id === a.id && x.to === air.id && x.status === 'open'); if (!tr) return fail('That offer is no longer open.');
      const from = game.airlines.find((x) => x.id === tr.from); if (!from || from.dead) return fail('The other airline no longer exists.');
      const e1 = hasAssets(from, tr.give), e2 = hasAssets(air, tr.get);
      if (e1) return fail(`${from.name} has ${e1}.`); if (e2) return fail(`You have ${e2}.`);
      const ratio = tr.vGet > 0 ? tr.vGive / tr.vGet : 9;
      if (game.settings.tradeGuard && (ratio < 0.5 || ratio > 2) && !tr.approved) { tr.status = 'review'; return done('This deal is lopsided against appraised values and now needs the host\'s approval.'); }
      transfer(game, from, air, tr.give); transfer(game, air, from, tr.get); tr.status = 'done';
      afterSchedule(game, from); afterSchedule(game, air);
      from.inbox.push({ t, kind: 'trade', pri: 2, text: `${air.name} accepted your trade offer.` });
      game.news.push({ t, kind: 'airline', title: `${from.name} and ${air.name} strike a deal`, text: `Assets worth about ${money(tr.vGive)} and ${money(tr.vGet)} changed hands.` });
      return done('Deal done.');
    }
    case 'tradeDecline': { const tr = game.trades.find((x) => x.id === a.id && (x.to === air.id || x.from === air.id) && (x.status === 'open' || x.status === 'review')); if (tr) tr.status = tr.from === air.id ? 'cancelled' : 'declined'; return done('Offer closed.'); }
    case 'codeshare': {
      const o = game.airlines.find((x) => x.id === a.with && !x.dead && x !== air); if (!o) return fail('Pick another airline.');
      if (a.end) { air.codeshares = air.codeshares.filter((id) => id !== o.id); o.codeshares = o.codeshares.filter((id) => id !== air.id); o.inbox.push({ t, kind: 'trade', text: `${air.name} ended your codeshare.` }); return done(`Codeshare with ${o.name} ended.`); }
      if (air.codeshares.includes(o.id)) return fail('Already partners.');
      air.csOut = air.csOut || []; o.csOut = o.csOut || [];
      if (o.csOut.includes(air.id)) { air.codeshares.push(o.id); o.codeshares.push(air.id); o.csOut = o.csOut.filter((id) => id !== air.id); game.news.push({ t, kind: 'airline', title: `${air.name} and ${o.name} begin a codeshare`, text: 'Passengers can now connect between the two airlines on one ticket.' }); return done(`Codeshare with ${o.name} is live.`); }
      if (!air.csOut.includes(o.id)) air.csOut.push(o.id);
      o.inbox.push({ t, kind: 'trade', pri: 2, text: `${air.name} proposes a codeshare. Propose one back to accept.` });
      return done(`Codeshare proposed to ${o.name}.`);
    }
    case 'allianceLeave': {
      if (!air.alliance) return fail('Not in an alliance.');
      const fee = P.allianceDues * 12 * cpi(t); air.cash -= fee; air.fin.oneTime += fee; const al = allianceList().find((x) => x.id === air.alliance);
      air.alliance = null; air.allianceLock = t + 12; log(`Left ${al?.name}.`); return done(`Left ${al?.name}; exit fee ${money(fee)}.`);
    }
    // ---------------- housekeeping ----------------
    case 'identity': { // ICAO designator, radio callsign, and the livery (base colour, tail design and symbol, trim, fuselage paint)
      if (role !== 'owner') return fail('Only the owner can change the airline\'s identity.');
      let id; try { id = airlineIdent(game, air.name, air.code, a.icao || air.icao, a.callsign || air.callsign, air); } catch (e) { return fail(e.message); }
      if (a.icao && id.icao !== String(a.icao).toUpperCase()) return fail('The ICAO code must be three letters.');
      air.icao = id.icao; air.callsign = id.callsign; if (/^#[0-9a-fA-F]{6}$/.test(a.color || '')) air.color = a.color;
      if (a.livery !== undefined) air.livery = cleanLivery(a.livery); // sent whole: null puts the fin back to the one the code gives
      return done(`Identity updated: ${air.code} / ${air.icao} "${air.callsign}".`);
    }
    case 'notify': { // a private Discord webhook for this airline: pinged when something needs its managers
      const url = String(a.webhook || '').trim();
      if (!url) { air.webhook = null; return done('Notifications off.'); }
      if (!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/[\w/-]+$/.test(url)) return fail('Paste a Discord webhook URL (Server settings › Integrations › Webhooks).');
      air.webhook = url; return done('Notifications on: this webhook is pinged when a decision, shortage or warning needs you.');
    }
    case 'ready': air.ready = !!a.on; return done(air.ready ? 'Marked ready.' : 'Not ready.');
    case 'holiday': air.holiday = !!a.on; return done(air.holiday ? 'Holiday mode: the chief of staff runs every deputy until you return.' : 'Welcome back.');
    case 'inboxClear': air.inbox = air.inbox.filter((x) => x.t >= t - (a.keep ?? 0)); return done('Inbox cleared.');
    case 'member': {
      if (role !== 'owner') return fail('Only the owner manages members.');
      const m = air.members.find((x) => x.user === a.user); if (!m || m.role === 'owner') return fail('Unknown member.');
      if (a.kick) air.members = air.members.filter((x) => x !== m); else if (['manager', 'observer'].includes(a.role)) m.role = a.role;
      return done('Members updated.');
    }
    default: return fail(`Unknown action "${a.type}".`);
  }
}
export { foundAirline };
