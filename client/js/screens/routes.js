// Routes: the route table, the route panel (market picture, result, history, fares, regional lines, "why") and the route planner.
// Deep links: #/…/routes/<routeId>[/overview|history|fares|why] · #/…/routes/plan[/<a>/<b>[/<model>]] · #/…/routes/losing (table filtered to routes that lost money)
import { html, useState, useEffect, useMemo } from '/vendor/preact.mjs';
import { api, getStore, go, money, usd, pct, num, dateOf, dateShort, durMin, yearOf, airport, aircraft, aircraftName, regionalFor, plural, sum, clamp, apCode, pairCode, apSearch, useCodeMode } from '../lib.js';
import { cx, Panel, Btn, MenuBtn, Badge, Code, Money, AirlineTag, DataTable, Sparkline, LineChart, BarChart, Waterfall, Modal, NumberField, SliderField, Select, Toggle, Tabs, AirportPicker, EmptyState, Spinner, Why, confirmDialog, toast, Info, tip as tx } from '../ui.js';
import { gloss, Term } from '../glossary.js';
import { K, CABIN, FARE, memo, SearchBox, policy, prodIdx, pairUsage, pairKey, blockHours, useFetch, fetchMarket, monthStamp, routeHints, bizShareOf, times, Stat, Fx, ShareBar, Drawer, LfBar, lfVerdict, Formula, Pair, Carriers, MarketPicture, ROI_COLOR } from './_rcpf.js';

// ---------------------------------------------------------------------------------------------------
// tooltip texts used in more than one place on this screen (the glossary holds the shared definitions)
// ---------------------------------------------------------------------------------------------------
const SCARCE_NOTE = 'A slot-controlled airport needs a slot for each daily departure and a restricted international route a right for each daily round trip; gates are leased automatically where the airport has room.';
const addTip = (what) => tx('Add a daily round trip', `${what} The scheduler picks an aircraft with room in its day and a departure time that spaces your flights (bank times at a banked hub).`, SCARCE_NOTE, { note: 'Flies from the month now running. Undo with −.' });
const removeTip = (what) => tx('Remove a daily round trip', `${what} The aircraft keeps the rest of its day; with nothing left it becomes a spare.`, { note: 'Undo with +. Cutting more than about 6% of your flying in a month pays severance.' });
const closeTip = (n = 1) => tx(n > 1 ? 'Close these routes' : 'Close the route', 'Removed from every aircraft timetable; its regional flying ends. Aircraft that flew it are left with shorter days or become spares.',
  `What is lost: the route’s established demand. Reopened, it builds again over ${K.rampMonths} months from ${pct(K.rampStart)} of its appeal.`, { note: 'Cannot be undone. Asks for confirmation first.' });
const planTip = () => tx('Route planner', 'A what-if with the same passenger model the month uses, every rival and the Rest of Industry in it.', { note: 'Nothing changes until you press “Schedule it”.' });
const rampTip = (g, r) => tx('New route', `Demand is still building: month ${Math.max(0, g.t - r.openT) + 1} of ${K.rampMonths}. A new route starts at ${pct(K.rampStart)} of its eventual appeal and reaches all of it after ${K.rampMonths} months.`);
/** the era's sellable load-factor ceiling in a given game year, from the engine's parameter file (null when the server did not send it) */
function ceilingIn(S, year) { let v = null; for (const r of S?.params?.rm || []) if (r.from <= year) v = r.lf; return v; }

const REG_CLASSES = [19, 34, 50, 76];
const isReg = (m) => typeof m === 'string' && /^R\d+$/.test(m);
const rankOf = (me, id) => (me.stations?.[id]?.type === 'hub' ? 2 : me.stations?.[id]?.type === 'focus' ? 1 : 0);
/** regional stage limit (miles) for a class and the type that would fly it */
function regLimit(S, cls, type) { const st = S?.params?.regionalStage || {}; return type?.jet ? (cls >= 76 ? st.jet76 : st.jet50) : st[cls]; }

// ---------------------------------------------------------------------------------------------------
// bulk fare editor
// ---------------------------------------------------------------------------------------------------
function FareModal({ store, rows, onClose, done }) {
  const [useL, setUseL] = useState(true), [useB, setUseB] = useState(false);
  const avg = (k) => Math.round((sum(rows, (r) => r[k]) / Math.max(1, rows.length)) * 100) / 100;
  const [pL, setPL] = useState(avg('pL')), [pB, setPB] = useState(avg('pB'));
  const [manual, setManual] = useState(true);
  const lo = Math.min(...rows.map((r) => r.bounds?.[0] ?? 0.45)), hi = Math.max(...rows.map((r) => r.bounds?.[1] ?? 2.2));
  const tight = rows.filter((r) => (useL && (pL < r.bounds[0] || pL > r.bounds[1])) || (useB && (pB < r.bounds[0] || pB > r.bounds[1]))).length;
  const eg = rows.find((r) => r.stat?.fareL) || rows[0];
  const refL = eg?.stat?.fareL && eg.pL ? eg.stat.fareL / eg.pL : null;
  const apply = async () => {
    const a = { type: 'routeSet', ids: rows.map((r) => r.id) };
    if (useL) a.pL = pL; if (useB) a.pB = pB; if (manual) a.auto = false;
    const r = await store.act(a);
    if (r.ok) { done?.(); onClose(); }
  };
  return html`<${Modal} title=${`Set fares on ${plural('route', rows.length)}`} onClose=${onClose}
    footer=${html`<${Btn} onClick=${onClose}>Cancel<//><${Btn} kind="primary" disabled=${!useL && !useB} tipPos="top"
      tip=${!useL && !useB ? tx(null, { warn: 'Switch on at least one of the two fares to set.' }) : tx('Set fares', `Sets ${[useL && `the leisure fare to ${times(pL)}`, useB && `the business fare to ${times(pB)}`].filter(Boolean).join(' and ')} reference on ${plural('route', rows.length)}, each held inside its own legal range.`,
        manual ? 'The routes come off auto-pricing, so the fares stay.' : 'Auto-pricing stays on where it is on: the pricing deputy moves these fares again next month.', { note: 'Costs nothing. Undo by setting them again or switching auto-pricing back on.' })} onClick=${apply}>Set fares<//>`}>
    <p class="rc-note mb-3">Your fares are multiples of each route's reference fare (1.00× = the industry's standard fare for that distance). Each route is held inside its own legal range; the selected routes allow ${times(lo)} to ${times(hi)}.</p>
    <div class="form-grid">
      <div class="col tight"><${Toggle} label=${FARE.yourL} checked=${useL} onChange=${setUseL} tip=${gloss('fareYourL', { note: 'Off: every selected route keeps its own leisure fare.' })} />
        <${NumberField} value=${pL} onChange=${setPL} min=${lo} max=${hi} step=${0.01} digits=${2} unit="×" disabled=${!useL}
          tip=${tx('Leisure fare multiple', `1.00× = each route’s reference fare. The selected routes allow ${times(lo)} to ${times(hi)}.`, !useL && { warn: `Switch on “${FARE.yourL}” to change it.` })} /></div>
      <div class="col tight"><${Toggle} label=${FARE.yourB} checked=${useB} onChange=${setUseB} tip=${gloss('fareYourB', { note: 'Off: every selected route keeps its own business fare.' })} />
        <${NumberField} value=${pB} onChange=${setPB} min=${lo} max=${hi} step=${0.01} digits=${2} unit="×" disabled=${!useB}
          tip=${tx('Business fare multiple', `1.00× = each route’s business reference fare (twice the leisure one). The selected routes allow ${times(lo)} to ${times(hi)}.`, !useB && { warn: `Switch on “${FARE.yourB}” to change it.` })} /></div>
    </div>
    ${refL && html`<p class="muted small mt-2">For example ${pairCode(eg.a, eg.b)} (reference fare ${usd(refL)} leisure, ${usd(refL * 2)} business): your leisure fare ${usd(refL * clamp(pL, eg.bounds[0], eg.bounds[1]))}, your business fare ${usd(refL * 2 * clamp(pB, eg.bounds[0], eg.bounds[1]))} one way (now ${usd(refL * eg.pL)} and ${usd(refL * 2 * eg.pB)}).</p>`}
    ${tight > 0 && html`<div class="banner warn mt-3"><span class="ico">!</span><div>${plural('route', tight)} cannot take that fare under today's regulation and will be set to the nearest allowed value.</div></div>`}
    <div class="mt-3"><${Toggle} label="Take these routes off auto-pricing" checked=${manual} onChange=${setManual} tip=${gloss('depPricing', 'Left on auto-pricing, the deputy moves these fares again next month.', { note: 'Auto-pricing can be switched back on at any time, per route or for a selection.' })} /></div>
  <//>`;
}

// ---------------------------------------------------------------------------------------------------
// the table
// ---------------------------------------------------------------------------------------------------
const RouteTable = memo(RouteTableView, (a, b) => a.store.game === b.store.game && a.usage === b.usage && a.openId === b.openId && a.losing === b.losing);
function RouteTableView({ store, usage, openId, losing }) {
  const st = store.game, me = store.me, g = st.game;
  const [f, setF] = useState({ station: '', result: losing ? 'loss' : 'all', rivals: false, regional: false, q: '' });
  useEffect(() => { if (losing) setF((x) => (x.result === 'loss' ? x : { ...x, result: 'loss' })); }, [losing]); // #/…/routes/losing (Home's "Show losing routes")
  const [busy, setBusy] = useState(null);
  const [fareRows, setFareRows] = useState(null);
  const cap = st.world?.rm?.lf;
  const codes = useCodeMode(); // route labels, the station filter and the sort order follow the IATA / ICAO preference

  const rows = useMemo(() => (me.routes || []).map((r) => {
    const s = r.stat || {}, use = usage.get(pairKey(r.a, r.b));
    const mainW = use ? sum([...use.models.values()]) : 0, regW = sum(r.reg, (x) => x.freq);
    const hist = (r.hist || []).slice(-12);
    return { ...r, s, mainW, regW, freqNow: mainW + regW, live: !!r.stat && !s.idle, lf: r.stat && !s.idle ? s.lf : null, profit: r.stat && !s.idle ? s.profit : null,
      cities: `${airport(r.a)?.city || ''} ${airport(r.b)?.city || ''}`.toLowerCase(), codes: `${apSearch(r.a)} ${apSearch(r.b)}`, hP: hist.map((h) => h.profit), hL: hist.map((h) => h.lf) };
  }), [me.routes, usage]);

  const stations = useMemo(() => {
    const n = new Map();
    for (const r of me.routes || []) for (const e of [r.a, r.b]) n.set(e, (n.get(e) || 0) + 1);
    return [...n.entries()].sort((x, y) => rankOf(me, y[0]) - rankOf(me, x[0]) || y[1] - x[1]).map(([id, c]) => ({ value: id, label: `${apCode(id)} · ${airport(id)?.city || ''} (${c})` }));
  }, [me.routes, me.stations, codes]);

  const shown = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    return rows.filter((r) => (!f.station || r.a === f.station || r.b === f.station)
      && (f.result === 'all' || (f.result === 'profit' ? r.profit > 0 : r.profit != null && r.profit < 0))
      && (!f.rivals || r.s.competitors > 0) && (!f.regional || r.reg.length > 0)
      && (!q || r.codes.includes(q) || r.cities.includes(q))); // IATA and ICAO codes both match, whichever is on screen
  }, [rows, f]);

  const bump = async (r, dir) => {
    setBusy(r.id);
    if (r.mainW === 0 && r.reg.length) { // regional-only route: move its biggest line by a daily round trip
      const top = r.reg.slice().sort((x, y) => y.freq - x.freq)[0];
      const reg = r.reg.map((x) => (x === top ? { ...x, freq: x.freq + 7 * dir } : x)).filter((x) => x.freq > 0);
      await store.act({ type: 'routeSet', routeId: r.id, reg });
    } else await store.act({ type: dir > 0 ? 'rtAdd' : 'rtRemove', a: r.a, b: r.b, n: 1 });
    setBusy(null);
  };

  const columns = useMemo(() => {
    // texts that are the same on every row are built once, not per cell
    const flagTip = { autoOn: gloss('depPricing', ['This route', 'on: the deputy sets both fares']), autoOff: gloss('depPricing', ['This route', 'off: fares stay where you set them']),
      lfOn: gloss('depLf', ['This route', 'on: it may add or cut a daily round trip']), lfOff: gloss('depLf', ['This route', 'off: frequencies are left alone']) };
    const lastMonth = rows.some((r) => r.live) ? dateOf(g.t - 1) : 'the first month, once it has run';
    return [
    { key: 'pair', label: 'Route', tip: tx('Route', 'An airport pair, flown in both directions. One row per pair, whichever aircraft and regional lines fly it.', { note: 'Click a row for its market, result, fares, history and the reasons behind them.' }),
      sort: (r) => apCode(r.a) + apCode(r.b), render: (r) => html`<span data-tip=${tx(`${airport(r.a)?.city || r.a} – ${airport(r.b)?.city || r.b}`, ['Distance', `${num(r.d)} mi`], ['Flown since', dateOf(r.openT)], r.rightsAt && ['Uses bilateral rights at', apCode(r.rightsAt)], { note: 'Click to open the route.' })}><${Pair} a=${r.a} b=${r.b} /></span>` },
    { key: 'd', label: 'Miles', align: 'right', format: (v) => num(v), tip: tx('Miles', 'Great-circle distance in statute miles. The reference fare, block time and fuel burn follow it; yield falls as it grows.') },
    { key: 'freqNow', label: 'Wkly RT', align: 'right', tip: tx('Weekly round trips', 'In today’s timetable: your own aircraft plus regional lines. 7 = one a day.', '− / + remove or add one daily round trip; the scheduler assigns the aircraft and the time.', SCARCE_NOTE, { note: 'Undo with the opposite button.' }),
      render: (r) => { const regOnly = r.mainW === 0 && r.reg.length > 0, pc = pairCode(r.a, r.b);
        return html`<span class="rc-freq"><button type="button" class="btn sm icon ghost" aria-label=${`Remove a daily round trip on ${pc}`} disabled=${busy === r.id || r.freqNow <= 0}
          data-tip=${r.freqNow <= 0 ? tx(null, { warn: `Nothing is scheduled on ${pc}: there is no flight to remove.` }) : busy === r.id ? tx(null, { warn: 'Working on the last change…' }) : removeTip(regOnly ? `Takes 7 weekly round trips off the biggest regional line on ${pc}.` : `Takes one round trip a day off ${pc}.`)} onClick=${() => bump(r, -1)}>−</button>
        <span class="n">${num(r.freqNow)}</span><button type="button" class="btn sm icon ghost" aria-label=${`Add a daily round trip on ${pc}`} disabled=${busy === r.id}
          data-tip=${busy === r.id ? tx(null, { warn: 'Working on the last change…' }) : regOnly ? tx('Add a daily round trip', `Adds 7 weekly round trips to the biggest regional line on ${pc}: partner aircraft, none of yours.`, { note: 'Undo with −.' }) : addTip(`One more round trip a day on ${pc}.`)} onClick=${() => bump(r, 1)}>+</button></span>`; } },
    { key: 'seats', label: 'Seats', align: 'right', tip: tx('Seats', 'Average seats per flight last month, your aircraft and regional lines together. Cabin layouts change it (Fleet › Cabins).'), sort: (r) => r.s.seats, render: (r) => (r.live ? num(r.s.seats) : '—') },
    { key: 'pax', label: 'Pax', align: 'right', tip: tx('Passengers', `Carried on this route in ${lastMonth}, both directions: local travellers plus those connecting through your hubs.`), sort: (r) => r.s.pax,
      render: (r) => (r.live ? html`<span data-tip=${tx('Passengers', ['Carried', num(r.s.pax)], ['Connecting via your hubs', `${num(r.s.conn || 0)} (${pct((r.s.conn || 0) / Math.max(1, r.s.pax))})`], r.s.beyond > 0 && ['Beyond-gateway (alliance)', num(r.s.beyond)], ['Business travellers', num(r.s.paxB)], ['Wanted to fly', num(r.s.dmd)], ['Seats to sell', num(r.s.cap)])}>${num(r.s.pax)}</span>` : '—') },
    { key: 'lf', label: 'Load', tip: gloss('lf', { note: 'The tick on each bar is the ceiling. Sorts by load factor.' }), render: (r) => html`<${LfBar} value=${r.lf} cap=${cap} />` },
    { key: 'share', label: 'Share', tip: gloss('share', { note: 'Bar: you, then rival player airlines; the empty part is the Rest of Industry.' }), sort: (r) => (r.live ? r.s.share : null),
      render: (r) => (r.live && r.s.share != null ? html`<span data-tip=${tx('Local market last month', ['You', pct(r.s.share, 1)], ['Rival player airlines', pct(Math.max(0, 1 - r.s.share - r.s.roiShare), 1)], ['Rest of Industry', pct(r.s.roiShare, 1)])}><span class="rc-duo"><i style=${{ width: r.s.share * 100 + '%', background: me.color }}></i><i style=${{ width: Math.max(0, 1 - r.s.share - r.s.roiShare) * 100 + '%', background: 'var(--text-2)' }}></i></span>${pct(r.s.share)}</span>` : '—') },
    { key: 'rivals', label: 'Rivals', align: 'right', tip: tx('Rivals', 'Other player airlines that carried passengers between these two metro areas last month, nonstop or over a connection.', 'The Rest of Industry is not counted: it is in every market that is not an Essential Air Service town.'), sort: (r) => r.s.competitors, render: (r) => (r.live ? (r.s.competitors || html`<span class="muted">0</span>`) : '—') },
    { key: 'fareL', label: FARE.yourL, align: 'right', tip: gloss('fareYourL', 'Beside it: the multiple of the reference fare it is set to now.', { note: 'Sorts by the multiple.' }), sort: (r) => r.pL,
      render: (r) => html`<span class="rc-fare" data-tip=${tx(FARE.yourL, r.live && ['Charged last month', usd(r.s.fareL)], ['Set to now', `${times(r.pL)} reference`], r.bounds && ['Legal range today', `${times(r.bounds[0])} – ${times(r.bounds[1])}`], ['Set by', r.auto ? 'the pricing deputy' : 'you'])}>${r.live ? usd(r.s.fareL) : ''}<span class="x">${times(r.pL)}</span></span>` },
    { key: 'fareB', label: FARE.yourB, align: 'right', tip: gloss('fareYourB', 'Beside it: the multiple of the business reference fare it is posted at now.', { note: 'Sorts by the multiple.' }), sort: (r) => r.pB,
      render: (r) => html`<span class="rc-fare" data-tip=${tx(FARE.yourB, r.live && ['Paid on average last month', usd(r.s.fareB)], ['Posted now', `${times(r.pB)} reference`], r.bounds && ['Legal range today', `${times(r.bounds[0])} – ${times(r.bounds[1])}`], ['Set by', r.auto ? 'the pricing deputy' : 'you'])}>${r.live ? usd(r.s.fareB) : ''}<span class="x">${times(r.pB)}</span></span>` },
    { key: 'rev', label: 'Revenue', align: 'right', tip: tx('Revenue', `What the passengers on this route’s flights paid in ${lastMonth}: tickets, premium cabins and fees.`), sort: (r) => r.s.rev,
      render: (r) => (r.live ? html`<span data-tip=${tx('Revenue last month', ['Revenue', money(r.s.rev)], r.s.premRev > 0 && ['of which premium cabins', money(r.s.premRev)], r.s.pax > 0 && ['Per passenger', usd(r.s.rev / r.s.pax)], r.s.pax > 0 && r.d > 0 && ['Per passenger-mile (yield)', `${((r.s.rev / (r.s.pax * r.d)) * 100).toFixed(1)}¢`])}>${money(r.s.rev)}</span>` : '—') },
    { key: 'profit', label: 'Profit', align: 'right', tip: gloss('contribution', { note: `Figures are for ${lastMonth}. Sorts by it; the filter above keeps only losing routes.` }),
      render: (r) => (r.profit == null ? '—' : html`<span data-tip=${tx('Contribution profit last month', ['Revenue', money(r.s.rev)], ['Direct costs', money(-r.s.cost)], ['Aircraft ownership', money(-r.s.own)], ['Contribution', money(r.s.profit)], r.s.rev > 0 && ['Margin', pct(r.s.profit / r.s.rev, 1)], (r.subsidy || r.r?.subsidy) > 0 && ['Essential Air Service subsidy (not in the figures above)', money(r.subsidy || r.r?.subsidy)], (r.subsidy || r.r?.subsidy) > 0 && ['With the subsidy', money(r.s.profit + (r.subsidy || r.r?.subsidy))])}><${Money} value=${r.profit} />${(r.subsidy || r.r?.subsidy) > 0 && html` <span class="badge ok">+${money(r.subsidy || r.r?.subsidy)} EAS</span>`}</span>`) },
    { key: 'hP', label: 'Profit 12m', sort: false, class: 'rc-tight', tip: tx('Contribution profit, last 12 months', 'One point a month, oldest on the left; the dot is the latest month and the faint line is zero.'), render: (r) => html`<${Sparkline} data=${r.hP} width=${62} height=${20} />` },
    { key: 'hL', label: 'Load 12m', sort: false, class: 'rc-tight', tip: tx('Load factor, last 12 months', 'One point a month, oldest on the left. It dips for the first months of a new route and after a round trip is added.'), render: (r) => html`<${Sparkline} data=${r.hL} width=${62} height=${20} zero=${false} />` },
    { key: 'flags', label: 'Flags', tip: tx('Flags', ['A', 'auto-pricing'], ['LF', 'load-factor rule'], ['R', 'regional partner flights'], ['full', 'demand was turned away'], ['new', 'demand still building'], { note: 'A and LF are faint when switched off. Hover a flag for what it means here.' }),
      sort: (r) => (r.auto ? 1 : 0) + (r.lfRule ? 2 : 0) + (r.reg.length ? 4 : 0),
      render: (r) => html`<span class=${cx('rc-flag', !r.auto && 'off')} data-tip=${r.auto ? flagTip.autoOn : flagTip.autoOff}>A</span><span class=${cx('rc-flag', !r.lfRule && 'off')} data-tip=${r.lfRule ? flagTip.lfOn : flagTip.lfOff}>LF</span>${r.reg.length > 0 && html`<span class="rc-flag reg" data-tip=${tx('Regional partner flights', ...r.reg.map((x) => [`${x.model.slice(1)}-seat line`, `${num(x.freq)} round trips a week`]), { note: 'No aircraft, crews or maintenance of your own: a rate per block hour plus fuel.' })}>R</span>`}${r.live && r.s.dmd > r.s.cap * 1.03 && html`<span class="rc-flag full" data-tip=${gloss('spill', ['Wanted to fly', num(r.s.dmd)], ['Seats to sell', num(r.s.cap)], ['Could not get a seat', num(r.s.dmd - r.s.cap)])}>full</span>`}${g.t - r.openT < K.rampMonths && html`<span class="rc-flag" data-tip=${rampTip(g, r)}>new</span>`}` },
    ]; }, [busy, cap, me.color, g.t, codes, rows]);

  const footer = useMemo(() => {
    const live = shown.filter((r) => r.live);
    const asm = sum(live, (r) => r.s.seats * r.s.freq * K.weeks * 2 * r.d), rpm = sum(live, (r) => r.s.pax * r.d), profit = sum(live, (r) => r.s.profit);
    return { pair: `${plural('route', shown.length)}`, freqNow: num(sum(shown, (r) => r.freqNow)), pax: num(sum(live, (r) => r.s.pax)), lf: asm > 0 ? pct(rpm / asm) : '', rev: money(sum(live, (r) => r.s.rev)),
      profit: html`<${Money} value=${profit} />`, d: '', seats: '', share: '', rivals: '', fareL: '', fareB: '', hP: '', hL: '', flags: '' };
  }, [shown]);

  const setAll = (rs, patch, clear) => store.act({ type: 'routeSet', ids: rs.map((r) => r.id), ...patch }).then((x) => { if (x.ok) clear(); });
  const close = async (rs, clear) => {
    if (!(await confirmDialog({ title: `Close ${plural('route', rs.length)}?`, text: `${rs.slice(0, 8).map((r) => pairCode(r.a, r.b)).join(', ')}${rs.length > 8 ? '…' : ''} will be removed from every aircraft timetable and their regional flying ends. Aircraft that flew them are left with shorter days or become spares.`, confirmLabel: 'Close routes', danger: true }))) return;
    const x = await store.act({ type: 'routeClose', ids: rs.map((r) => r.id) });
    if (x.ok) clear();
  };
  const nAuto = rows.filter((r) => r.auto).length;
  if (!rows.length) return html`<${Panel} title="Routes">
    <${EmptyState} title="No routes yet" text="A route appears here as soon as an aircraft timetable or a regional line flies it. Plan one with the real demand model, or build timetables on the Schedule screen."
      action=${html`<div class="row"><${Btn} kind="primary" onClick=${() => go('routes', 'plan')}>Plan a route<//><${Btn} onClick=${() => go('schedule')}>Open Schedule<//></div>`} /><//>`;
  return html`<${Panel} title="Routes" sub=${`${plural('route', rows.length)} · ${num(sum(rows, (r) => r.freqNow))} weekly round trips · ${nAuto} on auto-pricing`} flush=${true}
    tip=${tx('Routes', 'Every airport pair your timetables or regional lines fly, with last month’s result.', 'Tick rows to set fares, switch deputies or close several at once; click a row to open it.')}
    actions=${html`<${Btn} kind="primary" small=${true} tip=${planTip()} tipPos="left" onClick=${() => go('routes', 'plan')}>Plan a route<//>`}>
    <div class="rc-bar">
      <${SearchBox} placeholder="Search code or city" label="Search routes" tip="Matches either end of a route by IATA code, ICAO code or city name." onChange=${(q) => setF((x) => (x.q === q ? x : { ...x, q }))} />
      <${Select} small=${true} aria-label="Station" value=${f.station} options=${[{ value: '', label: 'All stations' }, ...stations]} onChange=${(v) => setF({ ...f, station: v || '' })}
        tip=${tx('Station filter', 'Only routes that touch this airport. Hubs come first, then focus cities; the number is how many routes each has.')} />
      <${Select} small=${true} aria-label="Result" value=${f.result} options=${[{ value: 'all', label: 'Profitable and losing' }, { value: 'profit', label: 'Profitable' }, { value: 'loss', label: 'Losing money' }]} onChange=${(v) => setF({ ...f, result: v })}
        tip=${tx('Result filter', 'By last month’s contribution profit: revenue − direct costs − aircraft ownership.', 'A route can lose money on its own and still feed profitable connections: check “Connecting” on the route before closing it.')} />
      <${Toggle} label="Has rivals" checked=${f.rivals} onChange=${(v) => setF({ ...f, rivals: v })} tip="Only routes where another player airline carried passengers last month." />
      <${Toggle} label="Regional" checked=${f.regional} onChange=${(v) => setF({ ...f, regional: v })} tip="Only routes with regional partner lines." />
      <span class="spacer"></span>
      <span class="muted small">Figures are for ${rows.some((r) => r.live) ? dateOf(g.t - 1) : 'the first month, once it has run'}</span>
    </div>
    <${DataTable} rows=${shown} columns=${columns} footer=${footer} selectable=${true} activeKey=${openId} defaultSort=${{ key: 'profit', dir: 'desc' }}
      onRowClick=${(r) => go('routes', r.id)} empty="No route matches the filters."
      toolbar=${(rs, clear) => html`
        <${Btn} small=${true} tip=${tx('Set fares…', `One leisure and/or business multiple for the ${plural('selected route', rs.length)}, each held inside its own legal range.`, { note: 'Opens a dialog; nothing changes until you confirm there.' })} onClick=${() => setFareRows({ rows: rs, clear })}>Set fares…<//>
        <${MenuBtn} small=${true} label="Auto-pricing ▾" tip=${gloss('depPricing', { note: `Switch it on or off for the ${plural('selected route', rs.length)}. Free, either way, at any time.` })}
          items=${[{ label: 'On: the pricing deputy sets fares', tip: 'From next month the deputy moves both fares on these routes around your price position.', onClick: () => setAll(rs, { auto: true }, clear) }, { label: 'Off: keep fares where they are', tip: 'The fares stay at today’s multiples until you change them.', onClick: () => setAll(rs, { auto: false }, clear) }]} />
        <${MenuBtn} small=${true} label="Load-factor rule ▾" tip=${gloss('depLf', { note: `Switch it on or off for the ${plural('selected route', rs.length)}. Free, either way, at any time.` })}
          items=${[{ label: 'On: may add or cut flights', tip: 'The deputy may add a daily round trip where demand is turned away at a profit, or cut one on a thin, losing route.', onClick: () => setAll(rs, { lfRule: true }, clear) }, { label: 'Off: leave frequencies alone', tip: 'Only you change the frequency of these routes.', onClick: () => setAll(rs, { lfRule: false }, clear) }]} />
        <${Btn} small=${true} kind="danger" tip=${closeTip(rs.length)} onClick=${() => close(rs, clear)}>Close…<//>`} />
    ${fareRows && html`<${FareModal} store=${store} rows=${fareRows.rows} done=${fareRows.clear} onClose=${() => setFareRows(null)} />`}
  <//>`;
}

// ---------------------------------------------------------------------------------------------------
// pieces shared by the route panel and the planner
// ---------------------------------------------------------------------------------------------------
/** the three kinds of passenger on a route, with what each means */
const PAX_PARTS = (local, s) => [
  { label: 'Local', note: 'this city pair', value: local, color: 'var(--s1)', tip: 'Travellers going only between these two cities.' },
  { label: 'Connecting', note: 'via your hubs', value: s.conn, color: 'var(--s2)', tip: 'Travellers changing planes at one of your hubs or focus cities. They also fill your other flights, so a route can be worth more than its own result.' },
  { label: 'Beyond-gateway', note: 'alliance feed', value: s.beyond, color: 'var(--s3)', tip: 'Travellers your alliance feeds through its hub at the foreign end.' }];
function CostWaterfall({ s, hasReg, title }) {
  const steps = [{ label: 'Revenue', value: s.rev, total: true, note: 'tickets, premium cabins and fees on this route' },
    { label: 'Fuel', value: -s.fuel, note: 'fuel burned here at the month’s price' }, { label: 'Crews', value: -s.crew, note: 'pilots and cabin crew for the hours flown' },
    { label: 'Maintenance', value: -s.maint, note: 'per block hour, by type, age and your spend' }, { label: 'Airport fees', value: -s.airport, note: 'landing and terminal charges at both ends' },
    { label: hasReg ? 'Service & regional' : 'Onboard service', value: -s.svc, note: hasReg ? 'catering plus the regional partner\'s rate' : 'meals, drinks and entertainment per passenger' }, { label: 'Sales & distribution', value: -s.distc, note: 'commissions and booking fees on what was sold' },
    { label: 'Before aircraft', total: true, note: 'revenue less the direct costs above' }, { label: 'Aircraft ownership', value: -s.own, note: 'lease rent or capital cost of the aircraft time this route ties up' }, { label: 'Contribution', value: s.profit, total: true, note: 'toward stations, hubs, head office and profit' }];
  return html`<${Waterfall} steps=${steps} title=${title} />`;
}

// ---------------------------------------------------------------------------------------------------
// route panel tabs
// ---------------------------------------------------------------------------------------------------
/** the four fares of a route under their one name each (see FARE in _rcpf.js): yours, the reference, the Rest of Industry's */
function FareFacts({ r, m }) {
  const s = r.stat, live = !!s && !s.idle;
  const refL = m?.refL ?? null, refB = m?.refB ?? (refL != null ? refL * 2 : null);
  const [lo, hi] = r.bounds || [0.45, 2.2], pL = clamp(r.pL, lo, hi), pB = clamp(r.pB, lo, hi);
  return html`<div class="rc-stats mb-3">
    <${Stat} label=${FARE.yourL} tip=${gloss('fareYourL', ['Set to now', `${times(pL)} reference`], ['Legal range today', `${times(lo)} – ${times(hi)}`], ['Set by', r.auto ? 'the pricing deputy' : 'you'])} value=${live ? usd(s.fareL) : refL != null ? usd(refL * pL) : times(pL)} sub=${`${live ? 'last month · ' : ''}set to ${times(pL)} reference${live && refL != null ? ` = ${usd(refL * pL)} now` : ''}`} />
    <${Stat} label=${FARE.yourB} tip=${gloss('fareYourB', ['Posted now', `${times(pB)} reference`], ['Legal range today', `${times(lo)} – ${times(hi)}`], ['Set by', r.auto ? 'the pricing deputy' : 'you'])} value=${live ? usd(s.fareB) : refB != null ? usd(refB * pB) : times(pB)} sub=${`${live ? 'average paid last month · ' : ''}set to ${times(pB)} reference${refB != null ? ` = ${usd(refB * pB)} posted` : ''}`} />
    <${Stat} label=${FARE.ref} tip=${gloss('fareRef', refL != null && ['This route, leisure', usd(refL)], refB != null && ['This route, business', usd(refB)])} value=${refL != null ? `${usd(refL)} / ${usd(refB)}` : '—'} sub="leisure / business, one way, this month" />
    <${Stat} label=${FARE.roi} tip=${gloss('fareRoi', m && !m.noRoi && m.roi != null && ['Its strength here', `${num(m.roi, 2)} of 1`], m?.noRoi && 'No industry service in this market: nobody to match your fare.')} value=${!m ? '—' : m.noRoi ? 'none' : `≤ ${usd(m.roiFareL ?? refL)}`} sub=${m?.noRoi ? 'no industry service here' : `leisure · it matches a cheaper nonstop down to ${times(K.roiMatchFloor)}`} />
  </div>`;
}

function Overview({ store, r, use, mk }) {
  const st = store.game, me = store.me, g = st.game, s = r.stat, S = store.staticData;
  const live = !!s && !s.idle;
  const m = mk.data;
  const real = m ? m.realB + m.realL : null;
  const minRwy = Math.min(airport(r.a)?.rwy ?? 2, airport(r.b)?.rwy ?? 2);
  const bump = (model, dir) => store.act({ type: dir > 0 ? 'rtAdd' : 'rtRemove', a: r.a, b: r.b, n: 1, model });
  const local = live ? Math.max(0, s.pax - (s.conn || 0) - (s.beyond || 0)) : 0;
  return html`<div>
    <div class="rc-sec"><h4>Flying now</h4><span class="muted">today's timetable</span></div>
    ${!(use?.models.size) && !r.reg.length ? html`<div class="banner warn"><span class="ico">!</span><div>No flights are scheduled on this route. Add a daily round trip, give it regional lines on the Fares & regional tab, or close it.
      <div class="row mt-2"><${Btn} small=${true} tip=${addTip(`One round trip a day on ${pairCode(r.a, r.b)} with an idle aircraft or one with room in its day.`)} onClick=${() => store.act({ type: 'rtAdd', a: r.a, b: r.b, n: 1 })}>Add a daily round trip<//></div></div></div>`
      : html`<div class="table-wrap"><table class="dt"><thead><tr><th>Aircraft</th>
        <th class="r has-tip" data-tip=${tx('Weekly round trips', 'From today’s tail timetables, by aircraft type: 7 = one a day. Regional lines are listed below your own aircraft.')}><span class="th-l">Weekly round trips</span></th>
        <th class="r has-tip" data-tip=${gloss('blockTime', ['Distance', `${num(r.d)} mi`])}><span class="th-l">Block time</span></th>
        <th class="has-tip" data-tip=${tx('Tails', 'The aircraft whose timetables include this route. Click a registration to open that aircraft’s day in the Network editor.')}><span class="th-l">Tails</span></th><th></th></tr></thead><tbody>
        ${[...(use?.models.entries() || [])].map(([model, wk]) => html`<tr key=${model}><td><span class="code">${model}</span> ${aircraftName(model)}</td><td class="r">${num(wk, wk % 1 ? 1 : 0)}</td><td class="r">${durMin(blockHours(r.d, aircraft(model)?.speed) * 60)}</td>
          <td class="wrap">${use.tails.filter((x) => x.model === model).map((x) => html`<a key=${x.id} class="code small" style="margin-right:8px" href=${`#/${g.id}/network/tail/${encodeURIComponent(x.id)}`} data-tip=${tx(`${x.reg} · ${aircraftName(x.model)}`, ['On this route', `${num(x.weekly, x.weekly % 1 ? 1 : 0)} round trips a week`], { note: 'Click to open its timetable.' })}>${x.reg}</a>`)}</td>
          <td class="r"><span class="btn-group"><${Btn} small=${true} icon=${true} aria-label="Remove a daily round trip" tipPos="left" tip=${removeTip(`Takes one ${aircraftName(model)} round trip a day off ${pairCode(r.a, r.b)}.`)} onClick=${() => bump(model, -1)}>−<//><${Btn} small=${true} icon=${true} aria-label="Add a daily round trip" tipPos="left" tip=${addTip(`One more ${aircraftName(model)} round trip a day on ${pairCode(r.a, r.b)}.`)} onClick=${() => bump(model, 1)}>+<//></span></td></tr>`)}
        ${r.reg.map((x) => { const cls = Number(x.model.slice(1)), type = regionalFor(cls, g.year, minRwy); return html`<tr key=${x.model}><td><${Badge} kind="info" tip=${gloss('regional', { note: 'Change the weekly round trips on the Fares & regional tab.' })}>Regional<//>${type?.name || `${cls}-seat aircraft`}</td><td class="r">${num(x.freq)}</td><td class="r">${type ? durMin(blockHours(r.d, type.speed) * 60) : '—'}</td><td class="muted">flown by ${me.pol?.regionalOwned ? 'your regional subsidiary' : 'contract partners'}</td><td></td></tr>`; })}
      </tbody></table></div>`}

    <div class="rc-sec"><h4>Fares</h4><span class="muted">one way · change them on the Fares & regional tab</span></div>
    <${FareFacts} r=${r} m=${m} />

    <div class="rc-sec"><h4>Market picture</h4><span class="muted">${airport(r.a)?.city} ↔ ${airport(r.b)?.city}, every airline, both directions${m ? '' : ''}</span></div>
    <${MarketPicture} mk=${mk} me=${me} />

    <div class="rc-sec"><h4>Your result</h4><span class="muted">${live ? dateOf((r.hist || []).at(-1)?.t ?? g.t - 1) : 'no month flown yet'}</span></div>
    ${!live ? html`<${EmptyState} title="No result yet" text="Passengers, load factor and the cost breakdown appear after this route has flown a month." />` : html`<div>
      <div class="rc-stats mb-3">
        <${Stat} label="Passengers" value=${num(s.pax)} sub=${`${num(s.freq, s.freq % 1 ? 1 : 0)} round trips a week × ${num(s.seats)} seats`}
          tip=${tx('Passengers', 'Carried on this route last month, both directions.', ['Local', num(local)], ['Connecting via your hubs', num(s.conn || 0)], s.beyond > 0 && ['Beyond-gateway (alliance)', num(s.beyond)], ['Business travellers', num(s.paxB)], ['Flights', `${num(s.freq, s.freq % 1 ? 1 : 0)} round trips a week`], ['Seats per flight', num(s.seats)])} />
        <${Stat} label="Load factor" value=${pct(s.lf, 1)} sub=${`sellable ceiling ${pct(st.world?.rm?.lf)}`} tip=${gloss('lf', lfVerdict(s.lf, st.world?.rm?.lf), ['This route, last month', pct(s.lf, 1)])} />
        <${Stat} label="Revenue" value=${money(s.rev)} sub=${s.premRev ? `${money(s.premRev)} from premium cabins` : undefined}
          tip=${tx('Revenue', 'What passengers on this route’s flights paid last month: tickets, premium cabins and fees.', s.premRev > 0 && ['Premium cabins', money(s.premRev)], s.pax > 0 && ['Per passenger', usd(s.rev / s.pax)], s.pax > 0 && r.d > 0 && ['Yield', `${((s.rev / (s.pax * r.d)) * 100).toFixed(1)}¢ a passenger-mile`])} />
        <${Stat} label="Contribution" value=${money(s.profit)} tone=${s.profit < 0 ? 'neg' : 'pos'} sub="after aircraft ownership"
          tip=${gloss('contribution', ['Revenue', money(s.rev)], ['Direct costs', money(-s.cost)], ['Aircraft ownership', money(-s.own)], ['Contribution', money(s.profit)])} />
        <${Stat} label="Local share" value=${pct(s.share)} sub=${`industry ${pct(s.roiShare)} · ${plural('rival', s.competitors || 0)}`}
          tip=${gloss('share', ['You', pct(s.share, 1)], ['Rival player airlines', `${pct(Math.max(0, 1 - s.share - s.roiShare), 1)} (${num(s.competitors || 0)})`], ['Rest of Industry', pct(s.roiShare, 1)])} />
      </div>
      <div class="grid">
        <div class="c5">
          <div class="chart-head"><span class="chart-title">Passengers by type</span></div>
          <${ShareBar} parts=${PAX_PARTS(local, s)} />
          <div class="chart-head mt-3"><span class="chart-title">By cabin</span><${Info} tip=${gloss('cabin', s.premRev > 0 && ['Premium-cabin revenue here', money(s.premRev)], { note: 'Layouts are set per aircraft or type on Fleet › Cabins.' })} /></div>
          <${ShareBar} parts=${[...['F', 'J', 'W'].map((k, i) => ({ label: CABIN[k], value: s.cabPax?.[k] || 0, color: `var(--s${4 + i})`, tip: 'Travellers who bought this cabin, capped by the seats fitted. They pay a premium over the fare they would otherwise have paid.' })), { label: 'Economy', value: Math.max(0, s.pax - (s.prem || 0)), color: ROI_COLOR, tip: 'Everyone not in a premium cabin.' }]} />
          <div class="chart-head mt-3"><span class="chart-title">Demand against seats</span><${Info} tip=${gloss('spill', ['Wanted to fly', num(s.dmd)], ['Seats to sell', num(s.cap)], ['Carried', num(s.pax)])} />
            <${Why} title="Spill"><div class="rc-note">Revenue management in this era fills at most ${pct(st.world?.rm?.lf)} of the seats over a month. When more people want to fly than that, business travellers are served first and the rest are turned away; about 55% of them look for another flight.</div><//></div>
          <${BarChart} horizontal=${true} table=${false} format=${num} data=${[{ label: 'Wanted to fly', value: s.dmd, color: 'var(--s-other)', note: 'at your fares, before anyone was turned away' }, { label: 'Seats to sell', value: s.cap, color: 'var(--s-other)', note: 'what revenue management can fill of the seats flown' }, { label: 'Carried', value: s.pax, note: 'passengers who flew' }]} />
          <p class="muted xs mt-1">${s.dmd > s.cap ? `About ${num(s.dmd - s.cap)} people could not get a seat: more frequency or bigger aircraft would carry them.` : `${pct(1 - s.dmd / Math.max(1, s.cap))} of the sellable seats found no taker.`}</p>
        </div>
        <div class="c7"><${CostWaterfall} s=${s} hasReg=${r.reg.length > 0} title="From revenue to contribution" /></div>
      </div>
    </div>`}
  </div>`;
}

function History({ store, r }) {
  const st = store.game, h = r.hist || [];
  if (h.length < 2) return html`<${EmptyState} title="Not enough history yet" text="Charts appear once the route has flown two months. Up to three years are kept." />`;
  const labels = h.map((x) => dateShort(x.t)), capNow = st.world?.rm?.lf;
  // the ceiling as it stood in each month (it rises with the era's booking technology), not today's figure drawn flat across the past
  const caps = h.map((x) => ceilingIn(store.staticData, yearOf(x.t)) ?? capNow ?? null), hasCap = caps.some((v) => v != null);
  const full = h.filter((x, i) => caps[i] != null && x.lf >= caps[i] - 0.03).length, lost = h.filter((x) => x.profit < 0).length;
  const perPax = h.map((x) => (x.pax > 0 ? x.rev / x.pax : null));
  const first = h[0], last = h[h.length - 1];
  const note = (text) => html`<p class="muted xs mt-1">${text}</p>`;
  return html`<div class="grid">
    <div class="c6"><${LineChart} title="Load factor against the era’s ceiling" height=${200} labels=${labels} format=${(v) => pct(v)} series=${[{ name: 'Load factor', data: h.map((x) => x.lf) }, hasCap && { name: 'Sellable ceiling', data: caps, muted: true, dashed: true }].filter(Boolean)} />
      ${note(hasCap ? html`<${Term} id="rm">Sellable ceiling<//>: the most revenue management could fill in each month. ${full ? `${plural('month', full)} of ${h.length} at the ceiling: demand was turned away then.` : `Never at the ceiling in these ${h.length} months: there was always room.`}` : 'Seats sold ÷ seats flown, month by month.')}</div>
    <div class="c6"><${LineChart} title="Contribution profit" height=${200} labels=${labels} format=${(v) => money(v)} zero=${true} area=${true} series=${[{ name: 'Profit', data: h.map((x) => x.profit) }]} />
      ${note(html`<${Term} id="contribution">Contribution<//>: revenue − direct costs − aircraft ownership. ${lost ? `${plural('losing month', lost)} of ${h.length}.` : `No losing month in these ${h.length}.`} ${money(sum(h, (x) => x.profit))} in all.`)}</div>
    <div class="c6"><${LineChart} title="Passengers" height=${200} labels=${labels} format=${(v) => num(v)} series=${[{ name: 'Passengers', data: h.map((x) => x.pax) }]} />
      ${note(`Carried each month, both directions, local and connecting. ${num(first.pax)} in ${dateOf(first.t)}, ${num(last.pax)} in ${dateOf(last.t)}. Seasons, added flights and aircraft size all move it.`)}</div>
    <div class="c6"><${LineChart} title="Revenue" height=${200} labels=${labels} format=${(v) => money(v)} series=${[{ name: 'Revenue', data: h.map((x) => x.rev) }]} />
      ${note('Tickets, premium cabins and fees on this route’s flights, in dollars of each month.')}</div>
    <div class="c6"><${LineChart} title="Revenue per passenger" height=${200} labels=${labels} format=${(v) => usd(v)} series=${[{ name: 'Revenue per passenger', data: perPax }]} />
      ${note(`Revenue ÷ passengers: the average of what everyone on board paid, one way. It shows fare changes and the mix of business, leisure and connecting travellers${r.d > 0 && last.pax > 0 ? `; ${dateOf(last.t)}: ${usd(last.rev / last.pax)}, a yield of ${((last.rev / (last.pax * r.d)) * 100).toFixed(1)}¢ a mile` : ''}.`)}</div>
    <div class="c6"><div class="banner info"><span class="ico">i</span><div><b>Market share is not kept month by month.</b> The game records passengers, load factor, revenue and profit for each route (three years), not who carried the rest of the market.
      This month’s split between you, rival airlines and the <${Term} id="roi">Rest of Industry<//> is on the “Market and result” tab.
      <div class="row mt-2"><${Btn} small=${true} onClick=${() => go('routes', r.id)}>Market and result<//><${Btn} small=${true} kind="ghost" onClick=${() => go('markets', r.a, r.b)}>Open the market<//></div></div></div></div>
  </div>`;
}

function Fares({ store, r, mk }) {
  const st = store.game, me = store.me, S = store.staticData, g = st.game;
  const [lo, hi] = r.bounds || [0.45, 2.2];
  const [pL, setPL] = useState(r.pL), [pB, setPB] = useState(r.pB);
  useEffect(() => { setPL(r.pL); setPB(r.pB); }, [r.id, r.pL, r.pB]);
  const refL = mk.data?.refL ?? (r.stat?.fareL && r.pL ? r.stat.fareL / r.pL : null), refB = refL != null ? refL * 2 : null;
  const dirty = Math.abs(pL - r.pL) > 0.004 || Math.abs(pB - r.pB) > 0.004;
  const fb = S?.params?.fareBeta || { biz: 1.25, leis: 3 };
  const bd = policy.buyDown(me.pol?.restrict ?? 0);
  const effB = (b, l) => b * (1 - bd) + l * 0.5 * bd;
  const dL = Math.exp(-fb.leis * (pL - r.pL)) - 1, dB = Math.exp(-fb.biz * (effB(pB, pL) - effB(r.pB, r.pL))) - 1;
  const regulated = hi < 2;
  const fmt = (ref) => (v) => `${times(v)}${ref ? ` · ${usd(ref * v)}` : ''}`;
  return html`<div>
    <div class="rc-sec"><h4>Fares</h4><span class="muted">one way · your fares are set as a multiple of the reference fare</span></div>
    <${FareFacts} r=${r} m=${mk.data} />
    <div class="rc-ctl">
      <div class="col loose">
        <${SliderField} label=${FARE.yourL} value=${pL} min=${lo} max=${hi} step=${0.01} format=${fmt(refL)} onInput=${setPL} onCommit=${setPL} ticks=${[times(lo), times(hi)]}
          tip=${gloss('fareYourL', ['In force', `${times(r.pL)}${refL ? ` · ${usd(refL * r.pL)}` : ''}`], ['Legal range today', `${times(lo)} – ${times(hi)}`], { note: 'Drag to try a fare: the effects are on the right. Nothing changes until “Set these fares”.' })} />
        <${SliderField} label=${`${FARE.yourB} (posted)`} value=${pB} min=${lo} max=${hi} step=${0.01} format=${fmt(refB)} onInput=${setPB} onCommit=${setPB} ticks=${[times(lo), times(hi)]}
          tip=${tx(`${FARE.yourB} (posted)`, 'The fare you publish for business travellers, as a multiple of the business reference fare (twice the leisure one).', `What they pay on average is lower: ${pct(bd)} of them buy the discount fare under your fare restrictions.`, ['In force', `${times(r.pB)}${refB ? ` · ${usd(refB * r.pB)}` : ''}`], ['Legal range today', `${times(lo)} – ${times(hi)}`], { note: 'Nothing changes until “Set these fares”.' })} />
        <div class="row">
          <${Btn} kind="primary" disabled=${!dirty} tip=${!dirty ? tx(null, { warn: 'Move a fare slider first: these are the fares already in force.' }) : tx('Set these fares', `Leisure ${times(pL)}${refL ? ` (${usd(refL * pL)})` : ''}, business ${times(pB)}${refB ? ` (${usd(refB * pB)})` : ''}, from the month now running.`, r.auto ? 'Auto-pricing is switched off for this route, or the deputy would move them again next month.' : null, { note: 'Costs nothing. Undo by setting the old fares or switching auto-pricing back on.' })}
            onClick=${() => store.act({ type: 'routeSet', routeId: r.id, pL, pB, auto: false })}>Set these fares<//>
          ${dirty && html`<${Btn} kind="ghost" tip="Put the sliders back on the fares in force. Nothing was sent." onClick=${() => { setPL(r.pL); setPB(r.pB); }}>Reset<//>`}
        </div>
        <div class="col">
          <${Toggle} label="Auto-pricing: the pricing deputy sets both fares every month" checked=${r.auto} onChange=${(v) => store.act({ type: 'routeSet', routeId: r.id, auto: v })}
            tip=${gloss('depPricing', ['This route', r.auto ? 'on' : 'off: fares stay where you set them'], ['The deputy, airline-wide', me.pol?.deputies?.pricing ? 'on' : 'off (Commercial › Deputies)'], { note: 'Free to switch either way at any time; it acts when the month runs.' })} />
          <${Toggle} label="Load-factor rule may add or cut flights on this route" checked=${r.lfRule} onChange=${(v) => store.act({ type: 'routeSet', routeId: r.id, lfRule: v })}
            tip=${gloss('depLf', 'It waits for three months of results and changes a route at most once every three months.', ['This route', r.lfRule ? 'allowed' : 'off: only you change its frequency'], ['The deputy, airline-wide', me.pol?.deputies?.lfRule ? 'on' : 'off (Commercial › Deputies)'], { note: 'Free to switch either way at any time.' })} />
        </div>
      </div>
      <div class="side">
        <${Fx} label="Leisure travellers' appeal, against today's fare" value=${pct(dL, 0, { sign: true })} tone=${dL < -0.005 ? 'neg' : dL > 0.005 ? 'pos' : ''}
          tip=${tx('Leisure appeal', 'How much more or less attractive your flights become to leisure travellers at the fare on the slider, against the fare in force.', ['Rule', `exp(−${fb.leis} × change in the multiple) − 1`], ['Slider', times(pL)], ['In force', times(r.pL)], { note: 'Appeal is not passengers: rivals, the Rest of Industry and your seats decide how much of it you carry.' })} note=${`They are price-sensitive: each 0.10× on the fare moves your appeal by about ${pct(1 - Math.exp(-fb.leis * 0.1))}.`} />
        <${Fx} label="Business travellers' appeal, against today's fare" value=${pct(dB, 0, { sign: true })} tone=${dB < -0.005 ? 'neg' : dB > 0.005 ? 'pos' : ''}
          tip=${gloss('restrict', ['Your fare restrictions', pct(me.pol?.restrict)], ['Business travellers buying the discount fare', pct(bd)], ['They pay on average', refB ? usd(refL * 2 * effB(pB, pL)) : times(effB(pB, pL))], { note: 'Restrictions are set for the whole airline on Commercial › Pricing.' })}
          note=${`Less price-sensitive (about ${pct(1 - Math.exp(-fb.biz * 0.1))} per 0.10×). With your fare restrictions at ${pct(me.pol?.restrict)}, ${pct(bd)} of them manage to buy the discount fare, so they pay ${refB ? usd(refL * 2 * effB(pB, pL)) : times(effB(pB, pL))} on average.`} />
        <${Fx} label="Legal range today" value=${`${times(lo)} – ${times(hi)}`}
          tip=${tx('Legal range', 'The lowest and highest multiple of the reference fare the era’s regulation allows on this route. The sliders and the pricing deputy stay inside it.', refL && ['In dollars, leisure', `${usd(refL * lo)} – ${usd(refL * hi)}`], refB && ['In dollars, business', `${usd(refB * lo)} – ${usd(refB * hi)}`])} note=${regulated ? 'Fares on this route are still regulated: the range widens when the market is deregulated.' : 'Deregulated: any fare the market will bear.'} />
        <p class="rc-note mt-2">${r.auto ? 'Auto-pricing is on: setting fares here switches it off for this route. ' : ''}Appeal is not passengers: what you carry also depends on rivals, the Rest of Industry (it matches a cheaper nonstop down to ${times(K.roiMatchFloor)} and returns when average fares pass about ${times(K.roiReentryFrom)}) and the seats you have.</p>
        <${Why} label="formula" title="Fare in the choice model"><div class="rc-note">Each traveller weighs every option in the market. Fare enters in a straight line, so there is always a best price somewhere in the middle.</div>
          <${Formula}>utility = −β × (fare ÷ reference − 1) + …${'\n'}β = ${fb.leis} leisure, ${fb.biz} business${'\n'}business fare paid = B × (1 − buy-down) + L × 0.5 × buy-down${'\n'}buy-down = 0.85 × (1 − restrictions)<//><//>
      </div>
    </div>
    <${RegionalEditor} store=${store} r=${r} />
  </div>`;
}

function RegionalEditor({ store, r }) {
  const st = store.game, me = store.me, S = store.staticData, g = st.game;
  const cur = () => Object.fromEntries(REG_CLASSES.map((c) => [c, r.reg.find((x) => x.model === 'R' + c)?.freq || 0]));
  const [freq, setFreq] = useState(cur);
  useEffect(() => { setFreq(cur()); }, [r.id, JSON.stringify(r.reg)]);
  const A = airport(r.a), B = airport(r.b), minRwy = Math.min(A?.rwy ?? 2, B?.rwy ?? 2);
  const pilots = me.labor?.pilots || {}, scope = S?.scope?.[pilots.scope ?? 0];
  const touches = rankOf(me, r.a) > 0 || rankOf(me, r.b) > 0;
  const c = (st.world?.cpi || 1) * prodIdx(g.t) * (me.pol?.regionalOwned ? K.regionalOwnedDisc : 1);
  const lines = REG_CLASSES.map((cls) => {
    const type = regionalFor(cls, g.year, minRwy), lim = regLimit(S, cls, type);
    const why = !type ? (minRwy < 2 ? 'no aircraft of this size can use the runway' : 'no aircraft of this size exists yet')
      : r.d > lim ? `beyond its ${num(lim)}-mile stage limit` : r.d * K.nmPerMi * 1.05 > type.range ? 'out of range' : pilots.union && scope && cls > scope.maxCls ? `the pilot scope clause allows up to ${scope.maxCls} seats` : null;
    return { cls, type, lim, why, trip: type ? 2 * blockHours(r.d, type.speed) * type.costHr * c : null };
  });
  const dirty = REG_CLASSES.some((cls) => (freq[cls] || 0) !== (r.reg.find((x) => x.model === 'R' + cls)?.freq || 0));
  const save = () => store.act({ type: 'routeSet', routeId: r.id, reg: REG_CLASSES.filter((cls) => freq[cls] > 0).map((cls) => ({ model: 'R' + cls, freq: Math.round(freq[cls]) })) });
  return html`<div>
    <div class="rc-sec"><h4>Regional lines</h4><${Info} tip=${gloss('regional', ['Added this quarter', `${num(me.regionalAdds || 0, 1)} of 8 aircraft-equivalents`])} /><span class="muted">partner aircraft by seat class: no tails, crews or maintenance of your own</span></div>
    ${!touches && html`<div class="banner warn mb-3"><span class="ico">!</span><div>Regional flying must touch one of your hubs or focus cities. Neither ${apCode(r.a)} nor ${apCode(r.b)} is one.</div></div>`}
    <div class="rc-ctl">
      <div>
        <div class="rc-reg">
          <span class="muted xs">Seats</span><span class="muted xs">Aircraft in ${g.year}</span><span class="muted xs">Weekly round trips</span>
          ${lines.map((l) => html`
            <b class="num" key=${'c' + l.cls}>${l.cls}</b>
            <span key=${'t' + l.cls} class=${cx(l.why && 'dis')}>${l.type ? l.type.name : '—'}${l.why ? html`<span class="d xs"> · ${l.why}</span>` : html`<span class="muted xs"> · ${l.type.jet ? 'jet' : 'turboprop'}, to ${num(l.lim)} mi · ≈ ${usd(l.trip)} a round trip plus fuel</span>`}</span>
            <${NumberField} key=${'f' + l.cls} small=${true} value=${freq[l.cls]} min=${0} max=${140} step=${7} disabled=${(!!l.why && !(freq[l.cls] > 0)) || !touches} onChange=${(v) => setFreq({ ...freq, [l.cls]: v })} unit="/wk"
              tip=${!touches ? tx(null, { warn: `Regional flying must touch one of your hubs or focus cities; neither ${apCode(r.a)} nor ${apCode(r.b)} is one.` }) : l.why && !(freq[l.cls] > 0) ? tx(`${l.cls}-seat line`, { warn: `Not available on this route: ${l.why}.` })
                : tx(`${l.cls}-seat regional line`, `Weekly round trips flown by ${me.pol?.regionalOwned ? 'your regional subsidiary' : 'contract partners'}${l.type ? ` with the ${l.type.name}` : ''}. 7 = one a day; 0 ends the line.`, l.why && { warn: `No longer allowed here (${l.why}): it can only be reduced.` },
                  l.trip != null && ['A round trip costs', `≈ ${usd(l.trip)} plus fuel`], l.lim != null && ['Stage limit', `${num(l.lim)} mi`], ['Flying now', `${num(r.reg.find((x) => x.model === 'R' + l.cls)?.freq || 0)} a week`], { note: 'Nothing changes until “Save regional lines”.' })} />`)}
        </div>
        <div class="row mt-3"><${Btn} kind="primary" disabled=${!dirty} tip=${!dirty ? tx(null, { warn: 'Change a weekly figure first: these are the lines already flying.' }) : tx('Save regional lines', 'Partners fly the new weekly round trips from the month now running; times are spread through the day or fitted to your banks.', 'You pay a rate per block hour plus fuel: no aircraft, crews or maintenance of your own.', { note: 'Change it again at any time. Partners add at most 8 aircraft-equivalents of flying a quarter.' })} onClick=${save}>Save regional lines<//>${dirty && html`<${Btn} kind="ghost" tip="Back to the lines already flying. Nothing was sent." onClick=${() => setFreq(cur())}>Reset<//>`}</div>
      </div>
      <div class="side">
        <${Fx} label="Pilot scope clause" value=${pilots.union ? `level ${(pilots.scope ?? 0) + 1} of ${S?.scope?.length || 4}` : 'no union'}
          tip=${tx('Scope clause', 'Your pilots’ contract limits how big regional aircraft may be and how much of your block hours they may fly.', ...(S?.scope || []).map((x, i) => [`Level ${i + 1}${pilots.union && (pilots.scope ?? 0) === i ? ' (yours)' : ''}`, x.label]), { note: pilots.union ? 'A wider scope is bought in a pilot negotiation: the union wants about 3 points more raise for each step (People › Pilots).' : 'No pilot union: no limit applies.' })} note=${pilots.union ? `${scope?.label || ''}. Asking for scope relief in the next pilot contract raises the limit.` : 'Without a pilot union there is no limit on regional flying.'} />
        <${Fx} label="Who flies it" value=${me.pol?.regionalOwned ? 'Your subsidiary' : 'Contract carriers'}
          tip=${tx('Who flies your regional lines', ['Contract carriers', 'published rate; keep flying through your strikes'], ['Wholly-owned subsidiary', `rate ${pct(1 - K.regionalOwnedDisc)} lower; ${money(K.regionalOwnedSetup * (st.world?.cpi || 1))} to set up, about ${money(K.regionalOwnedFixed * (st.world?.cpi || 1))} a month; stops when your pilots strike`], { note: 'Chosen for the whole airline on Commercial › Regional.' })} note=${me.pol?.regionalOwned ? `Rate ${pct(1 - K.regionalOwnedDisc)} lower; it stops flying when your pilots strike.` : 'They keep flying through your strikes. A wholly-owned subsidiary is cheaper per hour (Commercial › Regional).'} />
        <p class="rc-note mt-2">Times are spread through the day, or fitted to the banks at a banked hub. Partners can add at most 8 aircraft-worth of flying a quarter (${num(me.regionalAdds || 0, 1)} used). Turboprops put travellers off on longer hops; the load-factor rule may move a regional line by a daily flight.</p>
      </div>
    </div>
  </div>`;
}

function WhyTab({ store, r, mk }) {
  const st = store.game, me = store.me, S = store.staticData, g = st.game, s = r.stat, m = mk.data;
  if (!s || s.idle) return html`<${EmptyState} title="Nothing to explain yet" text="The breakdown needs a month of results on this route." />`;
  const fb = S?.params?.fareBeta || { biz: 1.25, leis: 3 }, qb = S?.params?.freqBeta || { biz: 1.15, leis: 0.95 };
  const refL = m?.refL ?? (r.pL ? s.fareL / r.pL : null);
  const mL = refL ? s.fareL / refL : r.pL, mB = refL ? s.fareB / (refL * 2) : r.pB;
  const real = m ? m.realB + m.realL : null;
  const bs = m && real > 0 ? m.realB / real : bizShareOf(r.a, r.b) ?? 0.3;
  const roiDaily = real != null && !m.noRoi ? Math.max(real / (K.weeks * 2 * K.roiPaxPerFlight), K.roiMinFreq) / 7 : null;
  const myDaily = Math.max(s.freq, 0.5) / 7, ref = roiDaily ?? 1;
  // every fee together (bag, seat selection, carry-on): how much dearer or cheaper the fare looks against what other airlines charge this year
  const feeL = policy.feeBias(me.pol || {}, g.t, 'L') - 1, feeB = policy.feeBias(me.pol || {}, g.t, 'B') - 1;
  const restrict = me.pol?.restrict ?? 0, morale = me.labor?.staff?.morale ?? 50;
  const age = g.t - r.openT, ramp = age >= K.rampMonths ? 1 : K.rampStart + (1 - K.rampStart) * (Math.max(0, age) / K.rampMonths);
  const T = [
    { label: 'Fares vs reference', biz: -fb.biz * (mB - 1), leis: -fb.leis * (mL - 1), note: `leisure ${times(mL)}, business ${times(mB)} paid on average` },
    { label: `Frequency vs ${roiDaily != null ? 'industry' : 'one a day'}`, biz: qb.biz * Math.log(myDaily / ref), leis: qb.leis * Math.log(myDaily / ref), note: `${num(myDaily, 1)} a day against ${num(ref, 1)}` },
    { label: 'Service score', biz: K.serviceBeta.biz * (me.service - 3), leis: K.serviceBeta.leis * (me.service - 3), note: `${num(me.service, 2)} against a neutral 3` },
    { label: 'On-time record', biz: K.ontimeBeta.biz * (me.ontime - 0.8), leis: K.ontimeBeta.leis * (me.ontime - 0.8), note: `${pct(me.ontime, 1)} against 80%` },
    { label: 'Reputation', biz: K.repBeta.biz * (me.rep - 50), leis: K.repBeta.leis * (me.rep - 50), note: `${num(me.rep)} against 50` },
    { label: 'Staff morale', biz: Math.log(1 + (morale - 50) * 0.0015), leis: Math.log(1 + (morale - 50) * 0.0015), note: `Cabin & Ground morale ${num(morale)}` },
    restrict < 1 && { label: 'Flexible fare rules', biz: 0, leis: policy.leisureBonus(restrict), note: 'leisure travellers like fewer restrictions' },
    (Math.abs(feeL) > 0.0005 || Math.abs(feeB) > 0.0005) && { label: 'Fees and extras', biz: -fb.biz * mB * feeB, leis: -fb.leis * mL * feeL,
      note: `bag, seat and carry-on fees against what other airlines charge: the fare looks ${pct(Math.abs(feeL), 1)} ${feeL < 0 ? 'cheaper' : 'dearer'} to leisure travellers, ${pct(Math.abs(feeB), 1)} ${feeB < 0 ? 'cheaper' : 'dearer'} to business travellers` },
    ramp < 1 && { label: 'New route, still building', biz: Math.log(ramp), leis: Math.log(ramp), note: `month ${age + 1} of ${K.rampMonths}` },
  ].filter(Boolean).map((x) => ({ ...x, value: Math.exp(bs * x.biz + (1 - bs) * x.leis) - 1 }));
  return html`<div class="grid">
    <div class="c7">
      <${BarChart} horizontal=${true} title="What moves your appeal here, against the industry's standard offer" format=${(v) => pct(v, 0, { sign: true })}
        data=${T.map((x) => ({ label: x.label, value: x.value, note: `${x.note} · business ${pct(Math.exp(x.biz) - 1, 0, { sign: true })}, leisure ${pct(Math.exp(x.leis) - 1, 0, { sign: true })}` }))} />
      <p class="rc-note mt-3">Each bar is how much more or less attractive one factor makes your flights than a plain reference-fare offer, blended for this market's mix of travellers (${pct(bs)} business). Appeal becomes passengers only against the competition: ${m && !m.noRoi ? `the Rest of Industry stands at ${num(m.roi, 2)} strength here` : 'there is no industry service here'}${s.competitors ? ` and ${plural('rival', s.competitors)} fly it` : ''}.</p>
      <p class="rc-note">Not shown because the client cannot see them per route: your loyalty programme's pull in each city, lounges at the two airports, cabin comfort, and how well your departure times are spread through the day.</p>
      <${Why} label="formula" title="How travellers choose"><div class="rc-note">A nested logit over every nonstop and one-stop option, the Rest of Industry and not flying. The terms drawn here:</div>
        <${Formula}>− ${fb.leis} / ${fb.biz} × (fare ÷ reference − 1)${'\n'}+ ${qb.leis} / ${qb.biz} × ln(daily frequency)${'\n'}+ ${K.serviceBeta.leis} / ${K.serviceBeta.biz} × (service − 3)${'\n'}+ ${K.ontimeBeta.leis} / ${K.ontimeBeta.biz} × (on-time − 0.80)${'\n'}+ ${K.repBeta.leis} / ${K.repBeta.biz} × (reputation − 50)${'\n'}(leisure / business)<//><//>
    </div>
    <div class="c5">
      <div class="chart-head"><span class="chart-title">The numbers behind it</span></div>
      <dl class="dl">
        <dt><${Term} id="fareYourL">${FARE.yourL}<//></dt><dd>${usd(s.fareL)} · ${times(mL)} reference</dd>
        <dt><${Term} id="fareYourB">${FARE.yourB}<//></dt><dd>${usd(s.fareB)} paid on average · ${times(mB)} reference</dd>
        <dt><${Term} id="fareRef">${FARE.ref}<//></dt><dd>${refL ? `${usd(refL)} leisure / ${usd(refL * 2)} business` : '—'}</dd>
        <dt><span class="term" tabindex="0" data-tip=${tx('Your frequency', 'Round trips a week flown last month, your aircraft and regional lines together.', `Appeal grows with the logarithm of daily frequency: doubling it adds about ${pct(Math.pow(2, qb.leis) - 1)} for leisure and ${pct(Math.pow(2, qb.biz) - 1)} for business travellers. Flights bunched within 40 minutes and red-eyes count for less.`)}>Your frequency</span></dt><dd>${num(s.freq, s.freq % 1 ? 1 : 0)} round trips a week</dd>
        <dt><span class="term" tabindex="0" data-tip=${tx('Industry’s frequency', 'Not a timetable: what the Rest of Industry would offer for this market’s real demand.', ['Rule', `demand ÷ ${K.roiPaxPerFlight} a flight, at least ${K.roiMinFreq} a week`], real != null && ['Real demand a month', num(real)])}>Industry's frequency</span></dt><dd>${roiDaily != null ? `≈ ${num(roiDaily * 7)} a week` : 'none'}</dd>
        <dt><${Term} id="share">Your share of the local market<//></dt><dd>${pct(s.share)}</dd>
        <dt><${Term} id="roi" extra=${m && !m.noRoi ? [['Strength in this market', `${num(m.roi, 2)} of 1`]] : undefined}>Rest of Industry share<//></dt><dd>${pct(s.roiShare)}</dd>
        <dt><span class="term" tabindex="0" data-tip=${tx('Rival airlines', 'Other player airlines that carried passengers between these two metro areas last month, nonstop or over a connection.')}>Rival airlines</span></dt><dd>${num(s.competitors || 0)}</dd>
        <dt><${Term} id="service">Service score<//></dt><dd>${num(me.service, 2)} of 5</dd>
        <dt><${Term} id="ontime">On time<//></dt><dd>${pct(me.ontime, 1)}</dd>
        <dt><${Term} id="rep">Reputation<//></dt><dd>${num(me.rep)} of 100</dd>
        <dt><${Term} id="lf" extra=${[['This route, last month', pct(s.lf, 1)]]}>Load factor<//></dt><dd>${pct(s.lf, 1)} of a ${pct(st.world?.rm?.lf)} ceiling</dd>
      </dl>
      <div class="row mt-3"><${Btn} small=${true} tip="Meals, drinks, cabin crew and entertainment: what makes the service score (Commercial › Product)." onClick=${() => go('commercial', 'product')}>Product and service<//><${Btn} small=${true} kind="ghost" tip="This route’s fares, auto-pricing and regional lines." onClick=${() => go('routes', r.id, 'fares')}>Fares<//></div>
    </div>
  </div>`;
}

function RoutePanel({ store, r, usage, tab }) {
  const st = store.game, me = store.me, stamp = monthStamp(st);
  const mk = useFetch(`${r.a}|${r.b}`, stamp, () => fetchMarket(r.a, r.b, stamp));
  const use = usage.get(pairKey(r.a, r.b));
  const A = airport(r.a), B = airport(r.b);
  const close = async () => {
    if (!(await confirmDialog({ title: `Close ${pairCode(r.a, r.b)}?`, text: 'The route is removed from every aircraft timetable and its regional flying ends.', confirmLabel: 'Close route', danger: true }))) return;
    const x = await store.act({ type: 'routeClose', routeId: r.id });
    if (x.ok) go('routes');
  };
  const T = tab || 'overview';
  return html`<${Drawer} onClose=${() => go('routes')} title=${html`<${Pair} a=${r.a} b=${r.b} /><span class="dim" style="font-size:var(--fs-md);font-weight:500">${A?.city} – ${B?.city}</span>`}
    sub=${`${num(r.d)} miles · ${use?.block ? `block ${durMin(use.block)} · ` : ''}flown since ${dateOf(r.openT)}${r.rightsAt ? ` · uses bilateral rights at ${apCode(r.rightsAt)}` : ''}`}
    actions=${html`<${Btn} small=${true} kind="ghost" tip="Show this route on the Network map." onClick=${() => go('network', 'route', r.id)}>Map<//><${Btn} small=${true} tip=${tx('Plan more flights', `Open the planner on ${pairCode(r.a, r.b)}: what more flights, another type or a regional line would carry and earn, for the route and for the network.`, { note: 'A what-if: nothing changes until you schedule it there.' })} onClick=${() => go('routes', 'plan', r.a, r.b)}>Plan more flights<//><${Btn} small=${true} kind="danger" tipPos="left" tip=${closeTip()} onClick=${close}>Close route<//>`}>
    <${Tabs} class="rc-tabs" value=${T} onChange=${(id) => go('routes', r.id, id === 'overview' ? null : id)} tabs=${[{ id: 'overview', label: 'Market and result', tip: 'What flies it now, the fares, who carries the market, and last month’s passengers, costs and contribution.' }, { id: 'history', label: 'History', tip: 'Up to three years of load factor, profit, passengers and revenue, month by month.' },
      { id: 'fares', label: 'Fares & regional', badge: r.reg.length ? 'R' : null, badgeKind: 'info', tip: `Set the two fares, switch auto-pricing and the load-factor rule, and add or change regional partner lines${r.reg.length ? ' (R: this route has some)' : ''}.` }, { id: 'why', label: 'Why', tip: 'What makes your flights more or less attractive than the industry’s standard offer in this market, factor by factor.' }]} />
    ${T === 'overview' && html`<${Overview} store=${store} r=${r} use=${use} mk=${mk} />`}
    ${T === 'history' && html`<${History} store=${store} r=${r} />`}
    ${T === 'fares' && html`<${Fares} store=${store} r=${r} mk=${mk} />`}
    ${T === 'why' && html`<${WhyTab} store=${store} r=${r} mk=${mk} />`}
  <//>`;
}

// ---------------------------------------------------------------------------------------------------
// planner
// ---------------------------------------------------------------------------------------------------
function Planner({ store, args }) {
  const st = store.game, me = store.me, g = st.game, S = store.staticData, stamp = monthStamp(st);
  const fleetModels = useMemo(() => { const n = new Map(); for (const p of me.fleet || []) n.set(p.model, (n.get(p.model) || 0) + 1); return [...n.entries()].sort((x, y) => (aircraft(x[0])?.seats || 0) - (aircraft(y[0])?.seats || 0)); }, [me.fleet]);
  const bases = Object.entries(me.stations || {}).filter(([, s]) => s.type !== 'station').sort((x, y) => (y[1].deps || 0) - (x[1].deps || 0)).map(([id]) => id);
  const firstModel = (m) => (m && (aircraft(m) || isReg(m)) ? m : fleetModels.find(([id]) => me.spares?.[id] > 0)?.[0] || fleetModels[0]?.[0] || 'R19');
  const [a, setA] = useState(airport(args[1]) ? args[1] : bases[0] || me.home);
  const [b, setB] = useState(airport(args[2]) ? args[2] : null);
  const [lines, setLines] = useState(() => [{ model: firstModel(args[3]), n: isReg(firstModel(args[3])) ? 14 : 1 }]);
  useEffect(() => { // a new deep link while the planner is open
    if (airport(args[1])) setA(args[1]); if (airport(args[2])) setB(args[2]);
    if (args[3]) setLines([{ model: firstModel(args[3]), n: isReg(args[3]) ? 14 : 1 }]);
  }, [args.join('/')]);
  const [res, setRes] = useState(null), [busy, setBusy] = useState(false);
  const hints = a && b ? routeHints(me.ctry, a, b, g.t) : null;
  const minRwy = a && b ? Math.min(airport(a)?.rwy ?? 2, airport(b)?.rwy ?? 2) : 2;
  const weekly = (l) => (isReg(l.model) ? l.n : l.n * 7);
  const body = a && b && a !== b && !hints?.blocked && lines.some((l) => l.model && l.n > 0) ? JSON.stringify({ a, b, lines: lines.filter((l) => l.model && l.n > 0).map((l) => ({ model: l.model, freq: weekly(l) })) }) : null;
  useEffect(() => {
    if (!body) { setRes(null); setBusy(false); return undefined; }
    let live = true; setBusy(true);
    const id = setTimeout(() => api.gpost('plan', JSON.parse(body)).then((x) => { if (live) { setRes(x); setBusy(false); } }, (e) => { if (live) { setRes({ ok: false, error: e.message }); setBusy(false); } }), 450);
    return () => { live = false; clearTimeout(id); };
  }, [body, stamp, me.depsWeek]);
  const sug = useFetch('suggest', `${stamp}|${(me.routes || []).length}`, () => api.gget('suggest'));
  const ideas = (sug.data?.items || []).filter((x) => x.kind === 'new' && x.plan);
  const existing = a && b ? (me.routes || []).find((r) => pairKey(r.a, r.b) === pairKey(a, b)) : null;
  const options = [
    ...fleetModels.map(([id, n]) => ({ value: id, label: `${aircraftName(id)} · ${aircraft(id)?.seats} seats · ${n} in fleet, ${me.spares?.[id] || 0} idle` })),
    ...REG_CLASSES.map((cls) => { const t = regionalFor(cls, g.year, minRwy); return { value: 'R' + cls, label: `Regional partner · ${cls} seats${t ? ` (${t.name})` : ' (not available)'}`, disabled: !t }; }),
  ];
  const setLine = (i, patch) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const schedule = async () => {
    let ok = true, msgs = [];
    for (const l of lines.filter((x) => x.n > 0 && !isReg(x.model))) { const x = await store.act({ type: 'rtAdd', a, b, model: l.model, n: Math.max(1, Math.round(l.n)) }, { refresh: false, quiet: true }); if (x.ok) msgs.push(x.message); else ok = false; }
    const regAdd = lines.filter((x) => x.n > 0 && isReg(x.model));
    if (regAdd.length) {
      const cur = getStore().me?.routes?.find((r) => pairKey(r.a, r.b) === pairKey(a, b));
      const merged = new Map((cur?.reg || []).map((x) => [x.model, x.freq]));
      for (const l of regAdd) merged.set(l.model, (merged.get(l.model) || 0) + Math.round(l.n));
      const reg = [...merged.entries()].map(([model, freq]) => ({ model, freq }));
      const x = await store.act(cur ? { type: 'routeSet', routeId: cur.id, reg } : { type: 'routeOpen', a, b, reg }, { refresh: false, quiet: true });
      if (x.ok) msgs.push(cur ? `Regional lines on ${pairCode(a, b)} updated.` : x.message); else ok = false;
    }
    await store.refresh();
    const now = getStore().me?.routes?.find((r) => pairKey(r.a, r.b) === pairKey(a, b));
    if (msgs.length) toast({ title: ok ? 'Scheduled' : 'Partly scheduled', items: msgs }, ok ? 'ok' : 'warn');
    if (ok && now) go('routes', now.id);
  };
  const s = res?.ok ? res.stat : null, m = res?.ok ? res.market : null;
  const cpi = st.world?.cpi || 1, stationCost = S?.params?.station?.fixed != null ? S.params.station.fixed * cpi : null;
  const newStations = a && b ? [a, b].filter((x) => !me.stations?.[x]) : [];
  const planned = lines.filter((l) => l.model && l.n > 0);
  const scheduleTip = tx('Schedule it', `Adds for real: ${planned.map((l) => (isReg(l.model) ? `${num(l.n)} weekly round trips by a ${l.model.slice(1)}-seat regional partner` : `${plural('daily round trip', Math.max(1, Math.round(l.n)))} with the ${aircraftName(l.model)}`)).join('; ') || 'nothing yet'}.`,
    'For your own types the scheduler picks aircraft with room in their day and the departure times. Slots, rights and gates are needed like for any flight; what cannot be scheduled is reported.',
    newStations.length > 0 && stationCost != null && ['New station overhead', `${money(stationCost)} a month × ${newStations.length} (${newStations.map(apCode).join(', ')})`],
    res?.ok && ['Estimated network profit change', `${money(res.networkDelta, { sign: true })} a month`],
    { note: 'Flies from the month now running. Undo afterwards with − on the route, or close it; the estimate is not a guarantee.' });
  const regNoBase = lines.some((l) => isReg(l.model)) && a && b && !(rankOf(me, a) > 0 || rankOf(me, b) > 0);
  return html`<${Drawer} onClose=${() => go('routes')} title="Route planner" sub="A what-if with the real demand model: nothing changes until you schedule it">
    <div class="grid">
      <div class="c5">
        <${Panel} title="The route">
          <div class="form-grid" style="grid-template-columns:1fr 1fr">
            <${AirportPicker} label="From" value=${a} onChange=${setA} />
            <${AirportPicker} label="To" value=${b} onChange=${setB} />
          </div>
          <div class="rc-sec"><h4>Flights to add</h4></div>
          ${lines.map((l, i) => html`<div class="rc-line" key=${i}>
            <${Select} label=${i === 0 ? 'Aircraft' : undefined} value=${l.model} options=${options} tip=${tx('Aircraft', 'One of your own types, or a regional partner by seat class.', 'Your own type: scheduling uses idle aircraft or room in the day of aircraft already flying. “Idle” counts aircraft with no timetable today.', 'Regional partner: no aircraft of yours; the route must touch a hub or focus city.')} onChange=${(v) => setLine(i, { model: v, n: isReg(v) === isReg(l.model) ? l.n : isReg(v) ? 14 : 1 })} />
            <${NumberField} label=${i === 0 ? 'Round trips' : undefined} value=${l.n} min=${0} max=${isReg(l.model) ? 140 : 12} step=${isReg(l.model) ? 7 : 1} unit=${isReg(l.model) ? '/wk' : '/day'} onChange=${(v) => setLine(i, { n: v })}
              tip=${isReg(l.model) ? tx('Round trips', 'Regional lines are planned by the week: 7 = one a day, up to 140.') : tx('Round trips', 'Your own aircraft are planned by the day: 1 = one round trip every day, up to 12.', 'More flights a day raise your share faster than they fill seats: watch the load factor on the right.')} />
            <${Btn} icon=${true} kind="ghost" aria-label="Remove this line" disabled=${lines.length < 2} tipPos="left" tip=${lines.length < 2 ? tx(null, { warn: 'The plan needs at least one line. Set its round trips to 0 to plan nothing.' }) : 'Take this aircraft type out of the plan.'} onClick=${() => setLines(lines.filter((_, j) => j !== i))}>✕<//>
          </div>`)}
          <button type="button" class="linkbtn small" title="Plan a second type or a regional line on the same route: the estimate covers all the lines together." onClick=${() => setLines([...lines, { model: options.find((o) => !o.disabled && !lines.some((l) => l.model === o.value))?.value || options[0]?.value, n: 1 }])}>+ another aircraft type</button>
          ${existing && html`<p class="muted small mt-3">You already fly ${pairCode(a, b)} (${num((existing.stat?.freq) || 0)} round trips a week last month): these flights come on top.</p>`}
          ${regNoBase && html`<div class="banner warn mt-3"><span class="ico">!</span><div>Regional flying must touch one of your hubs or focus cities.</div></div>`}
          ${hints?.notes?.length > 0 && html`<ul class="plain mt-3">${hints.notes.map((n, i) => html`<li key=${i} class="small dim">• <span class="term" tabindex="0" data-tip=${gloss(n.code === 'rights' ? 'rights' : n.code === 'slots' ? 'slots' : 'gates', { warn: n.text })}>${n.text}</span>${n.code === 'slots' ? `: you hold ${num(me.slots?.[n.ap] || 0)} slots there` : n.code === 'rights' ? `: you hold ${num(me.rights?.[n.ap] || 0)} there` : ''}</li>`)}</ul>`}
        <//>
        <${Panel} class="mt-3" title="Ideas from the advisor" sub="New routes worth a look from your hubs" flush=${true} tip=${gloss('advisor', { note: 'Plan fills the planner in with the idea; nothing is scheduled.' })}>
          ${sug.loading && !sug.data && html`<div class="empty"><${Spinner} /></div>`}
          ${sug.error && html`<div class="empty">${sug.error}</div>`}
          ${sug.data && ideas.length === 0 && html`<${EmptyState} title="No ideas right now" text="The advisor proposes routes it expects to add profit across the network with an aircraft type you already fly." />`}
          ${ideas.map((it, i) => html`<div class="rc-idea" key=${i}><div class="grow"><div class="strong"><${Pair} a=${it.plan.a} b=${it.plan.b} link=${true} /> <span class="dim" style="font-weight:400">${airport(it.plan.b)?.city}</span></div><div class="dim small">${it.why}</div></div>
            <div class="col tight" style="align-items:flex-end;flex:none">${it.value > 0 && html`<span class="num small pos" data-tip=${tx('Advisor’s estimate', 'The change in monthly contribution across your whole network if you fly this route with the suggested aircraft, once it is established.')}>≈ ${money(it.value, { sign: true })}/mo</span>`}<${Btn} small=${true} tipPos="left" tip=${`Fill the planner with ${pairCode(it.plan.a, it.plan.b)}${it.plan.model ? ` and the ${aircraftName(it.plan.model)}` : ''}. Nothing is scheduled.`} onClick=${() => go('routes', 'plan', it.plan.a, it.plan.b, it.plan.model)}>Plan<//></div></div>`)}
        <//>
      </div>
      <div class="c7">
        <${Panel} title=${a && b ? html`<${Pair} a=${a} b=${b} /> estimate` : 'Estimate'} sub=${res?.ok ? `${num(res.d)} miles${busy ? ' · updating…' : ''}` : busy ? 'working…' : undefined}
          actions=${res?.ok && html`<${Btn} kind="primary" small=${true} tipPos="left" tip=${scheduleTip} onClick=${schedule}>Schedule it<//>`}>
          ${!a || !b ? html`<${EmptyState} title="Pick two airports" text="Then choose what to fly and how often. The estimate uses the same passenger model as the monthly results, with every rival and the Rest of Industry in it." />`
          : hints?.blocked ? html`<div class="banner bad"><span class="ico">!</span><div><b>This route cannot be flown.</b> ${hints.blocked}</div></div>`
          : res && !res.ok ? html`<div class="banner bad"><span class="ico">!</span><div><b>Not possible as planned.</b> ${res.error}</div></div>`
          : !s ? html`<div class="empty">${busy ? html`<${Spinner} />` : res?.ok ? 'These flights would not operate.' : 'Add at least one flight.'}</div>`
          : html`<div>
            <div class="rc-stats mb-3">
              <${Stat} label="Passengers a month" value=${num(s.pax)} sub=${`once established, give or take ${pct(res.band ?? 0.2)}`}
                tip=${tx('Passengers a month', `The model’s estimate for the whole route once the new flights are established, both directions. A new route starts at ${pct(K.rampStart)} of its appeal and builds over ${K.rampMonths} months.`, ['Local', num(Math.max(0, s.pax - (s.conn || 0) - (s.beyond || 0)))], ['Connecting via your hubs', num(s.conn || 0)], ['Business travellers', num(s.paxB)], ['Uncertainty', `± ${pct(res.band ?? 0.2)}`])} />
              <${Stat} label="Load factor" value=${pct(s.lf, 1)} sub=${`ceiling ${pct(st.world?.rm?.lf)} · ${num(s.seats)} seats a flight`} tip=${gloss('lf', lfVerdict(s.lf, st.world?.rm?.lf), ['This plan', pct(s.lf, 1)], ['Wanted to fly / seats to sell', `${num(s.dmd)} / ${num(s.cap)}`])} />
              <${Stat} label="Route profit" value=${money(s.profit)} tone=${s.profit < 0 ? 'neg' : 'pos'} sub="a month, after aircraft ownership" tip=${gloss('contribution', ['Revenue', money(s.rev)], ['Direct costs', money(-s.cost)], ['Aircraft ownership', money(-s.own)], ['Route profit', money(s.profit)], { note: 'This route alone. Decide on the network profit change beside it.' })} />
              <${Stat} label="Network profit change" value=${money(res.networkDelta, { sign: true })} tone=${res.networkDelta < 0 ? 'neg' : 'pos'} sub="the figure to decide on"
                tip=${tx('Network profit change', 'Monthly contribution of every route you fly with these flights in, minus today’s.', 'Counts the passengers who connect onto your other flights, and subtracts those this route takes from your own routes and connections.', ['This route alone', money(s.profit)], ['Whole network', money(res.networkDelta, { sign: true })])}
                right=${html`<${Why} title="Network profit change"><div class="rc-note">The change in the contribution of every route you fly, not just this one. It includes passengers who connect to and from your other flights through your hubs (they also fill those flights), and it subtracts the passengers this route takes from your own other routes and connections (cannibalisation).</div><div class="rc-note">A route can lose money on its own and still be worth flying for the traffic it feeds, or look fine and merely move your own passengers around.</div><//>`} />
            </div>
            ${!res.isNew && html`<div class="banner info mb-3"><span class="ico">i</span><div>You already fly this route: the figures are for the whole route with the added flights. The network change compares against today.</div></div>`}
            ${res.warnings?.length > 0 && html`<div class="banner warn mb-3"><span class="ico">!</span><div><b>Before you schedule it</b><ul>${res.warnings.map((w, i) => html`<li key=${i}>${w}</li>`)}</ul></div></div>`}
            ${res.rampNote && html`<p class="rc-note mb-3">${res.rampNote}</p>`}
            <div class="grid">
              <div class="c6">
                <div class="chart-head"><span class="chart-title">Passengers by type</span></div>
                <${ShareBar} parts=${PAX_PARTS(Math.max(0, s.pax - (s.conn || 0) - (s.beyond || 0)), s)} />
                <dl class="dl mt-3">
                  <dt><span class="term" tabindex="0" data-tip=${tx(FARE.yourL, 'What you would charge a leisure traveller, one way, at the multiple this route is (or would be) set to.', m?.refL && ['Reference fare', usd(m.refL)])}>${FARE.yourL}</span></dt><dd>${usd(s.fareL)}${m?.refL ? ` · ${times(s.fareL / m.refL)} reference` : ''}</dd>
                  <dt><span class="term" tabindex="0" data-tip=${tx(FARE.yourB, 'What a business traveller would pay you on average, one way: some buy the discount fare, depending on your fare restrictions.', m?.refB && ['Reference fare, business', usd(m.refB)])}>${FARE.yourB}</span></dt><dd>${usd(s.fareB)} paid on average</dd>
                  ${m && html`<dt><${Term} id="fareRef">${FARE.ref}<//></dt><dd>${usd(m.refL)} leisure / ${usd(m.refB)} business</dd>`}
                  ${m && m.roiFareL != null && html`<dt><${Term} id="fareRoi">${FARE.roi}<//></dt><dd>${usd(m.roiFareL)} leisure</dd>`}
                  <dt><${Term} id="share" extra=${[['Rest of Industry would keep', pct(s.roiShare, 1)]]}>Your share of the local market<//></dt><dd>${pct(s.share)}</dd>
                  <dt><${Term} id="spill">Wanted to fly / seats to sell<//></dt><dd>${num(s.dmd)} / ${num(s.cap)}</dd>
                  ${(res.lines || []).map((L, i) => html`<dt key=${'t' + i} data-tip=${tx(L.type, 'One line of the plan as the server would fly it.', ['Round trips a week', num(L.freq)], ['Block time each way', durMin(L.block * 60)], ['Seats a flight', num(L.seats)])}>${L.type}</dt><dd key=${'d' + i}>${num(L.freq)} a week · ${durMin(L.block * 60)} block · ${num(L.seats)} seats</dd>`)}
                </dl>
              </div>
              <div class="c6"><${CostWaterfall} s=${s} hasReg=${lines.some((l) => isReg(l.model)) || existing?.reg?.length > 0} title="Route economics a month" /></div>
            </div>
            ${m && html`<div>
              <div class="rc-sec"><h4>Market picture</h4><span class="muted">with these flights in it · ${num(m.real)} travellers a month, ${pct(m.bizShare)} business · ${FARE.ref.toLowerCase()} ${usd(m.refL)} leisure / ${usd(m.refB)} business</span></div>
              <${Carriers} me=${me} by=${m.by} roiPax=${m.roiPax} real=${m.real} refL=${m.refL} refB=${m.refB} roiFareL=${m.roiFareL} />
            </div>`}
          </div>`}
        <//>
      </div>
    </div>
  <//>`;
}

// ---------------------------------------------------------------------------------------------------
export default function Routes({ store, args = [] }) {
  const st = store.game, me = store.me;
  const usage = useMemo(() => pairUsage(me), [me?.fleet]);
  if (!st || !me) return html`<${EmptyState} title="No airline yet" text="Found an airline to see its routes." />`;
  const planning = args[0] === 'plan', losing = args[0] === 'losing';
  const openId = !planning && !losing && args[0] ? args[0] : null;
  const r = openId ? (me.routes || []).find((x) => x.id === openId) : null;
  return html`<div>
    <${RouteTable} store=${store} usage=${usage} openId=${openId} losing=${losing} />
    ${planning && html`<${Planner} store=${store} args=${args} />`}
    ${openId && r && html`<${RoutePanel} key=${r.id} store=${store} r=${r} usage=${usage} tab=${args[1]} />`}
    ${openId && !r && html`<${Drawer} title="Route not found" onClose=${() => go('routes')}><${EmptyState} title="This route is no longer flown" text="It may have been closed or traded away." action=${html`<${Btn} onClick=${() => go('routes')}>Back to the table<//>`} /><//>`}
  </div>`;
}
