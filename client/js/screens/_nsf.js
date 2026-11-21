// Helpers shared by the Network, Schedule and Fleet screens: timetable maths that mirrors the server,
// the map data loader, small inputs and the mini day-bar. Styles live in /css/nsf.css (injected once from here).
import { html, useState, useEffect } from '/vendor/preact.mjs';
import { airport, aircraft, distanceMi, getStore, hhmm, apCode, pairCode } from '../lib.js';
import { cx } from '../ui.js';

// ---------------------------------------------------------------------------------------------------
// one-time loaders
// ---------------------------------------------------------------------------------------------------
let cssP = null, cssDone = false;
/** inject /css/nsf.css once; resolves when it has loaded (or failed — the screens still work, just plainer) */
export function ensureCss() {
  if (cssP) return cssP;
  if (typeof document === 'undefined') return (cssP = Promise.resolve());
  cssP = new Promise((resolve) => {
    const done = () => { cssDone = true; resolve(); };
    let l = document.getElementById('nsf-css');
    if (l && l.sheet) { done(); return; }
    if (!l) { l = document.createElement('link'); l.id = 'nsf-css'; l.rel = 'stylesheet'; l.href = '/css/nsf.css'; document.head.appendChild(l); }
    l.addEventListener('load', done); l.addEventListener('error', done);
    setTimeout(done, 4000); // never hold a screen back for long
  });
  return cssP;
}
ensureCss();
/** Hook: false until the stylesheet is in, so a screen never flashes unstyled (the map would measure the wrong size) */
export function useCss() {
  const [ok, setOk] = useState(cssDone);
  useEffect(() => { let live = true; if (!ok) ensureCss().then(() => { if (live) setOk(true); }); return () => { live = false; }; }, []);
  return ok || cssDone;
}

const scripts = new Map();
function loadScript(src) {
  if (!scripts.has(src)) scripts.set(src, new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.async = false;
    s.onload = () => resolve(); s.onerror = () => { scripts.delete(src); reject(new Error(`Could not load ${src}`)); };
    document.head.appendChild(s);
  }));
  return scripts.get(src);
}
const getJson = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`Could not load ${url}`); return r.json(); };

let geoP = null, detailP = null;
/** d3-geo + topojson + the map outlines: → { d3, usStates, usMesh, usNation, land, countries, borders, lakes?, provinces? } (GeoJSON) */
export function loadGeo() {
  if (!geoP) geoP = (async () => {
    await loadScript('/vendor/d3-array.js');
    await loadScript('/vendor/d3-geo.js');
    await loadScript('/vendor/topojson.js');
    // lakes and Canadian province lines are extras (client/data, built from Natural Earth): the map works without them
    const [us, world, lakes, provinces] = await Promise.all([getJson('/vendor/us-states.json'), getJson('/vendor/world-110m.json'), getJson('/data/lakes.json').catch(() => null), getJson('/data/ca-provinces.json').catch(() => null)]);
    const { d3, topojson } = window;
    if (!d3?.geoPath || !topojson?.feature) throw new Error('The map libraries did not load.');
    return {
      d3, topojson,
      lakes: lakes?.type === 'MultiPolygon' ? lakes : null, provinces: provinces?.type === 'MultiLineString' ? provinces : null,
      // the file is sorted by area: the largest lakes alone are enough while the globe is turning
      lakesBig: lakes?.type === 'MultiPolygon' ? { type: 'MultiPolygon', coordinates: lakes.coordinates.slice(0, 30) } : null,
      usStates: topojson.feature(us, us.objects.states), usMesh: topojson.mesh(us, us.objects.states, (a, b) => a !== b), usNation: topojson.feature(us, us.objects.nation),
      land: topojson.feature(world, world.objects.land), countries: topojson.feature(world, world.objects.countries), borders: topojson.mesh(world, world.objects.countries, (a, b) => a !== b),
    };
  })().catch((e) => { geoP = null; throw e; });
  return geoP;
}
/** finer country outlines for the North America view (optional; resolves to null if it cannot be fetched) */
export function loadGeoDetail() {
  if (!detailP) detailP = (async () => {
    const g = await loadGeo();
    const w = await getJson('/vendor/world-50m.json');
    return { countries: g.topojson.feature(w, w.objects.countries), borders: g.topojson.mesh(w, w.objects.countries, (a, b) => a !== b) };
  })().catch(() => null);
  return detailP;
}

// ---------------------------------------------------------------------------------------------------
// timetable maths (mirrors server/sim/sched.js legsOf / chainProblem and policy.js turnMinutes)
// ---------------------------------------------------------------------------------------------------
export const DAY = 1440;
export const NM_PER_MI = 0.868976;
export const mod = (x, m = DAY) => ((x % m) + m) % m;
export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const tzOf = (id) => airport(id)?.tz || 0;
export const toLocal = (utcMin, id) => mod(utcMin + tzOf(id));
export const toUtc = (localMin, id) => mod(localMin - tzOf(id));
export const blockHours = (a, b, model) => { const m = aircraft(model); return m?.speed ? (distanceMi(a, b) * NM_PER_MI) / m.speed + 0.45 : 0; };

/** scheduled minimum turn in minutes for a model after/before a leg of blockH hours */
export function turnMinutes(me, model, blockH) {
  const m = aircraft(model), tech = getStore().staticData?.techTurn || { NB: 22, WB: 50, long: 85 };
  let t = m?.cat === 'WB' ? Math.max(me?.pol?.turnWB ?? tech.WB, tech.WB) : Math.max(me?.pol?.turnNB ?? tech.NB, tech.NB);
  if (blockH > 5) t = Math.max(t, tech.long);
  return Math.round(t);
}
/** legs of a draft timetable { base, depLocal, chain, holds }: times are UTC minutes counted from the start of the operating day */
export function calcLegs(me, model, d) {
  const out = [];
  if (!d?.base || !d.chain?.length || !aircraft(model)) return out;
  let from = d.base, t = toUtc(d.depLocal ?? 420, d.base), prev = 0;
  for (let i = 0; i < d.chain.length; i++) {
    const to = d.chain[i];
    const bh = blockHours(from, to, model), block = Math.round(bh * 60);
    let turn = 0, hold = 0;
    if (i > 0) { turn = turnMinutes(me, model, Math.max(bh, prev)); hold = Math.max(0, Math.round(d.holds?.[i] || 0)); t += turn + hold; }
    out.push({ i, from, to, dep: t, arr: t + block, block, blockH: bh, turn, hold });
    t += block; from = to; prev = bh;
  }
  return out;
}
/** minutes between the starts of consecutive operating days (1440 for daily) */
export function dayGap(mask) {
  const m = (mask ?? 127) & 127;
  if (m === 127) return DAY;
  const days = []; for (let i = 0; i < 7; i++) if (m & (1 << i)) days.push(i);
  if (!days.length) return 0;
  let g = 7; for (let i = 0; i < days.length; i++) { const dd = (days[(i + 1) % days.length] - days[i] + 7) % 7 || 7; g = Math.min(g, dd); }
  return g * DAY;
}
/** why a draft cannot be flown (same wording as the server), or null. → { text, need } */
export function draftIssue(me, model, d, legs = calcLegs(me, model, d)) {
  if (!d?.chain?.length) return null;
  if (!d.base) return { text: 'needs a base airport' };
  if (d.chain[d.chain.length - 1] !== d.base) return { text: `does not return to its base ${apCode(d.base)}` };
  let from = d.base;
  for (const to of d.chain) { if (to === from) return { text: `has two stops in a row at ${apCode(to)}` }; from = to; }
  if (!legs.length) return null;
  const last = legs[legs.length - 1], need = last.arr - legs[0].dep + turnMinutes(me, model, last.blockH), gap = dayGap(d.days);
  if (!gap) return { text: 'has no operating days', need };
  if (need > gap) return { text: ((d.days ?? 127) & 127) === 127 ? `needs ${(need / 60).toFixed(1)} h but repeats every 24 h — fly it on alternate days or shorten it` : 'operating days are too close together for this rotation', need };
  return null;
}
/** can this type physically fly a leg? (range and runway only — the server also checks ETOPS, noise rules and route rights) */
export function legFit(model, a, b) {
  const m = aircraft(model), A = airport(a), B = airport(b);
  if (!m || !A || !B) return null;
  const d = distanceMi(a, b);
  if (Math.min(A.rwy, B.rwy) < m.rwy) return `${m.name} cannot use the runway at ${apCode(A.rwy < m.rwy ? a : b)}`;
  if (d * NM_PER_MI * 1.06 > m.range) return `${pairCode(a, b)} is ${Math.round(d).toLocaleString('en-US')} mi: beyond the ${Math.round(m.range / NM_PER_MI / 1.06).toLocaleString('en-US')} mi practical range`;
  return null;
}
/** legs of a tail as the server sent them, as continuous UTC minutes: [{ from, to, dep, arr, block, turn, hold }] */
export function absLegs(p) {
  return (p?.legs || []).map((l) => { const dep = l.dep + (l.day || 0) * DAY; return { from: l.from, to: l.to, dep, arr: dep + l.block, block: l.block, turn: l.turn || 0, hold: l.hold || 0 }; });
}
/** Map(pairKey → own route) */
export function routeIndex(me) { const m = new Map(); for (const r of me?.routes || []) m.set(pairKey(r.a, r.b), r); return m; }
/** flights per day of a tail averaged over the week */
export const flightsPerDay = (p) => ((p?.legs?.length || p?.chain?.length || 0) * daysN(p?.days)) / 7;
export const daysN = (mask) => { let n = 0; for (let i = 0, m = (mask ?? 127) & 127; i < 7; i++) if (m & (1 << i)) n++; return n; };
/** weekly one-way flights and seats per airport pair from the tail timetables and regional lines: Map(pairKey → { flights, seats }) */
export function pairVolumes(me) {
  const by = new Map();
  const add = (a, b, flights, seats) => { const k = pairKey(a, b); const e = by.get(k) || by.set(k, { flights: 0, seats: 0 }).get(k); e.flights += flights; e.seats += seats; };
  for (const p of me?.fleet || []) {
    if (!p.chain?.length || !p.base || p.problem) continue;
    const n = daysN(p.days); let from = p.base;
    for (const to of p.chain) { add(from, to, n, n * (p.seats || 0)); from = to; }
  }
  for (const r of me?.routes || []) for (const ln of r.reg || []) add(r.a, r.b, (ln.freq || 0) * 2, (ln.freq || 0) * 2 * (Number(String(ln.model).slice(1)) || 0));
  return by;
}

const MAKERS = /^(Boeing|McDonnell Douglas|Douglas|Lockheed|Airbus|Fokker|British Aerospace|BAe|BAC|Embraer|Bombardier|Canadair|de Havilland Canada|Aérospatiale|Aerospatiale)\s+/;
/** aircraft name without the manufacturer: "727-200 Advanced" */
export const shortModel = (id) => {
  const n = aircraft(id)?.name; if (!n) return id || '';
  const s = n.replace(MAKERS, '');
  // names that are only a number without the maker ("Fokker 100", "Fokker 70", "BAe 146-200") keep a short maker prefix
  if (/^\d/.test(s) && !/^(7[0-9]7|3[0-9]0|2[0-9]0)\b/.test(s)) { const mk = n.match(MAKERS)?.[1] || ''; const abbr = { 'British Aerospace': 'BAe', 'McDonnell Douglas': 'MD', 'de Havilland Canada': 'DHC' }[mk] || mk; return `${abbr} ${s}`; }
  return s;
};
export const STATION_LABEL = { hub: 'hub', focus: 'focus city', station: 'station' };
/** own stations sorted by daily departures: [[id, station]] */
export const stationsByDeps = (me) => Object.entries(me?.stations || {}).sort((a, b) => (b[1].deps || 0) - (a[1].deps || 0) || a[0].localeCompare(b[0]));
/** the station a new rotation should default to: busiest hub, else focus city, else busiest station, else the HQ city */
export function defaultBase(me) {
  const s = stationsByDeps(me);
  return (s.find(([, x]) => x.type === 'hub') || s.find(([, x]) => x.type === 'focus') || s[0] || [me?.home || null])[0];
}

// ---------------------------------------------------------------------------------------------------
// colours for canvas work (read from the CSS tokens so both themes work)
// ---------------------------------------------------------------------------------------------------
export function cssVars(el, names) {
  const cs = getComputedStyle(el || document.documentElement), out = {};
  for (const n of names) out[n] = cs.getPropertyValue(n).trim();
  return out;
}
export function rgbOf(color) {
  const s = String(color || '').trim();
  let m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) return m[1].split('').map((c) => parseInt(c + c, 16));
  m = /^#([0-9a-f]{6})/i.exec(s);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = /rgba?\(([^)]+)\)/.exec(s);
  if (m) return m[1].split(/[, /]+/).slice(0, 3).map(Number);
  return [128, 128, 128];
}
export function mixRgb(a, b, t) { const k = Math.max(0, Math.min(1, t)); return `rgb(${Math.round(a[0] + (b[0] - a[0]) * k)},${Math.round(a[1] + (b[1] - a[1]) * k)},${Math.round(a[2] + (b[2] - a[2]) * k)})`; }
export const rgba = (c, alpha) => `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;

// ---------------------------------------------------------------------------------------------------
// small shared pieces
// ---------------------------------------------------------------------------------------------------
/** TimeInput: minutes of day ↔ <input type="time">. props: value (minutes), onChange(minutes), small, step (minutes), label (aria), tip (hover tooltip) */
export function TimeInput({ value, onChange, small, step = 1, label, disabled, class: cls, style, tip }) {
  return html`<input type="time" class=${cx('input mono nsf-time', small && 'sm', cls)} style=${style} aria-label=${label} data-tip=${tip || undefined} disabled=${!!disabled} step=${step * 60}
    value=${value == null ? '' : hhmm(value)} onChange=${(e) => { const m = /^(\d\d):(\d\d)/.exec(e.target.value); if (m) onChange?.(Number(m[1]) * 60 + Number(m[2])); }} />`;
}

/**
 * DayBar: 24 hours of one aircraft as a thin bar with its flights as blocks, in the local time of `base`, starting at 04:00.
 * props: legs [{dep, arr}] (UTC minutes, continuous), base (airport id), tone ('sel' for the orange selected tail), problem, tip (tooltip text)
 */
export function DayBar({ legs, base, tone, problem, tip }) {
  const start = 240, tz = tzOf(base);
  const blocks = [];
  for (const l of legs || []) {
    const a = mod(l.dep + tz - start) / DAY, w = Math.max(0.004, (l.arr - l.dep) / DAY);
    if (a + w <= 1) blocks.push([a, w]); else { blocks.push([a, 1 - a]); blocks.push([0, Math.min(1, a + w - 1)]); }
  }
  return html`<div class=${cx('nsf-daybar', tone, problem && 'problem')} aria-hidden="true" data-tip=${tip || undefined}>
    ${blocks.map(([a, w], i) => html`<i key=${i} style=${{ left: (a * 100).toFixed(2) + '%', width: (w * 100).toFixed(2) + '%' }}></i>`)}
  </div>`;
}

/** Hook: run an async loader whenever `stamp` changes. → { data, error, loading } (keeps the previous data while reloading) */
export function useLoad(fn, stamp) {
  const [s, setS] = useState({ data: null, error: null, loading: true, stamp: null });
  useEffect(() => {
    let live = true;
    setS((x) => ({ ...x, loading: true }));
    Promise.resolve().then(fn).then((data) => { if (live) setS({ data, error: null, loading: false, stamp }); }, (e) => { if (live) setS({ data: null, error: e?.message || String(e), loading: false, stamp }); });
    return () => { live = false; };
  }, [stamp]);
  return s;
}

/** "+1" style day marker for a local time that falls on a later (or earlier) calendar day than the rotation's first departure */
export function dayMark(utcCont, apId, dep0Utc, baseId) {
  const d = Math.floor((utcCont + tzOf(apId)) / DAY) - Math.floor((dep0Utc + tzOf(baseId)) / DAY);
  return d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '';
}
