// Fleet › Market: the aircraft shop. One card per aircraft type with every way to get one (order new, buy used, lease),
// a page per type, a place to sell or hand back your own aircraft, and one list of everything you have in play.
// Deep links: go('fleet', 'market') · go('fleet', 'market', 'type', model) · go('fleet', 'market', 'sell') · go('fleet', 'market', 'deals')
// The dialogs and the cost model live in fleet.js and are handed in as `kit`, so the two files do not import each other.
import { html, useState, useEffect, useMemo, useRef } from '/vendor/preact.mjs';
import { api, go, href, money, pct, num, cents, dateShort, deadlineLabel, aircraft, plural, sum, clamp, apCode } from '../lib.js';
import { cx, Panel, Btn, PillTabs, Badge, DataTable, NumberField, Select, Toggle, TextField, EmptyState, confirmDialog, tip } from '../ui.js';
import { gloss, Term } from '../glossary.js';
import { PlaneIcon, MyPlane, planeTip } from '../gfx.js';
import { NM_PER_MI, shortModel, useLoad } from './_nsf.js';

const famOf = (model) => aircraft(model)?.family || model;
/** statute miles between airports a type can fly with a full cabin and reserves */
const reachMi = (m) => Math.round(m.range / NM_PER_MI / 1.06 / 10) * 10;
const canFly = (m, mi) => mi * NM_PER_MI * 1.06 <= m.range;
/**
 * Seats a type is costed at: your own layout when you fly it, else one common density for every type (a share of the most seats the
 * floor takes), so a long-range variant is not marked down for the roomier cabin its brochure assumes.
 */
const typicalSeats = (m) => Math.round((m.seatsMax || m.seats) * (m.cat === 'WB' ? 0.75 : 0.83));
const minOf = (list, f) => (list.length ? Math.min(...list.map(f)) : null);
const SEAT_BANDS = [
  { value: 'any', label: 'Any size', test: () => true },
  { value: 's', label: 'Under 100 seats', test: (m, n) => n < 100 },
  { value: 'm', label: '100–149 seats', test: (m, n) => n >= 100 && n < 150 },
  { value: 'l', label: '150–249 seats', test: (m, n) => n >= 150 && n < 250 },
  { value: 'x', label: '250 seats or more', test: (m, n) => n >= 250 },
];
const resale = (des) => (des == null ? null : des >= 0.9 ? 'holds its value well' : des >= 0.7 ? 'holds its value fairly' : 'loses value fast');

/** everything the shop shows, per aircraft type on offer, for flights of `stage` statute miles */
function useShop(store, kit, stage) {
  const st = store.game, me = store.me, g = st.game, mk = st.market || {};
  return useMemo(() => {
    const cpi = st.world?.cpi || 1, fuel = st.world?.fuel || 0, rate = mk.leaseRate ?? 0.012, util = clamp(Math.round(me.util || 0), 9, 16); // a full working day at least: a half-built timetable must not make cheap old aircraft look best
    const fleet = me.fleet || [], routes = me.routes || [], P = store.staticData?.params || {}, K = { maintPerHr: P.maintPerHr, cockpitBase: P.cockpitBase, cockpitPerSeat: P.cockpitPerSeat, cockpit3: P.cockpit3 };
    const mySeats = new Map(); for (const p of fleet) { const e = mySeats.get(p.model) || mySeats.set(p.model, [0, 0]).get(p.model); e[0] += p.seats || 0; e[1]++; }
    const seatsOf = (m) => { const e = mySeats.get(m.id); return e && e[0] > 0 ? Math.round(e[0] / e[1]) : typicalSeats(m); };
    const sized = (m) => ({ ...m, seats: seatsOf(m), seats0: m.seats });
    const have = (me.cash || 0) + Math.max(0, (me.revolver?.limit || 0) - (me.revolver?.drawn || 0)), apr = (st.world?.baseRate ?? 0.08) + (me.credit?.spread ?? 0.03);
    const depPct = P.depositPct ?? 0.15, depM = kit.depositMonths(P), usedLoan = P.usedLoanPct ?? 0.75, newTerm = P.loanTermMonths ?? 144;
    const myCount = new Map(), myFam = new Set();
    for (const p of fleet) { myCount.set(p.model, (myCount.get(p.model) || 0) + 1); myFam.add(famOf(p.model)); }
    // what the seats you fly today cost at this distance: the yardstick every type is held against
    let bt = 0, bn = 0;
    for (const p of fleet) { const m0 = aircraft(p.model); if (!m0) continue; const m = { ...m0, seats: p.seats || seatsOf(m0), seats0: m0.seats }; const c = kit.costOf(m, stage, util, fuel, rate, p.value, cpi, Number(p.age) || 0, K); if (!c.inRange) continue; bt += c.run * m.seats; bn += m.seats; }
    const baseline = bn ? bt / bn : null;
    const types = new Map();
    const get = (id) => { const m = aircraft(id); if (!m) return null; return types.get(id) || types.set(id, { id, m, cat: null, used: [] }).get(id); };
    for (const c of mk.catalogue || []) { const x = get(c.id); if (x) x.cat = c; }
    for (const L of mk.used || []) if (!L.mine) get(L.model)?.used.push(L);
    const rows = [...types.values()].map((x) => {
      const m = x.m, usedMin = minOf(x.used, (L) => L.ask), newP = x.cat?.price ?? null;
      const from = usedMin == null ? newP : newP == null ? usedMin : Math.min(usedMin, newP);
      // costed as the one you would most cheaply get: the cheapest used one at its age, else a new one
      const cheapest = x.used.slice().sort((a, b) => a.ask - b.ask)[0], fromUsed = cheapest && from === cheapest.ask;
      const seats = seatsOf(m), cost = kit.costOf(sized(m), stage, util, fuel, rate, from || 0, cpi, fromUsed ? cheapest.age : 0, K);
      const leaseUsed = x.used.filter((L) => L.leasable), leaseNew = !!x.cat && !x.cat.launch && g.year >= 1988;
      const rents = [...leaseUsed.map((L) => L.value * rate), ...(leaseNew ? [newP * rate] : [])];
      const fits = routes.filter((r) => canFly(m, r.d || 0)).length;
      // the least cash any way of getting one takes up front, the lowest monthly bill of the financed ways, and how soon one can be had
      const ups = [], bills = [];
      if (x.cat) { ups.push(newP * depPct); bills.push(payOf(newP * 0.8, apr, newTerm)); if (leaseNew) { ups.push(0); bills.push(newP * rate * 0.92 * 1.08); } }
      for (const L of x.used) { const loan = usedLoan * Math.min(L.ask, L.value); ups.push(L.ask - loan); bills.push(payOf(loan, apr, 96)); if (L.leasable) { ups.push(L.value * rate * depM); bills.push(L.value * rate); } }
      const upfront = ups.length ? Math.min(...ups) : null, bill = bills.length ? Math.min(...bills) : null;
      const arrive = x.used.length ? 1 : x.cat ? (leaseNew ? Math.min(8, x.cat.lead) : x.cat.lead) : 999;
      return { ...x, seats, upfront, bill, arrive, canPay: upfront != null && upfront <= have, usedMin, newP, from, cost, costAge: fromUsed ? cheapest.age : 0, vs: baseline && cost.inRange ? cost.run / baseline - 1 : null, leaseUsed, leaseNew, rentFrom: rents.length ? Math.min(...rents) : null,
        mine: myCount.get(x.id) || 0, rel: myCount.get(x.id) ? 'mine' : myFam.has(famOf(x.id)) ? 'sister' : 'new', fits, nRoutes: routes.length };
    });
    return { rows, baseline, util, rate };
  }, [mk.catalogue, mk.used, me.fleet, me.routes, stage, g.year, mk.leaseRate, st.world?.fuel, me.cash, me.revolver?.drawn]);
}

/** the type's standing with you: in the fleet, a sister of something you fly, or a new family */
function RelBadge({ x, P }) {
  if (x.rel === 'mine') return html`<${Badge} kind="ok" tip=${tip('You fly this type', `${plural('aircraft', x.mine, 'aircraft')} in your fleet. More of the same add no training or spares overhead, and cover each other as spares.`)}>you fly ${num(x.mine)}<//>`;
  if (x.rel === 'sister') return html`<${Badge} kind="info" tip=${tip('Sister of a type you fly', 'Same aircraft family as something in your fleet: it shares training and spares, adds no family overhead, and its idle aircraft cover its sisters.')}>sister type<//>`;
  return html`<${Badge} tip=${tip('A new family for you', 'You fly nothing from this aircraft family. Each extra family needs its own training and spares.', P.familyFixed ? ['Overhead it adds', `${money(P.familyFixed)} a month`] : null)}>new family<//>`;
}
const noiseBadge = (m) => (m.stage === 2 ? html`<${Badge} kind="warn" tip=${gloss('stage3', { note: m.hushkit ? 'This type can be fitted with a hush kit.' : 'No hush kit exists for this type: it must leave the fleet by the deadline.' })}>noisy: Stage 2<//>` : null);
const crewBadge = (m) => (m.crew === 3 ? html`<${Badge} kind="warn" tip=${tip('Three in the cockpit', 'Two pilots and a flight engineer: about 38% more cockpit cost for every hour flown than a two-pilot aircraft.')}>3-person cockpit<//>` : null);
const costLine = (x, stage) => (!x.cost.inRange ? html`<span class="warn-text">Cannot fly ${num(stage)} miles</span>`
  : html`<span data-tip=${tip('What a seat costs to fly a mile', `On a ${num(stage)}-mile flight, flown a full day (9 hours or your own average, whichever is more). Running cost is what it takes to fly it; the aircraft itself comes on top.`, ['Fuel', cents(x.cost.fuel, 1)], ['Cockpit crew', cents(x.cost.crew, 1)], ['Maintenance' + (x.costAge ? `, at ${num(x.costAge, 0)} years old` : ', new'), cents(x.cost.maint, 1)], ['To run', cents(x.cost.run, 1)], ['The aircraft, at its cheapest price today', cents(x.cost.own, 1)], ['All in', cents(x.cost.total, 1)], { note: 'Lower is better, if you can fill the seats: a big aircraft half empty costs more per passenger than a small one full.' })}><b class="num">${cents(x.cost.run, 1)}</b> a seat-mile to run <span class="muted">(${cents(x.cost.total, 1)} with the aircraft)</span>${x.vs != null && Math.abs(x.vs) >= 0.03 ? html` · <span class=${x.vs < 0 ? 'pos' : 'warn-text'}>costs ${pct(Math.abs(x.vs))} ${x.vs < 0 ? 'less' : 'more'} per seat to run than your fleet</span>` : x.vs != null ? html` · <span class="muted">about the same to run as your fleet</span>` : ''}</span>`);

/** the ticked types side by side: one row per question a buyer asks */
function Compare({ rows, cmp, setCmp, stage, g }) {
  const xs = cmp.map((id) => rows.find((r) => r.id === id)).filter(Boolean);
  if (!xs.length) return null;
  const best = (f, low = true) => { const vs = xs.map(f).filter((v) => v != null && Number.isFinite(v)); return vs.length > 1 ? (low ? Math.min(...vs) : Math.max(...vs)) : null; };
  const cell = (f, fmt, low = true) => { const b = best(f, low); return (x) => { const v = f(x); return v == null || !Number.isFinite(v) ? html`<span class="muted">—</span>` : html`<span class=${b != null && v === b ? 'pos strong' : ''}>${fmt(v)}</span>`; }; };
  const lines = [
    { id: 'seats', label: 'Seats', get: cell((x) => x.seats, (v) => num(v), false) },
    { id: 'range', label: 'Flies up to', get: cell((x) => reachMi(x.m), (v) => `${num(v)} mi`, false) },
    { id: 'run', label: `To run, per seat-mile (${num(stage)} mi)`, get: cell((x) => (x.cost.inRange ? x.cost.run : null), (v) => cents(v, 1)) },
    { id: 'all', label: 'With the aircraft', get: cell((x) => (x.cost.inRange ? x.cost.total : null), (v) => cents(v, 1)) },
    { id: 'new', label: 'New', get: (x) => (x.cat ? `${money(x.newP)} · ${dateShort(g.t + x.cat.lead)}` : html`<span class="muted">${x.m.to < g.year ? 'out of production' : 'not offered'}</span>`) },
    { id: 'used', label: 'Used', get: (x) => (x.used.length ? `${num(x.used.length)} from ${money(x.usedMin)}` : html`<span class="muted">none listed</span>`) },
    { id: 'up', label: 'Least cash up front', get: cell((x) => x.upfront, (v) => money(v)) },
    { id: 'bill', label: 'Lowest monthly bill', get: cell((x) => x.bill, (v) => money(v)) },
    { id: 'soon', label: 'Soonest', get: (x) => (x.arrive <= 1 ? 'when offers are decided' : x.arrive >= 999 ? '—' : `about ${plural('month', x.arrive)}`) },
    { id: 'noise', label: 'Noise rules', get: (x) => (x.m.stage === 2 ? html`<span class="warn-text">${x.m.hushkit ? 'needs a hush kit' : 'banned at the deadline'}</span>` : 'fine') },
    { id: 'crew', label: 'Cockpit', get: (x) => (x.m.crew === 3 ? html`<span class="warn-text">3 crew</span>` : '2 pilots') },
    { id: 'rel', label: 'For you', get: (x) => (x.rel === 'mine' ? `you fly ${num(x.mine)}` : x.rel === 'sister' ? 'sister of one you fly' : html`<span class="warn-text">a new family</span>`) },
    { id: 'act', label: '', get: (x) => html`<span class="row tight nowrap"><a class="linkcode small" href=${href('fleet', 'market', 'type', x.id)}>Open</a><button type="button" class="linkbtn small" onClick=${() => setCmp(cmp.filter((id) => id !== x.id))}>Remove</button></span>` },
  ];
  return html`<${Panel} class="mb-3" flush=${true} title="Side by side" sub=${xs.length < 2 ? 'Tick another type to compare' : 'Green: the best of those ticked'} actions=${html`<${Btn} small=${true} kind="ghost" onClick=${() => setCmp([])}>Clear<//>`}>
    <${DataTable} rows=${lines} sortable=${false} columns=${[{ key: 'label', label: '', render: (r) => html`<span class="muted">${r.label}</span>` }, ...xs.map((x) => ({ key: x.id, label: shortModel(x.id), render: (r) => r.get(x) }))]} />
  <//>`;
}

// =====================================================================================================
// Buy: one card per type
// =====================================================================================================
function ShopHome({ store, kit, f, setF, stage, route, cmp, setCmp, replace }) {
  const st = store.game, me = store.me, g = st.game, P = store.staticData?.params || {};
  const { rows } = useShop(store, kit, stage);
  const routes = useMemo(() => (me.routes || []).slice().sort((a, b) => `${apCode(a.a)}${apCode(a.b)}`.localeCompare(`${apCode(b.a)}${apCode(b.b)}`)), [me.routes]);
  const band = SEAT_BANDS.find((b) => b.value === f.seats) || SEAT_BANDS[0];
  const q = f.q.trim().toLowerCase();
  const rp = useMemo(() => {
    const m = replace && aircraft(replace); if (!m) return null;
    const planes = (me.fleet || []).filter((p) => p.model === replace); if (!planes.length) return null;
    const dOf = new Map((me.routes || []).map((r) => [[r.a, r.b].sort().join('-'), r.d || 0]));
    let far = 0; for (const p of planes) for (const l of p.legs || []) far = Math.max(far, dOf.get([l.from, l.to].sort().join('-')) || 0);
    const seats = Math.round(sum(planes, (p) => p.seats || m.seats) / planes.length);
    return { m, n: planes.length, far, seats, lo: Math.round(seats * 0.8), hi: Math.round(seats * 1.5) };
  }, [replace, me.fleet, me.routes]);
  const shown = rows.filter((x) => (!rp || (x.id !== replace && x.seats >= rp.lo && x.seats <= rp.hi && canFly(x.m, rp.far))) && band.test(x.m, x.seats) && (!route || x.cost.inRange) && (!f.known || x.rel !== 'new') && (!f.avail || x.used.length > 0 || (x.cat && !x.cat.launch)) && (!f.pay || x.canPay) && (!f.quiet || x.m.stage !== 2) && (!f.two || x.m.crew !== 3)
    && (f.how === 'any' || (f.how === 'now' ? x.used.length > 0 : f.how === 'new' ? !!x.cat : x.rentFrom != null))
    && (!q || `${x.m.name} ${x.m.maker} ${x.id}`.toLowerCase().includes(q)));
  const sorters = { cost: (a, b) => (a.cost.inRange ? a.cost.run : 9) - (b.cost.inRange ? b.cost.run : 9), all: (a, b) => (a.cost.inRange ? a.cost.total : 9) - (b.cost.inRange ? b.cost.total : 9), seats: (a, b) => a.seats - b.seats, price: (a, b) => (a.from ?? 9e12) - (b.from ?? 9e12), range: (a, b) => b.m.range - a.m.range,
    soon: (a, b) => a.arrive - b.arrive || a.seats - b.seats, bill: (a, b) => (a.bill ?? 9e12) - (b.bill ?? 9e12) };
  shown.sort(sorters[f.sort] || sorters.seats);
  const filtered = f.seats !== 'any' || f.how !== 'any' || f.known || (f.avail && shown.length < rows.length) || f.pay || f.quiet || f.two || q || route;
  return html`<div>
    <${Panel} class="mb-3" bodyClass="shop-filter">
      <${Select} small=${true} label="For which route" value=${f.route || ''} onChange=${(v) => setF({ ...f, route: v || null })}
        tip=${tip('For which route', 'Pick one of your routes: types that cannot fly it disappear, and every cost is worked out for a flight of that length.', { note: 'Range only: a short runway or a noise rule at one end can still rule a type out.' })}
        options=${[{ value: '', label: `Any route (costs at ${num(stage)} mi)` }, ...routes.map((r) => ({ value: r.id, label: `${apCode(r.a)}–${apCode(r.b)} · ${num(r.d)} mi` }))]} />
      <${Select} small=${true} label="Size" value=${f.seats} onChange=${(v) => setF({ ...f, seats: v })} options=${SEAT_BANDS.map((b) => ({ value: b.value, label: b.label }))} />
      <${Select} small=${true} label="How to get it" value=${f.how} onChange=${(v) => setF({ ...f, how: v })}
        options=${[{ value: 'any', label: 'Any way' }, { value: 'now', label: 'Used, listed now' }, { value: 'new', label: 'New from the factory' }, { value: 'lease', label: 'Can be leased' }]} />
      <${Select} small=${true} label="Sort by" value=${f.sort} onChange=${(v) => setF({ ...f, sort: v })}
        options=${[{ value: 'seats', label: 'Seats, fewest first' }, { value: 'cost', label: 'Cheapest per seat to run' }, { value: 'all', label: 'Cheapest per seat, aircraft included' }, { value: 'price', label: 'Cheapest to get' }, { value: 'bill', label: 'Lowest monthly bill' }, { value: 'soon', label: 'Soonest to arrive' }, { value: 'range', label: 'Range, longest first' }]} />
      <${TextField} small=${true} label="Find" value=${f.q} onInput=${(v) => setF({ ...f, q: v })} placeholder="type or maker" />
      <${Toggle} label="Only types I know" checked=${f.known} onChange=${(v) => setF({ ...f, known: v })} tip=${tip('Only types I know', 'Types you already fly and their sisters: no new family to train and stock spares for.')} />
      <div class="shop-more">
        <${Toggle} label="Available now" checked=${f.avail} onChange=${(v) => setF({ ...f, avail: v })} tip=${tip('Available now', 'Hides types that are not flying yet: launch orders whose first deliveries are years away, with none on the used market.', { note: 'Switch it off to see what is coming and place a launch order at a discount.' })} />
        <${Toggle} label="What I can afford" checked=${f.pay} onChange=${(v) => setF({ ...f, pay: v })} tip=${tip('What I can afford', 'Hides types where every way of getting one takes more up front than your cash and unused credit line.', { note: 'Up-front cash only: open a type to see the monthly bill each way adds.' })} />
        <${Toggle} label="Quiet only" checked=${f.quiet} onChange=${(v) => setF({ ...f, quiet: v })} tip=${gloss('stage3', { note: 'Hides the noisy Stage 2 types, which need a hush kit or must go by the noise deadline.' })} />
        <${Toggle} label="Two-pilot cockpit" checked=${f.two} onChange=${(v) => setF({ ...f, two: v })} tip=${tip('Two-pilot cockpit', 'Hides types that carry a flight engineer as well: they cost about 38% more in cockpit crew for every hour flown.')} />
      </div>
    <//>
    ${rp && html`<div class="banner info mb-3"><span class="ico">i</span><div class="grow"><b>Replacing your ${plural(shortModel(replace), rp.n, shortModel(replace) + 's')}.</b> Showing types with ${num(rp.lo)}–${num(rp.hi)} seats${rp.far ? ` that can fly their longest flight, ${num(rp.far)} miles` : ''}.
      <div class="small">Get the new aircraft first. When they have arrived, use <a class="linkcode" href=${href('fleet')}>Replace aircraft on timetables</a> on My fleet to hand over the flights, then sell or return the old ones.</div></div>
      <a class="linkcode small" href=${href('fleet', 'market')}>Show everything</a></div>`}
    <div class="shop-reg muted small mb-2">Looking for 19 to 76 seats? Those are flown for you by your regional partner: add them to a route on the <a class="linkcode" href=${href('routes')}>Routes</a> screen. They show under Regional partner flying on <a class="linkcode" href=${href('fleet')}>My fleet</a>.</div>
    ${cmp.length > 0 && html`<${Compare} rows=${rows} cmp=${cmp} setCmp=${setCmp} stage=${stage} g=${g} />`}
    <div class="row mb-2"><span class="muted small">${plural('type', shown.length)} on offer in ${g.year}${filtered ? html` · <button type="button" class="linkbtn" onClick=${() => setF({ ...f, route: null, seats: 'any', how: 'any', known: false, avail: false, pay: false, quiet: false, two: false, q: '' })}>show all ${rows.length}</button>` : ''}</span></div>
    ${shown.length === 0 ? html`<${Panel}><${EmptyState} glyph="✈" title="Nothing matches" text=${route ? `No type on offer can fly ${apCode(route.a)}–${apCode(route.b)} with those choices.` : 'No type on offer matches those choices.'} /><//>`
    : html`<div class="shop-grid">${shown.map((x) => html`<div key=${x.id} class=${cx('shop-card', cmp.includes(x.id) && 'picked')}><a class="shop-link" href=${href('fleet', 'market', 'type', x.id)}>
        <div class="shop-top"><${PlaneIcon} model=${x.id} width=${78} /><div class="grow"><div class="strong">${x.m.name}</div>
          <div class="muted xs"><span data-tip=${x.mine ? 'Seats in your own layout for this type' : 'Seats in a typical two-class layout. Every type is costed at the same density, so they compare fairly; you choose your own cabin.'}>${num(x.seats)} seats</span> · flies ${num(reachMi(x.m))} mi · ${x.m.cat === 'WB' ? 'widebody' : 'narrowbody'}</div></div></div>
        <div class="shop-badges"><${RelBadge} x=${x} P=${P} />${noiseBadge(x.m)}${crewBadge(x.m)}${x.cat?.launch ? html`<${Badge} kind="accent" tip=${tip('Not flying yet', `First deliveries in ${x.m.from}. Launch customers pay less.`)}>arrives ${x.m.from}<//>` : null}</div>
        <div class="shop-cost small">${costLine(x, stage)}</div>
        ${f.sort === 'bill' && x.bill != null ? html`<div class="small muted">Lowest monthly bill: <b class="num">${money(x.bill)}</b> (rent or loan payment)</div>` : ''}${f.sort === 'soon' ? html`<div class="small muted">Soonest: <b>${x.arrive <= 1 ? 'when offers are decided' : x.arrive >= 999 ? 'not available' : `about ${plural('month', x.arrive)}`}</b></div>` : ''}${f.pay && x.upfront != null ? html`<div class="small muted">Least cash up front: <b class="num">${money(x.upfront)}</b></div>` : ''}
        <dl class="dl shop-ways">
          <dt>New</dt><dd>${x.cat ? html`${money(x.newP)} <span class="muted">· ${dateShort(g.t + x.cat.lead)}</span>` : html`<span class="muted">${x.m.to < g.year ? 'out of production' : 'not offered'}</span>`}</dd>
          <dt>Used</dt><dd>${x.used.length ? html`${num(x.used.length)} from ${money(x.usedMin)}` : html`<span class="muted">none listed</span>`}</dd>
          <dt>Lease</dt><dd>${x.rentFrom != null ? html`from ${money(x.rentFrom)} a month` : html`<span class="muted">not now</span>`}</dd>
        </dl>
      </a><label class="check small shop-cmp" data-tip=${cmp.includes(x.id) ? 'Take it out of the comparison' : cmp.length >= 4 ? 'Four at a time: untick one first' : 'Tick two or more types to see them side by side'}><input type="checkbox" checked=${cmp.includes(x.id)} disabled=${!cmp.includes(x.id) && cmp.length >= 4} onChange=${() => setCmp(cmp.includes(x.id) ? cmp.filter((id) => id !== x.id) : [...cmp, x.id])} /><span>Compare</span></label></div>`)}</div>`}
  </div>`;
}

/** monthly payment on a loan of `principal` at a yearly `rate` over `months` */
const payOf = (principal, rate, months) => { const r = rate / 12; return r ? (principal * r) / (1 - Math.pow(1 + r, -months)) : principal / months; };
const CABIN_NAMES = [['F', 'First'], ['J', 'Business'], ['W', 'Premium'], ['Y', 'Economy']];
const cabinSeats = (cfg) => CABIN_NAMES.reduce((n, [k]) => n + (cfg?.[k] || 0), 0);
const cabinWords = (cfg) => (cfg ? CABIN_NAMES.filter(([k]) => cfg[k] > 0).map(([k, name]) => `${num(cfg[k])} ${name}`).join(', ') + (cfg.dense ? ', tight pitch' : '') : '');
const sameCabin = (a, b) => !!a && !!b && CABIN_NAMES.every(([k]) => (a[k] || 0) === (b[k] || 0)) && !!a.dense === !!b.dense;

/** every way to get the type, with the cash it takes up front, the monthly bill after, and whether you can cover it today */
function Afford({ store, kit, x, rate }) {
  const st = store.game, me = store.me, P = store.staticData?.params || {};
  const cash = me.cash || 0, credit = Math.max(0, (me.revolver?.limit || 0) - (me.revolver?.drawn || 0));
  const apr = (st.world?.baseRate ?? 0.08) + (me.credit?.spread ?? 0.03);
  const depPct = P.depositPct ?? 0.15, depM = kit.depositMonths(P), usedLoan = P.usedLoanPct ?? 0.75, newTerm = P.loanTermMonths ?? 144;
  const net = me.fin?.length ? me.fin[me.fin.length - 1].net : null;
  const rows = [];
  if (x.cat) {
    const p = x.newP, bal = p * (1 - depPct);
    rows.push({ id: 'nc', way: 'Order new, pay cash', now: p * depPct, later: `then ${money(bal)} when it arrives`, month: 0 });
    rows.push({ id: 'nl', way: 'Order new, with a loan', now: p * depPct, later: `then ${money(Math.max(0, bal - p * 0.8))} when it arrives`, month: payOf(p * 0.8, apr, newTerm), term: `${num(newTerm / 12)} years` });
    if (x.leaseNew) { const rent = p * rate * 0.92 * 1.08; rows.push({ id: 'nr', way: 'Lease a new one', now: 0, later: `then a ${money(rent * depM)} deposit when it arrives`, month: rent, term: '8 years' }); }
  }
  const u = x.used.slice().sort((a, b) => a.ask - b.ask)[0];
  if (u) {
    const loan = usedLoan * Math.min(u.ask, u.value);
    rows.push({ id: 'uc', way: 'Buy the cheapest used, cash', now: u.ask, later: 'when offers are decided', month: 0 });
    rows.push({ id: 'ul', way: 'Buy the cheapest used, with a loan', now: u.ask - loan, later: 'when offers are decided', month: payOf(loan, apr, 96), term: '8 years' });
  }
  const lu = x.leaseUsed.slice().sort((a, b) => a.value - b.value)[0];
  if (lu) rows.push({ id: 'ur', way: 'Lease the cheapest used', now: lu.value * rate * depM, later: 'a deposit, when offers are decided', month: lu.value * rate, term: '5 years' });
  const verdict = (r) => (r.now <= 0 ? ['ok', 'nothing up front'] : cash >= r.now ? ['ok', 'yes, from cash'] : cash + credit >= r.now ? ['warn', 'yes, with your credit line'] : ['bad', `no: ${money(r.now - cash - credit)} short`]);
  return html`<${Panel} class="c7" flush=${true} title="Can you afford one?" sub=${`You have ${money(cash)} in cash and ${money(credit)} of unused credit line${net != null ? ` · last month you made ${money(net)}` : ''}`}
    tip=${tip('Can you afford one?', 'What each way of getting one aircraft takes up front and adds to your monthly bills, against the cash and credit line you have today.', ['Loan interest for you today, about', `${pct(apr, 1)} a year`], { note: 'Monthly figures are estimates at today’s rates. Fuel, crew and maintenance come on top once it flies.' })}>
    <${DataTable} rows=${rows} sortable=${false} empty="There is no way to get one this month."
      columns=${[
        { key: 'way', label: 'How', render: (r) => html`<b>${r.way}</b>` },
        { key: 'now', label: 'Cash up front', align: 'right', render: (r) => html`${money(r.now)}<div class="muted xs">${r.later}</div>` },
        { key: 'month', label: 'Then each month', align: 'right', render: (r) => (r.month ? html`${money(r.month)}<div class="muted xs">for ${r.term}</div>` : html`<span class="muted">nothing</span>`) },
        { key: 'ok', label: 'Can you today?', render: (r) => { const [k, t] = verdict(r); return html`<${Badge} kind=${k}>${t}<//>`; } },
      ]} />
    <div class="nsf-note" style="border-bottom:0;border-top:1px solid var(--border)">An offer on a used aircraft that you cannot pay for on the decision date is dropped. If cash is short when a new aircraft arrives, a loan covers up to 80% of its price automatically.</div>
  <//>`;
}

/** the cabin a new arrival of this type gets, and (before you have any) a free choice of ready-made layouts */
function CabinPick({ store, model, mine, onText }) {
  const st = store.game, me = store.me, g = st.game, P = store.staticData?.params || {}, m = aircraft(model);
  const info = useLoad(() => api.gget('cabins', { model }), `${model}|${g.t}|${JSON.stringify(me.cfg?.[model] ?? null)}`);
  const d = info.data && info.data.model === model ? info.data : null;
  const text = d?.current ? `${cabinWords(d.current)} (${num(cabinSeats(d.current))} seats)` : null;
  useEffect(() => { onText?.(text); }, [text]);
  const refit = (m?.price || 0) * 1e6 * (st.world?.cpi || 1) * (P.reconfigPct || 0);
  return html`<${Panel} class="c5" title="Cabin it arrives with" sub="Your standard layout for this type" tip=${gloss('cabin')}>
    ${!d ? html`<div class="muted small">${info.error || 'Loading…'}</div>` : html`
      <div><b>${cabinWords(d.current)}</b> <span class="muted">· ${num(cabinSeats(d.current))} seats</span></div>
      ${mine > 0 ? html`<p class="muted xs mt-2">You already fly this type, so new ones arrive in the same layout as the rest. Changing it refits the ones you have, about ${money(refit)} each.</p>
          <div class="row mt-2"><${Btn} small=${true} onClick=${() => go('fleet', 'cabins', model)}>Open Cabins<//></div>`
        : html`<p class="muted xs mt-2 mb-2">Pick one now, free. Once you have one, changing seats is a refit: about ${money(refit)} an aircraft.</p>
          <div class="nsf-presets">${d.presets.map((p) => html`<button type="button" key=${p.id} class=${cx('card', sameCabin(p.cfg, d.current) && 'selected')} onClick=${() => store.act({ type: 'cfg', model, cfg: p.id })}>
            <span class="strong small">${p.label}</span><span class="muted xs">${cabinWords(p.cfg)}</span><span class="muted xs">${num(p.seats)} seats</span></button>`)}</div>
          <div class="muted xs mt-2">More first and business seats earn more per seat on long, business-heavy routes; all-economy carries the most people. Fine-tune seat by seat on the Cabins tab once you have one.</div>`}`}
  <//>`;
}

// =====================================================================================================
// One type: what it is, how it fits you, and the three ways to get it
// =====================================================================================================
function TypePage({ store, kit, model, stage, route }) {
  const st = store.game, me = store.me, g = st.game, mk = st.market || {}, P = store.staticData?.params || {};
  const { rows, rate } = useShop(store, kit, stage);
  const x = rows.find((r) => r.id === model), m = aircraft(model);
  const [offer, setOffer] = useState(null);   // { id, mode }
  const [order, setOrder] = useState(null);   // { item, fin }
  const [so, setSo] = useState(null);         // the standing-order form, when open
  const [cabin, setCabin] = useState(null);   // the cabin a new arrival gets, in words (from CabinPick)
  const listRef = useRef(null);
  const back = html`<a class="linkcode small" href=${href('fleet', 'market')}>← All aircraft</a>`;
  if (!m) return html`<div>${back}<${Panel} class="mt-2"><${EmptyState} title="Unknown aircraft type" /><//></div>`;
  if (!x) return html`<div>${back}<${Panel} class="mt-2"><${EmptyState} glyph="✈" title=${`${m.name} is not on offer`} text=${`Nobody builds or lists one in ${g.year}. A standing buy order (My deals) bids for you if one is listed later.`} /><//></div>`;
  const depPct = P.depositPct ?? 0.15, depMonths = kit.depositMonths(P), standing = (me.standing || []).filter((s) => s.model === model);
  const canStand = m.from <= g.year - 2 && (me.standing || []).length < 8;
  const decidedT = (L) => (L.firmT > g.t ? L.firmT : L.offers === 0 && g.phase !== 'lobby' ? g.t + Math.max(1, Math.floor((g.window || 0) / 4)) : g.t);
  const live = offer && x.used.find((L) => L.id === offer.id);
  const ageLo = minOf(x.used, (L) => L.age), ageHi = x.used.length ? Math.max(...x.used.map((L) => L.age)) : null;
  const newP0 = (m.price || 0) * 1e6 * (st.world?.cpi || 1);
  const allTold = (L) => { const hush = m.stage === 2 && m.hushkit && !L.hush ? newP0 * (P.hushkitPct || 0) : 0, check = L.checkT - g.t <= 12 ? newP0 * (P.heavyCheckPct ?? 0.045) : 0; return { hush, check, total: L.ask + hush + check }; };
  const cantFly = (me.routes || []).filter((r) => !canFly(m, r.d || 0));
  const addStanding = async () => { const r = await store.act({ type: 'standingAdd', model, maxAge: so.maxAge, maxPrice: Math.round(so.maxPrice * 1e6), qty: so.qty, mode: so.how === 'lease' ? 'lease' : 'buy', finance: so.how === 'loan' ? 'loan' : 'cash' }); if (r.ok) setSo(null); };
  const openStanding = () => setSo({ maxAge: 15, maxPrice: Math.max(0.5, Math.round(((x.usedMin || x.newP * 0.5 || 5e6) * 1.1) / 1e5) / 10), qty: 1, how: 'cash' });
  const facts = [
    x.rel === 'mine' ? ['good', `You fly ${plural('of these', x.mine, 'of these')} already: no new training or spares, and they cover each other as spares.`]
      : x.rel === 'sister' ? ['good', 'A sister of a type you fly: it shares training and spares, and idle ones cover their sisters.']
        : ['warn', `A new aircraft family for you${P.familyFixed ? `: about ${money(P.familyFixed)} a month more in training and spares` : ''}.`],
    x.nRoutes ? [cantFly.length ? 'warn' : 'good', cantFly.length ? `Has the range for ${num(x.fits)} of your ${num(x.nRoutes)} routes. Too far: ${cantFly.slice(0, 5).map((r) => `${apCode(r.a)}–${apCode(r.b)}`).join(', ')}${cantFly.length > 5 ? '…' : ''}.` : `Has the range for all ${num(x.nRoutes)} of your routes.`] : null,
    m.stage === 2 ? ['warn', m.hushkit ? `Noisy (Stage 2): needs a hush kit before the noise deadline, about ${pct(P.hushkitPct || 0)} of its new price.` : 'Noisy (Stage 2) and no hush kit exists: it must leave the fleet by the noise deadline.'] : null,
    m.crew === 3 ? ['warn', 'Three in the cockpit (two pilots and a flight engineer): about 38% more cockpit cost per hour.'] : null,
    x.cat?.des != null ? [x.cat.des >= 0.7 ? 'good' : 'warn', `Resale: ${resale(x.cat.des)}.`] : null,
  ].filter(Boolean);
  return html`<div>
    <div class="mb-2">${back}</div>
    <${Panel} class="mb-3">
      <div class="shop-head"><${PlaneIcon} model=${model} width=${150} />
        <div class="grow"><h2 class="shop-title">${m.name}</h2>
          <div class="muted small">${m.maker} · ${num(x.seats)} seats ${x.mine ? 'in your layout' : 'in a typical layout'} · flies ${num(reachMi(m))} miles · ${m.cat === 'WB' ? 'widebody, two aisles' : 'narrowbody, one aisle'} · ${m.engines ?? '—'} engines · built ${m.from}–${m.to >= 2031 ? 'today' : m.to}</div>
          <div class="mt-2">${costLine(x, stage)} <span class="muted small">on a ${num(stage)}-mile flight${route ? ` (${apCode(route.a)}–${apCode(route.b)})` : ', your typical route'}</span></div>
          <ul class="shop-facts">${facts.map(([k, t], i) => html`<li key=${i} class=${k}>${t}</li>`)}</ul></div></div>
    <//>

    <div class="grid mb-3">
      <${Panel} class="c4" title="Order new" sub="From the factory">
        ${x.cat ? html`<dl class="dl"><dt><${Term} id="order">Price each<//></dt><dd>${money(x.newP)}${x.cat.price < x.cat.list * 0.995 ? html` <span class="pos">${pct(x.cat.price / x.cat.list - 1)} off list</span>` : ''}</dd>
            <dt>Deposit now</dt><dd>${money(x.newP * depPct)} <span class="muted">(${pct(depPct)})</span></dd>
            <dt>First one arrives</dt><dd>${deadlineLabel(g.t + x.cat.lead, st)}</dd></dl>
          <p class="muted xs mt-2">${x.cat.launch ? `Not flying yet: launch customers get it cheaper and first, from ${m.from}.` : 'Brand new, a full life ahead and no heavy check for years. The rest is paid at each delivery, in cash or by a loan. Five or more are cheaper each.'}</p>
          <div class="row mt-2"><${Btn} kind="primary" small=${true} onClick=${() => setOrder({ item: x.cat, fin: 'cash' })}>${x.cat.launch ? 'Place a launch order…' : 'Order new…'}<//></div>`
        : html`<p class="muted small">${m.to < g.year ? `Out of production since ${m.to}: used aircraft are the only way to get one.` : `Not offered in ${g.year}.`}</p>`}
      <//>
      <${Panel} class="c4" title="Buy used" sub="Sealed offers on listed aircraft">
        ${x.used.length ? html`<dl class="dl"><dt>Listed now</dt><dd>${num(x.used.length)}</dd><dt>Asking from</dt><dd>${money(x.usedMin)}</dd>
            <dt>Ages</dt><dd>${ageLo === ageHi ? `${num(ageLo, 0)} years` : `${num(ageLo, 0)}–${num(ageHi, 0)} years`}</dd></dl>
          <p class="muted xs mt-2">Yours as soon as the offers are decided. With a loan you put in about a quarter in cash (${money(x.usedMin * 0.25)} on the cheapest).</p>
          <div class="row mt-2"><${Btn} kind="primary" small=${true} onClick=${() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>See the ${num(x.used.length)} listed ↓<//></div>`
        : html`<p class="muted small">None is listed this month. Dealers and other airlines list aircraft every month.</p>`}
        ${standing.length > 0 && html`<div class="banner mt-2"><span class="ico">✓</span><div class="small">${standing.map((s) => html`<div key=${s.id}>Bidding for you: ${num(s.qty)} more, up to ${num(s.maxAge)} years old and ${money(s.maxPrice)} <button type="button" class="linkbtn" onClick=${() => store.act({ type: 'standingDel', id: s.id })}>stop</button></div>`)}</div></div>`}
        ${!so && html`<div class="row mt-2"><${Btn} small=${true} disabled=${!canStand} tip=${canStand ? tip('Bid for me', 'Each month it offers the asking price on every listing of this type that matches, until it has won as many as you want. It works while you are away.', { note: 'Free to place and to stop.' }) : tip(null, { warn: m.from > g.year - 2 ? 'Too new for the used market: none will be listed for a while.' : 'You already have eight standing orders: stop one first (My deals).' })} onClick=${openStanding}>Bid for me when one is listed…<//></div>`}
        ${so && html`<div class="shop-so mt-2"><div class="form-grid">
            <${NumberField} label="No older than" value=${so.maxAge} min=${1} max=${40} unit="years" onChange=${(v) => setSo({ ...so, maxAge: v })} />
            <${NumberField} label="Pay at most" value=${so.maxPrice} min=${0.1} max=${500} step=${0.5} digits=${1} unit="$M" onChange=${(v) => setSo({ ...so, maxPrice: v })} />
            <${NumberField} label="How many" value=${so.qty} min=${1} max=${20} onChange=${(v) => setSo({ ...so, qty: Math.round(v) })} />
            <${Select} label="How" value=${so.how} onChange=${(v) => setSo({ ...so, how: v })} options=${[{ value: 'cash', label: 'Buy with cash' }, { value: 'loan', label: 'Buy with a loan' }, { value: 'lease', label: 'Lease' }]} /></div>
          <div class="row mt-2"><${Btn} kind="primary" small=${true} onClick=${addStanding}>Start bidding<//><${Btn} small=${true} onClick=${() => setSo(null)}>Cancel<//></div>
          <div class="muted xs mt-1">It offers the asking price, never more. A higher bid from a rival still wins.</div></div>`}
      <//>
      <${Panel} class="c4" title="Lease" sub="Rent it: little cash up front" tip=${gloss('lease')}>
        ${x.rentFrom != null ? html`<dl class="dl"><dt>Rent from, about</dt><dd>${money(x.rentFrom)} a month</dd>
            <dt>Deposit, about</dt><dd>${x.leaseUsed.length ? money(minOf(x.leaseUsed, (L) => L.value * rate) * depMonths) : 'none'}</dd>
            <dt>Used, for lease now</dt><dd>${num(x.leaseUsed.length)}</dd>
            <dt>New from a lessor</dt><dd>${x.leaseNew ? 'in 7–9 months' : html`<span class="muted">${g.year < 1988 ? 'from 1988' : 'not yet'}</span>`}</dd></dl>
          <p class="muted xs mt-2">No purchase and no loan: the rent is fixed for the term and the aircraft goes back at the end. Handing it back early costs a few months of rent.${mk.lessorCap < 99 ? ` Lessors place up to ${num(mk.lessorCap)} aircraft a year with you.` : ''}</p>
          <div class="row mt-2">${x.leaseUsed.length > 0 && html`<${Btn} kind="primary" small=${true} onClick=${() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>See the ${num(x.leaseUsed.length)} for lease ↓<//>`}
            ${x.leaseNew && html`<${Btn} kind=${x.leaseUsed.length ? undefined : 'primary'} small=${true} onClick=${() => setOrder({ item: x.cat, fin: 'lease' })}>Lease new…<//>`}</div>`
        : html`<p class="muted small">Nobody is leasing one out right now. ${g.year < 1988 ? 'Lessors only place brand-new aircraft from 1988; until then, look for used listings marked “can lease”.' : 'Look again when used ones are listed.'}</p>`}
      <//>
    </div>

    <div class="grid mb-3">
      <${Afford} store=${store} kit=${kit} x=${x} rate=${rate} />
      <${CabinPick} store=${store} model=${model} mine=${x.mine} onText=${setCabin} />
    </div>

    <div ref=${listRef}><${Panel} flush=${true} title=${`Used ${shortModel(model)} for sale`} sub="The best offer at or above the asking price wins on the decision date; nothing is paid before then">
      <${DataTable} rows=${x.used} defaultSort=${{ key: 'ask', dir: 'asc' }} rowClass=${(L) => (L.myOffer ? 'selected' : '')}
        empty="None listed this month."
        columns=${[
          { key: 'age', label: 'Age', align: 'right', format: (v) => `${num(v, 1)} y`, tip: gloss('age') },
          { key: 'ask', label: 'Asking', align: 'right', format: (v) => money(v), tip: tip('Asking price', 'The least the seller accepts. The highest sealed offer at or above it wins and pays what it bid.') },
          { key: 'allTold', label: 'All told', align: 'right', sort: (L) => allTold(L).total, tip: tip('All told', 'The asking price plus the bills that come with this aircraft soon after you buy it.', ['Hush kit', 'if it is a noisy type without one'], ['Heavy check', 'if it falls due within a year']),
            render: (L) => { const a = allTold(L); return a.total > L.ask ? html`<span class="warn-text" data-tip=${tip('What it really costs', ['Asking price', money(L.ask)], a.hush ? ['Hush kit', money(a.hush)] : null, a.check ? [`Heavy check in ${plural('month', Math.max(0, L.checkT - g.t))}`, money(a.check)] : null, ['All told', money(a.total)])}>${money(a.total)}</span>` : html`<span class="muted" data-tip="Nothing extra falls due in the first year">${money(a.total)}</span>`; } },
          { key: 'deal', label: 'Deal', sort: (L) => L.ask / L.value, tip: tip('Deal', 'The asking price against what the aircraft is appraised at.'), render: (L) => { const d = L.ask / L.value - 1; return d <= -0.1 ? html`<${Badge} kind="ok" tip=${`Asking ${pct(-d)} under its appraised value of ${money(L.value)}`}>bargain<//>` : d >= 0.1 ? html`<span class="warn-text" data-tip=${`Asking ${pct(d)} over its appraised value of ${money(L.value)}`}>pricey</span>` : html`<span class="muted" data-tip=${`Appraised at ${money(L.value)}`}>fair</span>`; } },
          { key: 'checkT', label: 'Heavy check', sort: (L) => L.checkT, tip: gloss('heavyCheck', { note: 'Amber: due within a year of buying it.' }), render: (L) => html`<span class=${L.checkT - g.t <= 12 ? 'warn-text' : ''}>in ${plural('month', Math.max(0, L.checkT - g.t))}</span>` },
          m.stage === 2 && { key: 'hush', label: 'Hush kit', sort: (L) => (L.hush ? 1 : 0), render: (L) => (L.hush ? html`<${Badge} kind="ok">fitted<//>` : html`<span class="muted">no</span>`), tip: gloss('stage3') },
          { key: 'leasable', label: 'Lease', sort: (L) => (L.leasable ? 1 : 0), render: (L) => (L.leasable ? html`<span data-tip=${tip('Can be leased', ['Rent on a 5-year lease, about', `${money(L.value * rate)} a month`], ['Deposit', money(L.value * rate * depMonths)])}>${money(L.value * rate)}/mo</span>` : html`<span class="muted">sale only</span>`) },
          { key: 'firmT', label: 'Decided', sort: (L) => decidedT(L), render: (L) => (decidedT(L) > g.t ? deadlineLabel(decidedT(L), st, { inclusive: true }) : 'this month end'), tip: tip('Decided', 'When the offers on a listing are opened. You can change or withdraw yours until then.') },
          { key: 'offers', label: 'Offers', align: 'right', format: (v) => (v ? num(v) : '—'), tip: 'Sealed offers so far, yours included. Their sizes are not shown.' },
          { key: 'act', label: '', sort: false, align: 'right', render: (L) => html`<div class="row tight nowrap end">
            ${L.myOffer ? html`<${Badge} kind="accent">${L.myOffer.mode === 'lease' ? `lease asked` : `you bid ${money(L.myOffer.amount)}`}<//><${Btn} small=${true} onClick=${() => setOffer({ id: L.id })}>Change<//><${Btn} small=${true} kind="ghost" tip="Take your offer back. Free." tipPos="left" onClick=${() => store.act({ type: 'offerCancel', listingId: L.id })}>Withdraw<//>`
            : html`<${Btn} small=${true} kind="primary" tipPos="left" tip=${tip('Make a sealed offer', 'Buy it with cash or a loan. Nothing is paid until it is decided.', ['Asking price', money(L.ask)])} onClick=${() => setOffer({ id: L.id, mode: 'cash' })}>Buy<//>${L.leasable ? html`<${Btn} small=${true} tipPos="left" tip=${tip('Ask to lease it', ['Rent, about', `${money(L.value * rate)} a month`], { note: 'A buyer at the asking price beats a lease request.' })} onClick=${() => setOffer({ id: L.id, mode: 'lease' })}>Lease<//>` : ''}`}</div>` },
        ]} />
    <//></div>
    ${live && html`<${kit.OfferDialog} key=${live.id + (offer.mode || '')} store=${store} L=${live} mode0=${offer.mode} cabin=${cabin} onClose=${() => setOffer(null)} />`}
    ${order && html`<${kit.OrderDialog} store=${store} item=${order.item} fin0=${order.fin} cabin=${cabin} onClose=${(ok) => { setOrder(null); if (ok) go('fleet', 'market', 'orders'); }} />`}
  </div>`;
}

// =====================================================================================================
// Sell or hand back
// =====================================================================================================
function SellView({ store, kit }) {
  const st = store.game, me = store.me, g = st.game, mk = st.market || {}, P = store.staticData?.params || {};
  const [idleOnly, setIdleOnly] = useState(false);
  const [listing, setListing] = useState(null);
  const fleet = me.fleet || [], mine = (mk.used || []).filter((L) => L.mine);
  const isIdle = (p) => p.status === 'active' && !p.chain?.length;
  const [sugOnly, setSugOnly] = useState(false);
  const H = store.staticData?.history?.regulation || {}, ban = me.ctry === 'CA' ? H.stage3DeadlineCA : H.stage3DeadlineUS;
  const banT = ban ? (Number(String(ban).slice(0, 4)) - 1981) * 12 + (Number(String(ban).slice(5, 7)) || 1) - 1 : null;
  const oldAge = me.pol?.deputies?.renew || 25;
  const why = useMemo(() => {
    const cpi = st.world?.cpi || 1, fuel = st.world?.fuel || 0, rate = mk.leaseRate ?? 0.012, K = { maintPerHr: P.maintPerHr, cockpitBase: P.cockpitBase, cockpitPerSeat: P.cockpitPerSeat, cockpit3: P.cockpit3 };
    const ds = (me.routes || []).map((r) => r.d || 0).filter((d) => d > 0).sort((a, b) => a - b), stage = ds.length ? ds[Math.floor(ds.length / 2)] : 800;
    const run = new Map(); let tot = 0, seats = 0;
    for (const p of fleet) { const m0 = aircraft(p.model); if (!m0) continue; const c = kit.costOf({ ...m0, seats: p.seats || m0.seats, seats0: m0.seats }, stage, 9, fuel, rate, p.value, cpi, Number(p.age) || 0, K); if (!c.inRange) continue; run.set(p.id, c.run); tot += c.run * (p.seats || m0.seats); seats += p.seats || m0.seats; }
    const avg = seats ? tot / seats : null, famIdle = new Map();
    for (const p of fleet) if (isIdle(p)) famIdle.set(famOf(p.model), (famIdle.get(famOf(p.model)) || 0) + 1);
    const out = new Map();
    for (const p of fleet) {
      const m = aircraft(p.model), w = [];
      if (isIdle(p)) w.push({ k: 'warn', t: (famIdle.get(famOf(p.model)) || 0) > 1 ? 'idle, more than a spare' : 'idle', tip: 'It has no timetable. One idle aircraft per family is useful as a spare; more than that is money standing still.' });
      if (!p.retireAtCheck && p.checkT != null && p.checkT - g.t <= 6) w.push({ k: 'warn', t: `check due ${dateShort(p.checkT)}`, tip: `Its heavy check costs about ${money(p.checkCost)} and takes it out for a month. Letting it go first saves that.` });
      if (p.own === 'lease' && p.lease?.endT != null && p.lease.endT - g.t <= 6) w.push({ k: 'info', t: 'lease ending', tip: 'Its lease runs out within six months: it can go back then with no early-return charge.' });
      if (p.age >= oldAge) w.push({ k: '', t: `${num(p.age, 0)} years old`, tip: `At or past ${oldAge} years: the most maintenance, and the first to replace.` });
      if (m?.stage === 2 && !p.hush && banT != null && banT - g.t <= 36) w.push({ k: 'bad', t: 'noisy', tip: `Banned from ${deadlineLabel(banT, st)} without a hush kit${m.hushkit ? '' : ', and none exists for this type'}.` });
      if (avg && run.get(p.id) > avg * 1.2) w.push({ k: '', t: 'costly to run', tip: `About ${pct(run.get(p.id) / avg - 1)} more per seat to run than your fleet average on a ${num(stage)}-mile flight.` });
      out.set(p.id, w);
    }
    return out;
  }, [fleet, me.routes, g.t]);
  const nSug = fleet.filter((p) => why.get(p.id)?.length).length;
  const rows = (idleOnly ? fleet.filter(isIdle) : fleet).filter((p) => !sugOnly || why.get(p.id)?.length);
  const nIdle = fleet.filter(isIdle).length, dealer = kit.dealerPct(P);
  const gets = (p) => (p.own === 'own' ? p.value * dealer : (p.lease?.deposit || 0) - kit.earlyPenalty(p, me, g, P));
  const act = async (action, clear, confirm) => { if (confirm && !(await confirmDialog(confirm))) return; const r = await store.act(action); if (r.ok) clear?.(); };
  const toolbar = (sel, clear) => {
    const owned = sel.filter((p) => p.own === 'own'), leased = sel.filter((p) => p.own === 'lease');
    const ownedV = sum(owned, (p) => p.value), pen = sum(leased, (p) => kit.earlyPenalty(p, me, g, P)), timed = sel.filter((p) => p.chain?.length).length;
    const warn = timed ? ` ${plural('timetable', timed)} would be cleared, and those flights stop.` : '';
    return html`
      <${Btn} small=${true} disabled=${!owned.length} tip=${owned.length ? gloss('dealer', ['You receive about', money(ownedV * dealer)], { note: 'Paid at once. Cannot be undone.' }) : tip(null, { warn: 'Select aircraft you own.' })}
        onClick=${() => act({ type: 'sell', planeIds: owned.map((p) => p.id), how: 'dealer' }, clear, { title: `Sell ${plural('aircraft', owned.length, 'aircraft')} to dealers?`, text: `You receive about ${money(ownedV * dealer)} at once. Loans secured on them are paid down from the proceeds.${warn}`, confirmLabel: 'Sell', danger: true })}>Sell ${owned.length || ''} to a dealer now<//>
      <${Btn} small=${true} disabled=${!owned.length} tip=${owned.length ? gloss('listing', { note: 'Listed aircraft leave the fleet at once and wait for a buyer at your price. You can withdraw a listing until it sells.' }) : tip(null, { warn: 'Select aircraft you own.' })} onClick=${() => setListing({ planes: owned, clear })}>List ${owned.length || ''} at my price…<//>
      <${Btn} small=${true} disabled=${!leased.length} tip=${leased.length ? tip(`Return ${plural('leased aircraft', leased.length, 'leased aircraft')}`, 'The rent stops and the deposit comes back.', ['Rent that stops', `${money(sum(leased, (p) => p.lease?.rent || 0))} a month`], ['Early-return charge today', pen > 0 ? money(pen) : 'none'], { note: 'Cannot be undone.' }) : tip(null, { warn: 'Select leased aircraft.' })}
        onClick=${() => act({ type: 'returnLease', planeIds: leased.map((p) => p.id) }, clear, { title: `Return ${plural('leased aircraft', leased.length, 'leased aircraft')}?`, text: `Rent of ${money(sum(leased, (p) => p.lease?.rent || 0))} a month stops and the deposits come back${pen > 0 ? `, less an early-return charge of ${money(pen)}` : ''}.${warn}`, confirmLabel: 'Return', danger: true })}>Return ${leased.length || ''} to the lessor<//>`;
  };
  return html`<div>
    <${Panel} class="mb-3" flush=${true} title="Sell or hand back aircraft" sub="Tick aircraft, then choose what to do with them"
      actions=${html`<span class="row"><${Toggle} label=${`Worth a look (${nSug})`} checked=${sugOnly} onChange=${setSugOnly} tip="Only aircraft with a reason to let them go: idle, a heavy check coming, a lease ending, old, noisy or costly to run" /><${Toggle} label=${`Idle only (${nIdle})`} checked=${idleOnly} onChange=${setIdleOnly} tip="Aircraft with no timetable: the ones that cost money without earning any" /></span>`}>
      <div class="nsf-note">Three ways out. <b>A dealer</b> pays at once, about ${pct(dealer)} of the appraised value. <b>Listing</b> at your own price can fetch more but waits for another airline to buy. <b>Leased</b> aircraft go back to the lessor: the rent stops, with a charge if the lease has not run out.</div>
      <${DataTable} rows=${rows} selectable=${true} toolbar=${toolbar} maxHeight=${560} defaultSort=${{ key: 'why', dir: 'desc' }}
        empty=${sugOnly ? 'Nothing stands out: no aircraft has a reason to go right now.' : idleOnly ? 'No idle aircraft: everything you have is flying.' : 'You have no aircraft.'}
        columns=${[
          { key: 'reg', label: 'Tail', render: (p) => html`<a class="linkcode mono" href=${href('fleet', 'aircraft', p.id)}>${p.reg}</a>` },
          { key: 'model', label: 'Type', sort: (p) => aircraft(p.model)?.name, render: (p) => html`<span class="plane-cell" data-tip=${planeTip(p.model)}><${MyPlane} model=${p.model} width=${40} /><span>${shortModel(p.model)}</span></span>` },
          { key: 'age', label: 'Age', align: 'right', format: (v) => `${num(v, 1)} y` },
          { key: 'use', label: 'Now', sort: (p) => (isIdle(p) ? 0 : p.chain?.length ? 1 + (p.blockDay || 0) : 0.5), render: (p) => (isIdle(p) ? html`<${Badge} kind="warn" tip="No timetable: it earns nothing">idle<//>` : p.chain?.length ? html`flying ${num(p.blockDay, 1)} h a day` : html`<span class="muted">${p.status}</span>`) },
          { key: 'own', label: 'Yours?', sort: (p) => p.own, render: (p) => (p.own === 'lease' ? html`leased until ${dateShort(p.lease?.endT)} <span class="muted">· ${money(p.lease?.rent)}/mo</span>` : 'owned') },
          { key: 'checkT', label: 'Heavy check', sort: (p) => p.checkT, tip: gloss('heavyCheck', { note: 'Selling or returning before the check saves its cost.' }), render: (p) => html`<span class=${p.checkT - g.t <= 6 ? 'warn-text' : ''}>${dateShort(p.checkT)}</span> <span class="muted">${money(p.checkCost)}</span>` },
          { key: 'why', label: 'Why you might', sort: (p) => (why.get(p.id)?.length || 0) + (isIdle(p) ? 0.5 : 0), tip: 'Reasons this aircraft is a candidate to sell or hand back. No reasons: it is earning its keep.', render: (p) => { const w = why.get(p.id) || []; return w.length ? html`<span class="row tight wrap">${w.map((x, i) => html`<${Badge} key=${i} kind=${x.k || undefined} tip=${x.tip}>${x.t}<//>`)}</span>` : html`<span class="muted">—</span>`; } },
          { key: 'gets', label: 'Cash if it goes today', align: 'right', sort: gets, tip: tip('Cash if it goes today', ['Owned', `what a dealer pays, about ${pct(dealer)} of appraised value`], ['Leased', 'the deposit back, less any early-return charge']),
            render: (p) => html`<span class=${gets(p) < 0 ? 'neg' : ''} data-tip=${p.own === 'own' ? tip(`${p.reg}`, ['Appraised', money(p.value)], ['A dealer pays about', money(p.value * dealer)], ['Book value', money(p.book)]) : tip(`${p.reg}`, ['Deposit returned', money(p.lease?.deposit || 0)], ['Early-return charge', money(kit.earlyPenalty(p, me, g, P))], ['Rent that stops', `${money(p.lease?.rent || 0)} a month`])}>${money(gets(p), { sign: p.own === 'lease' })}</span>` },
        ]} />
    <//>
    <${Listings} store=${store} mine=${mine} />
    ${listing && html`<${kit.ListDialog} store=${store} planes=${listing.planes} onClose=${(ok) => { if (ok) listing.clear?.(); setListing(null); }} />`}
  </div>`;
}

function Listings({ store, mine }) {
  const st = store.game;
  return html`<${Panel} flush=${true} class="mb-3" title="Your aircraft for sale" sub="Listed at your price, waiting for a buyer">
    <${DataTable} rows=${mine} empty="You have nothing listed."
      columns=${[
        { key: 'model', label: 'Type', sort: (L) => aircraft(L.model)?.name, render: (L) => html`<span class="plane-cell"><${MyPlane} model=${L.model} width=${40} /><span>${aircraft(L.model)?.name || L.model}</span></span>` },
        { key: 'age', label: 'Age', align: 'right', format: (v) => `${num(v, 1)} y` },
        { key: 'ask', label: 'Your price', align: 'right', format: (v) => money(v), tip: gloss('listing') },
        { key: 'value', label: 'Appraised', align: 'right', format: (v) => money(v), tip: gloss('appraisal') },
        { key: 'offers', label: 'Offers', align: 'right', format: (v) => num(v), tip: 'Sealed offers from other airlines so far. The best one at or above your price wins at the end of a month.' },
        { key: 'expT', label: 'Listed until', render: (L) => deadlineLabel(L.expT, st) },
        { key: 'act', label: '', sort: false, align: 'right', render: (L) => html`<${Btn} small=${true} tipPos="left" tip=${tip('Withdraw the listing', 'The aircraft comes back into your fleet, idle. Free.', L.offers ? { warn: `${plural('offer', L.offers)} on it would lapse.` } : null)} onClick=${() => store.act({ type: 'unlist', listingId: L.id })}>Withdraw<//>` },
      ]} />
  <//>`;
}

// =====================================================================================================
// My deals: everything you have in play
// =====================================================================================================
function Deals({ store, kit }) {
  const st = store.game, me = store.me, g = st.game, mk = st.market || {};
  const [offer, setOffer] = useState(null);
  const offers = (mk.used || []).filter((L) => L.myOffer), mine = (mk.used || []).filter((L) => L.mine), standing = me.standing || [];
  const orders = (me.orders || []).slice().sort((a, b) => a.t - b.t);
  const decidedT = (L) => (L.firmT > g.t ? L.firmT : g.t);
  const live = offer && offers.find((L) => L.id === offer);
  const typeCell = (model) => html`<a class="plane-cell linkcode" href=${href('fleet', 'market', 'type', model)}><${PlaneIcon} model=${model} width=${40} /><span>${aircraft(model)?.name || model}</span></a>`;
  if (!offers.length && !mine.length && !standing.length) return html`<${Panel}><${EmptyState} glyph="✈" title="Nothing in play" text="Offers you make, aircraft you list and standing bids show up here. Aircraft you have ordered are under On order." action=${html`<${Btn} kind="primary" onClick=${() => go('fleet', 'market')}>Browse aircraft<//>`} /><//>`;
  return html`<div>
    <${Panel} flush=${true} class="mb-3" title="Your offers" sub="Sealed offers waiting to be decided: nothing is paid until then">
      <${DataTable} rows=${offers} empty="No offers out."
        columns=${[
          { key: 'model', label: 'Type', sort: (L) => aircraft(L.model)?.name, render: (L) => typeCell(L.model) },
          { key: 'age', label: 'Age', align: 'right', format: (v) => `${num(v, 1)} y` },
          { key: 'bid', label: 'Your offer', sort: (L) => L.myOffer.amount || 0, render: (L) => (L.myOffer.mode === 'lease' ? `Lease for ${L.myOffer.term} months` : `${money(L.myOffer.amount)}, ${L.myOffer.finance === 'loan' ? 'with a loan' : 'cash'}`) + (L.myOffer.standing ? ' · by a standing bid' : '') },
          { key: 'ask', label: 'Asking', align: 'right', format: (v) => money(v) },
          { key: 'offers', label: 'Offers', align: 'right', format: (v) => num(v), tip: 'Sealed offers on it, yours included' },
          { key: 'firmT', label: 'Decided', sort: decidedT, render: (L) => (decidedT(L) > g.t ? deadlineLabel(decidedT(L), st, { inclusive: true }) : 'this month end') },
          { key: 'act', label: '', sort: false, align: 'right', render: (L) => html`<div class="row tight nowrap end"><${Btn} small=${true} onClick=${() => setOffer(L.id)}>Change<//><${Btn} small=${true} kind="ghost" tip="Take your offer back. Free." tipPos="left" onClick=${() => store.act({ type: 'offerCancel', listingId: L.id })}>Withdraw<//></div>` },
        ]} />
    <//>
    <${Panel} flush=${true} class="mb-3" title="Standing bids" sub=${`Each month they offer the asking price on matching used aircraft · ${standing.length} of 8`}>
      <${DataTable} rows=${standing} empty="None. Open an aircraft type and choose “Bid for me when one is listed”."
        columns=${[
          { key: 'model', label: 'Type', sort: (s) => aircraft(s.model)?.name, render: (s) => typeCell(s.model) },
          { key: 'maxAge', label: 'No older than', align: 'right', format: (v) => `${num(v)} years` },
          { key: 'maxPrice', label: 'Paying up to', align: 'right', format: (v) => money(v) },
          { key: 'qty', label: 'Still wanted', align: 'right', format: (v) => num(v) },
          { key: 'mode', label: 'How', format: (v, s) => (v === 'lease' ? 'Lease' : s.finance === 'loan' ? 'Buy with a loan' : 'Buy with cash') },
          { key: 'act', label: '', sort: false, align: 'right', render: (s) => html`<${Btn} small=${true} tipPos="left" tip="Stops the bid. Offers it already placed stay in until you withdraw them above." onClick=${() => store.act({ type: 'standingDel', id: s.id })}>Stop<//>` },
        ]} />
    <//>
    <${Listings} store=${store} mine=${mine} />
    ${live && html`<${kit.OfferDialog} key=${live.id} store=${store} L=${live} onClose=${() => setOffer(null)} />`}
  </div>`;
}

// =====================================================================================================
// the tab
// =====================================================================================================
export function ShopTab({ store, args = [], kit }) {
  const st = store.game, me = store.me, mk = st.market || {};
  const a0 = args[0];
  const replace = a0 === 'replace' ? args[1] : null;
  const [cmp, setCmp] = useState([]);
  const view = a0 === 'type' ? 'type' : a0 === 'sell' ? 'sell' : a0 === 'deals' || a0 === 'standing' ? 'deals' : a0 === 'orders' ? 'orders' : 'buy';
  const [f, setF] = useState({ route: null, seats: 'any', how: a0 === 'used' ? 'now' : a0 === 'new' ? 'new' : 'any', sort: 'seats', known: false, avail: true, pay: false, quiet: false, two: false, q: '' });
  const route = (me.routes || []).find((r) => r.id === f.route) || null;
  // costs are worked out for the chosen route, else for your typical one
  const typical = useMemo(() => { const ds = (me.routes || []).map((r) => r.d || 0).filter((d) => d > 0).sort((x, y) => x - y); return ds.length ? Math.round(ds[Math.floor(ds.length / 2)] / 50) * 50 || 50 : 800; }, [me.routes]);
  const stage = route ? Math.max(50, route.d || 0) : typical;
  const nOffers = (mk.used || []).filter((L) => L.myOffer).length, nMine = (mk.used || []).filter((L) => L.mine).length, nStand = (me.standing || []).length, nOrders = (me.orders || []).length;
  const nIdle = (me.fleet || []).filter((p) => p.status === 'active' && !p.chain?.length).length;
  const deals = nOffers + nMine + nStand;
  const strip = [nOffers && plural('offer', nOffers) + ' waiting', nMine && plural('aircraft', nMine, 'aircraft') + ' of yours for sale', nStand && plural('standing bid', nStand), nOrders && plural('aircraft', nOrders, 'aircraft') + ' on order'].filter(Boolean);
  return html`<div class="shop">
    <div class="row mb-3 wrap">
      <${PillTabs} small=${true} value=${view === 'type' ? 'buy' : view} onChange=${(v) => go('fleet', 'market', v === 'buy' ? null : v)} tabs=${[
        { id: 'buy', label: 'Get aircraft', tip: 'Every type on offer, with each way to get one: order new, buy used or lease' },
        { id: 'sell', label: 'Sell or hand back', badge: nIdle || undefined, badgeKind: 'warn', tip: nIdle ? `Sell owned aircraft or return leased ones · ${plural('idle aircraft', nIdle, 'idle aircraft')}` : 'Sell owned aircraft or return leased ones' },
        { id: 'orders', label: 'On order', badge: nOrders || undefined, badgeKind: 'info', tip: 'New aircraft you have ordered: when they arrive and what is still to pay' },
        { id: 'deals', label: 'My deals', badge: deals || undefined, badgeKind: nOffers ? 'accent' : 'info', tip: 'Your offers, standing bids and aircraft for sale' },
      ]} />
    </div>
    ${view === 'buy' && strip.length > 0 && html`<a class="banner info mb-3 shop-strip" href=${href('fleet', 'market', 'deals')}><span class="ico">i</span><div class="grow">In play: ${strip.join(' · ')}</div><span class="small">My deals →</span></a>`}
    ${view === 'buy' && html`<${ShopHome} store=${store} kit=${kit} f=${f} setF=${setF} stage=${stage} route=${route} cmp=${cmp} setCmp=${setCmp} replace=${replace} />`}
    ${view === 'type' && html`<${TypePage} key=${args[1]} store=${store} kit=${kit} model=${args[1]} stage=${stage} route=${route} />`}
    ${view === 'sell' && html`<${SellView} store=${store} kit=${kit} />`}
    ${view === 'deals' && html`<${Deals} store=${store} kit=${kit} />`}
    ${view === 'orders' && html`<${kit.Orders} store=${store} />`}
  </div>`;
}
