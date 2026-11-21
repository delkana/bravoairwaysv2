// Shared by the Routes, Markets, Commercial, People and Finance screens:
// the stylesheet loader, client-side mirrors of the small engine formulas (so controls can show live consequences),
// a few fetch helpers, and the chart/gauge pieces the shared ui.js does not have.
import { html, Component, useState, useEffect, useRef } from '/vendor/preact.mjs';
import { api, getStore, airport, airports, distanceMi, yearOf, monthOf, tOf, pct, num, usd, sum, clamp, apCode, getCodeMode } from '../lib.js';
import { cx, useSize, seriesColor, Legend, SliderField, AirlineTag, Why, Spinner, Info, tip as tx } from '../ui.js';
import { gloss } from '../glossary.js';

// ---------------------------------------------------------------------------------------------------
// stylesheet (client/css/rcpf.css), injected once
// ---------------------------------------------------------------------------------------------------
(function ensureCss() {
  if (typeof document === 'undefined' || document.querySelector('link[data-rcpf]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = new URL('../../css/rcpf.css', import.meta.url).href; l.dataset.rcpf = '1';
  document.head.appendChild(l);
})();

// ---------------------------------------------------------------------------------------------------
// constants mirrored from server/sim/params.js that /api/static does not carry (used only for explanations and estimates)
// ---------------------------------------------------------------------------------------------------
export const K = {
  weeks: 52 / 12, nmPerMi: 0.868976,
  repBeta: { biz: 0.012, leis: 0.007 }, serviceBeta: { biz: 0.11, leis: 0.035 }, ontimeBeta: { biz: 1.6, leis: 0.5 }, loyaltyBeta: 1.1,
  roiPaxPerFlight: 95, roiMinFreq: 3, roiMatchFloor: 0.85, roiErodeMonths: 24, roiReentryFrom: 1.15, roiReentrySpan: 0.4, roiReentryMax: 0.8,
  rampMonths: 4, rampStart: 0.6,
  productivity: [[1981, 1.0], [1990, 0.98], [2000, 0.91], [2004, 0.73], [2010, 0.62], [2020, 0.58], [2031, 0.56]],
  refiPct: 0.6, refiFee: 0.02, maxIssuePct: 0.2, issueDiscount: 0.1, equityBookFloor: 0.35, equityMultiple: 7, equityMonths: 60, taxRate: 0.3,
  cashYieldSpread: 0.045, creditLinePctRev: 0.9,
  allianceMinService: 2.6, regionalOwnedSetup: 12e6, regionalOwnedFixed: 260e3, regionalOwnedDisc: 0.88,
  moraleBase: 56, moraleWage: 110, normUnion: 1.0, normNonUnion: 0.78, moraleDrift: 0.08, strikeBase: 0.15, maxProdSteps: 3,
  cabinPerHr: 68,
};
export const CABIN = { F: 'First', J: 'Business', W: 'Premium Economy', Y: 'Economy' };
/**
 * The four fares the client shows, and the only names it uses for them (table headers, route panel, fares tab, planner):
 *   yourL / yourB  what you charge on a route (route.stat.fareL / fareB; fareB is the average a business traveller paid)
 *   ref            the market's benchmark, 1.00×: GET market / POST plan refL, refB — this month's dollars, fuel adjustment included
 *   roi            what the Rest of Industry sells at: the reference fare, or lower where it matches a cheaper nonstop (plan: roiFareL)
 */
export const FARE = {
  yourL: 'Your leisure fare', yourB: 'Your business fare', ref: 'Reference fare', roi: 'Rest-of-industry fare',
  tip: {
    yourL: 'Your leisure fare: what you charged a leisure traveller on this route last month, one way',
    yourB: 'Your business fare: what a business traveller paid you on average last month, one way (some of them buy the discount fare)',
    ref: 'Reference fare: the industry’s standard one-way fare for this distance this month (1.00×). Your fares are set as multiples of it.',
    roi: 'Rest-of-industry fare: what the airlines nobody plays sell at — the reference fare, or less where they match a cheaper nonstop',
  },
};
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const stat = () => getStore().staticData || {};
/** "1983-01" or 1987 → month index */
export const ymT = (ym) => { if (typeof ym === 'number') return tOf(ym, 0); const [y, m] = String(ym).split('-').map(Number); return tOf(y, (m || 1) - 1); };
/** real non-fuel unit-cost index (econ.js prodIdx): 1.0 in 1981 */
export function prodIdx(t) {
  const y = yearOf(t) + monthOf(t) / 12, pts = K.productivity;
  for (let i = 1; i < pts.length; i++) if (y <= pts[i][0]) { const [y0, v0] = pts[i - 1], [y1, v1] = pts[i]; return v0 + (v1 - v0) * clamp((y - y0) / (y1 - y0), 0, 1); }
  return pts[pts.length - 1][1];
}
/**
 * this month's fuel adjustment on every fare (routecalc.js fuelAdjOf): fares move by 15% of the gap between today's fuel price and
 * the year's norm. GET market sends its reference fares without it; fetchMarket applies it so every fare on screen is in the same dollars.
 */
export function fuelAdj(st = getStore().game) {
  const F = stat().history?.fuel, t = st?.game?.t, fuel = st?.world?.fuel;
  if (!F || t == null || !(fuel > 0)) return 1;
  const years = Object.keys(F).map(Number), lo = Math.min(...years), hi = Math.max(...years);
  const pos = yearOf(t) + (monthOf(t) + 0.5) / 12 - 0.5, y0 = Math.floor(pos), at = (y) => F[clamp(y, lo, hi)]; // util.js annualAt: mid-year anchoring
  const norm = at(y0) + (at(y0 + 1) - at(y0)) * (pos - y0);
  return norm > 0 ? 1 + 0.15 * clamp(fuel / norm - 1, -0.5, 1) : 1;
}
/** block hours for a leg (world.js blockHours) */
export const blockHours = (dMi, speedKt) => (dMi * K.nmPerMi) / (speedKt || 450) + 0.45;

// ---------------------------------------------------------------------------------------------------
// policy.js mirrors — pure functions of the numbers, so a slider can show its consequence before it is committed
// ---------------------------------------------------------------------------------------------------
export const policy = {
  tech: () => stat().techTurn || { NB: 22, WB: 50, long: 85 },
  /** components of the service score; the score is their sum clamped to 1..5 */
  serviceParts(p, bagFee = 0) {
    const meals = 1.3 * clamp(1 - ((p.mealHrs ?? 99) - 1) / 4.5, 0, 1);
    return { base: 1.2, meals, drinks: p.drinks ? 0.4 : 0, crew: Math.sqrt(Math.max(0, (p.crew ?? 1) - 1)) * 0.75, ife: 0.3 * (p.ife || 0), bag: -(bagFee || 0) / 60 };
  },
  serviceScore(p, bagFee = 0) { const s = policy.serviceParts(p, bagFee); return clamp(s.base + s.meals + s.drinks + s.crew + s.ife + s.bag, 1, 5); },
  /** onboard product cost per passenger for a flight of blockH hours, 2020 dollars */
  serviceCost(p, blockH) {
    let c = 0.4 + 0.25 * blockH;
    if (blockH > (p.mealHrs ?? 99)) c += 6.5 + 1.9 * blockH;
    if (p.drinks) c += 0.9 + 0.35 * blockH;
    c += 0.22 * (p.ife || 0) * blockH;
    return c;
  },
  cabinCrewFor: (crew, seats) => Math.max(1, Math.ceil((seats / 50) * crew - 1e-6)),
  turnOne: (slack) => -0.032 * Math.exp(-Math.max(0, slack) / 11) + 0.012 * Math.min(1, Math.max(0, slack) / 35),
  /** punctuality effect of the scheduled turns (fraction of on-time) */
  turnOntime(nb, wb) { const T = policy.tech(); return 0.7 * policy.turnOne(nb - T.NB) + 0.3 * policy.turnOne((wb - T.WB) / 1.6); },
  groundFactor: (nb) => 1 + 0.12 * clamp((40 - nb) / 18, 0, 1),
  buyDown: (r) => 0.85 * (1 - r),
  leisureBonus: (r) => 0.12 * (1 - r),
  distFactor: (r) => 0.6 + 0.4 * r,
  maintReliab: (m) => (m < 1 ? (m - 1) * 0.3 : (m - 1) * 0.1),
  maintCompletion: (m) => Math.min(0, (m - 1) * 0.12),
  maintIncident: (m) => Math.exp(-7 * (m - 1)),
  maintResale: (m) => 1 + (m - 1) * 0.3,
  ffpPull: (x) => 1.45 * (1 - Math.exp(-(x || 0) / 0.015)),
  ffpAward: (x) => (x || 0) * 2.2,
  bagEra(t) { const y = yearOf(t ?? 400); return y >= 2010 ? 1 : y <= 2004 ? 4 : 4 - 3 * ((y - 2004) / 6); },
  /** what the rest of the industry charges for a checked bag (2020 dollars) */
  bagNorm(t) { const y = yearOf(t ?? 400); return y < 2008 ? 0 : y < 2010 ? 12.5 * (y - 2007) : y < 2020 ? 25 + 0.5 * (y - 2010) : Math.min(35, 30 + 0.5 * (y - 2020)); },
  bagRevenue: (fee) => (fee || 0) * 0.45,
  bagGap(fee, t, k) { const gap = (fee || 0) - policy.bagNorm(t); return 1 + (gap >= 0 ? gap * k * policy.bagEra(t) : gap * k * 0.6); },
  bagBias: (fee, t) => policy.bagGap(fee, t, 0.0045),
  bagBiasBiz: (fee, t) => policy.bagGap(fee, t, 0.0018),
  loungeNeed: (bizDay) => Math.max(20, (bizDay || 0) / 22),
  loungeFit: (seats, bizDay) => (seats > 0 ? clamp(seats / policy.loungeNeed(bizDay), 0, 1) : 0),
};

// ---------------------------------------------------------------------------------------------------
// rules.js mirrors — hints only; the server stays the judge (the planner shows its verdict)
// ---------------------------------------------------------------------------------------------------
export const isForeign = (a) => a.ctry !== 'US' && a.ctry !== 'CA';
export function slotControlled(a, t) {
  if (!a?.slot) return false;
  const R = stat().history?.regulation || {}, y = yearOf(t);
  if (a.id === 'ORD') return y < (R.ordSlotsEnd ?? 2002);
  if (a.id === 'EWR') return y >= (R.ewrSlots?.[0] ?? 2008) && y <= (R.ewrSlots?.[1] ?? 2016);
  return true;
}
export function needsRights(ctry, a, t) {
  if (!a || a.ctry === ctry) return false;
  const H = stat().history || {};
  if (!isForeign(a)) return t < ymT(H.regulation?.transborderOpen ?? '1995-02');
  if (a.slot) return true;
  const open = (ctry === 'CA' ? H.openSkiesCA : H.openSkies)?.[a.ctry];
  return open == null ? true : yearOf(t) < open;
}
/** why a nonstop may be impossible or awkward: { blocked: text|null, notes:[{kind:'warn'|'info', text}] } */
export function routeHints(ctry, aId, bId, t) {
  const a = airport(aId), b = airport(bId), out = { blocked: null, notes: [] };
  if (!a || !b || a === b) { out.blocked = 'Pick two different airports.'; return out; }
  if (a.metro === b.metro) { out.blocked = 'Both airports serve the same metro area.'; return out; }
  const R = stat().history?.regulation || {}, y = yearOf(t), d = distanceMi(a, b);
  const fa = isForeign(a), fb = isForeign(b), other = ctry === 'US' ? 'CA' : 'US';
  if (fa && fb) out.blocked = 'No routes between two foreign airports (no fifth-freedom rights).';
  else if (a.ctry === other && b.ctry === other) out.blocked = `Cabotage: no domestic routes in ${other === 'US' ? 'the United States' : 'Canada'}.`;
  else if ((fa && b.ctry === other) || (fb && a.ctry === other)) out.blocked = 'International routes must start in your home country.';
  for (const [x, o] of [[a, b], [b, a]]) {
    if (out.blocked) break;
    if (x.id === 'LGA' && y >= (R.lgaPerimeterFrom ?? 1984) && d > (R.lgaPerimeterMi ?? 1500) && o.id !== 'DEN') out.blocked = `LaGuardia perimeter: nonstops up to ${num(R.lgaPerimeterMi ?? 1500)} miles.`;
    if (x.id === 'DCA') { let mi = 1000; for (const p of R.dcaPerimeter || []) if (y >= p.from) mi = p.mi; if (d > mi) out.blocked = `Washington National perimeter: nonstops up to ${num(mi)} miles.`; }
    if (x.id === 'DAL') { let st = null; for (const w of R.wright || []) if (t >= ymT(w.from)) st = w.states; if (st && st !== 'ALL' && (o.ctry !== 'US' || !st.includes(o.sub))) out.blocked = 'Wright Amendment: Love Field nonstops are limited to nearby states.'; }
    if (x.id === 'HND' && y < (R.hndIntlFrom ?? 2010)) out.blocked = `Haneda is closed to long-haul flights until ${R.hndIntlFrom ?? 2010}.`;
    if (x.ctry === 'CU' && ctry === 'US' && y < 2016) out.blocked = 'US carriers may not serve Cuba before 2016.';
  }
  if (out.blocked) return out;
  const foreignEnd = a.ctry !== ctry ? a : b.ctry !== ctry ? b : null;
  // `ap` carries the airport id (always IATA); the text shows the code the player chose
  if (foreignEnd && needsRights(ctry, foreignEnd, t)) out.notes.push({ kind: 'warn', code: 'rights', ap: foreignEnd.id, text: `Needs bilateral rights at ${apCode(foreignEnd.id)}` });
  for (const x of [a, b]) {
    if (!isForeign(x) && slotControlled(x, t)) out.notes.push({ kind: 'warn', code: 'slots', ap: x.id, text: `${apCode(x.id)} is slot controlled` });
    else if (x.con) out.notes.push({ kind: 'info', code: 'gates', ap: x.id, text: `${apCode(x.id)} has a limited gate pool` });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------
// seasonality (world.js SEASON / seasonMult), by metro
// ---------------------------------------------------------------------------------------------------
const norm = (a) => { const m = a.reduce((x, y) => x + y, 0) / 12; return a.map((v) => v / m); };
export const SEASON = {
  leisBase: norm([0.84, 0.88, 1.03, 1.0, 1.02, 1.13, 1.22, 1.18, 0.94, 0.97, 0.93, 0.92]),
  sun: norm([1.2, 1.25, 1.32, 1.1, 0.9, 0.84, 0.9, 0.85, 0.7, 0.84, 0.98, 1.17]),
  summer: norm([0.62, 0.65, 0.78, 0.9, 1.08, 1.36, 1.52, 1.46, 1.14, 0.94, 0.72, 0.86]),
  ski: norm([1.5, 1.6, 1.5, 0.8, 0.5, 0.72, 0.92, 0.86, 0.6, 0.6, 0.86, 1.6]),
  biz: norm([0.95, 1.0, 1.08, 1.05, 1.05, 1.04, 0.92, 0.87, 1.05, 1.1, 1.03, 0.85]),
};
export const SEASON_LABEL = { sun: 'winter-sun destination', summer: 'summer destination', ski: 'ski destination', biz: 'business city', flat: 'steady all year' };
let metroCache = null, metroSrc = null;
/** metro record built from static airports: { id, od, leis, biz, season, airports:[ids], name } */
export function metroOf(apId) {
  const list = airports();
  if (metroSrc !== list) {
    metroSrc = list; metroCache = new Map();
    for (const a of list) {
      let m = metroCache.get(a.metro);
      if (!m) { m = { id: a.metro, od: 0, leis: 0, biz: 0, season: a.season, airports: [], maxOd: 0, name: a.city }; metroCache.set(a.metro, m); }
      m.airports.push(a.id); m.od += a.od; m.leis += a.leis * a.od; m.biz += a.biz * a.od;
      if (a.od > m.maxOd) { m.maxOd = a.od; m.name = a.city; m.season = a.season; }
    }
    for (const m of metroCache.values()) { m.leis /= m.od || 1; m.biz /= m.od || 1; }
  }
  return metroCache.get(airport(apId)?.metro) || null;
}
/** monthly demand indices for a market (or for one airport's own traffic when bId is omitted): { biz:[12], leis:[12], dest (metro), kind } */
export function seasonality(aId, bId) {
  const A = metroOf(aId), B = bId ? metroOf(bId) : null;
  if (!A) return null;
  const dest = !B || A.leis >= B.leis ? A : B;
  const prof = SEASON[dest.season] && dest.season !== 'biz' ? SEASON[dest.season] : SEASON.leisBase;
  const k = dest.season === 'flat' || dest.season === 'biz' ? 0 : clamp(dest.leis * 1.1, 0, 1);
  return { biz: SEASON.biz.slice(), leis: SEASON.leisBase.map((v, i) => v * (1 - k) + prof[i] * k), dest, kind: dest.season };
}
/** business share of a market (world.js bizShare), from static metro data */
export function bizShareOf(aId, bId) {
  const A = metroOf(aId), B = metroOf(bId); if (!A || !B) return null;
  const d = distanceMi(aId, bId);
  return clamp(0.15 + (0.5 * (A.biz + B.biz)) / 2 - 0.35 * Math.max(A.leis, B.leis) + (d < 600 ? 0.08 : 0) + (d > 3000 ? -0.03 : 0), 0.05, 0.7);
}

// ---------------------------------------------------------------------------------------------------
// fetching
// ---------------------------------------------------------------------------------------------------
/**
 * useFetch(id, stamp, fn): runs fn() when id or stamp changes. While the same id reloads (a new month) the previous data stays up.
 * → { data, error, loading }
 */
export function useFetch(id, stamp, fn) {
  const [s, setS] = useState({ id: null, key: null, data: null, error: null });
  const key = id == null ? null : `${id}§${stamp}`;
  useEffect(() => {
    if (key == null) return undefined;
    let live = true;
    Promise.resolve().then(fn).then((d) => { if (live) setS({ id, key, data: d, error: null }); }, (e) => { if (live) setS({ id, key, data: null, error: e?.message || String(e) }); });
    return () => { live = false; };
  }, [key]);
  const same = s.id === id && id != null;
  return { data: same ? s.data : null, error: s.key === key ? s.error : null, loading: key != null && s.key !== key };
}

const mkCache = new Map();
let mkStamp = null;
const mkKey = (a, b) => { const A = airport(a)?.metro || a, B = airport(b)?.metro || b; return A < B ? `${A}|${B}` : `${B}|${A}`; };
/**
 * GET market for an airport pair, cached per month and metro pair (the market is metro-to-metro). Resolves to the payload or null.
 * refL / refB come back as this month's reference fares (the server's figure × the fuel adjustment), the same dollars as route.stat.fareL.
 */
export function fetchMarket(a, b, stamp) {
  if (mkStamp !== stamp) { mkStamp = stamp; mkCache.clear(); }
  const k = mkKey(a, b);
  let p = mkCache.get(k);
  if (!p) {
    p = api.gget('market', { a, b }).then((d) => {
      if (d && d.refL != null) { const adj = fuelAdj(); d.refL *= adj; d.refB *= adj; }
      p.value = d; return d;
    }, () => { mkCache.delete(k); return null; });
    mkCache.set(k, p);
  }
  return p;
}
/** the cached market for a pair if it has already arrived (else undefined) */
export function peekMarket(a, b, stamp) { return mkStamp === stamp ? mkCache.get(mkKey(a, b))?.value : undefined; }
/** stamp that changes whenever cached per-month queries should be thrown away */
export const monthStamp = (st) => `${st?.game?.id}|${st?.game?.t}`;

/**
 * memo(Comp, same): skip re-rendering Comp while same(prevProps, nextProps) holds. The store object is new on every store event
 * (a request starting or finishing), so heavy tables compare the state payload instead of the store itself.
 */
export function memo(Comp, same) {
  return class Memo extends Component {
    shouldComponentUpdate(next) { return this.codes !== getCodeMode() || !same(this.props, next); } // a change of display codes (IATA / ICAO) always redraws
    render(props) { this.codes = getCodeMode(); return html`<${Comp} ...${props} />`; }
  };
}

/** local state that follows a server value (resets when the server value changes) */
export function useLive(serverValue) {
  const [v, setV] = useState(serverValue);
  useEffect(() => { setV(serverValue); }, [serverValue]);
  return [v, setV];
}

// ---------------------------------------------------------------------------------------------------
// what flies each airport pair, from the tail timetables
// ---------------------------------------------------------------------------------------------------
export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const dayCount = (m) => { let n = 0; for (let i = 0; i < 7; i++) if ((m ?? 127) & (1 << i)) n++; return n; };
/** Map(pairKey → { models: Map(model → weekly round trips), tails: [{ id, reg, model, weekly }], block (avg minutes) }) */
export function pairUsage(me) {
  const out = new Map();
  for (const p of me?.fleet || []) {
    if (!p.chain?.length || p.problem) continue;
    const wk = dayCount(p.days), seen = new Map();
    for (const l of p.legs || []) {
      const k = pairKey(l.from, l.to);
      let e = out.get(k); if (!e) { e = { models: new Map(), tails: [], blockSum: 0, n: 0 }; out.set(k, e); }
      e.models.set(p.model, (e.models.get(p.model) || 0) + wk / 2);
      e.blockSum += l.block * wk; e.n += wk;
      seen.set(k, (seen.get(k) || 0) + wk / 2);
    }
    for (const [k, weekly] of seen) out.get(k).tails.push({ id: p.id, reg: p.reg, model: p.model, weekly });
  }
  for (const e of out.values()) e.block = e.n ? e.blockSum / e.n : null;
  return out;
}

// ---------------------------------------------------------------------------------------------------
// small formatters
// ---------------------------------------------------------------------------------------------------
export const times = (x, d = 2) => (x == null || !Number.isFinite(Number(x)) ? '—' : `${Number(x).toFixed(d)}×`);
/** signed percentage points: pts(0.012) → "+1.2 pts" */
export const pts = (x, d = 1) => (x == null || !Number.isFinite(Number(x)) ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x * 100).toFixed(d)} pts`);
export const signed = (x, d = 0) => (x == null || !Number.isFinite(Number(x)) ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(d)}`);

// ---------------------------------------------------------------------------------------------------
// display pieces
// ---------------------------------------------------------------------------------------------------
/** Stat: a labelled figure. props: label, value, sub, tone ('pos'|'neg'), tip */
export const Stat = ({ label, value, sub, tone, tip, right }) => html`<div class="rc-stat" data-tip=${tip || undefined}>
  <span class="l">${label}${right}</span><span class=${cx('v num', tone)}>${value ?? '—'}</span>${sub != null && sub !== '' && html`<span class="s">${sub}</span>`}</div>`;

/** Fx: one consequence of a control. props: label, value (formatted), was (formatted, shown when it differs), note, tone, tip (tooltip on the row: what the figure is and how it is worked out) */
export const Fx = ({ label, value, was, note, tone, bar, max = 1, tip }) => html`<div class="rc-fx" data-tip=${tip || undefined}>
  <div class="row nowrap between"><span class="l">${label}</span><span class="row nowrap tight">${was != null && was !== value && html`<span class="was num">${was} →</span>`}<span class=${cx('v num', tone)}>${value}</span></span></div>
  ${bar != null && html`<span class="meter"><i style=${{ width: clamp((bar / (max || 1)) * 100, 0, 100) + '%' }}></i></span>`}
  ${note && html`<div class="n">${note}</div>`}</div>`;

/** Formula: the engine's rule behind a number, in a quiet block (used inside Why popovers). */
export const Formula = ({ children }) => html`<div class="rc-formula">${children}</div>`;

/**
 * Gauge: a horizontal scale with the value marked and reference ticks.
 * props: value, min, max, format(v), marks [{at, label}], from (fill starts here; default min), color, compare ({at, label}: a second hollow marker, e.g. the saved value),
 * tip (tooltip on the scale; default: the label, the value and the marks)
 */
export function Gauge({ value, min = 0, max = 1, format = (v) => num(v, 1), marks = [], from, color = 'var(--accent)', compare, label, tip }) {
  const pos = (v) => clamp(((v - min) / ((max - min) || 1)) * 100, 0, 100);
  const ok = value != null && Number.isFinite(Number(value));
  const a = pos(from ?? min), b = ok ? pos(value) : a;
  const text = tip || (ok ? tx(label || null, [label ? 'Now' : 'Value', format(value)], compare && [compare.label || 'Saved', format(compare.at)], ...marks.filter((m) => m.label).map((m) => [m.label, format(m.at)]), ['Scale', `${format(min)} – ${format(max)}`]) : undefined);
  return html`<div class="rc-gauge" role="meter" aria-valuemin=${min} aria-valuemax=${max} aria-valuenow=${ok ? value : undefined} aria-label=${label}>
    <div class="track" data-tip=${text}>
      <i class="fill" style=${{ left: Math.min(a, b) + '%', width: Math.abs(b - a) + '%', background: color }}></i>
      ${marks.map((m) => html`<i class="tick" key=${m.at} style=${{ left: pos(m.at) + '%' }}></i>`)}
      ${compare && html`<i class="ghost" style=${{ left: pos(compare.at) + '%' }} title=${compare.label}></i>`}
      ${ok && html`<i class="thumb" style=${{ left: b + '%' }}></i>`}
    </div>
    <div class="scale">
      <span style="left:0">${format(min)}</span><span style="left:100%">${format(max)}</span>
      ${marks.filter((m) => m.label && pos(m.at) > 8 && pos(m.at) < 92).map((m) => html`<span key=${m.at} style=${{ left: pos(m.at) + '%' }}>${m.label}</span>`)}
    </div>
  </div>`;
}

/**
 * ShareBar: who holds what part of a whole, as one bar plus a legend with the figures (identity is never colour alone).
 * props: parts [{label, value, color, note, tip (a sentence about the part, added to its tooltip)}], format(v), unit (text after the total), compact (no legend)
 */
export function ShareBar({ parts = [], format = num, compact, height = 14 }) {
  const P = parts.filter((p) => p && Number(p.value) > 0).map((p, i) => ({ ...p, color: p.color || seriesColor(i) }));
  const total = P.reduce((s, p) => s + Number(p.value), 0);
  if (!(total > 0)) return html`<div class="muted small">No traffic yet</div>`;
  const partTip = (p) => tx(p.label, p.tip || (p.note ? p.note[0].toUpperCase() + p.note.slice(1) + '.' : null), ['Amount', format(p.value)], ['Share of the whole', pct(p.value / total, 1)], ['Whole', format(total)]);
  return html`<div class="rc-share">
    <div class="bar" style=${{ height: height + 'px' }} role="img" aria-label=${P.map((p) => `${p.label} ${pct(p.value / total)}`).join(', ')}>
      ${P.map((p, i) => html`<i key=${i} style=${{ flex: `${p.value} 1 0`, background: p.color }} data-tip=${partTip(p)}></i>`)}
    </div>
    ${!compact && html`<div class="keys">${P.map((p, i) => html`<div class="k" key=${i} data-tip=${p.tip ? partTip(p) : undefined}><span class="sw" style=${{ background: p.color }}></span><span class="ellipsis grow">${p.label}${p.note && html`<span class="muted"> · ${p.note}</span>`}</span><b class="num">${format(p.value)}</b><span class="num muted p">${pct(p.value / total)}</span></div>`)}</div>`}
  </div>`;
}

/**
 * Heatmap: rows × columns of one measure, one hue, darker = less (dark theme) — every cell prints its value, so it doubles as the table.
 * props: rows [{label, values:[n]}], cols [labels], format(v), lo, hi (scale ends; default data extent), title, mark (column index to outline, e.g. the current month),
 * cellTip(row, colIndex, value) → tooltip text for a cell (default "row · column: value")
 */
export function Heatmap({ rows = [], cols = [], format = (v) => num(v * 100), lo, hi, title, mark, caption, cellTip }) {
  const all = rows.flatMap((r) => r.values).filter((v) => Number.isFinite(v));
  const a = lo ?? Math.min(...all), b = hi ?? Math.max(...all), span = b - a || 1;
  return html`<div class="rc-heat-wrap">
    ${title && html`<div class="chart-head"><span class="chart-title">${title}</span></div>`}
    <div class="rc-heat" style=${{ gridTemplateColumns: `minmax(64px, auto) repeat(${cols.length}, minmax(0, 1fr))` }} role="table" aria-label=${title || 'Heat map'}>
      <span></span>${cols.map((c, i) => html`<span key=${i} class=${cx('h', mark === i && 'now')}>${c}</span>`)}
      ${rows.map((r) => html`<span class="rl" key=${r.label}>${r.label}</span>${r.values.map((v, i) => { const k = clamp((v - a) / span, 0, 1); return html`<span key=${r.label + i} class=${cx('c num', k > 0.55 && 'hi', mark === i && 'now')}
        style=${{ background: `color-mix(in srgb, var(--s1) ${Math.round(10 + k * 78)}%, var(--surface-2))` }} data-tip=${cellTip ? cellTip(r, i, v) : `${r.label} · ${cols[i]}: ${format(v)}`}>${format(v)}</span>`; })}`)}
    </div>
    ${caption && html`<div class="muted xs mt-1">${caption}</div>`}
  </div>`;
}

function niceTicks(lo, hi, count = 3) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1];
  if (lo === hi) { const d = Math.abs(lo) || 1; lo -= d * 0.5; hi += d * 0.5; }
  const raw = (hi - lo) / Math.max(1, count), mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  const out = [];
  for (let v = Math.floor(lo / step + 1e-9) * step; v <= hi + step * (1 - 1e-9); v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12)));
  return out;
}

/**
 * CurveChart: a rule of the engine drawn as a curve over a control's range, with the control's value marked on it.
 * props: series [{name, fn(x) → y, color?}] (or fn for one curve), min, max (x range), value (the live setting), saved (the committed setting; drawn hollow when different),
 * xFormat, yFormat, height, title, zero (include y = 0), yMin, yMax, refs [{x, label}] (reference verticals)
 */
export function CurveChart({ series, fn, min = 0, max = 1, value, saved, xFormat = (v) => String(v), yFormat = (v) => num(v, 2), height = 140, title, zero, yMin, yMax, refs = [], samples = 72 }) {
  const ref = useRef(null), w = useSize(ref);
  const [hx, setHx] = useState(null);
  const S = (series || [{ name: title || '', fn }]).map((s, i) => ({ ...s, color: s.color || seriesColor(i) }));
  const xs = Array.from({ length: samples + 1 }, (_, i) => min + ((max - min) * i) / samples);
  const ys = S.map((s) => xs.map((x) => s.fn(x)));
  const flat = ys.flat().filter((v) => Number.isFinite(v));
  let lo = Math.min(...flat), hi = Math.max(...flat);
  if (zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (yMin != null) lo = yMin; if (yMax != null) hi = yMax;
  const ticks = niceTicks(lo, hi, Math.max(2, Math.round(height / 48)));
  const y0 = yMin ?? ticks[0], y1 = yMax ?? ticks[ticks.length - 1];
  const m = { l: Math.max(34, Math.max(...ticks.map((t) => String(yFormat(t)).length)) * 6.2 + 12), r: 14, t: 16, b: 20 };
  const pw = Math.max(10, w - m.l - m.r), ph = Math.max(10, height - m.t - m.b);
  const X = (x) => m.l + ((x - min) / ((max - min) || 1)) * pw, Y = (y) => m.t + (1 - (y - y0) / ((y1 - y0) || 1)) * ph;
  const path = (arr) => arr.map((v, i) => `${i ? 'L' : 'M'}${X(xs[i]).toFixed(1)},${Y(clamp(v, y0, y1)).toFixed(1)}`).join('');
  const has = value != null && Number.isFinite(Number(value));
  const v = has ? clamp(Number(value), min, max) : null;
  const sv = saved != null && Number.isFinite(Number(saved)) && Math.abs(saved - value) > 1e-9 ? clamp(Number(saved), min, max) : null;
  const move = (e) => { const r = ref.current.getBoundingClientRect(); setHx(clamp(min + ((e.clientX - r.left - m.l) / pw) * (max - min), min, max)); };
  const tipX = hx != null ? X(hx) : 0;
  const one = S.length === 1;
  return html`<div>
    ${(title || !one) && html`<div class="chart-head">${title && html`<span class="chart-title">${title}</span>`}${!one && html`<${Legend} items=${S.map((s) => ({ name: s.name, color: s.color, line: true, value: has ? yFormat(s.fn(v)) : undefined }))} />`}</div>`}
    <div class="chart" ref=${ref} style=${{ height: height + 'px' }}>
      ${w > 0 && html`<svg width=${w} height=${height} role="img" aria-label=${`${title || 'Curve'}${has ? `: ${S.map((s) => `${s.name} ${yFormat(s.fn(v))}`).join(', ')} at ${xFormat(v)}` : ''}`} onPointerMove=${move} onPointerLeave=${() => setHx(null)}>
        ${ticks.filter((t) => t >= y0 - 1e-9 && t <= y1 + 1e-9).map((t) => html`<g key=${t}><line class=${t === 0 ? 'axisline' : 'gridline'} x1=${m.l} x2=${m.l + pw} y1=${Math.round(Y(t)) + 0.5} y2=${Math.round(Y(t)) + 0.5} /><text x=${m.l - 6} y=${Y(t)} text-anchor="end" dominant-baseline="middle">${yFormat(t)}</text></g>`)}
        ${refs.filter((r) => r.x >= min && r.x <= max).map((r) => html`<g key=${r.x}><line class="gridline" stroke-dasharray="2 3" x1=${X(r.x)} x2=${X(r.x)} y1=${m.t} y2=${m.t + ph} /><text x=${X(r.x)} y=${m.t - 5} text-anchor=${X(r.x) > m.l + pw - 40 ? 'end' : X(r.x) < m.l + 40 ? 'start' : 'middle'}>${r.label}</text></g>`)}
        ${(!has || X(v) - m.l > 34) && html`<text x=${m.l} y=${height - 5} text-anchor="start">${xFormat(min)}</text>`}
        ${(!has || m.l + pw - X(v) > 34) && html`<text x=${m.l + pw} y=${height - 5} text-anchor="end">${xFormat(max)}</text>`}
        ${S.map((s, i) => html`<path key=${s.name} class="mark" d=${path(ys[i])} fill="none" stroke=${s.color} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />`)}
        ${sv != null && S.map((s) => html`<circle key=${'s' + s.name} cx=${X(sv)} cy=${Y(clamp(s.fn(sv), y0, y1))} r="4" fill="var(--surface)" stroke=${s.color} stroke-width="2" />`)}
        ${has && html`<g>
          <line class="cross" x1=${Math.round(X(v)) + 0.5} x2=${Math.round(X(v)) + 0.5} y1=${m.t} y2=${m.t + ph} />
          <text class="val" x=${X(v)} y=${height - 5} text-anchor=${X(v) > m.l + pw - 24 ? 'end' : X(v) < m.l + 24 ? 'start' : 'middle'}>${xFormat(v)}</text>
          ${S.map((s) => html`<circle key=${s.name} cx=${X(v)} cy=${Y(clamp(s.fn(v), y0, y1))} r="4.5" fill=${s.color} stroke="var(--surface)" stroke-width="2" />`)}
          ${one && hx == null && html`<text class="val" x=${X(v) + (X(v) > m.l + pw * 0.7 ? -9 : 9)} y=${Math.max(m.t + 4, Y(clamp(S[0].fn(v), y0, y1)) - 9)} text-anchor=${X(v) > m.l + pw * 0.7 ? 'end' : 'start'}>${yFormat(S[0].fn(v))}</text>`}
        </g>`}
        ${hx != null && html`<g><line class="cross" stroke-dasharray="3 3" x1=${Math.round(tipX) + 0.5} x2=${Math.round(tipX) + 0.5} y1=${m.t} y2=${m.t + ph} />
          ${S.map((s) => html`<circle key=${s.name} cx=${tipX} cy=${Y(clamp(s.fn(hx), y0, y1))} r="3.5" fill=${s.color} stroke="var(--surface)" stroke-width="2" />`)}</g>`}
        <rect class="hit" x=${m.l} y=${m.t} width=${pw} height=${ph} />
      </svg>`}
      ${hx != null && html`<div class="chart-tip" style=${{ top: '0px', left: tipX > w / 2 ? undefined : tipX + 12 + 'px', right: tipX > w / 2 ? w - tipX + 12 + 'px' : undefined }}>
        <div class="t">${xFormat(hx)}</div>
        ${S.map((s) => html`<div class="r" key=${s.name}><span class="k" style=${{ background: s.color }}></span><b>${yFormat(s.fn(hx))}</b><span>${s.name}</span></div>`)}
      </div>`}
    </div>
  </div>`;
}

/**
 * PolicySlider: a numeric policy on a slider. Shows the value live (onLive) and commits on release with `policy {key, value}`.
 * props: store, k (policy key), value (server value), min, max, step, format, label, hint, ticks, disabled, onLive(v), toServer(v)
 */
export function PolicySlider({ store, k, value, onLive, toServer, ...rest }) {
  return html`<${SliderField} value=${value} onInput=${onLive} onCommit=${(v) => { onLive?.(v); return store.act({ type: 'policy', key: k, value: toServer ? toServer(v) : v }); }} ...${rest} />`;
}

/** SearchBox: a search field that keeps its own text and reports it a moment after typing stops, so a big table is not re-rendered per keystroke. props: onChange(text), placeholder, label, tip (what it matches) */
export function SearchBox({ onChange, placeholder, label, delay = 140, tip }) {
  const [q, setQ] = useState('');
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return undefined; } const id = setTimeout(() => onChange?.(q), delay); return () => clearTimeout(id); }, [q]);
  return html`<input class="input sm search" type="search" placeholder=${placeholder} aria-label=${label || placeholder} title=${tip} value=${q} onInput=${(e) => setQ(e.target.value)} />`;
}

/** Drawer: a wide side sheet over the page (route panel, planner). props: title, sub, onClose, actions, children */
export function Drawer({ title, sub, onClose, actions, children, width }) {
  const box = useRef(null);
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.overlay, .combo-list, .popover')) onClose?.(); };
    document.addEventListener('keydown', key);
    box.current?.focus?.();
    return () => document.removeEventListener('keydown', key);
  }, []);
  return html`<div class="rc-drawer-wrap" onMouseDown=${(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
    <aside class="rc-drawer" role="dialog" aria-label=${typeof title === 'string' ? title : 'Details'} ref=${box} tabindex="-1" style=${width ? { width: `min(${width}px, 100vw)` } : null}>
      <header class="rc-drawer-head"><div class="grow"><h2>${title}</h2>${sub && html`<div class="dim small">${sub}</div>`}</div>${actions}<button type="button" class="btn ghost icon" aria-label="Close" onClick=${onClose}>✕</button></header>
      <div class="rc-drawer-body">${children}</div>
    </aside>
  </div>`;
}

/** what a load factor means against the era's sellable ceiling, in one sentence */
export const lfVerdict = (value, cap) => (value == null || !cap ? null : value >= cap - 0.03 ? 'At the ceiling: demand is being turned away. Add a round trip or raise fares.'
  : value >= cap - 0.1 ? 'Well filled, with a little room left.' : value >= 0.55 ? 'Room to fill: lower fares or fewer flights would lift it.' : 'Seats are flying empty: cut a round trip, use a smaller aircraft or lower fares.');
/** LfBar: load factor as a small bar plus the figure (cheap enough for 400 table rows); the tick is the era's sellable ceiling */
export const LfBar = ({ value, cap }) => (value == null ? '—' : html`<span class="rc-lf" data-tip=${cap ? tx('Load factor', lfVerdict(value, cap), ['Last month', pct(value, 1)], ['Sellable ceiling this era', pct(cap)], ['Gap to the ceiling', `${Math.max(0, (cap - value) * 100).toFixed(1)} pts`]) : undefined}><span class="b"><i style=${{ width: clamp(value * 100, 0, 100) + '%' }}></i>${cap && html`<u style=${{ left: clamp(cap * 100, 0, 100) + '%' }}></u>`}</span><span class="t">${pct(value)}</span></span>`);

// ---------------------------------------------------------------------------------------------------
// market picture (Routes panel, planner, Markets explorer)
// ---------------------------------------------------------------------------------------------------
export const SEG = { biz: 'var(--s1)', leis: 'var(--s2)' };       // traveller segments, same colours on every chart
export const ROI_COLOR = 'var(--s-other)';
/** a route pair in the chosen display codes (a, b are airport ids) */
export const Pair = ({ a, b }) => html`<span class="rc-pair"><span class="code">${apCode(a)}</span><span class="dash">–</span><span class="code">${apCode(b)}</span></span>`;

/**
 * who carries what in a market: `by` rows from GET market / POST plan, plus the Rest of Industry.
 * props: refL / refB = the reference fares; roiFareL = the Rest of Industry's leisure fare when the server sent it (POST plan)
 */
export function Carriers({ me, by = [], roiPax, real, refL, refB, roiFareL, noRoi }) {
  const roiWeekly = real != null ? Math.max(real / (K.weeks * 2 * K.roiPaxPerFlight), K.roiMinFreq) : null;
  const list = (by || []).filter((e) => e.pax > 0 || e.id === me?.id).slice().sort((x, y) => y.pax - x.pax);
  const total = sum(list, (e) => e.pax) + (roiPax || 0);
  const colorOf = (id) => getStore().game?.airlines?.find((a) => a.id === id)?.color;
  const rows = [...list.map((e) => ({ ...e, key: e.id })), ...(noRoi ? [] : [{ key: 'roi', roi: true, name: 'Rest of Industry', pax: roiPax, freq: roiWeekly, fareL: roiFareL ?? refL, fareB: refB }])];
  const mine = (e) => e.id && e.id === me?.id;
  const lowest = (e, seg) => (mine(e) ? `Your lowest ${seg} fare between the two metro areas, through any of their airports or a connection: it can differ from “${seg === 'leisure' ? FARE.yourL : FARE.yourB}” on one route` : `This airline's lowest ${seg} fare between the two metro areas`);
  if (!rows.length) return html`<div class="muted small">Nobody carried passengers here last month. The first airline to fly it shows up here after a month has run.</div>`;
  const th = (label, text, right = true) => html`<th class=${cx(right && 'r', 'has-tip')} data-tip=${text}><span class="th-l">${label}</span></th>`;
  return html`<div>
    <${ShareBar} compact=${true} parts=${rows.map((e) => ({ label: e.name, value: e.pax, color: e.roi ? ROI_COLOR : colorOf(e.id), tip: e.roi ? 'Every airline nobody plays, as one competitor.' : mine(e) ? 'Your passengers between the two metro areas last month, nonstop or by connection.' : 'A rival player airline’s passengers between the two metro areas last month.' }))} />
    <div class="table-wrap mt-2"><table class="dt">
      <thead><tr><th>Carrier</th>${th('Wkly', tx('Weekly round trips', 'Nonstop round trips a week between the two metro areas. A dash: the airline only carries the market over a connection.', 'For the Rest of Industry it is not a timetable but the frequency the market’s real demand justifies.'))}
        ${th('Lowest leisure fare', tx('Lowest leisure fare', 'Each carrier’s lowest one-way leisure fare between the two metro areas: any airport, nonstop or connecting.', refL != null && ['Reference fare, leisure', usd(refL)]))}
        ${th('Business fare', tx('Business fare', 'The business fare that goes with it, as paid on average: some business travellers buy the discount fare.', refB != null && ['Reference fare, business', usd(refB)]))}
        ${th('Pax', tx('Passengers', 'Travellers each carrier flew between the two metro areas last month, both directions, nonstop or connecting.'))}
        ${th('Share', gloss('share', total > 0 && ['Travellers who flew', num(total)]))}</tr></thead>
      <tbody>${rows.map((e) => html`<tr key=${e.key} class=${e.id && e.id === me?.id ? 'active' : ''}>
        <td>${e.roi ? html`<span class="airline-tag" data-tip=${gloss('roi')}><span class="sw" style=${{ background: ROI_COLOR }}></span>Rest of Industry</span>` : html`<${AirlineTag} id=${e.id} />`}${!e.roi && !e.nonstop && html` <span class="muted xs" data-tip=${tx('Via a connection', 'No nonstop: these travellers changed planes at one of the airline’s hubs or focus cities.')}>via a connection</span>`}</td>
        <td class="r">${e.roi ? (e.freq != null ? html`<span data-tip=${tx('Rest of Industry frequency', 'Not a timetable: the frequency the industry would offer for the market’s real demand.', ['Rule', `demand ÷ ${K.roiPaxPerFlight} a flight, at least ${K.roiMinFreq} a week`])}>≈ ${num(e.freq)}</span>` : '—') : e.nonstop ? num(e.freq) : '—'}</td>
        <td class="r">${e.roi ? html`<span title=${`${FARE.tip.roi} (down to ${times(K.roiMatchFloor)} reference)`}>${roiFareL != null ? '' : '≤ '}${usd(e.fareL)}</span>` : html`<span title=${lowest(e, 'leisure')}>${usd(e.fareL)}</span>`}</td>
        <td class="r">${e.roi ? html`<span title=${`${FARE.ref}, business`}>${usd(e.fareB)}</span>` : html`<span title=${lowest(e, 'business')}>${usd(e.fareB)}</span>`}</td>
        <td class="r">${e.pax == null ? '—' : num(e.pax)}</td>
        <td class="r">${e.pax != null && total > 0 ? html`<span data-tip=${tx(`${e.name}: share of the market`, [`${num(e.pax)} of ${num(total)} travellers`, pct(e.pax / total, 1)])}>${pct(e.pax / total)}</span>` : '—'}</td></tr>`)}</tbody>
    </table></div>
    <p class="muted xs mt-2">Fares here are each carrier's lowest one-way fare between the two metro areas, by any airport or connection${noRoi ? '' : `; the Rest of Industry row is the ${FARE.roi.toLowerCase()}`}.</p>
  </div>`;
}

/** demand by segment + Rest-of-Industry strength for a GET market payload */
export function MarketDemand({ m }) {
  const real = m.realB + m.realL;
  return html`<div>
    <div class="chart-head"><span class="chart-title">People who want to travel this month</span><${Info} tip=${gloss('demand', ['This market, this month', num(real)], real > 0 && ['Business share', pct(m.realB / real)])} /><span class="spacer"></span><b class="num">${num(real)}</b></div>
    <${ShareBar} parts=${[{ label: 'Business', value: m.realB, color: SEG.biz, tip: 'Pay about twice the leisure fare, care about frequency, punctuality and service, and mind a connection.' },
      { label: 'Leisure', value: m.realL, color: SEG.leis, tip: 'Price-sensitive: a lower fare wins them, and a connection costs little.' }]} />
    <p class="muted xs mt-2">Real-world demand at reference fares, both directions. Lower fares grow it, higher fares shrink it. <span class="term" tabindex="0" data-tip=${gloss('fareRef', ['This market, leisure', usd(m.refL)], ['This market, business', usd(m.refB)])}>${FARE.ref}</span>, one way: ${usd(m.refL)} leisure, ${usd(m.refB)} business.</p>
    <div class="chart-head mt-3"><span class="chart-title term" tabindex="0" data-tip=${gloss('roi')}>Rest of Industry strength</span><span class="spacer"></span><b class="num">${m.noRoi ? 'none' : num(m.roi, 2)}</b>
      <${Why} title="The Rest of Industry"><div class="rc-note">Every market has a non-player competitor standing in for all the airlines nobody plays. It offers the frequency the real demand justifies, at the reference fare (it matches the cheapest nonstop down to ${times(K.roiMatchFloor)}), with unlimited seats.</div>
        <div class="rc-note">Strength 1 = fully entrenched. It retreats by up to 1/${K.roiErodeMonths} a month as player airlines carry the market's traffic, never below a floor that falls as players become the industry, and it comes back fast if average fares pass about ${times(K.roiReentryFrom)} reference.</div>
        <${Formula}>target r = max(floor, 1 − player pax ÷ (0.8 × real demand), re-entry)${'\n'}re-entry = 0 … ${K.roiReentryMax} as the average fare goes ${K.roiReentryFrom}× … ${(K.roiReentryFrom + K.roiReentrySpan).toFixed(2)}×<//><//></div>
    ${m.noRoi ? html`<p class="muted small">An Essential Air Service community: no industry service. Whoever flies here has the market to themselves.</p>` : html`<${Gauge} value=${m.roi} min=${0} max=${1} format=${(v) => num(v, 1)} color=${ROI_COLOR} label="Rest of Industry strength"
      tip=${gloss('roi', ['Strength in this market', `${num(m.roi, 2)} (1 = fully entrenched, 0 = gone)`], m.roiPax != null && ['It carried last month', num(m.roiPax)])} />`}
  </div>`;
}
/** the whole market picture for a useFetch result of GET market. props: mk ({data, error}), me, stack (one column) */
export function MarketPicture({ mk, me, stack }) {
  const m = mk?.data;
  if (mk?.error) return html`<div class="banner bad"><span class="ico">!</span><div>${mk.error}</div></div>`;
  if (!m) return html`<div class="empty"><${Spinner} /></div>`;
  const carriers = html`<div class="chart-head"><span class="chart-title">Who carried the market last month</span></div>
    <${Carriers} me=${me} by=${m.by} roiPax=${m.roiPax} real=${m.realB + m.realL} refL=${m.refL} refB=${m.refB} noRoi=${m.noRoi} />
    ${m.roiPax == null && html`<p class="muted xs mt-2">Carrier figures appear after the next month has run.</p>`}`;
  return stack ? html`<div><${MarketDemand} m=${m} /><div class="mt-3">${carriers}</div></div>` : html`<div class="grid"><div class="c5"><${MarketDemand} m=${m} /></div><div class="c7">${carriers}</div></div>`;
}
