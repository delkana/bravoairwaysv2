// Airline policies are numbers, not tiers. This module turns them into costs and effects.
//   pol.turnNB / turnWB   minimum scheduled ground time (minutes)
//   pol.restrict          0..1 how restrictive the discount fares are (advance purchase, Saturday-night stay)
//   pol.product           { mealHrs, drinks, crew, ife }   meals on flights longer than mealHrs; cabin crew per 50 seats; IFE generation 0..3
//   pol.bagFee            dollars (2020) charged for a checked bag
//   pol.seatFee           dollars (2020) to choose a seat in advance
//   pol.carryOnFee        dollars (2020) for a carry-on bag in the overhead bin (the ultra-low-cost model)
//   pol.onboard           average price (2020 dollars) of the food and drink sold on board; 0 = nothing is sold
//   pol.maintPct          maintenance spend relative to the manufacturer's programme (0.8 .. 1.25)
//   pol.ffpPct            loyalty programme cost as a share of passenger revenue (0 .. 0.04)
//   pol.pricePos          where the pricing deputy positions fares against the reference (0.8 .. 1.25)
import { ac } from './world.js';
import { clamp } from './util.js';

export const TECH_TURN = { NB: 22, WB: 50, long: 85 };
export const LIMITS = { turnNB: [22, 90], turnWB: [50, 150], restrict: [0, 1], mealHrs: [0.5, 99], crew: [1, 2], ife: [0, 3], bagFee: [0, 60], seatFee: [0, 40], carryOnFee: [0, 50], onboard: [0, 12], maintPct: [0.8, 1.25], ffpPct: [0, 0.04], pricePos: [0.8, 1.25], hedgePct: [0, 0.5] };
export const IFE = [{ label: 'None', from: 1981 }, { label: 'Overhead screens and audio', from: 1981 }, { label: 'Seat-back screens', from: 1993 }, { label: 'Streaming and Wi-Fi', from: 2012 }];

export const ARCH_POLICY = {
  trunk: { turnNB: 45, turnWB: 85, restrict: 0.9, product: { mealHrs: 1.5, drinks: true, crew: 1.3, ife: 1 }, pricePos: 1.0 },
  local: { turnNB: 37, turnWB: 80, restrict: 0.6, product: { mealHrs: 2.5, drinks: true, crew: 1.15, ife: 0 }, pricePos: 1.0 },
  startup: { turnNB: 27, turnWB: 70, restrict: 0.1, product: { mealHrs: 99, drinks: false, crew: 1.0, ife: 0 }, pricePos: 0.95 },
};

/** scheduled minimum turn for a model (minutes) */
export function turnMinutes(air, model, blockH) {
  const m = ac(model); const wide = m.cat === 'WB';
  let t = wide ? Math.max(air.pol.turnWB, TECH_TURN.WB) : Math.max(air.pol.turnNB, TECH_TURN.NB);
  if (blockH > 5) t = Math.max(t, TECH_TURN.long);
  return Math.round(t);
}
/** punctuality effect of how much slack the scheduled turns leave (fraction of on-time, about -0.03 .. +0.012) */
export function turnOntime(air) {
  const one = (slack) => -0.032 * Math.exp(-Math.max(0, slack) / 11) + 0.012 * Math.min(1, Math.max(0, slack) / 35);
  return 0.7 * one(air.pol.turnNB - TECH_TURN.NB) + 0.3 * one((air.pol.turnWB - TECH_TURN.WB) / 1.6);
}
/** quick turns need more hands on the ramp */
export const groundFactor = (air) => 1 + 0.12 * clamp((40 - air.pol.turnNB) / 18, 0, 1);

/** passenger-perceived service, roughly 1 (bare) .. 5 (lavish). Enters demand and reputation. */
export function serviceScore(air) {
  const p = air.pol.product;
  const meals = 1.3 * clamp(1 - (p.mealHrs - 1) / 4.5, 0, 1);
  return clamp(1.2 + meals + (p.drinks ? 0.4 : 0) + Math.sqrt(Math.max(0, p.crew - 1)) * 0.75 + 0.3 * (p.ife || 0) - feeService(air), 1, 5);
}
/** onboard product cost per passenger for a flight of blockH hours (2020 dollars) */
export function serviceCost(air, blockH) {
  const p = air.pol.product;
  let c = 0.4 + 0.25 * blockH;
  if (blockH > p.mealHrs) c += 6.5 + 1.9 * blockH;
  if (p.drinks) c += 0.9 + 0.35 * blockH;
  c += 0.22 * (p.ife || 0) * blockH;
  return c;
}
export const cabinCrewFor = (air, seats) => Math.max(1, Math.ceil((seats / 50) * air.pol.product.crew - 1e-6));

/** fare restrictions: how many business travellers manage to buy the discount fare, and how much leisure travellers like the freedom */
export const buyDown = (air) => 0.85 * (1 - air.pol.restrict);
export const leisureBonus = (air) => 0.12 * (1 - air.pol.restrict);
export const distFactor = (air) => 0.6 + 0.4 * air.pol.restrict; // simple fares sell direct; complex fares need agents and systems

/** maintenance spend */
export const maintReliab = (air) => (air.pol.maintPct < 1 ? (air.pol.maintPct - 1) * 0.3 : (air.pol.maintPct - 1) * 0.1); // 80% costs 6 pts of on-time; 125% buys 2.5
export const maintCompletion = (air) => Math.min(0, (air.pol.maintPct - 1) * 0.12);                                   // and cancels flights
export const maintIncident = (air) => Math.exp(-7 * (air.pol.maintPct - 1));
export const maintResale = (air) => 1 + (air.pol.maintPct - 1) * 0.3;

/** loyalty programme */
export const ffpPull = (air) => 1.45 * (1 - Math.exp(-(air.pol.ffpPct || 0) / 0.015));
export const ffpAward = (air) => (air.pol.ffpPct || 0) * 1.4; // share of seats taken by award travel

/** bag fees */
/** before bag fees became the norm (2008), charging one looked like a price rise and an insult */
const yOfT = (t) => 1981 + Math.floor((t ?? 400) / 12);
export const bagEra = (t) => { const y = yOfT(t); return y >= 2010 ? 1 : y <= 2004 ? 4 : 4 - 3 * ((y - 2004) / 6); };
/** what the rest of the industry charges for a checked bag (2020 dollars): nothing until 2008, then it becomes the norm */
export const bagNorm = (t) => { const y = yOfT(t); return y < 2008 ? 0 : y < 2010 ? 12.5 * (y - 2007) : y < 2020 ? 25 + 0.5 * (y - 2010) : Math.min(35, 30 + 0.5 * (y - 2020)); };
/** what others charge to pick a seat: nothing until 2009, then a modest fee becomes common */
export const seatNorm = (t) => { const y = yOfT(t); return y < 2009 ? 0 : y < 2015 ? 2 * (y - 2008) : Math.min(18, 12 + 0.4 * (y - 2014)); };
/**
 * The fees an airline can charge on top of the fare. take = share of passengers who pay it; kL / kB = how much dearer the fare looks to a
 * leisure / business traveller per dollar above what the rest of the industry charges (norm); svc = dollars that cost one service point.
 */
/** dollars above the norm at which a fee is felt twice as strongly per dollar */
export const FEE_SOFT = 22;
export const FEES = {
  bagFee: { label: 'Checked bag', take: 0.45, kL: 0.0045, kB: 0.0018, norm: bagNorm, svc: 60 },
  // fees are felt less than they earn (the fare shown first is what travellers compare): that gap is what makes unbundling pay once it is normal
  seatFee: { label: 'Seat selection', take: 0.35, kL: 0.0012, kB: 0.0006, norm: seatNorm, svc: 100 },
  carryOnFee: { label: 'Carry-on bag', take: 0.55, kL: 0.0016, kB: 0.002, norm: () => 0, svc: 45 },
};
/** food and drink sold on board: the dearer the menu, the fewer buy (best takings at about $9) */
export const onboardTake = (price) => (price > 0 ? 0.5 * Math.exp(-price / 9) : 0);
export const onboardRevenue = (air) => { const p = air.pol.onboard || 0; return p * onboardTake(p) * 1.2; };
/** fee and on-board sales revenue per passenger, 2020 dollars */
export const feeRevenue = (air) => Object.entries(FEES).reduce((s, [k, f]) => s + (air.pol[k] || 0) * f.take, 0) + onboardRevenue(air);
export const bagRevenue = feeRevenue; // (older name: once the only fee)
/** service points the fees cost (a trolley to buy from is worth a little when nothing is served free) */
export const feeService = (air) => Object.entries(FEES).reduce((s, [k, f]) => s + (air.pol[k] || 0) / f.svc, 0) - ((air.pol.onboard || 0) > 0 ? 0.15 : 0);
// travellers compare each fee with what everyone else charges: above the norm your fares look dearer, below it ("bags fly free") cheaper
const feeGap = (air, t, kk) => 1 + Object.entries(FEES).reduce((s, [k, f]) => { const gap = (air.pol[k] || 0) - f.norm(t); return s + (gap >= 0 ? gap * f[kk] * (1 + gap / FEE_SOFT) * bagEra(t) : gap * f[kk] * 0.6); }, 0); // a small fee is barely noticed; a large one is resented more than in proportion
export const bagBias = (air, t) => feeGap(air, t, 'kL');                                        // how much dearer the fare looks to a leisure traveller
export const bagBiasBiz = (air, t) => feeGap(air, t, 'kB');                                     // ... and to a business traveller

/** lounge quality at a station: 0..1 = how well its size fits the premium traffic it must hold */
export function loungeFit(st) {
  if (!(st.lounge > 0)) return 0;
  const need = Math.max(20, (st.bizDay || 0) / 22);
  return clamp(st.lounge / need, 0, 1);
}
export const hasLounge = (air) => Object.values(air.stations).some((st) => st.lounge > 0);

export function setPolicyValue(air, key, value) {
  const num = (k, v) => { const [lo, hi] = LIMITS[k]; const x = Number(v); if (!Number.isFinite(x)) throw new Error('Enter a number.'); return clamp(x, lo, hi); };
  const p = air.pol;
  switch (key) {
    case 'turnNB': p.turnNB = Math.round(num('turnNB', value)); break;
    case 'turnWB': p.turnWB = Math.round(num('turnWB', value)); break;
    case 'restrict': p.restrict = num('restrict', value); break;
    case 'mealHrs': p.product.mealHrs = num('mealHrs', value); break;
    case 'drinks': p.product.drinks = !!value; break;
    case 'crew': p.product.crew = Math.round(num('crew', value) * 20) / 20; break;
    case 'bagFee': p.bagFee = Math.round(num('bagFee', value)); break;
    case 'seatFee': p.seatFee = Math.round(num('seatFee', value)); break;
    case 'carryOnFee': p.carryOnFee = Math.round(num('carryOnFee', value)); break;
    case 'onboard': p.onboard = Math.round(num('onboard', value) * 2) / 2; break;
    case 'maintPct': p.maintPct = Math.round(num('maintPct', value) * 100) / 100; break;
    case 'ffpPct': p.ffpPct = Math.round(num('ffpPct', value) * 1000) / 1000; break;
    case 'pricePos': p.pricePos = Math.round(num('pricePos', value) * 100) / 100; break;
    default: return false;
  }
  return true;
}
