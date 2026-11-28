// Flight tracker — "Bravo Radar": a live radar map of every player airline's aircraft in the air on a typical day of this game month,
// on a simulated clock that starts at the real time of day and weekday. A flavour page: everything comes from GET tracker
// (cached on the server, refetched when the game changes) and the static airport data. Positions, altitudes and speeds are estimates.
// Deep links: #/<game>/track · #/<game>/track/flight/<airline code><number>[/<origin>] · #/<game>/track/airport/<IATA>
import { html, useState, useEffect, useMemo, useRef, useLayoutEffect } from '/vendor/preact.mjs';
import { api, go, href, airport, apCode, apCodeAlt, airlineCode, useCodeMode, num, durMin, hhmm, plural, local, daysMaskLabel, yearOf, monthOf, pct, getStore, airlineById } from '../lib.js';
import { cx, tip, Btn, TailFin, EmptyState, Spinner, pairHref } from '../ui.js';
/** the player's airline in this game, if they have one (the tracker is open to everyone in the game) */
const myAirline = () => getStore()?.game?.me || null;
const flies = (me, a, b) => (me?.routes || []).some((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));
import { PlaneIcon } from '../gfx.js';
import { tzOf } from './_nsf.js';
import { iso, addDays, weekdayOf, bookingWindow, navTo, clockText, MON } from './_book.js';
import {
  DAY, WD, WD_LONG, SIZES, SPEEDS, mod, clock, prepareFeed, operates, elapsedAt, stateAt, nearestInstance, statusOf, localDay, boardOf, rotationOf,
  statsAt, dayProfile, flightLabel, cityOf, trackHref, parseTrackArgs, searchAll, zoneChoices, utcOffset, compass, syntheticFeed, NM_PER_MI,
} from './_track.js';
import { TrackMap } from './_trackmap.js';

// ----- stylesheet (client/css/track.css), injected once; the screen waits for it so the map never measures an unstyled box -----
let cssReady = false;
const cssWait = new Promise((res) => {
  if (typeof document === 'undefined') { cssReady = true; res(); return; }
  const done = () => { cssReady = true; res(); };
  if (document.querySelector('link[data-track]')) { done(); return; }
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = new URL('../../css/track.css', import.meta.url).href; l.dataset.track = '1';
  l.onload = done; l.onerror = done;
  document.head.appendChild(l);
  setTimeout(done, 2500);
});
function useCss() { const [ok, setOk] = useState(cssReady); useEffect(() => { let live = true; if (!ok) cssWait.then(() => { if (live) setOk(true); }); return () => { live = false; }; }, []); return ok; }

// ----- small helpers -----
const T24 = (min) => clockText(hhmm(min));                       // a time of day in the chosen 12 / 24-hour clock
const localAt = (abs, id) => T24(abs + tzOf(id));                 // UTC minutes (continuous) → local time at an airport
const localWd = (abs, id) => WD[mod(Math.floor((abs + tzOf(id)) / DAY), 7)];
const zoneName = (id) => `${apCode(id)} local`;
const ago = (m) => (m < 1 ? 'just now' : `${durMin(m)} ago`);
const inT = (m) => (m < 1 ? 'now' : `in ${durMin(m)}`);
const feet = (ft) => (ft >= 18000 ? `FL${String(Math.round(ft / 100)).padStart(3, '0')}` : `${num(ft)} ft`);
const ESTIMATE = 'Estimated: the game schedules gate to gate, not a flight path. Position follows the great circle between the airports with a slower climb and descent; altitude and speed come from the aircraft type and the distance.';
const STATUS_KIND = { sched: '', dep: 'ok', air: 'ok', landed: 'info', none: '' };

/** re-render the caller while the clock runs: once a second at real time, four times a second faster; on every jump */
function useClockTick() {
  const [, bump] = useState(0);
  useEffect(() => {
    let id = 0;
    const arm = () => { clearInterval(id); if (!clock.paused) id = setInterval(() => bump((x) => (x + 1) | 0), clock.rate === 1 ? 1000 : 250); };
    const un = clock.sub(() => { arm(); bump((x) => (x + 1) | 0); });
    arm();
    return () => { clearInterval(id); un(); };
  }, []);
  return clock.T();
}

/** the feed: fetched once and again when the game changes (debounced, and gentle with the server's limit) */
function useFeed(store) {
  const g = store.game?.game, stamp = `${store.gameId}|${g?.t}|${g?.rev ?? 0}`;
  const [st, setSt] = useState({ data: null, raw: null, error: null, loading: true });
  const [retry, setRetry] = useState(0);
  const had = useRef(false);
  useEffect(() => {
    let live = true, timer = 0;
    const load = (delay) => {
      timer = setTimeout(async () => {
        try {
          const raw = await api.gget('tracker');
          if (!live) return;
          had.current = true;
          setSt({ data: prepareFeed(raw), raw, error: null, loading: false });
        } catch (e) {
          if (!live) return;
          if (e.status === 429 || /slow down/i.test(e.message || '')) { load(6000); return; }
          setSt((s) => ({ ...s, error: e.message || 'The flight feed could not be loaded.', loading: false }));
        }
      }, delay);
    };
    setSt((s) => ({ ...s, loading: true }));
    load(had.current ? 1500 : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [stamp, retry]);
  return { ...st, retry: () => setRetry((x) => x + 1) };
}

// =====================================================================================================
// header: brand, counts, the airline key
// =====================================================================================================
function TopBar({ data, stats, hidden, onToggleAirline, dateText }) {
  const busy = stats?.busiest;
  return html`<header class="trk-top">
    <a class="trk-brand" href=${href('track')} aria-label="Bravo Radar: clear the selection" data-tip=${tip('Bravo Radar', 'Every player airline’s aircraft, live on one map, on a typical day of this game month.', { note: 'Click: clear the selection' })}>
      <span class="trk-brand-mark" aria-hidden="true"><i></i></span>
      <span class="trk-brand-text"><b>Bravo Radar</b><small>live flight tracking · a typical day in ${dateText}</small></span>
    </a>
    ${data && stats && html`<div class="trk-stats">
      <div class="trk-stat" tabindex="0" data-tip=${tip('Aircraft in the air', 'Every player airline’s aircraft between take-off and landing at the tracker clock’s time, on that weekday.', stats.shown !== stats.air && ['Shown with the filters', num(stats.shown)], ['Regional · narrowbody · widebody', stats.perSize.map((n) => num(n)).join(' · ')], { note: ESTIMATE })}>
        <b class="num">${num(stats.air)}</b><span>in the air${stats.shown !== stats.air ? html` <em>(${num(stats.shown)} shown)</em>` : ''}</span></div>
      <div class="trk-stat" tabindex="0" data-tip=${tip('Flights today', `Departures scheduled on ${WD_LONG[Math.floor(clock.T() / DAY) % 7]} (UTC), every player airline together.`, ['In a week', num(data.flights.reduce((n, f) => n + daysCount7(f.days), 0))])}>
        <b class="num">${num(stats.today)}</b><span>flights today</span></div>
      <div class="trk-stat" tabindex="0" data-tip=${busy ? tip('Busiest airport right now', 'Take-offs and landings within 30 minutes either side of the tracker clock.', [`${apCode(busy.id)} · ${cityOf(busy.id)}`, plural('movement', busy.n)], { note: 'Click: its departures and arrivals' }) : tip('Busiest airport right now', 'Nothing takes off or lands within 30 minutes of the tracker clock.')}>
        ${busy ? html`<a href=${href('track', 'airport', busy.id)} class="code num">${apCode(busy.id)}</a><span>busiest now · ${busy.n}</span>` : html`<b>—</b><span>busiest now</span>`}</div>
    </div>`}
    ${data && stats && data.airlines.length > 0 && html`<div class="trk-key" role="group" aria-label="Airlines: click to hide or show">
      ${data.airlines.map((al) => { const off = hidden.has(al.id); return html`<button type="button" key=${al.id} class=${cx('trk-al', off && 'off')} aria-pressed=${String(!off)} style=${{ '--al': al.color }}
        data-tip=${tip(al.name, [al.code, al.icao, al.callsign && `“${al.callsign}”`].filter(Boolean).join(' · '), ['In the air now', num(stats.perAl[al.ix])], ['Flights today', num(stats.todayAl[al.ix])], { note: off ? 'Click: show its aircraft again' : 'Click: hide its aircraft' })}
        onClick=${() => onToggleAirline(al.id)}><i aria-hidden="true"></i><span class="code">${airlineCode(al)}</span><b class="num">${num(stats.perAl[al.ix])}</b></button>`; })}
    </div>`}
  </header>`;
}
const daysCount7 = (m) => { let n = 0; for (let i = 0; i < 7; i++) if (m & (1 << i)) n++; return n; };

// =====================================================================================================
// search
// =====================================================================================================
function Search({ data, T, onPick, perAl }) {
  const [q, setQ] = useState(''), [open, setOpen] = useState(false), [ix, setIx] = useState(0);
  const codes = useCodeMode();
  const res = useMemo(() => (data ? searchAll(data, q, clock.T()) : []), [data, q, codes]);
  const box = useRef(null);
  useEffect(() => { setIx(0); }, [q]);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', off, true);
    return () => document.removeEventListener('pointerdown', off, true);
  }, [open]);
  const pick = (r) => { if (!r) return; onPick(r); setOpen(false); setQ(''); };
  const key = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setIx((i) => Math.min(res.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIx((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(res[ix] || res[0]); }
    else if (e.key === 'Escape') { setOpen(false); e.target.blur(); }
  };
  const row = (r) => {
    if (r.kind === 'flight' || r.kind === 'tail') {
      const f = r.f, e = elapsedAt(f, T), ins = e >= 0 ? null : nearestInstance(f, T);
      const st = e >= 0 ? 'in the air' : ins && T < ins.depAbs ? `departs ${localAt(ins.depAbs, f.from)}` : ins ? `landed ${localAt(ins.arrAbs, f.to)}` : '';
      return html`<span class="k">${r.kind === 'tail' ? 'Tail' : 'Flight'}</span>
        <span class="m"><b class="code">${r.kind === 'tail' ? r.reg : flightLabel(f)}</b> <span class="code">${apCode(f.from)}</span> → <span class="code">${apCode(f.to)}</span>${r.kind === 'tail' ? html` <span class="muted">· ${flightLabel(f)}</span>` : ''}</span>
        <span class="s">${f.al.name} · ${st}</span>`;
    }
    if (r.kind === 'airline') return html`<span class="k">Airline</span><span class="m"><${TailFin} airline=${r.al} size=${14} /> <b>${r.al.name}</b> <span class="code muted">${airlineCode(r.al)}</span></span><span class="s">${num(perAl?.[r.al.ix] || 0)} in the air · show only this airline</span>`;
    const a = airport(r.ap), n = data.aps.get(r.ap);
    return html`<span class="k">Airport</span><span class="m"><b class="code">${apCode(r.ap)}</b> ${a?.city}</span><span class="s">${a?.name}${n ? ` · ${plural('flight', Math.round(n.mov))} a day` : ' · no player flights'}</span>`;
  };
  return html`<div class="trk-search" ref=${box}>
    <span class="ico" aria-hidden="true">⌕</span>
    <input class="input" type="search" placeholder="Flight, tail, airline or airport" aria-label="Search flights, tail numbers, airlines and airports" value=${q} autocomplete="off" spellcheck="false"
      data-tip=${tip('Search', 'A flight number (GW19 or the ICAO form GAT19, or just 19), a tail number, an airline or an airport (code, city or name).', { note: 'Enter: open the first result' })}
      onInput=${(e) => { setQ(e.target.value); setOpen(true); }} onFocus=${() => setOpen(true)} onKeyDown=${key}
      role="combobox" aria-expanded=${String(open && res.length > 0)} aria-controls="trk-search-list" />
    ${open && q.trim() && html`<ul class="trk-results plain" id="trk-search-list" role="listbox">
      ${res.length ? res.map((r, i) => html`<li key=${r.kind + (r.f?.i ?? r.al?.id ?? r.ap ?? r.reg) + i} role="option" aria-selected=${String(i === ix)} class=${cx(i === ix && 'on')}
        onPointerDown=${(e) => { e.preventDefault(); pick(r); }} onPointerEnter=${() => setIx(i)}>${row(r)}</li>`)
        : html`<li class="none muted">Nothing matches “${q.trim()}”.</li>`}
    </ul>`}
  </div>`;
}

// =====================================================================================================
// filters
// =====================================================================================================
function Filters({ data, stats, hidden, setHidden, sizes, setSizes, onClose }) {
  const flip = (id) => { const s = new Set(hidden); if (s.has(id)) s.delete(id); else s.add(id); setHidden(s); };
  const only = (id) => setHidden(new Set(data.airlines.filter((a) => a.id !== id).map((a) => a.id)));
  const flipSize = (k) => { const s = new Set(sizes); if (s.has(k)) { if (s.size > 1) s.delete(k); } else s.add(k); setSizes(s); };
  const n = hidden.size + (3 - sizes.size);
  return html`<div class="trk-filters" role="dialog" aria-label="Filters">
    <div class="trk-filters-head"><h4>Airlines</h4><span class="spacer"></span>
      ${n > 0 && html`<button type="button" class="linkbtn small" onClick=${() => { setHidden(new Set()); setSizes(new Set([0, 1, 2])); }} data-tip="Show every airline and every size again">Reset</button>`}
      <button type="button" class="trk-x" aria-label="Close filters" data-tip="Close" onClick=${onClose}>×</button></div>
    <ul class="plain trk-flist">${data.airlines.map((al) => html`<li key=${al.id}>
      <label class="check" data-tip=${tip(al.name, [al.code, al.icao, al.callsign && `“${al.callsign}”`].filter(Boolean).join(' · '), ['In the air now', num(stats.perAl[al.ix])], ['Flights today', num(stats.todayAl[al.ix])])}>
        <input type="checkbox" checked=${!hidden.has(al.id)} onChange=${() => flip(al.id)} />
        <i class="sw" style=${{ background: al.color }} aria-hidden="true"></i><span class="nm ellipsis">${al.name}</span><span class="code muted">${airlineCode(al)}</span></label>
      <span class="num ct" data-tip="In the air now">${num(stats.perAl[al.ix])}</span>
      ${data.airlines.length > 1 && html`<button type="button" class="linkbtn xs" data-tip=${`Show only ${al.name}`} onClick=${() => only(al.id)}>only</button>`}
    </li>`)}</ul>
    <h4>Aircraft size</h4>
    <div class="trk-sizes" role="group" aria-label="Aircraft size">${SIZES.map((z) => html`<button type="button" key=${z.id} class=${cx('chip', sizes.has(z.id) && 'on')} aria-pressed=${String(sizes.has(z.id))}
      data-tip=${tip(z.name, z.long, ['In the air now', num(stats.perSize[z.id])], { note: sizes.has(z.id) && sizes.size === 1 ? 'At least one size stays on' : sizes.has(z.id) ? 'Click: hide them' : 'Click: show them' })} onClick=${() => flipSize(z.id)}>
      <${PlaneIcon} cls=${z.id === 0 ? 'tp' : z.id === 1 ? 'nb2' : 'wb2'} width=${z.id === 2 ? 30 : 24} />${z.name}<span class="num">${num(stats.perSize[z.id])}</span></button>`)}</div>
  </div>`;
}

// =====================================================================================================
// the clock bar
// =====================================================================================================
function ClockBar({ T, data, zone, setZone, zones, profile }) {
  const wd = Math.floor(T / DAY) % 7, m = T - Math.floor(T / DAY) * DAY, live = clock.live && !clock.paused && clock.rate === 1;
  const secs = clock.rate === 1 && !clock.paused;
  const ss = String(Math.floor((m % 1) * 60)).padStart(2, '0');
  const perDay = useMemo(() => (data ? WD.map((_, d) => data.flights.reduce((n, f) => n + (operates(f, d) ? 1 : 0), 0)) : null), [data]);
  const max = profile ? Math.max(1, ...profile) : 1;
  const area = profile ? `M0,30 ${Array.from(profile, (v, i) => `L${(i / 143) * 1000},${30 - (v / max) * 28}`).join(' ')} L1000,30 Z` : '';
  const zt = zone ? tzOf(zone) : 0;
  return html`<div class="trk-clock" role="group" aria-label="Tracker clock">
    <div class="trk-clock-row">
      <div class="trk-time" aria-live="off">
        <span class="trk-utc" data-tip=${tip('Tracker clock (UTC)', 'The simulated time of day. Aircraft are where the timetable puts them at this moment on this weekday.', { note: live ? 'Running at real time from the real time of day.' : 'Press Now to go back to the real time.' })} tabindex="0">
          <b class="num">${T24(m)}${secs ? html`<small>:${ss}</small>` : ''}</b><span>UTC</span></span>
        ${zone && html`<span class="trk-loc" data-tip=${tip(`Local time at ${apCode(zone)}`, `${cityOf(zone)} · ${utcOffset(zt)}`, { note: 'Choose the airport whose local time is shown' })}>
          <b class="num">${T24(m + zt)}</b><small>${localWd(T, zone)}</small>
          <select class="select sm" aria-label="Local time at" value=${zone} onChange=${(e) => setZone(e.target.value)}>
            ${zones.map((id) => html`<option key=${id} value=${id}>${apCode(id)} · ${cityOf(id)} (${utcOffset(tzOf(id))})</option>`)}
          </select></span>`}
        ${live ? html`<span class="trk-live" data-tip="The clock runs at real time from the real time of day and weekday (UTC)."><i></i>LIVE</span>`
          : html`<button type="button" class="trk-now" data-tip="Back to the real time of day and weekday, at real speed" onClick=${() => clock.now()}>Now</button>`}
      </div>
      <div class="trk-wd" role="group" aria-label="Weekday (UTC)">
        ${WD.map((d, i) => html`<button type="button" key=${d} aria-pressed=${String(i === wd)} class=${cx(i === wd && 'on')}
          data-tip=${tip(WD_LONG[i], perDay ? `${plural('flight', perDay[i])} operate (UTC day).` : null, 'Operating days matter: some flights do not fly every day.', { note: `Click: the same time on ${WD_LONG[i]}` })}
          onClick=${() => clock.set(i * DAY + m)}>${d.slice(0, 2)}</button>`)}
      </div>
      <div class="trk-speed" role="group" aria-label="Clock speed">
        <button type="button" class="pp" aria-pressed=${String(clock.paused)} aria-label=${clock.paused ? 'Run the clock' : 'Pause the clock'}
          data-tip=${clock.paused ? 'Run the clock again' : 'Pause: freeze every aircraft where it is'} onClick=${() => clock.pause()}>${clock.paused ? '▶' : '❚❚'}</button>
        ${SPEEDS.map((r) => html`<button type="button" key=${r} aria-pressed=${String(!clock.paused && clock.rate === r)}
          data-tip=${r === 1 ? 'Real time: one minute a minute' : `${r}× real time: ${r === 10 ? 'ten minutes' : r === 60 ? 'an hour' : 'five hours'} of the day in a real minute`}
          onClick=${() => clock.setRate(r)}>${r}×</button>`)}
      </div>
    </div>
    <div class="trk-scrub">
      <svg viewBox="0 0 1000 30" preserveAspectRatio="none" aria-hidden="true"><path d=${area} /></svg>
      <input type="range" min="0" max="1439" step="1" value=${Math.floor(m)} aria-label="Time of day (UTC)" aria-valuetext=${`${hhmm(m)} UTC`}
        data-tip=${tip('Time of day (UTC)', 'Drag through the day. The shaded strip is how many aircraft are in the air through this weekday.')} data-tip-pos="top"
        onInput=${(e) => clock.set(wd * DAY + Number(e.target.value) + (m % 1))} />
      <div class="trk-ticks" aria-hidden="true">${[0, 3, 6, 9, 12, 15, 18, 21, 24].map((hh) => html`<span key=${hh} style=${{ left: `${(hh / 24) * 100}%` }}>${String(hh).padStart(2, '0')}</span>`)}</div>
    </div>
  </div>`;
}

// =====================================================================================================
// the selected flight
// =====================================================================================================
const FIX_KIND = { vor: 'Radio beacon (VOR)', ndb: 'Radio beacon (NDB)', fix: 'Named waypoint', nat: 'North Atlantic track point: degrees north / degrees west', gate: 'Departure gate: where departures from this hub leave its airspace', post: 'Arrival corner post: where arrivals into this hub are funnelled', oce: 'Oceanic point: no beacons out here, so the great circle', apt: 'Airport' };
/** what a flight is on as it flies to a fix: an airway, a departure or arrival procedure, a North Atlantic track, or direct */
const viaLabel = (v) => (!v ? null : v === 'DCT' ? 'Direct' : v.startsWith('NAT ') ? `North Atlantic track ${v.slice(4)}` : /\d$/.test(v) ? `${v} procedure` : `Airway ${v}`);
/** the route the flight files, and the fixes of it, passed ones dimmed, the next one marked */
function RouteFixes({ f, x, landed }) {
  const next = landed ? f.wp.length : x ? x.leg + 1 : -1; // before take-off nothing is passed yet and no fix is next
  const extra = f.dist > 0 ? f.pathMi / f.dist - 1 : 0;
  return html`<div class="trk-fixes">
    <div class="k muted xs" data-tip=${tip('Route', 'The route this flight files. In the US, the FAA’s preferred route where it publishes one, otherwise real airways with the airports’ published departure and arrival procedures (today’s, not the period’s; RNAV ones only from 2005). Beyond the US, radio beacon to radio beacon, and across the North Atlantic one fixed set of tracks. Estimated, like the rest of the track.', ['Route', `${num(f.pathMi)} mi`], ['Great circle', `${num(f.dist)} mi`], extra > 0.002 && ['Extra distance', pct(extra, 1)])}>Route · ${num(f.pathMi)} mi via ${plural('fix', f.wp.length - 2, 'fixes')}${extra > 0.005 ? ` (${pct(extra, 0)} longer than the great circle)` : ''}</div>
    ${f.filed && html`<div class="trk-filed code" data-nospell>${apCode(f.from)} ${f.filed} ${apCode(f.to)}</div>`}
    <div class="row tight trk-fixrow" data-nospell>${f.wp.map((p, i) => { const [la, lo, id, kind, via] = p, past = next >= 0 && i < next, cur = i === next; const name = id || (kind === 'oce' ? `${Math.abs(Math.round(la))}${la >= 0 ? 'N' : 'S'} ${Math.abs(Math.round(lo))}${lo >= 0 ? 'E' : 'W'}` : '·');
      const v = viaLabel(via);
      return html`<span key=${i} class=${cx('trk-fix', kind, past && 'past', cur && 'cur')} data-tip=${tip(kind === 'apt' ? apCode(id) : name, FIX_KIND[kind] || '', v && ['On', v], cur && { note: 'Next fix' })}>${kind === 'apt' ? apCode(id) : name}</span>`; })}</div>
  </div>`;
}

function FlightPanel({ store, data, f, T, follow, setFollow, onClose, onSelect, onAirport, center }) {
  const e = elapsedAt(f, T), air = e >= 0;
  const inst = air ? { depAbs: T - e, arrAbs: T - e + f.dur } : nearestInstance(f, T);
  const stat = statusOf(inst, T, 'arr'), x = air ? stateAt(f, e) : null;
  const rot = useMemo(() => rotationOf(data, f, T), [data, f, Math.floor(T)]);
  const me = store.me, mine = me && me.id === f.al.id, plane = mine && f.reg ? (me.fleet || []).find((p) => p.reg === f.reg) : null;
  const g = store.game?.game;
  // a date in this game month on which the flight leaves on the same (local) weekday, for the booking page
  const book = useMemo(() => {
    if (!g || !inst) return null;
    const win = bookingWindow(g.t, 1), want = mod(Math.floor((inst.depAbs + tzOf(f.from)) / DAY), 7);
    let d = win.min;
    for (let i = 0; i < 7; i++) { if (weekdayOf(d) === want) break; d = addDays(d, 1); }
    return { url: href('book', f.from, f.to, iso(d)), date: d };
  }, [g?.t, f, inst?.depAbs]);
  const pctDone = x ? x.s : stat.id === 'landed' ? 1 : 0;
  const distMi = f.pathMi || f.dist;
  const callsign = f.al.callsign ? `${f.al.callsign} ${f.no}` : null;
  const ident = flightLabel(f);
  const jump = () => { const D = Math.floor(T / DAY); let d = D; for (let i = 0; i < 8; i++) { if (operates(f, D + i) && (i > 0 || T < D * DAY + f.dep + f.dur)) { d = D + i; break; } } clock.set(d * DAY + f.dep + Math.min(20, f.dur / 4)); setFollow(true); };
  const timeBlock = (id, abs, label) => html`<div class="trk-tb">
    <span class="k">${label}</span>
    <b class="num">${localAt(abs, id)}</b>
    <small>${localWd(abs, id)} · ${apCode(id)} local (${utcOffset(tzOf(id))})</small>
    <small class="muted num">${T24(abs)} UTC</small>
  </div>`;
  return html`<section class="trk-panel trk-flight" style=${{ '--al': f.al.color }} aria-label=${`Flight ${ident}`}>
    <header class="trk-ph">
      <${TailFin} airline=${f.al} size=${34} />
      <div class="t">
        <h2><span class="code">${ident}</span>${f.sections > 1 && html`<span class="badge" data-tip="Two aircraft leave together on this departure; their seats are sold as one flight.">×${f.sections}</span>`}</h2>
        <span class="sub ellipsis" data-tip=${tip(f.al.name, [f.al.code, f.al.icao, f.al.callsign && `“${f.al.callsign}”`].filter(Boolean).join(' · '), callsign && ['Radio callsign', callsign], airlineById(f.al.id) && { note: 'Click: its profile in Industry' })}>${airlineById(f.al.id) ? html`<a class="linkcode" href=${href('industry', 'standings', f.al.id)}>${f.al.name}</a>` : f.al.name}${callsign ? html` · <span class="muted">“${callsign}”</span>` : ''}</span>
      </div>
      <button type="button" class="trk-x" aria-label="Close" data-tip="Close (the flight stays on the map)" onClick=${onClose}>×</button>
    </header>
    <div class="trk-route">
      <button type="button" class="ap" onClick=${() => onAirport(f.from)} data-tip=${tip(`${apCode(f.from)} · ${cityOf(f.from)}`, f.A.name, apCodeAlt(f.from) && ['Also', apCodeAlt(f.from)], { note: 'Click: its departures board' })}>
        <b class="code">${apCode(f.from)}</b><span>${cityOf(f.from)}</span></button>
      <div class="mid"><span class=${cx('badge', STATUS_KIND[stat.id])}>${stat.id === 'air' ? 'En route' : stat.text}</span>
        <small class="muted">${air ? `${num(distMi)} mi · ${durMin(f.dur)}` : stat.id === 'sched' ? `departs ${inT(inst.depAbs - T)}` : stat.id === 'landed' ? `landed ${ago(T - inst.arrAbs)}` : ''}</small></div>
      <button type="button" class="ap r" onClick=${() => onAirport(f.to)} data-tip=${tip(`${apCode(f.to)} · ${cityOf(f.to)}`, f.B.name, apCodeAlt(f.to) && ['Also', apCodeAlt(f.to)], { note: 'Click: its arrivals board' })}>
        <b class="code">${apCode(f.to)}</b><span>${cityOf(f.to)}</span></button>
    </div>
    <div class="trk-prog" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(pctDone * 100)}
      data-tip=${tip('Progress', x ? `${num(x.flown)} of ${num(distMi)} mi flown (estimated)` : stat.id === 'landed' ? 'Landed' : 'Not departed yet')}>
      <i style=${{ width: `${pctDone * 100}%` }}></i><span class="pl" style=${{ left: `${pctDone * 100}%` }}><${PlaneIcon} cls="nb2" width=${22} /></span>
    </div>
    ${f.wp && html`<${RouteFixes} f=${f} x=${x} landed=${stat.id === 'landed'} />`}
    <div class="trk-prog-t small">
      <span>${x ? html`<b>${durMin(e)}</b> ago · <span class="num">${num(x.flown)} mi</span>` : inst && stat.id === 'landed' ? html`flew <b>${durMin(f.dur)}</b>` : html`<span data-tip=${tip('Block time', 'Gate to gate: from pushing back at the origin to parking at the destination, taxiing included. The timetable is built on it.')}>block <b>${durMin(f.dur)}</b></span>`}</span>
      <span class="r">${x ? html`<b>${durMin(f.dur - e)}</b> to go · <span class="num">${num(x.left)} mi</span>` : html`<span class="num">${num(distMi)} mi</span>`}</span>
    </div>
    ${inst && html`<div class="trk-times">${timeBlock(f.from, inst.depAbs, 'Scheduled departure')}${timeBlock(f.to, inst.arrAbs, 'Scheduled arrival')}</div>`}
    ${x && html`<div class="trk-live-data" data-tip=${ESTIMATE}>
      <div><span class="k">Altitude</span><b class="num">${num(x.alt)} ft</b><small>${x.vs > 0 ? '↗ climbing' : x.vs < 0 ? '↘ descending' : `→ level · ${feet(f.prof.cruise)}`}</small></div>
      <div><span class="k">Ground speed</span><b class="num">${num(x.gs)} kt</b><small>${num(x.gs / NM_PER_MI)} mph</small></div>
      <div><span class="k">Heading</span><b class="num">${String(x.hdg).padStart(3, '0')}°</b><small>${compass(x.hdg)} · track to ${apCode(f.to)}</small></div>
      <p class="est muted xs">All three are estimated.</p>
    </div>`}
    <div class="trk-btns">
      ${air ? html`<button type="button" class=${cx('chip', follow && 'on')} aria-pressed=${String(follow)} data-tip=${follow ? 'Stop following: the map stays where it is' : 'Follow: keep the map centred on this aircraft (a drag stops it)'} onClick=${() => setFollow(!follow)}>${follow ? '◉ Following' : '◎ Follow'}</button>`
        : html`<button type="button" class="chip" data-tip="Move the clock to just after this flight’s next take-off and follow it" onClick=${jump}>▶ Watch it fly</button>`}
      <button type="button" class="chip" data-tip="Centre the map on this flight" onClick=${() => center(f)}>⌖ Show on map</button>
      ${myAirline() && (() => { const mine = flies(myAirline(), f.from, f.to); return html`<a class="chip" href=${pairHref(f.from, f.to)} data-tip=${tip(mine ? 'Your route' : `The ${apCode(f.from)}–${apCode(f.to)} market`, mine ? 'Your route on this pair: results, fares and history.' : 'The market on this pair: its size, the business share, who flies it and the seasons.')}>${mine ? 'Your route' : 'Market'}</a>`; })()}
      ${book && html`<a class="chip" href=${book.url} data-tip=${tip('Book this flight', `Bravo Travel: ${apCode(f.from)} → ${apCode(f.to)} on the first ${WD_LONG[weekdayOf(book.date)]} of ${MON[book.date.m]} ${book.date.y}, the same weekday as this departure.`, { note: 'Nothing is bought: it is a window on the game’s fares.' })}>Book this flight</a>`}
      ${plane && html`<button type="button" class="chip" data-tip=${tip('Open in Network', `${f.reg}’s timetable in the tail editor.`)} onClick=${() => go('network', 'tail', plane.id)}>Open in Network</button>`}
    </div>
    <dl class="trk-dl">
      <dt>Aircraft</dt><dd><span class="plane-cell"><${PlaneIcon} model=${f.ty.id} width=${42} tip=${true} /> ${f.ty.name}</span></dd>
      <dt>Tail number</dt><dd>${f.reg ? html`<span class="code">${f.reg}</span>` : html`<span class="muted" data-tip="Regional flights are flown by a partner carrier under this airline’s code; the tail is not published.">Regional partner</span>`}</dd>
      <dt>Seats</dt><dd class="num">${num(f.seats * f.sections)}${f.sections > 1 ? html` <span class="muted">(${f.sections} × ${num(f.seats)})</span>` : ''}</dd>
      <dt>Operates</dt><dd><span class="trk-days" data-tip=${daysMaskLabel(f.days)}>${WD.map((d, i) => html`<i key=${d} class=${cx(f.days & (1 << i) && 'on')}>${d[0]}</i>`)}</span> <span class="muted small">${daysMaskLabel(f.days)}</span></dd>
      <dt>Distance</dt><dd class="num">${num(distMi)} mi <span class="muted">· ${num(distMi * NM_PER_MI)} nm</span></dd>
      <dt data-tip=${tip('Cruise (estimated)', 'The cruising level the flight would file, estimated from the aircraft type and the distance: higher on longer flights, lower for turboprops.')}>Cruise (est.)</dt><dd>${feet(f.prof.cruise)}</dd>
    </dl>
    ${rot.length > 1 && html`<div class="trk-rot">
      <h4>${f.reg} today <span class="muted">· ${plural('flight', rot.length)}</span></h4>
      <ol class="plain">${rot.map((l) => html`<li key=${l.f.i} class=${cx(l.state, l.f === f && 'cur')}>
        <button type="button" onClick=${() => onSelect(l.f)} data-tip=${tip(`${flightLabel(l.f)} · ${apCode(l.f.from)} → ${apCode(l.f.to)}`, `${localAt(l.depAbs, l.f.from)} ${apCode(l.f.from)} local → ${localAt(l.arrAbs, l.f.to)} ${apCode(l.f.to)} local`, { note: 'Click: select this flight' })}>
          <span class="st">${l.state === 'past' ? 'Landed' : l.state === 'now' ? 'In the air' : l.state === 'next' ? 'Next' : 'Later'}</span>
          <span class="fl code">${flightLabel(l.f)}</span>
          <span class="rt"><span class="code">${apCode(l.f.from)}</span> <span class="num">${localAt(l.depAbs, l.f.from)}</span> → <span class="code">${apCode(l.f.to)}</span> <span class="num">${localAt(l.arrAbs, l.f.to)}</span></span>
        </button></li>`)}</ol>
    </div>`}
  </section>`;
}

// =====================================================================================================
// an airport's boards
// =====================================================================================================
function AirportBoard({ data, id, T, side, setSide, onClose, onSelect, center }) {
  const a = airport(id), tz = tzOf(id), [s0] = localDay(id, T);
  const dep = useMemo(() => boardOf(data, id, T, 'dep'), [data, id, s0]);
  const arr = useMemo(() => boardOf(data, id, T, 'arr'), [data, id, s0]);
  const rows = side === 'arr' ? arr : dep;
  const nowIx = rows.findIndex((r) => r.at >= T);
  const list = useRef(null), scrolled = useRef('');
  useEffect(() => { // open at the current time
    const key = `${id}|${side}|${s0}`; if (scrolled.current === key || !list.current) return;
    scrolled.current = key;
    const el = list.current.querySelector('.now-line') || list.current.querySelector('tr.r:last-child');
    if (el) list.current.scrollTop = Math.max(0, el.offsetTop - 80);
  });
  const st = data.aps.get(id);
  const airNow = rows.filter((r) => T >= r.depAbs && T < r.arrAbs).length;
  return html`<section class="trk-panel trk-board" aria-label=${`${apCode(id)} departures and arrivals`}>
    <header class="trk-ph">
      <span class="trk-apbadge code">${apCode(id)}</span>
      <div class="t"><h2>${a?.city || id}</h2><span class="sub ellipsis" data-tip=${a?.name}>${a?.name}${apCodeAlt(id) ? ` · ${apCodeAlt(id)}` : ''}</span></div>
      <button type="button" class="trk-x" aria-label="Close" data-tip="Close the board" onClick=${onClose}>×</button>
    </header>
    <div class="trk-board-meta small">
      <span data-tip=${tip('Local time', `${a?.city} · ${utcOffset(tz)}. The boards show this local day.`)}><b class="num">${T24(T + tz)}</b> local · ${localWd(T, id)}</span>
      ${st ? html`<span class="muted">${plural('departure', dep.length)} · ${plural('arrival', arr.length)} today</span>` : html`<span class="muted">No player airline flies here</span>`}
      <button type="button" class="linkbtn small" data-tip="Centre the map on this airport" onClick=${() => center(id)}>Show on map</button>
      ${myAirline() && html`<a class="linkbtn small" href=${href('network', id)} data-tip=${tip(`${apCode(id)} on the Network map`, 'Its card: your station there, gates, runways and the round-trip tools.')}>Network</a>
        <a class="linkbtn small" href=${href('markets', id)} data-tip=${tip(`Markets from ${apCode(id)}`, 'Every destination from here, and the airport’s gates, slots, runways and changes.')}>Markets</a>
        ${myAirline().stations?.[id] && html`<a class="linkbtn small" href=${href('schedule', id)} data-tip=${tip(`Your day at ${apCode(id)}`, 'Bank times, gates in use, runway use and every aircraft through here.')}>Schedule</a>`}`}
    </div>
    <div class="pilltabs sm trk-board-tabs" role="tablist" aria-label="Board">
      <button type="button" role="tab" aria-selected=${String(side !== 'arr')} data-tip=${`Flights leaving ${apCode(id)} on this local day`} onClick=${() => setSide('dep')}>Departures <span class="num muted">${dep.length}</span></button>
      <button type="button" role="tab" aria-selected=${String(side === 'arr')} data-tip=${`Flights landing at ${apCode(id)} on this local day`} onClick=${() => setSide('arr')}>Arrivals <span class="num muted">${arr.length}</span></button>
    </div>
    ${rows.length === 0 ? html`<div class="trk-board-empty muted">${side === 'arr' ? 'No arrivals' : 'No departures'} by player airlines on this local day.</div>` : html`
    <div class="trk-board-wrap" ref=${list}>
      <table class="trk-tbl">
        <thead><tr><th scope="col">${side === 'arr' ? 'Arr' : 'Dep'}</th><th scope="col">Flight</th><th scope="col">${side === 'arr' ? 'From' : 'To'}</th><th scope="col" class="hide-narrow">Aircraft</th><th scope="col">Status</th></tr></thead>
        <tbody>${rows.map((r, i) => {
          const f = r.f, s = statusOf(r, T, side), other = side === 'arr' ? f.from : f.to;
          const when = s.id === 'sched' ? inT(r.depAbs - T) : s.id === 'landed' ? ago(T - r.arrAbs) : side === 'arr' ? `lands ${inT(r.arrAbs - T)}` : `${ago(T - r.depAbs)}`;
          return html`${i === nowIx && html`<tr class="now-line" key="now"><td colspan="5"><span>Now · ${T24(T + tz)}</span></td></tr>`}
          <tr key=${f.i + '|' + r.depAbs} class=${cx('r', s.id)} tabindex="0" onClick=${() => onSelect(f)} onKeyDown=${(e) => { if (e.key === 'Enter') onSelect(f); }}
            data-tip=${tip(`${flightLabel(f)} · ${f.al.name}`, `${apCode(f.from)} ${localAt(r.depAbs, f.from)} → ${apCode(f.to)} ${localAt(r.arrAbs, f.to)} (local)`, ['Aircraft', `${f.ty.name}${f.reg ? ` · ${f.reg}` : ''}`], ['Status', `${s.text} · ${when}`], { note: 'Click: select it on the map' })}>
            <td class="num tm">${localAt(r.at, id)}</td>
            <td><span class="fl"><i class="sw" style=${{ background: f.al.color }} aria-hidden="true"></i><span class="code">${flightLabel(f)}</span></span></td>
            <td><span class="code">${apCode(other)}</span> <span class="city ellipsis">${cityOf(other)}</span></td>
            <td class="hide-narrow ty ellipsis">${f.ty.name.replace(/^(Boeing|McDonnell Douglas|Douglas|Lockheed|Airbus|Fokker|British Aerospace|Beechcraft|de Havilland Canada)\s+/, '')}</td>
            <td><span class=${cx('trk-st', s.id)}>${s.text}</span></td>
          </tr>`; })}
          ${nowIx < 0 && html`<tr class="now-line" key="now-end"><td colspan="5"><span>Now · ${T24(T + tz)}</span></td></tr>`}
        </tbody>
      </table>
    </div>`}
    ${st && html`<p class="muted xs trk-board-foot">${airNow > 0 ? `${plural('flight', airNow)} on this board ${airNow === 1 ? 'is' : 'are'} in the air now. ` : ''}Times are local and scheduled; the game has no delays on its timetables.</p>`}
  </section>`;
}

// =====================================================================================================
// the page
// =====================================================================================================
const ALL_SIZES = () => new Set([0, 1, 2]);
export default function Track({ store, args }) {
  const codes = useCodeMode();
  const ready = useCss();
  const feed = useFeed(store);
  const T = useClockTick();
  const g = store.game?.game;
  const [stress, setStress] = useState(0);
  const data = useMemo(() => (feed.raw && stress ? prepareFeed(syntheticFeed(feed.raw, stress)) : feed.data), [feed.data, feed.raw, stress]);
  useEffect(() => {
    window.__trkStress = (n) => { setStress(Math.max(0, Math.round(Number(n) || 0))); return n ? `About ${n} synthetic aircraft in the air (local test data; __trkStress(0) to go back).` : 'Back to the real feed.'; };
    return () => { delete window.__trkStress; };
  }, []);
  const [hidden, setHidden] = useState(() => new Set());
  const [sizes, setSizes] = useState(ALL_SIZES);
  const [globe, setGlobeRaw] = useState(() => local.get('track.globe') === true);
  const setGlobe = (v) => { setGlobeRaw(v); local.set('track.globe', v ? true : null); };
  const [follow, setFollow] = useState(false);
  const [side, setSide] = useState('dep');
  const [showFilters, setShowFilters] = useState(false);
  const [sheet, setSheet] = useState(true); // phones: the bottom sheet can be folded down
  const ctl = useRef(null), body = useRef(null), wrote = useRef(null), centred = useRef('');
  // the local clock: the viewer's choice, else this airline's busiest station in the feed, else the busiest airport
  const zones = useMemo(() => (data ? zoneChoices(data) : []), [data, codes]);
  const [zoneRaw, setZoneRaw] = useState(() => local.get('track.zone'));
  const zone = useMemo(() => {
    if (zoneRaw && airport(zoneRaw)) return zoneRaw;
    const me = store.me, st = me ? Object.entries(me.stations || {}).sort((a, b) => (b[1].deps || 0) - (a[1].deps || 0)).map(([id]) => id) : [];
    return st.find((id) => data?.aps.has(id)) || zones.slice().sort((a, b) => (data.aps.get(b)?.mov || 0) - (data.aps.get(a)?.mov || 0))[0] || null;
  }, [zoneRaw, zones, data]);
  const setZone = (id) => { setZoneRaw(id); local.set('track.zone', id); };
  const zoneList = useMemo(() => (zone && !zones.includes(zone) ? [zone, ...zones] : zones), [zones, zone]);

  // the selection lives in the address: #/<game>/track/flight/GW19 or /airport/STL
  const argKey = (args || []).join('/');
  const sel = useMemo(() => parseTrackArgs(args, data, clock.T()), [argKey, data]);
  const selF = sel.flight || null, selAp = sel.airport || null;
  const navSel = (s) => { const url = trackHref(s, data); wrote.current = url; navTo(url, true); };
  const pickFlight = (f) => { setFollow(false); navSel(f ? { flight: f } : null); };
  const pickAirport = (id) => { setFollow(false); setSide('dep'); navSel(id ? { airport: id } : null); };
  const centerFlight = (f) => {
    const e = elapsedAt(f, clock.T());
    if (e >= 0) { const x = stateAt(f, e); ctl.current?.centerOn(x.lon, x.lat, globe ? 0 : 1.6); }
    else ctl.current?.fitBox([[f.A.lon, f.A.lat], [f.B.lon, f.B.lat]]);
  };
  const centerAirport = (id) => { const a = airport(id); if (a) ctl.current?.centerOn(a.lon, a.lat, globe ? 0 : 2.4); };
  // a link opened from outside (address bar, another page, back / forward) brings its selection into view once
  useEffect(() => {
    if (!data || !ready) return;
    const h = location.hash;
    if (wrote.current === h || centred.current === h) return;
    centred.current = h;
    const t = setTimeout(() => { if (selF) centerFlight(selF); else if (selAp) centerAirport(selAp); }, 120);
    return () => clearTimeout(t);
  }, [argKey, !!data, ready]);
  useEffect(() => { setSheet(true); }, [selF, selAp]);

  const stats = useMemo(() => (data ? statsAt(data, T, hidden, sizes) : null), [data, T, hidden, sizes]);
  const wd = Math.floor(T / DAY) % 7;
  const profile = useMemo(() => (data ? dayProfile(data, wd, hidden, sizes) : null), [data, wd, hidden, sizes]);
  // the page fills the window below the app's header
  useLayoutEffect(() => {
    const fit = () => { const el = body.current; if (!el) return; const top = el.getBoundingClientRect().top + window.scrollY; const phone = window.innerWidth < 720;
      el.style.setProperty('--trk-h', `${Math.round(phone ? Math.max(520, window.innerHeight * 0.8) : Math.max(480, window.innerHeight - top - 14))}px`); };
    fit(); window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [ready, !!data]);
  // Esc closes the panel
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape' && (selF || selAp) && !document.querySelector('.overlay') && !e.target.closest?.('input, select, textarea')) navSel(null); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [selF, selAp, data]);

  const aircraftTip = (f) => {
    const e = elapsedAt(f, clock.T()), x = e >= 0 ? stateAt(f, e) : null;
    return tip(`${flightLabel(f)} · ${f.al.name}`, `${apCode(f.from)} → ${apCode(f.to)} · ${cityOf(f.from)} to ${cityOf(f.to)}`, ['Aircraft', `${f.ty.name}${f.reg ? ` · ${f.reg}` : ''}`],
      x && ['Altitude · speed (est.)', `${num(x.alt)} ft · ${num(x.gs)} kt`], x && ['To go', `${durMin(f.dur - e)} · ${num(x.left)} mi`], { note: 'Click: details and track' });
  };
  const airportTip = (id) => {
    const a = airport(id), s = data?.aps.get(id);
    return tip(`${apCode(id)} · ${a?.city || id}`, a?.name, s && ['Flights a day', `${num(s.deps / 7)} out · ${num(s.arrs / 7)} in`], { note: 'Click: departures and arrivals' });
  };
  const onSearch = (r) => {
    if (r.kind === 'flight' || r.kind === 'tail') { pickFlight(r.f); setTimeout(() => centerFlight(r.f), 30); }
    else if (r.kind === 'airline') { setHidden(new Set(data.airlines.filter((a) => a.id !== r.al.id).map((a) => a.id))); }
    else if (r.kind === 'airport') { pickAirport(r.ap); setTimeout(() => centerAirport(r.ap), 30); }
  };
  const toggleAirline = (id) => { const s = new Set(hidden); if (s.has(id)) s.delete(id); else s.add(id); setHidden(s); };

  if (!g) return null;
  if (!ready) return html`<div class="boot"><${Spinner} /> Bravo Radar</div>`;
  const dateText = `${MON[monthOf(g.t)]} ${yearOf(g.t)}`;
  const empty = data && !data.flights.length;
  const panel = data && selF ? html`<${FlightPanel} store=${store} data=${data} f=${selF} T=${T} follow=${follow} setFollow=${setFollow} onClose=${() => navSel(null)} onSelect=${(f) => pickFlight(f)}
      onAirport=${(id) => { pickAirport(id); setSide(id === selF.to ? 'arr' : 'dep'); }} center=${centerFlight} />`
    : data && selAp ? html`<${AirportBoard} data=${data} id=${selAp} T=${T} side=${side} setSide=${setSide} onClose=${() => navSel(null)} onSelect=${(f) => pickFlight(f)} center=${centerAirport} />` : null;
  const nFilters = hidden.size + (3 - sizes.size);
  return html`<div class=${cx('trk', panel && 'has-side', panel && !sheet && 'sheet-down')}>
    <${TopBar} data=${data} stats=${stats} hidden=${hidden} onToggleAirline=${toggleAirline} dateText=${dateText} />
    ${feed.error && html`<div class="banner bad mb-2" role="alert"><span class="ico">!</span><div>${feed.error} <button type="button" class="linkbtn" onClick=${feed.retry}>Try again</button></div></div>`}
    ${sel.bad && data && html`<div class="banner warn mb-2" role="status"><span class="ico">?</span><div>${sel.bad} <a href=${href('track')}>Clear</a></div></div>`}
    <div class="trk-body" ref=${body}>
      <${TrackMap} data=${data} hidden=${hidden} sizes=${sizes} sel=${selF} selAp=${selAp} follow=${follow && !!selF} globe=${globe} codes=${codes} ctl=${ctl}
        onPick=${pickFlight} onAirport=${pickAirport} onEmpty=${() => { if (selF || selAp) navSel(null); }} onFollowBreak=${() => setFollow(false)} aircraftTip=${aircraftTip} airportTip=${airportTip}>
        <div class="trk-tools">
          <${Search} data=${data} T=${T} onPick=${onSearch} perAl=${stats?.perAl} />
          <button type="button" class=${cx('trk-fbtn', (showFilters || nFilters > 0) && 'on')} aria-expanded=${String(showFilters)} onClick=${() => setShowFilters(!showFilters)}
            data-tip=${tip('Filters', 'Choose which airlines and which aircraft sizes are drawn.', nFilters > 0 && ['Active', String(nFilters)])}>Filters${nFilters > 0 ? html` <span class="badge solid">${nFilters}</span>` : ''}</button>
          ${showFilters && data && stats && html`<${Filters} data=${data} stats=${stats} hidden=${hidden} setHidden=${setHidden} sizes=${sizes} setSizes=${setSizes} onClose=${() => setShowFilters(false)} />`}
        </div>
        <div class="trk-zoom">
          <button type="button" aria-label="Zoom in" data-tip="Zoom in (also: scroll, pinch, double-click, +)" data-tip-pos="left" onClick=${() => ctl.current?.zoom(1.5)}>+</button>
          <button type="button" aria-label="Zoom out" data-tip="Zoom out (also: scroll, pinch, −)" data-tip-pos="left" onClick=${() => ctl.current?.zoom(1 / 1.5)}>−</button>
          <button type="button" aria-label="Reset the view" data-tip=${globe ? 'Back to North America' : 'Back to the whole of North America'} data-tip-pos="left" onClick=${() => { setFollow(false); ctl.current?.home(); }}>⌂</button>
          <button type="button" class="wide" aria-pressed=${String(globe)} aria-label=${globe ? 'Flat map' : 'Globe'} data-tip=${globe ? 'Flat map of North America' : 'Globe: drag to turn it. Best for flights across the oceans.'} data-tip-pos="left" onClick=${() => { setFollow(false); setGlobe(!globe); }}>${globe ? 'Flat' : 'Globe'}</button>
        </div>
        ${!data && !feed.error && html`<div class="trk-map-msg"><${Spinner} /> Tuning in to the flight feed…</div>`}
        ${empty && html`<div class="trk-empty"><${EmptyState} glyph="✈" title="Nothing in the air yet" text="No player airline has scheduled a flight this month. Aircraft appear here as soon as timetables are set — every airline in the game, live on one map."
          action=${store.me ? html`<${Btn} kind="accent" onClick=${() => go('network')}>Schedule your fleet<//>` : null} /></div>`}
        ${data && stats && !empty && stats.air === 0 && html`<div class="trk-quiet" role="status">No aircraft in the air at ${T24(T - Math.floor(T / DAY) * DAY)} UTC on ${WD_LONG[wd]}. Try another time or a faster clock.</div>`}
        <${ClockBar} T=${T} data=${data} zone=${zone} setZone=${setZone} zones=${zoneList} profile=${profile} />
      <//>
      ${panel && html`<div class="trk-side">
        <button type="button" class="trk-grip only-sm" aria-label=${sheet ? 'Fold the panel down' : 'Open the panel'} aria-expanded=${String(sheet)} data-tip=${sheet ? 'Fold the panel down to see the map' : 'Open the panel'} onClick=${() => setSheet(!sheet)}><i></i></button>
        ${panel}
      </div>`}
    </div>
    <p class="trk-foot muted xs">Bravo Radar shows every player airline’s timetable on a typical day of ${dateText}${data?.rev === -1 ? ' — synthetic test data' : ''}. Positions, altitudes and speeds are estimated from the schedule; times are scheduled, without delays. The clock is simulated: change it freely, nothing in the game moves.</p>
  </div>`;
}
