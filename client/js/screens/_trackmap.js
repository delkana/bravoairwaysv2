// Flight tracker — the radar map: a light canvas map of its own (flat North America or a globe) with every airborne aircraft drawn as a
// small glyph in its airline's colour. The outlines and airports are drawn into a cached layer that is only redrawn when the view changes;
// each frame copies that layer and draws the aircraft over it. A frame is only drawn when something moved by a fraction of a pixel.
// For checks from the console: canvas._trk = { ms (last frame), avg, drawn, frames }.
import { html, useState, useEffect, useRef, useLayoutEffect } from '/vendor/preact.mjs';
import { apCode, clamp } from '../lib.js';
import { showTip, hideTip, Spinner } from '../ui.js';
import { loadGeo, loadGeoDetail, cssVars } from './_nsf.js';
import { clock, elapsedAt, distFrac, slerp, lonOf, latOf, unitVec } from './_track.js';

const RAD = Math.PI / 180;
const TOKENS = ['--trk-sea', '--trk-land', '--trk-land-home', '--trk-coast', '--trk-state', '--trk-border', '--trk-ap', '--trk-ap-label', '--trk-halo', '--trk-edge', '--trk-track', '--trk-sel', '--trk-globe-rim', '--trk-space', '--mono'];
const NA_FIT = [[-124.5, 31], [-66.5, 27], [-127, 51], [-61, 47.5], [-97, 25], [-80, 25.5]];
const M = 72; // margin (CSS px) drawn around the cached outline layer, so a pan or a followed aircraft only shifts it

// ---- aircraft glyphs (top view, nose up, unit box): right half, mirrored
const HALF = {
  jet: [[0, -1], [0.07, -0.93], [0.1, -0.8], [0.1, -0.28], [0.92, 0.15], [0.92, 0.27], [0.1, 0.08], [0.08, 0.6], [0.38, 0.82], [0.38, 0.92], [0.05, 0.86], [0, 0.95]],
  wide: [[0, -1], [0.1, -0.92], [0.14, -0.78], [0.14, -0.3], [0.98, 0.13], [0.98, 0.25], [0.14, 0.1], [0.11, 0.62], [0.42, 0.83], [0.42, 0.93], [0.07, 0.88], [0, 0.96]],
  prop: [[0, -1], [0.08, -0.9], [0.1, -0.7], [0.1, -0.42], [0.95, -0.37], [0.95, -0.2], [0.1, -0.17], [0.08, 0.6], [0.36, 0.66], [0.36, 0.82], [0.05, 0.84], [0, 0.95]],
};
const GLYPH_PX = [13, 16, 21]; // nose to tail at zoom 1: regional, narrowbody, widebody
const shapeOf = (f) => (f.size === 2 ? 'wide' : f.size === 0 && !f.ty.jet ? 'prop' : 'jet');
function glyphPath(shape, half) {
  const pts = HALF[shape], p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x * half, y * half) : p.moveTo(x * half, y * half)));
  for (let i = pts.length - 2; i > 0; i--) p.lineTo(-pts[i][0] * half, pts[i][1] * half);
  p.closePath();
  return p;
}

export function TrackMap({ data, hidden, sizes, sel, selAp, follow, globe, codes, ctl, onPick, onAirport, onEmpty, onFollowBreak, aircraftTip, airportTip, children }) {
  const wrap = useRef(null), cvs = useRef(null);
  const [geo, setGeo] = useState(null), [detail, setDetail] = useState(null), [err, setErr] = useState(null);
  const S = useRef(null);
  if (!S.current) S.current = { w: 0, h: 0, dpr: 1, view: { k: 1, x: 0, y: 0, lon: -97, lat: 39 }, bm: null, bmView: null, bmDirty: true, dirty: true, lastT: -1, lastDraw: 0, hover: -1, hoverAp: null,
    drawn: { n: 0, xs: new Float32Array(256), ys: new Float32Array(256), fi: new Int32Array(256), hd: new Float32Array(256) }, aps: [], sprites: new Map(), theme: '', tok: null, ptrs: new Map(), drag: null, anim: null, perf: { avg: 0, n: 0 }, tmp: [0, 0, 0], tmp2: [0, 0, 0] };
  const P = useRef({}); // the latest props, read by the animation loop
  P.current = { data, hidden, sizes, sel, selAp, follow, globe, codes, onPick, onAirport, onEmpty, onFollowBreak, aircraftTip, airportTip };

  useEffect(() => { let live = true; loadGeo().then((g) => { if (live) setGeo(g); loadGeoDetail().then((d) => { if (live && d) setDetail(d); }); }, (e) => { if (live) setErr(e.message); }); return () => { live = false; }; }, []);

  // ---- the projection and outlines for the size and the view type
  const build = () => {
    const s = S.current, g = geo; if (!g || s.w < 40 || s.h < 40) { s.scene = null; return; }
    const { d3 } = g, { w, h } = s, phone = w < 640;
    const sc = { flat: !globe, d3 };
    if (!globe) {
      const proj = d3.geoConicEqualArea().parallels([29.5, 45.5]).rotate([96, 0]);
      proj.fitExtent([[18, phone ? 64 : 70], [w - 18, h - (phone ? 128 : 96)]], { type: 'MultiPoint', coordinates: NA_FIT });
      sc.proj = proj; sc.scale0 = proj.scale();
      const path = d3.geoPath(proj), p2 = (o) => { const p = new Path2D(); if (o) path.context(p)(o); path.context(null); return p; };
      const src = detail || g, feats = src.countries.features.filter((f) => f.id !== '010');
      const us = g.usNation.type === 'FeatureCollection' ? g.usNation.features : [g.usNation];
      sc.land = p2({ type: 'FeatureCollection', features: feats.filter((f) => f.id !== '840' && f.id !== '124') });
      sc.home = p2({ type: 'FeatureCollection', features: [...feats.filter((f) => f.id === '124'), ...us] });
      sc.under = p2({ type: 'FeatureCollection', features: feats.filter((f) => f.id === '840') });
      sc.borders = p2(src.borders); sc.states = p2(g.usMesh);
      sc.lakes = g.lakes ? p2(g.lakes) : null; sc.provinces = g.provinces ? p2(g.provinces) : null;
    } else {
      sc.scale0 = Math.max(80, Math.min(w - 32, h - 120) / 2);
      sc.cx = w / 2; sc.cy = h / 2 - (phone ? 24 : 12);
      sc.proj = d3.geoOrthographic().translate([sc.cx, sc.cy]).clipAngle(90).precision(0.7);
      sc.kHome = clamp(Math.min((w * 0.84) / (0.78 * sc.scale0), (h * 0.7) / (0.46 * sc.scale0)), 1, 6);
    }
    s.scene = sc; s.geo = g; s.detail = detail;
    s.bmDirty = true; s.dirty = true;
    if (s.viewFor !== !!globe) { s.viewFor = !!globe; s.view = homeView(); s.anim = null; }
  };
  const homeView = () => { const sc = S.current.scene; return sc && !sc.flat ? { k: sc.kHome, x: 0, y: 0, lon: -97, lat: 40 } : { k: 1, x: 0, y: 0, lon: -97, lat: 39 }; };

  useLayoutEffect(() => {
    const el = wrap.current; if (!el) return undefined;
    const read = () => { const s = S.current; const w = el.clientWidth, h = el.clientHeight; if (w !== s.w || h !== s.h) { s.w = w; s.h = h; build(); } };
    const s = S.current; s.w = el.clientWidth; s.h = el.clientHeight; build();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(read) : null; ro?.observe(el);
    return () => ro?.disconnect();
  }, [geo, detail, globe]);
  useEffect(() => { S.current.dirty = true; }, [data, hidden, sizes, sel, selAp]);
  useEffect(() => { S.current.bmDirty = true; S.current.dirty = true; }, [data, codes]);

  // ---- view helpers
  const markView = () => { S.current.dirty = true; };
  const clampView = (v) => {
    const s = S.current, sc = s.scene; if (!sc) return v;
    if (sc.flat) { v.k = clamp(v.k, 0.3, 48); const lim = Math.max(s.w, s.h) * v.k; v.x = clamp(v.x, -lim, s.w + lim * 0.3); v.y = clamp(v.y, -lim, s.h + lim * 0.3); }
    else { v.k = clamp(v.k, 0.7, 40); v.lat = clamp(v.lat, -80, 80); v.lon = ((v.lon + 540) % 360) - 180; }
    return v;
  };
  const zoomAt = (f, px, py) => {
    const s = S.current, sc = s.scene; if (!sc) return;
    s.anim = null;
    const v = s.view, k = clamp(v.k * f, sc.flat ? 0.3 : 0.7, sc.flat ? 48 : 40), r = k / v.k;
    if (sc.flat) s.view = clampView({ ...v, k, x: px - (px - v.x) * r, y: py - (py - v.y) * r });
    else s.view = clampView({ ...v, k });
    markView();
  };
  /** base position of lon/lat on the flat map */
  const baseOf = (lon, lat) => S.current.scene.proj([lon, lat]);
  /** tween the view so (lon, lat) is in the middle, at zoom at least kMin */
  const centerOn = (lon, lat, kMin = 0, ms = 600) => {
    const s = S.current, sc = s.scene; if (!sc) return;
    const v0 = { ...s.view }, k1 = Math.max(v0.k, kMin || 0);
    let v1;
    if (sc.flat) { const b = baseOf(lon, lat); if (!b) return; v1 = clampView({ k: k1, x: s.w / 2 - b[0] * k1, y: s.h / 2 - b[1] * k1, lon, lat }); }
    else v1 = clampView({ ...v0, k: k1, lon, lat });
    s.anim = { v0, v1, t0: performance.now(), ms };
    markView();
  };
  const fitBox = (pts) => { // [[lon, lat]…] into view (flat), or centre on their middle (globe)
    const s = S.current, sc = s.scene; if (!sc || !pts.length) return;
    if (sc.flat) {
      const bs = pts.map(([lo, la]) => baseOf(lo, la)).filter(Boolean); if (!bs.length) return;
      const x0 = Math.min(...bs.map((b) => b[0])), x1 = Math.max(...bs.map((b) => b[0])), y0 = Math.min(...bs.map((b) => b[1])), y1 = Math.max(...bs.map((b) => b[1]));
      const k = clamp(Math.min((s.w * 0.6) / Math.max(30, x1 - x0), (s.h * 0.55) / Math.max(30, y1 - y0)), 0.5, 16);
      const v0 = { ...s.view }, v1 = clampView({ k, x: s.w / 2 - ((x0 + x1) / 2) * k, y: s.h / 2 - ((y0 + y1) / 2) * k, lon: 0, lat: 0 });
      s.anim = { v0, v1, t0: performance.now(), ms: 650 }; markView();
    } else {
      let x = 0, y = 0, z = 0; for (const [lo, la] of pts) { const u = unitVec(lo, la); x += u[0]; y += u[1]; z += u[2]; }
      centerOn(Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD, sc.kHome);
    }
  };
  if (ctl) ctl.current = {
    zoom: (f) => zoomAt(f, S.current.w / 2, S.current.h / 2),
    home: () => { const s = S.current; s.anim = { v0: { ...s.view }, v1: homeView(), t0: performance.now(), ms: 600 }; markView(); },
    centerOn, fitBox,
  };

  // ---- projecting: screen position of a unit vector in the current view → writes [x, y] into out, returns false when hidden
  const makeProjector = () => {
    const s = S.current, sc = s.scene, v = s.view;
    if (sc.flat) {
      const proj = sc.proj, { k, x, y } = v;
      return (u, out) => { const p = proj([Math.atan2(u[1], u[0]) / RAD, Math.asin(clamp(u[2], -1, 1)) / RAD]); if (!p) return false; out[0] = p[0] * k + x; out[1] = p[1] * k + y; return true; };
    }
    const l = v.lon * RAD, p = v.lat * RAD, cl = Math.cos(l), sl = Math.sin(l), cp = Math.cos(p), sp = Math.sin(p);
    const e0 = -sl, e1 = cl, n0 = -sp * cl, n1 = -sp * sl, n2 = cp, c0 = cp * cl, c1 = cp * sl, c2 = sp, R = sc.scale0 * v.k, cx = sc.cx, cy = sc.cy;
    return (u, out) => { const z = u[0] * c0 + u[1] * c1 + u[2] * c2; out[0] = cx + R * (u[0] * e0 + u[1] * e1); out[1] = cy - R * (u[0] * n0 + u[1] * n1 + u[2] * n2); out[2] = z; return z > 0; };
  };
  const pxPerMi = () => { const s = S.current; return s.scene ? (s.scene.scale0 * s.view.k) / 3959 : 0.3; };

  // ---- tokens and sprites (rebuilt when the theme changes)
  const tokens = () => {
    const s = S.current, th = document.documentElement.dataset.theme || 'dark';
    if (s.tok && s.theme === th) return s.tok;
    s.theme = th; s.tok = cssVars(cvs.current, TOKENS); s.sprites.clear(); s.bmDirty = true;
    return s.tok;
  };
  const glyphScale = () => { const s = S.current, sc = s.scene; const k = sc ? (sc.flat ? s.view.k : s.view.k / (sc.kHome || 1)) : 1; return clamp(0.86 + 0.16 * Math.log2(Math.max(0.3, k)), 0.72, 1.5); };
  const sprite = (color, shape, px, mode) => {
    const s = S.current, key = `${color}|${shape}|${px}|${mode}`;
    let sp = s.sprites.get(key);
    if (sp) return sp;
    const dpr = s.dpr, pad = mode === 'sel' ? 9 : 3, size = Math.ceil((px + pad * 2) * dpr), c = document.createElement('canvas');
    c.width = size; c.height = size;
    const g = c.getContext('2d'), T = s.tok;
    g.setTransform(dpr, 0, 0, dpr, size / 2, size / 2);
    const path = glyphPath(shape, px / 2);
    if (mode === 'sel') { g.shadowColor = T['--trk-sel']; g.shadowBlur = 8 * dpr; }
    g.fillStyle = color; g.fill(path);
    g.shadowBlur = 0;
    g.lineJoin = 'round';
    g.lineWidth = mode === 'sel' || mode === 'hov' ? 1.5 : 0.9;
    g.strokeStyle = mode === 'sel' ? T['--trk-sel'] : mode === 'hov' ? '#ffffff' : T['--trk-edge'];
    g.stroke(path);
    sp = { c, half: size / dpr / 2 };
    if (s.sprites.size > 400) s.sprites.clear();
    s.sprites.set(key, sp);
    return sp;
  };

  // ---- the cached layer: outlines, airports with traffic and their labels
  const renderBase = () => {
    const s = S.current, sc = s.scene, T = s.tok, dpr = s.dpr, v = s.view, { w, h } = s, data0 = P.current.data;
    const mg = sc.flat ? M : 0, W = w + 2 * mg, H = h + 2 * mg;
    if (!s.bm) s.bm = document.createElement('canvas');
    const bm = s.bm;
    if (bm.width !== Math.round(W * dpr) || bm.height !== Math.round(H * dpr)) { bm.width = Math.round(W * dpr); bm.height = Math.round(H * dpr); }
    const g = bm.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = sc.flat ? T['--trk-sea'] : T['--trk-space']; g.fillRect(0, 0, W, H);
    g.lineJoin = 'round'; g.lineCap = 'round';
    s.bmFast = false;
    let paths = sc;
    if (sc.flat) g.setTransform(dpr * v.k, 0, 0, dpr * v.k, dpr * (v.x + mg), dpr * (v.y + mg));
    else {
      // while the globe turns (a drag, a tween, a followed aircraft) the light outlines; the fine ones once it rests
      const { d3 } = sc, gg = s.geo, detail = s.detail, R = sc.scale0 * v.k, fast = performance.now() - (s.moved || 0) < 220;
      sc.proj.scale(R).rotate([-v.lon, -v.lat]).precision(fast ? 2 : 0.7);
      const path = d3.geoPath(sc.proj), p2 = (o) => { const p = new Path2D(); if (o) path.context(p)(o); path.context(null); return p; };
      const isHome = (f) => f.id === '840' || f.id === '124';
      const fine = !fast && v.k > 2.4 && detail;
      const src = fine ? detail : gg;
      if (!sc.homeFeats || sc.homeSrc !== src) { sc.homeSrc = src; sc.homeFeats = { type: 'FeatureCollection', features: src.countries.features.filter(isHome) }; }
      paths = { land: p2(gg.land), home: p2(sc.homeFeats), borders: p2(src.borders), lakes: gg.lakes ? p2(v.k > 2 && !fast ? gg.lakes : gg.lakesBig) : null,
        states: v.k > 1.6 ? p2(gg.usMesh) : null, provinces: v.k > 1.6 && gg.provinces && !fast ? p2(gg.provinces) : null };
      s.bmFast = fast;
      g.beginPath(); g.arc(sc.cx, sc.cy, R, 0, 6.2832); g.fillStyle = T['--trk-sea']; g.fill();
    }
    const lw = sc.flat ? 1 / v.k : 1;
    if (paths.under) { g.fillStyle = T['--trk-land-home']; g.fill(paths.under); }
    g.fillStyle = T['--trk-land']; g.fill(paths.land);
    g.fillStyle = T['--trk-land-home']; g.fill(paths.home);
    if (paths.states) { g.strokeStyle = T['--trk-state']; g.lineWidth = 0.6 * lw; g.stroke(paths.states); }
    if (paths.provinces) { g.strokeStyle = T['--trk-state']; g.lineWidth = 0.6 * lw; g.stroke(paths.provinces); }
    if (paths.lakes) { g.fillStyle = T['--trk-sea']; g.fill(paths.lakes); g.strokeStyle = T['--trk-coast']; g.lineWidth = 0.5 * lw; g.stroke(paths.lakes); }
    g.strokeStyle = T['--trk-border']; g.lineWidth = 0.9 * lw; g.stroke(paths.borders);
    if (!sc.flat) { g.beginPath(); g.arc(sc.cx, sc.cy, sc.scale0 * v.k, 0, 6.2832); g.strokeStyle = T['--trk-globe-rim']; g.lineWidth = 1.2; g.stroke(); }
    // airports with traffic: dots by daily movements, labels for the busiest that fit
    g.setTransform(dpr, 0, 0, dpr, dpr * mg, dpr * mg);
    const pr = makeProjector(), out = [0, 0, 0], list = [];
    const grow = clamp(0.9 + 0.12 * Math.log2(Math.max(1, sc.flat ? v.k : v.k / sc.kHome)), 0.9, 1.5);
    if (data0) for (const a of data0.aps.values()) {
      if (!pr(a.u, out)) continue;
      if (out[0] < -20 || out[1] < -20 || out[0] > w + 20 || out[1] > h + 20) continue;
      list.push({ id: a.id, x: out[0], y: out[1], mov: a.mov, r: clamp(1.4 + 0.3 * Math.sqrt(a.mov), 1.6, 5) * grow });
    }
    list.sort((a, b) => b.mov - a.mov);
    g.fillStyle = T['--trk-ap'];
    g.strokeStyle = T['--trk-halo']; g.lineWidth = 1;
    for (let i = list.length - 1; i >= 0; i--) { const a = list[i]; g.beginPath(); g.arc(a.x, a.y, a.r, 0, 6.2832); g.fill(); g.stroke(); }
    const kk = sc.flat ? v.k : v.k / sc.kHome, maxLabels = Math.round(clamp(7 * kk ** 1.7, 4, 400));
    g.font = `600 10.5px ${T['--mono'] || 'monospace'}`; g.textBaseline = 'middle';
    const placed = []; let nl = 0;
    for (const a of list) {
      if (nl >= maxLabels) break;
      const t = apCode(a.id), tw = g.measureText(t).width, bx = a.x + a.r + 3, by = a.y - 6, box = [bx - 1, by, bx + tw + 1, by + 12];
      if (box[2] > w || placed.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) continue;
      placed.push(box, [a.x - a.r, a.y - a.r, a.x + a.r, a.y + a.r]); nl++;
      g.lineWidth = 3; g.strokeStyle = T['--trk-halo']; g.strokeText(t, bx, a.y); g.fillStyle = T['--trk-ap-label']; g.fillText(t, bx, a.y);
    }
    s.aps = list;
    s.bmView = { ...v }; s.bmDirty = false; s.bmMg = mg;
  };

  // ---- one frame
  const draw = (T) => {
    const s = S.current, sc = s.scene, c = cvs.current, p = P.current;
    if (!sc || !c) return;
    const t0 = performance.now();
    const dpr = window.devicePixelRatio || 1;
    if (dpr !== s.dpr) { s.dpr = dpr; s.sprites.clear(); s.bmDirty = true; }
    const { w, h } = s;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); s.bmDirty = true; }
    const Tk = tokens(), v = s.view, ctx = c.getContext('2d');
    // the outline layer: redrawn on a zoom, a turn of the globe, or a pan beyond its margin; otherwise shifted
    const bv = s.bmView;
    if (!s.bmDirty && bv) {
      if (!sc.flat) { if (bv.k !== v.k || bv.lon !== v.lon || bv.lat !== v.lat) { s.bmDirty = true; s.moved = performance.now(); } else if (s.bmFast && performance.now() - s.moved >= 220) s.bmDirty = true; }
      else if (bv.k !== v.k || Math.abs(v.x - bv.x) > M * 0.8 || Math.abs(v.y - bv.y) > M * 0.8) s.bmDirty = true;
    }
    if (s.bmDirty || !bv) renderBase();
    const dx = sc.flat ? v.x - s.bmView.x : 0, dy = sc.flat ? v.y - s.bmView.y : 0, mg = s.bmMg;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(s.bm, Math.round((dx - mg) * dpr), Math.round((dy - mg) * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pr = makeProjector(), o = [0, 0, 0], o2 = [0, 0, 0], u = s.tmp, u2 = s.tmp2;
    const data0 = p.data;
    // selected airport: a ring and today's links
    if (p.selAp && data0) {
      const a = s.aps.find((x) => x.id === p.selAp);
      const links = s.links && s.links.id === p.selAp && s.links.data === data0 ? s.links : (s.links = linksOf(data0, p.selAp));
      ctx.strokeStyle = Tk['--trk-track']; ctx.globalAlpha = 0.35; ctx.lineWidth = 1;
      for (const arc of links.arcs) strokeArc(ctx, arc, pr, o);
      ctx.globalAlpha = 1;
      if (a) { ctx.beginPath(); ctx.arc(a.x + dx, a.y + dy, a.r + 5, 0, 6.2832); ctx.strokeStyle = Tk['--trk-sel']; ctx.lineWidth = 2; ctx.stroke(); }
    }
    // the selected flight's track: flown (solid) and still to fly (dashed)
    const sel = p.sel;
    let selE = -1;
    if (sel) {
      selE = elapsedAt(sel, T);
      const arc = s.selArc && s.selArc.f === sel ? s.selArc : (s.selArc = arcOf(sel));
      const sNow = selE >= 0 ? distFrac(sel.prof, selE / sel.dur) : -1;
      ctx.lineWidth = 2.4; ctx.strokeStyle = sel.al.color;
      if (sNow > 0) strokeArc(ctx, arc, pr, o, 0, sNow);
      ctx.setLineDash([5, 5]); ctx.lineWidth = 1.6; ctx.strokeStyle = Tk['--trk-track'];
      strokeArc(ctx, arc, pr, o, Math.max(0, sNow), 1);
      ctx.setLineDash([]);
      // the fixes of its airway: small triangles (beacons), diamonds (gates and corner posts), labelled when there is room
      if (sel.wp) {
        const showLabels = pxPerMi() > 0.12, showFixLabels = pxPerMi() > 0.3;
        ctx.font = `600 10px ${Tk['--mono'] || 'monospace'}`; ctx.textBaseline = 'middle';
        for (let i = 1; i < sel.wp.length - 1; i++) {
          const [la, lo, id, kind] = sel.wp[i];
          if (!pr(unitVec(lo, la), o)) continue;
          const past = sNow >= 0 && sel.cum[i] <= sNow;
          ctx.globalAlpha = past ? 0.55 : 1; ctx.fillStyle = Tk['--trk-sea']; ctx.strokeStyle = past ? sel.al.color : Tk['--trk-track']; ctx.lineWidth = 1.4;
          ctx.beginPath();
          if (kind === 'gate' || kind === 'post') { ctx.moveTo(o[0], o[1] - 4); ctx.lineTo(o[0] + 4, o[1]); ctx.lineTo(o[0], o[1] + 4); ctx.lineTo(o[0] - 4, o[1]); }
          else if (kind === 'oce' || kind === 'nat' || kind === 'ndb') ctx.arc(o[0], o[1], kind === 'oce' ? 2.2 : 2.8, 0, 6.2832);
          else if (kind === 'fix') { ctx.moveTo(o[0], o[1] - 3); ctx.lineTo(o[0] + 2.8, o[1] + 2); ctx.lineTo(o[0] - 2.8, o[1] + 2); }
          else { ctx.moveTo(o[0], o[1] - 4); ctx.lineTo(o[0] + 3.6, o[1] + 2.6); ctx.lineTo(o[0] - 3.6, o[1] + 2.6); }
          ctx.closePath(); ctx.fill(); ctx.stroke();
          // beacons labelled when there is room, named waypoints and track points only closer in (there are many more of them)
          if (id && (kind === 'vor' || kind === 'ndb' ? showLabels : (kind === 'fix' || kind === 'nat') && showFixLabels)) { ctx.lineWidth = 3; ctx.strokeStyle = Tk['--trk-halo']; ctx.strokeText(id, o[0] + 6, o[1] - 6); ctx.fillStyle = Tk['--trk-ap-label']; ctx.fillText(id, o[0] + 6, o[1] - 6); }
          ctx.globalAlpha = 1;
        }
      }
      for (const id of [sel.from, sel.to]) {
        const r = id === sel.from ? sel.A : sel.B; if (!pr(unitVec(r.lon, r.lat), o)) continue;
        ctx.beginPath(); ctx.arc(o[0], o[1], 4, 0, 6.2832); ctx.fillStyle = Tk['--trk-sea']; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = sel.al.color; ctx.stroke();
        ctx.font = `700 11px ${Tk['--mono'] || 'monospace'}`; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = Tk['--trk-halo']; ctx.strokeText(apCode(id), o[0] + 8, o[1]); ctx.fillStyle = Tk['--trk-ap-label']; ctx.fillText(apCode(id), o[0] + 8, o[1]);
      }
    }
    // aircraft, regional first and widebodies on top
    const gs = glyphScale(), D = s.drawn;
    let n = 0;
    if (data0) {
      const fl = data0.flights, need = fl.length;
      if (D.xs.length < need) { D.xs = new Float32Array(need); D.ys = new Float32Array(need); D.fi = new Int32Array(need); D.hd = new Float32Array(need); }
      const order = s.order && s.order.data === data0 ? s.order : (s.order = { data: data0, idx: Int32Array.from(fl.map((f) => f.i)).sort((a, b) => fl[a].size - fl[b].size) });
      const hid = p.hidden, sz = p.sizes, hov = s.hover;
      for (let j = 0; j < order.idx.length; j++) {
        const f = fl[order.idx[j]];
        if ((hid.has(f.al.id) || !sz.has(f.size)) && f !== sel) continue; // the selected flight stays visible whatever the filters say
        const e = elapsedAt(f, T); if (e < 0) continue;
        const sf = distFrac(f.prof, e / f.dur);
        slerp(f, sf, u); if (!pr(u, o)) continue;
        if (o[0] < -24 || o[1] < -24 || o[0] > w + 24 || o[1] > h + 24) continue;
        const ahead = sf < 0.995;
        slerp(f, ahead ? Math.min(1, sf + 0.004) : sf - 0.004, u2); pr(u2, o2);
        const hd = ahead ? Math.atan2(o2[0] - o[0], -(o2[1] - o[1])) : Math.atan2(o[0] - o2[0], -(o[1] - o2[1]));
        D.xs[n] = o[0]; D.ys[n] = o[1]; D.fi[n] = f.i; D.hd[n] = hd; n++;
        if (f === sel || f.i === hov) continue; // drawn last, on top
        const px = Math.round(GLYPH_PX[f.size] * gs), spr = sprite(f.al.color, shapeOf(f), px, 'n'), cs = Math.cos(hd), sn = Math.sin(hd);
        ctx.setTransform(dpr * cs, dpr * sn, -dpr * sn, dpr * cs, dpr * o[0], dpr * o[1]);
        ctx.drawImage(spr.c, -spr.half, -spr.half, spr.half * 2, spr.half * 2);
      }
      const top = (fi, mode) => {
        for (let j = 0; j < n; j++) if (D.fi[j] === fi) {
          const f = fl[fi], px = Math.round(GLYPH_PX[f.size] * gs * (mode === 'sel' ? 1.3 : 1.18)), spr = sprite(f.al.color, shapeOf(f), px, mode), cs = Math.cos(D.hd[j]), sn = Math.sin(D.hd[j]);
          ctx.setTransform(dpr * cs, dpr * sn, -dpr * sn, dpr * cs, dpr * D.xs[j], dpr * D.ys[j]);
          ctx.drawImage(spr.c, -spr.half, -spr.half, spr.half * 2, spr.half * 2);
          return j;
        }
        return -1;
      };
      if (hov >= 0 && fl[hov] && fl[hov] !== sel) top(hov, 'hov');
      if (sel && selE >= 0) top(sel.i, 'sel');
    }
    D.n = n;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const ms = performance.now() - t0, pf = s.perf;
    pf.n++; pf.avg = pf.avg ? pf.avg * 0.92 + ms * 0.08 : ms;
    c._trk = { ms: Math.round(ms * 100) / 100, avg: Math.round(pf.avg * 100) / 100, drawn: n, frames: pf.n, flights: data0?.flights.length || 0 };
  };

  // ---- the loop: draws only when the view changed, the selection changed, or an aircraft moved by a quarter of a pixel
  useEffect(() => {
    let raf = 0, alive = true;
    const tick = () => {
      if (!alive) return;
      raf = requestAnimationFrame(tick);
      const s = S.current; if (!s.scene) return;
      const now = performance.now();
      if (s.anim) {
        const a = s.anim, t = clamp((now - a.t0) / a.ms, 0, 1), e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
        const k = Math.exp(Math.log(a.v0.k) + (Math.log(a.v1.k) - Math.log(a.v0.k)) * e);
        if (s.scene.flat) {
          // move the centre (in map units) and the zoom together
          const c0x = (s.w / 2 - a.v0.x) / a.v0.k, c0y = (s.h / 2 - a.v0.y) / a.v0.k, c1x = (s.w / 2 - a.v1.x) / a.v1.k, c1y = (s.h / 2 - a.v1.y) / a.v1.k;
          const cx = c0x + (c1x - c0x) * e, cy = c0y + (c1y - c0y) * e;
          s.view = { ...s.view, k, x: s.w / 2 - cx * k, y: s.h / 2 - cy * k };
        } else {
          let dl = a.v1.lon - a.v0.lon; if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
          s.view = { ...s.view, k, lon: a.v0.lon + dl * e, lat: a.v0.lat + (a.v1.lat - a.v0.lat) * e };
        }
        if (t >= 1) s.anim = null;
        s.dirty = true;
      }
      const T = clock.T(), p = P.current;
      // follow: keep the selected aircraft in the middle
      if (p.follow && p.sel && !s.anim && !s.drag) {
        const e = elapsedAt(p.sel, T);
        if (e >= 0) {
          const u = slerp(p.sel, distFrac(p.sel.prof, e / p.sel.dur), [0, 0, 0]);
          if (s.scene.flat) {
            const b = s.scene.proj([lonOf(u), latOf(u)]);
            if (b) { const tx = s.w / 2 - b[0] * s.view.k, ty = s.h / 2 - b[1] * s.view.k; if (Math.abs(tx - s.view.x) + Math.abs(ty - s.view.y) > 0.3) { s.view = { ...s.view, x: s.view.x + (tx - s.view.x) * 0.25, y: s.view.y + (ty - s.view.y) * 0.25 }; s.dirty = true; } }
          } else {
            const lon = lonOf(u), lat = latOf(u), R = s.scene.scale0 * s.view.k;
            const off = Math.hypot((lon - s.view.lon) * Math.cos(lat * RAD), lat - s.view.lat) * RAD * R;
            if (off > 0.6) { s.view = clampView({ ...s.view, lon: s.view.lon + (((lon - s.view.lon + 540) % 360) - 180) * 0.25, lat: s.view.lat + (lat - s.view.lat) * 0.25 }); s.dirty = true; }
          }
        }
      }
      let need = s.dirty;
      if (!need && s.lastT >= 0) {
        let dt = Math.abs(T - s.lastT); if (dt > 5000) dt = 10080 - dt;
        if (dt * 9 * pxPerMi() >= 0.25 || (now - s.lastDraw > 1000 && dt > 0)) need = true;
      }
      if (!need && s.lastT < 0) need = true;
      if (!need && s.bmFast && now - (s.moved || 0) >= 220) need = true; // the globe has come to rest: draw the fine outlines
      if (!need) return;
      s.dirty = false; s.lastT = T; s.lastDraw = now;
      draw(T);
    };
    raf = requestAnimationFrame(tick);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, []);

  // ---- pointer: hover, click, drag, pinch, wheel
  const localXY = (e) => { const r = cvs.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const hitAircraft = (x, y) => {
    const D = S.current.drawn; let best = -1, bd = 14 * 14;
    for (let j = D.n - 1; j >= 0; j--) { const d2 = (D.xs[j] - x) ** 2 + (D.ys[j] - y) ** 2; if (d2 < bd) { bd = d2; best = D.fi[j]; } }
    return best;
  };
  const hitAirport = (x, y) => {
    const s = S.current, sc = s.scene; if (!sc || !s.bmView) return null;
    const dx = sc.flat ? s.view.x - s.bmView.x : 0, dy = sc.flat ? s.view.y - s.bmView.y : 0;
    let best = null, bd = Infinity;
    for (const a of s.aps) { const d2 = (a.x + dx - x) ** 2 + (a.y + dy - y) ** 2, lim = (a.r + 5) ** 2; if (d2 < lim && d2 < bd) { bd = d2; best = a.id; } }
    return best;
  };
  const setHover = (fi, ap, e) => {
    const s = S.current, p = P.current;
    if (fi !== s.hover) { s.hover = fi; s.dirty = true; }
    s.hoverAp = ap;
    const c = cvs.current; if (c) c.style.cursor = fi >= 0 || ap ? 'pointer' : s.drag ? 'grabbing' : 'grab';
    const key = fi >= 0 ? 'f' + fi : ap ? 'a' + ap : '';
    if (!key) { if (s.tipKey) { s.tipKey = ''; hideTip(); } return; }
    if (key !== s.tipKey || Math.abs(e.clientX - s.tipX) + Math.abs(e.clientY - s.tipY) > 6) {
      s.tipKey = key; s.tipX = e.clientX; s.tipY = e.clientY;
      const text = fi >= 0 ? p.aircraftTip(p.data.flights[fi]) : p.airportTip(ap);
      if (text) showTip(text, { x: e.clientX, y: e.clientY + 8 });
    }
  };
  const onDown = (e) => {
    const s = S.current, [x, y] = localXY(e);
    s.ptrs.set(e.pointerId, { x, y });
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    if (s.ptrs.size === 2) { const [a, b] = [...s.ptrs.values()]; s.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: s.view.k }; s.drag = s.drag ? { ...s.drag, moved: true } : null; return; }
    s.drag = { sx: x, sy: y, view: { ...s.view }, moved: false, touch: e.pointerType === 'touch' };
  };
  const onMove = (e) => {
    const s = S.current, [x, y] = localXY(e), sc = s.scene;
    if (s.ptrs.has(e.pointerId)) s.ptrs.set(e.pointerId, { x, y });
    if (s.pinch && s.ptrs.size === 2) {
      const [a, b] = [...s.ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (s.pinch.d > 10) zoomAt((s.pinch.k * (d / s.pinch.d)) / s.view.k, (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    const dr = s.drag;
    if (dr) {
      if (!dr.moved && Math.hypot(x - dr.sx, y - dr.sy) < (dr.touch ? 8 : 4)) return;
      if (!dr.moved) { dr.moved = true; s.anim = null; if (P.current.follow) P.current.onFollowBreak?.(); setHover(-1, null, e); }
      if (sc.flat) s.view = clampView({ ...s.view, x: dr.view.x + x - dr.sx, y: dr.view.y + y - dr.sy });
      else {
        const R = sc.scale0 * s.view.k, lat = dr.view.lat + (y - dr.sy) / R / RAD;
        s.view = clampView({ ...s.view, lat, lon: dr.view.lon - (x - dr.sx) / R / RAD / Math.max(0.3, Math.cos(((dr.view.lat + lat) / 2) * RAD)) });
      }
      s.dirty = true;
      return;
    }
    if (e.pointerType === 'touch') return;
    const fi = hitAircraft(x, y);
    setHover(fi, fi >= 0 ? null : hitAirport(x, y), e);
  };
  const onUp = (e) => {
    const s = S.current, p = P.current;
    s.ptrs.delete(e.pointerId);
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (s.pinch) { if (s.ptrs.size < 2) s.pinch = null; s.drag = null; return; }
    const dr = s.drag; s.drag = null;
    if (!dr || dr.moved || e.type === 'pointercancel') return;
    const fi = hitAircraft(dr.sx, dr.sy), ap = fi >= 0 ? null : hitAirport(dr.sx, dr.sy);
    if (s.tipKey) { s.tipKey = ''; hideTip(); }
    if (fi >= 0) p.onPick?.(p.data.flights[fi]);
    else if (ap) p.onAirport?.(ap);
    else p.onEmpty?.();
  };
  const onLeave = () => { const s = S.current; if (s.hover >= 0) { s.hover = -1; s.dirty = true; } if (s.tipKey) { s.tipKey = ''; hideTip(); } };
  useEffect(() => {
    const c = cvs.current; if (!c) return undefined;
    const wheel = (e) => { e.preventDefault(); const r = c.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top); };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => c.removeEventListener('wheel', wheel);
  }, []);
  useEffect(() => () => hideTip(), []);
  const onKey = (e) => {
    const s = S.current, sc = s.scene; if (!sc) return;
    const step = 60, k = e.key;
    if (k === '+' || k === '=') zoomAt(1.4, s.w / 2, s.h / 2);
    else if (k === '-' || k === '_') zoomAt(1 / 1.4, s.w / 2, s.h / 2);
    else if (k.startsWith('Arrow')) {
      const dx = k === 'ArrowLeft' ? step : k === 'ArrowRight' ? -step : 0, dy = k === 'ArrowUp' ? step : k === 'ArrowDown' ? -step : 0;
      if (sc.flat) s.view = clampView({ ...s.view, x: s.view.x + dx, y: s.view.y + dy });
      else { const R = sc.scale0 * s.view.k; s.view = clampView({ ...s.view, lon: s.view.lon - dx / R / RAD, lat: s.view.lat + dy / R / RAD }); }
      s.dirty = true;
    } else return;
    e.preventDefault();
  };

  return html`<div class="trk-map" ref=${wrap}>
    <canvas ref=${cvs} class="trk-canvas" tabindex="0" role="img" aria-label="Live map of the aircraft in the air. Drag to pan, scroll or pinch to zoom, arrow keys and + / − from the keyboard. The search box and the airport boards give the same flights as text."
      onPointerDown=${onDown} onPointerMove=${onMove} onPointerUp=${onUp} onPointerCancel=${onUp} onPointerLeave=${onLeave} onKeyDown=${onKey}
      onDblClick=${(e) => { const [x, y] = localXY(e); zoomAt(1.8, x, y); }}></canvas>
    ${!geo && !err && html`<div class="trk-map-msg"><${Spinner} /> Loading the map…</div>`}
    ${err && html`<div class="trk-map-msg">The map could not be loaded (${err}). The boards and the search still work.</div>`}
    ${children}
  </div>`;
}

/** samples of a flight's route as unit vectors with their distance shares (every fix of its airway is a sample) */
function arcOf(f) {
  const pts = [], sh = [];
  const marks = f.cum || [0, 1];
  for (let j = 0; j < marks.length - 1; j++) {
    const a = marks[j], b = marks[j + 1], n = clamp(Math.ceil(((b - a) * (f.pathMi || f.dist)) / 60), 1, 96);
    for (let i = 0; i < n; i++) { const s = a + ((b - a) * i) / n; pts.push(slerp(f, s, [0, 0, 0])); sh.push(s); }
  }
  pts.push(slerp(f, 1, [0, 0, 0])); sh.push(1);
  return { f, pts, sh, m: pts.length };
}
/** today's links from an airport, one arc per destination or origin */
function linksOf(data, id) {
  const seen = new Map();
  for (const f of data.flights) {
    if (f.from !== id && f.to !== id) continue;
    const other = f.from === id ? f.to : f.from;
    if (!seen.has(other)) seen.set(other, arcOf(f));
  }
  return { id, data, arcs: [...seen.values()] };
}
/** stroke the part of an arc between distance shares s0 and s1 (a break where it passes behind the globe) */
function strokeArc(ctx, arc, pr, o, s0 = 0, s1 = 1) {
  const { pts, sh, m } = arc;
  ctx.beginPath();
  let on = false;
  let i0 = 0; while (i0 < m - 1 && sh[i0 + 1] <= s0) i0++;
  let i1 = m - 1; while (i1 > 0 && sh[i1 - 1] >= s1) i1--;
  for (let i = i0; i <= i1; i++) {
    let u = pts[i];
    if (i === i0 && s0 > sh[i0]) u = slerp(arc.f, s0, [0, 0, 0]);
    if (i === i1 && s1 < sh[i1]) u = slerp(arc.f, s1, [0, 0, 0]);
    if (!pr(u, o)) { on = false; continue; }
    if (on) ctx.lineTo(o[0], o[1]); else { ctx.moveTo(o[0], o[1]); on = true; }
  }
  ctx.stroke();
}
