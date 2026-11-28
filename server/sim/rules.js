// Legal / physical rules: who may fly what, where, when.
import { W, HIST, ap, ac, distance, regionalType } from './world.js';
import { yearOf, ymToT, NM_PER_MI, tOf } from './util.js';
import { apAt } from './eras.js';

const R = HIST.REGULATION;
const T = {
  usFare: ymToT(R.usFareFreedom), caDereg: ymToT(R.caDeregulation), transborder: ymToT(R.transborderOpen),
  stage3US: ymToT(R.stage3DeadlineUS), stage3CA: ymToT(R.stage3DeadlineCA),
};
export const REG_T = T;

export const isForeign = (a) => a.ctry !== 'US' && a.ctry !== 'CA';
const OCEANIC = new Set(['EUR', 'MEA', 'ASIA', 'OCE']);
const isIsland = (a) => a.sub === 'HI' || a.sub === 'GU';

/** Is the airport slot controlled at time t (home-country airports). */
export function slotControlled(a, t) {
  if (!a.slot) return false;
  const y = yearOf(t);
  if (a.id === 'ORD') return y < R.ordSlotsEnd;
  if (a.id === 'EWR') return y >= R.ewrSlots[0] && y <= R.ewrSlots[1];
  return true;
}

/** Does airline country `ctry` need bilateral rights to serve airport `a` at t? */
export function needsRights(ctry, a, t) {
  if (a.ctry === ctry) return false;
  const y = yearOf(t);
  if (!isForeign(a)) return t < T.transborder; // US <-> Canada before Open Skies
  if (a.slot) return true; // LHR / NRT / HND stay constrained for the whole game
  const table = ctry === 'CA' ? HIST.OPEN_SKIES_CA : HIST.OPEN_SKIES;
  const open = table[a.ctry];
  return open == null ? true : y < open;
}

export function oceanic(a, b) {
  if (OCEANIC.has(a.region) !== OCEANIC.has(b.region)) return true;
  if (isIsland(a) !== isIsland(b)) return true;
  return false;
}

function wrightStates(t) {
  let cur = null;
  for (const w of R.wright) if (t >= ymToT(w.from)) cur = w.states;
  return cur;
}
function dcaPerimeter(t) {
  let mi = 1000;
  for (const p of R.dcaPerimeter) if (yearOf(t) >= p.from) mi = p.mi;
  return mi;
}

/** Route-level legality independent of aircraft. Returns { ok, reason, rightsAt: airportId|null } */
/** airports that had no airline service when the game begins: the year scheduled flights start */
// airports with no predecessor open to airlines in these years (airports that replaced another one are in server/data/airport_eras.js:
// before they open, the game shows the old airport under their id)
export const OPENED = { SFB: 1996, BLV: 1998, AZA: 2007, PGD: 2007 };
export const airportOpen = (a, t) => !(OPENED[a?.id] > yearOf(t)) && !(a && apAt(a.id, t).closed);
/** Montreal: until September 1997 every flight beyond Canada and the US had to use Mirabel */
const MIRABEL_ONLY_UNTIL = ymToT('1997-09');

export function routeLegal(ctry, aId, bId, t) {
  const a = ap(aId), b = ap(bId);
  if (!a || !b || a === b) return { ok: false, reason: 'Invalid airports.' };
  for (const x of [a, b]) if (!airportOpen(x, t)) return { ok: false, reason: apAt(x.id, t).closed ? `${apAt(x.id, t).name} is closed to passenger flights.` : `${x.name} (${x.id}) does not open to airlines until ${OPENED[x.id]}.` };
  if (a.metroIdx === b.metroIdx) return { ok: false, reason: 'Both airports serve the same metro area.' };
  const fa = isForeign(a), fb = isForeign(b);
  if (fa && fb) return { ok: false, reason: 'Routes between two foreign airports are not permitted (no fifth-freedom rights).' };
  const other = ctry === 'US' ? 'CA' : 'US';
  if (a.ctry === other && b.ctry === other) return { ok: false, reason: `Cabotage: a ${ctry === 'US' ? 'US' : 'Canadian'} airline cannot fly domestic routes in ${other === 'US' ? 'the United States' : 'Canada'}.` };
  if ((fa && b.ctry === other) || (fb && a.ctry === other)) return { ok: false, reason: 'International routes must start in your home country.' };
  const d = distance(aId, bId);
  const y = yearOf(t);
  for (const [x, o] of [[a, b], [b, a]]) {
    if (x.id === 'LGA' && y >= R.lgaPerimeterFrom && d > R.lgaPerimeterMi && o.id !== 'DEN') return { ok: false, reason: `LaGuardia perimeter rule: nonstops limited to ${R.lgaPerimeterMi} miles (Denver exempt).` };
    if (x.id === 'DCA' && d > dcaPerimeter(t)) return { ok: false, reason: `Washington National perimeter rule: nonstops limited to ${dcaPerimeter(t)} miles.` };
    if (x.id === 'DAL') {
      const st = wrightStates(t);
      if (st !== 'ALL' && (o.ctry !== 'US' || !st.includes(o.sub))) return { ok: false, reason: `Wright Amendment: Love Field nonstops limited to ${st.join(', ')}.` };
    }
    if (x.id === 'YUL' && t < MIRABEL_ONLY_UNTIL && o.ctry !== 'US' && o.ctry !== 'CA') return { ok: false, reason: 'Until September 1997, Montreal’s flights beyond Canada and the US must use Mirabel (YMX).' };
    if (x.id === 'HND' && y < R.hndIntlFrom) return { ok: false, reason: `Tokyo Haneda is closed to long-haul international flights until ${R.hndIntlFrom}.` };
    if (x.ctry === 'CU' && ctry === 'US' && y < 2016) return { ok: false, reason: 'US carriers may not serve Cuba before 2016.' };
  }
  const foreignEnd = a.ctry !== ctry ? a : b.ctry !== ctry ? b : null;
  const rightsAt = foreignEnd && needsRights(ctry, foreignEnd, t) ? foreignEnd.id : null;
  return { ok: true, rightsAt, d };
}

/** Aircraft suitability for a route. model = aircraft id, or 'R19'/'R34'/'R50'/'R76' regional class. */
export function aircraftFits(model, aId, bId, t, hushed = false, ctry = 'US') {
  const a = ap(aId), b = ap(bId), d = distance(aId, bId), dnm = d * NM_PER_MI;
  const minRwy = Math.min(a.rwy, b.rwy);
  if (typeof model === 'string' && model[0] === 'R' && /^R\d+$/.test(model)) {
    const rt = regionalType(Number(model.slice(1)), t, minRwy);
    if (!rt) return { ok: false, reason: 'No regional aircraft of that size exists yet (or none can use this runway).' };
    if (dnm * 1.05 > rt.range) return { ok: false, reason: `Too far for the ${rt.name} (${Math.round(rt.range / NM_PER_MI)} mi range).` };
    if (oceanic(a, b)) return { ok: false, reason: 'Regional aircraft cannot fly oceanic routes.' };
    return { ok: true, type: rt, regional: true };
  }
  const m = ac(model);
  if (!m) return { ok: false, reason: 'Unknown aircraft.' };
  if (minRwy < m.rwy) return { ok: false, reason: `${m.name} cannot operate from ${a.rwy < m.rwy ? a.id : b.id} (runway too short/restricted).` };
  if (m.cat === 'WB' && dnm > 4200 && minRwy < 4 && false) return { ok: false, reason: 'Long-haul heavy departures need a long runway.' };
  if (dnm * 1.06 > m.range) return { ok: false, reason: `Out of range: ${Math.round(d)} mi vs ${Math.round(m.range / NM_PER_MI / 1.06)} mi practical range.` };
  if (m.engines === 2 && oceanic(a, b)) {
    const y = yearOf(t);
    if (!m.etops || y < Math.max(R.etops120, m.etopsYear || 0)) return { ok: false, reason: `Twin-engine oceanic flights need ETOPS approval${m.etops ? ` (${m.name}: ${Math.max(R.etops120, m.etopsYear)})` : ' — this type never gets it'}.` };
  }
  if (m.stage === 2 && !hushed) {
    const dl = ctry === 'CA' ? T.stage3CA : T.stage3US;
    if (t >= dl) return { ok: false, reason: `${m.name} is Stage 2: it needs a hush kit to fly after the noise deadline.` };
  }
  return { ok: true, type: m, regional: false };
}

/** Bounds on the player's fare multiplier (regulated eras). */
export function fareBounds(ctry, aId, bId, t) {
  const a = ap(aId), b = ap(bId);
  if (a.ctry === 'US' && b.ctry === 'US' && t < T.usFare) return [0.75, 1.15];
  if (a.ctry === 'CA' && b.ctry === 'CA' && t < T.caDereg) return [0.85, 1.15];
  if ((isForeign(a) || isForeign(b)) && needsRights(ctry, isForeign(a) ? a : b, t)) return [0.7, 1.4]; // IATA-era fare filing
  return [0.45, 2.2];
}

export const allianceList = () => HIST.ALLIANCES.map((x) => ({ ...x, t: tOf(x.year, 0), hubs: x.hubs.filter((h) => W.apById.has(h)) }));
