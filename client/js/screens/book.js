// Book a flight — "Bravo Travel": a traveller's view of what the airlines in this game fly and charge.
// A flavour tool: nothing is bought and no personal data is asked for. Everything shown comes from GET flights / GET farecal / GET explore
// and the public route maps in the state. Deep links: #/<game>/book/<from>/<to>/<yyyy-mm-dd>[/<return>]?pax=&cabin=&metro=&on=&sel=&rsel=&step=&sort=&f=&rsort=&rf=
import { html, useState, useEffect, useMemo, useRef } from '/vendor/preact.mjs';
import { go, href, toast, airport, apCode, airlineCode, getCodeMode, useCodeMode, getStore, usd, num, durMin, distanceMi, plural, local, dayMonth } from '../lib.js';
import { cx, Btn, AirportPicker, Select, Toggle, tip } from '../ui.js';
import {
  MONTHS, MON, iso, parseIso, addDays, cmpDate, weekdayOf, dateLabel, dateLong, bookingWindow, inWindow, clampDate, daysOutOf, metroAirports, sameMetro,
  CABINS, CABIN_NAME, CABIN_SHORT, parseBookUrl, bookHref, navTo, useQuery, scopeOf, flightParams, prepare, faresFor, priceOf, sellable, lowestOf, fareShort,
  BANDS, bandLabel, emptyFilters, filterCount, applyFilters, facets, SORTS, sortItins, airlineMatrix, encodeFilters, decodeFilters, breakdown,
  recentSearches, rememberSearch, clearRecent, busiestOrigins, getClock, setClock, clockText,
} from './_book.js';
import { FareMonth, DateField, DateStrip, PriceInsight, SeatMap, RouteMap, AirlineMark, Explore, RecentSearches, errorText, airportLine } from './_bookui.js';

// ----- stylesheet (client/css/book.css), injected once; the screen waits for it so nothing flashes unstyled -----
let cssReady = false;
const cssWait = new Promise((res) => {
  if (typeof document === 'undefined') { cssReady = true; res(); return; }
  const done = () => { cssReady = true; res(); };
  if (document.querySelector('link[data-book]')) { done(); return; }
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = new URL('../../css/book.css', import.meta.url).href; l.dataset.book = '1';
  l.onload = done; l.onerror = done;
  document.head.appendChild(l);
  setTimeout(done, 2500);
});
function useCss() { const [ok, setOk] = useState(cssReady); useEffect(() => { let live = true; if (!ok) cssWait.then(() => { if (live) setOk(true); }); return () => { live = false; }; }, []); return ok; }

// ----- small helpers -----
const T = clockText; // a time of day in the chosen clock
const flightNo = (l) => (l.generic ? '' : (getCodeMode() === 'icao' && l.flightIcao) || l.flight);
const cityOf = (id) => airport(id)?.city || id;
const travellers = (n) => `${n} ${n === 1 ? 'traveller' : 'travellers'}`;
const dayMark = (n) => (n ? html`<sup class="bk-day-mark" title=${n > 0 ? `Arrives ${n === 1 ? 'the next day' : `${n} days later`}` : 'Arrives the day before (across the date line)'}>${n > 0 ? '+' : '−'}${Math.abs(n)}</sup>` : null);
const OTHER_TIP = 'Carriers not run by any player: the rest of the industry, which the game models as one competitor. Times are a typical spread, not a real timetable, and aircraft vary.';
const strengthWord = (r) => (r >= 0.9 ? 'at full strength' : r >= 0.6 ? 'strong' : r >= 0.3 ? 'fading' : r > 0.08 ? 'marginal' : 'all but gone');
const stopText = (it) => {
  if (!it.stops) return 'Nonstop';
  const lay = it.layovers?.[0];
  return lay ? `1 stop in ${apCode(lay.at)} (${durMin(lay.minutes)})` : `${it.stops} stop · connection varies`;
};
/** the name of an alliance (static data), or the id when the list is not loaded */
const allyName = (id) => (getStore().staticData?.alliances || []).find((x) => x.id === id)?.name || id;
const partnerCodes = (al) => (al?.partners || []).map((p) => airlineCode(p) || p.code).filter(Boolean);
/** a price as the page shows it: per traveller, or for the whole party when that view is chosen */
const priceText = (total, pax, all) => usd(all ? total * pax : total);
const seatsLine = (f, pax) => {
  if (f.seatsLeft == null) return null;
  const n = Math.max(0, f.seatsLeft);
  if (fareShort(f, pax)) return n ? `Only ${n} left at this price` : 'None left at this price';
  return `${n} ${n === 1 ? 'seat' : 'seats'} left at this price`;
};
/** why the cheapest fare is not on offer, as one sentence */
const withheldText = (w, pax) => `${String(w.text || `${w.name} is not on offer`).replace(/\.\s*$/, '')}${w.saving > 0 ? ` — a stay over Saturday would save about ${usd(w.saving)}${pax > 1 ? ' per traveller' : ''}` : ''}.`;
/** the booking day chosen on the home page (per game month, this browser) */
const loadOn = (gameId, t) => { const v = local.get('book.on'); return v && v.g === gameId && v.t === t && v.d >= 1 && v.d <= 28 ? v.d : 1; };
const saveOn = (gameId, t, d) => local.set('book.on', d > 1 ? { g: gameId, t, d } : null);
const defaultDate = (win, plus = 14) => clampDate(addDays(win.min, plus), win);
function copyLink(url, what = 'Link') {
  const p = navigator.clipboard?.writeText(url);
  if (p) p.then(() => toast(`${what} copied. Anyone in this game can open it.`, 'ok'), () => toast(url, 'info', { sticky: true }));
  else toast(url, 'info', { sticky: true });
}

// =====================================================================================================
// brand bar
// =====================================================================================================
function BrandBar({ year, month0, view, on, onDay, clock, onClock }) {
  return html`<header class="bk-top">
    <a class="bk-brand" href=${href('book')} aria-label="Bravo Travel: start a new search">
      <span class="bk-brand-mark" aria-hidden="true">✈</span>
      <span class="bk-brand-text"><b>Bravo Travel</b><small>flights across the ${year} skies</small></span>
    </a>
    <nav class="bk-nav" aria-label="Bravo Travel sections">
      <a href=${href('book')} class=${cx(view !== 'explore' && 'on')} aria-current=${view !== 'explore' ? 'page' : undefined}>Flights</a>
      <a href=${href('book', 'explore')} class=${cx(view === 'explore' && 'on')} aria-current=${view === 'explore' ? 'page' : undefined}>Explore</a>
    </nav>
    <span class="spacer"></span>
    <div class="pilltabs sm bk-clock" role="group" aria-label="Clock">
      <button type="button" aria-pressed=${String(clock !== 12)} title="24-hour clock (14:05)" onClick=${() => onClock(24)}>24h</button>
      <button type="button" aria-pressed=${String(clock === 12)} title="12-hour clock (2:05 pm)" onClick=${() => onClock(12)}>12h</button>
    </div>
    <label class="bk-on" data-tip="Fares depend on how many days before departure you buy. Move the booking day through the month to watch the prices change." data-tip-pos="left">
      <span>Booking on</span>
      <select class="select" value=${String(on)} onChange=${(e) => onDay(Number(e.target.value))}>
        ${Array.from({ length: 28 }, (_, i) => i + 1).map((d) => html`<option key=${d} value=${String(d)} selected=${d === on}>${dayMonth(d, MONTHS[month0], year)}</option>`)}
      </select>
    </label>
  </header>`;
}

// =====================================================================================================
// search form
// =====================================================================================================
function SearchForm({ scope, win, init, hero, onSubmit }) {
  const sig = JSON.stringify([init.from, init.to, iso(init.date), iso(init.ret), init.pax, init.cabin, init.metro, win.today, win.t]);
  const [d, setD] = useState(init);
  const [trip, setTrip] = useState(init.ret ? 'rt' : 'ow');
  const [tried, setTried] = useState(false);
  useEffect(() => { setD(init); setTrip(init.ret ? 'rt' : 'ow'); setTried(false); }, [sig]);
  const up = (p) => setD((x) => ({ ...x, ...p }));
  const rt = trip === 'rt';
  const same = d.from && d.to && sameMetro(d.from, d.to);
  const dateOk = d.date && inWindow(d.date, win), retOk = !rt || (d.ret && inWindow(d.ret, win) && (!d.date || cmpDate(d.ret, d.date) >= 0));
  const err = !d.from ? 'Choose where you are flying from.' : !d.to ? 'Choose where you are flying to.' : same ? 'Those airports serve the same city.'
    : !dateOk ? `Pick a departure date between ${dateLabel(win.min)} and ${dateLabel(win.max)}.` : !retOk ? 'Pick a return date on or after the departure date.' : null;
  // the calendars price the trip being built: its cabin, and (round trip) the stay the other date makes
  const ctx = d.from && d.to && !same ? { from: d.from, to: d.to, pax: d.pax, metro: d.metro, on: win.today, cabin: d.cabin } : null;
  const outCal = ctx && rt && d.ret && retOk ? { ...ctx, rtRet: d.ret } : ctx;
  const backCal = ctx ? { ...ctx, from: ctx.to, to: ctx.from, ...(d.date && dateOk ? { rtOut: d.date } : {}) } : null;
  const mf = d.from ? metroAirports(d.from) : [], mt = d.to ? metroAirports(d.to) : [];
  const multi = mf.length > 1 || mt.length > 1;
  const setTripType = (v) => { setTrip(v); if (v === 'rt' && !(d.ret && d.date && cmpDate(d.ret, d.date) >= 0)) up({ ret: clampDate(addDays(d.date && dateOk ? d.date : win.min, 7), win) }); };
  const submit = (e) => { e?.preventDefault?.(); setTried(true); if (err) return; onSubmit({ from: d.from, to: d.to, date: d.date, ret: rt ? d.ret : null, pax: d.pax, cabin: d.cabin, metro: d.metro }); };
  const hintOf = (id, list) => (!id ? undefined : d.metro && list.length > 1 ? `All ${cityOf(id)} airports` : airport(id)?.name);
  return html`<form class=${cx('bk-search', hero && 'hero')} onSubmit=${submit} aria-label="Search flights">
    <div class="bk-search-top">
      <div class="pilltabs sm" role="group" aria-label="Trip type">
        <button type="button" aria-pressed=${String(!rt)} onClick=${() => setTripType('ow')}>One-way</button>
        <button type="button" aria-pressed=${String(rt)} onClick=${() => setTripType('rt')}>Round trip</button>
      </div>
      <div class="bk-pax" role="group" aria-label="Travellers">
        <button type="button" class="bk-icon-btn" aria-label="One traveller fewer" disabled=${d.pax <= 1} onClick=${() => up({ pax: Math.max(1, d.pax - 1) })}>−</button>
        <span aria-live="polite"><b class="num">${d.pax}</b> ${d.pax === 1 ? 'traveller' : 'travellers'}</span>
        <button type="button" class="bk-icon-btn" aria-label="One traveller more" disabled=${d.pax >= 9} onClick=${() => up({ pax: Math.min(9, d.pax + 1) })}>+</button>
      </div>
      <div class="bk-cabin"><${Select} aria-label="Cabin" value=${d.cabin} options=${CABINS.map(([value, label]) => ({ value, label }))} onChange=${(v) => up({ cabin: v || 'any' })} /></div>
    </div>
    <div class="bk-search-main">
      <div class="bk-od">
        <${AirportPicker} label="From" value=${d.from} onChange=${(id) => up({ from: id })} placeholder="City or airport" hint=${hintOf(d.from, mf)} />
        <button type="button" class="bk-swap" aria-label="Swap origin and destination" title="Swap" onClick=${() => up({ from: d.to, to: d.from })}>⇄</button>
        <${AirportPicker} label="To" value=${d.to} onChange=${(id) => up({ to: id })} placeholder="City or airport" hint=${hintOf(d.to, mt)} />
      </div>
      <div class="bk-dates">
        <${DateField} label="Depart" value=${d.date} win=${win} scope=${scope} ctx=${outCal} range=${rt && d.ret ? { from: d.date, to: d.ret } : null}
          onChange=${(x) => up({ date: x, ...(rt && d.ret && cmpDate(d.ret, x) < 0 ? { ret: clampDate(addDays(x, 7), win) } : {}) })} />
        ${rt ? html`<${DateField} label="Return" value=${d.ret} win=${win} min=${d.date && dateOk ? d.date : null} scope=${scope} ctx=${backCal}
            range=${d.date && d.ret ? { from: d.date, to: d.ret } : null} onChange=${(x) => up({ ret: x })} onClear=${() => setTripType('ow')} />`
          : html`<div class="field bk-datefield"><span class="label"><span>Return</span></span><button type="button" class="bk-datebtn unset" onClick=${() => setTripType('rt')}><span class="ico" aria-hidden="true">+</span><span class="t">Add return</span></button></div>`}
      </div>
      <button type="submit" class="bk-go">Search flights</button>
    </div>
    <div class="bk-search-foot">
      <${Toggle} label="Search all airports in each city" checked=${d.metro} onChange=${(v) => up({ metro: v })} />
      <span class="muted small bk-metro-list">${!d.from && !d.to ? 'Type a city to see every airport in its area: New York = JFK, LGA, EWR and more' : multi
        ? [[d.from, mf], [d.to, mt]].filter(([id, l]) => id && l.length > 1).map(([id, l]) => `${cityOf(id)} = ${l.map(apCode).join(', ')}`).join('  ·  ') + (d.metro ? '' : '  (off: only the airports you picked)')
        : d.from && d.to ? 'Both cities have a single airport.' : ''}</span>
      ${err && tried && html`<span class="bk-form-err" role="alert">${err}</span>`}
    </div>
  </form>`;
}

// =====================================================================================================
// results: filters
// =====================================================================================================
function Check({ checked, onChange, label, count, price, onOnly, title }) {
  return html`<div class="bk-check" title=${title}>
    <label class="check"><input type="checkbox" checked=${!!checked} onChange=${(e) => onChange(e.target.checked)} /><span class="lb">${label}</span></label>
    ${onOnly && html`<button type="button" class="linkbtn xs only" onClick=${onOnly}>only</button>`}
    <span class="ct muted">${count != null ? num(count) : ''}</span><span class="pr num">${price != null ? usd(price) : ''}</span>
  </div>`;
}
function Filters({ fac, f, set, from, to, shown, total, onReset }) {
  const flip = (k, v) => { const s = new Set(f[k]); if (s.has(v)) s.delete(v); else s.add(v); set({ ...f, [k]: s }); };
  const only = (k, all, v) => set({ ...f, [k]: new Set(all.filter((x) => x !== v)) });
  const sec = (title, body, sub) => html`<fieldset class="bk-fsec"><legend>${title}${sub && html`<span class="muted">${sub}</span>`}</legend>${body}</fieldset>`;
  const bands = (k, m) => html`<div class="bk-bands">${BANDS.map((b) => { const n = m.get(b.id)?.n || 0; return html`<button type="button" key=${b.id} class=${cx('bk-band', f[k].has(b.id) && 'on')} aria-pressed=${String(f[k].has(b.id))} disabled=${!n} onClick=${() => flip(k, b.id)}>
    <span>${bandLabel(b)}</span><small>${n ? plural('flight', n) : 'none'}</small></button>`; })}</div>`;
  const nActive = filterCount(f);
  const alKeys = fac.airlines.map((a) => a.key), viaKeys = fac.via.map((a) => a.key), allyKeys = fac.ally.map((a) => a.key);
  return html`<aside class="bk-filters" aria-label="Filter results">
    <div class="bk-filters-head"><h3>Filters</h3><span class="muted small">${shown} of ${total}</span><span class="spacer"></span>${nActive > 0 && html`<button type="button" class="linkbtn small" onClick=${onReset}>Reset (${nActive})</button>`}</div>
    ${fac.stops.size > 0 && sec('Stops', [0, 1].filter((k) => fac.stops.has(k)).map((k) => html`<${Check} key=${k} label=${k ? '1 stop' : 'Nonstop'} checked=${!f.stops.has(k)} onChange=${() => flip('stops', k)} count=${fac.stops.get(k).n} price=${fac.stops.get(k).min}
      onOnly=${fac.stops.size > 1 ? () => set({ ...f, stops: new Set([k ? 0 : 1]) }) : null} />`))}
    ${sec('Airlines', fac.airlines.map((a) => html`<${Check} key=${a.key} checked=${!f.airlines.has(a.key)} onChange=${() => flip('airlines', a.key)} count=${a.n} price=${a.min} title=${a.airline?.other ? OTHER_TIP : undefined}
      onOnly=${fac.airlines.length > 1 ? () => only('airlines', alKeys, a.key) : null}
      label=${html`<span class="bk-al"><i style=${{ background: a.airline?.other ? 'var(--muted)' : a.airline?.color }}></i>${a.airline?.name}${a.airline?.other ? '' : html` <span class="code muted">${airlineCode(a.airline)}</span>`}</span>`} />`), 'lowest fare')}
    ${fac.hasAlly && sec('Alliances', fac.ally.map((a) => html`<${Check} key=${a.key} checked=${!f.ally.has(a.key)} onChange=${() => flip('ally', a.key)} count=${a.n} price=${a.min}
      onOnly=${fac.ally.length > 1 ? () => only('ally', allyKeys, a.key) : null} label=${a.key === 'none' ? 'No alliance' : allyName(a.key)} />`), 'lowest fare')}
    ${sec(`Departure from ${cityOf(from)}`, bands('dep', fac.dep), 'local time')}
    ${sec(`Arrival in ${cityOf(to)}`, bands('arr', fac.arr), 'local time')}
    ${fac.durHi > fac.durLo && sec('Journey time', html`<div class="bk-range">
      <input type="range" aria-label="Longest journey time" min=${fac.durLo} max=${fac.durHi} step="5" value=${f.maxDur ?? fac.durHi} style=${{ '--fill': `${(((f.maxDur ?? fac.durHi) - fac.durLo) / Math.max(1, fac.durHi - fac.durLo)) * 100}%` }}
        onInput=${(e) => { const v = Number(e.target.value); set({ ...f, maxDur: v >= fac.durHi ? null : v }); }} />
      <div class="ends"><span>${durMin(fac.durLo)}</span><b>${f.maxDur != null ? `up to ${durMin(f.maxDur)}` : 'any length'}</b><span>${durMin(fac.durHi)}</span></div></div>`)}
    ${fac.priceHi > fac.priceLo && sec('Price per traveller', html`<div class="bk-range">
      <input type="range" aria-label="Highest price" min=${fac.priceLo} max=${fac.priceHi} step="1" value=${f.maxPrice ?? fac.priceHi} style=${{ '--fill': `${(((f.maxPrice ?? fac.priceHi) - fac.priceLo) / Math.max(1, fac.priceHi - fac.priceLo)) * 100}%` }}
        onInput=${(e) => { const v = Number(e.target.value); set({ ...f, maxPrice: v >= fac.priceHi ? null : v }); }} />
      <div class="ends"><span>${usd(fac.priceLo)}</span><b>${f.maxPrice != null ? `up to ${usd(f.maxPrice)}` : 'any price'}</b><span>${usd(fac.priceHi)}</span></div></div>`)}
    ${['F', 'J', 'W'].some((c) => fac.cabins.has(c)) && sec('Cabins on board', ['F', 'J', 'W'].filter((c) => fac.cabins.has(c)).map((c) => html`<${Check} key=${c} label=${`${CABIN_NAME[c]} offered`} checked=${f.cabins.has(c)} onChange=${() => flip('cabins', c)} count=${fac.cabins.get(c).n} />`))}
    ${sec('Fare conditions', html`<div class="col tight">
      <${Toggle} label="Refundable fares only" checked=${f.refundable} onChange=${(v) => set({ ...f, refundable: v })} disabled=${!fac.refundable} tip=${fac.refundable ? 'Shows only the flights that sell a fare you can cancel for your money back.' : tip(null, { warn: 'None of these flights sells a refundable fare in this cabin.' })} />
      ${fac.props > 0 && html`<${Toggle} label="Jets only (no turboprops)" checked=${f.noProps} onChange=${(v) => set({ ...f, noProps: v })} />`}</div>`)}
    ${fac.via.length > 0 && sec('Connecting airport', fac.via.map((a) => html`<${Check} key=${a.key} checked=${!f.via.has(a.key)} onChange=${() => flip('via', a.key)} count=${a.n} price=${a.min}
      onOnly=${fac.via.length > 1 ? () => only('via', viaKeys, a.key) : null} label=${html`<span><span class="code">${apCode(a.key)}</span> ${cityOf(a.key)}</span>`} />`))}
    ${fac.orig.length > 1 && sec(`${cityOf(from)} airports`, fac.orig.map((a) => html`<${Check} key=${a.key} checked=${!f.orig.has(a.key)} onChange=${() => flip('orig', a.key)} count=${a.n} price=${a.min} label=${html`<span><span class="code">${apCode(a.key)}</span> ${airport(a.key)?.name}</span>`} />`), 'departing')}
    ${fac.dest.length > 1 && sec(`${cityOf(to)} airports`, fac.dest.map((a) => html`<${Check} key=${a.key} checked=${!f.dest.has(a.key)} onChange=${() => flip('dest', a.key)} count=${a.n} price=${a.min} label=${html`<span><span class="code">${apCode(a.key)}</span> ${airport(a.key)?.name}</span>`} />`), 'arriving')}
  </aside>`;
}

// =====================================================================================================
// results: airline-by-airline comparison (the whole day, every cabin, whatever the filters say)
// =====================================================================================================
const MX_HEAD = { Y: 'Economy', W: 'Premium', P: html`Business<span class="bk-wide"> /</span> First` };
function Compare({ mx, pax, all, meKey, onlyKey, onOnly, open, onOpen }) {
  const mine = meKey ? mx.rows.find((r) => r.key === meKey) : null;
  const cell = (r, g) => {
    const v = r.low[g], s = r.short[g];
    if (v == null) return html`<td class="num" key=${g}>${s != null ? html`<span class="muted" title=${`From ${usd(s)}, but fewer seats are left at that price than ${travellers(pax)} need`}>too few seats</span>` : html`<span class="muted">—</span>`}</td>`;
    const d = mine && mine !== r && mine.low[g] != null ? v - mine.low[g] : null;
    return html`<td class=${cx('num', mx.best[g] != null && v === mx.best[g] && 'best')} key=${g}>
      <b>${priceText(v, pax, all)}</b>${g === 'P' && r.top === 'F' ? html`<small>First</small>` : ''}
      ${d != null && html`<small class="d" title="Compared with your airline's lowest fare in this cabin">${d === 0 ? 'same as yours' : `${d > 0 ? '+' : '−'}${priceText(Math.abs(d), pax, all)} vs yours`}</small>`}
    </td>`;
  };
  return html`<section class=${cx('bk-compare', open && 'open')} aria-label="Compare airlines">
    <button type="button" class="bk-compare-head" aria-expanded=${String(!!open)} onClick=${() => onOpen(!open)}>
      <h3>Compare airlines</h3>
      <span class="muted small">${plural('airline', mx.rows.length)} · lowest fare by cabin${pax > 1 ? (all ? `, total for ${pax}` : ', per traveller') : ''}</span>
      <span class="chev" aria-hidden="true">${open ? '▴' : '▾'}</span>
    </button>
    ${open && html`<div class="bk-compare-body">
      <table class="bk-mx">
        <thead><tr><th scope="col">Airline</th><th scope="col">Flights<span class="bk-wide"> this day</span></th>${mx.cols.map((g) => html`<th scope="col" class="num" key=${g}>${MX_HEAD[g]}</th>`)}</tr></thead>
        <tbody>${mx.rows.map((r) => { const al = r.airline, other = !!al?.other, on = onlyKey === r.key;
          return html`<tr key=${r.key} class=${cx(on && 'on', r === mine && 'me')} onClick=${() => onOnly(r.key)}>
            <th scope="row"><button type="button" class="bk-mx-al" aria-pressed=${String(on)} title=${on ? 'Show every airline again' : `Show only ${al?.name}`}>
              <${AirlineMark} airline=${al} small=${true} /><span class="nm ellipsis">${al?.name}</span>
              ${r === mine && html`<span class="badge accent">You</span>`}${al?.alliance && html`<span class="badge bk-ally">${allyName(al.alliance)}</span>`}
            </button></th>
            <td><span class="fl">${[r.nonstop && `${r.nonstop} nonstop`, r.conn && `${r.conn} with a stop`].filter(Boolean).join(' · ')}</span><small>${other ? 'typical schedule' : `fastest ${durMin(r.fastest)}`}</small></td>
            ${mx.cols.map((g) => cell(r, g))}
          </tr>`; })}</tbody>
      </table>
      <p class="muted xs">Taxes included. The lowest price in each column is marked. Click an airline to show only its flights${mine ? '; small figures compare each rival with your own lowest fare' : ''}.</p>
    </div>`}
  </section>`;
}

// =====================================================================================================
// results: one itinerary
// =====================================================================================================
function FareCell({ f, pax, all, sel, onSelect }) {
  const short = fareShort(f, pax);
  const seats = seatsLine(f, pax);
  const meta = [];
  if (seats) meta.push([seats, f.seatsLeft <= 3 ? 'hot' : '']); // the engine only sends a number when seats are scarce; the warning colour is for the last three
  if (f.lieFlat) meta.push(['Lie-flat bed', 'ok']);
  if (f.advance) meta.push([f.advance, '']);
  meta.push([f.refundable ? 'Refundable' : 'Non-refundable', f.refundable ? 'ok' : '']);
  const tip = [`${f.name} · ${CABIN_NAME[f.cabin] || f.cabin}`, f.refundable ? 'Refundable' : 'Non-refundable', f.change && `Changes: ${f.change}`, f.bags && `Bags: ${f.bags}`, f.advance && `Purchase: ${f.advance}`, f.minStay && `Minimum stay: ${f.minStay}`,
    `Fare ${usd(f.base, 2)} + taxes and fees ${usd(f.taxes, 2)} per traveller`, pax > 1 && `${usd(f.total * pax)} for ${travellers(pax)}`, short && `${seats} — not enough for ${travellers(pax)}`].filter(Boolean).join('\n');
  return html`<button type="button" class=${cx('bk-fare', 'cab' + f.cabin, sel && 'sel', short && 'short')} aria-pressed=${String(!!sel)} aria-disabled=${short ? 'true' : undefined} data-tip=${tip} data-tip-pos="top"
    aria-label=${`${f.name}, ${CABIN_NAME[f.cabin] || ''}, ${usd(f.total)} per traveller, ${f.refundable ? 'refundable' : 'non-refundable'}${seats ? `, ${seats}` : ''}${short ? ', not enough seats for your party' : ''}${sel ? ', selected' : ''}`}
    onClick=${() => { if (short) toast(`${seats || 'Too few seats are left'} (${f.name}) — not enough for ${travellers(pax)}. Pick another fare or search for fewer travellers.`, 'warn', { ms: 6000 }); else onSelect(f.id); }}>
    <span class="n">${f.name}</span><span class="c">${CABIN_NAME[f.cabin] || f.cabin}</span>
    <span class="p num">${priceText(f.total, pax, all)}</span>
    ${all && html`<span class="m">total for ${pax}</span>`}
    ${meta.slice(0, all ? 1 : 2).map(([text, kind]) => html`<span class=${cx('m', kind)} key=${text}>${text}</span>`)}
    <span class="pick">${sel ? '✓ Selected' : short ? 'Not enough seats' : 'Select'}</span>
  </button>`;
}

function PriceBox({ fare, taxItems, taxPct, pax }) {
  const b = breakdown(fare, taxItems, taxPct), c = b.cents;
  const line = (cents) => usd((cents * pax) / 100, 2);
  return html`<div class="bk-box"><h4>Price breakdown</h4>
    <table class="bk-price"><tbody>
      <tr><td>Base fare${pax > 1 ? html` <span class="muted">${usd(c.base / 100, 2)} × ${pax}</span>` : ''}</td><td class="num">${line(c.base)}</td></tr>
      ${c.items.map((x) => html`<tr key=${x.label}><td>${x.label}${pax > 1 ? html` <span class="muted">${usd(x.cents / 100, 2)} × ${pax}</span>` : ''}</td><td class="num">${line(x.cents)}</td></tr>`)}
      ${c.items.length === 0 && html`<tr><td class="muted">No taxes or fees on this ticket</td><td class="num">${usd(0, 2)}</td></tr>`}
      ${pax > 1 && html`<tr class="sub"><td>Per traveller</td><td class="num">${usd(c.total / 100, 2)}</td></tr>`}
      <tr class="tot"><td>Total for ${travellers(pax)}</td><td class="num">${line(c.total)}</td></tr>
    </tbody></table>
    <p class="muted xs">Dollars of the day. Taxes, fees and surcharges are those of the era.</p>
  </div>`;
}
function RulesBox({ fare, other, withheld, pax }) {
  const seats = seatsLine(fare, pax);
  return html`<div class="bk-box"><h4>Fare rules · ${fare.name}</h4>
    <dl class="bk-dl">
      <dt>Cabin</dt><dd>${CABIN_NAME[fare.cabin] || fare.cabin}${fare.lieFlat ? ' · lie-flat bed' : ''}</dd>
      <dt>Refunds</dt><dd class=${fare.refundable ? 'pos' : ''}>${fare.refundable ? 'Refundable' : 'Non-refundable'}</dd>
      <dt>Changes</dt><dd>${fare.change || '—'}</dd>
      <dt>Purchase</dt><dd>${fare.advance || 'No advance purchase needed'}</dd>
      ${fare.minStay && html`<dt>Minimum stay</dt><dd>${fare.minStay} (round trips)</dd>`}
      <dt>Checked bags</dt><dd>${fare.bags || (other ? 'Varies by carrier' : '—')}</dd>
      <dt>Seats at this price</dt><dd>${seats ? seats.replace(' at this price', '') : 'Plenty'}</dd>
    </dl>
    ${withheld && html`<p class="bk-withheld in-box"><span aria-hidden="true">ⓘ</span><span>${withheldText(withheld, pax)}</span></p>`}
  </div>`;
}
function Details({ it, fare, pax, date, id }) {
  const other = !!it.other, am = it.amenities || {}, al = it.airline || {};
  const segs = it.legs.map((l, i) => ({ a: l.from, b: l.to, color: other ? 'var(--muted)' : it.airline.color, key: i }));
  const partners = al.partners || [];
  return html`<div class="bk-details" id=${id}>
    <div class="bk-details-main">
      <ol class="plain bk-legs">
        ${it.legs.map((l, i) => { const lay = it.layovers?.[i]; return html`
          <li class="bk-leg" key=${i}>
            <div class="pt"><time class="num">${T(l.dep)}</time><div><b><span class="code">${apCode(l.from)}</span> ${cityOf(l.from)}</b><small>${airportLine(l.from)} · ${dateLabel(addDays(date, l.depDay), { year: false })}</small></div></div>
            <div class="mid">
              <div class="fl">
                ${other ? html`<b>Other airlines</b>` : html`<a class="code linkcode strong" href=${href('track', 'flight', flightNo(l), l.from)} data-tip=${tip(`${flightNo(l)} on the Flight tracker`, 'Where it is on a typical day of this month, its route and its aircraft.')}>${flightNo(l)}</a>`}
                <span>${l.generic ? 'Various aircraft' : l.aircraft}</span><span>${durMin(l.dur)}</span><span>${num(distanceMi(l.from, l.to))} mi</span>
                ${l.turboprop && html`<span class="badge warn" data-tip=${tip('Turboprop', 'A propeller airliner: slower and noisier than a jet, and it flies lower, where the air is bumpier. Usually a regional partner’s, on a short route.')}>Turboprop</span>`}${l.regional && !l.turboprop && html`<span class="badge" data-tip=${tip('Regional jet', 'A small jet of 50 to 76 seats, flown for the airline by a regional partner: usually one cabin, or a small first cabin, and smaller overhead bins.')}>Regional jet</span>`}
                ${l.sections > 1 && html`<span class="badge" title="Two aircraft leave together on this departure; seats on both are sold as one flight">${l.sections} aircraft</span>`}
              </div>
              ${l.operatedBy && html`<div class="op muted small">Operated by ${l.operatedBy}</div>`}
              ${l.generic && html`<div class="op muted small">${OTHER_TIP}${it.stops ? ' This journey includes a connection; where depends on the carrier.' : ''}</div>`}
              <${SeatMap} leg=${l} />
            </div>
            <div class="pt"><time class="num">${T(l.arr)}${dayMark(l.arrDayAbs - l.depDay)}</time><div><b><span class="code">${apCode(l.to)}</span> ${cityOf(l.to)}</b><small>${airportLine(l.to)} · ${dateLabel(addDays(date, l.arrDayAbs), { year: false })}</small></div></div>
          </li>
          ${lay && i < it.legs.length - 1 && html`<li class=${cx('bk-lay', lay.tight && 'tight')} key=${'lay' + i}><span aria-hidden="true">⏱</span>
            <span><b>${durMin(lay.minutes)}</b> to change planes in ${cityOf(lay.at)} <span class="code">${apCode(lay.at)}</span>${lay.tight ? html` — <b>tight connection</b>: a late arrival could mean a missed flight` : ''}</span></li>`}`; })}
      </ol>
      <ul class="plain bk-amen" aria-label="On board">
        <li><span class="k">On-time record</span><span class="v">${am.ontime != null ? `${other ? 'about ' : ''}${am.ontime}%` : '—'}</span>${am.ontime != null && html`<span class=${cx('meter', am.ontime >= 85 ? 'good' : am.ontime < 72 ? 'bad' : am.ontime < 78 ? 'warn' : '')}><i style=${{ width: `${am.ontime}%` }}></i></span>`}</li>
        <li><span class="k">Meal</span><span class="v">${am.meal ? 'Meal served' : 'No meal on this flight'}</span></li>
        <li><span class="k">Drinks</span><span class="v">${am.drinks ? 'Complimentary' : 'Not included'}</span></li>
        <li><span class="k">Entertainment</span><span class="v">${am.ife && am.ife !== 'None' ? am.ife : 'None'}</span></li>
        <li><span class="k">First checked bag</span><span class="v">${other ? 'Varies by carrier' : am.bagFee ? usd(am.bagFee) : 'Free'}</span></li>
        ${!other && am.service != null && html`<li><span class="k">Service</span><span class="v">${num(am.service, 1)} / 5</span><span class="meter"><i style=${{ width: `${(am.service / 5) * 100}%` }}></i></span></li>`}
        ${!other && am.rep != null && html`<li><span class="k">Reputation</span><span class="v">${am.rep} / 100</span><span class="meter"><i style=${{ width: `${am.rep}%` }}></i></span></li>`}
        ${!other && html`<li><span class="k">Alliance</span><span class="v">${al.alliance ? allyName(al.alliance) : 'Independent'}</span></li>`}
        ${partners.length > 0 && html`<li><span class="k">Also sold by</span><span class="v">${partners.map((p) => `${p.name} (${airlineCode(p) || p.code})`).join(', ')}</span><span class="muted xs">codeshare partners</span></li>`}
      </ul>
    </div>
    <div class="bk-details-side">
      ${fare && html`<${RulesBox} fare=${fare} other=${other} withheld=${it.withheld} pax=${pax} />`}
      ${fare && html`<${PriceBox} fare=${fare} taxItems=${it.taxItems} taxPct=${it.taxPct} pax=${pax} />`}
      <div class="bk-box map"><${RouteMap} segs=${segs} focus=${it.from} height=${150} /></div>
    </div>
  </div>`;
}

/** One flight. rt = { label, add, tip } adds a combined round-trip price (this card's lowest fare + add). */
function ItinCard({ it, pax, all, cabin, refundable, selFare, onSelect, open, onToggle, date, tags, rt, domId }) {
  const fares = faresFor(it, cabin, refundable);
  const other = !!it.other;
  const [faresOpen, setFaresOpen] = useState(false); // phone widths: the fare ladder is folded to one line until asked for
  const L0 = it.legs[0], L1 = it.legs[it.legs.length - 1];
  const sub = other ? 'Typical schedule · various aircraft' : `${it.legs.map(flightNo).join(' · ')} · ${[...new Set(it.legs.map((l) => l.aircraft))].join(' · ')}`;
  const chosen = fares.find((f) => f.id === selFare) || null;
  const can = fares.some((f) => !fareShort(f, pax)), low = priceOf(it, cabin, refundable);
  const shownFare = chosen || fares.filter((f) => !fareShort(f, pax)).sort((a, b) => a.total - b.total)[0] || fares[0];
  const rtTotal = rt && rt.add != null && can && low != null ? low + rt.add : null;
  const wh = it.withheld && (cabin === 'any' || cabin === 'Y') && !refundable ? it.withheld : null;
  const codes = partnerCodes(it.airline);
  const ladderOpen = faresOpen || !!chosen;
  const each = pax > 1 ? (all ? ` for ${pax}` : ' each') : '';
  return html`<article class=${cx('bk-card', chosen && 'sel', other && 'other', open && 'open', ladderOpen && 'fares-open', !can && 'short')} aria-label=${`${it.airline.name}, ${T(L0.dep)} from ${cityOf(it.from)} to ${cityOf(it.to)} arriving ${T(L1.arr)}, ${stopText(it)}, ${can ? `from ${usd(low)} per traveller` : 'not enough seats for your party'}`}>
    <div class="bk-card-top">
      <div class="bk-air">
        <${AirlineMark} airline=${it.airline} />
        <div class="n"><b>${it.airline.name}</b>
          ${other && html`<span class="badge bk-npc" tabindex="0" data-tip=${OTHER_TIP}>Not player-run</span>`}
          ${it.airline.alliance && html`<span class="badge bk-ally" tabindex="0" data-tip=${`${it.airline.name} is a member of ${allyName(it.airline.alliance)}.`}>${allyName(it.airline.alliance)}</span>`}
          <small class="ellipsis" title=${sub}>${sub}</small>
          ${codes.length > 0 && html`<small class="ellipsis cs" title=${`Codeshare partners: ${(it.airline.partners || []).map((p) => p.name).join(', ')}`}>Also sold by <span class="code">${codes.join(' · ')}</span></small>`}
        </div>
      </div>
      <div class="bk-times">
        <div class="bk-t"><b class="num">${T(L0.dep)}</b><span class="code" title=${airportLine(it.from)}>${apCode(it.from)}</span></div>
        <div class="bk-path"><span class="dur">${durMin(it.duration)}</span><span class=${cx('line', it.stops && 'stop')} aria-hidden="true"><i></i></span><span class=${cx('stops', !it.stops && 'non', it.tight && 'tight')}>${stopText(it)}</span></div>
        <div class="bk-t r"><b class="num">${T(L1.arr)}${dayMark(it.arrDay)}</b><span class="code" title=${airportLine(it.to)}>${apCode(it.to)}</span></div>
      </div>
      <div class="bk-card-side">
        <div class="bk-tags">
          ${(tags || []).map((t) => html`<span class="badge ok" key=${t}>${t}</span>`)}
          ${it.tight && html`<span class="badge warn" tabindex="0" data-tip="The scheduled connection is close to the airport's minimum. A late inbound flight could mean a missed connection." data-tip-pos="left">Tight connection</span>`}
          ${it.turboprop && html`<span class="badge">Turboprop</span>`}
          ${it.regional && !it.turboprop && html`<span class="badge">Regional partner</span>`}
        </div>
        ${low != null && html`<div class="bk-from">
          ${can ? html`<span class="ow"><span class="k">${rtTotal != null ? 'one way from' : 'from'}</span> <b class="num">${priceText(low, pax, all)}</b>${each && html`<span class="k">${each}</span>`}</span>`
            : html`<span class="ow none">Not enough seats for ${pax}</span>`}
          ${rtTotal != null && html`<span class="rt" tabindex="0" data-tip=${rt.tip} data-tip-pos="left"><span class="k">${rt.label}</span> <b class="num">${priceText(rtTotal, pax, all)}</b></span>`}
        </div>`}
        <button type="button" class="bk-more" aria-expanded=${String(!!open)} aria-controls=${domId} onClick=${onToggle}>${open ? 'Hide details' : 'Flight details'}<span aria-hidden="true">${open ? ' ▴' : ' ▾'}</span></button>
      </div>
    </div>
    <button type="button" class="bk-ladder-toggle" aria-expanded=${String(ladderOpen)} aria-controls=${domId + '-fares'} onClick=${() => setFaresOpen(!ladderOpen)} disabled=${!!chosen}>
      <span class="tx">${can ? html`from <b class="num">${priceText(low, pax, all)}</b>${each}` : html`Not enough seats for ${pax}`} · ${plural('fare', fares.length)}${rtTotal != null ? html`<small>${rt.label} <b class="num">${priceText(rtTotal, pax, all)}</b></small>` : ''}</span>
      <span class="chev" aria-hidden="true">${ladderOpen ? '▴' : '▾'}</span>
    </button>
    <div class="bk-ladder" id=${domId + '-fares'} role="group" aria-label="Fares for this flight" style=${{ '--cols': fares.length <= 5 ? fares.length : Math.ceil(fares.length / 2) }}>
      ${fares.map((f) => html`<${FareCell} key=${f.id} f=${f} pax=${pax} all=${all} sel=${f.id === selFare} onSelect=${onSelect} />`)}
    </div>
    ${wh && html`<p class="bk-withheld"><span aria-hidden="true">ⓘ</span><span>${withheldText(wh, pax)}</span></p>`}
    ${open && html`<${Details} it=${it} fare=${shownFare} pax=${pax} date=${date} id=${domId} />`}
  </article>`;
}
const Skeleton = ({ n = 4 }) => html`<div class="bk-list" aria-busy="true" aria-label="Searching flights">${Array.from({ length: n }, (_, i) => html`<div class="bk-card skel" key=${i}>
  <div class="bk-card-top"><div class="bk-air"><i class="bk-shim" style="width:40px;height:40px;border-radius:10px"></i><div class="n"><i class="bk-shim" style="width:120px"></i><i class="bk-shim" style="width:180px;height:10px"></i></div></div>
    <div class="bk-times"><i class="bk-shim" style="width:64px;height:26px"></i><i class="bk-shim" style="flex:1;height:8px"></i><i class="bk-shim" style="width:64px;height:26px"></i></div><div class="bk-card-side"></div></div>
  <div class="bk-ladder" style="--cols:3">${[0, 1, 2].map((k) => html`<i class="bk-shim" key=${k} style="height:86px;border-radius:12px"></i>`)}</div></div>`)}</div>`;

// =====================================================================================================
// results for one direction
// =====================================================================================================
/**
 * view = { f (filters as they stand in the address), sort }; onView({ f?, sort? }) writes them back, so a shared or reloaded link keeps them.
 * all = the prepared itineraries of q.data; rt: see ItinCard; price = { all, set(bool) } is the per-traveller / whole-party switch;
 * stay = { date, go() } offers the return date that would unlock the fares withheld for want of a Saturday night.
 */
function LegResults({ store, scope, ctx, date, minDate, win, cabin, q, all, sel, onSelect, onDate, onMetro, onCabin, legLabel, view, onView, rt, stay, price }) {
  const data = q.data;
  const routeSig = `${ctx.from}|${ctx.to}|${iso(date)}|${ctx.metro}`;
  const fstr = view.f || '';
  const [filters, setFilters] = useState(() => decodeFilters(fstr));
  const fsig = encodeFilters(filters);
  const wrote = useRef(fstr), onViewRef = useRef(onView);
  onViewRef.current = onView;
  // the address is the record: a reload, back / forward or a shared link sets the filters …
  useEffect(() => { if (fstr !== wrote.current) { wrote.current = fstr; if (fstr !== fsig) setFilters(decodeFilters(fstr)); } }, [fstr]);
  // … and a change made here is written back after a short pause (dragging a slider is many changes)
  useEffect(() => {
    if (fsig === wrote.current) return undefined;
    const id = setTimeout(() => { wrote.current = fsig; onViewRef.current({ f: fsig || null }); }, 280);
    return () => clearTimeout(id);
  }, [fsig]);
  const sort = view.sort || 'best', setSort = (v) => onView({ sort: v && v !== 'best' ? v : null });
  const [openId, setOpenId] = useState(null);
  const [showFilters, setShowFilters] = useState(false);
  const [showRail, setShowRail] = useState(() => (typeof window === 'undefined' ? true : window.innerWidth > 1320));
  const [showMx, setShowMx] = useState(() => { const v = local.get('book.compare'); return v == null ? (typeof window === 'undefined' ? true : window.innerWidth > 720) : !!v; });
  const [more, setMore] = useState(false);
  useEffect(() => { setOpenId(null); setMore(false); }, [routeSig]);
  const inCabin = useMemo(() => all.filter((it) => priceOf(it, cabin, false) != null), [all, cabin]);
  const fac = useMemo(() => facets(inCabin, cabin), [inCabin, cabin]);
  const filtered = useMemo(() => applyFilters(inCabin, filters, cabin), [inCabin, fsig, cabin]);
  const shown = useMemo(() => sortItins(filtered, sort, cabin, filters.refundable), [filtered, sort, cabin, filters.refundable]);
  const tops = useMemo(() => ({ best: sortItins(filtered, 'best', cabin, filters.refundable)[0], price: sortItins(filtered, 'price', cabin, filters.refundable)[0], fast: sortItins(filtered, 'fast', cabin, filters.refundable)[0] }), [filtered, cabin, filters.refundable]);
  const mx = useMemo(() => airlineMatrix(all), [all]);
  const winMin = minDate && cmpDate(minDate, win.min) > 0 ? { ...win, min: minDate } : win;
  const me = store.me, pax = ctx.pax, byParty = pax > 1 && price.all;
  const players = all.filter((it) => !it.other).length;
  const nActive = filterCount(filters);
  const plan = () => go('routes', 'plan', ctx.from, ctx.to);
  const multiCity = metroAirports(ctx.from).length > 1 || metroAirports(ctx.to).length > 1;
  const nSell = filtered.filter((it) => sellable(it, cabin, filters.refundable)).length;
  const tagFor = (it) => (sellable(it, cabin, filters.refundable) ? [tops.price === it && nSell > 1 && 'Cheapest', tops.fast === it && nSell > 1 && 'Fastest'].filter(Boolean) : []);
  const [allOthers, setAllOthers] = useState(false);
  const othersN = shown.filter((it) => it.other).length, foldOthers = !allOthers && othersN > 2 && shown.some((it) => !it.other);
  let seenOther = 0;
  const listed = foldOthers ? shown.filter((it) => !it.other || seenOther++ < 2) : shown;
  const visible = more ? listed : listed.slice(0, 25);
  const alKeys = fac.airlines.map((a) => a.key);
  const onlyKey = alKeys.length > 1 && filters.airlines.size === alKeys.length - 1 ? alKeys.find((k) => !filters.airlines.has(k)) || null : null;
  const onlyAirline = (k) => setFilters({ ...filters, airlines: onlyKey === k ? new Set() : new Set(mx.rows.map((r) => r.key).filter((x) => x !== k)) });
  const cabinWord = cabin !== 'any' ? CABIN_NAME[cabin] : '';
  // round trips without a Saturday night: said once above the list, with the date that would fix it
  const sat = cabin === 'any' || cabin === 'Y' ? shown.filter((it) => it.withheld?.reason === 'saturday') : [];
  const satSave = Math.max(0, ...sat.map((it) => it.withheld.saving || 0));

  let body, badSearch = false;
  if (q.error) {
    const dateErr = /date|booked|passed/i.test(q.error.message || ''), asked = q.error.status === 400 && !dateErr; // 400 = the search itself is wrong (same city…)
    badSearch = asked;
    const near = clampDate(cmpDate(date, winMin.min) < 0 ? addDays(winMin.min, 7) : winMin.max, winMin);
    body = html`<div class="bk-empty" role="alert"><div class="g" aria-hidden="true">!</div><b>${errorText(q.error)}</b>
      ${dateErr && html`<p>You are booking on ${dateLabel(win.min)}. Flights are on sale from that day until ${dateLabel(win.max)}.</p>`}
      ${asked && html`<p>Change the airports in the search above and try again.</p>`}
      <div class="row">${dateErr ? html`<${Btn} kind="accent" onClick=${() => onDate(near)}>Search ${dateLabel(near)}<//>` : !asked && html`<${Btn} kind="accent" onClick=${q.retry}>Try again<//>`}</div></div>`;
  } else if (!data) {
    body = html`${q.waiting && html`<div class="banner warn mb-3"><span class="ico">…</span><div>The reservations desk is busy. Your search will run in a few seconds.</div></div>`}<${Skeleton} />`;
  } else if (!all.length) {
    body = html`<div class="bk-empty"><div class="g" aria-hidden="true">∅</div><b>No flights from ${cityOf(ctx.from)} to ${cityOf(ctx.to)} on ${dateLabel(date)}</b>
      <p>${(data.notes || [])[0] || 'Nothing is scheduled between these airports on that day.'} ${data.industry == null ? 'The rest of the industry does not serve this community either.' : ''}</p>
      <ul class="bk-suggest">
        <li>Try a nearby date in the strip above, or open the fare calendar: days with a price have flights.</li>
        ${!ctx.metro && multiCity && html`<li><button type="button" class="linkbtn" onClick=${onMetro}>Search all airports in each city</button> — other airports nearby may have service.</li>`}
        <li><a href=${href('book', 'explore', ctx.from)}>See where you can fly from ${cityOf(ctx.from)}</a> — a connection through a hub may exist on another day.</li>
        ${me && html`<li><b>Nobody flies this market.</b> That is an opportunity: <button type="button" class="linkbtn" onClick=${plan}>plan ${apCode(ctx.from)}–${apCode(ctx.to)} for ${me.name}</button>.</li>`}
      </ul></div>`;
  } else {
    body = html`
      ${q.stale && html`<p class="bk-note bk-refresh muted small" role="status">The game has changed — refreshing fares…</p>`}
      ${!players && html`<div class="banner info mb-3"><span class="ico">i</span><div><b>No player airline serves this market.</b> Only the rest of the industry does.${me ? html` That is an opening: <button type="button" class="linkbtn" onClick=${plan}>plan ${apCode(ctx.from)}–${apCode(ctx.to)} for ${me.name}</button>.` : ''}</div></div>`}
      ${inCabin.length > 0 && !fac.anyOk && html`<div class="banner warn mb-3" role="status"><span class="ico">!</span><div><b>Not enough seats for ${travellers(pax)}${cabinWord ? ` in ${cabinWord}` : ''} at any one price on this day.</b>${' '}
        The flights below show what is left. Try fewer travellers, ${cabin !== 'any' ? html`<button type="button" class="linkbtn" onClick=${() => onCabin('any')}>any cabin</button>, ` : ''}or another date in the strip above.</div></div>`}
      ${(data.notes || []).filter((n) => !/No player airline|No airline serves/.test(n)).map((n) => html`<p class="bk-note muted small" key=${n}>${n}</p>`)}
      ${mx.rows.length > 1 && html`<${Compare} mx=${mx} pax=${pax} all=${byParty} meKey=${me?.id} onlyKey=${onlyKey} onOnly=${onlyAirline} open=${showMx} onOpen=${(v) => { setShowMx(v); local.set('book.compare', v); }} />`}
      <div class="bk-sortbar" role="group" aria-label="Sort results">
        ${[['best', 'Best'], ['price', 'Cheapest'], ['fast', 'Fastest']].map(([id, label]) => { const t = tops[id]; return html`<button type="button" key=${id} class=${cx('bk-sort', sort === id && 'on')} aria-pressed=${String(sort === id)} onClick=${() => setSort(id)}>
          <span class="k">${label}</span><span class="v">${t ? html`<b class="num">${priceText(priceOf(t, cabin, filters.refundable), pax, byParty)}</b> · ${durMin(t.duration)}` : '—'}</span></button>`; })}
        <div class="bk-sort-more"><${Select} aria-label="Sort by" value=${sort} options=${SORTS.map(([value, label]) => ({ value, label: `Sort: ${label}` }))} onChange=${(v) => setSort(v || 'best')} /></div>
      </div>
      ${sat.length > 0 && html`<p class="bk-withheld top"><span aria-hidden="true">ⓘ</span><span><b>No Saturday-night stay, no discount fare.</b> The cheapest fare on ${sat.length === shown.length ? (sat.length === 1 ? 'this flight' : 'these flights') : `${sat.length} of these flights`} is only sold on round trips that stay over a Saturday night${satSave > 0 ? html`; it would save up to about <b>${usd(satSave)}</b>${pax > 1 ? ' per traveller' : ''} each way` : ''}.${stay ? html` <button type="button" class="linkbtn" onClick=${stay.go}>Return ${dateLabel(stay.date, { year: false })} instead</button>` : ''}</span></p>`}
      ${!shown.length ? html`<div class="bk-empty"><div class="g" aria-hidden="true">∅</div><b>${inCabin.length ? 'No flights match your filters' : `No ${cabinWord} cabin on this route today`}</b>
          <p>${inCabin.length ? `${plural('flight', inCabin.length)} on this day ${inCabin.length === 1 ? 'is' : 'are'} hidden by the filters.` : `None of the ${plural('flight', all.length)} on this day has a ${cabinWord} cabin.`}</p>
          <div class="row">${inCabin.length ? nActive > 0 && html`<${Btn} kind="accent" onClick=${() => setFilters(emptyFilters())}>Clear filters<//>` : html`<${Btn} kind="accent" onClick=${() => onCabin('any')}>Show every cabin<//>`}</div></div>`
        : html`<div class="bk-list">
          ${visible.map((it) => html`<${ItinCard} key=${it.uid} it=${it} pax=${pax} all=${byParty} cabin=${cabin} refundable=${filters.refundable} date=${date} tags=${tagFor(it)} rt=${rt} domId=${`bkd-${it.n}`}
            selFare=${sel?.it === it.uid ? sel.fare : null} open=${openId === it.uid}
            onToggle=${() => setOpenId(openId === it.uid ? null : it.uid)} onSelect=${(fid) => { onSelect(it.uid, fid); setOpenId(it.uid); }} />`)}
          ${listed.length > visible.length && html`<button type="button" class="bk-morebtn" onClick=${() => setMore(true)}>Show ${listed.length - visible.length} more flights</button>`}
          ${foldOthers && html`<button type="button" class="bk-morebtn" data-tip=${OTHER_TIP} onClick=${() => setAllOthers(true)}>Show ${othersN - 2} more departures by other airlines (similar times and fares)</button>`}
        </div>`}
      ${inCabin.length > 0 && all.length > inCabin.length && html`<p class="bk-note muted small">${plural('flight', all.length - inCabin.length)} without a ${cabinWord} cabin ${all.length - inCabin.length === 1 ? 'is' : 'are'} not shown.</p>`}
      ${data.count > all.length && html`<p class="bk-note muted small">Showing the ${all.length} cheapest of ${num(data.count)} ways to fly this day.</p>`}`;
  }
  return html`<section class="bk-leg-results" aria-label=${legLabel}>
    <div class="bk-results-head">
      <div>
        <h2>${legLabel}: ${cityOf(ctx.from)} <span aria-hidden="true">→</span><span class="sr-only">to</span> ${cityOf(ctx.to)}</h2>
        <p class="muted">${dateLong(date)} · ${travellers(pax)}${cabinWord ? ` · ${cabinWord}` : ''}${data ? ` · ${num(data.distance)} mi · booking ${data.date?.daysOut ?? daysOutOf(date, win)} days ahead` : ''}</p>
      </div>
      <div class="row tight bk-head-tools">
        ${pax > 1 && data && all.length > 0 && html`<div class="pilltabs sm bk-pricemode" role="group" aria-label="Show prices">
          <button type="button" aria-pressed=${String(!byParty)} onClick=${() => price.set(false)}>Per traveller</button>
          <button type="button" aria-pressed=${String(byParty)} onClick=${() => price.set(true)}>Total for ${pax}</button>
        </div>`}
        ${data && all.length > 0 && html`<button type="button" class=${cx('chip bk-only-narrow', showFilters && 'on')} aria-expanded=${String(showFilters)} onClick=${() => setShowFilters(!showFilters)}>Filters${nActive ? ` (${nActive})` : ''}</button>`}
        ${!q.error && html`<button type="button" class=${cx('chip', showRail && 'on')} aria-expanded=${String(showRail)} onClick=${() => setShowRail(!showRail)}>Fare calendar and insight</button>`}
        <button type="button" class="chip" title="Copy a link to this search, with its filters and sort order" onClick=${() => copyLink(location.href, 'Search link')}>Share this search</button>
      </div>
    </div>
    ${!badSearch && html`<${DateStrip} scope=${scope} ctx=${ctx} date=${date} win=${winMin} onPick=${(x) => x && onDate(x)} />`}
    ${data && all.length > 0 && data.industry != null && html`<p class="bk-industry muted small"><span class="badge" tabindex="0" data-tip=${`${OTHER_TIP}\nStrength 1.00 = the full pre-game industry; it falls as player airlines win the market.`}>Rest of industry</span>
      ${strengthWord(data.industry)} in this market (${num(data.industry, 2)}) · <b>${inCabin.length}</b> ${inCabin.length === 1 ? 'flight' : 'flights'}${nActive ? `, ${shown.length} shown` : ''} from ${plural('airline', fac.airlines.length)}</p>`}
    <div class=${cx('bk-results', showRail && !q.error && 'rail', data && all.length > 0 && 'has-filters')}>
      ${data && all.length > 0 && html`<div class=${cx('bk-filters-wrap', showFilters && 'open')}><${Filters} fac=${fac} f=${filters} set=${setFilters} from=${ctx.from} to=${ctx.to} shown=${shown.length} total=${inCabin.length} onReset=${() => setFilters(emptyFilters())} /></div>`}
      <div class="bk-main">${body}</div>
      ${showRail && !q.error && html`<div class="bk-rail">
        <section class="bk-panel" aria-label="Fare calendar"><header><h3>Fare calendar</h3></header>
          <${FareMonth} scope=${scope} ctx=${ctx} value=${date} win=${win} min=${minDate} big=${true} onPick=${onDate} /></section>
        <${PriceInsight} scope=${scope} ctx=${ctx} date=${date} win=${win} cabin=${cabin} onPick=${onDate} />
      </div>`}
    </div>
  </section>`;
}

// =====================================================================================================
// stepper, selection bar, review
// =====================================================================================================
function Stepper({ rt, step, s, outSel, backSel, onStep }) {
  const steps = rt ? [['out', 'Outbound', `${apCode(s.from)} → ${apCode(s.to)} · ${dateLabel(s.date, { year: false })}`], ['return', 'Return', `${apCode(s.to)} → ${apCode(s.from)} · ${dateLabel(s.ret, { year: false })}`], ['review', 'Review', 'Trip summary']]
    : [['out', 'Choose flight', `${apCode(s.from)} → ${apCode(s.to)} · ${dateLabel(s.date, { year: false })}`], ['review', 'Review', 'Trip summary']];
  const idx = steps.findIndex((x) => x[0] === step);
  const can = (id) => id === 'out' || (id === 'return' && !!outSel) || (id === 'review' && !!outSel && (!rt || !!backSel));
  return html`<ol class="plain bk-steps" aria-label="Booking steps">
    ${steps.map(([id, label, sub], i) => html`<li key=${id} class=${cx(i === idx && 'on', i < idx && 'done')}>
      <button type="button" disabled=${!can(id) || i === idx} aria-current=${i === idx ? 'step' : undefined} onClick=${() => onStep(id)}>
        <span class="n">${i < idx ? '✓' : i + 1}</span><span class="tx"><b>${label}</b><small>${sub}</small></span></button></li>`)}
  </ol>`;
}
const selLine = (x) => { const L0 = x.it.legs[0], L1 = x.it.legs[x.it.legs.length - 1]; return html`<b><span class="code">${apCode(x.it.from)}</span> ${T(L0.dep)} → <span class="code">${apCode(x.it.to)}</span> ${T(L1.arr)}</b><span class="muted"> · ${x.it.airline.name} · ${x.fare.name}</span>`; };
function SelectionBar({ rt, step, outSel, backSel, pax, onContinue }) {
  const need = step === 'out' ? outSel : backSel;
  if (!outSel && !backSel) return null;
  const total = ((outSel?.fare.total || 0) + (backSel?.fare.total || 0)) * pax;
  const label = step === 'out' && rt ? 'Choose return flight' : 'Review trip';
  return html`<div class="bk-bar" role="region" aria-label="Your selection" aria-live="polite">
    <div class="bk-bar-legs">
      ${outSel && html`<div class="leg"><span class="k">${rt ? 'Outbound' : 'Your flight'}</span>${selLine(outSel)}</div>`}
      ${rt && step !== 'out' && (backSel ? html`<div class="leg"><span class="k">Return</span>${selLine(backSel)}</div>` : html`<div class="leg"><span class="k">Return</span><span class="muted">Select a fare below</span></div>`)}
    </div>
    <div class="bk-bar-total"><b class="num">${usd(total)}</b><span class="muted">${travellers(pax)} · taxes included${rt && step === 'out' ? ' · outbound only' : ''}</span></div>
    <${Btn} kind="accent" class="bk-bar-go" disabled=${!need} tip=${need ? undefined : tip(null, { warn: step === 'out' ? 'Choose a fare on one of the flights first.' : 'Choose a fare for the return first.' })} onClick=${onContinue}>${label} →<//>
  </div>`;
}

function TripCard({ title, date, x, pax, onChange }) {
  const { it, fare } = x;
  const L0 = it.legs[0], L1 = it.legs[it.legs.length - 1];
  return html`<article class="bk-ticket">
    <header>
      <div class="hd"><span class="k">${title}</span><b>${dateLong(date)}</b></div>
      <button type="button" class="linkbtn" onClick=${onChange}>Change flight</button>
    </header>
    <div class="bk-ticket-main">
      <div class="bk-air"><${AirlineMark} airline=${it.airline} /><div class="n"><b>${it.airline.name}</b>${it.airline.alliance && html`<span class="badge bk-ally">${allyName(it.airline.alliance)}</span>`}<small>${it.other ? 'Typical schedule · various aircraft' : it.legs.map(flightNo).join(' · ')}</small></div></div>
      <div class="bk-times big">
        <div class="bk-t"><b class="num">${T(L0.dep)}</b><span class="code">${apCode(it.from)}</span><small>${cityOf(it.from)}</small></div>
        <div class="bk-path"><span class="dur">${durMin(it.duration)}</span><span class=${cx('line', it.stops && 'stop')} aria-hidden="true"><i></i></span><span class=${cx('stops', !it.stops && 'non')}>${stopText(it)}</span></div>
        <div class="bk-t r"><b class="num">${T(L1.arr)}${dayMark(it.arrDay)}</b><span class="code">${apCode(it.to)}</span><small>${cityOf(it.to)}</small></div>
      </div>
      <div class="bk-stub"><span class="k">${(CABIN_NAME[fare.cabin] || fare.cabin) === fare.name ? 'Fare' : CABIN_NAME[fare.cabin] || fare.cabin}</span><b>${fare.name}</b><span class="p num">${usd(fare.total)}</span><span class="muted xs">per traveller</span></div>
    </div>
    <${Details} it=${it} fare=${fare} pax=${pax} date=${date} />
  </article>`;
}
function Review({ store, s, outSel, backSel, onStep, shareUrl }) {
  const me = store.me, pax = s.pax, rt = !!s.ret;
  const sels = [outSel, backSel].filter(Boolean);
  const total = sels.reduce((sum, x) => sum + x.fare.total, 0);
  const taxCents = sels.reduce((sum, x) => sum + Math.round(x.fare.taxes * 100), 0);
  const carriers = []; for (const x of sels) if (x.it.airline.id && !carriers.some((a) => a.id === x.it.airline.id)) carriers.push(x.it.airline);
  const a = outSel.it.from, b = outSel.it.to;
  const mine = me ? (me.routes || []).find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a)) : null;
  const served = sels.some((x) => !x.it.other);
  const stayRule = sels.some((x) => x.fare.minStay);
  return html`<section class="bk-review" aria-label="Review your trip">
    <div class="bk-review-main">
      <h2>Review your trip</h2>
      <div class="banner info"><span class="ico">i</span><div><b>This is a window on the game world, not a real booking.</b> Nothing is bought, nobody is charged and no seat is held — which is why nobody asks for a name or a card.
        The flights, fares and rules below are exactly what the airlines in this game publish today.</div></div>
      <${TripCard} title=${rt ? 'Outbound' : 'Your flight'} date=${s.date} x=${outSel} pax=${pax} onChange=${() => onStep('out')} />
      ${backSel && html`<${TripCard} title="Return" date=${s.ret} x=${backSel} pax=${pax} onChange=${() => onStep('return')} />`}
    </div>
    <aside class="bk-review-side">
      <div class="bk-panel bk-total">
        <header><h3>Price summary</h3></header>
        <table class="bk-price"><tbody>
          ${sels.map((x, i) => html`<tr key=${i}><td>${rt ? (i === 0 ? 'Outbound' : 'Return') : 'Flight'} · ${x.fare.name}<br /><span class="muted">${usd(x.fare.total)} × ${pax}</span></td><td class="num">${usd(x.fare.total * pax)}</td></tr>`)}
          <tr class="sub"><td>of which taxes and fees</td><td class="num">${usd((taxCents * pax) / 100, 2)}</td></tr>
          ${pax > 1 && html`<tr class="sub"><td>Per traveller</td><td class="num">${usd(total)}</td></tr>`}
          <tr class="tot"><td>Trip total<br /><span class="muted">${travellers(pax)}, ${rt ? 'round trip' : 'one way'}</span></td><td class="num">${usd(total * pax)}</td></tr>
        </tbody></table>
        <p class="muted xs">Dollars of ${s.date.y}, taxes and fees included.${rt ? ` A round trip is priced as its two directions added together; each fare was offered for this stay of ${plural('night', Math.max(0, cmpDate(s.ret, s.date)))}${stayRule ? ', which meets its minimum-stay rule' : ''}.` : ''}</p>
      </div>
      <div class="bk-panel bk-next">
        <header><h3>What next?</h3></header>
        <p class="muted small">The booking desk stops here. The passengers who really fly are simulated each month — but this is what they see when they choose.</p>
        <div class="col">
          ${carriers.map((al) => html`<${Btn} key=${al.id} onClick=${() => go('industry', 'standings')}><${AirlineMark} airline=${al} small=${true} /> View ${al.name} in Industry<//>`)}
          ${me && (mine ? html`<${Btn} onClick=${() => go('routes', mine.id)}>Open your ${apCode(a)}–${apCode(b)} route<//>`
            : html`<${Btn} kind="accent" onClick=${() => go('routes', 'plan', a, b)}>${served ? 'Plan a competing route' : 'Plan this route — no player flies it'}<//>`)}
          ${me && html`<${Btn} onClick=${() => go('markets', a, b)}>Study the ${apCode(a)}–${apCode(b)} market<//>`}
          ${!me && html`<${Btn} onClick=${() => go('found')}>Found an airline and compete<//>`}
          <${Btn} onClick=${() => copyLink(shareUrl, 'Trip link')}>Share this trip<//>
          <${Btn} kind="ghost" onClick=${() => go('book')}>Start a new search<//>
        </div>
      </div>
    </aside>
  </section>`;
}

// =====================================================================================================
// pages
// =====================================================================================================
function ResultsPage({ store, scope, u, win, onSearch }) {
  const s = { from: u.from, to: u.to, date: u.date, ret: u.ret && cmpDate(u.ret, u.date) >= 0 ? u.ret : null, pax: u.pax, cabin: u.cabin, metro: u.metro, on: win.today };
  const rt = !!s.ret;
  const [editing, setEditing] = useState(false);
  const [priceAll, setPriceAll] = useState(() => local.get('book.priceAll') === true);
  // each direction of a round trip tells the server the other date, so minimum-stay rules are applied
  const outCtx = { ...s, rtRet: s.ret }, backCtx = rt ? { ...s, from: s.to, to: s.from, rtOut: s.date } : null;
  const wantStep = u.step === 'review' ? 'review' : u.step === 'return' && rt ? 'return' : 'out';
  // the server only understands this year and the next: anything else is answered here, in its words
  const far = (x) => !!x && (x.y < win.y0 || x.y > win.y0 + 1);
  const farErr = (x) => ({ error: new Error(x.y < win.y0 ? `That date has passed. It is ${MONTHS[win.m0]} ${win.y0}.` : 'Flights can be booked up to 11 months ahead.'), retry: () => {} });
  const outQ0 = useQuery(scope, 'flights', far(s.date) ? null : flightParams(outCtx, s.date));
  const backQ0 = useQuery(scope, 'flights', rt && !far(s.ret) ? flightParams(backCtx, s.ret) : null); // fetched with the outbound: its lowest fare makes the round-trip price
  const outQ = far(s.date) ? farErr(s.date) : outQ0, backQ = rt && far(s.ret) ? farErr(s.ret) : backQ0;
  const outAll = useMemo(() => prepare(outQ.data?.itineraries), [outQ.data]);
  const backAll = useMemo(() => prepare(backQ.data?.itineraries), [backQ.data]);
  // a selection is an itinerary and one of its fares that the party can still buy
  const find = (list, sel) => { if (!sel) return null; const it = list.find((i) => i.uid === sel.it), fare = it?.fares.find((f) => f.id === sel.fare && !fareShort(f, s.pax)); return it && fare ? { it, fare } : null; };
  const outSel = useMemo(() => find(outAll, u.sel), [outAll, u.sel?.it, u.sel?.fare, s.pax]);
  const backSel = useMemo(() => find(backAll, u.rsel), [backAll, u.rsel?.it, u.rsel?.fare, s.pax]);
  const outGone = !!u.sel && !!outQ.data && !outSel, backGone = !!u.rsel && !!backQ.data && !backSel;
  // the step actually shown: a later step needs the earlier choices
  const pendingOut = !!u.sel && !outQ.data && !outQ.error, pendingBack = !!u.rsel && rt && !backQ.data && !backQ.error;
  let step = wantStep;
  if (step === 'review' && !pendingOut && !pendingBack && (!outSel || (rt && !backSel))) step = outSel && rt ? 'return' : 'out';
  if (step === 'return' && !pendingOut && !outSel) step = 'out';
  const base = { ...s, sel: u.sel, rsel: u.rsel, step: u.step, sort: u.sort, f: u.f, rsort: u.rsort, rf: u.rf };
  const link = (patch, replace) => navTo(bookHref({ ...base, ...patch }), replace);
  const toStep = (id) => link({ step: id === 'out' ? null : id });
  useEffect(() => { window.scrollTo(0, 0); }, [step, s.from, s.to]);
  useEffect(() => { setEditing(false); }, [s.from, s.to, iso(s.date), iso(s.ret)]);
  // remember the search once it has answered
  const best = lowestOf(outAll, 'any', false) ?? outQ.data?.itineraries?.[0]?.best ?? null;
  useEffect(() => { if (outQ.data?.ok) rememberSearch(store.gameId, s, best); }, [outQ.data]);

  // filters belong to a list of flights: a new date starts clean (the sort order stays)
  const pickDate = (x) => {
    if (!x) return;
    if (step === 'return') link({ ret: x, rsel: null, step: 'return', rf: null });
    else link({ date: x, ret: rt ? (cmpDate(s.ret, x) < 0 ? clampDate(addDays(x, Math.max(1, cmpDate(s.ret, s.date))), win) : s.ret) : null, sel: null, rsel: null, step: null, f: null, rf: null });
  };
  // round trips: the combined price on each card, and the return date that would satisfy a Saturday-night rule
  const backLow = useMemo(() => lowestOf(backAll, s.cabin, false), [backAll, s.cabin]);
  const cabinNote = s.cabin !== 'any' ? ` in ${CABIN_SHORT[s.cabin]}` : '';
  const rtOut = rt && backQ.data && backLow != null ? { label: 'Round trip from', add: backLow, tip: `This flight’s lowest fare plus the lowest return fare on ${dateLabel(s.ret, { year: false })} (${usd(backLow)}${cabinNote}, any airline). Per traveller, taxes included; you choose the return flight in the next step.` } : null;
  const rtBack = rt && outSel ? { label: 'Round trip total', add: outSel.fare.total, tip: `Your outbound fare (${outSel.fare.name}, ${usd(outSel.fare.total)}) plus this flight’s lowest fare. Per traveller, taxes included.` } : null;
  let stay = null;
  if (rt) { let x = s.date; while (weekdayOf(x) !== 5) x = addDays(x, 1); x = addDays(x, 1); if (inWindow(x, win) && cmpDate(x, s.ret) !== 0) stay = { date: x, go: () => link({ ret: x, rsel: null, rf: null }) }; }
  const price = { all: priceAll, set: (v) => { setPriceAll(v); local.set('book.priceAll', v ? true : null); } };
  const summary = html`<div class="bk-summary">
    <div class="tx"><b><span class="code">${apCode(s.from)}</span> ${rt ? '⇄' : '→'} <span class="code">${apCode(s.to)}</span></b>
      <span>${dateLabel(s.date, { year: false })}${rt ? ` – ${dateLabel(s.ret, { year: false })}` : ''} · ${travellers(s.pax)}${s.cabin !== 'any' ? ` · ${CABIN_NAME[s.cabin]}` : ''}</span></div>
    <button type="button" class="chip" aria-expanded=${String(editing)} onClick=${() => setEditing(!editing)}>${editing ? 'Close' : 'Edit search'}</button>
  </div>`;
  const waitingSel = (step === 'review' || step === 'return') && (pendingOut || pendingBack);
  const common = { store, scope, win, cabin: s.cabin, price, stay, onDate: pickDate, onMetro: () => link({ metro: true, sel: null, rsel: null, step: null, f: null, rf: null }), onCabin: (c) => link({ cabin: c, sel: null, rsel: null, step: null }) };
  return html`
    <div class=${cx('bk-searchwrap', editing && 'open')}>${summary}<${SearchForm} scope=${scope} win=${win} init=${s} onSubmit=${onSearch} /></div>
    <${Stepper} rt=${rt} step=${step} s=${s} outSel=${outSel} backSel=${backSel} onStep=${toStep} />
    ${(outGone || backGone) && html`<div class="banner warn mb-3" role="alert"><span class="ico">!</span><div>The flight in this link is no longer on sale at that fare for ${travellers(s.pax)} — timetables, prices and the seats left move all the time. Choose again below.</div></div>`}
    ${wantStep !== step && !outGone && !backGone && !waitingSel && html`<div class="banner mb-3"><span class="ico">i</span><div>${step === 'out' ? 'Choose your outbound flight first.' : 'Choose your return flight first.'}</div></div>`}
    ${rt && step === 'out' && backQ.data && backLow == null && !backQ.error && html`<p class="bk-note muted small">No return flight is on sale for ${travellers(s.pax)}${cabinNote} on ${dateLabel(s.ret, { year: false })}, so round-trip prices are not shown. You can change the return date in the next step.</p>`}
    ${waitingSel ? html`<${Skeleton} n=${2} />`
      : step === 'review' ? html`<${Review} store=${store} s=${s} outSel=${outSel} backSel=${backSel} onStep=${toStep} shareUrl=${location.href} />`
      : step === 'return' ? html`
        <div class="bk-chosen"><span class="k">Outbound chosen</span>${selLine(outSel)}<span class="num strong">${usd(outSel.fare.total * s.pax)}</span><button type="button" class="linkbtn" onClick=${() => toStep('out')}>Change</button></div>
        <${LegResults} key="back" ...${common} ctx=${backCtx} date=${s.ret} minDate=${s.date} q=${backQ} all=${backAll} sel=${u.rsel} legLabel="Return" rt=${rtBack}
          view=${{ f: u.rf, sort: u.rsort }} onView=${(p) => link({ ...('f' in p ? { rf: p.f } : {}), ...('sort' in p ? { rsort: p.sort } : {}) }, true)}
          onSelect=${(it, fare) => link({ rsel: { it, fare }, step: 'return' }, true)} />`
      : html`<${LegResults} key="out" ...${common} ctx=${outCtx} date=${s.date} q=${outQ} all=${outAll} sel=${u.sel} legLabel=${rt ? 'Outbound' : 'Flights'} rt=${rtOut}
          view=${{ f: u.f, sort: u.sort }} onView=${(p) => link(p, true)}
          onSelect=${(it, fare) => link({ sel: { it, fare }, step: null }, true)} />`}
    ${step !== 'review' && !waitingSel && html`<${SelectionBar} rt=${rt} step=${step} outSel=${outSel} backSel=${step === 'return' ? backSel : null} pax=${s.pax}
      onContinue=${() => toStep(step === 'out' && rt ? 'return' : 'review')} />`}`;
}

function Home({ store, scope, win, onSearch }) {
  const st = store.game, airlines = (st.airlines || []).filter((a) => !a.dead);
  const [recents, setRecents] = useState(() => recentSearches(store.gameId));
  const hubs = store.me ? Object.entries(store.me.stations || {}).filter(([, x]) => x.type === 'hub' || x.type === 'focus').map(([id]) => id) : [];
  const [origin, setOrigin] = useState(() => hubs[0] || busiestOrigins(airlines, 1)[0]?.id || null);
  const routes = airlines.reduce((n, a) => n + (a.map?.length || 0), 0);
  const init = useMemo(() => ({ from: hubs[0] || null, to: null, date: defaultDate(win), ret: null, pax: 1, cabin: 'any', metro: true }), [win.t, win.today]);
  const openRecent = (r, stale) => {
    const d0 = parseIso(r.date), date = stale || !d0 ? defaultDate(win) : d0;
    let ret = stale ? null : parseIso(r.ret);
    if (ret && (!inWindow(ret, win) || cmpDate(ret, date) < 0)) ret = null;
    onSearch({ from: r.from, to: r.to, date, ret, pax: r.pax || 1, cabin: r.cabin || 'any', metro: r.metro !== false });
  };
  return html`
    <div class="bk-hero">
      <div class="bk-hero-text">
        <h1>Where would you like to fly?</h1>
        <p>Search the real timetables and fares of every airline in this game${airlines.length ? html` — <b>${plural('airline', airlines.length)}</b>, <b>${plural('route', routes)}</b> —` : ''} the way a traveller would in ${MONTHS[win.m0]} ${win.y0}.</p>
      </div>
      <${SearchForm} scope=${scope} win=${win} init=${init} hero=${true} onSubmit=${onSearch} />
    </div>
    <${RecentSearches} list=${recents} win=${win} onOpen=${openRecent} onClear=${() => { clearRecent(store.gameId); setRecents([]); }} />
    ${!airlines.some((a) => a.map?.length) && html`<div class="bk-empty"><div class="g" aria-hidden="true">✈</div><b>No airline has published a timetable yet</b><p>The rest of the industry still flies between the big cities — search any pair to see what is on sale. Player airlines appear here as soon as they open routes.</p></div>`}
    <${Explore} store=${store} scope=${scope} win=${win} origin=${origin} onOrigin=${setOrigin} compact=${true} />
    <p class="bk-foot muted small">Bravo Travel is a window on the game world. Nothing is bought, no personal details are asked for, and every flight and fare shown is what the airlines in this game operate and charge in ${MON[win.m0]} ${win.y0}.</p>`;
}

export default function Book({ store, args }) {
  useCodeMode();
  const ready = useCss();
  const st = store.game, g = st?.game;
  const [homeOn, setHomeOn] = useState(() => (g ? loadOn(store.gameId, g.t) : 1));
  const [clock, setClockState] = useState(getClock);
  const tRef = useRef(g?.t);
  useEffect(() => { if (g && tRef.current !== g.t) { tRef.current = g.t; setHomeOn(loadOn(store.gameId, g.t)); } }, [g?.t]);
  // moving between the search pages and Explore starts at the top of the page
  const section = String(args?.[0] || '').split('?')[0] === 'explore' ? 'explore' : 'flights';
  useEffect(() => { window.scrollTo(0, 0); }, [section]);
  if (!g) return null;
  if (!ready) return html`<div class="boot"><span class="spinner" role="status" aria-label="Loading"></span> Bravo Travel</div>`;
  const u = parseBookUrl(args);
  const on = u.view === 'results' ? u.on ?? 1 : homeOn;
  const win = bookingWindow(g.t, on);
  const scope = scopeOf(store);
  const search = (s) => navTo(bookHref({ ...s, on }));
  const setDay = (d) => {
    saveOn(store.gameId, g.t, d); setHomeOn(d);
    if (u.view === 'results' && !u.bad) navTo(bookHref({ from: u.from, to: u.to, date: u.date, ret: u.ret, pax: u.pax, cabin: u.cabin, metro: u.metro, on: d, sel: null, rsel: null, step: null, sort: u.sort, f: u.f, rsort: u.rsort, rf: u.rf }), true);
  };
  let page;
  if (u.view === 'explore') {
    const hub = store.me ? Object.entries(store.me.stations || {}).find(([, x]) => x.type === 'hub' || x.type === 'focus')?.[0] : null;
    const origin = u.origin || (args.length > 1 ? null : hub || busiestOrigins(st.airlines || [], 1)[0]?.id || null);
    page = html`<${Explore} store=${store} scope=${scope} win=${win} origin=${origin} onOrigin=${(id) => go('book', 'explore', id)} />`;
  } else if (u.view === 'results' && u.bad) {
    page = html`<div class="bk-empty" role="alert"><div class="g" aria-hidden="true">?</div><b>This link does not describe a search</b>
      <p>${!airport(u.from) || !airport(u.to) ? 'One of the airports in the address is not in this game’s world.' : `“${u.rawDate}” is not a date. Dates look like ${iso(defaultDate(win))}.`}</p></div>
      <${SearchForm} scope=${scope} win=${win} init=${{ from: airport(u.from) ? u.from : null, to: airport(u.to) ? u.to : null, date: defaultDate(win), ret: null, pax: u.pax || 1, cabin: u.cabin || 'any', metro: u.metro !== false }} hero=${true} onSubmit=${search} />`;
  } else if (u.view === 'results') {
    page = html`<${ResultsPage} store=${store} scope=${scope} u=${u} win=${win} onSearch=${search} />`;
  } else {
    page = html`<${Home} store=${store} scope=${scope} win=${win} onSearch=${search} />`;
  }
  return html`<div class="bk">
    <${BrandBar} year=${win.y0} month0=${win.m0} view=${u.view} on=${on} onDay=${setDay} clock=${clock} onClock=${(m) => { setClock(m); setClockState(m); }} />
    ${page}
  </div>`;
}
