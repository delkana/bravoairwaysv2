// What-if simulation, route planner estimates and network suggestions.
import { W, ap, ac, marketDemand, refFare, REF_LEIS, REF_BIZ, regionalType, REGIONAL_CLASSES } from './world.js';
import { P } from './params.js';
import { clamp, yearOf, NM_PER_MI } from './util.js';
import { eventsAt } from './events.js';
import { simulateDemand, WEEKS } from './demand.js';
import { computeOps, buildDemandInputs, rmAt } from './ops.js';
import { makeCtx, rowEconomics, fuelAdjOf } from './routecalc.js';
import { routeLegal, aircraftFits } from './rules.js';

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
export function planRoute(game, air, change) {
  const t = game.t;
  const legal = routeLegal(air.ctry, change.a, change.b, t);
  if (!legal.ok) return { ok: false, error: legal.reason };
  const base = simAll(game);
  const ai = game.airlines.findIndex((a) => a.id === air.id);
  const before = airlineContribution(game, air, base.opsByAir[ai], base.ev, t);
  const cl = cloneAir(air);
  let r = change.routeId ? cl.routes.find((x) => x.id === change.routeId) : cl.routes.find((x) => (x.a === change.a && x.b === change.b) || (x.a === change.b && x.b === change.a));
  const isNew = !r;
  if (!r) { r = { id: '_plan', a: change.a, b: change.b, reg: [], pL: 1, pB: 1, auto: true, openT: t - 99, goodwill: true, hist: [], stat: null }; cl.routes.push(r); }
  r.plan = change.lines.map((l) => ({ model: l.model, freq: Math.max(0, Math.round(l.freq)) })); // flights added on top of what already flies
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
  const mk = game._markets?.get(mi * W.M + mj);
  const live = game.airlines;
  return { a: aId, b: bId, d, realB: Math.round(b), realL: Math.round(l), refL: refFare(d, game.t) * REF_LEIS, refB: refFare(d, game.t) * REF_BIZ,
    roi: game.roi[mi * W.M + mj] ?? 1, noRoi: W.metros[mi].eas || W.metros[mj].eas,
    roiPax: mk ? Math.round(mk.roiPax) : null, by: mk ? mk.by.map((e) => ({ id: live[e.al]?.id, name: live[e.al]?.name, pax: Math.round(e.pax), freq: e.freq, fareL: e.fareL, fareB: e.fareB, nonstop: e.ns })) : [] };
}

/** Ranked suggestions for one airline: frequency changes, gauge, cuts, and new-route candidates from hubs. */
export function suggestions(game, air, maxNew = 8) {
  const t = game.t, out = [];
  const cap = rmAt(t).lf;
  for (const r of air.routes) {
    const s = r.stat; if (!s || r.hist.length < 4) continue;
    const lf = (r.hist.at(-1).lf + r.hist.at(-2).lf + r.hist.at(-3).lf) / 3;
    const profit3 = (r.hist.at(-1).profit + r.hist.at(-2).profit + r.hist.at(-3).profit) / 3;
    const name = `${r.a}–${r.b}`;
    const freq = s.freq || 0;
    if (lf > cap * 0.95 && s.dmd > s.cap * 1.05) out.push({ kind: 'add', routeId: r.id, title: `Add a daily flight on ${name}`, why: `Load factor ${Math.round(lf * 100)}% with ${Math.round((s.dmd / Math.max(1, s.cap) - 1) * 100)}% of demand turned away.`, value: profit3 / Math.max(1, freq / 7) * 0.6, apply: { type: 'routeFreq', routeId: r.id, delta: 7 } });
    else if (profit3 < 0 && lf < cap * 0.6 && freq > 7) out.push({ kind: 'cut', routeId: r.id, title: `Cut a daily flight on ${name}`, why: `Losing ${Math.round(-profit3 / 1000)}K a month at ${Math.round(lf * 100)}% load factor.`, value: -profit3 / Math.max(1, freq / 7) * 0.7, apply: { type: 'routeFreq', routeId: r.id, delta: -7 } });
    else if (profit3 < 0 && lf < cap * 0.5 && freq <= 7 && r.hist.length >= 8) out.push({ kind: 'drop', routeId: r.id, title: `Drop ${name}`, why: `Lost money for months (${Math.round(-profit3 / 1000)}K/month at ${Math.round(lf * 100)}%).`, value: -profit3, apply: { type: 'routeClose', routeId: r.id } });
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
  for (const c of cands.slice(0, maxNew)) {
    const fit = models.find((m) => aircraftFits(m, c.h, c.dst, t, true, air.ctry).ok);
    out.push({ kind: 'new', title: `Open ${c.h}–${c.dst}`, why: `${Math.round(c.pax / 100) * 100} passengers a month fly this market (${Math.round(c.d)} mi)${fit ? '' : '; no aircraft in your fleet can fly it'}.`, value: c.pot * 0.02, plan: { a: c.h, b: c.dst, model: fit || null } });
  }
  out.sort((x, y) => y.value - x.value);
  return out.slice(0, 30);
}
