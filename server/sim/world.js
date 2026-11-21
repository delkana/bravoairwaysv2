// Static world: airports, metros, base demand matrix, era series, reference fares.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { AIRCRAFT, REGIONAL_TYPES } from '../data/aircraft.js';
import * as H from '../data/history.js';
import { annualAt, clamp, distMi, yearOf, monthOf, ymToT, NM_PER_MI } from './util.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const AIRPORTS = JSON.parse(readFileSync(path.join(here, '../data/airports.json'), 'utf8'));

export const HOME_COUNTRIES = ['US', 'CA'];
export const isHome = (ap) => ap.ctry === 'US' || ap.ctry === 'CA';

// Seasonality profiles (index by month 0..11), normalised to mean 1.
const norm = (a) => { const m = a.reduce((x, y) => x + y, 0) / 12; return a.map((v) => v / m); };
export const SEASON = {
  leisBase: norm([0.84, 0.88, 1.03, 1.0, 1.02, 1.13, 1.22, 1.18, 0.94, 0.97, 0.93, 0.92]),
  sun: norm([1.2, 1.25, 1.32, 1.1, 0.9, 0.84, 0.9, 0.85, 0.7, 0.84, 0.98, 1.17]),
  summer: norm([0.62, 0.65, 0.78, 0.9, 1.08, 1.36, 1.52, 1.46, 1.14, 0.94, 0.72, 0.86]),
  ski: norm([1.5, 1.6, 1.5, 0.8, 0.5, 0.72, 0.92, 0.86, 0.6, 0.6, 0.86, 1.6]),
  biz: norm([0.95, 1.0, 1.08, 1.05, 1.05, 1.04, 0.92, 0.87, 1.05, 1.1, 1.03, 0.85]),
};

// Special affinities applied before balancing: [selectorA, selectorB, multiplier]
// selector: metro id, or "r:REGION", or "c:COUNTRY"
const AFFINITY = [
  ['MIA', 'r:SAM', 3.0], ['MIA', 'r:CAM', 2.6], ['MIA', 'r:CARIB', 2.4], ['MIA', 'r:MEX', 1.3],
  ['NYC', 'r:CARIB', 1.7], ['NYC', 'r:EUR', 1.35], ['NYC', 'SJU', 3.2], ['ORL', 'SJU', 2.6], ['MIA', 'SJU', 1.6],
  ['BOS', 'r:EUR', 1.25], ['BOS', 'c:IE', 2.2], ['NYC', 'c:IE', 1.5], ['NYC', 'c:IL', 2.4], ['NYC', 'c:DO', 2.6],
  ['HNL', 'c:JP', 9], ['GUM', 'c:JP', 30], ['GUM', 'c:KR', 12], ['HNL', 'r:OCE', 3], ['HNL', 'c:KR', 4],
  ['OGG', 'c:JP', 1.5], ['KOA', 'c:JP', 2.5],
  ['LAX', 'r:MEX', 2.0], ['LAX', 'r:OCE', 2.2], ['LAX', 'r:ASIA', 1.5], ['SFO', 'r:ASIA', 1.9], ['SEA', 'r:ASIA', 1.5],
  ['LAX', 'r:CAM', 2.0], ['HOU', 'r:MEX', 2.4], ['HOU', 'r:CAM', 2.4], ['DFW', 'r:MEX', 2.0], ['SAT', 'r:MEX', 2.6],
  ['PHX', 'r:MEX', 1.5], ['SAN', 'r:MEX', 1.5], ['CHI', 'r:MEX', 1.6], ['CHI', 'c:PL', 3.5], ['WAS', 'r:MEA', 1.6],
  ['HOU', 'r:MEA', 1.5], ['DTW', 'r:MEA', 1.5], ['NYC', 'r:MEA', 1.6], ['SFO', 'c:IN', 2.2], ['NYC', 'c:IN', 1.8],
  ['YTO', 'c:IN', 2.4], ['YVR', 'c:IN', 2.0], ['YVR', 'c:HK', 3.2], ['YVR', 'c:CN', 2.4], ['YTO', 'c:HK', 2.0],
  ['YVR', 'r:ASIA', 1.5], ['YVR', 'HNL', 2.5], ['YVR', 'OGG', 3.0], ['YYC', 'OGG', 2.0],
  ['YUL', 'c:FR', 4.0], ['YQB', 'c:FR', 3.0], ['YTO', 'c:GB', 1.5], ['YTO', 'c:IT', 2.0], ['YTO', 'c:PT', 3.0],
  ['YHZ', 'c:GB', 1.6], ['YYT', 'c:GB', 2.0], ['YTO', 'r:CARIB', 1.3], ['YUL', 'r:CARIB', 1.4], ['YUL', 'c:CU', 2.0],
  ['LAS', 'LAX', 1.5], ['LAS', 'SFO', 1.3], 
  ['SIT', 'SEA', 14], ['ANC', 'SEA', 14], ['FAI', 'SEA', 10], ['JNU', 'SEA', 22], ['KTN', 'SEA', 16], ['s:AK', 's:AK', 90],
  ['HNL', 'OGG', 4.2], ['HNL', 'KOA', 6], ['HNL', 'LIH', 6.5], ['HNL', 'ITO', 20], ['HNL', 'MKK', 8], ['HNL', 'LNY', 8], ['OGG', 'MKK', 3], ['OGG', 'LNY', 3],
  ['SJU', 'STT', 16], ['SJU', 'STX', 22], ['STT', 'STX', 22], ['SJU', 'VQS', 12], ['SJU', 'CPX', 12], ['BOS', 'ACK', 18], ['BOS', 'MVY', 18], ['NYC', 'ACK', 4], ['NYC', 'MVY', 4], ['MIA', 'EYW', 9],
  ['YVR', 'YYJ', 1.8], ['YVR', 'YQQ', 2], ['YVR', 'YCD', 2], ['YHZ', 'YYT', 18], ['YTO', 'YYT', 2.5], ['YYC', 'YEG', 7.5], ['YTO', 'YOW', 2.2], ['DFW', 'HOU', 3.2], ['SEA', 'PDX', 2.6],
  ['HNL', 'LAX', 2.4], ['HNL', 'SFO', 2.2], ['OGG', 'LAX', 1.3], ['OGG', 'SFO', 1.4], ['OGG', 'SEA', 1.4],
];

// Places no road reaches. Each airport belongs to a "land"; everywhere not listed is the North American mainland.
// Between two different lands nobody drives, so short flights are not suppressed (inter-island Hawaii, bush Alaska, island towns).
const LAND = {
  HNL: 'oahu', OGG: 'maui', JHM: 'maui', HNM: 'maui', KOA: 'bigisland', ITO: 'bigisland', MUE: 'bigisland', LIH: 'kauai', MKK: 'molokai', LNY: 'lanai',
  ANC: 'akroad', FAI: 'akroad', ENA: 'akroad', HOM: 'akroad', VDZ: 'akroad',
  SJU: 'pr', BQN: 'pr', PSE: 'pr', MAZ: 'pr', ACK: 'nantucket', MVY: 'vineyard',
  YYJ: 'vanisl', YQQ: 'vanisl', YCD: 'vanisl', YBL: 'vanisl', YZT: 'vanisl', YYT: 'nfld', YQX: 'nfld', YDF: 'nfld',
};
for (const id of ['JNU', 'KTN', 'SIT', 'ADQ', 'BET', 'OME', 'OTZ', 'BRW', 'AKN', 'DLG', 'DUT', 'SCC', 'HNS', 'SGY', 'CDV', 'YAK', 'ADK', 'WRG', 'PSG', 'GST', 'ANI', 'GAL', 'MCG', 'UNK',
  'VQS', 'CPX', 'STT', 'STX', 'YPW', 'YZP', 'YYR', 'YWK', 'YFB', 'YRT', 'YCB', 'YVQ', 'YUX', 'YZS', 'YRB', 'YBK', 'YHK', 'YGT', 'YIO', 'YTE', 'YXP']) LAND[id] = id;

function build() {
  const airports = AIRPORTS.map((a, idx) => ({ ...a, idx }));
  const apById = new Map(airports.map((a) => [a.id, a]));
  const n = airports.length;

  // --- metros ---
  const metros = [];
  const metroById = new Map();
  for (const a of airports) {
    let m = metroById.get(a.metro);
    if (!m) {
      m = { id: a.metro, idx: metros.length, airports: [], od: 0, g81: a.g81, leis: 0, biz: 0, season: a.season,
        ctry: a.ctry, region: a.region, sub: a.sub, land: LAND[a.id] || (a.ctry === 'US' || a.ctry === 'CA' ? 'mainland' : a.ctry), lat: 0, lon: 0, eas: false, name: a.city, maxOd: 0 };
      metros.push(m); metroById.set(m.id, m);
    }
    m.airports.push(a.idx); m.od += a.od; m.leis += a.leis * a.od; m.biz += a.biz * a.od;
    m.lat += a.lat * a.od; m.lon += a.lon * a.od;
    if (a.od > m.maxOd) { m.maxOd = a.od; m.name = a.city; m.season = a.season; m.sub = a.sub; m.land = LAND[a.id] || (a.ctry === 'US' || a.ctry === 'CA' ? 'mainland' : a.ctry); }
    a.metroIdx = m.idx;
  }
  for (const m of metros) {
    m.leis /= m.od; m.biz /= m.od; m.lat /= m.od; m.lon /= m.od;
    m.eas = m.airports.every((i) => airports[i].eas);
    m.home = m.ctry === 'US' || m.ctry === 'CA';
  }
  // access weights within metro
  for (const a of airports) {
    const m = metros[a.metroIdx];
    const rel = a.od / m.maxOd;
    a.accL = m.airports.length > 1 ? Math.pow(rel, 0.22) : 1;
    a.accB = m.airports.length > 1 ? Math.pow(rel, 0.14) * a.bizAcc : 1;
  }

  // --- airport distance matrix (statute miles) ---
  const dist = new Float32Array(n * n);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const d = distMi(airports[i].lat, airports[i].lon, airports[j].lat, airports[j].lon);
    dist[i * n + j] = d; dist[j * n + i] = d;
  }

  // --- gravity base matrix between metros (annual 2019 one-way passengers both directions, in pax) ---
  const M = metros.length;
  const mdist = new Float32Array(M * M);
  const base = new Float32Array(M * M);
  const sel = (m, s) => s.startsWith('r:') ? m.region === s.slice(2) : s.startsWith('c:') ? m.ctry === s.slice(2) : s.startsWith('s:') ? m.sub === s.slice(2) && m.home : m.id === s;
  const affinity = (a, b) => {
    let k = 1;
    for (const [s1, s2, mult] of AFFINITY) if ((sel(a, s1) && sel(b, s2)) || (sel(b, s1) && sel(a, s2))) k *= mult;
    return k;
  };
  for (let i = 0; i < M; i++) for (let j = i + 1; j < M; j++) {
    const a = metros[i], b = metros[j];
    const d = distMi(a.lat, a.lon, b.lat, b.lon);
    mdist[i * M + j] = d; mdist[j * M + i] = d;
    if (!a.home && !b.home) continue;
    let k = 1;
    if (a.home && b.home && a.ctry !== b.ctry) k *= 0.3; // border effect
    if (a.ctry === 'CA' && b.ctry === 'CA') k *= 1.5;
    if (a.ctry === 'CA' && !b.home || b.ctry === 'CA' && !a.home) {
      const f = a.home ? b : a;
      k *= f.region === 'EUR' ? 1.5 : (f.region === 'CARIB' || f.region === 'MEX') ? 1.7 : 1.1;
    }
    const water = a.home && b.home && a.land !== b.land;            // no road between them: islands, bush Alaska
    if (!(water && a.sub === b.sub)) k *= 1 - 0.6 * a.leis * b.leis; // two leisure destinations rarely pair (island-hopping within one state is the exception)
    k *= affinity(a, b);
    const short = water ? 1 : Math.pow(clamp((d - 70) / 330, 0, 1), 1.15); // driving suppresses short haul, where there is a road
    // small towns: most of their traffic goes to nearby big cities, which the decay handles
    base[i * M + j] = a.od * b.od * short * Math.pow(d + 250, -0.72) * k;
  }
  // symmetric balancing so each metro's total matches its O&D size
  for (let it = 0; it < 40; it++) {
    const r = new Float64Array(M);
    for (let i = 0; i < M; i++) {
      let s = 0;
      for (let j = 0; j < M; j++) s += i < j ? base[i * M + j] : base[j * M + i];
      r[i] = s > 0 ? Math.sqrt((metros[i].od) / s) : 1;
    }
    for (let i = 0; i < M; i++) for (let j = i + 1; j < M; j++) base[i * M + j] *= r[i] * r[j];
  }
  for (let i = 0; i < M; i++) for (let j = i + 1; j < M; j++) { base[i * M + j] *= 1e6; base[j * M + i] = base[i * M + j]; }

  const acById = new Map(AIRCRAFT.map((a) => [a.id, a]));
  const regById = new Map(REGIONAL_TYPES.map((a) => [a.id, a]));
  return { airports, apById, n, metros, metroById, M, dist, mdist, base, aircraft: AIRCRAFT, acById, regional: REGIONAL_TYPES, regById };
}

export const W = build();
/** changes whenever the airport list changes; saved games use it to drop caches keyed by airport/metro position */
export const WORLD_SIG = `${W.n}:${W.M}:${W.airports.map((a) => a.id).join('').length}:${W.airports.reduce((h, a) => (h * 31 + a.id.charCodeAt(0) * 7 + a.id.charCodeAt(2)) % 1000003, 7)}`;
export const HIST = H;

export const ap = (id) => W.apById.get(id);
export const ac = (id) => W.acById.get(id);
export const distance = (aId, bId) => W.dist[ap(aId).idx * W.n + ap(bId).idx];
export const distIdx = (i, j) => W.dist[i * W.n + j];

// ---- era series ----
export const cpi = (t) => annualAt(H.CPI, t);
export const baseRate = (t) => annualAt(H.BASE_RATE, t) / 100;
export const wageIdx = (t) => annualAt(H.WAGE, t);
export const yieldIdx = (t) => annualAt(H.YIELD, t);
export const commission = (t) => annualAt(H.COMMISSION, t);
const spikeMap = new Map((H.FUEL_MONTHLY_SPIKES || []).map((s) => [ymToT(s.ym), s.mult]));
/** historical jet fuel $/gal (nominal) before game-specific noise */
export const fuelBase = (t) => annualAt(H.FUEL, t) * (spikeMap.get(t) ?? 1);
export const KG_PER_GAL = 3.04;
/** revenue-management sophistication: the highest monthly load factor an airline can sustain */
export const maxLF = (t) => clamp(0.74 + (yearOf(t) - 1981) * 0.0048, 0.74, 0.92);
export function pilotShortage(t) {
  const y = yearOf(t); let s = 0;
  for (const p of H.PILOT_SHORTAGE || []) if (y >= p.from && y <= p.to) s = Math.max(s, p.severity);
  return s;
}

/** metro growth index relative to 2019 (g81 at 1981, 1 at 2019, trend after) */
export function metroGrowth(m, t) {
  const series = H.TRAFFIC[m.region] || H.TRAFFIC.US;
  const idx = annualAt(series, t), idx81 = series[1981];
  const w = clamp(Math.log(idx) / Math.log(idx81), -0.25, 1.05);
  return idx * Math.pow(m.g81 / idx81, w);
}

/** business share of a metro pair */
export function bizShare(mi, mj, d) {
  const a = W.metros[mi], b = W.metros[mj];
  return clamp(0.15 + 0.5 * (a.biz + b.biz) / 2 - 0.35 * Math.max(a.leis, b.leis) + (d < 600 ? 0.08 : 0) + (d > 3000 ? -0.03 : 0), 0.05, 0.7);
}

/** seasonal multipliers for a market: [biz, leis] */
export function seasonMult(mi, mj, month) {
  const a = W.metros[mi], b = W.metros[mj];
  const dest = a.leis >= b.leis ? a : b; // the leisure destination end
  const prof = dest.season === 'sun' ? SEASON.sun : dest.season === 'summer' ? SEASON.summer : dest.season === 'ski' ? SEASON.ski : SEASON.leisBase;
  const k = dest.season === 'flat' || dest.season === 'biz' ? 0 : clamp(dest.leis * 1.1, 0, 1);
  const leis = SEASON.leisBase[month] * (1 - k) + prof[month] * k;
  return [SEASON.biz[month], leis];
}

/** annual base demand (2019 pax) scaled to month t, before events/world-size scaling: [biz, leis] monthly */
export function marketDemand(mi, mj, t) {
  const b = W.base[mi * W.M + mj];
  if (!b) return [0, 0];
  const g = Math.sqrt(metroGrowth(W.metros[mi], t) * metroGrowth(W.metros[mj], t));
  const d = W.mdist[mi * W.M + mj];
  const bs = bizShare(mi, mj, d);
  const [sb, sl] = seasonMult(mi, mj, monthOf(t));
  const monthly = (b * g) / 12;
  return [monthly * bs * sb, monthly * (1 - bs) * sl];
}

/** average one-way reference fare in nominal dollars for a market distance at time t */
export function refFare(d, t, canadaDomestic = false) {
  const real = 70 + 0.12 * Math.pow(Math.max(d, 60), 0.96);
  return real * yieldIdx(t) * cpi(t) * (canadaDomestic ? 1.2 : 1);
}
export const REF_LEIS = 0.8, REF_BIZ = 1.6;

/** block hours for one leg */
export const blockHours = (dMi, speedKt) => (dMi * NM_PER_MI) / speedKt + 0.45;

/** best regional type for a seat class in a year */
export function regionalType(cls, t, rwy = 2) {
  const y = yearOf(t);
  let best = null;
  for (const r of W.regional) {
    if (r.cls !== cls || y < r.from || y > r.to) continue;
    if (r.rwy > rwy) continue;
    if (!best || r.from > best.from || (r.from === best.from && r.jet && !best.jet)) best = r;
  }
  return best;
}
export const REGIONAL_CLASSES = [19, 34, 50, 76];
