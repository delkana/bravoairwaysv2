// Flight tracker — the arithmetic behind the radar page: the feed made ready for drawing, the simulated clock, where an aircraft is
// (great circle, a speed profile, estimated altitude and ground speed), airport boards, rotations and search. No markup in here.
import { airport, airports, distanceMi, apCode, airlineCode, apSearch, findAirport, href, clamp } from '../lib.js';
import { tzOf } from './_nsf.js';

export const DAY = 1440, WEEK = 7 * DAY;
export const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WD_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const SIZES = [
  { id: 0, key: 'RJ', name: 'Regional', long: 'Regional aircraft: turboprops and regional jets flown by partners' },
  { id: 1, key: 'NB', name: 'Narrowbody', long: 'Single-aisle mainline jets' },
  { id: 2, key: 'WB', name: 'Widebody', long: 'Twin-aisle mainline jets' },
];
export const SPEEDS = [1, 10, 60, 300];
export const NM_PER_MI = 0.868976;
const RAD = Math.PI / 180, EARTH_MI = 3958.8;
export const mod = (x, m) => ((x % m) + m) % m;
export const unitVec = (lon, lat) => { const l = lon * RAD, p = lat * RAD, c = Math.cos(p); return [c * Math.cos(l), c * Math.sin(l), Math.sin(p)]; };
/** initial great-circle bearing (degrees from true north) from (lat1, lon1) to (lat2, lon2) */
export function bearing(lat1, lon1, lat2, lon2) {
  const p1 = lat1 * RAD, p2 = lat2 * RAD, dl = (lon2 - lon1) * RAD;
  const y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return mod(Math.atan2(y, x) / RAD, 360);
}
export const compass = (deg) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(mod(deg, 360) / 45) % 8];

// =====================================================================================================
// the simulated clock: minutes of the week in UTC (0 = Monday 00:00), real time × a rate, or paused
// =====================================================================================================
/** the real current UTC moment as minutes of the week */
export function realWeekMinute(d = new Date()) {
  return ((d.getUTCDay() + 6) % 7) * DAY + d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60 + d.getUTCMilliseconds() / 60000;
}
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** one clock for the page (it keeps running while you visit other screens, like a real one) */
export const clock = {
  T0: realWeekMinute(), R0: nowMs(), rate: 1, paused: false, live: true, subs: new Set(),
  /** minutes of the week now */
  T() { return this.paused ? this.T0 : mod(this.T0 + ((nowMs() - this.R0) * this.rate) / 60000, WEEK); },
  _set(T, patch = {}) { this.T0 = mod(T, WEEK); this.R0 = nowMs(); Object.assign(this, patch); this.subs.forEach((f) => f()); },
  set(T) { this._set(T, { live: false }); },
  setRate(r) { this._set(this.T(), { rate: r, paused: false, live: this.live && r === 1 }); },
  pause(p = !this.paused) { this._set(this.T(), { paused: p, live: p ? false : this.live }); },
  /** back to the real time of day and weekday, at 1× */
  now() { this._set(realWeekMinute(), { rate: 1, paused: false, live: true }); },
  sub(f) { this.subs.add(f); return () => this.subs.delete(f); },
};

// =====================================================================================================
// the feed, made ready for drawing
// =====================================================================================================
/**
 * prepareFeed(GET tracker) → { rev, t, date, airlines, types, flights, aps, byReg, byKey }
 * A flight: { i, al, no, from, to, A, B, dep, arr, dur, ty, size, reg, days, regional, seats, sections, dist, va, vb, om, so, east, prof, key }
 */
export function prepareFeed(feed) {
  const airlines = (feed.airlines || []).map((a, ix) => ({ ...a, ix }));
  const types = (feed.types || []).map((t, ix) => ({ ...t, ix, size: t.cat === 'WB' ? 2 : t.cat === 'RJ' ? 0 : 1, jet: t.jet !== false }));
  const flights = [], aps = new Map(), byReg = new Map(), byKey = new Map(), paths = feed.paths || {}, routes = feed.routes || {};
  const apOf = (id) => { let a = aps.get(id); if (!a) { const r = airport(id); a = { id, deps: 0, arrs: 0, mov: 0, u: unitVec(r.lon, r.lat) }; aps.set(id, a); } return a; };
  for (const r of feed.flights || []) {
    const [ai, no, from, to, dep, arr, ti, reg, days, regional, seats, sections] = r;
    const A = airport(from), B = airport(to), al = airlines[ai], ty = types[ti];
    if (!A || !B || !al || !ty || !(arr > dep)) continue;
    const va = unitVec(A.lon, A.lat), vb = unitVec(B.lon, B.lat);
    const om = Math.acos(clamp(va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2], -1, 1));
    const dist = distanceMi(A, B), dur = arr - dep, brg = bearing(A.lat, A.lon, B.lat, B.lon);
    const f = { i: flights.length, al, no: no || 0, from, to, A, B, dep, arr, dur, ty, size: ty.size, reg: reg || null, days: (days ?? 127) & 127, regional: !!regional, seats: seats || 0, sections: sections || 1,
      dist, va, vb, om, so: Math.sin(om), brg, east: brg < 180, key: `${al.code}${no || 0}` };
    // the airway it flies (fixes from the server); without one it flies the great circle
    const wp = paths[`${from}>${to}>${ty.jet ? 1 : 0}`];
    if (wp && wp.length > 2) {
      const pu = wp.map((p) => unitVec(p[1], p[0])), seg = [];
      let tot = 0; for (let i = 1; i < pu.length; i++) { const d = arcMi(pu[i - 1], pu[i]); seg.push(d); tot += d; }
      if (tot > 0) {
        const cum = [0]; for (const d of seg) cum.push(cum[cum.length - 1] + d / tot);
        f.wp = wp; f.pu = pu; f.cum = cum; f.pathMi = tot; f.filed = routes[`${from}>${to}>${ty.jet ? 1 : 0}`] || null;
      }
    }
    f.pathMi = f.pathMi || dist;
    f.prof = profileOf(f);
    flights.push(f);
    const nd = daysN(f.days);
    apOf(from).deps += nd; apOf(to).arrs += nd;
    if (f.reg) (byReg.get(f.reg) || byReg.set(f.reg, []).get(f.reg)).push(f);
    (byKey.get(f.key) || byKey.set(f.key, []).get(f.key)).push(f);
  }
  for (const a of aps.values()) a.mov = (a.deps + a.arrs) / 7; // movements on an average day
  return { rev: feed.rev ?? 0, t: feed.t, date: feed.date, airlines, types, flights, aps, byReg, byKey };
}
export const daysN = (mask) => { let n = 0; for (let i = 0; i < 7; i++) if (mask & (1 << i)) n++; return n; };
export const operates = (f, wd) => ((f.days >> mod(wd, 7)) & 1) === 1;

// =====================================================================================================
// a flight's estimated profile: cruise level, climb and descent, and a speed that is lower near the ends
// =====================================================================================================
/**
 * Cruise level by type and distance — jets FL330–390 (FL370 at most for regional jets), turboprops FL180–250, short hops lower —
 * on the semicircular rule (eastbound odd thousands, westbound even). Climb and descent take the minutes a typical rate needs;
 * when a hop is too short for that, the flight levels off lower. The ground speed ramps up over the climb and down over the descent.
 */
function profileOf(f) {
  const jet = f.ty.jet, d = f.dist, dur = f.dur;
  let alt = jet ? 33000 + 6000 * clamp((d - 350) / 1650, 0, 1) : 18000 + 7000 * clamp((d - 150) / 450, 0, 1);
  if (f.ty.size === 0 && jet) alt = Math.min(alt, 37000);
  alt = Math.min(alt, jet ? 10000 + d * 70 : 8000 + d * 60);
  let fl = Math.max(jet ? 10 : 8, Math.round(alt / 1000));
  if ((fl % 2 === 1) !== f.east) fl -= 1; // odd thousands eastbound, even westbound
  let cruise = fl * 1000;
  const up = jet ? 2300 : 1400, down = jet ? 1900 : 1200; // feet per minute
  if (cruise / up + cruise / down > 0.85 * dur) cruise = Math.max(4000, Math.floor((0.85 * dur) / (1 / up + 1 / down) / 1000) * 1000);
  const tc = cruise / up, td = cruise / down;
  const a = clamp(tc / dur, 0.05, 0.4), b = clamp(td / dur, 0.05, 0.45), v0 = jet ? 0.36 : 0.45;
  const I = 1 - ((1 - v0) * (a + b)) / 2;
  const avgKt = ((f.pathMi || d) * NM_PER_MI) / (dur / 60);
  return { cruise, tc, td, a, b, v0, I, avgKt };
}
/** share of the time-of-flight speed at fraction p of the flight time (1 = cruise) */
const speedAt = (P, p) => P.v0 + (1 - P.v0) * Math.min(1, p / P.a, (1 - p) / P.b);
/** share of the distance flown at fraction p of the flight time (the integral of speedAt) */
export function distFrac(P, p) {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  const { a, b, v0, I } = P;
  let F;
  if (p < a) F = v0 * p + ((1 - v0) * p * p) / (2 * a);
  else if (p <= 1 - b) F = (a * (1 + v0)) / 2 + (p - a);
  else { const q = 1 - p; F = I - (v0 * q + ((1 - v0) * q * q) / (2 * b)); }
  return F / I;
}
/** which leg of its airway a flight is on at distance share s (index of the fix it left) */
export function legAt(f, s) {
  if (!f.cum) return 0;
  let lo = 0, hi = f.cum.length - 2;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (f.cum[m] <= s) lo = m; else hi = m - 1; }
  return lo;
}
/** a point on the flight's route (its airway, or the great circle) at distance share s → unit vector into out */
export function slerp(f, s, out) {
  if (f.pu) {
    const j = legAt(f, s), c0 = f.cum[j], c1 = f.cum[j + 1], t = c1 > c0 ? clamp((s - c0) / (c1 - c0), 0, 1) : 0;
    const a = f.pu[j], b = f.pu[j + 1], om = Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)), so = Math.sin(om);
    const k0 = so > 1e-6 ? Math.sin((1 - t) * om) / so : 1 - t, k1 = so > 1e-6 ? Math.sin(t * om) / so : t;
    out[0] = a[0] * k0 + b[0] * k1; out[1] = a[1] * k0 + b[1] * k1; out[2] = a[2] * k0 + b[2] * k1;
    return out;
  }
  const { va, vb, om, so } = f;
  const k0 = so > 1e-6 ? Math.sin((1 - s) * om) / so : 1 - s, k1 = so > 1e-6 ? Math.sin(s * om) / so : s;
  out[0] = va[0] * k0 + vb[0] * k1; out[1] = va[1] * k0 + vb[1] * k1; out[2] = va[2] * k0 + vb[2] * k1;
  return out;
}
export const lonOf = (v) => Math.atan2(v[1], v[0]) / RAD;
export const latOf = (v) => Math.asin(clamp(v[2], -1, 1)) / RAD;

/** minutes since take-off of this flight at week minute T, or -1 when it is not in the air (handles flights that left on an earlier day) */
export function elapsedAt(f, T) {
  const d = Math.floor(T / DAY), m = T - d * DAY;
  for (let k = 0; k * DAY < f.arr; k++) {
    const mm = m + k * DAY;
    if (mm >= f.dep && mm < f.arr && (f.days >> mod(d - k, 7)) & 1) return mm - f.dep;
  }
  return -1;
}
/** everything the info panel says about a flight e minutes after take-off (estimates) */
export function stateAt(f, e) {
  const P = f.prof, p = clamp(e / f.dur, 0, 1), s = distFrac(P, p);
  let alt;
  const rem = f.dur - e;
  if (e < P.tc) { const q = e / P.tc; alt = P.cruise * (1 - (1 - q) ** 1.7); }
  else if (rem < P.td) { const q = rem / P.td; alt = P.cruise * (1 - (1 - q) ** 1.35); }
  else alt = P.cruise;
  const vs = e < P.tc ? 1 : rem < P.td ? -1 : 0;
  const gs = clamp((P.avgKt * speedAt(P, p)) / P.I, 110, (f.ty.speed || 450) * 1.08);
  const v = slerp(f, s, [0, 0, 0]), lat = latOf(v), lon = lonOf(v);
  const leg = legAt(f, s), nx = f.wp && s < 0.999 ? f.wp[leg + 1] : null;
  const hdg = s < 0.999 ? (nx ? bearing(lat, lon, nx[0], nx[1]) : bearing(lat, lon, f.B.lat, f.B.lon)) : f.brg;
  return { p, s, alt: Math.max(0, Math.round(alt / 100) * 100), vs, gs: Math.round(gs), hdg: Math.round(hdg), lat, lon, flown: f.pathMi * s, left: f.pathMi * (1 - s), elapsed: e, remaining: rem, leg };
}
/** great-circle distance in statute miles between two unit vectors */
export const arcMi = (u, v) => EARTH_MI * Math.acos(clamp(u[0] * v[0] + u[1] * v[1] + u[2] * v[2], -1, 1));

// =====================================================================================================
// instances: one flight on one day
// =====================================================================================================
/** the departure of this flight nearest to week minute T (in the air now, else the closest, an upcoming one preferred): { depAbs, arrAbs, day } (continuous minutes, may leave the week) */
export function nearestInstance(f, T) {
  const D = Math.floor(T / DAY);
  let best = null, bestD = Infinity;
  for (let k = -8; k <= 8; k++) {
    if (!operates(f, D + k)) continue;
    const depAbs = (D + k) * DAY + f.dep, arrAbs = depAbs + f.dur;
    const dist = T < depAbs ? depAbs - T : T >= arrAbs ? (T - arrAbs) * 1.5 : 0;
    if (dist < bestD) { bestD = dist; best = { depAbs, arrAbs, day: mod(D + k, 7) }; }
  }
  return best;
}
export function statusOf(inst, T, board) {
  if (!inst) return { id: 'none', text: 'Not operating' };
  if (T < inst.depAbs) return { id: 'sched', text: 'Scheduled' };
  if (T < inst.arrAbs) return board === 'dep' ? { id: 'dep', text: 'Departed' } : { id: 'air', text: 'En route' };
  return { id: 'landed', text: 'Landed' };
}
/** the airport's local calendar day that contains week minute T, as UTC minutes [start, end) */
export function localDay(id, T) { const tz = tzOf(id), s = Math.floor((T + tz) / DAY) * DAY - tz; return [s, s + DAY]; }

/** Departures or arrivals of an airport for its local day around T: [{ f, depAbs, arrAbs, at (the board's own time, UTC) }] sorted by time */
export function boardOf(data, id, T, side) {
  const [s, e] = localDay(id, T), out = [];
  const D0 = Math.floor(s / DAY) - 2, D1 = Math.floor(e / DAY) + 1;
  for (const f of data.flights) {
    if ((side === 'dep' ? f.from : f.to) !== id) continue;
    for (let D = D0; D <= D1; D++) {
      if (!operates(f, D)) continue;
      const depAbs = D * DAY + f.dep, arrAbs = depAbs + f.dur, at = side === 'dep' ? depAbs : arrAbs;
      if (at >= s && at < e) out.push({ f, depAbs, arrAbs, at });
    }
  }
  out.sort((x, y) => x.at - y.at || x.f.al.ix - y.f.al.ix || x.f.no - y.f.no);
  return out;
}

/** a tail's legs around T: each leg's nearest departure, in time order, marked past / now / next */
export function rotationOf(data, f, T) {
  if (!f?.reg) return [];
  const legs = (data.byReg.get(f.reg) || []).map((g) => ({ f: g, ...nearestInstance(g, T) })).filter((x) => x.depAbs != null);
  legs.sort((x, y) => x.depAbs - y.depAbs);
  for (const l of legs) l.state = T >= l.arrAbs ? 'past' : T >= l.depAbs ? 'now' : 'later';
  const nx = legs.find((l) => l.state === 'later');
  if (nx) nx.state = 'next';
  return legs;
}

// =====================================================================================================
// counts for the header
// =====================================================================================================
/** airborne now per airline and size, flights departing on this UTC day, and the busiest airport (movements within half an hour of now) */
export function statsAt(data, T, hidden, sizes) {
  const perAl = new Array(data.airlines.length).fill(0), todayAl = new Array(data.airlines.length).fill(0), perSize = [0, 0, 0];
  let air = 0, shown = 0, today = 0;
  const wd = Math.floor(T / DAY) % 7, mov = new Map();
  const near = (x) => x >= T - 30 && x < T + 30, D = Math.floor(T / DAY);
  for (const f of data.flights) {
    if (operates(f, wd)) { today++; todayAl[f.al.ix]++; }
    if (elapsedAt(f, T) >= 0) {
      air++; perAl[f.al.ix]++; perSize[f.size]++;
      if (!hidden.has(f.al.id) && sizes.has(f.size)) shown++;
    }
    for (let k = -1; k <= 1; k++) {
      if (!operates(f, D + k)) continue;
      const dep = (D + k) * DAY + f.dep;
      if (near(dep)) mov.set(f.from, (mov.get(f.from) || 0) + 1);
      if (near(dep + f.dur)) mov.set(f.to, (mov.get(f.to) || 0) + 1);
    }
  }
  let busiest = null;
  for (const [id, n] of mov) if (!busiest || n > busiest.n || (n === busiest.n && id < busiest.id)) busiest = { id, n };
  return { air, shown, today, perAl, todayAl, perSize, busiest };
}
/** aircraft in the air through the UTC day `wd`, in 10-minute bins (for the strip behind the time scrubber) */
export function dayProfile(data, wd, hidden, sizes) {
  const bins = new Float32Array(144);
  for (const f of data.flights) {
    if (hidden.has(f.al.id) || !sizes.has(f.size)) continue;
    for (let k = 0; k * DAY < f.arr; k++) {
      if (!operates(f, wd - k)) continue;
      const a = Math.max(0, f.dep - k * DAY), b = Math.min(DAY, f.arr - k * DAY);
      for (let i = Math.floor(a / 10); i < Math.ceil(b / 10) && i < 144; i++) bins[i]++;
    }
  }
  return bins;
}

// =====================================================================================================
// display and links
// =====================================================================================================
/** "GW19" / "GAT19" (the IATA / ICAO preference) */
export const flightLabel = (f) => `${airlineCode(f.al)}${f.no}`;
export const cityOf = (id) => airport(id)?.city || id;
/** the address of a selection: #/<game>/track[/flight/GW19[/STL]] or [/airport/STL] (other screens also link to [/tail/N101GW]) */
export function trackHref(sel, data) {
  if (sel?.flight) {
    const f = sel.flight, dup = (data?.byKey.get(f.key) || []).length > 1;
    return href('track', 'flight', f.key, dup ? f.from : null);
  }
  if (sel?.airport) return href('track', 'airport', sel.airport);
  return href('track');
}
/** args of the route → { flight } | { airport } | {} (flight numbers in IATA or ICAO form, airports by either code) */
export function parseTrackArgs(args, data, T) {
  const a = (args || []).map((s) => String(s).split('?')[0]);
  if (a[0] === 'airport' && a[1]) { const id = findAirport(a[1]); return id ? { airport: id } : { bad: `No airport ${a[1].toUpperCase()} in this world.` }; }
  if (a[0] === 'tail' && a[1] && data) {
    const list = data.byReg.get(a[1]) || data.byReg.get(a[1].toUpperCase());
    return list?.length ? { flight: pickNearest(list, T) } : { bad: `${a[1].toUpperCase()} is not flying this month.` };
  }
  if (a[0] === 'flight' && a[1] && data) {
    const f = findFlight(data, a[1], a[2] ? findAirport(a[2]) : null, T);
    return f ? { flight: f } : { bad: `Flight ${a[1].toUpperCase()} does not operate this month.` };
  }
  return {};
}
/** a flight by "GW19" or "GAT19" (optionally from a given airport); several legs with one number → the one in the air or nearest to T */
export function findFlight(data, text, from, T) {
  const S = String(text || '').toUpperCase().replace(/\s+/g, '');
  let hit = null;
  for (const al of data.airlines) {
    for (const c of [al.icao, al.code]) {
      if (!c || !S.startsWith(c) || !/^\d+$/.test(S.slice(c.length))) continue;
      if (!hit || c.length > hit.c.length) hit = { al, c, no: Number(S.slice(c.length)) };
    }
  }
  if (!hit) return null;
  const list = (data.byKey.get(`${hit.al.code}${hit.no}`) || []).filter((f) => !from || f.from === from);
  return list.length ? pickNearest(list, T) : null;
}
/** of several flights, the one in the air at T, else the one whose departure is nearest */
export function pickNearest(list, T) {
  let best = null, bd = Infinity;
  for (const f of list) {
    if (elapsedAt(f, T) >= 0) return f;
    const ins = nearestInstance(f, T); if (!ins) continue;
    const d = T < ins.depAbs ? ins.depAbs - T : (T - ins.arrAbs) * 1.5;
    if (d < bd) { bd = d; best = f; }
  }
  return best || list[0];
}

/** search box: flights, tails, airlines, airports → [{ kind, label, sub, f?, al?, ap? }] */
export function searchAll(data, q, T, limit = 9) {
  const s = String(q || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s || !data) return [];
  const out = [], S = s.replace(/\s/g, '').toUpperCase();
  // flights: by number with or without the airline code
  const seen = new Set();
  const flightHit = (f) => { const k = f.key + f.from; if (seen.has(k)) return; seen.add(k); out.push({ kind: 'flight', f, score: 0 }); };
  const exact = findFlight(data, S, null, T);
  if (exact) for (const f of data.byKey.get(exact.key) || []) flightHit(f);
  if (/^\d+$/.test(S)) {
    for (const f of data.flights) if (String(f.no) === S) flightHit(f);
  } else if (/^[A-Z0-9]{2,3}\d+$/.test(S)) {
    for (const f of data.flights) { const a = `${f.al.code}${f.no}`, b = `${f.al.icao || ''}${f.no}`; if ((a.startsWith(S) || b.startsWith(S)) && out.length < 40) flightHit(f); }
  }
  // tails
  for (const [reg, legs] of data.byReg) if (reg.toUpperCase().includes(S) && S.length >= 2) out.push({ kind: 'tail', reg, f: pickNearest(legs, T), score: reg.toUpperCase() === S ? 0 : 1 });
  // airlines
  for (const al of data.airlines) {
    const hay = `${al.name} ${al.code} ${al.icao || ''} ${al.callsign || ''}`.toLowerCase();
    if (hay.includes(s)) out.push({ kind: 'airline', al, score: al.code.toLowerCase() === s || (al.icao || '').toLowerCase() === s ? 0 : 1 });
  }
  // airports with traffic first, then any airport by code
  const apHit = (id, score) => out.push({ kind: 'airport', ap: id, score });
  const code = findAirport(S);
  if (code) apHit(code, data.aps.has(code) ? 0 : 2);
  if (s.length >= 2) {
    const hits = [];
    for (const id of data.aps.keys()) {
      if (id === code) continue;
      const a = airport(id); if (!a) continue;
      const hay = `${apSearch(id)} ${a.city} ${a.name}`.toLowerCase();
      if (hay.includes(s)) hits.push([id, data.aps.get(id).mov]);
    }
    hits.sort((x, y) => y[1] - x[1]).slice(0, 5).forEach(([id]) => apHit(id, 1.5));
  }
  const rank = { flight: 0, tail: 1, airline: 2, airport: 3 };
  out.sort((x, y) => x.score - y.score || rank[x.kind] - rank[y.kind]);
  return out.slice(0, limit);
}
/** the airports a viewer can pick a local clock from: the airport selected on the map first, then the busiest */
export function zoneChoices(data, n = 40) {
  return [...data.aps.values()].sort((a, b) => b.mov - a.mov).slice(0, n).map((x) => x.id).sort((a, b) => cityOf(a).localeCompare(cityOf(b)));
}
/** "UTC−6" for a time-zone offset in minutes */
export function utcOffset(tz) {
  if (!tz) return 'UTC';
  const s = tz < 0 ? '−' : '+', a = Math.abs(tz);
  return `UTC${s}${Math.floor(a / 60)}${a % 60 ? `:${String(a % 60).padStart(2, '0')}` : ''}`;
}
/** synthetic feed for a stress test from the console (window.__trkStress(n)): about n aircraft in the air at any time */
export function syntheticFeed(base, n) {
  const pool = airports().filter((a) => a.ctry === 'US' || a.ctry === 'CA').sort((a, b) => (b.od || 0) - (a.od || 0)).slice(0, 220);
  const airlines = base.airlines.length ? base.airlines : [{ id: 'x1', name: 'Test Air', code: 'TA', icao: 'TST', callsign: 'TEST', color: '#e8743b', ctry: 'US' }];
  const types = [{ id: 'B190C', name: 'Beechcraft 1900C', cat: 'RJ', speed: 255, jet: false }, { id: 'B732', name: 'Boeing 737-200', cat: 'NB', speed: 420, jet: true }, { id: 'DC10', name: 'McDonnell Douglas DC-10-30', cat: 'WB', speed: 490, jet: true }];
  const flights = [];
  let rnd = 12345; const r = () => ((rnd = (rnd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  let airMin = 0;
  while (airMin < n * DAY) {
    const A = pool[Math.floor(r() ** 1.6 * pool.length)], B = pool[Math.floor(r() ** 1.6 * pool.length)];
    if (!A || !B || A === B) continue;
    const d = distanceMi(A, B); if (d < 120) continue;
    const ti = d < 350 ? 0 : d > 1700 && r() < 0.5 ? 2 : 1, spd = types[ti].speed;
    const dur = Math.round(((d * NM_PER_MI) / spd) * 60 + 27), dep = Math.floor(r() * DAY);
    flights.push([Math.floor(r() * airlines.length), 1000 + flights.length, A.id, B.id, dep, dep + dur, ti, `N${(10000 + flights.length).toString(36).toUpperCase()}`, 127, ti === 0 ? 1 : 0, ti === 2 ? 270 : ti === 1 ? 120 : 19, 1]);
    airMin += dur;
  }
  return { rev: -1, t: base.t, date: base.date, airlines, types, flights };
}
