// Deputies: standing rules that run the airline when nobody is looking. They are also the balance harness's strategies.
import { ap, ac, distance } from './world.js';
import { P } from './params.js';
import { clamp, money } from './util.js';
import { isConstrained, rmAt, syncRoutes, isRegModel } from './ops.js';
import { slotControlled, fareBounds, REG_T, routeLegal, aircraftFits } from './rules.js';
import { addRoundTrip, removeRoundTrip, hasChain, pairFlights, pairKey } from './sched.js';
import { saleLeaseback, hushkit } from './market.js';
import { suggestions } from './advisor.js';

const on = (air, k) => air.away || air.pol.deputies[k];
const easRoute = (game, air, r) => Object.values(game.eas.contracts).some((c) => c.holder === air.id && (c.ap === r.a || c.ap === r.b));

/** is there slot / gate / rights room for one more daily round trip on this route? (ops = last computed operations) */
export function roomFor(game, air, r, ops, t) {
  for (const end of [r.a, r.b]) {
    const a = ap(end), st = air.stations[end];
    if ((a.ctry === 'US' || a.ctry === 'CA') && slotControlled(a, t) && (ops.deps.raw[end] || 0) + 1 > (air.slots[end] || 0)) return false;
    if (isConstrained(a) && (ops.gatesNeed[end] || 0) + 1 > (st?.gates || 0)) return false;
    if (r.rightsAt === end && (ops.deps.raw[end] || 0) + 1 > (air.rights[end] || 0)) return false;
  }
  return true;
}

/** add a daily flight where demand is turned away at a profit; cut one where the route loses money on thin loads */
export function lfRuleDeputy(game, air, ops, t, al) {
  if (!on(air, 'lfRule') || !ops) return;
  let up = 0, down = 0;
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
        if (addRoundTrip(game, air, r, { model }).ok) { r.adjT = t; up++; }
      } else if (reg && (air.regionalAdds || 0) < 8) { reg.freq += 7; air.regionalAdds = (air.regionalAdds || 0) + 0.3; r.adjT = t; up++; }
    } else if (profit < 0 && lf < cap * 0.78) {
      const weekly = (models ? [...models.values()].reduce((s, x) => s + x, 0) / 2 : 0) + (r.reg || []).reduce((s, x) => s + x.freq, 0);
      if (weekly < 14 || (easRoute(game, air, r) && weekly <= 14)) continue;
      if (models && models.size && removeRoundTrip(air, r.a, r.b)) { r.adjT = t; down++; }
      else if (reg && reg.freq >= 14) { reg.freq -= 7; r.adjT = t; down++; }
    }
  }
  if (up || down) al.push({ kind: 'deputy', text: `Load-factor rule: ${up ? `added a daily flight on ${up} route${up > 1 ? 's' : ''}` : ''}${up && down ? ', ' : ''}${down ? `cut one on ${down}` : ''}.` });
}

/** put idle aircraft to work on the advisor's best new-route ideas (the deployment plan for deliveries) */
export function growthDeputy(game, air, ops, t, al) {
  const thr = air.pol.deputies.growth;
  if ((thr == null && !air.away) || !ops) return;
  if (t % 2 !== 0) return;
  const idle = air.fleet.filter((p) => p.status === 'active' && !hasChain(p));
  const keep = Math.max(1, Math.round(air.fleet.length * 0.04)); // leave a spare or two
  if (idle.length <= keep) return;
  const sugg = suggestions(game, air, 30).filter((s) => s.kind === 'new' && s.plan.model && s.value >= (thr ?? 0));
  let opened = 0;
  for (const s of sugg) {
    if (opened >= Math.min(3, idle.length - keep)) break;
    const b = ap(s.plan.b);
    if (isConstrained(b) && !(air.stations[b.id]?.gates > (ops.gatesNeed[b.id] || 0))) continue;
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
  aB *= 1 + 0.22 * power; aL *= 1 + 0.07 * power;
  if (s.dmd > s.cap * 1.03 || lf >= cap * 0.97) { r.pL *= 1.03; r.pB *= 1.012; }
  else if (lf < cap * 0.75 && s.profit < 0) r.pL = Math.max(floorL, r.pL * 0.975);
  else r.pL += (aL - r.pL) * 0.2;
  r.pB += (aB - r.pB) * 0.25;
  const [lo, hi] = fareBounds(air.ctry, r.a, r.b, t);
  r.pL = clamp(r.pL, Math.max(lo, 0.5), Math.min(hi, 1.6)); r.pB = clamp(r.pB, Math.max(lo, 0.6), Math.min(hi, 1.8));
}
