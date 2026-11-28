// Commercial: every policy is a number with its consequence beside it — pricing, product, loyalty, lounges, maintenance,
// fuel hedging, regional flying, alliances and codeshares, deputies. Deep link: #/…/commercial/<tab>
import { html, useState, useMemo } from '/vendor/preact.mjs';
import { go, local, money, usd, pct, num, cents, dateOf, deadlineLabel, realTimeFor, airport, aircraft, aircraftName, yearOf, plural, sum, clamp, apCode, apCodeAlt, pairCode } from '../lib.js';
import { cx, Panel, Btn, Tabs, Badge, AirlineTag, LineChart, Waterfall, NumberField, SliderField, Select, Toggle, AirportPicker, EmptyState, Why, confirmDialog, tip } from '../ui.js';
import { gloss, Term } from '../glossary.js';
import { K, policy, prodIdx, ymT, pairUsage, pairKey, blockHours, useLive, times, pts, Stat, Fx, Gauge, CurveChart, PolicySlider, Formula, StyleStrip } from './_rcpf.js';
import { RenewControl, RENEW_NAME, AWAY_AGE, DeputyPresets } from './_renew.js';

const TABS = [['pricing', 'Pricing'], ['product', 'Product'], ['loyalty', 'Loyalty & card'], ['lounges', 'Lounges'], ['maintenance', 'Maintenance'], ['fuel', 'Fuel hedging'], ['regional', 'Regional'], ['alliances', 'Alliances & codeshares'], ['deputies', 'Deputies']];
const lastOf = (me) => (me.fin?.length ? me.fin[me.fin.length - 1] : null);
const setPol = (store, key, value) => store.act({ type: 'policy', key, value });
const hours = (h) => (h >= 50 ? 'never' : `${h % 1 ? h.toFixed(2).replace(/0$/, '') : h} h`);
// ----- tooltip wording said the same way on every control of this screen -----
/** how a policy number behaves */
const NOTE_POLICY = { note: 'Free to change. It applies from the month that runs next; drag back to undo.' };
const NOTE_TURN = { note: 'Releasing the slider retimes every timetable at once; rotations that no longer fit in the day are reported. Drag back to undo.' };
const NOTE_DEPUTY = { note: 'Switching a deputy is free and takes effect when the next month runs.' };
const AWAY_WARN = 'The airline is away, so every deputy is running. Give any order to take back control.';
const TAB_TIP = {
  pricing: 'Price position, fare restrictions and today’s fare regulation', product: 'Meals, drinks, cabin crew, entertainment, premium cabins, fees and extras, and turn times, with the service score they add up to',
  loyalty: 'The frequent-flyer programme and co-brand card deals', lounges: 'Build, size and close airport lounges', maintenance: 'Maintenance spend against the manufacturer’s programme',
  fuel: 'Lock the price of part of your fuel', regional: 'Contract carriers or your own subsidiary, the scope clause and where regional lines fly',
  alliances: 'Alliance membership and codeshares with other players', deputies: 'Standing rules that run the airline between your visits, and holiday mode',
};
const Legend2 = () => html`<p class="muted xs mt-1"><span class="rc-legend-dot solid"></span>the setting as you drag<span class="rc-legend-dot hollow" style="margin-left:12px"></span>the setting in force</p>`;

// ---------------------------------------------------------------------------------------------------
// your style: where the airline sits between low-cost and full-service (me.style, worked out by the server from what the airline does)
// ---------------------------------------------------------------------------------------------------
// for each part of the score: where it is changed (a go() target and its name) and which policies move it
const STYLE_PART = {
  fares: { to: ['commercial', 'pricing'], where: 'Commercial › Pricing', moves: () => 'Fare restrictions: simple fares with no fences read as low-cost, fully fenced fares as full-service.' },
  service: { to: ['commercial', 'product'], where: 'Commercial › Product', moves: () => 'The service score: meals, free drinks, cabin crew and entertainment raise it, every fee lowers it. A score of 4.4 or more counts as fully full-service.' },
  cabins: { to: ['fleet', 'cabins'], where: 'Fleet › Cabins', moves: () => 'The share of premium seats across the fleet (12% or more counts in full; a Premium Economy seat counts half), and whether economy is fitted at a tight pitch.' },
  turns: { to: ['commercial', 'product'], where: 'Commercial › Product › Turn times', moves: () => 'The narrowbody turn time: 25 minutes or less is low-cost, 50 or more full-service.' },
  network: { to: ['network'], where: 'Network (hubs and focus cities) and Schedule (bank times)', moves: () => 'Point-to-point flying is low-cost. Focus cities, then a hub, then a hub with bank times move it toward full-service.' },
  loyalty: { to: ['commercial', 'loyalty'], where: 'Commercial › Loyalty & card, Lounges and Alliances', moves: () => 'Loyalty programme spend (2% of ticket revenue counts for most of it), having a lounge, and alliance membership.' },
  fees: { to: ['commercial', 'product'], where: 'Commercial › Product › Fees and extras', moves: (k) => `What your fees earn per passenger above what other airlines charge, plus on-board sales: ${usd(14 * k)} a passenger or more reads as fully low-cost.` },
  fleet: { to: ['fleet'], where: 'Fleet', moves: () => 'The number of aircraft families you fly: one is low-cost, four or more full-service.' },
};
const STYLE_OPEN_KEY = 'commercial.styleParts';
function StyleReadout({ store }) {
  const st = store.game, me = store.me, s = me.style;
  const [open, setOpen] = useState(() => local.get(STYLE_OPEN_KEY, true) !== false);
  if (!s) return null; // an older server does not send it
  const k = st.world?.cpi || 1, extra = policy.feeExtra(me.pol || {}, st.game.t);
  const rivals = (st.airlines || []).filter((a) => !a.dead && a.id !== me.id && a.style);
  // the server's note on fees is prose in 2020 dollars: say it in today's money instead
  const noteOf = (p) => (p.k === 'fees' && extra > 0.5 ? `about ${usd(extra * k)} a passenger above the norm` : p.note);
  return html`<${Panel} class="mb-3" title=${`Your style: ${s.label}`} tip=${gloss('style', { note: 'Change a policy and this readout follows: it is recalculated every time the state refreshes.' })}
    sub=${`${s.score} of 100 from low-cost to full-service · worked out from what you do, not a setting`}
    actions=${html`<${Btn} small=${true} kind="ghost" aria-expanded=${String(open)} tip="Show or hide the eight things the style score is made of. Remembered in this browser." tipPos="left" onClick=${() => { local.set(STYLE_OPEN_KEY, !open); setOpen(!open); }}>${open ? 'Hide the parts' : 'Show the parts'}<//>`}>
    <${StyleStrip} airlines=${st.airlines || []} meId=${me.id} />
    ${rivals.length === 0 && html`<p class="muted xs mt-1">No other airline in this game yet: rivals appear on this line as they are founded.</p>`}
    ${open && html`<div class="st-parts">${(s.parts || []).map((p) => { const d = STYLE_PART[p.k] || {}, note = noteOf(p); return html`<button type="button" key=${p.k} class="st-part" aria-label=${`${p.label}: ${note}. Open ${d.where || 'where it is set'}.`} onClick=${() => d.to && go(...d.to)}
      data-tip=${tip(p.label, d.moves?.(k), ['Now', note], ['Position', `${num(p.v * 100)} of 100 toward full-service`], ['Weight in the score', pct(p.w)], ['Adds to your score', `${num(p.w * p.v * 100, 1)} of ${num(p.w * 100)} points`], { note: `Changed on ${d.where}. Click to go there.` })}>
      <span class="row between nowrap"><span class="l ellipsis">${p.label}</span><span class="muted xs num">${pct(p.w)}</span></span>
      <span class="st-bar" aria-hidden="true"><i style=${{ width: clamp(p.v * 100, 0, 100) + '%' }}></i></span>
      <span class="n">${note}</span>
    </button>`; })}</div>
    <p class="muted xs mt-2">Each bar runs from low-cost (empty) to full-service (full); the percentage is its weight in the score. Neither end is better: what matters is that fares, costs and product fit each other.</p>`}
  <//>`;
}

// ---------------------------------------------------------------------------------------------------
// pricing
// ---------------------------------------------------------------------------------------------------
function Pricing({ store }) {
  const st = store.game, me = store.me, S = store.staticData, pol = me.pol || {}, L = S?.limits || {}, g = st.game;
  const [pos, setPos] = useLive(pol.pricePos ?? 1), [res, setRes] = useLive(pol.restrict ?? 0);
  const fb = S?.params?.fareBeta || { biz: 1.25, leis: 3 };
  const ref = st.world?.refFare1000, last = lastOf(me);
  const routes = me.routes || [], auto = routes.filter((r) => r.auto), live = routes.filter((r) => r.stat && !r.stat.idle);
  const paxW = sum(live, (r) => r.stat.pax) || 1;
  const share = live.length ? sum(live, (r) => r.stat.share * r.stat.pax) / paxW : 0.3;
  const avgL = auto.length ? sum(auto, (r) => r.pL) / auto.length : null, avgB = auto.length ? sum(auto, (r) => r.pB) / auto.length : null;
  const power = (s) => clamp((s - 0.3) / 0.5, 0, 1);
  const aimL = (p, s) => p * (1 + 0.04 * power(s)), aimB = (p, s) => p * (p < 1 ? 1.02 : 1) * (1 + 0.14 * power(s));
  const bd = policy.buyDown(res), bd0 = policy.buyDown(pol.restrict ?? 0);
  const effB = (b, l, x) => b * (1 - x) + l * 0.5 * x;
  const distNow = last?.dist, distNew = distNow != null ? (distNow * policy.distFactor(res)) / policy.distFactor(pol.restrict ?? 0) : null;
  const bounds = useMemo(() => { const m = new Map(); for (const r of routes) { const k = `${r.bounds?.[0]}|${r.bounds?.[1]}`; m.set(k, (m.get(k) || 0) + 1); } return [...m.entries()].map(([k, n]) => ({ lo: Number(k.split('|')[0]), hi: Number(k.split('|')[1]), n })).sort((x, y) => y.n - x.n); }, [routes]);
  const R = S?.history?.regulation || {};
  return html`<div class="stack">
    <${Panel} title="Price position" tip=${gloss('pricePos')} sub="where the pricing deputy aims your fares against the reference fare"
      actions=${html`<span class="small dim" tabindex="0" data-tip=${gloss('depPricing', ['On auto-pricing', `${auto.length} of ${routes.length} routes`], { note: 'Auto-pricing is switched per route on the Routes screen. Routes with manual fares ignore the price position.' })}>${auto.length} of ${plural('route', routes.length)} on auto-pricing</span><${Btn} small=${true} tip="Open the route table: fares and auto-pricing for each route" tipPos="left" onClick=${() => go('routes')}>Routes<//>`}>
      <div class="rc-ctl">
        <div>
          <${PolicySlider} store=${store} k="pricePos" tip=${gloss('pricePos', ['Routes it applies to', `${auto.length} of ${routes.length}`], NOTE_POLICY)} label="Price position" value=${pol.pricePos ?? 1} min=${L.pricePos?.[0] ?? 0.8} max=${L.pricePos?.[1] ?? 1.25} step=${0.01} format=${(v) => times(v)} onLive=${setPos}
            ticks=${['undercut the industry', 'premium']} hint="Applies to every route on auto-pricing. Routes with manual fares keep them." />
          <div class="mt-3"><${CurveChart} title="Fare the deputy aims for, by the share of a market you hold" min=${0} max=${1} value=${share} xFormat=${(v) => pct(v)} yFormat=${(v) => times(v)}
            series=${[{ name: 'Leisure', fn: (s) => aimL(pos, s), color: 'var(--s2)' }, { name: 'Business', fn: (s) => aimB(pos, s), color: 'var(--s1)' }]} height=${150} /></div>
          <p class="muted xs mt-1">The marker is your passenger-weighted share of your local markets (${pct(share)}).</p>
        </div>
        <div class="side">
          <${Fx} label="Leisure fare it aims for, 1,000 miles" value=${ref ? usd(ref * 0.8 * aimL(pos, share)) : times(aimL(pos, share))} was=${ref ? usd(ref * 0.8 * aimL(pol.pricePos ?? 1, share)) : undefined} note=${`${times(aimL(pos, 0))} reference, up to ${times(aimL(pos, 1))} where you hold the market. Each 0.10× moves leisure appeal about ${pct(1 - Math.exp(-fb.leis * 0.1))}.`} />
          <${Fx} label="Business fare it aims for, 1,000 miles" value=${ref ? usd(ref * 1.6 * aimB(pos, share)) : times(aimB(pos, share))} was=${ref ? usd(ref * 1.6 * aimB(pol.pricePos ?? 1, share)) : undefined} note=${`${times(aimB(pos, 0))} reference, up to ${times(aimB(pos, 1))} with pricing power. Business travellers are less price-sensitive (about ${pct(1 - Math.exp(-fb.biz * 0.1))} per 0.10×).`} />
          <${Fx} label="Lowest it will go on an empty, losing route" value=${times(Math.max(0.6, pos - 0.14))} note="It cuts the leisure fare 2.5% a month while load factor is under three-quarters of the ceiling and the route loses money." />
          <${Fx} label="Auto-priced routes today" value=${avgL != null ? `${times(avgL)} / ${times(avgB)}` : '—'} note="Average leisure / business multiple. On full flights the deputy adds 2% a month to the leisure fare regardless of position." />
          <${Why} label="formula" title="The pricing deputy, each month, per route">
            <${Formula}>power = clamp((local share − 0.30) ÷ 0.50, 0, 1)${'\n'}leisure target = position × (1 + 0.04 × power)${'\n'}business target = position × (1 + 0.14 × power)${'\n'}full (demand over seats, or LF ≥ 97% of ceiling): leisure × 1.03${'\n'}thin and losing (LF under 75% of ceiling): leisure × 0.975${'\n'}otherwise move 20–25% of the way to the target<//>
            <div class="rc-note mt-2">The Rest of Industry matches a cheaper nonstop down to ${times(K.roiMatchFloor)} and comes back into markets where average fares pass about ${times(K.roiReentryFrom)}.</div><//>
        </div>
      </div>
    <//>
    <${Panel} title="Fare restrictions" tip=${gloss('restrict')} sub="advance purchase, Saturday-night stay: how hard it is for a business traveller to buy the discount fare">
      <div class="rc-ctl">
        <div>
          <${PolicySlider} store=${store} k="restrict" tip=${gloss('restrict', ['In force', pct(pol.restrict ?? 0)], ['Business buy-down in force', pct(bd0)], NOTE_POLICY)} label="Restrictions" value=${pol.restrict ?? 0} min=${0} max=${1} step=${0.05} format=${(v) => pct(v)} onLive=${setRes} ticks=${['simple fares, no fences', 'fully fenced']} />
          <p class="rc-note mt-3">Loose rules sell: leisure travellers like the freedom and tickets are cheap to distribute, but business travellers buy down to the discount fare. Tight rules protect the business fare and cost more to sell through agents and reservation systems.</p>
          <${Why} label="formula" title="Fare restrictions r (0 to 1)"><${Formula}>business travellers who buy the discount fare = 0.85 × (1 − r)${'\n'}fare they then pay = half the leisure fare multiple (of the business reference)${'\n'}leisure appeal = +12% × (1 − r)${'\n'}distribution cost factor = 0.6 + 0.4 × r<//><//>
        </div>
        <div class="side">
          <${Fx} label="Business travellers who buy the discount fare" value=${pct(bd)} was=${pct(bd0)} bar=${bd} max=${0.85} note=${ref ? `On 1,000 miles at today's position the average business traveller pays ${usd(ref * 1.6 * effB(aimB(pos, share), aimL(pos, share), bd))} instead of ${usd(ref * 1.6 * aimB(pos, share))}.` : undefined} />
          <${Fx} label="Leisure appeal from flexible rules" value=${pct(Math.exp(policy.leisureBonus(res)) - 1, 1, { sign: true })} was=${pct(Math.exp(policy.leisureBonus(pol.restrict ?? 0)) - 1, 1, { sign: true })} bar=${policy.leisureBonus(res)} max=${0.12} />
          <${Fx} label="Distribution cost factor" value=${times(policy.distFactor(res))} was=${times(policy.distFactor(pol.restrict ?? 0))} bar=${policy.distFactor(res)} max=${1}
            note=${distNow != null ? (Math.abs(res - (pol.restrict ?? 0)) > 1e-9 ? `Sales and distribution cost ${money(distNow)} last month; at this setting about ${money(distNew)}.` : `Sales and distribution cost ${money(distNow)} last month.`) : 'Applies to commissions, reservations and advertising as a share of ticket revenue.'} />
        </div>
      </div>
    <//>
    <${Panel} title="Regulation today" sub="how far fares may move from the reference"
      tip=${tip('Fare regulation', 'The lowest and highest multiple of the reference fare the law allows, by kind of route. The pricing deputy and manual fares both stop at these bounds.', { note: 'Domestic bounds go when the country deregulates; international bounds stay while the destination needs bilateral rights.' })}>
      ${bounds.length === 0 ? html`<p class="muted">Fare limits are listed here once you fly routes.</p>` : html`<div class="rc-cols">${bounds.map((b) => html`<${Stat} key=${b.lo + '|' + b.hi} label=${plural('route', b.n)} value=${`${times(b.lo)} – ${times(b.hi)}`} sub=${b.hi > 2 ? 'deregulated' : b.hi > 1.3 ? 'international fare filing' : 'regulated domestic'}
        tip=${`Fares on ${b.n === 1 ? 'this route' : `these ${b.n} routes`} may be set between ${times(b.lo)} and ${times(b.hi)} of the reference fare.`} />`)}</div>`}
      <p class="rc-note mt-3">US domestic fares ${g.t >= ymT(R.usFareFreedom || '1983-01') ? 'have been free' : 'are freed'} from ${dateOf(ymT(R.usFareFreedom || '1983-01'))} (0.75–1.15× before). Canadian domestic fares ${g.t >= ymT(R.caDeregulation || '1988-01') ? 'were' : 'are'} deregulated in ${dateOf(ymT(R.caDeregulation || '1988-01'))} (0.85–1.15× before). International routes stay within 0.70–1.40× for as long as the destination needs bilateral rights.</p>
    <//>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// product
// ---------------------------------------------------------------------------------------------------
// the four fee sliders: [policy key, label, wording at zero, left tick, right tick (default: the maximum in today's money), step]
const FEE_UI = [
  ['bagFee', 'Checked-bag fee', 'bags fly free', 'free'],
  ['seatFee', 'Seat-selection fee', 'free to choose a seat', 'free'],
  ['carryOnFee', 'Carry-on fee', 'carry-ons are free', 'free'],
  ['onboard', 'Food and drink sold on board', 'nothing is sold', 'nothing sold'],
].map(([key, label, zero, lo]) => [key, label, zero, lo, null, key === 'onboard' ? 0.5 : 1]);
function Product({ store }) {
  const st = store.game, me = store.me, S = store.staticData, pol = me.pol || {}, P0 = pol.product || {}, L = S?.limits || {}, g = st.game;
  const cpiNow = st.world?.cpi || 1, c = cpiNow * prodIdx(g.t), last = lastOf(me);
  const [mealHrs, setMealHrs] = useLive(P0.mealHrs ?? 99), [crew, setCrew] = useLive(P0.crew ?? 1);
  // the four fees: live while a slider is dragged (fees1), in force (fees0); 2020 dollars, shown × today's price level
  const [bag, setBag] = useLive(pol.bagFee || 0), [seat, setSeat] = useLive(pol.seatFee || 0), [carry, setCarry] = useLive(pol.carryOnFee || 0), [onb, setOnb] = useLive(pol.onboard || 0);
  const fees0 = policy.feesOf(pol), fees1 = { bagFee: bag, seatFee: seat, carryOnFee: carry, onboard: onb };
  const [nb, setNb] = useLive(pol.turnNB ?? 45), [wb, setWb] = useLive(pol.turnWB ?? 85);
  const usage = useMemo(() => pairUsage(me), [me.fleet]);
  const P1 = { mealHrs, drinks: !!P0.drinks, crew, ife: P0.ife || 0 };
  const rts = useMemo(() => (me.routes || []).map((r) => ({ r, pax: r.stat && !r.stat.idle ? r.stat.pax : 0, block: (usage.get(pairKey(r.a, r.b))?.block ?? blockHours(r.d, 300) * 60) / 60 })), [me.routes, usage]);
  const model = (p) => sum(rts, (x) => x.pax * policy.serviceCost(p, x.block));
  const paxAll = sum(rts, (x) => x.pax), avgBlock = paxAll ? sum(rts, (x) => x.pax * x.block) / paxAll : 2;
  const m0 = model(P0), m1 = model(P1);
  const est = (m) => (last?.service && m0 > 0 ? (last.service * m) / m0 : m * c);
  const meals = rts.filter((x) => x.block > mealHrs).length, meals0 = rts.filter((x) => x.block > (P0.mealHrs ?? 99)).length;
  const score = policy.serviceScore(P1, fees1), score0 = policy.serviceScore(P0, fees0), parts = policy.serviceParts(P1, fees1), parts0 = policy.serviceParts(P0, fees0);
  // fees and extras: revenue per passenger (2020 dollars), how the fare looks, the era's resentment of fees
  const F = policy.fees(), SET = { bagFee: setBag, seatFee: setSeat, carryOnFee: setCarry, onboard: setOnb };
  const rev1 = policy.feeRevenue(fees1), rev0 = policy.feeRevenue(fees0), biasL = policy.feeBias(fees1, g.t, 'L'), biasB = policy.feeBias(fees1, g.t, 'B'), era = policy.bagEra(g.t);
  const feesMoved = FEE_UI.some(([key]) => Math.abs(fees1[key] - fees0[key]) > 1e-9), paxMonth = last?.pax || 0, fare = me.unit?.fare || null;
  // cabin crew by type
  const types = useMemo(() => { const m = new Map(); for (const p of me.fleet || []) { const e = m.get(p.model) || { model: p.model, n: 0, seats: 0, bh: 0 }; e.n++; e.seats += p.seats || aircraft(p.model)?.seats || 0; e.bh += p.chain?.length ? p.blockDay || 0 : 0; m.set(p.model, e); } return [...m.values()].map((e) => ({ ...e, seats: Math.round(e.seats / e.n) })).sort((x, y) => y.n - x.n); }, [me.fleet]);
  const faHours = (k) => sum(types, (e) => e.bh * policy.cabinCrewFor(k, e.seats));
  const fa0 = faHours(P0.crew ?? 1), fa1 = faHours(crew);
  // turns
  const T = policy.tech();
  const sched = (me.fleet || []).filter((p) => p.chain?.length && !p.problem);
  const turnsOf = (cat) => { const ps = sched.filter((p) => aircraft(p.model)?.cat === cat); return ps.length ? sum(ps, (p) => Math.max(0, (p.legs?.length || 1) - 1)) / ps.length : null; };
  const tNB = turnsOf('NB'), tWB = turnsOf('WB');
  const ot = policy.turnOntime(nb, wb), ot0 = policy.turnOntime(pol.turnNB ?? 45, pol.turnWB ?? 85);
  const ife = S?.ife || [], gens = S?.premiumGens || [];
  const wbFleet = (me.fleet || []).filter((p) => aircraft(p.model)?.cat === 'WB');
  const setIfe = async (lv) => {
    const cur = P0.ife || 0; if (lv === cur) return;
    const cost = Math.max(0, lv - cur) * (me.fleet || []).length * 0.35e6 * cpiNow;
    if (cost > 0 && !(await confirmDialog({ title: `Fit ${ife[lv]?.label}?`, text: `Fitting ${plural('aircraft', (me.fleet || []).length, 'aircraft')} costs ${money(cost)} now, and each level adds about ${usd(0.22 * avgBlock * c, 2)} per passenger on your average ${num(avgBlock, 1)}-hour flight.`, confirmLabel: `Pay ${money(cost)}` }))) return;
    setPol(store, 'ife', lv);
  };
  const setGen = async (lv) => {
    const cost = sum(wbFleet, (p) => (aircraft(p.model)?.price || 0) * 1e6 * cpiNow * 0.02);
    if (!(await confirmDialog({ title: `Upgrade premium cabins to ${gens[lv]?.label}?`, text: `Refitting ${plural('widebody', wbFleet.length, 'widebodies')} costs ${money(cost)}. Better seats take more floor: every layout keeps its premium seat counts only if they still fit, so check your cabins afterwards. This cannot be undone.`, confirmLabel: cost ? `Pay ${money(cost)}` : 'Upgrade' }))) return;
    setPol(store, 'premiumGen', lv);
  };
  const gen = pol.premiumGen || 1;
  return html`<div class="grid">
    <div class="c8 stack">
      <${Panel} title="Onboard product" tip=${gloss('product')} sub="what a passenger gets, and what it costs you per passenger">
        <div class="rc-ctl">
          <div class="col">
            <${Toggle} label="Serve meals" tip=${tip('Meals', 'On: a meal on every flight longer than the threshold below (it starts at 2 hours). Off: no meals and no meal credit in the service score.', ['Cost per passenger', `${usd((6.5 + 1.9 * avgBlock) * c, 2)} on a ${num(avgBlock, 1)} h flight`], ['Service score', 'up to +1.30'], NOTE_POLICY)} checked=${mealHrs < 50} onChange=${(v) => { const x = v ? 2 : 99; setMealHrs(x); setPol(store, 'mealHrs', x); }} />
            ${mealHrs < 50 && html`<${PolicySlider} store=${store} k="mealHrs" tip=${tip('Meal threshold', 'Flights with a longer block time than this get a meal; shorter ones do not.', 'Lower feeds more passengers: more cost and more service score (full credit when every flight over 1 hour is fed, none from 5½ hours).', ['Routes fed, in force', `${meals0} of ${rts.length}`], NOTE_POLICY)} label="Meals on flights longer than" value=${Math.min(8, P0.mealHrs ?? 2)} min=${L.mealHrs?.[0] ?? 0.5} max=${8} step=${0.25} format=${hours} onLive=${setMealHrs} ticks=${['every flight', 'long haul only']} />`}
          </div>
          <div class="side">
            <${Fx} label="Routes that get a meal" value=${`${meals} of ${rts.length}`} was=${`${meals0} of ${rts.length}`} note=${`A meal costs ${usd((6.5 + 1.9 * avgBlock) * c, 2)} per passenger on your average ${num(avgBlock, 1)}-hour flight (${usd(6.5 * c, 2)} + ${usd(1.9 * c, 2)} per hour).`} />
            <${Fx} label="Onboard service cost a month" value=${money(est(m1))} was=${money(est(m0))} note=${last ? `From last month's ${num(paxAll)} passengers.` : 'Estimated once passengers have flown.'} />
            <${Fx} label="Service score from meals" value=${`+${num(parts.meals, 2)}`} was=${`+${num(policy.serviceParts(P0).meals, 2)}`} note="Full credit (1.30) when every flight over an hour is fed, none when the threshold is 5½ hours or more." />
          </div>
        </div>
        <div class="rc-ctl">
          <div class="col">
            <${Toggle} label="Complimentary drinks" tip=${tip('Complimentary drinks', 'On: drinks are free on every flight. Off: nothing is poured free; sell food and drink instead under Fees and extras.', ['Cost per passenger', `${usd((0.9 + 0.35 * avgBlock) * c, 2)} on a ${num(avgBlock, 1)} h flight`], ['Service score', '+0.40'], NOTE_POLICY)} checked=${!!P0.drinks} onChange=${(v) => setPol(store, 'drinks', v)} />
          </div>
          <div class="side">
            <${Fx} label="Drinks" value=${P0.drinks ? `${usd((0.9 + 0.35 * avgBlock) * c, 2)} per passenger` : (pol.onboard || 0) > 0 ? 'sold on board' : 'none served'} note=${`${usd(0.9 * c, 2)} + ${usd(0.35 * c, 2)} per hour, for +0.40 on the service score. About ${money(sum(rts, (x) => x.pax * (0.9 + 0.35 * x.block)) * c)} a month on last month's traffic.`} />
          </div>
        </div>
        <div class="rc-ctl">
          <div>
            <${PolicySlider} store=${store} k="crew" tip=${tip('Cabin crew per 50 seats', 'Flight attendants on each flight: seats ÷ 50 × this number, rounded up. 1.00 is the legal minimum.', 'More crew costs more block-hour pay and lifts the service score by 0.75 × √(crew − 1): the first extra attendant counts most.', ['In force', (P0.crew ?? 1).toFixed(2)], ['Service score from crew', `+${num(policy.serviceParts(P0).crew, 2)}`], NOTE_POLICY)} label="Cabin crew per 50 seats" value=${P0.crew ?? 1} min=${L.crew?.[0] ?? 1} max=${L.crew?.[1] ?? 2} step=${0.05} format=${(v) => v.toFixed(2)} onLive=${setCrew} ticks=${['legal minimum', 'lavish']} />
          </div>
          <div class="side">
            <${Fx} label="Flight attendants per flight" value=${types.slice(0, 4).map((e) => `${e.model} ${policy.cabinCrewFor(crew, e.seats)}`).join(' · ') || '—'} was=${Math.abs(crew - (P0.crew ?? 1)) > 1e-9 ? types.slice(0, 4).map((e) => policy.cabinCrewFor(P0.crew ?? 1, e.seats)).join(' · ') : undefined} note="Rounded up per aircraft: seats ÷ 50 × this number." />
            <${Fx} label="Cabin crew hours" value=${fa0 > 0 ? pct(fa1 / fa0 - 1, 0, { sign: true }) : '—'} tone=${fa1 > fa0 ? 'neg' : fa1 < fa0 ? 'pos' : ''} note=${`Against today's timetable. An attendant costs about ${usd(K.cabinPerHr * c)} a block hour before your Cabin & Ground wage index (${num(me.labor?.staff?.wage, 2)}).`} />
            <${Fx} label="Service score from crew" value=${`+${num(parts.crew, 2)}`} was=${`+${num(policy.serviceParts(P0).crew, 2)}`} note="0.75 × √(crew − 1): the first extra attendant counts most." />
          </div>
        </div>
        <div class="rc-ctl">
          <div class="col">
            <${Select} label="In-flight entertainment" tip=${tip('In-flight entertainment', 'Each level adds 0.30 to the service score and costs per passenger-hour flown.', ['Fitting one level', `${money(0.35e6 * cpiNow)} per aircraft`], ['Your fleet, one level', money(0.35e6 * cpiNow * (me.fleet || []).length)], ['Running cost per level', `${usd(0.22 * c, 2)} per passenger-hour`], { note: 'Moving up is paid at once and asks first. Moving down costs nothing and refunds nothing. Greyed levels are not invented yet.' })} value=${P0.ife || 0} onChange=${setIfe} options=${ife.map((x, i) => ({ value: i, label: `${x.label}${x.from > 1981 ? ` (from ${x.from})` : ''}`, disabled: g.year < x.from }))} />
            <${Select} label="Premium cabin generation" tip=${tip('Premium cabin generation', 'The seat in First and Business. A newer generation sells premium cabins better on flights over 2½ hours and adds 1.5 to reputation, but each seat takes more floor.', ['Refit', '2% of new price per widebody'], wbFleet.length > 0 && ['Your widebodies', money(sum(wbFleet, (p) => (aircraft(p.model)?.price || 0) * 1e6 * cpiNow * 0.02))], { note: 'Upgrades only: it asks first and cannot be undone. Check your cabin layouts afterwards.' })} value=${gen} onChange=${(v) => v > gen && setGen(v)} options=${gens.map((x, i) => (x ? { value: i, label: `${x.label}${x.from > 1981 ? ` (from ${x.from})` : ''}`, disabled: g.year < x.from || i < gen } : null))}
              hint="Upgrades only. Flat seats take more floor." />
            <${Btn} small=${true} kind="ghost" tip="Open the cabin editor: seats per cabin for each aircraft type" onClick=${() => go('fleet', 'cabins')}>Fleet › Cabins<//>
          </div>
          <div class="side">
            <${Fx} label="Entertainment" value=${ife[P0.ife || 0]?.label || '—'} note=${`+0.30 on the service score per level; ${usd(0.22 * c, 2)} per passenger-hour per level. Fitting a level costs ${money(0.35e6 * cpiNow)} per aircraft (${money(0.35e6 * cpiNow * (me.fleet || []).length)} for your fleet).`} />
            <${Fx} label="Premium cabins" value=${gens[gen]?.label || '—'} note=${`Each generation makes premium cabins sell better on flights over 2½ hours, lifts reputation by 1.5 and widens a widebody Business seat by a quarter of an economy seat. Refit: 2% of new price per widebody${wbFleet.length ? ` (${money(sum(wbFleet, (p) => (aircraft(p.model)?.price || 0) * 1e6 * cpiNow * 0.02))} for yours)` : ''}.`} />
          </div>
        </div>
      <//>
      <${Panel} title="Fees and extras" tip=${gloss('fees')} sub="what you charge on top of the fare, in today's money">
        <div class="rc-cols three mb-3">
          <${Stat} label="Fee revenue per passenger" value=${usd(rev1 * cpiNow, 2)} sub=${feesMoved ? `in force ${usd(rev0 * cpiNow, 2)}` : 'all four together'}
            tip=${tip('Fee revenue per passenger', 'Each fee × the share of passengers who pay it, plus what is sold on board. Booked as “Bag and other fees”.', ...FEE_UI.map(([key, label]) => [label, usd(policy.feeRevenueOne(key, fees1[key]) * cpiNow, 2)]), last?.pax > 0 && last.anc != null && ['Booked last month, per passenger', usd(last.anc / last.pax, 2)])} />
          <${Stat} label="Fee revenue a month" value=${paxMonth ? money(rev1 * cpiNow * paxMonth) : '—'} sub=${paxMonth ? (feesMoved ? `in force ${money(rev0 * cpiNow * paxMonth)}` : `on last month's ${num(paxMonth)} passengers`) : 'once passengers have flown'}
            tip=${tip('Fee revenue a month', 'Revenue per passenger × the passengers you carried last month. A fee that puts travellers off also costs tickets, which this figure does not count.', last?.anc != null && ['Booked last month', money(last.anc)])} />
          <${Stat} label=${biasL < 1 ? 'Fares look cheaper' : 'Fares look dearer'} value=${`${pct(biasL - 1, 1, { sign: true })} leisure · ${pct(biasB - 1, 1, { sign: true })} business`} tone=${biasL > 1.0005 || biasB > 1.0005 ? 'neg' : biasL < 0.9995 ? 'pos' : ''}
            sub=${feesMoved ? `in force ${pct(policy.feeBias(fees0, g.t, 'L') - 1, 1, { sign: true })} · ${pct(policy.feeBias(fees0, g.t, 'B') - 1, 1, { sign: true })}` : `service score ${parts.fees > 0 ? '+' : ''}${num(parts.fees, 2)} from fees`}
            tip=${tip('How your fares look with the fees', 'Travellers add what you charge beyond the going rate to the fare when they compare airlines; where you charge less than the others, your fares look cheaper.', 'A little above the norm is barely noticed; far above it is resented more than in proportion.', ...FEE_UI.filter(([key]) => key !== 'onboard').map(([key, label]) => [label, `${pct(policy.feeBiasOne(key, fees1[key], g.t, 'L'), 1, { sign: true })} · ${pct(policy.feeBiasOne(key, fees1[key], g.t, 'B'), 1, { sign: true })}`]), era > 1 && { note: `Fees are not normal yet in ${g.year}: anything above the norm is resented ${num(era, 1)}× as much as it will be from 2010.` })} />
        </div>
        ${FEE_UI.map(([key, label, zero, lo, hi, step]) => { const v = fees1[key], v0 = fees0[key], f = F[key], max = L[key]?.[1] ?? 0, norm = policy.feeNorm(key, g.t), perPax = policy.feeRevenueOne(key, v) * cpiNow, perPax0 = policy.feeRevenueOne(key, v0) * cpiNow;
          const bL = policy.feeBiasOne(key, v, g.t, 'L'), bB = policy.feeBiasOne(key, v, g.t, 'B'), b0 = policy.feeBiasOne(key, v0, g.t, 'L'), b0B = policy.feeBiasOne(key, v0, g.t, 'B');
          const say = (x) => (x ? `${usd(x * cpiNow, step < 1 ? 2 : 0)} today` : zero), svc = key === 'onboard' ? parts.onboard : -(v / (f?.svc || 1)), svc0 = key === 'onboard' ? parts0.onboard : -(v0 / (f?.svc || 1));
          if (!max || (key !== 'onboard' && !f)) return null; // an older server without this fee
          return html`<div class="rc-ctl" key=${key}>
            <div>
              <${PolicySlider} store=${store} k=${key} tip=${gloss(key, ['In force', say(v0)], NOTE_POLICY)} label=${label} value=${v0} min=${0} max=${max} step=${step} format=${say} onLive=${SET[key]} ticks=${[lo, hi || usd(max * cpiNow, step < 1 ? 2 : 0)]} />
            </div>
            <div class="side">
              <${Fx} label="Revenue a month" value=${paxMonth ? money(perPax * paxMonth) : `${usd(perPax, 2)} a passenger`} was=${paxMonth ? money(perPax0 * paxMonth) : `${usd(perPax0, 2)} a passenger`}
                note=${key === 'onboard' ? (v > 0 ? `${usd(perPax, 2)} per passenger: ${pct(policy.onboardTake(v))} of them buy at this price, 1.2 items each. The dearer the menu the fewer buy; takings are highest near ${usd(9 * cpiNow, 2)}.` : `Nothing is sold. Takings per passenger are highest at an average price near ${usd(9 * cpiNow, 2)}.`)
                  : `${usd(perPax, 2)} per passenger: ${pct(f.take)} of them pay it.`} />
              ${key === 'onboard' ? html`<${Fx} label="How your fares look" value="no effect" note="Travellers do not count the trolley when they compare fares." />`
                : html`<${Fx} label=${bL < 0 ? 'How much cheaper your fares look' : 'How much dearer your fares look'} value=${`${pct(bL, 1, { sign: true })} leisure · ${pct(bB, 1, { sign: true })} business`} was=${Math.abs(v - v0) > 1e-9 ? `${pct(b0, 1, { sign: true })} · ${pct(b0B, 1, { sign: true })}` : undefined} tone=${bL > 0.0005 || bB > 0.0005 ? 'neg' : bL < -0.0005 ? 'pos' : ''}
                  note=${[norm > 0 ? `Other airlines charge about ${usd(norm * cpiNow)} this year: match it and nothing changes, charge less and your fares look cheaper.` : era > 1 ? `Nobody else charges for this yet${key === 'bagFee' ? ' (the industry starts in 2008)' : key === 'seatFee' ? ' (the industry starts in 2009)' : ''}: travellers resent it ${num(era, 1)}× as much as they will once fees are normal.` : 'No other airline charges for this, so every dollar counts against you.',
                    `A little above the norm is barely noticed; ${usd((f.soft || 22) * cpiNow)} above it, each dollar is felt twice as much.`,
                    fare && bL > 0.0005 ? `On your average fare of ${usd(fare)} it looks like ${usd(bL * fare, 2)} more to a leisure traveller, for ${usd(perPax, 2)} earned.` : null].filter(Boolean).join(' ')} />`}
              <${Fx} label="Service score" value=${`${svc > 0 ? '+' : ''}${num(svc, 2)}`} was=${`${svc0 > 0 ? '+' : ''}${num(svc0, 2)}`} tone=${svc < -0.004 ? 'neg' : svc > 0.004 ? 'pos' : ''} note=${key === 'onboard' ? 'Having something to buy on board is worth +0.15, whatever the price.' : `−1 point for every ${usd(f.svc * cpiNow)} charged.`} />
            </div>
          </div>`; })}
        <p class="rc-note mt-3">Fees are set in 2020 dollars and follow prices by themselves, so a fee keeps its weight as the years pass. A small fee is barely noticed and a large one is resented more than in proportion: each has a sweet spot, and it sits lower for an airline that lives on business travellers.</p>
        <${Why} label="formula" title="Fees and extras"><${Formula}>revenue per passenger = fee × share who pay${'\n'}  (${Object.entries(F).map(([, f]) => `${f.label.toLowerCase()} ${pct(f.take)}`).join(', ')})${'\n'}on-board sales = price × 0.5 × e^(−price ÷ 9) × 1.2${'\n'}above the norm: fare looks dearer by gap × k × (1 + gap ÷ ${F.bagFee?.soft || 22}) × era${'\n'}below the norm: cheaper by gap × k × 0.6${'\n'}k leisure / business: ${Object.entries(F).map(([, f]) => `${f.label.toLowerCase()} ${(f.kL * 100).toFixed(2)}% / ${(f.kB * 100).toFixed(2)}%`).join(', ')} per dollar${'\n'}era = ${num(era, 1)} this year (4 until 2004, 1 from 2010)${'\n'}service score: −1 per ${Object.entries(F).map(([, f]) => `${f.svc} (${f.label.toLowerCase()})`).join(', ')} dollars; +0.15 if anything is sold on board${'\n'}(all in 2020 dollars)<//><//>
      <//>
      <${Panel} title="Turn times" tip=${gloss('turn')} sub="minimum scheduled ground time between flights">
        <div class="rc-ctl">
          <div class="col loose">
            <${PolicySlider} store=${store} k="turnNB" tip=${gloss('turn', ['Narrowbody technical minimum', `${T.NB} min`], NOTE_TURN)} label="Narrowbody turn" value=${pol.turnNB ?? 45} min=${L.turnNB?.[0] ?? 22} max=${L.turnNB?.[1] ?? 90} step=${1} format=${(v) => `${v} min`} onLive=${setNb} ticks=${[`technical minimum ${T.NB}`, 'padded']} />
            <${PolicySlider} store=${store} k="turnWB" tip=${gloss('turn', ['Widebody technical minimum', `${T.WB} min`], NOTE_TURN)} label="Widebody turn" value=${pol.turnWB ?? 85} min=${L.turnWB?.[0] ?? 50} max=${L.turnWB?.[1] ?? 150} step=${1} format=${(v) => `${v} min`} onLive=${setWb} ticks=${[`technical minimum ${T.WB}`, 'padded']} />
            <p class="rc-note">Releasing a slider recalculates every timetable; rotations that no longer fit in the day are reported. Flights over 5 hours always get at least ${T.long} minutes.</p>
          </div>
          <div class="side">
            <div class="rc-cols">
              <${CurveChart} title="Narrowbody: effect on on-time" min=${L.turnNB?.[0] ?? 22} max=${L.turnNB?.[1] ?? 90} value=${nb} saved=${pol.turnNB} zero=${true} height=${140} xFormat=${(v) => `${Math.round(v)} min`} yFormat=${(v) => pts(v)} fn=${(x) => 0.7 * policy.turnOne(x - T.NB)} />
              <${CurveChart} title="Widebody: effect on on-time" min=${L.turnWB?.[0] ?? 50} max=${L.turnWB?.[1] ?? 150} value=${wb} saved=${pol.turnWB} zero=${true} height=${140} xFormat=${(v) => `${Math.round(v)} min`} yFormat=${(v) => pts(v)} fn=${(x) => 0.3 * policy.turnOne((x - T.WB) / 1.6)} />
            </div>
            <${Legend2} />
            <${Fx} label="On-time performance from turns" value=${pts(ot)} was=${pts(ot0)} tone=${ot < -0.005 ? 'neg' : ot > 0.005 ? 'pos' : ''} note=${`Added to a base of 80%. You are at ${pct(me.ontime, 1)} overall; each point is worth about ${pct(Math.exp(K.ontimeBeta.biz * 0.01) - 1, 1)} business appeal and 1.2 reputation.`} />
            <${Fx} label="Ground time in turns, per aircraft per day" value=${tNB != null ? `${num((tNB * nb) / 60, 1)} h narrowbody${tWB != null ? ` · ${num((tWB * wb) / 60, 1)} h widebody` : ''}` : '—'}
              was=${tNB != null && (nb !== pol.turnNB || wb !== pol.turnWB) ? `${num((tNB * pol.turnNB) / 60, 1)} h${tWB != null ? ` · ${num((tWB * pol.turnWB) / 60, 1)} h` : ''}` : undefined}
              note=${tNB != null ? `Your scheduled narrowbodies average ${num(tNB, 1)} turns a day. Shorter turns free time for another flight; longer ones can push a rotation past 24 hours.` : 'Shorter turns fit more flying into each aircraft\'s day.'} />
            <${Fx} label="Ramp labor" value=${pct(policy.groundFactor(nb) - 1, 0, { sign: true })} was=${pct(policy.groundFactor(pol.turnNB ?? 45) - 1, 0, { sign: true })} tone=${policy.groundFactor(nb) > 1 ? 'neg' : ''} note="Narrowbody turns under 40 minutes need more hands: up to +12% ground handling at 22 minutes." />
            <${Why} label="formula" title="Turn slack and punctuality"><${Formula}>one(slack) = −3.2 pts × e^(−slack ÷ 11) + 1.2 pts × min(1, slack ÷ 35)${'\n'}effect = 0.7 × one(narrowbody turn − ${T.NB}) + 0.3 × one((widebody turn − ${T.WB}) ÷ 1.6)<//><//>
          </div>
        </div>
      <//>
    </div>
    <div class="c4"><div class="rc-side-sticky stack">
      <${Panel} title="Service score" tip=${gloss('service')} sub="what passengers perceive, 1 to 5">
        <div class="row between"><span class="rc-stat"><span class="v num">${num(score, 2)}</span></span>${Math.abs(score - score0) > 0.004 && html`<span class="muted small num">in force ${num(score0, 2)}</span>`}</div>
        <${Gauge} value=${score} min=${1} max=${5} format=${(v) => num(v, 0)} marks=${[{ at: K.allianceMinService, label: 'alliance 2.6' }, { at: 3, label: '' }]} compare=${Math.abs(score - score0) > 0.004 ? { at: score0, label: 'in force' } : null} label="Service score" />
        <div class="mt-3"><${Waterfall} share=${false} table=${false} format=${(v) => num(v, 2)} steps=${[{ label: 'Basics', value: parts.base, total: true }, { label: 'Meals', value: parts.meals }, { label: 'Drinks', value: parts.drinks }, { label: 'Cabin crew', value: parts.crew }, { label: 'Entertainment', value: parts.ife }, parts.bag ? { label: 'Bag fee', value: parts.bag } : null, parts.seat ? { label: 'Seat-selection fee', value: parts.seat } : null, parts.carryOn ? { label: 'Carry-on fee', value: parts.carryOn } : null, parts.onboard ? { label: 'On-board sales', value: parts.onboard } : null, { label: 'Service score', value: score, total: true }].filter(Boolean)} /></div>
        <div class="mt-3">
          <${Fx} label="Business travellers' appeal, against a 3.0 airline" value=${pct(Math.exp(K.serviceBeta.biz * (score - 3)) - 1, 1, { sign: true })} />
          <${Fx} label="Leisure travellers' appeal" value=${pct(Math.exp(K.serviceBeta.leis * (score - 3)) - 1, 1, { sign: true })} />
          <${Fx} label="Pull on reputation" value=${`${score >= 3 ? '+' : '−'}${num(Math.abs(7 * (score - 3)), 1)}`} note="Reputation drifts toward 50 plus 7 per point of service above 3 (with on-time, morale, fleet age and lounges)." />
        </div>
        <${Why} label="formula" title="Service score"><${Formula}>1.2${'\n'}+ 1.3 × clamp(1 − (meal threshold − 1 h) ÷ 4.5, 0, 1)${'\n'}+ 0.4 if drinks are free${'\n'}+ 0.75 × √(crew per 50 seats − 1)${'\n'}+ 0.3 × entertainment level${'\n'}− ${Object.entries(F).map(([, f]) => `${f.label.toLowerCase()} fee ÷ ${f.svc}`).join(' − ')} (2020 dollars)${'\n'}+ 0.15 if food and drink are sold on board${'\n'}kept between 1 and 5<//><//>
      <//>
    </div></div>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// loyalty and card
// ---------------------------------------------------------------------------------------------------
function Loyalty({ store }) {
  const st = store.game, me = store.me, S = store.staticData, pol = me.pol || {}, g = st.game, last = lastOf(me);
  const R = S?.history?.regulation || {}, from = ymT(R.ffpFrom || '1981-05'), max = S?.limits?.ffpPct?.[1] ?? 0.04;
  const [x, setX] = useLive(pol.ffpPct || 0);
  const tickets = last ? (last.paxRev || 0) + (last.prem || 0) : 0;
  const age = (v) => (v > 0 ? (me.ffp?.since != null && (pol.ffpPct || 0) > 0 ? clamp((g.t - me.ffp.since) / 24, 0.2, 1) : 0.2) : 0);
  const lfCap = st.world?.rm?.lf || 0.8;
  const era = clamp(0.012 + (g.year - 1987) * 0.0018, 0.012, 0.075), cardFrom = R.cobrandFrom || 1987;
  const cardMult = (v) => clamp(v / 0.018, 0.6, 1.4) * (me.hasLounge ? 1.15 : 1);
  const offers = me.cardOffers || [];
  const take = async (o) => { if (await confirmDialog({ title: `Sign the card deal: ${o.label}?`, text: `${o.text} The deal runs ${o.term / 12} years and cannot be renegotiated before it ends.`, confirmLabel: 'Sign' })) store.act({ type: 'card', option: o.id }); };
  return html`<div class="stack">
    <${Panel} title="Frequent-flyer programme" tip=${gloss('ffp')} sub="what you spend on miles and status, as a share of ticket revenue">
      ${g.t < from ? html`<${EmptyState} title=${`Frequent-flyer programmes arrive in ${dateOf(from)}`} text="Until then nobody has thought of it." />` : html`<div class="rc-ctl">
        <div>
          <${PolicySlider} store=${store} k="ffpPct" tip=${gloss('ffp', ['Cost last month', last ? money(tickets * (pol.ffpPct || 0)) : null], NOTE_POLICY)} label="Programme spend" value=${pol.ffpPct || 0} min=${0} max=${max} step=${0.001} format=${(v) => pct(v, 1)} onLive=${setX} ticks=${['no programme', 'the most generous']} />
          <div class="rc-cols mt-3">
            <${CurveChart} title="Pull on travellers" min=${0} max=${max} value=${x} saved=${pol.ffpPct || 0} zero=${true} height=${150} xFormat=${(v) => pct(v, 1)} yFormat=${(v) => num(v, 2)} fn=${policy.ffpPull} refs=${[{ x: 0.012, label: 'card deals from 1.2%' }]} />
            <${CurveChart} title="Seats taken by award travel" min=${0} max=${max} value=${x} saved=${pol.ffpPct || 0} zero=${true} height=${150} xFormat=${(v) => pct(v, 1)} yFormat=${(v) => pct(v, 1)} fn=${policy.ffpAward} series=${[{ name: 'Award seats', fn: policy.ffpAward, color: 'var(--s2)' }]} />
          </div>
          <${Legend2} />
        </div>
        <div class="side">
          <${Fx} label="Cost a month" value=${money(tickets * x)} was=${money(tickets * (pol.ffpPct || 0))} note=${last ? `${pct(x, 1)} of ${money(tickets)} ticket revenue last month. Booked under overhead.` : 'A share of ticket revenue once you fly.'} />
          <${Fx} label="Pull strength" value=${num(policy.ffpPull(x), 2)} was=${num(policy.ffpPull(pol.ffpPct || 0), 2)} bar=${policy.ffpPull(x)} max=${1.45}
            note=${`The first dollars count most: half the maximum by 1.0%. A programme takes two years to mature${(pol.ffpPct || 0) > 0 && me.ffp?.since != null ? `; yours is at ${pct(age(1))} (since ${dateOf(me.ffp.since)})` : ''}.`} />
          <${Fx} label="A business traveller in a city where you fly half the departures" value=${pct(Math.exp(K.loyaltyBeta * policy.ffpPull(x) * age(x || 0.001) * 0.5) - 1, 0, { sign: true })} note="Loyalty works where you are big: the pull is multiplied by your share of departures in the traveller's home metro. Leisure travellers feel 35% of it." />
          <${Fx} label="Highest load factor you can sell" value=${pct(lfCap * (1 - policy.ffpAward(x) * age(x || 0.001)), 1)} was=${pct(lfCap * (1 - policy.ffpAward(pol.ffpPct || 0) * age(pol.ffpPct || 0)), 1)} note=${`Award passengers take ${pct(policy.ffpAward(x), 1)} of the seats on every flight, lowering the era's ${pct(lfCap)} ceiling.`} />
          <${Why} label="formula" title="Loyalty"><${Formula}>pull = 1.45 × (1 − e^(−spend ÷ 1.5%))${'\n'}award seats = spend × 1.4${'\n'}appeal (business) = 1.6 × pull × maturity × your share of departures in the home metro${'\n'}maturity = months since launch ÷ 24 (0.2 to 1)<//><//>
        </div>
      </div>`}
    <//>
    <${Panel} title="Co-brand credit card" tip=${gloss('card')} sub="a bank pays you for the miles its cardholders earn">
      ${me.card ? html`<div class="rc-cols">
          <${Stat} label="Deal in force" value=${`${pct(me.card.rate)} of the standard rate`} sub=${`until ${deadlineLabel(me.card.endT, st)}`}
            tip=${tip('Deal in force', 'Every month the bank pays ticket revenue × the standard rate × this deal’s rate × your programme multiplier.', ['Ends', deadlineLabel(me.card.endT, st)], { note: 'It cannot be renegotiated or cancelled before it ends; new offers come after that.' })} />
          <${Stat} label="Card income last month" value=${money(last?.card || 0)} sub=${`standard rate today ${pct(era, 1)} of ticket revenue`}
            tip=${tip('Card income', 'What the bank paid last month. The standard rate rises every year, to 7.5% of ticket revenue in the 2020s.', ['Standard rate today', pct(era, 1)], ['Your deal pays', `${pct(me.card.rate)} of it`])} />
          <${Stat} label="Programme multiplier" value=${times(cardMult(pol.ffpPct || 0))} sub=${`${pct(pol.ffpPct || 0, 1)} spend${me.hasLounge ? ' · lounges ×1.15' : ' · no lounge yet (×1.15 with one)'}`}
            tip=${tip('Programme multiplier', 'Scales card income with your loyalty spend: ×0.6 at 1.1%, ×1.0 at 1.8%, ×1.4 from 2.5%. A lounge anywhere adds 15%.', (pol.ffpPct || 0) < 0.012 ? { warn: 'Under 1.2% programme spend the card pays nothing.' } : null)} />
        </div>
        ${(pol.ffpPct || 0) < 0.012 && html`<div class="banner warn mt-3"><span class="ico">!</span><div>The card pays nothing while programme spend is under 1.2%.</div></div>`}`
      : offers.length ? html`<div class="cards">${offers.map((o) => html`<div class="card" key=${o.id}><h3>${o.label}</h3><p class="dim small">${o.text}</p>
          <dl class="dl mt-2"><dt data-tip="Cash the bank pays on signing">Up front</dt><dd>${o.bonus ? money(o.bonus) : '—'}</dd><dt data-tip=${`Share of the standard rate this deal pays for its whole term. The standard rate is ${pct(era, 1)} of ticket revenue today and rises every year.`}>Rate</dt><dd>${pct(o.rate)} of standard</dd>
            <dt data-tip=${`How long the deal binds you: ${plural('month', o.term)} · ${realTimeFor(o.term, st)}. It cannot be renegotiated or cancelled before it ends.`}>Term</dt><dd>${o.term / 12} years</dd><dt data-tip="Last month’s ticket revenue × today’s standard rate × this deal’s rate × your programme multiplier">At today's revenue</dt><dd>≈ ${money(tickets * era * o.rate * cardMult(pol.ffpPct || 0))} a month</dd></dl>
          <div class="mt-2"><${Btn} kind="primary" small=${true} tip=${tip(`Sign: ${o.label}`, `${o.term / 12} years at ${pct(o.rate)} of the standard rate${o.bonus ? `, ${money(o.bonus)} paid now` : ''}.`, { note: 'Asks first. Once signed it cannot be renegotiated or cancelled before it ends.' })} onClick=${() => take(o)}>Sign this deal<//></div></div>`)}</div>
          <p class="rc-note mt-3">The standard rate is ${pct(era, 1)} of ticket revenue today and rises every year to 7.5% in the 2020s, so a long deal at a reduced rate gets dearer with time. Income scales with programme spend (×0.6 at 1.1%, ×1.4 at 2.5% and above) and is 15% higher once you have a lounge.</p>`
      : html`<${EmptyState} title="No card offers" text=${g.year < cardFrom ? `Banks start offering co-brand cards in ${cardFrom}.` : (pol.ffpPct || 0) < 0.012 ? `Banks want a real programme behind the card: raise programme spend to at least 1.2% (now ${pct(pol.ffpPct || 0, 1)}).` : 'Offers arrive with the next month.'} />`}
    <//>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// lounges
// ---------------------------------------------------------------------------------------------------
function LoungeRow({ store, id, st: s, bizDay, c, cpiNow }) {
  const a = airport(id), cur = s?.lounge || 0;
  const [seats, setSeats] = useLive(cur);
  const need = policy.loungeNeed(bizDay), fit = policy.loungeFit(seats, bizDay);
  const add = Math.max(0, seats - cur), fitOut = add * (store.staticData?.params?.loungeSeat || 1000) * 9 * (a?.cost || 1) * cpiNow;
  const monthly = seats * (store.staticData?.params?.loungeSeat || 1000) * (a?.cost || 1) * c;
  return html`<tr>
    <td><span class="code" title=${apCodeAlt(id) || undefined}>${apCode(id)}</span> <span class="dim">${a?.city}</span></td>
    <td>${s?.type === 'hub' ? html`<${Badge} kind="accent" tip=${gloss('hub')}>hub<//>` : s?.type === 'focus' ? html`<${Badge} kind="info" tip=${gloss('focus')}>focus<//>` : html`<span class="muted" data-tip=${gloss('station')}>station</span>`}</td>
    <td class="r">${num(bizDay)}</td>
    <td class="r">${num(Math.ceil(need))}</td>
    <td class="r"><${NumberField} small=${true} width=${96} value=${seats} min=${0} max=${800} step=${10} onChange=${setSeats} unit="seats"
      tip=${tip('Lounge seats', 'Type the size you want, then press the button at the end of the row. Nothing changes until you do.', ['Right size here', `${num(Math.ceil(need))} seats`], ['Built now', `${num(cur)} seats`])} /></td>
    <td><span class="rc-lf" title=${`Fit ${pct(fit)}: seats ÷ right size, at most 100%`}><span class="b"><i style=${{ width: fit * 100 + '%' }}></i></span><span class="t">${pct(fit)}</span></span></td>
    <td class="r">${seats ? money(monthly) : '—'}</td>
    <td class="r">${pct(Math.exp(0.09 * fit) - 1, 1, { sign: true })}</td>
    <td class="r">${seats !== cur ? html`<${Btn} small=${true} kind="primary" tipPos="left"
      tip=${seats === 0 ? tip('Close the lounge', `Ends its ${money(cur * (store.staticData?.params?.loungeSeat || 1000) * (a?.cost || 1) * c)} monthly cost and its business appeal at ${apCode(id)}.`, { note: 'The fit-out is not refunded; rebuilding pays it again.' })
        : add ? tip(`Build ${num(add)} more seats`, ['Fit-out, paid now', money(fitOut)], ['Running cost afterwards', `${money(monthly)} a month`], ['Fit afterwards', pct(fit)], { note: 'Shrinking or closing later refunds nothing.' })
        : tip('Shrink the lounge', ['Running cost afterwards', `${money(monthly)} a month`], ['Fit afterwards', pct(fit)], { note: 'The fit-out already paid is not refunded.' })}
      onClick=${() => store.act({ type: 'lounge', ap: id, seats })}>${seats === 0 ? 'Close' : add ? `Build · ${money(fitOut)}` : 'Shrink'}<//>` : ''}</td>
  </tr>`;
}
function Lounges({ store }) {
  const st = store.game, me = store.me, S = store.staticData, g = st.game;
  const cpiNow = st.world?.cpi || 1, c = cpiNow * prodIdx(g.t);
  const [extra, setExtra] = useState(null);
  const biz = useMemo(() => { const m = {}; for (const r of me.routes || []) if (r.stat?.paxB) for (const e of [r.a, r.b]) m[e] = (m[e] || 0) + r.stat.paxB / 2 / 30.4; return m; }, [me.routes]);
  const ids = Object.entries(me.stations || {}).filter(([id, s]) => s.type !== 'station' || s.lounge > 0 || id === extra).sort((x, y) => (biz[y[0]] || 0) - (biz[x[0]] || 0)).map(([id]) => id);
  const total = sum(ids, (id) => (me.stations[id].lounge || 0) * (S?.params?.loungeSeat || 1000) * (airport(id)?.cost || 1) * c);
  const others = useMemo(() => new Set(Object.keys(me.stations || {}).filter((id) => !ids.includes(id))), [me.stations, ids.join()]);
  return html`<div class="grid">
    <div class="c8"><${Panel} title="Lounges" tip=${gloss('lounge')} sub=${`${plural('lounge', ids.filter((id) => me.stations[id].lounge > 0).length)} · ${money(total)} a month`} flush=${true}>
      ${ids.length === 0 ? html`<${EmptyState} title="No hubs or focus cities yet" text="Lounges are built per airport. Designate a hub on the Network screen, or add a lounge at any station below." />` : html`<div class="table-wrap"><table class="dt roomy">
        <thead><tr><th>Airport</th><th title="Hub, focus city or ordinary station. A lounge can be built at any airport you serve.">Station</th><th class="r" title="Your business passengers through this airport per day, last month">Business pax / day</th><th class="r" title="Seats that fully serve that traffic: max(20, business passengers a day ÷ 22)">Right size</th><th class="r" title="Seats in the lounge. Type the size you want; the button at the end of the row then builds, shrinks or closes it.">Lounge</th><th title="Seats ÷ right size, at most 100%. Business appeal is in proportion to fit; seats beyond the right size add cost and nothing else.">Fit</th><th class="r" title="Seats × the monthly cost per seat × the airport's cost level. Booked under overhead.">Cost a month</th><th class="r" title="Appeal to business travellers on flights touching this airport">Business appeal</th><th></th></tr></thead>
        <tbody>${ids.map((id) => html`<${LoungeRow} key=${id} store=${store} id=${id} st=${me.stations[id]} bizDay=${Math.round(biz[id] || 0)} c=${c} cpiNow=${cpiNow} />`)}</tbody></table></div>`}
      <div class="rc-bar" style="border-bottom:0;border-top:1px solid var(--border)">
        <span class="small dim" data-tip="Pick any station you serve to add its row to the table, then type a size and press Build. Picking alone costs nothing.">Add a lounge at another station</span>
        <span style="width:240px"><${AirportPicker} small=${true} value=${null} filter=${useMemo(() => (a) => others.has(a.id), [others])} onChange=${(id) => id && setExtra(id)} placeholder="One of your stations" /></span>
      </div>
    <//></div>
    <div class="c4"><${Panel} title="What a lounge does">
      <${Fx} label="Business appeal at that airport" value="up to +9.4%" note="In proportion to fit: a lounge half the right size gives half the benefit; one twice the size gives no more than a full fit." />
      <${Fx} label="Reputation" value=${me.hasLounge ? '+2 (you have one)' : '+2 with any lounge'} />
      <${Fx} label="Co-brand card income" value="×1.15" note="Cardholders value access." />
      <${Fx} label="Alliances" value=${me.hasLounge ? 'requirement met' : 'required to join'} />
      <${Fx} label="Cost" value=${`${usd((S?.params?.loungeSeat || 1000) * c)} a seat a month`} note=${`Times the airport's cost level. Fitting out a new seat costs nine months of that, once (${usd((S?.params?.loungeSeat || 1000) * 9 * cpiNow)} at an average airport). Shrinking refunds nothing.`} />
      <${Why} label="formula" title="Lounge fit"><${Formula}>right size = max(20, business passengers a day ÷ 22)${'\n'}fit = min(1, seats ÷ right size)${'\n'}business appeal at the airport = e^(0.09 × fit) − 1<//><//>
    <//></div>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// maintenance
// ---------------------------------------------------------------------------------------------------
function Maintenance({ store }) {
  const st = store.game, me = store.me, S = store.staticData, pol = me.pol || {}, last = lastOf(me);
  const [lo, hi] = S?.limits?.maintPct || [0.8, 1.25];
  const m0 = pol.maintPct ?? 1;
  const [m, setM] = useLive(m0);
  const fleet = me.fleet || [], age = fleet.length ? sum(fleet, (p) => p.age || 0) / fleet.length : 0;
  const pMonth = (x) => 0.0012 * policy.maintIncident(x) * (1 + Math.max(0, age - 14) * 0.08) * Math.min(1, (last?.bh || 0) / 20000);
  const pYear = (x) => 1 - Math.pow(1 - pMonth(x), 12);
  const cpiNow = st.world?.cpi || 1, c = cpiNow * prodIdx(st.game.t);
  return html`<${Panel} title="Maintenance spend" tip=${gloss('maint')} sub="against the manufacturer's programme (100%)">
    <div class="rc-ctl">
      <div>
        <${PolicySlider} store=${store} k="maintPct" tip=${gloss('maint', ['In force', pct(m0)], NOTE_POLICY)} label="Spend" value=${m0} min=${lo} max=${hi} step=${0.01} format=${(v) => pct(v)} onLive=${setM} ticks=${['bare legal minimum', 'gold-plated']} />
        <div class="mt-3">
          <${Fx} label="Maintenance cost a month" value=${last ? money((last.maint * m) / m0) : times(m)} was=${last ? money(last.maint) : times(m0)} note="Line maintenance scales one for one with the setting. Heavy checks (4.5% of new price every 6–8 years) are not affected." />
          <${Fx} label="On-time performance" value=${pts(policy.maintReliab(m))} was=${pts(policy.maintReliab(m0))} tone=${policy.maintReliab(m) < 0 ? 'neg' : policy.maintReliab(m) > 0 ? 'pos' : ''} note="Skimping costs three times what extra spending buys." />
          <${Fx} label="Flights completed" value=${pts(policy.maintCompletion(m), 2)} was=${pts(policy.maintCompletion(m0), 2)} tone=${policy.maintCompletion(m) < 0 ? 'neg' : ''} note="Below 100% some flights cancel for technical reasons." />
          <${Fx} label="Chance of a regulator's finding within a year" value=${last ? pct(pYear(m), 1) : `${times(policy.maintIncident(m), 2)} the base risk`} was=${last ? pct(pYear(m0), 1) : undefined} tone=${m < 1 ? 'neg' : ''} note=${`For your fleet: ${num(last?.bh || 0)} block hours a month, average age ${num(age, 1)} years (risk grows 8% per year of average age over 14).`} />
          <${Fx} label="Resale value of your aircraft" value=${pct(policy.maintResale(m) - 1, 1, { sign: true })} was=${pct(policy.maintResale(m0) - 1, 1, { sign: true })} />
        </div>
      </div>
      <div class="side">
        <div class="rc-cols three">
          <${CurveChart} title="Cost" min=${lo} max=${hi} value=${m} saved=${m0} height=${150} xFormat=${(v) => pct(v)} yFormat=${(v) => times(v)} fn=${(x) => x} refs=${[{ x: 1, label: 'programme' }]} />
          <${CurveChart} title="On-time" min=${lo} max=${hi} value=${m} saved=${m0} zero=${true} height=${150} xFormat=${(v) => pct(v)} yFormat=${(v) => pts(v, 0)} fn=${policy.maintReliab} series=${[{ name: 'On-time', fn: policy.maintReliab, color: 'var(--s3)' }]} refs=${[{ x: 1, label: '' }]} />
          <${CurveChart} title="Finding risk" min=${lo} max=${hi} value=${m} saved=${m0} zero=${true} height=${150} xFormat=${(v) => pct(v)} yFormat=${(v) => times(v, 1)} fn=${policy.maintIncident} series=${[{ name: 'Finding risk', fn: policy.maintIncident, color: 'var(--s2)' }]} refs=${[{ x: 1, label: '' }]} />
        </div>
        <${Legend2} />
        <div class="banner mt-3"><span class="ico">!</span><div><b>What a finding does.</b> The regulator fines the airline ${money(2e6 * c)}–${money(8e6 * c)}, reputation drops 5 points at once, and the oldest third of your oldest aircraft type is pulled for inspection the following month. Idle sister ships cover them; without spares those flights are cancelled.</div></div>
        <${Why} label="formula" title="Maintenance spend m (0.80 to 1.25)"><${Formula}>cost = programme cost × m${'\n'}on-time = (m − 1) × 0.30 below 100%, × 0.10 above${'\n'}completion = (m − 1) × 0.12 below 100%${'\n'}finding risk = base × e^(−7 × (m − 1))${'\n'}base = 0.12% a month for 20,000 block hours${'\n'}resale = 1 + (m − 1) × 0.30<//><//>
      </div>
    </div>
  <//>`;
}

// ---------------------------------------------------------------------------------------------------
// fuel hedging
// ---------------------------------------------------------------------------------------------------
function Fuel({ store }) {
  const st = store.game, me = store.me, S = store.staticData, g = st.game, last = lastOf(me);
  const from = S?.history?.regulation?.hedgingFrom || 1989, maxPct = S?.limits?.hedgePct?.[1] ?? 0.5;
  const hedge = me.pol?.hedge && g.t < me.pol.hedge.untilT ? me.pol.hedge : null;
  const [share, setShare] = useState(hedge?.pct ?? 0.25), [months, setMonths] = useState(12);
  const spot = st.world?.fuel, price = spot * (1.02 + 0.002 * months);
  const gal = last?.fuelGal || 0;
  const hist = S?.history?.fuel || {};
  const years = Object.keys(hist).map(Number).filter((y) => y < g.year && y >= Math.max(1981, g.year - 20)).sort((a, b) => a - b); // completed years only: the future is not known
  const series = [{ name: 'Jet fuel, yearly average', data: [...years.map((y) => hist[y]), spot] }];
  if (hedge) series.push({ name: 'Your hedge', data: [...years.map(() => null).slice(0, -1), hedge.price, hedge.price], dashed: true, color: 'var(--s2)' });
  const lower = hedge && share < hedge.pct;
  return html`<div class="grid">
    <div class="c7"><${Panel} title="Fuel hedging" tip=${gloss('hedge')} sub="lock a price for part of your fuel">
      ${g.year < from ? html`<${EmptyState} title=${`Fuel hedging becomes available in ${from}`} text=${`Until then you pay the spot price, ${usd(spot, 2)} a gallon today.`} />` : html`<div class="rc-ctl" style="grid-template-columns:1fr 1fr">
        <div class="col loose">
          <${SliderField} label="Share of fuel to hedge" tip=${tip('Share of fuel to hedge', 'The part of your mainline fuel bought at the locked price; the rest pays spot. Regional partners’ fuel is never covered.', ['Most you may hedge', pct(maxPct)], hedge && ['Hedged now', `${pct(hedge.pct)} until ${dateOf(hedge.untilT)}`], { note: 'Nothing is bought until you press the button.' })} value=${share} min=${0} max=${maxPct} step=${0.05} format=${(v) => pct(v)} onInput=${setShare} onCommit=${setShare} ticks=${['none', pct(maxPct)]} />
          <${SliderField} label="For how long" tip=${tip('Hedge length', 'Months the price is locked for. Each month adds 0.2% to the locked price, on top of a 2% premium.', ['Locked price at this length', `${usd(price, 3)} a gallon`], { note: 'A hedge runs to its end date: it cannot be cancelled or shortened.' })} value=${months} min=${3} max=${24} step=${1} format=${(v) => `${v} months · ${realTimeFor(v, st)}`} onInput=${setMonths} onCommit=${setMonths} ticks=${['3 months', '2 years']} />
          <div class="row"><${Btn} kind="primary" disabled=${!(share > 0) || lower}
            tip=${!(share > 0) ? tip(null, { warn: 'Choose a share above 0% first.' }) : lower ? tip(null, { warn: `An existing hedge cannot be reduced: cover at least ${pct(hedge.pct)}.` })
              : tip(hedge ? 'Replace the hedge' : 'Buy the hedge', `Locks ${usd(price, 3)} a gallon on ${pct(share)} of mainline fuel for ${plural('month', months)} (${realTimeFor(months, st)}).`, hedge && `It replaces the hedge at ${usd(hedge.price, 3)}.`, { note: 'Cannot be cancelled or reduced before it ends. It gains if fuel rises and loses if fuel falls.' })}
            onClick=${() => store.act({ type: 'hedge', pct: share, months })}>${hedge ? 'Replace the hedge' : 'Hedge'}<//></div>
          ${lower && html`<p class="muted small">An existing hedge runs to its end date: the new one must cover at least ${pct(hedge.pct)}.</p>`}
        </div>
        <div class="side">
          <${Fx} label="Price you lock" value=${`${usd(price, 3)} a gallon`} note=${`Spot ${usd(spot, 3)} plus ${pct(price / spot - 1, 1)}: 2% and 0.2% for each month.`} />
          <${Fx} label="Gallons covered a month" value=${gal ? num(gal * share) : '—'} note=${gal ? `Of ${num(gal)} burned last month (${money(last.fuel)}).` : undefined} />
          <${Fx} label="If fuel rises 25%" value=${gal ? `${money(gal * share * (spot * 1.25 - price), { sign: true })} a month` : '—'} tone="pos" note="Against being unhedged." />
          <${Fx} label="If fuel falls 25%" value=${gal ? `${money(gal * share * (spot * 0.75 - price), { sign: true })} a month` : '—'} tone="neg" />
          <p class="rc-note mt-2">Regional partners buy their own fuel at spot and pass it through, so hedges cover mainline flying only.</p>
        </div>
      </div>`}
    <//></div>
    <div class="c5 stack">
      <${Panel} title="Position">
        <div class="rc-cols">
          <${Stat} label="Spot price" value=${`${usd(spot, 2)}/gal`} sub=${st.game.date} tip="Today's market price of jet fuel: what every unhedged gallon costs you." />
          <${Stat} label="Hedged" value=${hedge ? pct(hedge.pct) : 'nothing'} sub=${hedge ? `at ${usd(hedge.price, 2)} until ${deadlineLabel(hedge.untilT, st)}` : 'you pay spot'} tip=${gloss('hedge')} />
          <${Stat} label="You pay on average" value=${`${usd(hedge ? hedge.pct * hedge.price + (1 - hedge.pct) * spot : spot, 2)}/gal`} sub=${last ? `fuel was ${pct(last.fuel / Math.max(1, last.rev - last.net))} of costs last month` : undefined} tip="Hedged share × the locked price + the rest × the spot price." />
        </div>
      <//>
      <${Panel} title="Jet fuel price" sub="dollars a gallon, to date" tip="Yearly averages of the years already played and today's price; the dashed line is your hedge. Future prices are not known."><${LineChart} height=${190} series=${series} labels=${[...years.map(String), 'now']} format=${(v) => usd(v, 2)} zero=${true} /><//>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// regional
// ---------------------------------------------------------------------------------------------------
function Regional({ store }) {
  const st = store.game, me = store.me, S = store.staticData, g = st.game, last = lastOf(me);
  const cpiNow = st.world?.cpi || 1, c = cpiNow * prodIdx(g.t), owned = !!me.pol?.regionalOwned;
  const routes = (me.routes || []).filter((r) => r.reg?.length), weekly = sum(routes, (r) => sum(r.reg, (x) => x.freq));
  const pilots = me.labor?.pilots || {}, scope = S?.scope?.[pilots.scope ?? 0];
  const share = last?.bh ? (last.regBH || 0) / last.bh : 0;
  const saving = (last?.regional || 0) * (owned ? 1 / K.regionalOwnedDisc - 1 : 1 - K.regionalOwnedDisc);
  const flip = async () => {
    if (!owned && !(await confirmDialog({ title: 'Set up a wholly-owned regional subsidiary?', text: `Setting it up costs ${money(K.regionalOwnedSetup * cpiNow)} now and ${money(K.regionalOwnedFixed * c)} a month in overhead. Its rate per block hour is ${pct(1 - K.regionalOwnedDisc)} lower than contract carriers'${last?.regional ? ` (about ${money(saving)} a month on last month's flying)` : ''}, but it stops flying when your pilots strike.`, confirmLabel: `Pay ${money(K.regionalOwnedSetup * cpiNow)}` }))) return;
    if (owned && !(await confirmDialog({ title: 'Return regional flying to contract carriers?', text: 'The set-up cost is not refunded. Contract carriers charge the full rate and keep flying through your strikes.', confirmLabel: 'Switch to contract carriers' }))) return;
    setPol(store, 'regionalOwned', !owned);
  };
  return html`<div class="grid">
    <div class="c6"><${Panel} title="Who flies your regional lines" tip=${gloss('regional')}>
      <${Toggle} label=${owned ? 'Wholly-owned subsidiary' : 'Contract carriers (switch on for a wholly-owned subsidiary)'} checked=${owned} onChange=${flip}
        tip=${tip('Wholly-owned regional subsidiary', `Off: contract carriers fly your regional lines at the published rate and keep flying through a pilot strike. On: your own subsidiary flies them ${pct(1 - K.regionalOwnedDisc)} cheaper but stops when your pilots strike.`, ['Set-up, paid once', money(K.regionalOwnedSetup * cpiNow)], ['Overhead', `${money(K.regionalOwnedFixed * c)} a month`], { note: 'Both directions ask first. Switching back is free, but the set-up cost is not refunded and is paid again next time.' })} />
      <div class="mt-3">
        <${Fx} label="Rate per block hour" value=${owned ? `${pct(1 - K.regionalOwnedDisc)} below contract` : 'contract rate'} note="A published rate by aircraft type plus fuel at spot. No aircraft, crews or maintenance of your own either way." />
        <${Fx} label="Fixed cost" value=${owned ? `${money(K.regionalOwnedFixed * c)} a month` : 'none'} note=${owned ? 'Booked under overhead.' : `A subsidiary costs ${money(K.regionalOwnedSetup * cpiNow)} to set up and ${money(K.regionalOwnedFixed * c)} a month.`} />
        <${Fx} label="In a pilot strike" value=${owned ? 'it stops with your pilots' : 'keeps flying'} tone=${owned ? 'neg' : 'pos'} />
        <${Fx} label=${owned ? 'Saving against contract carriers' : 'A subsidiary would save'} value=${last?.regional ? `${money(saving)} a month` : '—'} note=${last?.regional ? `${owned ? 'Before' : 'Less'} its ${money(K.regionalOwnedFixed * c)} monthly overhead: ${!owned && saving < K.regionalOwnedFixed * c ? 'not worth it at today\'s volume' : 'worth it at today\'s volume'}.` : 'Nothing to compare until regional lines fly.'} />
      </div>
    <//></div>
    <div class="c6"><${Panel} title="Your regional flying" actions=${html`<${Btn} small=${true} tip="Open the route table: regional lines are added per route" tipPos="left" onClick=${() => go('routes')}>Routes<//>`}>
      <div class="rc-cols">
        <${Stat} label="Routes with regional lines" value=${num(routes.length)} sub=${`${num(weekly)} round trips a week`} tip=${gloss('regional')} />
        <${Stat} label="Partner cost last month" value=${money(last?.regional || 0)} sub=${`${num(last?.regBH || 0)} block hours`} tip=${`The partners' published rate per block hour for the hours they flew for you${owned ? `, ${pct(1 - K.regionalOwnedDisc)} lower through your subsidiary` : ''}. Fuel is charged at the spot price on top.`} />
        <${Stat} label="Share of block hours" value=${pct(share)} sub=${pilots.union && scope ? `scope clause allows ${pct(scope.share)}` : 'no scope limit'} tip=${gloss('scope', ['Regional share last month', pct(share)])} />
        <${Stat} label="Growth this quarter" value=${`${num(me.regionalAdds || 0, 1)} of 8`} sub="aircraft-worth partners can add" tip="Partners can add at most 8 aircraft-equivalents of new flying for you in a quarter. The count starts again every third month." />
      </div>
      <p class="rc-note mt-3">${pilots.union && scope ? `Pilot scope clause, level ${(pilots.scope ?? 0) + 1}: ${scope.label}. Ask for scope relief in the next pilot contract to raise it.` : 'Your pilots are not unionised: there is no scope clause.'} Lines are added per route (Routes › a route › Fares & regional) and must touch a hub or focus city.</p>
      ${routes.length > 0 && html`<div class="row tight mt-2">${routes.slice(0, 24).map((r) => html`<button type="button" class="chip" key=${r.id} title=${`Open ${pairCode(r.a, r.b)}: fares and regional lines · ${plural('regional round trip', sum(r.reg, (x) => x.freq))} a week`} onClick=${() => go('routes', r.id, 'fares')}><span class="code">${pairCode(r.a, r.b)}</span><span class="muted xs">${sum(r.reg, (x) => x.freq)}/wk</span></button>`)}</div>`}
    <//></div>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// alliances and codeshares
// ---------------------------------------------------------------------------------------------------
function Alliances({ store }) {
  const st = store.game, me = store.me, S = store.staticData, g = st.game;
  const cpiNow = st.world?.cpi || 1, c = cpiNow * prodIdx(g.t), dues = S?.params?.allianceDues || 350e3;
  const list = S?.alliances || [], mine = list.find((x) => x.id === me.alliance);
  const lots = (st.docket?.lots || []).filter((l) => l.kind === 'alliance');
  const okService = (me.service ?? 0) >= K.allianceMinService;
  const leave = async () => { if (await confirmDialog({ title: `Leave ${mine?.name}?`, text: `The exit fee is a year of dues, ${money(dues * 12 * cpiNow)}, and you cannot join an alliance again for 12 months (${realTimeFor(12, st)}). Beyond-gateway traffic at its hubs stops at once.`, confirmLabel: 'Leave the alliance', danger: true })) store.act({ type: 'allianceLeave' }); };
  const others = (st.airlines || []).filter((a) => !a.dead && a.id !== me.id);
  const cs = new Set(me.codeshares || []), out = new Set(me.csOut || []), inn = new Set(me.csIn || []);
  const end = async (a) => { if (await confirmDialog({ title: `End the codeshare with ${a.name}?`, text: 'Passengers can no longer connect between the two airlines on one ticket.', confirmLabel: 'End codeshare', danger: true })) store.act({ type: 'codeshare', with: a.id, end: true }); };
  return html`<div class="stack">
    <${Panel} title="Alliance" tip=${gloss('alliance')} sub=${mine ? `member of ${mine.name}` : 'not a member'} actions=${mine && html`<${Btn} small=${true} kind="danger" tipPos="left"
      tip=${tip('Leave the alliance', ['Exit fee, paid now', money(dues * 12 * cpiNow)], ['No alliance again for', `12 months · ${realTimeFor(12, st)}`], { note: 'Asks first. Cannot be undone: getting back in means winning a seat on the docket again.' })} onClick=${leave}>Leave…<//>`}>
      <div class="rc-cols mb-3">
        <${Stat} label="Status" tip=${mine ? tip(mine.name, mine.note, ['Dues', `${money(dues * c)} a month`]) : gloss('alliance')} value=${mine ? mine.name : 'Independent'} sub=${mine ? `dues ${money(dues * c)} a month` : me.allianceLock && me.allianceLock > g.t ? `may join again from ${deadlineLabel(me.allianceLock, st)}` : 'seats are sold on the docket'} />
        <${Stat} label="Service score" value=${num(me.service, 2)} tone=${okService ? 'pos' : 'neg'} sub=${`alliances require ${K.allianceMinService}`} tip=${gloss('service')} />
        <${Stat} label="Lounge" value=${me.hasLounge ? 'yes' : 'none'} tone=${me.hasLounge ? 'pos' : 'neg'} sub="alliances require one" tip=${gloss('lounge')} />
        <${Stat} label="On the docket now" tip=${gloss('docket')} value=${lots.length ? plural('seat lot', lots.length) : 'no seats'} sub=${lots.length ? html`<a href=${`#/${g.id}/industry/docket`}>bid on the docket</a>` : `next docket ${deadlineLabel(st.docket?.nextT, st, { inclusive: true })}`} />
      </div>
      <p class="rc-note">A member's flights to an alliance hub abroad carry about 32% more passengers (beyond-gateway traffic handed over by the partner), and members connect with each other like codeshare partners. Each alliance admits about one airline in three; seats are won by sealed bid on the docket. ${!okService || !me.hasLounge ? 'You do not meet the entry conditions yet.' : 'You meet the entry conditions.'}</p>
      <div class="cards mt-3">${list.map((a) => html`<div key=${a.id} class=${cx('card', a.id === me.alliance && 'selected')}>
        <h3>${a.name} ${a.id === me.alliance && html`<${Badge} kind="accent">member<//>`}</h3>
        <div class="dim small">${g.year >= a.year ? `Since ${a.year}` : `Launches in ${a.year}`} · ${plural('hub', a.hubs.length)} abroad · members: ${(st.airlines || []).filter((x) => x.alliance === a.id && !x.dead).map((x) => x.name).join(', ') || 'no player airline yet'}</div>
        <div class="rc-alli mt-2">${a.hubs.map((h) => html`<span key=${h} title=${airport(h)?.city}>${apCode(h)}</span>`)}</div>
      </div>`)}</div>
    <//>
    <${Panel} title="Codeshares" tip=${gloss('codeshare')} sub="one ticket across two airlines' flights" flush=${true}>
      ${others.length === 0 ? html`<${EmptyState} title="No other airlines in this game" text="Codeshares are agreed between player airlines." />` : html`<div class="table-wrap"><table class="dt roomy">
        <thead><tr><th>Airline</th><th title="Their hubs and focus cities. Partners' flights connect at airports where either of you has one.">Hubs</th><th class="r" title="Routes they fly">Routes</th><th title="None, you proposed, they proposed, or partners. A codeshare starts when both sides have proposed.">Status</th><th></th></tr></thead>
        <tbody>${others.map((a) => html`<tr key=${a.id}><td><${AirlineTag} airline=${a} code=${true} link=${true} /></td><td class="code small">${(a.hubs || []).map((h) => apCode(h.id)).join(' ') || '—'}</td><td class="r">${num(a.routes)}</td>
          <td>${cs.has(a.id) ? html`<${Badge} kind="ok">partners<//>` : inn.has(a.id) ? html`<${Badge} kind="warn" tip="They are waiting for you: Accept starts the codeshare.">they proposed<//>` : out.has(a.id) ? html`<${Badge} kind="info" tip="Waiting for them to propose back. Nothing connects until they do.">you proposed<//>` : html`<span class="muted">none</span>`}</td>
          <td class="r">${cs.has(a.id) ? html`<${Btn} small=${true} kind="danger" tipPos="left" tip="Ends the codeshare for both airlines at once (asks first). You can propose again later." onClick=${() => end(a)}>End<//>` : inn.has(a.id) ? html`<${Btn} small=${true} kind="primary" tipPos="left" tip="Starts the codeshare now. Free; either side can end it at any time." onClick=${() => store.act({ type: 'codeshare', with: a.id })}>Accept<//>` : out.has(a.id) ? html`<span class="muted small">waiting for them</span>` : html`<${Btn} small=${true} tipPos="left" tip="Sends a proposal. The codeshare starts when they propose back. Free; either side can end it at any time." onClick=${() => store.act({ type: 'codeshare', with: a.id })}>Propose<//>`}</td></tr>`)}</tbody></table></div>`}
      <p class="rc-note" style="padding:var(--sp-3)">Partners' flights connect at airports where either of you has a hub or focus city (a hub connects fully, a focus city at 60%), at a little under half the frequency of the thinner flight, and such connections appeal slightly less than your own. Fare revenue is split by distance. A proposal is accepted by proposing back.</p>
    <//>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// deputies
// ---------------------------------------------------------------------------------------------------
// [policy key, name, what it does, glossary id, what it will never do (added to the tooltip)]
const DEPUTIES = [
  ['pricing', 'Pricing', 'Sets leisure and business fares every month on routes left on auto-pricing, around your price position.', 'depPricing', 'It never touches a route with manual fares and never leaves the fare bounds of the day.'],
  ['lfRule', 'Load-factor rule', 'Adds a daily round trip where demand is turned away at a profit (assigning an aircraft with room in its day) and cuts one where a route loses money on thin loads. Routes can opt out.', 'depLf', 'It moves one daily round trip at a time and skips routes that opted out of the rule.'],
  ['leaseRenew', 'Lease renewal', 'Renews aircraft leases that are still flying when they end, at the going rate.', 'depLease', 'It never renews an aircraft marked “return at lease end”.'],
  ['fleet', 'Fleet', 'Hush-kits Stage 2 aircraft that are still scheduled six months before the noise deadline.', 'depFleet', 'It only fits hush kits, paid as a one-time item; it never buys or sells aircraft.'],
  ['solvency', 'Solvency', 'When cash and credit cover under six months of losses: cuts flying on the worst routes, then sells and leases back an aircraft.', 'depSolvency', 'It does nothing while cash and credit cover six months of losses.'],
];
const GROWTH_NEVER = 'It never buys or leases aircraft: it only uses idle ones, and larger fleets keep a spare or two back.';
function Deputies({ store }) {
  const st = store.game, me = store.me, d = me.pol?.deputies || {};
  const [thr, setThr] = useLive(d.growth ?? 50000);
  const growthOn = d.growth != null;
  return html`<div class="grid">
    <div class="c8 stack"><${Panel} title="How much should deputies do?" sub="one choice that sets the switches below" tip=${gloss('depPreset')}>
      <${DeputyPresets} store=${store} />
    <//>
    <${Panel} title="Deputies" sub="standing rules that act at the turn of each month" flush=${true}
      tip=${tip('Deputies', 'Standing rules that act for you when each month runs. Each reports what it did in the inbox.', 'Switching one on or off is free and takes effect with the next month. An away airline runs all of them.')}>
      <ul class="plain list">
        ${DEPUTIES.map(([k, name, text, gid, never]) => { const extra = [never, me.away ? { warn: AWAY_WARN } : NOTE_DEPUTY]; return html`<li key=${k}><div style="flex:none;padding-top:2px"><${Toggle} checked=${!!d[k] || me.away} disabled=${me.away} tip=${gloss(gid, ...extra)} onChange=${(v) => setPol(store, `deputies.${k}`, v)} /></div><div class="grow"><div class="strong"><${Term} id=${gid} extra=${extra}>${name}<//></div><div class="dim small">${text}</div></div></li>`; })}
        <li><div style="flex:none;padding-top:2px"><${Toggle} checked=${growthOn || me.away} disabled=${me.away} tip=${gloss('depGrowth', GROWTH_NEVER, me.away ? { warn: AWAY_WARN } : NOTE_DEPUTY)} onChange=${(v) => setPol(store, 'deputies.growth', v ? thr : null)} /></div>
          <div class="grow"><div class="strong"><${Term} id="depGrowth" extra=${[GROWTH_NEVER, me.away ? { warn: AWAY_WARN } : NOTE_DEPUTY]}>Growth<//></div><div class="dim small">Every second month, puts idle aircraft on the advisor's best new routes: the deployment plan for deliveries. Larger fleets keep a spare or two back.</div>
            ${growthOn && html`<div class="row mt-2"><${NumberField} label="Only open routes worth at least" tip=${tip('Minimum route value', 'The growth deputy opens a new route only when the advisor expects it to add at least this much profit a month across the whole network.', { note: '0 = any route expected to make money. Saved when you leave the field.' })} prefix="$" value=${thr} min=${0} max=${5e6} step=${10000} width=${150} onChange=${setThr} onCommit=${(v) => v !== d.growth && setPol(store, 'deputies.growth', v)} hint="a month across the network, by the advisor's estimate" /></div>`}</div></li>
        <${RenewControl} store=${store} />
      </ul>
    <//></div>
    <div class="c4"><${Panel} title="Holiday mode" tip=${gloss('chief')}>
      <${Toggle} label=${me.holiday ? 'On: the chief of staff runs every deputy' : 'Off'} checked=${!!me.holiday} tip=${gloss('holiday')} onChange=${(v) => store.act({ type: 'holiday', on: v })} />
      <p class="rc-note mt-3">Switch it on before you are away for a while: every deputy runs, including growth with no minimum and ${RENEW_NAME.toLowerCase()} at ${AWAY_AGE} years (aircraft older than that hand their timetables to younger ones), and your negotiators settle labor contracts about 2.5 points above the union's bottom line. ${st.game.settings?.turnMode === 'clock' ? `It also switches on by itself after 24 game months without an order (${realTimeFor(24, st)}).` : ''}</p>
      ${me.away && !me.holiday && html`<div class="banner info mt-2"><span class="ico">i</span><div>The airline is marked away: deputies are running everything until you give an order.</div></div>`}
    <//></div>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
const VIEWS = { pricing: Pricing, product: Product, loyalty: Loyalty, lounges: Lounges, maintenance: Maintenance, fuel: Fuel, regional: Regional, alliances: Alliances, deputies: Deputies };
export default function Commercial({ store, args = [] }) {
  const st = store.game, me = store.me;
  if (!st || !me) return html`<${EmptyState} title="No airline yet" text="Found an airline to set its commercial policies." />`;
  const tab = VIEWS[args[0]] ? args[0] : 'pricing', View = VIEWS[tab], last = lastOf(me);
  return html`<div>
    <${StyleReadout} store=${store} />
    <div class="row between mb-3" style="align-items:flex-end">
      <${Tabs} value=${tab} onChange=${(id) => go('commercial', id)} tabs=${TABS.map(([id, label]) => ({ id, label, tip: TAB_TIP[id], badge: id === 'loyalty' && (me.cardOffers || []).length ? (me.cardOffers || []).length : id === 'alliances' && (me.csIn || []).length ? (me.csIn || []).length : null }))} />
      <div class="row loose small dim nowrap hide-sm" style="padding-bottom:6px">
        <span tabindex="0" data-tip=${gloss('service')} data-tip-pos="left">Service <b class="num" style="color:var(--text)">${num(me.service, 2)}</b></span><span tabindex="0" data-tip=${gloss('ontime')} data-tip-pos="left">On time <b class="num" style="color:var(--text)">${pct(me.ontime, 1)}</b></span>
        <span tabindex="0" data-tip=${gloss('rep')} data-tip-pos="left">Reputation <b class="num" style="color:var(--text)">${num(me.rep)}</b></span>${last && html`<span tabindex="0" data-tip=${gloss('yield')} data-tip-pos="left">Yield <b class="num" style="color:var(--text)">${cents(last.yield)}</b></span>`}
      </div>
    </div>
    <${View} key=${tab} store=${store} />
  </div>`;
}
