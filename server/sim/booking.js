// Flight search for the "book a flight" page: a traveller's view of what the airlines in this game actually fly and charge.
// Read-only. Builds itineraries from the real tail timetables (and regional lines), prices them from each route's fares.
// Calendar note: every February has 28 days here (29 February cannot be booked), and "days before departure" counts 30-day months.
import { W, ap, ac, cpi, refFare, REF_LEIS, REF_BIZ, seasonMult, regionalType } from './world.js';
import { P } from './params.js';
import { clamp, yearOf, monthOf, hashStr, fmtT } from './util.js';
import { eventsAt } from './events.js';
import { computeOps, rmAt, isRegModel } from './ops.js';
import { fuelAdjOf } from './routecalc.js';
import { fareBounds } from './rules.js';
import { resolveCfg, cabinDemand } from './cabins.js';
import { buyDown, serviceScore, IFE } from './policy.js';
import { toLocal, tzOf, pairKey, DAY } from './sched.js';
import { routeOf } from './airways.js';

const DAYS_IN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** weekday (0 = Monday) of a calendar date */
export function weekday(year, month0, day) { const d = new Date(Date.UTC(year, month0, day)).getUTCDay(); return (d + 6) % 7; }
const rnd = (key) => ((hashStr(key) >>> 0) % 10000) / 10000;
const r2 = (x) => Math.round(x * 100) / 100;

/** how the price of the cheapest fare moves with days before departure (1 = base). Restrictive airlines discount early and gouge late. */
export function advanceCurve(daysOut, restrict) {
  const pts = [[0, 1.85], [2, 1.7], [6, 1.45], [13, 1.2], [20, 1.05], [45, 0.96], [90, 0.92], [200, 0.95], [330, 1.0]];
  let v = pts[pts.length - 1][1];
  for (let i = 1; i < pts.length; i++) if (daysOut <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; v = y0 + (y1 - y0) * ((daysOut - x0) / (x1 - x0)); break; }
  if (daysOut <= 0) v = pts[0][1];
  return 1 + (v - 1) * (0.35 + 0.65 * restrict); // simple-fare airlines have a much flatter curve
}
const DOW = [1.0, 0.94, 0.94, 1.0, 1.1, 0.93, 1.08];
/** how far the unrestricted fare stands above the discounts: about 2x in 1985, 3-4x for a restrictive airline by the 2000s */
const spreadOf = (year, restrict) => 1 + 0.9 * clamp((restrict - 0.3) / 0.5, 0, 1) * clamp((year - 1985) / 20, 0, 1);
const NA = new Set(['US', 'CA']);

/**
 * Ticket taxes and fees of the era, per one-way itinerary.
 * → { pct of the fare, fixed dollars (nominal), items: [[label, dollars]], surcharge: what a carrier of the day would carve out of its fare as a surcharge }
 */
function taxes(t, legs, A, B, home, od, fa) {
  const y = yearOf(t), c = cpi(t), intl = A.ctry !== B.ctry, overseas = intl && !(NA.has(A.ctry) && NA.has(B.ctry));
  let pct = home === 'CA' ? (y < 1991 ? 0.1 : 0.05) : y < 1983 ? 0.05 : y < 1990 ? 0.08 : y < 1997 ? 0.1 : 0.075;
  const items = [];
  const add = (label, v) => { v = r2(v); if (v > 0) items.push([label, v]); };
  let surcharge = 0;
  if (overseas) {
    pct = 0;
    add('US international departure and arrival taxes', y < 1990 ? 3 : y < 1997 ? 6 : 18.9 * c);
    add('Foreign government taxes and airport charges', (y < 1990 ? 5 : y < 2000 ? 14 : y < 2010 ? 38 : 62) * (od > 3000 ? 1.5 : 1));
    if (y >= 1986) add('Customs, immigration and inspection fees', y < 2002 ? 11.5 : 17.5 * c);
    if (y >= 2004) surcharge = (od > 3000 ? 190 : od > 1200 ? 70 : 30) * c * clamp((y - 2003) / 5, 0.25, 1) * clamp(fa, 0.7, 1.3);
  } else {
    if (intl && y >= 1986) add('Customs, immigration and inspection fees', y < 2002 ? 11.5 : 17.5 * c);
    if (home === 'US' && y >= 1997) add('Flight segment tax', 4.5 * c * legs);
    if (home === 'CA' && y >= 1995) add('Airport improvement and navigation fees', 12 * c);
  }
  if ((A.ctry === 'US' || B.ctry === 'US') && y >= 1992) add('Passenger facility charges', (y < 2001 ? 3 : 4.5) * (overseas ? 1 : legs));
  if (y >= 2002) add('Security fee', y < 2014 ? 2.5 * (overseas ? 1 : legs) : 5.6);
  return { pct, fixed: items.reduce((s, x) => s + x[1], 0), items, surcharge, intl, overseas };
}

/** flight numbers: unique per airline. Busiest hub routes get the lowest numbers; a route's two directions pair up (eastbound even, westbound odd); regional partners fly in the 3000s and up. */
function numberFlights(air, flights) {
  const hubs = new Set(Object.entries(air.stations || {}).filter(([, st]) => st.type === 'hub').map(([id]) => id));
  const byPair = new Map();
  for (const f of flights) { const k = pairKey(f.from, f.to); (byPair.get(k) || byPair.set(k, []).get(k)).push(f); }
  const rank = [...byPair.entries()].map(([k, fl]) => ({ k, fl, reg: fl.every((f) => f.regFlight) ? 1 : 0, hub: fl.some((f) => hubs.has(f.from) || hubs.has(f.to)) ? 1 : 0 }));
  rank.sort((x, z) => x.reg - z.reg || z.hub - x.hub || z.fl.length - x.fl.length || (x.k < z.k ? -1 : 1));
  let next = 2, regional = false;
  for (const e of rank) {
    if (e.reg && !regional) { regional = true; next = Math.max(3000, Math.ceil(next / 1000) * 1000); }
    const local = (f) => toLocal(f.dep, ap(f.from));
    const east = e.fl.filter((f) => ap(f.to).lon > ap(f.from).lon).sort((x, z) => local(x) - local(z) || x.dep - z.dep);
    const west = e.fl.filter((f) => !(ap(f.to).lon > ap(f.from).lon)).sort((x, z) => local(x) - local(z) || x.dep - z.dep);
    east.forEach((f, i) => { f.no = next + 2 * i; });
    west.forEach((f, i) => { f.no = next + 2 * i + 1; });
    next += 2 * Math.max(east.length, west.length);
  }
}

/** all flights of every airline on a typical day, with what the search needs. Cached until the game changes (game.rev) or the month turns. */
function world(game) {
  const stamp = `${game.rev || 0}|${stampOf(game)}`;
  if (game._book?.t === game.t && game._book.stamp === stamp) return game._book;
  const t = game.t, ev = eventsAt(game, t), year = yearOf(t);
  const lines = [];
  for (const air of game.airlines) {
    if (air.dead) continue;
    const ops = computeOps(game, air, ev, t);
    const routeBy = new Map(air.routes.map((r) => [pairKey(r.a, r.b), r]));
    const planes = new Map(air.fleet.map((p) => [p.id, p]));
    const scale = new Map(ops.rows.map((row) => [row.route.id, row.lines.reduce((s, L) => s + L.eff, 0) / Math.max(1e-9, row.lines.reduce((s, L) => s + L.req, 0))]));
    const flights = [], seen = new Map();
    for (const f of ops.flights) {
      const r = routeBy.get(pairKey(f.from, f.to)); if (!r || !(scale.get(r.id) > 0.05)) continue; // not operating (no slots/gates/rights, strike…)
      const plane = f.planeId ? planes.get(f.planeId) : null;
      const reg = isRegModel(f.model);
      const type = reg ? regionalType(Number(f.model.slice(1)), t, Math.min(ap(f.from).rwy, ap(f.to).rwy)) : ac(f.model);
      if (!type) continue;
      const days = plane ? plane.days ?? 127 : 127;
      // two aircraft leaving the same gate bank for the same place in the same minute are sold as one departure
      const key = `${f.from}|${f.to}|${Math.round(f.dep)}`, dup = seen.get(key);
      if (dup) { dup.days |= days; dup.sections = (dup.sections || 1) + 1; continue; }
      const cfg = reg ? { Y: type.seats } : plane?.cfg && typeof plane.cfg === 'object' ? plane.cfg : resolveCfg(type, air.cfg[f.model] || 'std', year, air.pol.premiumGen || 1);
      const fl = { ...f, r, type, regFlight: reg, cfg, days, air };
      seen.set(key, fl); flights.push(fl);
    }
    numberFlights(air, flights);
    lines.push({ air, flights, ops });
  }
  const book = { t, stamp, lines };
  Object.defineProperty(game, '_book', { value: book, enumerable: false, configurable: true, writable: true });
  return book;
}
const stampOf = (game) => game.airlines.reduce((s, a) => s + a.routes.length * 7 + (a.dead ? 1 : 0) + a.fleet.reduce((x, p) => x + (p.chain?.length || 0) * 13 + (p.dep0 || 0) + (p.days ?? 127) * 3 + ((hashStr(String(p.model) + (p.base || '') + (p.chain || []).join('')) >>> 0) % 9973) + (typeof p.cfg === 'object' && p.cfg ? (p.cfg.F || 0) * 5 + (p.cfg.J || 0) * 3 + (p.cfg.W || 0) * 2 + (p.cfg.Y || 0) : 0), 0), 0);

const hhmm = (m) => { m = ((Math.round(m) % DAY) + DAY) % DAY; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

/** one flight as the page shows it. absDep = minutes (UTC) since the journey's reference midnight; day0 = the local calendar day index of the journey's first departure. depDay / arrDay are local calendar days after the journey date. */
function legView(f, absDep, day0) {
  const A = ap(f.from), B = ap(f.to), dur = Math.round(f.arr - f.dep), absArr = absDep + (f.arr - f.dep);
  const depL = toLocal(f.dep, A);
  const no = f.no ?? 0;
  return { from: f.from, to: f.to, dep: hhmm(depL), arr: hhmm(toLocal(absArr, B)), depMin: depL, depDay: Math.floor((absDep + tzOf(A)) / DAY) - day0, arrDay: Math.floor((absArr + tzOf(B)) / DAY) - day0, dur,
    flight: `${f.air.code}${no}`, flightIcao: `${f.air.icao || f.air.code}${no}`, number: no,
    aircraft: f.type.name, model: f.regFlight ? f.type.id : f.model, regional: f.regFlight, turboprop: f.regFlight && !f.type.jet, seats: (f.cfg.F || 0) + (f.cfg.J || 0) + (f.cfg.W || 0) + (f.cfg.Y || 0), cabins: { F: f.cfg.F || 0, J: f.cfg.J || 0, W: f.cfg.W || 0, Y: f.cfg.Y || 0 }, tight: !!f.cfg.dense,
    sections: f.sections || 1, airline: f.air.id, operatedBy: f.regFlight ? `${f.air.name} regional partner` : null };
}
const day0Of = (f) => Math.floor((f.dep + tzOf(ap(f.from))) / DAY);

/**
 * Search. q = { from, to, year, month (1-12), day, pax, metro (search all airports of both cities), today (booking day of the month),
 *               ret | out (yyyy-mm-dd: the other date of a round trip, for minimum-stay rules) }
 * Returns { ok, itineraries: [...], date, today, from, to, pax, distance, count, industry, notes }
 * Every fare: { id, name, cabin, base, taxes, total (whole dollars; base + taxes = total exactly), totalAll, refundable, change, bags, advance,
 *               seatsLeft (a number only when few are left), short (fewer seats at this price than travellers: shown, not sellable) }
 */
export function searchFlights(game, q) {
  const A = ap(String(q.from || '').toUpperCase()), B = ap(String(q.to || '').toUpperCase());
  if (!A || !B) return { ok: false, error: 'Choose where you are flying from and to.' };
  if (A.metroIdx === B.metroIdx) return { ok: false, error: 'Those airports serve the same city.' };
  const t = game.t, y0 = yearOf(t), m0 = monthOf(t);
  const yq = Math.round(Number(q.year) || y0);
  if (yq < y0) return { ok: false, error: `That date has passed. It is ${fmtT(t)}.` };
  if (yq > y0 + 1) return { ok: false, error: 'Flights can be booked up to 11 months ahead.' };
  const year = yq, month0 = clamp(Math.round(Number(q.month) || m0 + 1) - 1, 0, 11);
  const day = clamp(Math.round(Number(q.day) || 15), 1, DAYS_IN[month0]);
  const monthsOut = (year - y0) * 12 + (month0 - m0);
  if (monthsOut < 0) return { ok: false, error: `That date has passed. It is ${fmtT(t)}.` };
  if (monthsOut > 11) return { ok: false, error: 'Flights can be booked up to 11 months ahead.' };
  const today = clamp(Math.round(Number(q.today) || 1), 1, 28); // day of the current game month the traveller is booking on
  const daysOut = Math.max(0, monthsOut * 30 + (day - today));
  if (monthsOut === 0 && day < today) return { ok: false, error: 'That date has passed.' };
  const pax = clamp(Math.round(Number(q.pax) || 1), 1, 9);
  // round trip: the other date of the journey (ret = return date when this is the outbound, out = outbound date when this is the return)
  let stay = null;
  const other = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(q.ret || q.out || ''));
  if (other) { const a0 = Date.UTC(year, month0, day), b0 = Date.UTC(Number(other[1]), Number(other[2]) - 1, Number(other[3])); const lo = Math.min(a0, b0), hi = Math.max(a0, b0); let sat = false; for (let d = lo; d < hi; d += 864e5) if (new Date(d).getUTCDay() === 6) sat = true; stay = { nights: Math.round((hi - lo) / 864e5), saturday: sat }; }
  const metro = q.metro !== false && q.metro !== 'false';
  const origins = new Set(metro ? W.metros[A.metroIdx].airports.map((i) => W.airports[i].id) : [A.id]);
  const dests = new Set(metro ? W.metros[B.metroIdx].airports.map((i) => W.airports[i].id) : [B.id]);
  const wd = weekday(year, month0, day);
  const yr = yearOf(t);
  const book = world(game), fa = fuelAdjOf(game, t), c = cpi(t), rm = rmAt(t);
  // seasonal pressure on the travel month relative to today
  const [, slNow] = seasonMult(Math.min(A.metroIdx, B.metroIdx), Math.max(A.metroIdx, B.metroIdx), m0);
  const [, slThen] = seasonMult(Math.min(A.metroIdx, B.metroIdx), Math.max(A.metroIdx, B.metroIdx), month0);
  const season = clamp(slThen / slNow, 0.75, 1.4);
  const satEra = yr < 2008;                        // the Saturday-night-stay rule faded once simple-fare airlines were everywhere
  const out = [];
  const flies = (f) => (f.days & (1 << wd)) !== 0;

  const price = (air, parts, od, ids) => {
    // parts: [{ f }] legs; od: origin-destination distance; returns fare brands, cheapest first within each cabin
    const A0 = ap(parts[0].f.from), B0 = ap(parts[parts.length - 1].f.to);
    const ref = refFare(od, t, A0.ctry === 'CA' && B0.ctry === 'CA') * fa;
    let pL = 1, pB = 1, lf = 0;
    for (const { f } of parts) { const [lo, hi] = fareBounds(air.ctry, f.r.a, f.r.b, t); pL *= clamp(f.r.pL, lo, hi); pB *= clamp(f.r.pB, lo, hi); lf = Math.max(lf, f.r.stat?.lf ?? 0.55); }
    pL = Math.pow(pL, 1 / parts.length) * (parts.length > 1 ? P.connDiscount : 1); pB = Math.pow(pB, 1 / parts.length) * (parts.length > 1 ? P.connDiscount : 1);
    const restrict = air.pol.restrict ?? 0.8, bd = buyDown(air);
    const full = clamp(lf / rm.lf, 0, 1.05);                                   // how full these flights run
    const seed = `${ids}|${year}-${month0}-${day}`;
    const jitter = 0.94 + rnd(seed) * 0.12;
    const squeeze = 1 + Math.max(0, full - 0.8) * 1.6 * clamp(1 - daysOut / 60, 0.15, 1); // near departure, full flights lose their cheap seats
    const swing = advanceCurve(daysOut, restrict) * DOW[wd] * (0.6 + 0.4 * season);
    const saverRaw = ref * REF_LEIS * pL * swing * squeeze * jitter;              // what the cheapest seat costs today, were it on sale
    const flexRaw = ref * REF_BIZ * pB * spreadOf(yr, restrict) * (0.96 + 0.08 * rnd(seed + 'f'));
    const tx = taxes(t, parts.length, A0, B0, air.ctry, od, fa);
    const items = tx.items.slice();
    // carriers of the 2000s carve a "surcharge" out of their own international fares: the traveller pays the same, the fare line shrinks
    const sur = tx.surcharge > 0 ? r2(Math.min(tx.surcharge, 0.3 * Math.min(saverRaw, flexRaw))) : 0;
    if (sur > 0) items.push(['Carrier-imposed surcharge', sur]);
    const fixed = tx.fixed + sur;
    const bag = (air.pol.bagFee || 0) * c;
    const bags = bag ? `Checked bag $${Math.round(bag)}` : 'Checked bags free';
    const near = clamp(1.05 - daysOut / 200, 0.35, 1);                             // how much of the eventual load is already booked
    const seatsOf = (k) => Math.min(...parts.map(({ f }) => f.cfg[k] || 0));
    const cheapSeats = Math.round((1 - full * near) * 40 * (0.6 + rnd(seed + 's')));
    const left = (n) => ({ seatsLeft: n <= 4 || n < pax ? Math.max(0, n) : null, short: n < pax });
    const mk = (id, name, cabin, raw, o) => {
      const total = Math.max(1, Math.round((raw - sur) * (1 + tx.pct) + fixed));            // whole dollars on the screen
      const tax = r2(fixed + ((total - fixed) * tx.pct) / (1 + tx.pct));
      return { id, name, cabin, base: r2(total - tax), taxes: tax, total, totalAll: total * pax, short: false, ...o };
    };
    const brands = [];
    const longhaul = od > 3000, wide = parts.some(({ f }) => f.type.cat === 'WB');
    const cd = cabinDemand(od, yr, wide, air.pol.premiumGen || 1);
    const hasCab = (k) => parts.every(({ f }) => (f.cfg[k] || 0) > 0);
    const soldOut = cheapSeats <= 0 || (daysOut < 3 && full > 0.92);
    let withheld = null, econRef;
    if (restrict < 0.35) { // simple-fare airline: two prices, no fences
      const any = Math.max(saverRaw * 1.15, flexRaw * (1 - bd * 0.35));
      if (!soldOut) brands.push(mk('low', 'Low fare', 'Y', saverRaw, { refundable: false, change: 'Free changes, fare difference applies', bags, ...left(cheapSeats), advance: daysOut >= 7 ? 'Advance price' : 'Late price' }));
      else withheld = { name: 'Low fare', reason: 'sold', text: 'The Low fare seats on this flight are sold out.' };
      brands.push(mk('any', 'Anytime', 'Y', any, { refundable: true, change: 'Fully flexible', bags, seatsLeft: null }));
      econRef = any;
    } else {
      // the ladder is built from the top: the unrestricted fare, then the standard fare, then the discount only while it really is a discount
      const main = Math.min(flexRaw * 0.9, saverRaw * 1.3 + ref * 0.05);
      const apMin = restrict > 0.6 ? 7 : 0;
      const satRule = restrict > 0.6 && satEra && stay != null && !stay.saturday;
      const sName = yr < 1995 ? 'Super Saver' : 'Basic';
      const apReq = restrict > 0.6 ? (daysOut >= 21 ? '21-day advance purchase' : daysOut >= 14 ? '14-day advance purchase' : daysOut >= 7 ? '7-day advance purchase' : null) : null;
      const sTotal = mk('x', '', 'Y', saverRaw, {}).total, mTotal = mk('x', '', 'Y', main, {}).total;
      if (soldOut) withheld = { name: sName, reason: 'sold', text: `${sName} seats on this flight are sold out.` };
      else if (daysOut < apMin) withheld = { name: sName, reason: 'advance', text: `${sName} fares must be bought at least ${apMin} days before departure.` };
      else if (saverRaw > main * 0.93) withheld = { name: sName, reason: 'sold', text: daysOut <= 14 ? `The ${sName} allocation on this flight is gone this close to departure.` : `The ${sName} allocation on this flight has sold out.` };
      else if (satRule) withheld = { name: sName, reason: 'saturday', total: sTotal, saving: Math.max(0, mTotal - sTotal), text: `${sName} needs a Saturday-night stay on a round trip.` };
      else brands.push(mk('saver', sName, 'Y', saverRaw, { refundable: false, change: restrict > 0.6 ? (satEra ? 'No changes. Round trips need a Saturday-night stay' : 'No changes') : 'Change fee applies', bags, ...left(cheapSeats), advance: apReq || (daysOut < 7 ? 'Walk-up price' : null), minStay: restrict > 0.6 && satEra ? 'Saturday night' : null }));
      brands.push(mk('main', yr < 1995 ? 'Excursion' : 'Main cabin', 'Y', main, { refundable: false, change: `Change fee $${Math.round((yr < 1995 ? 25 : 75) * c)}`, bags, ...(full > 0.95 && daysOut < 5 ? left(Math.round(6 * rnd(seed + 'm')) + 1) : { seatsLeft: null }) }));
      brands.push(mk('flex', yr < 1995 ? 'Full coach (Y)' : 'Flexible', 'Y', flexRaw, { refundable: true, change: 'Fully refundable and changeable', bags: 'Checked bags free', seatsLeft: null }));
      econRef = main;
    }
    // premium cabins move with the booking date, the weekday and the season too, about a third as much as Economy
    const pSwing = 1 + (swing * Math.min(squeeze, 1.25) - 1) / 3;
    const pLeft = (k, key) => left(Math.max(1, Math.round(seatsOf(k) * (1 - full * 0.7 * near * near) * (0.55 + 0.45 * rnd(seed + key)))));
    if (hasCab('W')) brands.push(mk('prem', wide ? 'Premium economy' : 'Extra legroom', 'W', econRef + ref * cd.W.premium, { refundable: false, change: 'Change fee applies', bags: 'Checked bags free', ...pLeft('W', 'w') }));
    const premium = (k, id, name, prem, key) => {
      if (!hasCab(k)) return;
      const fullFare = (flexRaw + ref * prem * pB) * pSwing;
      const lie = k === 'J' && (air.pol.premiumGen || 1) >= 3 && longhaul;
      // from the mid-1990s premium cabins have an advance-purchase discount of their own
      if (yr >= 1995 && daysOut >= 14 && restrict >= 0.35 && rnd(seed + key + 'd') < 0.85) brands.push(mk(id + 's', `${name} saver`, k, fullFare * (0.62 + 0.08 * rnd(seed + key + 'p')), { refundable: false, change: `Change fee $${Math.round(150 * c)}`, bags: 'Checked bags free', ...pLeft(k, key + 'q'), advance: '14-day advance purchase', lieFlat: lie }));
      const open = Math.max(1, Math.round(seatsOf(k) * (1 - full * 0.5 * near)));            // seats still unsold in the cabin, at any price
      brands.push(mk(id, name, k, fullFare, { refundable: true, change: 'Fully flexible', bags: 'Checked bags free', ...left(open), lieFlat: lie }));
    };
    premium('J', 'biz', 'Business', cd.J.premium, 'j');
    premium('F', 'first', 'First', cd.F.premium, 'F');
    const order = { Y: 0, W: 1, J: 2, F: 3 };
    brands.sort((x, z) => order[x.cabin] - order[z.cabin] || x.total - z.total);
    return { brands, taxItems: items, taxPct: tx.pct, intl: tx.intl, withheld };
  };
  const amenities = (air, parts) => { const p = air.pol.product || {}; const longest = Math.max(...parts.map(({ f }) => f.blockH || (f.arr - f.dep) / 60)); return { meal: longest > (p.mealHrs ?? 99), drinks: !!p.drinks, ife: IFE[p.ife || 0]?.label || 'None', service: Math.round(serviceScore(air) * 10) / 10, ontime: Math.round((air.ontime || 0.8) * 100), rep: Math.round(air.rep || 50), bagFee: Math.round((air.pol.bagFee || 0) * c) }; };
  const byId = new Map(game.airlines.map((a) => [a.id, a]));
  const pub = (air) => ({ id: air.id, name: air.name, code: air.code, icao: air.icao || null, callsign: air.callsign || null, color: air.color, livery: air.livery || null, alliance: air.alliance || null,
    partners: (air.codeshares || []).map((id) => byId.get(id)).filter((a) => a && !a.dead).map((a) => ({ id: a.id, name: a.name, code: a.code })) });

  for (const { air, flights } of book.lines) {
    const today_ = flights.filter(flies);
    // nonstops
    for (const f of today_) {
      if (!origins.has(f.from) || !dests.has(f.to)) continue;
      const od = W.dist[ap(f.from).idx * W.n + ap(f.to).idx];
      const pr = price(air, [{ f }], od, `${air.id}|${f.from}${f.to}|${f.dep}`);
      out.push({ airline: pub(air), legs: [legView(f, f.dep, day0Of(f))], stops: 0, duration: Math.round(f.arr - f.dep), depMin: toLocal(f.dep, ap(f.from)), layovers: [], fares: pr.brands, withheld: pr.withheld, taxItems: pr.taxItems, taxPct: pr.taxPct, amenities: amenities(air, [{ f }]), from: f.from, to: f.to });
    }
    // one-stop connections at this airline's hubs and focus cities
    const hubs = Object.entries(air.stations).filter(([, st]) => st.type === 'hub' || st.type === 'focus');
    for (const [h, st] of hubs) {
      if (origins.has(h) || dests.has(h)) continue;
      const mct = st.type === 'hub' ? P.mct.hub : P.mct.focus, maxW = (st.type === 'hub' ? P.maxWait.hub : P.maxWait.focus) + 60;
      const ins = today_.filter((f) => f.to === h && origins.has(f.from)), outs = flights.filter((f) => f.from === h && dests.has(f.to));
      for (const f1 of ins) {
        const best = new Map();
        for (const f2 of outs) {
          let wait = f2.dep - (f1.arr % DAY); if (wait < mct) wait += DAY; if (wait < mct || wait > maxW) continue;
          // the onward flight must operate on the local day it actually leaves
          const d2 = Math.floor((f1.arr + wait + tzOf(ap(h))) / DAY) - day0Of(f1);
          if ((f2.days & (1 << ((wd + d2 + 7) % 7))) === 0) continue;
          const k = f2.to; if (!best.has(k) || wait < best.get(k).wait) best.set(k, { f2, wait });
        }
        for (const { f2, wait } of best.values()) {
          const od = W.dist[ap(f1.from).idx * W.n + ap(f2.to).idx];
          const d1 = W.dist[ap(f1.from).idx * W.n + ap(h).idx], d2 = W.dist[ap(h).idx * W.n + ap(f2.to).idx];
          if (od < P.minConnDist || d1 + d2 > P.circuity * od + 150) continue;
          const pr = price(air, [{ f: f1 }, { f: f2 }], od, `${air.id}|${f1.from}${h}${f2.to}|${f1.dep}|${f2.dep}`);
          const dur = Math.round(f1.arr - f1.dep + wait + (f2.arr - f2.dep)), d0 = day0Of(f1);
          out.push({ airline: pub(air), legs: [legView(f1, f1.dep, d0), legView(f2, f1.arr + wait, d0)], stops: 1, via: h, duration: dur, depMin: toLocal(f1.dep, ap(f1.from)), layovers: [{ at: h, minutes: Math.round(wait), tight: wait < mct + 10 }], fares: pr.brands, withheld: pr.withheld, taxItems: pr.taxItems, taxPct: pr.taxPct, amenities: amenities(air, [{ f: f1 }, { f: f2 }]), from: f1.from, to: f2.to });
        }
      }
    }
  }
  // the unmodelled rest of the industry (and, abroad, foreign airlines), where it still serves the market
  const mi = Math.min(A.metroIdx, B.metroIdx), mj = Math.max(A.metroIdx, B.metroIdx);
  const r = game.roi[mi * W.M + mj] ?? 1;
  const noRoi = W.metros[mi].eas || W.metros[mj].eas;
  if (!noRoi && r > 0.08) {
    const O = A, D = B;
    const od = W.dist[O.idx * W.n + D.idx], ref = refFare(od, t, O.ctry === 'CA' && D.ctry === 'CA') * fa;
    const blk = (x, z) => Math.round((W.dist[x.idx * W.n + z.idx] * 0.869) / 440 * 60 + 27);
    const demandDay = (W.base[mi * W.M + mj] || 0) / 365;
    const trunk = O.hub === 'L' && D.hub === 'L';
    // thin markets, and long ones that are not between two big airports, are served through somebody's hub: the largest airport that is not much of a detour
    let hub = null;
    if (demandDay < 220 || (od > 2600 && !trunk && demandDay < 700)) {
      let bestS = -Infinity;
      for (const h of W.airports) {
        if (h.hub !== 'L' || h.metroIdx === O.metroIdx || h.metroIdx === D.metroIdx || (h.ctry !== O.ctry && h.ctry !== D.ctry)) continue;
        const dd = W.dist[O.idx * W.n + h.idx] + W.dist[h.idx * W.n + D.idx];
        if (dd > od * 1.3 + 200) continue;
        const s = Math.log(Math.max(1, h.od)) - 2.5 * (dd / Math.max(200, od) - 1); // big and on the way
        if (s > bestS) { bestS = s; hub = h; }
      }
    }
    const perDay = Math.max(2 + rnd(`roin|${mi}|${mj}`) * 3, demandDay / (hub ? 520 : 260));
    const n = clamp(Math.round(r * perDay * (wd === 5 ? 0.75 : 1)), 1, hub ? 5 : 10);
    const home = NA.has(O.ctry) ? O.ctry : NA.has(D.ctry) ? D.ctry : 'US';
    const tx = taxes(t, hub ? 2 : 1, O, D, home, od, fa);
    const abroad = O.ctry !== D.ctry;
    const otherAl = { id: null, name: abroad ? 'Other and foreign airlines' : 'Other airlines', code: '··', icao: null, color: '#8a8f98', other: true, alliance: null, partners: [] };
    const cd = cabinDemand(od, yr, od > 3000, 1);
    const sur = tx.surcharge > 0 ? r2(Math.min(tx.surcharge, 0.3 * ref * REF_LEIS)) : 0;
    const items = tx.items.slice(); if (sur > 0) items.push(['Carrier-imposed surcharge', sur]);
    const fixed = tx.fixed + sur;
    const civil = (m) => { m = ((m % DAY) + DAY) % DAY; return m >= 330 && m <= 1410; };   // 05:30 to 23:30
    const seenDep = new Set();
    for (let i = 0; i < n; i++) {
      const lay = 50 + Math.round(rnd(`roic|${i}|${mi}|${mj}`) * 65);
      let depL = 6 * 60 + Math.round(((i + 0.5) * 15 * 60) / n + (rnd(`roid|${mi}|${mj}|${i}|${wd}`) - 0.5) * 40);
      if (!hub && od > 3000) { const east = D.lon > O.lon; depL = (east ? 16 * 60 + 30 : 9 * 60) + Math.round(((i + 0.5) * (east ? 6 : 5) * 60) / n + (rnd(`roil|${mi}|${mj}|${i}|${wd}`) - 0.5) * 30); }
      depL = Math.round(depL / 5) * 5;
      // local clock arithmetic: minutes since the journey date's local midnight at each airport
      const plan = (dL) => {
        if (!hub) { const d = blk(O, D), aL = dL + d + (tzOf(D) - tzOf(O)); return { legs: [[O, D, dL, aL, d]], ok: civil(dL) && (civil(aL) || d > 360) }; }
        const d1 = blk(O, hub), a1 = dL + d1 + (tzOf(hub) - tzOf(O)), dep2 = a1 + lay, d2 = blk(hub, D), a2 = dep2 + d2 + (tzOf(D) - tzOf(hub));
        return { legs: [[O, hub, dL, a1, d1], [hub, D, dep2, a2, d2]], ok: civil(dL) && civil(dep2) && civil(a1) && (civil(a2) || d2 > 360) };
      };
      let pl = plan(depL);
      for (let k = 1; !pl.ok && k <= 16; k++) { for (const s of [-k * 45, k * 45]) { const dL = depL + s; if (dL < 300 || dL > 1410) continue; const p2 = plan(dL); if (p2.ok) { pl = p2; depL = dL; break; } } }
      if ([...seenDep].some((x) => Math.abs(x - depL) < 25)) continue; seenDep.add(depL);
      const legs = pl.legs.map(([x, z, dL, aL, d]) => ({ from: x.id, to: z.id, dep: hhmm(dL), arr: hhmm(aL), depMin: ((dL % DAY) + DAY) % DAY, depDay: Math.floor(dL / DAY), arrDay: Math.floor(aL / DAY), dur: d, flight: '—', aircraft: 'Various', cabins: { Y: 1 }, generic: true }));
      const dur = pl.legs.reduce((s, x) => s + x[4], 0) + (hub ? lay : 0);
      const full = ref * REF_BIZ * spreadOf(yr, 0.8);
      const adv = ref * REF_LEIS * advanceCurve(daysOut, 0.8) * DOW[wd] * (0.6 + 0.4 * season) * (hub ? 0.95 : 1) * (0.97 + 0.08 * rnd(`roip|${i}|${year}|${month0}|${day}|${mi}|${mj}`));
      const disc = daysOut < 7 ? Math.min(full * 0.9, adv * 1.3 + ref * 0.05) : Math.min(full * 0.88, adv);
      const mkR = (id, name, cabin, raw, o) => { const total = Math.max(1, Math.round((raw - sur) * (1 + tx.pct) + fixed)); const tax = r2(fixed + ((total - fixed) * tx.pct) / (1 + tx.pct)); return { id, name, cabin, base: r2(total - tax), taxes: tax, total, totalAll: total * pax, bags: 'Varies by airline', seatsLeft: null, short: false, ...o }; };
      const fares = [];
      const satOut = satEra && stay != null && !stay.saturday;
      if (!satOut) fares.push(mkR('saver', daysOut <= 6 ? 'Lowest available' : 'Discount', 'Y', disc, { refundable: false, change: 'Restrictions apply', advance: daysOut >= 14 ? 'Advance purchase' : null }));
      fares.push(mkR('flex', 'Full fare', 'Y', full, { refundable: true, change: 'Fully flexible' }));
      const pSwing = 1 + (advanceCurve(daysOut, 0.8) * DOW[wd] - 1) / 3;
      if (abroad || od > 1500 || yr < 2000) { const k = abroad && yr >= 1985 ? 'J' : 'F'; fares.push(mkR(k === 'J' ? 'biz' : 'first', k === 'J' ? 'Business' : 'First', k, (full + ref * cd[k].premium) * pSwing, { refundable: true, change: 'Fully flexible' })); for (const l of legs) l.cabins[k] = 1; }
      out.push({ airline: otherAl, legs, stops: hub ? 1 : 0, via: hub ? hub.id : undefined, duration: dur, depMin: legs[0].depMin, layovers: hub ? [{ at: hub.id, minutes: lay, tight: false }] : [], fares,
        withheld: satOut ? { name: 'Discount', reason: 'saturday', text: 'Discount fares need a Saturday-night stay on a round trip.' } : null,
        taxItems: items, taxPct: tx.pct, amenities: { meal: Math.max(...legs.map((l) => l.dur)) > 120, drinks: true, ife: 'Varies', service: 3, ontime: 80, rep: 50, bagFee: 0 }, from: O.id, to: D.id, other: true, roiIdx: i });
    }
  }
  const ids = new Set();
  for (const it of out) {
    it.from0 = it.legs[0].from;
    const sellable = it.fares.filter((f) => !f.short);
    it.best = Math.min(...(sellable.length ? sellable : it.fares).map((f) => f.total));
    let id = it.other ? `roi-${it.from}${it.to}-${it.legs[0].dep}` : `${it.airline.id}-${it.legs.map((l) => l.flight + l.from).join('-')}`;
    for (let k = 2; ids.has(id); k++) id = `${id.replace(/~\d+$/, '')}~${k}`;
    ids.add(id); it.id = id;
  }
  out.sort((x, z) => x.best - z.best || x.duration - z.duration);
  return {
    ok: true, date: { year, month: month0 + 1, day, weekday: WD[wd], daysOut, label: `${WD[wd]} ${day} ${fmtT((year - 1981) * 12 + month0)}` }, today: { year: y0, month: m0 + 1, day: today, label: fmtT(t) },
    from: { id: A.id, city: A.city, airports: [...origins] }, to: { id: B.id, city: B.city, airports: [...dests] }, pax, distance: Math.round(W.dist[A.idx * W.n + B.idx]),
    stay, itineraries: out.slice(0, 80), count: out.length, industry: noRoi ? null : Math.round(r * 100) / 100, rev: game.rev || 0,
    notes: [out.some((i) => !i.other) ? null : (noRoi ? 'No airline serves this market yet.' : 'No player airline serves this market; only the rest of the industry does.'), monthsOut > 0 ? 'Schedules for future months are shown as filed today and may change.' : null].filter(Boolean),
  };
}

/** does a fare answer a cabin request? Business and First stand in for each other on flights that have only one of them */
export const cabinMatch = (it, fr, cab) => !cab || fr.cabin === cab || ((cab === 'J' || cab === 'F') && (fr.cabin === 'J' || fr.cabin === 'F') && !it.fares.some((x) => x.cabin === cab));
const lowest = (its, cab, pick = () => true) => { let v = null; for (const it of its) { if (!pick(it)) continue; for (const fr of it.fares) if (!fr.short && cabinMatch(it, fr, cab)) v = v == null ? fr.total : Math.min(v, fr.total); } return v; };

/** cheapest total price per day for a month (for the fare calendar). Takes the same pax / metro / today / ret / out / cabin as the search. */
export function fareCalendar(game, q) {
  const t = game.t, y0 = yearOf(t), m0 = monthOf(t);
  const year = clamp(Math.round(Number(q.year) || y0), y0, y0 + 1), month0 = clamp(Math.round(Number(q.month) || m0 + 1) - 1, 0, 11);
  const cab = ['Y', 'W', 'J', 'F'].includes(q.cabin) ? q.cabin : null;
  const days = [];
  for (let d = 1; d <= DAYS_IN[month0]; d++) {
    const r = searchFlights(game, { ...q, year, month: month0 + 1, day: d });
    days.push({ day: d, weekday: WD[weekday(year, month0, d)], flights: r.ok ? r.count : 0, price: r.ok && r.itineraries.length ? lowest(r.itineraries, cab) : null, nonstop: r.ok ? lowest(r.itineraries, cab, (i) => i.stops === 0) : null, error: r.ok ? null : r.error });
  }
  return { ok: true, year, month: month0 + 1, cabin: cab, days, rev: game.rev || 0 };
}

/**
 * Where can I go from here, and for how much: the lowest fare to every place the airlines serving this city fly, on one date.
 * q = { from, year, month, day (default: a month from the booking day), today, metro, cabin }
 * → { ok, from, date, destinations: [{ to, city, price, playerPrice, otherPrice, nonstop, stops, duration, flights, airlines: [ids], distance }] } cheapest first
 */
export function exploreFares(game, q) {
  const A = ap(String(q.from || '').toUpperCase());
  if (!A) return { ok: false, error: 'Choose where you are flying from.' };
  const t = game.t, y0 = yearOf(t), m0 = monthOf(t);
  const today = clamp(Math.round(Number(q.today) || 1), 1, 28);
  let year = Math.round(Number(q.year)) || 0, month = Math.round(Number(q.month)) || 0, day = Math.round(Number(q.day)) || 0;
  if (!year || !month || !day) { const tt = t + 1; year = yearOf(tt); month = monthOf(tt) + 1; day = today; }
  const cab = ['Y', 'W', 'J', 'F'].includes(q.cabin) ? q.cabin : null;
  const metro = q.metro !== false && q.metro !== 'false';
  const origins = new Set(metro ? W.metros[A.metroIdx].airports.map((i) => W.airports[i].id) : [A.id]);
  const book = world(game);
  // candidates: everywhere the airlines that serve this city fly (nonstop from here, or onward through their network)
  const cand = new Map(); // metro index → { ap, nonstop }
  for (const { flights } of book.lines) {
    if (!flights.some((f) => origins.has(f.from))) continue;
    for (const f of flights) {
      const D = ap(f.to); if (D.metroIdx === A.metroIdx) continue;
      const key = metro ? D.metroIdx : D.idx, ns = origins.has(f.from), e = cand.get(key);
      if (!e) cand.set(key, { ap: D, nonstop: ns }); else { if (ns && !e.nonstop) { e.nonstop = true; e.ap = D; } else if (ns === e.nonstop && D.od > e.ap.od) e.ap = D; }
    }
  }
  const list = [...cand.values()].sort((x, z) => (z.nonstop ? 1 : 0) - (x.nonstop ? 1 : 0) || z.ap.od - x.ap.od).slice(0, 140);
  const destinations = [];
  let date = null, error = null;
  for (const e of list) {
    const r = searchFlights(game, { from: A.id, to: e.ap.id, year, month, day, today, metro, pax: 1 });
    if (!r.ok) { error = r.error; continue; }
    date = date || r.date;
    const mine = r.itineraries.filter((i) => !i.other);
    if (!mine.length) continue;
    const playerPrice = lowest(mine, cab); if (playerPrice == null) continue;
    const otherPrice = lowest(r.itineraries.filter((i) => i.other), cab);
    const cheapest = mine.slice().sort((x, z) => (lowest([x], cab) ?? 1e9) - (lowest([z], cab) ?? 1e9))[0];
    destinations.push({ to: e.ap.id, city: e.ap.city, ctry: e.ap.ctry, price: playerPrice, playerPrice, otherPrice, nonstop: mine.some((i) => i.stops === 0), nonstopPrice: lowest(mine, cab, (i) => i.stops === 0),
      stops: cheapest.stops, via: cheapest.via || null, duration: Math.min(...mine.map((i) => i.duration)), flights: mine.length, airlines: [...new Set(mine.map((i) => i.airline.id))], cheapestAirline: cheapest.airline.id, distance: Math.round(W.dist[A.idx * W.n + e.ap.idx]) });
  }
  if (!destinations.length && error && !date) return { ok: false, error };
  destinations.sort((x, z) => x.price - z.price);
  return { ok: true, from: { id: A.id, city: A.city, airports: [...origins] }, date, cabin: cab, destinations, rev: game.rev || 0 };
}

/**
 * The flight tracker: every flight every airline operates on a typical day of this month (timetables are public), as compact rows.
 * → { t, airlines: [{ id, name, code, icao, callsign, color, ctry }], flights: [[airline index, flight number, from, to, dep, arr, type index, reg, days, regional, seats, sections]], types: [{ id, name, cat, speed }] }
 * dep / arr: UTC minutes from the start of the day (arr can pass 1440); days: operating-day mask (bit 0 = Monday).
 */
export function trackerFeed(game) {
  const book = world(game);
  if (book._tracker) return book._tracker;
  const airlines = [], flights = [], types = [], typeIx = new Map();
  for (const { air, flights: fl } of book.lines) {
    const ai = airlines.push({ id: air.id, name: air.name, code: air.code, icao: air.icao || null, callsign: air.callsign || null, color: air.color, livery: air.livery || null, ctry: air.ctry }) - 1;
    const regOf = new Map(air.fleet.map((p) => [p.id, p.reg]));
    for (const f of fl) {
      const key = f.regFlight ? f.type.id : f.model;
      let ti = typeIx.get(key);
      if (ti == null) { ti = types.push({ id: key, name: f.type.name, cat: f.regFlight ? 'RJ' : f.type.cat, speed: f.type.speed || 300, jet: f.regFlight ? !!f.type.jet : true }) - 1; typeIx.set(key, ti); }
      const seats = (f.cfg.F || 0) + (f.cfg.J || 0) + (f.cfg.W || 0) + (f.cfg.Y || 0);
      flights.push([ai, f.no ?? 0, f.from, f.to, Math.round(f.dep), Math.round(f.arr), ti, f.planeId ? regOf.get(f.planeId) || null : null, f.days ?? 127, f.regFlight ? 1 : 0, seats, f.sections || 1]);
    }
  }
  // the airway each flight follows (display only): keyed "FROM>TO>j" (j = 1 jet, 0 turboprop) → [[lat, lon, ident, kind, via]],
  // and the same route as filed ("PHIIL3 HRTWL Q64 SAWED Q108 SIE CAMRN5")
  const paths = {}, routes = {}, year = yearOf(game.t);
  for (const r of flights) { const jet = types[r[6]].jet ? 1 : 0, k = `${r[2]}>${r[3]}>${jet}`; if (!paths[k]) { const rt = routeOf(r[2], r[3], year, jet === 1, game.t); if (rt) { paths[k] = rt.pts; routes[k] = rt.str; } } }
  const out = { t: game.t, airlines, flights, types, paths, routes };
  Object.defineProperty(book, '_tracker', { value: out, enumerable: false, configurable: true });
  return out;
}
