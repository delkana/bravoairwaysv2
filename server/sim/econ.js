// Economics helpers: aircraft values, lease rates, per-line operating costs, credit, equity value.
import { W, ac, ap, cpi, wageIdx, baseRate, fuelBase, KG_PER_GAL, blockHours, regionalType, pilotShortage, distance } from './world.js';
import { P } from './params.js';
import { clamp, yearOf, NM_PER_MI } from './util.js';
import { WEEKS } from './demand.js';
import { serviceCost, cabinCrewFor, groundFactor } from './policy.js';
import { seatsFor } from './cabins.js';
import { apAt } from './eras.js';

// ---------- aircraft ----------
export const fuelPerSeatNm = (m) => m.fuel / (m.seats * m.speed);
const frontierCache = new Map();
/** best fuel-per-seat-nm among types of the same category deliverable by this year */
function frontier(cat, year) {
  const k = cat + year; let v = frontierCache.get(k);
  if (v === undefined) {
    v = Infinity;
    for (const m of W.aircraft) if (m.cat === cat && m.from <= year) v = Math.min(v, fuelPerSeatNm(m));
    frontierCache.set(k, v);
  }
  return v;
}
export const realFuelIdx = (game, t) => (game.world.fuel / cpi(t)) / 2.0;

/** 0.25..1.1: how much the market wants this type today */
export function desirability(game, m, t, hushed = false) {
  const y = yearOf(t);
  const rel = fuelPerSeatNm(m) / frontier(m.cat, y);
  let d = 1 - (rel - 1) * 0.5 * clamp(realFuelIdx(game, t), 0.3, 2.2);
  if (m.crew === 3 && y >= 1984) d *= 0.88;
  if (m.stage === 2 && !hushed) d *= y >= 2000 ? 0.25 : y >= 1994 ? 0.6 : y >= 1990 ? 0.85 : 1;
  if (m.engines >= 4 && y > 2005) d *= 0.85;
  const dump = game.world.dump?.[m.id];
  if (dump && t < dump.until) d *= dump.mult + (1 - dump.mult) * (1 - (dump.until - t) / 18);
  return clamp(d, 0.2, 1.1);
}
export const newPrice = (m, t) => m.price * 1e6 * cpi(t);
export function ageCurve(ageYears) {
  return Math.max(P.scrapPct, 0.92 * Math.exp(-ageYears / 14) - 0.02 * (ageYears / 10));
}
/** appraised market value of an aircraft */
export function aircraftValue(game, plane, t) {
  const m = ac(plane.model);
  const age = Math.max(0, (t - plane.builtT) / 12);
  let v = newPrice(m, t) * ageCurve(age) * desirability(game, m, t, plane.hush) * game.world.cycle;
  // months to heavy check: a fresh check adds value, an imminent one subtracts
  const toCheck = clamp((plane.checkT - t) / 84, 0, 1);
  v *= 0.9 + 0.14 * toCheck;
  if (plane.resale) v *= plane.resale;
  return Math.max(v, newPrice(m, t) * P.scrapPct * 0.8);
}
/** manufacturers discount types nobody wants */
export function orderPrice(game, m, t, qty, isLaunch) {
  let p = newPrice(m, t);
  const des = desirability(game, m, t, true);
  if (des < 0.85) p *= 1 - 0.5 * (0.85 - des);
  let vd = 0; for (const [n, d] of P.volumeDisc) if (qty >= n) { vd = d; break; }
  p *= 1 - vd;
  if (isLaunch) p *= 1 - P.launchDiscount;
  return p;
}
export function creditSpread(air) { return air.credit?.spread ?? 0.03; }
/** monthly lease factor, fixed at signing: real base rate + credit spread + lessor margin, plus depreciation */
export function leaseRate(game, air, t, term = 60) {
  const infl = t >= 12 ? cpi(t) / cpi(t - 12) - 1 : 0.1;
  const real = Math.max(0.01, baseRate(t) - infl);
  const adj = term <= 36 ? 1.1 : term >= 96 ? 0.92 : 1;
  return ((real + creditSpread(air) + P.leaseMargin) / 12 + P.leaseDeprec) * adj;
}
export function heavyCheckCost(m, t) { return newPrice(m, t) * P.heavyCheckPct; }

export { seatsFor, premiumSeats } from './cabins.js';

// ---------- airline operating traits ----------
/** monthly operating cost of a fleet line at an effective weekly frequency */
export function lineCost(game, air, route, line, g, freq, pax, ctx) {
  const t = game.t, c = ctx.cpi, type = g.type;
  const deps = freq * WEEKS * 2; // one-way flights per month
  const bh = deps * g.block;
  const fuelGal = (bh * type.fuel) / KG_PER_GAL;
  const a = apAt(route.a, t), b = apAt(route.b, t);
  const apCost = (a.cost + b.cost) / 2;
  const out = { fuelGal, fuel: 0, crew: 0, maint: 0, airport: 0, service: 0, regional: 0, bh, deps };
  if (g.reg) {
    const owned = air.pol.regionalOwned ? P.regionalOwnedDisc : 1;
    out.regional = bh * type.costHr * c * owned * P.regionalMargin * (1 + 0.25 * ctx.shortage) * ctx.wage ** 0.5;
    out.fuel = fuelGal * ctx.fuelPrice; // unhedged (contract passes fuel through)
    out.airport = deps * (type.seats * 0.32 * P.landingPerTonne * apCost + P.groundRJ * apCost) * c + pax * P.paxFee * apCost * c;
    const svReg = serviceCost(air, Math.min(g.block, 1.2)) * 0.6;
    out.service = pax * svReg * c;
    return out;
  }
  const seats = line.seats ?? seatsFor(type, air.cfg[line.model] || 'std', yearOf(t));
  const hush = ctx.hushShare?.[line.model] || 0;
  out.fuel = fuelGal * (1 + 0.03 * hush) * ctx.fuelEff; // $ per gal incl. hedge
  const wP = air.labor.pilots.wage * ctx.wage * (1 + 0.12 * ctx.shortage), wS = air.labor.staff.wage * ctx.wage;
  const prod = 1 - (air.labor.pilots.prod || 0);
  out.crew = bh * ((P.cockpitBase + P.cockpitPerSeat * type.seats) * (type.crew === 3 ? P.cockpit3 : 1) * wP * prod
    + cabinCrewFor(air, seats) * P.cabinPerHr * wS * (1 - (air.labor.staff.prod || 0))) * c;
  const age = ctx.avgAge?.[line.model] ?? 8;
  const ageF = age <= 8 ? 0.8 + 0.025 * age : 1 + 0.025 * (age - 8);
  const small = (ctx.famCount?.[type.family] ?? 99) < P.smallFamily ? P.smallFamilyMaint : 1;
  out.maint = bh * P.maintPerHr * type.maint * ageF * small * air.pol.maintPct * c * (0.75 + 0.25 * ctx.wage);
  const ground = (type.cat === 'WB' ? P.groundWB : P.groundNB) * wS * ctx.stationLabor(route) * groundFactor(air);
  out.airport = deps * (type.mtow * P.landingPerTonne * apCost + ground * apCost ** 0.5) * c + pax * (P.paxFee * apCost + ctx.security) * c;
  const svc1 = serviceCost(air, g.block);
  out.service = pax * svc1 * c * (1 + 2.5 * (line.premShare || 0)); // premium cabins cost more to cater and staff
  return out;
}

/**
 * Industry productivity: non-fuel unit costs fall in real terms over the decades (bigger aircraft per employee, automation,
 * outsourcing), which is what let real fares halve. 1.0 in 1981.
 */
export function prodIdx(t) {
  const y = yearOf(t) + ((t % 12) + 12) % 12 / 12;
  const pts = P.productivity;
  for (let i = 1; i < pts.length; i++) if (y <= pts[i][0]) { const [y0, v0] = pts[i - 1], [y1, v1] = pts[i]; return v0 + (v1 - v0) * clamp((y - y0) / (y1 - y0), 0, 1); }
  return pts[pts.length - 1][1];
}

// ---------- finance ----------
export function totalDebt(air) { let d = air.revolver.drawn; for (const l of air.loans) d += l.principal; return d; }
export function annualLeaseRent(air) { let r = 0; for (const p of air.fleet) if (p.own === 'lease') r += p.lease.rent * 12; return r; }
export function bookEquity(game, air) {
  let assets = air.cash;
  for (const p of air.fleet) if (p.own === 'own') assets += p.book;
  for (const o of air.orders) assets += o.deposit;
  assets += air.deposits || 0;
  return assets - totalDebt(air);
}
export function trailing(air, n, key) {
  const h = air.fin.m; let s = 0, c = 0;
  for (let i = Math.max(0, h.length - n); i < h.length; i++) { s += h[i][key] || 0; c++; }
  return { sum: s, n: c };
}
/** aircraft at appraisal (less a 10% selling cost), plus cash and deposits, less debt */
export function markEquity(game, air) {
  let assets = air.cash + (air.deposits || 0);
  for (const p of air.fleet) if (p.own === 'own') assets += aircraftValue(game, p, game.t) * 0.9;
  for (const o of air.orders) assets += o.deposit;
  return assets - totalDebt(air);
}
/**
 * equity value = max(35% of marked equity, half marked equity + half 7x average annual core earnings over five years).
 * The five-year earnings sum is zero-padded for young airlines, and excludes gains on asset sales and forgiven debt.
 */
export function equityValue(game, air) {
  const mark = markEquity(game, air);
  const core = trailing(air, P.equityMonths, 'core').sum / (P.equityMonths / 12);
  const minV = 1e6 * cpi(game.t) / cpi(0);
  return Math.max(minV, P.equityBookFloor * mark, 0.5 * mark + 0.5 * P.equityMultiple * core);
}
export function updateCredit(game, air) {
  const rev = trailing(air, 12, 'rev'), ebitdar = trailing(air, 12, 'ebitdar');
  const annRev = rev.n ? (rev.sum / rev.n) * 12 : 0, annE = ebitdar.n ? (ebitdar.sum / ebitdar.n) * 12 : 0;
  const adjDebt = totalDebt(air) + 7 * annualLeaseRent(air) - Math.max(0, air.cash);
  let lev = annE > 0 ? adjDebt / annE : adjDebt > 0 ? 12 : 0;
  lev = clamp(lev, 0, 12);
  if (ebitdar.n < 6) lev = 5; // no record yet
  const net12 = trailing(air, 12, 'net'); if (net12.n >= 6 && net12.sum < 0 && rev.sum > 0) lev += clamp((-net12.sum / rev.sum) * 25, 0, 6); // lenders mark down an airline that is bleeding
  let score = 100 - lev * 9; // 0..100
  if (air.bankrupt && game.t < air.bankrupt.untilT + 36) score -= 25;
  if (ebitdar.n < 6) score = Math.min(score, 55);
  score = clamp(score, 0, 100);
  const grades = [[85, 'A'], [70, 'BBB'], [55, 'BB'], [40, 'B'], [20, 'CCC'], [-1, 'CC']];
  const grade = grades.find((g) => score > g[0])[1];
  air.credit = { score: Math.round(score), grade, spread: 0.01 + (100 - score) * 0.0007, lev: Math.round(lev * 10) / 10 };
  const lim = Math.max(air.revolver.base * cpi(game.t) / cpi(air.foundedT), (annRev / 12) * P.creditLinePctRev * (score > 30 ? 1 : 0.5));
  air.revolver.limit = Math.round(lim);
  return air.credit;
}
export function loanPayment(principal, annualRate, months) {
  const r = annualRate / 12;
  return r === 0 ? principal / months : (principal * r) / (1 - Math.pow(1 + r, -months));
}
