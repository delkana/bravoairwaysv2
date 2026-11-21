// Route-level economics shared by the monthly settlement and the planner/advisor.
import { ap, ac, cpi, wageIdx, commission, pilotShortage, refFare, REF_BIZ, HIST } from './world.js';
import { P } from './params.js';
import { clamp, yearOf, annualAt } from './util.js';
import { lineCost, aircraftValue } from './econ.js';
import { WEEKS } from './demand.js';
import { bagRevenue, distFactor, turnMinutes } from './policy.js';
import { prodIdx } from './econ.js';
import { cabinDemand } from './cabins.js';

export const fuelAdjOf = (game, t) => 1 + 0.15 * clamp(game.world.fuel / annualAt(HIST.FUEL, t) - 1, -0.5, 1);

export function makeCtx(game, air, ev, t) {
  const cb = { cpi: cpi(t) * prodIdx(t), cpiRaw: cpi(t), wage: wageIdx(t), fuelPrice: game.world.fuel, shortage: pilotShortage(t), security: ev.security, fuelAdj: fuelAdjOf(game, t) };
  if (air.ctry === 'CA') cb.fuelPrice *= P.canadaFuel;
  let fuelEff = cb.fuelPrice;
  if (air.pol.hedge && t < air.pol.hedge.untilT) fuelEff = air.pol.hedge.pct * air.pol.hedge.price + (1 - air.pol.hedge.pct) * cb.fuelPrice;
  const avgAge = {}, hushShare = {}, cnt = {}, ownCost = {}, famCount = {};
  for (const p of air.fleet) {
    cnt[p.model] = (cnt[p.model] || 0) + 1;
    const fam = ac(p.model).family; famCount[fam] = (famCount[fam] || 0) + 1;
    avgAge[p.model] = (avgAge[p.model] || 0) + (t - p.builtT) / 12;
    hushShare[p.model] = (hushShare[p.model] || 0) + (p.hush ? 1 : 0);
    ownCost[p.model] = (ownCost[p.model] || 0) + (p.own === 'lease' ? p.lease.rent : aircraftValue(game, p, t) * 0.011);
  }
  let fleetAge = 0;
  for (const m of Object.keys(cnt)) { fleetAge += avgAge[m]; avgAge[m] /= cnt[m]; hushShare[m] /= cnt[m]; ownCost[m] /= cnt[m]; }
  fleetAge = air.fleet.length ? fleetAge / air.fleet.length : 8;
  const stationLabor = (r) => {
    let f = 1;
    for (const end of [r.a, r.b]) { const st = air.stations[end]; if (st?.type === 'hub' && st.bankT?.length) f += ((st.bankT.length <= 4 ? P.hub.bankLaborPeaky : P.hub.bankLabor) - 1) / 2; }
    return f;
  };
  const anc = { perPax: bagRevenue(air) / prodIdx(t) };
  return { ...cb, fuelEff, avgAge, hushShare, cnt, ownCost, famCount, fleetAge, stationLabor, anc, comm: (commission(t) + (P.salesPct[0] + (P.salesPct[1] - P.salesPct[0]) * clamp((yearOf(t) - P.salesYears[0]) / (P.salesYears[1] - P.salesYears[0]), 0, 1)) * (0.5 + 0.5 * air.labor.staff.wage)) * distFactor(air), premGen: air.pol.premiumGen || 1 };
}

/** economics of one operated route for the month; row comes from computeOps with row.out / row.leg attached */
export function rowEconomics(game, air, row, ctx, t) {
  const r = row.route, o = row.out, c = ctx.cpi, d = r.d;
  const pax = o.paxB + o.paxL;
  const seatsM = row.freq * WEEKS * 2 * row.seats;
  const premGen = ctx.premGen;
  const rf = refFare(d, t) * ctx.fuelAdj;
  // premium cabins: who buys them, capped by the seats actually fitted
  const cd = cabinDemand(d, yearOf(t), row.wide, premGen), flightsM = row.freq * WEEKS * 2;
  let prem = 0, premPax = 0; const cabPax = {};
  let leftB = o.paxB, leftL = o.paxL;
  for (const k of ['F', 'J', 'W']) {
    const seatsC = (row.cab?.[k] || 0) * flightsM * 0.85; if (seatsC <= 0) { cabPax[k] = 0; continue; }
    const wantB = leftB * cd[k].biz, wantL = leftL * cd[k].leis;
    const f = Math.min(1, seatsC / Math.max(1, wantB + wantL));
    const b = wantB * f, l = wantL * f;
    leftB -= b; leftL -= l; cabPax[k] = Math.round(b + l); premPax += b + l;
    prem += (b * row.leg.pB + l * row.leg.pL) * cd[k].premium * rf;
  }
  const ancRev = pax * ctx.anc.perPax * c;
  let cargo = 0, own = 0, bh = 0, regBH = 0, fuelGal = 0;
  const rc = { fuel: 0, crew: 0, maint: 0, airport: 0, service: 0, regional: 0 };
  for (const L of row.lines) {
    if (L.eff <= 0) continue;
    const share = seatsM > 0 ? (L.eff * WEEKS * 2 * L.seats) / seatsM : 0;
    const lc = lineCost(game, air, r, L.line, L.g, L.eff, pax * share, ctx);
    for (const k of Object.keys(rc)) rc[k] += lc[k];
    fuelGal += lc.fuelGal; bh += lc.bh;
    if (L.g.reg) regBH += lc.bh;
    else {
      // aircraft tied up by this flying: round-trip cycle time against a 13-hour day (up to 20 h on long haul)
      const turnH = turnMinutes(air, L.line.model, L.g.block) / 60, dayH = 13 + clamp((L.g.block - 3) / 5, 0, 1) * 7;
      own += L.eff * ((2 * (L.g.block + turnH)) / (7 * dayH)) * (ctx.ownCost[L.line.model] ?? aircraftValue(game, { model: L.line.model, builtT: t - 96, checkT: t + 40 }, t) * 0.011);
      const m = L.g.type;
      if (m.cargo > 0) cargo += lc.deps * m.cargo * 0.45 * d * 0.3 * c * (m.cat === 'WB' ? 1 : 0.25) * (d > 800 ? 1 : 0.4);
    }
  }
  const rev = o.rev + prem + ancRev + cargo;
  const dist = (o.rev + prem) * ctx.comm;
  const cost = rc.fuel + rc.crew + rc.maint + rc.airport + rc.service + rc.regional + dist;
  const lf = seatsM > 0 ? pax / seatsM : 0;
  const stat = { pax: Math.round(pax), paxB: Math.round(o.paxB), conn: Math.round(o.connPax), beyond: Math.round(o.beyondPax), lf, rev, cost, own, profit: rev - cost - own,
    freq: row.freq, seats: Math.round(row.seats), share: o.localShare, roiShare: o.roiShare, competitors: o.competitors,
    dmd: Math.round(o.dmdB + o.dmdL), cap: Math.round(seatsM * row.leg.capLF), fareL: rf * 0.8 * row.leg.fareL, fareB: rf * 1.6 * row.leg.fareB, prem: Math.round(premPax), cabPax, premRev: prem,
    fuel: rc.fuel, crew: rc.crew, maint: rc.maint, airport: rc.airport, svc: rc.service + rc.regional, distc: dist };
  return { stat, parts: { paxRev: o.rev, prem, anc: ancRev, cargo, dist, ...rc, fuelGal, bh, regBH, pax, rpm: pax * d, asm: seatsM * d, local: Math.max(0, pax - o.connPax - o.beyondPax) } };
}
