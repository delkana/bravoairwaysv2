// Schedule: one station's day. Bank times and the align tool, arrivals and departures around the banks,
// gates in use, connecting flows, and a Gantt row per aircraft on a shared time axis.
// Deep link: go('schedule', airportId?) — defaults to the busiest hub or focus city, else the busiest station.
import { html, useState, useEffect, useLayoutEffect, useMemo, useRef } from '/vendor/preact.mjs';
import { api, go, href, local, num, pct, hhmm, durMin, airport, aircraft, distanceMi, daysMaskLabel, plural, clamp, money, apCode, pairCode, useCodeMode } from '../lib.js';
import { cx, Panel, Btn, Badge, Code, NumberField, MenuBtn, DataTable, EmptyState, Spinner, Tabs, useSize, confirmDialog, tip as tipText } from '../ui.js';
import { gloss, Term } from '../glossary.js';
import { DAY, mod, pairKey, tzOf, toLocal, absLegs, routeIndex, shortModel, STATION_LABEL, stationsByDeps, defaultBase, TimeInput, useLoad, useCss } from './_nsf.js';
import { MyPlane } from '../gfx.js';

const LABEL_W = 208;
const TREFS = [{ id: 'local', label: 'Local' }, { id: 'utc', label: 'UTC' }, { id: 'hub', label: 'Station' }];

// ---------------------------------------------------------------------------------------------------
// the time axis shared by every row: reference minutes = UTC + off; x in percent of the track
// ---------------------------------------------------------------------------------------------------
function makeAxis(apId, tref, rows) {
  const tz = tzOf(apId), off = tref === 'utc' ? 0 : tz;
  const start = 240 - tz + off;                                   // 04:00 at the station
  let end = start + 25 * 60;
  for (const r of rows) if (r.end != null) end = Math.max(end, r.end + 20);
  end = Math.min(start + 30 * 60, Math.ceil(end / 60) * 60);
  const len = end - start;
  return { tz, off, start, end, len, x: (m) => ((m - start) / len) * 100, fromLocal: (m) => m - tz + off };
}
/** every place on the axis where a station-local minute of day falls (a day repeats, the axis is longer than one) */
function spots(ax, localMin) {
  const out = [], r0 = ax.fromLocal(localMin);
  for (let k = -2; k <= 2; k++) { const r = r0 + k * DAY; if (r >= ax.start - 0.01 && r <= ax.end + 0.01) out.push(r); }
  return out;
}

function buildRows(tails, apId, off, start, routes) {
  return tails.map((p) => {
    const legs = absLegs(p);
    if (!legs.length) return { p, blocks: [], first: null, end: null };
    const shift = Math.floor((legs[0].dep + off - start) / DAY) * DAY, R = (t) => t + off - shift;
    const blocks = [];
    legs.forEach((l, i) => {
      if (i > 0) {
        const g0 = R(legs[i - 1].arr), g1 = R(l.dep), hs = Math.max(g0, g1 - (l.hold || 0)), kind = l.from === apId ? 'here' : 'out';
        if (hs > g0) blocks.push({ k: 'g', a: g0, b: hs, at: l.from, kind, turn: l.turn, hold: l.hold || 0, dep: g1, to: l.to });
        if (l.hold > 0) blocks.push({ k: 'h', a: hs, b: g1, at: l.from, kind, hold: l.hold, to: l.to });
      }
      const s = routes.get(pairKey(l.from, l.to))?.stat;
      blocks.push({ k: 'f', a: R(l.dep), b: R(l.arr), l, lf: s && !s.idle ? s.lf : null, gap: i > 0 ? l.dep - legs[i - 1].arr : null });
    });
    return { p, blocks, first: R(legs[0].dep), end: R(legs[legs.length - 1].arr), nightKind: p.base === apId ? 'here' : 'out' };
  });
}

// ---------------------------------------------------------------------------------------------------
// axis header + background marks (hours, night, banks)
// ---------------------------------------------------------------------------------------------------
function hourTicks(ax, w) {
  const step = w / (ax.len / 60) >= 44 ? 60 : w / (ax.len / 60) >= 22 ? 120 : 180, out = [];
  for (let m = Math.ceil(ax.start / step) * step; m <= ax.end; m += step) out.push(m);
  return out;
}
function AxisHead({ ax, w }) {
  return html`<div class="nsf-g-axis" aria-hidden="true">${hourTicks(ax, w).map((m) => html`<span key=${m} style=${{ left: ax.x(m) + '%' }}>${hhmm(m)}</span>`)}</div>`;
}
function Marks({ ax, w, banks }) {
  const nights = [];
  for (let k = -1; k <= 2; k++) { const a = Math.max(ax.start, ax.fromLocal(22 * 60) + k * DAY), b = Math.min(ax.end, ax.fromLocal(30 * 60) + k * DAY); if (b > a) nights.push([a, b]); }
  return html`<div class="nsf-g-marks" aria-hidden="true">
    ${nights.map(([a, b], i) => html`<i key=${'n' + i} class="night" style=${{ left: ax.x(a) + '%', width: ax.x(b) - ax.x(a) + '%' }}></i>`)}
    ${hourTicks(ax, w).map((m) => html`<i key=${'h' + m} class="hour" style=${{ left: ax.x(m) + '%' }}></i>`)}
    ${(banks || []).flatMap((b) => spots(ax, b).map((r) => html`<i key=${'b' + b + r} class="bank" style=${{ left: ax.x(r) + '%' }}></i>`))}
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// arrivals / departures around the banks, and gates in use (SVG on the shared axis)
// ---------------------------------------------------------------------------------------------------
function HubCharts({ hub, ax, w, bucket, tref, apId, depOffset, station }) {
  const [hover, setHover] = useState(null); // reference minute under the pointer
  const box = useRef(null);
  const B = bucket, nb = DAY / B;
  const hist = useMemo(() => {
    const arr = new Array(nb).fill(0), dep = new Array(nb).fill(0), who = Array.from({ length: nb }, () => ({ arr: [], dep: [] }));
    for (const f of hub.flights || []) { const i = Math.floor(mod(f.t) / B); (f.dir === 'arr' ? arr : dep)[i] += f.w ?? 1; who[i][f.dir === 'arr' ? 'arr' : 'dep'].push(f.other); }
    return { arr, dep, who, max: Math.max(1, ...arr, ...dep) };
  }, [hub, B]);
  const X = (m) => (ax.x(m) / 100) * w;
  const H1 = 92, mid = H1 / 2, unit = (mid - 13) / hist.max;
  const bw = Math.max(1, (B / ax.len) * w - 1);
  const bars = [];
  for (let i = 0; i < nb; i++) {
    if (!hist.arr[i] && !hist.dep[i]) continue;
    for (const r of spots(ax, i * B)) {
      if (r >= ax.end) continue;
      if (hist.arr[i]) bars.push(html`<rect key=${'a' + i + r} x=${X(r) + 0.5} y=${mid - 1 - hist.arr[i] * unit} width=${bw} height=${hist.arr[i] * unit} fill="var(--nsf-arr)" />`);
      if (hist.dep[i]) bars.push(html`<rect key=${'d' + i + r} x=${X(r) + 0.5} y=${mid + 1} width=${bw} height=${hist.dep[i] * unit} fill="var(--nsf-dep)" />`);
    }
  }
  const win = hub.window || 40, shades = [], labels = [];
  for (const b of hub.bankT || []) for (const r of spots(ax, b)) {
    const a0 = Math.max(ax.start, r - win), d0 = r + depOffset, d1 = Math.min(ax.end, d0 + win);
    if (r > a0) shades.push(html`<rect key=${'sa' + b + r} x=${X(a0)} y="12" width=${X(r) - X(a0)} height=${mid - 12} fill="var(--nsf-arr)" opacity="0.13" />`);
    if (d1 > d0) shades.push(html`<rect key=${'sd' + b + r} x=${X(d0)} y=${mid} width=${X(d1) - X(d0)} height=${mid - 2} fill="var(--nsf-dep)" opacity="0.13" />`);
    shades.push(html`<line key=${'l' + b + r} class="bankline" x1=${X(r)} x2=${X(r)} y1="12" y2=${H1} />`);
    if (X(r) > 16 && X(r) < w - 16) labels.push(html`<text key=${'t' + b + r} class="banklbl" x=${X(r)} y="9" text-anchor="middle">${hhmm(r)}</text>`);
  }
  // gates: 5-minute buckets in station time, repeated along the axis
  const use = hub.gatesUse || [], parked = hub.parked || [];
  const pts = [];
  for (let r = ax.start; r <= ax.end; r += 5) { const i = Math.floor(mod(r - ax.off + ax.tz) / 5) % 288; pts.push([r, use[i] || 0, parked[i] || 0]); }
  let peakI = 0; for (let i = 1; i < use.length; i++) if (use[i] > use[peakI]) peakI = i;
  const held = hub.constrained || hub.gates > 0 ? hub.gates || 0 : null;
  const gmax = Math.max(1, hub.peak || 0, held || 0, ...pts.map((p) => p[1] + p[2])) * 1.12;
  const H2 = 96, Y = (v) => H2 - 4 - (v / gmax) * (H2 - 14);
  const step = (sel) => { let d = ''; pts.forEach(([r, u, pk], i) => { const y = Y(sel(u, pk)); d += i ? `H${X(r).toFixed(1)}V${y.toFixed(1)}` : `M${X(r).toFixed(1)},${y.toFixed(1)}`; }); return d; };
  const area = (sel) => `${step(sel)}V${Y(0)}H${X(ax.start)}Z`;
  const peakSpots = spots(ax, peakI * 5).filter((r) => r < ax.end);
  const move = (e) => { const r = box.current.getBoundingClientRect(); const px = e.clientX - r.left - LABEL_W; if (px < 0 || px > w) { setHover(null); return; } setHover(ax.start + (px / w) * ax.len); };
  let tip = null;
  if (hover != null) {
    const lm = mod(hover - ax.off + ax.tz), bi = Math.floor(lm / B), gi = Math.floor(lm / 5) % 288, b0 = ax.fromLocal(bi * B);
    const list = (xs) => { const u = [...new Set(xs)]; return u.length ? ` (${u.slice(0, 8).map(apCode).join(' ')}${u.length > 8 ? ' …' : ''})` : ''; };
    const bk = (hub.bankT || []).find((b) => { const d = mod(lm - b + DAY / 2) - DAY / 2; return d >= -win && d <= depOffset + win; });
    tip = html`<div class="chart-tip" style=${{ top: '4px', left: hover - ax.start > ax.len / 2 ? undefined : LABEL_W + X(hover) + 14 + 'px', right: hover - ax.start > ax.len / 2 ? w - X(hover) + 14 + 'px' : undefined }}>
      <div class="t">${hhmm(b0)}–${hhmm(b0 + B)} ${tref === 'utc' ? 'UTC' : apCode(apId) + ' time'}</div>
      <div class="r"><span class="k" style="background:var(--nsf-arr);height:8px"></span><b>${num(hist.arr[bi], hist.arr[bi] % 1 ? 1 : 0)}</b><span>arrivals${list(hist.who[bi].arr)}</span></div>
      <div class="r"><span class="k" style="background:var(--nsf-dep);height:8px"></span><b>${num(hist.dep[bi], hist.dep[bi] % 1 ? 1 : 0)}</b><span>departures${list(hist.who[bi].dep)}</span></div>
      <div class="r"><span class="k" style="background:var(--nsf-ground-hub);height:8px"></span><b>${num(use[gi] || 0, 1)}</b><span>on gates · day’s peak ${num(hub.peak)}${held != null ? ` · ${num(held)} held` : ''}</span></div>
      ${(parked[gi] || 0) > 0 && html`<div class="r"><span class="k" style="background:var(--nsf-parked);height:8px"></span><b>${num(parked[gi], 1)}</b><span>parked off the gate</span></div>`}
      ${bk != null && html`<div class="r"><span class="k" style="background:var(--accent-2);height:8px"></span><b>${hhmm(ax.fromLocal(bk))}</b><span>bank: arrivals ${hhmm(ax.fromLocal(bk - win))}–${hhmm(ax.fromLocal(bk))}, departures from ${hhmm(ax.fromLocal(bk + depOffset))}</span></div>`}
    </div>`;
  }
  const cross = hover != null && html`<line class="cross" x1=${X(hover)} x2=${X(hover)} y1="0" y2="200" />`;
  return html`<div class="chart nsf-hubcharts" ref=${box} onPointerMove=${move} onPointerLeave=${() => setHover(null)}>
    <div class="nsf-g-row static">
      <div class="nsf-g-label" data-tip=${tipText('Arrivals and departures', `Flights at ${apCode(apId)} through the day in ${B}-minute buckets: arrivals above the line, departures below.`, 'The shaded bands are each bank: its arrival window before the bank time and its departure window after it.', ['Connections a day', num(hub.connDay)], ['Banks a day', (hub.bankT || []).length ? num(hub.bankT.length) : 'none (rolling)'], { note: 'Hover the chart for the flights in each bucket.' })}><span><b class="code">${apCode(apId)}</b> <span class="muted">${STATION_LABEL[station?.type] || ''}${station?.type && station.type !== 'station' ? ` · ${num(hub.connDay)} connections/day` : ''}</span></span>
        <span class="xs muted"><i class="nsf-key" style="background:var(--nsf-arr)"></i>arrivals ↑ <i class="nsf-key" style="background:var(--nsf-dep)"></i>departures ↓ · per ${B} min</span></div>
      <div class="nsf-g-track"><svg width=${w} height=${H1} role="img" aria-label=${`Arrivals and departures at ${apCode(apId)} through the day in ${B}-minute buckets, with bank times marked`}>
        ${shades}<line class="axisline" x1="0" x2=${w} y1=${mid} y2=${mid} />${bars}${labels}${cross}
        ${(hub.flights || []).length === 0 && html`<text x=${w / 2} y=${mid - 6} text-anchor="middle">No flights scheduled here yet</text>`}
      </svg></div>
    </div>
    <div class="nsf-g-row static">
      <div class="nsf-g-label" data-tip=${gloss('gatePeak', ['Peak here', `${num(hub.peak)}${use[peakI] > 0 ? ` at ${hhmm(ax.fromLocal(peakI * 5))}` : ''}`], ['Gates', held != null ? `${num(held)} held` : 'leased as needed'], { note: 'Dark: aircraft on a gate. Light: aircraft parked off the gate between flights or overnight, which need no gate.' })}><span><b class="code">${apCode(apId)}</b> <span class="muted">gates in use</span></span>
        <span class="xs muted">peak ${num(hub.peak)}${use[peakI] > 0 ? ` at ${hhmm(ax.fromLocal(peakI * 5))}` : ''} · ${held != null ? plural('gate', held) + ' held' : 'leased as needed'}</span></div>
      <div class="nsf-g-track"><svg width=${w} height=${H2} role="img" aria-label=${`Gates in use at ${apCode(apId)} through the day: peak ${hub.peak}${held != null ? `, ${held} held` : ''}`}>
        <path d=${area((u, pk) => u + pk)} fill="var(--nsf-parked)" opacity="0.75" />
        <path d=${area((u) => u)} fill="var(--nsf-ground-hub)" />
        <line class="axisline" x1="0" x2=${w} y1=${Y(0)} y2=${Y(0)} />
        ${held != null && held > 0 && html`<g><line class="heldline" x1="0" x2=${w} y1=${Y(held)} y2=${Y(held)} /><text x="4" y=${Y(held) - 3}>${held} held</text></g>`}
        ${held == null && hub.peak > 0 && html`<g><line class="heldline soft" x1="0" x2=${w} y1=${Y(hub.peak)} y2=${Y(hub.peak)} /><text x="4" y=${Y(hub.peak) - 3}>peak ${hub.peak}</text></g>`}
        ${use[peakI] > 0 && peakSpots.slice(0, 1).map((r) => html`<g key=${r}><circle cx=${X(r) + 1} cy=${Y(use[peakI])} r="3.5" fill="var(--text)" stroke="var(--surface)" stroke-width="1.5" /><text class="val" x=${clamp(X(r), 40, w - 40)} y=${Math.max(9, Y(use[peakI]) - 7)} text-anchor="middle">${num(hub.peak)} at ${hhmm(r)}</text></g>`)}
        ${cross}
      </svg></div>
    </div>
    ${tip}
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// Gantt
// ---------------------------------------------------------------------------------------------------
function GanttRow({ row, ax, w, tref, apId, selected, onSelect, onRetime, onLock, cap }) {
  const { p, blocks } = row;
  const at = (ref, id) => hhmm(mod(ref - ax.off + tzOf(id))); // a time on the axis as local time at an airport
  const flightTip = (b) => { const l = b.l; return tipText(`${pairCode(l.from, l.to, '→')} · ${num(distanceMi(l.from, l.to))} mi`, `${airport(l.from)?.city || apCode(l.from)} to ${airport(l.to)?.city || apCode(l.to)}`,
    ['Departs', `${hhmm(toLocal(l.dep, l.from))} ${apCode(l.from)} local`], ['Arrives', `${hhmm(toLocal(l.arr, l.to))} ${apCode(l.to)} local`],
    tref !== 'local' && ['On this axis', tref === 'utc' ? `${hhmm(l.dep)}–${hhmm(l.arr)} UTC` : `${hhmm(toLocal(l.dep, apId))}–${hhmm(toLocal(l.arr, apId))} ${apCode(apId)} time`],
    ['Block time', durMin(l.block)], ['Aircraft', `${p.reg} · ${shortModel(p.model)}`],
    b.lf != null && ['Load factor, last month', `${pct(b.lf)}${cap ? ` · ceiling ${pct(cap)}` : ''}`],
    ['Ground before', b.gap == null ? 'first flight of the day' : `${durMin(b.gap)}${l.hold ? ` · ${l.hold}m hold` : ''}`],
    { note: 'Drag the row sideways to retime this aircraft’s whole day; click to select it.' }); };
  const groundTip = (b) => tipText(`On the ground at ${apCode(b.at)} · ${durMin(b.b - b.a)}`, b.kind === 'here' ? 'On a gate here: it counts toward the gate peak.' : null,
    ['Arrived', `${at(b.a, b.at)} local`], ['Next departure', `${at(b.dep, b.at)} to ${apCode(b.to)}`], ['Scheduled turn', `${b.turn} min`], b.hold > 0 && ['Hold after it', `${b.hold} min`]);
  const holdTip = (b) => gloss('hold', [`This hold, at ${apCode(b.at)}`, `${b.hold} min`], ['Then departs', `${at(b.b, b.at)} to ${apCode(b.to)}`]);
  const nightTip = tipText(`Overnight at ${apCode(p.base)}`, 'Parked between the last arrival and the first departure of the next operating day.', ['First departure', `${hhmm(p.depLocal)} ${apCode(p.base)} local`], (p.days ?? 127) !== 127 && ['Flies', daysMaskLabel(p.days)]);
  const labelTip = tipText(`${p.reg} · ${aircraft(p.model)?.name || p.model}`, p.problem ? { warn: `Not flying: its timetable ${p.problem}.` } : null,
    ['Base', apCode(p.base)], ['First departure', `${hhmm(p.depLocal)} ${apCode(p.base)} local`], ['Days', daysMaskLabel(p.days)], ['Flights a day', num(p.legs?.length || 0)],
    ['Block hours a day', num(p.blockDay, 1)], ['Cabin', `${p.cfgLabel || '—'} · ${num(p.seats)} seats`], { note: 'Click to open it in the Network editor.' });
  const inner = useRef(null), drag = useRef(null);
  const px = (m) => (ax.x(m) / 100) * w;
  const down = (e) => { if (e.button !== 0) return; drag.current = { x: e.clientX, moved: false }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ } };
  const move = (e) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x; if (!d.moved && Math.abs(dx) < 5) return;
    d.moved = true; d.min = Math.round(((dx / w) * ax.len) / 5) * 5;
    if (inner.current) { inner.current.style.transform = `translateX(${(d.min / ax.len) * w}px)`; inner.current.dataset.delta = `${d.min >= 0 ? '+' : '−'}${Math.abs(d.min)} min`; }
  };
  const up = (e) => {
    const d = drag.current; drag.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (!d) return;
    if (inner.current) { inner.current.style.transform = ''; delete inner.current.dataset.delta; }
    if (d.moved && d.min) onRetime(p, d.min); else if (!d.moved) onSelect(p.id);
  };
  const vis = (a, b) => b > ax.start && a < ax.end;
  const bar = (key, a, b, cls, title, label) => { if (!vis(a, b)) return null; const l = Math.max(a, ax.start), r = Math.min(b, ax.end); return html`<i key=${key} class=${cls} title=${title} style=${{ left: ax.x(l) + '%', width: Math.max(0.05, ax.x(r) - ax.x(l)) + '%' }}>${label}</i>`; };
  return html`<div class=${cx('nsf-g-row', selected && 'sel', p.problem && 'problem')}>
    <a class="nsf-g-label plane" href=${href('network', 'tail', p.id)} title=${labelTip}>
      <${MyPlane} model=${p.model} width=${36} />
      <span class="nsf-g-txt"><span class="ellipsis"><b class="code">${p.reg}</b> <span class="dim">${shortModel(p.model)}</span></span>
        <span class="xs muted nowrap">${num(p.blockDay, 1)} h${(p.days ?? 127) !== 127 ? ` · ${daysMaskLabel(p.days)}` : ''}${p.problem ? ' · not flying' : ''}${p.lock ? ' · locked' : ''}</span></span>
    </a>
    <button type="button" class=${cx('nsf-g-lock', p.lock && 'on')} aria-pressed=${String(!!p.lock)} aria-label=${`${p.lock ? 'Unlock' : 'Lock'} ${p.reg}`}
      data-tip=${tipText(p.lock ? `${p.reg} is locked` : `Lock ${p.reg}`, p.lock ? 'Align schedules to banks and the automatic assign tools leave this aircraft’s times alone. Click to unlock.' : 'A locked aircraft keeps its times when you align schedules to banks, and the automatic assign tools do not add flights to it.', { note: 'You can still retime or edit a locked aircraft yourself.' })}
      onClick=${(e) => { e.stopPropagation(); onLock?.(p, !p.lock); }}>${p.lock ? '🔒' : '🔓'}</button>
    <div class="nsf-g-track drag" onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up}>
      <div class="nsf-g-inner" ref=${inner}>
        ${row.first != null && bar('n0', ax.start, row.first, cx('night', row.nightKind), nightTip)}
        ${row.end != null && bar('n1', row.end, Math.min(ax.end, row.first + DAY), cx('night', row.nightKind), nightTip)}
        ${blocks.map((b, i) => {
          if (b.k === 'f') { const wide = px(b.b) - px(b.a), text = pairCode(b.l.from, b.l.to, '→'), need = 9 + text.length * 7; // 58px for "STL→DCA", 72px for "KSTL→KDCA"
            return bar(i, b.a, b.b, 'flight', flightTip(b),
            wide >= need ? html`<span>${text}${b.lf != null && wide >= need + 34 ? html` <em>${pct(b.lf)}</em>` : ''}</span>` : null); }
          if (b.k === 'h') return bar(i, b.a, b.b, cx('hold', b.kind), holdTip(b));
          return bar(i, b.a, b.b, cx('ground', b.kind), groundTip(b));
        })}
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// bank controls
// ---------------------------------------------------------------------------------------------------
function BankControls({ store, apId, station, hub, run }) {
  const me = store.me;
  const [add, setAdd] = useState(null);
  const [perSlot, setPerSlot] = useState('auto');
  const [win, setWin] = useState(hub?.window || station.window || 40);
  const [req, setReq] = useState(station.req ?? station.gates ?? 0);
  useEffect(() => { setWin(hub?.window || station.window || 40); }, [apId, hub?.window]);
  useEffect(() => { setReq(station.req ?? station.gates ?? 0); }, [apId, station.req, station.gates]);
  const banks = station.bankT || [];
  const P = store.staticData?.params || {}, cpi = store.game?.world?.cpi || 1, depOffset = P.bankDepOffset ?? 30, winNow = hub?.window || station.window || 40;
  const gateRent = (P.gateRent || 0) * cpi * (airport(apId)?.cost || 1); // one gate, one month, here, in today's dollars
  const wsum = (fl) => fl.reduce((t, f) => t + (f.w ?? 1), 0);
  const bankTip = (b) => { const fl = hub?.flights || []; return tipText(`Bank ${hhmm(b)}`, `Arrivals end at ${hhmm(b)} ${apCode(apId)} local; departures leave from ${hhmm(b + depOffset)}.`,
    hub && [`Arrivals in the ${winNow} min before`, num(wsum(fl.filter((f) => f.dir === 'arr' && mod(b - f.t) <= winNow)), 1)],
    hub && [`Departures in the ${winNow} min after ${hhmm(b + depOffset)}`, num(wsum(fl.filter((f) => f.dir !== 'arr' && mod(f.t - b - depOffset) <= winNow)), 1)],
    { note: '× removes the bank. Timetables only move when you align.' }); };
  const isHub = station.type === 'hub' || station.type === 'focus', homeAp = !airport(apId) || airport(apId).ctry === me.ctry;
  const setBanks = (times) => run({ type: 'banks', ap: apId, times });
  const undo = me.alignUndo?.ap === apId, apC = apCode(apId); // apC: the station's code as displayed (apId stays the key)
  const gatesLine = station.constrained
    ? html`<span>Gates at <b class="code">${apC}</b>: <b>${num(station.gates || 0)}</b> held · the timetable peaks at <b class=${station.need > (station.gates || 0) ? 'warn-text' : ''}>${num(station.need)}</b> · ${num(station.poolFree)} of ${num(station.pool)} free at the airport</span>`
    : html`<span>Gates at <b class="code">${apC}</b>: the timetable peaks at <b>${num(station.need)}</b> · leased as needed (this airport is not gate-constrained)</span>`;
  // runway capacity in the busiest hour (server congest.js): every airline's arrivals and departures here count
  const rw = hub?.runway, rwTip = rw && tipText('Runway capacity', `Arrivals and departures an hour the runways at ${apC} handle in good conditions: ${num(rw.capAll)} for all its traffic, about ${num(rw.cap)} for the airlines in this game (the rest of the industry flies the rest). When the busiest hour goes past ${pct(rw.free)} of that, delays build fast, and every airline here loses punctuality, whoever is causing it.`,
    ['Busiest hour, all airlines', `${num(rw.all, rw.all % 1 ? 1 : 0)} at ${hhmm(rw.allAt)}`], ['Your busiest hour', `${num(rw.mine, rw.mine % 1 ? 1 : 0)} at ${hhmm(rw.mineAt)}`], rw.delay > 0 && ['Punctuality lost per flight here', `${num(rw.delay * 100, 1)} points`],
    { note: 'Spreading a bank over more time, or a new runway, eases it. Counts last month’s flights of every airline; yours are this timetable.' });
  const runwayLine = rw && html`<span data-tip=${rwTip}>Busiest hour at <b class="code">${apC}</b>: <b class=${rw.delay > 0 ? 'warn-text' : ''}>${num(rw.all, rw.all % 1 ? 1 : 0)}</b> arrivals and departures by all airlines (yours: ${num(rw.mine, rw.mine % 1 ? 1 : 0)}) · the runways handle about <b>${num(rw.cap)}</b> an hour for this game’s airlines${rw.delay > 0 ? html` · <b class="warn-text">delays cost ${num(rw.delay * 100, 1)} points of punctuality a flight</b>` : rw.all > rw.cap * rw.free * 0.85 ? ' · close to where delays start' : ''}</span>`;
  return html`<div class="nsf-banks">
    ${isHub ? html`<div class="row nsf-bankrow">
      <span class="lbl"><${Term} id="bank">Banks<//> <span class="muted">(${apC} local, arrivals end at)</span></span>
      ${banks.length === 0 && html`<span class="muted small" data-tip=${gloss('rolling')}>none — flights roll through the day</span>`}
      ${banks.map((b) => html`<span class="chip nsf-bank" key=${b} data-tip=${bankTip(b)}><span class="mono">${hhmm(b)}</span><button type="button" aria-label=${`Remove the ${hhmm(b)} bank`} onClick=${() => setBanks(banks.filter((x) => x !== b))}>×</button></span>`)}
      <span class="row tight nowrap"><span data-tip=${`A time of day, ${apC} local, at which a bank’s arrivals should end.`} style="display:inline-flex"><${TimeInput} small=${true} value=${add} label="New bank time" onChange=${setAdd} style="width:96px" /></span>
        <${Btn} small=${true} disabled=${add == null || banks.includes(add) || banks.length >= 14} tip=${add == null ? tipText(null, { warn: 'Type a bank time first.' }) : banks.includes(add) ? tipText(null, { warn: 'There is already a bank at that time.' }) : banks.length >= 14 ? tipText(null, { warn: 'A station can have at most 14 banks.' }) : 'Adds the bank time. Timetables do not move until you align; remove it again with ×.'} onClick=${() => { setBanks([...banks, add]); setAdd(null); }}>Add<//></span>
      <${MenuBtn} small=${true} label="Bank preset ▾" tip=${tipText('Bank preset', 'Replaces the bank times with evenly spaced banks from 06:30 to 21:00.', 'More banks: more chances to connect and shorter waits, but smaller waves and more staff at the peaks.', { note: 'Free. Timetables do not move until you align; you can edit the times afterwards.' })} items=${[3, 4, 5, 6, 7, 8, 10].map((n) => ({ label: `${n}-bank preset`, tip: `Replace the bank times with ${n} banks, about every ${durMin(Math.round((14.5 * 60) / (n - 1)))}`, onClick: () => run({ type: 'banks', ap: apId, preset: n }) }))} />
      ${banks.length > 0 && html`<button type="button" class="linkbtn small" data-tip=${gloss('rolling', { note: 'Removes every bank time. Timetables stay where they are; nothing is undone or retimed.' })} onClick=${() => setBanks([])}>Clear banks</button>`}
    </div>
    <div class="row nsf-bankrow">
      <span class="lbl"><span class="term" tabindex="0" data-tip=${tipText('Waves', 'How align shapes each bank: how many flights it may place in each five minutes, and how long the arrival window before the bank is.', 'A longer, flatter wave needs fewer gates and staff at the peak; a short, tall one makes tighter connections.')}>Waves</span></span>
      <label class="row tight nowrap small" data-tip=${tipText('Flights per 5 minutes', 'The most arrivals (and departures) align may put in any five minutes of a bank.', 'Auto sizes it to the traffic through the station.', hub?.perSlot && ['Last used', num(hub.perSlot)])}>Up to <select class="select sm" style="width:74px" aria-label="Flights per 5 minutes" value=${String(perSlot)} onChange=${(e) => setPerSlot(e.target.value === 'auto' ? 'auto' : Number(e.target.value))}>
        <option value="auto">auto</option>${[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => html`<option key=${n} value=${n}>${n}</option>`)}</select> per 5 min</label>
      <span class="row tight nowrap small">· window <${NumberField} small=${true} width=${78} value=${win} min=${15} max=${90} step=${5} unit="min" tip=${tipText('Arrival window', 'Minutes before each bank time into which align staggers the arrivals (15–90). The departure window after the bank is the same length.', ['In use now', `${winNow} min`])} onChange=${setWin} /></span>
      <${Btn} small=${true} kind="primary" disabled=${!banks.length} tip=${banks.length ? gloss('align') : gloss('align', { warn: 'Set bank times first.' })}
        onClick=${() => run({ type: 'align', ap: apId, window: win, ...(perSlot === 'auto' ? {} : { perSlot }) })}>Align schedules to banks<//>
      <${Btn} small=${true} disabled=${!undo} tip=${undo ? tipText('Undo align', `Puts back the first departures and holds the last align at ${apC} changed.`, { note: 'Available until a timetable changes or the month runs.' }) : tipText('Undo align', { warn: me.alignUndo ? `The last align was at ${apCode(me.alignUndo.ap)}: undo it from that station.` : 'Nothing to undo: no align since the last timetable change or month.' })} onClick=${() => run({ type: 'alignUndo' })}>Undo align<//>
      ${(() => { const here = (me.fleet || []).filter((q) => q.chain?.length && (q.base === apId || q.chain.includes(apId))), nLock = here.filter((q) => q.lock).length; if (!here.length) return null;
        return html`<${Btn} small=${true} kind="ghost" tip=${tipText(nLock ? `Unlock all ${nLock} locked aircraft` : `Lock all ${here.length} aircraft here`, nLock ? `Lets Align schedules to banks retime every aircraft that touches ${apC} again.` : `Freezes the times of every aircraft that touches ${apC}: Align schedules to banks will leave them all alone. Unlock the ones you want moved, or use the padlock on a single row.`, ['Locked now', `${nLock} of ${here.length}`])}
          onClick=${() => run({ type: 'tailLock', planeIds: (nLock ? here.filter((q) => q.lock) : here).map((q) => q.id), on: !nLock })}>${nLock ? `Unlock all (${nLock})` : 'Lock all'}<//>`; })()}
      <${Btn} small=${true} tip=${gloss('hold', { note: `Removes every hold from the aircraft that touch ${apC}; flights after a hold move earlier. Asks first. No undo: align again or add holds in the tail editor.` })} onClick=${async () => { if (await confirmDialog({ title: `Clear all holds at ${apC}?`, text: `Removes the extra ground time from every aircraft that touches ${apC}. Flights after a hold move earlier.`, confirmLabel: 'Clear holds' })) run({ type: 'clearHolds', ap: apId }); }}>Clear all holds<//>
      <span class="muted xs">${perSlot === 'auto' ? `auto sizes the waves to the traffic${hub?.perSlot ? ` (last used ${hub.perSlot})` : ''}` : ''}</span>
    </div>` : html`<div class="row nsf-bankrow"><span class="muted small">Bank times and the align tool work at hubs and focus cities. ${apC} is a plain station.</span>
      <${Btn} small=${true} disabled=${!homeAp} tip=${gloss('focus', homeAp ? { note: 'Takes effect at once; it can be turned back into a station on the Network screen.' } : { warn: 'Hubs and focus cities must be in your home country.' })} onClick=${() => run({ type: 'station', ap: apId, kind: 'focus' })}>Make focus city<//><${Btn} small=${true} disabled=${!homeAp} tip=${gloss('hub', homeAp ? { note: 'Takes effect at once; it can be turned back into a station on the Network screen.' } : { warn: 'Hubs and focus cities must be in your home country.' })} onClick=${() => run({ type: 'station', ap: apId, kind: 'hub' })}>Make hub<//>
      <${Btn} small=${true} tip=${gloss('hold', { note: `Removes every hold from the aircraft that touch ${apC}. Asks first; no undo.` })} onClick=${async () => { if (await confirmDialog({ title: `Clear all holds at ${apC}?`, text: `Removes the extra ground time from every aircraft that touches ${apC}.`, confirmLabel: 'Clear holds' })) run({ type: 'clearHolds', ap: apId }); }}>Clear all holds<//></div>`}
    <div class="row nsf-bankrow">
      <span class="lbl"><${Term} id="gates" extra=${[['A gate here', `${money(gateRent)} a month`], ['Timetable peak', num(station.need)], station.constrained && ['You hold', num(station.gates || 0)]]}>Gates<//></span>${gatesLine}
      ${station.constrained && html`<span class="row tight nowrap small">· reserve <${NumberField} small=${true} width=${70} value=${req} min=${0} max=${400} tip=${tipText('Gates to hold', `How many gates to keep at ${apC}: at most 125% of the timetable’s peak, plus 2.`, ['Timetable peak', num(station.need)], ['Held now', num(station.gates || 0)], ['Free at the airport', `${num(station.poolFree)} of ${num(station.pool)}`], ['A gate here', `${money(gateRent)} a month`])} onChange=${setReq} />
        <${Btn} small=${true} disabled=${req === (station.req ?? station.gates ?? 0)} tip=${req === (station.req ?? station.gates ?? 0) ? tipText(null, { warn: 'Change the number first.' }) : req < (station.gates || 0) ? tipText('Release gates', `Gives ${plural('gate', (station.gates || 0) - req)} back to the airport at once; their rent stops (${money(gateRent)} each a month).`, req < station.need && `The timetable peaks at ${num(station.need)}: the gates it needs are leased again when the month runs, if the airport still has room.`, { note: 'Getting gates back depends on what is free at the airport then.' }) : tipText('Reserve gates', 'Asks the airport for gates up to this number when the month runs, as far as its pool allows.', ['Rent', `${money(gateRent)} per gate a month`], { note: 'Lower the number again to release them.' })} onClick=${() => run({ type: 'gates', ap: apId, req })}>${req < (station.gates || 0) ? 'Release' : 'Reserve'}<//></span>`}
    </div>
    ${runwayLine && html`<div class="row nsf-bankrow"><span class="lbl has-tip" data-tip=${rwTip}>Runways</span>${runwayLine}</div>`}
    <div class="muted xs">${station.constrained
      ? 'Gates are leased automatically as each month runs, up to what the timetable needs; a reservation asks for more (at most 125% of the need, plus 2). When the airport is full, the airline holding the fewest gates is served first. Lowering the number releases gates at once.'
      : 'Gates are leased automatically as each month runs. Only gate-constrained airports need a reservation.'}${station.slotControlled ? html` ${apC} is <${Term} id="slots">slot-controlled<//>: you hold ${plural('slot', station.slots)} for ${num(station.deps, 1)} daily departures.` : ''}</div>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// the screen
// ---------------------------------------------------------------------------------------------------
/**
 * The timeline measures its own width once, when it mounts (useSize). So the screen body is only mounted when the stylesheet is in:
 * mounted earlier — the first time the screen opens in a page load — it would measure nothing and draw no rows until it was reopened.
 */
export default function Schedule(props) {
  const cssOk = useCss();
  if (!cssOk) return html`<div class="empty"><${Spinner} /></div>`;
  return html`<${ScheduleBody} ...${props} />`;
}
function ScheduleBody({ store, args }) {
  const st = store.game, me = store.me;
  const cssOk = useCss();
  const [tref, setTrefRaw] = useState(() => { const v = local.get('nsf.tref'); return TREFS.some((x) => x.id === v) ? v : 'local'; });
  const [bucket, setBucket] = useState(() => (local.get('nsf.bucket') === 5 ? 5 : 10));
  const [all, setAll] = useState(false);
  const [sort, setSort] = useState('dep');
  const [selTail, setSelTail] = useState(null);
  const [notice, setNotice] = useState(null);
  const [lower, setLower] = useState('flows');
  useCodeMode(); // codes on screen follow the IATA / ICAO preference
  const trackBox = useRef(null);
  const boxW = useSize(trackBox);
  const stations = useMemo(() => stationsByDeps(me), [me]);
  const fallback = me ? defaultBase(me) : null;
  const apId = me && args[0] && me.stations?.[args[0]] ? args[0] : me?.stations?.[fallback] ? fallback : stations[0]?.[0] || null;
  const station = apId ? me.stations[apId] : null;
  const fleet = me?.fleet || [];
  const sig = useMemo(() => fleet.map((p) => `${p.dep0}:${p.base}:${(p.chain || []).join('')}:${(p.holds || []).join(',')}:${p.days}:${p.status}`).join('|') + JSON.stringify([station?.bankT, station?.type, station?.gates, (me?.routes || []).map((r) => r.reg)]), [fleet, station, me?.routes]);
  const hubQ = useLoad(() => (apId ? api.gget(`hub/${apId}`) : null), `${apId}|${st?.game?.t}|${sig}`);
  const hub = hubQ.data && hubQ.data.ap === apId ? hubQ.data : null;
  const routes = useMemo(() => routeIndex(me), [me]);
  useEffect(() => { setNotice(null); setSelTail(null); }, [apId]);

  const off = tref === 'utc' ? 0 : tzOf(apId), start = 240 - tzOf(apId) + off;
  const touching = useMemo(() => fleet.filter((p) => p.chain?.length && (p.base === apId || p.chain.includes(apId))), [fleet, apId]);
  const scheduled = useMemo(() => fleet.filter((p) => p.chain?.length), [fleet]);
  const rows = useMemo(() => {
    const r = buildRows(all ? scheduled : touching, apId, off, start, routes);
    const key = sort === 'reg' ? (x) => x.p.reg : sort === 'type' ? (x) => `${x.p.model}|${String(Math.round(x.first ?? 0)).padStart(5, '0')}` : null;
    return key ? r.sort((a, b) => key(a).localeCompare(key(b))) : r.sort((a, b) => (a.first ?? 0) - (b.first ?? 0) || a.p.reg.localeCompare(b.p.reg));
  }, [all, scheduled, touching, apId, off, start, routes, sort]);
  const ax = useMemo(() => makeAxis(apId, tref, rows), [apId, tref, rows]);
  const flights = useFlightsTable(hub, apId, fleet);
  const gateHours = useMemo(() => { // the table twin of the gates chart
    if (!hub) return [];
    const out = [];
    for (let h = 0; h < 24; h++) {
      const use = Math.max(0, ...(hub.gatesUse || []).slice(h * 12, h * 12 + 12)), parked = Math.max(0, ...(hub.parked || []).slice(h * 12, h * 12 + 12));
      let arr = 0, dep = 0; for (const f of hub.flights || []) if (Math.floor(mod(f.t) / 60) === h) { if (f.dir === 'arr') arr += f.w ?? 1; else dep += f.w ?? 1; }
      out.push({ h, use, parked, arr, dep });
    }
    return out.some((r) => r.use || r.parked || r.arr || r.dep) ? out : [];
  }, [hub]);
  const mix = useMemo(() => { // passengers on the routes that touch this station last month: on a connecting trip, or flying just that route
    let pax = 0, conn = 0;
    for (const r of me?.routes || []) { if ((r.a !== apId && r.b !== apId) || !r.stat || r.stat.idle) continue; pax += r.stat.pax || 0; conn += Math.min(r.stat.pax || 0, r.stat.conn || 0); }
    return pax > 0 ? { pax, conn, local: pax - conn } : null;
  }, [me?.routes, apId]);
  const root = useRef(null);
  useLayoutEffect(() => { // the axis stays visible under the app's sticky top bar
    const set = () => { const tb = document.querySelector('.topbar'); const sticky = tb && getComputedStyle(tb).position === 'sticky'; root.current?.style.setProperty('--nsf-top', (sticky ? tb.offsetHeight : 0) + 'px'); };
    set(); window.addEventListener('resize', set);
    const tb = document.querySelector('.topbar'), ro = tb && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null; ro?.observe(tb);
    return () => { window.removeEventListener('resize', set); ro?.disconnect(); };
  }, [apId]);

  if (!me || !st) return null;
  if (!cssOk) return html`<div class="empty"><${Spinner} /></div>`;
  if (!apId) return html`<${Panel} title="Schedule"><${EmptyState} title="No stations yet" text="Pick a hub on the Network screen first; its timeline, bank times and gates appear here."
    action=${html`<${Btn} kind="primary" onClick=${() => go('network')}>Open Network<//>`} /><//>`;

  const a = airport(apId), w = Math.max(200, boxW - LABEL_W), apC = apCode(apId); // apC: the station's code as displayed (apId stays the key)
  const setTref = (v) => { local.set('nsf.tref', v); setTrefRaw(v); };
  const run = async (action) => {
    const r = await store.act(action);
    const short = r.ok && /could not be fitted/.test(r.message || '');
    setNotice(r.ok ? { kind: short || r.warnings?.length ? 'warn' : 'good', message: r.message, warnings: r.warnings, advice: short ? 'To fit more: add a bank, widen the window, raise the per-5-minute limit, or leave those flights off-bank.' : null } : { kind: 'bad', message: r.error });
    return r;
  };
  const retime = (p, delta) => run({ type: 'tailSet', planeId: p.id, base: p.base, depLocal: mod((p.depLocal ?? 0) + delta), days: p.days, chain: p.chain, holds: p.holds });
  const sel = fleet.find((p) => p.id === selTail && p.chain?.length);
  const idle = fleet.filter((p) => !p.chain?.length).length;
  const P = store.staticData?.params || {};
  const depOffset = P.bankDepOffset ?? 30;
  const fact = (label, text) => html`<span class="term" tabindex="0" data-tip=${text}>${label}</span>`;

  return html`<div class="nsf-screen nsf-sched" ref=${root}>
    <${Panel} flush=${true} title="Schedule" sub=${`Timeline in ${tref === 'utc' ? 'UTC' : `${apC} time`}${tref === 'local' ? '; hover a flight for local times at each end' : ''}. Drag a row sideways to retime that aircraft; click it to select.`}
      actions=${html`<div class="row tight nowrap">
        <select class="select sm" style="width:auto;max-width:280px" aria-label="Station" title="Which of your stations to show: hubs first, then by departures a day" value=${apId} onChange=${(e) => go('schedule', e.target.value)}>
          ${stations.map(([id, s]) => html`<option key=${id} value=${id}>${apCode(id)} · ${airport(id)?.city || ''} — ${STATION_LABEL[s.type] || s.type}, ${num(s.deps, s.deps < 10 ? 1 : 0)}/day</option>`)}</select>
        <div class="pilltabs sm" role="tablist" aria-label="Time reference">${TREFS.map((t) => html`<button type="button" role="tab" key=${t.id} aria-selected=${String(tref === t.id)} title=${t.id === 'local' ? `Axis in ${apC} time, flight details in each airport's local time` : t.id === 'utc' ? 'Everything in UTC' : `Everything in ${apC} time`} onClick=${() => setTref(t.id)}>${t.id === 'hub' ? apC : t.label}</button>`)}</div>
      </div>`}>
      <${BankControls} store=${store} apId=${apId} station=${station} hub=${hub} run=${run} />
      ${notice && html`<div class=${cx('banner nsf-notice', notice.kind)}><span class="ico">${notice.kind === 'good' ? '✓' : '!'}</span><div class="grow"><b>${notice.message}</b>
        ${notice.advice && html`<div class="small">${notice.advice}</div>`}
        ${notice.warnings?.length > 0 && html`<ul>${notice.warnings.slice(0, 8).map((x, i) => html`<li key=${i}>${x}</li>`)}${notice.warnings.length > 8 && html`<li>…and ${notice.warnings.length - 8} more</li>`}</ul>`}</div>
        <button type="button" class="btn ghost sm icon" aria-label="Dismiss" onClick=${() => setNotice(null)}>✕</button></div>`}
      <div class="nsf-legend">
        <span data-tip=${tipText('Flight', 'One leg, drawn from departure to arrival. The label is the route and last month’s load factor on it.', { note: 'Hover a flight for local times at each end, block time and the ground time before it.' })}><i class="nsf-key" style="background:var(--nsf-flight)"></i>Flight (label = route and load factor)</span>
        <span data-tip=${`Between two flights at ${apC}: the aircraft is on a gate here and counts toward the gate peak.`}><i class="nsf-key" style="background:var(--nsf-ground-hub)"></i>On the ground at ${apC}</span>
        <span data-tip="Between two flights at another airport: the scheduled turn there."><i class="nsf-key" style="background:var(--nsf-ground-out)"></i>On the ground elsewhere</span>
        <span data-tip=${gloss('hold')}><i class="nsf-key hold"></i>Extra hold</span>
        <span data-tip="Not flying and not on a gate: overnight at its base, or parked between flights when the wait is long."><i class="nsf-key" style="background:var(--nsf-parked)"></i>Parked off the gate / overnight</span>
        <span data-tip=${gloss('bank')}><i class="nsf-key bankmark"></i>Bank</span>
        <span class="spacer"></span>
        <span class="row tight nowrap">Buckets <span class="pilltabs sm" role="tablist" aria-label="Histogram bucket">${[5, 10].map((b) => html`<button type="button" role="tab" key=${b} aria-selected=${String(bucket === b)} title=${`Count arrivals and departures in ${b}-minute steps`} onClick=${() => { local.set('nsf.bucket', b); setBucket(b); }}>${b} min</button>`)}</span></span>
      </div>
      <div class="nsf-gantt" ref=${trackBox}>
        <div class="nsf-g-row head"><div class="nsf-g-label"></div><div class="nsf-g-track"><${AxisHead} ax=${ax} w=${w} /></div></div>
        <div class="nsf-g-body">
          <div class="nsf-g-under" style=${{ left: LABEL_W + 'px' }}><${Marks} ax=${ax} w=${w} banks=${station.bankT} /></div>
          ${!hub && hubQ.loading && html`<div class="empty"><${Spinner} /></div>`}
          ${!hub && hubQ.error && html`<div class="empty">${hubQ.error}</div>`}
          ${hub && boxW > 0 && html`<${HubCharts} hub=${hub} ax=${ax} w=${w} bucket=${bucket} tref=${tref} apId=${apId} depOffset=${depOffset} station=${station} />`}
          <div class="nsf-g-bar">
            <div class="pilltabs sm" role="tablist" aria-label="Aircraft shown">
              <button type="button" role="tab" aria-selected=${String(!all)} title=${`Only aircraft whose day starts at or passes through ${apC}`} onClick=${() => setAll(false)}>Aircraft through ${apC} (${touching.length})</button>
              <button type="button" role="tab" aria-selected=${String(all)} title=${`Every aircraft with a timetable, on ${apC}’s clock`} onClick=${() => setAll(true)}>All scheduled (${scheduled.length})</button>
            </div>
            <label class="row tight nowrap small muted" title="Order of the aircraft rows">Sort <select class="select sm" style="width:auto" value=${sort} onChange=${(e) => setSort(e.target.value)}><option value="dep">First departure</option><option value="type">Type</option><option value="reg">Registration</option></select></label>
            ${sel ? html`<span class="nsf-nudge"><b class="code">${sel.reg}</b><span class="muted">first departure ${hhmm(sel.depLocal)} ${apCode(sel.base)} local</span>
              ${[-15, -5, 5, 15].map((d) => html`<${Btn} key=${d} small=${true} tip=${tipText(`${d < 0 ? 'Earlier' : 'Later'} by ${Math.abs(d)} minutes`, `Moves ${sel.reg}’s first departure, and every flight after it, ${Math.abs(d)} minutes ${d < 0 ? 'earlier' : 'later'}.`, { note: 'Saved at once. Undo with the opposite button.' })} onClick=${() => retime(sel, d)}>${d > 0 ? '+' : '−'}${Math.abs(d)}<//>`)}
              <${Btn} small=${true} kind="primary" tip="Open this aircraft’s timetable editor: base, days, the chain of airports and holds." onClick=${() => go('network', 'tail', sel.id)}>Edit in Network<//>
              <button type="button" class="btn ghost sm icon" aria-label="Deselect" onClick=${() => setSelTail(null)}>✕</button></span>`
              : html`<span class="muted xs">Click a row to select it for ±5 / ±15 minute nudges; the aircraft name opens its editor.</span>`}
            <span class="spacer"></span>
            ${idle > 0 && html`<a class="small" href=${href('network')} data-tip=${gloss('spare', { note: 'Aircraft without a timetable have no row here. Click to see them in the Network fleet panel.' })}>${plural('idle aircraft', idle, 'idle aircraft')} not shown →</a>`}
          </div>
          ${rows.length === 0 && html`<${EmptyState} title=${`No aircraft fly through ${apC} yet`} text="Add round trips or build a rotation on the Network screen." action=${html`<${Btn} small=${true} onClick=${() => go('network', apId)}>Open Network<//>`} />`}
          ${boxW > 0 && rows.map((row) => html`<${GanttRow} key=${row.p.id} row=${row} ax=${ax} w=${w} tref=${tref} apId=${apId} cap=${st.world?.rm?.lf} onLock=${(p, on) => run({ type: 'tailLock', planeIds: [p.id], on })} selected=${row.p.id === selTail} onSelect=${(id) => setSelTail(id === selTail ? null : id)} onRetime=${retime} />`)}
        </div>
      </div>
    <//>
    ${hub && html`<div class="grid mt-3">
      <${Panel} class="c4" title=${`${apC} at a glance`} sub=${a ? `${a.city} · ${STATION_LABEL[station.type]}` : ''}>
        <dl class="dl nsf-facts">
          <dt>${fact('Departures a day', `Your scheduled departures from ${apC} on an average day, regional partner flights included.`)}</dt><dd>${num(station.deps, 1)}</dd>
          <dt>${fact('Connections a day', gloss('connection', { note: 'Counted by quality: a short layover counts in full, a long one for less.' }))}</dt><dd>${num(hub.connDay)}</dd>
          <dt>${fact('Connecting city pairs', `City pairs your timetable connects through ${apC}, each direction counted.`)}</dt><dd>${num(hub.pairs)}</dd>
          <dt>${fact('Minimum connecting time', `The shortest layover sold at a ${STATION_LABEL[station.type] || 'station'}: an arrival cannot connect to a departure that leaves sooner.`)}</dt><dd>${station.type === 'station' ? '—' : `${hub.mct} min`}</dd>
          <dt>${fact('Longest connection sold', 'Layovers longer than this are not sold as connections; within the limit, a longer wait attracts fewer travellers.')}</dt><dd>${station.type === 'station' ? '—' : `${P.maxWait?.[station.type === 'hub' ? 'hub' : 'focus'] ?? '—'} min`}</dd>
          <dt>${fact('Peak gates in use', gloss('gatePeak', ['Peak here', num(hub.peak)], ['Gates', hub.constrained ? `${num(hub.gates)} held` : 'leased as needed']))}</dt><dd>${num(hub.peak)}${hub.constrained ? ` of ${num(hub.gates)} held` : ''}</dd>
          <dt>${fact('Bank times', gloss('bank'))}</dt><dd>${(hub.bankT || []).length ? hub.bankT.map((b) => hhmm(b)).join(' · ') : 'rolling (none)'}</dd>
          ${station.bizDay > 0 && html`<dt>${fact('Business passengers a day', `Business travellers boarding your flights at ${apC} each day last month. A lounge is sized against them: about one seat for every 22.`)}</dt><dd>${num(station.bizDay)}</dd>`}
          ${station.lounge > 0 && html`<dt>${fact('Lounge', gloss('lounge', ['Seats', num(station.lounge)], ['Fit to the premium traffic', pct(station.loungeFit)], station.bizDay > 0 && ['Right size today', `about ${num(Math.max(20, station.bizDay / 22))} seats`]))}</dt><dd>${num(station.lounge)} seats · ${pct(station.loungeFit)} fit</dd>`}
        </dl>
        ${mix && html`<div class="nsf-mix mt-2" tabindex="0" role="img" aria-label=${`Passengers on flights to and from ${apC} last month: ${pct(mix.conn / mix.pax)} on a connecting trip, ${pct(mix.local / mix.pax)} local`}
          data-tip=${tipText(`Passengers on ${apC} flights, last month`, 'Everyone carried on your routes that touch this station. A connecting passenger changed aircraft at one of your hubs or focus cities on the way; a local passenger flew just the one route.', ['Connecting', `${num(mix.conn)} · ${pct(mix.conn / mix.pax)}`], ['Local', `${num(mix.local)} · ${pct(mix.local / mix.pax)}`], ['All', num(mix.pax)], { note: 'A hub that lives on connections wants banks; a mostly local station does not need them.' })}>
          <div class="xs muted">Passengers on ${apC} flights, last month</div>
          <div class="bar" aria-hidden="true"><i style=${{ flexGrow: Math.max(0.001, mix.conn), background: 'var(--s1)' }}></i><i style=${{ flexGrow: Math.max(0.001, mix.local), background: 'var(--s2)' }}></i></div>
          <div class="keys xs"><span><i class="nsf-key" style="background:var(--s1)"></i>Connecting <b class="num">${pct(mix.conn / mix.pax)}</b></span><span><i class="nsf-key" style="background:var(--s2)"></i>Local <b class="num">${pct(mix.local / mix.pax)}</b></span><span class="muted">${num(mix.pax)} in all</span></div>
        </div>`}
        ${station.type === 'station' && html`<div class="muted xs mt-2">Passengers connect only at hubs and focus cities.</div>`}
        ${station.type === 'hub' && P.hub && html`<div class="muted xs mt-2">A hub costs about ${money((P.hub.fixed || 0) * (st.world?.cpi || 1))} a month in overhead plus ${money((P.hub.perDep || 0) * (st.world?.cpi || 1))} per daily departure; banks need more staff at the peaks than a rolling schedule.</div>`}
      <//>
      <${Panel} class="c8" flush=${true} title=${html`<${Tabs} tabs=${[{ id: 'flows', label: 'Top connecting flows', badge: hub.flows?.length || 0, tip: `The city pairs that connect through ${apC} most often, with their average layover (the 60 busiest)` }, { id: 'flights', label: 'Flights at this station', badge: flights.length, tip: `Every arrival and departure at ${apC} in time order; click one to open its aircraft` }, { id: 'gates', label: 'Gates by hour', tip: 'The gates chart as a table: the most aircraft on gates and parked in each hour' }]} value=${lower} onChange=${setLower} />`}>
        ${lower === 'gates' && html`<${DataTable} rows=${gateHours} rowKey="h" maxHeight=${330} sortable=${false} empty="No aircraft on the ground here yet."
          columns=${[
            { key: 'h', label: `Hour (${apC})`, format: (v) => `${hhmm(v * 60)}–${hhmm(v * 60 + 59)}`, class: 'mono', tip: `Hour of the day in ${apC} local time` },
            { key: 'use', label: 'Most gates in use', align: 'right', format: (v) => num(v, v % 1 ? 1 : 0), tip: gloss('gatePeak', { note: 'The highest five-minute count in the hour. Fractions come from aircraft that do not fly every day.' }) },
            { key: 'parked', label: 'Most parked off the gate', align: 'right', format: (v) => num(v, v % 1 ? 1 : 0), tip: 'Aircraft on the ground here that are not on a gate: overnight, or waiting a long time between flights. They need no gate.' },
            { key: 'arr', label: 'Arrivals', align: 'right', format: (v) => num(v, v % 1 ? 1 : 0), tip: 'Flights landing here in the hour, averaged over the week' },
            { key: 'dep', label: 'Departures', align: 'right', format: (v) => num(v, v % 1 ? 1 : 0), tip: 'Flights leaving here in the hour, averaged over the week. At a slot-controlled airport each daily departure needs a slot.' },
          ]} />`}
        ${lower !== 'gates' && html`<div>
        ${lower === 'flows' ? html`<${DataTable} rows=${hub.flows || []} rowKey=${(r) => r.from + r.to} maxHeight=${330} defaultSort=${{ key: 'n', dir: 'desc' }}
          empty=${station.type === 'station' ? 'Connections are counted at hubs and focus cities.' : 'No connections yet: an arrival connects to the first departure to another city between the minimum connecting time and the longest layover sold.'}
          columns=${[
            { key: 'from', label: 'From', sort: (r) => apCode(r.from), render: (r) => html`<${Code} ap=${r.from} link=${true} /> <span class="muted">${airport(r.from)?.city || ''}</span>` },
            { key: 'to', label: 'To', sort: (r) => apCode(r.to), render: (r) => html`<${Code} ap=${r.to} link=${true} /> <span class="muted">${airport(r.to)?.city || ''}</span>` },
            { key: 'n', label: 'Connections / day', align: 'right', format: (v) => num(v, 1), tip: tipText('Connections a day', `How many times a day an arrival from the first city meets a departure to the second inside the layover window at ${apC}.`, 'Weighted by quality: a short layover counts in full, a long one for less.') },
            { key: 'lay', label: 'Average layover', align: 'right', format: (v) => durMin(v * 60), tip: tipText('Average layover', `Time between the arriving and the departing flight, averaged over the connections of the pair.`, ['Shortest sold here', `${hub.mct} min`], ['Longest sold here', `${P.maxWait?.[station.type === 'hub' ? 'hub' : 'focus'] ?? '—'} min`], { note: 'Shorter layovers win more connecting travellers.' }) },
          ]} />`
          : html`<${DataTable} rows=${flights} rowKey="k" maxHeight=${330} defaultSort=${{ key: 't', dir: 'asc' }} empty="No flights here yet."
            onRowClick=${(r) => r.planeId && go('network', 'tail', r.planeId)}
            columns=${[
              { key: 't', label: `Time (${apC})`, format: (v) => hhmm(v), class: 'mono', tip: `Scheduled time at ${apC}, local: the arrival time for arrivals, the departure time for departures` },
              { key: 'dir', label: '', format: (v) => html`<i class="nsf-key" style=${{ background: v === 'arr' ? 'var(--nsf-arr)' : 'var(--nsf-dep)' }}></i>${v === 'arr' ? 'arrives from' : 'departs to'}` },
              { key: 'other', label: 'From / to', sort: (r) => apCode(r.other), render: (r) => html`<${Code} ap=${r.other} link=${true} /> <span class="muted">${airport(r.other)?.city || ''}</span>` },
              { key: 'model', label: 'Type', format: (v, r) => (r.reg ? `${shortModel(v)} (regional)` : shortModel(v)), tip: 'Aircraft type. “Regional” flights are flown for you by a partner on a regional line.' },
              { key: 'tail', label: 'Aircraft', render: (r) => (r.tail ? html`<${Code}>${r.tail}<//> <a class="linkcode xs" href=${href('track', 'tail', r.tail)} onClick=${(e) => e.stopPropagation()} data-tip=${tipText(`${r.tail} on the Flight tracker`, 'Where it is now on a typical day of this month, and the rest of its day.')}>track</a>` : html`<span class="muted" title=${gloss('regional')}>partner</span>`), tip: 'The tail that flies it. Click a row to open that aircraft’s timetable, or “track” to watch it on the Flight tracker.' },
              { key: 'w', label: 'Days', align: 'right', format: (v) => (v >= 0.999 ? 'daily' : `${num(v * 7, 0)}/wk`), tip: 'How often the flight operates: daily, or days a week' },
            ]} />`}
        </div>`}
      <//>
    </div>`}
  </div>`;
}

function useFlightsTable(hub, apId, fleet) {
  return useMemo(() => {
    const reg = new Map(fleet.map((p) => [p.id, p.reg]));
    return (hub?.flights || []).map((f, i) => ({ ...f, k: i, tail: f.planeId ? reg.get(f.planeId) : null }));
  }, [hub, fleet]);
}
