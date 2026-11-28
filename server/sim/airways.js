// Airways for the flight tracker. Display only: block times in the simulation stay on the great circle.
//
// Flights to or from a US airport fly the real US airway system, from the FAA's public-domain navigation data
// (server/data/airways.json.gz, built by tools/build_airways.mjs; today's routes, not period ones):
//   - the FAA's preferred route between the two airports when it publishes one;
//   - otherwise out on a published departure procedure (SID), along J and Q routes (jets) or Victor and T routes (turboprops),
//     and in on a published arrival route (STAR): the shortest such path;
//   - RNAV procedures and Q and T routes only from 2005, the 1980s and 1990s fly the conventional ones (and the busy hubs'
//     departure gates and arrival corner posts where a hub has no conventional procedure).
// Where the FAA data stops (Canada, Mexico, the oceans) flights go off the network: beacon to beacon (VOR, VOR-DME and VORTAC
// stations from OurAirports' public-domain list, server/data/navaids.json), with legs that get longer through the decades,
// and over the oceans the great circle from the last coastal beacon. Across the North Atlantic flights use one fixed set of
// tracks, a typical day's: eastbound tracks further south at night, westbound further north by day.
// Canada-only and other flights with no US end use the beacon routing throughout.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { ap } from './world.js';
import { apAt, eraKey } from './eras.js';

const RAD = Math.PI / 180, R_NM = 3440.065;
const unit = (lat, lon) => { const p = lat * RAD, l = lon * RAD, c = Math.cos(p); return [c * Math.cos(l), c * Math.sin(l), Math.sin(p)]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nm = (a, b) => R_NM * Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const toLatLon = (v) => [Math.asin(Math.max(-1, Math.min(1, v[2]))) / RAD, Math.atan2(v[1], v[0]) / RAD];
/** the point d nm from a along initial bearing brg (degrees) */
function destPoint(lat, lon, brg, d) {
  const dr = d / R_NM, p1 = lat * RAD, l1 = lon * RAD, b = brg * RAD;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(dr) + Math.cos(p1) * Math.sin(dr) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(dr) * Math.cos(p1), Math.cos(dr) - Math.sin(p1) * Math.sin(p2));
  return [p2 / RAD, ((l2 / RAD + 540) % 360) - 180];
}
function bearing(lat1, lon1, lat2, lon2) {
  const p1 = lat1 * RAD, p2 = lat2 * RAD, dl = (lon2 - lon1) * RAD;
  return ((Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / RAD) + 360) % 360;
}
/** a point on the great circle a→b at share s */
function slerp(a, b, s) {
  const om = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))), so = Math.sin(om);
  if (so < 1e-9) return a.slice();
  const k0 = Math.sin((1 - s) * om) / so, k1 = Math.sin(s * om) / so;
  return [a[0] * k0 + b[0] * k1, a[1] * k0 + b[1] * k1, a[2] * k0 + b[2] * k1];
}
const P = (lat, lon, id, kind, via) => { const p = [Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4, id, kind]; if (via) p.push(via); return p; };

// =====================================================================================================================
// off the FAA network: beacon to beacon
// =====================================================================================================================
const raw = JSON.parse(fs.readFileSync(new URL('../data/navaids.json', import.meta.url), 'utf8')).v;
const NAV = raw.map(([id, name, lat, lon, use]) => ({ id, name, lat, lon, use, u: unit(lat, lon) }));

/** how far apart the beacons of a route may be, by era and kind of aircraft (nm) */
function legLimit(year, jet) {
  if (!jet) return year < 2000 ? 130 : year < 2015 ? 170 : 220;
  return year < 1995 ? 230 : year < 2010 ? 230 + ((year - 1995) / 15) * 200 : Math.min(700, 430 + ((year - 2010) / 15) * 270);
}
const HOP = 6; // nm added per beacon: a route does not wander through every beacon near the line

/** shortest beacon chain between two points (unit vectors) over the given beacons; null when the gap is too wide */
function chain(su, eu, nodes, maxLeg, firstLeg) {
  const n = nodes.length, S = n, E = n + 1, pos = (i) => (i === S ? su : i === E ? eu : nodes[i].u);
  const dist = new Float64Array(n + 2).fill(Infinity), prev = new Int32Array(n + 2).fill(-1), done = new Uint8Array(n + 2);
  dist[S] = 0;
  for (;;) {
    let u = -1, best = Infinity;
    for (let i = 0; i < n + 2; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
    if (u < 0 || u === E) break;
    done[u] = 1;
    const pu = pos(u);
    for (let v = 0; v < n + 2; v++) {
      if (done[v] || v === S) continue;
      const d = nm(pu, pos(v)), lim = u === S || v === E ? firstLeg : maxLeg;
      if (d > lim) continue;
      const c = dist[u] + d + (v === E ? 0 : HOP);
      if (c < dist[v]) { dist[v] = c; prev[v] = u; }
    }
  }
  if (!Number.isFinite(dist[E])) return null;
  const out = []; for (let v = prev[E]; v !== S && v >= 0; v = prev[v]) out.unshift(nodes[v]);
  return out;
}
/** beacons in a corridor around the great circle a→b (cross-track and along-track limits) */
function corridor(au, bu, gc, jet, width) {
  const pole = norm(cross(au, bu));
  return NAV.filter((v) => {
    if (jet ? v.use === 2 : v.use === 1) return false;
    const xt = Math.abs(Math.asin(Math.max(-1, Math.min(1, dot(v.u, pole))))) * R_NM;
    if (xt > width) return false;
    return nm(au, v.u) < gc + 60 && nm(bu, v.u) < gc + 60;
  });
}
/** is there a beacon within d nm of this point (any kind)? */
const covered = (u, d) => NAV.some((v) => nm(u, v.u) <= d);

/** the points between a and b (unit vectors) off the FAA network, endpoints excluded */
function offNet(au, bu, year, jet) {
  const gc = nm(au, bu), maxLeg = legLimit(year, jet), mid = [];
  if (gc <= 90) return mid;
  const first = Math.min(maxLeg, jet ? 140 : 90);
  const domestic = (su, eu, d) => chain(su, eu, corridor(su, eu, d, jet, Math.max(70, Math.min(200, d * 0.22))), maxLeg, first);
  const steps = Math.max(2, Math.ceil(gc / 25)), samples = []; for (let i = 0; i <= steps; i++) samples.push(slerp(au, bu, i / steps));
  const reach = Math.min(160, maxLeg * 0.7);
  let k0 = 0; while (k0 < steps && covered(samples[k0 + 1], reach)) k0++;
  let k1 = steps; while (k1 > 0 && covered(samples[k1 - 1], reach)) k1--;
  // beacons all the way (k0 reaches k1): a chain, with longer legs allowed if the usual ones leave a gap
  const direct = domestic(au, bu, gc) || (k0 >= k1 ? chain(au, bu, corridor(au, bu, gc, jet, Math.max(90, Math.min(260, gc * 0.3))), maxLeg * 1.7, first * 2.2) : null);
  if (direct) { for (const v of direct) mid.push(P(v.lat, v.lon, v.id, 'vor')); }
  else if (k0 >= k1) { const on = Math.floor(gc / 400); for (let i = 1; i < on; i++) { const [la, lo] = toLatLon(slerp(au, bu, i / on)); mid.push(P(la, lo, null, 'oce')); } }
  else {
    // an ocean (or a wilderness) in between: beacons to the last coastal one, the great circle across, beacons from the first one on the far side
    const near = (u) => NAV.filter((v) => (jet ? v.use !== 2 : v.use !== 1)).reduce((b, v) => { const d = nm(u, v.u); return d < b.d ? { v, d } : b; }, { v: null, d: Infinity });
    const out = k0 > 0 ? near(samples[k0]) : null, inn = k1 < steps ? near(samples[k1]) : null;
    if (out?.v && nm(au, out.v.u) > 60) { const c = domestic(au, out.v.u, nm(au, out.v.u)) || []; for (const v of c) mid.push(P(v.lat, v.lon, v.id, 'vor')); mid.push(P(out.v.lat, out.v.lon, out.v.id, 'vor')); }
    const oStart = out?.v ? out.v.u : au, oEnd = inn?.v ? inn.v.u : bu, od = nm(oStart, oEnd), on = Math.max(1, Math.floor(od / 400));
    for (let i = 1; i < on; i++) { const [la, lo] = toLatLon(slerp(oStart, oEnd, i / on)); mid.push(P(la, lo, null, 'oce')); }
    if (inn?.v && nm(bu, inn.v.u) > 60) { mid.push(P(inn.v.lat, inn.v.lon, inn.v.id, 'vor')); const c = domestic(inn.v.u, bu, nm(inn.v.u, bu)) || []; for (const v of c) mid.push(P(v.lat, v.lon, v.id, 'vor')); }
  }
  // one point per beacon (a chain can end on the beacon the ocean crossing starts from)
  return mid.filter((p, i) => i === 0 || !(p[2] && p[2] === mid[i - 1][2]));
}

// =====================================================================================================================
// the FAA network
// =====================================================================================================================
let FAA = null;
try { FAA = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('../data/airways.json.gz', import.meta.url))).toString('utf8')); }
catch (e) { console.error('airways: no FAA airway data, beacon routing only', e.message); }
const FP = FAA?.p || [], FU = FP.map((p) => unit(p[1], p[2])), N = FP.length;
const AW = FAA?.a || [];
const KIND = ['fix', 'vor', 'ndb', 'apt'];
const fpt = (i, via) => P(FP[i][1], FP[i][2], FP[i][0], KIND[FP[i][3]], via);
const RNAV_YEAR = 2005;
const JUMP = 1.25; // off the network costs this much more per nm than along an airway: routes keep to the airways where they can
const SKIP_PROC = 40; // nm: what leaving (or arriving at) an airport that publishes procedures without one costs

/** the airway network one kind of flight uses: 'J' long jets, 'S' short jets (high and low airways), 'P' turboprops; r = RNAV era */
const graphs = new Map();
function graph(cls, r) {
  const key = cls + r; let g = graphs.get(key); if (g) return g;
  const allow = new Set(cls === 'J' ? ['H', 'O', 'B', ...(r ? ['Q'] : [])] : cls === 'S' ? ['H', 'L', 'O', 'B', ...(r ? ['Q', 'T'] : [])] : ['L', 'B', ...(r ? ['T'] : [])]);
  const adj = Array.from({ length: N }, () => []); // [to, nm, airway index (-1 junction)]…
  for (let w = 0; w < AW.length; w++) {
    const [, c, idx] = AW[w]; if (!allow.has(c)) continue;
    for (let i = 1; i < idx.length; i++) { const a = idx[i - 1], b = idx[i]; if (a === b) continue; const d = nm(FU[a], FU[b]); adj[a].push(b, d, w); adj[b].push(a, d, w); }
  }
  const live = []; for (let i = 0; i < N; i++) if (adj[i].length) live.push(i);
  // a grid of the live points for nearby searches (1° cells)
  const grid = new Map(), cell = (la, lo) => `${Math.floor(la)}|${Math.floor(lo)}`;
  for (const i of live) { const k = cell(FP[i][1], FP[i][2]); let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(i); }
  g = { adj, live, grid, near: null };
  g.near = (u, lat, lon, r) => {
    const out = [], dl = Math.ceil(r / 60), dn = Math.ceil(r / (60 * Math.max(0.2, Math.cos(lat * RAD))));
    for (let a = Math.floor(lat) - dl; a <= Math.floor(lat) + dl; a++) for (let b = Math.floor(lon) - dn; b <= Math.floor(lon) + dn; b++) {
      for (const i of grid.get(`${a}|${((b + 180) % 360 + 360) % 360 - 180}`) || []) { const d = nm(u, FU[i]); if (d <= r) out.push([i, d]); }
    }
    return out.sort((x, y) => x[1] - y[1]);
  };
  // junctions: an airway that ends without meeting another joins the nearest point of another within 30 nm
  for (const i of live) {
    const a = adj[i]; let one = true; for (let k = 5; k < a.length; k += 3) if (a[k] !== a[2]) { one = false; break; }
    if (!one || a.length > 3) continue;
    const j = g.near(FU[i], FP[i][1], FP[i][2], 30).find(([j]) => j !== i && !adj[j].some((x, k) => k % 3 === 2 && x === a[2]));
    if (j) { adj[i].push(j[0], j[1], -1); adj[j[0]].push(i, j[1], -1); }
  }
  graphs.set(key, g);
  return g;
}

/** a min-heap of [priority, node] */
class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(k, v) { const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v); while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  pop() {
    const K = this.k, V = this.v, top = V[0], lk = K.pop(), lv = V.pop(), n = K.length;
    if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= lk) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = lk; V[i] = lv; }
    return top;
  }
}

const pathNm = (u0, idx, u1) => { let d = 0, p = u0; for (const i of idx) { d += nm(p, FU[i]); p = FU[i]; } if (u1) d += nm(p, u1); return d; };
const isUS = (a) => a && a.ctry === 'US';

/**
 * The shortest way over the network between two ends. An end is { apt } (a US airport: SIDs out, STARs in) or { u, lat, lon }
 * (a point off the network, joined by a leg off it). → { pts (endpoints excluded), toks (the filed route), sid, star } | null
 */
function netRoute(S, E, year, jet, short) {
  if (!FAA) return null;
  const r = year >= RNAV_YEAR ? 1 : 0, g = graph(jet ? (short ? 'S' : 'J') : 'P', r), adj = g.adj;
  const su = S.apt ? unit(S.apt.lat, S.apt.lon) : S.u, eu = E.apt ? unit(E.apt.lat, E.apt.lon) : E.u;
  const okProc = (p) => r || !p[2];
  const sids = S.apt ? (FAA.sid[S.apt.id] || []).filter(okProc) : [];
  const stars = E.apt ? (FAA.star[E.apt.id] || []).filter(okProc) : [];
  // the ways into the destination: each STAR from its first fix, and the airport (or point) itself
  const goals = stars.map((s, k) => ({ node: s[3][0], u: FU[s[3][0]], cost: pathNm(FU[s[3][0]], s[3].slice(1), eu), star: k }));
  // (straight in, past published arrival routes, costs a flat extra: routes take a STAR unless it is well out of their way)
  goals.push({ node: -1, u: eu, cost: E.apt && stars.length ? SKIP_PROC : 0, star: -1 });
  const START = N, GOAL = N + 1;
  const dist = new Float64Array(N + 2).fill(Infinity), prev = new Int32Array(N + 2).fill(-1), how = new Int32Array(N + 2), aux = new Int32Array(N + 2);
  // how: ≥ 0 airway, -1 junction, -2 SID from the start (aux = its index), -3 off the network from the start, -4 STAR to the
  // goal (aux = its index), -5 off the network to the goal (aux = goal index)
  const heap = new Heap(), done = new Uint8Array(N + 2);
  const relax = (v, d, from, h, x) => { if (d < dist[v]) { dist[v] = d; prev[v] = from; how[v] = h; aux[v] = x; heap.push(d + (v === GOAL ? 0 : nm(v === START ? su : FU[v], eu)), v); } };
  dist[START] = 0; heap.push(0, START);
  /** legs off the network into the goal from a point */
  const toGoal = (v, vu) => {
    for (let k = 0; k < goals.length; k++) {
      const G = goals[k]; if (G.node === v) { relax(GOAL, dist[v] + G.cost, v, -4, G.star); continue; }
      const d = nm(vu, G.u), mult = G.node === -1 && E.apt && d < 50 ? 1.1 : JUMP;
      relax(GOAL, dist[v] + d * mult + G.cost, v, -5, k);
    }
  };
  while (heap.size) {
    const u = heap.pop(); if (done[u]) continue; done[u] = 1;
    if (u === GOAL) break;
    if (u === START) {
      if (S.apt) {
        sids.forEach((s, k) => { const end = s[3][s[3].length - 1]; relax(end, pathNm(su, s[3]), START, -2, k); });
        let near = g.near(su, S.apt.lat, S.apt.lon, 40), m = 1.1;
        if (!near.length) { near = g.near(su, S.apt.lat, S.apt.lon, 150); m = JUMP; }
        const extra = sids.length ? SKIP_PROC : 0;
        for (const [i, d] of near) relax(i, d * m + extra, START, -3, 0);
      } else {
        const lim = nm(su, eu);
        for (const i of g.live) { const d = nm(su, FU[i]); if (d < lim) relax(i, d * JUMP, START, -3, 0); }
      }
      toGoal(START, su);
      continue;
    }
    const a = adj[u];
    for (let k = 0; k < a.length; k += 3) { const v = a[k]; if (!done[v]) relax(v, dist[u] + a[k + 1], u, a[k + 2], 0); }
    toGoal(u, FU[u]);
  }
  if (!Number.isFinite(dist[GOAL])) return null;
  // walk back
  const steps = []; for (let v = GOAL; v !== START; v = prev[v]) steps.unshift(v);
  const pts = [], toks = []; let cur = null, sid = false, star = false, prevU = su;
  const offTo = (u1) => { for (const p of offNet(prevU, u1, year, jet)) { pts.push(p); if (p[2]) toks.push(p[2]); } };
  for (const v of steps) {
    const h = how[v];
    if (v === GOAL) {
      if (h === -4) {
        const s = stars[aux[v]]; for (const i of s[3].slice(1)) pts.push(fpt(i, s[0]));
        toks.push(s[0]); star = true;
      } else {
        const G = goals[aux[v]];
        if (G.star >= 0) { const s = stars[G.star]; offTo(FU[s[3][0]]); pts.push(fpt(s[3][0], 'DCT')); for (const i of s[3].slice(1)) pts.push(fpt(i, s[0])); toks.push(FP[s[3][0]][0], s[0]); star = true; }
        else offTo(eu);
      }
      break;
    }
    if (h === -2) { const s = sids[aux[v]]; for (const i of s[3]) pts.push(fpt(i, s[0])); toks.push(s[0], FP[v][0]); sid = true; cur = null; }
    else if (h === -3) { offTo(FU[v]); pts.push(fpt(v, 'DCT')); toks.push(FP[v][0]); cur = null; }
    else if (h === -1) { pts.push(fpt(v, 'DCT')); toks.push(FP[v][0]); cur = null; }
    else { const name = AW[h][0]; pts.push(fpt(v, name)); if (cur === name) toks[toks.length - 1] = FP[v][0]; else { toks.push(name, FP[v][0]); cur = name; } }
    prevU = FU[v];
  }
  return { pts, toks, sid, star };
}
/** the FAA's preferred route between two airports for this kind of flight, if it publishes one */
function preferred(A, B, year, jet, gc) {
  const l = FAA?.pfr[`${A.id}>${B.id}`]; if (!l) return null;
  const order = jet ? (gc < 250 ? ['H', 'SHD', 'TEC'] : ['H', 'SHD']) : ['TEC', 'L', 'SLD'];
  for (const t of order) {
    const r = l.find((x) => x[0] === t && (year >= RNAV_YEAR || !x[1]));
    if (r) return { pts: r[3].map((i) => fpt(i, null)), toks: r[2].split(' '), pfr: t };
  }
  return null;
}

// =====================================================================================================================
// the North Atlantic: one fixed set of tracks
// =====================================================================================================================
// eastbound (night, further south): Gander oceanic entry point, whole degrees of latitude at 50, 40, 30 and 20 W, landfall at 15 W
// westbound (day, further north): from 15 W to a Labrador or Gander entry point
const NAT_E = [
  ['U', [50.5, -52, 'ALLRY'], [51, -50], [52, -40], [53, -30], [54, -20], [54, -15]],
  ['V', [49.5, -52, 'ELSIR'], [50, -50], [51, -40], [52, -30], [53, -20], [53, -15]],
  ['W', [48.5, -52, 'JOOPY'], [49, -50], [50, -40], [51, -30], [52, -20], [52, -15]],
  ['X', [47.5, -52, 'NICSO'], [48, -50], [49, -40], [50, -30], [51, -20], [51, -15]],
  ['Y', [46.5, -52, 'PORTI'], [47, -50], [48, -40], [49, -30], [50, -20], [50, -15]],
  ['Z', [45.5, -52, 'SUPRY'], [46, -50], [47, -40], [48, -30], [49, -20], [49, -15]],
];
const NAT_W = [
  ['A', [58, -15], [59, -20], [61, -30], [61, -40], [60, -50], [60.4667, -58, 'PIDSO']],
  ['B', [57, -15], [58, -20], [60, -30], [60, -40], [59, -50], [59.4667, -58, 'SAVRY']],
  ['C', [56, -15], [57, -20], [59, -30], [59, -40], [58, -50], [58.4667, -58, 'URTAK']],
  ['D', [55, -15], [56, -20], [58, -30], [58, -40], [57, -50], [57.4667, -58, 'AVUTI']],
  ['E', [54, -15], [55, -20], [57, -30], [57, -40], [56, -50], [56.7, -57, 'CUDDY']],
  ['F', [53, -15], [54, -20], [55, -30], [55, -40], [54, -50], [54.0333, -57, 'JANJO']],
];
const natPts = (t, dir) => t.slice(1).map(([la, lo, id]) => P(la, lo, id || `${la}/${-lo}`, id ? 'fix' : 'nat', `NAT ${t[0]}`));
const lenOf = (pts) => { let d = 0; for (let i = 1; i < pts.length; i++) d += nm(unit(pts[i - 1][0], pts[i - 1][1]), unit(pts[i][0], pts[i][1])); return d; };
/** the track a flight between these two points takes, or null when it flies a random route (or is not a North Atlantic flight) */
function natTrack(A, B, au, bu, gc) {
  const east = A.lon < B.lon, W_ = east ? A : B, E_ = east ? B : A;
  if (W_.lon > -50 || E_.lon < -12 || gc < 1500) return null;
  // where the great circle crosses 30 W
  let lat30 = null;
  for (let i = 0; i < 64; i++) { const [la0, lo0] = toLatLon(slerp(au, bu, i / 64)), [la1, lo1] = toLatLon(slerp(au, bu, (i + 1) / 64)); if ((lo0 + 30) * (lo1 + 30) <= 0) { lat30 = la0 + ((la1 - la0) * (-30 - lo0)) / ((lo1 - lo0) || 1); break; } }
  if (lat30 === null || lat30 < 42 || lat30 > 66) return null;
  let best = null;
  for (const t of east ? NAT_E : NAT_W) {
    const pts = natPts(t), f = pts[0], l = pts[pts.length - 1];
    const c = nm(au, unit(f[0], f[1])) + lenOf(pts) + nm(unit(l[0], l[1]), bu);
    if (!best || c < best.c) best = { c, pts, name: t[0] };
  }
  return best && best.c <= gc * 1.08 ? best : null;
}

// =====================================================================================================================
const cache = new Map();
/**
 * The route of a flight between two airports: { pts: [[lat, lon, ident | null, kind, via?]], nm, gcNm, str } from origin to
 * destination. kind: 'apt' (airport), 'vor' (beacon), 'ndb', 'fix' (named waypoint), 'nat' (North Atlantic track point),
 * 'gate' (a departure gate), 'post' (an arrival corner post) or 'oce' (an oceanic point); via: the airway or procedure flown
 * to it. str: the route as filed ("PHIIL3 HRTWL Q64 SAWED Q108 SIE CAMRN5").
 */
export function routeOf(from, to, year, jet, t = null) {
  const key = `${from}>${to}|${jet ? 1 : 0}|${year < 1995 ? 0 : year < RNAV_YEAR ? 1 : year < 2015 ? 2 : 3}${t == null ? '' : `|${eraKey(from, t)}|${eraKey(to, t)}`}`;
  const hit = cache.get(key); if (hit) return hit;
  // the airports as they were in month t: one on an earlier site (Stapleton, Kai Tak) has none of today's procedures or preferred routes
  const was = (id) => { const x = t == null ? ap(id) : apAt(id, t), b = ap(id); return x && b && (x.lat !== b.lat || x.lon !== b.lon) ? { ...x, id: `${id}~` } : x; };
  const A = was(from), B = was(to);
  if (!A || !B) return null;
  const au = unit(A.lat, A.lon), bu = unit(B.lat, B.lon), gc = nm(au, bu);
  let mid = [], toks = [], sid = false, star = false;
  const short = gc < 220;
  /** the part of the route between two ends (airports or points) */
  const part = (S, E) => {
    if (isUS(S.apt) || isUS(E.apt)) {
      const r = netRoute(isUS(S.apt) ? S : { u: S.u || unit(S.apt.lat, S.apt.lon) }, isUS(E.apt) ? E : { u: E.u || unit(E.apt.lat, E.apt.lon) }, year, jet, short);
      if (r) { sid ||= r.sid && S === SA; star ||= r.star && E === EB; return r; }
    }
    const pts = offNet(S.u || unit(S.apt.lat, S.apt.lon), E.u || unit(E.apt.lat, E.apt.lon), year, jet);
    return { pts, toks: pts.some((p) => p[2]) ? pts.filter((p) => p[2]).map((p) => p[2]) : ['DCT'] };
  };
  const SA = { apt: A }, EB = { apt: B };
  const pfr = isUS(A) && isUS(B) ? preferred(A, B, year, jet, gc) : null;
  const nat = !pfr && natTrack(A, B, au, bu, gc);
  if (pfr) { mid = pfr.pts; toks = pfr.toks; sid = /\d$/.test(toks[0]); star = /\d$/.test(toks[toks.length - 1]); }
  else if (nat) {
    const f = nat.pts[0], l = nat.pts[nat.pts.length - 1];
    const p1 = part(SA, { u: unit(f[0], f[1]) }), p2 = part({ u: unit(l[0], l[1]) }, EB);
    mid = [...p1.pts, ...nat.pts, ...p2.pts];
    toks = [...p1.toks, f[2], `NAT${nat.name}`, l[2], ...p2.toks];
  } else if (gc > 40 || !jet) {
    const p = part(SA, EB); mid = p.pts; toks = p.toks;
  }
  // before RNAV, a hub with no departure procedure (or arrival route) for the era: out through a gate on a cardinal bearing, in over a
  // corner post on a diagonal one, as the big hubs ran it
  const big = (x) => x.hub === 'L' && year < RNAV_YEAR;
  if (big(A) && gc > 150 && !sid) {
    mid = mid.filter((p) => nm(au, unit(p[0], p[1])) > 40);
    const nx = mid[0] || [B.lat, B.lon], b0 = bearing(A.lat, A.lon, nx[0], nx[1]), g = (Math.round(b0 / 90) * 90) % 360;
    const [la, lo] = destPoint(A.lat, A.lon, g, 28);
    mid.unshift(P(la, lo, `${A.code || from} ${['N', 'E', 'S', 'W'][g / 90]} gate`, 'gate'));
  }
  if (big(B) && gc > 150 && !star) {
    mid = mid.filter((p) => p[3] === 'gate' || nm(bu, unit(p[0], p[1])) > 55);
    const pv = mid[mid.length - 1] || [A.lat, A.lon], b1 = bearing(B.lat, B.lon, pv[0], pv[1]), c = (Math.round((b1 - 45) / 90) * 90 + 45 + 360) % 360;
    const [la, lo] = destPoint(B.lat, B.lon, c, 42);
    mid.push(P(la, lo, `${B.code || to} ${({ 45: 'NE', 135: 'SE', 225: 'SW', 315: 'NW' })[c]} post`, 'post'));
  }
  // one point per fix, and none for the beacon that shares an airport's name beside it
  mid = mid.filter((p, i) => (i === 0 || !(p[2] && p[2] === mid[i - 1][2])) && !((p[2] === from && nm(au, unit(p[0], p[1])) < 20) || (p[2] === to && nm(bu, unit(p[0], p[1])) < 20)));
  const pts = [P(A.lat, A.lon, from, 'apt'), ...mid, P(B.lat, B.lon, to, 'apt')];
  const str = toks.filter((t, i) => t && t !== toks[i - 1] && !(t === 'DCT' && (i === 0 || i === toks.length - 1))).join(' ') || 'DCT';
  const out = { pts, nm: Math.round(lenOf(pts)), gcNm: Math.round(gc), str };
  if (cache.size > 6000) cache.clear();
  cache.set(key, out);
  return out;
}
export const NAVAID_COUNT = NAV.length;
export const FAA_POINTS = N;
