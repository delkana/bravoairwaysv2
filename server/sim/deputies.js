// Deputies: standing rules that run the airline when nobody is looking. They are also the balance harness's strategies.
import { ap, ac, distance } from './world.js';
import { P } from './params.js';
import { clamp, money } from './util.js';
import { isConstrained, rmAt, syncRoutes, isRegModel, gatePool } from './ops.js';
import { slotControlled, fareBounds, REG_T, routeLegal, aircraftFits } from './rules.js';
import { addRoundTrip, removeRoundTrip, hasChain, pairFlights, pairKey, chainProblem, clearTail } from './sched.js';
import { saleLeaseback, hushkit, disposePlane, placeOrder, lessorCap } from './market.js';
import { fuelPerSeatNm, newPrice } from './econ.js';
import { W } from './world.js';
import { yearOf } from './util.js';
import { suggestions } from './advisor.js';

const on = (air, k) => air.away || air.pol.deputies[k];
const easRoute = (game, air, r) => Object.values(game.eas.contracts).some((c) => c.holder === air.id && (c.ap === r.a || c.ap === r.b));

/** is there slot / gate / rights room for one more daily round trip on this route? (ops = last computed operations) */
export function roomFor(game, air, r, ops, t) {
  for (const end of [r.a, r.b]) {
    const a = ap(end), st = air.stations[end];
    if ((a.ctry === 'US' || a.ctry === 'CA') && slotControlled(a, t) && (ops.deps.raw[end] || 0) + 1 > (air.slots[end] || 0)) return false;
    if (isConstrained(a)) {
      const free = gatePool(game, a) - game.airlines.reduce((s2, o) => s2 + (o.dead ? 0 : o.stations[end]?.gates || 0), 0);
      if ((ops.gatesNeed[end] || 0) + 1 > (st?.gates || 0) + Math.max(0, free)) return false;
    }
    if (r.rightsAt === end && (ops.deps.raw[end] || 0) + 1 > (air.rights[end] || 0)) return false;
  }
  return true;
}

/** add a daily flight where demand is turned away at a profit; cut one where the route loses money on thin loads */
export function lfRuleDeputy(game, air, ops, t, al) {
  if (!on(air, 'lfRule') || !ops) return;
  let up = 0, down = 0; const ups = [], downs = [];
  const flown = pairFlights(air);
  for (const r of air.routes) {
    if (r.lfRule === false || !r.stat || r.hist.length < 3 || t - (r.adjT || -99) < 3 || r.stat.idle) continue;
    const h = r.hist, profit = (h.at(-1).profit + h.at(-2).profit + h.at(-3).profit) / 3, lf = (h.at(-1).lf + h.at(-2).lf) / 2;
    const cap = rmAt(t).lf;
    const models = flown.get(pairKey(r.a, r.b));
    const reg = (r.reg || []).slice().sort((x, y) => y.freq - x.freq)[0];
    if (r.stat.dmd > r.stat.cap * 1.04 && profit > 0) {
      if (!roomFor(game, air, r, ops, t)) continue;
      if (models && models.size) {
        const model = [...models.entries()].sort((x, y) => y[1] - x[1])[0][0];
        const size = ac(model)?.seats || 120;
        const others = [...new Set(air.fleet.filter((p) => p.status === 'active' && !hasChain(p) && p.model !== model && aircraftFits(p.model, r.a, r.b, t, p.hush, air.ctry).ok).map((p) => p.model))].sort((x, y) => Math.abs((ac(x)?.seats || 0) - size) - Math.abs((ac(y)?.seats || 0) - size));
        const used = [model, ...others].find((m) => addRoundTrip(game, air, r, { model: m }).ok);
        if (used) { r.adjT = t; up++; ups.push(used === model ? `${r.a}–${r.b}` : `${r.a}–${r.b} (with an idle ${ac(used)?.name || used})`); }
      } else if (reg && (air.regionalAdds || 0) < 8) { reg.freq += 7; air.regionalAdds = (air.regionalAdds || 0) + 0.3; r.adjT = t; up++; ups.push(`${r.a}–${r.b}`); }
    } else if (profit < 0 && lf < cap * 0.78) {
      const weekly = (models ? [...models.values()].reduce((s, x) => s + x, 0) / 2 : 0) + (r.reg || []).reduce((s, x) => s + x.freq, 0);
      if (weekly < 14 || (easRoute(game, air, r) && weekly <= 14)) continue;
      if (models && models.size && removeRoundTrip(air, r.a, r.b)) { r.adjT = t; down++; downs.push(`${r.a}–${r.b}`); }
      else if (reg && reg.freq >= 14) { reg.freq -= 7; r.adjT = t; down++; downs.push(`${r.a}–${r.b}`); }
    }
  }
  if (up || down) al.push({ kind: 'deputy', text: `Load-factor rule: ${up ? `added a daily flight on ${ups.slice(0, 6).join(', ')}${ups.length > 6 ? ` and ${ups.length - 6} more` : ''}` : ''}${up && down ? '; ' : ''}${down ? `cut one on ${downs.slice(0, 6).join(', ')}${downs.length > 6 ? ` and ${downs.length - 6} more` : ''}` : ''}.` });
}

/** put idle aircraft to work on the advisor's best new-route ideas (the deployment plan for deliveries) */
export function growthDeputy(game, air, ops, t, al) {
  const thr = air.pol.deputies.growth;
  if ((thr == null && !air.away) || !ops) return;
  if (t % 2 !== 0) return;
  const idle = air.fleet.filter((p) => p.status === 'active' && !hasChain(p));
  const keep = air.fleet.length < 8 ? 0 : Math.max(1, Math.round(air.fleet.length * 0.04)); // larger fleets leave a spare or two
  if (idle.length <= keep) return;
  const sugg = suggestions(game, air, 6).filter((s) => s.kind === 'new' && s.plan.model && s.value >= (thr ?? 0));
  let opened = 0;
  for (const s of sugg) {
    if (opened >= Math.min(3, idle.length - keep)) break;
    const b = ap(s.plan.b);
    if (isConstrained(b)) { const free = gatePool(game, b) - game.airlines.reduce((s2, o) => s2 + (o.dead ? 0 : o.stations[b.id]?.gates || 0), 0); if ((ops.gatesNeed[b.id] || 0) + 1 > (air.stations[b.id]?.gates || 0) + Math.max(0, free)) continue; }
    if ((b.ctry === 'US' || b.ctry === 'CA') && slotControlled(b, t) && (air.slots[b.id] || 0) < (ops.deps.raw[b.id] || 0) + 1) continue;
    const model = idle.find((p) => aircraftFits(p.model, s.plan.a, s.plan.b, t, p.hush, air.ctry).ok)?.model;
    if (!model) continue;
    const r = { id: `r${(game.seq = (game.seq || 0) + 1).toString(36)}`, a: s.plan.a, b: s.plan.b, d: distance(s.plan.a, s.plan.b), reg: [], pL: 1, pB: 1, auto: true, openT: t, hist: [], stat: null };
    air.routes.push(r);
    if (!addRoundTrip(game, air, r, { model }).ok) { air.routes.pop(); continue; }
    syncRoutes(game, air, t); opened++;
    al.push({ kind: 'deputy', text: `Growth deputy opened ${r.a}–${r.b} with a daily ${ac(model).name}.` });
  }
}

/** hush-kit Stage 2 aircraft that are still flying six months before the deadline */
export function fleetDeputy(game, air, t, al) {
  if (!on(air, 'fleet')) return;
  const dl = air.ctry === 'CA' ? REG_T.stage3CA : REG_T.stage3US;
  if (dl - t !== 6) return;
  let n = 0;
  for (const p of air.fleet) { const m = ac(p.model); if (m.stage === 2 && !p.hush && m.hushkit && hasChain(p) && hushkit(game, air, p, t).ok) n++; }
  if (n) al.push({ kind: 'deputy', text: `Fleet deputy hush-kitted ${n} Stage 2 aircraft ahead of the noise deadline.` });
}

/**
 * Fleet renewal: every quarter, aircraft older than the chosen age hand their timetables to younger aircraft.
 * Idle younger aircraft (beyond the spares being kept) are used first; otherwise it bids on a suitable used aircraft
 * or orders a new one (at most two acquisitions a quarter), and the swap happens when the replacement arrives.
 */
export function renewalDeputy(game, air, t, al) {
  const years = air.pol.deputies.renew || (air.away ? 26 : null);
  if (!years || (t - game.t0) % 3 !== 1) return;
  const y = yearOf(t), maxAge = years * 12;
  const old = air.fleet.filter((p) => p.status === 'active' && hasChain(p) && t - p.builtT > maxAge).sort((a, b) => a.builtT - b.builtT);
  if (!old.length) return;
  const idleBy = () => { const m = {}; for (const p of air.fleet) if (p.status === 'active' && !hasChain(p)) m[p.model] = (m[p.model] || 0) + 1; return m; };
  const canFly = (model, hush, p) => { let from = p.base; for (const to of p.chain) { if (!aircraftFits(model, from, to, t, hush, air.ctry).ok) return false; from = to; } return true; };
  const pending = air.orders.length + game.market.used.filter((L) => L.offers?.[air.id]).length;
  let acquired = 0; const did = [];
  for (const p of old) {
    const m = ac(p.model), idle = idleBy();
    // 1. a younger idle aircraft that can fly this rotation and is not being kept as a spare
    const cand = air.fleet.filter((q) => q.status === 'active' && !hasChain(q) && t - q.builtT < maxAge - 48 && idle[q.model] > (air.spareTarget?.[q.model] || 0) && canFly(q.model, q.hush, p))
      .sort((a, b) => Math.abs(ac(a.model).seats - m.seats) - Math.abs(ac(b.model).seats - m.seats) || b.builtT - a.builtT)[0];
    if (cand) {
      const keep = { base: cand.base, dep0: cand.dep0, days: cand.days, chain: cand.chain, holds: cand.holds };
      Object.assign(cand, { base: p.base, dep0: p.dep0, days: p.days, chain: p.chain.slice(), holds: (p.holds || []).slice() });
      if (chainProblem(air, cand)) { Object.assign(cand, keep); continue; }
      clearTail(p);
      const leftOnLease = p.own === 'lease' ? p.lease.endT - t : 0;
      if (p.own === 'lease' && leftOnLease > 6) { p.returnAtEnd = true; did.push(`${cand.reg} (${ac(cand.model).name}) took over from ${p.reg}, which goes back to its lessor at the end of the lease`); }
      else { const r = disposePlane(game, air, p, t, 'dealer'); did.push(`${cand.reg} (${ac(cand.model).name}) took over from ${p.reg} (${m.name}, ${Math.round((t - p.builtT) / 12)} years), ${p.own === 'lease' ? 'returned to its lessor' : `sold for ${money(r.proceeds || 0)}`}`); }
      continue;
    }
    // 2. find a replacement: similar size, enough range for this rotation
    if (acquired >= 2 || pending + acquired >= Math.max(2, Math.ceil(old.length / 2))) continue;
    const fitsSize = (x) => x.seats >= m.seats * 0.85 && x.seats <= m.seats * 1.4 && x.cat === m.cat;
    const liquid = air.cash + Math.max(0, air.revolver.limit - air.revolver.drawn), rev = air.fin.m.at(-1)?.rev || 0;
    const L = game.market.used.filter((x) => !x.seller && !x.offers[air.id] && (t - x.plane.builtT) / 12 <= 12 && fitsSize(ac(x.plane.model)) && canFly(x.plane.model, x.plane.hush, p))
      .sort((a, b) => (air.fleet.some((q) => ac(q.model).family === ac(b.plane.model).family) ? 1 : 0) - (air.fleet.some((q) => ac(q.model).family === ac(a.plane.model).family) ? 1 : 0) || b.plane.builtT - a.plane.builtT)[0]; // a family already flown first, then the youngest
    if (L) {
      const lease = L.leasable && (liquid < L.ask * 1.2 || liquid < rev * 2) && (air.leasedThisYear || 0) < lessorCap(t);
      if (lease || liquid > L.ask * 0.3 + rev) { L.offers[air.id] = lease ? { mode: 'lease', amount: L.ask, term: 96 } : { mode: 'buy', amount: L.ask, finance: 'loan' }; if (L.expT <= L.firmT) L.expT = L.firmT + 1; acquired++; did.push(`${lease ? 'asked to lease' : 'bid on'} a ${Math.round((t - L.plane.builtT) / 12)}-year-old ${ac(L.plane.model).name} to replace ${p.reg}`); continue; }
    }
    const type = W.aircraft.filter((x) => y >= x.from && y <= x.to && fitsSize(x) && canFly(x.id, true, p)).sort((a, b) => fuelPerSeatNm(a) - fuelPerSeatNm(b))[0];
    if (type && liquid > rev * 1.5) {
      const viaLessor = y >= 1988 && (air.leasedThisYear || 0) < lessorCap(t) && liquid < newPrice(type, t);
      if (viaLessor) { air.leasedThisYear = (air.leasedThisYear || 0) + 1; air.orders.push({ id: `o${(game.seq = (game.seq || 0) + 1).toString(36)}`, model: type.id, t: t + 8, price: newPrice(type, t), deposit: 0, finance: 'lease', orderedT: t }); acquired++; did.push(`asked a lessor for a new ${type.name} to replace ${p.reg}`); }
      else { const r = placeOrder(game, air, type.id, 1, 'loan', t); if (r.ok) { acquired++; did.push(`ordered a new ${type.name} to replace ${p.reg} (delivery in ${r.lead} months)`); } }
    }
  }
  if (did.length) al.push({ kind: 'deputy', pri: 2, text: `Fleet renewal: ${did.slice(0, 5).join('; ')}${did.length > 5 ? `; and ${did.length - 5} more` : ''}.` });
}

/** act before the airline runs out of money */
export function solvencyDeputy(game, air, F, t, al) {
  if (!on(air, 'solvency')) return;
  const burn = -Math.min(0, F.net + F.deprec);
  if (burn <= 0) return;
  const liquid = air.cash + Math.max(0, air.revolver.limit - air.revolver.drawn);
  if (liquid > burn * 6) return;
  const losers = air.routes.filter((r) => r.stat && r.hist.length >= 3 && r.hist.slice(-3).every((h) => h.profit < 0) && !easRoute(game, air, r))
    .sort((x, y) => x.stat.profit - y.stat.profit).slice(0, 3);
  const cut = [];
  for (const r of losers) { if (removeRoundTrip(air, r.a, r.b)) cut.push(`${r.a}–${r.b}`); else if ((r.reg || []).length) { r.reg[0].freq = Math.max(0, r.reg[0].freq - 7); if (!r.reg[0].freq) r.reg.shift(); cut.push(`${r.a}–${r.b}`); } }
  if (cut.length) al.push({ kind: 'deputy', pri: 2, text: `Solvency deputy cut flying on ${cut.join(', ')} (losing money).` });
  if (liquid < burn * 3) {
    const owned = air.fleet.filter((p) => p.own === 'own' && p.status === 'active').sort((x, y) => y.builtT - x.builtT);
    if (owned.length) { const r = saleLeaseback(game, air, owned[0], t, true); if (r.ok) al.push({ kind: 'deputy', pri: 2, text: `Solvency deputy sold and leased back a ${ac(owned[0].model).name} for ${money(r.cash)}.` }); }
  }
}

/** monthly fare setting for one route */
export function pricingDeputy(air, r, row, t) {
  if (!r.auto || !r.stat) return;
  const cap = row.leg.capLF, lf = r.stat.lf, s = r.stat;
  const pos = air.pol.pricePos || 1;
  let aL = pos, aB = pos * (pos < 1 ? 1.02 : 1), floorL = Math.max(0.6, pos - 0.14);
  // the less of the market the industry and rivals hold, the more pricing power (kept below the level that invites the industry back)
  const power = clamp((s.share - 0.3) / 0.5, 0, 1);
  aB *= 1 + 0.14 * power; aL *= 1 + 0.04 * power;
  // scarce seats are priced up, but only so far above the anchor, and the premium melts when the seats stop selling out
  if (s.dmd > s.cap * 1.03 || lf >= cap * 0.97) { r.pL = Math.min(r.pL * 1.02, aL * 1.3); r.pB = Math.min(r.pB * 1.01, aB * 1.25); }
  else if (lf < cap * 0.75 && s.profit < 0) r.pL = Math.max(floorL, r.pL * 0.975);
  else r.pL += (aL - r.pL) * 0.2;
  r.pB += (aB - r.pB) * 0.25;
  const [lo, hi] = fareBounds(air.ctry, r.a, r.b, t);
  r.pL = clamp(r.pL, Math.max(lo, 0.5), Math.min(hi, 1.45)); r.pB = clamp(r.pB, Math.max(lo, 0.6), Math.min(hi, 1.7));
}
