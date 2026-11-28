// Network: the map of hubs and spokes with the fleet panel beside it. Selecting a tail opens its timetable editor
// (base, first departure, operating days, the chain of airports with holds) and draws its day on the map in orange.
// Deep links: go('network', airportId) · go('network', 'tail', planeId) · go('network', 'route', routeId)
import { html, useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from '/vendor/preact.mjs';
import { api, go, href, local, money, usd, pct, num, hhmm, durMin, dateOf, airport, aircraft, airports, distanceMi, daysMaskLabel, getTheme, plural, clamp, apCode, apCodeAlt, pairCode, airlineCode, useCodeMode, getStore, yearOf, tOf, toast } from '../lib.js';
import { cx, Panel, Btn, Badge, Code, Select, NumberField, AirportPicker, EmptyState, Spinner, confirmDialog, tip as tipText, showTip, hideTip, Info, airlineTip } from '../ui.js';
import { gloss } from '../glossary.js';
import { draftFlow, undoDraft } from './_draft.js';
import { PlaneIcon, planeTip, planeClass, PLANE_CLASS } from '../gfx.js';
import { loadGeo, loadGeoDetail, DAY, pairKey, tzOf, toLocal, toUtc, calcLegs, draftIssue, legFit, absLegs, routeIndex, pairVolumes, daysN, shortModel, STATION_LABEL, stationsByDeps, defaultBase, cssVars, rgbOf, mixRgb, rgba, TimeInput, DayBar, useLoad, useCss, dayMark, turnMinutes } from './_nsf.js';

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const HOME = new Set(['US', 'CA']);

// =====================================================================================================
// hover text for map objects and stations (built only for the one thing under the pointer)
// =====================================================================================================
/** is the airport slot-controlled this year? (mirrors rules.js slotControlled; an own station carries the server's answer) */
function slotCtl(a, t) {
  if (!a?.slot) return false;
  const R = getStore().staticData?.history?.regulation || {}, y = yearOf(t);
  if (a.id === 'ORD') return y < (R.ordSlotsEnd ?? 2002);
  if (a.id === 'EWR') return y >= (R.ewrSlots?.[0] ?? 2008) && y <= (R.ewrSlots?.[1] ?? 2016);
  return true;
}
/** does a carrier of flag `ctry` need bilateral rights to fly there this year? (mirrors rules.js needsRights) */
function rightsNeeded(ctry, a, t) {
  if (!a || a.ctry === ctry) return false;
  const H = getStore().staticData?.history || {};
  if (HOME.has(a.ctry)) { const [y, m] = String(H.regulation?.transborderOpen ?? '1995-02').split('-').map(Number); return t < tOf(y, (m || 1) - 1); }
  if (a.slot) return true;
  const open = (ctry === 'CA' ? H.openSkiesCA : H.openSkies)?.[a.ctry];
  return open == null ? true : yearOf(t) < open;
}
const perDay = (v) => num(v, v < 10 && v % 1 ? 1 : 0);
/** the other airlines at an airport, from their public records: ["Rocky Mountain (hub) 12/day", …], busiest first */
function othersAt(id, st, me) {
  const out = [];
  for (const al of st.airlines || []) {
    if (al.dead || al.id === me.id) continue;
    const hub = (al.hubs || []).find((h) => h.id === id);
    let f = 0; for (const m of al.map || []) if (m[0] === id || m[1] === id) f += m[2] || 0;
    if (hub || f > 0) out.push([f, `${al.name}${hub ? ` (${STATION_LABEL[hub.type] || hub.type})` : ''}${f > 0 ? ` ${perDay(f / 7)}/day` : ''}`]);
  }
  return out.sort((x, y) => y[0] - x[0]).map((x) => x[1]);
}
/** an airport on the map: what it is, what is scarce there, who is there, what you have there */
function mapAirportTip(id, st, me) {
  const a = airport(id); if (!a) return '';
  const s = me.stations?.[id], t = st.game?.t ?? 0;
  const slot = s ? !!s.slotControlled : slotCtl(a, t), needR = s ? !!s.needsRights : rightsNeeded(me.ctry, a, t), here = othersAt(id, st, me);
  const scarce = [slot && 'slot-controlled (a slot per daily departure)', a.con && 'gate-constrained (a finite pool of gates)', needR && 'bilateral rights needed (one per daily round trip)'].filter(Boolean).join(' · ');
  return tipText(`${apCode(id)} · ${a.city}${a.sub ? `, ${a.sub}` : ''}`, [apCodeAlt(id), a.name].filter(Boolean).join(' · '),
    scarce && scarce[0].toUpperCase() + scarce.slice(1) + '.',
    here.length > 0 && `Also here: ${here.slice(0, 3).join(' · ')}${here.length > 3 ? ` +${here.length - 3}` : ''}.`,
    a.od > 0 && [HOME.has(a.ctry) ? 'Passengers a year' : 'Passengers a year, North America', `${num(a.od, a.od < 10 ? 1 : 0)} M`],
    ['You', s ? `${STATION_LABEL[s.type] || s.type} · ${perDay(s.deps || 0)} dep/day` : 'not served'],
    s && ['Gates', s.constrained ? `${num(s.gates || 0)} held · peak ${num(s.need)}` : `peak ${num(s.need)} · leased as needed`],
    slot && (s || me.slots?.[id] > 0) && ['Slots held', num(s ? s.slots : me.slots[id])],
    needR && (s || me.rights?.[id] > 0) && ['Daily rights held', num(s ? s.rights : me.rights[id])],
    s?.lounge > 0 && ['Lounge', `${num(s.lounge)} seats`],
    { note: s ? 'Click for the station card: schedule, round trips, hub status.' : 'Click for the airport card: add a round trip, or make it a hub.' });
}
/** your flights between two airports (both directions), from every tail except the one being edited: [{ from, to, dep, arr (local, minutes), reg, model, days }] sorted by departure */
function routeFlights(me, a, b, exceptId) {
  const out = [];
  for (const q of me.fleet || []) {
    if (q.id === exceptId || !q.legs?.length || q.status === 'sold') continue;
    for (const l of q.legs) if ((l.from === a && l.to === b) || (l.from === b && l.to === a)) out.push({ from: l.from, to: l.to, dep: toLocal(l.dep, l.from), arr: toLocal(l.dep + l.block, l.to), reg: q.reg, model: q.model, days: q.days ?? 127 });
  }
  return out.sort((x, y) => (x.from === a ? 0 : 1) - (y.from === a ? 0 : 1) || x.dep - y.dep);
}
/**
 * While a tail is being edited: what adding this airport as the next stop would do — the proposed departure and arrival (and the flight
 * back to base if it is not already there), with every flight you already have on that route, so the times can be spread or banked.
 */
/**
 * While a tail is being edited: what adding this airport as the next stop would do — the proposed departure and arrival (and the flight
 * back to base if it is not already there) — and what you already fly on that route, grouped by direction. Short rows: the tip is narrow.
 */
function stopPreviewTip(me, p, draft, id) {
  if (!p || !draft?.base || !airport(id)) return null;
  const last = draft.chain.length ? draft.chain[draft.chain.length - 1] : draft.base;
  const A = airport(id), span = (l, from, to) => `${hhmm(toLocal(l.dep, from))}–${hhmm(toLocal(l.arr, to))}`;
  if (id === last) return tipText(`${p.reg} is at ${apCode(id)} already`, 'The next stop has to be a different airport.');
  const fit = legFit(p.model, last, id);
  const next = { ...draft, chain: [...draft.chain, id], holds: [...draft.holds, 0] };
  if (id !== draft.base) { next.chain.push(draft.base); next.holds.push(0); }
  const legs = calcLegs(me, p.model, next), out = legs[draft.chain.length], back = id !== draft.base ? legs[draft.chain.length + 1] : null;
  const issue = draftIssue(me, p.model, next, legs);
  // every flight on the route: the other aircraft as saved, and this one as its draft stands (it may already fly the route earlier in the day)
  const own = calcLegs(me, p.model, draft).filter((l) => (l.from === last && l.to === id) || (l.from === id && l.to === last)).map((l) => ({ from: l.from, to: l.to, dep: toLocal(l.dep, l.from), arr: toLocal(l.arr, l.to), reg: p.reg, model: p.model, days: draft.days ?? 127, self: true }));
  const mine = [...routeFlights(me, last, id, p.id), ...own];
  const parts = [`${A.city} · ${num(distanceMi(last, id))} mi${out && !fit ? ` · ${durMin(out.block)}` : ''}`];
  if (fit) parts.push({ warn: `${shortModel(p.model)} cannot fly it: ${fit}.` });
  else if (out) {
    parts.push([`Proposed ${apCode(last)}→${apCode(id)}`, span(out, last, id)]);
    if (back) parts.push([`Back ${apCode(id)}→${apCode(draft.base)}`, span(back, id, draft.base)]);
    if (issue) parts.push({ warn: `The day would be too long: it ${issue.text}.` });
    else parts.push(['Length of the day', durMin(legs[legs.length - 1].arr - legs[0].dep)]);
  }
  const row = (f) => [`${hhmm(f.dep)}–${hhmm(f.arr)}`, `${f.self ? 'this aircraft' : f.reg}${!f.self && f.model !== p.model ? ` · ${shortModel(f.model)}` : ''}${f.days !== 127 ? ` · ${daysMaskLabel(f.days)}` : ''}`];
  for (const [x, y] of [[last, id], [id, last]]) {
    const dir = mine.filter((f) => f.from === x && f.to === y).sort((m, n) => m.dep - n.dep);
    if (!dir.length) continue;
    parts.push(`Already flying ${apCode(x)}→${apCode(y)}`);
    for (const f of dir.slice(0, 6)) parts.push(row(f));
    if (dir.length > 6) parts.push(`and ${dir.length - 6} more`);
  }
  if (!mine.length) parts.push(`No flights of yours on ${pairCode(last, id)} yet.`);
  const reg = (me.routes || []).find((r) => (r.a === last && r.b === id) || (r.a === id && r.b === last))?.reg?.filter((x) => x.freq > 0) || [];
  if (reg.length) parts.push(['Regional partner', `${num(reg.reduce((t, x) => t + x.freq, 0))} round trips a week`]);
  // a line about the airport itself, instead of its full card
  const st = me.stations?.[id], scarce = [A.slot && 'slots', A.con && 'gates'].filter(Boolean);
  parts.push({ note: [`Local times, before any hold.`, st ? `You: ${STATION_LABEL[st.type] || st.type}, ${perDay(st.deps || 0)} dep/day.` : null, scarce.length ? `Limited ${scarce.join(' and ')} here.` : null].filter(Boolean).join(' ') });
  return tipText(`${p.reg} · next stop ${apCode(id)}?`, ...parts);
}

/** one of your routes on the map: what is scheduled and how it did last month */
function mapRouteTip(rt, st) {
  if (!rt) return '';
  const r = rt.r, s = r.stat && !r.stat.idle ? r.stat : null, cap = st.world?.rm?.lf;
  return tipText(`${pairCode(r.a, r.b)} · ${num(r.d)} mi`, `${airport(r.a)?.city || apCode(r.a)} – ${airport(r.b)?.city || apCode(r.b)}`,
    !s && 'No results yet: the figures appear after the first month it flies.',
    ['Round trips a week', rt.flights ? num(rt.flights / 2, rt.flights % 2 ? 1 : 0) : 'nothing scheduled'],
    rt.seats > 0 && ['Seats a week, each way', num(rt.seats / 2)],
    s && ['Load factor', `${pct(s.lf)}${cap ? ` · ceiling ${pct(cap)}` : ''}`],
    s && ['Contribution profit, a month', money(s.profit)],
    s && s.fareL != null && ['Your leisure fare', usd(s.fareL)], s && s.fareB != null && ['Your business fare', usd(s.fareB)],
    s && s.share != null && ['Your market share', pct(s.share)], s && s.roiShare != null && ['Rest of Industry’s share', pct(s.roiShare)],
    s && s.competitors > 0 && ['Other airlines here', num(s.competitors)],
    { note: 'Click for the route card: add or remove a round trip, open the route.' });
}
/** one aircraft: what it is in a line, then this tail's own facts (age, cabin, ownership, next heavy check, timetable) */
function tailTip(p, g) {
  const has = p.chain?.length > 0, m = aircraft(p.model);
  return tipText(`${p.reg} · ${m?.name || p.model}`, m ? `${PLANE_CLASS[planeClass(m)]} · ${num(m.seats)} seats typical · ${num(m.range)} mi range${m.stage === 2 ? ` · Stage 2${p.hush ? ', hush-kitted' : ''}` : ''}.` : null,
    ['Age', `${num(p.age, 1)} years`],
    ['Cabin', `${p.cfgLabel || '—'} · ${num(p.seats)} seats`],
    ['Held', p.own === 'lease' ? `leased${p.lease?.endT != null ? ` to ${dateOf(p.lease.endT)}` : ''}` : `owned · worth ${money(p.value)}`],
    p.own === 'lease' && p.lease?.rent && ['Rent', `${money(p.lease.rent)} a month`],
    p.checkT != null && ['Next heavy check', `${dateOf(p.checkT)}${p.checkCost ? ` · ${money(p.checkCost)}` : ''}`],
    ['Timetable', has ? `${plural('flight', p.legs?.length || p.chain.length)} · ${num(p.blockDay, 1)} h a day` : 'idle (a spare)'],
    has && ['Base', apCode(p.base)],
    p.problem && { warn: `Not flying: its timetable ${p.problem}.` },
    p.status && p.status !== 'active' && { warn: p.status === 'check' ? 'In heavy check this month.' : `Status: ${p.status}.` },
    g && p.checkT != null && p.checkT - g.t <= 12 && p.checkT >= g.t && { note: `Heavy check in ${plural('month', p.checkT - g.t)}: the aircraft is out for that month and a spare of the type or a sister type covers it.` });
}

// =====================================================================================================
// the map (canvas)
// =====================================================================================================
const MAP_TOKENS = ['--bg', '--surface', '--surface-2', '--surface-3', '--border', '--border-strong', '--text', '--text-2', '--muted', '--accent', '--accent-2', '--s-other', '--mono',
  '--nsf-sea', '--nsf-land', '--nsf-land-home', '--nsf-coast', '--nsf-seq-lo', '--nsf-seq-hi', '--nsf-div-neg', '--nsf-div-mid', '--nsf-div-pos'];

// ---- level of detail: how big an airport's dot is and from which map scale it shows.
// "Map scale" S = zoom × projection scale (pixels per radian): about 300 with the whole globe in view, 1,000 for the US, 4,000+ zoomed into a region.
const HUB_STEP = { L: 0.9, M: 0.35, S: 0, N: -0.25 };   // a visible step in dot size per FAA hub class
const HUB_BOOST = { L: 0.5, M: 0.15, S: 0, N: -0.2 };
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** opacity of something that starts to appear at scale s0 and is fully there at s1 (s0 = 0: always shown) */
const fadeIn = (S, s0, s1) => (s0 <= 0 ? 1 : smooth((S - s0) / (s1 - s0)));
const FOREIGN_X = 6;        // an airport outside the US and Canada only counts its North America traffic in `od`: scale it up for the map
const GATEWAY_OD = 4;       // a foreign airport with this much (raw) traffic, or of hub class L, is a major gateway: never fades
const FOREIGN_FADE = 526;   // the scale below which the very smallest foreign airports start to fade (a little above "whole globe in view")
const FOREIGN_MIN_OD = 0.3; // raw od at (and under) which a foreign airport counts as "the smallest"
/**
 * How an airport is drawn: dot radius and the map scales at which its dot (s0…s1) and its label (l0…l1) fade in.
 * The ranking is a display importance, not the raw `od`: for airports outside the US and Canada `od` is only their traffic
 * to and from North America, so London would rank like a small US city. Foreign airports therefore count od × FOREIGN_X
 * (capped at the largest domestic airport) with a floor of a medium US hub; major gateways never fade and keep their labels;
 * every foreign airport is fully there at the default globe zoom (ctx.home) and closer, and only the smallest fade once the
 * whole globe is in view.  ctx = { maxDom, medHub, home }
 */
function airportLod(a, ctx) {
  const raw = Math.max(0.01, a.od || 0.01), foreign = !HOME.has(a.ctry);
  const od = foreign ? Math.min(ctx.maxDom, Math.max(raw * FOREIGN_X, ctx.medHub)) : raw;
  const step = foreign ? Math.max(HUB_STEP[a.hub] ?? 0, HUB_STEP.M) : HUB_STEP[a.hub] ?? 0;
  const r = clamp(1.15 + 0.52 * Math.sqrt(od) + step, 1.1, 6);
  const imp = Math.log10(od) + (HUB_BOOST[a.hub] ?? 0);                       // about −2.2 (tiny) … 2.3 (the largest hubs)
  if (!foreign) {
    const s0 = imp >= 1.1 ? 0 : Math.min(2800, 500 + ((1.1 - imp) / 2.6) * 2300); // large airports always; the rest fade in as you zoom
    const l0 = s0 ? s0 * 1.2 + 120 : 0;                                         // labels arrive a little after their dots
    return { r, od, s0, s1: s0 * 1.5, l0, l1: l0 * 1.45 };
  }
  if (a.hub === 'L' || raw >= GATEWAY_OD) return { r, od, s0: 0, s1: 0, l0: 0, l1: 0, foreign: true, gateway: true };
  // the rest are graded by their own traffic (the floor above only sets how they rank and how big the dot is)
  const lo = Math.log10(FOREIGN_MIN_OD * FOREIGN_X), hi = 1.1 - (HUB_BOOST.M ?? 0);
  const t = clamp((hi - Math.log10(raw * FOREIGN_X)) / (hi - lo), 0, 1);
  const s0 = Math.min(FOREIGN_FADE * t, (0.8 * ctx.home) / 1.5);            // fully drawn by 80% of the default zoom at the latest
  const l0 = Math.min(s0 * 1.2 + 200, (0.85 * ctx.home) / 1.45);              // …and so is its label
  return { r, od, s0, s1: s0 * 1.5, l0, l1: l0 * 1.45, foreign: true };
}
/** how far (degrees) the centre of the globe is from North America */
const offHome = (rot) => { const a = unitVec(rot.lon, rot.lat), b = unitVec(NA_CENTER.lon, NA_CENTER.lat); return Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)) / RAD; };
const CELL = 6; // label collision grid, pixels

// ---- globe maths. The globe is an orthographic view centred on (lon, lat): points and arcs are kept as unit vectors and
// projected by hand (three dot products each), so rotating only re-projects numbers; d3-geo is used for the outlines, which need clipping.
const RAD = Math.PI / 180;
const NA_CENTER = { lon: -97, lat: 39 };
const unitVec = (lon, lat) => { const l = lon * RAD, p = lat * RAD, c = Math.cos(p); return [c * Math.cos(l), c * Math.sin(l), Math.sin(p)]; };
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const CAPS = new WeakMap();
/** the spherical cap (centre as a unit vector, angular radius) that contains a GeoJSON feature or a coordinates array; computed once */
function capOf(obj) {
  let cap = CAPS.get(obj);
  if (cap) return cap;
  const coords = obj.geometry ? obj.geometry.coordinates : obj;
  let sx = 0, sy = 0, sz = 0, i = 0, min = 1;
  const each = (c, f) => { if (typeof c[0] === 'number') { if (i++ % 3 === 0) f(c); } else for (let j = 0; j < c.length; j++) each(c[j], f); }; // every third point is plenty
  each(coords, (c) => { const l = c[0] * RAD, p = c[1] * RAD, cp = Math.cos(p); sx += cp * Math.cos(l); sy += cp * Math.sin(l); sz += Math.sin(p); });
  const n = Math.hypot(sx, sy, sz) || 1; sx /= n; sy /= n; sz /= n; i = 0;
  each(coords, (c) => { const l = c[0] * RAD, p = c[1] * RAD, cp = Math.cos(p), d = cp * Math.cos(l) * sx + cp * Math.sin(l) * sy + Math.sin(p) * sz; if (d < min) min = d; });
  cap = { x: sx, y: sy, z: sz, rad: Math.acos(clamp(min, -1, 1)) + 0.03 };
  CAPS.set(obj, cap);
  return cap;
}
/** trace a projected arc { xy, dz, m } into a canvas context or Path2D; dz > 0 means "on the visible side", so arcs are cut at the horizon */
function trace(path, arc, stride, jump) {
  const xy = arc.xy, dz = arc.dz, m = arc.m;
  let px = 0, py = 0, pd = -1;
  for (let i = 0; ; i = Math.min(m - 1, i + stride)) {
    const x = xy[2 * i], y = xy[2 * i + 1], d = dz[i];
    if (i === 0 || Math.abs(x - px) > jump) { if (d > 0) path.moveTo(x, y); }
    else if (pd > 0 && d > 0) path.lineTo(x, y);
    else if (pd > 0) { const t = pd / (pd - d); path.lineTo(px + (x - px) * t, py + (y - py) * t); }
    else if (d > 0) { const t = pd / (pd - d); path.moveTo(px + (x - px) * t, py + (y - py) * t); path.lineTo(x, y); }
    px = x; py = y; pd = d;
    if (i === m - 1) break;
  }
}

function NetMap({ st, me, tailLegs, tailCtx, selAp, selRoute, focus, onAirport, onRoute, popover }) {
  const wrap = useRef(null), canvas = useRef(null), pop = useRef(null), raf = useRef(0), drag = useRef(null), hoverKey = useRef('');
  const tf = useRef({ k: 1, x: 0, y: 0 });       // zoom and pan of the drawing (on the globe the pan follows from the zoom: it scales about the centre)
  const rot = useRef({ lon: NA_CENTER.lon, lat: NA_CENTER.lat }); // where the globe is centred
  const moving = useRef(false), zooming = useRef(false), settleT = useRef(0), anim = useRef(0), inited = useRef(''), drawRef = useRef(null), prevSel = useRef({});
  const tok = useRef(null);      // colours read from the CSS tokens, refreshed when the theme changes
  const grid = useRef(null);     // label collision grid, reused between frames
  const [geo, setGeo] = useState(null);
  const [detail, setDetail] = useState(null);
  const [err, setErr] = useState(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  // full screen: the map fills the window (and asks the browser for real full screen where it is allowed); Esc or the button brings it back
  const [full, setFullRaw] = useState(false);
  const setFull = (on) => {
    setFullRaw(on);
    try { if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.()?.catch?.(() => {}); else if (!on && document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {}); } catch { /* the window-filling view works without it */ }
  };
  useEffect(() => {
    if (!full) return undefined;
    const key = (e) => { if (e.key === 'Escape' && !document.querySelector('.overlay')) setFull(false); };
    const fs = () => { if (!document.fullscreenElement) setFullRaw(false); };
    document.addEventListener('keydown', key); document.addEventListener('fullscreenchange', fs);
    document.documentElement.classList.add('nsf-map-open');
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', fs); document.documentElement.classList.remove('nsf-map-open'); };
  }, [full]);
  useEffect(() => () => { try { if (document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {}); } catch { /* ignore */ } }, []);
  const [view, setViewRaw] = useState(() => (local.get('nsf.map.proj') === 'flat' ? 'flat' : 'globe'));
  const [opt, setOptRaw] = useState(() => ({ small: true, rivals: true, limits: false, color: 'lf', width: 'seats', ...(local.get('nsf.map.opt') || {}) }));
  const [hidden, setHidden] = useState(() => new Set());
  const hovT = useRef({ text: '', x: 0, y: 0 });   // tooltip of the map object under the pointer: text is built once per object
  const theme = getTheme();
  const codes = useCodeMode(); // labels and tooltips show IATA or ICAO codes; everything is keyed by the IATA id
  const setOpt = (patch) => setOptRaw((o) => { const n = { ...o, ...patch }; local.set('nsf.map.opt', n); return n; });
  const setView = (v) => { local.set('nsf.map.proj', v); cancelAnimationFrame(anim.current); moving.current = false; setViewRaw(v); };

  useEffect(() => { let live = true; loadGeo().then((g) => { if (live) setGeo(g); loadGeoDetail().then((d) => { if (live && d) setDetail(d); }); }, (e) => { if (live) setErr(e.message); }); return () => { live = false; }; }, []);
  useLayoutEffect(() => {
    const el = wrap.current; if (!el) return undefined;
    const read = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(read); ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ---- the scene: projection, airports and arc samples. Rebuilt only when the view, the size or the airport list changes.
  const nAirports = airports().length;
  const scene = useMemo(() => {
    if (!geo || size.w < 60 || size.h < 60) return null;
    const { d3 } = geo, { w, h } = size, pad = 16, flat = view === 'flat';
    const sc = { view, flat, w, h, cx: w / 2, cy: flat ? h / 2 : h / 2 + 12, rec: new Map(), aps: [], arcs: new Map(), poseId: 0, pose: null, outKey: '', tier: 0, jump: flat ? w / 2 : Infinity, geo, detail };
    const pather = (proj) => { const path = d3.geoPath(proj); return (obj) => { const p = new Path2D(); if (obj) path.context(p)(obj); path.context(null); return p; }; };
    if (flat) {
      const proj = d3.geoConicEqualArea().parallels([29.5, 45.5]).rotate([96, 0]);
      proj.fitExtent([[pad, pad + 30], [w - pad, h - pad]], { type: 'MultiPoint', coordinates: me.ctry === 'CA' ? [[-126, 30], [-66, 26], [-136, 59], [-53, 47], [-97, 25]] : [[-124.5, 31], [-66.5, 26], [-126, 50.5], [-62, 48], [-97, 24.5], [-80, 24.8]] });
      sc.proj = proj; sc.scale0 = proj.scale();
      const p2 = pather(proj), src = detail || geo;
      const feats = src.countries.features.filter((f) => f.id !== '010'); // Antarctica only adds a smear to a conic map
      const usFeats = geo.usNation.type === 'FeatureCollection' ? geo.usNation.features : [geo.usNation];
      sc.land = p2({ type: 'FeatureCollection', features: feats.filter((f) => f.id !== '840' && f.id !== '124') });
      sc.home = p2({ type: 'FeatureCollection', features: [...feats.filter((f) => f.id === '124'), ...usFeats] });
      sc.under = p2({ type: 'FeatureCollection', features: feats.filter((f) => f.id === '840') }); // hides slivers where the two outline sets meet
      sc.borders = p2(src.borders); sc.states = p2(geo.usMesh);
      sc.lakes = geo.lakes ? p2(geo.lakes) : null; sc.provinces = geo.provinces ? p2(geo.provinces) : null;
    } else {
      sc.scale0 = Math.max(80, Math.min(w - 2 * pad, h - 56) / 2);       // globe radius at zoom 1: the whole sphere fits
      sc.proj = d3.geoOrthographic().scale(sc.scale0).translate([sc.cx, sc.cy]).clipAngle(90).precision(0.6);
      sc.p2 = pather(sc.proj);
      sc.kHome = clamp(Math.min((w * 0.84) / (0.78 * sc.scale0), (h * 0.8) / (0.46 * sc.scale0)), 1, 8); // the lower 48 fill the frame
    }
    // display importance (see airportLod): what the ranking is measured against, and the scale of the default view
    const domOd = airports().filter((a) => HOME.has(a.ctry)), medOd = domOd.filter((a) => a.hub === 'M').map((a) => a.od || 0).sort((p, q) => p - q);
    const lodCtx = { maxDom: Math.max(1, ...domOd.map((a) => a.od || 0)), medHub: medOd.length ? medOd[medOd.length >> 1] : 8, home: flat ? sc.scale0 : sc.scale0 * sc.kHome };
    for (const a of airports()) {
      let x = 0, y = 0;
      if (flat) { const p = sc.proj([a.lon, a.lat]); if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue; x = p[0]; y = p[1]; }
      const rec = { id: a.id, x, y, z: 1, vis: 1, v: flat ? null : unitVec(a.lon, a.lat), mark: a.slot ? 2 : a.con ? 1 : 0, ...airportLod(a, lodCtx) }; // rec.od = display importance
      sc.rec.set(a.id, rec); sc.aps.push(rec);
    }
    sc.aps.sort((a, b) => a.s0 - b.s0 || b.od - a.od); // most important first: a frame stops at the first airport that is still invisible
    /** great-circle samples between two airports as unit vectors (independent of the view), with room for their projection */
    sc.arcRec = (a, b) => {
      const key = pairKey(a, b); let arc = sc.arcs.get(key);
      if (arc !== undefined) return arc;
      const A = airport(a), B = airport(b); arc = null;
      if (A && B && sc.rec.has(a) && sc.rec.has(b)) {
        const m = clamp(Math.ceil(distanceMi(A, B) / 110), 2, 48) + 1, va = unitVec(A.lon, A.lat), vb = unitVec(B.lon, B.lat);
        const om = Math.acos(clamp(va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2], -1, 1)), so = Math.sin(om), vec = new Float32Array(3 * m);
        for (let i = 0; i < m; i++) { const t = i / (m - 1), s0 = so > 1e-6 ? Math.sin((1 - t) * om) / so : 1 - t, s1 = so > 1e-6 ? Math.sin(t * om) / so : t; vec[3 * i] = va[0] * s0 + vb[0] * s1; vec[3 * i + 1] = va[1] * s0 + vb[1] * s1; vec[3 * i + 2] = va[2] * s0 + vb[2] * s1; }
        arc = { vec, xy: new Float32Array(2 * m), dz: new Float32Array(m), m, pose: -1 };
        if (flat) { // a flat map never changes: project once
          for (let i = 0; i < m; i++) { const p = sc.proj([Math.atan2(vec[3 * i + 1], vec[3 * i]) / RAD, Math.asin(clamp(vec[3 * i + 2], -1, 1)) / RAD]); if (p && Number.isFinite(p[0])) { arc.xy[2 * i] = p[0]; arc.xy[2 * i + 1] = p[1]; arc.dz[i] = 1; } else arc.dz[i] = -1; }
          arc.pose = 0;
        }
      }
      sc.arcs.set(key, arc);
      return arc;
    };
    /** bring an arc's projected points up to date with the globe's rotation (three dot products a point, no allocation) */
    sc.sync = (arc) => {
      if (arc.pose === sc.poseId) return arc;
      arc.pose = sc.poseId;
      const P = sc.pose, v = arc.vec, xy = arc.xy, dz = arc.dz, R = sc.scale0;
      for (let i = 0, j = 0; i < arc.m; i++, j += 3) { const X = v[j], Y = v[j + 1], Z = v[j + 2]; xy[2 * i] = sc.cx + R * (X * P.e0 + Y * P.e1); xy[2 * i + 1] = sc.cy - R * (X * P.n0 + Y * P.n1 + Z * P.n2); dz[i] = X * P.c0 + Y * P.c1 + Z * P.c2; }
      return arc;
    };
    return sc;
  }, [geo, detail, view, size.w, size.h, me.ctry, nAirports]);

  /** globe only: project the airports for the current rotation and (re)build the outlines at the wanted quality */
  const poseGlobe = (sc, quality) => {
    const { lon, lat } = rot.current;
    const P = sc.pose || (sc.pose = { lon: NaN, lat: NaN });
    if (P.lon !== lon || P.lat !== lat) {
      const l = lon * RAD, p = lat * RAD, cl = Math.cos(l), sl = Math.sin(l), cp = Math.cos(p), sp = Math.sin(p);
      P.lon = lon; P.lat = lat; P.e0 = -sl; P.e1 = cl; P.n0 = -sp * cl; P.n1 = -sp * sl; P.n2 = cp; P.c0 = cp * cl; P.c1 = cp * sl; P.c2 = sp;
      sc.poseId++;
      const R = sc.scale0;
      for (let i = 0; i < sc.aps.length; i++) { const a = sc.aps[i], v = a.v; a.x = sc.cx + R * (v[0] * P.e0 + v[1] * P.e1); a.y = sc.cy - R * (v[0] * P.n0 + v[1] * P.n1 + v[2] * P.n2); a.z = v[0] * P.c0 + v[1] * P.c1 + v[2] * P.c2; a.vis = a.z > 0.015 ? 1 : 0; }
    }
    // outlines: light ones while the globe is turning, full detail once it rests (finer coastlines and state lines when zoomed in)
    if (!zooming.current || !sc.outKey) { sc.tier = tf.current.k * sc.scale0 >= 620 ? 1 : 0; sc.zb = sc.tier ? Math.round(Math.log2(tf.current.k) * 2) : 0; } // while the wheel turns the outlines are only scaled
    const key = `${sc.poseId}|${quality}|${sc.tier}|${quality === 'full' ? sc.zb : 0}`;
    if (key === sc.outKey) return;
    if (quality === 'fast' && sc.outKey && sc.outKey.split('|')[0] === String(sc.poseId)) return; // already drawn for this rotation in better quality
    sc.outKey = key;
    const g = sc.geo, full = quality === 'full', fine = full && sc.tier === 1 && sc.detail, p2 = sc.p2;
    const isHome = (f) => f.id === '840' || f.id === '124', notHome = (f) => !isHome(f);
    sc.proj.rotate([-lon, -lat]);
    sc.under = null;
    if (fine) {
      // zoomed in and at rest: fine coastlines, but only for what is near the view (the rest keeps the light outlines until the next rest)
      const reach = Math.asin(Math.min(1, Math.hypot(sc.w, sc.h) / 2 / (sc.scale0 * tf.current.k))) * 1.7 + 0.06;
      const near = (o) => { const c = capOf(o); return Math.acos(clamp(c.x * P.c0 + c.y * P.c1 + c.z * P.c2, -1, 1)) < reach + c.rad; };
      const feats = sc.detail.countries.features.filter((f) => f.geometry && near(f)), ids = new Set(feats.map((f) => f.id));
      const rest = g.countries.features.filter((f) => !ids.has(f.id));
      sc.land = p2({ type: 'FeatureCollection', features: [...rest.filter(notHome), ...feats.filter(notHome)] });
      sc.home = p2({ type: 'FeatureCollection', features: [...rest.filter(isHome), ...feats.filter(isHome)] });
      sc.borders = p2({ type: 'MultiLineString', coordinates: sc.detail.borders.coordinates.filter(near) });
      sc.lakes = g.lakes ? p2({ type: 'MultiPolygon', coordinates: g.lakes.coordinates.filter(near) }) : null;
    } else {
      sc.land = p2(g.land);
      sc.home = p2({ type: 'FeatureCollection', features: g.countries.features.filter(isHome) });
      sc.borders = p2(g.borders);
      sc.lakes = g.lakes ? p2(full ? g.lakes : g.lakesBig) : null;
    }
    sc.states = sc.tier === 1 ? p2(g.usMesh) : null; // state and province lines are cheap enough to keep while turning
    sc.provinces = sc.tier === 1 && g.provinces ? p2(g.provinces) : null;
  };
  const setK = (k) => { const sc = scene; tf.current = sc && !sc.flat ? { k, x: sc.cx * (1 - k), y: sc.cy * (1 - k) } : { ...tf.current, k }; };
  const homePose = () => {
    const s = stationsByDeps(me), hub = (s.find(([, x]) => x.type === 'hub') || s.find(([, x]) => x.type === 'focus') || [])[0], a = hub && airport(hub);
    return { lon: a ? a.lon : NA_CENTER.lon, lat: clamp(a ? a.lat : NA_CENTER.lat, -70, 70), k: scene?.kHome || 1 };
  };
  // a fresh view starts on the main hub (the globe) or the whole continent (the flat map)
  if (scene && inited.current !== scene.view) {
    inited.current = scene.view;
    if (scene.flat) tf.current = { k: 1, x: 0, y: 0 }; else { const hp = homePose(); rot.current = { lon: hp.lon, lat: hp.lat }; setK(hp.k); }
  } else if (scene && !scene.flat) setK(tf.current.k); // the centre moves when the map is resized

  // ---- what to draw: own routes, rivals batched per airline, stations in drawing and labelling order
  const layers = useMemo(() => {
    if (!scene) return null;
    const vol = pairVolumes(me);
    const routes = (me.routes || []).map((r) => { const v = vol.get(pairKey(r.a, r.b)) || { flights: 0, seats: 0 }; return { r, arc: scene.arcRec(r.a, r.b), flights: v.flights, seats: v.seats }; }).filter((x) => x.arc);
    const maxV = Math.max(1, ...routes.map((x) => (opt.width === 'flights' ? x.flights : x.seats)));
    for (const rt of routes) { rt.rel = (opt.width === 'flights' ? rt.flights : rt.seats) / maxV; rt.wd = 1.1 + 3.6 * Math.sqrt(rt.rel); }
    routes.sort((a, b) => b.wd - a.wd); // thin ones are drawn on top of thick ones
    const profits = routes.map((x) => Math.abs(x.r.stat?.profit ?? NaN)).filter(Number.isFinite).sort((a, b) => a - b);
    const pmax = profits.length ? profits[Math.min(profits.length - 1, Math.floor(profits.length * 0.9))] || 1 : 1;
    const hasStat = routes.some((x) => x.r.stat && !x.r.stat.idle);
    const rivals = (st.airlines || []).filter((a) => !a.dead && a.id !== me.id && (a.map || []).length).map((a) => {
      const hiArcs = [], loArcs = [], ends = new Set();
      for (const [x, y, f] of a.map) { const arc = scene.arcRec(x, y); if (arc) { ((f || 0) >= 14 ? hiArcs : loArcs).push(arc); ends.add(x); ends.add(y); } } // twice daily or more counts as a trunk route
      return { a, hiArcs, loArcs, ends, hi: null, lo: null, key: '', n: hiArcs.length + loArcs.length, hubs: (a.hubs || []).filter((hb) => hb.type === 'hub').map((hb) => hb.id).filter((id) => scene.rec.has(id)) };
    });
    const stations = stationsByDeps(me).filter(([id]) => scene.rec.has(id));
    const rank = (s) => (s.type === 'hub' ? 2 : s.type === 'focus' ? 1 : 0);
    const drawOrder = stations.slice().sort((a, b) => rank(a[1]) - rank(b[1]) || (a[1].deps || 0) - (b[1].deps || 0)).map(([id, s]) => ({ rec: scene.rec.get(id), type: s.type }));   // hubs last, on top
    const labelOrder = stations.slice().sort((a, b) => rank(b[1]) - rank(a[1]) || (b[1].deps || 0) - (a[1].deps || 0)).map(([id, s]) => ({ rec: scene.rec.get(id), type: s.type })); // hubs first
    return { routes, maxV, pmax, hasStat, rivals, stations, drawOrder, labelOrder };
  }, [scene, st, me, opt.width]);

  const lfHi = st.world?.rm?.lf || 0.9, lfLo = 0.4;
  const metric = opt.color !== 'none' && layers?.hasStat ? opt.color : 'none';
  const onTail = useMemo(() => { const s = new Set(); for (const l of tailLegs || []) { s.add(l[0]); s.add(l[1]); } return s; }, [tailLegs]);
  const stationOf = me.stations || {};
  // airports at either end of a rival route that is being drawn: their dots never fade (own stations are always drawn anyway)
  const rivalEnds = useMemo(() => { const s = new Set(); if (opt.rivals && scene) for (const rv of layers?.rivals || []) if (!hidden.has(rv.a.id)) for (const id of rv.ends) if (scene.rec.has(id)) s.add(id); return s; }, [layers, hidden, opt.rivals, scene]);
  /** the scale the fades are measured at: when the globe is turned away from North America the player is looking at what is in view, so everything there shows one tier sooner */
  const fadeScale = (S) => (scene && !scene.flat ? S * (1 + 0.5 * smooth((offHome(rot.current) - 28) / 22)) : S);

  // ---- drawing
  const draw = useCallback(() => {
    const c = canvas.current;
    if (!c || !scene || !layers) return;
    const t0 = performance.now();
    if (!scene.flat) poseGlobe(scene, moving.current ? 'fast' : 'full');
    const t1 = performance.now();
    const dpr = window.devicePixelRatio || 1, { w, h } = scene, { k, x, y } = tf.current, S = k * scene.scale0, globe = !scene.flat, Sf = fadeScale(S);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = c.getContext('2d');
    if (!tok.current || tok.current.theme !== theme) {
      const V = cssVars(c, MAP_TOKENS);
      tok.current = { theme, V, seqLo: rgbOf(V['--nsf-seq-lo']), seqHi: rgbOf(V['--nsf-seq-hi']), dNeg: rgbOf(V['--nsf-div-neg']), dMid: rgbOf(V['--nsf-div-mid']), dPos: rgbOf(V['--nsf-div-pos']),
        halo: rgba(rgbOf(V['--surface']), 0.85), mono: V['--mono'] || 'monospace', colors: null, chars: {} };
    }
    const T = tok.current, V = T.V;
    if (!T.colors || T.colors.layers !== layers || T.colors.metric !== metric) { // route colours change with the data, the metric and the theme, not with the frame
      const list = layers.routes.map((rt) => {
        const s = rt.r.stat;
        if (metric === 'none') return V['--accent'];
        if (!s || s.idle) return V['--s-other'];
        if (metric === 'lf') return mixRgb(T.seqLo, T.seqHi, (s.lf - lfLo) / (lfHi - lfLo));
        const t = clamp(s.profit / layers.pmax, -1, 1);
        return t < 0 ? mixRgb(T.dMid, T.dNeg, -t) : mixRgb(T.dMid, T.dPos, t);
      });
      T.colors = { layers, metric, list };
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = globe ? V['--surface'] : V['--nsf-sea'];
    ctx.fillRect(0, 0, w, h);
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * x, dpr * y);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (globe) { ctx.beginPath(); ctx.arc(scene.cx, scene.cy, scene.scale0, 0, 6.2832); ctx.fillStyle = V['--nsf-sea']; ctx.fill(); }
    if (scene.under) { ctx.fillStyle = V['--nsf-land-home']; ctx.fill(scene.under); }
    ctx.fillStyle = V['--nsf-land']; ctx.fill(scene.land);
    ctx.fillStyle = V['--nsf-land-home']; ctx.fill(scene.home);
    ctx.strokeStyle = V['--nsf-coast'];
    if (scene.states) { ctx.lineWidth = 0.6 / k; ctx.stroke(scene.states); }
    if (scene.lakes) { ctx.fillStyle = V['--nsf-sea']; ctx.fill(scene.lakes); ctx.lineWidth = 0.5 / k; ctx.stroke(scene.lakes); } // water over land and state lines, under borders and everything of ours
    if (scene.provinces) { ctx.lineWidth = 0.6 / k; ctx.stroke(scene.provinces); }
    ctx.lineWidth = 0.8 / k; ctx.stroke(scene.borders);
    if (globe) { ctx.beginPath(); ctx.arc(scene.cx, scene.cy, scene.scale0, 0, 6.2832); ctx.lineWidth = 1.2 / k; ctx.strokeStyle = V['--border-strong']; ctx.stroke(); }

    // rivals under everything of ours: one batched path per airline for trunk routes and one for thin ones, rebuilt only when the globe turns
    const stride = globe ? (S < 500 ? 3 : S < 1200 ? 2 : 1) : 1; // fewer points per arc when the whole globe is in view
    if (opt.rivals) {
      const aHi = 0.5 * (0.2 + 0.8 * smooth((S - 300) / 500)), aLo = 0.5 * (0.06 + 0.94 * smooth((S - 550) / 600));
      ctx.lineWidth = 1.1 / k;
      for (const rv of layers.rivals) {
        if (hidden.has(rv.a.id)) continue;
        const key = scene.poseId * 4 + stride;
        if (rv.key !== key) { rv.key = key; rv.hi = new Path2D(); rv.lo = new Path2D(); for (let i = 0; i < rv.hiArcs.length; i++) trace(rv.hi, scene.sync(rv.hiArcs[i]), stride, scene.jump); for (let i = 0; i < rv.loArcs.length; i++) trace(rv.lo, scene.sync(rv.loArcs[i]), stride, scene.jump); }
        ctx.strokeStyle = rv.a.color || V['--muted'];
        if (aLo > 0.04) { ctx.globalAlpha = aLo; ctx.stroke(rv.lo); }
        ctx.globalAlpha = aHi; ctx.stroke(rv.hi);
      }
    }
    // own routes: widths ease off and low-frequency routes fade when the whole map is in view
    const dim = (tailLegs && tailLegs.length) || selRoute ? 0.45 : 1, wScale = clamp(0.5 + S / 1800, 0.6, 1), zoomIn = smooth((S - 220) / 700);
    let sel = null;
    for (let i = 0; i < layers.routes.length; i++) {
      const rt = layers.routes[i];
      if (rt.r.id === selRoute) { sel = rt; continue; }
      ctx.globalAlpha = dim * 0.9 * (zoomIn + (1 - zoomIn) * (0.18 + 0.82 * rt.rel));
      ctx.strokeStyle = T.colors.list[i]; ctx.lineWidth = (rt.wd * wScale) / k;
      ctx.beginPath(); trace(ctx, scene.sync(rt.arc), stride, scene.jump);
      if (!rt.flights) { ctx.setLineDash([4 / k, 4 / k]); ctx.stroke(); ctx.setLineDash([]); } // a route with no flights scheduled on it
      else ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (sel) { ctx.beginPath(); trace(ctx, scene.sync(sel.arc), 1, scene.jump); ctx.strokeStyle = V['--surface']; ctx.lineWidth = (sel.wd + 5) / k; ctx.stroke(); ctx.strokeStyle = V['--accent-2']; ctx.lineWidth = (sel.wd + 1.5) / k; ctx.stroke(); }
    // the selected aircraft's day
    if (tailLegs && tailLegs.length) {
      ctx.beginPath();
      for (let i = 0; i < tailLegs.length; i++) { const arc = scene.arcRec(tailLegs[i][0], tailLegs[i][1]); if (arc) trace(ctx, scene.sync(arc), 1, scene.jump); }
      ctx.strokeStyle = V['--surface']; ctx.lineWidth = 6.5 / k; ctx.stroke();
      ctx.strokeStyle = V['--accent-2']; ctx.lineWidth = 3.4 / k; ctx.stroke();
    }

    // ---- dots and labels in screen space so they keep their size. Airports on the far side of the globe (vis = 0) are skipped everywhere.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL);
    if (!grid.current || grid.current.length !== cols * rows) grid.current = new Uint8Array(cols * rows); else grid.current.fill(0);
    const G = grid.current;
    const free = (bx, by, bw, bh, mark) => { // is this box inside the map and clear of every label placed so far? (mark = claim it)
      const c0 = Math.floor(bx / CELL), c1 = Math.floor((bx + bw) / CELL), r0 = Math.floor(by / CELL), r1 = Math.floor((by + bh) / CELL);
      if (c0 < 0 || r0 < 0 || c1 >= cols || r1 >= rows) return false;
      if (!mark) { for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) if (G[r * cols + q]) return false; return true; }
      for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) G[r * cols + q] = 1;
      return true;
    };
    const seen = { dots: 0, foreign: 0, gateways: 0, labels: 0, foreignLabels: 0, gatewayLabels: 0 }; // what this frame shows (for c._nsfStats)
    const charW = (px, bold) => { const key = px + (bold ? 'b' : ''); let v = T.chars[key]; if (!v) { ctx.font = `${bold ? 700 : 600} ${px}px ${T.mono}`; v = T.chars[key] = ctx.measureText('MMMM').width / 4; } return v; };
    ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const label = (rec, alpha, big, strong, r) => { // place a code next to its dot: right, left, above, below — or skip it
      if (alpha < 0.06 || !rec.vis) return;
      const sx = rec.x * k + x, sy = rec.y * k + y;
      if (sx < -10 || sy < -10 || sx > w + 10 || sy > h + 10) return;
      const code = apCode(rec.id), px = big ? 12 : 10.5, tw = charW(px, big) * code.length, th = big ? 13 : 11; // ICAO codes are a character wider: the collision box follows the text
      let bx = sx + r + 2, by = sy - th / 2;
      if (!free(bx, by, tw, th)) { bx = sx - r - 2 - tw; if (!free(bx, by, tw, th)) { bx = sx - tw / 2; by = sy - r - th - 1; if (!free(bx, by, tw, th)) { by = sy + r + 1; if (!free(bx, by, tw, th)) return; } } }
      free(bx, by, tw, th, true);
      seen.labels++; if (rec.foreign) { seen.foreignLabels++; if (rec.gateway) seen.gatewayLabels++; }
      ctx.font = `${big ? 700 : 600} ${px}px ${T.mono}`;
      ctx.globalAlpha = alpha; ctx.lineWidth = 3; ctx.strokeStyle = T.halo; ctx.strokeText(code, bx, by + th / 2);
      ctx.fillStyle = strong ? V['--text'] : alpha < 1 || !big ? V['--text-2'] : V['--text']; ctx.fillText(code, bx, by + th / 2);
    };
    // every other airport: sized by how big it is, fading in as the map zooms in
    if (opt.small) {
      ctx.fillStyle = V['--muted'];
      for (let i = 0; i < scene.aps.length; i++) {
        const a = scene.aps[i]; if (a.s0 > Sf) break; // sorted by the scale at which they appear
        if (!a.vis || stationOf[a.id]) continue;
        const sx = a.x * k + x, sy = a.y * k + y; if (sx < -6 || sy < -6 || sx > w + 6 || sy > h + 6) continue;
        const f = rivalEnds.has(a.id) ? 1 : fadeIn(Sf, a.s0, a.s1);
        if (f >= 0.35) { seen.dots++; if (a.foreign) { seen.foreign++; if (a.gateway) seen.gateways++; } }
        ctx.globalAlpha = 0.62 * f;
        ctx.beginPath(); ctx.arc(sx, sy, a.r, 0, 6.2832); ctx.fill();
      }
      ctx.globalAlpha = 0.62; // airports a drawn rival route serves never fade, however small
      for (const id of rivalEnds) {
        const a = scene.rec.get(id); if (a.s0 <= Sf || !a.vis || stationOf[id]) continue; // (the loop above drew the others)
        const sx = a.x * k + x, sy = a.y * k + y; if (sx < -6 || sy < -6 || sx > w + 6 || sy > h + 6) continue;
        ctx.beginPath(); ctx.arc(sx, sy, a.r, 0, 6.2832); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    if (opt.rivals) {
      const ar = 0.25 + 0.75 * smooth((S - 300) / 500);
      for (const rv of layers.rivals) {
        if (hidden.has(rv.a.id)) continue;
        for (const id of rv.hubs) { if (stationOf[id]) continue; const a = scene.rec.get(id); if (!a.vis) continue; const sx = a.x * k + x, sy = a.y * k + y; if (sx < -8 || sy < -8 || sx > w + 8 || sy > h + 8) continue; ctx.globalAlpha = ar; ctx.beginPath(); ctx.arc(sx, sy, Math.max(3, a.r), 0, 6.2832); ctx.fillStyle = V['--surface']; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = rv.a.color || V['--muted']; ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
    }
    if (opt.limits) {
      ctx.lineWidth = 1.2; ctx.strokeStyle = V['--text-2'];
      for (let i = 0; i < scene.aps.length; i++) {
        const a = scene.aps[i]; if (!a.mark || !a.vis) continue;
        const sx = a.x * k + x, sy = a.y * k + y; if (sx < -12 || sy < -12 || sx > w + 12 || sy > h + 12) continue;
        const r = (stationOf[a.id]?.type === 'hub' ? 10 : a.r + 3.5);
        ctx.globalAlpha = stationOf[a.id] ? 1 : Math.max(0.3, fadeIn(Sf, a.s0, a.s1));
        ctx.beginPath();
        if (a.mark === 2) { ctx.moveTo(sx, sy - r - 1.5); ctx.lineTo(sx + r + 1.5, sy); ctx.lineTo(sx, sy + r + 1.5); ctx.lineTo(sx - r - 1.5, sy); ctx.closePath(); } else ctx.rect(sx - r, sy - r, 2 * r, 2 * r);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    // own stations: always shown, sized like any airport, hubs and focus cities with their own markers on top
    for (let i = 0; i < layers.drawOrder.length; i++) {
      const { rec, type } = layers.drawOrder[i]; if (!rec.vis) continue;
      const sx = rec.x * k + x, sy = rec.y * k + y;
      if (sx < -14 || sy < -14 || sx > w + 14 || sy > h + 14) continue;
      const hot = onTail.has(rec.id) || rec.id === selAp;
      ctx.beginPath();
      if (type === 'hub') {
        const r = Math.max(6, rec.r + 1.2);
        ctx.arc(sx, sy, r, 0, 6.2832); ctx.fillStyle = V['--accent-2']; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = V['--surface']; ctx.stroke();
        ctx.beginPath(); ctx.arc(sx, sy, r + 3, 0, 6.2832); ctx.lineWidth = 1.2; ctx.strokeStyle = V['--accent-2']; ctx.stroke();
      } else if (type === 'focus') {
        ctx.arc(sx, sy, Math.max(4.6, rec.r + 0.6), 0, 6.2832); ctx.fillStyle = V['--surface']; ctx.fill(); ctx.lineWidth = 2.4; ctx.strokeStyle = hot ? V['--accent-2'] : V['--accent']; ctx.stroke();
      } else {
        ctx.arc(sx, sy, Math.max(2.4, rec.r) + (hot ? 1 : 0), 0, 6.2832); ctx.fillStyle = hot ? V['--accent-2'] : V['--text-2']; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = V['--surface']; ctx.stroke();
      }
    }
    // stops of an unsaved draft, or a selected airport, that are not stations yet
    const ring = (a) => { if (!a || !a.vis) return; ctx.beginPath(); ctx.arc(a.x * k + x, a.y * k + y, Math.max(4, a.r + 1), 0, 6.2832); ctx.fillStyle = V['--surface']; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = V['--accent-2']; ctx.stroke(); };
    for (const id of onTail) if (!stationOf[id]) ring(scene.rec.get(id));
    if (selAp && !stationOf[selAp] && !onTail.has(selAp)) ring(scene.rec.get(selAp));
    // labels in priority order: selection, the aircraft's stops, hubs, focus cities, stations by traffic, then other airports by size
    if (selAp && scene.rec.has(selAp)) label(scene.rec.get(selAp), 1, stationOf[selAp]?.type === 'hub', true, 8);
    for (const id of onTail) if (id !== selAp && scene.rec.has(id)) label(scene.rec.get(id), 1, stationOf[id]?.type === 'hub', true, stationOf[id]?.type === 'hub' ? 11 : 7);
    for (let i = 0; i < layers.labelOrder.length; i++) {
      const { rec, type } = layers.labelOrder[i]; if (rec.id === selAp || onTail.has(rec.id)) continue;
      if (type === 'hub') label(rec, 1, true, true, Math.max(6, rec.r + 1.2) + 4);
      else if (type === 'focus') label(rec, 1, false, true, Math.max(4.6, rec.r + 0.6) + 2);
      else label(rec, fadeIn(Sf, rec.l0 * 0.55, rec.l1 * 0.55), false, false, Math.max(2.4, rec.r) + 1.5); // your own stations are named sooner than strangers
    }
    if (opt.small) for (let i = 0; i < scene.aps.length; i++) {
      const a = scene.aps[i]; if (a.l0 > Sf) continue; // not yet (foreign labels follow their own curve, so this is not a break)
      if (!a.vis || stationOf[a.id] || a.id === selAp || onTail.has(a.id)) continue;
      label(a, 0.9 * fadeIn(Sf, a.l0, a.l1), false, false, a.r + 1);
    }
    ctx.globalAlpha = 1;
    // keep the info card next to what it describes (parked in the corner while its subject is behind the globe)
    const el = pop.current;
    if (el) {
      let ax = null, ay = null, any = false;
      if (selAp && scene.rec.has(selAp)) { const a = scene.rec.get(selAp); any = true; if (a.vis) { ax = a.x * k + x; ay = a.y * k + y; } }
      else if (sel) { const arc = scene.sync(sel.arc), mi = arc.m >> 1; any = true; if (arc.dz[mi] > 0) { ax = arc.xy[2 * mi] * k + x; ay = arc.xy[2 * mi + 1] * k + y; } }
      if (ax != null) {
        const pw = el.offsetWidth, ph = el.offsetHeight;
        let left = ax + 16; if (left + pw > w - 8) left = ax - pw - 16;
        el.style.left = clamp(left, 8, Math.max(8, w - pw - 8)) + 'px';
        el.style.top = clamp(ay - 24, 44, Math.max(44, h - ph - 8)) + 'px';
        el.style.visibility = 'visible';
      } else if (any) { el.style.left = '8px'; el.style.top = '44px'; el.style.visibility = 'visible'; } else el.style.visibility = 'hidden';
    }
    c._nsfStats = { outlineMs: t1 - t0, drawMs: performance.now() - t1, scale: S, fadeScale: Sf, view: scene.view, pose: scene.poseId, quality: scene.outKey, lon: rot.current.lon, lat: rot.current.lat, seen };
  }, [scene, layers, opt, hidden, metric, lfHi, tailLegs, onTail, selAp, selRoute, me.stations, theme, codes, rivalEnds]);
  drawRef.current = draw;
  /** draw on the next frame; if frames are not being delivered (the window is hidden) draw anyway a moment later */
  const requestDraw = useCallback(() => {
    cancelAnimationFrame(raf.current); clearTimeout(requestDraw.t);
    let done = false; const go = () => { if (done) return; done = true; drawRef.current?.(); };
    raf.current = requestAnimationFrame(go); requestDraw.t = setTimeout(go, 120);
  }, []);
  /** the globe stopped turning or zooming: redraw it once with full-detail outlines */
  const settleSoon = useCallback(() => { clearTimeout(settleT.current); settleT.current = setTimeout(() => { moving.current = false; zooming.current = false; drawRef.current?.(); }, 170); }, []);
  useLayoutEffect(() => { draw(); }, [draw, popover]);
  useEffect(() => { const t = setTimeout(() => { tok.current = null; draw(); }, 250); return () => clearTimeout(t); }, [theme]); // once more after the stylesheet has settled
  useEffect(() => () => { cancelAnimationFrame(raf.current); cancelAnimationFrame(anim.current); clearTimeout(settleT.current); clearTimeout(requestDraw.t); }, []);

  // ---- moving the view
  /** turn (and zoom) the globe to a pose with a short eased animation; at once when the window is hidden or motion is unwanted */
  const animateTo = (to, ms = 520) => {
    if (!scene || scene.flat) return;
    cancelAnimationFrame(anim.current);
    const from = { lon: rot.current.lon, lat: rot.current.lat, k: tf.current.k }, dl = ((to.lon - from.lon + 540) % 360) - 180, k1 = to.k ?? from.k;
    const apply = (t) => { const e = ease(t); let lon = from.lon + dl * e; lon = ((lon + 540) % 360) - 180; rot.current = { lon, lat: from.lat + (to.lat - from.lat) * e }; setK(from.k * (k1 / from.k) ** e); };
    const still = document.hidden || ms <= 0 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || (Math.abs(dl) < 0.05 && Math.abs(to.lat - from.lat) < 0.05 && Math.abs(k1 - from.k) < 0.001);
    if (still) { apply(1); moving.current = false; drawRef.current?.(); return; }
    const t0 = performance.now(); let finished = false; moving.current = true;
    const end = () => { if (finished) return; finished = true; cancelAnimationFrame(anim.current); apply(1); moving.current = false; zooming.current = false; drawRef.current?.(); };
    const step = (now) => { if (finished) return; const t = Math.min(1, (now - t0) / ms); if (t >= 1) { end(); return; } apply(t); drawRef.current?.(); anim.current = requestAnimationFrame(step); };
    anim.current = requestAnimationFrame(step);
    setTimeout(end, ms + 250); // frames may not come at all (window covered or minimised): land on the target regardless
  };
  const zoomAt = (f, sx, sy) => {
    const t = tf.current, k = clamp(t.k * f, scene && !scene.flat ? 0.8 : 0.6, 60);
    if (scene && !scene.flat) { cancelAnimationFrame(anim.current); zooming.current = true; setK(k); requestDraw(); settleSoon(); return; }
    const r = k / t.k; tf.current = { k, x: sx - (sx - t.x) * r, y: sy - (sy - t.y) * r }; requestDraw();
  };
  const onScreen = (id, m = 36) => { const a = scene.rec.get(id); if (!a || !a.vis) return false; if (!scene.flat && a.z < 0.5) return false; /* squeezed against the edge of the globe does not count as in view */ const { k, x, y } = tf.current, sx = a.x * k + x, sy = a.y * k + y; return sx > m && sy > m + 20 && sx < scene.w - m && sy < scene.h - m; };
  /** frame a set of airports: the flat map pans and zooms, the globe turns (and zooms out if they do not fit) */
  const fitTo = (ids, maxK = 8, keepZoom = false) => {
    if (!scene) return;
    const recs = ids.map((id) => scene.rec.get(id)).filter(Boolean); if (!recs.length) return;
    if (scene.flat) {
      const x0 = Math.min(...recs.map((p) => p.x)), x1 = Math.max(...recs.map((p) => p.x)), y0 = Math.min(...recs.map((p) => p.y)), y1 = Math.max(...recs.map((p) => p.y));
      const k = clamp(Math.min((scene.w - 120) / Math.max(1, x1 - x0), (scene.h - 120) / Math.max(1, y1 - y0)), 0.6, maxK);
      tf.current = { k, x: scene.w / 2 - ((x0 + x1) / 2) * k, y: scene.h / 2 + 12 - ((y0 + y1) / 2) * k }; requestDraw(); return;
    }
    let sx = 0, sy = 0, sz = 0; for (const a of recs) { sx += a.v[0]; sy += a.v[1]; sz += a.v[2]; }
    const n = Math.hypot(sx, sy, sz) || 1; sx /= n; sy /= n; sz /= n;
    let far = 0; for (const a of recs) far = Math.max(far, Math.acos(clamp(a.v[0] * sx + a.v[1] * sy + a.v[2] * sz, -1, 1)));
    const kFit = (0.42 * Math.min(scene.w, scene.h - 40)) / (scene.scale0 * Math.sin(clamp(far + 0.03, 0.02, 1.45)));
    const k = recs.length === 1 || keepZoom ? Math.min(tf.current.k, Math.max(0.9, recs.length === 1 ? tf.current.k : kFit)) : clamp(kFit, 0.9, maxK);
    animateTo({ lon: Math.atan2(sy, sx) / RAD, lat: clamp(Math.asin(clamp(sz, -1, 1)) / RAD, -72, 72), k });
  };
  /** make sure these airports can be seen; do nothing when they already can */
  const bringIntoView = (ids) => {
    if (!scene || !ids?.length) return;
    if (ids.every((id) => !scene.rec.has(id) || onScreen(id))) return;
    if (scene.flat) fitTo(ids, ids.length === 1 ? Math.max(tf.current.k, 2.5) : 6); else fitTo(ids, 8, true);
  };
  const reset = () => { if (!scene) return; if (scene.flat) { tf.current = { k: 1, x: 0, y: 0 }; requestDraw(); } else animateTo(homePose()); };
  const focusN = focus?.n;
  useEffect(() => { if (scene && focus?.ids?.length) bringIntoView(focus.ids); }, [focusN, !!scene]); // a deep link or a hub chip asked for an airport
  // selecting a tail, a route or an airport turns the map towards it
  const tailKey = (tailLegs || []).map((l) => l.join('')).join(',');
  useEffect(() => {
    if (!scene) return;
    const p = prevSel.current; let ids = null;
    if (selAp && selAp !== p.ap) ids = [selAp];
    else if (selRoute && selRoute !== p.route) { const r = (me.routes || []).find((q) => q.id === selRoute); if (r) ids = [r.a, r.b]; }
    else if (tailKey && tailKey !== p.tail) ids = [...onTail];
    prevSel.current = { ap: selAp, route: selRoute, tail: tailKey };
    if (ids) bringIntoView(ids);
  }, [selAp, selRoute, tailKey, !!scene]);

  /** what is under the pointer: only things that are actually drawn at this zoom, on this side of the globe, can be hit (own stations always can) */
  const hitTest = (sx, sy) => {
    if (!scene || !layers) return null;
    const { k, x, y } = tf.current, S = k * scene.scale0, Sf = fadeScale(S), bx = (sx - x) / k, by = (sy - y) / k;
    let best = null, bd = (10 / k) ** 2;
    const tryAp = (a) => { if (!a.vis) return; const d2 = (a.x - bx) ** 2 + (a.y - by) ** 2; if (d2 < bd) { bd = d2; best = a.id; } };
    for (let i = 0; i < layers.drawOrder.length; i++) tryAp(layers.drawOrder[i].rec);
    for (const id of onTail) { const a = scene.rec.get(id); if (a) tryAp(a); }
    if (selAp && scene.rec.has(selAp)) tryAp(scene.rec.get(selAp));
    if (opt.small) { for (let i = 0; i < scene.aps.length; i++) { const a = scene.aps[i]; if (a.s0 > Sf) break; if (fadeIn(Sf, a.s0, a.s1) >= 0.35) tryAp(a); } for (const id of rivalEnds) tryAp(scene.rec.get(id)); }
    if (opt.limits) for (let i = 0; i < scene.aps.length; i++) if (scene.aps[i].mark) tryAp(scene.aps[i]);
    if (opt.rivals && S > 420) for (const rv of layers.rivals) if (!hidden.has(rv.a.id)) for (const id of rv.hubs) tryAp(scene.rec.get(id));
    if (best) return { kind: 'ap', id: best };
    let rb = null, rd = (6 / k) ** 2;
    for (const rt of layers.routes) {
      const arc = scene.sync(rt.arc), xy = arc.xy, dz = arc.dz;
      for (let i = 1; i < arc.m; i++) {
        if (dz[i] <= 0 || dz[i - 1] <= 0) continue;
        const ax = xy[2 * i - 2], ay = xy[2 * i - 1], dx = xy[2 * i] - ax, dy = xy[2 * i + 1] - ay; if (Math.abs(dx) > scene.jump) continue;
        const l2 = dx * dx + dy * dy, t = l2 ? clamp(((bx - ax) * dx + (by - ay) * dy) / l2, 0, 1) : 0, ex = ax + t * dx - bx, ey = ay + t * dy - by, d2 = ex * ex + ey * ey;
        if (d2 < rd) { rd = d2; rb = rt; }
      }
    }
    return rb ? { kind: 'route', id: rb.r.id } : null;
  };
  const local2 = (e) => { const r = canvas.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const onDown = (e) => { if (e.button !== 0) return; const [sx, sy] = local2(e); drag.current = { sx, sy, x: tf.current.x, y: tf.current.y, lon: rot.current.lon, lat: rot.current.lat, moved: false }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ } };
  const onMove = (e) => {
    const [sx, sy] = local2(e), d = drag.current;
    if (d) {
      if (!d.moved && Math.hypot(sx - d.sx, sy - d.sy) < 4) return;
      d.moved = true;
      if (scene && !scene.flat) { // drag turns the globe: the point under the pointer follows it
        cancelAnimationFrame(anim.current);
        const R = scene.scale0 * tf.current.k, lat = clamp(d.lat + (sy - d.sy) / R / RAD, -80, 80);
        let lon = d.lon - (sx - d.sx) / R / RAD / Math.max(0.3, Math.cos(((d.lat + lat) / 2) * RAD)); lon = ((lon + 540) % 360) - 180;
        rot.current = { lon, lat }; moving.current = true; settleSoon();
      } else tf.current = { k: tf.current.k, x: d.x + sx - d.sx, y: d.y + sy - d.sy };
      clearHover();
      requestDraw(); return;
    }
    const hit = hitTest(sx, sy), key = hit ? hit.kind + hit.id : '';
    canvas.current.style.cursor = hit ? 'pointer' : 'grab';
    if (!hit) { clearHover(); return; }
    const h = hovT.current;
    const tkey = key + (tailCtx ? `|${tailCtx.p.id}|${tailKey}|${tailCtx.draft.depLocal}|${tailCtx.draft.days}` : '');
    if (tkey !== hoverKey.current) { hoverKey.current = tkey; const pv = hit.kind === 'ap' && tailCtx ? stopPreviewTip(me, tailCtx.p, tailCtx.draft, hit.id) : null; h.text = hit.kind === 'ap' ? (pv || mapAirportTip(hit.id, st, me)) : mapRouteTip(layers?.routes.find((q) => q.r.id === hit.id), st); h.x = -99; }
    if (Math.abs(e.clientX - h.x) + Math.abs(e.clientY - h.y) < 5) return; // the tip follows the pointer in small steps, not on every event
    h.x = e.clientX; h.y = e.clientY;
    if (h.text) showTip(h.text, { x: e.clientX, y: e.clientY + 6 });
  };
  const clearHover = () => { if (hoverKey.current) { hoverKey.current = ''; hideTip(); } };
  const onUp = (e) => {
    const d = drag.current; drag.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (!d) return;
    if (d.moved) { if (scene && !scene.flat) settleSoon(); return; }
    const hit = hitTest(d.sx, d.sy);
    clearHover();
    if (hit?.kind === 'ap') onAirport?.(hit.id); else if (hit?.kind === 'route') onRoute?.(hit.id); else { onAirport?.(null); onRoute?.(null); }
  };
  useEffect(() => {
    const c = canvas.current; if (!c) return undefined;
    const wheel = (e) => { e.preventDefault(); const r = c.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX - r.left, e.clientY - r.top); };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => c.removeEventListener('wheel', wheel);
  }, [requestDraw, scene]);

  useEffect(() => () => hideTip(), []); // the hover tip lives in the app's tooltip layer: take it down with the map
  const chip = (key, label, title) => html`<button type="button" class=${cx('chip nsf-toggle', opt[key] && 'on')} aria-pressed=${String(!!opt[key])} title=${title} onClick=${() => setOpt({ [key]: !opt[key] })}><span class="pip"></span>${label}</button>`;
  const rivals = layers?.rivals || [];
  const globe = view !== 'flat';
  return html`<div class=${cx('nsf-map', full && 'full')} ref=${wrap}>
    <canvas ref=${canvas} style=${{ width: size.w + 'px', height: size.h + 'px' }} role="img" aria-label="Route map. Use the fleet panel and the tables on the Routes screen for the same information as text."
      onPointerDown=${onDown} onPointerMove=${onMove} onPointerUp=${onUp} onPointerCancel=${onUp} onPointerLeave=${clearHover} onDblClick=${(e) => { const [sx, sy] = local2(e); zoomAt(1.8, sx, sy); }}></canvas>
    ${!geo && !err && html`<div class="nsf-map-msg"><${Spinner} /> Loading the map…</div>`}
    ${err && html`<div class="nsf-map-msg">The map could not be loaded (${err}). The fleet panel still works.</div>`}
    <div class="nsf-map-tools">
      <div class="pilltabs sm" role="tablist" aria-label="Map view">
        <button type="button" role="tab" aria-selected=${String(globe)} title="A globe: drag to turn it, scroll to zoom. Distances and shapes are true everywhere." onClick=${() => setView('globe')}>Globe</button>
        <button type="button" role="tab" aria-selected=${String(!globe)} title="A flat map of the United States and Canada for dense domestic work" onClick=${() => setView('flat')}>Flat US / Canada</button>
      </div>
      ${chip('small', 'Small airports', 'Show airports you do not serve, sized by traffic. Large ones are always there; smaller ones appear as you zoom in.')}
      ${rivals.length > 0 && chip('rivals', 'Rivals', 'Other airlines’ routes in their own colours (thin routes fade when the whole map is in view)')}
      ${chip('limits', 'Slots and gates', 'Mark slot-controlled airports (diamond) and gate-constrained airports (square)')}
      <label class="nsf-mini" title=${tipText('Route colour', `Load factor: last month’s, on a scale from ${pct(lfLo)} to this year’s revenue-management ceiling (${pct(lfHi)}).`, 'Profit: last month’s contribution profit, red for a loss and blue for a gain.', { note: 'Routes are coloured once a month has run.' })}>Colour <select class="select sm" value=${opt.color} onChange=${(e) => setOpt({ color: e.target.value })}>
        <option value="lf">Load factor</option><option value="profit">Profit</option><option value="none">Plain</option></select></label>
      <label class="nsf-mini" title="Line width: the seats, or the flights, you schedule on the route in a week. A dashed line is a route with nothing scheduled.">Width <select class="select sm" value=${opt.width} onChange=${(e) => setOpt({ width: e.target.value })}>
        <option value="seats">Weekly seats</option><option value="flights">Weekly flights</option></select></label>
    </div>
    <div class="nsf-map-zoom">
      <${Btn} icon=${true} small=${true} tip=${full ? 'Leave full screen (Esc)' : 'Full screen: the map fills the window. Esc brings the panels back.'} tipPos="left" aria-label=${full ? 'Leave full screen' : 'Full screen map'} aria-pressed=${String(full)} onClick=${() => setFull(!full)}>${full ? '✕' : '⤢'}<//>
      <${Btn} icon=${true} small=${true} tip="Zoom in" tipPos="left" aria-label="Zoom in" onClick=${() => zoomAt(1.5, size.w / 2, size.h / 2)}>+<//>
      <${Btn} icon=${true} small=${true} tip="Zoom out" tipPos="left" aria-label="Zoom out" onClick=${() => zoomAt(1 / 1.5, size.w / 2, size.h / 2)}>−<//>
      <${Btn} icon=${true} small=${true} tip=${globe ? 'Back to your main hub' : 'Reset the view'} tipPos="left" aria-label="Reset the view" onClick=${reset}>⟲<//>
      <${Btn} icon=${true} small=${true} tip=${layers?.stations.length ? 'Fit my network: every station in view' : tipText(null, { warn: 'You have no stations yet.' })} tipPos="left" aria-label="Fit my network" disabled=${!layers?.stations.length} onClick=${() => fitTo(layers.stations.map(([id]) => id))}>⛶<//>
    </div>
    <div class="nsf-map-legend">
      ${metric === 'lf' && html`<div class="row tight nowrap" data-tip=${gloss('lf', { note: 'The scale ends at this year’s ceiling.' })}><span class="muted">Load factor</span><span class="num">${pct(lfLo)}</span><span class="nsf-ramp seq"></span><span class="num">${pct(lfHi)}</span></div>`}
      ${metric === 'profit' && html`<div class="row tight nowrap" data-tip=${gloss('contribution', { note: 'The scale ends at the 90th percentile of your routes, so one outlier does not wash out the rest.' })}><span class="muted">Profit / month</span><span class="num">${money(-layers.pmax)}</span><span class="nsf-ramp div"></span><span class="num">${money(layers.pmax, { sign: true })}</span></div>`}
      ${opt.color !== 'none' && layers && !layers.hasStat && layers.routes.length > 0 && html`<div class="muted">Routes are coloured once a month has run.</div>`}
      ${layers?.routes.length > 0 && html`<div class="muted">Line width = ${opt.width === 'flights' ? 'flights' : 'seats'} a week · dashed = nothing scheduled</div>`}
      ${opt.small && html`<div class="row tight nowrap muted"><span class="nsf-dot" style="width:4px;height:4px"></span><span class="nsf-dot" style="width:7px;height:7px"></span><span class="nsf-dot" style="width:11px;height:11px"></span> airport size · zoom in for smaller airports</div>`}
      ${opt.limits && html`<div class="row tight nowrap muted" data-tip=${gloss('scarce')}><span class="nsf-mark diamond"></span> slot-controlled <span class="nsf-mark square"></span> gate-constrained</div>`}
      ${opt.rivals && rivals.length > 0 && html`<div class="row tight" style="max-width:420px">${rivals.slice(0, 9).map((rv) => html`<button type="button" key=${rv.a.id} class=${cx('nsf-rival', hidden.has(rv.a.id) && 'off')} aria-pressed=${String(!hidden.has(rv.a.id))} data-tip=${airlineTip(rv.a, { note: `${plural('route', rv.n)} drawn in its colour. Click to ${hidden.has(rv.a.id) ? 'show' : 'hide'} them.` })}
        onClick=${() => { const s = new Set(hidden); if (s.has(rv.a.id)) s.delete(rv.a.id); else s.add(rv.a.id); setHidden(s); }}><span class="sw" style=${{ background: rv.a.color }}></span>${airlineCode(rv.a) || rv.a.name}</button>`)}</div>`}
      ${globe && html`<div class="muted">Drag to turn the globe · scroll to zoom</div>`}
    </div>
    ${popover && html`<div class="nsf-map-pop" ref=${pop}>${popover}</div>`}
  </div>`;
}

// =====================================================================================================
// map cards: an airport, a route
// =====================================================================================================
function AirportCard({ store, id, onClose, onRoundTrip, tail, onAddStop }) {
  const st = store.game, me = store.me, a = airport(id), s = me.stations?.[id];
  const info = useLoad(() => api.gget(`airport/${id}`), `${id}|${st.game.t}|${Object.keys(me.stations || {}).length}`);
  if (!a) return null;
  const home = a.ctry === me.ctry;
  const hubs = stationsByDeps(me).filter(([hid, x]) => x.type !== 'station' && hid !== id).sort((x, y) => (y[1].type === 'hub') - (x[1].type === 'hub')).slice(0, 2);
  const idle = (me.fleet || []).filter((p) => p.status === 'active' && !p.chain?.length).length;
  const hasRoutes = (me.routes || []).some((r) => r.a === id || r.b === id);
  const setKind = (kind) => store.act({ type: 'station', ap: id, kind });
  const D = info.data && info.stamp?.startsWith(id + '|') ? info.data : null;
  const others = (D?.holders || []).filter((h) => h.id !== me.id).sort((x, y) => (y.deps || 0) - (x.deps || 0));
  const kindTip = (kind) => (!home && kind !== 'station' ? gloss(kind, { warn: 'Hubs and focus cities must be in your home country.' })
    : kind === 'station' ? gloss('station', 'Connections are no longer sold here, its bank times are dropped and the hub or focus-city overhead stops.', { note: 'Takes effect at once. You can make it a hub or focus city again (bank times have to be set again).' })
    : gloss(kind, { note: 'Takes effect at once; no fee beyond the monthly overhead. “Make station” turns it back.' }));
  const kindBtn = (kind, label) => html`<${Btn} small=${true} disabled=${!home && kind !== 'station'} tip=${kindTip(kind)} onClick=${() => setKind(kind)}>${label}<//>`;
  const fa = me.founding, slotC = !!(s?.slotControlled || D?.slotControlled);
  const term = (label, text) => html`<span class="term" tabindex="0" data-tip=${text}>${label}</span>`;
  return html`<div class="nsf-card">
    <div class="row nowrap between"><div class="ellipsis"><b class="code big">${apCode(id)}</b>${apCodeAlt(id) && html` <span class="code muted small">${apCodeAlt(id)}</span>`} <span class="strong">${a.city}</span>${a.sub ? html`<span class="muted">, ${a.sub}</span>` : ''}</div>
      <button type="button" class="btn ghost sm icon" aria-label="Close" onClick=${onClose}>✕</button></div>
    <div class="muted small ellipsis">${a.name}</div>
    ${tail && onAddStop && (() => { // a tail is open in the editor: one click puts this airport in its day
      const last = tail.draft.chain.length ? tail.draft.chain[tail.draft.chain.length - 1] : tail.draft.base, same = id === last, fit = !same && legFit(tail.p.model, last, id), atBase = id === tail.draft.base;
      const pv = stopPreviewTip(me, tail.p, tail.draft, id), why = same ? `${tail.p.reg} is already at ${apCode(id)}.` : fit ? `${shortModel(tail.p.model)} cannot fly it: ${fit}.` : null;
      return html`<div class="nsf-card-tail mt-2"><div class="muted xs">Editing ${tail.p.reg} · last stop ${apCode(last)}</div><div class="row tight mt-1">
        <${Btn} small=${true} kind="primary" disabled=${!!why} tip=${why ? tipText(null, { warn: why }) : pv} onClick=${() => onAddStop(id, false)}>${atBase ? `Return to ${apCode(id)}` : `Add ${apCode(id)} as next stop`}<//>
        ${!atBase && html`<${Btn} small=${true} disabled=${!!why} tip=${why ? tipText(null, { warn: why }) : tipText(`${apCode(last)}→${apCode(id)}→${apCode(tail.draft.base)}`, `Adds ${apCode(id)} and the flight back to the base ${apCode(tail.draft.base)}.`, { note: 'Nothing changes until you save the timetable.' })} onClick=${() => onAddStop(id, true)}>…and back to ${apCode(tail.draft.base)}<//>`}
      </div></div>`; })()}
    <div class="row tight mt-2">
      ${s ? html`<${Badge} kind=${s.type === 'hub' ? 'accent' : s.type === 'focus' ? 'info' : undefined}>Your ${STATION_LABEL[s.type] || s.type}<//>` : html`<${Badge}>Not served<//>`}
      ${slotC && html`<${Badge} kind="warn" tip=${gloss('slots', fa && ['Founding allowance left', plural('slot', fa.slots)])}>Slot-controlled<//>`}
      ${a.con && html`<${Badge} tip=${gloss('gates', { note: 'Reserve or release gates here on the Schedule screen.' })}>Gate-constrained<//>`}
      ${s?.needsRights && html`<${Badge} kind="warn" tip=${gloss('rights', fa && ['Founding allowance left', plural('right', fa.rights)])}>Needs rights<//>`}
    </div>
    <dl class="dl mt-2">
      ${a.od > 0 && html`<dt>${term('Market', tipText('Market size', `Passengers a year who start or end their trip at ${apCode(id)}${HOME.has(a.ctry) ? '' : ', counting only travel to and from North America'}.`, D?.metroAirports?.length > 1 && ['Metro area', `${num(D.metroOd, 1)} M · ${D.metroAirports.length} airports`], { note: 'Airports of one metro area compete for the same travellers.' }))}</dt><dd>${num(a.od, a.od < 10 ? 1 : 0)} M passengers a year</dd>`}
      ${s && html`<dt>${term('Departures a day', 'Your scheduled departures from here on an average day, regional partner flights included.')}</dt><dd>${num(s.deps, s.deps < 10 ? 1 : 0)}</dd>`}
      ${s && html`<dt>${term('Gates', gloss('gates', ['Your peak here', num(s.need)], s.constrained && ['You hold', num(s.gates || 0)]))}</dt><dd>${s.constrained ? `${num(s.gates || 0)} held · timetable needs ${num(s.need)}` : `${num(s.need)} needed · leased as needed`}</dd>`}
      ${(s?.constrained || D?.constrained) && html`<dt>${term('Gate pool', 'All the gates at this gate-constrained airport, shared by every airline. When it is full, the airline holding the fewest gates is served first.')}</dt><dd>${s?.constrained ? `${num(s.poolFree)} free of ${num(s.pool)}` : num(D.pool)}</dd>`}
      ${D?.runway && html`<dt>${term('Runways', tipText('Runway capacity', `Arrivals and departures an hour the runways at ${apCode(id)} handle: about ${num(D.runway.cap)} for the airlines in this game (${num(D.runway.capAll)} for all its traffic). When the busiest hour goes past 80% of that, delays build and every airline here loses punctuality.`, D.runway.delay > 0 && ['Punctuality lost per flight', `${num(D.runway.delay * 100, 1)} points`]))}</dt><dd class=${D.runway.delay > 0 ? 'warn-text' : ''}>${D.runway.busy ? `${num(D.runway.busy.peak, D.runway.busy.peak % 1 ? 1 : 0)} of ~${num(D.runway.cap)} in the busiest hour${D.runway.delay > 0 ? ' · delays' : ''}` : `~${num(D.runway.cap)} an hour · not busy`}</dd>`}
      ${D?.changes?.some((c) => !c.done) && html`<dt>${term('Planned', 'Announced changes at this airport. Dates slip: what was promised is not always what happens.')}</dt><dd class="small">${D.changes.filter((c) => !c.done).map((c, i) => html`${i ? ' · ' : ''}<span key=${i} class="term" tabindex="0" data-tip=${tipText(c.title, c.text, { note: 'As announced: dates slip.' })}>${c.title}</span>`)} · <a class="linkcode" href=${href('markets', id)} data-tip="Every change at this airport, past and planned, in its Markets panel">all changes</a></dd>`}
      ${slotC && html`<dt>${term('Slots', gloss('slots'))}</dt><dd>${s ? `${num(s.slots)} held` : ''}${D?.slotPool != null ? `${s ? ' · ' : ''}${num(D.slotsHeld)} of ${num(D.slotPool)} taken` : ''}</dd>`}
      ${s?.needsRights && html`<dt>${term('Daily rights', gloss('rights'))}</dt><dd>${num(s.rights)} held</dd>`}
      ${s?.lounge > 0 && html`<dt>${term('Lounge', gloss('lounge', ['Fit to the premium traffic', pct(s.loungeFit)], s.bizDay != null && ['Business passengers a day', num(s.bizDay)]))}</dt><dd>${num(s.lounge)} seats · ${pct(s.loungeFit)} fit</dd>`}
      ${others.length > 0 && html`<dt>Also here</dt><dd class="ellipsis" data-tip=${tipText(`Other airlines at ${apCode(id)}`, ...others.slice(0, 6).map((h) => [h.name, `${STATION_LABEL[h.type] || h.type} · ${perDay(h.deps || 0)}/day${h.gates ? ` · ${plural('gate', h.gates)}` : ''}`]), others.length > 6 && { note: `and ${others.length - 6} more` })}>${others.slice(0, 3).map((h) => h.name).join(', ')}${others.length > 3 ? ` +${others.length - 3}` : ''}</dd>`}
    </dl>
    <div class="row tight mt-2">
      ${s?.type !== 'hub' && kindBtn('hub', 'Make hub')}
      ${s?.type !== 'focus' && kindBtn('focus', 'Make focus city')}
      ${s && s.type !== 'station' && kindBtn('station', 'Make station')}
      ${s && !hasRoutes && html`<${Btn} small=${true} kind="ghost" tip=${tipText('Close station', `Stops the station overhead at ${apCode(id)}. Possible because none of your routes touches it.`, { note: 'A station opens again by itself when a timetable touches the airport.' })} onClick=${() => store.act({ type: 'station', ap: id, kind: 'close' })}>Close station<//>`}
    </div>
    <div class="row tight mt-2">
      ${s && html`<${Btn} small=${true} kind="primary" tip=${`The day at ${apCode(id)}: bank times, arrivals and departures, gates in use and every aircraft through here.`} onClick=${() => go('schedule', id)}>Open schedule<//>`}
      <${Btn} small=${true} kind="ghost" tip=${tipText(`Markets from ${apCode(id)}`, 'Every destination from here: market size, the business share, who flies it, seasons, and the airport’s gates, slots, runways and changes.')} onClick=${() => go('markets', id)}>Markets<//>
      <${Btn} small=${true} kind="ghost" tip=${tipText(`${apCode(id)} on the Flight tracker`, 'Its departures and arrivals board for a typical day of this month, every airline’s flights included.')} onClick=${() => go('track', 'airport', id)}>Board<//>
      <${Btn} small=${true} tip=${`Opens the round-trip tool with ${apCode(id)} as the origin. Nothing is scheduled until you press Add there.`} onClick=${() => onRoundTrip({ a: id, b: null })}>Add round trip from ${apCode(id)}<//>
      ${hubs.map(([hid]) => html`<${Btn} key=${hid} small=${true} kind="ghost" tip=${`Opens the round-trip tool for ${pairCode(hid, id)} (${num(distanceMi(hid, id))} mi) from your ${STATION_LABEL[me.stations[hid]?.type] || 'station'}. Nothing is scheduled until you press Add there.`} onClick=${() => onRoundTrip({ a: hid, b: id })}>${pairCode(hid, id)}<//>`)}
    </div>
    ${s && s.type !== 'station' && idle > 0 && home && html`<div class="mt-2"><${Btn} small=${true} kind="ghost" tip=${DRAFT_TIP} onClick=${() => draftFlow(store, id)}>Auto-draft from ${apCode(id)} (${plural('idle aircraft', idle, 'idle aircraft')})…<//></div>`}
    ${me.draftUndo?.hub === id && html`<div class="mt-2"><${Btn} small=${true} kind="ghost" tip=${tipText('Undo the draft', `Removes the ${plural('route', me.draftUndo.n)} the last auto-draft opened from ${apCode(id)}, idles their aircraft again and hands back the founding slots and rights it used.`, { note: 'Available until a timetable changes or the month runs.' })} onClick=${() => undoDraft(store)}>Undo the draft from ${apCode(id)} (${plural('route', me.draftUndo.n)})<//></div>`}
  </div>`;
}
const DRAFT_TIP = tipText('Auto-draft', 'Puts idle aircraft on the strongest routes from here, the smallest type that suits each market; a large fleet keeps a spare or two back.', 'It opens the routes and stations it needs. Flights still need slots, rights and gates like any others.', { note: 'Optional and free. You see the routes before anything changes, and the whole draft can be undone until a timetable changes or the month runs; after that every timetable it wrote can still be edited, moved or cleared.' });

const RT_ADD_TIP = tipText('Add a daily round trip', 'The scheduler picks an aircraft with room in its day and a sensible time (a bank at a hub), and creates the route if it is new.', 'Scheduling is free; the flights cost what they cost to fly. They need a slot at slot-controlled airports, a right on restricted international routes, and gates.', { note: 'Undo with −1 or Remove.' });
const RT_REMOVE_TIP = tipText('Remove a daily round trip', 'Takes out the least attractive departures first. An aircraft left with nothing becomes idle (a spare); the route stays open.', { note: 'Undo with +1 or Add: the scheduler may pick other times.' });

function RouteCard({ store, routeId, onClose }) {
  const me = store.me, r = (me.routes || []).find((x) => x.id === routeId);
  const vol = useMemo(() => pairVolumes(me), [me]);
  if (!r) return null;
  const s = r.stat && !r.stat.idle ? r.stat : null, v = vol.get(pairKey(r.a, r.b)) || { flights: 0, seats: 0 };
  return html`<div class="nsf-card">
    <div class="row nowrap between"><div><b class="code big">${pairCode(r.a, r.b)}</b> <span class="muted">${airport(r.a)?.city} – ${airport(r.b)?.city}</span></div>
      <button type="button" class="btn ghost sm icon" aria-label="Close" onClick=${onClose}>✕</button></div>
    <dl class="dl mt-2">
      <dt>Distance</dt><dd>${num(r.d)} mi</dd>
      <dt><span class="term" tabindex="0" data-tip="What your aircraft timetables and regional lines put on this pair. A round trip is one flight each way.">Scheduled</span></dt><dd>${v.flights ? `${num(v.flights / 14, 1)} round trips a day · ${num(v.seats / 2)} seats a week each way` : 'nothing scheduled'}</dd>
      ${s && html`<dt><span class="term" tabindex="0" data-tip=${gloss('lf', ['This route, last month', pct(s.lf, 1)])}>Load factor</span></dt><dd>${pct(s.lf, 1)}</dd>
        <dt><span class="term" tabindex="0" data-tip=${tipText('Passengers', 'Everyone who flew this route last month, both directions. Connecting passengers were on a longer trip through one of your hubs or focus cities.', ['Local', num(s.pax - (s.conn || 0))], ['Connecting', num(s.conn || 0)], s.share != null && ['Your market share', pct(s.share)])}>Passengers</span></dt><dd>${num(s.pax)} / mo${s.conn ? ` · ${pct(s.conn / Math.max(1, s.pax))} connecting` : ''}</dd>
        <dt>Revenue</dt><dd>${money(s.rev)} / mo</dd>
        <dt><span class="term" tabindex="0" data-tip=${gloss('contribution', ['Revenue', money(s.rev)], s.cost != null && ['Direct costs', money(-s.cost)], s.own != null && ['Aircraft ownership', money(-s.own)], ['Contribution profit', money(s.profit)])}>Profit</span></dt><dd class=${s.profit < 0 ? 'neg' : ''}>${money(s.profit)} / mo</dd>`}
      ${!s && html`<dt>Results</dt><dd class="muted">after the first month</dd>`}
    </dl>
    <div class="row tight mt-2">
      <${Btn} small=${true} kind="primary" tip="Fares, results, history and the market breakdown for this route on the Routes screen." onClick=${() => go('routes', r.id)}>Open route<//>
      <${Btn} small=${true} tip=${RT_ADD_TIP} onClick=${() => store.act({ type: 'rtAdd', a: r.a, b: r.b, n: 1 })}>+1 round trip<//>
      <${Btn} small=${true} disabled=${!v.flights} tip=${v.flights ? RT_REMOVE_TIP : tipText(null, { warn: 'Nothing is scheduled on this route.' })} onClick=${() => store.act({ type: 'rtRemove', a: r.a, b: r.b, n: 1 })}>−1<//>
      <${Btn} small=${true} kind="ghost" tip="Demand, competitors and fares between the two metro areas on the Markets screen." onClick=${() => go('markets', r.a, r.b)}>Market<//>
    </div>
  </div>`;
}

// =====================================================================================================
// quick tools: add / remove a round trip
// =====================================================================================================
function RoundTripTool({ store, mode, init, onClose }) {
  const me = store.me;
  const [a, setA] = useState(init?.a || defaultBase(me));
  const [b, setB] = useState(init?.b || null);
  const [model, setModel] = useState('');
  const [n, setN] = useState(1);
  const [pair, setPair] = useState('');
  useEffect(() => { if (init) { setA(init.a || defaultBase(me)); setB(init.b || null); } }, [init?.a, init?.b, init?.n]);
  const models = useMemo(() => [...new Set((me.fleet || []).map((p) => p.model))].sort((x, y) => (aircraft(x)?.seats || 0) - (aircraft(y)?.seats || 0)), [me.fleet]);
  const vol = useMemo(() => pairVolumes(me), [me]);
  const modelOpts = [{ value: '', label: 'Any type that fits' }, ...models.map((m) => ({ value: m, label: `${shortModel(m)} · ${(me.fleet || []).filter((p) => p.model === m && !p.chain?.length).length} idle` }))];
  if (mode === 'remove') {
    const opts = (me.routes || []).map((r) => ({ r, v: vol.get(pairKey(r.a, r.b)) })).filter((x) => x.v?.flights > 0).sort((x, y) => apCode(x.r.a).localeCompare(apCode(y.r.a)) || apCode(x.r.b).localeCompare(apCode(y.r.b)))
      .map((x) => ({ value: x.r.id, label: `${pairCode(x.r.a, x.r.b)} · ${num(x.v.flights / 14, 1)} a day` }));
    const r = (me.routes || []).find((x) => x.id === pair);
    return html`<div class="nsf-tool">
      <div class="row between"><b>Remove round trips</b><button type="button" class="linkbtn" onClick=${onClose}>Close</button></div>
      ${opts.length === 0 ? html`<div class="muted small mt-2">No aircraft has a round trip scheduled yet.</div>` : html`<div class="nsf-tool-grid mt-2">
        <${Select} label="Route" small=${true} value=${pair} options=${opts} placeholder="Pick a route" onChange=${setPair} />
        <${Select} label="Aircraft type" small=${true} value=${model} tip="Remove only round trips flown by this type, or by any type." options=${[{ value: '', label: 'Any type' }, ...models.map((m) => ({ value: m, label: shortModel(m) }))]} onChange=${setModel} />
        <${NumberField} label="Round trips a day" small=${true} value=${n} min=${1} max=${30} tip="How many daily round trips to take out." onChange=${setN} />
      </div>
      <div class="row mt-2"><${Btn} small=${true} kind="danger" disabled=${!r} tip=${r ? RT_REMOVE_TIP : tipText(null, { warn: 'Pick a route first.' })} onClick=${() => store.act({ type: 'rtRemove', a: r.a, b: r.b, n, model: model || undefined })}>Remove<//>
        <span class="muted xs">Takes out the least attractive departures first; an aircraft left with nothing becomes idle.</span></div>`}
    </div>`;
  }
  const A = airport(a), B = airport(b), d = A && B ? distanceMi(a, b) : null;
  const probe = model || models.find((m) => A && B && !legFit(m, a, b));
  const fit = A && B && model ? legFit(model, a, b) : A && B && !probe ? 'No type in your fleet has the range or runway performance for this route' : null;
  const bh = A && B && probe && aircraft(probe) ? (d * 0.868976) / aircraft(probe).speed + 0.45 : null;
  const add = async () => { const r = await store.act({ type: 'rtAdd', a, b, n, model: model || undefined }); if (r.ok) setB(null); };
  return html`<div class="nsf-tool">
    <div class="row between"><b>Add round trips</b><button type="button" class="linkbtn" onClick=${onClose}>Close</button></div>
    <div class="nsf-tool-grid mt-2">
      <${AirportPicker} label="From" small=${true} value=${a} onChange=${setA} />
      <${AirportPicker} label="To" small=${true} value=${b} onChange=${setB} placeholder="Code or city" />
      <${Select} label="Aircraft type" small=${true} value=${model} tip="“Any type that fits” lets the scheduler choose among aircraft with the range and runway performance for the route. Pick a type to restrict it. The count is idle aircraft of the type." options=${modelOpts} onChange=${setModel} />
      <${NumberField} label="Round trips a day" small=${true} value=${n} min=${1} max=${12} tip="Daily round trips to add: each is one flight out and one back, every day." onChange=${setN} />
    </div>
    ${d != null && html`<div class=${cx('xs mt-2', fit ? 'neg' : 'muted')}>${fit || `${num(d)} mi · about ${durMin(bh * 60)} each way in a ${shortModel(probe)}`}</div>`}
    <div class="row mt-2"><${Btn} small=${true} kind="primary" disabled=${!A || !B || a === b || !!fit} tip=${!A || !B ? tipText(null, { warn: 'Pick both airports first.' }) : a === b ? tipText(null, { warn: 'Pick two different airports.' }) : fit ? tipText(null, { warn: `${fit}.` }) : RT_ADD_TIP} onClick=${add}>Add<//>
      <span class="muted xs">Picks an aircraft with room in its day and a sensible time (a bank at a hub). Creates the route if it is new.</span></div>
  </div>`;
}

// =====================================================================================================
// the tail editor
// =====================================================================================================
const draftOf = (p, me) => ({ base: p.base || defaultBase(me), depLocal: p.depLocal ?? 420, days: p.days ?? 127, chain: (p.chain || []).slice(), holds: (p.chain || []).map((_, i) => (i === 0 ? 0 : Math.max(0, p.holds?.[i] || 0))) });
const sigOf = (p) => JSON.stringify([p.base, p.depLocal, p.days, p.chain, p.holds]);
/** drop stops that would repeat the airport before them (after a removal or a change of base) */
function tidy(d) {
  const chain = [], holds = [];
  let from = d.base;
  d.chain.forEach((id, i) => { if (id === from) return; chain.push(id); holds.push(chain.length === 1 ? 0 : d.holds[i] || 0); from = id; });
  return { ...d, chain, holds };
}

function HoldChip({ value, onChange, at }) {
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState('');
  const done = useRef(false);
  const commit = (e) => { if (done.current) return; done.current = true; const n = clamp(Math.round(Number(e?.target?.value ?? text) || 0), 0, 600); setEdit(false); if (n !== (value || 0)) onChange(n); };
  if (edit) return html`<input class="nsf-hold-input" type="text" inputmode="numeric" aria-label=${`Extra ground minutes at ${at}`} value=${text}
    ref=${(el) => { if (el && !el.dataset.f) { el.dataset.f = '1'; el.focus(); el.select(); } }}
    onInput=${(e) => setText(e.target.value)} onBlur=${commit} onKeyDown=${(e) => { if (e.key === 'Enter') commit(e); else if (e.key === 'Escape') { done.current = true; setEdit(false); } }} />`;
  return html`<button type="button" class=${cx('nsf-hold', value > 0 && 'on')} data-tip=${gloss('hold', [`Hold at ${at}`, `${value || 0} min`], { note: 'Click to type the extra minutes (0–600) before the next departure. Nothing changes until you save.' })} onClick=${() => { done.current = false; setText(String(value || 0)); setEdit(true); }}>${value > 0 ? `+${value}` : '+0'}</button>`;
}

function TailEditor({ store, p, draft, dirty, setDraft, dropDraft, routes }) {
  const st = store.game, me = store.me, m = aircraft(p.model);
  const [panel, setPanel] = useState(null); // 'copy' | 'move'
  const [shift, setShift] = useState(30);
  const [copyTo, setCopyTo] = useState(() => new Set());
  const [moveTo, setMoveTo] = useState('');
  const legs = useMemo(() => calcLegs(me, p.model, draft), [me.pol?.turnNB, me.pol?.turnWB, p.model, draft]);
  const issue = draftIssue(me, p.model, draft, legs);
  const fits = legs.map((l) => legFit(p.model, l.from, l.to));
  const last = draft.chain[draft.chain.length - 1];
  const open = draft.chain.length > 0 && last !== draft.base;
  const dep0 = legs[0]?.dep ?? 0;
  const span = legs.length ? legs[legs.length - 1].arr - legs[0].dep : 0;
  const need = legs.length ? span + turnMinutes(me, p.model, legs[legs.length - 1].blockH) : 0;
  const blockMin = legs.reduce((s, l) => s + l.block, 0);
  const upd = (patch) => setDraft(tidy({ ...draft, ...patch }));
  const setHold = (i, v) => { const holds = draft.holds.slice(); holds[i] = v; setDraft({ ...draft, holds }); };
  const removeStop = (i) => { const chain = draft.chain.slice(), holds = draft.holds.slice(); chain.splice(i, 1); holds.splice(i, 1); setDraft(tidy({ ...draft, chain, holds })); };
  const append = (id) => {
    if (!id) return;
    // the aircraft is already there: say so instead of ignoring the entry
    if (id === (last || draft.base)) { toast(`${p.reg} is already at ${apCode(id)}${draft.chain.length ? '' : ' (its base)'}: the next stop has to be a different airport.`, 'warn'); return; }
    setDraft({ ...draft, chain: [...draft.chain, id], holds: [...draft.holds, 0] });
  };
  const toggleDay = (i) => { const d = (draft.days ^ (1 << i)) & 127; if (d) setDraft({ ...draft, days: d }); };
  const stopTip = useCallback((id) => stopPreviewTip(me, p, draft, id), [me, p, draft]);
  const save = async () => { const r = await store.act({ type: 'tailSet', planeId: p.id, base: draft.base, depLocal: draft.depLocal, days: draft.days, chain: draft.chain, holds: draft.holds }); if (r.ok) dropDraft(); };
  const clear = async () => { if (!(await confirmDialog({ title: `Clear ${p.reg}'s timetable?`, text: 'The aircraft becomes idle. Routes it flew stay open (with no flights if nothing else serves them).', confirmLabel: 'Clear timetable', danger: true }))) return; const r = await store.act({ type: 'tailClear', planeIds: [p.id] }); if (r.ok) dropDraft(); };
  const sameIdle = (me.fleet || []).filter((q) => q.id !== p.id && q.model === p.model && !q.chain?.length && q.status !== 'sold');
  const sameBusy = (me.fleet || []).filter((q) => q.id !== p.id && q.model === p.model && q.chain?.length);
  const anyIdle = (me.fleet || []).filter((q) => q.id !== p.id && !q.chain?.length);
  const saved = p.chain?.length > 0;
  const weekly = legs.length * daysN(draft.days);
  const lfOf = (a, b) => { const s = routes.get(pairKey(a, b))?.stat; return s && !s.idle ? s.lf : null; };
  const saveWhy = !draft.base ? 'Pick a base airport first.' : issue ? `Fix the timetable first: it ${issue.text}.` : !dirty ? 'Nothing has changed since the last save.' : null;
  const th = (label, text, cls) => html`<th class=${cx(cls, 'has-tip')} title=${text}><span class="th-l">${label}</span></th>`;
  return html`<div class="nsf-editor" onClick=${(e) => e.stopPropagation()}>
    <div class="nsf-ed-head">
      <${PlaneIcon} model=${p.model} width=${72} tip=${planeTip(p.model)} />
      <div class="grow" style="min-width:0"><div class="strong ellipsis">${m?.name || p.model}</div>
        <div class="xs muted ellipsis">${num(p.age, 1)} years old · ${p.own === 'lease' ? `leased${p.lease?.endT != null ? ` to ${dateOf(p.lease.endT)}` : ''}` : `owned, worth ${money(p.value)}`}${p.checkT != null ? html` · <span class="term" tabindex="0" data-tip=${gloss('heavyCheck', ['This aircraft', dateOf(p.checkT)], p.checkCost && ['Cost', money(p.checkCost)])}>heavy check ${dateOf(p.checkT)}</span>` : ''}</div></div>
    </div>
    ${p.problem && !dirty && html`<div class="banner bad mb-2"><span class="ico">!</span><div><b>This timetable is not flying:</b> it ${p.problem}.</div></div>`}
    ${p.status !== 'active' && html`<div class="banner warn mb-2"><span class="ico">!</span><div>${p.status === 'check' ? 'In heavy maintenance this month — a spare of the same type or a sister type covers it if you have one.' : `Status: ${p.status}.`}</div></div>`}
    <div class="nsf-ed-grid">
      <${AirportPicker} label=${html`Base (overnights) <${Info} tip=${tipText('Base', 'Where the aircraft starts and ends its day. The chain must return here.', 'Any airport works; changing the base keeps the stops and re-times them from the new start.')} />`} small=${true} value=${draft.base} onChange=${(id) => id && upd({ base: id })} />
      <label class="field"><span class="label"><span>First departure (${apCode(draft.base) || 'base'} local) <${Info} tip=${gloss('tail', { note: 'Every later leg follows from this time: block time, then the scheduled turn, then any hold. On Schedule you can also drag the whole day.' })} /></span></span>
        <${TimeInput} small=${true} value=${draft.depLocal} label="First departure, local time at the base" onChange=${(v) => setDraft({ ...draft, depLocal: v })} /></label>
    </div>
    <div class="field mt-2" role="group" aria-label="Operating days"><span class="label"><span>Operating days <${Info} tip=${tipText('Operating days', 'The days of the week this rotation starts. A rotation that needs more than 24 hours cannot fly daily: leave days out so one finishes before the next starts.', 'Fewer days mean fewer weekly flights on every route in the chain.')} /></span><span class="muted">${daysMaskLabel(draft.days)}</span></span>
      <div class="row tight nowrap">${DAY_LETTERS.map((l, i) => html`<button type="button" key=${i} class=${cx('nsf-day', draft.days & (1 << i) && 'on')} aria-pressed=${String(!!(draft.days & (1 << i)))} aria-label=${DAY_NAMES[i]} onClick=${() => toggleDay(i)}>${l}</button>`)}
        <button type="button" class="linkbtn xs" style="margin-left:6px" title="Fly all seven days" onClick=${() => setDraft({ ...draft, days: 127 })}>Daily</button>
        <button type="button" class="linkbtn xs" title="Fly Monday to Friday only" onClick=${() => setDraft({ ...draft, days: 31 })}>Weekdays</button></div></div>
    <div class="field mt-2" role="group" aria-label="Route"><span class="label"><span>Route <${Info} tip=${tipText('Route chain', 'The airports this aircraft visits, in order, ending back at its base. Each arrow is one flight.', 'The small +N on a stop is a hold: extra ground minutes there before the next flight.', { note: 'A percentage on a stop is last month’s load factor on the leg into it.' })} /></span>${draft.holds.some((hd) => hd > 0) && html`<button type="button" class="linkbtn xs" title=${gloss('hold', { note: 'Sets every hold in this draft to zero. Nothing changes until you save.' })} onClick=${() => setDraft({ ...draft, holds: draft.holds.map(() => 0) })}>Clear holds</button>`}</span>
      <div class="nsf-chain">
        <span class="nsf-stop base" title=${tipText(`${apCode(draft.base) || 'Base'}${airport(draft.base) ? ` · ${airport(draft.base).city}` : ''}`, 'Base: the day starts and ends here.', legs[0] && ['First departure', `${hhmm(toLocal(legs[0].dep, draft.base))} local`])}><b class="code">${apCode(draft.base) || '—'}</b></span>
        ${draft.chain.map((id, i) => { const from = i ? draft.chain[i - 1] : draft.base, lf = lfOf(from, id), bad = fits[i] || id === from; return html`<span class="nsf-arrow" key=${'a' + i}>→</span>
          <span key=${'s' + i} class=${cx('nsf-stop', id === draft.base && 'home', bad && 'bad')} title=${fits[i] ? tipText(`${apCode(id)} · ${airport(id)?.city || ''}`, { warn: `${fits[i]}.` }) : tipText(`${apCode(id)} · ${airport(id)?.city || ''}`, apCodeAlt(id) || null, ['Leg', `${pairCode(from, id, '→')} · ${num(distanceMi(from, id))} mi`], legs[i] && ['Block time', durMin(legs[i].block)], legs[i] && ['Arrives', `${hhmm(toLocal(legs[i].arr, id))} local`], legs[i + 1] && ['On the ground', `${legs[i + 1].turn} min turn${legs[i + 1].hold ? ` + ${legs[i + 1].hold} min hold` : ''}`], lf != null && ['Load factor, last month', pct(lf)])}>
            <b class="code">${apCode(id)}</b>${lf != null && html`<span class="lf num">${pct(lf)}</span>`}
            ${i < draft.chain.length - 1 && html`<${HoldChip} value=${draft.holds[i + 1] || 0} at=${apCode(id)} onChange=${(v) => setHold(i + 1, v)} />`}
            <button type="button" class="x" aria-label=${`Remove the stop at ${apCode(id)}`} title=${`Take ${apCode(id)} out of the chain. Nothing changes until you save.`} onClick=${() => removeStop(i)}>×</button>
          </span>`; })}
        <span class="nsf-arrow">${draft.chain.length ? '→' : ''}</span>
        <span class="nsf-add"><${AirportPicker} small=${true} value=${null} placeholder="+ airport or city" keepFocus=${true} optTip=${stopTip} onChange=${append} /></span>
        ${open && html`<${Btn} small=${true} tip=${`Adds the flight back to ${apCode(draft.base)}. A timetable must end the day at its base.`} onClick=${() => append(draft.base)}>↩ Return to ${apCode(draft.base)}<//>`}
      </div>
    </div>
    ${legs.length > 0 && html`<div class="table-wrap mt-2"><table class="dt nsf-legs"><thead><tr><th>Leg</th>${th('Departs', 'Local time at the departure airport. +1 marks a time on the day after the first departure.')}${th('Arrives', 'Local time at the arrival airport. +1 marks a time on the day after the first departure.')}${th('Block', gloss('blockTime'), 'r')}${th('Ground before', gloss('turn', { note: 'The figure is the scheduled turn for this type before the leg; “+N hold” is extra time you added.' }), 'r')}</tr></thead><tbody>
      ${legs.map((l, i) => html`<tr key=${i} class=${fits[i] ? 'bad' : ''}><td><span class="code">${pairCode(l.from, l.to, '→')}</span></td>
        <td>${hhmm(toLocal(l.dep, l.from))}<sup>${dayMark(l.dep, l.from, dep0, draft.base)}</sup></td><td>${hhmm(toLocal(l.arr, l.to))}<sup>${dayMark(l.arr, l.to, dep0, draft.base)}</sup></td>
        <td class="r">${durMin(l.block)}</td><td class="r">${i ? html`${l.turn}m${l.hold ? html` <span class="nsf-holdtxt">+${l.hold} hold</span>` : ''}` : '—'}</td></tr>`)}
    </tbody></table></div>
    <div class="xs muted mt-1">${!dirty && p.reg && (p.chain || []).length > 0 && html`<a class="linkcode" href=${href('track', 'tail', p.reg)} data-tip=${tipText(`${p.reg} on the Flight tracker`, 'Where it is now on a typical day of this month, and the route each leg files.')}>Watch ${p.reg} on the tracker</a> · `}Times are local at each airport. ${plural('flight', legs.length)} · ${durMin(blockMin)} in the air · day length ${durMin(need)} with the final turn${((draft.days ?? 127) & 127) === 127 ? ' of 24h' : ''}.</div>`}
    ${legs.length === 0 && html`<div class="xs muted mt-2">Add the airports this aircraft visits in order. It must end the day back at its base.</div>`}
    ${issue && html`<div class="banner warn mt-2"><span class="ico">!</span><div>This timetable ${issue.text}.</div></div>`}
    ${fits.filter(Boolean).slice(0, 2).map((f, i) => html`<div class="banner bad mt-2" key=${i}><span class="ico">!</span><div>${f}.</div></div>`)}
    <div class="row tight mt-2">
      <${Btn} small=${true} kind="primary" disabled=${!dirty || !!issue || !draft.base} tip=${saveWhy ? tipText(null, { warn: saveWhy }) : tipText('Save timetable', draft.chain.length ? 'The aircraft flies this day from the next month that runs. Routes and stations are created for new airport pairs.' : 'Saving an empty chain clears the timetable: the aircraft becomes idle.', 'Flights need slots, rights and gates where those are scarce; the reply says what is missing.', { note: 'Free. It can be edited again at any time.' })} onClick=${save}>${draft.chain.length || !saved ? 'Save' : 'Save (clears it)'}<//>
      ${dirty && html`<${Btn} small=${true} kind="ghost" tip="Drop the unsaved changes and show the saved timetable again." onClick=${dropDraft}>Revert<//>`}
      ${dirty && html`<span class="nsf-unsaved xs">unsaved</span>`}
      <span class="spacer"></span>
      ${saved && html`<${Btn} small=${true} kind=${panel === 'copy' ? 'accent' : undefined} disabled=${dirty} tip=${dirty ? tipText(null, { warn: 'Save or revert your changes first.' }) : tipText('Copy to sister ships', 'Gives other aircraft of this type the same day, each a few minutes later than the one before.', { note: 'A scheduled aircraft you tick has its timetable replaced. No undo: edit or clear the copies.' })} onClick=${() => setPanel(panel === 'copy' ? null : 'copy')}>Copy to…<//>`}
      ${saved && html`<${Btn} small=${true} kind=${panel === 'move' ? 'accent' : undefined} disabled=${dirty} tip=${dirty ? tipText(null, { warn: 'Save or revert your changes first.' }) : tipText('Move timetable', `Hands this whole day to another idle aircraft, of any type that can fly it; ${p.reg} becomes idle. This is how one aircraft replaces another.`, { note: 'Undo by moving it back.' })} onClick=${() => setPanel(panel === 'move' ? null : 'move')}>Move to…<//>`}
      ${saved && html`<${Btn} small=${true} kind="danger" tip=${tipText('Clear timetable', `${p.reg} becomes idle: a spare for its type. The routes it flew stay open, with fewer or no flights.`, { note: 'Asks first. No undo: build or copy the timetable again.' })} onClick=${clear}>Clear<//>`}
    </div>
    ${panel === 'copy' && html`<div class="nsf-sub mt-2">
      <div class="strong small">Copy this timetable to other ${shortModel(p.model)} aircraft</div>
      ${sameIdle.length + sameBusy.length === 0 ? html`<div class="muted xs mt-1">No other aircraft of this type in the fleet.</div>` : html`
        <div class="nsf-picklist mt-1">${[...sameIdle, ...sameBusy].map((q) => html`<label class="check" key=${q.id}><input type="checkbox" checked=${copyTo.has(q.id)} onChange=${() => { const s = new Set(copyTo); if (s.has(q.id)) s.delete(q.id); else s.add(q.id); setCopyTo(s); }} /><span class="code">${q.reg}</span><span class="muted xs">${q.chain?.length ? 'scheduled — will be replaced' : 'idle'}</span></label>`)}</div>
        <div class="row mt-2"><${NumberField} small=${true} width=${92} value=${shift} min=${5} max=${240} step=${5} unit="min" tip="Each copy starts this many minutes after the one before, so the flights spread out instead of leaving together." onChange=${setShift} /><span class="xs muted">later for each copy</span><span class="spacer"></span>
          <${Btn} small=${true} kind="primary" disabled=${!copyTo.size} tip=${copyTo.size ? undefined : tipText(null, { warn: 'Tick at least one aircraft.' })} onClick=${async () => { const r = await store.act({ type: 'tailCopy', from: p.id, to: [...copyTo], shift }); if (r.ok) { setCopyTo(new Set()); setPanel(null); } }}>Copy to ${copyTo.size || ''} aircraft<//></div>`}
    </div>`}
    ${panel === 'move' && html`<div class="nsf-sub mt-2">
      <div class="strong small">Move this timetable to another aircraft</div>
      <div class="muted xs">The other aircraft takes over the whole day and ${p.reg} becomes idle. Any type works if it has the range and its speed and turn time still fit the day.</div>
      ${anyIdle.length === 0 ? html`<div class="muted xs mt-1">No idle aircraft to move it to.</div>` : html`<div class="row mt-2 nowrap"><div class="grow"><${Select} small=${true} value=${moveTo} placeholder="Pick an idle aircraft" onChange=${setMoveTo}
        options=${anyIdle.map((q) => ({ value: q.id, label: `${q.reg} · ${shortModel(q.model)} · ${q.seats} seats${q.status !== 'active' ? ` (${q.status})` : ''}` }))} /></div>
        <${Btn} small=${true} kind="primary" disabled=${!moveTo} tip=${moveTo ? undefined : tipText(null, { warn: 'Pick an idle aircraft first.' })} onClick=${async () => { const r = await store.act({ type: 'tailMove', from: p.id, to: moveTo }); if (r.ok) { setPanel(null); setMoveTo(''); } }}>Move<//></div>`}
    </div>`}
    <div class="nsf-cfgline mt-2">
      <span><span class="code term" tabindex="0" data-tip=${gloss('cabin', ['This aircraft', `${p.cfgLabel || '—'} · ${num(p.seats)} seats`])}>${p.cfgLabel || '—'}</span> · ${num(p.seats)} seats · ${m?.cat === 'WB' ? 'widebody' : 'narrowbody'} · range ${num(m?.range)} nm${weekly ? ` · ${num(weekly)} dep/wk` : ''}${p.own === 'lease' ? ' · leased' : ''}</span>
      <a href=${href('fleet', 'cabins', p.model, p.id)}>Edit cabin on Fleet →</a>
    </div>
  </div>`;
}

// =====================================================================================================
// the screen
// =====================================================================================================
function Onboarding({ store, onPicked }) {
  const me = store.me;
  const stations = stationsByDeps(me), hubs = stations.filter(([, s]) => s.type !== 'station');
  const scheduled = (me.fleet || []).some((p) => p.chain?.length);
  const [pick, setPick] = useState(me.home || null);
  const homeOnly = useCallback((a) => a.ctry === me.ctry, [me.ctry]);
  const idle = (me.fleet || []).filter((p) => p.status === 'active' && !p.chain?.length).length;
  if (hubs.length > 0 && (scheduled || (me.routes || []).length > 0)) return null;
  const hub = hubs[0]?.[0];
  const make = async (kind) => { const r = await store.act({ type: 'station', ap: pick, kind }); if (r.ok) onPicked?.(pick); };
  return html`<div class="banner info nsf-onboard mb-3"><span class="ico">★</span><div class="grow">
    <div class="strong big">${hub ? `${apCode(hub)} is your ${STATION_LABEL[hubs[0][1].type]}. Now put aircraft to work.` : 'Start here: pick a hub'}</div>
    ${!hub && html`<div class="dim mt-1">Founding gave you ${plural('aircraft', (me.fleet || []).length, 'aircraft')} and no network. Choose the airport your flights will fan out from — your headquarters city is the obvious first choice, but any airport in your country works. A <b>hub</b> has bank times so flights connect with each other; a <b>focus city</b> is cheaper and smaller.</div>
      <div class="row mt-2"><div style="width:240px"><${AirportPicker} value=${pick} onChange=${setPick} filter=${homeOnly} placeholder="Airport code or city" /></div>
        <${Btn} kind="primary" disabled=${!pick} tip=${pick ? gloss('hub', { note: 'Takes effect at once. It can be turned back into a plain station later.' }) : tipText(null, { warn: 'Pick an airport first.' })} onClick=${() => make('hub')}>Make ${apCode(pick) || '…'} my hub<//>
        <${Btn} disabled=${!pick} tip=${pick ? gloss('focus', { note: 'Takes effect at once. It can be made a hub or a plain station later.' }) : tipText(null, { warn: 'Pick an airport first.' })} onClick=${() => make('focus')}>Make it a focus city<//>
        <span class="muted small">You can also click any airport on the map.</span></div>`}
    ${hub && html`<div class="dim mt-1">Two ways, and you can mix them:</div>
      <div class="nsf-onboard-ways mt-2">
        <div><div class="strong">1 · Schedule aircraft yourself</div><div class="dim small">Pick a tail in the Fleet panel and build its day stop by stop, or use <b>Add round trip</b> and let the scheduler choose the aircraft and the time.</div></div>
        <div><div class="strong">2 · Auto-draft from ${apCode(hub)} <span class="muted">(optional)</span></div><div class="dim small">Puts your ${plural('idle aircraft', idle, 'idle aircraft')} on the strongest routes out of ${apCode(hub)}, picking the smallest type that suits each market (a large fleet keeps a spare or two back). It opens those routes and stations. Nothing is locked: every timetable it writes can be edited, moved or cleared afterwards.</div>
          <div class="mt-2"><${Btn} small=${true} kind="primary" disabled=${!idle} tip=${idle ? DRAFT_TIP : tipText(null, { warn: 'No idle aircraft to put to work.' })} onClick=${() => draftFlow(store, hub)}>Preview an auto-draft from ${apCode(hub)}…<//></div></div>
      </div>`}
  </div></div>`;
}

export default function Network({ store, args }) {
  const st = store.game, me = store.me;
  const cssOk = useCss();
  const [selTail, setSelTail] = useState(null);
  const [selAp, setSelAp] = useState(null);
  const [selRoute, setSelRoute] = useState(null);
  const [focus, setFocus] = useState(null);
  const [tool, setTool] = useState(null); // { mode: 'add' | 'remove', init }
  const [addHub, setAddHub] = useState(false);
  const [hubPick, setHubPick] = useState(null);
  const [hubKind, setHubKind] = useState('hub');
  const [flt, setFlt] = useState({ model: '', base: '', status: 'all' });
  const drafts = useRef(new Map());
  const [, bump] = useState(0);
  const [nav, setNav] = useState(0);
  const listRef = useRef(null);
  const homeOnly = useCallback((a) => a.ctry === me?.ctry, [me?.ctry]);
  const argKey = (args || []).join('/');
  const url = (...a) => { try { history.replaceState(null, '', href('network', ...a)); } catch { /* ignore */ } };

  useEffect(() => {
    if (!me) return;
    if (args[0] === 'tail' && args[1]) { setSelTail(args[1]); setSelAp(null); setSelRoute(null); }
    else if (args[0] === 'route' && args[1]) { setSelRoute(args[1]); setSelAp(null); const r = (me.routes || []).find((x) => x.id === args[1]); if (r) setFocus({ ids: [r.a, r.b], n: Date.now() }); }
    else if (args[0] && airport(args[0])) { setSelAp(args[0]); setSelRoute(null); setFocus({ ids: [args[0]], n: Date.now() }); }
  }, [argKey, nav]);
  // selection rewrites the address without a navigation, so follow real navigations (links, the back button) ourselves
  useEffect(() => { const f = () => setNav((n) => n + 1); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  useEffect(() => { if (selTail) requestAnimationFrame(() => document.getElementById('nsf-tail-' + selTail)?.scrollIntoView({ block: 'nearest' })); }, [selTail]);

  const fleet = me?.fleet || [];
  const routes = useMemo(() => routeIndex(me), [me]);
  const sel = fleet.find((p) => p.id === selTail) || null;
  // a half-edited timetable survives refreshes and switching tails; an untouched one follows the server
  const draftRec = sel ? drafts.current.get(sel.id) : null;
  const draft = useMemo(() => (sel ? draftRec?.d || draftOf(sel, me) : null), [sel && sel.id, sel && sigOf(sel), draftRec]);
  const dirty = !!draftRec;
  const setDraft = (d) => { drafts.current.set(sel.id, { d }); bump((x) => x + 1); };
  const dropDraft = () => { drafts.current.delete(sel.id); bump((x) => x + 1); };
  const tailLegs = useMemo(() => { if (!sel || !draft?.base) return null; const out = []; let from = draft.base; for (const to of draft.chain) { if (to !== from) out.push([from, to]); from = to; } return out; }, [sel && sel.id, draft]);

  if (!me || !st) return null;
  if (!cssOk) return html`<div class="empty"><${Spinner} /></div>`;
  const P = store.staticData?.params || {}, cpi = st.world?.cpi || 1; // params are 2020 dollars
  const pickTail =(id) => { const next = id === selTail ? null : id; setSelTail(next); setSelRoute(null); if (next) url('tail', next); else url(); };
  const pickAirport = (id) => { setSelAp(id); if (id) { setSelRoute(null); url(id); } else if (!selTail) url(); };
  const pickRoute = (id) => { setSelRoute(id); if (id) { setSelAp(null); url('route', id); } };
  const stations = stationsByDeps(me);
  const hubs = stations.filter(([, s]) => s.type !== 'station').sort((a, b) => (b[1].type === 'hub') - (a[1].type === 'hub'));
  const scheduled = fleet.filter((p) => p.chain?.length && !p.problem).length, idle = fleet.filter((p) => !p.chain?.length).length, broken = fleet.filter((p) => p.problem).length;
  const models = [...new Set(fleet.map((p) => p.model))].sort((x, y) => (aircraft(x)?.seats || 0) - (aircraft(y)?.seats || 0));
  const bases = [...new Set(fleet.map((p) => p.base).filter(Boolean))].sort((x, y) => apCode(x).localeCompare(apCode(y)));
  const rankOf = (id) => { const t = me.stations?.[id]?.type; return t === 'hub' ? 0 : t === 'focus' ? 1 : 2; }; // hub-based aircraft first
  const shown = fleet.filter((p) => (!flt.model || p.model === flt.model) && (!flt.base || p.base === flt.base)
    && (flt.status === 'all' || (flt.status === 'idle' ? !p.chain?.length : flt.status === 'problem' ? !!p.problem || drafts.current.has(p.id) : p.chain?.length > 0)) || p.id === selTail)
    .sort((a, b) => (b.chain?.length > 0) - (a.chain?.length > 0) || rankOf(a.base) - rankOf(b.base) || (a.base || '').localeCompare(b.base || '') || (a.depLocal ?? 0) - (b.depLocal ?? 0) || a.reg.localeCompare(b.reg));
  // with a tail open, an airport clicked on the map can go straight into its day (the editor shows the result; nothing is saved until Save)
  const addStop = (id, back) => { if (!sel || !draft) return; const last = draft.chain.length ? draft.chain[draft.chain.length - 1] : draft.base; if (id === last) return; const chain = [...draft.chain, id], holds = [...draft.holds, 0]; if (back && id !== draft.base) { chain.push(draft.base); holds.push(0); } setDraft({ ...draft, chain, holds }); toast(`${apCode(id)} added to ${sel.reg}'s day${back && id !== draft.base ? ` with the flight back to ${apCode(draft.base)}` : ''}: save the timetable to keep it.`, 'ok', { ms: 3500 }); };
  const popover = selAp ? html`<${AirportCard} key=${selAp} store=${store} id=${selAp} tail=${sel && draft ? { p: sel, draft } : null} onAddStop=${addStop} onClose=${() => pickAirport(null)} onRoundTrip=${(init) => setTool({ mode: 'add', init: { ...init, n: Date.now() } })} />`
    : selRoute && (me.routes || []).some((r) => r.id === selRoute) ? html`<${RouteCard} store=${store} routeId=${selRoute} onClose=${() => { setSelRoute(null); url(); }} />` : null;
  const addHubNow = async () => { const r = await store.act({ type: 'station', ap: hubPick, kind: hubKind }); if (r.ok) { setAddHub(false); setSelAp(hubPick); setFocus({ ids: [hubPick], n: Date.now() }); setHubPick(null); } };

  return html`<div class="nsf-screen">
    <${Onboarding} store=${store} onPicked=${(id) => { setSelAp(id); setFocus({ ids: [id], n: Date.now() }); }} />
    <div class="row nsf-hubrow mb-2">
      <span class="muted small">Hubs</span>
      ${hubs.map(([id, s]) => html`<button type="button" key=${id} class=${cx('chip', s.type, selAp === id && 'on')} data-tip=${tipText(`${apCode(id)} · ${airport(id)?.city || ''}`, `Your ${STATION_LABEL[s.type]}. Banks: ${(s.bankT || []).length ? s.bankT.map((b) => hhmm(b)).join(' · ') : 'none (a rolling timetable)'}.`, ['Departures a day', perDay(s.deps || 0)], ['Gates', s.constrained ? `${num(s.gates || 0)} held · peak ${num(s.need)}` : `peak ${num(s.need)}`], s.lounge > 0 && ['Lounge', `${num(s.lounge)} seats`], { note: 'Click to centre the map here and open the station card.' })} onClick=${() => { pickAirport(id); setFocus({ ids: [id], n: Date.now() }); }}>${s.type === 'hub' ? '★' : '◆'} ${apCode(id)}</button>`)}
      ${hubs.length === 0 && html`<span class="muted small">none yet</span>`}
      ${!addHub ? html`<button type="button" class="linkbtn" data-tip=${gloss('hub', { note: 'A focus city is the smaller, cheaper kind: you choose which in the next step.' })} onClick=${() => setAddHub(true)}>+ Add hub</button>` : html`<span class="row tight nowrap nsf-addhub">
        <span style="width:200px"><${AirportPicker} small=${true} value=${hubPick} onChange=${setHubPick} filter=${homeOnly} autoFocus=${true} placeholder="Airport in your country" /></span>
        <select class="select sm" style="width:auto" aria-label="Station type" title=${tipText('Hub or focus city', ['Hub, a month', `${money((P.hub?.fixed || 0) * cpi)} + ${money((P.hub?.perDep || 0) * cpi)}/daily dep.`], ['Focus city, a month', money((P.focus?.fixed || 0) * cpi)], { note: 'Both sell connections; a hub connects faster and sells longer layovers.' })} value=${hubKind} onChange=${(e) => setHubKind(e.target.value)}><option value="hub">Hub</option><option value="focus">Focus city</option></select>
        <${Btn} small=${true} kind="primary" disabled=${!hubPick} tip=${hubPick ? gloss(hubKind, { note: 'Takes effect at once; “Make station” on the airport card turns it back.' }) : tipText(null, { warn: 'Pick an airport in your country first.' })} onClick=${addHubNow}>Add<//><${Btn} small=${true} kind="ghost" onClick=${() => setAddHub(false)}>Cancel<//></span>`}
      <span class="spacer"></span>
      <span class="muted small" data-tip=${tipText('Your network', ['Hubs', num(stations.filter(([, x]) => x.type === 'hub').length)], ['Focus cities', num(stations.filter(([, x]) => x.type === 'focus').length)], ['Other stations', num(stations.filter(([, x]) => x.type === 'station').length)], ['Routes', num((me.routes || []).length)], ['Departures a week', num(me.depsWeek)], ['Connections a week', num(me.connWeek)])}>${plural('station', stations.length)} · ${plural('route', (me.routes || []).length)} · ${num(me.depsWeek)} departures a week</span>
    </div>
    <div class="nsf-net">
      <${NetMap} st=${st} me=${me} tailLegs=${tailLegs} tailCtx=${sel && draft ? { p: sel, draft } : null} selAp=${selAp} selRoute=${selRoute} focus=${focus} onAirport=${pickAirport} onRoute=${pickRoute} popover=${popover} />
      <section class="panel nsf-fleet">
        <header class="panel-head"><h3>Fleet</h3><span class="sub" data-tip=${gloss('spare', ['Flying a timetable', num(scheduled)], ['Idle (spares)', num(idle)], broken > 0 && ['Timetable cannot fly', num(broken)])}>${num(scheduled)} active, ${num(idle)} idle${broken ? html` · <span class="warn-text">${broken} not flying</span>` : ''}</span><span class="spacer"></span>
          <${Btn} small=${true} kind=${tool?.mode === 'add' ? 'accent' : undefined} tip="Opens the round-trip tool: name two airports and the scheduler finds the aircraft and the time. Nothing is scheduled until you press Add." tipPos="left" onClick=${() => setTool(tool?.mode === 'add' ? null : { mode: 'add' })}>Add round trip<//>
          <${Btn} small=${true} kind=${tool?.mode === 'remove' ? 'accent' : 'ghost'} tip="Opens the tool that takes daily round trips off a route. Nothing is removed until you press Remove there." tipPos="left" onClick=${() => setTool(tool?.mode === 'remove' ? null : { mode: 'remove' })}>Remove<//>
        </header>
        ${tool && html`<${RoundTripTool} store=${store} mode=${tool.mode} init=${tool.init} onClose=${() => setTool(null)} />`}
        <div class="nsf-filter">
          <select class="select sm" aria-label="Filter by type" title="Show only aircraft of one type" value=${flt.model} onChange=${(e) => setFlt({ ...flt, model: e.target.value })}><option value="">All types</option>${models.map((id) => html`<option key=${id} value=${id}>${shortModel(id)} (${fleet.filter((p) => p.model === id).length})</option>`)}</select>
          <select class="select sm" aria-label="Filter by base" title="Show only aircraft that overnight at one airport" value=${flt.base} onChange=${(e) => setFlt({ ...flt, base: e.target.value })}><option value="">All bases</option>${bases.map((id) => html`<option key=${id} value=${id}>${apCode(id)}</option>`)}</select>
          <select class="select sm" aria-label="Filter by status" title="Scheduled: has a timetable. Idle: none (a spare). Needs attention: a timetable that cannot fly, or unsaved edits." value=${flt.status} onChange=${(e) => setFlt({ ...flt, status: e.target.value })}><option value="all">All</option><option value="sched">Scheduled</option><option value="idle">Idle</option><option value="problem">Needs attention</option></select>
        </div>
        <div class="nsf-tails" ref=${listRef}>
          ${fleet.length === 0 && html`<${EmptyState} title="No aircraft" text="Buy or lease aircraft on the Fleet screen." action=${html`<${Btn} small=${true} onClick=${() => go('fleet', 'market')}>Aircraft market<//>`} />`}
          ${fleet.length > 0 && shown.length === 0 && html`<div class="empty">No aircraft match the filters.</div>`}
          ${shown.map((p) => { const on = p.id === selTail, legs = on && draft ? calcLegs(me, p.model, draft) : absLegs(p), has = p.chain?.length > 0, unsaved = drafts.current.has(p.id);
            return html`<div key=${p.id} id=${'nsf-tail-' + p.id} class=${cx('nsf-tail', on && 'sel', !has && 'idle')}>
              <button type="button" class="nsf-tail-head" aria-expanded=${String(on)} onClick=${() => pickTail(p.id)}>
                <span class="l1"><b class="code">${p.reg}</b><span class="nsf-type" data-tip=${tailTip(p, st.game)}><${PlaneIcon} model=${p.model} width=${30} /><span class="ellipsis">${shortModel(p.model)}</span></span>
                  ${p.problem && html`<${Badge} kind="bad" tip=${tipText('Not flying', `This timetable ${p.problem}.`, { note: 'Open the aircraft to fix it; until then none of its flights operate.' })}>not flying<//>`}${unsaved && !on && html`<${Badge} kind="warn" tip="You edited this timetable and have not saved it. Open the aircraft to save or revert.">unsaved<//>`}${p.status !== 'active' && html`<${Badge} kind="warn" tip=${p.status === 'check' ? gloss('heavyCheck') : `Out of service this month: ${p.status}. A spare of the type or a sister type covers its flights if you have one.`}>${p.status}<//>`}
                  <span class="spacer"></span><span class="meta" data-tip=${has ? gloss('util', ['This aircraft', `${num(p.blockDay, 1)} h a day`], ['Flights a day', num(p.legs.length)], ['Days', daysMaskLabel(p.days)], ['Overnights at', apCode(p.base)]) : gloss('spare')}>${has ? html`${p.legs.length} flights · ${num(p.blockDay, 1)} h/day · base <span class="code">${apCode(p.base)}</span>` : 'idle'}</span></span>
                <${DayBar} legs=${legs} base=${on && draft ? draft.base : p.base} tone=${on ? 'sel' : ''} problem=${!!p.problem} tip=${has ? `${p.reg}’s day from 04:00 to 04:00, ${apCode(on && draft ? draft.base : p.base)} local time: each block is a flight, the gaps are time on the ground.` : undefined} />
              </button>
              ${on && draft && html`<${TailEditor} key=${p.id} store=${store} p=${p} draft=${draft} dirty=${dirty} setDraft=${setDraft} dropDraft=${dropDraft} routes=${routes} />`}
            </div>`; })}
        </div>
      </section>
    </div>
  </div>`;
}
