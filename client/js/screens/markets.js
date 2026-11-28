// Markets: explore every market from an origin airport — size, mix, fares, the Rest of Industry, who serves it, legality — with
// seasonality and the airport's scarce resources. Deep link: #/…/markets/<origin>/<destination>
import { html, useState, useEffect, useMemo, useRef } from '/vendor/preact.mjs';
import { api, go, planRoute, money, usd, pct, num, dateOf, deadlineLabel, airport, airports, distanceMi, monthOf, plural, clamp, apCode, apSearch, airlineCode, useCodeMode } from '../lib.js';
import { cx, Panel, Btn, Badge, Code, AirlineTag, DataTable, Select, Toggle, AirportPicker, EmptyState, Spinner, Why, Info, tip as tx, airlineTip } from '../ui.js';
import { gloss, Term } from '../glossary.js';
import { K, MONTHS, SEASON_LABEL, pairKey, useFetch, fetchMarket, peekMarket, monthStamp, routeHints, isForeign, slotControlled, seasonality, bizShareOf, metroOf, times, SearchBox, Heatmap, Pair, MarketPicture, ROI_COLOR, Formula } from './_rcpf.js';

const BATCH = 30;
const RWY = { 1: 'short strip (STOL types only)', 2: 'short runway (regional aircraft and small jets)', 3: 'standard runway', 4: 'long runway (any aircraft)' };

/** unscaled gravity guess for a market from static data (world.js builds the real matrix from the same ingredients) */
function gravity(A, B) {
  const ma = metroOf(A.id), mb = metroOf(B.id); if (!ma || !mb || ma === mb) return 0;
  const d = distanceMi(A, B), short = Math.pow(clamp((d - 70) / 330, 0, 1), 1.15);
  let k = 1;
  const homeA = !isForeign(A), homeB = !isForeign(B);
  if (homeA && homeB && A.ctry !== B.ctry) k *= 0.3;
  if (A.ctry === 'CA' && B.ctry === 'CA') k *= 1.5;
  k *= 1 - 0.6 * ma.leis * mb.leis;
  return ma.od * mb.od * short * Math.pow(d + 250, -0.72) * k;
}

function Seasonality({ a, b, t, bizShare }) {
  const s = seasonality(a, b);
  if (!s) return null;
  const bs = bizShare ?? (b ? bizShareOf(a, b) : metroOf(a)?.biz * 0.5) ?? 0.3;
  const total = s.biz.map((v, i) => v * bs + s.leis[i] * (1 - bs));
  const peak = total.indexOf(Math.max(...total)), low = total.indexOf(Math.min(...total));
  return html`<div>
    <${Heatmap} cols=${MONTHS.map((m) => m[0])} mark=${monthOf(t)} lo=${0.5} hi=${1.6} format=${(v) => num(v * 100)}
      cellTip=${(r, i, v) => tx(`${r.label} · ${MONTHS[i]}${i === monthOf(t) ? ' (this month)' : ''}`, `Demand index ${num(v * 100)}: ${v >= 1 ? `${pct(v - 1)} above` : `${pct(1 - v)} below`} the yearly average.`, r.label === 'All travellers' ? `Blended for this market’s mix: ${pct(bs)} business.` : null, ['Peak month', `${MONTHS[r.values.indexOf(Math.max(...r.values))]} · ${num(Math.max(...r.values) * 100)}`], ['Low month', `${MONTHS[r.values.indexOf(Math.min(...r.values))]} · ${num(Math.min(...r.values) * 100)}`])}
      rows=${[{ label: 'Business', values: s.biz }, { label: 'Leisure', values: s.leis }, { label: 'All travellers', values: total }]} />
    <p class="muted xs mt-2">Demand index by month, 100 = the yearly average${b ? '' : ` for traffic to and from ${airport(a)?.city}`}. Peak ${MONTHS[peak]} (${num(total[peak] * 100)}), low ${MONTHS[low]} (${num(total[low] * 100)}); the outlined column is this month.
      Leisure follows the ${b ? `more leisure-oriented end, ${s.dest.name}` : 'city'}: a ${SEASON_LABEL[s.kind] || 'typical'}${s.kind === 'biz' || s.kind === 'flat' ? ', so the national holiday pattern applies' : ''}.</p>
  </div>`;
}

function AirportCard({ store, id }) {
  const st = store.game, me = store.me, g = st.game, a = airport(id);
  const info = useFetch(id, monthStamp(st), () => api.gget(`airport/${id}`));
  const d = info.data;
  if (!a) return null;
  const held = d ? d.holders.reduce((s, h) => s + (h.gates || 0), 0) : 0;
  return html`<${Panel} title=${html`<${Code} ap=${a.id} link=${true} /> ${a.name}`} sub=${[a.city, a.sub, a.ctry].filter(Boolean).join(', ')} flush=${true}
    actions=${html`<${Btn} small=${true} kind="ghost" tip=${tx(`${apCode(a.id)} on the Network map`, 'Its card: your station there, gates, runways and the round-trip tools.')} onClick=${() => go('network', a.id)}>Network<//>${me?.stations?.[a.id] && html`<${Btn} small=${true} kind="ghost" tip=${tx(`Your day at ${apCode(a.id)}`, 'Bank times, gates in use, runway use and every aircraft through here.')} onClick=${() => go('schedule', a.id)}>Schedule<//>`}<${Btn} small=${true} kind="ghost" tip=${tx(`${apCode(a.id)} on the Flight tracker`, 'Its departures and arrivals board for a typical day of this month, every airline included.')} onClick=${() => go('track', 'airport', a.id)}>Board<//>`}>
    <div style="padding:var(--sp-3)">
      <dl class="dl">
        <dt><span class="term" tabindex="0" data-tip=${tx('Local traffic', 'Passengers a year who start or end their trip here, at 2019 scale. It sets the size of every market from this airport; connecting passengers are not in it.', 'Airports of one metro area share its travellers.')}>Local traffic</span></dt><dd>${num(a.od, a.od < 10 ? 1 : 0)}M passengers a year (2019 scale)${d && d.metroAirports.length > 1 ? ` of ${num(d.metroOd, 0)}M in the metro` : ''}</dd>
        <dt><span class="term" tabindex="0" data-tip=${tx('Traveller mix', 'How business-oriented and how leisure-oriented the city is, each on its own 0–100% scale (they need not add up).', 'Business cities give markets with more business travellers and a steadier year; leisure destinations follow their season.')}>Traveller mix</span></dt><dd>${pct(a.biz)} business-oriented · ${pct(a.leis)} leisure-oriented</dd>
        <dt><span class="term" tabindex="0" data-tip=${tx('Cost level', 'What flying here costs against the average airport (1.00×). It multiplies gate rent and airport charges.')}>Cost level</span></dt><dd>${times(a.cost)} the average airport</dd>
        <dt><span class="term" tabindex="0" data-tip=${tx('Runway', 'Which aircraft can use the airport.', ['1', RWY[1]], ['2', RWY[2]], ['3', RWY[3]], ['4', RWY[4]], { note: 'An aircraft type needs a runway of its class or better at both ends of a route.' })}>Runway</span></dt><dd>${RWY[a.rwy] || `class ${a.rwy}`}</dd>
        ${a.eas && html`<dt><${Term} id="eas">Essential Air Service<//></dt><dd>${d?.eas ? html`contract held by <${AirlineTag} id=${d.eas.holder} link=${true} />, ${money(d.eas.subsidy)} a month to ${dateOf(d.eas.endT)}` : 'eligible; no contract in force (contracts are let on the docket)'}</dd>`}
      </dl>
      ${info.error && html`<div class="banner bad mt-2"><span class="ico">!</span><div>${info.error}</div></div>`}
      ${!d && !info.error && html`<div class="empty"><${Spinner} /></div>`}
      ${d && html`<div>
        <div class="rc-sec"><h4>Gates</h4><${Info} tip=${gloss('gates', d.constrained ? ['Pool here', `${num(d.pool)} · ${num(Math.max(0, d.pool - held))} free`] : ['Here', 'no limit: leased as timetables need them'], me?.stations?.[id] && ['You hold', num(me.stations[id].gates || 0)])} /><span class="muted">${d.constrained ? `a pool of ${num(d.pool)} · ${num(Math.max(0, d.pool - held))} free` : 'leased as timetables need them: no limit here'}</span></div>
        ${d.constrained && html`<div class="rc-share"><div class="bar" style="height:10px">${d.holders.filter((h) => h.gates > 0).map((h) => html`<i key=${h.id} style=${{ flex: `${h.gates} 1 0`, background: h.color }} data-tip=${tx(h.name, ['Gates held', num(h.gates)], ['Share of the pool', pct(h.gates / Math.max(1, d.pool))], ['Daily departures last month', num(h.deps, h.deps % 1 ? 1 : 0)])}></i>`)}<i style=${{ flex: `${Math.max(0.001, d.pool - held)} 1 0`, background: 'var(--surface-3)' }} data-tip=${tx('Free gates', `${num(Math.max(0, d.pool - held))} of ${num(d.pool)} are not leased. They go to whoever’s timetable needs them next; if the pool cannot cover everyone, the smallest holder is served first.`)}></i></div></div>`}
        ${d.runway && html`<div class="rc-sec"><h4>Runways</h4><${Info} tip=${tx('Runway capacity', `Arrivals and departures an hour the runways here handle in good conditions: ${num(d.runway.capAll)} for all the airport’s traffic, about ${num(d.runway.cap)} for the airlines in this game (the rest of the industry flies the rest). When the busiest hour goes past 80% of that, delays build fast and every airline flying here loses punctuality.`, d.runway.busy && ['Busiest hour last month', `${num(d.runway.busy.peak, d.runway.busy.peak % 1 ? 1 : 0)} arrivals and departures`], d.runway.delay > 0 && ['Punctuality lost per flight', `${num(d.runway.delay * 100, 1)} points`])} /><span class="muted">${d.runway.busy ? `${num(d.runway.busy.peak, d.runway.busy.peak % 1 ? 1 : 0)} of about ${num(d.runway.cap)} movements in the busiest hour${d.runway.delay > 0 ? ' · delays' : ''}` : `about ${num(d.runway.cap)} movements an hour for this game’s airlines · not busy`}</span></div>`}
        ${d.changes?.length > 0 && html`<div class="rc-sec"><h4>Changes</h4><${Info} tip=${tx('Changes at this airport', 'New airports, runways and terminals through the game, as they happened, and the ones announced but still to come.', { note: 'An announcement gives what was promised, not what will happen: dates slip. Denver International opened 16 months late.' })} /></div><ul class="ap-changes">${d.changes.map((c, i) => html`<li key=${i} class=${c.done ? 'done' : 'ahead'}><b data-tip=${c.done ? undefined : 'Announced; the opening date is not certain until it happens.'}>${c.done ? dateOf(c.t) : 'Announced'}</b> ${c.title}<div class="muted small">${c.text}</div></li>`)}</ul>`}
        ${d.slotControlled && html`<div class="rc-sec"><h4>Slots</h4><${Info} tip=${gloss('slots', ['Pool here', num(d.slotPool)], ['Held by airlines', num(d.slotsHeld)])} /><span class="muted">${num(d.slotPool)} daily departures in all · ${num(d.slotsHeld)} held by airlines · 1 slot = 1 daily departure</span></div>`}
      </div>`}
    </div>
    ${d && d.holders.length > 0 && html`<div class="table-wrap"><table class="dt">
      <thead><tr><th>Airline</th><th class="has-tip" data-tip=${tx('Station', ['Station', 'flown to; no connections sold'], ['Focus', 'a small connecting point'], ['Hub', 'a connecting complex with banks'], { note: 'Hubs and focus cities must be in the airline’s home country.' })}><span class="th-l">Station</span></th>
        <th class="r has-tip" data-tip=${gloss('gates')}><span class="th-l">Gates</span></th><th class="r has-tip" data-tip=${tx('Departures', 'Daily departures from this airport last month.')}><span class="th-l">Deps</span></th>${d.slotControlled && html`<th class="r has-tip" data-tip=${gloss('slots')}><span class="th-l">Slots</span></th>`}<th class="r has-tip" data-tip=${gloss('lounge', { note: 'The figure is lounge seats.' })}><span class="th-l">Lounge</span></th></tr></thead>
      <tbody>${d.holders.map((h) => html`<tr key=${h.id} class=${h.id === me?.id ? 'active' : ''}><td><${AirlineTag} id=${h.id} link=${h.id !== me?.id} /></td><td>${h.type === 'hub' ? html`<${Badge} kind="accent" tip=${gloss('hub')}>hub<//>` : h.type === 'focus' ? html`<${Badge} kind="info" tip=${gloss('focus')}>focus<//>` : html`<span class="muted" data-tip=${gloss('station')}>station</span>`}</td>
        <td class="r">${num(h.gates)}</td><td class="r">${num(h.deps, h.deps % 1 ? 1 : 0)}</td>${d.slotControlled && html`<td class="r">${num(h.slots)}</td>`}<td class="r">${h.lounge ? num(h.lounge) : '—'}</td></tr>`)}</tbody></table></div>`}
    ${d && d.holders.length === 0 && html`<div class="muted small" style="padding:0 var(--sp-3) var(--sp-3)">No player airline has a station here: whoever flies it first meets only the Rest of Industry.</div>`}
    ${d && html`<div style="padding:var(--sp-3)">
      ${Object.keys(d.rights || {}).length > 0 && html`<div><div class="rc-sec"><h4>Traffic rights</h4><${Info} tip=${gloss('rights')} /></div>
        <dl class="dl">${Object.entries(d.rights).map(([flag, r]) => html`<dt key=${flag}>${flag === 'US' ? 'US airlines' : 'Canadian airlines'}</dt><dd key=${flag + 'v'}>${r.needs ? `bilateral rights needed · ${plural('daily flight', r.supply)} exist in all${me?.ctry === flag ? ` · you hold ${num(me.rights?.[id] || 0)}` : ''}` : 'open skies: no rights needed'}</dd>`)}</dl></div>`}
      ${d.metroAirports.length > 1 && html`<div><div class="rc-sec"><h4>Same metro</h4><${Info} tip=${tx('Same metro', 'Demand is between metro areas. Every airport of a metro competes for the same travellers, weighted by how convenient it is, business travellers minding access most.', { note: 'Click an airport to explore markets from it.' })} /><span class="muted">these airports compete for the same travellers</span></div>
        <div class="row tight">${d.metroAirports.map((x) => html`<button type="button" key=${x} class=${cx('chip', x === id && 'on')} data-tip=${tx(airport(x)?.name || x, ['Local traffic', `${num(airport(x)?.od, 1)}M passengers a year`], airport(x)?.slot && ['Slots', 'slot-controlled'], airport(x)?.con && ['Gates', 'limited pool'], { note: x === id ? 'The airport on show.' : 'Click to explore markets from here.' })} onClick=${() => go('markets', x)}><span class="code">${apCode(x)}</span><span class="muted xs">${num(airport(x)?.od, 1)}M</span></button>`)}</div></div>`}
    </div>`}
  <//>`;
}

function Opportunities({ store, origin, rows }) {
  const st = store.game, me = store.me;
  const sug = useFetch('suggest', `${monthStamp(st)}|${(me.routes || []).length}`, () => api.gget('suggest'));
  const ideas = (sug.data?.items || []).filter((x) => x.kind === 'new' && x.plan);
  const seen = new Set(ideas.map((x) => pairKey(x.plan.a, x.plan.b)));
  const metros = new Set();
  const mine = rows.filter((r) => r.m && !r.served && !r.metroServed && !r.blocked && !seen.has(pairKey(origin, r.id))).sort((x, y) => y.od - x.od).filter((r) => (metros.has(r.metro) ? false : metros.add(r.metro))).map((r) => ({ ...r, score: r.real * (r.m.noRoi ? 1 : Math.max(0.15, r.m.roi)) })).sort((x, y) => y.score - x.score).slice(0, 6);
  return html`<${Panel} title="Largest under-served markets" sub="where you have no nonstop" flush=${true}
    tip=${tx('Largest under-served markets', 'Advisor rows were tested with the real demand model. The others are the biggest markets you do not fly from here, ranked by travellers a month × how strongly the Rest of Industry still holds them; one airport per metro.', { note: 'Plan opens the route planner: a what-if, nothing is scheduled.' })}>
    ${sug.loading && !sug.data && html`<div class="empty"><${Spinner} /></div>`}
    ${ideas.map((it, i) => html`<div class="rc-idea" key=${'s' + i}><div class="grow"><div class="strong"><${Pair} a=${it.plan.a} b=${it.plan.b} link=${true} /> <span class="dim" style="font-weight:400">${airport(it.plan.b)?.city}</span> <${Badge} kind="info" tip=${gloss('advisor')}>advisor<//></div><div class="dim small">${it.why}</div></div>
      <${Btn} small=${true} tipPos="left" tip="Open the route planner with this idea filled in. Nothing is scheduled." onClick=${() => planRoute(it.plan.a, it.plan.b, it.plan.model)}>Plan<//></div>`)}
    ${mine.map((r) => html`<div class="rc-idea" key=${r.id}><div class="grow"><div class="strong"><${Pair} a=${origin} b=${r.id} link=${true} /> <span class="dim" style="font-weight:400">${r.city}</span></div>
      <div class="dim small">${num(r.real)} travellers a month, ${pct(r.biz)} business${r.m.noRoi ? html` · <span class="term" tabindex="0" data-tip=${gloss('roi', { note: 'No airline outside the game flies this market: whatever travellers you do not carry stay home.' })}>no industry service</span>` : html` · <span class="term" tabindex="0" data-tip=${gloss('roi', ['Here', num(r.m.roi, 2)], { note: '1.00 = the rest of the industry still serves the market in full; it leaves as player airlines carry the traffic.' })}>industry strength ${num(r.m.roi, 2)}</span>`}${r.carriers.length ? ` · ${plural('airline', r.carriers.length)} already there` : ''} · ${num(r.d)} mi</div></div>
      <${Btn} small=${true} tipPos="left" tip="Open the route planner for this pair: what it would carry and earn. Nothing is scheduled." onClick=${() => planRoute(origin, r.id)}>Plan<//></div>`)}
    ${sug.data && !ideas.length && !mine.length && html`<${EmptyState} title="Nothing stands out" text="No unserved market from here is both large and weakly held. Size up more destinations in the table, or try another origin." />`}
  <//>`;
}

export default function Markets({ store, args = [] }) {
  const st = store.game, me = store.me, g = st?.game;
  const stamp = monthStamp(st);
  const codes = useCodeMode(); // route notes are built with the displayed codes: rebuild them when the preference changes
  const defOrigin = useMemo(() => {
    if (!me) return null;
    const hubs = Object.entries(me.stations || {}).filter(([, s]) => s.type !== 'station').sort((x, y) => (y[1].deps || 0) - (x[1].deps || 0) || (y[1].type === 'hub') - (x[1].type === 'hub'));
    return hubs[0]?.[0] || me.home;
  }, [me?.id, me?.stations]);
  const origin = airport(args[0]) ? args[0] : defOrigin;
  const dest = airport(args[1]) && args[1] !== origin ? args[1] : null;
  const [limit, setLimit] = useState(BATCH);
  const [, bump] = useState(0);
  const [f, setF] = useState({ where: 'all', unserved: false, q: '' });
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => { setLimit(BATCH); }, [origin]);

  // every destination, ranked by a gravity guess until its real market has been fetched
  const base = useMemo(() => {
    const A = airport(origin); if (!A || !me) return [];
    const oc = apCode(origin); // notes about the origin start with its displayed code
    const mine = new Map(); for (const r of me.routes || []) mine.set(pairKey(r.a, r.b), r);
    const metroServed = new Set(); for (const r of me.routes || []) { const x = airport(r.a), y = airport(r.b); if (x && y) metroServed.add(x.metro < y.metro ? `${x.metro}|${y.metro}` : `${y.metro}|${x.metro}`); }
    return airports().filter((B) => B.id !== origin && B.metro !== A.metro).map((B) => {
      const h = routeHints(me.ctry, origin, B.id, g.t);
      const route = mine.get(pairKey(origin, B.id));
      return { id: B.id, city: B.city, od: B.od, metro: B.metro, multi: (metroOf(B.id)?.airports.length || 1) > 1, where: B.ctry === me.ctry ? 'home' : isForeign(B) ? 'intl' : 'border', ctry: B.ctry, sub: B.sub, d: Math.round(distanceMi(A, B)), grav: gravity(A, B), blocked: h.blocked, notes: h.notes.filter((n) => !n.text.startsWith(oc)), originNotes: h.notes.filter((n) => n.text.startsWith(oc)), route, served: !!route,
        metroServed: metroServed.has(A.metro < B.metro ? `${A.metro}|${B.metro}` : `${B.metro}|${A.metro}`), search: `${apSearch(B.id)} ${B.city} ${B.name}`.toLowerCase() };
    }).sort((x, y) => y.grav - x.grav);
  }, [origin, me?.routes, me?.ctry, g?.t, codes]);

  // fetch the real market for the shortlist (and the open row), a few at a time
  useEffect(() => {
    if (!origin || !base.length) return undefined;
    let live = true;
    const want = base.slice(0, limit).map((r) => r.id); if (dest && !want.includes(dest)) want.unshift(dest);
    const todo = want.filter((id) => peekMarket(origin, id, stamp) === undefined);
    let i = 0, timer = null;
    const tick = () => { if (!timer) timer = setTimeout(() => { timer = null; if (live && alive.current) bump((x) => x + 1); }, 120); };
    const next = () => { if (!live || i >= todo.length) return; const id = todo[i++]; fetchMarket(origin, id, stamp).then(() => { tick(); next(); }); };
    for (let k = 0; k < 6; k++) next();
    return () => { live = false; clearTimeout(timer); };
  }, [origin, dest, limit, stamp, base]);

  const rows = useMemo(() => {
    const got = [];
    const out = base.map((r) => {
      const m = peekMarket(origin, r.id, stamp);
      if (!m) return { ...r, m: null };
      const real = m.realB + m.realL;
      if (r.grav > 0 && real > 0) got.push(real / r.grav);
      return { ...r, m, real, biz: real > 0 ? m.realB / real : null, carriers: (m.by || []).filter((e) => e.pax > 0 && e.id !== me.id), mine: (m.by || []).find((e) => e.id === me.id) };
    });
    got.sort((x, y) => x - y);
    const scale = got.length ? got[Math.floor(got.length / 2)] : null;
    for (const r of out) { r.size = r.m ? r.real : scale != null ? r.grav * scale : null; if (!r.m) r.biz = bizShareOf(origin, r.id); }
    return out;
  }, [base, stamp, origin, limit, dest, me?.id, /* re-read the cache as answers arrive */ peekCount(base, origin, stamp, limit, dest)]);

  if (!st || !me) return html`<${EmptyState} title="No airline yet" text="Found an airline to explore markets." />`;
  const q = f.q.trim().toLowerCase();
  const shown = rows.filter((r) => (f.where === 'all' || r.where === f.where) && (!f.unserved || !r.served) && (!q || r.search.includes(q)));
  const sel = dest ? rows.find((r) => r.id === dest) : null;
  const mkSel = dest ? { data: peekMarket(origin, dest, stamp) || null, error: null } : null;
  const loaded = rows.filter((r) => r.m).length;
  const hubs = Object.entries(me.stations || {}).filter(([, s]) => s.type !== 'station').map(([id]) => id);

  const noteTip = { rights: gloss('rights'), slots: gloss('slots'), gates: gloss('gates') };
  const columns = [
    { key: 'id', label: 'To', tip: tx('Destination', 'Every airport outside the origin’s own metro area. Click a row for the market, its seasons and the airport.'), render: (r) => html`<${Code} ap=${r.id} /> <span class="dim">${r.city}</span>${r.where !== 'home' && html` <span class="muted xs">${r.ctry}</span>`}`, sort: (r) => apCode(r.id) },
    { key: 'd', label: 'Miles', align: 'right', format: (v) => num(v), tip: tx('Miles', 'Great-circle distance in statute miles from the origin. The reference fare and block time follow it.') },
    { key: 'size', label: 'Market', align: 'right', tip: gloss('demand', 'Airports of one metro share the same market. ≈ is a rough guess from city sizes until the market has been sized up.'), sort: (r) => (r.size == null ? null : r.size + r.od * 1e-3), render: (r) => (r.size == null ? '—' : r.m ? html`${r.multi && html`<span class="muted xs" title=${`The whole ${metroOf(r.id)?.name} metro: ${metroOf(r.id)?.airports.map(apCode).join(', ')} compete for these travellers`}>metro </span>`}<b>${num(r.real)}</b>` : html`<span class="muted">≈ ${num(Math.round(r.size / 100) * 100)}</span>`) },
    { key: 'biz', label: 'Business', align: 'right', tip: tx('Business share', 'Share of the market’s travellers flying on business. They pay about twice the leisure fare, weigh frequency, punctuality and service, and mind a connection.', 'Higher between business cities and on short hops; lower to leisure destinations.'), render: (r) => (r.biz == null ? '—' : r.m ? pct(r.biz) : html`<span class="muted">≈ ${pct(r.biz)}</span>`) },
    { key: 'refL', label: 'Reference fare', align: 'right', tip: gloss('fareRef', 'Shown as leisure / business, one way.'), sort: (r) => r.m?.refL, render: (r) => (r.m ? `${usd(r.m.refL)} / ${usd(r.m.refB)}` : html`<span class="muted">—</span>`) },
    { key: 'roi', label: 'Industry', tip: gloss('roi', ['Scale', '1 = fully entrenched, 0 = gone'], { note: '“none”: an Essential Air Service town with no industry service.' }), sort: (r) => (r.m ? (r.m.noRoi ? 0 : r.m.roi) : null),
      render: (r) => (!r.m ? html`<span class="muted">—</span>` : r.m.noRoi ? html`<span class="muted">none</span>` : html`<span class="rc-lf" data-tip=${tx('Rest of Industry here', ['Strength', `${num(r.m.roi, 2)} of 1`], r.m.roiPax != null && ['It carried last month', num(r.m.roiPax)], ['Market', `${num(r.real)} travellers a month`], { note: r.m.roi >= 0.95 ? 'Fully entrenched: nobody has taken this market from it yet.' : 'Players have pushed it back; it returns fast if they leave or price high.' })}><span class="b"><i style=${{ width: r.m.roi * 100 + '%', background: ROI_COLOR }}></i></span><span class="t">${num(r.m.roi, 2)}</span></span>`) },
    { key: 'who', label: 'Airlines', tip: tx('Airlines', 'Player airlines that carried passengers between the two metro areas last month, nonstop or over a connection. “you” marks your own traffic.'), sort: (r) => (r.m ? r.carriers.length + (r.mine ? 0.5 : 0) : null),
      render: (r) => (!r.m ? '' : html`${r.mine && html`<span class="badge accent" data-tip=${tx('You in this market', ['Passengers last month', num(r.mine.pax)], ['How', r.mine.nonstop ? `nonstop, ${num(r.mine.freq)} round trips a week` : 'over a connection'], r.real > 0 && ['Of travellers wanting to fly', pct(r.mine.pax / r.real)])}>you</span> `}${r.carriers.slice(0, 3).map((e) => html`<span key=${e.id} class="airline-tag" style="margin-right:6px" data-tip=${[airlineTip(st.airlines?.find((x) => x.id === e.id) || { name: e.name }), `In this market	${num(e.pax)} passengers${e.nonstop ? `, ${num(e.freq)} round trips a week` : ', via connections'}`].filter(Boolean).join(String.fromCharCode(10))}><span class="sw" style=${{ background: st.airlines?.find((x) => x.id === e.id)?.color }}></span><span class="xs">${airlineCode(st.airlines?.find((x) => x.id === e.id))}</span></span>`)}`) },
    { key: 'served', label: 'Nonstop', tip: tx('Nonstop', ['✓ yours', 'you fly this airport pair: click to open the route'], ['other airport', 'you fly between the two metros through another airport'], ['—', 'no nonstop of yours']), sort: (r) => (r.served ? 2 : r.metroServed ? 1 : 0), render: (r) => (r.served ? html`<a href=${`#/${g.id}/routes/${r.route.id}`} title="Open your route">✓ yours</a>` : r.metroServed ? html`<span class="muted" title="You fly between these two metro areas through another airport">other airport</span>` : html`<span class="muted">—</span>`) },
    { key: 'hints', label: 'Notes', tip: tx('Notes', 'What stands between you and a nonstop to this airport.', ['slots', 'slot-controlled: a slot per daily departure'], ['rights', 'bilateral rights per daily round trip'], ['gates', 'a limited gate pool'], ['not allowed', 'a rule forbids the nonstop']), sort: (r) => (r.blocked ? 9 : r.notes.length),
      render: (r) => (r.blocked ? html`<span class="badge bad" data-tip=${/perimeter|Wright/i.test(r.blocked) ? gloss('perimeter', { warn: r.blocked }) : tx('Not allowed', { warn: r.blocked })}>not allowed</span>` : r.notes.map((n, i) => html`<span key=${i} class=${cx('rc-flag', n.kind === 'warn' && 'full')} data-tip=${`${noteTip[n.code] || ''}\n! ${n.text}${n.code === 'slots' ? ` · you hold ${num(me.slots?.[n.ap] || 0)}` : n.code === 'rights' ? ` · you hold ${num(me.rights?.[n.ap] || 0)}` : ''}`}>${n.code}</span>`)) },
    { key: 'act', label: '', sort: false, align: 'right', render: (r) => html`<${Btn} small=${true} disabled=${!!r.blocked} tipPos="left" tip=${r.blocked ? tx(null, { warn: `This nonstop cannot be flown. ${r.blocked}` }) : 'Open the route planner for this pair: a what-if, nothing is scheduled.'} onClick=${() => planRoute(origin, r.id)}>Plan<//>` },
  ];

  return html`<div class="grid">
    <div class="c8">
      <${Panel} title="Markets" sub=${`from ${airport(origin)?.city || apCode(origin)} · ${plural('destination', shown.length)} · ${loaded} sized up`} flush=${true}
        tip=${tx('Markets', 'Every market from one origin: how many people travel, who they are, what they pay, who carries them and what stands in the way.', '“Sized up” markets come from the real demand model; the rest show a rough guess (≈) until fetched.')}>
        <div class="rc-bar">
          <span style="width:230px"><${AirportPicker} small=${true} value=${origin} onChange=${(id) => id && go('markets', id)} placeholder="Origin airport" /></span>
          ${hubs.filter((h) => h !== origin).slice(0, 5).map((h) => html`<button type="button" key=${h} class=${cx('chip', me.stations[h].type === 'hub' ? 'hub' : 'focus')} title=${`Markets from ${airport(h)?.city || h}, your ${me.stations[h].type === 'hub' ? 'hub' : 'focus city'} (${num(me.stations[h].deps || 0)} departures a day).`} onClick=${() => go('markets', h)}>${apCode(h)}</button>`)}
          <${SearchBox} placeholder="Search destination" label="Search destinations" tip="Matches IATA code, ICAO code, city or airport name." onChange=${(q) => setF((x) => (x.q === q ? x : { ...x, q }))} />
          <${Select} small=${true} aria-label="Region" value=${f.where} options=${[{ value: 'all', label: 'Everywhere' }, { value: 'home', label: me.ctry === 'US' ? 'United States' : 'Canada' }, { value: 'border', label: me.ctry === 'US' ? 'Canada' : 'United States' }, { value: 'intl', label: 'Overseas' }]} onChange=${(v) => setF({ ...f, where: v })}
            tip=${tx('Region', 'Home country, across the US–Canada border, or overseas.', 'Routes across the border and overseas may need bilateral rights, and must start in your home country.')} />
          <${Toggle} label="Not served by me" checked=${f.unserved} onChange=${(v) => setF({ ...f, unserved: v })} tip="Hide the destinations you already fly nonstop from this origin." />
        </div>
        <${DataTable} rows=${shown} columns=${columns} activeKey=${dest} defaultSort=${{ key: 'size', dir: 'desc' }} maxHeight=${680} pageSize=${120}
          onRowClick=${(r) => go('markets', origin, r.id)} empty="No destination matches: clear the search or widen the region filter." />
        <div class="rc-bar" style="border-bottom:0;border-top:1px solid var(--border)">
          <span class="muted small">Market sizes are fetched for the ${Math.min(limit, rows.length)} likeliest destinations and any row you open; the rest show a rough guess (≈).</span><span class="spacer"></span>
          ${limit < rows.length && html`<${Btn} small=${true} tipPos="left" tip=${`Fetch the real market for the next ${BATCH} destinations by likely size: travellers, business share, fares and who carries them.`} onClick=${() => setLimit(limit + BATCH)}>Size up ${BATCH} more<//>`}
        </div>
      <//>
    </div>
    <div class="c4 stack">
      ${sel ? html`<${Panel} title=${html`<${Pair} a=${origin} b=${dest} />`} sub=${`${airport(origin)?.city} ↔ ${sel.city} · ${num(sel.d)} mi`}
          actions=${html`${sel.served && html`<${Btn} small=${true} kind="ghost" tip="Open your route on this pair: result, fares and history." onClick=${() => go('routes', sel.route.id)}>My route<//>`}<${Btn} small=${true} kind="primary" disabled=${!!sel.blocked} tipPos="left" tip=${sel.blocked ? tx(null, { warn: `This nonstop cannot be flown. ${sel.blocked}` }) : 'Open the route planner for this pair: what it would carry and earn. Nothing is scheduled.'} onClick=${() => planRoute(origin, dest)}>Plan<//><${Btn} small=${true} kind="ghost" icon=${true} aria-label="Close" onClick=${() => go('markets', origin)}>✕<//>`}>
          ${sel.blocked && html`<div class="banner bad mb-3"><span class="ico">!</span><div><b>You cannot fly this nonstop.</b> ${sel.blocked}</div></div>`}
          ${sel.notes.length + sel.originNotes.length > 0 && html`<div class="banner warn mb-3"><span class="ico">!</span><div>${[...sel.notes, ...sel.originNotes].map((n) => n.text).join(' · ')}. ${[...sel.notes, ...sel.originNotes].some((n) => n.code !== 'gates') ? 'Slots and rights come from the docket or from other airlines.' : 'Gates are leased automatically while the pool lasts.'} <${Info} tip=${gloss('scarce')} /></div></div>`}
          <${MarketPicture} mk=${mkSel} me=${me} stack=${true} />
          <div class="rc-sec"><h4>Seasonality</h4><${Info} tip=${gloss('seasonality', { note: 'Each cell is a demand index: 100 = the yearly average. The outlined column is this month.' })} /><${Why} title="Seasons"><div class="rc-note">Business travel dips in high summer and at the year end; leisure travel follows the kind of place the leisure end is. The monthly demand you see above already includes this month's index.</div><${Formula}>leisure index = base × (1 − k) + destination profile × k${'\n'}k = 1.1 × leisure orientation of the destination (0 for business cities)<//><//></div>
          <${Seasonality} a=${origin} b=${dest} t=${g.t} bizShare=${sel.m ? sel.biz : undefined} />
        <//>
        <${AirportCard} store=${store} id=${dest} />`
      : html`<${Opportunities} store=${store} origin=${origin} rows=${rows} />
        <${Panel} title=${`Seasonality at ${apCode(origin)}`} sub="when its travellers fly" tip=${gloss('seasonality', { note: 'Each cell is a demand index: 100 = the yearly average. The outlined column is this month.' })}><${Seasonality} a=${origin} t=${g.t} /><//>
        <${AirportCard} store=${store} id=${origin} />`}
    </div>
  </div>`;
}

/** how many of the shortlisted markets have arrived (a cheap dependency so rows recompute as the cache fills) */
function peekCount(base, origin, stamp, limit, dest) {
  let n = 0;
  for (let i = 0; i < base.length && i < limit; i++) if (peekMarket(origin, base[i].id, stamp) !== undefined) n++;
  if (dest && peekMarket(origin, dest, stamp) !== undefined) n += 1000;
  return n;
}
