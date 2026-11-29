// Fleet: the aircraft you have, their cabins, the used and new aircraft markets, and the order book.
// Deep links: go('fleet') · go('fleet', planeId) · go('fleet', 'cabins', model?, planeId?) · go('fleet', 'market', …) (see _shop.js) · go('fleet', 'orders')
import { html, useState, useEffect, useMemo, useRef, useCallback } from '/vendor/preact.mjs';
import { api, go, href, local, airport, money, pct, num, cents, dateOf, dateShort, deadlineLabel, realTimeFor, aircraft, plural, sum, clamp, apCode, chainCode, pairCode, yearOf, tOf } from '../lib.js';
import { cx, Panel, Btn, Tabs, PillTabs, Badge, Code, DataTable, AirlineTag, KpiTile, MenuBtn, Modal, NumberField, Select, Toggle, AircraftPicker, EmptyState, Spinner, TextField, StackedBars, BarChart, LineChart, Legend, useSize, confirmDialog, tip, showTip, hideTip, seriesColor } from '../ui.js';
import { gloss, Term } from '../glossary.js';
import { PlaneIcon, planeTip } from '../gfx.js';
import { NM_PER_MI, absLegs, flightsPerDay, shortModel, pairKey, DayBar, useLoad, useCss } from './_nsf.js';
import { RenewControl } from './_renew.js';
import { ShopTab } from './_shop.js';

const TABS = ['aircraft', 'profile', 'cabins', 'market', 'orders', 'all'];
const KG_PER_GAL = 3.04;          // jet fuel, kg per US gallon
const PILOT_HOUR_2020 = 400;      // assumption for the comparison chart: cost of one pilot per block hour, 2020 dollars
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
const TypeCell = ({ model, label, strong, width = 44, extra = [] }) => html`<span class="plane-cell" data-tip=${planeTip(model, ...extra)}><${PlaneIcon} model=${model} width=${width} /><span class=${strong ? 'strong' : undefined}>${label ?? shortModel(model)}</span></span>`;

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
  return html`<${Panel} class="mb-3" title=${html`<span class="plane-cell" data-tip=${planeTip(p.model)}><${PlaneIcon} model=${p.model} width=${60} /><span><span class="code">${p.reg}</span> · ${m?.name || p.model}</span></span>`} sub=${p.chain?.length ? `based at ${apCode(p.base)}` : 'idle'}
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
    return html`<span class="fl-group"><${PlaneIcon} model=${model} width=${44} /><b>${m?.name || model}</b><span class="muted">${plural('aircraft', rows.length, 'aircraft')}${e && rows.length !== e.n ? ` of ${num(e.n)}` : ''} · average age ${num(sum(rows, (p) => p.age) / rows.length, 1)} · ${num(rows.filter((p) => p.chain?.length && !p.problem).length)} flying · ${num(rows.filter(isIdle).length)} idle</span>${e?.noSpare ? html`<${Badge} kind="warn">no spare<//>` : ''}</span>`; };
  if (!fleet.length) return html`<${Panel}><${EmptyState} glyph="✈" title="No aircraft" text="An airline with no aircraft flies nothing. Used aircraft arrive within a month or two; a new order takes a year or more." action=${html`<${Btn} kind="primary" onClick=${() => go('fleet', 'market')}>Aircraft market<//>`} /><//>`;
  return html`<div>
    ${sel && html`<${PlaneDetail} store=${store} p=${sel} />`}
    ${(noSpare.length > 0 || short.length > 0) && html`<div class="banner warn mb-3"><span class="ico">!</span><div>
      ${noSpare.length > 0 && html`<div><b>No spare for ${noSpare.map((e) => shortModel(e.model)).join(', ')}.</b> Every aircraft of ${noSpare.length === 1 ? 'this type and its sister types' : 'these types and their sister types'} is scheduled, so a heavy check or a grounding cancels that aircraft’s flights for the month.</div>`}
      ${short.length > 0 && html`<div><b>Below your spare target:</b> ${short.map((e) => `${shortModel(e.model)} (${e.idle} of ${e.target})`).join(', ')}.</div>`}
      <div class="small">Set how many to keep and use <b>Free up a spare</b> in the table below.</div></div></div>`}
    ${spareMsg && html`<div class=${cx('banner mb-3', spareMsg.kind)}><span class="ico">${spareMsg.kind === 'good' ? '✓' : '!'}</span><div class="grow"><b>${spareMsg.message}</b>
      ${spareMsg.warnings?.length > 0 && html`<ul>${spareMsg.warnings.slice(0, 8).map((x, i) => html`<li key=${i}>${x}</li>`)}</ul>`}</div>
      <button type="button" class="btn ghost sm icon" aria-label="Dismiss" onClick=${() => setSpareMsg(null)}>✕</button></div>`}
    <div class="grid">
      <${Panel} class="c12" flush=${true} title="By type" sub=${`${plural('aircraft', fleet.length, 'aircraft')} · ${num(me.util, 1)} block hours a day on average`}
        actions=${html`<${Btn} small=${true} kind="primary" disabled=${!fleet.some((p) => p.chain?.length)} tip=${fleet.some((p) => p.chain?.length) ? tip('Replace aircraft on timetables', 'Hands the timetables of a whole type, or of the aircraft you ticked, to idle aircraft of another type: fleet replacement in one step.', { note: 'Shows a dry run first; nothing changes until you apply it.' }) : why('No aircraft has a timetable yet: there is nothing to hand over.')} tipPos="left" onClick=${() => setSwap({ planes: null })}>Replace aircraft on timetables…<//><${Btn} small=${true} disabled=${!needTarget.length} tip=${needTarget.length ? tip('Keep 1 spare of every type', `Sets “spares to keep” to 1 for ${needTarget.map((e) => shortModel(e.model)).join(', ')}: the types with four or more aircraft and no target yet.`, { note: 'Free, and it takes no aircraft off its timetable. Change any target in the table.' }) : why('Every type with four or more aircraft already has a spare target.')} tipPos="left" onClick=${keepOneEach}>Keep 1 spare of every type<//>`}>
        <div class="nsf-note">An aircraft with no timetable is a spare. When a scheduled aircraft goes into its heavy check (one month, every 6–8 years) or is grounded, a spare of the same type, or a sister type of the same family (a DC-9-10 for a DC-9-30, flying with its own seats), flies its timetable; without one, those flights are cancelled for the month. Automatic scheduling (add round trip, auto-draft, the deputies) leaves the spares you ask for alone.</div>
        <${RenewControl} store=${store} compact=${true} />
        <${DataTable} rows=${byModel} sortable=${true} onRowClick=${(e) => go('fleet', 'cabins', e.model)}
          footer=${{ model: 'Fleet', n: fleet.length, sched: sum(byModel, (e) => e.sched), idle: sum(byModel, (e) => e.idle), value: sum(byModel, (e) => e.value) }}
          columns=${[
            { key: 'model', label: 'Type', sort: (e) => aircraft(e.model)?.name, render: (e) => (e.id ? html`<${TypeCell} model=${e.model} label=${aircraft(e.model)?.name || e.model} strong=${true} width=${48} extra=${[['You operate', `${num(e.n)} · ${num(e.sched)} scheduled, ${num(e.idle)} idle`], ['Average age', `${num(e.age, 1)} years`], { note: 'Click the row for this type’s cabin layout.' }]} />` : html`<span class="strong">${e.model}</span>`) },
            { key: 'n', label: 'Aircraft', align: 'right', format: (v) => num(v) },
            { key: 'sched', label: 'Scheduled', align: 'right', format: (v) => num(v), tip: tip('Scheduled', 'Aircraft of this type on a timetable that can be flown.', 'An aircraft whose timetable cannot fly counts neither here nor as idle: it shows “not flying” in the table below.') },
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
            { key: 'down', label: 'In check', align: 'right', format: (v) => (v ? num(v) : v === 0 ? '—' : ''), tip: tip('In check', 'Aircraft out of service this month for a heavy check or a grounding.', 'A spare of the type or a sister type flies their timetable; with none, those flights are cancelled.') },
            { key: 'leased', label: 'Leased', align: 'right', format: (v) => (v ? num(v) : v === 0 ? '—' : ''), tip: gloss('lease') },
            { key: 'age', label: 'Average age', align: 'right', format: (v) => (v == null ? '' : `${num(v, 1)} y`), tip: gloss('age', { note: 'The Profile tab shows the age structure and the years ahead.' }) },
            { key: 'util', label: 'Utilisation', align: 'right', format: (v, e) => (e.id ? (v == null ? '—' : `${num(v, 1)} h/day`) : ''), tip: gloss('util', { note: 'Here: the scheduled aircraft of each type.' }) },
            { key: 'seats', label: 'Typical seats', align: 'right', format: (v) => (v == null ? '' : num(v)), tip: tip('Typical seats', 'The manufacturer’s usual layout for the type. Your own seat maps are on the Cabins tab and in the Seat map column below.') },
            { key: 'value', label: 'Appraised', align: 'right', format: (v) => money(v), tip: gloss('appraisal') },
          ]} />
      <//>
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
  if (total > area + 0.5) errs.push(`This layout needs ${num(total, 0)} units of floor; the ${m.name} has ${num(area)}.`);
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
      <${Panel} class="c8" title=${html`<span class="plane-cell" data-tip=${planeTip(cur)}><${PlaneIcon} model=${cur} width=${60} /><span>${m.name} cabin</span></span>`} sub=${`${m.cat === 'WB' ? 'Widebody' : 'Narrowbody'} · floor area ${num(area)} units (one unit = one tight-pitch economy seat)`}
        tip=${gloss('cabin', ['Floor area', `${num(area)} units`], ['One unit', 'a tight-pitch economy seat'], ['Refit, per aircraft', founding ? 'free in the founding phase' : money(newPrice(m, cpi) * (P.reconfigPct || 0))])}>
        <div class="nsf-floor" role="img" aria-label=${`Floor area used: ${CABINS.map((cb) => `${cb.name} ${num(used[cb.k], 0)}`).join(', ')} of ${area}`}>
          ${CABINS.map((cb) => used[cb.k] > 0 && html`<i key=${cb.k} style=${{ width: (used[cb.k] / Math.max(area, total)) * 100 + '%', background: cb.color }} title=${`${cb.name}: ${c[cb.k]} seats × ${num(cb.k === 'Y' && c.dense ? A.Yd : A[cb.k], 2)} = ${num(used[cb.k], 1)} units`}><span>${cb.k}${c[cb.k]}</span></i>`)}
          ${free > 0.5 && html`<i class="free" style=${{ width: (free / Math.max(area, total)) * 100 + '%' }} title=${`${num(free, 1)} units unused`}><span>${num(free, 0)} free</span></i>`}
          ${total > area + 0.5 && html`<b class="limit" style=${{ left: (area / total) * 100 + '%' }}></b>`}
        </div>
        <div class="row between small mt-1"><span class=${total > area + 0.5 ? 'neg strong' : 'muted'}>${num(total, 1)} of ${num(area)} units used</span><span><b class="big num">${num(seats)}</b> seats${seats !== curSeats ? html` <span class="muted">(${seats > curSeats ? '+' : '−'}${Math.abs(seats - curSeats)} vs now)</span>` : ''}</span></div>
        <div class="nsf-cabins mt-3">
          ${CABINS.map((cb) => html`<div class="cab" key=${cb.k}>
            <${NumberField} label=${html`<span><i class="nsf-key" style=${{ background: cb.color }}></i>${cb.k === 'W' && m.cat !== 'WB' ? 'Extra legroom' : cb.name}</span>`} value=${c[cb.k] || 0} min=${0} max=${cb.k === 'Y' ? 900 : 600} disabled=${cb.k === 'W' && year < 1999}
              tip=${tip(cb.k === 'W' && m.cat !== 'WB' ? 'Extra legroom' : cb.name, sells[cb.k].replace(/^[^:]+: /, '').replace(/^./, (ch) => ch.toUpperCase()), ['Floor per seat', `${num(cb.k === 'Y' && c.dense ? A.Yd : A[cb.k], 2)} units`], ['Economy seats it displaces', num((cb.k === 'Y' && c.dense ? A.Yd : A[cb.k]) / A.Y, 1)], ['Fitted now', `${num(c[cb.k] || 0)} seats · ${num(used[cb.k], 0)} units`], cb.k === 'W' && year < 1999 ? { warn: 'Not invented yet: available from 1999.' } : null)}
              hint=${`${num(cb.k === 'Y' && c.dense ? A.Yd : A[cb.k], 2)} units a seat`} onChange=${(v) => set({ [cb.k]: Math.max(0, Math.round(v)) })} />
          </div>`)}
        </div>
        <div class="row mt-2"><${Toggle} label="Tight pitch in economy" checked=${!!c.dense} onChange=${(v) => set({ dense: v })} tip=${tip('Tight pitch', 'Less legroom, more economy seats on the same floor. Travellers notice: appeal falls, business travellers’ most of all.', ['Floor per economy seat', `${num(A.Yd, 2)} units instead of ${num(A.Y, 2)}`], ['Economy seats this floor could hold', `${num(Math.floor(area / A.Yd))} instead of ${num(Math.floor(area / A.Y))}`])} />
          <${Btn} small=${true} tip=${`Sets economy to the most seats that fit beside the premium cabins: ${num(fillY())} on this floor`} onClick=${() => set({ Y: fillY() })}>Fill the rest with economy<//>
          ${cfg && html`<${Btn} small=${true} kind="ghost" tip="Back to the layout the aircraft have now. Nothing has been changed yet." onClick=${() => setCfg(null)}>Reset<//>`}</div>
        ${errs.map((e, i) => html`<div class="banner bad mt-2" key=${i}><span class="ico">!</span><div>${e}</div></div>`)}
        <h4 class="mt-4 mb-2">Ready-made layouts</h4>
        <div class="nsf-presets">${data.presets.map((p) => html`<button type="button" key=${p.id} class=${cx('card', sameCfg(p.cfg, c) && 'selected')} data-tip=${tip(p.label, [['First', p.cfg.F], ['Business', p.cfg.J], [m.cat === 'WB' ? 'Premium economy' : 'Extra legroom', p.cfg.W], ['Economy', p.cfg.Y]].filter((x) => x[1] > 0).map((x) => `${num(x[1])} ${x[0].toLowerCase()}`).join(' · ') + (p.cfg.dense ? ' at tight pitch' : ''), ['Seats', `${num(p.seats)}${curSeats ? ` (${p.seats - curSeats >= 0 ? '+' : '−'}${Math.abs(p.seats - curSeats)} vs now)` : ''}`], { note: 'Loads the layout into the editor. Nothing changes until you press Refit.' })} onClick=${() => setCfg({ ...p.cfg })}>
          <span class="strong small">${p.label}</span><span class="code small">${p.text}</span><span class="muted xs">${num(p.seats)} seats</span></button>`)}</div>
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
// Market: comparison charts
// =====================================================================================================
function costOf(m, stage, util, fuelPrice, rate, basis, cpi) {
  const bh = (stage * NM_PER_MI) / m.speed + 0.45;
  const inRange = stage * NM_PER_MI * 1.06 <= m.range;
  const seatMi = m.seats * stage;
  const fuel = ((m.fuel * bh) / KG_PER_GAL) * fuelPrice;
  const flightsMonth = (util / bh) * 30.4;
  const own = (basis * rate) / flightsMonth;
  const crew = m.crew * PILOT_HOUR_2020 * cpi * bh;
  return { bh, inRange, fuel: fuel / seatMi, own: own / seatMi, crew: crew / seatMi, total: (fuel + own + crew) / seatMi };
}
const COST_KEYS = [{ key: 'fuel', name: 'Fuel', color: 'var(--s1)' }, { key: 'own', name: 'Ownership', color: 'var(--s2)' }, { key: 'crew', name: 'Cockpit crew', color: 'var(--s3)' }];

function CostChart({ rows, stage }) {
  const ref = useRef(null), w = useSize(ref);
  const [hi, setHi] = useState(null);
  const [asTable, setAsTable] = useState(false);
  const ok = rows.filter((r) => r.c.inRange).sort((a, b) => a.c.total - b.c.total), out = rows.filter((r) => !r.c.inRange);
  const max = Math.max(0.0001, ...ok.map((r) => r.c.total));
  const rowH = 24, lw = 168, vw = 58, pw = Math.max(40, w - lw - vw), H = (ok.length + out.length) * rowH + 4;
  const tipRow = hi != null ? ok[hi] : null;
  return html`<div>
    <div class="chart-head"><span class="chart-title">Cost per seat-mile on a ${num(stage)}-mile flight</span><${Legend} items=${COST_KEYS} /><span class="spacer"></span>
      <button type="button" class="btn ghost sm" aria-pressed=${String(asTable)} onClick=${() => setAsTable(!asTable)}>${asTable ? 'Chart' : 'Table'}</button></div>
    ${asTable ? html`<div class="table-wrap"><table class="dt"><thead><tr><th>Type</th><th class="r">Fuel</th><th class="r">Ownership</th><th class="r">Crew</th><th class="r">Total</th><th class="r">Block time</th></tr></thead>
      <tbody>${[...ok, ...out].map((r) => html`<tr key=${r.m.id}><td>${r.m.name}</td>${r.c.inRange ? html`<td class="r">${cents(r.c.fuel)}</td><td class="r">${cents(r.c.own)}</td><td class="r">${cents(r.c.crew)}</td><td class="r"><b>${cents(r.c.total)}</b></td><td class="r">${num(r.c.bh, 1)} h</td>` : html`<td class="r muted" colspan="5">out of range</td>`}</tr>`)}</tbody></table></div>`
      : html`<div class="chart" ref=${ref} style=${{ minHeight: '40px' }}>
      ${rows.length === 0 && html`<div class="empty">Pick at least one type to compare.</div>`}
      ${w > 0 && rows.length > 0 && html`<svg width=${w} height=${H} role="img" aria-label=${`Cost per seat-mile by type on a ${stage}-mile flight`}>
        ${ok.map((r, i) => { const y = i * rowH + 2; let x = lw; return html`<g key=${r.m.id} class=${cx('mark', hi != null && hi !== i && 'dimmed')} onPointerEnter=${() => setHi(i)} onPointerLeave=${() => setHi(null)}>
          <rect class="hit" x="0" y=${y - 2} width=${w} height=${rowH} />
          <text class="lbl" x=${lw - 8} y=${y + 9} text-anchor="end" dominant-baseline="middle" style=${r.mine ? { fontWeight: 700 } : null}>${shortModel(r.m.id).slice(0, 24)}</text>
          ${COST_KEYS.map((k, j) => { const bw = (r.c[k.key] / max) * pw; const el = html`<rect key=${k.key} x=${x + (j ? 2 : 0)} y=${y + 1} width=${Math.max(0.5, bw - (j ? 2 : 0))} height=${rowH - 8} rx=${j === 2 ? 3 : 0} fill=${k.color} />`; x += bw; return el; })}
          <text class="val" x=${x + 6} y=${y + 9} dominant-baseline="middle">${cents(r.c.total)}</text>
        </g>`; })}
        ${out.map((r, i) => { const y = (ok.length + i) * rowH + 2; return html`<g key=${r.m.id}><text class="lbl" x=${lw - 8} y=${y + 9} text-anchor="end" dominant-baseline="middle">${shortModel(r.m.id).slice(0, 24)}</text><text x=${lw + 2} y=${y + 9} dominant-baseline="middle">out of range (${num(r.m.range / NM_PER_MI / 1.06)} mi)</text></g>`; })}
      </svg>`}
      ${tipRow && html`<div class="chart-tip" style=${{ top: hi * rowH + rowH + 'px', left: lw + 20 + 'px' }}><div class="t">${tipRow.m.name} · ${num(tipRow.m.seats)} seats · ${num(tipRow.c.bh, 1)} h block</div>
        ${COST_KEYS.map((k) => html`<div class="r" key=${k.key}><span class="k" style=${{ background: k.color, height: '8px' }}></span><b>${cents(tipRow.c[k.key])}</b><span>${k.name}</span></div>`)}
        <div class="r"><b>${cents(tipRow.c.total)}</b><span>total · ownership on ${money(tipRow.basis)} (${tipRow.basisNote})</span></div></div>`}
    </div>`}
  </div>`;
}

function RangeScatter({ rows, stage }) {
  const ref = useRef(null), w = useSize(ref);
  const [hi, setHi] = useState(null);
  const H = 300, mg = { l: 40, r: 16, t: 12, b: 30 };
  if (!rows.length) return html`<div ref=${ref}></div>`;
  const xmax = Math.max(...rows.map((r) => r.m.range)) * 1.08, ymax = Math.max(...rows.map((r) => r.m.seats)) * 1.12;
  const pw = Math.max(40, w - mg.l - mg.r), ph = H - mg.t - mg.b;
  const X = (v) => mg.l + (v / xmax) * pw, Y = (v) => mg.t + (1 - v / ymax) * ph;
  const tick = (maxV, n) => { const raw = maxV / n, mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag, s = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag, out = []; for (let v = 0; v <= maxV; v += s) out.push(v); return out; };
  const boxes = [];
  const lab = rows.slice().sort((a, b) => (b.mine ? 1 : 0) - (a.mine ? 1 : 0) || b.m.seats - a.m.seats).map((r) => { const t = shortModel(r.m.id).slice(0, 18), tw = t.length * 6, x = X(r.m.range) + 8, y = Y(r.m.seats) - 4; const fits = x + tw < w - 2 && !boxes.some((b) => x < b[0] + b[2] && x + tw > b[0] && y < b[1] + 12 && y + 12 > b[1]); if (fits) boxes.push([x, y, tw]); return fits ? { r, t, x, y } : null; }).filter(Boolean);
  const stageNm = stage * NM_PER_MI * 1.06;
  return html`<div>
    <div class="chart-head"><span class="chart-title">Range and size</span><${Legend} items=${[{ name: 'Orderable or listed', color: 'var(--s1)' }, { name: 'In your fleet', color: 'var(--accent-2)' }]} /></div>
    <div class="chart" ref=${ref} style=${{ height: H + 'px' }}>
      ${w > 0 && html`<svg width=${w} height=${H} role="img" aria-label="Seats against range for the selected aircraft types">
        ${tick(ymax, 5).map((v) => html`<g key=${'y' + v}><line class=${v === 0 ? 'axisline' : 'gridline'} x1=${mg.l} x2=${mg.l + pw} y1=${Math.round(Y(v)) + 0.5} y2=${Math.round(Y(v)) + 0.5} /><text x=${mg.l - 6} y=${Y(v)} text-anchor="end" dominant-baseline="middle">${num(v)}</text></g>`)}
        ${tick(xmax, Math.max(3, Math.floor(pw / 90))).map((v) => html`<text key=${'x' + v} x=${X(v)} y=${H - 14} text-anchor="middle">${num(v)}</text>`)}
        <text x=${mg.l + pw} y=${H - 1} text-anchor="end">range, nautical miles →</text><text x=${mg.l - 34} y="9">seats</text>
        ${stageNm < xmax && html`<g><line class="cross" stroke-dasharray="4 3" x1=${X(stageNm)} x2=${X(stageNm)} y1=${mg.t} y2=${mg.t + ph} /><text x=${X(stageNm) + 4} y=${mg.t + 8}>needs ${num(stageNm)} nm for ${num(stage)} mi</text></g>`}
        ${lab.map((l) => html`<text key=${'l' + l.r.m.id} class="lbl" x=${l.x} y=${l.y + 8}>${l.t}</text>`)}
        ${rows.map((r, i) => html`<circle key=${r.m.id} class=${cx('mark', hi != null && hi !== i && 'dimmed')} cx=${X(r.m.range)} cy=${Y(r.m.seats)} r="5" fill=${r.mine ? 'var(--accent-2)' : 'var(--s1)'} stroke="var(--surface)" stroke-width="2" />`)}
        ${rows.map((r, i) => html`<circle key=${'h' + r.m.id} cx=${X(r.m.range)} cy=${Y(r.m.seats)} r="12" fill="transparent" onPointerEnter=${() => setHi(i)} onPointerLeave=${() => setHi(null)} />`)}
      </svg>`}
      ${hi != null && rows[hi] && html`<div class="chart-tip" style=${{ top: Math.max(0, Y(rows[hi].m.seats) - 10) + 'px', left: X(rows[hi].m.range) > w / 2 ? undefined : X(rows[hi].m.range) + 14 + 'px', right: X(rows[hi].m.range) > w / 2 ? w - X(rows[hi].m.range) + 14 + 'px' : undefined }}>
        <div class="t">${rows[hi].m.name}${rows[hi].mine ? ' · in your fleet' : ''}</div>
        <div class="r"><b>${num(rows[hi].m.seats)}</b><span>seats (typical layout)</span></div><div class="r"><b>${num(rows[hi].m.range)}</b><span>nm range · ${num(rows[hi].m.range / NM_PER_MI / 1.06)} mi practical</span></div>
        <div class="r"><b>${num(rows[hi].m.fuel)}</b><span>kg of fuel an hour · ${rows[hi].m.crew} in the cockpit</span></div></div>`}
    </div>
  </div>`;
}

function Compare({ store, picked, setPicked, candidates }) {
  const st = store.game, me = store.me, cpi = st.world?.cpi || 1;
  const [stage, setStage] = useState(800);
  const [util, setUtil] = useState(() => clamp(Math.round(me.util || 9), 4, 16));
  const rate = st.market?.leaseRate ?? 0.012;
  const rows = candidates.filter((x) => picked.has(x.m.id)).map((x) => ({ ...x, c: costOf(x.m, stage, util, st.world?.fuel || 0, rate, x.basis, cpi) }));
  // groups: tick or untick several types at once (by what you fly, what can make the trip, size, maker)
  const groups = useMemo(() => {
    const g = [];
    const add = (id, label, test, what) => { const ids = candidates.filter(test).map((x) => x.m.id); if (ids.length > 1 || (ids.length === 1 && id === 'mine')) g.push({ id, label, ids, what }); };
    add('mine', 'In my fleet', (x) => x.mine, 'the types you already fly');
    add('fits', `Can fly ${num(stage)} mi`, (x) => stage * NM_PER_MI * 1.06 <= x.m.range, `every type with the range for a ${num(stage)}-mile flight`);
    add('s1', 'Under 100 seats', (x) => x.m.seats < 100, 'the smallest jets');
    add('s2', '100–149 seats', (x) => x.m.cat !== 'WB' && x.m.seats >= 100 && x.m.seats < 150, 'small narrowbodies');
    add('s3', '150+ seat narrowbodies', (x) => x.m.cat !== 'WB' && x.m.seats >= 150, 'large narrowbodies');
    add('wb', 'Widebodies', (x) => x.m.cat === 'WB', 'twin-aisle aircraft');
    add('e2', 'Twin-engined', (x) => x.m.engines === 2, 'aircraft with two engines');
    add('c2', 'Two-pilot cockpit', (x) => x.m.crew === 2, 'aircraft flown without a flight engineer');
    const makers = new Map(); for (const x of candidates) { const k = /Douglas/.test(x.m.maker || '') ? 'Douglas' : x.m.maker || ''; if (k) makers.set(k, (makers.get(k) || 0) + 1); }
    for (const [mk] of [...makers.entries()].filter((e) => e[1] > 1).sort((a, b) => b[1] - a[1])) add('m' + mk, mk, (x) => (/Douglas/.test(x.m.maker || '') ? 'Douglas' : x.m.maker) === mk, `every ${mk} type on offer`);
    return g;
  }, [candidates, stage]);
  const groupClick = (grp, e) => {
    if (e.shiftKey || e.altKey) { setPicked(new Set(grp.ids)); return; }                 // only this group
    const s = new Set(picked), allOn = grp.ids.every((id) => s.has(id));
    for (const id of grp.ids) { if (allOn) s.delete(id); else s.add(id); }
    setPicked(s);
  };
  return html`<${Panel} class="mb-3" title="Compare types" sub=${`Fuel, ownership and cockpit crew at today's prices (fuel ${(st.world?.fuel || 0).toFixed(2)} dollars a gallon)`}
    tip=${tip('Compare types', 'An estimate for ranking aircraft on one flight length: fuel, ownership and cockpit crew per seat-mile. Cabin crew, maintenance, airport fees and passenger service are left out.', ['Jet fuel', `$${(st.world?.fuel || 0).toFixed(2)} a gallon`], ['Lease factor', `${pct(rate, 2)} of value a month`], { note: 'What your own routes really cost per seat-mile is on the Profile tab.' })}>
    <div class="row mb-2">
      <${NumberField} label="Stage length" small=${true} width=${110} value=${stage} min=${100} max=${9000} step=${100} unit="mi" onChange=${(v) => setStage(Math.round(v))} tip=${tip('Stage length', 'The length of one flight, in statute miles. Short flights spend more of their time climbing and on the ground, so every type costs more per seat-mile on them.', 'Types that cannot fly this far are listed as out of range.')} />
      <div class="field"><span class="label"><span>Quick pick</span></span><div class="row tight">${[300, 600, 1000, 1800, 3500, 5500].map((d) => html`<button type="button" key=${d} class=${cx('chip', stage === d && 'on')} onClick=${() => setStage(d)}>${num(d)}</button>`)}</div></div>
      <${NumberField} label="Aircraft use" small=${true} width=${128} value=${util} min=${3} max=${18} step=${0.5} unit="h/day" onChange=${setUtil} tip=${gloss('util', { note: 'The more hours an aircraft flies, the thinner its monthly ownership cost is spread.' })} />
    </div>
    <div class="row tight mb-2" role="group" aria-label="Groups of types">
      <span class="muted small nsf-grouplabel">Groups</span>
      <button type="button" class=${cx('chip nsf-toggle nsf-group', picked.size >= candidates.length && candidates.length > 0 && 'on', picked.size > 0 && picked.size < candidates.length && 'part')} aria-pressed=${String(picked.size >= candidates.length && candidates.length > 0)}
        data-tip=${tip('All types', `Tick all ${num(candidates.length)} types, or untick them all when every one is ticked.`)} onClick=${() => setPicked(picked.size >= candidates.length ? new Set() : new Set(candidates.map((x) => x.m.id)))}><span class="pip"></span>All <span class="muted">${num(candidates.length)}</span></button>
      ${groups.map((grp) => { const n = grp.ids.filter((id) => picked.has(id)).length, all = n === grp.ids.length; return html`<button type="button" key=${grp.id} class=${cx('chip nsf-toggle nsf-group', all && 'on', n > 0 && !all && 'part')} aria-pressed=${all ? 'true' : n ? 'mixed' : 'false'}
        data-tip=${tip(grp.label, `Click to ${all ? 'untick' : 'tick'} ${grp.what}: ${plural('type', grp.ids.length)}${n && !all ? `, ${n} ticked now` : ''}.`, { note: 'Shift-click to compare only this group.' })} onClick=${(e) => groupClick(grp, e)}><span class="pip"></span>${grp.label} <span class="muted">${num(grp.ids.length)}</span></button>`; })}
      <span class="muted xs">${num(rows.length)} of ${num(candidates.length)} ticked · Shift-click a group to show only it</span>
    </div>
    <div class="row tight mb-3" role="group" aria-label="Types to compare">
      ${candidates.map((x) => html`<button type="button" key=${x.m.id} class=${cx('chip nsf-toggle', picked.has(x.m.id) && 'on')} aria-pressed=${String(picked.has(x.m.id))} title=${`${x.m.name} — ${x.basisNote}`}
        onClick=${() => { const s = new Set(picked); if (s.has(x.m.id)) s.delete(x.m.id); else s.add(x.m.id); setPicked(s); }}><span class="pip"></span>${shortModel(x.m.id)}</button>`)}
      <button type="button" class="linkbtn small" title="Untick every type. Tick types here or in the first column of the table below." onClick=${() => setPicked(new Set())}>None</button>
    </div>
    <div class="grid">
      <div class="c7"><${CostChart} rows=${rows} stage=${stage} /></div>
      <div class="c5"><${RangeScatter} rows=${rows} stage=${stage} /></div>
    </div>
    <div class="muted xs mt-3">How it is worked out, per flight: block time = distance ÷ cruise speed + 27 min · fuel = burn (kg/h) × block time at ${`$${(st.world?.fuel || 0).toFixed(2)}`} a gallon · ownership = monthly lease factor (${pct(rate, 2)} today) × the price shown, spread over ${num(util, 1)} block hours a day · cockpit crew = pilots × ${money(PILOT_HOUR_2020 * cpi)} a block hour (an assumption: $${PILOT_HOUR_2020} in 2020 dollars). The sum is divided by typical seats × miles. Cabin crew, maintenance, airport fees and passenger service are left out, so use it to rank types, not to forecast a route — the Routes planner does that.</div>
  <//>`;
}

// =====================================================================================================
// Market: dialogs
// =====================================================================================================
function OfferDialog({ store, L, onClose, mode0 }) {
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
  <//>`;
}

function OrderDialog({ store, item, onClose, fin0 }) {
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
  <//>`;
}

// =====================================================================================================
// Market
// =====================================================================================================
/** The earlier market (three tables and the comparison charts), kept as Market › Classic. The market itself is _shop.js. */
function ClassicMarket({ store, sub }) {
  const st = store.game, me = store.me, g = st.game, mk = st.market || { used: [], catalogue: [] }, cpi = st.world?.cpi || 1, P = store.staticData?.params || {};
  const view = ['used', 'new', 'standing'].includes(sub) ? sub : 'used';
  const [offer, setOffer] = useState(null);
  const [order, setOrder] = useState(null);
  const [picked, setPicked] = useState(null);
  const [so, setSo] = useState({ model: null, maxAge: 15, maxPrice: 10, qty: 1, how: 'cash' });
  const used = (mk.used || []).filter((L) => !L.mine), mine = (mk.used || []).filter((L) => L.mine);
  const usedFilter = useCallback((m) => m.from <= g.year - 2, [g.year]);
  const myModels = useMemo(() => new Set((me.fleet || []).map((p) => p.model)), [me.fleet]);
  const candidates = useMemo(() => {
    const out = new Map();
    for (const c of mk.catalogue || []) { const m = aircraft(c.id); if (m) out.set(c.id, { m, basis: c.price, basisNote: c.launch ? 'launch price' : 'new price today', mine: myModels.has(c.id), cat: c }); }
    for (const id of myModels) { if (out.has(id)) continue; const m = aircraft(id), ps = (me.fleet || []).filter((p) => p.model === id); if (m) out.set(id, { m, basis: sum(ps, (p) => p.value) / ps.length, basisNote: 'average appraised value of yours', mine: true }); }
    for (const L of used) { if (out.has(L.model)) continue; const m = aircraft(L.model), ls = used.filter((x) => x.model === L.model); if (m) out.set(L.model, { m, basis: sum(ls, (x) => x.value) / ls.length, basisNote: 'average appraised value of used listings', mine: false }); }
    return [...out.values()].sort((a, b) => a.m.seats - b.m.seats);
  }, [mk.catalogue, mk.used, myModels]);
  const pickedSet = picked || new Set(candidates.filter((x) => x.mine || (x.cat && !x.cat.launch)).slice(0, 14).map((x) => x.m.id));
  // when offers on a listing are decided: its decision month, or — for an older listing nobody has bid on — a short window after the first offer
  const decidedT = (L) => (L.firmT > g.t ? L.firmT : L.offers === 0 && g.phase !== 'lobby' ? g.t + Math.max(1, Math.floor((g.window || 0) / 4)) : g.t);
  const offerOf = (L) => { const o = L.myOffer; if (!o) return null; return `${o.mode === 'lease' ? `Lease ${o.term} mo` : `Buy ${money(o.amount)} ${o.finance === 'loan' ? 'loan' : 'cash'}`}${o.standing ? ' · standing' : ''}`; };
  const live = offer && (mk.used || []).find((L) => L.id === offer);
  const addStanding = async () => { const r = await store.act({ type: 'standingAdd', model: so.model, maxAge: so.maxAge, maxPrice: Math.round(so.maxPrice * 1e6), qty: so.qty, mode: so.how === 'lease' ? 'lease' : 'buy', finance: so.how === 'loan' ? 'loan' : 'cash' }); if (r.ok) setSo({ ...so, model: null }); };
  const standing = me.standing || [];
  return html`<div>
    <div class="row mb-3"><${PillTabs} small=${true} value=${view} onChange=${(v) => go('fleet', 'market', 'classic', v)} tabs=${[{ id: 'used', label: 'Used aircraft', badge: used.length, tip: 'Aircraft listed by dealers, failed airlines and other players: sealed offers, to buy or (some) to lease' }, { id: 'new', label: 'New aircraft', badge: (mk.catalogue || []).length, tip: gloss('order') }, { id: 'standing', label: 'Standing buy orders', badge: standing.length, tip: 'Automatic offers at the asking price on used listings that match a type, age and price you set' }]} />
      <span class="spacer"></span><span class="muted small term" tabindex="0" data-tip=${gloss('lease')} data-tip-pos="left">Lease factor today ${pct(mk.leaseRate || 0, 2)} of value a month${mk.lessorCap < 99 ? ` · lessors place up to ${mk.lessorCap} aircraft a year with you` : ''}</span></div>

    ${view === 'used' && html`<div>
      <${Panel} class="mb-3" flush=${true} title="Used aircraft for sale" sub="Sealed offers: the best one at or above the asking price wins on the decision date">
        <${DataTable} rows=${used} defaultSort=${{ key: 'firmT', dir: 'asc' }} maxHeight=${560} rowClass=${(L) => (L.myOffer ? 'selected' : '')}
          empty="Nothing on the used market this month. Dealers list aircraft every month; a standing buy order bids for you when a match appears."
          columns=${[
            { key: 'model', label: 'Type', sort: (L) => aircraft(L.model)?.name, render: (L) => html`<${TypeCell} model=${L.model} strong=${true} extra=${[['This aircraft', `${num(L.age, 1)} years old`], ['Asking · appraised', `${money(L.ask)} · ${money(L.value)}`]]} />${L.hush ? html` <${Badge} tip=${tip('Hush kit fitted', 'A Stage 2 aircraft that may keep flying after the noise deadline: nothing more to pay.')}>hush kit<//>` : aircraft(L.model)?.stage === 2 ? html` <${Badge} kind="warn" tip=${gloss('stage3', aircraft(L.model)?.hushkit ? ['A kit for this type', money(newPrice(aircraft(L.model), cpi) * (P.hushkitPct || 0))] : { warn: 'No hush kit exists for this type.' })}>Stage 2<//>` : ''}${L.note ? html` <${Badge} kind="info" tip=${tip('Fleet sale', `${L.note}: these aircraft came onto the market together, usually below normal values.`)}>fleet sale<//>` : ''}` },
            { key: 'seats', label: 'Seats', align: 'right', sort: (L) => aircraft(L.model)?.seats, render: (L) => num(aircraft(L.model)?.seats), tip: 'Seats in the type’s usual layout. You choose your own on the Cabins tab once you have it.' },
            { key: 'age', label: 'Age', align: 'right', format: (v) => `${num(v, 1)} y`, tip: gloss('age') },
            { key: 'ask', label: 'Ask', align: 'right', format: (v) => money(v), tip: tip('Asking price', 'The least the seller accepts. The highest sealed offer at or above it wins and pays what it bid.') },
            { key: 'value', label: 'Appraised', align: 'right', format: (v) => money(v), tip: gloss('appraisal') },
            { key: 'vs', label: 'Ask vs value', align: 'right', sort: (L) => L.ask / L.value - 1, tip: tip('Ask vs value', 'Asking price against appraised value. Negative: listed below what the market would normally pay, often a fleet sale.'), render: (L) => html`<span class=${L.ask < L.value * 0.9 ? 'pos' : undefined}>${pct(L.ask / L.value - 1, 0, { sign: true })}</span>` },
            { key: 'checkT', label: 'Heavy check in', align: 'right', sort: (L) => L.checkT, tip: gloss('heavyCheck', { note: 'Amber: due within a year of buying it.' }), render: (L) => html`<span class=${L.checkT - g.t <= 12 ? 'warn-text' : ''} data-tip=${tip('Next heavy check', deadlineLabel(L.checkT, st), ['Cost, about', money(newPrice(aircraft(L.model), cpi) * (P.heavyCheckPct ?? 0.045))])}>${plural('month', Math.max(0, L.checkT - g.t))}</span>` },
            { key: 'leasable', label: 'Lease', tip: gloss('lease'), render: (L) => (L.leasable ? html`<${Badge} kind="ok" tip=${tip('Can be leased', 'Instead of buying, ask to rent it. If several airlines ask, the lessor picks one at random; a buyer at the asking price beats any lease request.', ['Rent on a 5-year lease, about', `${money(L.value * (mk.leaseRate || 0))} a month`], ['Deposit', money(L.value * (mk.leaseRate || 0) * depositMonths(P))])}>can lease<//>` : html`<span class="muted" title="Offered for sale only: buy it with cash or a loan">sale only</span>`) },
            { key: 'firmT', label: 'Decided', sort: (L) => decidedT(L), tip: tip('Decided', 'When the offers on a listing are opened. A new listing takes offers for half a decision window first.', { note: 'Offers can be changed or withdrawn until then.' }), render: (L) => (L.firmT > g.t ? deadlineLabel(L.firmT, st, { inclusive: true })
              : decidedT(L) > g.t ? html`<span title="Nobody has bid on this older listing: a first offer opens a short window for rivals to answer">${deadlineLabel(decidedT(L), st, { inclusive: true })} <span class="muted">after an offer</span></span>`
                : html`<span title="Offers are decided when this month ends">month end · ${realTimeFor(1, st)}</span>`) },
            { key: 'seller', label: 'Seller', format: (v) => v || html`<span class="muted">dealer</span>`, tip: 'A dealer, or the airline that listed it. A player’s listing can be withdrawn by its owner until it sells.' },
            { key: 'offers', label: 'Offers', align: 'right', format: (v) => (v ? num(v) : '—'), tip: 'Sealed offers on the listing so far, yours included. Their sizes are not shown.' },
            { key: 'mine', label: 'Your offer', sort: (L) => (L.myOffer ? 1 : 0), render: (L) => (L.myOffer ? html`<${Badge} kind="accent" tip=${tip('Your offer', L.myOffer.mode === 'lease' ? `A request to lease it for ${L.myOffer.term} months.` : `${money(L.myOffer.amount)}, paid ${L.myOffer.finance === 'loan' ? 'with a secured loan' : 'in cash'} if it wins.`, ['Decided', deadlineLabel(decidedT(L), st, { inclusive: true })], L.myOffer.standing ? { note: 'Placed by one of your standing buy orders.' } : null)}>${offerOf(L)}<//>` : '') },
            { key: 'act', label: '', sort: false, align: 'right', render: (L) => html`<div class="row tight nowrap end"><${Btn} small=${true} kind=${L.myOffer ? undefined : 'primary'} tipPos="left" tip=${tip(L.myOffer ? 'Change your offer' : 'Make a sealed offer', 'Buy it with cash or a loan' + (L.leasable ? ', or ask to lease it.' : '. It is not for lease.'), ['Asking price', money(L.ask)], { note: 'Nothing is paid until it is decided.' })} onClick=${() => setOffer(L.id)}>${L.myOffer ? 'Change' : 'Offer'}<//>${L.myOffer && html`<${Btn} small=${true} kind="ghost" tip="Take your offer back. Free; you can offer again later." tipPos="left" onClick=${() => store.act({ type: 'offerCancel', listingId: L.id })}>Withdraw<//>`}</div>` },
          ]} />
      <//>
      <${Panel} flush=${true} title="Your listings" sub="Aircraft you put up for sale">
        <${DataTable} rows=${mine} empty="You have nothing listed. Select owned aircraft on the Aircraft tab to list them at your price."
          columns=${[
            { key: 'model', label: 'Type', sort: (L) => aircraft(L.model)?.name, render: (L) => html`<${TypeCell} model=${L.model} label=${aircraft(L.model)?.name || L.model} />` },
            { key: 'age', label: 'Age', align: 'right', format: (v) => `${num(v, 1)} y` },
            { key: 'ask', label: 'Your ask', align: 'right', format: (v) => money(v), tip: gloss('listing') },
            { key: 'value', label: 'Appraised', align: 'right', format: (v) => money(v), tip: gloss('appraisal') },
            { key: 'offers', label: 'Offers', align: 'right', format: (v) => num(v), tip: 'Sealed offers from other airlines so far. The best one at or above your ask wins at the end of a month.' },
            { key: 'expT', label: 'Listed until', render: (L) => deadlineLabel(L.expT, st), tip: 'An unsold listing comes off the market on this date.' },
            { key: 'act', label: '', sort: false, align: 'right', render: (L) => html`<${Btn} small=${true} tipPos="left" tip=${tip('Withdraw the listing', 'The aircraft comes back into your fleet, idle. Free.', L.offers ? { warn: `${plural('offer', L.offers)} on it would lapse.` } : null)} onClick=${() => store.act({ type: 'unlist', listingId: L.id })}>Withdraw<//>` },
          ]} />
      <//>
    </div>`}

    ${view === 'new' && html`<div>
      <${Compare} store=${store} picked=${pickedSet} setPicked=${setPicked} candidates=${candidates} />
      <${Panel} flush=${true} title=${`New aircraft you can order in ${g.year}`} sub="Prices are after the manufacturer's current discounts" tip=${gloss('order')}>
        <${DataTable} rows=${(mk.catalogue || []).map((c) => ({ ...c, m: aircraft(c.id) })).filter((c) => c.m)} defaultSort=${{ key: 'seats', dir: 'asc' }} maxHeight=${620} empty="Nothing is on offer this year."
          columns=${[
            { key: 'cmp', label: '', sort: false, width: 28, tip: 'Tick a type to include it in the comparison charts above', render: (c) => html`<input type="checkbox" aria-label=${`Compare ${c.m.name}`} title="Include in the comparison charts above" checked=${pickedSet.has(c.id)} onChange=${() => { const s = new Set(pickedSet); if (s.has(c.id)) s.delete(c.id); else s.add(c.id); setPicked(s); }} />` },
            { key: 'name', label: 'Type', sort: (c) => c.m.name, render: (c) => html`<${TypeCell} model=${c.id} label=${c.m.name} strong=${true} width=${48} extra=${[['Price today', money(c.price)], ['First delivery', deadlineLabel(g.t + c.lead, st)]]} />${c.launch ? html` <${Badge} kind="accent" tip=${tip('Launch order', `Not flying yet: first deliveries in ${c.m.from}. Launch customers pay ${pct(P.launchDiscount ?? 0.2)} less.`)}>launch ${c.m.from}<//>` : ''}${myModels.has(c.id) ? html` <${Badge} tip=${gloss('family', { note: 'You already operate this type: no new family cost.' })}>in fleet<//>` : ''}` },
            { key: 'cat', label: 'Body', sort: (c) => c.m.cat, render: (c) => (c.m.cat === 'WB' ? 'Wide' : 'Narrow'), tip: tip('Body', 'Narrowbody: one aisle. Widebody: two aisles, longer turns, room for long-haul premium cabins and more belly cargo.') },
            { key: 'seats', label: 'Seats', align: 'right', sort: (c) => c.m.seats, render: (c) => num(c.m.seats), tip: 'Seats in the manufacturer’s usual layout. Your own layout can hold more or fewer on the same floor.' },
            { key: 'range', label: 'Range nm', align: 'right', sort: (c) => c.m.range, render: (c) => html`<span title=${`About ${num(c.m.range / NM_PER_MI / 1.06)} statute miles between airports, with reserves`}>${num(c.m.range)}</span>`, tip: tip('Range', 'In nautical miles with a full cabin. A route needs about 6% more than its distance; hover a figure for the statute miles it reaches.') },
            { key: 'fuel', label: 'Fuel kg/h', align: 'right', sort: (c) => c.m.fuel, render: (c) => num(c.m.fuel), tip: tip('Fuel burn', 'Kilograms of fuel per block hour.', ['Jet fuel today', `$${(st.world?.fuel || 0).toFixed(2)} a gallon`], ['1,000 kg an hour costs', `${money((1000 / KG_PER_GAL) * (st.world?.fuel || 0))} an hour`]) },
            { key: 'fps', label: 'kg / seat-h', align: 'right', sort: (c) => c.m.fuel / c.m.seats, render: (c) => num(c.m.fuel / c.m.seats, 1), tip: tip('Fuel per seat-hour', 'Fuel burn ÷ typical seats: the fairest single number for comparing how thirsty two types are. Lower is thriftier.') },
            { key: 'crew', label: 'Cockpit', align: 'right', sort: (c) => c.m.crew, render: (c) => (c.m.crew === 3 ? html`<span class="warn-text" title="Two pilots and a flight engineer: about 38% more cockpit cost per hour">3</span>` : '2'), tip: tip('Cockpit crew', 'Two pilots, or two pilots and a flight engineer on older designs. A third seat adds about 38% to cockpit cost per block hour.') },
            { key: 'price', label: 'Price', align: 'right', format: (v) => money(v), tip: gloss('order', { note: 'Per aircraft, before the volume discount.' }) },
            { key: 'disc', label: 'vs list', align: 'right', sort: (c) => c.price / c.list - 1, render: (c) => (c.price < c.list * 0.995 ? html`<span title=${`List price ${money(c.list)}`}>${pct(c.price / c.list - 1, 0)}</span>` : '—'), tip: tip('Against list price', 'The manufacturer’s discount today. It is deeper for launch orders, for types the market wants less and in a weak economy.') },
            { key: 'lead', label: 'First delivery', sort: (c) => c.lead, render: (c) => html`<span title=${`${plural('month', c.lead)} from the order; later aircraft of the same order follow month by month`}>${deadlineLabel(g.t + c.lead, st)}</span>`, tip: tip('First delivery', 'When the first aircraft of an order placed today would arrive: your place in the manufacturer’s queue, 12–36 months out.', { note: 'From 1988 a lessor can place a type in production in 7–9 months.' }) },
            { key: 'des', label: 'Market appeal', align: 'right', format: (v) => pct(v), tip: tip('Market appeal', 'How much the market wants this type today, 100% = fully wanted. Fuel burn, noise class and a third cockpit seat pull it down.', 'It multiplies what the aircraft is worth used, and so what you get back when you sell.') },
            { key: 'act', label: '', sort: false, align: 'right', render: (c) => html`<${Btn} small=${true} kind="primary" tipPos="left" tip=${tip(`Order ${shortModel(c.id)}`, 'Choose how many and how to pay; nothing is ordered until you confirm.', ['Price today', money(c.price)], ['Deposit per aircraft', `${money(c.price * (P.depositPct ?? 0.15))} (${pct(P.depositPct ?? 0.15)})`], ['First delivery', deadlineLabel(g.t + c.lead, st)])} onClick=${() => setOrder(c)}>Order<//>` },
          ]} />
      <//>
    </div>`}

    ${view === 'standing' && html`<div class="grid">
      <${Panel} class="c7" flush=${true} title="Standing buy orders" sub="Each month they bid the asking price on matching used listings">
        <${DataTable} rows=${standing} empty="No standing orders. Use them to pick up a type as soon as it is listed, even while you are away."
          columns=${[
            { key: 'model', label: 'Type', sort: (s) => aircraft(s.model)?.name, render: (s) => html`<${TypeCell} model=${s.model} label=${aircraft(s.model)?.name || s.model} />` },
            { key: 'maxAge', label: 'Up to', align: 'right', format: (v) => `${num(v)} years old`, tip: 'Listings of older aircraft are ignored' },
            { key: 'maxPrice', label: 'Paying up to', align: 'right', format: (v) => money(v), tip: 'The order offers the asking price, and only on listings asking no more than this' },
            { key: 'qty', label: 'Still wanted', align: 'right', format: (v) => num(v), tip: 'Aircraft the order still has to win before it ends by itself' },
            { key: 'mode', label: 'How', format: (v, s) => (v === 'lease' ? 'Lease' : s.finance === 'loan' ? 'Buy with a loan' : 'Buy with cash') },
            { key: 'act', label: '', sort: false, align: 'right', render: (s) => html`<${Btn} small=${true} tipPos="left" tip="Stops the order. Offers it has already placed stay in until you withdraw them on the Used aircraft tab." onClick=${() => store.act({ type: 'standingDel', id: s.id })}>Remove<//>` },
          ]} />
      <//>
      <${Panel} class="c5" title="New standing order" sub=${`${standing.length} of 8 used`} tip=${tip('Standing buy order', 'Each month it offers the asking price on every used listing that matches, until it has won the number you want. It works while you are away.', { note: 'Free to place and to remove. A higher bid from a rival still wins the listing.' })}>
        <div class="form-grid">
          <${AircraftPicker} label="Type" value=${so.model} onChange=${(v) => setSo({ ...so, model: v })} filter=${usedFilter} />
          <${NumberField} label="Maximum age" value=${so.maxAge} min=${1} max=${40} unit="years" onChange=${(v) => setSo({ ...so, maxAge: v })} tip=${gloss('age', { note: 'Older listings are skipped.' })} />
          <${NumberField} label="Maximum price" value=${so.maxPrice} min=${0.1} max=${500} step=${0.5} digits=${1} unit="$M" onChange=${(v) => setSo({ ...so, maxPrice: v })}
            tip=${tip('Maximum price', 'In millions of dollars per aircraft. The order pays the asking price, never more, and skips listings that ask more than this.', so.model && used.some((L) => L.model === so.model) ? ['Listed now, cheapest', money(Math.min(...used.filter((L) => L.model === so.model).map((L) => L.ask)))] : null)} />
          <${NumberField} label="How many" value=${so.qty} min=${1} max=${20} onChange=${(v) => setSo({ ...so, qty: Math.round(v) })} />
          <${Select} label="How" value=${so.how} onChange=${(v) => setSo({ ...so, how: v })} options=${[{ value: 'cash', label: 'Buy with cash' }, { value: 'loan', label: 'Buy with a loan' }, { value: 'lease', label: 'Lease (leasable listings only)' }]} />
        </div>
        <div class="row mt-3"><${Btn} kind="primary" disabled=${!so.model || standing.length >= 8} tip=${standing.length >= 8 ? why('You already have eight standing orders: remove one first.') : !so.model ? why('Choose the aircraft type first.') : 'It bids each time a month runs. Free; remove it at any time.'} onClick=${addStanding}>Place standing order<//></div>
        <div class="muted xs mt-2">A standing order offers the asking price on every matching listing until it has what it wants. Offers are decided on each listing's decision date; a higher bid from a rival still wins.</div>
      <//>
    </div>`}
    ${live && html`<${OfferDialog} key=${live.id} store=${store} L=${live} onClose=${() => setOffer(null)} />`}
    ${order && html`<${OrderDialog} store=${store} item=${order} onClose=${(ok) => { setOrder(null); if (ok) go('fleet', 'orders'); }} />`}
  </div>`;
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
  if (!orders.length) return html`<${Panel} title="Order book"><${EmptyState} glyph="✈" title="Nothing on order" text="A new aircraft takes a year or more to arrive, so the fleet you want in three years is ordered now. From 1988 lessors can place a type in production within 7–9 months." action=${html`<${Btn} kind="primary" onClick=${() => go('fleet', 'market', 'new')}>New aircraft<//>`} /><//>`;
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
          { key: 'orderedT', label: 'Ordered', format: (v) => dateShort(v) },
          { key: 'price', label: 'Price', align: 'right', format: (v) => money(v), tip: 'Agreed when the order was placed, discounts included; it does not move with later prices' },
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
  return html`<${Panel} class="c6" title="Age profile" sub=${`${plural('aircraft', fleet.length, 'aircraft')} · average ${num(avg, 1)} years`}
    tip=${gloss('age', ['Fleet average', `${num(avg, 1)} years`], ['Older than 15 years', `${num(over(15))} of ${num(fleet.length)}`])}>
    <${StackedBars} title="Aircraft by age, years" data=${data} keys=${TK.keys} height=${210} format=${whole} />
    <dl class="dl mt-2">
      <dt>Average age</dt><dd>${num(avg, 1)} years <span class=${avg > 15 ? 'warn-text' : 'muted'}>· ${avg > 15 ? 'over 15: it costs punctuality and reputation' : avg > 12 ? 'over 12: it weighs on reputation' : 'under 12: no penalty'}</span></dd>
      <dt>Oldest</dt><dd>${oldest ? html`<a href=${href('fleet', oldest.id)}><span class="code">${oldest.reg}</span></a> · ${shortModel(oldest.model)} · ${num(oldest.age, 1)} years` : '—'}</dd>
      <dt>Youngest</dt><dd>${youngest ? html`<a href=${href('fleet', youngest.id)}><span class="code">${youngest.reg}</span></a> · ${shortModel(youngest.model)} · ${num(youngest.age, 1)} years` : '—'}</dd>
    </dl>
    <div class="muted xs mt-2">Maintenance on an aircraft costs about 2.5% more with every year of age. Past ages are not recorded, so there is no trend line here: the panel beside this one looks forward instead.</div>
  <//>`;
}

/** the years ahead, from what is already decided: every aircraft a year older each year, orders arriving, flagged aircraft leaving at their check or lease end */
function Outlook({ store, fleet }) {
  const st = store.game, me = store.me, g = st.game, H = store.staticData?.history?.regulation || {};
  const N = Math.max(1, Math.min(8, yearOf(g.tEnd ?? g.t + 96) - yearOf(g.t)));
  const renews = !!me.pol?.deputies?.leaseRenew;
  const leaveT = (p) => Math.min(p.retireAtCheck && p.checkT != null ? p.checkT : Infinity, p.own === 'lease' && p.lease?.endT != null && (p.returnAtEnd || !renews) ? p.lease.endT : Infinity);
  const orders = me.orders || [];
  const ks = Array.from({ length: N + 1 }, (_, k) => k), tk = (k) => g.t + 12 * k;
  const stay = ks.map((k) => (fleet.length ? sum(fleet, (p) => (Number(p.age) || 0) + k) / fleet.length : null));
  const committed = ks.map((k) => { const a = [...fleet.filter((p) => leaveT(p) > tk(k)).map((p) => (Number(p.age) || 0) + k), ...orders.filter((o) => o.t <= tk(k)).map((o) => (tk(k) - o.t) / 12)]; return a.length ? sum(a) / a.length : null; });
  const leaving = fleet.filter((p) => leaveT(p) <= tk(N)).length, arriving = orders.filter((o) => o.t <= tk(N)).length, changed = leaving + arriving > 0;
  const flat = (v) => ks.map(() => v);
  const series = [changed ? { name: 'With orders and flagged disposals', data: committed } : null, { name: changed ? 'If every aircraft stays and none arrives' : 'Average age', data: stay, dashed: changed },
    { name: 'Reputation suffers above 12', data: flat(12), muted: true, dashed: true }, { name: 'Punctuality suffers above 15', data: flat(15), muted: true, dashed: true }].filter(Boolean);
  // each aircraft's next heavy check, by calendar year (aircraft flagged "out at check" leave instead and are not counted)
  const y0 = yearOf(g.t), checks = ks.map((k) => { const due = fleet.filter((p) => !p.retireAtCheck && p.checkT != null && yearOf(Math.max(p.checkT, g.t)) === y0 + k); return { label: String(y0 + k), value: due.length, note: due.length ? `${money(sum(due, (p) => p.checkCost || 0))} at today’s prices · ${due.slice(0, 6).map((p) => p.reg).join(', ')}${due.length > 6 ? ` +${due.length - 6}` : ''}` : 'none due' }; });
  const year = fleet.filter((p) => !p.retireAtCheck && p.checkT != null && p.checkT - g.t <= 12);
  const famOf = (model) => aircraft(model)?.family || model;
  const idle = new Map(); for (const p of fleet) if (p.status === 'active' && !p.chain?.length) idle.set(famOf(p.model), (idle.get(famOf(p.model)) || 0) + 1);
  const bare = [...new Set(year.filter((p) => p.chain?.length && !(idle.get(famOf(p.model)) > 0)).map((p) => shortModel(p.model)))];
  const ban = me.ctry === 'CA' ? H.stage3DeadlineCA : H.stage3DeadlineUS, banT = ban ? tOf(Number(String(ban).slice(0, 4)), (Number(String(ban).slice(5, 7)) || 1) - 1) : null;
  const noisy = fleet.filter((p) => aircraft(p.model)?.stage === 2 && !p.hush);
  return html`<${Panel} class="c6" title="The years ahead" sub="From what is already decided: nothing here is a forecast of what you will buy"
    tip=${tip('The years ahead', 'Every aircraft is a year older each year. Orders arrive on their delivery dates at age zero; aircraft flagged “out at check” or “return at end” leave on those dates, and leases end unless the lease-renewal deputy renews them.', ['Arriving in the period', num(arriving)], ['Leaving in the period', num(leaving)], ['Lease-renewal deputy', renews ? 'on' : 'off'])}>
    <${LineChart} title="Average fleet age, years" series=${series} labels=${(i) => dateShort(tk(i))} height=${170} format=${(v) => num(v, 1)} zero=${true} />
    <div class="mt-3"><${BarChart} title="Heavy checks falling due, aircraft a year" data=${checks} height=${150} format=${whole} /></div>
    <dl class="dl mt-2">
      <dt><${Term} id="heavyCheck">Next 12 months<//></dt><dd>${year.length ? `${plural('check', year.length)} · ${money(sum(year, (p) => p.checkCost || 0))}` : 'no heavy check due'}${bare.length > 0 && html` <span class="warn-text">· no spare for ${bare.join(', ')}</span>`}</dd>
      ${noisy.length > 0 && banT != null && html`<dt><${Term} id="stage3">Stage 2, no hush kit<//></dt><dd>${plural('aircraft', noisy.length, 'aircraft')} · ${banT > g.t ? `banned from ${deadlineLabel(banT, st)}` : 'banned now'}</dd>`}
    </dl>
    <div class="muted xs mt-2">Only each aircraft’s next check is known (they recur every 6–8 years), so later years undercount. Check costs are today’s estimates.</div>
  <//>`;
}

/** real results: one dot per route flown by a single aircraft type — (direct cost + aircraft ownership) ÷ seat-miles flown, against the route's length */
function StageCost({ store, fleet, TK }) {
  const me = store.me;
  const ref = useRef(null), w = useSize(ref);
  const [asTable, setAsTable] = useState(false);
  const [hi, setHi] = useState(null);
  const pts = useMemo(() => {
    const by = new Map();
    for (const p of fleet) { if (!p.chain?.length || p.problem) continue; for (const l of p.legs || []) { const k = pairKey(l.from, l.to); (by.get(k) || by.set(k, new Set()).get(k)).add(p.model); } }
    const out = []; let mixed = 0, regional = 0;
    for (const r of me.routes || []) {
      const x = r.stat; if (!x || !(r.d > 0)) continue;
      if ((r.reg || []).length) { regional++; continue; }
      const models = by.get(pairKey(r.a, r.b));
      if (!models || models.size !== 1) { if (models?.size > 1) mixed++; continue; }
      const seatsFlown = x.lf > 0 && x.pax > 0 ? x.pax / x.lf : (x.freq || 0) * 2 * WEEKS * (x.seats || 0);
      if (!(seatsFlown > 0)) continue;
      const model = [...models][0];
      out.push({ r, model, d: r.d, casm: ((x.cost || 0) + (x.own || 0)) / (seatsFlown * r.d), rasm: (x.rev || 0) / (seatsFlown * r.d), lf: x.lf, seats: x.seats, freq: x.freq });
    }
    return { list: out.sort((a, b) => a.d - b.d), mixed, regional };
  }, [me.routes, fleet]);
  const list = pts.list, H = 260, mg = { l: 46, r: 14, t: 10, b: 30 };
  const used = TK.keys.filter((k) => list.some((q) => TK.of(q.model) === k.key));
  const head = html`<div class="chart-head"><span class="chart-title">Cost per seat-mile of each route, by its length</span>${used.length > 1 && html`<${Legend} items=${used.map((k) => ({ name: k.name, color: k.color }))} />`}<span class="spacer"></span>
    ${list.length > 0 && html`<button type="button" class="btn ghost sm chart-toggle" aria-pressed=${String(asTable)} onClick=${() => setAsTable(!asTable)}>${asTable ? 'Chart' : 'Table'}</button>`}</div>`;
  let body;
  if (!list.length) body = html`<${EmptyState} title="No route to plot yet" text="Each route flown for a month by one aircraft type becomes a dot here: its length across, its cost per seat-mile up. Routes shared by two types, and regional-partner routes, are left out." />`;
  else if (asTable) body = html`<div class="table-wrap" style="max-height:320px"><table class="dt"><thead><tr><th>Route</th><th>Type</th><th class="r">Miles</th><th class="r">Cost / seat-mile</th><th class="r">Revenue / seat-mile</th><th class="r">Load factor</th></tr></thead>
    <tbody>${list.map((q) => html`<tr key=${q.r.id}><td><a href=${href('routes', q.r.id)}><span class="code">${pairCode(q.r.a, q.r.b)}</span></a></td><td>${shortModel(q.model)}</td><td class="r">${num(q.d)}</td><td class="r">${cents(q.casm)}</td><td class="r">${cents(q.rasm)}</td><td class="r">${pct(q.lf)}</td></tr>`)}</tbody></table></div>`;
  else {
    const xmax = Math.max(...list.map((q) => q.d)) * 1.06, ymax = Math.max(...list.map((q) => q.casm)) * 1.12;
    const pw = Math.max(40, w - mg.l - mg.r), ph = H - mg.t - mg.b;
    const X = (v) => mg.l + (v / xmax) * pw, Y = (v) => mg.t + (1 - v / ymax) * ph;
    const tick = (maxV, n) => { const raw = maxV / n, mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag, st = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag, out = []; for (let v = 0; v <= maxV + st * 1e-6; v += st) out.push(Number(v.toPrecision(10))); return out; };
    const over = (q, e) => { setHi(q.r.id); showTip(tip(`${pairCode(q.r.a, q.r.b)} · ${shortModel(q.model)}`, ['Length', `${num(q.d)} mi`], ['Cost per seat-mile', cents(q.casm)], ['Revenue per seat-mile', cents(q.rasm)], ['Load factor', pct(q.lf)], ['Flown', `${num(q.freq)} round trips a week · ${num(q.seats)} seats`], { note: 'Click to open the route.' }), { x: e.clientX, y: e.clientY }); };
    body = html`<div class="chart" style=${{ height: H + 'px' }}>
      ${w > 0 && html`<svg width=${w} height=${H} role="img" aria-label=${`Cost per seat-mile against route length for ${plural('route', list.length)}; the Table button lists them`}>
        ${tick(ymax, 4).map((v) => html`<g key=${'y' + v}><line class=${v === 0 ? 'axisline' : 'gridline'} x1=${mg.l} x2=${mg.l + pw} y1=${Math.round(Y(v)) + 0.5} y2=${Math.round(Y(v)) + 0.5} /><text x=${mg.l - 6} y=${Y(v)} text-anchor="end" dominant-baseline="middle">${cents(v, 1)}</text></g>`)}
        ${tick(xmax, Math.max(3, Math.floor(pw / 110))).map((v) => html`<text key=${'x' + v} x=${X(v)} y=${H - 14} text-anchor="middle">${num(v)}</text>`)}
        <text x=${mg.l + pw} y=${H - 1} text-anchor="end">route length, statute miles →</text>
        ${list.map((q) => html`<circle key=${q.r.id} class=${cx('mark', hi != null && hi !== q.r.id && 'dimmed')} cx=${X(q.d)} cy=${Y(q.casm)} r="5" fill=${TK.color(q.model)} stroke="var(--surface)" stroke-width="2" />`)}
        ${list.map((q) => html`<circle key=${'h' + q.r.id} cx=${X(q.d)} cy=${Y(q.casm)} r="11" fill="transparent" style="cursor:pointer" onPointerEnter=${(e) => over(q, e)} onPointerMove=${(e) => over(q, e)} onPointerLeave=${() => { setHi(null); hideTip(); }} onClick=${() => { hideTip(); go('routes', q.r.id); }} />`)}
      </svg>`}
    </div>`;
  }
  return html`<${Panel} class="c12" title="Cost per seat-mile against stage length" sub=${list.length ? `Last month · ${plural('route', list.length)} flown by one aircraft type${pts.mixed ? ` · ${pts.mixed} shared by two types left out` : ''}${pts.regional ? ` · ${pts.regional} with regional partners left out` : ''}` : 'Last month'}
    tip=${gloss('casm', 'Here, per route: (direct costs + the ownership cost of the aircraft time it uses) ÷ (seats flown × miles). Station, hub and head-office costs are not in it, so the dots sit below your network CASM.', { note: 'Short routes cost more per seat-mile for every type: a dot well above its neighbours of the same length is the one to look at.' })}>
    <div ref=${ref}>${head}${body}</div>
    ${list.length > 0 && html`<div class="muted xs mt-2">Each dot is one route last month: (fuel, crews, maintenance, airport fees, onboard service, distribution + aircraft ownership) ÷ seat-miles flown. Colour is the aircraft type flying it. Routes get cheaper per seat-mile as they get longer; compare a dot with others of similar length.</div>`}
  <//>`;
}

function ProfileTab({ store }) {
  const me = store.me, fleet = me.fleet || [];
  const TK = useMemo(() => typeKeys(fleet), [fleet]);
  if (!fleet.length) return html`<${Panel}><${EmptyState} glyph="✈" title="No aircraft to profile" text="Once you have aircraft, this tab shows how old they are, when their heavy checks fall due and what your routes cost per seat-mile." action=${html`<${Btn} kind="primary" onClick=${() => go('fleet', 'market')}>Aircraft market<//>`} /><//>`;
  return html`<div class="grid">
    <${AgeProfile} fleet=${fleet} TK=${TK} />
    <${Outlook} store=${store} fleet=${fleet} />
    <${StageCost} store=${store} fleet=${fleet} TK=${TK} />
  </div>`;
}

// =====================================================================================================
// the screen
// =====================================================================================================
const SHOP_KIT = { OfferDialog, OrderDialog, ListDialog, Classic: ClassicMarket, costOf, dealerPct, earlyPenalty, depositMonths };
export default function Fleet({ store, args }) {
  const st = store.game, me = store.me;
  const cssOk = useCss();
  if (!me || !st) return null;
  if (!cssOk) return html`<div class="empty"><${Spinner} /></div>`;
  const tab = TABS.includes(args[0]) ? args[0] : 'aircraft';
  const planeId = tab === 'aircraft' ? (args[0] === 'aircraft' ? args[1] : args[0]) || null : null;
  const used = (st.market?.used || []).filter((L) => !L.mine).length, myOffers = (st.market?.used || []).filter((L) => L.myOffer).length;
  return html`<div class="nsf-screen nsf-fleetscreen">
    <${Tabs} class="mb-3" value=${tab} onChange=${(id) => go('fleet', id === 'aircraft' ? null : id)} tabs=${[
      { id: 'aircraft', label: 'Aircraft', badge: (me.fleet || []).length, badgeKind: 'info', tip: 'Every aircraft you operate: spares, sales, lease returns, hush kits and bulk replacement' },
      { id: 'profile', label: 'Profile', tip: 'Charts: the fleet’s age structure, the heavy checks and average age of the years ahead, and what your routes cost per seat-mile by stage length' },
      { id: 'cabins', label: 'Cabins', tip: gloss('cabin') },
      { id: 'market', label: 'Market', badge: myOffers || used, badgeKind: myOffers ? 'accent' : 'info', tip: myOffers ? `Used and new aircraft · ${plural('offer', myOffers)} of yours pending` : `Used and new aircraft · ${used} used aircraft listed` },
      { id: 'orders', label: 'Orders', badge: (me.orders || []).length, badgeKind: 'info', tip: 'New aircraft on order: delivery dates, deposits and what falls due' },
      { id: 'all', label: 'All airlines', tip: 'Every aircraft the airlines in this game fly: who flies which type, how old the fleets are, how hard they are worked and what is on order' },
    ]} />
    ${tab === 'aircraft' && html`<${AircraftTab} store=${store} planeId=${planeId} />`}
    ${tab === 'profile' && html`<${ProfileTab} store=${store} />`}
    ${tab === 'cabins' && html`<${CabinsTab} store=${store} model=${args[1]} planeId=${args[2]} />`}
    ${tab === 'market' && html`<${ShopTab} store=${store} args=${args.slice(1)} kit=${SHOP_KIT} />`}
    ${tab === 'orders' && html`<${OrdersTab} store=${store} />`}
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
  const [by, setBy] = useState('types');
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
    { key: 'share', label: 'Share', align: 'right', sort: (r) => r.n, tip: 'Share of every aircraft in the game', render: (r) => pct(total ? r.n / total : 0) },
    { key: 'ops', label: 'Operators', sort: (r) => r.ops, tip: 'The airlines flying it, with how many each (hover a chip for their figures)', render: (r) => fins(r.by) },
    { key: 'seats', label: 'Seats', align: 'right', tip: 'Average seats as the airlines have them fitted', render: (r) => num(r.seats) },
    { key: 'age', label: 'Avg age', align: 'right', tip: 'Average age of the aircraft of this type in service, and the oldest one', render: (r) => html`${yrs(r.age)}<div class="muted xs">oldest ${yrs(r.oldest)}</div>` },
    { key: 'blockDay', label: 'Hours a day', align: 'right', tip: 'Average block hours a day for the aircraft of this type that fly a timetable', render: (r) => (r.blockDay == null ? '—' : num(r.blockDay, 1)) },
    { key: 'leased', label: 'Leased', align: 'right', tip: 'How many of them the airlines lease rather than own, and the share', render: (r) => (r.leased ? `${num(r.leased)} (${pct(r.leased / r.n)})` : '—') },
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
    { key: 'seats', label: 'Seats', align: 'right', tip: 'Seats across the whole fleet', render: (r) => num(r.seats) },
    { key: 'types', label: 'Types', align: 'right', tip: 'Aircraft types, and the families they belong to (each family has its own spares, training and overhead)', render: (r) => `${num(r.types)} · ${plural('family', r.fams, 'families')}` },
    { key: 'mix', label: 'Mix', sort: false, tip: 'The airline’s four biggest types (hover one for its figures)', render: (r) => html`<span class="row tight nowrap">${[...r.a.fleetDetail].sort((p, q) => q.n - p.n).slice(0, 4).map((x) => html`<span key=${x.model} class="nsf-allmix" data-tip=${tip(aircraft(x.model)?.name || x.model, ['Aircraft', num(x.n)], ['Average age', yrs(x.age)], ['Seats', num(x.seats)], x.blockDay != null && ['Hours a day', num(x.blockDay, 1)], x.onOrder && ['On order', num(x.onOrder)])}>${num(x.n)}× ${shortModel(x.model)}</span>`)}</span>` },
    { key: 'wide', label: 'Widebodies', align: 'right', tip: 'Twin-aisle aircraft: the long-haul and the densest domestic flying', render: (r) => (r.wide ? num(r.wide) : '—') },
    { key: 'age', label: 'Avg age', align: 'right', tip: 'Average age of the fleet: older aircraft burn more fuel and need more maintenance', render: (r) => yrs(r.age) },
    { key: 'blockDay', label: 'Hours a day', align: 'right', tip: 'Average block hours a day across the aircraft that fly a timetable (utilization)', render: (r) => (r.blockDay == null ? '—' : num(r.blockDay, 1)) },
    { key: 'leased', label: 'Leased', align: 'right', tip: 'Aircraft leased rather than owned, and the share of the fleet', render: (r) => (r.leased ? `${num(r.leased)} (${pct(r.leased / Math.max(1, r.n))})` : '—') },
    { key: 'onOrder', label: 'On order', align: 'right', tip: 'New aircraft ordered and not yet delivered', render: (r) => (r.onOrder ? html`<b>${num(r.onOrder)}</b>` : '—') },
  ];
  const bands = SIZE_BANDS.map((b, i) => ({ key: b.key, name: b.name, color: seriesColor(i) }));
  const barData = fleetRows.map((r) => ({ label: r.a.code, values: Object.fromEntries(SIZE_BANDS.map((b) => [b.key, r.a.fleetDetail.reduce((s, x) => s + (aircraft(x.model) && b.test(aircraft(x.model)) ? x.n : 0), 0)])) }));
  const makers = new Map(); for (const t of types) makers.set(t.m.maker, (makers.get(t.m.maker) || 0) + t.n);

  return html`<div class="col">
    <div class="tiles">
      <${KpiTile} label="Aircraft in the game" value=${num(total)} sub=${`${num(flying)} flying a timetable · ${plural('airline', airlines.length)}`} tip=${tip('Aircraft in the game', 'Every aircraft owned or leased by the airlines in this game.', ['Flying a timetable', num(flying)], ['Idle or spare', num(total - flying)])} />
      <${KpiTile} label="Your share" value=${pct(total ? myN / total : 0)} sub=${`${num(myN)} of ${num(total)}`} tip=${tip('Your share', 'Your aircraft as a share of every aircraft the airlines in this game fly. A size comparison, not a market share: see Industry for traffic.')} />
      <${KpiTile} label="Average age" tip=${tip('Average age', 'Of every aircraft in the game, and of yours. Older aircraft burn more fuel, cost more to maintain and look dated to passengers.')} value=${yrs(avgAge)} sub=${`yours ${yrs(me.fleet?.length ? me.fleet.reduce((s, p) => s + (p.age || 0), 0) / me.fleet.length : null)}`} />
      <${KpiTile} label="Types in service" tip=${tip('Types in service', 'Aircraft types flown by at least one airline, and the makers’ shares of all the aircraft.')} value=${num(types.filter((t) => t.n > 0).length)} sub=${[...makers.entries()].sort((p, q) => q[1] - p[1]).slice(0, 3).map(([k, v]) => `${k} ${pct(v / Math.max(1, total))}`).join(' · ')} />
      <${KpiTile} label="On order" value=${num(onOrder)} sub=${`leased ${pct(total ? leased / total : 0)} of the fleet`} tip=${tip('On order', 'New aircraft the airlines have ordered and not yet received. Order books are public.')} />
    </div>
    <div class="grid">
      <div class="c7"><${Panel} title="Fleets by airline" sub="aircraft by size"><${StackedBars} data=${barData} keys=${bands} height=${220} /><//></div>
      <div class="c5"><${Panel} title="Most flown types" sub="aircraft in service, all airlines"><${BarChart} horizontal=${true} data=${types.slice(0, 8).map((t) => ({ label: shortModel(t.id), value: t.n, color: t.mine ? 'var(--accent-2)' : undefined }))} height=${220} onPick=${(d) => { const t = types.find((x) => shortModel(x.id) === d.label); if (t) pick(t.id); }} /><div class="muted xs mt-1">Highlighted: types you fly.</div><//></div>
    </div>
    <${Panel} flush=${true} title=${by === 'types' ? 'By aircraft type' : 'By airline'} sub=${by === 'types' ? 'click a type for who flies it' : null}
      actions=${html`<${PillTabs} small=${true} value=${by} onChange=${setBy} tabs=${[{ id: 'types', label: 'By type' }, { id: 'airlines', label: 'By airline' }]} />`}>
      ${by === 'types' ? html`<${DataTable} rows=${types} columns=${typeCols} defaultSort=${{ key: 'n', dir: 'desc' }} onRowClick=${(r) => pick(r.id)} activeKey=${sel} />`
        : html`<${DataTable} rows=${fleetRows} columns=${airCols} defaultSort=${{ key: 'n', dir: 'desc' }} />`}
    <//>
    ${cur && by === 'types' && html`<${Panel} title=${cur.m.name} sub=${`${cur.m.maker} · ${cur.m.cat === 'WB' ? 'widebody' : 'narrowbody'} · ${prod(cur.m)}`} actions=${html`<${Btn} small=${true} kind="ghost" tip=${tip(`Get a ${shortModel(cur.id)}`, 'This type in the market: new, used and lease, side by side.')} onClick=${() => go('fleet', 'market', 'type', cur.id)}>In the market<//><${Btn} small=${true} kind="ghost" tip=${tip(`${shortModel(cur.id)} cabins`, 'Seat layouts for this type: what fits, and what the other airlines fly.')} onClick=${() => go('fleet', 'cabins', cur.id)}>Cabins<//><${Btn} small=${true} kind="ghost" onClick=${() => pick(cur.id)}>Close<//>`}>
      <div class="row nowrap" style="align-items:flex-start;gap:16px;flex-wrap:wrap">
        <${PlaneIcon} model=${cur.id} width=${120} />
        <dl class="dl" style="min-width:220px">
          <dt>Typical seats</dt><dd>${num(cur.m.seats)}</dd><dt>Range</dt><dd>${num(cur.m.range)} nm</dd><dt>Cruise</dt><dd>${num(cur.m.speed)} kt</dd>
          <dt>Fuel</dt><dd>${num(cur.m.fuel)} kg an hour</dd><dt>Cockpit</dt><dd>${cur.m.crew} crew</dd>
        </dl>
        <div class="grow" style="min-width:0">
          <${DataTable} rows=${cur.by.map((x) => ({ ...x, id: x.airline.id }))} defaultSort=${{ key: 'n', dir: 'desc' }} columns=${[
            { key: 'name', label: 'Airline', sort: (r) => r.airline.name, render: (r) => html`<${AirlineTag} airline=${r.airline} link=${true} />` },
            { key: 'n', label: 'Aircraft', align: 'right', tip: 'Of this type in the airline’s fleet, and how many fly no timetable', render: (r) => html`<b>${num(r.n)}</b>${r.idle ? html`<span class="muted xs"> · ${num(r.idle)} idle</span>` : ''}` },
            { key: 'seats', label: 'Seats each', align: 'right', tip: 'Average seats as this airline has them fitted', render: (r) => num(r.seats) },
            { key: 'age', label: 'Age', align: 'right', tip: 'Average age, and the youngest to the oldest', render: (r) => html`${yrs(r.age)}<div class="muted xs">${yrs(r.youngest)}–${yrs(r.oldest)}</div>` },
            { key: 'blockDay', label: 'Hours a day', align: 'right', tip: 'Average block hours a day of the ones that fly a timetable', render: (r) => (r.blockDay == null ? '—' : num(r.blockDay, 1)) },
            { key: 'leased', label: 'Leased', align: 'right', tip: 'Leased rather than owned', render: (r) => (r.leased ? num(r.leased) : '—') },
            { key: 'onOrder', label: 'On order', align: 'right', tip: 'Ordered new and not yet delivered, with the first delivery', render: (r) => (r.onOrder ? html`<b>${num(r.onOrder)}</b><div class="muted xs">first ${dateShort(r.nextDelivery)}</div>` : '—') },
          ]} />
        </div>
      </div>
    <//>`}
  </div>`;
}
