// Home: the check-in page. While you were away · Needs you · Suggested moves · KPI tiles · P&L waterfall · Inbox · News.
import { html, useState, useEffect, useMemo, useRef } from '/vendor/preact.mjs';
import { api, go, href, planRoute, local, money, pct, num, cents, dateOf, dateShort, deadlineLabel, realTimeFor, airport, aircraft, plural, sum, apCode } from '../lib.js';
import { cx, Panel, Btn, PillTabs, Badge, KpiTile, Sparkline, Waterfall, TrendChart, Legend, SERIES, Why, EmptyState, Spinner, confirmDialog, TailFin, tip as tipText, Code, Pair } from '../ui.js';
import { gloss, Term } from '../glossary.js';
import { draftFlow } from './_draft.js';
import { DeputyPresets } from './_renew.js';
import { SeasonStrip, CompanyHistory, Trophies, historyOf } from '../gfx.js';

// last month index the player has seen, per game and airline (kept across visits)
const seenKey = (st) => `seen.${st.game.id}.${st.me.id}`;
const session = new Map(); // key -> { fromT: month the recap counts from, away: it covers months the player missed, shownAt }
const RECAP_KEEP_MS = 30 * 60e3; // an unacknowledged "while you were away" survives reloads for half an hour
/** recap window for this page session; the saved record is { t: last month seen, from: start of an unacknowledged recap, shownAt } */
function recapOf(key, t) {
  let s = session.get(key);
  if (!s) {
    const raw = local.get(key), saved = typeof raw === 'number' ? { t: raw } : raw, now = Date.now();
    let from = null, shownAt = null;
    if (saved && saved.from != null && saved.from < t && now - (saved.shownAt || 0) < RECAP_KEEP_MS) { from = saved.from; shownAt = saved.shownAt; }
    else if (saved && saved.t != null && saved.t < t) { from = saved.t; shownAt = now; }
    s = { fromT: from ?? t, away: from != null, shownAt };
    session.set(key, s);
  }
  return s;
}

const AWAY_KINDS = new Set(['deputy', 'docket', 'people', 'finance', 'labor']);
const KIND_LABEL = { ops: 'Operations', deputy: 'Deputies', docket: 'Docket', people: 'People', labor: 'People', finance: 'Finance', fleet: 'Fleet', trade: 'Trades', commercial: 'Commercial', info: 'Info', milestone: 'Milestone', eas: 'Docket' };
/** what each kind of message is about (the badge's tooltip) */
const KIND_TIP = { ops: 'Operations: timetables, stations, gates, slots, airports and anything stopping flights from operating.', deputy: 'Your deputies: what they did for you this month (fares, frequencies, aircraft, renewals) under the orders you gave them.',
  docket: 'The docket: your bids for slots, rights, Essential Air Service contracts and alliance seats, and how they went.', people: 'People: your unions, contracts, morale and strikes.', labor: 'People: your unions, contracts, morale and strikes.',
  finance: 'Finance: cash, loans, credit, dividends and lenders.', fleet: 'Fleet: deliveries, leases, checks, sales and the aircraft market.', trade: 'Trades: offers between airlines.', milestone: 'A milestone your airline has reached: firsts, sizes and records. They also appear in the news.', eas: 'Essential Air Service: your subsidy contracts.', commercial: 'Commercial: fares, products and the market.', info: 'For your information.' };
/** where a kind of message is dealt with: [screen, sub, link text] */
const KIND_GO = { trade: ['industry', 'trades', 'Review'], docket: ['industry', 'docket', 'Docket'], people: ['people', null, 'People'], labor: ['people', null, 'People'], finance: ['finance', null, 'Finance'], fleet: ['fleet', null, 'Fleet'] };
// airport codes and route pairs in a message (the server writes them as IATA ids) become links: an airport to its Network card,
// a pair to your route or its market. CAN and DAY are airports too, but only linked inside a pair.
const AP_RE = /\b([A-Z]{3})(?:[–-]([A-Z]{3}))?\b/g;
const SINGLE_SKIP = new Set(['CAN', 'DAY']);
function MsgText({ text }) {
  const out = []; let last = 0;
  for (const m of String(text || '').matchAll(AP_RE)) {
    const [all, a, b] = m;
    if (b ? !(airport(a) && airport(b)) : !airport(a) || SINGLE_SKIP.has(a)) continue;
    out.push(text.slice(last, m.index), b ? html`<${Pair} a=${a} b=${b} link=${true} />` : html`<${Code} ap=${a} link=${true} />`);
    last = m.index + all.length;
  }
  out.push(String(text || '').slice(last));
  return html`${out}`;
}
/** a message's badge (with what the kind means) and, for some kinds, a link to where it is dealt with */
const kindBadge = (x) => html`<${Badge} kind=${x.pri >= 3 ? 'bad' : x.pri === 2 ? 'warn' : undefined} tip=${KIND_TIP[x.kind]}>${KIND_LABEL[x.kind] || x.kind}<//>`;
const kindGo = (x) => { const g = KIND_GO[x.kind]; return g ? html` <a class="linkcode xs" href=${href(g[0], g[1])}>${g[2]} →</a>` : null; };
const NEWS_KIND = { airline: 'Airlines', market: 'Aircraft market', regulation: 'Regulation', shock: 'Economy', docket: 'Docket', info: 'Game', tech: 'Technology', milestone: 'Milestone', local: 'Local event' };
const M3 = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// ---------------------------------------------------------------------------------------------------
function Banners({ st }) {
  const me = st.me, g = st.game, out = [];
  if (me.bankrupt) out.push(html`<div class="banner bad" key="bk"><span class="ico">!</span><div><b>Operating under <${Term} id="bankruptcy">bankruptcy protection<//></b> until ${deadlineLabel(me.bankrupt.untilT, g)}. No new aircraft orders; leases can be returned without penalty. A second insolvency ends in liquidation.</div></div>`);
  if (me.insolvent > 0) {
    const left = Math.max(0, g.window - me.insolvent);
    out.push(html`<div class="banner bad" key="ins"><span class="ico">!</span><div><b><${Term} id="insolvency">Out of cash and credit.<//></b> Raise cash within ${plural('month', left)} (${realTimeFor(left, g)}) or the airline files for bankruptcy protection.
      <div class="row mt-2"><${Btn} small=${true} onClick=${() => go('finance')}>Finance<//><${Btn} small=${true} kind="ghost" tip=${gloss('slb')} onClick=${() => go('fleet')}>Sell or lease back aircraft<//></div></div></div>`);
  }
  if (me.strike) out.push(html`<div class="banner bad" key="st"><span class="ico">!</span><div><b>${me.labor?.[me.strike.group]?.label || 'Employees'} are on strike</b> — ${me.strike.group === 'pilots' ? 'all mainline flights are grounded' : 'about 60% of flights are cancelled'}; expected to last ${plural('more month', me.strike.monthsLeft)} (${realTimeFor(me.strike.monthsLeft, g)}). They want ${pct(me.strike.ask, 1)}.
    <div class="row mt-2"><${Btn} small=${true} onClick=${() => go('people', me.strike.group)}>Negotiate<//></div></div></div>`);
  if (me.groundedType && me.groundedType.untilT > g.t) out.push(html`<div class="banner warn" key="gr"><span class="ico">!</span><div><b>${aircraft(me.groundedType.model)?.name || me.groundedType.model} fleet grounded for inspection</b> until ${deadlineLabel(me.groundedType.untilT, g)}.</div></div>`);
  if (me.holiday) out.push(html`<div class="banner info" key="hol"><span class="ico">i</span><div><b><${Term} id="holiday">Holiday mode<//> is on.</b> The <${Term} id="chief">chief of staff<//> runs every deputy until you switch it off on the Game screen.</div></div>`);
  return out.length ? html`<div class="col mb-3">${out}</div>` : null;
}

// ---------------------------------------------------------------------------------------------------
function Away({ st }) {
  const me = st.me, g = st.game, key = seenKey(st);
  const [, bump] = useState(0);
  const rec = recapOf(key, g.t);
  useEffect(() => { local.set(key, { t: g.t, from: rec.away ? rec.fromT : null, shownAt: rec.shownAt }); }, [key, g.t, rec.away, rec.fromT]);
  const { fromT, away } = rec; // away: months passed while the player was not looking (otherwise they watched them go by)
  if (g.t - fromT < 1) return null;
  const months = g.t - fromT;
  const span = months === 1 ? dateOf(fromT) : `${dateOf(fromT)} to ${dateOf(g.t - 1)}`;
  const rows = (me.fin || []).filter((r) => r.t >= fromT);
  const bullets = (me.inbox || []).filter((x) => x.t >= fromT && AWAY_KINDS.has(x.kind)).slice().reverse();
  const others = (me.inbox || []).filter((x) => x.t >= fromT && !AWAY_KINDS.has(x.kind)).length;
  const before = (me.fin || []).filter((r) => r.t < fromT).pop(), last = rows[rows.length - 1];
  const stat = (label, value, data, tone) => html`<div class="col tight" style="min-width:120px">
    <span class="muted small">${label}</span><span class=${cx('big strong num', tone)}>${value}</span><${Sparkline} data=${data} width=${120} height=${28} /></div>`;
  const net = sum(rows, (r) => r.net);
  return html`<${Panel} class="mb-3" title=${away ? 'While you were away' : months === 1 ? 'Last month' : `The last ${months} months`} sub=${away ? `${plural('month', months)} since your last visit · ${span}` : span}
    actions=${html`<${Btn} small=${true} kind="ghost" tip="Hide this recap. The next one starts counting from this month." tipPos="left" onClick=${() => { session.set(key, { fromT: g.t, away: false, shownAt: null }); bump((x) => x + 1); }}>Got it<//>`}>
    ${rows.length === 0 ? html`<p class="muted">No months have been played since then.</p>` : html`<div class="row loose top">
      ${stat('Revenue', money(sum(rows, (r) => r.rev)), rows.map((r) => r.rev))}
      ${stat('Net profit', money(net, { sign: true }), rows.map((r) => r.net), net < 0 ? 'neg' : 'pos')}
      ${stat('Cash', money(last.cash), rows.map((r) => r.cash), last.cash < 0 ? 'neg' : '')}
      ${last && html`<div class="col tight" style="min-width:120px" tabindex="0" data-tip=${gloss('stake', ['At the start of this stretch', num((before || rows[0]).idx)], ['Now', num(last.idx)])}><span class="muted small">Stake index</span><span class="big strong num">${num((before || rows[0]).idx)} → ${num(last.idx)}</span><span class="muted xs">load factor ${pct(sum(rows, (r) => r.rpm) / Math.max(1, sum(rows, (r) => r.asm)))}</span></div>`}
    </div>`}
    ${bullets.length > 0 && html`<ul class="plain list mt-3" style="margin-left:calc(-1 * var(--sp-3));margin-right:calc(-1 * var(--sp-3))">
      ${bullets.slice(0, 8).map((x, i) => html`<li key=${i}><span class="when">${dateShort(x.t)}</span>${kindBadge(x)}<span class="grow"><${MsgText} text=${x.text} />${kindGo(x)}</span></li>`)}
    </ul>`}
    ${(bullets.length > 8 || others > 0) && html`<div class="muted small mt-2">${bullets.length > 8 ? `${bullets.length - 8} more from your deputies, the docket, people and finance. ` : ''}${others > 0 ? `${plural('other message', others)} in the inbox below.` : ''}</div>`}
  <//>`;
}

// ---------------------------------------------------------------------------------------------------
// The first eight months of an airline that has routes: early losses are normal, and what the game is about. Dismissed per game and airline.
// (60% and four months are the engine's new-route ramp: params rampStart / rampMonths, also in the glossary under "New-route ramp".)
const FIRST_MONTHS = 8;
const firstKey = (st) => `firstMonths.${st.game.id}.${st.me.id}`;
function FirstMonths({ st }) {
  const me = st.me, g = st.game, key = firstKey(st);
  const [, bump] = useState(0);
  if (me.foundedT == null || g.t - me.foundedT >= FIRST_MONTHS || !(me.routes || []).length || local.get(key)) return null;
  const left = FIRST_MONTHS - (g.t - me.foundedT);
  return html`<div class="banner info mb-3" role="note"><span class="ico">i</span><div class="grow">
    <b>Early losses are normal.</b> A <${Term} id="ramp">new route<//> starts at about 60% of its eventual traffic and builds over four months, so the first results understate what your network will earn: give routes a few months before you cut them.
    The goal is to grow your <${Term} id="stake">stake index<//> (100 at founding): each decade is ranked by its growth and its size, and the most <${Term} id="decadePts">decade points<//> wins the campaign.
    <div class="row mt-2"><${Btn} small=${true} tip=${tipText('Hide this note', 'It is for an airline’s first eight months and goes away by itself after that.', ['Months left', String(left)], { note: 'Remembered for this airline in this browser.' })} onClick=${() => { local.set(key, true); bump((x) => x + 1); }}>Got it<//>
      <${Btn} small=${true} kind="ghost" tip="Open the standings: the stake index of every airline and the decade points." onClick=${() => go('industry', 'standings')}>Standings<//></div>
  </div></div>`;
}

// ---------------------------------------------------------------------------------------------------
function Checklist({ store }) {
  const st = store.game, me = st.me, g = st.game;
  const hubs = Object.entries(me.stations || {}).filter(([, s]) => s.type === 'hub' || s.type === 'focus').map(([id]) => id);
  const scheduled = (me.fleet || []).some((p) => p.chain?.length) || (me.routes || []).length > 0;
  const manual = g.settings.turnMode !== 'clock';
  const canEnd = manual && (g.isHost || g.settings.anyoneEndsTurn);
  const steps = [
    { done: hubs.length > 0, what: 'Pick a hub', text: `Your headquarters is ${airport(me.home)?.city || apCode(me.home)}, but any airport in your country can be a hub or focus city. Banks of connecting flights are built at hubs.`, action: html`<${Btn} small=${true} onClick=${() => go('network')}>Open Network<//>` },
    { done: scheduled, what: 'Schedule aircraft — or auto-draft', text: `${plural('aircraft', (me.fleet || []).length, 'aircraft')} are parked with no timetable. Build rotations tail by tail on the Schedule screen, or let the auto-draft put idle aircraft to work from a hub and then adjust it.`,
      action: html`<div class="row"><${Btn} small=${true} onClick=${() => go('schedule', hubs[0])}>Open Schedule<//>${hubs.length > 0 && html`<${Btn} small=${true} kind="ghost" tip=${tipText('Auto-draft', `Puts your idle aircraft to work from ${apCode(hubs[0])}: it picks routes and frequencies with the real demand model and writes a timetable for each aircraft.`, 'Scheduled aircraft are left alone. Slots, rights and gates come from the founding allowance where it is open.', { note: 'Costs nothing. You see the routes first, and can undo the draft until a timetable changes.' })} onClick=${() => draftFlow(store, hubs[0])}>Auto-draft from ${apCode(hubs[0])}…<//>`}</div>` },
    { done: false, what: 'Set fares and product', text: 'Fares start at the reference level with the pricing deputy on. Meals, turn times, cabins and the loyalty programme are on the Commercial screen.', action: html`<${Btn} small=${true} onClick=${() => go('commercial')}>Open Commercial<//>` },
    { done: false, what: manual ? 'End the month' : 'Let the first month run', text: manual ? 'The first month runs when someone presses End month in the top bar.' : 'The host starts the clock; the first month runs when the countdown ends.',
      action: canEnd ? html`<${Btn} small=${true} kind="primary" disabled=${!scheduled} tip=${scheduled ? gloss('endMonth') : tipText(null, { warn: 'Schedule at least one aircraft first: with no timetable, the month would run with no flights.' })} onClick=${() => store.hostOp('endTurn', { n: 1 })}>End month<//>` : null },
  ];
  const f = me.founding;
  // quick start: the headquarters becomes a hub if the airline has none, then the auto-draft's preview opens there (nothing is scheduled until it is confirmed)
  const hubIds = Object.entries(me.stations || {}).filter(([, s]) => s.type === 'hub').map(([id]) => id);
  const qsAt = hubs.length === 0 || hubs.includes(me.home) ? me.home : hubIds[0] || hubs[0], qsCity = airport(qsAt)?.city || apCode(qsAt), qsNeedsHub = hubs.length === 0;
  const quickStart = async () => {
    if (qsNeedsHub) { const r = await store.act({ type: 'station', ap: qsAt, kind: 'hub' }, { quiet: true }); if (!r.ok) return null; }
    return draftFlow(store, qsAt);
  };
  return html`<${Panel} class="mb-3" title="Getting off the ground" sub="Founding gave you a company and aircraft. The network is yours to build.">
    ${!scheduled && html`<div class="quickstart">
      <div class="q-main">
        <${Btn} kind="primary" onClick=${quickStart} tip=${tipText(`Quick start from ${qsCity}`, qsNeedsHub ? `Makes ${apCode(qsAt)}, your headquarters, a hub, then shows the routes and timetables an auto-draft would give your idle aircraft from there.` : `Shows the routes and timetables an auto-draft would give your idle aircraft from ${apCode(qsAt)}.`,
          'You see the list first: nothing is scheduled until you confirm it, and the whole draft can be undone until a timetable changes or the month runs.', qsNeedsHub ? { note: `Making ${apCode(qsAt)} a hub is free and stays even if you close the preview; it can be turned back into a station on Network.` } : { note: 'Costs nothing.' })}>Quick start from ${qsCity}<//>
        <span class="txt dim small">${qsNeedsHub ? `Makes ${apCode(qsAt)} your hub and` : 'It'} shows the routes an auto-draft would fly with your ${plural('aircraft', (me.fleet || []).length, 'aircraft')}. You confirm before anything is scheduled, or build it step by step below.</span>
      </div>
      <div class="mt-3"><div class="strong small mb-2">How much should deputies do? <span class="muted" style="font-weight:500">Change it at any time on Commercial › Deputies.</span></div>
        <${DeputyPresets} store=${store} compact=${true} /></div>
    </div>`}
    <ul class="plain checklist">${steps.map((s, i) => html`<li key=${i} class=${cx(s.done && 'done')}><span class="box">${s.done ? '✓' : i + 1}</span><div class="grow"><div class="what strong">${s.what}</div>${!s.done && html`<div class="dim small">${s.text}</div>`}${!s.done && s.action && html`<div class="mt-2">${s.action}</div>`}</div></li>`)}</ul>
    ${f && html`<div class="banner mt-2"><span class="ico">★</span><div><b><${Term} id="founding">Founding allowance<//></b> until ${deadlineLabel(f.untilT, g)}: scarce assets your first timetable needs are granted on the spot —
      up to ${plural('slot', f.slots)} and ${plural('daily international right', f.rights)}${f.gates ? `, and about ${plural('gate', f.gates)} at constrained airports` : ''}.</div></div>`}
  <//>`;
}

// ---------------------------------------------------------------------------------------------------
// "Why am I losing money?": shown in place of an empty "Needs you" while the last three months lost money
// ---------------------------------------------------------------------------------------------------
const COST_NAME = { fuel: 'Fuel', crew: 'Crews', maint: 'Maintenance', airport: 'Airport fees', stations: 'Stations', service: 'Onboard service', dist: 'Sales & distribution', regional: 'Regional partners',
  overhead: 'Overhead', lease: 'Aircraft leases', deprec: 'Depreciation', interest: 'Interest' };
// Rules of thumb, not engine numbers: the share of revenue each line takes at airlines that make money in this game.
// Fuel follows the fuel price (in 1981 dollars); aircraft leases, depreciation and interest depend on how the fleet is financed, so they have none.
const COST_USUAL = { crew: 0.11, maint: 0.10, airport: 0.09, stations: 0.04, service: 0.05, dist: 0.15, overhead: 0.085 };
const LOW_UTIL = 7; // block hours a day below which aircraft are plainly under-used
function usualShare(k, st, S) {
  if (k !== 'fuel') return COST_USUAL[k] ?? null;
  const real = (st.world?.fuel || 0) / ((st.world?.cpi || 1) / (S?.history?.cpi?.[1981] || st.world?.cpi || 1));
  return real > 0 ? Math.min(0.4, Math.max(0.1, 0.26 * real)) : null;
}
/** the last three months, if they lost money (else null) */
function lossOf(me) {
  const rows = (me.fin || []).slice(-3);
  const net = sum(rows, (r) => r.net), rev = sum(rows, (r) => r.rev);
  return rows.length && net < 0 ? { rows, net, rev } : null;
}
function WhyLosing({ store, loss }) {
  const st = store.game, me = st.me, S = store.staticData;
  const { rows, net, rev } = loss, n = rows.length;
  const costs = Object.keys(COST_NAME).map((k) => ({ k, label: COST_NAME[k], value: sum(rows, (r) => r[k] || 0) })).filter((c) => c.value > 0).sort((a, b) => b.value - a.value).slice(0, 3)
    .map((c) => { const share = rev > 0 ? c.value / rev : null, usual = usualShare(c.k, st, S); return { ...c, share, usual, high: share != null && usual != null && share > usual * 1.15 }; });
  const nHigh = costs.filter((c) => c.high).length;
  const flown = (me.routes || []).filter((r) => r.stat && !r.stat.idle), losing = flown.filter((r) => r.stat.profit < 0);
  const lf = sum(rows, (r) => r.rpm) / Math.max(1, sum(rows, (r) => r.asm)), cap = st.world?.rm?.lf;
  const util = me.util || 0, fleetN = (me.fleet || []).length;
  const extra = sum(Object.values(me.spares || {}), (v) => Math.max(0, v - 1));
  const verdict = costs.length === 0 ? null
    : nHigh === costs.length ? `All ${costs.length === 1 ? 'of it is' : `${costs.length} are`} above the usual share, which points at revenue rather than one cost: seats are flying empty or fares are low (load factor ${pct(lf)}${cap ? `, sellable ceiling ${pct(cap)}` : ''}).`
    : nHigh > 0 ? `${costs.filter((c) => c.high).map((c) => c.label).join(' and ')} ${nHigh === 1 ? 'takes' : 'take'} more of your revenue than usual: start there.`
    : 'None of the big cost lines is out of line: look at the losing routes and at idle aircraft below.';
  return html`<${Panel} class="mb-3" title="Why am I losing money?" sub=${`Nothing has a deadline · the last ${n === 1 ? 'month' : `${n} months`} lost ${money(-net)} on ${money(rev)} of revenue`} flush=${true}>
    <ul class="plain list">
      ${costs.map((c) => html`<li key=${c.k}><${Badge} kind=${c.high ? 'warn' : undefined} tip=${tipText(`${c.label} as a share of revenue`, 'Your last three months against a rule of thumb for airlines that make money in this game. More than 15% above it is flagged.', ['Yours', pct(c.share, 1)], c.usual != null && ['Rule of thumb', pct(c.usual)], ['A month', money(c.value / n)])}>Cost<//><div class="grow"><div class="strong">${c.label}: ${pct(c.share)} of revenue</div>
        <div class="dim small">${c.usual != null ? `Airlines that make money here spend about ${pct(c.usual)}${c.k === 'fuel' ? ' at today’s fuel price' : ''}${c.high ? ' — yours is high.' : '.'}` : 'No rule of thumb: it depends on how you finance your aircraft.'}</div></div>
        <span class="num dim" style="flex:none">${money(c.value / n)}/mo</span></li>`)}
      ${verdict && html`<li key="verdict"><span class="grow dim small">${verdict}</span><${Btn} small=${true} kind="ghost" onClick=${() => go('finance')}>Open finance<//></li>`}
      <li key="routes"><${Badge} kind=${losing.length ? 'bad' : 'ok'} tip=${gloss('contribution')}>Routes<//><div class="grow"><div class="strong">${flown.length ? `${num(losing.length)} of ${plural('route', flown.length)} lost money last month` : 'No route has flown a month yet'}</div>
        ${losing.length > 0 && html`<div class="dim small">Together they lost ${money(-sum(losing, (r) => r.stat.profit))} after aircraft ownership. Trim a daily round trip, change the fare, or close the worst.</div>`}</div>
        <${Btn} small=${true} onClick=${() => go('routes', losing.length ? 'losing' : null)}>${losing.length ? 'Show losing routes' : 'Open routes'}<//></li>
      ${fleetN > 0 && html`<li key="util"><${Badge} kind=${util < LOW_UTIL ? 'warn' : 'ok'} tip=${gloss('util')}>Aircraft<//><div class="grow"><div class="strong">Average utilisation ${num(util, 1)} h/day</div>
        ${util < LOW_UTIL && html`<div class="dim small">Your aircraft sit idle: add round trips or open routes — the planner estimates profit before you commit.</div>`}</div>
        <${Btn} small=${true} onClick=${() => go('routes', 'plan')}>Plan a route<//></li>`}
      ${extra > 0 && html`<li key="idle"><${Badge} kind="warn" tip=${gloss('spare')}>Idle<//><div class="grow"><div class="strong">${plural('aircraft', extra, 'aircraft')} idle beyond one spare per type</div>
        <div class="dim small">Each still costs its lease or capital every month. Put them on a timetable, or sell or return them.</div></div>
        <${Btn} small=${true} onClick=${() => go('fleet')}>Open fleet<//></li>`}
    </ul>
  <//>`;
}

/** where an alert's button leads, by target screen */
const alertLabel = (to) => (!to?.length ? null : to[0] === 'industry' && to[1] === 'docket' ? 'Buy slots/rights on the docket' : to[0] === 'schedule' ? 'Open schedule' : to[0] === 'fleet' ? 'Open fleet' : to[0] === 'network' ? 'Open timetables' : 'Open');
const ALERTS_SHOWN = 6;
function NeedsYou({ store }) {
  const st = store.game, me = st.me, g = st.game;
  const [allAlerts, setAllAlerts] = useState(false);
  const noRoutes = (me.routes || []).length === 0;
  const incoming = (st.trades || []).filter((x) => x.to === me.id && x.status === 'open');
  const review = g.isHost ? (st.trades || []).filter((x) => x.status === 'review') : [];
  const decisions = me.decisions || [];
  const openLabor = Object.entries(me.labor || {}).filter(([k, v]) => v?.open && !decisions.some((d) => d.kind === 'labor' && d.group === k));
  // what next month will actually hit (slots, rights, gates, timetables that cannot fly, checks with no spare), each with its way out.
  // me.notes is the same list as plain text (all an older server sends): never both.
  const alerts = me.alerts || (me.notes || []).map((text) => ({ text, go: null }));
  const items = [];
  for (const [i, a] of (allAlerts ? alerts : alerts.slice(0, ALERTS_SHOWN)).entries()) {
    const label = alertLabel(a.go);
    items.push(html`<li key=${'al' + i}><${Badge} kind="bad" tip=${tipText('Operating problem', 'Something next month’s flying will hit as things stand: a missing slot, right or gate, a timetable that cannot fly, an aircraft out of service with no spare.', { note: 'The affected flights are cancelled for the month if nothing changes.' })}>Operations<//><span class="grow">${a.text}</span>${label && html`<${Btn} small=${true} onClick=${() => go(...a.go)}>${label}<//>`}</li>`);
  }
  if (alerts.length > ALERTS_SHOWN) items.push(html`<li key="almore"><span class="grow center"><button type="button" class="linkbtn" onClick=${() => setAllAlerts(!allAlerts)}>${allAlerts ? 'Show fewer operating problems' : `Show all ${alerts.length} operating problems`}</button></span></li>`);
  for (const d of decisions) {
    items.push(html`<li key=${d.id}><${Badge} kind="solid" tip=${gloss('window', 'A decision left alone is made for you at its deadline.')}>Decision<//><div class="grow"><div class="strong">${d.title}</div>
      <div class="dim small">Decided by default in ${deadlineLabel(d.deadlineT, g)}${d.kind === 'labor' ? ' — the union’s standard package is signed if you make no offer.' : '.'}</div></div>
      <${Btn} small=${true} onClick=${() => (d.kind === 'labor' ? go('people', d.group) : go('home'))}>${d.kind === 'labor' ? 'Negotiate' : 'Open'}<//></li>`);
  }
  for (const [k, v] of openLabor) items.push(html`<li key=${'lab' + k}><${Badge} kind="warn" tip=${gloss('ask', gloss('laborDefault').split('\n')[1])}>Contract<//><div class="grow"><div class="strong">${v.label} contract is open</div><div class="dim small">The union is asking for ${pct(v.ask, 1, { sign: true })}.</div></div><${Btn} small=${true} onClick=${() => go('people', k)}>Negotiate<//></li>`);
  for (const x of incoming) items.push(html`<li key=${x.id}><${Badge} kind="info" tip=${gloss('trade')}>Trade<//><div class="grow"><div class="strong">${x.fromName} sent a trade offer</div><div class="dim small">They give about ${money(x.vGive)}, ask for about ${money(x.vGet)} · expires ${deadlineLabel(x.t + g.window, g)}</div></div><${Btn} small=${true} onClick=${() => go('industry', 'trades')}>Review<//></li>`);
  for (const x of review) items.push(html`<li key=${'rv' + x.id}><${Badge} kind="warn">Host<//><div class="grow"><div class="strong">Lopsided trade needs your approval</div><div class="dim small">${x.fromName} ↔ ${x.toName}: ${money(x.vGive)} for ${money(x.vGet)}</div></div><${Btn} small=${true} onClick=${() => go('industry', 'trades')}>Review<//></li>`);
  const count = alerts.length + decisions.length + openLabor.length + incoming.length + review.length;
  const loss = count === 0 && !noRoutes ? lossOf(me) : null;
  return html`<div>
    ${noRoutes && html`<${Checklist} store=${store} />`}
    ${loss ? html`<${WhyLosing} store=${store} loss=${loss} />` : html`<${Panel} class="mb-3" title="Needs you" sub=${count ? plural('item', count) : undefined} flush=${true}>
      ${count ? html`<ul class="plain list">${items}</ul>` : html`<${EmptyState} glyph="✓" title="Nothing needs you right now" text=${noRoutes ? 'Once aircraft are flying, problems and decisions with deadlines show up here.' : 'Deputies are minding the store. Operating problems and decisions with deadlines show up here.'} />`}
    <//>`}
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
const SUG = { add: ['Add', 'ok'], cut: ['Cut', 'warn'], drop: ['Drop', 'bad'], new: ['New route', 'info'], limit: ['Limit', 'warn'] };
const SUG_TIP = {
  add: 'Add a daily round trip: the route is turning travellers away and another flight would pay.',
  cut: 'Cut a daily round trip: the route loses money on thin loads.',
  drop: 'Close the route: it loses money even at its best frequency.',
  new: 'A new route the planner expects to earn a profit with an aircraft you have idle.',
  limit: 'A flight that would pay but cannot be added: a slot, a right or a gate is missing. The docket or a trade can supply it.',
};
function Suggestions({ store }) {
  const st = store.game, g = st.game;
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(null);
  const stamp = `${g.id}|${g.t}|${(st.me.routes || []).length}|${st.me.depsWeek}`;
  useEffect(() => {
    let live = true;
    api.gget('suggest').then((r) => { if (live) { setItems(r.items || []); setError(null); } }, (e) => { if (live) { setError(e.message); setItems([]); } });
    return () => { live = false; };
  }, [stamp]);
  const apply = async (it, i) => {
    if (it.kind === 'drop' && !(await confirmDialog({ title: it.title, text: `${it.why} Closing the route removes it from every aircraft timetable.`, confirmLabel: 'Close route', danger: true }))) return;
    setBusy(i);
    await store.act(it.apply);
    setBusy(null);
  };
  const shown = items ? (all ? items : items.slice(0, 6)) : [];
  return html`<${Panel} class="mb-3" title="Suggested moves" sub="From the network advisor" flush=${true} tip=${gloss('advisor')}>
    ${items == null && html`<div class="empty"><${Spinner} /></div>`}
    ${error && html`<div class="empty">${error}</div>`}
    ${items && items.length === 0 && !error && html`<${EmptyState} title="No suggestions yet" text="The advisor needs a few months of results on your routes before it recommends changes." />`}
    <ul class="plain list">
      ${shown.map((it, i) => { const [lbl, kind] = SUG[it.kind] || [it.kind, undefined]; return html`<li key=${it.title + i}>
        <${Badge} kind=${kind} tip=${SUG_TIP[it.kind]}>${lbl}<//>
        <div class="grow"><div class="strong">${it.title}</div><div class="dim small">${it.why}</div></div>
        <div class="col tight" style="align-items:flex-end;flex:none">
          ${it.value > 0 && html`<span class="num small pos" data-tip=${tipText('Worth about', 'The advisor’s estimate of the change in monthly network profit, from the same demand model the month uses: connecting traffic and aircraft ownership included.', { note: 'An estimate for a typical month, not a promise.' })}>≈ ${money(it.value, { sign: true })}/mo</span>`}
          <div class="row tight">
            ${it.apply && html`<${Btn} small=${true} busy=${busy === i} tip=${it.kind === 'drop' ? tipText('Close the route', 'Removes it from every aircraft timetable; you are asked to confirm.', { note: 'Reopening it later starts the new-route ramp again.' }) : tipText('Apply now', it.kind === 'cut' ? 'Removes one daily round trip from an aircraft’s timetable.' : 'Adds the flying to an aircraft’s timetable at once: the scheduler picks a tail with room in its day and a good hour.', { note: it.kind === 'cut' ? 'Undo: add the round trip back on Routes.' : 'Undo: remove the round trip on Routes. Needs a slot, right or gate where those are scarce.' })} tipPos="left" onClick=${() => apply(it, i)}>Apply<//>`}
            ${it.plan && html`<${Btn} small=${true} kind=${it.apply ? 'ghost' : undefined} tip="Open the route planner with this idea filled in. Nothing changes until you schedule it there." tipPos="left" onClick=${() => planRoute(it.plan.a, it.plan.b, it.plan.model)}>Plan<//>`}
            ${Array.isArray(it.go) && it.go.length > 0 && html`<${Btn} small=${true} onClick=${() => go(...it.go)}>${it.go[0] === 'industry' ? 'Open the docket' : 'Open'}<//>`}
          </div>
        </div>
      </li>`; })}
    </ul>
    ${items && items.length > 6 && html`<div class="center" style="padding:6px"><button type="button" class="linkbtn" onClick=${() => setAll(!all)}>${all ? 'Show fewer' : `Show all ${items.length}`}</button></div>`}
  <//>`;
}

// ---------------------------------------------------------------------------------------------------
function Tiles({ me, st }) {
  const fin = me.fin || [];
  const last = fin[fin.length - 1], tail = fin.slice(-24);
  if (!last) return html`<${Panel} class="mb-3" title="Key figures"><${EmptyState} title="No results yet" text="Revenue, profit, load factor and the rest appear here after the first month has run." /><//>`;
  const yearAgo = fin.length > 12 ? fin[fin.length - 13] : null, prev = yearAgo || (fin.length > 1 ? fin[fin.length - 2] : null);
  const vs = yearAgo ? 'vs a year ago' : 'vs last month';
  const rel = (k) => (prev && prev[k] ? { delta: `${pct(last[k] / prev[k] - 1, 0, { sign: true })}`, trend: Math.sign(last[k] - prev[k]) } : {});
  const pts = (k, scale = 100, unit = ' pts') => (prev ? { delta: `${(last[k] - prev[k]) * scale >= 0 ? '+' : '−'}${Math.abs((last[k] - prev[k]) * scale).toFixed(1)}${unit}`, trend: Math.sign(last[k] - prev[k]) } : {});
  const abs = (k) => (prev ? { delta: money(last[k] - prev[k], { sign: true }), trend: Math.sign(last[k] - prev[k]) } : {});
  const spread = last.rasm - last.casm;
  const burn = last.net < 0 && me.cash > 0 ? me.cash / -last.net : null;
  const credit = me.revolver ? Math.max(0, me.revolver.limit - me.revolver.drawn) : 0;
  const burnAll = last.net < 0 && me.cash + credit > 0 ? (Math.max(0, me.cash) + credit) / -last.net : null;
  const cap = st?.world?.rm?.lf;
  const click = (where) => ({ note: `Click: ${where}.` });
  return html`<div class="tiles mb-3">
    <${KpiTile} label="Revenue" value=${money(last.rev)} ...${rel('rev')} sub=${vs} spark=${tail.map((r) => r.rev)} onClick=${() => go('finance')}
      tip=${tipText('Revenue last month', 'Everything earned in the month: tickets, premium cabins, bag fees, belly cargo, card income, subsidies and interest on cash.', ['Tickets', money(last.paxRev)], last.prem > 0 && ['Premium cabins', money(last.prem)], last.cargo > 0 && ['Belly cargo', money(last.cargo)], ['Passengers', num(last.pax)], prev && [yearAgo ? 'A year ago' : 'Month before', money(prev.rev)], click('Finance'))} />
    <${KpiTile} label="Net profit" value=${money(last.net)} ...${abs('net')} sub=${vs} spark=${tail.map((r) => r.net)} onClick=${() => go('finance')}
      tip=${gloss('margin', 'Net profit is revenue less every cost, interest and tax; it is what moves your cash and, through core earnings, the stake index.', ['Net profit', money(last.net, { sign: true })], last.ebitdar != null && ['EBITDAR', money(last.ebitdar)], click('Finance'))} />
    <${KpiTile} label="Load factor" value=${pct(last.lf, 1)} ...${pts('lf')} sub=${cap ? `ceiling ${pct(cap)} this year` : vs} spark=${tail.map((r) => r.lf)} onClick=${() => go('routes')} tip=${gloss('lf', click('Routes, where each route shows its own'))} />
    <${KpiTile} label="Yield" tip=${gloss('yield', click('Commercial'))} value=${cents(last.yield)} ...${rel('yield')} sub=${vs} spark=${tail.map((r) => r.yield)} onClick=${() => go('commercial')} />
    <${KpiTile} label="RASM vs CASM" value=${`${cents(last.rasm)} / ${cents(last.casm)}`} tip=${gloss('spread', 'RASM is all revenue ÷ seat-miles flown; CASM is all cost ÷ seat-miles flown.', last.casm > 0 && last.yield > 0 && ['Break-even load factor', pct(last.casm / last.yield)], click('Finance'))} sub="spread per seat-mile" delta=${`${spread >= 0 ? '+' : '−'}${Math.abs(spread * 100).toFixed(2)}¢`} trend=${Math.sign(spread)} spark=${tail.map((r) => r.rasm - r.casm)} onClick=${() => go('finance')} />
    <${KpiTile} label=${burn && burn < 36 ? 'Cash · runway' : 'Cash'} value=${money(me.cash)} ...${abs('cash')} sub=${burn && burn < 36 ? `${num(burn, 1)} months of runway${credit > 0 && burnAll ? ` · ${num(burnAll, 1)} with credit` : ''}` : vs} spark=${tail.map((r) => r.cash)} onClick=${() => go('finance')}
      tip=${gloss('runway', last.net < 0 ? ['Net loss last month', money(-last.net)] : ['Net profit last month', money(last.net)], burn ? ['Runway on cash alone', `${num(burn, 1)} months`] : null, burnAll && credit > 0 ? ['Runway with the credit line', `${num(burnAll, 1)} months`] : null, last.net >= 0 ? 'The airline made money last month, so the cash is not running down.' : null, click('Finance, which projects the cash month by month'))} />
    <${KpiTile} label="On time" value=${pct(me.ontime, 1)} ...${pts('ontime')} sub=${vs} spark=${tail.map((r) => r.ontime)} onClick=${() => go('schedule')} tip=${gloss('ontime', me.completion != null && ['Flights completed', pct(me.completion, 1)], click('Schedule'))} />
    <${KpiTile} label="Reputation" value=${num(me.rep)} ...${pts('rep', 1, '')} tip=${gloss('rep', me.service != null && ['Service score', num(me.service, 2)], click('Commercial'))} sub=${vs} spark=${tail.map((r) => r.rep)} onClick=${() => go('commercial')} />
    <${SeasonTile} me=${me} st=${st} />
  </div>`;
}

/**
 * the network's demand through the year: every flown route's seasonal profile (the engine's, mirrored in _rcpf.js) weighted by the business and
 * leisure passengers it carried last month, scaled so the average month is 1. The helper module is loaded on demand: Home does not wait for it.
 */
function useNetworkSeason(me) {
  const [mod, setMod] = useState(null);
  useEffect(() => { let live = true; import('./_rcpf.js').then((m) => { if (live) setMod(m); }, () => {}); return () => { live = false; }; }, []);
  return useMemo(() => {
    if (!mod) return null;
    const idx = Array(12).fill(0); let w = 0, n = 0;
    for (const r of me.routes || []) {
      const pax = r.stat?.pax || 0; if (!(pax > 0)) continue;
      const sea = mod.seasonality(r.a, r.b); if (!sea) continue;
      const b = Math.min(pax, r.stat.paxB || 0), l = pax - b;
      for (let m = 0; m < 12; m++) idx[m] += b * sea.biz[m] + l * sea.leis[m];
      w += pax; n++;
    }
    if (!(w > 0)) return null;
    const mean = idx.reduce((x, y) => x + y, 0) / 12;
    return { values: idx.map((v) => v / mean), routes: n };
  }, [mod, me.routes]);
}
/** the ninth tile: where this month sits in the year for my network */
function SeasonTile({ me, st }) {
  const sea = useNetworkSeason(me), m = st?.game?.t != null ? ((st.game.t % 12) + 12) % 12 : null;
  if (!sea || m == null) return null;
  const v = sea.values[m], order = sea.values.map((x, i) => [x, i]).sort((a, b) => b[0] - a[0]), rank = order.findIndex((x) => x[1] === m) + 1, peak = order[0][1], low = order[11][1];
  const word = rank <= 3 ? 'high season' : rank >= 10 ? 'low season' : 'shoulder season';
  return html`<div class="tile season-tile">
    <span class="label"><span>Season</span></span>
    <span class="value">${M3[m]} · ${num(v * 100)}</span>
    <span class="sub">${word} · the year peaks in ${M3[peak]} and bottoms in ${M3[low]}</span>
    <span class="spacer"></span>
    <${SeasonStrip} values=${sea.values} month=${m} label="Demand on your network" width=${204} height=${20} />
  </div>`;
}

const COSTS = [['fuel', 'Fuel'], ['crew', 'Crews'], ['maint', 'Maintenance'], ['airport', 'Airport fees'], ['stations', 'Stations'], ['service', 'Onboard service'], ['dist', 'Sales & distribution'], ['regional', 'Regional partners'],
  ['overhead', 'Overhead'], ['lease', 'Aircraft leases'], ['deprec', 'Depreciation'], ['interest', 'Interest'], ['oneTime', 'One-time items'], ['profitShare', 'Profit sharing'], ['tax', 'Tax']];
const REVS = [['paxRev', 'Tickets'], ['prem', 'Premium cabins'], ['anc', 'Bag and other fees'], ['cargo', 'Belly cargo'], ['card', 'Co-brand card'], ['subsidy', 'EAS subsidy'], ['other', 'Other']];
// ---- the month's cost lines -------------------------------------------------------------------------
// Signed as costs, the way the server books them (settleAirline): revenue − Σ lines = net profit, so Σ lines = "total cost" = rev − net.
// Asset sales are not a cost field: the server adds `gain` to pre-tax profit, so here it is the line −gain (a gain is a negative cost, a loss on sale a positive one).
// 'rest' is whatever the stored fields do not explain (each is rounded to the dollar, so a few dollars); it only becomes a line when it is big enough to see.
const COST_LINES = [...COSTS, ['gain', 'Asset sales']];
/** what is booked in each cost line — the same words as Finance › P&L (finance.js LINE_TIP), which were checked against the engine */
const COST_TIP = {
  fuel: 'Gallons burned × the price you pay: spot, or your hedge price on the hedged share.',
  crew: 'Cockpit crews, cabin crews and ground staff for the hours flown, at your wage indices and productivity steps.',
  maint: 'Line maintenance by block hour: dearer for older aircraft and small families, scaled by your maintenance spend. Heavy checks are under one-time items.',
  airport: 'Landing and terminal charges for every departure, at each airport’s cost level.',
  stations: 'The monthly overhead of every station, focus city and hub, plus gate rent and slot fees.',
  service: 'Meals, drinks and entertainment for the passengers carried.',
  dist: 'Commissions, reservations and advertising: a share of ticket revenue, lower with loose fare restrictions.',
  regional: 'The partners’ rate per block hour for your regional lines.',
  overhead: 'Head office (a share of revenue plus a fixed part), the loyalty programme, lounge running costs, extra fleet families, alliance dues and a regional subsidiary’s fixed cost.',
  lease: 'Rent on leased aircraft, fixed when each lease was signed.',
  deprec: 'The fall in the book value of owned aircraft. A cost in the accounts; no cash leaves.',
  interest: 'On aircraft loans, founding debt and the credit line drawn.',
  oneTime: 'Heavy checks, hush kits and refits, lounge fit-outs, docket purchases, fines, severance, back pay, loan fees, lease-return penalties and lost deposits.',
  profitShare: 'The share of pre-tax profit promised to employees in their contracts.',
  tax: '30% of profit after earlier losses are used up.',
  gain: 'Sale price less book value of aircraft sold. Left out of core earnings, and so of the equity value.',
};
const costOf = (F, k) => (k === 'gain' ? -(F.gain || 0) : k === 'rest' ? (F.rev || 0) - (F.net || 0) - sum(COST_LINES, ([c]) => costOf(F, c)) : F[k] || 0);
const restShows = (F) => Math.abs(costOf(F, 'rest')) > Math.max(100, Math.abs(F.rev || 0) * 1e-4);
/** a line's name with its sign said in words (colour and position never carry it alone) */
const costName = (k, label, v) => (k === 'gain' ? (v > 0 ? 'Loss on asset sales' : 'Gain on asset sales') : v < 0 ? `${label} (credit)` : label);
const C_COST = SERIES[7], C_GAIN = SERIES[0]; // costs and credits in the walk-down's colours; Finance draws "Total cost" in the same one
const share = (v, F) => (F && F.rev > 0 ? v / F.rev : null);
/** a change in points of revenue: "+1.2 pts" */
const ptsText = (p) => (p == null || !Number.isFinite(p) ? '—' : `${Math.abs(p) < 0.05 ? '' : p > 0 ? '+' : '−'}${Math.abs(p).toFixed(1)} pts`);

/** the month to compare with: the same month a year earlier when the history has it, else the month before, else nothing. Rows are found by month index, never by position. */
function compareTo(fin, F) {
  const at = (t) => fin.find((r) => r.t === t) || null;
  const year = at(F.t - 12);
  if (year) return { row: year, year: true, how: `${dateOf(year.t)}, the same month a year earlier` };
  const prev = at(F.t - 1);
  return prev ? { row: prev, year: false, how: `the previous month, ${dateOf(prev.t)} — there is no month a year back yet` } : null;
}

/** Costs view: ranked cost rows (dollars from a shared zero; amount, share of revenue and its change on every row) beside a 24-month trend */
function CostsView({ fin, F, cmp, onMonth }) {
  const [asTable, setAsTable] = useState(false);
  const [hi, setHi] = useState(null);
  const C = cmp?.row || null;
  const keys = [...COST_LINES, ...(restShows(F) ? [['rest', 'Not itemised']] : [])];
  const lines = keys.map(([k, label]) => ({ k, value: costOf(F, k), base: label })).filter((l) => l.value !== 0).sort((a, b) => b.value - a.value)
    .map((l) => { const s = share(l.value, F), was = C ? costOf(C, l.k) : null, ws = C ? share(was, C) : null; return { ...l, label: costName(l.k, l.base, l.value), share: s, was, wasShare: ws, pts: s != null && ws != null ? (s - ws) * 100 : null }; });
  const lo = Math.min(0, ...lines.map((l) => l.value)), top = Math.max(0, ...lines.map((l) => l.value)), span = top - lo || 1, signed = lo < 0;
  const cost = F.rev - F.net;
  const delta = (l) => (l.pts == null ? html`<span class="n ch muted">—</span>`
    : html`<span class=${cx('n ch', Math.abs(l.pts) < 0.05 ? 'muted' : l.pts > 0 ? 'neg' : 'pos')}>${Math.abs(l.pts) < 0.05 ? '' : l.pts > 0 ? '▲ ' : '▼ '}${ptsText(l.pts)}</span>`);
  // the trend window: 24 months ending at the latest one; it slides back only when the month on show is older than that
  const firstT = fin[0].t, lastT = fin[fin.length - 1].t, t0 = Math.max(firstT, Math.min(F.t, lastT - 23)), t1 = Math.min(lastT, t0 + 23);
  const trend = useMemo(() => { const byT = new Map(fin.map((r) => [r.t, r])), rows = []; for (let t = t0; t <= t1; t++) rows.push(byT.get(t) || null); return rows; }, [fin, t0, t1]);
  const H = hi != null ? lines[hi.i] : null;
  return html`<div>
    <div class="pnl-stats mb-2">
      <span>Revenue<b>${money(F.rev)}</b></span><span data-tip="Every cost line of the month, interest and tax included: revenue − net profit.">Total cost<b>${money(cost)}</b></span>
      <span>Net profit<b class=${cx(F.net < 0 && 'neg')}>${money(F.net)}</b></span><span data-tip=${gloss('margin')}>Margin<b class=${cx(F.net < 0 && 'neg')}>${F.rev > 0 ? pct(F.net / F.rev, 1) : '—'}</b></span>
    </div>
    <div class="pnl-split">
      <div class="bars">
        <div class="chart-head"><span class="chart-title">Where the money went, largest first</span><span class="spacer"></span>
          <button type="button" class="btn ghost sm chart-toggle" aria-pressed=${String(asTable)} onClick=${() => setAsTable(!asTable)}>${asTable ? 'Chart' : 'Table'}</button></div>
        ${lines.length === 0 ? html`<${EmptyState} title="No costs booked this month" />`
        : asTable ? html`<div class="table-wrap" style="max-height:420px"><table class="dt"><thead><tr><th></th><th class="r">Amount</th><th class="r">% of revenue</th>${C && html`<th class="r">${dateShort(C.t)}</th><th class="r">% then</th><th class="r">Change</th>`}</tr></thead>
          <tbody>${lines.map((l) => html`<tr key=${l.k}><td>${l.label}</td><td class="r">${money(l.value)}</td><td class="r">${pct(l.share, 1)}</td>${C && html`<td class="r">${money(l.was)}</td><td class="r">${pct(l.wasShare, 1)}</td><td class="r">${ptsText(l.pts)}</td>`}</tr>`)}
            <tr key="total"><td class="strong">Total cost</td><td class="r strong">${money(cost)}</td><td class="r strong">${pct(share(cost, F), 1)}</td>${C && html`<td class="r">${money(C.rev - C.net)}</td><td class="r">${pct(share(C.rev - C.net, C), 1)}</td><td class="r">${ptsText(share(cost, F) != null && share(C.rev - C.net, C) != null ? (share(cost, F) - share(C.rev - C.net, C)) * 100 : null)}</td>`}</tr></tbody></table></div>`
        : html`<div class=${cx('costbars', hi != null && 'hover')} onPointerLeave=${() => setHi(null)}>
          <div class="hd"><span>Cost line</span><span class="track"></span><span class="n">Amount</span><span class="n" data-tip="The line as a share of the month’s revenue: the fair way to compare months of different size.">% of rev.</span><span class="n">${C ? `vs ${dateShort(C.t)}` : 'Change'}</span></div>
          <ul class="plain">${lines.map((l, i) => html`<li key=${l.k} class=${cx(hi?.i === i && 'on')} onPointerEnter=${(e) => setHi({ i, y: e.currentTarget.offsetTop + e.currentTarget.offsetHeight })}>
            <span class="lbl" data-tip=${COST_TIP[l.k] ? tipText(l.label, COST_TIP[l.k]) : l.label}>${l.label}</span>
            <span class="track" aria-hidden="true">${signed && html`<i class="zero" style=${{ left: `${(-lo / span) * 100}%` }}></i>`}<i class=${cx('bar', l.value < 0 && 'gain')} style=${{ left: `${((Math.min(l.value, 0) - lo) / span) * 100}%`, width: `${(Math.abs(l.value) / span) * 100}%`, background: l.value < 0 ? C_GAIN : C_COST }}></i></span>
            <span class="n amt">${money(l.value)}</span><span class="n">${pct(l.share, 1)}</span>${delta(l)}
          </li>`)}</ul>
          ${H && html`<div class="chart-tip" style=${{ top: hi.y + 2 + 'px' }}><div class="t">${H.label}</div>
            <div class="r"><span class="k" style=${{ background: H.value < 0 ? C_GAIN : C_COST }}></span><b>${money(H.value)}</b><span>${H.share != null ? `${pct(H.share, 1)} of revenue · ` : ''}${dateOf(F.t)}</span></div>
            ${C && html`<div class="r"><span class="k" style="background:var(--s-other)"></span><b>${money(H.was)}</b><span>${H.wasShare != null ? `${pct(H.wasShare, 1)} of revenue · ` : ''}${dateOf(C.t)}</span></div>`}</div>`}
        </div>`}
        <div class="muted xs mt-2">${cmp ? html`Change is the line’s share of revenue, in points, against ${cmp.how}. <span class="pos">▼</span> a smaller share of revenue, <span class="neg">▲</span> a larger one.` : fin.length > 1 ? `Nothing to compare ${dateOf(F.t)} with: the record holds neither the month a year earlier nor the month before it.` :'Nothing to compare with yet: the change column fills in once a second month has run.'}</div>
      </div>
      <div class="trend">
        <${TrendChart} title=${`Trend · ${plural('month', trend.length)}`} height=${220} format=${(v) => money(v)} labels=${(i) => dateShort(t0 + i)} mark=${F.t - t0}
          lines=${[{ name: 'Revenue', data: trend.map((r) => r && r.rev), color: SERIES[0] }, { name: 'Total cost', data: trend.map((r) => r && r.rev - r.net), color: C_COST }]}
          bars=${{ name: 'Net profit', data: trend.map((r) => r && r.net), color: SERIES[2] }}
          onPick=${(i) => { if (trend[i]) onMonth(trend[i]); }} />
        <div class="muted xs mt-2">${dateOf(F.t)} is marked. Click a month to show it.</div>
      </div>
    </div>
  </div>`;
}

/** What changed: a bridge from net profit in the comparison month to net profit this month. One step for revenue, one per cost line that moved materially, the small ones grouped. */
function bridgeSteps(F, C) {
  const arrow = (up) => (up ? '↑' : '↓'), was = dateShort(C.t);
  const moves = COST_LINES.map(([k, label]) => ({ k, label, now: costOf(F, k), was: costOf(C, k) })).map((m) => ({ ...m, effect: m.was - m.now })).filter((m) => m.effect !== 0)
    .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
  // material: the biggest movers, taken until what is left is under a tenth of all cost movement (eight lines at most); the rest is one "Other costs" step
  const moved = sum(moves, (m) => Math.abs(m.effect));
  let n = 0, left = moved;
  while (n < moves.length && n < 8 && left > moved * 0.1) left -= Math.abs(moves[n++].effect);
  if (moves.length - n === 1) n = moves.length; // a group of one is just that line
  const big = moves.slice(0, n), small = moves.slice(n);
  const dRev = F.rev - C.rev;
  const other = F.net - C.net - dRev - sum(big, (m) => m.effect); // the small lines plus any rounding, so the bridge closes exactly on this month's net profit
  const tone = (v) => (v > 0 ? 'var(--good)' : v < 0 ? 'var(--bad)' : undefined);
  const steps = [{ label: `Net profit · ${was}`, value: C.net, total: true }];
  if (dRev) steps.push({ label: `Revenue ${arrow(dRev > 0)}`, value: dRev, color: tone(dRev), note: `revenue ${money(F.rev)}, was ${money(C.rev)}${C.rev > 0 ? ` (${pct(F.rev / C.rev - 1, 1, { sign: true })})` : ''}` });
  for (const m of big) {
    steps.push(m.k === 'gain' ? { label: `Asset sales ${arrow(m.effect > 0)}`, value: m.effect, color: tone(m.effect), note: `${money(-m.now)} on asset sales, was ${money(-m.was)}` }
      : { label: `${m.label} ${arrow(m.now > m.was)}`, value: m.effect, color: tone(m.effect), note: `cost ${money(m.now)}, was ${money(m.was)}` });
  }
  if (small.length > 0 || Math.abs(other) > Math.max(100, Math.abs(F.rev || 0) * 1e-4)) {
    steps.push({ label: `Other costs ${arrow(other < 0)}`, value: other, color: tone(other), note: small.length ? `${small.map((m) => (m.k === 'gain' ? 'asset sales' : m.label.toLowerCase())).join(', ')}` : 'not itemised' });
  }
  steps.push({ label: `Net profit · ${dateShort(F.t)}`, value: F.net, total: true });
  return steps;
}
function ChangeView({ fin, F, cmp }) {
  if (!cmp) {
    return html`<${EmptyState} title="Nothing to compare with yet" text=${fin.length > 1 ? `The record holds neither the month a year before ${dateOf(F.t)} nor the month before it. Step to another month to see what changed.` :'This view walks from one month’s net profit to the next, so it needs a second month of results. It fills in after the next month has run.'} />`;
  }
  const C = cmp.row, d = F.net - C.net;
  return html`<div>
    <${Waterfall} steps=${bridgeSteps(F, C)} share=${false} format=${(v) => money(v, { sign: true })} title=${`Net profit, ${dateOf(C.t)} → ${dateOf(F.t)}: ${d === 0 ? 'no change' : money(d, { sign: true })}`}
      actions=${html`<${Legend} items=${[{ name: 'Raised profit', color: 'var(--good)' }, { name: 'Cut profit', color: 'var(--bad)' }]} />`} />
    <div class="muted xs mt-2">Compared with ${cmp.how}. ↑ ↓ say whether the line itself rose or fell; the bar and the amount are what that did to net profit.</div>
  </div>`;
}

const PNL_VIEWS = [{ id: 'costs', label: 'Costs', tip: 'Every cost line of the month, largest first, with its share of revenue and how that share moved; a 24-month trend beside it.' },
  { id: 'change', label: 'What changed', tip: 'A bridge from net profit a year ago (or last month) to this month: what revenue and each cost line added or took away.' },
  { id: 'walk', label: 'Walk-down', tip: 'From revenue down to net profit, one cost line at a time.' }];
const PNL_VIEW_KEY = 'home.pnlView';
function PnL({ me }) {
  const fin = me.fin || [];
  const [back, setBack] = useState(0);
  const [view, setView] = useState(() => { const v = local.get(PNL_VIEW_KEY, 'costs'); return PNL_VIEWS.some((x) => x.id === v) ? v : 'costs'; });
  if (!fin.length) return null;
  const idx = Math.max(0, fin.length - 1 - back), F = fin[idx];
  const cmp = compareTo(fin, F);
  let body;
  if (view === 'walk') {
    const steps = [{ label: 'Revenue', value: F.rev, total: true }];
    for (const [k, label] of COSTS) if (F[k]) steps.push({ label, value: -F[k], note: COST_TIP[k] });
    if (F.gain) steps.push({ label: 'Asset sales', value: F.gain });
    steps.push({ label: 'Net profit', value: F.net, total: true });
    body = html`<${Waterfall} steps=${steps} />`;
  } else if (view === 'change') body = html`<${ChangeView} fin=${fin} F=${F} cmp=${cmp} />`;
  else body = html`<${CostsView} fin=${fin} F=${F} cmp=${cmp} onMonth=${(row) => { const i = fin.indexOf(row); if (i >= 0) setBack(fin.length - 1 - i); }} />`;
  return html`<${Panel} class="mb-3" title=${`Profit and loss · ${dateOf(F.t)}`} sub=${`${num(F.pax)} passengers · ${pct(F.lf)} load factor · margin ${pct(F.rev ? F.net / F.rev : 0, 1)}`}
    actions=${html`<${PillTabs} small=${true} label="Profit and loss view" tabs=${PNL_VIEWS} value=${view} onChange=${(v) => { setView(v); local.set(PNL_VIEW_KEY, v); }} />
      <${Why} label="revenue mix" title=${`Revenue · ${dateOf(F.t)}`} items=${[...REVS.filter(([k]) => F[k]).map(([k, label]) => ({ label, value: F[k] })), { label: 'Total', value: F.rev, total: true }]} />
      <span class="btn-group"><${Btn} small=${true} icon=${true} aria-label="Earlier month" disabled=${idx <= 0} tip=${idx <= 0 ? tipText(null, { warn: 'This is the first month on record.' }) : `Show ${dateOf(fin[idx - 1].t)}`} tipPos="left" onClick=${() => setBack(back + 1)}>‹<//><${Btn} small=${true} icon=${true} aria-label="Later month" disabled=${back <= 0} tip=${back <= 0 ? tipText(null, { warn: 'This is the latest month.' }) : `Show ${dateOf(fin[idx + 1].t)}`} tipPos="left" onClick=${() => setBack(back - 1)}>›<//></span>`}>
    ${body}
  <//>`;
}

// ---------------------------------------------------------------------------------------------------
function Inbox({ store, focus }) {
  const me = store.me, ref = useRef(null);
  const [kind, setKind] = useState('all');
  const inbox = me.inbox || [];
  const kinds = useMemo(() => [...new Set(inbox.map((x) => KIND_LABEL[x.kind] || x.kind))], [inbox]);
  useEffect(() => { if (focus) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [focus]);
  const list = inbox.filter((x) => kind === 'all' || (KIND_LABEL[x.kind] || x.kind) === kind).slice().reverse();
  const clear = async () => { if (await confirmDialog({ title: 'Clear the inbox?', text: 'Every message is removed. Decisions and deadlines are not affected.', confirmLabel: 'Clear inbox' })) store.act({ type: 'inboxClear' }); };
  return html`<div ref=${ref} style="scroll-margin-top:190px"><${Panel} class="mb-3" title="Inbox" sub=${inbox.length ? plural('message', inbox.length) : undefined} flush=${true}
    actions=${inbox.length > 0 && html`<${Btn} small=${true} kind="ghost" tip=${tipText('Clear the inbox', 'Removes every message for everyone who manages this airline. Decisions, deadlines and the activity log are not affected.', { note: 'Cannot be undone; you are asked to confirm.' })} tipPos="left" onClick=${clear}>Clear<//>`}>
    ${kinds.length > 1 && html`<div style="padding:8px 12px 0;overflow-x:auto"><${PillTabs} small=${true} tabs=${[{ id: 'all', label: 'All' }, ...kinds.map((k) => ({ id: k, label: k }))]} value=${kind} onChange=${setKind} /></div>`}
    ${list.length === 0 ? html`<${EmptyState} title="Inbox is empty" text="Messages from your deputies, the docket, unions and lenders arrive here each month." />`
      : html`<ul class="plain list scroll-y" style="max-height:420px">${list.slice(0, 80).map((x, i) => html`<li key=${i}><span class="when">${dateShort(x.t)}</span><div class="grow">${kindBadge(x)} <span><${MsgText} text=${x.text} />${kindGo(x)}</span></div></li>`)}</ul>`}
  <//></div>`;
}

function News({ st }) {
  const news = (st.news || []).slice().reverse();
  const events = st.world?.events || [];
  const byName = new Map((st.airlines || []).map((a) => [a.name, a]));
  return html`<${Panel} title="News" flush=${true} actions=${html`<a class="small" href=${href('industry', 'news')}>All news</a>`}>
    ${events.length > 0 && html`<div class="row tight" style="padding:8px 12px 0">${events.map((e, i) => html`<${Badge} key=${i} kind=${e.kind === 'shock' ? 'warn' : 'info'} tip=${tipText(e.title, e.kind === 'shock' ? 'A shock to the economy in effect now.' : 'An event in effect now.', ['Lasts', `${plural('more month', e.left)}${realTimeFor(e.left, st.game) ? ` · ${realTimeFor(e.left, st.game)}` : ''}`], { note: 'Its numbers are in the news item of the same name.' })}>${e.title}<//>`)}</div>`}
    ${news.length === 0 ? html`<${EmptyState} title="No news yet" />` : html`<ul class="plain list scroll-y" style="max-height:420px">${news.slice(0, 30).map((n, i) => { const ms = n.kind === 'milestone', who = ms ? byName.get(String(n.title).split(':')[0]) : null; return html`<li key=${i} class=${cx('news-item', ms && 'milestone')}><span class="when">${dateShort(n.t)}</span><div class="grow"><div class="title">${who && html`<${TailFin} airline=${who} size=${14} />`}${n.title} <${Badge} kind=${ms ? 'accent' : undefined}>${NEWS_KIND[n.kind] || n.kind}<//></div><div class="text">${n.text}</div></div></li>`; })}</ul>`}
  <//>`;
}

/** Company history: my founding, milestones and decade trophies (from the public record, which carries them) */
function History({ st }) {
  const me = st.me, pub = (st.airlines || []).find((a) => a.id === me.id) || me;
  const rec = { ...pub, foundedT: pub.foundedT ?? me.foundedT, name: me.name };
  const n = historyOf(rec).length, ms = (rec.milestones || []).length;
  return html`<${Panel} class="mt-3" title="Company history" sub=${ms ? plural('milestone', ms) : undefined} actions=${html`<${Trophies} airline=${rec} />`}
    tip=${tipText('Company history', 'Firsts and round numbers, recorded as they happen: fleet and destination counts, passengers in a month, the first profitable year, the first international and intercontinental routes, widebody service, stake-index marks, anniversaries.', 'Decade awards are added when a decade closes. They are bragging rights: only decade points decide the campaign.')}>
    <${CompanyHistory} airline=${rec} limit=${n > 9 ? 8 : 9} />
  <//>`;
}

// ---------------------------------------------------------------------------------------------------
export default function Home({ store, args }) {
  const st = store.game, me = store.me;
  if (!st || !me) return html`<${EmptyState} title="No airline yet" text="Found an airline to see your check-in page." />`;
  return html`<div>
    <${Banners} st=${st} />
    <div class="grid">
      <div class="c8">
        <${FirstMonths} st=${st} />
        <${Away} st=${st} />
        <${NeedsYou} store=${store} />
        <${Tiles} me=${me} st=${st} />
        <${PnL} me=${me} />
      </div>
      <div class="c4">
        <${Suggestions} store=${store} />
        <${Inbox} store=${store} focus=${args?.[0] === 'inbox'} />
        <${News} st=${st} />
        <${History} st=${st} />
      </div>
    </div>
  </div>`;
}
