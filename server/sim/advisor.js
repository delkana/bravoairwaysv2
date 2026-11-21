// What-if simulation, route planner estimates and network suggestions.
import { W, ap, ac, marketDemand, refFare, REF_LEIS, REF_BIZ, regionalType, REGIONAL_CLASSES } from './world.js';
import { P } from './params.js';
import { canAddRoundTrip } from './sched.js';
import { clamp, yearOf, NM_PER_MI } from './util.js';
import { eventsAt } from './events.js';
import { simulateDemand, WEEKS } from './demand.js';
import { computeOps, buildDemandInputs, rmAt } from './ops.js';
import { makeCtx, rowEconomics, fuelAdjOf } from './routecalc.js';
import { routeLegal, aircraftFits, slotControlled } from './rules.js';

/** Run operations + demand for the current state without changing anything. `swap` replaces one airline object. */
export function simAll(game, { only = null, swap = null, noLimits = false, t = game.t, ev = null } = {}) {
  const e = ev || eventsAt(game, t);
  const list = game.airlines.map((a) => (swap && a.id === swap.id ? swap : a));
  const opsByAir = list.map((a) => (a.dead || (only && a.id !== only.id) ? null : computeOps(game, a, e, t, { noLimits })));
  const g2 = swap ? { ...game, airlines: list } : game;
  const { legs, alInfo, legRef } = buildDemandInputs(g2, opsByAir, t);
  const roi = new Map(Object.entries(game.roi).map(([k, v]) => [Number(k), v]));
  const res = simulateDemand(legs, alInfo, { t, evMult: e.evMult, roi, fuelAdj: fuelAdjOf(game, t) });
  legRef.forEach((ref, i) => { ref.row.out = res.legs[i]; ref.row.leg = legs[i]; });
  return { opsByAir, res, ev: e, list };
}

/** contribution (revenue - direct cost - aircraft ownership) of every route of one airline in a sim result */
export function airlineContribution(game, air, ops, ev, t = game.t) {
  const ctx = makeCtx(game, air, ev, t);
  let total = 0; const byRoute = new Map();
  for (const row of ops.rows) {
    if (!row.out) continue;
    const { stat } = rowEconomics(game, air, row, ctx, t);
    total += stat.profit; byRoute.set(row.route.id, stat);
  }
  return { total, byRoute };
}

const cloneAir = (air) => ({ ...air, routes: air.routes.map((r) => ({ ...r, reg: (r.reg || []).map((l) => ({ ...l })) })), stations: Object.fromEntries(Object.entries(air.stations).map(([k, v]) => [k, { ...v }])) });

/**
 * Planner: estimate the effect of adding/changing a route. change = { a, b, lines:[{model,freq}], pL?, pB?, routeId? }
 * Returns before/after for the route and the network.
 */
export function planRoute(game, air, change, shared = null) {
  const t = game.t;
  const legal = routeLegal(air.ctry, change.a, change.b, t);
  if (!legal.ok) return { ok: false, error: legal.reason };
  const ai = game.airlines.findIndex((a) => a.id === air.id);
  // the "before" picture is the same for every idea evaluated in one go
  let before = shared?.before;
  if (!before) { const base = simAll(game); before = airlineContribution(game, air, base.opsByAir[ai], base.ev, t); if (shared) shared.before = before; }
  const cl = cloneAir(air);
  let r = change.routeId ? cl.routes.find((x) => x.id === change.routeId) : cl.routes.find((x) => (x.a === change.a && x.b === change.b) || (x.a === change.b && x.b === change.a));
  const isNew = !r;
  if (!r) { r = { id: '_plan', a: change.a, b: change.b, reg: [], pL: 1, pB: 1, auto: true, openT: t - 99, goodwill: true, hist: [], stat: null }; cl.routes.push(r); }
  r.plan = (Array.isArray(change.lines) ? change.lines : []).slice(0, 8).map((l) => ({ model: String(l?.model || ''), freq: Math.min(140, Math.max(0, Math.round(Number(l?.freq)) || 0)) })); // flights added on top of what already flies (bounded: each is simulated)
  if (change.pL) r.pL = change.pL; if (change.pB) r.pB = change.pB;
  r.d = undefined;
  for (const end of [change.a, change.b]) if (!cl.stations[end]) cl.stations[end] = { type: 'station', gates: 0 };
  const warnings = [];
  for (const l of r.plan) { const fit = aircraftFits(l.model, change.a, change.b, t, true, air.ctry); if (!fit.ok) return { ok: false, error: fit.reason }; }
  const after = simAll(game, { swap: cl, noLimits: true });
  const opsA = after.opsByAir[ai];
  const aft = airlineContribution(game, cl, opsA, after.ev, t);
  const row = opsA.rows.find((x) => x.route.id === r.id);
  if (legal.rightsAt) warnings.push(`Needs bilateral rights at ${legal.rightsAt} (you hold ${air.rights[legal.rightsAt] || 0} daily).`);
  const pa = ap(change.a), pb = ap(change.b);
  const mi = Math.min(pa.metroIdx, pb.metroIdx), mj = Math.max(pa.metroIdx, pb.metroIdx);
  const mk = after.res.markets.get(mi * W.M + mj);
  const stat = aft.byRoute.get(r.id) || null;
  const lowT = isNew ? P.rampStart : 1;
  return {
    ok: true, isNew, d: legal.d, stat, warnings,
    networkDelta: aft.total - before.total, rampNote: isNew ? `New routes start at about ${Math.round(lowT * 100)}% of this demand and build over ${P.rampMonths} months.` : null,
    band: 0.2,
    market: mk ? { real: Math.round(mk.realB + mk.realL), bizShare: mk.realB / Math.max(1, mk.realB + mk.realL), roiPax: Math.round(mk.roiPax), refL: mk.refL, refB: mk.refB, roiFareL: mk.roiFareL,
      by: mk.by.map((e) => ({ id: after.list[e.al].id, name: after.list[e.al].name, pax: Math.round(e.pax), freq: e.freq, fareL: e.fareL, fareB: e.fareB, nonstop: e.ns })) } : null,
    lines: row ? row.lines.map((L) => ({ model: L.line.model, type: L.g.type.name, block: L.g.block, seats: L.seats, freq: L.line.freq })) : [],
  };
}

/** Public market snapshot for a metro pair from the last simulated month. */
export function marketInfo(game, aId, bId) {
  const pa = ap(aId), pb = ap(bId);
  if (!pa || !pb || pa.metroIdx === pb.metroIdx) return null;
  const mi = Math.min(pa.metroIdx, pb.metroIdx), mj = Math.max(pa.metroIdx, pb.metroIdx);
  const [b, l] = marketDemand(mi, mj, game.t);
  const d = W.dist[pa.idx * W.n + pb.idx];
  if (!game._markets) { try { game._markets = simAll(game).res.markets; } catch { /* no picture yet */ } } // after a restart, rebuild the market picture
  const mk = game._markets?.get(mi * W.M + mj);
  const live = game.airlines;
  return { a: aId, b: bId, d, realB: Math.round(b), realL: Math.round(l), refL: refFare(d, game.t) * REF_LEIS, refB: refFare(d, game.t) * REF_BIZ,
    roi: game.roi[mi * W.M + mj] ?? 1, noRoi: W.metros[mi].eas || W.metros[mj].eas,
    roiPax: mk ? Math.round(mk.roiPax) : null, by: mk ? mk.by.map((e) => ({ id: live[e.al]?.id, name: live[e.al]?.name, pax: Math.round(e.pax), freq: e.freq, fareL: e.fareL, fareB: e.fareB, nonstop: e.ns })) : [] };
}

/** Ranked suggestions for one airline: frequency changes, gauge, cuts, and new-route candidates from hubs. */
export function suggestions(game, air, maxNew = 8) {
  const t = game.t, out = [];
  maxNew = Math.min(maxNew, 8);
  const stamp = `${t}|${maxNew}|${air.routes.length}|${air.fleet.length}|${air.fleet.reduce((n, p) => n + (p.chain?.length || 0), 0)}`;
  if (air._sugg?.stamp === stamp) return air._sugg.items;
  const shared = {};
  const cap = rmAt(t).lf;
  // room at each airport for one more daily round trip: slots, bilateral rights, gates (held or free at the airport)
  const ops0 = computeOps(game, air, eventsAt(game, t), t, { noLimits: true });
  const room = (r) => {
    for (const end of [r.a, r.b]) {
      const a = ap(end);
      if ((a.ctry === 'US' || a.ctry === 'CA') && slotControlled(a, t) && (ops0.deps.raw[end] || 0) + 1 > (air.slots[end] || 0)) return `needs a slot at ${end}`;
      if (r.rightsAt === end && (ops0.deps.raw[end] || 0) + 1 > (air.rights[end] || 0)) return `needs bilateral rights at ${end}`;
    }
    return null;
  };
  // can any aircraft take one more round trip on this route? An idle one that fits settles it at once; otherwise the timetables are tried (a few routes per pass: it is not cheap)
  const idleFit = air.fleet.filter((p) => p.status === 'active' && !(p.chain || []).length);
  const idleCount = {}; for (const p of idleFit) idleCount[p.model] = (idleCount[p.model] || 0) + 1;
  let trials = 0;
  const canFly = (r) => {
    if (idleFit.some((p) => idleCount[p.model] > (air.spareTarget?.[p.model] || 0) && aircraftFits(p.model, r.a, r.b, t, p.hush, air.ctry).ok)) return true;
    if (trials++ >= 4) return false;
    return canAddRoundTrip(game, air, r);
  };
  for (const r of air.routes) {
    const s = r.stat; if (!s || r.hist.length < 4) continue;
    const lf = (r.hist.at(-1).lf + r.hist.at(-2).lf + r.hist.at(-3).lf) / 3;
    const profit3 = (r.hist.at(-1).profit + r.hist.at(-2).profit + r.hist.at(-3).profit) / 3;
    const name = `${r.a}–${r.b}`;
    const freq = s.freq || 0;
    const blocked = room(r);
    if (lf > cap * 0.95 && s.dmd > s.cap * 1.05 && blocked) out.push({ kind: 'limit', routeId: r.id, title: `${name} is turning passengers away`, why: `Load factor ${Math.round(lf * 100)}%, but another flight ${blocked}. Slots and rights are sold on the docket or by other airlines.`, value: profit3 / Math.max(1, freq / 7) * 0.3, go: ['industry', 'docket'] });
    else if (lf > cap * 0.95 && s.dmd > s.cap * 1.05 && !canFly(r)) out.push({ kind: 'limit', routeId: r.id, title: `${name} is turning passengers away`, why: `Load factor ${Math.round(lf * 100)}%, but no aircraft that can fly it has room in its day. An idle aircraft, a faster turn or a larger type would carry them.`, value: profit3 / Math.max(1, freq / 7) * 0.3 });
    else if (lf > cap * 0.95 && s.dmd > s.cap * 1.05) out.push({ kind: 'add', routeId: r.id, title: `Add a daily flight on ${name}`, why: `Load factor ${Math.round(lf * 100)}% with ${Math.round((s.dmd / Math.max(1, s.cap) - 1) * 100)}% of demand turned away.`, value: profit3 / Math.max(1, freq / 7) * 0.6, apply: { type: 'rtAdd', a: r.a, b: r.b, n: 1 } });
    else if (profit3 < 0 && lf < cap * 0.6 && freq > 7) out.push({ kind: 'cut', routeId: r.id, title: `Cut a daily flight on ${name}`, why: `Losing $${Math.round(-profit3 / 1000)}K a month at ${Math.round(lf * 100)}% load factor.`, value: -profit3 / Math.max(1, freq / 7) * 0.7, apply: { type: 'rtRemove', a: r.a, b: r.b, n: 1 } });
    else if (profit3 < 0 && lf < cap * 0.5 && freq <= 7 && r.hist.length >= 8) out.push({ kind: 'drop', routeId: r.id, title: `Drop ${name}`, why: `Lost money for months ($${Math.round(-profit3 / 1000)}K/month at ${Math.round(lf * 100)}%).`, value: -profit3, apply: { type: 'routeClose', routeId: r.id } });
  }
  // new-route candidates from hubs/focus cities: big markets where we have no nonstop and the industry is still strong
  const bases = Object.entries(air.stations).filter(([, st]) => st.type !== 'station').map(([id]) => id);
  if (!bases.length) bases.push(air.home);
  const served = new Set(air.routes.map((r) => `${r.a}|${r.b}`));
  const models = [...new Set(air.fleet.map((p) => p.model))];
  const cands = [];
  for (const h of bases) {
    const ha = ap(h);
    for (const dst of W.airports) {
      if (dst.id === h || dst.metroIdx === ha.metroIdx || served.has(`${h}|${dst.id}`) || served.has(`${dst.id}|${h}`)) continue;
      const legal = routeLegal(air.ctry, h, dst.id, t); if (!legal.ok) continue;
      if (legal.rightsAt && (air.rights[legal.rightsAt] || 0) < 1) continue;
      const [b, l] = marketDemand(ha.metroIdx, dst.metroIdx, t);
      const share = dst.od / W.metros[dst.metroIdx].od;
      const pot = (b + l) * share ** 0.6 * refFare(legal.d, t);
      if (pot <= 0) continue;
      cands.push({ h, dst: dst.id, d: legal.d, pot, pax: (b + l) * share ** 0.6 });
    }
  }
  cands.sort((x, y) => y.pot - x.pot);
  // score the most promising candidates with the real planner: the smallest aircraft that fits, one daily round trip
  const byseats = models.map((m) => ac(m)).sort((x, y) => x.seats - y.seats);
  let scored = 0;
  for (const c of cands.slice(0, Math.max(maxNew + 4, 8))) {
    if (scored >= maxNew) break;
    const fit = byseats.find((m) => aircraftFits(m.id, c.h, c.dst, t, true, air.ctry).ok);
    if (!fit) continue;
    const want = Math.min(byseats.length - 1, byseats.findIndex((m) => m.seats * 0.62 * 60 >= c.pax * 0.2 && aircraftFits(m.id, c.h, c.dst, t, true, air.ctry).ok));
    const model = (want >= 0 ? byseats[want] : fit).id;
    let plan = null; try { plan = planRoute(game, air, { a: c.h, b: c.dst, lines: [{ model, freq: 7 }] }, shared); } catch { plan = null; }
    if (!plan?.ok || !(plan.networkDelta > 0)) continue;
    scored++;
    out.push({ kind: 'new', title: `Open ${c.h}–${c.dst}`, why: `A daily ${ac(model).name} would add about $${Math.round(plan.networkDelta / 1000)}K a month across the network (${Math.round((plan.stat?.lf || 0) * 100)}% load factor expected once established; ${Math.round(c.d)} mi).`, value: plan.networkDelta * 0.7, plan: { a: c.h, b: c.dst, model } });
  }
  out.sort((x, y) => y.value - x.value);
  const items = out.slice(0, 30);
  Object.defineProperty(air, '_sugg', { value: { stamp, items }, enumerable: false, configurable: true, writable: true }); // cache; never saved
  return items;
}
