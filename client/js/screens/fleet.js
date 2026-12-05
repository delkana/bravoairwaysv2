// Fleet: the aircraft you have, their cabins, the used and new aircraft markets, and the order book.
// Deep links: go('fleet') · go('fleet', planeId) · go('fleet', 'cabins', model?, planeId?) · go('fleet', 'market', …) (see _shop.js) · go('fleet', 'orders')
import { html, useState, useEffect, useMemo, useRef } from '/vendor/preact.mjs';
import { api, go, href, local, airport, money, pct, num, cents, dateOf, dateShort, deadlineLabel, realTimeFor, aircraft, plural, sum, clamp, apCode, chainCode, pairCode, yearOf, tOf } from '../lib.js';
import { cx, Panel, Btn, Tabs, PillTabs, Badge, Code, DataTable, AirlineTag, KpiTile, MenuBtn, Modal, NumberField, Select, Toggle, EmptyState, Spinner, TextField, StackedBars, BarChart, LineChart, Legend, useSize, confirmDialog, tip, showTip, hideTip, seriesColor } from '../ui.js';
import { gloss, Term } from '../glossary.js';
import { PlaneIcon, MyPlane, planeTip } from '../gfx.js';
import { NM_PER_MI, absLegs, flightsPerDay, shortModel, pairKey, DayBar, useLoad, useCss } from './_nsf.js';
import { RenewControl } from './_renew.js';
import { ShopTab } from './_shop.js';

const TABS = ['aircraft', 'profile', 'cabins', 'market', 'all'];
const KG_PER_GAL = 3.04;          // jet fuel, kg per US gallon
const newPrice = (m, cpi) => (m?.price || 0) * 1e6 * cpi;
const leaseAdj = (term) => (term <= 36 ? 1.1 : term >= 96 ? 0.92 : 1); // short leases cost more per month, long ones less
// ---- figures the tooltips quote (the engine's own factors from /api/static params, with its defaults for an older server)
const dealerPct = (P) => P.dealerHaircut ?? 0.88, slbPct = (P) => P.saleLeaseback ?? 0.9, depositMonths = (P) => P.leaseDepositMonths ?? 3;
const USED_LOAN_PCT = 0.75;        // a lender advances this share of the lower of your bid and the appraised value (params.js usedLoanPct; not in /api/static)
const LIST_CAP = 1.5;              // the server caps an asking price at 1.5 × appraised value
/** today's charge for handing a leased aircraft back before its lease ends: rent × the months left, at most `leaseEarlyMonths` (nothing under bankruptcy protection) */
const earlyPenalty = (p, me, g, P) => (p.own !== 'lease' || !p.lease || (me?.bankrupt && g.t < me.bankrupt.untilT) ? 0 : (p.lease.rent || 0) * Math.min(P.leaseEarlyMonths ?? 6, Math.max(0, (p.lease.endT ?? g.t) - g.t)));
/** tooltip of a disabled control: only the reason */
const why = (text) => tip(null, { warn: text });
/** type + silhouette for a table cell; the tooltip is the type's facts plus the rows given */
// your own aircraft (flying, parked, on order) wear your livery; the market and the type catalogue keep the plain silhouette
const TypeCell = ({ model, label, strong, width = 44, extra = [] }) => html`<span class="plane-cell" data-tip=${planeTip(model, ...extra)}><${MyPlane} model=${model} width=${width} /><span class=${strong ? 'strong' : undefined}>${label ?? shortModel(model)}</span></span>`;

// =====================================================================================================
// Aircraft
// =====================================================================================================
function ListDialog({ store, planes, onClose }) {
  const [p, setP] = useState(100);
  const total = sum(planes, (x) => x.value);
  const go2 = async () => {
    let ok = 0;
    for (const x of planes) { const r = await store.act({ type: 'sell', planeIds: [x.id], how: 'list', ask: Math.round((x.value * p) / 100 / 1e4) * 1e4 }, { quiet: true, refresh: false }); if (r.ok) ok++; }
    await store.refresh();
    if (ok) onClose(true);
  };
  return html`<${Modal} title=${`List ${plural('aircraft', planes.length, 'aircraft')} for sale`} narrow=${true} onClose=${() => onClose(false)}
    footer=${html`<${Btn} onClick=${() => onClose(false)}>Cancel<//><${Btn} kind="primary" onClick=${go2}>List for ${money((total * p) / 100)}<//>`}>
    <p class="dim small">Listed aircraft leave your fleet at once and wait on the used market for another airline to buy them at your price. You can withdraw a listing at any time. Appraised value: ${money(total)}.</p>
    <div class="mt-3"><${NumberField} label="Asking price, as a share of appraised value" value=${p} min=${40} max=${250} step=${5} unit="%" onChange=${setP}
      tip=${gloss('listing', ['Appraised value', money(total)], ['Highest asking price accepted', `${money(total * LIST_CAP)} (${pct(LIST_CAP)})`], ['A dealer would pay today', money(total * dealerPct(store.staticData?.params || {}))])} hint=${planes.length === 1 ? `Asks ${money((planes[0].value * p) / 100)}` : `Each aircraft is listed at ${p}% of its own appraised value`} /></div>
  <//>`;
}

/**
 * Bulk replacement: hand the timetables of many scheduled aircraft (a whole type, or the aircraft ticked in the table) to idle
 * aircraft of another type — action `fleetSwap`. The dialog shows the server's dry run (preview: true) before anything changes.
 * props: planes (the pre-selected scheduled aircraft, or null), onClose(applied)
 */
const SWAP_SEL = '§selected';
const DISPOSE = [
  { value: 'keep', label: 'Keep them idle, as spares' },
  { value: 'sell', label: 'Sell the owned ones to dealers' },
  { value: 'return', label: 'Return the leased ones to their lessors' },
];
function SwapDialog({ store, planes, onClose }) {
  const st = store.game, me = store.me, fleet = me.fleet || [];
  const picked = (planes || []).filter((p) => p.chain?.length);
  const types = useMemo(() => {
    const m = new Map();
    for (const p of fleet) { const e = m.get(p.model) || m.set(p.model, { model: p.model, sched: 0, idle: 0 }).get(p.model); if (p.status !== 'active') continue; if (p.chain?.length) e.sched++; else e.idle++; }
    return [...m.values()].sort((a, b) => (aircraft(a.model)?.seats || 0) - (aircraft(b.model)?.seats || 0));
  }, [fleet]);
  const fromTypes = types.filter((e) => e.sched > 0), toTypes = types.filter((e) => e.idle > 0);
  const [from, setFrom] = useState(picked.length ? SWAP_SEL : fromTypes.length === 1 ? fromTypes[0].model : '');
  const [to, setTo] = useState('');
  const [dispose, setDispose] = useState('keep');
  const [useSpares, setUseSpares] = useState(false);
  const [dry, setDry] = useState({ key: null, data: null, error: null });
  const [result, setResult] = useState(null); // what the server said after Apply; stays up until the dialog is closed
  const [busy, setBusy] = useState(false);
  const toOpts = toTypes.filter((e) => e.model !== from);
  const source = from === SWAP_SEL ? { planeIds: picked.map((p) => p.id) } : from ? { fromModel: from } : null;
  const key = source && to && !result ? JSON.stringify([source, to, useSpares, st.game.t]) : null;
  useEffect(() => { // the dry run: asked again whenever a choice changes (never changes anything on the server)
    if (!key) return undefined;
    let live = true;
    const id = setTimeout(() => api.gpost('action', { type: 'fleetSwap', ...source, toModel: to, useSpares, preview: true })
      .then((d) => { if (live) setDry({ key, data: d, error: null }); }, (e) => { if (live) setDry({ key, data: null, error: e.message }); }), 150);
    return () => { live = false; clearTimeout(id); };
  }, [key]);
  const d = dry.key === key ? dry.data : null, dryErr = dry.key === key ? dry.error : null;
  const toName = to ? shortModel(to) : '', kept = me.spareTarget?.[to] || 0;
  const owned = (from === SWAP_SEL ? picked : fleet.filter((p) => p.model === from && p.chain?.length)).filter((p) => p.own === 'own').length;
  const srcN = from === SWAP_SEL ? picked.length : fromTypes.find((e) => e.model === from)?.sched || 0;
  const apply = async () => {
    setBusy(true);
    const r = await store.act({ type: 'fleetSwap', ...source, toModel: to, dispose, useSpares }, { quiet: true });
    setBusy(false);
    setResult(r.ok ? { ok: true, message: r.message, warnings: r.warnings || [], failed: r.failed || [], moved: r.moved } : { ok: false, message: r.error });
  };
  const failedList = (list) => list?.length > 0 && html`<div class="mt-2"><div class="strong small">${plural('timetable', list.length)} cannot move</div>
    <ul class="plain list" style="max-height:180px;overflow:auto">${list.map((f, i) => html`<li key=${i} class="small"><span class="code" style="flex:none">${f.reg}</span><span class="dim">${f.why}</span></li>`)}</ul></div>`;
  const footer = result?.ok ? html`<${Btn} kind="primary" onClick=${() => onClose(true)}>Done<//>`
    : html`<${Btn} onClick=${() => onClose(false)}>${result ? 'Close' : 'Cancel'}<//><${Btn} kind="primary" busy=${busy} disabled=${!d || !(d.movable > 0) || busy} tipPos="top"
      tip=${busy ? undefined : !from || !to ? why('Choose the type to replace and the replacement type first.') : dryErr ? why('The dry run failed: see the message above.') : !d ? 'Waiting for the dry run…' : !(d.movable > 0) ? why('No timetable can move as chosen: the reasons are listed above.')
        : tip('Move the timetables', `Hands ${plural('timetable', d.movable)} to idle ${toName} aircraft now. Costs nothing by itself; ${dispose === 'keep' ? 'the replaced aircraft stay as spares' : dispose === 'sell' ? 'the owned ones are then sold to dealers' : 'the leased ones are then returned or flagged to go back'}.`, { note: dispose === 'keep' ? 'To undo, run the replacement the other way round.' : 'The moves can be reversed by a replacement the other way round; aircraft sold or returned do not come back.' })} onClick=${apply}>${d?.movable > 0 ? `Move ${plural('timetable', d.movable)}` : 'Apply'}<//>`;
  return html`<${Modal} title="Replace aircraft on timetables" onClose=${() => onClose(!!result?.ok)} footer=${footer}>
    <p class="dim small">Hands whole timetables from scheduled aircraft (oldest first) to idle aircraft of another type (youngest first). Each move is checked leg by leg for range, runway, ETOPS and noise rules, and that the day still fits at the new type's speed and turn time.</p>
    ${toTypes.length === 0 && !result && html`<div class="banner warn mt-3"><span class="ico">!</span><div>No type has idle aircraft to take over timetables. Buy, lease or order the replacements first on <a href=${href('fleet', 'market')}>Fleet › Market</a>, or switch on the <a href=${href('commercial', 'deputies')}>fleet-renewal deputy</a> and let it find them.</div></div>`}
    ${result ? html`<div class=${cx('banner mt-3', result.ok ? (result.warnings.length || result.failed.length ? 'warn' : 'good') : 'bad')} role="status"><span class="ico">${result.ok && !result.warnings.length && !result.failed.length ? '✓' : '!'}</span><div class="grow">
        <b>${result.message}</b>
        ${result.warnings?.length > 0 && html`<ul>${result.warnings.slice(0, 12).map((w, i) => html`<li key=${i}>${w}</li>`)}${result.warnings.length > 12 && html`<li>…and ${result.warnings.length - 12} more</li>`}</ul>`}
        ${failedList(result.failed)}
        ${!result.ok && html`<div class="mt-2"><${Btn} small=${true} onClick=${() => setResult(null)}>Change the choices<//></div>`}
      </div></div>`
    : html`<div>
      <div class="form-grid mt-3">
        <${Select} label="From" value=${from} placeholder="Type to replace" tip=${tip('From', 'The scheduled aircraft that give up their timetables, oldest first: a whole type, or the aircraft you ticked in the table.')} onChange=${(v) => { setFrom(v || ''); if (v === to) setTo(''); }}
          options=${[picked.length ? { value: SWAP_SEL, label: `${plural('selected aircraft', picked.length, 'selected aircraft')} (${[...new Set(picked.map((p) => shortModel(p.model)))].join(', ')})` } : null,
            ...fromTypes.map((e) => ({ value: e.model, label: `${shortModel(e.model)} · ${e.sched} scheduled` }))]} hint=${fromTypes.length ? undefined : 'No aircraft has a timetable yet'} />
        <${Select} label="To" value=${to} placeholder=${toOpts.length ? 'Replacement type' : 'No idle aircraft'} disabled=${!toOpts.length}
          tip=${tip('To', 'Idle aircraft of this type take the timetables over, youngest first. Each leg is checked for range, runway, ETOPS and noise rules, and the day must still fit at the new type’s speed and turn time.', !toOpts.length && { warn: 'No other type has an idle aircraft: buy, lease or order the replacements first.' })} onChange=${(v) => setTo(v || '')}
          options=${toOpts.map((e) => { const k = me.spareTarget?.[e.model] || 0; return { value: e.model, label: `${shortModel(e.model)} · ${e.idle} idle${k ? `, ${Math.min(k, e.idle)} kept as ${k === 1 ? 'a spare' : 'spares'}` : ''} · ${aircraft(e.model)?.seats ?? '—'} seats` }; })}
          hint="Types with idle aircraft; your “spares to keep” are held back" />
        <${Select} label="What to do with the replaced aircraft" value=${dispose} options=${DISPOSE} onChange=${setDispose}
          tip=${tip('The replaced aircraft', ['Keep', 'they stay in the fleet as idle spares'], ['Sell', `owned ones go to dealers at ${pct(dealerPct(store.staticData?.params || {}))} of appraised value`], ['Return', 'leased ones go back now if the lease ends within 6 months, else at lease end'], { note: 'Keeping can be reversed; selling and returning cannot be undone.' })}
          hint=${dispose === 'sell' ? `${owned} of the ${srcN} are owned; leased ones stay idle` : dispose === 'return' ? `${srcN - owned} of the ${srcN} are leased: returned now when the lease ends within 6 months, otherwise flagged to go back at lease end` : 'They stay in the fleet without a timetable'} />
      </div>
      <label class="check mt-3" data-tip=${gloss('spare', { note: 'Off: the idle aircraft you asked to keep as spares are not used as replacements.' })}><input type="checkbox" checked=${useSpares} onChange=${(e) => setUseSpares(e.target.checked)} /><span>Also use aircraft I am keeping as spares${to && kept ? ` (${kept} ${toName})` : ''}</span></label>
      ${key && !d && !dryErr && html`<div class="empty"><${Spinner} /></div>`}
      ${dryErr && html`<div class="banner bad mt-3" role="alert"><span class="ico">!</span><div>${dryErr}</div></div>`}
      ${d && html`<div class=${cx('banner mt-3', d.movable === 0 ? 'bad' : d.movable < d.total ? 'warn' : 'good')} role="status"><span class="ico">${d.movable === d.total ? '✓' : '!'}</span><div class="grow">
        <b>${d.movable} of ${plural('timetable', d.total)} can move to the ${toName}</b> <span class="muted small">dry run — nothing has changed yet</span>
        <dl class="dl mt-2">
          <dt>Seats per flight</dt><dd>${d.movable ? (d.seatsDelta === 0 ? 'unchanged' : `${d.seatsDelta > 0 ? '+' : '−'}${num(Math.abs(d.seatsDelta))} (${aircraft(to)?.seats ?? '—'} in the ${toName})`) : '—'}</dd>
          <dt>Idle ${toName} available</dt><dd>${num(Math.max(0, d.idle - d.kept))} of ${num(d.idle)}${d.kept ? ` · ${num(Math.min(d.kept, d.idle))} kept back as ${d.kept === 1 ? 'a spare' : 'spares'}` : useSpares ? ' · spares included' : ''}</dd>
          <dt>Replaced aircraft</dt><dd>${DISPOSE.find((x) => x.value === dispose)?.label.toLowerCase()}</dd>
        </dl>
        ${failedList(d.failed)}
      </div></div>`}
    </div>`}
  <//>`;
}

function PlaneDetail({ store, p }) {
  const st = store.game, me = store.me, g = st.game, m = aircraft(p.model), P = store.staticData?.params || {};
  const pen = earlyPenalty(p, me, g, P), idle = (me.fleet || []).filter((x) => (aircraft(x.model)?.family || x.model) === (aircraft(p.model)?.family || p.model) && x.status === 'active' && !x.chain?.length && x.id !== p.id).length;
  return html`<${Panel} class="mb-3" title=${html`<span class="plane-cell" data-tip=${planeTip(p.model)}><${MyPlane} model=${p.model} width=${72} /><span><span class="code">${p.reg}</span> · ${m?.name || p.model}</span></span>`} sub=${p.chain?.length ? `based at ${apCode(p.base)}` : 'idle'}
    actions=${html`<${Btn} small=${true} kind="primary" tip=${gloss('tail', { note: 'Opens this aircraft in the Network editor.' })} tipPos="left" onClick=${() => go('network', 'tail', p.id)}>Edit timetable<//>${p.chain?.length > 0 && p.reg && html`<${Btn} small=${true} tip=${tip(`${p.reg} on the Flight tracker`, 'Where it is on a typical day of this month and the rest of its day, with the route it files.', { note: 'Shows last saved timetable; changes appear after the month runs or a refresh.' })} onClick=${() => go('track', 'tail', p.reg)}>Track<//>`}<${Btn} small=${true} tip=${gloss('cabin', { note: 'Opens the cabin editor with this aircraft ticked.' })} tipPos="left" onClick=${() => go('fleet', 'cabins', p.model, p.id)}>Edit cabin<//><button type="button" class="btn ghost sm icon" aria-label="Close" onClick=${() => go('fleet')}>✕</button>`}>
    <div class="nsf-plane">
      <dl class="dl"><dt><${Term} id="age">Age<//></dt><dd>${num(p.age, 1)} years</dd>
        <dt>${p.own === 'lease' ? html`<${Term} id="lease">Ownership<//>` : 'Ownership'}</dt><dd>${p.own === 'lease' ? html`<span data-tip=${tip('This lease', ['Rent', `${money(p.lease?.rent)} a month`], ['Ends', deadlineLabel(p.lease?.endT, st)], ['Deposit held', money(p.lease?.deposit || 0)], ['Returning it today costs', pen > 0 ? money(pen) : 'nothing'], p.returnAtEnd ? { note: 'Flagged to go back when the lease ends.' } : null)} tabindex="0">Leased at ${money(p.lease?.rent)}/mo until ${dateOf(p.lease?.endT)}${p.lease?.slb ? ' (sale-leaseback)' : ''}</span>` : 'Owned'}</dd>
        <dt><${Term} id="appraisal">Appraised value<//></dt><dd><span data-tip=${p.own === 'own' ? tip('If you sold it today', ['A dealer pays about', money(p.value * dealerPct(P))], ['A sale and leaseback pays', money(p.value * slbPct(P))], ['Book value', money(p.book)], ['Gain or loss at the dealer', money(p.value * dealerPct(P) - (p.book || 0), { sign: true })]) : undefined} tabindex=${p.own === 'own' ? 0 : undefined}>${money(p.value)}</span></dd>
        ${p.own === 'own' && html`<dt><span class="term" tabindex="0" data-tip=${tip('Book value', 'What your accounts carry the aircraft at: its cost less depreciation so far.', 'Selling above it books a gain, below it a loss, in the month of the sale.')}>Book value</span></dt><dd>${money(p.book)}</dd>`}</dl>
      <dl class="dl"><dt><${Term} id="heavyCheck" extra=${[[idle ? 'Idle sister ships to cover it' : 'Spare to cover it', idle ? num(idle) : 'none: its flights are cancelled that month']]}>Next heavy check<//></dt><dd>${deadlineLabel(p.checkT, st)}${p.retireAtCheck ? html` <${Badge} tip="Flagged: it is sold (owned) or returned (leased) when the check falls due, instead of paying for the check.">out at check<//>` : ''}</dd><dt>Check cost</dt><dd>${money(p.checkCost)}</dd>
        <dt><${Term} id="cabin">Seats<//></dt><dd><span class="code">${p.cfgLabel}</span> · ${num(p.seats)}</dd>
        <dt><${Term} id="stage3">Noise<//></dt><dd>${m?.stage === 2 ? (p.hush ? 'Stage 2, hush-kitted' : 'Stage 2') : `Stage ${m?.stage ?? '—'}`}</dd></dl>
      <div class="col tight"><div class="small">${p.chain?.length ? html`<span class="code">${chainCode([p.base, ...p.chain])}</span>` : html`<span class="muted">No timetable</span>`}</div>
        <${DayBar} legs=${absLegs(p)} base=${p.base} problem=${!!p.problem} />
        <div class="xs muted">${p.chain?.length ? html`${p.legs.length} flights · ${num(p.blockDay, 1)} <${Term} id="util">block hours a day<//>` : html`Idle aircraft act as <${Term} id="spare">spares<//> for their type and its sister types.`}${p.problem ? ` · not flying: it ${p.problem}` : ''}</div></div>
    </div>
  <//>`;
}

/**
 * The regional partner's flying, shown with the fleet: these aircraft are not bought or scheduled tail by tail — each route carries a
 * number of weekly round trips in a seat class, flown by the partner (or your own subsidiary) in the type of the day.
 */
function RegionalPanel({ store }) {
  const st = store.game, me = store.me, g = st.game;
  const rows = useMemo(() => {
    const types = store.staticData?.regional || [], y = g.year, m = new Map();
    const typeOf = (cls) => types.filter((r) => r.cls === cls && y >= r.from && y <= r.to).sort((a, b) => b.from - a.from || (b.jet ? 1 : 0) - (a.jet ? 1 : 0))[0] || null;
    for (const r of me.routes || []) for (const ln of r.reg || []) {
      const cls = Number(String(ln.model).slice(1)), ty = typeOf(cls), e = m.get(cls) || m.set(cls, { id: cls, cls, ty, routes: 0, trips: 0, bh: 0, far: 0 }).get(cls);
      e.routes++; e.trips += ln.freq || 0; e.far = Math.max(e.far, r.d || 0);
      e.bh += (ln.freq || 0) * 2 * (ty?.speed ? ((r.d || 0) * NM_PER_MI) / ty.speed + 0.45 : (r.d || 0) / 300 + 0.4);
    }
    return [...m.values()].map((e) => ({ ...e, planes: Math.max(1, Math.ceil(e.bh / (8 * 7))) })).sort((a, b) => a.cls - b.cls);
  }, [me.routes, g.year]);
  if (!rows.length) return null;
  const owned = !!me.pol?.regionalOwned, last = me.fin?.length ? me.fin[me.fin.length - 1] : null;
  return html`<${Panel} class="c12" flush=${true} title="Regional partner flying" sub=${`${owned ? 'Your own regional subsidiary' : 'A contract regional carrier'} · about ${plural('aircraft', sum(rows, (r) => r.planes), 'aircraft')}${last?.regional ? ` · ${money(last.regional)} last month` : ''}`}
    tip=${tip('Regional partner flying', 'Small aircraft flown under your name by a regional carrier. You do not buy or schedule them one by one: you set how many round trips a week each route gets, and pay by the hour flown.', ['They use', 'your gates, half a gate each'], ['Flown by', owned ? 'your own subsidiary' : 'a contract carrier'], { note: 'The aircraft type is the partner’s choice and changes with the years.' })}
    actions=${html`<${Btn} small=${true} onClick=${() => go('routes')} tip="Add or change regional flights route by route">Manage on Routes<//><${Btn} small=${true} kind="ghost" onClick=${() => go('commercial')} tip="Own the regional carrier or contract it">${owned ? 'Subsidiary' : 'Contract'} →<//>`}>
    <${DataTable} rows=${rows} sortable=${false} columns=${[
      { key: 'ty', label: 'Type', render: (r) => html`<b>${r.ty?.name || `${r.cls}-seat regional`}</b><div class="muted xs">${r.ty ? `${num(r.ty.seats)} seats · ${r.ty.jet ? 'jet' : 'turboprop'}` : `${r.cls} seats`}</div>` },
      { key: 'planes', label: 'About', align: 'right', render: (r) => plural('aircraft', r.planes, 'aircraft'), tip: 'How many aircraft this much flying keeps busy, at about eight hours a day each' },
      { key: 'routes', label: 'Routes', align: 'right', format: (v) => num(v) },
      { key: 'trips', label: 'Round trips a week', align: 'right', format: (v) => num(v) },
      { key: 'far', label: 'Longest flight', align: 'right', format: (v) => `${num(v)} mi` },
    ]} />
  <//>`;
}

function AircraftTab({ store, planeId }) {
  const st = store.game, me = store.me, g = st.game, cpi = st.world?.cpi || 1, P = store.staticData?.params || {};
  const [listing, setListing] = useState(null);
  const [swap, setSwap] = useState(null); // { planes: pre-selected scheduled aircraft | null, clear }
  const fleet = me.fleet || [];
  const byModel = useMemo(() => {
    const m = new Map();
    for (const p of fleet) { const e = m.get(p.model) || m.set(p.model, { model: p.model, n: 0, sched: 0, idle: 0, down: 0, age: 0, block: 0, value: 0, leased: 0 }).get(p.model); e.n++; e.age += p.age; e.value += p.value; if (p.own === 'lease') e.leased++; if (p.status !== 'active') e.down++; if (p.chain?.length && !p.problem) { e.sched++; e.block += p.blockDay; } else if (p.status === 'active' && !p.chain?.length) e.idle++; }
    const famOf = (model) => aircraft(model)?.family || model;
    const famIdle = new Map(), famTarget = new Map();
    for (const e of m.values()) { const f = famOf(e.model); famIdle.set(f, (famIdle.get(f) || 0) + e.idle); famTarget.set(f, (famTarget.get(f) || 0) + (me.spareTarget?.[e.model] || 0)); }
    return [...m.values()].map((e) => { const target = me.spareTarget?.[e.model] || 0, fi = famIdle.get(famOf(e.model)) || 0; return { ...e, id: e.model, age: e.age / e.n, util: e.sched ? e.block / e.sched : null, seats: aircraft(e.model)?.seats, target,
      famIdle: fi, sister: fi - e.idle, famTarget: famTarget.get(famOf(e.model)) || 0,
      noSpare: e.sched > 0 && fi === 0, short: e.idle < target, canFree: e.sched > 0 && (e.idle < target || fi < 1) }; }).sort((a, b) => b.n - a.n);
  }, [fleet, me.spareTarget]);
  const noSpare = byModel.filter((e) => e.noSpare), short = byModel.filter((e) => e.short && !e.noSpare);
  const [spareMsg, setSpareMsg] = useState(null);
  const setSpares = (e, keep) => store.act({ type: 'spares', model: e.model, keep: clamp(keep, 0, 20) });
  const freeSpare = async (e) => {
    if (!(await confirmDialog({ title: `Free up a spare ${shortModel(e.model)}?`, text: 'Takes the least-used aircraft of this type off its timetable and re-times its flights onto sister ships where they fit; flights that do not fit are dropped.', confirmLabel: 'Free up a spare' }))) return;
    const r = await store.act({ type: 'spareFree', model: e.model }, { quiet: true });
    setSpareMsg(r.ok ? { kind: r.warnings?.length || !/Nothing was dropped/.test(r.message || '') ? 'warn' : 'good', message: r.message, warnings: r.warnings } : { kind: 'bad', message: r.error });
  };
  const needTarget = byModel.filter((e) => e.n >= 4 && !e.famTarget);
  const keepOneEach = async () => {
    let n = 0;
    for (const e of needTarget) { const r = await store.act({ type: 'spares', model: e.model, keep: 1 }, { quiet: true, refresh: false }); if (r.ok) n++; }
    await store.refresh();
    const still = needTarget.filter((e) => e.idle < 1 && e.sched > 0);
    setSpareMsg({ kind: still.length ? 'warn' : 'good', message: `Spare target set to 1 for ${plural('type', n)}. Automatic scheduling will leave one idle aircraft of each alone.${still.length ? ` ${still.map((e) => shortModel(e.model)).join(', ')} ${still.length === 1 ? 'has' : 'have'} none idle yet: use “Free up a spare” or add aircraft.` : ''}` });
  };
  const sel = planeId ? fleet.find((p) => p.id === planeId) : null;
  const act = async (action, clear, confirm) => { if (confirm && !(await confirmDialog(confirm))) return; const r = await store.act(action); if (r.ok) clear?.(); };
  const toolbar = (rows, clear) => {
    const ids = rows.map((p) => p.id), owned = rows.filter((p) => p.own === 'own'), leased = rows.filter((p) => p.own === 'lease');
    const hush = rows.filter((p) => { const m = aircraft(p.model); return m?.stage === 2 && m.hushkit && !p.hush; });
    const timed = rows.filter((p) => p.chain?.length);
    const hushCost = sum(hush, (p) => newPrice(aircraft(p.model), cpi) * (P.hushkitPct || 0));
    const rent = sum(owned, (p) => p.value * (st.market?.leaseRate || 0));
    const ownedV = sum(owned, (p) => p.value), ownedBook = sum(owned, (p) => p.book || 0), dealerGets = ownedV * dealerPct(P), slbGets = ownedV * slbPct(P), ownedTimed = owned.filter((p) => p.chain?.length).length;
    const pen = sum(leased, (p) => earlyPenalty(p, me, g, P)), deposits = sum(leased, (p) => p.lease?.deposit || 0), leasedRent = sum(leased, (p) => p.lease?.rent || 0);
    const stage2 = rows.some((p) => aircraft(p.model)?.stage === 2);
    const n = (list) => plural('aircraft', list.length, 'aircraft');
    return html`
      <${MenuBtn} small=${true} label="Sell ▾" disabled=${!owned.length}
        tip=${owned.length ? tip(`Sell ${n(owned)}`, 'To a dealer at once, or listed on the used market at your own price.', ['Appraised', money(ownedV)], ['A dealer pays about', money(dealerGets)], ['Book value', money(ownedBook)], ownedTimed ? { warn: `${plural('timetable', ownedTimed)} would be cleared.` } : null, { note: 'A dealer sale cannot be undone; a listing can be withdrawn until it sells.' }) : why('Select owned aircraft. Leased aircraft are returned, not sold.')} items=${[
        { label: `Sell ${owned.length} to dealers now`, tip: gloss('dealer', ['You receive about', money(dealerGets)], ['Gain or loss against book', money(dealerGets - ownedBook, { sign: true })], { note: 'Loans secured on the aircraft are paid down from 60% of the proceeds.' }),
          onClick: () => act({ type: 'sell', planeIds: owned.map((p) => p.id), how: 'dealer' }, clear, { title: `Sell ${plural('aircraft', owned.length, 'aircraft')} to dealers?`, text: `Appraised at ${money(sum(owned, (p) => p.value))}. Dealers pay at once but below the appraised value, and loans secured on the aircraft are paid down from the proceeds. Their timetables are cleared.`, confirmLabel: 'Sell', danger: true }) },
        { label: `List ${owned.length} for sale at a price…`, tip: gloss('listing', ['Highest asking price accepted', money(ownedV * LIST_CAP)], { note: 'Listed aircraft leave the fleet and their timetables at once; a listing lasts up to 24 months.' }), onClick: () => setListing({ planes: owned, clear }) },
      ]} />
      <${Btn} small=${true} disabled=${!leased.length}
        tip=${leased.length ? tip(`Return ${n(leased)} to the lessor`, 'The rent stops and the deposit comes back. Before the lease ends there is a charge of up to ' + plural('month', P.leaseEarlyMonths ?? 6) + ' of rent.', ['Rent that stops', `${money(leasedRent)} a month`], ['Deposits returned', money(deposits)], ['Early-return charge today', pen > 0 ? money(pen) : 'none'], { note: 'Cannot be undone. Their timetables are cleared.' }) : why('Select leased aircraft. Owned aircraft are sold, not returned.')}
        onClick=${() => act({ type: 'returnLease', planeIds: leased.map((p) => p.id) }, clear, { title: `Return ${plural('leased aircraft', leased.length, 'leased aircraft')}?`, text: `Monthly rent of ${money(sum(leased, (p) => p.lease?.rent))} stops and deposits come back. Returning before the lease ends costs several months of rent (waived under bankruptcy protection).`, confirmLabel: 'Return', danger: true })}>Return lease<//>
      <${Btn} small=${true} disabled=${!owned.length}
        tip=${owned.length ? gloss('slb', ['Cash now, about', money(slbGets)], ['Rent afterwards, about', `${money(rent)} a month for 5 years`], st.market?.lessorCap < 99 ? ['Lessor quota this year', num(st.market.lessorCap)] : null) : why('Select owned aircraft: only they can be sold and leased back.')}
        onClick=${() => act({ type: 'slb', planeIds: owned.map((p) => p.id) }, clear, { title: `Sale-leaseback of ${plural('aircraft', owned.length, 'aircraft')}?`, text: `A lessor buys them a little below the appraised ${money(sum(owned, (p) => p.value))} and leases them back for five years at about ${money(rent)} a month in total. They keep flying their timetables.`, confirmLabel: 'Sell and lease back' })}>Sale-leaseback<//>
      <${Btn} small=${true} disabled=${!hush.length}
        tip=${hush.length ? tip(`Fit hush kits to ${n(hush)}`, 'Makes Stage 2 aircraft legal to fly after the Stage 3 noise deadline, and lifts their resale value.', ['Cost', money(hushCost)], ['Per aircraft', `${pct(P.hushkitPct || 0)} of the type’s new price`], { note: 'Paid at once from cash or the credit line. Cannot be undone; the aircraft stay in service.' }) : why(stage2 ? 'The selected Stage 2 aircraft already have a hush kit, or no kit exists for their type.' : 'None of the selected aircraft is a Stage 2 type: they need no hush kit.')}
        onClick=${() => act({ type: 'hushkit', planeIds: hush.map((p) => p.id) }, clear, { title: `Hush-kit ${plural('aircraft', hush.length, 'aircraft')}?`, text: `Costs ${money(hushCost)}. Stage 2 aircraft cannot fly after the noise deadline without one.`, confirmLabel: 'Fit hush kits' })}>Hush-kit<//>
      ${(() => { const y = g.year, conv = rows.map((p) => ({ p, to: (store.staticData?.aircraft || []).find((m) => m.convertFrom === p.model && y >= m.from && y <= m.to + 2) })).filter((x) => x.to && x.p.own === 'own');
        if (!conv.length) return null; const to = conv[0].to, cost = sum(conv, (x) => newPrice(x.to, cpi) * 0.42);
        return html`<${Btn} small=${true} tip=${tip(`Re-engine as ${to.name}`, 'New engines on the same airframe: quiet enough for the noise rules and about a fifth less fuel. The aircraft keeps its cabin, timetable and age.', ['Aircraft', num(conv.length)], ['Cost', money(cost)], { note: 'Paid at once. Cannot be undone.' })}
          onClick=${() => act({ type: 'convert', planeIds: conv.map((x) => x.p.id) }, clear, { title: `Re-engine ${plural('aircraft', conv.length, 'aircraft')} as ${to.name}?`, text: `Costs ${money(cost)}, paid now. They keep flying their timetables with new engines.`, confirmLabel: 'Re-engine' })}>Re-engine<//>`; })()}
      <${MenuBtn} small=${true} label="Flags ▾" tip=${tip('Flags', 'Standing instructions for the selected aircraft: what happens at their next heavy check and at the end of their lease.', { note: 'Free. Change them back at any time before the date arrives.' })} items=${[
        { label: 'Sell or return at the next heavy check', tip: tip('Out at the check', 'When the heavy check falls due the aircraft is sold to a dealer (owned) or returned (leased) instead of paying for the check.', ['Check costs avoided', money(sum(rows, (p) => p.checkCost || 0))], { note: 'Its timetable stops then unless another aircraft takes it over.' }), onClick: () => act({ type: 'flag', planeIds: ids, retireAtCheck: true }, clear) },
        { label: 'Keep through the heavy check', tip: tip('Keep through the check', 'The default: the check is paid, the aircraft is out for a month and then flies on.', ['Check costs', money(sum(rows, (p) => p.checkCost || 0))]), onClick: () => act({ type: 'flag', planeIds: ids, retireAtCheck: false }, clear) },
        { label: 'Return at lease end', tip: leased.length ? tip('Return at lease end', 'The aircraft goes back to its lessor when the lease ends, even with the lease-renewal deputy on. No early-return charge.', ['Rent that will stop', `${money(leasedRent)} a month`]) : why('None of the selected aircraft is leased.'), onClick: () => act({ type: 'flag', planeIds: leased.map((p) => p.id), returnAtEnd: true }, clear), disabled: !leased.length },
        { label: 'Renew at lease end (if the deputy is on)', tip: leased.length ? gloss('depLease', ['Lease-renewal deputy', me.pol?.deputies?.leaseRenew ? 'on' : 'off: the aircraft still goes back']) : why('None of the selected aircraft is leased.'), onClick: () => act({ type: 'flag', planeIds: leased.map((p) => p.id), returnAtEnd: false }, clear), disabled: !leased.length },
      ]} />
      <${Btn} small=${true} disabled=${!timed.length}
        tip=${timed.length ? tip(`Clear ${plural('timetable', timed.length)}`, 'The aircraft become idle spares and their flights stop from this month. Their routes stay open.', { note: 'Costs nothing. To undo, build the timetable again on the Network screen.' }) : why('None of the selected aircraft has a timetable.')}
        onClick=${() => act({ type: 'tailClear', planeIds: timed.map((p) => p.id) }, clear, { title: `Clear ${plural('timetable', timed.length)}?`, text: 'The aircraft become idle. Their routes stay open.', confirmLabel: 'Clear', danger: true })}>Clear timetable<//>
      <${Btn} small=${true} disabled=${!timed.length} tip=${timed.length ? tip('Replace on timetables', `Hands the ${plural('timetable', timed.length)} of the selected aircraft to idle aircraft of another type.`, { note: 'Opens a dialog with a dry run; nothing changes until you apply it.' }) : why('Select scheduled aircraft: only they have a timetable to hand over.')} onClick=${() => setSwap({ planes: timed, clear })}>Replace on timetables…<//>`;
  };
  const idleOf = new Map(byModel.map((e) => [e.model, e.famIdle]));
  const soon = (p) => p.checkT - g.t <= 6;
  // ---- the aircraft list: one status per aircraft, what needs attention, filters, groups ----
  const isIdle = (p) => p.status === 'active' && !p.chain?.length;
  const leaseSoon = (p) => p.own === 'lease' && p.lease?.endT != null && p.lease.endT - g.t <= 6;
  const needsKit = (p) => { const m = aircraft(p.model); return m?.stage === 2 && !p.hush; };
  const oldAge = me.pol?.deputies?.renew || 25;
  const noSpareSet = new Set(noSpare.map((e) => e.model));
  const ATTN = [
    { id: 'problem', label: 'Not flying', warn: true, test: (p) => !!p.problem, text: 'Aircraft whose timetable cannot be flown: they earn nothing until it is fixed.' },
    { id: 'idle', label: 'Idle', test: isIdle, text: 'Aircraft with no timetable. A spare covers heavy checks for its type and its sister types; more than you need is money standing still.' },
    { id: 'check', label: 'Check within 6 months', warn: true, test: (p) => p.status === 'active' && soon(p), text: 'Heavy check due within six months: a month out of service and the cost shown, unless it is flagged to leave instead.' },
    { id: 'lease', label: 'Lease ends within 6 months', warn: true, test: leaseSoon, text: 'Leases about to end: the aircraft goes back unless it is renewed (the lease-renewal deputy, or a new lease).' },
    { id: 'nospare', label: 'No spare for its type', warn: true, test: (p) => noSpareSet.has(p.model), text: 'Every aircraft of these types and their sister types is scheduled: a heavy check or grounding cancels that aircraft’s flights for the month.' },
    { id: 'stage2', label: 'Needs a hush kit', warn: true, test: needsKit, text: 'Stage 2 aircraft without a hush kit: they cannot fly after the noise deadline.' },
    { id: 'old', label: `${oldAge} years or older`, test: (p) => p.age >= oldAge, text: 'The oldest aircraft: the most fuel and maintenance, and the first to replace.' },
  ].map((a) => ({ ...a, n: fleet.filter(a.test).length }));
  const [filt, setFilt] = useState('all');
  const [q, setQ] = useState('');
  const [own, setOwn] = useState('any');
  const [base, setBase] = useState('any');
  const [grouped, setGroupedRaw] = useState(() => local.get('fleet.grouped') !== false);
  const [more, setMoreRaw] = useState(() => local.get('fleet.more') === true);
  const [shut, setShut] = useState(() => new Set());
  const setGrouped = (v) => { setGroupedRaw(v); local.set('fleet.grouped', v); };
  const setMore = (v) => { setMoreRaw(v); local.set('fleet.more', v); };
  const bases = (() => { const m = new Map(); for (const p of fleet) if (p.base) m.set(p.base, (m.get(p.base) || 0) + 1); return [...m.entries()].sort((x, y) => y[1] - x[1]); })();
  const attn = ATTN.find((a) => a.id === filt);
  const needle = q.trim().toLowerCase();
  const shownPlanes = fleet.filter((p) => (!attn || attn.test(p)) && (own === 'any' || p.own === own) && (base === 'any' || p.base === base)
    && (!needle || [p.reg, p.model, aircraft(p.model)?.name, shortModel(p.model), p.base, p.base && apCode(p.base), p.base && airport(p.base)?.city].some((x) => x && String(x).toLowerCase().includes(needle))));
  const filtered = shownPlanes.length !== fleet.length;
  const resetFilters = () => { setFilt('all'); setQ(''); setOwn('any'); setBase('any'); };
  /** the state of one aircraft in plain words: what is wrong or due first, else flying or idle */
  const statusOf = (p) => {
    const out = [];
    if (p.problem) out.push({ kind: 'bad', label: 'Not flying', tip: tip('Not flying', `Its timetable ${p.problem}.`, { note: 'Open the row and edit the timetable; until then it earns nothing.' }) });
    if (p.status !== 'active') out.push({ kind: 'warn', label: p.status === 'check' ? 'In check' : 'Out of service', tip: p.status === 'check' ? gloss('heavyCheck') : tip('Out of service', 'Not available this month. A spare of its type, or a sister type of the same family, flies its timetable; with none, its flights are cancelled.') });
    if (leaseSoon(p)) out.push({ kind: 'warn', label: `Lease ends ${dateShort(p.lease.endT)}`, tip: tip('Lease ending', `${deadlineLabel(p.lease.endT, st)}.`, ['Rent', `${money(p.lease?.rent)} a month`], { note: p.returnAtEnd ? 'Flagged to go back at lease end.' : me.pol?.deputies?.leaseRenew ? 'The lease-renewal deputy renews it if it is still needed.' : 'The lease-renewal deputy is off: it goes back at lease end.' }) });
    if (p.status === 'active' && soon(p)) out.push({ kind: 'warn', label: `Check due ${dateShort(p.checkT)}`, tip: tip('Heavy check due', `${deadlineLabel(p.checkT, st)}: out of service for that month.`, ['Cost', money(p.checkCost)], p.retireAtCheck ? { note: 'Flagged: it is sold or returned instead of checked.' } : null) });
    if (needsKit(p)) out.push({ kind: 'warn', label: 'Stage 2', tip: gloss('stage3') });
    if (isIdle(p)) out.push({ label: 'Idle', tip: gloss('spare') });
    else if (!p.problem && p.status === 'active') out.push({ kind: 'ok', label: 'Flying', tip: tip('Flying', 'On a timetable that operates this month.', ['Flights a day', num(flightsPerDay(p), 1)], ['Block hours a day', num(p.blockDay, 1)]) });
    return out;
  };
  const STATUS_RANK = { 'Not flying': 0, 'In check': 1, 'Out of service': 1 };
  const allCols = [
            { key: 'reg', label: 'Tail', render: (p) => html`<${Code}>${p.reg}<//>`, tip: tip('Tail', 'The aircraft’s registration.', { note: 'Click a row for its timetable, dates and values; tick rows to act on several at once.' }) },
            { key: 'model', label: 'Type', sort: (p) => `${aircraft(p.model)?.seats || 0}`.padStart(4, '0') + p.model, render: (p) => html`<${TypeCell} model=${p.model} width=${40} extra=${[['This aircraft', `${p.reg} · ${num(p.age, 1)} years old`]]} />` },
            { key: 'age', label: 'Age', align: 'right', format: (v) => num(v, 1), tip: gloss('age') },
            { key: 'own', label: 'Owned / leased', tip: tip('Owned or leased', 'Owned: bought with cash or a secured loan; it can be sold, listed or sold and leased back.', 'Leased: a fixed monthly rent until the date shown; it can only be returned.', { note: 'Hover a row for its rent, deposit and what returning it would cost today.' }), sort: (p) => (p.own === 'lease' ? p.lease?.endT ?? 0 : -1),
              render: (p) => { const pen = earlyPenalty(p, me, g, P); return p.own === 'lease'
                ? html`<span data-tip=${tip(`${p.reg} · leased${p.lease?.slb ? ' back' : ''}`, ['Rent', `${money(p.lease?.rent)} a month`], ['Lease ends', deadlineLabel(p.lease?.endT, st)], ['Deposit held', money(p.lease?.deposit || 0)], ['Returning it today costs', pen > 0 ? money(pen) : 'nothing'], { note: p.returnAtEnd ? 'Flagged to go back at lease end.' : me.pol?.deputies?.leaseRenew ? 'The lease-renewal deputy renews it if it is still needed.' : 'The lease-renewal deputy is off: it goes back at lease end.' })}>Lease ${money(p.lease?.rent)}/mo <span class="muted">to ${dateShort(p.lease?.endT)}</span></span>`
                : html`<span data-tip=${tip(`${p.reg} · owned`, ['Appraised value', money(p.value)], ['Book value', money(p.book)], ['A dealer pays about', money(p.value * dealerPct(P))], ['A sale and leaseback pays', money(p.value * slbPct(P))])}>Owned</span>`; } },
            { key: 'value', label: 'Value', align: 'right', tip: gloss('appraisal'), render: (p) => html`<span data-tip=${p.own === 'own' ? tip(`${p.reg} · value`, ['Appraised', money(p.value)], ['Book', money(p.book)], ['Gain or loss if a dealer bought it', money(p.value * dealerPct(P) - (p.book || 0), { sign: true })]) : tip(`${p.reg} · value`, 'Appraised value of the aircraft. It belongs to the lessor: it is not yours to sell and is not in your marked equity.')}>${money(p.value)}</span>` },
            { key: 'checkT', label: 'Heavy check', tip: gloss('heavyCheck', { note: 'Date and cost of each aircraft’s next check. Amber: within six months.' }), render: (p) => { const idle = (idleOf.get(p.model) || 0) - (p.status === 'active' && !p.chain?.length ? 1 : 0);
              return html`<span data-tip=${tip(`${p.reg} · next heavy check`, `${deadlineLabel(p.checkT, st)}: out of service for that month.`, ['Cost', money(p.checkCost)], [p.chain?.length ? 'Spare to fly its timetable' : 'Timetable', p.chain?.length ? (idle > 0 ? `yes, ${num(idle)} idle of its type or a sister type` : 'none: its flights are cancelled that month') : 'none: it is idle'], p.retireAtCheck ? { note: 'Flagged: it is sold or returned instead of checked.' } : null)}><span class=${soon(p) ? 'warn-text' : ''}>${dateShort(p.checkT)}</span> <span class="muted">${money(p.checkCost)}</span></span>`; } },
            { key: 'base', label: 'Base', sort: (p) => (p.base ? apCode(p.base) : null), render: (p) => (p.base ? html`<${Code} ap=${p.base} link=${true} />` : html`<span class="muted">idle</span>`), tip: tip('Base', 'Where the aircraft starts and ends its rotation. An idle aircraft has none: it is a spare for its type and its sister types.') },
            { key: 'fpd', label: 'Flights/day', align: 'right', sort: (p) => flightsPerDay(p), render: (p) => (p.chain?.length ? num(flightsPerDay(p), 1) : '—'), tip: tip('Flights a day', 'Legs in the aircraft’s rotation × the days a week it operates ÷ 7.') },
            { key: 'blockDay', label: 'Block h/day', align: 'right', format: (v) => (v ? num(v, 1) : '—'), tip: gloss('util', { note: 'Here: this aircraft’s own timetable.' }) },
            { key: 'seats', label: 'Seat map', render: (p) => html`<span class="code">${p.cfgLabel || '—'}</span> <span class="muted">${num(p.seats)}</span>`, tip: gloss('cabin', ['Letters', 'F first · J business · W premium economy · Y economy'], { note: 'Change it on the Cabins tab.' }) },
            { key: 'flags', label: 'Flags', sort: false, tip: tip('Flags', ['not flying', 'its timetable cannot be flown'], ['in check', 'out of service this month'], ['Stage 2', 'needs a hush kit by the noise deadline'], ['out at check', 'sold or returned at its heavy check'], ['return at end', 'goes back when the lease ends'], ['leaseback', 'sold to a lessor and rented back']),
              render: (p) => { const m = aircraft(p.model); return html`${p.problem && html`<${Badge} kind="bad" tip=${tip('Not flying', `Its timetable ${p.problem}.`, { note: 'Open the row and edit the timetable; until then it earns nothing.' })}>not flying<//> `}${p.status !== 'active' && html`<${Badge} kind="warn" tip=${p.status === 'check' ? gloss('heavyCheck') : tip('Out of service', 'This aircraft is not available this month. A spare of its type, or a sister type of the same family, flies its timetable; with none, its flights are cancelled.')}>${p.status === 'check' ? 'in check' : p.status}<//> `}${m?.stage === 2 && (p.hush ? html`<${Badge} tip=${tip('Hush kit fitted', 'A Stage 2 aircraft that may keep flying after the noise deadline.')}>hush kit<//> ` : html`<${Badge} kind="warn" tip=${gloss('stage3', m.hushkit ? ['A kit for this aircraft', money(newPrice(m, cpi) * (P.hushkitPct || 0))] : { warn: 'No hush kit exists for this type: it must leave the fleet by the deadline.' })}>Stage 2<//> `)}${p.retireAtCheck && html`<${Badge} tip=${tip('Out at check', `Sold (owned) or returned (leased) when its heavy check falls due, ${deadlineLabel(p.checkT, st)}, instead of paying ${money(p.checkCost)} for it.`, { note: 'Change it with Flags in the action bar.' })}>out at check<//> `}${p.returnAtEnd && html`<${Badge} tip=${tip('Return at lease end', `Goes back to its lessor when the lease ends, ${deadlineLabel(p.lease?.endT, st)}. No early-return charge.`)}>return at end<//> `}${p.lease?.slb && html`<${Badge} tip=${gloss('slb')}>leaseback<//>`}`; } },
            { key: 'status', label: 'Status', sort: (p) => { const s = statusOf(p)[0]; return STATUS_RANK[s.label] ?? (s.kind === 'warn' ? 2 : s.label === 'Idle' ? 3 : 4); }, tip: tip('Status', 'What each aircraft is doing, and anything due soon.', ['Not flying', 'its timetable cannot be flown'], ['In check', 'out of service this month'], ['Lease ends / Check due', 'within six months'], ['Stage 2', 'needs a hush kit by the noise deadline'], ['Idle', 'no timetable: a spare'], ['Flying', 'on a timetable']),
              render: (p) => statusOf(p).map((s, i) => html`<${Badge} key=${i} kind=${s.kind} tip=${s.tip}>${s.label}<//> `) },
  ];
  const colByKey = Object.fromEntries(allCols.map((c) => [c.key, c]));
  const cols = (more ? ['reg', 'model', 'age', 'status', 'base', 'blockDay', 'fpd', 'own', 'value', 'checkT', 'seats', 'flags'] : ['reg', 'model', 'age', 'status', 'base', 'blockDay']).filter((k) => !(grouped && k === 'model')).map((k) => colByKey[k]);
  const groupHead = (model, rows) => { const e = byModel.find((x) => x.model === model), m = aircraft(model);
    return html`<span class="fl-group"><${MyPlane} model=${model} width=${52} /><b>${m?.name || model}</b><span class="muted">${plural('aircraft', rows.length, 'aircraft')}${e && rows.length !== e.n ? ` of ${num(e.n)}` : ''} · average age ${num(sum(rows, (p) => p.age) / rows.length, 1)} · ${num(rows.filter((p) => p.chain?.length && !p.problem).length)} flying · ${num(rows.filter(isIdle).length)} idle</span>${e?.noSpare ? html`<${Badge} kind="warn">no spare<//>` : ''}<a class="linkcode xs" href=${href('fleet', 'market', 'replace', model)} onClick=${(ev) => ev.stopPropagation()} data-tip="Opens the market showing only types of about this size that can fly the same routes">Find a replacement →</a></span>`; };
  // what needs the player, in plain words, each with its way out
  const attnN = (id) => ATTN.find((a) => a.id === id)?.n || 0;
  const showOnly = (id) => { setFilt(id); setTimeout(() => document.querySelector('.fl-bar')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30); };
  const surplus = byModel.reduce((n, e) => n + Math.max(0, e.idle - Math.max(e.target, 1)), 0);
  const todo = [
    attnN('problem') && { warn: true, text: html`<b>${plural('aircraft', attnN('problem'), 'aircraft')} cannot fly ${attnN('problem') === 1 ? 'its' : 'their'} timetable</b> and ${attnN('problem') === 1 ? 'earns' : 'earn'} nothing until it is fixed.`, act: html`<${Btn} small=${true} onClick=${() => showOnly('problem')}>Show ${attnN('problem') === 1 ? 'it' : 'them'}<//>` },
    noSpare.length && { warn: true, text: html`<b>No spare for ${noSpare.map((e) => shortModel(e.model)).join(', ')}.</b> If one goes into a heavy check or is grounded, its flights are cancelled for that month.`,
      act: noSpare.filter((e) => e.canFree).slice(0, 3).map((e) => html`<${Btn} key=${e.model} small=${true} tip="Takes the least-used one off its timetable and moves its flights to the others where they fit. Asks first." onClick=${() => freeSpare(e)}>Free up a ${shortModel(e.model)}<//>`) },
    short.length && { warn: true, text: html`<b>Fewer spares than you asked for:</b> ${short.map((e) => `${shortModel(e.model)} (${e.idle} of ${e.target})`).join(', ')}.`, act: short.filter((e) => e.canFree).slice(0, 3).map((e) => html`<${Btn} key=${e.model} small=${true} onClick=${() => freeSpare(e)}>Free up a ${shortModel(e.model)}<//>`) },
    surplus > 0 && { text: html`<b>${plural('idle aircraft', surplus, 'idle aircraft')} more than you need as spares.</b> They cost money every month and earn nothing.`, act: html`<${Btn} small=${true} onClick=${() => go('network')}>Give them flights<//><${Btn} small=${true} onClick=${() => go('fleet', 'market', 'sell')}>Sell or hand back<//>` },
    attnN('stage2') && { text: html`<b>${plural('noisy aircraft', attnN('stage2'), 'noisy aircraft')} without a hush kit.</b> They are banned from the <${Term} id="stage3">noise deadline<//> unless fitted with one or replaced.`, act: html`<${Btn} small=${true} onClick=${() => showOnly('stage2')}>Show them<//>` },
    attnN('lease') && { text: html`<b>${plural('lease', attnN('lease'))} ${attnN('lease') === 1 ? 'ends' : 'end'} within six months.</b> ${me.pol?.deputies?.leaseRenew ? 'Your deputy renews them unless you flag them to go back.' : 'The aircraft go back to the lessor and their flights stop.'}`, act: html`<${Btn} small=${true} onClick=${() => showOnly('lease')}>Show them<//>` },
    attnN('check') && { text: html`<b>${plural('heavy check', attnN('check'))} within six months.</b> Each aircraft is out for a month; the cost is on the Plan ahead tab.`, act: html`<${Btn} small=${true} onClick=${() => showOnly('check')}>Show them<//><${Btn} small=${true} kind="ghost" onClick=${() => go('fleet', 'profile')}>Plan ahead<//>` },
  ].filter(Boolean);
  if (!fleet.length) return html`<${Panel}><${EmptyState} glyph="✈" title="No aircraft" text="An airline with no aircraft flies nothing. Used aircraft arrive within a month or two; a new order takes a year or more." action=${html`<${Btn} kind="primary" onClick=${() => go('fleet', 'market')}>Aircraft market<//>`} /><//>`;
  return html`<div>
    ${sel && html`<${PlaneDetail} store=${store} p=${sel} />`}
    <${Panel} class="mb-3" title="Needs you" sub=${todo.length ? plural('thing', todo.length) : 'nothing right now'}>
      ${todo.length ? html`<ul class="fl-todo">${todo.map((x, i) => html`<li key=${i} class=${x.warn ? 'warn' : ''}><span class="grow">${x.text}</span><span class="row tight">${x.act}</span></li>`)}</ul>`
        : html`<div class="muted small">Every aircraft is flying or held as a spare, and nothing is due in the next six months.</div>`}
    <//>
    ${spareMsg && html`<div class=${cx('banner mb-3', spareMsg.kind)}><span class="ico">${spareMsg.kind === 'good' ? '✓' : '!'}</span><div class="grow"><b>${spareMsg.message}</b>
      ${spareMsg.warnings?.length > 0 && html`<ul>${spareMsg.warnings.slice(0, 8).map((x, i) => html`<li key=${i}>${x}</li>`)}</ul>`}</div>
      <button type="button" class="btn ghost sm icon" aria-label="Dismiss" onClick=${() => setSpareMsg(null)}>✕</button></div>`}
    <div class="grid">
      <${Panel} class="c12" flush=${true} title="Types and spares" sub=${`${plural('aircraft', fleet.length, 'aircraft')} · flying ${num(me.util, 1)} hours a day on average`}
        actions=${html`<${Btn} small=${true} kind="primary" disabled=${!fleet.some((p) => p.chain?.length)} tip=${fleet.some((p) => p.chain?.length) ? tip('Replace aircraft on timetables', 'Hands the timetables of a whole type, or of the aircraft you ticked, to idle aircraft of another type: fleet replacement in one step.', { note: 'Shows a dry run first; nothing changes until you apply it.' }) : why('No aircraft has a timetable yet: there is nothing to hand over.')} tipPos="left" onClick=${() => setSwap({ planes: null })}>Replace aircraft on timetables…<//><${Btn} small=${true} disabled=${!needTarget.length} tip=${needTarget.length ? tip('Keep 1 spare of every type', `Sets “spares to keep” to 1 for ${needTarget.map((e) => shortModel(e.model)).join(', ')}: the types with four or more aircraft and no target yet.`, { note: 'Free, and it takes no aircraft off its timetable. Change any target in the table.' }) : why('Every type with four or more aircraft already has a spare target.')} tipPos="left" onClick=${keepOneEach}>Keep 1 spare of every type<//>`}>
        <div class="nsf-note">An idle aircraft is a spare: it steps in when one of its type, or a sister type, is in a heavy check or grounded. With no spare, those flights are cancelled that month. <b>Spares to keep</b> tells the automatic scheduling how many to leave alone.</div>
        <${RenewControl} store=${store} compact=${true} />
        <${DataTable} rows=${byModel} sortable=${true} onRowClick=${(e) => go('fleet', 'cabins', e.model)}
          footer=${{ model: 'Fleet', n: fleet.length, sched: sum(byModel, (e) => e.sched), idle: sum(byModel, (e) => e.idle), value: sum(byModel, (e) => e.value) }}
          columns=${[
            { key: 'model', label: 'Type', sort: (e) => aircraft(e.model)?.name, render: (e) => (e.id ? html`<${TypeCell} model=${e.model} label=${aircraft(e.model)?.name || e.model} strong=${true} width=${48} extra=${[['You operate', `${num(e.n)} · ${num(e.sched)} scheduled, ${num(e.idle)} idle`], ['Average age', `${num(e.age, 1)} years`], { note: 'Click the row for this type’s cabin layout.' }]} />` : html`<span class="strong">${e.model}</span>`) },
            { key: 'n', label: 'Aircraft', align: 'right', format: (v) => num(v) },
            { key: 'sched', label: 'Flying', align: 'right', format: (v) => num(v), tip: tip('Scheduled', 'Aircraft of this type on a timetable that can be flown.', 'An aircraft whose timetable cannot fly counts neither here nor as idle: it shows “not flying” in the table below.') },
            { key: 'idle', label: 'Idle', align: 'right', format: (v) => num(v), tip: gloss('spare') },
            { key: 'target', label: 'Spares to keep', tip: tip('Spares to keep', 'How many idle aircraft of this type every automatic tool must leave alone: add round trip, auto-draft and the deputies.', 'Changing the number moves no aircraft and costs nothing. A spare still costs its lease or capital every month.', { note: 'Change it at any time.' }), sort: (e) => e.target, render: (e) => html`<div class="nsf-spares">
              <span class="nsf-stepper" role="group" aria-label=${`Spares to keep, ${shortModel(e.model)}`}>
                <${Btn} small=${true} icon=${true} disabled=${e.target <= 0} tip=${e.target <= 0 ? why('Already keeping none of this type back.') : 'Keep one fewer spare: automatic scheduling may use it'} aria-label="Keep one fewer" onClick=${() => setSpares(e, e.target - 1)}>−<//>
                <b class="num" aria-live="polite">${e.target}</b>
                <${Btn} small=${true} icon=${true} disabled=${e.target >= Math.min(20, e.n)} tip=${e.target >= Math.min(20, e.n) ? why(e.n < 20 ? `You have only ${plural('aircraft', e.n, 'aircraft')} of this type.` : 'Twenty is the most a type can keep back.') : 'Keep one more spare: automatic scheduling leaves it idle'} aria-label="Keep one more" onClick=${() => setSpares(e, e.target + 1)}>+<//>
              </span>
              ${e.noSpare ? html`<span data-tip=${gloss('spare', { warn: `Every ${shortModel(e.model)} and sister type is scheduled: a heavy check or grounding cancels that aircraft’s flights for the month.` })}><${Badge} kind="warn">no spare<//></span>`
                : html`<span class=${cx('small', e.short ? 'warn-text strong' : 'muted')} data-tip=${e.short ? why(`${num(e.idle)} idle, ${num(e.target)} asked for: free up a spare or add aircraft of this type.`) : undefined}>${e.target ? `${e.idle} of ${e.target} spare` : e.idle ? `${e.idle} idle` : e.sched && e.sister > 0 ? html`<span data-tip=${gloss('spare', { note: `No idle ${shortModel(e.model)}, but ${plural('idle sister aircraft', e.sister, 'idle sister aircraft')} of the same family can cover it.` })}>covered by a sister type</span>` : 'none flying'}</span>`}
              ${e.canFree && html`<${Btn} small=${true} tip=${tip('Free up a spare', 'Takes the least-used aircraft of this type off its timetable and re-times its flights onto sister ships where they fit. Flights that do not fit are dropped.', ['Idle now', num(e.idle)], ['Spares asked for', num(e.target)], { note: 'Asks first and reports what was dropped. To undo, give the aircraft a timetable again.' })} onClick=${() => freeSpare(e)}>Free up a spare<//>`}
            </div>` },
            { key: 'age', label: 'Average age', align: 'right', format: (v) => (v == null ? '' : `${num(v, 1)} y`), tip: gloss('age', { note: 'The Plan ahead tab shows what the coming years bring.' }) },
          ]} />
      <//>
      <${RegionalPanel} store=${store} />
      <${Panel} class="c12" flush=${true} title="Aircraft" sub=${shownPlanes.length === fleet.length ? 'Tick aircraft to sell, return, refinance or flag them' : `${num(shownPlanes.length)} of ${num(fleet.length)} shown`} tip=${tip('Aircraft', 'One row per aircraft, grouped by type. Tick rows (or a whole type) to act on several at once: the action bar appears above the table and each button states what it pays or costs for the ticked aircraft.', { note: 'Click a row for that aircraft’s timetable, dates and values.' })}
        actions=${html`<${Btn} small=${true} tip="Used aircraft for sale or lease, new aircraft to order, and your standing buy orders" tipPos="left" onClick=${() => go('fleet', 'market')}>Aircraft market<//>`}>
        <div class="fl-bar">
          <div class="row tight fl-chips" role="group" aria-label="Show">
            <button type="button" class=${cx('chip', filt === 'all' && 'on')} aria-pressed=${String(filt === 'all')} onClick=${() => setFilt('all')}>All <span class="muted">${num(fleet.length)}</span></button>
            ${ATTN.filter((a) => a.n > 0).map((a) => html`<button type="button" key=${a.id} class=${cx('chip', a.warn && 'attn', filt === a.id && 'on')} aria-pressed=${String(filt === a.id)} data-tip=${tip(a.label, a.text, { note: filt === a.id ? 'Click: show all aircraft again.' : 'Click: show only these.' })} onClick=${() => setFilt(filt === a.id ? 'all' : a.id)}>${a.label} <b>${num(a.n)}</b></button>`)}
          </div>
          <div class="row tight fl-find">
            <${TextField} small=${true} value=${q} onInput=${setQ} placeholder="Tail, type or base" aria-label="Search aircraft" />
            <${Select} small=${true} aria-label="Owned or leased" value=${own} onChange=${(v) => setOwn(v || 'any')} options=${[{ value: 'any', label: 'Owned and leased' }, { value: 'own', label: `Owned (${num(fleet.filter((p) => p.own === 'own').length)})` }, { value: 'lease', label: `Leased (${num(fleet.filter((p) => p.own === 'lease').length)})` }]} />
            ${bases.length > 1 && html`<${Select} small=${true} aria-label="Base" value=${base} onChange=${(v) => setBase(v || 'any')} options=${[{ value: 'any', label: 'Any base' }, ...bases.map(([id, n]) => ({ value: id, label: `${apCode(id)} (${num(n)})` }))]} />`}
            <${Toggle} label="Group by type" checked=${grouped} onChange=${setGrouped} tip="One block per aircraft type, with a header you can fold and tick" />
            ${grouped && html`<button type="button" class="linkbtn small" onClick=${() => setShut(shut.size ? new Set() : new Set(byModel.map((e) => e.model)))}>${shut.size ? 'Expand all' : 'Collapse all'}</button>`}
            <${Toggle} label="More columns" checked=${more} onChange=${setMore} tip=${tip('More columns', 'Adds owned or leased with the rent, appraised value, the heavy-check date and cost, flights a day, the seat map and the standing flags.', { note: 'All of it is also in the panel that opens when you click a row.' })} />
            ${filtered && html`<button type="button" class="linkbtn small" onClick=${resetFilters}>Show all</button>`}
          </div>
        </div>
        <${DataTable} rows=${shownPlanes} selectable=${true} toolbar=${toolbar} activeKey=${planeId} onRowClick=${(p) => go('fleet', p.id)} maxHeight=${680} defaultSort=${{ key: 'reg', dir: 'asc' }}
          empty=${html`No aircraft matches. <button type="button" class="linkbtn" onClick=${resetFilters}>Show all</button>`}
          groupBy=${grouped ? (p) => p.model : undefined} groupOrder=${byModel.map((e) => e.model)} collapsed=${shut} onCollapse=${setShut} groupHead=${groupHead}
          columns=${cols} />
      <//>
    </div>
    ${listing && html`<${ListDialog} store=${store} planes=${listing.planes} onClose=${(ok) => { if (ok) listing.clear?.(); setListing(null); }} />`}
    ${swap && html`<${SwapDialog} store=${store} planes=${swap.planes} onClose=${(ok) => { if (ok) swap.clear?.(); setSwap(null); }} />`}
  </div>`;
}

// =====================================================================================================
// Cabins
// =====================================================================================================
const CABINS = [
  { k: 'F', name: 'First', color: 'var(--s1)' },
  { k: 'J', name: 'Business', color: 'var(--s2)' },
  { k: 'W', name: 'Premium Economy', color: 'var(--s3)' },
  { k: 'Y', name: 'Economy', color: 'var(--s4)' },
];
const cabinSells = (wide) => ({
  F: wide ? 'First: a small share of business travellers on long routes pay several times the fare. Demand fades after 2000 as flat-bed Business takes over.' : 'First: the domestic recliner. A steady slice of business travellers pays a moderate premium, more on longer flights.',
  J: wide ? 'Business: the long-haul money-maker. The longer the route and the newer your premium seats, the more business travellers buy it.' : 'Business: a transcontinental flat seat. Takes a lot of floor; pays on long, business-heavy routes only.',
  W: wide ? 'Premium Economy (from 1999): business travellers on a budget and some leisure travellers pay a modest premium.' : 'Extra-legroom economy (from 1999): a small premium from business travellers and a few leisure travellers.',
  Y: 'Economy: everyone else. Tight pitch fits more seats but puts travellers off, business travellers most of all.',
});
const sameCfg = (a, b) => !!a && !!b && ['F', 'J', 'W', 'Y'].every((k) => (a[k] || 0) === (b[k] || 0)) && !!a.dense === !!b.dense;

function CabinsTab({ store, model, planeId }) {
  const st = store.game, me = store.me, g = st.game, cpi = st.world?.cpi || 1, P = store.staticData?.params || {};
  const fleet = me.fleet || [];
  const models = useMemo(() => [...new Set([...fleet.map((p) => p.model), ...(me.orders || []).map((o) => o.model)])].sort((a, b) => (aircraft(a)?.seats || 0) - (aircraft(b)?.seats || 0)), [fleet, me.orders]);
  const cur = models.includes(model) ? model : models[0];
  const m = aircraft(cur);
  const planes = fleet.filter((p) => p.model === cur);
  const [pick, setPick] = useState(() => new Set(planeId ? [planeId] : []));
  const [scope, setScope] = useState(planeId ? 'pick' : 'all');
  const [cfg, setCfg] = useState(null);
  const info = useLoad(() => (cur ? api.gget('cabins', { model: cur }) : null), `${cur}|${g.t}|${me.pol?.premiumGen}|${JSON.stringify(me.cfg?.[cur] ?? null)}`);
  const data = info.data && info.data.model === cur ? info.data : null;
  useEffect(() => { setPick(new Set(planeId && fleet.some((p) => p.id === planeId && p.model === cur) ? [planeId] : [])); setScope(planeId ? 'pick' : 'all'); setCfg(null); }, [cur, planeId]);
  const picked = planes.filter((p) => pick.has(p.id));
  const baseCfg = scope === 'pick' && picked.length ? picked[0].cfg : data?.current || planes[0]?.cfg || null;
  const c = cfg || baseCfg;
  if (!models.length) return html`<${Panel}><${EmptyState} glyph="✈" title="No aircraft" text="Cabin layouts are set per aircraft type. Once you have aircraft, or have ordered some, each type gets a floor plan here." action=${html`<${Btn} kind="primary" onClick=${() => go('fleet', 'market')}>Aircraft market<//>`} /><//>`;
  if (!data || !c) return html`<${Panel} title="Cabins">${info.error ? html`<div class="empty">${info.error}</div>` : html`<div class="empty"><${Spinner} /></div>`}<//>`;
  const A = data.seatArea, area = data.area, year = g.year;
  const used = { F: (c.F || 0) * A.F, J: (c.J || 0) * A.J, W: (c.W || 0) * A.W, Y: (c.Y || 0) * (c.dense ? A.Yd : A.Y) };
  const total = used.F + used.J + used.W + used.Y, seats = (c.F || 0) + (c.J || 0) + (c.W || 0) + (c.Y || 0), free = area - total;
  const errs = [];
  if (total > area + 0.5) errs.push(`This layout does not fit: it needs ${pct(total / area - 1)} more floor than the ${m.name} has. Take out some seats.`);
  if (seats < 10) errs.push('A layout needs at least 10 seats.');
  if ((c.W || 0) > 0 && year < 1999) errs.push('Premium economy and extra-legroom cabins do not exist before 1999.');
  const set = (patch) => setCfg({ F: c.F || 0, J: c.J || 0, W: c.W || 0, Y: c.Y || 0, dense: !!c.dense, ...patch });
  const fillY = (base = c) => Math.max(0, Math.floor((area - (base.F || 0) * A.F - (base.J || 0) * A.J - (base.W || 0) * A.W) / (base.dense ? A.Yd : A.Y) + 1e-6));
  const targets = (scope === 'pick' ? picked : planes).filter((p) => !sameCfg(p.cfg, c));
  const founding = !!me.founding || g.phase === 'lobby';
  const cost = founding ? 0 : targets.length * newPrice(m, cpi) * (P.reconfigPct || 0);
  const typeChange = scope === 'all' && data.current && !sameCfg(data.current, c);
  const apply = async () => { const r = await store.act(scope === 'pick' ? { type: 'cfg', planeIds: picked.map((p) => p.id), cfg: c } : { type: 'cfg', model: cur, cfg: c }); if (r.ok) setCfg(null); };
  const sells = cabinSells(m.cat === 'WB');
  const curSeats = baseCfg ? (baseCfg.F || 0) + (baseCfg.J || 0) + (baseCfg.W || 0) + (baseCfg.Y || 0) : seats;
  return html`<div>
    <div class="row mb-3"><${PillTabs} small=${true} tabs=${models.map((id) => ({ id, label: `${shortModel(id)} · ${fleet.filter((p) => p.model === id).length || 'on order'}` }))} value=${cur} onChange=${(id) => go('fleet', 'cabins', id)} /></div>
    <div class="grid">
      <${Panel} class="c8" title=${html`<span class="plane-cell" data-tip=${planeTip(cur)}><${MyPlane} model=${cur} width=${72} /><span>${m.name} cabin</span></span>`} sub=${`${m.cat === 'WB' ? 'Widebody' : 'Narrowbody'} · room for up to ${num(Math.floor(area / A.Yd + 1e-6))} economy seats at a tight pitch`}
        tip=${gloss('cabin', ['Floor area', `${num(area)} units`], ['One unit', 'a tight-pitch economy seat'], ['Refit, per aircraft', founding ? 'free in the founding phase' : money(newPrice(m, cpi) * (P.reconfigPct || 0))])}>
        <h4 class="mb-2">Pick a layout</h4>
        <div class="nsf-presets">${data.presets.map((p) => html`<button type="button" key=${p.id} class=${cx('card', sameCfg(p.cfg, c) && 'selected')} data-tip=${tip(p.label, [['First', p.cfg.F], ['Business', p.cfg.J], [m.cat === 'WB' ? 'Premium economy' : 'Extra legroom', p.cfg.W], ['Economy', p.cfg.Y]].filter((x) => x[1] > 0).map((x) => `${num(x[1])} ${x[0].toLowerCase()}`).join(' · ') + (p.cfg.dense ? ' at tight pitch' : ''), ['Seats', `${num(p.seats)}${curSeats ? ` (${p.seats - curSeats >= 0 ? '+' : '−'}${Math.abs(p.seats - curSeats)} vs now)` : ''}`], { note: 'Loads the layout into the editor. Nothing changes until you press Refit.' })} onClick=${() => setCfg({ ...p.cfg })}>
          <span class="strong small">${p.label}</span><span class="code small">${p.text}</span><span class="muted xs">${num(p.seats)} seats</span></button>`)}</div>
        <h4 class="mt-4 mb-2">Or set the seats yourself</h4>
        <div class="nsf-floor" role="img" aria-label=${`Floor area used: ${CABINS.map((cb) => `${cb.name} ${num(used[cb.k], 0)}`).join(', ')} of ${area}`}>
          ${CABINS.map((cb) => used[cb.k] > 0 && html`<i key=${cb.k} style=${{ width: (used[cb.k] / Math.max(area, total)) * 100 + '%', background: cb.color }} title=${`${cb.name}: ${c[cb.k]} seats × ${num(cb.k === 'Y' && c.dense ? A.Yd : A[cb.k], 2)} = ${num(used[cb.k], 1)} units`}><span>${cb.k}${c[cb.k]}</span></i>`)}
          ${free > 0.5 && html`<i class="free" style=${{ width: (free / Math.max(area, total)) * 100 + '%' }} title=${`${num(free, 1)} units unused`}><span>${num(free, 0)} free</span></i>`}
          ${total > area + 0.5 && html`<b class="limit" style=${{ left: (area / total) * 100 + '%' }}></b>`}
        </div>
        <div class="row between small mt-1"><span class=${total > area + 0.5 ? 'neg strong' : 'muted'}>${pct(Math.min(9.99, total / area))} of the floor used${free >= A.Y ? ` · room for ${num(Math.floor(free / A.Y))} more economy ${Math.floor(free / A.Y) === 1 ? 'seat' : 'seats'}` : ''}</span><span><b class="big num">${num(seats)}</b> seats${seats !== curSeats ? html` <span class="muted">(${seats > curSeats ? '+' : '−'}${Math.abs(seats - curSeats)} vs now)</span>` : ''}</span></div>
        <div class="nsf-cabins mt-3">
          ${CABINS.map((cb) => html`<div class="cab" key=${cb.k}>
            <${NumberField} label=${html`<span><i class="nsf-key" style=${{ background: cb.color }}></i>${cb.k === 'W' && m.cat !== 'WB' ? 'Extra legroom' : cb.name}</span>`} value=${c[cb.k] || 0} min=${0} max=${cb.k === 'Y' ? 900 : 600} disabled=${cb.k === 'W' && year < 1999}
              tip=${tip(cb.k === 'W' && m.cat !== 'WB' ? 'Extra legroom' : cb.name, sells[cb.k].replace(/^[^:]+: /, '').replace(/^./, (ch) => ch.toUpperCase()), ['Floor per seat', `${num(cb.k === 'Y' && c.dense ? A.Yd : A[cb.k], 2)} units`], ['Economy seats it displaces', num((cb.k === 'Y' && c.dense ? A.Yd : A[cb.k]) / A.Y, 1)], ['Fitted now', `${num(c[cb.k] || 0)} seats · ${num(used[cb.k], 0)} units`], cb.k === 'W' && year < 1999 ? { warn: 'Not invented yet: available from 1999.' } : null)}
              hint=${cb.k === 'Y' ? (c.dense ? 'tight pitch' : 'standard pitch') : `each takes the room of ${num(A[cb.k] / A.Y, 1)} economy seats`} onChange=${(v) => set({ [cb.k]: Math.max(0, Math.round(v)) })} />
          </div>`)}
        </div>
        <div class="row mt-2"><${Toggle} label="Tight pitch in economy" checked=${!!c.dense} onChange=${(v) => set({ dense: v })} tip=${tip('Tight pitch', 'Less legroom, more economy seats on the same floor. Travellers notice: appeal falls, business travellers’ most of all.', ['Floor per economy seat', `${num(A.Yd, 2)} units instead of ${num(A.Y, 2)}`], ['Economy seats this floor could hold', `${num(Math.floor(area / A.Yd))} instead of ${num(Math.floor(area / A.Y))}`])} />
          <${Btn} small=${true} tip=${`Sets economy to the most seats that fit beside the premium cabins: ${num(fillY())} on this floor`} onClick=${() => set({ Y: fillY() })}>Fill the rest with economy<//>
          ${cfg && html`<${Btn} small=${true} kind="ghost" tip="Back to the layout the aircraft have now. Nothing has been changed yet." onClick=${() => setCfg(null)}>Reset<//>`}</div>
        ${errs.map((e, i) => html`<div class="banner bad mt-2" key=${i}><span class="ico">!</span><div>${e}</div></div>`)}
        <h4 class="mt-4 mb-2">What each cabin sells</h4>
        <ul class="plain nsf-sells">${CABINS.map((cb) => html`<li key=${cb.k}><i class="nsf-key" style=${{ background: cb.color }}></i><span class="dim small">${sells[cb.k]}</span></li>`)}</ul>
      <//>
      <${Panel} class="c4" title="Apply to">
        <div class="col">
          <label class="check" data-tip=${tip('The type standard', 'Refits every aircraft of the type that differs, and aircraft delivered later arrive in this layout.')}><input type="radio" name="nsf-scope" checked=${scope === 'all'} onChange=${() => setScope('all')} /><span>All ${num(planes.length)} ${shortModel(cur)} aircraft and future deliveries</span></label>
          <label class="check" data-tip=${planes.length ? tip('A sub-fleet', 'Refits only the ticked aircraft, for example a few long-haul aircraft with more premium seats. The type standard stays as it is.') : why('You have no aircraft of this type yet: only the standard for future deliveries can be set.')}><input type="radio" name="nsf-scope" checked=${scope === 'pick'} disabled=${!planes.length} onChange=${() => setScope('pick')} /><span>Only the aircraft ticked below</span></label>
        </div>
        ${planes.length > 0 && html`<div class="nsf-picklist one mt-2">${planes.map((p) => html`<label class="check" key=${p.id}><input type="checkbox" disabled=${scope !== 'pick'} checked=${scope === 'all' || pick.has(p.id)} onChange=${() => { const s = new Set(pick); if (s.has(p.id)) s.delete(p.id); else s.add(p.id); setPick(s); }} />
          <span class="code">${p.reg}</span><span class="code muted xs">${p.cfgLabel}</span>${!sameCfg(p.cfg, c) && (scope === 'all' || pick.has(p.id)) && html`<${Badge} kind="info" tip=${tip('Refit', 'This aircraft’s seats differ from the layout you are applying: it is refitted, at the cost shown below, and is out of service a few days.')}>refit<//>`}</label>`)}</div>`}
        <hr />
        <dl class="dl"><dt>Aircraft to refit</dt><dd>${num(targets.length)}</dd><dt>Cost</dt><dd>${founding ? 'free (founding phase)' : money(cost)}</dd></dl>
        <div class="muted xs mt-2">A refit costs ${pct(P.reconfigPct || 0, 1)} of the new price per aircraft (${money(newPrice(m, cpi) * (P.reconfigPct || 0))} for this type)${founding ? '; it is free while the founding allowance lasts' : ''}. Aircraft already in this layout cost nothing.</div>
        <div class="row mt-3"><${Btn} kind="primary" disabled=${errs.length > 0 || (!targets.length && !typeChange) || (scope === 'pick' && !picked.length)}
          tip=${errs.length ? why(errs[0]) : scope === 'pick' && !picked.length ? why('Tick at least one aircraft below, or apply to all of them.') : !targets.length && !typeChange ? why('Every aircraft concerned already has this layout.') : tip(targets.length ? `Refit ${plural('aircraft', targets.length, 'aircraft')}` : 'Set the type standard', targets.length ? 'The new layout flies from next month; the aircraft stay in service.' : 'No aircraft changes now; future deliveries arrive in this layout.', ['Cost', founding ? 'free (founding phase)' : money(cost)], ['Seats per aircraft', `${num(seats)}${seats !== curSeats ? ` (${seats > curSeats ? '+' : '−'}${Math.abs(seats - curSeats)})` : ''}`], { note: targets.length ? 'To undo, refit again: each refit is paid for.' : 'Change it again at any time.' })} onClick=${apply}>${targets.length ? `Refit ${plural('aircraft', targets.length, 'aircraft')}` : typeChange ? 'Set as the type standard' : 'Nothing to change'}<//></div>
      <//>
    </div>
  </div>`;
}

// =====================================================================================================
// Market: the cost model the shop ranks types with (_shop.js)
// =====================================================================================================
/**
 * What one seat costs over one mile on a flight of `stage` statute miles. Running cost is fuel, cockpit crew and maintenance (which
 * rises with the aircraft's age, as in the engine: econ.js); ownership is the aircraft's price spread over the flights it makes.
 */
function costOf(m, stage, util, fuelPrice, rate, basis, cpi, age = 0, K = {}) {
  const bh = (stage * NM_PER_MI) / m.speed + 0.45;
  const inRange = stage * NM_PER_MI * 1.06 <= m.range;
  const seatMi = m.seats * stage;
  const fuel = ((m.fuel * bh) / KG_PER_GAL) * fuelPrice;
  const flightsMonth = (util / bh) * 30.4;
  const own = (basis * rate) / flightsMonth;
  // cockpit pay rises with the size of the aircraft, as in the engine (m.seats0: the type's standard seat count when m.seats is your own layout)
  const crew = ((K.cockpitBase ?? 440) + (K.cockpitPerSeat ?? 2.9) * (m.seats0 ?? m.seats)) * (m.crew === 3 ? K.cockpit3 ?? 1.38 : 1) * cpi * bh;
  const ageF = age <= 8 ? 0.8 + 0.025 * age : 1 + 0.025 * (age - 8);
  const maint = bh * (K.maintPerHr ?? 880) * (m.maint || 1) * ageF * cpi;
  return { bh, inRange, fuel: fuel / seatMi, own: own / seatMi, crew: crew / seatMi, maint: maint / seatMi, run: (fuel + crew + maint) / seatMi, total: (fuel + own + crew + maint) / seatMi };
}
// =====================================================================================================
// Market: dialogs
// =====================================================================================================
function OfferDialog({ store, L, onClose, mode0, cabin }) {
  const st = store.game, g = st.game, mk = st.market, m = aircraft(L.model), P = store.staticData?.params || {}, me = store.me;
  const mine = L.myOffer;
  const [mode, setMode] = useState(mine ? (mine.mode === 'lease' ? 'lease' : mine.finance === 'loan' ? 'loan' : 'cash') : mode0 === 'lease' && L.leasable ? 'lease' : 'cash');
  const [amount, setAmount] = useState(mine?.mode === 'buy' ? Math.max(mine.amount, L.ask) : L.ask);
  const [term, setTerm] = useState(mine?.term || 60);
  const rent = L.value * (mk.leaseRate || 0) * leaseAdj(term);
  const loan = USED_LOAN_PCT * Math.min(amount, L.value), checkCost = newPrice(m, st.world?.cpi || 1) * (P.heavyCheckPct ?? 0.045);
  const send = async () => { const r = await store.act({ type: 'offer', listingId: L.id, mode: mode === 'lease' ? 'lease' : 'buy', amount: mode === 'lease' ? L.ask : amount, finance: mode === 'loan' ? 'loan' : 'cash', term }); if (r.ok) onClose(); };
  return html`<${Modal} title=${`Offer on a ${num(L.age, 0)}-year-old ${m?.name || L.model}`} onClose=${onClose}
    footer=${html`<${Btn} onClick=${onClose}>Cancel<//><${Btn} kind="primary" disabled=${mode !== 'lease' && amount < L.ask} tipPos="top"
      tip=${mode !== 'lease' && amount < L.ask ? why(`The seller will not go below the asking price, ${money(L.ask)}.`) : tip(mine ? 'Change your sealed offer' : 'Place a sealed offer', 'Nothing is paid now. If you win on the decision date the aircraft joins your fleet idle.', mode === 'lease' ? ['Rent if you win', `${money(rent)} a month`] : ['Price if you win', money(amount)], { note: 'Change or withdraw it at any time before it is decided. A won offer cannot be undone.' })} onClick=${send}>${mine ? 'Change offer' : 'Place offer'}<//>`}>
    <div class="plane-cell mb-2" data-tip=${planeTip(L.model)}><${PlaneIcon} model=${L.model} width=${72} /><span class="muted small">${num(m?.seats)} seats · ${num(m?.range)} nm · ${L.hush ? 'hush-kitted' : m?.stage === 2 ? 'Stage 2' : `Stage ${m?.stage ?? '—'}`}</span></div>
    <dl class="dl mb-3"><dt>Asking price</dt><dd>${money(L.ask)} <span class="muted">(${pct(L.ask / L.value - 1, 0, { sign: true })} vs appraised)</span></dd><dt><${Term} id="appraisal">Appraised value<//></dt><dd>${money(L.value)}</dd>
      <dt><${Term} id="heavyCheck" extra=${[['For this type, about', money(checkCost)]]}>Next heavy check<//></dt><dd>${deadlineLabel(L.checkT, st)}</dd>
      <dt><span class="term" tabindex="0" data-tip=${tip('When offers are decided', 'A new listing takes offers for half a decision window before any can win. On an older listing nobody has bid on, a first offer gives rivals a quarter of a window to answer.', 'The highest offer at or above the asking price wins; a buyer beats any lease request.')}>Decided</span></dt><dd>${L.firmT > g.t ? deadlineLabel(L.firmT, st, { inclusive: true }) : L.offers === 0 && g.phase !== 'lobby' ? `${deadlineLabel(g.t + Math.max(1, Math.floor((g.window || 0) / 4)), st, { inclusive: true })} (rivals get a short window to answer a first offer)` : `at the end of this month · ${realTimeFor(1, st)}`}</dd><dt>Other offers</dt><dd>${num(Math.max(0, L.offers - (mine ? 1 : 0)))}</dd></dl>
    <div class="field" role="group" aria-label="How to acquire it"><span class="label"><span>How</span></span>
      <${PillTabs} small=${true} value=${mode} onChange=${setMode} tabs=${[
        { id: 'cash', label: 'Buy with cash', tip: tip('Buy with cash', 'The whole price is paid from cash (and the credit line) on the decision date. You own the aircraft: no rent, and it can be sold or leased back later.', ['Your cash', money(me?.cash)]) },
        { id: 'loan', label: 'Buy with a loan', tip: gloss('loan', ['Loan, at most', `${money(loan)} (${pct(USED_LOAN_PCT)} of the lower of bid and appraisal)`], ['Cash you must add', money(Math.max(0, amount - loan))]) },
        { id: 'lease', label: 'Lease', disabled: !L.leasable, tip: L.leasable ? gloss('lease', ['Rent for this aircraft, about', `${money(rent)} a month`], ['Deposit', money(rent * depositMonths(P))]) : why('This aircraft is for sale only: its owner is not a lessor.') }]} /></div>
    ${mode !== 'lease' ? html`<div class="mt-3"><${NumberField} label="Your offer" prefix="$" value=${amount} min=${0} step=${50000} onChange=${(v) => setAmount(Math.round(v))} error=${amount < L.ask ? `The seller will not go below ${money(L.ask)}.` : undefined}
        tip=${tip('Your offer', 'Sealed: rivals see how many offers there are, not their size. The highest offer at or above the asking price wins and pays what it bid.', ['Asking price', money(L.ask)], ['Appraised value', money(L.value)], mode === 'loan' ? ['Loan covers at most', money(loan)] : null, { note: 'Offers above 1.5 × the appraised value are not accepted.' })}
        hint=${`The highest offer at or above the asking price wins${mode === 'loan' ? '; a secured loan then covers most of the price and you pay the rest in cash' : '; the price is paid in cash when it is decided'}.`} /></div>`
      : html`<div class="mt-3"><${Select} label="Lease term" value=${term} onChange=${setTerm} options=${[36, 48, 60, 72, 84, 96, 120].map((n) => ({ value: n, label: `${n} months (${n / 12} years)` }))}
          tip=${tip('Lease term', 'The rent is fixed for the whole term. Short leases cost more a month, long ones less; handing the aircraft back early costs up to ' + plural('month', P.leaseEarlyMonths ?? 6) + ' of rent.', ['3 years or less', `${money(L.value * (mk.leaseRate || 0) * 1.1)} a month`], ['4 to 7 years', `${money(L.value * (mk.leaseRate || 0))} a month`], ['8 years or more', `${money(L.value * (mk.leaseRate || 0) * 0.92)} a month`])} />
        <div class="banner mt-2"><span class="ico">i</span><div>Estimated rent <b>${money(rent)} a month</b> (${pct((mk.leaseRate || 0) * leaseAdj(term), 2)} of the appraised value a month), fixed for the term, plus a refundable deposit of about ${money(rent * depositMonths(P))} (${plural('month', depositMonths(P))} of rent). If several airlines ask to lease it, the lessor picks one at random; a buyer at the asking price beats any lease request.${mk.lessorCap < 99 ? ` Lessors place at most ${mk.lessorCap} aircraft a year with one airline in ${g.year}.` : ''}</div></div></div>`}
    ${(() => { const cash = me?.cash || 0, credit = Math.max(0, (me?.revolver?.limit || 0) - (me?.revolver?.drawn || 0));
      const need = mode === 'lease' ? rent * depositMonths(P) : mode === 'loan' ? Math.max(0, amount - loan) : amount, k = cash >= need ? 'good' : cash + credit >= need ? 'warn' : 'bad';
      return html`<div class=${cx('banner mt-3', k)}><span class="ico">${k === 'good' ? '✓' : '!'}</span><div><b>${k === 'good' ? 'You can pay for this from cash.' : k === 'warn' ? 'You can pay for this, but it uses your credit line.' : `You cannot pay for this today: you are ${money(need - cash - credit)} short.`}</b>
          ${' '}It takes ${money(need)}${mode === 'lease' ? ' as a deposit' : mode === 'loan' ? ' in cash beside the loan' : ''} when offers are decided. You have ${money(cash)} in cash and ${money(credit)} of unused credit line.${k === 'bad' ? ' An offer you cannot pay for on that day is dropped.' : ''}</div></div>
        <ul class="shop-facts"><li class="good">If you win, it joins your fleet idle. Give it flights on the Network screen.</li>
          ${cabin ? html`<li class="good">It arrives with your cabin for this type: ${cabin}.</li>` : ''}
          ${L.checkT - g.t <= 12 ? html`<li class="warn">Its heavy check is due in ${plural('month', Math.max(0, L.checkT - g.t))}: about ${money(checkCost)} and a month out of service.</li>` : ''}</ul>`; })()}
  <//>`;
}

function OrderDialog({ store, item, onClose, fin0, cabin }) {
  const st = store.game, g = st.game, mk = st.market, m = aircraft(item.id), P = store.staticData?.params || {};
  const [qty, setQty] = useState(1);
  const leaseOk = g.year >= 1988 && !item.launch;
  const [fin, setFin] = useState(fin0 === 'lease' && leaseOk ? 'lease' : 'cash');
  const depPct = P.depositPct ?? 0.15, vol = (P.volumeDisc || []).slice().sort((a, b) => a[0] - b[0]), disc = vol.filter(([n]) => qty >= n).pop()?.[1] || 0, nextTier = vol.find(([n]) => qty < n);
  const each = item.price * (1 - disc); // the server's volume discount on top of today's price (the confirmation states the final figure)
  const send = async () => { const r = await store.act({ type: 'order', model: item.id, qty, finance: fin }); if (r.ok) onClose(true); };
  return html`<${Modal} title=${`Order ${m?.name || item.id}`} onClose=${() => onClose(false)}
    footer=${html`<${Btn} onClick=${() => onClose(false)}>Cancel<//><${Btn} kind="primary" tipPos="top" tip=${fin === 'lease'
      ? tip(`Lease ${qty} new`, 'A lessor orders the aircraft and leases them to you for eight years. Nothing is paid now.', ['Rent, each, about', `${money(item.price * (mk.leaseRate || 0))} a month`], ['Arrive', 'in 7–9 months'], { note: 'Counts against the lessors’ yearly quota. Cancelling before delivery costs nothing.' })
      : tip(`Order ${qty}`, 'The deposit is taken now; the balance is due at each delivery.', ['Price each, about', money(each)], ['Deposit now, about', money(each * depPct * qty)], ['Due at delivery, about', money(each * (1 - depPct) * qty)], { note: 'Cancelling an order later forfeits its deposit.' })} onClick=${send}>${fin === 'lease' ? `Lease ${qty} new` : `Order ${qty}`}<//>`}>
    <div class="plane-cell mb-2" data-tip=${planeTip(item.id)}><${PlaneIcon} model=${item.id} width=${72} /><span class="muted small">${m?.maker || ''} · ${m?.cat === 'WB' ? 'widebody' : 'narrowbody'} · ${m?.engines ?? '—'} engines · ${m?.crew ?? '—'} in the cockpit</span></div>
    <dl class="dl mb-3"><dt><${Term} id="order">Price today<//></dt><dd>${money(item.price)}${item.price < item.list ? html` <span class="muted">(list ${money(item.list)})</span>` : ''}</dd>
      <dt>First delivery</dt><dd>${fin === 'lease' ? 'in 7–9 months' : deadlineLabel(g.t + item.lead, st)}</dd>
      <dt>Seats · range</dt><dd>${num(m?.seats)} · ${num(m?.range)} nm</dd>${item.launch && html`<dt>Launch order</dt><dd>discounted; enters service ${m?.from}</dd>`}</dl>
    <div class="form-grid">
      <${NumberField} label="How many" value=${qty} min=${1} max=${fin === 'lease' ? 20 : 60} onChange=${(v) => setQty(Math.round(v))}
        tip=${tip('How many', 'Deliveries follow one another from the first delivery date. Bigger orders are cheaper per aircraft.', ...vol.map(([n, d]) => [`${n} or more`, `${pct(d)} off`]), nextTier ? { note: `${nextTier[0] - qty} more would reach ${pct(nextTier[1])} off.` } : null)}
        hint=${fin !== 'lease' && disc ? `Volume discount ${pct(disc)}: about ${money(each)} each` : undefined} />
      <div class="field" role="group" aria-label="Financing"><span class="label"><span>Pay with</span></span>
        <${PillTabs} small=${true} value=${fin} onChange=${(v) => { setFin(v); if (v === 'lease') setQty((q) => Math.min(q, 20)); }} tabs=${[
          { id: 'cash', label: 'Cash', tip: tip('Cash', `${pct(depPct)} deposit now, the balance in cash at each delivery — or by a loan if the cash is not there on the day.`) },
          { id: 'loan', label: 'Loan', tip: gloss('loan', { note: `${pct(depPct)} deposit now; the balance at each delivery is borrowed.` }) },
          { id: 'lease', label: 'Lessor', disabled: !leaseOk, tip: leaseOk ? tip('Lessor order book', 'A lessor takes aircraft from its own orders and leases them to you for eight years: no deposit, no purchase, delivery in 7–9 months.', ['Rent, each, about', `${money(item.price * (mk.leaseRate || 0))} a month`], mk.lessorCap < 99 ? ['Lessor quota this year', num(mk.lessorCap)] : null) : why(item.launch ? 'Not yet in production: lessors only place types that are being built.' : 'Lessors only order new aircraft for airlines from 1988.') }]} /></div>
    </div>
    <div class="banner mt-3"><span class="ico">i</span><div>${fin === 'lease'
      ? html`A lessor takes aircraft from its own order book: no deposit and no purchase, delivery in 7–9 months, then an 8-year lease at roughly <b>${money(item.price * (mk.leaseRate || 0))} a month</b> each at today's rates (set at delivery).`
      : html`About <b>${money(item.price * qty)}</b> before volume discounts (orders of 5 or more are cheaper; the confirmation states the final price). A deposit is taken now and the balance is due at each delivery${fin === 'loan' ? ', financed by a secured loan' : ' — in cash, or by a loan if the cash is not there'}. Cancelling later forfeits the deposit.`}</div></div>
    ${(() => { const me = store.me, cash = me?.cash || 0, credit = Math.max(0, (me?.revolver?.limit || 0) - (me?.revolver?.drawn || 0));
      const need = fin === 'lease' ? 0 : each * depPct * qty, k = cash >= need ? 'good' : cash + credit >= need ? 'warn' : 'bad', bal = each * (1 - depPct);
      return html`${fin !== 'lease' ? html`<div class=${cx('banner mt-3', k)}><span class="ico">${k === 'good' ? '✓' : '!'}</span><div><b>${k === 'good' ? 'You can pay the deposit from cash.' : k === 'warn' ? 'You can pay the deposit, but it uses your credit line.' : `You cannot pay the deposit: you are ${money(need - cash - credit)} short, and the order would be refused.`}</b>
          ${' '}The deposit is ${money(need)} now. You have ${money(cash)} in cash and ${money(credit)} of unused credit line.</div></div>` : ''}
        <ul class="shop-facts">${fin !== 'lease' ? html`<li class=${fin === 'loan' ? 'good' : 'warn'}>${fin === 'loan' ? `When each arrives, a loan pays most of the ${money(bal)} balance; you add about ${money(Math.max(0, bal - each * 0.8))} in cash.` : `When each arrives, ${money(bal)} is due in cash. If you do not have it then, a loan covers up to 80% of the price.`}</li>` : html`<li class="good">Nothing to pay now. A deposit of ${plural('month', depositMonths(P))} of rent is taken when each arrives.</li>`}
          <li class="good">They arrive idle. Give them flights on the Network screen.</li>
          ${cabin ? html`<li class="good">They arrive with your cabin for this type: ${cabin}.</li>` : ''}</ul>`; })()}
  <//>`;
}

// =====================================================================================================
// Orders
// =====================================================================================================
function OrdersTab({ store }) {
  const st = store.game, me = store.me, g = st.game;
  const orders = (me.orders || []).slice().sort((a, b) => a.t - b.t);
  const chart = useMemo(() => {
    if (!orders.length) return null;
    const models = [...new Set(orders.map((o) => o.model))], keep = models.slice(0, 7), last = orders[orders.length - 1].t;
    const keys = keep.map((id) => ({ key: id, name: shortModel(id) })); if (models.length > keep.length) keys.push({ key: '_other', name: 'Other', color: 'var(--s-other)' });
    const data = []; for (let t = g.t + 1; t <= Math.max(last, g.t + 6); t++) { const values = {}; for (const o of orders) if (o.t === t) { const k = keep.includes(o.model) ? o.model : '_other'; values[k] = (values[k] || 0) + 1; } data.push({ label: dateShort(t), values }); }
    return { keys, data };
  }, [me.orders, g.t]);
  const cancel = async (o) => { if (await confirmDialog({ title: `Cancel the ${aircraft(o.model)?.name || o.model} due ${dateOf(o.t)}?`, text: o.deposit ? `The ${money(o.deposit)} deposit is forfeited.` : 'Nothing has been paid on this one yet.', confirmLabel: 'Cancel order', danger: true })) store.act({ type: 'orderCancel', orderId: o.id }); };
  if (!orders.length) return html`<${Panel} title="Order book"><${EmptyState} glyph="✈" title="Nothing on order" text="A new aircraft takes a year or more to arrive, so the fleet you want in three years is ordered now. From 1988 lessors can place a type in production within 7–9 months." action=${html`<${Btn} kind="primary" onClick=${() => go('fleet', 'market')}>New aircraft<//>`} /><//>`;
  const due = sum(orders, (o) => (o.finance === 'lease' ? 0 : o.price - o.deposit));
  return html`<div class="grid">
    <${Panel} class="c12" title="Deliveries by month" sub=${`${plural('aircraft', orders.length, 'aircraft')} on order · next ${deadlineLabel(orders[0].t, st)} · ${money(due)} still to pay on delivery`}
      tip=${tip('Deliveries by month', 'Aircraft arriving each month, by type. A delivered aircraft joins the fleet idle: the growth deputy, or you, must give it a timetable.', ['Still to pay on delivery', money(due)], ['Deposits already paid', money(sum(orders, (o) => o.deposit || 0))])}>
      <${StackedBars} data=${chart.data} keys=${chart.keys} height=${180} format=${(v) => num(v)} />
    <//>
    <${Panel} class="c12" flush=${true} title="Orders">
      <${DataTable} rows=${orders} defaultSort=${{ key: 't', dir: 'asc' }}
        columns=${[
          { key: 'model', label: 'Type', sort: (o) => aircraft(o.model)?.name, render: (o) => html`<${TypeCell} model=${o.model} label=${aircraft(o.model)?.name || o.model} />` },
          { key: 't', label: 'Delivery', render: (o) => deadlineLabel(o.t, st), tip: 'The month the aircraft joins your fleet, idle and in the type’s standard cabin layout' },
          { key: 'deposit', label: 'Deposit paid', align: 'right', format: (v) => (v ? money(v) : '—'), tip: gloss('order', { note: 'Forfeited if the order is cancelled.' }) },
          { key: 'due', label: 'Due on delivery', align: 'right', sort: (o) => o.price - o.deposit, render: (o) => (o.finance === 'lease' ? html`<span class="muted" title="A lessor owns it: you pay rent from delivery, nothing on the day">leased</span>` : money(o.price - o.deposit)), tip: 'Price less the deposit: needed in cash on the delivery month, or borrowed' },
          { key: 'finance', label: 'Financing', format: (v) => (v === 'lease' ? 'Lessor order book' : v === 'loan' ? 'Secured loan' : 'Cash (loan if short)'), tip: gloss('loan', { note: 'Cash orders fall back on a loan if the cash is not there on delivery.' }) },
          { key: 'act', label: '', sort: false, align: 'right', render: (o) => html`<${Btn} small=${true} kind="danger" tipPos="left" tip=${tip('Cancel this order', o.deposit ? `The ${money(o.deposit)} deposit is forfeited.` : 'Nothing has been paid on it: cancelling is free.', { note: 'Cannot be undone: a new order starts at the back of the queue.' })} onClick=${() => cancel(o)}>Cancel<//>` },
        ]} />
    <//>
  </div>`;
}

// =====================================================================================================
// Profile: how old the fleet is, what the next years bring, and what the routes cost per seat-mile at each stage length
// =====================================================================================================
const AGE_BANDS = [[0, 5, '0–4'], [5, 10, '5–9'], [10, 15, '10–14'], [15, 20, '15–19'], [20, 25, '20–24'], [25, Infinity, '25+']];
const WEEKS = 52 / 12;
const whole = (v) => (Number.isInteger(v) ? num(v) : num(v, 1));
/**
 * the fleet's types as chart keys: the most numerous first, in SERIES order — so a type has the same colour on every chart of the tab —
 * and never more than eight (the rest fold into "Other types")
 */
function typeKeys(fleet) {
  const n = new Map(); for (const p of fleet) n.set(p.model, (n.get(p.model) || 0) + 1);
  const all = [...n.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)), keep = all.length > 8 ? all.slice(0, 7) : all;
  const keys = keep.map(([id], i) => ({ key: id, name: shortModel(id), color: seriesColor(i) }));
  if (all.length > keep.length) keys.push({ key: '_other', name: 'Other types', color: 'var(--s-other)' });
  const of = (model) => (keys.some((k) => k.key === model) ? model : '_other');
  return { keys, of, color: (model) => keys.find((k) => k.key === of(model))?.color || 'var(--s-other)', name: (model) => keys.find((k) => k.key === of(model))?.name || shortModel(model) };
}

function AgeProfile({ fleet, TK }) {
  const ages = fleet.map((p) => Number(p.age) || 0), avg = sum(ages) / (ages.length || 1);
  const oldest = fleet.reduce((a, p) => (!a || p.age > a.age ? p : a), null), youngest = fleet.reduce((a, p) => (!a || p.age < a.age ? p : a), null);
  const data = AGE_BANDS.map(([lo, hi, label]) => { const values = {}; for (const p of fleet) { const a = Number(p.age) || 0; if (a >= lo && a < hi) { const k = TK.of(p.model); values[k] = (values[k] || 0) + 1; } } return { label, values }; });
  const over = (y) => ages.filter((a) => a > y).length;
  return html`<${Panel} class="c5" title="How old is the fleet" sub=${`${plural('aircraft', fleet.length, 'aircraft')} · average ${num(avg, 1)} years`}
    tip=${gloss('age', ['Fleet average', `${num(avg, 1)} years`], ['Older than 15 years', `${num(over(15))} of ${num(fleet.length)}`])}>
    <${StackedBars} title="Aircraft by age, years" data=${data} keys=${TK.keys} height=${210} format=${whole} />
    <dl class="dl mt-2">
      <dt>Average age</dt><dd>${num(avg, 1)} years <span class=${avg > 15 ? 'warn-text' : 'muted'}>· ${avg > 15 ? 'over 15: it costs punctuality and reputation' : avg > 12 ? 'over 12: it weighs on reputation' : 'under 12: no penalty'}</span></dd>
      <dt>Oldest</dt><dd>${oldest ? html`<a href=${href('fleet', oldest.id)}><span class="code">${oldest.reg}</span></a> · ${shortModel(oldest.model)} · ${num(oldest.age, 1)} years` : '—'}</dd>
      <dt>Youngest</dt><dd>${youngest ? html`<a href=${href('fleet', youngest.id)}><span class="code">${youngest.reg}</span></a> · ${shortModel(youngest.model)} · ${num(youngest.age, 1)} years` : '—'}</dd>
    </dl>
    <div class="muted xs mt-2">Maintenance on an aircraft costs about 2.5% more with every year of age.</div>
  <//>`;
}

/**
 * Plan ahead: what is already fixed for the coming years, as dated events with their cost — heavy checks, leases ending, aircraft
 * flagged to leave, deliveries and the noise deadline — and how old the fleet is.
 */
function PlanTab({ store }) {
  const st = store.game, me = store.me, g = st.game, P = store.staticData?.params || {}, H = store.staticData?.history?.regulation || {}, cpi = st.world?.cpi || 1;
  const fleet = me.fleet || [], orders = me.orders || [];
  const TK = useMemo(() => typeKeys(fleet), [fleet]);
  const [months, setMonths] = useState(24);
  if (!fleet.length && !orders.length) return html`<${Panel}><${EmptyState} glyph="✈" title="Nothing to plan yet" text="Once you have aircraft, this tab lists what the coming years bring: heavy checks, leases ending and deliveries, with what each costs." action=${html`<${Btn} kind="primary" onClick=${() => go('fleet', 'market')}>Aircraft market<//>`} /><//>`;
  const renews = !!me.pol?.deputies?.leaseRenew;
  const famOf = (model) => aircraft(model)?.family || model;
  const idle = new Map(); for (const p of fleet) if (p.status === 'active' && !p.chain?.length) idle.set(famOf(p.model), (idle.get(famOf(p.model)) || 0) + 1);
  const ban = me.ctry === 'CA' ? H.stage3DeadlineCA : H.stage3DeadlineUS, banT = ban ? tOf(Number(String(ban).slice(0, 4)), (Number(String(ban).slice(5, 7)) || 1) - 1) : null;
  const noisy = fleet.filter((p) => aircraft(p.model)?.stage === 2 && !p.hush);
  const ev = [];
  for (const p of fleet) {
    if (p.checkT != null) {
      const bare = !p.retireAtCheck && p.chain?.length && !(idle.get(famOf(p.model)) > 0);
      ev.push({ t: Math.max(p.checkT, g.t), kind: p.retireAtCheck ? 'leave' : 'check', p, cost: p.retireAtCheck ? 0 : p.checkCost || 0, what: p.retireAtCheck ? 'Leaves the fleet instead of its heavy check' : 'Heavy check: out of service for the month', warn: bare ? 'no spare: its flights are cancelled that month' : null });
    }
    if (p.own === 'lease' && p.lease?.endT != null) {
      const goes = p.returnAtEnd || !renews;
      ev.push({ t: Math.max(p.lease.endT, g.t), kind: goes ? 'leave' : 'renew', p, cost: 0, what: goes ? 'Lease ends: it goes back to the lessor' : 'Lease ends: your deputy renews it', warn: goes && p.chain?.length ? 'its flights stop unless another aircraft takes them over' : null });
    }
  }
  for (const o of orders) ev.push({ t: o.t, kind: 'new', model: o.model, cost: o.finance === 'lease' ? 0 : (o.price || 0) - (o.deposit || 0), what: o.finance === 'lease' ? 'New aircraft arrives, leased: rent starts' : 'New aircraft arrives: the balance is due' });
  if (noisy.length && banT != null && banT > g.t) ev.push({ t: banT, kind: 'noise', cost: sum(noisy.filter((p) => aircraft(p.model)?.hushkit), (p) => newPrice(aircraft(p.model), cpi) * (P.hushkitPct || 0)), what: `Noise deadline: ${plural('aircraft', noisy.length, 'aircraft')} without a hush kit ${noisy.length === 1 ? 'is' : 'are'} banned`, warn: 'fit hush kits or replace them before then', n: noisy.length });
  ev.sort((a, b) => a.t - b.t);
  ev.forEach((e, i) => { e.id = i; });
  const within = (n) => ev.filter((e) => e.t - g.t <= n);
  const y1 = within(12), checks1 = y1.filter((e) => e.kind === 'check'), new1 = y1.filter((e) => e.kind === 'new'), leave1 = y1.filter((e) => e.kind === 'leave');
  const cash1 = sum(y1.filter((e) => e.kind !== 'noise'), (e) => e.cost || 0), bare1 = checks1.filter((e) => e.warn).length;
  const ages = fleet.map((p) => Number(p.age) || 0), avg = ages.length ? sum(ages) / ages.length : 0;
  // one line per calendar year
  const y0 = yearOf(g.t), N = Math.max(1, Math.min(6, yearOf(g.tEnd ?? g.t + 72) - y0 + 1));
  const years = Array.from({ length: N }, (_, k) => { const list = ev.filter((e) => yearOf(e.t) === y0 + k); const ch = list.filter((e) => e.kind === 'check'), nw = list.filter((e) => e.kind === 'new'), lv = list.filter((e) => e.kind === 'leave');
    return { id: y0 + k, year: y0 + k, checks: ch.length, checkCost: sum(ch, (e) => e.cost), arrive: nw.length, due: sum(nw, (e) => e.cost), leave: lv.length, noise: list.find((e) => e.kind === 'noise') || null, cash: sum(list.filter((e) => e.kind !== 'noise'), (e) => e.cost || 0) }; });
  const KIND = { check: ['warn', 'check'], leave: ['', 'leaves'], renew: ['info', 'renewed'], new: ['ok', 'arrives'], noise: ['bad', 'noise rule'] };
  return html`<div>
    <div class="tiles mb-3">
      <${KpiTile} label="Cash needed, next 12 months" value=${money(cash1)} sub=${`${plural('heavy check', checks1.length)} · ${plural('delivery', new1.length, 'deliveries')}`} tip=${tip('Cash needed, next 12 months', 'What is already fixed: heavy checks falling due and the balance on aircraft being delivered.', ['Heavy checks', money(sum(checks1, (e) => e.cost))], ['Deliveries', money(sum(new1, (e) => e.cost))], { note: 'Check costs are today’s estimates. Rent, loans and hush kits are not in this figure.' })} />
      <${KpiTile} label="Heavy checks, next 12 months" value=${num(checks1.length)} sub=${bare1 ? `${num(bare1)} with no spare to cover` : checks1.length ? 'all covered by a spare' : 'none due'} tip=${gloss('heavyCheck')} />
      <${KpiTile} label="Leaving, next 12 months" value=${num(leave1.length)} sub=${leave1.length ? 'leases ending or flagged to go' : 'no aircraft leaves'} tip=${tip('Leaving', 'Leased aircraft whose lease ends and is not renewed, and aircraft you flagged to go at their heavy check.', ['Lease-renewal deputy', renews ? 'on' : 'off'])} />
      <${KpiTile} label="Arriving, next 12 months" value=${num(new1.length)} sub=${orders.length > new1.length ? `${num(orders.length - new1.length)} more later` : orders.length ? 'all your orders' : 'nothing on order'} onClick=${() => go('fleet', 'market', 'orders')} tip="New aircraft on order. They arrive idle: give them flights when they land." />
      <${KpiTile} label="Average age" value=${`${num(avg, 1)} y`} sub=${avg > 15 ? 'over 15: hurts punctuality and reputation' : avg > 12 ? 'over 12: weighs on reputation' : 'under 12: no penalty'} tip=${gloss('age')} />
    </div>
    <div class="grid">
      <div class="c7 col">
        <${Panel} flush=${true} title="Year by year" sub="What is already fixed: nothing here guesses what you will buy">
          <${DataTable} rows=${years} sortable=${false} columns=${[
            { key: 'year', label: 'Year', render: (r) => html`<b>${r.year}</b>${r.noise ? html` <${Badge} kind="bad" tip=${tip('Noise deadline', `${plural('aircraft', r.noise.n, 'aircraft')} of yours ${r.noise.n === 1 ? 'is' : 'are'} banned from ${deadlineLabel(r.noise.t, st)} without a hush kit.`, ['Hush kits for them, about', money(r.noise.cost)])}>noise deadline<//>` : ''}` },
            { key: 'checks', label: 'Heavy checks', align: 'right', render: (r) => (r.checks ? html`${num(r.checks)} <span class="muted">· ${money(r.checkCost)}</span>` : '—'), tip: gloss('heavyCheck', { note: 'Only each aircraft’s next check is known, so later years undercount.' }) },
            { key: 'leave', label: 'Leaving', align: 'right', render: (r) => (r.leave ? num(r.leave) : '—'), tip: 'Leases ending without renewal, and aircraft flagged to go at their check' },
            { key: 'arrive', label: 'Arriving', align: 'right', render: (r) => (r.arrive ? html`${num(r.arrive)} <span class="muted">· ${money(r.due)}</span>` : '—'), tip: 'New aircraft delivered, and the balance due on them' },
            { key: 'cash', label: 'Cash needed', align: 'right', render: (r) => (r.cash ? html`<b>${money(r.cash)}</b>` : '—'), tip: 'Heavy checks plus the balance on deliveries' },
          ]} />
        <//>
        <${Panel} flush=${true} title="What is coming" sub=${`The next ${months} months, in order`} actions=${html`<${PillTabs} small=${true} value=${months} onChange=${setMonths} tabs=${[{ id: 12, label: '1 year' }, { id: 24, label: '2 years' }, { id: 60, label: '5 years' }]} />`}>
          <${DataTable} rows=${within(months)} sortable=${false} maxHeight=${520} empty="Nothing is due in this period."
            columns=${[
              { key: 't', label: 'When', render: (e) => deadlineLabel(e.t, st) },
              { key: 'who', label: 'Aircraft', render: (e) => (e.p ? html`<a class="linkcode mono" href=${href('fleet', 'aircraft', e.p.id)}>${e.p.reg}</a> <span class="muted">${shortModel(e.p.model)}</span>` : e.model ? html`<a class="linkcode" href=${href('fleet', 'market', 'orders')}>${shortModel(e.model)}</a>` : html`<span class="muted">${plural('aircraft', e.n || 0, 'aircraft')}</span>`) },
              { key: 'what', label: 'What happens', render: (e) => html`<${Badge} kind=${KIND[e.kind][0] || undefined}>${KIND[e.kind][1]}<//> ${e.what}${e.warn ? html` <span class="warn-text">· ${e.warn}</span>` : ''}` },
              { key: 'cost', label: 'Cost', align: 'right', render: (e) => (e.cost ? money(e.cost) : '—') },
            ]} />
        <//>
      </div>
      <${AgeProfile} fleet=${fleet} TK=${TK} />
    </div>
  </div>`;
}

// =====================================================================================================
// the screen
// =====================================================================================================
const SHOP_KIT = { OfferDialog, OrderDialog, ListDialog, Orders: OrdersTab, costOf, dealerPct, earlyPenalty, depositMonths };
export default function Fleet({ store, args }) {
  const st = store.game, me = store.me;
  const cssOk = useCss();
  if (!me || !st) return null;
  if (!cssOk) return html`<div class="empty"><${Spinner} /></div>`;
  const tab = args[0] === 'orders' ? 'market' : TABS.includes(args[0]) ? args[0] : 'aircraft'; // the old Orders tab is Market › On order
  const planeId = tab === 'aircraft' ? (args[0] === 'aircraft' ? args[1] : args[0]) || null : null;
  const used = (st.market?.used || []).filter((L) => !L.mine).length, myOffers = (st.market?.used || []).filter((L) => L.myOffer).length;
  return html`<div class="nsf-screen nsf-fleetscreen">
    <${Tabs} class="mb-3" value=${tab} onChange=${(id) => go('fleet', id === 'aircraft' ? null : id)} tabs=${[
      { id: 'aircraft', label: 'My fleet', badge: (me.fleet || []).length, badgeKind: 'info', tip: 'Every aircraft you operate, what needs you, and how many spares to keep' },
      { id: 'profile', label: 'Plan ahead', tip: 'What the coming years bring: heavy checks, leases ending, deliveries and the noise deadline, with what each costs' },
      { id: 'cabins', label: 'Cabins', tip: gloss('cabin') },
      { id: 'market', label: 'Market', badge: myOffers || undefined, badgeKind: 'accent', tip: myOffers ? `Get, sell and order aircraft · ${plural('offer', myOffers)} of yours waiting` : 'Get aircraft (new, used or leased), sell or hand back your own, and see what you have on order' },
      { id: 'all', label: 'Rivals’ fleets', tip: 'What the other airlines fly: how many, how old, and what they have on order' },
    ]} />
    ${tab === 'aircraft' && html`<${AircraftTab} store=${store} planeId=${planeId} />`}
    ${tab === 'profile' && html`<${PlanTab} store=${store} />`}
    ${tab === 'cabins' && html`<${CabinsTab} store=${store} model=${args[1]} planeId=${args[2]} />`}
    ${tab === 'market' && html`<${ShopTab} store=${store} args=${args[0] === 'orders' ? ['orders'] : args.slice(1)} kit=${SHOP_KIT} />`}
    ${tab === 'all' && html`<${AllFleetsTab} store=${store} sel=${args[1]} />`}
  </div>`;
}

// =====================================================================================================
// All airlines: every aircraft the airlines in the game fly (public: registrations, ages, lessors and order books are published)
// =====================================================================================================
const SIZE_BANDS = [
  { key: 'small', name: 'Under 100 seats', test: (m) => m.cat !== 'WB' && m.seats < 100 },
  { key: 'mid', name: '100–149 seats', test: (m) => m.cat !== 'WB' && m.seats >= 100 && m.seats < 150 },
  { key: 'large', name: '150+ seat narrowbodies', test: (m) => m.cat !== 'WB' && m.seats >= 150 },
  { key: 'wide', name: 'Widebodies', test: (m) => m.cat === 'WB' },
];
const yrs = (v) => (v == null ? '—' : `${num(v, 1)} y`);
function AllFleetsTab({ store, sel }) {
  const st = store.game, me = store.me, year = st.game?.year || yearOf(st.game?.t || 0);
  const airlines = (st.airlines || []).filter((a) => !a.dead && (a.fleetDetail || []).length);
  const [by, setBy] = useState('airlines');
  // one row per type, summed over the airlines
  const types = useMemo(() => {
    const m = new Map();
    for (const a of airlines) for (const r of a.fleetDetail) {
      const e = m.get(r.model) || m.set(r.model, { id: r.model, n: 0, flying: 0, leased: 0, onOrder: 0, ageW: 0, oldest: 0, blockW: 0, flyingW: 0, seatsW: 0, by: [] }).get(r.model);
      e.n += r.n; e.flying += r.flying; e.leased += r.leased; e.onOrder += r.onOrder; e.ageW += (r.age || 0) * r.n; e.oldest = Math.max(e.oldest, r.oldest || 0); e.seatsW += (r.seats || 0) * r.n;
      if (r.blockDay != null) { e.blockW += r.blockDay * r.flying; e.flyingW += r.flying; }
      e.by.push({ airline: a, ...r });
    }
    return [...m.values()].map((e) => ({ ...e, m: aircraft(e.id), age: e.n ? e.ageW / e.n : null, seats: e.n ? e.seatsW / e.n : null, blockDay: e.flyingW ? e.blockW / e.flyingW : null,
      mine: e.by.find((x) => x.airline.id === me.id)?.n || 0, ops: e.by.filter((x) => x.n > 0).length })).filter((e) => e.m).sort((x, y) => y.n - x.n || y.onOrder - x.onOrder);
  }, [st]);
  const total = types.reduce((s, t) => s + t.n, 0), flying = types.reduce((s, t) => s + t.flying, 0), onOrder = types.reduce((s, t) => s + t.onOrder, 0), leased = types.reduce((s, t) => s + t.leased, 0);
  const avgAge = total ? types.reduce((s, t) => s + (t.age || 0) * t.n, 0) / total : null;
  const myN = (me.fleet || []).length;
  const pick = (id) => go('fleet', 'all', id === sel ? null : id);
  const cur = types.find((t) => t.id === sel) || null;
  if (!airlines.length) return html`<${Panel}><${EmptyState} glyph="✈" title="No fleets yet" text="Once airlines are founded, every aircraft in the game is listed here." /><//>`;

  const prod = (m) => (year < m.from ? `from ${m.from}` : year <= m.to ? (m.to >= 2099 ? 'in production' : `until ${m.to}`) : `ended ${m.to}`);
  const fins = (list) => html`<span class="row tight nowrap">${list.filter((x) => x.n > 0).sort((p, q) => q.n - p.n).slice(0, 6).map((x) => html`<span key=${x.airline.id} class="nsf-allfin" data-tip=${tip(x.airline.name, ['Aircraft', num(x.n)], ['Flying a timetable', num(x.flying)], x.leased && ['Leased', num(x.leased)], ['Average age', yrs(x.age)], x.onOrder && ['On order', num(x.onOrder)])}><span class="sw" style=${{ background: x.airline.color }}></span>${num(x.n)}</span>`)}${list.filter((x) => x.n > 0).length > 6 ? html`<span class="muted xs">+${list.filter((x) => x.n > 0).length - 6}</span>` : ''}</span>`;
  const typeCols = [
    { key: 'name', label: 'Type', sort: (r) => r.m.name, render: (r) => html`<span class="row tight nowrap"><${PlaneIcon} model=${r.id} width=${40} tip=${planeTip(r.id)} /><span><b>${shortModel(r.id)}</b><div class="muted xs">${r.m.maker} · ${prod(r.m)}</div></span></span>` },
    { key: 'n', label: 'In service', align: 'right', tip: 'Aircraft of this type in all the airlines’ fleets', render: (r) => html`<b>${num(r.n)}</b>${r.n - r.flying > 0 ? html`<div class="muted xs">${num(r.n - r.flying)} idle</div>` : ''}` },
    { key: 'ops', label: 'Operators', sort: (r) => r.ops, tip: 'The airlines flying it, with how many each (hover a chip for their figures)', render: (r) => fins(r.by) },
    { key: 'age', label: 'Avg age', align: 'right', tip: 'Average age of the aircraft of this type in service, and the oldest one', render: (r) => html`${yrs(r.age)}<div class="muted xs">oldest ${yrs(r.oldest)}</div>` },
    { key: 'onOrder', label: 'On order', align: 'right', tip: 'New ones ordered by the airlines and not yet delivered', render: (r) => (r.onOrder ? html`<b>${num(r.onOrder)}</b>` : '—') },
    { key: 'mine', label: 'You', tip: 'How many of them you have', align: 'right', render: (r) => (r.mine ? html`<b>${num(r.mine)}</b>` : html`<span class="muted">—</span>`) },
  ];
  // one row per airline
  const fleetRows = airlines.map((a) => {
    const d = a.fleetDetail, n = d.reduce((s, r) => s + r.n, 0), fams = new Set(d.map((r) => aircraft(r.model)?.family).filter(Boolean));
    const wide = d.reduce((s, r) => s + (aircraft(r.model)?.cat === 'WB' ? r.n : 0), 0);
    return { id: a.id, a, n, types: d.filter((r) => r.n > 0).length, fams: fams.size, age: n ? d.reduce((s, r) => s + (r.age || 0) * r.n, 0) / n : null, wide, leased: d.reduce((s, r) => s + r.leased, 0), onOrder: d.reduce((s, r) => s + r.onOrder, 0),
      idle: d.reduce((s, r) => s + r.idle, 0), seats: d.reduce((s, r) => s + (r.seats || 0) * r.n, 0), blockDay: (() => { const fl = d.reduce((s, r) => s + r.flying, 0); return fl ? d.reduce((s, r) => s + (r.blockDay || 0) * r.flying, 0) / fl : null; })() };
  }).sort((x, y) => y.n - x.n);
  const airCols = [
    { key: 'name', label: 'Airline', sort: (r) => r.a.name, render: (r) => html`<${AirlineTag} airline=${r.a} link=${true} />${r.a.style ? html`<div class="muted xs"><span class="term" tabindex="0" data-tip=${gloss('style')}>${r.a.style.label}</span></div>` : ''}` },
    { key: 'n', label: 'Aircraft', align: 'right', tip: 'Aircraft in the fleet, owned and leased, and how many of them fly no timetable', render: (r) => html`<b>${num(r.n)}</b>${r.idle ? html`<div class="muted xs">${num(r.idle)} idle</div>` : ''}` },
    { key: 'mix', label: 'Mix', sort: false, tip: 'The airline’s four biggest types (hover one for its figures)', render: (r) => html`<span class="row tight nowrap">${[...r.a.fleetDetail].sort((p, q) => q.n - p.n).slice(0, 4).map((x) => html`<span key=${x.model} class="nsf-allmix" data-tip=${tip(aircraft(x.model)?.name || x.model, ['Aircraft', num(x.n)], ['Average age', yrs(x.age)], ['Seats', num(x.seats)], x.blockDay != null && ['Hours a day', num(x.blockDay, 1)], x.onOrder && ['On order', num(x.onOrder)])}>${num(x.n)}× ${shortModel(x.model)}</span>`)}</span>` },
    { key: 'age', label: 'Avg age', align: 'right', tip: 'Average age of the fleet: older aircraft burn more fuel and need more maintenance', render: (r) => yrs(r.age) },
    { key: 'onOrder', label: 'On order', align: 'right', tip: 'New aircraft ordered and not yet delivered', render: (r) => (r.onOrder ? html`<b>${num(r.onOrder)}</b>` : '—') },
  ];
  const bands = SIZE_BANDS.map((b, i) => ({ key: b.key, name: b.name, color: seriesColor(i) }));
  const barData = fleetRows.map((r) => ({ label: r.a.code, values: Object.fromEntries(SIZE_BANDS.map((b) => [b.key, r.a.fleetDetail.reduce((s, x) => s + (aircraft(x.model) && b.test(aircraft(x.model)) ? x.n : 0), 0)])) }));
  const makers = new Map(); for (const t of types) makers.set(t.m.maker, (makers.get(t.m.maker) || 0) + t.n);

  return html`<div class="col">
    <div class="tiles">
      <${KpiTile} label="Aircraft in the game" value=${num(total)} sub=${`${num(flying)} flying a timetable · ${plural('airline', airlines.length)}`} tip=${tip('Aircraft in the game', 'Every aircraft owned or leased by the airlines in this game.', ['Flying a timetable', num(flying)], ['Idle or spare', num(total - flying)])} />
      <${KpiTile} label="Average age" tip=${tip('Average age', 'Of every aircraft in the game, and of yours. Older aircraft burn more fuel, cost more to maintain and look dated to passengers.')} value=${yrs(avgAge)} sub=${`yours ${yrs(me.fleet?.length ? me.fleet.reduce((s, p) => s + (p.age || 0), 0) / me.fleet.length : null)}`} />
      <${KpiTile} label="On order" value=${num(onOrder)} sub=${`leased ${pct(total ? leased / total : 0)} of the fleet`} tip=${tip('On order', 'New aircraft the airlines have ordered and not yet received. Order books are public.')} />
    </div>
    <div class="grid">
      <div class="c7"><${Panel} title="Fleets by airline" sub="aircraft by size"><${StackedBars} data=${barData} keys=${bands} height=${220} /><//></div>
      <div class="c5"><${Panel} title="Most flown types" sub="aircraft in service, all airlines"><${BarChart} horizontal=${true} data=${types.slice(0, 8).map((t) => ({ label: shortModel(t.id), value: t.n, color: t.mine ? 'var(--accent-2)' : undefined }))} height=${220} onPick=${(d) => { const t = types.find((x) => shortModel(x.id) === d.label); if (t) pick(t.id); }} /><div class="muted xs mt-1">Highlighted: types you fly.</div><//></div>
    </div>
    <${Panel} flush=${true} title=${by === 'types' ? 'By aircraft type' : 'By airline'} sub=${by === 'types' ? 'click a type for who flies it' : null}
      actions=${html`<${PillTabs} small=${true} value=${by} onChange=${setBy} tabs=${[{ id: 'airlines', label: 'By airline' }, { id: 'types', label: 'By type' }]} />`}>
      ${by === 'types' ? html`<${DataTable} rows=${types} columns=${typeCols} defaultSort=${{ key: 'n', dir: 'desc' }} onRowClick=${(r) => pick(r.id)} activeKey=${sel} />`
        : html`<${DataTable} rows=${fleetRows} columns=${airCols} defaultSort=${{ key: 'n', dir: 'desc' }} />`}
    <//>
    ${cur && by === 'types' && html`<${Panel} title=${cur.m.name} sub=${`${cur.m.maker} · ${cur.m.cat === 'WB' ? 'widebody' : 'narrowbody'} · ${prod(cur.m)}`} actions=${html`<${Btn} small=${true} kind="ghost" tip=${tip(`Get a ${shortModel(cur.id)}`, 'This type in the market: new, used and lease, side by side.')} onClick=${() => go('fleet', 'market', 'type', cur.id)}>In the market<//><${Btn} small=${true} kind="ghost" tip=${tip(`${shortModel(cur.id)} cabins`, 'Seat layouts for this type: what fits, and what the other airlines fly.')} onClick=${() => go('fleet', 'cabins', cur.id)}>Cabins<//><${Btn} small=${true} kind="ghost" onClick=${() => pick(cur.id)}>Close<//>`}>
      <div class="row nowrap" style="align-items:flex-start;gap:16px;flex-wrap:wrap">
        <${PlaneIcon} model=${cur.id} width=${120} />
        <dl class="dl" style="min-width:220px">
          <dt>Seats, usually</dt><dd>${num(cur.m.seats)}</dd><dt>Flies up to</dt><dd>${num(Math.round(cur.m.range / NM_PER_MI / 1.06 / 10) * 10)} miles</dd>
          <dt>Cockpit</dt><dd>${cur.m.crew === 3 ? '3: two pilots and an engineer' : '2 pilots'}</dd><dt>Built</dt><dd>${cur.m.from}–${cur.m.to >= 2031 ? 'today' : cur.m.to}</dd>
        </dl>
        <div class="grow" style="min-width:0">
          <${DataTable} rows=${cur.by.map((x) => ({ ...x, id: x.airline.id }))} defaultSort=${{ key: 'n', dir: 'desc' }} columns=${[
            { key: 'name', label: 'Airline', sort: (r) => r.airline.name, render: (r) => html`<${AirlineTag} airline=${r.airline} link=${true} />` },
            { key: 'n', label: 'Aircraft', align: 'right', tip: 'Of this type in the airline’s fleet, and how many fly no timetable', render: (r) => html`<b>${num(r.n)}</b>${r.idle ? html`<span class="muted xs"> · ${num(r.idle)} idle</span>` : ''}` },
            { key: 'age', label: 'Age', align: 'right', tip: 'Average age, and the youngest to the oldest', render: (r) => html`${yrs(r.age)}<div class="muted xs">${yrs(r.youngest)}–${yrs(r.oldest)}</div>` },
            { key: 'onOrder', label: 'On order', align: 'right', tip: 'Ordered new and not yet delivered, with the first delivery', render: (r) => (r.onOrder ? html`<b>${num(r.onOrder)}</b><div class="muted xs">first ${dateShort(r.nextDelivery)}</div>` : '—') },
          ]} />
        </div>
      </div>
    <//>`}
  </div>`;
}
