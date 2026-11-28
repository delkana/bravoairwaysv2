// Builds server/data/airways.json.gz from the FAA's 28-day NASR subscription (public domain): the real US airway network
// (J, Q, Victor and T routes, the Atlantic, Pacific, Bahama and Puerto Rico routes, Alaska's coloured airways), the published
// departure procedures (SIDs) and arrival routes (STARs) of the game's US airports, and the FAA's preferred routes between them.
// The flight tracker draws flights along these (display only: block times stay on the great circle).
//   download the AWY, FIX, NAV, DP, STAR and PFR CSV zips of an edition from
//   https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/ into tools/vendor-data/faa/zips,
//   unzip them into tools/vendor-data/faa/csv, then
//   node tools/build_airways.mjs [csv folder]
import fs from 'node:fs';
import zlib from 'node:zlib';
import { W } from '../server/sim/world.js';

const DIR = process.argv[2] || 'tools/vendor-data/faa/csv';
const RAD = Math.PI / 180, R_NM = 3440.065;
const gcNm = (a, b) => {
  const p1 = a.lat * RAD, p2 = b.lat * RAD, dp = p2 - p1, dl = (b.lon - a.lon) * RAD;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R_NM * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** a small CSV reader: quoted fields, commas inside quotes → array of objects keyed by the header */
function table(name) {
  const s = fs.readFileSync(`${DIR}/${name}.csv`, 'utf8');
  const out = []; let row = [], cur = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cur); out.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); out.push(row); }
  const head = out.shift().map((h) => h.trim());
  return out.filter((r) => r.length >= head.length - 1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

// ---------------------------------------------------------------------------------------------------------------------------
// every ident the FAA knows, with its candidate positions (idents repeat: a beacon and a fix, two beacons in different states)
// k: V = VOR family (VOR, VOR/DME, VORTAC, TACAN, DME), N = NDB, F = fix / waypoint, A = airport
const cand = new Map();
const addC = (id, lat, lon, k) => { if (!id || !Number.isFinite(lat) || !Number.isFinite(lon)) return; let l = cand.get(id); if (!l) cand.set(id, (l = [])); if (!l.some((c) => c.k === k && Math.abs(c.lat - lat) < 1e-3 && Math.abs(c.lon - lon) < 1e-3)) l.push({ id, lat, lon, k }); };
const NAV_K = { VOR: 'V', 'VOR/DME': 'V', VORTAC: 'V', TACAN: 'V', DME: 'V', NDB: 'N', 'NDB/DME': 'N' };
for (const r of table('NAV_BASE')) { const k = NAV_K[r.NAV_TYPE]; if (k && !/DECOMMISSIONED/.test(r.NAV_STATUS)) addC(r.NAV_ID, Number(r.LAT_DECIMAL), Number(r.LONG_DECIMAL), k); }
for (const r of table('FIX_BASE')) addC(r.FIX_ID, Number(r.LAT_DECIMAL), Number(r.LONG_DECIMAL), 'F');
// the game's US airports (the FAA's location identifiers are the IATA codes for all of them that matter here)
const GAME = new Map(W.airports.filter((a) => a.ctry === 'US').map((a) => [a.id, a]));
for (const a of GAME.values()) addC(a.id, a.lat, a.lon, 'A');

/**
 * positions for a sequence of idents: of each ident's candidates, the ones that make the shortest path (Viterbi), optionally
 * anchored at a start and an end position. Idents nobody knows are dropped. → [{ id, lat, lon, k }]
 */
function resolve(seq, a0, a1) {
  const C = [];
  for (const s of seq) {
    let c = cand.get(s.id); if (!c) continue;
    if (s.k) { const f = c.filter((x) => s.k.includes(x.k)); if (f.length) c = f; }
    if (!s.k || !s.k.includes('A')) { const f = c.filter((x) => x.k !== 'A'); if (f.length) c = f; }
    C.push(c);
  }
  if (!C.length) return [];
  let cost = C[0].map((c) => (a0 ? gcNm(a0, c) : 0)), back = [];
  for (let i = 1; i < C.length; i++) {
    const nc = [], nb = [];
    for (const c of C[i]) { let best = Infinity, bj = 0; C[i - 1].forEach((p, j) => { const v = cost[j] + gcNm(p, c); if (v < best) { best = v; bj = j; } }); nc.push(best); nb.push(bj); }
    cost = nc; back.push(nb);
  }
  if (a1) cost = cost.map((v, j) => v + gcNm(C[C.length - 1][j], a1));
  let j = cost.indexOf(Math.min(...cost)); const out = [C[C.length - 1][j]];
  for (let i = C.length - 2; i >= 0; i--) { j = back[i][j]; out.unshift(C[i][j]); }
  return out.filter((p, i) => i === 0 || p !== out[i - 1]);
}

// the point table every route below indexes into
const P = [], PI = new Map();
const KCODE = { V: 1, N: 2, F: 0, A: 3 };
function pidx(c) {
  const key = `${c.id}|${c.lat.toFixed(3)}|${c.lon.toFixed(3)}`;
  let i = PI.get(key);
  if (i === undefined) { i = P.length; PI.set(key, i); P.push([c.id, Math.round(c.lat * 1e4) / 1e4, Math.round(c.lon * 1e4) / 1e4, KCODE[c.k]]); }
  return i;
}
/** longest single leg of a resolved sequence (nm): a guard against an ident resolved to the wrong side of the continent */
const maxLeg = (pts) => { let m = 0; for (let i = 1; i < pts.length; i++) m = Math.max(m, gcNm(pts[i - 1], pts[i])); return m; };

// ---------------------------------------------------------------------------------------------------------------------------
// airways. cls: H = high (J), Q = high RNAV, L = low (Victor, Alaska's coloured airways), T = low RNAV, O = oceanic (Atlantic and
// Pacific routes, flown by jets), B = both (Bahama and Puerto Rico routes, flown by everything)
function awyClass(r) {
  const d = r.AWY_DESIGNATION, id = r.AWY_ID;
  if (d === 'SP') return null; // space-launch corridors
  // RNAV routes by name, whatever they are filed under (some Gulf Q and Y routes are Atlantic routes; the Atlantic L and M
  // routes are RNAV too)
  if (/^[QY]\d/.test(id) || (d === 'AT' && /^[LM]\d/.test(id))) return 'Q';
  if (/^T\d/.test(id)) return 'T';
  if (d === 'J') return 'H';
  if (d === 'RN') return id[0] === 'Q' ? 'Q' : id[0] === 'T' ? 'T' : null;
  if (d === 'V' || d === 'G' || d === 'R' || d === 'A' || d === 'B') return r.AWY_LOCATION === 'A' && d !== 'V' ? 'L' : d === 'V' ? 'L' : null;
  if (d === 'AT' || d === 'PA') return 'O';
  if (d === 'BF' || d === 'PR') return 'B';
  return null; // SP: space-launch corridors
}
const AWY = [], awyByName = new Map();
let awyDropped = 0;
for (const r of table('AWY_BASE')) {
  const cls = awyClass(r); if (!cls) continue;
  const ids = r.AIRWAY_STRING.split(/\s+/).filter(Boolean);
  if (ids.length < 2) continue;
  const pts = resolve(ids.map((id) => ({ id, k: 'VNF' })));
  // a long gap inside an airway (an unknown ident, a border) splits it
  const parts = [[]];
  for (const p of pts) { const cur = parts[parts.length - 1]; if (cur.length && gcNm(cur[cur.length - 1], p) > (cls === 'O' ? 900 : 400)) { parts.push([p]); awyDropped++; } else cur.push(p); }
  for (const part of parts) {
    if (part.length < 2) continue;
    const a = { name: r.AWY_ID, cls, idents: part.map((p) => p.id), idx: part.map(pidx) };
    AWY.push(a);
    if (!awyByName.has(r.AWY_ID)) awyByName.set(r.AWY_ID, []);
    awyByName.get(r.AWY_ID).push(a);
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// departure procedures (SIDs) and arrival routes (STARs) of the game's airports
const dpBase = new Map(); for (const r of table('DP_BASE')) if (r.GRAPHICAL_DP_TYPE === 'SID') dpBase.set(r.DP_COMPUTER_CODE, r);
const starBase = new Map(); for (const r of table('STAR_BASE')) starBase.set(r.STAR_COMPUTER_CODE, r);
/** group procedure rows: code → { bodies: Map(name → [idents]), trans: Map(transition code → [idents]) } */
function groupRte(rows, codeCol) {
  const out = new Map();
  for (const r of rows) {
    const code = r[codeCol]; let g = out.get(code); if (!g) out.set(code, (g = { bodies: new Map(), trans: new Map() }));
    const m = r.ROUTE_PORTION_TYPE === 'BODY' ? g.bodies : g.trans, key = r.ROUTE_PORTION_TYPE === 'BODY' ? r.ROUTE_NAME : r.TRANSITION_COMPUTER_CODE;
    if (!key) continue;
    if (!m.has(key)) m.set(key, []);
    m.get(key).push({ seq: Number(r.POINT_SEQ), id: r.POINT });
  }
  for (const g of out.values()) for (const m of [g.bodies, g.trans]) for (const [k, l] of m) m.set(k, l.sort((a, b) => a.seq - b.seq).map((x) => x.id).filter(Boolean));
  return out;
}
const dpRte = groupRte(table('DP_RTE'), 'DP_COMPUTER_CODE');
const starRte = groupRte(table('STAR_RTE'), 'STAR_COMPUTER_CODE');
/** which bodies serve which airport: code → airport → [body names] */
function bodyAirports(rows, codeCol) {
  const out = new Map();
  for (const r of rows) { let m = out.get(r[codeCol]); if (!m) out.set(r[codeCol], (m = new Map())); if (!m.has(r.ARPT_ID)) m.set(r.ARPT_ID, []); const l = m.get(r.ARPT_ID); if (!l.includes(r.BODY_NAME)) l.push(r.BODY_NAME); }
  return out;
}
const dpApt = bodyAirports(table('DP_APT'), 'DP_COMPUTER_CODE');
const starApt = bodyAirports(table('STAR_APT'), 'STAR_COMPUTER_CODE');
/** the procedure's name as filed ("DEEZZ6") from its computer code ("DEEZZ6.DEEZZ" for a SID, "AALAN.BLAID2" for a STAR) */
const procName = (code, sid) => (sid ? code.split('.')[0] : code.split('.')[1] || code);
const join = (a, b) => (a.length && b.length && a[a.length - 1] === b[0] ? a.concat(b.slice(1)) : a.concat(b));

const SID = {}, STAR = {};
// one path per transition: from the airport out through the body to the transition's last fix (SIDs), from the transition's
// first fix through the body to the airport (STARs). For airports with several bodies (runway configurations), the first listed.
function procPaths(apt, sid) {
  const out = [], base = sid ? dpBase : starBase, rte = sid ? dpRte : starRte, aptMap = sid ? dpApt : starApt;
  for (const [code, b] of base) {
    const bodyNames = aptMap.get(code)?.get(apt.id); if (!bodyNames) continue;
    const g = rte.get(code); if (!g) continue;
    const body = g.bodies.get(bodyNames[0]); if (!body?.length) continue;
    const name = procName(code, sid), rnav = b.RNAV_FLAG === 'Y' ? 1 : 0;
    const trans = [...g.trans.entries()];
    const variants = trans.length ? trans.map(([tc, ids]) => [tc, sid ? join(body, ids) : join(ids, body)]) : [[sid ? `${name}.${body[body.length - 1]}` : `${body[0]}.${name}`, body]];
    for (const [tc, ids] of variants) {
      const pts = sid ? resolve(ids.map((id) => ({ id })), apt) : resolve(ids.map((id) => ({ id })), null, apt);
      if (pts.length < 1 || maxLeg([apt, ...pts]) > 260 || gcNm(apt, sid ? pts[pts.length - 1] : pts[0]) > 320) continue;
      const tName = sid ? tc.split('.')[1] : tc.split('.')[0];
      out.push([name, tName, rnav, pts.map(pidx)]);
    }
  }
  return out;
}
let nSid = 0, nStar = 0;
for (const a of GAME.values()) {
  const s = procPaths(a, true), t = procPaths(a, false);
  if (s.length) { SID[a.id] = s; nSid += s.length; }
  if (t.length) { STAR[a.id] = t; nStar += t.length; }
}

// ---------------------------------------------------------------------------------------------------------------------------
// preferred routes between the game's airports, expanded to fixes: airways walked fix by fix, SIDs and STARs through their bodies
const PFR_KEEP = new Set(['H', 'SHD', 'L', 'SLD', 'TEC']);
const segs = new Map();
for (const r of table('PFR_SEG')) {
  if (!PFR_KEEP.has(r.PFR_TYPE_CODE) || !GAME.has(r.ORIGIN_ID) || !GAME.has(r.DSTN_ID)) continue;
  const key = `${r.ORIGIN_ID}>${r.DSTN_ID}>${r.PFR_TYPE_CODE}>${r.ROUTE_NO}`;
  if (!segs.has(key)) segs.set(key, []);
  segs.get(key).push({ seq: Number(r.SEGMENT_SEQ), v: r.SEG_VALUE, t: r.SEG_TYPE, nav: r.NAV_TYPE });
}
const pfrRaw = new Map();
for (const r of table('PFR_BASE')) {
  const key = `${r.ORIGIN_ID}>${r.DSTN_ID}>${r.PFR_TYPE_CODE}>${r.ROUTE_NO}`;
  if (segs.has(key)) pfrRaw.set(key, { aircraft: r.AIRCRAFT, alt: r.ALT_DESCRIP, area: r.SPECIAL_AREA_DESCRIP });
}
/** the fixes of an airway between two of its idents (both ends included), or null */
function awyBetween(name, a, b) {
  for (const w of awyByName.get(name) || []) {
    const i = w.idents.indexOf(a), j = w.idents.indexOf(b);
    if (i >= 0 && j >= 0) return i <= j ? w.idents.slice(i, j + 1) : w.idents.slice(j, i + 1).reverse();
  }
  return null;
}
/** the idents of a SID from an airport out to a transition fix (or its body), or a STAR from a transition fix in */
function procIdents(name, apt, fix, sid) {
  const base = sid ? dpBase : starBase, rte = sid ? dpRte : starRte, aptMap = sid ? dpApt : starApt;
  for (const code of base.keys()) {
    if (procName(code, sid) !== name) continue;
    const bodyNames = aptMap.get(code)?.get(apt); const g = rte.get(code); if (!bodyNames || !g) continue;
    const body = g.bodies.get(bodyNames[0]) || []; if (!body.length) continue;
    for (const [tc, ids] of g.trans) if ((sid ? tc.split('.')[1] : tc.split('.')[0]) === fix) return { ids: sid ? join(body, ids) : join(ids, body), rnav: base.get(code).RNAV_FLAG === 'Y' };
    return { ids: body, rnav: base.get(code).RNAV_FLAG === 'Y' };
  }
  return null;
}
const PFR = {};
let nPfr = 0, pfrBad = 0;
const pfrSorted = [...segs.keys()].sort((x, y) => { const a = x.split('>'), b = y.split('>'); return a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]) || a[2].localeCompare(b[2]) || Number(a[3]) - Number(b[3]); });
for (const key of pfrSorted) {
  const [o, d, type] = key.split('>');
  const pair = `${o}>${d}`;
  if (PFR[pair]?.some((r) => r[0] === type)) continue; // the first route of each type
  const list = segs.get(key).sort((x, y) => x.seq - y.seq);
  // the filed string and the fixes it expands to
  const ids = []; let rnav = false; const filed = [];
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (s.t === 'NAVAID' || s.t === 'FIX') { if (ids[ids.length - 1]?.id !== s.v) ids.push({ id: s.v, k: s.t === 'NAVAID' ? (NAV_K[s.nav] || 'VN') : 'F' }); filed.push(s.v); }
    else if (s.t === 'AIRWAY') {
      if (/^[QT]/.test(s.v)) rnav = true;
      const a = ids[ids.length - 1]?.id, b = list[i + 1]?.v, w = a && b ? awyBetween(s.v, a, b) : null;
      if (w) for (const id of w.slice(1, -1)) ids.push({ id, k: 'VNF' });
      filed.push(s.v);
    } else if (s.t === 'DP') {
      const p = procIdents(s.v, o, list[i + 1]?.v, true); if (p) { rnav ||= p.rnav; for (const id of p.ids) if (id !== list[i + 1]?.v) ids.push({ id }); }
      filed.push(s.v);
    } else if (s.t === 'STAR') {
      const p = procIdents(s.v, d, ids[ids.length - 1]?.id, false); if (p) { rnav ||= p.rnav; for (const id of p.ids) if (id !== ids[ids.length - 1]?.id) ids.push({ id }); }
      filed.push(s.v);
    }
  }
  const A = GAME.get(o), B = GAME.get(d);
  const pts = resolve(ids.filter((x) => x.id !== o && x.id !== d), A, B);
  const full = [A, ...pts, B];
  let len = 0; for (let i = 1; i < full.length; i++) len += gcNm(full[i - 1], full[i]);
  const gc = gcNm(A, B);
  if (!pts.length || len > Math.max(gc * 1.6, gc + 60) || maxLeg(full) > Math.max(450, gc * 0.7)) { pfrBad++; continue; }
  if (!PFR[pair]) PFR[pair] = [];
  PFR[pair].push([type, rnav ? 1 : 0, filed.join(' '), pts.map(pidx)]);
  nPfr++;
}

// ---------------------------------------------------------------------------------------------------------------------------
const meta = {
  source: `FAA NASR 28-day subscription, ${table('AWY_BASE')[0]?.EFF_DATE || '?'} edition (public domain), https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/`,
  built: new Date().toISOString().slice(0, 10),
  fields: {
    p: '[ident, lat, lon, kind: 0 fix, 1 VOR family, 2 NDB, 3 airport]',
    a: '[name, class: H high, Q high RNAV, L low, T low RNAV, O oceanic, B both, [point index…]]',
    sid: 'airport → [[procedure, transition, rnav, [point index… outward]]]',
    star: 'airport → [[procedure, transition, rnav, [point index… inward]]]',
    pfr: '"FROM>TO" → [[type: H, SHD, L, SLD, TEC, rnav, filed route, [point index…]]]',
  },
};
const out = { meta, p: P, a: AWY.map((w) => [w.name, w.cls, w.idx]), sid: SID, star: STAR, pfr: PFR };
const json = JSON.stringify(out);
fs.writeFileSync('server/data/airways.json.gz', zlib.gzipSync(json, { level: 9 }));
console.log(`airways.json.gz: ${P.length} points, ${AWY.length} airways (${awyDropped} gaps split), ${nSid} SID and ${nStar} STAR transitions at ${Object.keys(SID).length}/${Object.keys(STAR).length} airports, ${nPfr} preferred routes (${pfrBad} dropped) — ${(json.length / 1024).toFixed(0)} KB raw, ${(fs.statSync('server/data/airways.json.gz').size / 1024).toFixed(0)} KB gzipped`);
