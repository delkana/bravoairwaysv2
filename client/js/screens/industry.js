// Industry: standings and the stake-index chart, rival benchmarking, the docket, trades, partners, news.
import { html, useState, useMemo, useEffect } from '/vendor/preact.mjs';
import { go, money, usd, pct, num, cents, dateOf, dateShort, deadlineLabel, realTimeFor, airport, aircraft, airlineById, plural, groupBy, yearOf, apCode, apCodeAlt, pairCode, airportLabel, apSearch, airlineCode, getStore } from '../lib.js';
import { cx, Panel, Btn, Tabs, PillTabs, Badge, Money, Code, AirlineTag, DataTable, LineChart, BarChart, Modal, TextField, NumberField, Select, Toggle, AirportPicker, EmptyState, confirmDialog, TailFin, airlineTip, tip as tipText } from '../ui.js';
import { gloss, glossShort, Term } from '../glossary.js';
import { PlaneIcon, planeTip, CompanyHistory, Trophies, FrontPage, historyOf, LiveryPlane } from '../gfx.js';
import { StyleBadge, StyleStrip, PositionChart } from './_rcpf.js';

const ARCH = { trunk: 'Trunk', local: 'Local service', startup: 'Startup' };

/**
 * Airline cell of the rival tables: the name with its livery bar and, underneath, the identity on one compact line —
 * IATA code · ICAO designator · “CALLSIGN”. The code of the chosen display mode is the emphasised one; older saves
 * without an ICAO code or a callsign show just what there is.
 */
function AirlineCell({ a, onOpen, badge }) {
  const shown = airlineCode(a), honours = (a.trophies || []).length + (a.milestones || []).length > 0;
  const parts = [a.code && ['IATA code', a.code, true], a.icao && ['ICAO code', a.icao, true], a.callsign && ['Radio callsign', `“${a.callsign}”`, false]].filter(Boolean);
  return html`<div style="display:flex;flex-direction:column;min-width:0;padding:3px 0;line-height:1.25">
    <span class="row tight nowrap" style="min-width:0">${onOpen ? html`<button type="button" class="linkbtn" style="color:inherit;text-align:left;min-width:0;display:inline-flex" aria-label=${`${a.name}: open profile`} onClick=${() => onOpen(a)}><${AirlineTag} airline=${a} tip=${airlineTip(a, { note: 'Click: fleet, hubs, results and history.' })} /></button>` : html`<${AirlineTag} airline=${a} />`}${honours && html`<${Honours} a=${a} />`}</span>
    ${parts.length > 0 && html`<span class="mono xs muted ellipsis" style="padding-left:22px;max-width:230px">${parts.map(([tip, text, isCode], i) => html`<span key=${tip}>${i ? ' · ' : ''}<span class=${isCode && text === shown ? 'dim strong' : undefined} title=${tip}>${text}</span></span>`)}</span>`}
    ${badge && a.style && html`<span style="padding-left:22px;margin-top:2px"><${StyleBadge} airline=${a} /></span>`}
  </div>`;
}
/** a docket lot's title with the lot's own airport in the chosen code (the title is server text that spells the IATA id) */
const lotTitle = (l) => (l?.ap && l.title && apCode(l.ap) !== l.ap ? l.title.replace(new RegExp(`\\b${l.ap}\\b`, 'g'), apCode(l.ap)) : l?.title || '');
/** tooltip of a hub code: "St. Louis · KSTL (hub)" */
const hubTip = (h) => `${[airport(h.id)?.city || h.id, apCodeAlt(h.id)].filter(Boolean).join(' · ')} (${h.type})`;
/** an airline's hubs and focus cities as codes in the chosen mode (focus cities dimmed) */
const hubCodes = (a) => ((a.hubs || []).length ? (a.hubs || []).map((h, i) => html`<span key=${h.id}>${i ? ' ' : ''}<${Code} ap=${h.id} link=${true} class=${h.type === 'hub' ? '' : 'muted'} tip=${hubTip(h)} /></span>`) : '—');

// ---------------------------------------------------------------------------------------------------
// rival profile: everything the public record says about one airline, on one card
// ---------------------------------------------------------------------------------------------------
/** honours of an airline in one small cell: ★ trophies and milestone count (nothing for an airline with neither) */
function Honours({ a }) {
  const tr = a.trophies || [], ms = a.milestones || [];
  if (!tr.length && !ms.length) return null;
  return html`<span class="nowrap xs" style="flex:none" tabindex="0" data-tip=${tipText(`${a.name}: honours`, `${plural('decade award', tr.length)} (★) and ${plural('milestone', ms.length)} (◆).`, ...tr.slice(-4).map((x) => [`★ ${x.title}`, x.decade || dateShort(x.t)]), ...ms.slice(-4).reverse().map((x) => [x.title, dateShort(x.t)]), ms.length > 4 ? { note: `${ms.length - 4} earlier milestones in the profile.` } : null)}>
    ${tr.length > 0 && html`<b style="color:var(--accent-2)">★${tr.length}</b> `}${ms.length > 0 && html`<span class="muted">◆${ms.length}</span>`}</span>`;
}
function Profile({ a, st, onClose }) {
  const live = (st.airlines || []).filter((x) => !x.dead).sort((x, y) => y.idx - x.idx), rank = live.findIndex((x) => x.id === a.id) + 1;
  const margin = a.rev12 ? a.net12 / a.rev12 : null;
  const fleetBy = (a.fleetBy || []).slice().sort((x, y) => y[1] - x[1]);
  const stat = (label, value, tipText2) => html`<div class="col tight" style="min-width:92px" data-tip=${tipText2}><span class="muted xs">${label}</span><span class="strong num">${value}</span></div>`;
  return html`<${Modal} wide=${true} title=${html`<span class="row nowrap"><${TailFin} airline=${a} size=${40} /><span style="min-width:0"><span class="ellipsis" style="display:block">${a.name}</span>
      <span class="mono xs muted" style="font-weight:500">${[a.code, a.icao, a.callsign && `“${a.callsign}”`].filter(Boolean).join(' · ')}</span></span></span>`} onClose=${onClose}
    footer=${html`<span class="muted small">From the public record: what every airline can see of the others.</span><span class="spacer"></span><${Btn} onClick=${onClose}>Close<//>`}>
    <div class="col loose">
      <div class="row">
        <${Badge} kind=${a.dead ? 'bad' : undefined}>${a.dead ? 'Liquidated' : ARCH[a.archetype] || a.archetype || 'Airline'}<//>
        ${a.foundedT != null && html`<span class="dim small">Founded ${dateOf(a.foundedT)}</span>`}
        <span class="dim small">${a.ctry === 'CA' ? 'Canada' : 'United States'} · home ${airportLabel(a.home)}</span>
        ${a.away && html`<${Badge} tip=${gloss('away')}>away<//>`}
        ${a.alliance && html`<${Badge} kind="info" tip=${gloss('alliance')}>${a.alliance}<//>`}
        <${StyleBadge} airline=${a} />
        <${Trophies} airline=${a} max=${6} />
        <span class="spacer"></span>
        <${LiveryPlane} airline=${a} model=${fleetBy[0]?.[0]} width=${150} tip=${tipText(`${a.name}: livery`, 'Its paint on the type it flies most.')} />
      </div>
      <div class="row loose top">
        ${stat('Stake index', a.dead ? '—' : num(a.idx), gloss('stake'))}
        ${stat('Rank', rank ? `#${rank} of ${live.length}` : '—', 'By stake index, among the airlines still flying.')}
        ${stat('Decade points', num(a.pts, a.pts % 1 ? 1 : 0), gloss('decadePts'))}
        ${stat('Revenue, 12 mo', money(a.rev12), 'Revenue over the last twelve months.')}
        ${stat('Net margin, 12 mo', margin == null ? '—' : pct(margin, 1), gloss('margin'))}
        ${stat('Load factor', a.lf ? pct(a.lf, 1) : '—', gloss('lf'))}
        ${stat('On time', a.ontime ? pct(a.ontime, 1) : '—', glossShort('ontime'))}
        ${stat('Reputation', a.rep != null ? num(a.rep) : '—', glossShort('rep'))}
        ${stat('Credit', a.credit || '—', glossShort('credit'))}
      </div>
      ${!a.dead && (a.style || a.unit) && html`<div class="row loose top">
        ${a.style && stat('Style', `${a.style.label} · ${a.style.score}`, gloss('style'))}
        ${a.unit ? html`${stat('Cost per seat-mile', cents(a.unit.casm), gloss('casm', ['This airline, 12 months', cents(a.unit.casm)]))}
          ${stat('Revenue per seat-mile', cents(a.unit.rasm), gloss('rasm', ['This airline, 12 months', cents(a.unit.rasm)]))}
          ${stat('Yield', cents(a.unit.yield), gloss('yield', ['This airline, 12 months', cents(a.unit.yield)]))}
          ${stat('Average fare', usd(a.unit.fare), 'Ticket revenue ÷ passengers over the last twelve months, one way.')}
          ${stat('Average trip', `${num(a.unit.stage)} mi`, 'Passenger-miles ÷ passengers over the last twelve months. Longer trips cost and earn less per mile: compare airlines of similar trip length.')}
          ${stat('Fees per passenger', usd(a.unit.anc, 2), gloss('fees', ['This airline, 12 months', usd(a.unit.anc, 2)]))}` : html`<span class="muted small" style="align-self:center">No flights flown yet: unit figures appear after its first month.</span>`}
      </div>`}
      <div class="grid">
        <div class="c6">
          <h4 class="mb-2">Network</h4>
          <dl class="dl">
            <dt>Hubs</dt><dd>${hubCodes(a)}</dd>
            <dt>Routes</dt><dd>${num(a.routes)}</dd>
            <dt>Passengers a month</dt><dd>${num(a.pax)}</dd>
          </dl>
          <h4 class="mt-3 mb-2">Fleet · ${plural('aircraft', a.fleet || 0, 'aircraft')}</h4>
          ${fleetBy.length === 0 ? html`<p class="muted small">No aircraft on the record.</p>` : html`<div class="col tight">${fleetBy.map(([m, n]) => html`<div class="plane-cell" key=${m} data-tip=${planeTip(m, ['In this fleet', num(n)])}>
            <span class="mono strong" style="width:30px;text-align:right">${n}×</span><${PlaneIcon} model=${m} width=${50} /><span class="ellipsis">${aircraft(m)?.name || m}</span></div>`)}</div>`}
        </div>
        <div class="c6">
          <h4 class="mb-2">History</h4>
          <${CompanyHistory} airline=${a} limit=${12} empty="No milestones on the record yet." />
        </div>
      </div>
    </div>
  <//>`;
}

// ---------------------------------------------------------------------------------------------------
// standings
// ---------------------------------------------------------------------------------------------------
function Standings({ st, open }) {
  const g = st.game, me = st.me, S = st.airlines || [];
  const live = S.filter((a) => !a.dead).sort((a, b) => b.idx - a.idx);
  const chart = useMemo(() => {
    const ind = st.industry || [];
    const n = Math.max(ind.length, ...S.map((a) => (a.idxHist || []).length), 0);
    const pad = (h) => [...Array(Math.max(0, n - h.length)).fill(null), ...h];
    const series = S.filter((a) => (a.idxHist || []).length).map((a) => ({ name: a.name, color: a.color, data: pad(a.idxHist) }));
    if (ind.length) series.push({ name: 'Industry benchmark', muted: true, data: pad(ind) });
    return { n, series, labels: (i) => dateShort(g.t - 1 - 3 * (n - 1 - i)) };
  }, [st.industry, S, g.t]);
  const decades = (st.decades || []).slice().reverse();
  const [prof, setProf] = useState(open);
  useEffect(() => { if (open) setProf(open); }, [open]); // #/…/industry/standings/<airline id> opens its profile (links from airline names elsewhere)
  const profA = prof && S.find((a) => a.id === prof);
  return html`<div class="grid">
    <${Panel} class="c7" title="Stake index" sub="What each founder's stake is worth, 100 at founding · quarterly" tip=${gloss('stake', 'The grey line is the industry benchmark: 100 at the start, growing with the airline industry’s historical margins of each period. Beating it is beating history.', { note: 'Click a name in the legend to hide its line.' })}>
      ${chart.n < 2 ? html`<${EmptyState} title="The race has not started" text="The index is drawn once a few months have been played. Every airline starts at 100, so a startup and a trunk are compared on what they made of what they were given." />`
        : html`<${LineChart} series=${chart.series} labels=${chart.labels} height=${280} format=${(v) => num(v)} />`}
    <//>
    <${Panel} class="c5" title="Standings now" flush=${true} tip=${gloss('decadePts', { note: 'Click an airline for its profile.' })}>
      <${DataTable} rows=${[...live, ...S.filter((a) => a.dead)]} activeKey=${me?.id} defaultSort=${null}
        columns=${[
          { key: 'rank', label: '#', width: 30, sort: false, render: (a) => (a.dead ? '†' : live.indexOf(a) + 1) },
          { key: 'name', label: 'Airline', render: (a) => html`<${AirlineCell} a=${a} badge=${true} onOpen=${(x) => setProf(x.id)} />` },
          { key: 'idx', label: 'Index', align: 'right', format: (v, a) => (a.dead ? '—' : num(v)), tip: gloss('stake') },
          { key: 'pts', label: 'Points', align: 'right', format: (v) => num(v, v % 1 ? 1 : 0), tip: gloss('decadePts') },
          { key: 'equity', label: 'Equity', align: 'right', format: (v) => money(v), tip: tipText('Equity value', 'What the whole airline is worth: the greater of 35% of marked equity, or half marked equity plus half of 7 × average yearly core earnings over five years.', 'The stake index is the founders’ share of it, 100 at founding.') },
          { key: 'who', label: 'Run by', sort: (a) => (a.members || []).map((m) => m.name).join(', '), render: (a) => html`<span class="dim">${(a.members || []).map((m) => m.name).join(', ') || '—'}</span>${a.away && html` <${Badge} tip=${gloss('away')}>away<//>`}${a.dead && html` <${Badge} kind="bad" tip=${tipText('Liquidated', 'A second bankruptcy within 36 months ended this airline. It scores nothing for the decade; its player may found a startup.')}>liquidated<//>`}` },
        ]} empty="No airlines have been founded yet. The first founder sets the pace: the table fills as airlines join." />
    <//>
    <${Panel} class="c12" title="Decade standings" sub="Half the points rank growth of the index within the decade, half rank the stake at its end" tip=${gloss('decadePts')}>
      ${decades.length === 0 ? html`<${EmptyState} title="No decade has closed yet" text=${`Decades end in 1990, 2000, 2010, 2020 and at the end of the campaign (${yearOf(g.tEnd)}). The champion is the airline with the most points; the final index breaks ties.`} />`
        : html`<div class="grid">${decades.map((d) => html`<div class="c6" key=${d.label}>
          <h4 class="mb-2">${d.label}</h4>
          ${(d.awards || []).length > 0 && html`<div class="awards" aria-label=${`Awards of the decade ${d.label}`}>${d.awards.map((w, i) => { const who = airlineById(w.id); return html`<div class="award" key=${i} data-tip=${tipText(w.title, `Decade award, ${d.label}: ${w.name}${w.detail ? ` — ${w.detail}` : ''}.`, { note: 'Bragging rights only: awards carry no points.' })}>
            <span class="t">★ ${w.title}</span><span class="strong row tight nowrap">${who ? html`<${TailFin} airline=${who} size=${16} />` : ''}<span class="ellipsis">${w.name}</span></span>${w.detail && html`<span class="d">${w.detail}</span>`}</div>`; })}</div>`}
          <${DataTable} rows=${d.rows || []} activeKey=${me?.id} sortable=${false} columns=${[
            { key: 'rank', label: '#', width: 30, render: (r, i) => i + 1 },
            { key: 'name', label: 'Airline', render: (r) => html`<${AirlineTag} airline=${airlineById(r.id) || { name: r.name, color: 'var(--muted)' }} link=${true} />${r.dead ? html` <${Badge} kind="bad">out<//>` : ''}${r.late ? html` <${Badge} tip="Joined during the decade: capped at 5 points">late<//>` : ''}` },
            { key: 'end', label: 'Index', align: 'right', format: (v) => num(v), tip: 'Stake index at the end of the decade, averaged over its last 24 months (60 for the final decade) so one lucky month decides nothing.' },
            { key: 'growth', label: 'Growth', align: 'right', format: (v) => pct(v, 0, { sign: true }), tip: 'Growth of the stake index within the decade, measured from the greater of the airline’s own start and half the field’s median.' },
            { key: 'growthPts', label: 'Growth pts', align: 'right', format: (v) => num(v, 1), tip: 'Half the place points, for the rank by growth.' },
            { key: 'valuePts', label: 'Stake pts', align: 'right', format: (v) => num(v, 1), tip: 'Half the place points, for the rank by the founders’ stake in constant dollars: how big the airline was built.' },
            { key: 'pts', label: 'Points', align: 'right', format: (v) => html`<b>${num(v, 1)}</b>`, tip: gloss('decadePts') },
          ]} />
        </div>`)}</div>`}
    <//>
    ${profA && html`<${Profile} a=${profA} st=${st} onClose=${() => { setProf(null); if (open) go('industry', 'standings'); }} />`}
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// benchmarking
// ---------------------------------------------------------------------------------------------------
function Benchmark({ st }) {
  const me = st.me, rows = (st.airlines || []).filter((a) => !a.dead).map((a) => ({ ...a, margin: a.rev12 ? a.net12 / a.rev12 : null, hubsText: (a.hubs || []).map((h) => apCode(h.id)).join(' ') }));
  const bars = rows.filter((a) => a.margin != null).sort((a, b) => b.margin - a.margin).map((a) => ({ label: a.name, value: a.margin, color: a.color, note: `${money(a.net12)} on ${money(a.rev12)}` }));
  const best = (key, dir = 1) => { const v = rows.map((r) => r[key]).filter((x) => x != null && x !== 0); return v.length > 1 ? (dir > 0 ? Math.max(...v) : Math.min(...v)) : null; };
  const lead = { lf: best('lf'), yield: best('yield'), rasm: best('rasm'), casm: best('casm', -1), ontime: best('ontime'), rep: best('rep'), margin: best('margin') };
  const mark = (key, fmt) => (v) => (v == null || v === 0 ? '—' : lead[key] === v ? html`<b data-tip="Best in the industry">${fmt(v)}</b>` : fmt(v));
  const [prof, setProf] = useState(null);
  const profA = prof && rows.find((a) => a.id === prof);
  return html`<div class="grid">
    <${Panel} class="c12" title="Rival benchmarking" sub="Latest month unless noted · bold = best in the industry" flush=${true} tip=${tipText('Rival benchmarking', 'The public figures of every airline still flying, side by side. Hover a column header for what it measures and what is good.', { note: 'Click an airline for its profile: fleet, hubs and history.' })}>
      <${DataTable} rows=${rows} activeKey=${me?.id} defaultSort=${{ key: 'rev12', dir: 'desc' }} empty="No airlines yet."
        columns=${[
          { key: 'name', label: 'Airline', render: (a) => html`<${AirlineCell} a=${a} onOpen=${(x) => setProf(x.id)} />` },
          { key: 'archetype', label: 'Type', format: (v) => ARCH[v] || v, tip: tipText('Type of airline', 'What it was founded as.', ['Trunk', 'big, unionised, owned fleet with debt'], ['Local service', 'mid-sized, unionised'], ['Startup', 'small, non-union, leased fleet']) },
          { key: 'style', label: 'Style', sort: (a) => a.style?.score ?? null, render: (a) => (a.style ? html`<${StyleBadge} airline=${a} />` : '—'), tip: gloss('style', { note: 'Sorts from low-cost to full-service. The Positioning tab places every airline on one line.' }) },
          { key: 'hubsText', label: 'Hubs', render: hubCodes, tip: gloss('hub', 'Focus cities are shown dimmed.') },
          { key: 'fleet', label: 'Fleet', align: 'right', tip: 'Aircraft in the fleet, scheduled or idle. Hover a number for the types.', render: (a) => html`<span data-tip=${tipText(`${a.name}: fleet`, ...(a.fleetBy || []).slice().sort((x, y) => y[1] - x[1]).slice(0, 10).map(([m, n]) => [aircraft(m)?.name || m, num(n)]))}>${num(a.fleet)}</span>` },
          { key: 'routes', label: 'Routes', align: 'right', format: (v) => num(v), tip: 'Airport pairs flown last month.' },
          { key: 'pax', label: 'Pax / mo', align: 'right', format: (v) => num(v), tip: 'Passengers carried last month.' },
          { key: 'lf', label: 'LF', align: 'right', format: mark('lf', (v) => pct(v, 1)), tip: gloss('lf') },
          { key: 'yield', label: 'Yield', align: 'right', format: mark('yield', (v) => cents(v)), tip: gloss('yield') },
          { key: 'rasm', label: 'RASM', align: 'right', format: mark('rasm', (v) => cents(v)), tip: gloss('rasm') },
          { key: 'casm', label: 'CASM', align: 'right', format: mark('casm', (v) => cents(v)), tip: gloss('casm') },
          { key: 'margin', label: 'Margin 12m', align: 'right', format: mark('margin', (v) => pct(v, 1)), tip: gloss('margin', 'Here: net profit ÷ revenue over the last 12 months.') },
          { key: 'net12', label: 'Net 12m', align: 'right', render: (a) => html`<${Money} value=${a.net12} />`, tip: 'Net profit over the last 12 months.' },
          { key: 'rev12', label: 'Revenue 12m', align: 'right', format: (v) => money(v), tip: 'Revenue over the last 12 months: the size of the business.' },
          { key: 'ontime', label: 'On time', align: 'right', format: mark('ontime', (v) => pct(v, 1)), tip: gloss('ontime') },
          { key: 'rep', label: 'Rep', align: 'right', format: mark('rep', (v) => num(v)), tip: gloss('rep') },
          { key: 'credit', label: 'Credit', align: 'center', tip: gloss('credit') },
          { key: 'alliance', label: 'Alliance', format: (v) => v || '—', tip: gloss('alliance') },
        ]} />
    <//>
    <${Panel} class="c6" title="Net margin, last 12 months">
      <${BarChart} horizontal=${true} data=${bars} format=${(v) => pct(v, 1)} />
    <//>
    <${Panel} class="c6" title="Revenue, last 12 months">
      <${BarChart} horizontal=${true} data=${rows.filter((a) => a.rev12 > 0).sort((a, b) => b.rev12 - a.rev12).map((a) => ({ label: a.name, value: a.rev12, color: a.color }))} format=${(v) => money(v)} />
    <//>
    ${profA && html`<${Profile} a=${profA} st=${st} onClose=${() => setProf(null)} />`}
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// positioning: cost against revenue per seat-mile, and every airline from low-cost to full-service
// ---------------------------------------------------------------------------------------------------
function Positioning({ st }) {
  const me = st.me, S = st.airlines || [], live = S.filter((a) => !a.dead);
  const [prof, setProf] = useState(null);
  const profA = prof && S.find((a) => a.id === prof);
  const rows = live.filter((a) => a.style).sort((a, b) => a.style.score - b.style.score);
  return html`<div class="grid">
    <${Panel} class="c6" title="Positioning" sub="what each airline spends and earns for every seat it flies a mile"
      tip=${tipText('Positioning', 'Across: cost per seat-mile (CASM), every cost of the last twelve months except tax ÷ seat-miles flown. Up: revenue per seat-mile (RASM), all revenue ÷ seat-miles flown.', 'Above the dashed line an airline earns more than it costs; the further above, the fatter the margin. Left is cheap to run, up is good at earning.', { note: 'A bigger dot is a bigger fleet. Hover or tab to a dot for its figures.' })}>
      ${live.length === 0 ? html`<${EmptyState} title="No airlines yet" text="The chart fills as airlines are founded and fly their first month." />` : html`<${PositionChart} airlines=${S} meId=${me?.id} />`}
      <div class="banner mt-3"><span class="ico">i</span><div><b>Compare like with like.</b> A long flight costs less per mile than a short one (the take-off, the landing and the turn are paid once however far the aircraft goes), and earns less per mile too. So a long-haul airline sits lower and further left than a short-haul airline doing just as well: judge each by its distance above the dashed line, and against airlines with a similar average trip (in every dot’s readout).</div></div>
    <//>
    <${Panel} class="c6" title="Style" sub="every airline from low-cost to full-service" tip=${gloss('style', { note: 'Click an airline in the table for its profile.' })}>
      ${rows.length === 0 ? html`<${EmptyState} title="No airlines yet" text="Each airline is placed here from what it does: fares, service, cabins, turn times, network, loyalty, fees and fleet." />` : html`<${StyleStrip} airlines=${S} meId=${me?.id} />
        <div class="mt-3"><${DataTable} rows=${rows} activeKey=${me?.id} defaultSort=${null}
          columns=${[
            { key: 'name', label: 'Airline', render: (a) => html`<${AirlineCell} a=${a} onOpen=${(x) => setProf(x.id)} />` },
            { key: 'style', label: 'Style', sort: (a) => a.style.score, render: (a) => html`<${StyleBadge} airline=${a} />`, tip: gloss('style') },
            { key: 'score', label: 'Score', align: 'right', sort: (a) => a.style.score, render: (a) => num(a.style.score), tip: '0 = pure low-cost, 100 = full-service in everything.' },
            { key: 'fare', label: 'Avg fare', align: 'right', sort: (a) => a.unit?.fare ?? null, render: (a) => (a.unit ? usd(a.unit.fare) : '—'), tip: 'Ticket revenue ÷ passengers over the last twelve months, one way.' },
            { key: 'stage', label: 'Avg trip', align: 'right', sort: (a) => a.unit?.stage ?? null, render: (a) => (a.unit ? `${num(a.unit.stage)} mi` : '—'), tip: 'Passenger-miles ÷ passengers over the last twelve months: how far the average passenger flies.' },
            { key: 'anc', label: 'Fees / pax', align: 'right', sort: (a) => a.unit?.anc ?? null, render: (a) => (a.unit ? usd(a.unit.anc, 2) : '—'), tip: gloss('fees') },
          ]} /></div>`}
    <//>
    ${profA && html`<${Profile} a=${profA} st=${st} onClose=${() => setProf(null)} />`}
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// docket
// ---------------------------------------------------------------------------------------------------
const LOT_KIND = { slot: 'Slots', right: 'International rights', eas: 'Essential Air Service', alliance: 'Alliance seats', gate: 'Gates' };
const LOT_UNIT = { slot: 'per slot', right: 'per daily right', eas: 'subsidy per month', alliance: 'entry fee', gate: 'per gate' };
const LOT_GLOSS = { slot: 'slots', right: 'rights', eas: 'eas', alliance: 'alliance', gate: 'gates' };
function BidModal({ lot, st, store, onClose }) {
  const g = st.game;
  const [price, setPrice] = useState(lot.myBid?.price ?? (lot.reverse ? Math.floor(lot.reserve / 100) * 100 : Math.ceil((lot.reserve * 1.05) / 1000) * 1000));
  const [qty, setQty] = useState(lot.myBid?.qty ?? 1);
  const single = lot.reverse || lot.kind === 'eas';
  const bad = lot.reverse ? price > lot.reserve : price < lot.reserve;
  const submit = async () => { const r = await store.act({ type: 'bid', lotId: lot.id, price: Math.round(price), qty: single ? 1 : Math.round(qty) }); if (r.ok) onClose(); };
  const withdraw = async () => { const r = await store.act({ type: 'bidCancel', lotId: lot.id }); if (r.ok) onClose(); };
  return html`<${Modal} title=${lotTitle(lot)} onClose=${onClose} footer=${html`${lot.myBid && html`<${Btn} kind="danger" tip="Take your bid out of this lot. Free until the lot closes." tipPos="top" onClick=${withdraw}>Withdraw bid<//>`}<span class="spacer"></span><${Btn} onClick=${onClose}>Cancel<//><${Btn} kind="primary" disabled=${bad || !(price > 0)} tipPos="top" tip=${bad ? tipText(null, { warn: lot.reverse ? `Ask at or below the ceiling of ${money(lot.reserve)}.` : `Bid at least the reserve of ${money(lot.reserve)}.` }) : !(price > 0) ? tipText(null, { warn: 'Enter a price first.' }) : tipText(lot.myBid ? 'Change the bid' : 'Place a sealed bid', lot.reverse ? 'If yours is the lowest ask you win the contract and are paid the next-lowest ask every month.' : `If you win you pay the clearing price — at most ${money(price * (single ? 1 : qty))} — when the lot closes.`, ['Closes at the end of', deadlineLabel(lot.closeT, g, { inclusive: true })], { note: 'Nobody sees it. Change or withdraw it until the lot closes; a win cannot be undone.' })} onClick=${submit}>${lot.myBid ? 'Change bid' : 'Place sealed bid'}<//>`}>
    <dl class="dl mb-3">
      <dt data-tip=${lot.reverse ? 'The most the government will pay a month: the modelled cost of the service less its revenue, plus 5%.' : 'What one unit should be worth to an airline that uses it: a guide, not a price.'}>${lot.reverse ? 'Subsidy ceiling' : 'Appraised value'}</dt><dd>${money(lot.appraised)} ${LOT_UNIT[lot.kind] || ''}</dd>
      ${!lot.reverse && html`<dt data-tip="The lowest bid that can win. With fewer bids than units on offer, every winner pays the reserve.">Reserve price</dt><dd>${money(lot.reserve)}</dd>`}
      <dt>On offer</dt><dd>${num(lot.qty)}</dd>
      <dt>Decided at the end of</dt><dd>${deadlineLabel(lot.closeT, g, { inclusive: true })}</dd>
    </dl>
    ${lot.terms && html`<p class="dim small mb-3">${lot.terms}</p>`}
    <p class="muted small mb-3">${lot.reverse ? 'Reverse auction: the lowest subsidy wins and is paid the next-lowest ask.' : 'Sealed bids. Every winner pays the same clearing price: the highest losing bid, or the reserve if all bids fit.'} Bids can be changed until the docket closes.</p>
    <div class="form-grid">
      <${NumberField} label=${lot.reverse ? 'Monthly subsidy you ask' : `Your price ${LOT_UNIT[lot.kind] || ''}`} prefix="$" value=${price} min=${0} step=${Math.max(1000, Math.round(lot.reserve / 100 / 1000) * 1000)} onChange=${setPrice}
        hint=${`${money(price)}${lot.appraised ? ` · ${pct(price / lot.appraised)} of ${lot.reverse ? 'the ceiling' : 'appraised value'}` : ''}`} error=${bad ? (lot.reverse ? `The ceiling is ${money(lot.reserve)}.` : `The reserve is ${money(lot.reserve)}.`) : undefined} />
      ${!single && html`<${NumberField} label="Quantity" value=${qty} min=${1} max=${lot.qty} onChange=${(v) => setQty(Math.round(v))} hint=${`Up to ${lot.qty}${qty > 1 && !bad ? ` · at most ${money(price * qty)} in all` : ''}`} />`}
    </div>
  <//>`;
}
function Docket({ st, store }) {
  const g = st.game, me = st.me, lots = st.docket?.lots || [];
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  const [mine, setMine] = useState(false);
  const [all, setAll] = useState(false);
  const [bidLot, setBidLot] = useState(null);
  // By default only the lots that concern this airline: slots and gates at airports it serves, rights and Essential Air Service for
  // its flag, alliance seats, and anything it has already bid on. "Show all lots" lifts that.
  const served = useMemo(() => { const x = new Set(me ? [me.home, ...Object.keys(me.stations || {})] : []); for (const r of me?.routes || []) { x.add(r.a); x.add(r.b); } return x; }, [me?.home, me?.stations, me?.routes]);
  const relevant = (l) => !!l.myBid || ((!l.flag || l.flag === me.ctry) && (l.kind === 'slot' || l.kind === 'gate' ? served.has(l.ap) : true));
  const pool = useMemo(() => (all || !me ? lots : lots.filter(relevant)), [lots, all, served, me?.ctry]);
  const counts = useMemo(() => { const c = {}; for (const l of pool) c[l.kind] = (c[l.kind] || 0) + 1; return c; }, [pool]);
  const s = q.trim().toLowerCase();
  const list = pool.filter((l) => (kind === 'all' || l.kind === kind) && (!mine || l.myBid)
    && (!s || l.title.toLowerCase().includes(s) || apSearch(l.ap).includes(s) || (airport(l.ap)?.city || '').toLowerCase().includes(s)));
  const myBids = lots.filter((l) => l.myBid);
  const cols = [
    { key: 'title', label: 'Lot', sort: (l) => lotTitle(l), render: (l) => html`<span data-tip=${gloss(LOT_GLOSS[l.kind], l.terms || null, ['This lot', lotTitle(l)])}>${lotTitle(l)}</span>` },
    { key: 'ap', label: 'Airport', sort: (l) => apCode(l.ap) || null, render: (l) => (l.ap ? html`<${Code} ap=${l.ap} link=${true} tip=${[airport(l.ap)?.name, apCodeAlt(l.ap)].filter(Boolean).join(' · ') || undefined} /> <span class="muted">${airport(l.ap)?.city || ''}</span>` : '—') },
    { key: 'flag', label: 'Flag', align: 'center', format: (v) => v || 'Any', tip: 'Which country’s airlines may bid: US, CA, or any.' },
    { key: 'qty', label: 'Qty', align: 'right', tip: 'Units on offer. Bid for one or several; every winner pays the same price per unit.' },
    { key: 'appraised', label: 'Appraised', align: 'right', format: (v) => money(v), tip: tipText('Appraised value', 'Per unit: what it should be worth to an airline that uses it. Bids are limited to 1.5× this.', 'Essential Air Service: the subsidy ceiling per month.') },
    { key: 'reserve', label: 'Reserve', align: 'right', tip: 'The lowest bid that can win.', render: (l) => (l.reverse ? html`<span class="muted" data-tip=${gloss('reverse')}>ceiling</span>` : money(l.reserve)) },
    { key: 'closeT', label: 'Closes', tip: gloss('deadline', 'A lot is decided when its closing month has run.'), render: (l) => html`<span class="nowrap">${deadlineLabel(l.closeT, g, { inclusive: true })}</span>` },
    { key: 'myBid', label: 'My bid', align: 'right', tip: 'Your sealed bid per unit and, after ×, how many units. Only you see it.', sort: (l) => l.myBid?.price ?? null, render: (l) => (l.myBid ? html`<b>${money(l.myBid.price)}</b>${l.myBid.qty > 1 ? html` <span class="muted">×${l.myBid.qty}</span>` : ''}` : '') },
    me && { key: 'act', label: '', sort: false, align: 'right', render: (l) => { const other = l.flag && l.flag !== me.ctry; return html`<${Btn} small=${true} kind=${l.myBid ? undefined : 'ghost'} disabled=${other} tip=${other ? tipText(null, { warn: `Only ${l.flag === 'CA' ? 'Canadian' : 'US'} carriers may bid on this lot.` }) : l.myBid ? 'Change or withdraw your sealed bid. Free until the lot closes.' : 'Enter a sealed bid: a price per unit and a quantity. Nothing is paid unless you win.'} tipPos="left" onClick=${() => setBidLot(l)}>${l.myBid ? 'Edit' : 'Bid'}<//>`; } },
  ];
  const kinds = Object.keys(LOT_KIND).filter((k) => counts[k]);
  const groups = kind === 'all' ? [...groupBy(list, (l) => l.kind).entries()].sort((a, b) => kinds.indexOf(a[0]) - kinds.indexOf(b[0])) : [[kind, list]];
  const results = st.docket?.results || [];
  return html`<div class="col loose">
    <${Panel} title="The docket" sub=${`Sealed-bid auctions for scarce assets · next closing: end of ${deadlineLabel(st.docket?.nextT, g, { inclusive: true })}`} tip=${gloss('docket')}>
      <div class="row">
        <${PillTabs} small=${true} tabs=${[{ id: 'all', label: `All ${pool.length}` }, ...kinds.map((k) => ({ id: k, label: `${LOT_KIND[k]} ${counts[k]}`, tip: gloss(LOT_GLOSS[k]) }))]} value=${kind} onChange=${setKind} />
        <div style="width:220px"><${TextField} small=${true} value=${q} onInput=${setQ} placeholder="Search airport, city or lot" aria-label="Search lots" /></div>
        ${me && html`<${Toggle} label=${`My bids (${myBids.length})`} checked=${mine} onChange=${setMine} tip="Show only the lots you have a sealed bid on." />`}
        ${me && html`<${Toggle} label=${`All lots (${lots.length})`} checked=${all} onChange=${(v) => { setAll(v); if (!v && kind !== 'all' && !lots.some((l) => l.kind === kind && relevant(l))) setKind('all'); }} tip="Off: only lots that concern you — slots and gates at airports you serve, rights and Essential Air Service for your flag, alliance seats, and your own bids" />`}
        <span class="spacer"></span><span class="muted small">${plural('lot', list.length)} shown${me && !all && lots.length > pool.length ? ` · ${lots.length - pool.length} elsewhere hidden` : ''}</span>
      </div>
      ${me && !all && html`<p class="muted small mt-2">Showing the lots that concern ${me.name}: slots at airports you serve, international rights and Essential Air Service contracts for ${me.ctry === 'CA' ? 'Canadian' : 'US'} carriers, and alliance seats. Switch on “All lots” to see the rest.</p>`}
      ${myBids.length > 0 && html`<p class="muted small mt-2">You have ${plural('sealed bid', myBids.length)} in, committing at most ${money(myBids.reduce((t, l) => t + (l.reverse ? 0 : l.myBid.price * (l.myBid.qty || 1)), 0))} if every one wins.</p>`}
    <//>
    ${lots.length === 0 && html`<${Panel}><${EmptyState} title="No lots on the docket" text="Slots, international rights, Essential Air Service contracts and alliance seats are listed here a full decision window before they close." /><//>`}
    ${lots.length > 0 && list.length === 0 && html`<${Panel}><${EmptyState} title="No lots match" text="Loosen the filters or clear the search." action=${html`<${Btn} onClick=${() => { setQ(''); setKind('all'); setMine(false); setAll(true); }}>Show everything<//>`} /><//>`}
    ${groups.filter(([, l]) => l.length).map(([k, l]) => html`<${Panel} key=${k} title=${LOT_KIND[k] || k} sub=${plural('lot', l.length)} flush=${true}>
      <${DataTable} rows=${l} columns=${cols} maxHeight=${kind === 'all' ? 330 : 620} defaultSort=${{ key: 'appraised', dir: 'desc' }} activeKey=${bidLot?.id} />
    <//>`)}
    <${Panel} title="Results" sub="Most recent closings" flush=${true} tip="Who won what, and the one clearing price every winner of the lot paid. Losing bids are never shown.">
      <${DataTable} rows=${results} rowKey=${(r, i) => r.id + i} empty="Nothing has closed yet." maxHeight=${320}
        columns=${[
          { key: 't', label: 'Closed', format: (v) => dateOf(v) },
          { key: 'title', label: 'Lot', sort: (r) => lotTitle(r), format: (v, r) => lotTitle(r) },
          { key: 'winners', label: 'Awarded to', sort: (r) => (r.winners || []).map((w) => w.name).join(', '), render: (r) => ((r.winners || []).length ? r.winners.map((w, i) => html`<span key=${i} class=${cx(me && w.id === me.id && 'strong')}>${i ? ', ' : ''}${w.name}${w.qty > 1 ? ` ×${w.qty}` : ''}</span>`) : html`<span class="muted">No award</span>`) },
          { key: 'price', label: 'Clearing price', align: 'right', format: (v) => money(v), tip: 'What every winner paid per unit: the highest losing bid, or the reserve when all bids fitted. For a subsidy: the next-lowest ask.' },
        ]} />
    <//>
    ${bidLot && html`<${BidModal} lot=${lots.find((l) => l.id === bidLot.id) || bidLot} st=${st} store=${store} onClose=${() => setBidLot(null)} />`}
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// trades
// ---------------------------------------------------------------------------------------------------
const emptySide = () => ({ cash: 0, slots: {}, rights: {}, gates: {}, planes: [], routes: [] });
const sideHasAssets = (s) => Object.keys(s.slots).length + Object.keys(s.rights).length + Object.keys(s.gates).length + s.planes.length + s.routes.length > 0;
/** readable list of what one side of a trade hands over; `owner` (own airline record) resolves aircraft and route ids when it is our side */
function sideItems(side, owner) {
  const out = [];
  if (side.cash) out.push(money(side.cash) + ' cash');
  for (const [ap, n] of Object.entries(side.slots || {})) out.push(`${plural('slot', n)} at ${apCode(ap)}`);
  for (const [ap, n] of Object.entries(side.rights || {})) out.push(`${plural('daily right', n)} to ${apCode(ap)}`);
  for (const [ap, n] of Object.entries(side.gates || {})) out.push(`${plural('gate', n)} at ${apCode(ap)}`);
  for (const id of side.planes || []) { const p = owner?.fleet?.find((x) => x.id === id); out.push(p ? `${p.reg} (${aircraft(p.model)?.name || p.model})` : 'an aircraft'); }
  for (const id of side.routes || []) { const r = owner?.routes?.find((x) => x.id === id); out.push(r ? `route ${pairCode(r.a, r.b)}` : 'a route'); }
  return out;
}
function SideEditor({ title, side, onChange, me, own }) {
  const [type, setType] = useState('slots');
  const [ap, setAp] = useState(null);
  const [n, setN] = useState(1);
  const [pick, setPick] = useState(null);
  const types = own ? [{ value: 'slots', label: 'Slots' }, { value: 'rights', label: 'Rights' }, { value: 'gates', label: 'Gates' }, { value: 'planes', label: 'Aircraft' }, { value: 'routes', label: 'Route' }]
    : [{ value: 'slots', label: 'Slots' }, { value: 'rights', label: 'Rights' }, { value: 'gates', label: 'Gates' }];
  const held = type === 'slots' ? me.slots : type === 'rights' ? me.rights : type === 'gates' ? Object.fromEntries(Object.entries(me.stations || {}).filter(([, s]) => s.constrained && s.gates > 0).map(([id, s]) => [id, s.gates])) : {};
  const heldOpts = Object.entries(held || {}).filter(([, v]) => v > 0).map(([id, v]) => ({ value: id, label: `${airportLabel(id)} (${v} held)` }));
  const planeOpts = (me.fleet || []).filter((p) => p.own === 'own' && !side.planes.includes(p.id)).map((p) => ({ value: p.id, label: `${p.reg} · ${aircraft(p.model)?.name || p.model} · ${money(p.value)}` }));
  const routeOpts = (me.routes || []).filter((r) => !side.routes.includes(r.id)).map((r) => ({ value: r.id, label: `${pairCode(r.a, r.b)}${r.stat ? ` · ${money(r.stat.profit)}/mo` : ''}` }));
  const add = () => {
    const s = { ...side, slots: { ...side.slots }, rights: { ...side.rights }, gates: { ...side.gates }, planes: [...side.planes], routes: [...side.routes] };
    if (type === 'planes') { if (!pick) return; s.planes.push(pick); }
    else if (type === 'routes') { if (!pick) return; s.routes.push(pick); }
    else { const id = own ? pick : ap; if (!id) return; s[type][id] = Math.max(1, Math.round(n || 1)); }
    setPick(null); setAp(null); setN(1); onChange(s);
  };
  const drop = (kind, id) => { const s = { ...side, [kind]: Array.isArray(side[kind]) ? side[kind].filter((x) => x !== id) : Object.fromEntries(Object.entries(side[kind]).filter(([k]) => k !== id)) }; onChange(s); };
  const chips = [
    ...Object.entries(side.slots).map(([id, v]) => ['slots', id, `${plural('slot', v)} at ${apCode(id)}`]), ...Object.entries(side.rights).map(([id, v]) => ['rights', id, `${plural('right', v)} to ${apCode(id)}`]),
    ...Object.entries(side.gates).map(([id, v]) => ['gates', id, `${plural('gate', v)} at ${apCode(id)}`]),
    ...side.planes.map((id) => { const p = me.fleet?.find((x) => x.id === id); return ['planes', id, p ? `${p.reg} ${p.model}` : id]; }),
    ...side.routes.map((id) => { const r = me.routes?.find((x) => x.id === id); return ['routes', id, r ? pairCode(r.a, r.b) : id]; }),
  ];
  const estimate = own ? side.cash + side.planes.reduce((t, id) => t + (me.fleet?.find((x) => x.id === id)?.value || 0), 0) + side.routes.reduce((t, id) => t + 12 * Math.max(0, me.routes?.find((x) => x.id === id)?.stat?.profit || 0), 0) : null;
  const listed = type === 'planes' || type === 'routes' || own;
  return html`<div class="trade-side col">
    <div class="row between"><h4>${title}</h4>${own && estimate > 0 && html`<span class="muted xs" data-tip="Cash, aircraft at market value and routes at 12 months of profit. Slots, rights and gates are appraised when the offer is sent.">≈ ${money(estimate)} before slots, rights and gates</span>`}</div>
    <${NumberField} label="Cash" prefix="$" value=${side.cash} min=${0} step=${100000} onChange=${(v) => onChange({ ...side, cash: Math.round(v) })} hint=${side.cash ? money(side.cash) : 'Cash only changes hands alongside assets'} />
    <div class="row tight">${chips.map(([k, id, label]) => html`<span class="chip" key=${k + id}>${label}<button type="button" class="linkbtn muted" aria-label=${`Remove ${label}`} onClick=${() => drop(k, id)}>✕</button></span>`)}${chips.length === 0 && html`<span class="muted small">No assets added</span>`}</div>
    <div class="row top">
      <div style="width:104px"><${Select} small=${true} value=${type} options=${types} onChange=${(v) => { setType(v); setPick(null); }} aria-label="Asset type" /></div>
      <div class="grow" style="min-width:150px">${type === 'planes' ? html`<${Select} small=${true} value=${pick} options=${planeOpts} placeholder=${planeOpts.length ? 'Choose an owned aircraft' : 'No owned aircraft'} onChange=${setPick} aria-label="Aircraft" />`
        : type === 'routes' ? html`<${Select} small=${true} value=${pick} options=${routeOpts} placeholder=${routeOpts.length ? 'Choose a route' : 'No routes'} onChange=${setPick} aria-label="Route" />`
        : own ? html`<${Select} small=${true} value=${pick} options=${heldOpts} placeholder=${heldOpts.length ? 'Choose an airport' : `You hold no ${type}`} onChange=${setPick} aria-label="Airport" />`
        : html`<${AirportPicker} small=${true} value=${ap} onChange=${setAp} placeholder="Airport" />`}</div>
      ${type !== 'planes' && type !== 'routes' && html`<${NumberField} small=${true} value=${n} min=${1} max=${own && pick ? held[pick] : 200} width=${64} onChange=${(v) => setN(Math.round(v))} />`}
      <${Btn} small=${true} disabled=${listed ? !pick : !ap} tip=${(listed ? !pick : !ap) ? tipText(null, { warn: type === 'planes' ? 'Choose an aircraft first.' : type === 'routes' ? 'Choose a route first.' : 'Choose an airport first.' }) : 'Add it to this side of the deal.'} onClick=${add}>Add<//>
    </div>
    ${!own && html`<p class="muted xs">Aircraft and routes can only be put into a deal by the airline that owns them: ask them to send the offer, or to add them on their side.</p>`}
  </div>`;
}
function Compose({ st, store, onClose }) {
  const me = st.me, others = (st.airlines || []).filter((a) => !a.dead && a.id !== me.id);
  const [to, setTo] = useState(others[0]?.id || null);
  const [give, setGive] = useState(emptySide());
  const [get, setGet] = useState(emptySide());
  const [note, setNote] = useState('');
  const valid = to && (sideHasAssets(give) || sideHasAssets(get));
  const send = async () => { const r = await store.act({ type: 'tradeOffer', to, give, get, note }); if (r.ok) onClose(); };
  return html`<${Modal} wide=${true} title="Propose a trade" onClose=${onClose} footer=${html`<span class="muted small">Expires after ${plural('month', st.game.window)} (${realTimeFor(st.game.window, st.game)})${st.game.settings.tradeGuard ? ' · lopsided deals need the host’s approval' : ''}</span><span class="spacer"></span><${Btn} onClick=${onClose}>Cancel<//><${Btn} kind="primary" disabled=${!valid} tip=${valid ? gloss('trade', 'Sending commits nothing: the other airline must accept, and you can withdraw until it does.') : tipText(null, { warn: !to ? 'Choose an airline to trade with.' : 'A deal must include at least one asset: cash alone cannot change hands.' })} tipPos="top" onClick=${send}>Send offer<//>`}>
    <div class="col loose">
      <div style="max-width:320px"><${Select} label="Trade with" value=${to} options=${others.map((a) => ({ value: a.id, label: airlineCode(a) ? `${a.name} (${airlineCode(a)})` : a.name }))} onChange=${setTo} /></div>
      <div class="grid"><div class="c6"><${SideEditor} title="You give" side=${give} onChange=${setGive} me=${me} own=${true} /></div><div class="c6"><${SideEditor} title="You get" side=${get} onChange=${setGet} me=${me} own=${false} /></div></div>
      <${TextField} label="Note (optional)" value=${note} onInput=${setNote} maxlength="200" placeholder="A word to the other side" />
    </div>
  <//>`;
}
const TRADE_STATUS = { open: ['Open', 'info'], review: ['Awaiting host approval', 'warn'], done: ['Done', 'ok'], declined: ['Declined', 'bad'], cancelled: ['Withdrawn', undefined], expired: ['Expired', undefined] };
function Trades({ st, store }) {
  const me = st.me, g = st.game;
  const [composing, setComposing] = useState(false);
  if (!me) return html`<${Panel}><${EmptyState} title="Trades are between airlines" text="Found an airline to trade slots, rights, gates, aircraft and routes with the others." /><//>`;
  const trades = (st.trades || []).slice().reverse();
  const others = (st.airlines || []).filter((a) => !a.dead && a.id !== me.id);
  const accept = async (x) => { if (await confirmDialog({ title: `Accept ${x.fromName}’s offer?`, text: `You receive assets appraised at about ${money(x.vGive)} and hand over about ${money(x.vGet)}. This cannot be undone.`, confirmLabel: 'Accept deal' })) store.act({ type: 'tradeAccept', id: x.id }); };
  const card = (x) => {
    const mineOut = x.from === me.id, involved = mineOut || x.to === me.id;
    const [label, kind] = TRADE_STATUS[x.status] || [x.status];
    const ratio = x.vGet > 0 ? x.vGive / x.vGet : null;
    return html`<div class="card" key=${x.id}>
      <div class="row between"><div class="row tight"><${AirlineTag} id=${x.from} link=${true} /><span class="muted">→</span><${AirlineTag} id=${x.to} link=${true} /></div><${Badge} kind=${kind}>${label}<//></div>
      <div class="grid mt-2">
        <div class="c6 trade-side"><h4>${mineOut ? 'You give' : `${x.fromName} gives`}</h4><ul class="plain small mt-1">${sideItems(x.give, mineOut ? me : null).map((s, i) => html`<li key=${i}>${s}</li>`)}${sideItems(x.give).length === 0 && html`<li class="muted">Nothing</li>`}</ul><div class="muted xs mt-1" data-tip="The game’s own valuation: aircraft at market value, routes at 12 months of profit, slots, rights and gates at what they should earn.">Appraised ≈ ${money(x.vGive)}</div></div>
        <div class="c6 trade-side"><h4>${mineOut ? 'You get' : involved ? 'You give' : `${x.toName} gives`}</h4><ul class="plain small mt-1">${sideItems(x.get, !mineOut && involved ? me : null).map((s, i) => html`<li key=${i}>${s}</li>`)}${sideItems(x.get).length === 0 && html`<li class="muted">Nothing</li>`}</ul><div class="muted xs mt-1">Appraised ≈ ${money(x.vGet)}</div></div>
      </div>
      ${x.note && html`<p class="dim small mt-2">“${x.note}”</p>`}
      <div class="row between mt-2">
        <span class="muted xs">Sent ${dateOf(x.t)}${x.status === 'open' ? ` · expires ${deadlineLabel(x.t + g.window, g)}` : ''}${ratio != null && (ratio < 0.5 || ratio > 2) ? ' · lopsided against appraised values' : ''}</span>
        <div class="row tight">
          ${x.status === 'open' && x.to === me.id && html`<${Btn} small=${true} kind="primary" tip=${tipText('Accept the deal', 'Everything listed changes hands at once.', ['You receive, appraised', money(x.vGive)], ['You hand over, appraised', money(x.vGet)], { note: 'Cannot be undone; you are asked to confirm.' })} tipPos="left" onClick=${() => accept(x)}>Accept<//>`}
          ${(x.status === 'open' || x.status === 'review') && involved && html`<${Btn} small=${true} tip=${mineOut ? 'Take your offer back. Nothing changes hands.' : 'Turn the offer down. Nothing changes hands; they can send another.'} tipPos="left" onClick=${() => store.act({ type: 'tradeDecline', id: x.id })}>${mineOut ? 'Withdraw' : 'Decline'}<//>`}
          ${x.status === 'review' && g.isHost && html`<${Btn} small=${true} kind="primary" tip="As host: let this lopsided deal go ahead. The receiving airline then accepts it again." tipPos="left" onClick=${() => store.hostOp('approveTrade', { trade: x.id })}>Approve<//>`}
        </div>
      </div>
    </div>`;
  };
  const open = trades.filter((x) => x.status === 'open' || x.status === 'review'), closed = trades.filter((x) => !(x.status === 'open' || x.status === 'review'));
  return html`<div class="col loose">
    <${Panel} title="Trades" tip=${gloss('trade')} sub="Slots, rights, gates, aircraft and routes can change hands between airlines; cash rides along"
      actions=${html`<${Btn} kind="primary" small=${true} disabled=${others.length === 0} tip=${others.length ? 'Build an offer: what you give, what you want. It is sent only when you press Send offer.' : tipText(null, { warn: 'No other airline to trade with yet.' })} tipPos="left" onClick=${() => setComposing(true)}>Propose a trade<//>`}>
      ${open.length === 0 ? html`<${EmptyState} title="No open offers" text="Offers you send or receive wait here until they are accepted, declined or expire." />` : html`<div class="cards" style="grid-template-columns:repeat(auto-fill,minmax(360px,1fr))">${open.map(card)}</div>`}
    <//>
    ${closed.length > 0 && html`<${Panel} title="Earlier offers"><div class="cards" style="grid-template-columns:repeat(auto-fill,minmax(360px,1fr))">${closed.slice(0, 12).map(card)}</div><//>`}
    ${composing && html`<${Compose} st=${st} store=${store} onClose=${() => setComposing(false)} />`}
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// partners: codeshares and alliances
// ---------------------------------------------------------------------------------------------------
function Partners({ st, store }) {
  const me = st.me, g = st.game;
  if (!me) return html`<${Panel}><${EmptyState} title="Partnerships are between airlines" text="Found an airline to propose codeshares." /><//>`;
  const others = (st.airlines || []).filter((a) => !a.dead && a.id !== me.id);
  // incoming proposals are only visible as inbox messages
  const asked = new Set(others.filter((a) => (me.inbox || []).some((x) => x.kind === 'trade' && x.t >= g.t - g.window && x.text.startsWith(`${a.name} proposes a codeshare`))).map((a) => a.id));
  const status = (a) => ((me.codeshares || []).includes(a.id) ? 'partner' : (me.csOut || []).includes(a.id) ? 'sent' : asked.has(a.id) ? 'asked' : 'none');
  const alliances = store.staticData?.alliances || [];
  const al = alliances.find((x) => x.id === me.alliance);
  const leave = async () => { if (await confirmDialog({ title: `Leave ${al?.name}?`, text: 'There is an exit fee of twelve months of dues and you cannot join another alliance for 12 months.', confirmLabel: 'Leave alliance', danger: true })) store.act({ type: 'allianceLeave' }); };
  return html`<div class="grid">
    <${Panel} class="c7" title="Codeshares" sub="Passengers connect between partners on one ticket. Both sides must propose." flush=${true} tip=${gloss('codeshare')}>
      <${DataTable} rows=${others} empty="No other airlines in this game yet." sortable=${false} roomy=${true}
        columns=${[
          { key: 'name', label: 'Airline', render: (a) => html`<${AirlineTag} airline=${a} code=${true} link=${true} />` },
          { key: 'hubs', label: 'Hubs', render: (a) => html`<span title=${(a.hubs || []).map((h) => `${apCode(h.id)} ${airport(h.id)?.city || ''} (${h.type})`).join('\n') || undefined}>${(a.hubs || []).map((h) => apCode(h.id)).join(' ') || '—'}</span>` },
          { key: 'routes', label: 'Routes', align: 'right' },
          { key: 'status', label: 'Status', render: (a) => { const s = status(a); return s === 'partner' ? html`<${Badge} kind="ok">Codeshare partner<//>` : s === 'sent' ? html`<${Badge} kind="info">You proposed<//>` : s === 'asked' ? html`<${Badge} kind="accent">They proposed<//>` : html`<span class="muted">None</span>`; } },
          { key: 'act', label: '', align: 'right', render: (a) => { const s = status(a); return s === 'partner' ? html`<${Btn} small=${true} kind="danger" tip="End the codeshare at once: connections between your two networks stop being sold. You can propose again later." tipPos="left" onClick=${() => store.act({ type: 'codeshare', with: a.id, end: true })}>End<//>` : s === 'sent' ? html`<span class="muted small">Waiting for them</span>` : html`<${Btn} small=${true} kind=${s === 'asked' ? 'primary' : undefined} tip=${s === 'asked' ? 'They have proposed: accepting starts the codeshare this month. Free; either side can end it.' : 'Propose a codeshare. It starts when they propose back. Free; either side can end it.'} tipPos="left" onClick=${() => store.act({ type: 'codeshare', with: a.id })}>${s === 'asked' ? 'Accept' : 'Propose'}<//>`; } },
        ]} />
    <//>
    <${Panel} class="c5" title="Alliance" tip=${gloss('alliance')}>
      ${al ? html`<div class="col"><div class="row between"><h3>${al.name}</h3><${Badge} kind="ok">Member<//></div><p class="dim small">${al.note}</p><div><${Btn} kind="danger" small=${true} tip=${tipText('Leave the alliance', 'Exit fee: twelve months of dues. You cannot join another alliance for 12 months.', { note: 'You are asked to confirm.' })} onClick=${leave}>Leave alliance<//></div></div>`
        : html`<div class="col"><p class="dim">${me.name} is not in an alliance.${me.allianceLock && me.allianceLock > g.t ? ` It cannot join one until ${deadlineLabel(me.allianceLock, g)}.` : ''}</p>
          <p class="muted small">Alliance seats are auctioned on the docket once the alliances form. Members feed each other's long-haul hubs.</p>
          <ul class="plain list" style="margin:0 calc(-1 * var(--sp-3))">${alliances.map((x) => html`<li key=${x.id}><span class="when">${x.year}</span><div class="grow"><div class="strong">${x.name} ${g.year < x.year ? html`<${Badge}>not yet formed<//>` : ''}</div><div class="muted xs">${(x.hubs || []).slice(0, 14).map(apCode).join(' ')}${(x.hubs || []).length > 14 ? ' …' : ''}</div></div></li>`)}</ul>
          <div><${Btn} small=${true} onClick=${() => go('industry', 'docket')}>Open the docket<//></div></div>`}
    <//>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// news
// ---------------------------------------------------------------------------------------------------
const NEWS_KIND = { airline: 'Airlines', market: 'Aircraft market', regulation: 'Regulation', shock: 'Economy', docket: 'Docket', info: 'Game', tech: 'Technology', milestone: 'Milestones', local: 'Local events' };
function NewsTimeline({ st }) {
  const [kind, setKind] = useState('all');
  const news = (st.news || []).slice().reverse();
  const kinds = [...new Set(news.map((n) => n.kind))];
  const list = news.filter((n) => kind === 'all' || n.kind === kind);
  const years = [...groupBy(list, (n) => yearOf(n.t)).entries()];
  const events = st.world?.events || [];
  const byName = new Map((st.airlines || []).map((a) => [a.name, a]));
  const w = st.world || {}, S = getStore().staticData || {}, c81 = S.history?.cpi?.[1981];
  return html`<div class="grid">
    <div class="c12"><${FrontPage} st=${st} /></div>
    <${Panel} class="c8" title="All news" flush=${true}>
      ${kinds.length > 1 && html`<div style="padding:8px 12px 0;overflow-x:auto"><${PillTabs} small=${true} tabs=${[{ id: 'all', label: 'All' }, ...kinds.map((k) => ({ id: k, label: NEWS_KIND[k] || k }))]} value=${kind} onChange=${setKind} /></div>`}
      ${list.length === 0 && html`<${EmptyState} title="No news yet" text="World events, regulation, the aircraft market, docket results and the airlines’ milestones are reported here as they happen." />`}
      ${years.map(([y, items]) => html`<div key=${y}><h4 style="padding:10px 12px 2px">${y}</h4><ul class="plain list">${items.map((n, i) => { const ms = n.kind === 'milestone', who = ms ? byName.get(String(n.title).split(':')[0]) : null; return html`<li key=${i} class=${cx('news-item', ms && 'milestone')}><span class="when">${dateShort(n.t)}</span><div class="grow"><div class="title">${who && html`<${TailFin} airline=${who} size=${14} />`}${n.title} <${Badge} kind=${ms ? 'accent' : undefined}>${ms ? 'Milestone' : NEWS_KIND[n.kind] || n.kind}<//></div><div class="text">${n.text}</div></div></li>`; })}</ul></div>`)}
    <//>
    <${Panel} class="c4" title="The world right now">
      <dl class="dl">
        <dt data-tip=${tipText('Jet fuel', 'The spot price per gallon this month, in dollars of the game date. A hedge fixes your own price for part of your fuel.', 'Fares move with it: by about 15% of the gap between today’s price and the year’s norm.')}>Jet fuel</dt><dd>$${(w.fuel ?? 0).toFixed(2)} / gal</dd>
        <dt data-tip=${tipText('Base interest rate', 'What money costs this month. New loans and leases are priced at it plus your credit spread; working cash earns it less 4.5 points.')}>Base interest rate</dt><dd>${pct(w.baseRate, 1)}</dd>
        <dt data-tip=${tipText('The economy', 'Travel demand and aircraft values against their long-run trend: above zero is a boom, below it a recession.')}>Economy</dt><dd>${pct((w.cycle ?? 1) - 1, 1, { sign: true })} vs trend</dd>
        <dt data-tip=${gloss('fareRef')}>Reference fare, 1,000 mi</dt><dd>$${num(w.refFare1000)}</dd>
        <dt data-tip=${gloss('rm')}>Revenue management</dt><dd>fills to about ${pct(w.rm?.lf)}</dd>
        ${c81 && w.cpi ? html`<dt data-tip=${gloss('dollars')}>Prices since 1981</dt><dd>×${(w.cpi / c81).toFixed(2)}</dd>` : ''}
        ${w.shareUS != null ? html`<dt data-tip=${gloss('roi')}>Players’ share of US traffic</dt><dd>${pct(w.shareUS, 1)}</dd>` : ''}
      </dl>
      ${events.length > 0 && html`<h4 class="mt-3 mb-2">In effect</h4><ul class="plain col tight">${events.map((e, i) => html`<li key=${i} class="row between nowrap"><span>${e.title}</span><span class="muted small nowrap">${plural('more month', e.left)} · ${realTimeFor(e.left, st.game)}</span></li>`)}</ul>`}
      ${(st.world?.caps || []).length > 0 && html`<p class="muted small mt-3">Departures are capped at ${(st.world.caps || []).length} airports (about ${pct(Math.min(...st.world.caps.map((c) => c[1])))} of normal): ${(st.world.caps || []).map((c) => apCode(c[0])).join(' ')}</p>`}
    <//>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
const TABS = [['standings', 'Standings'], ['benchmark', 'Benchmark'], ['positioning', 'Positioning'], ['docket', 'Docket'], ['trades', 'Trades'], ['partners', 'Partners'], ['news', 'News']];
const TAB_TIP = { standings: 'The stake index of every airline, decade points and the awards of each closed decade.', benchmark: 'Every airline’s public figures side by side: size, unit revenue and cost, margin, punctuality.',
  positioning: 'Cost against revenue per seat-mile for every airline, and where each sits between low-cost and full-service.',
  docket: 'Sealed-bid auctions for slots, international rights, Essential Air Service contracts and alliance seats.', trades: 'Offers between airlines: slots, rights, gates, aircraft, routes and cash.',
  partners: 'Codeshares with other players and the three global alliances.', news: 'The front page, every news item by year, and the state of the world this month.' };
export default function Industry({ store, args }) {
  const st = store.game;
  if (!st) return null;
  const tab = TABS.some(([id]) => id === args?.[0]) ? args[0] : 'standings';
  const me = st.me;
  const nBids = (st.docket?.lots || []).filter((l) => l.myBid).length;
  const nTrades = me ? (st.trades || []).filter((x) => (x.to === me.id && x.status === 'open') || (x.status === 'review' && st.game.isHost)).length : 0;
  return html`<div class="col loose">
    <${Tabs} tabs=${TABS.map(([id, label]) => ({ id, label, tip: TAB_TIP[id], badge: id === 'docket' ? nBids : id === 'trades' ? nTrades : null, badgeKind: id === 'trades' ? 'solid' : 'info' }))} value=${tab} onChange=${(id) => go('industry', id)} />
    ${tab === 'standings' && html`<${Standings} st=${st} open=${args?.[1] || null} />`}
    ${tab === 'benchmark' && html`<${Benchmark} st=${st} />`}
    ${tab === 'positioning' && html`<${Positioning} st=${st} />`}
    ${tab === 'docket' && html`<${Docket} st=${st} store=${store} />`}
    ${tab === 'trades' && html`<${Trades} st=${st} store=${store} />`}
    ${tab === 'partners' && html`<${Partners} st=${st} store=${store} />`}
    ${tab === 'news' && html`<${NewsTimeline} st=${st} />`}
  </div>`;
}
