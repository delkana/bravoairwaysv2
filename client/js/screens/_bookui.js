// Book a flight — display pieces: the fare month (date picker and fare calendar), the date strip, price insight,
// the seat map and route map graphics, Explore and recent searches.
import { html, useState, useEffect, useMemo, useRef } from '/vendor/preact.mjs';
import { airport, airports, aircraft, apCode, apCodeAlt, airlineCode, href, usd, num, durMin, useCodeMode, plural, dayMonth } from '../lib.js';
import { cx, Btn, Popover, AirportPicker, Select, Toggle, useSize, tip } from '../ui.js';
import {
  DAYS_IN, MON, MONTHS, WD, WD_LONG, iso, parseIso, addDays, cmpDate, sameDay, weekdayOf, dateLabel, dateLong, monthIdx, inWindow, clampDate, daysOutOf, monthsOutOf,
  useQuery, useQueries, useDebounced, peekQuery, calParams, flightParams, exploreParams, lowestOf, prepare, monthStats, leadCurve, weekdayPattern, waitSamples,
  weeklyFrom, busiestOrigins, metroAirports, bookHref, CABINS, CABIN_NAME,
} from './_book.js';

/** the friendly wording for a failed search */
export const errorText = (e) => (e?.status === 429 ? 'You are searching faster than the reservations desk can answer. Give it a few seconds and try again.' : e?.message || 'The search failed.');

// =====================================================================================================
// the fare month: one month of days with the lowest fare on each (date picker popover and fare calendar panel)
// =====================================================================================================
const AISLE = '·';
/**
 * props: scope, ctx (search { from, to, pax, metro, on } for prices, or null for a plain calendar), value (chosen day), win (booking window),
 * min (earliest day that may be picked), range { from, to } (highlighted), onPick(day), autoFocus, big, note
 */
export function FareMonth({ scope, ctx, value, win, min, range, onPick, autoFocus, big, note }) {
  const lo = min && cmpDate(min, win.min) > 0 ? min : win.min;
  const bounds = { min: lo, max: win.max };
  const start = value && cmpDate(value, lo) >= 0 && cmpDate(value, win.max) <= 0 ? value : clampDate(value || lo, bounds);
  const [view, setView] = useState({ y: start.y, m: start.m });
  const [cursor, setCursor] = useState(start);
  const root = useRef(null), wantFocus = useRef(false);
  const vsig = value ? iso(value) : '';
  useEffect(() => { if (value && inWindow(value, win)) { setView({ y: value.y, m: value.m }); setCursor(clampDate(value, bounds)); } }, [vsig]);
  useEffect(() => { if (!autoFocus) return undefined; const id = setTimeout(() => root.current?.querySelector('.bk-day[tabindex="0"]')?.focus(), 60); return () => clearTimeout(id); }, []);
  useEffect(() => { if (!wantFocus.current) return; const el = root.current?.querySelector(`[data-d="${iso(cursor)}"]`); if (el) { el.focus(); wantFocus.current = false; } });

  const dv = useDebounced(view, 260);
  const q = useQuery(scope, 'farecal', ctx ? calParams(ctx, dv.y, dv.m) : null);
  const settled = dv.y === view.y && dv.m === view.m;
  const cal = ctx ? peekQuery(scope, 'farecal', calParams(ctx, view.y, view.m)) || (settled ? q.data : null) : null;
  const byDay = new Map((cal?.days || []).map((d) => [d.day, d]));
  const ok = (x) => cmpDate(x, lo) >= 0 && cmpDate(x, win.max) <= 0;
  const prices = [...byDay.values()].filter((d) => d.price != null && ok({ y: view.y, m: view.m, d: d.day })).map((d) => d.price);
  const pLo = prices.length ? Math.min(...prices) : null, pHi = prices.length ? Math.max(...prices) : null;
  const level = (p) => (pHi - pLo < 1 ? 0 : Math.min(4, Math.floor(((p - pLo) / (pHi - pLo)) * 5)));
  const canPrev = monthIdx(view) > monthIdx(lo), canNext = monthIdx(view) < monthIdx(win.max);
  const toMonth = (i, d) => { const v = { y: Math.floor(i / 12), m: i % 12 }; const c = clampDate({ ...v, d: Math.min(d, DAYS_IN[v.m]) }, bounds); setView({ y: c.y, m: c.m }); setCursor(c); };
  const key = (e) => {
    const k = e.key;
    if (k === 'PageUp' || k === 'PageDown') { e.preventDefault(); wantFocus.current = true; toMonth(monthIdx(cursor) + (k === 'PageUp' ? -1 : 1), cursor.d); return; }
    const n = k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : k === 'ArrowUp' ? -7 : k === 'ArrowDown' ? 7 : k === 'Home' ? -weekdayOf(cursor) : k === 'End' ? 6 - weekdayOf(cursor) : null;
    if (n == null) return;
    e.preventDefault();
    const c = clampDate(addDays(cursor, n), bounds);
    wantFocus.current = true; setCursor(c); setView({ y: c.y, m: c.m });
  };
  const first = weekdayOf({ y: view.y, m: view.m, d: 1 });
  const cells = [...Array(first).fill(null), ...Array.from({ length: DAYS_IN[view.m] }, (_, i) => ({ y: view.y, m: view.m, d: i + 1 }))];
  while (cells.length % 7) cells.push(null);
  const rows = []; for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  const busy = !!ctx && !cal && (q.loading || !settled);
  return html`<div class=${cx('bk-month', big && 'big', ctx && 'priced')} ref=${root}>
    <div class="bk-month-head">
      <button type="button" class="bk-icon-btn" aria-label="Previous month" disabled=${!canPrev} onClick=${() => toMonth(monthIdx(view) - 1, cursor.d)}>‹</button>
      <div class="bk-month-title" aria-live="polite">${MONTHS[view.m]} ${view.y}</div>
      <button type="button" class="bk-icon-btn" aria-label="Next month" disabled=${!canNext} onClick=${() => toMonth(monthIdx(view) + 1, cursor.d)}>›</button>
    </div>
    <div class="bk-month-grid" role="grid" aria-label=${`${MONTHS[view.m]} ${view.y}`} aria-busy=${busy ? 'true' : undefined} onKeyDown=${key}>
      <div class="bk-month-row hd" role="row">${WD.map((w, i) => html`<span role="columnheader" aria-label=${WD_LONG[i]} key=${w}>${w}</span>`)}</div>
      ${rows.map((row, ri) => html`<div class="bk-month-row" role="row" key=${ri}>${row.map((x, ci) => {
        if (!x) return html`<span class="bk-day blank" role="gridcell" key=${'b' + ci}></span>`;
        const p = byDay.get(x.d)?.price ?? null, dis = !ok(x), sel = sameDay(x, value);
        const inR = range?.from && range?.to && cmpDate(x, range.from) > 0 && cmpDate(x, range.to) < 0;
        const end = range && (sameDay(x, range.from) || sameDay(x, range.to));
        return html`<button type="button" role="gridcell" key=${x.d} data-d=${iso(x)} disabled=${dis}
          class=${cx('bk-day', sel && 'sel', inR && 'in', end && !sel && 'end', dis && 'dis', p != null && !dis && `lv${level(p)}`, p != null && p === pLo && !dis && 'low', sameDay(x, win.min) && 'today')}
          tabindex=${sameDay(x, cursor) ? 0 : -1} aria-selected=${String(sel)}
          aria-label=${`${dateLong(x)}${p != null && !dis ? `, from ${usd(p)}${p === pLo ? ', cheapest day of the month' : ''}` : ''}${dis ? ', not bookable' : ''}`}
          onClick=${() => onPick?.(x)} onFocus=${() => { if (!sameDay(x, cursor)) setCursor(x); }}>
          <span class="d">${x.d}</span>${ctx && html`<span class="p">${dis ? '' : p != null ? usd(p) : busy ? AISLE : '–'}</span>`}
        </button>`;
      })}</div>`)}
    </div>
    ${ctx && html`<div class="bk-month-foot">
      ${q.error && settled ? html`<span class="neg">${errorText(q.error)}</span>`
        : q.waiting ? html`<span>Fares are catching up…</span>`
        : html`<span class="bk-scale" aria-hidden="true"><i class="lv0"></i><i class="lv1"></i><i class="lv2"></i><i class="lv3"></i><i class="lv4"></i></span><span>low to high${pLo != null ? ` · ${usd(pLo)}–${usd(pHi)}` : ''}</span>`}
      <span class="muted">${note || `Lowest one-way fare per person, ${ctx.cabin && ctx.cabin !== 'any' ? CABIN_NAME[ctx.cabin] : 'any cabin'}${ctx.rtRet || ctx.rtOut ? ', for this stay' : ''}`}</span>
    </div>`}
    ${!ctx && note && html`<div class="bk-month-foot"><span class="muted">${note}</span></div>`}
  </div>`;
}

/** DateField: a labelled button that opens the fare month in a popover. props: label, value, onChange(day), win, min, range, scope, ctx, placeholder, onClear */
export function DateField({ label, value, onChange, win, min, range, scope, ctx, placeholder = 'Add date', onClear, note }) {
  const btn = useRef(null);
  const [open, setOpen] = useState(false);
  const close = () => { setOpen(false); btn.current?.focus(); };
  return html`<div class="field bk-datefield">
    <span class="label"><span>${label}</span>${onClear && value && html`<button type="button" class="linkbtn xs" onClick=${onClear}>Remove</button>`}</span>
    <button type="button" ref=${btn} class=${cx('bk-datebtn', !value && 'unset')} aria-haspopup="dialog" aria-expanded=${String(open)}
      aria-label=${`${label}: ${value ? dateLong(value) : 'not set'}. Opens a calendar.`} onClick=${() => setOpen(!open)}>
      <span class="ico" aria-hidden="true">▦</span><span class="t">${value ? dateLabel(value) : placeholder}</span>
    </button>
    <${Popover} anchor=${btn} open=${open} onClose=${() => setOpen(false)} class="popover bk-dp-pop">
      <div role="dialog" aria-label=${`Choose the ${label.toLowerCase()} date`} onKeyDown=${(e) => { if (e.key === 'Escape') close(); }}>
        <${FareMonth} scope=${scope} ctx=${ctx} value=${value} win=${win} min=${min} range=${range} autoFocus=${true}
          note=${note || `Bookable until ${dateLabel(win.max)}${ctx ? ' · lowest fare per person' : ''}`}
          onPick=${(x) => { onChange?.(x); close(); }} />
      </div>
    <//>
  </div>`;
}

// =====================================================================================================
// date strip: three days either side of the chosen date, each with its lowest fare
// =====================================================================================================
export function DateStrip({ scope, ctx, date, win, onPick }) {
  const days = [-3, -2, -1, 0, 1, 2, 3].map((n) => addDays(date, n));
  const months = [];
  for (const x of days) if (inWindow(x, win) && !months.some((m) => m.y === x.y && m.m === x.m)) months.push({ y: x.y, m: x.m });
  const q1 = useQuery(scope, 'farecal', months[0] ? calParams(ctx, months[0].y, months[0].m) : null);
  const q2 = useQuery(scope, 'farecal', months[1] ? calParams(ctx, months[1].y, months[1].m) : null);
  const info = (x) => { const i = months.findIndex((m) => m.y === x.y && m.m === x.m); const q = i === 0 ? q1 : i === 1 ? q2 : null; const day = q?.data?.days?.find((d) => d.day === x.d); return { p: day?.price ?? null, flights: day?.flights ?? null, loading: !!q?.loading, error: q?.error }; };
  const rows = days.map((x) => ({ x, ok: inWindow(x, win), ...info(x) }));
  const lows = rows.filter((r) => r.ok && r.p != null).map((r) => r.p), low = lows.length ? Math.min(...lows) : null;
  const shift = (n) => { const x = addDays(date, n); return inWindow(x, win) ? x : null; };
  // the calendar only knows "nothing the party can buy": with a cabin or several travellers that need not mean no flights
  const noneOf = (r) => (r.flights > 0 ? (ctx.cabin && ctx.cabin !== 'any' ? 'None in cabin' : 'Sold out') : r.flights === 0 ? 'No flights' : (ctx.cabin && ctx.cabin !== 'any') || ctx.pax > 1 ? 'None on sale' : 'No flights');
  return html`<div class="bk-strip" role="group" aria-label="Fares on nearby dates">
    <button type="button" class="bk-icon-btn" aria-label="One week earlier" disabled=${!shift(-7)} onClick=${() => onPick(shift(-7))}>‹</button>
    <div class="bk-strip-days">
      ${rows.map((r) => html`<button type="button" key=${iso(r.x)} class=${cx('bk-strip-day', sameDay(r.x, date) && 'sel', r.p != null && r.p === low && 'low')} disabled=${!r.ok} aria-pressed=${String(sameDay(r.x, date))}
        aria-label=${`${dateLong(r.x)}${r.p != null ? `, from ${usd(r.p)}` : r.ok ? '' : ', not bookable'}`} onClick=${() => onPick(r.x)}>
        <span class="w">${WD[weekdayOf(r.x)]}</span><span class="d">${dayMonth(r.x.d, MON[r.x.m])}</span>
        <span class="p">${!r.ok ? '—' : r.p != null ? usd(r.p) : r.loading ? html`<i class="bk-shim" style="width:34px"></i>` : r.error ? '?' : noneOf(r)}</span>
      </button>`)}
    </div>
    <button type="button" class="bk-icon-btn" aria-label="One week later" disabled=${!shift(7)} onClick=${() => onPick(shift(7))}>›</button>
  </div>`;
}

// =====================================================================================================
// price insight
// =====================================================================================================
const bestOf = (r, cabin) => lowestOf(prepare(r?.itineraries), cabin, false); // the lowest fare the party can actually buy
function Bars({ rows, format = usd, unit }) {
  const vals = rows.map((r) => r.value).filter((v) => v != null), hi = vals.length ? Math.max(...vals) : 1, lo = vals.length ? Math.min(...vals) : 0;
  const base = Math.max(0, lo - (hi - lo) * 0.6 - hi * 0.04); // not from zero: the differences are the point, and every bar carries its value
  return html`<ul class="plain bk-bars">${rows.map((r) => html`<li key=${r.key ?? r.label} class=${cx(r.kind, r.now && 'now')}>
    <span class="l">${r.label}${r.sub && html`<small>${r.sub}</small>`}</span>
    <span class="t"><i style=${{ width: r.value == null ? '0%' : `${Math.max(4, ((r.value - base) / Math.max(1, hi - base)) * 100)}%` }}></i></span>
    <span class="v">${r.value == null ? (r.loading ? '…' : '—') : format(r.value)}${unit || ''}${r.delta ? html`<small class=${r.delta > 0 ? 'up' : 'down'}>${r.delta > 0 ? '+' : '−'}${usd(Math.abs(r.delta))}</small>` : ''}</span>
  </li>`)}</ul>`;
}
/**
 * PriceInsight: what the fetched fares say about this trip. props: scope, ctx (search), date, win, cabin, onPick(day)
 * Uses the calendars of the travel month, the current month and the next one (cached; at most three requests),
 * plus a few searches of this exact trip as if it were booked later in the month.
 */
export function PriceInsight({ scope, ctx, date, win, cabin, onPick }) {
  const mo = monthsOutOf(date, win);
  const cur = { y: win.y0, m: win.m0 }, nx = { y: win.m0 === 11 ? win.y0 + 1 : win.y0, m: (win.m0 + 1) % 12 };
  const qT = useQuery(scope, 'farecal', calParams(ctx, date.y, date.m));
  const qC = useQuery(scope, 'farecal', calParams(ctx, cur.y, cur.m));
  const qN = useQuery(scope, 'farecal', calParams(ctx, nx.y, nx.m));
  const samples = useMemo(() => waitSamples(date, win), [iso(date), win.today, win.t]);
  const waits = useQueries(scope, 'flights', samples.map((d) => flightParams({ ...ctx, on: d }, date)));
  const ms = monthStats(qT.data, date.d);
  const lead = qC.data && qN.data ? leadCurve([{ cal: qC.data, monthsOut: 0 }, { cal: qN.data, monthsOut: 1 }], win.today) : null;
  const wdSrc = mo >= 1 ? qT.data : qN.data, wdMonth = mo >= 1 ? date : nx;
  const wk = wdSrc ? weekdayPattern(wdSrc) : null;
  const loading = qT.loading || qC.loading || qN.loading;
  const err = qT.error || qC.error || qN.error;
  const nFares = [qT.data, mo === 0 ? null : qC.data, mo === 1 ? null : qN.data].reduce((s, c) => s + (c?.days || []).filter((d) => d.price != null).length, 0);
  const month = MONTHS[date.m];
  // book now or wait
  const waitRows = samples.map((d, i) => { const r = waits[i], v = r?.data ? bestOf(r.data, cabin) : null; return { key: d, day: d, value: v, loading: r?.loading, out: daysOutOf(date, { ...win, today: d }) }; });
  const w0 = waitRows[0]?.value, wLast = [...waitRows].reverse().find((r) => r.value != null && r.day !== win.today);
  let waitTip = null;
  if (w0 != null && wLast) {
    const d = wLast.value - w0, when = `${wLast.day} ${MON[win.m0]}`;
    waitTip = d > Math.max(2, w0 * 0.03) ? `Waiting costs money: booked on ${when}, this trip is ${usd(d)} dearer (+${Math.round((d / w0) * 100)}%).`
      : d < -Math.max(2, w0 * 0.03) ? `Booked on ${when}, this trip would be ${usd(-d)} cheaper — the fare has not started to climb yet.`
      : `No rush this month: the lowest fare for this date stays at about ${usd(w0)} through ${when}.`;
  }
  const verdict = ms?.verdict;
  const head = !ms || ms.mine == null ? null
    : verdict === 'low' ? [`${usd(ms.mine)} is low for ${month}`, 'ok', 'Low'] : verdict === 'high' ? [`${usd(ms.mine)} is high for ${month}`, 'bad', 'High']
    : verdict === 'flat' ? [`Fares are level all through ${month}`, 'info', 'Level'] : [`${usd(ms.mine)} is typical for ${month}`, 'info', 'Typical'];
  const pos = (v) => (ms && ms.hi > ms.lo ? `${Math.min(100, Math.max(0, ((v - ms.lo) / (ms.hi - ms.lo)) * 100))}%` : '50%');
  const cheapDays = ms ? ms.cheapest.map((d) => ({ y: date.y, m: date.m, d })).filter((x) => inWindow(x, win) && !sameDay(x, date)).slice(0, 3) : [];
  return html`<section class="bk-panel bk-insight" aria-label="Price insight">
    <header><h3>Price insight</h3>${head && html`<span class=${cx('badge', head[1])}>${head[2]}</span>`}</header>
    ${err && !ms ? html`<p class="muted">${errorText(err)}</p>` : !ms && loading ? html`<div class="bk-shim-block"></div>` : !ms ? html`<p class="muted">Not enough fares on sale in ${month} to compare.</p>` : html`
      <p class="bk-insight-head">${head ? head[0] : `${month} fares`}</p>
      <div class="bk-gauge" role="img" aria-label=${`Lowest fares in ${month} run from ${usd(ms.lo)} to ${usd(ms.hi)}; the middle half lie between ${usd(ms.q1)} and ${usd(ms.q3)}.`}>
        <div class="track"><i class="mid" style=${{ left: pos(ms.q1), right: `calc(100% - ${pos(ms.q3)})` }}></i>${ms.mine != null && html`<b style=${{ left: pos(ms.mine) }}></b>`}</div>
        <div class="ends"><span>${usd(ms.lo)}</span><span class="muted">typical ${usd(ms.q1)}–${usd(ms.q3)}</span><span>${usd(ms.hi)}</span></div>
      </div>
      ${cheapDays.length > 0 && ms.mine != null && ms.mine > ms.lo && html`<p class="bk-insight-line">Cheapest in ${month}: ${cheapDays.map((x, i) => html`${i > 0 ? ', ' : ''}<button type="button" class="linkbtn" key=${x.d} onClick=${() => onPick?.(x)}>${dateLabel(x, { year: false })}</button>`)} at ${usd(ms.lo)} — ${usd(ms.mine - ms.lo)} less.</p>`}
    `}
    <div class="bk-insight-sec">
      <h4>Book now or wait?</h4>
      <${Bars} rows=${waitRows.map((r, i) => ({ key: r.day, label: i === 0 ? `Today, ${r.day} ${MON[win.m0]}` : `On ${r.day} ${MON[win.m0]}`, sub: `${r.out} ${r.out === 1 ? 'day' : 'days'} ahead`, value: r.value, loading: r.loading, now: i === 0, delta: i > 0 && r.value != null && w0 != null && Math.abs(r.value - w0) >= 1 ? r.value - w0 : 0 }))} />
      ${waitTip && html`<p class="bk-tip">${waitTip}</p>`}
      <p class="muted xs">This trip on ${dateLabel(date, { year: false })}${cabin && cabin !== 'any' ? `, ${CABIN_NAME[cabin]}` : ''}, as priced if it were bought on later days of ${MON[win.m0]}.</p>
    </div>
    ${lead && lead.buckets.length >= 2 && html`<div class="bk-insight-sec">
      <h4>Fares by days before departure</h4>
      <${Bars} rows=${lead.buckets.map((b) => ({ key: b.label, label: b.label, sub: `${b.n} ${b.n === 1 ? 'date' : 'dates'}`, value: Math.round(b.avg), kind: daysOutOf(date, win) >= b.lo && daysOutOf(date, win) <= b.hi ? 'now' : '' }))} />
      ${lead.tip && html`<p class="bk-tip">${lead.tip.text}</p>`}
    </div>`}
    ${wk && wk.rows.length >= 5 && html`<div class="bk-insight-sec">
      <h4>Cheapest days to fly · ${MONTHS[wdMonth.m]}</h4>
      <div class="bk-wk" role="img" aria-label=${wk.tip || 'Average lowest fare by weekday'}>
        ${WD.map((w, i) => { const r = wk.rows.find((x) => x.wd === i); const h = r && wk.hi > 0 ? 28 + ((r.avg - wk.lo) / Math.max(1, wk.hi - wk.lo)) * 44 : 0; return html`<div key=${w} class=${cx('c', wk.cheap?.has(i) && 'cheap', weekdayOf(date) === i && 'mine')}>
          <span class="v">${r ? usd(Math.round(r.avg)) : '—'}</span><i style=${{ height: `${h}px` }}></i><span class="w">${w}</span></div>`; })}
      </div>
      ${wk.tip && html`<p class="bk-tip">${wk.tip}</p>`}
    </div>`}
    <p class="muted xs bk-insight-foot">${loading ? 'Reading fares…' : `Worked out from ${plural('daily lowest fare', nFares)} and ${plural('search', waits.filter((w) => w.data).length, 'searches')} of this route fetched just now${cabin && cabin !== 'any' ? `, all in ${CABIN_NAME[cabin]}` : ''}${ctx.rtRet || ctx.rtOut ? '; round-trip stay rules applied' : ''}.`}</p>
  </section>`;
}

// =====================================================================================================
// seat map: an indicative cabin drawing generated from the seat counts of a leg
// =====================================================================================================
const GROUPS = { 1: [1], 2: [1, 1], 3: [1, 2], 4: [2, 2], 5: [2, 3], 6: [3, 3], 7: [2, 3, 2], 8: [2, 4, 2], 9: [3, 3, 3], 10: [3, 4, 3] };
const CAB_ORDER = ['F', 'J', 'W', 'Y'];
function abreastOf(leg, cabin, total) {
  const t = aircraft(leg.model), wb = t?.cat === 'WB';
  const small = total <= 21 ? 2 : total <= 40 ? 3 : leg.regional || total <= 80 ? 4 : null;
  if (small) return cabin === 'Y' || cabin === 'W' ? small : Math.max(2, small - 1);
  if (wb) return cabin === 'F' ? 6 : cabin === 'J' ? 6 : cabin === 'W' ? 8 : leg.tight ? 10 : 9;
  return cabin === 'F' || cabin === 'J' ? 4 : 6;
}
export function SeatMap({ leg }) {
  const cabins = leg?.cabins || {};
  const total = CAB_ORDER.reduce((s, c) => s + (cabins[c] || 0), 0);
  if (leg?.generic || total < 2) return null;
  const S = 6, GAP = 5, AIS = 4, parts = [];
  let x = 26, maxH = 0;
  for (const c of CAB_ORDER) {
    const n = cabins[c] || 0; if (!n) continue;
    const ab = abreastOf(leg, c, total), groups = GROUPS[ab] || [ab], cols = Math.ceil(n / ab);
    const pitch = c === 'F' ? S + 3 : c === 'J' ? S + 2.2 : c === 'W' ? S + 1 : S;
    const h = ab * S + (groups.length - 1) * AIS;
    parts.push({ c, n, ab, groups, cols, pitch, x, h });
    x += cols * pitch + GAP; maxH = Math.max(maxH, h);
  }
  const W = x + 14, H = maxH + 14;
  return html`<div class="bk-seatmap">
    <svg viewBox=${`0 0 ${W} ${H}`} style=${{ width: '100%', maxWidth: `${Math.round(W * 1.5)}px` }} role="img" aria-label=${`Indicative seat map: ${CAB_ORDER.filter((c) => cabins[c]).map((c) => `${cabins[c]} ${CABIN_NAME[c]}`).join(', ')}`}>
      <path class="hull" d=${`M26 2 H${W - 16} Q${W - 2} ${H / 2} ${W - 16} ${H - 2} H26 Q2 ${H / 2} 26 2 Z`} />
      ${parts.map((p) => { const out = []; let left = p.n; const y0 = (H - p.h) / 2;
        for (let col = 0; col < p.cols; col++) { let y = y0; for (const g of p.groups) { for (let k = 0; k < g; k++) { if (left > 0) { out.push(html`<rect key=${`${p.c}${col}-${y}`} class=${'s ' + p.c} x=${p.x + col * p.pitch} y=${y} width=${S - 1.6} height=${S - 1.6} rx="1" />`); left--; } y += S; } y += AIS; } }
        return out; })}
    </svg>
    <div class="bk-seat-legend">${parts.map((p) => html`<span key=${p.c}><i class=${'s ' + p.c}></i>${CABIN_NAME[p.c]} <b>${p.n}</b></span>`)}<span class="muted">${num(leg.seats || total)} seats</span>${leg.tight && html`<span class="badge warn">Tight pitch</span>`}</div>
  </div>`;
}

// =====================================================================================================
// route map: a plain equirectangular sketch (airports as dots, routes as arcs); no map data needed
// =====================================================================================================
/** props: segs [{ a, b, color, w?, dash? (drawn dashed: a connection), key? }], focus (airport id the longitudes are unwrapped around), hot (airport id to highlight), height, labels */
export function RouteMap({ segs = [], focus, hot, height = 260, labels = true, onHover }) {
  const ref = useRef(null), w = useSize(ref) || 0;
  useCodeMode();
  const sig = segs.map((s) => `${s.a}${s.b}${s.color}${s.dash ? '~' : ''}`).join('|');
  const geo = useMemo(() => {
    const F = airport(focus) || airport(segs[0]?.a);
    if (!F) return null;
    const un = (lon) => { let d = lon - F.lon; while (d > 180) d -= 360; while (d < -180) d += 360; return F.lon + d; };
    const ids = new Set(); for (const s of segs) { ids.add(s.a); ids.add(s.b); }
    const pts = [...ids].map((id) => airport(id)).filter(Boolean).map((a) => ({ id: a.id, lon: un(a.lon), lat: a.lat }));
    if (!pts.length) return null;
    let x0 = Math.min(...pts.map((p) => p.lon)), x1 = Math.max(...pts.map((p) => p.lon)), y0 = Math.min(...pts.map((p) => p.lat)), y1 = Math.max(...pts.map((p) => p.lat));
    if (x1 - x0 < 8) { const c = (x0 + x1) / 2; x0 = c - 4; x1 = c + 4; }
    if (y1 - y0 < 5) { const c = (y0 + y1) / 2; y0 = c - 2.5; y1 = c + 2.5; }
    const px = (x1 - x0) * 0.07, py = (y1 - y0) * 0.1;
    return { F, un, pts, x0: x0 - px, x1: x1 + px, y0: Math.max(-85, y0 - py), y1: Math.min(85, y1 + py) };
  }, [sig, focus]);
  if (!geo) return html`<div ref=${ref} class="bk-map" style=${{ height: height + 'px' }}></div>`;
  const W = Math.max(200, w), H = height, pad = 18;
  const k0 = Math.cos((((geo.y0 + geo.y1) / 2) * Math.PI) / 180);
  const s = Math.min((W - 2 * pad) / ((geo.x1 - geo.x0) * k0), (H - 2 * pad) / (geo.y1 - geo.y0));
  const ox = (W - (geo.x1 - geo.x0) * k0 * s) / 2, oy = (H - (geo.y1 - geo.y0) * s) / 2;
  const X = (lon) => ox + (lon - geo.x0) * k0 * s, Y = (lat) => oy + (geo.y1 - lat) * s;
  const P = new Map(geo.pts.map((p) => [p.id, { x: X(p.lon), y: Y(p.lat) }]));
  // every airport in view as a faint dot: the continents show up by themselves
  const dots = [];
  if (w) for (const a of airports()) { const x = X(geo.un(a.lon)), y = Y(a.lat); if (x > 2 && x < W - 2 && y > 2 && y < H - 2 && !P.has(a.id)) dots.push(html`<circle key=${a.id} cx=${x.toFixed(1)} cy=${y.toFixed(1)} r=${a.od >= 8 ? 1.5 : 1} class="bg" />`); }
  const span = (W / (k0 * s)), stepDeg = span > 200 ? 30 : span > 90 ? 20 : span > 40 ? 10 : span > 16 ? 5 : 2;
  const grid = [];
  const lonA = geo.x0 - ox / (k0 * s), lonB = lonA + span, latB = geo.y1 + oy / s, latA = latB - H / s;
  for (let g = Math.ceil(lonA / stepDeg) * stepDeg; g <= lonB; g += stepDeg) grid.push(html`<line key=${'v' + g} x1=${X(g)} x2=${X(g)} y1="0" y2=${H} />`);
  for (let g = Math.ceil(latA / stepDeg) * stepDeg; g <= latB; g += stepDeg) grid.push(html`<line key=${'h' + g} x1="0" x2=${W} y1=${Y(g)} y2=${Y(g)} />`);
  const maxW = Math.max(1, ...segs.map((x) => x.w || 0));
  const arcs = segs.map((sg, i) => {
    const a = P.get(sg.a), b = P.get(sg.b); if (!a || !b) return null;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, bend = Math.min(60, len * 0.16) * (dx >= 0 ? 1 : -1);
    const cxp = (a.x + b.x) / 2 + (dy / len) * bend, cyp = (a.y + b.y) / 2 - (dx / len) * bend;
    const isHot = hot && (sg.a === hot || sg.b === hot);
    return html`<path key=${sg.key || i} d=${`M${a.x.toFixed(1)} ${a.y.toFixed(1)} Q${cxp.toFixed(1)} ${cyp.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`} class=${cx('arc', sg.dash && 'dash', isHot && 'hot', hot && !isHot && 'dim')}
      style=${{ stroke: sg.color, strokeWidth: (1.1 + 1.6 * Math.sqrt((sg.w || 0) / maxW)).toFixed(2) }} />`;
  });
  // labels: the focus airport first, then the busiest routes; one that would sit on top of another is left out (hover still shows it)
  const weight = new Map(); for (const sg of segs) for (const id of [sg.a, sg.b]) weight.set(id, (weight.get(id) || 0) + (sg.w || 1));
  const labelled = new Set(), boxes = [];
  if (labels) for (const p of geo.pts.slice().sort((a, b) => (b.id === geo.F.id) - (a.id === geo.F.id) || (weight.get(b.id) || 0) - (weight.get(a.id) || 0))) {
    const q = P.get(p.id), tw = apCode(p.id).length * 7 + 8, right = q.x < W - 46;
    const box = { x0: right ? q.x - 5 : q.x - tw - 5, x1: right ? q.x + tw + 5 : q.x + 5, y0: q.y - 8, y1: q.y + 8 };
    if (boxes.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)) continue;
    boxes.push(box); labelled.add(p.id);
  }
  const showLabels = (id) => labelled.has(id);
  return html`<div ref=${ref} class="bk-map" style=${{ height: H + 'px' }}>
    ${w > 0 && html`<svg width=${W} height=${H} viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${`Route map: ${geo.pts.length} airports, ${segs.length} routes`}>
      <g class="grid">${grid}</g><g>${dots}</g><g>${arcs}</g>
      ${geo.pts.map((p) => { const q = P.get(p.id), isF = p.id === geo.F.id, isHot = p.id === hot, right = q.x < W - 46;
        return html`<g key=${p.id} class=${cx('pt', isF && 'focus', isHot && 'hot')} onMouseEnter=${onHover && (() => onHover(p.id))} onMouseLeave=${onHover && (() => onHover(null))}>
          <circle cx=${q.x.toFixed(1)} cy=${q.y.toFixed(1)} r=${isF ? 4.5 : isHot ? 4 : 3} />
          ${(showLabels(p.id) || isF || isHot) && html`<text x=${(q.x + (right ? 6 : -6)).toFixed(1)} y=${(q.y + 3.5).toFixed(1)} text-anchor=${right ? 'start' : 'end'}>${apCode(p.id)}</text>`}
        </g>`; })}
    </svg>`}
  </div>`;
}

// =====================================================================================================
// airline mark (a coloured tile with the code) — used on cards, in Explore and the review page
// =====================================================================================================
export function AirlineMark({ airline, small }) {
  const other = !airline?.id || airline?.other;
  return html`<span class=${cx('bk-mark', small && 'sm', other && 'other')} style=${other ? null : { background: airline.color }} aria-hidden="true">${other ? '✈' : airlineCode(airline)}</span>`;
}

// =====================================================================================================
// Explore: where can I fly from here, and for how much? (GET explore: the lowest fare to every destination on one date)
// =====================================================================================================
const UNDER = [50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 5000];
const EX_SORTS = [['price', 'Price', false], ['distance', 'Distance', false], ['flights', 'Flights', true]]; // id, label, starts descending
/** props: store, scope, win (booking window), origin (airport id or null), onOrigin(id), compact (home page: the cheapest few and a link to the full page) */
export function Explore({ store, scope, win, origin, onOrigin, compact }) {
  const airlines = store.game?.airlines || [];
  useCodeMode();
  const [hot, setHot] = useState(null);
  const [date, setDate] = useState(null);     // null = the server's default: a month from the booking day
  const [cabin, setCabin] = useState('any');
  const [sort, setSort] = useState({ by: 'price', desc: false });
  const [under, setUnder] = useState(null);   // "under $N"
  const [nonstop, setNonstop] = useState(false);
  const [only, setOnly] = useState(null);     // one airline's network
  useEffect(() => { setUnder(null); setOnly(null); setHot(null); }, [origin, cabin]);
  const picks = useMemo(() => busiestOrigins(airlines, 10), [airlines]);
  const weekly = useMemo(() => weeklyFrom(airlines, origin), [airlines, origin]);
  const when0 = date && inWindow(date, win) ? date : null;
  const q = useQuery(scope, 'explore', origin ? exploreParams({ from: origin, on: win.today, date: when0, cabin }) : null);
  const data = q.data, A = airport(origin);
  const when = data?.date ? { y: data.date.year, m: data.date.month - 1, d: data.date.day } : when0;
  const byId = new Map(airlines.map((a) => [a.id, a]));
  const dests = data?.destinations || [];
  const priceOfD = (d) => (nonstop ? d.nonstopPrice ?? d.price : d.price);
  const base = dests.filter((d) => (!nonstop || d.nonstop) && (!only || (d.airlines || []).includes(only)));
  const steps = UNDER.filter((n) => { const c = base.filter((d) => priceOfD(d) < n).length; return c > 0 && c < base.length; });
  const chips = steps.length <= 4 ? steps : [0, 1, 2, 3].map((i) => steps[Math.round((i * (steps.length - 1)) / 3)]);
  const val = { price: priceOfD, distance: (d) => d.distance, flights: (d) => d.flights }[sort.by];
  const rows = base.filter((d) => under == null || priceOfD(d) < under).sort((x, y) => (sort.desc ? val(y) - val(x) : val(x) - val(y)) || priceOfD(x) - priceOfD(y));
  const list = compact ? rows.slice(0, 8) : rows;
  const present = [...new Set(dests.flatMap((d) => d.airlines || []))].map((id) => byId.get(id)).filter(Boolean);
  const wkOf = (id) => weekly.get(airport(id)?.metro ?? id) || 0;
  const segs = rows.map((d) => ({ a: origin, b: d.to, color: byId.get(d.cheapestAirline)?.color || 'var(--muted)', w: wkOf(d.to) || d.flights, dash: !d.nonstop, key: d.to }));
  const metro = origin ? metroAirports(origin) : [];
  const linkTo = (d) => (when ? bookHref({ from: origin, to: d.to, date: when, ret: null, pax: 1, cabin, metro: true, on: win.today }) : href('book'));
  const pickSort = (id, desc0) => setSort((s) => (s.by === id ? { by: id, desc: !s.desc } : { by: id, desc: desc0 }));
  const nNon = dests.filter((d) => d.nonstop).length;
  const cabinWord = cabin !== 'any' ? CABIN_NAME[cabin] : '';
  return html`<section class=${cx('bk-explore', compact && 'compact')} aria-label="Explore destinations">
    <div class="bk-explore-head">
      <h2>Where can I fly from</h2>
      <div class="pick"><${AirportPicker} value=${origin} onChange=${(id) => onOrigin(id)} placeholder="City or airport" aria-label="Origin airport" /></div>
      <h2 aria-hidden="true">?</h2>
    </div>
    ${picks.length > 0 && html`<div class="bk-chips" role="group" aria-label="Busiest airports">
      <span class="muted small">Busiest:</span>
      ${picks.map((p) => html`<button type="button" key=${p.id} class=${cx('chip', p.id === origin && 'on')} aria-pressed=${String(p.id === origin)} title=${`${airport(p.id)?.city || p.id}: ${plural('nonstop destination', p.n)}`} onClick=${() => onOrigin(p.id)}><span class="code">${apCode(p.id)}</span><span class="muted">${p.n}</span></button>`)}
    </div>`}
    ${!picks.length ? html`<div class="bk-empty"><div class="g" aria-hidden="true">✈</div><b>No airline has published a route yet</b><p>Once airlines open routes they appear here. The rest of the industry still flies: try a search.</p></div>`
      : !origin ? html`<div class="bk-empty"><div class="g" aria-hidden="true">✈</div><b>Pick an airport</b><p>Choose a city above, or one of the busiest airports, to see where the airlines in this game fly from there and the lowest fare to each place.</p></div>`
      : q.error ? html`<div class="bk-empty" role="alert"><div class="g" aria-hidden="true">!</div><b>${errorText(q.error)}</b><div class="row"><${Btn} kind="accent" onClick=${q.retry}>Try again<//></div></div>`
      : !data ? html`<ul class="plain bk-dests" aria-busy="true" aria-label="Reading fares">${q.waiting && html`<li class="muted small">The reservations desk is busy. Fares will arrive in a few seconds.</li>`}${[0, 1, 2, 3, 4, 5].map((i) => html`<li key=${i}><span class="bk-dest skel"><i class="bk-shim" style="width:34px"></i><i class="bk-shim" style=${`width:${120 + ((i * 37) % 90)}px`}></i><i></i><i></i><i class="bk-shim" style="width:52px;height:18px"></i></span></li>`)}</ul>`
      : !dests.length ? html`<div class="bk-empty"><div class="g" aria-hidden="true">∅</div><b>No player airline flies from ${A?.city || origin}${cabinWord ? ` with a ${cabinWord} cabin` : ''} yet</b>
          <p>Only the rest of the industry serves ${metro.length > 1 ? `${A?.city} (${metro.map(apCode).join(', ')})` : apCode(origin)} for now.${store.me ? ' That could be an opening for your airline.' : ''}${cabinWord ? html` <button type="button" class="linkbtn" onClick=${() => setCabin('any')}>Show every cabin</button>` : ''}</p></div>`
      : html`
      <p class="bk-explore-sum"><b>${plural('destination', dests.length)}</b> from ${A?.city}${metro.length > 1 ? html` <span class="muted">(all airports: ${metro.map(apCode).join(', ')})</span>` : html` <span class="code">${apCode(origin)}</span>`} · ${nNon} nonstop ·
        lowest one-way fare per person${cabinWord ? ` in ${cabinWord}` : ''} on <b>${dateLabel(when)}</b>, booked ${data.date?.daysOut ?? '—'} days ahead</p>
      <div class="bk-explore-tools">
        ${!compact && html`<${DateField} label="Travel date" value=${when} win=${win} onChange=${setDate} />`}
        ${!compact && html`<div class="field"><span class="label"><span>Cabin</span></span><${Select} aria-label="Cabin" value=${cabin} options=${CABINS.map(([value, label]) => ({ value, label }))} onChange=${(v) => setCabin(v || 'any')} /></div>`}
        <div class="bk-under" role="group" aria-label="Highest fare">
          <button type="button" class=${cx('chip', under == null && 'on')} aria-pressed=${String(under == null)} onClick=${() => setUnder(null)}>Any price</button>
          ${chips.map((n) => html`<button type="button" key=${n} class=${cx('chip', under === n && 'on')} aria-pressed=${String(under === n)} onClick=${() => setUnder(under === n ? null : n)}>Under ${usd(n)}<span class="muted">${base.filter((d) => priceOfD(d) < n).length}</span></button>`)}
        </div>
        <${Toggle} label="Nonstop only" checked=${nonstop} onChange=${(v) => { setNonstop(v); setUnder(null); }} disabled=${!nNon} tip=${nNon ? 'Shows only the destinations you can reach without changing planes.' : tip(null, { warn: 'No airline in the game flies a nonstop from here to any of these destinations.' })} />
        ${!compact && html`<div class="pilltabs sm bk-exsort" role="group" aria-label="Sort destinations">
          ${EX_SORTS.map(([id, label, desc0]) => html`<button type="button" key=${id} aria-pressed=${String(sort.by === id)} aria-label=${`Sort by ${label.toLowerCase()}${sort.by === id ? (sort.desc ? ', highest first' : ', lowest first') : ''}`} data-tip=${sort.by === id ? 'Click again to reverse the order' : undefined} onClick=${() => pickSort(id, desc0)}>${label}${sort.by === id ? (sort.desc ? ' ↓' : ' ↑') : ''}</button>`)}
        </div>`}
      </div>
      <div class="bk-explore-body">
        <div class="bk-map-wrap"><${RouteMap} segs=${segs} focus=${origin} hot=${hot} height=${compact ? 280 : 400} onHover=${setHot} />
          <div class="bk-map-key" role="group" aria-label="Show one airline's destinations">
            ${present.map((al) => html`<button type="button" key=${al.id} class=${cx('bk-key', only === al.id && 'on')} aria-pressed=${String(only === al.id)} data-tip=${only === al.id ? 'Click to show every airline again' : `Click to show only where ${al.name} flies`} onClick=${() => { setOnly(only === al.id ? null : al.id); setUnder(null); }}><i style=${{ background: al.color }}></i>${al.name}</button>`)}
            <span class="muted">solid = nonstop · dashed = with a stop · weight = flights a week</span></div></div>
        <div class="bk-explore-list">
          ${!rows.length ? html`<div class="bk-empty"><b>Nothing matches</b><p>No destination${under != null ? ` under ${usd(under)}` : ''}${nonstop ? ' with a nonstop flight' : ''}${only ? ` on ${byId.get(only)?.name}` : ''}.</p>
              <div class="row"><${Btn} onClick=${() => { setUnder(null); setNonstop(false); setOnly(null); }}>Show all ${dests.length}<//></div></div>`
            : html`<ul class="plain bk-dests">${list.map((d) => { const B = airport(d.to), p = priceOfD(d), wk = wkOf(d.to), cheap = byId.get(d.cheapestAirline);
              const stop = nonstop || d.stops === 0 ? null : `1 stop${d.via ? ` via ${apCode(d.via)}` : ''}`;
              const vs = nonstop || d.otherPrice == null ? null : `other airlines ${usd(d.otherPrice)}`;
              return html`<li key=${d.to}>
                <a class=${cx('bk-dest', hot === d.to && 'hot')} href=${linkTo(d)} onMouseEnter=${() => setHot(d.to)} onMouseLeave=${() => setHot(null)} onFocus=${() => setHot(d.to)} onBlur=${() => setHot(null)}
                  aria-label=${`${A?.city} to ${d.city}: from ${usd(p)}, ${stop || 'nonstop'}, ${plural('flight', d.flights)} that day. Search this date.`}>
                  <span class="code">${apCode(d.to)}</span>
                  <span class="city"><span class="nm ellipsis">${d.city}${B?.sub ? html`<span class="muted">, ${B.sub}</span>` : d.ctry && d.ctry !== 'US' ? html`<span class="muted">, ${d.ctry}</span>` : ''}</span>
                    <small class="ellipsis">${stop ? html`${stop}${d.nonstop && d.nonstopPrice != null ? ` · nonstop ${usd(d.nonstopPrice)}` : ''}` : html`<span class="non">Nonstop</span>`} · ${durMin(d.duration)} · ${num(d.distance)} mi</small></span>
                  <span class="who" title=${`${(d.airlines || []).map((id) => byId.get(id)?.name).filter(Boolean).join(', ')}${cheap ? ` · cheapest: ${cheap.name}` : ''}`}>${(d.airlines || []).slice(0, 4).map((id) => html`<i key=${id} style=${{ background: byId.get(id)?.color || 'var(--muted)' }}></i>`)}</span>
                  <span class="fq">${plural('flight', d.flights)}<small>${wk ? `${num(wk)}× weekly nonstop` : 'that day'}</small></span>
                  <span class="pr"><small>from</small> <b class="num">${usd(p)}</b>${vs && html`<small class="vs">${vs}</small>`}</span>
                  <span class="go" aria-hidden="true">→</span>
                </a></li>`; })}</ul>`}
          ${compact && rows.length > list.length && html`<a class="bk-morebtn" href=${href('book', 'explore', origin)}>All ${rows.length} destinations from ${A?.city} →</a>`}
        </div>
      </div>
      <p class="muted xs">Each fare is the lowest on sale for one traveller on that date, taxes included; a row opens the search for it. “Others” is the rest of the industry, which no player runs.${q.stale ? ' Refreshing…' : ''}</p>`}
  </section>`;
}

// =====================================================================================================
// recent searches (home page)
// =====================================================================================================
export function RecentSearches({ list, win, onOpen, onClear }) {
  useCodeMode();
  if (!list?.length) return null;
  return html`<section class="bk-section" aria-label="Recent searches">
    <div class="bk-section-head"><h2>Recent searches</h2><button type="button" class="linkbtn small" onClick=${onClear}>Clear</button></div>
    <div class="bk-recents">
      ${list.map((r, i) => { const d = parseIso(r.date), ret = parseIso(r.ret), stale = !inWindow(d, win); return html`<button type="button" class="bk-recent" key=${i} onClick=${() => onOpen(r, stale)}>
        <span class="rt"><span class="code">${apCode(r.from)}</span><span aria-hidden="true">${ret ? '⇄' : '→'}</span><span class="code">${apCode(r.to)}</span></span>
        <span class="ct ellipsis">${airport(r.from)?.city} to ${airport(r.to)?.city}</span>
        <span class="dt muted">${stale ? 'date has passed — search again' : `${dateLabel(d, { year: false })}${ret ? ` – ${dateLabel(ret, { year: false })}` : ''}`} · ${r.pax || 1} ${(r.pax || 1) === 1 ? 'traveller' : 'travellers'}</span>
        ${r.best != null && !stale && html`<span class="pr">from ${usd(r.best)}</span>`}
      </button>`; })}
    </div>
  </section>`;
}
/** the airport's full name line: "Lambert–St. Louis Intl · St. Louis, MO" */
export const airportLine = (id) => { const a = airport(id); return a ? `${a.name} · ${a.city}${a.sub ? `, ${a.sub}` : ''}${apCodeAlt(id) ? ` · ${apCodeAlt(id)}` : ''}` : id; };
