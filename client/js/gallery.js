// Component gallery (developer page: /gallery.html). Every component from ui.js with live props, fed by GET /api/static.
import { html, render, useState, useEffect } from '/vendor/preact.mjs';
import { boot, useStore, airports, aircraftTypes, aircraft, airport, distanceMi, regionalFor, money, usd, cents, pct, num, compact, dateOf, hhmm, durMin, localTime, daysMaskLabel, realTimeFor, countdown, getTheme, setTheme, groupBy } from './lib.js';
import {
  Panel, Btn, PillTabs, Tabs, Field, TextField, NumberField, SliderField, Select, Toggle, AirportPicker, AircraftPicker, MenuBtn, Badge, Money, Code, Pair, CodeToggle, CopyCode, Tooltip, Meter, Why,
  DataTable, Sparkline, LineChart, BarChart, StackedBars, Donut, Waterfall, KpiTile, Modal, EmptyState, Overlays, toast, confirmDialog, SERIES, tip, Info, TailFin,
} from './ui.js';
import { PlaneIcon, PLANE_CLASS, planeClass, planeTip, SeasonStrip, CompanyHistory, FrontPage, Trophies, LiveryPlane, LiveryDesigner } from './gfx.js';
import { gloss, Term, GlossaryList } from './glossary.js';

function Gallery() {
  const store = useStore();
  const [tab, setTab] = useState('b');
  const [ap, setAp] = useState('STL');
  const [liv, setLiv] = useState({ color: '#2a78d6', c2: '#ffffff', pat: 'sweep', sym: 'star', body: 'cheat' });
  const [ac, setAc] = useState('B722');
  const [n, setN] = useState(45);
  const [s, setS] = useState(0.9);
  const [on, setOn] = useState(true);
  const [sel, setSel] = useState('NB');
  const [modal, setModal] = useState(false);
  useEffect(() => { boot(); }, []);
  if (!store.staticData) return html`<div class="boot">Loading static data</div>`;
  const types = aircraftTypes(), H = store.staticData.history;
  const years = Object.keys(H.fuel).map(Number).filter((y) => y >= 1981 && y <= 2031);
  const makers = [...groupBy(types, (m) => m.maker).entries()].sort((a, b) => b[1].length - a[1].length);
  const top = makers.slice(0, 5).map(([k]) => k);
  const decades = [1960, 1970, 1980, 1990, 2000, 2010, 2020];
  const big = airports().slice().sort((a, b) => b.od - a.od).slice(0, 10);
  const m = aircraft(ac), a = airport(ap);
  const game = { settings: { turnMode: 'clock', tickMinutes: 120 }, t: 0, nextTickAt: Date.now() + 47 * 60e3 };
  return html`<div class="content col loose">
    <div class="row between"><h1>Component gallery</h1><${Btn} onClick=${() => setTheme(getTheme() === 'light' ? 'dark' : 'light')}>Toggle theme<//></div>
    <p class="dim">Developer reference for <span class="mono">client/js/ui.js</span>. All figures come from <span class="mono">/api/static</span>.</p>
    <div class="grid">
      <${Panel} class="c6" title="Buttons, tabs, badges" sub="Btn · PillTabs · Tabs · Badge · MenuBtn">
        <div class="col loose">
          <div class="row"><${Btn} kind="primary" onClick=${() => toast('Saved.', 'ok')}>Primary<//><${Btn} onClick=${() => toast({ title: 'Heads up', items: ['A warning line', 'Another one'] }, 'warn')}>Default<//><${Btn} kind="accent">Accent<//><${Btn} kind="danger" onClick=${async () => toast(String(await confirmDialog({ title: 'Delete it?', text: 'This cannot be undone.', danger: true })))}>Danger<//><${Btn} kind="ghost">Ghost<//><${Btn} small=${true}>Small<//><${Btn} disabled=${true} tip="Why it is disabled">Disabled<//><${Btn} onClick=${() => new Promise((r) => setTimeout(r, 1200))}>Async<//>
            <${MenuBtn} label="Menu ▾" items=${[{ label: 'First', onClick: () => toast('First') }, { label: 'Second', disabled: true }]} /></div>
          <${PillTabs} tabs=${[{ id: 'a', label: 'Network' }, { id: 'b', label: 'Fleet', badge: 3 }, { id: 'c', label: 'Schedule' }]} value=${tab} onChange=${setTab} />
          <${PillTabs} small=${true} tabs=${['Local', 'UTC', 'STL']} value="Local" />
          <${Tabs} tabs=${[{ id: 'a', label: 'Overview' }, { id: 'b', label: 'Detail', badge: 2 }]} value=${tab} onChange=${setTab} />
          <div class="row"><${Badge}>neutral<//><${Badge} kind="ok">ok<//><${Badge} kind="warn">warn<//><${Badge} kind="bad">bad<//><${Badge} kind="info">info<//><${Badge} kind="accent">accent<//><${Badge} kind="solid" count=${true}>4<//>
            <span class="chip hub">★ STL</span><span class="chip focus">◆ DEN</span><${Code}>N105GW<//><${Code} ap=${ap} /><${Pair} a="STL" b="DCA" /><${CodeToggle} tipPos="top" /><${CopyCode} code="9854F6" label="Join code" /><${Tooltip} text="A tooltip"><span class="kbd">hover</span><//><${Why} items=${[{ label: 'Fuel', value: -7300000 }, { label: 'Crews', value: -4100000, note: 'wage index 1.15' }, { label: 'Total', value: -11400000, total: true }]} /></div>
          <div class="row"><${Money} value=${-1234567} /><${Money} value=${340000} signed=${true} /><span class="num">${money(1.25e9)} · ${usd(140.7, 2)} · ${cents(0.0772)} · ${pct(0.684, 1)} · ${num(12345.6)} · ${compact(12900)}</span></div>
          <div class="row"><span class="num">${dateOf(38)} · ${hhmm(375)} · ${durMin(125)} · ${localTime(815, 'STL')} STL · ${daysMaskLabel(21)} · ${daysMaskLabel(31)} · ${realTimeFor(7, game)} · ${countdown(game.nextTickAt)}</span><${Meter} value=${0.68} width=${90} /><${Meter} value=${0.95} kind="warn" width=${90} /></div>
        </div>
      <//>
      <${Panel} class="c6" title="Form controls" sub="Field · TextField · NumberField · SliderField · Select · Toggle · AirportPicker · AircraftPicker">
        <div class="form-grid">
          <${AirportPicker} label="Airport" value=${ap} onChange=${setAp} hint=${a ? `${a.name} · UTC${a.tz >= 0 ? '+' : ''}${a.tz / 60} · ${num(distanceMi(ap, 'LAX'))} mi to LAX` : ''} clearable=${true} />
          <${AircraftPicker} label="Aircraft type (in production 1981)" value=${ac} onChange=${setAc} year=${1981} hint=${m ? `${m.maker} · ${m.seats} seats · ${m.from}–${m.to}` : ''} />
          <${NumberField} label="Turn time" value=${n} min=${22} max=${90} unit="min" onChange=${setN} hint="live onChange, clamps on blur" />
          <${SliderField} label="Fare restrictions" value=${s} min=${0} max=${1} step=${0.05} format=${(v) => pct(v)} onCommit=${(v) => { setS(v); toast(`Committed ${pct(v)}`); }} ticks=${['Simple', 'Fenced']} />
          <${Select} label="Category" value=${sel} options=${[{ value: 'NB', label: 'Narrowbody' }, { value: 'WB', label: 'Widebody' }]} onChange=${setSel} />
          <${TextField} label="Text" value="Gateway Air" hint="hint text" />
          <${Field} label="Toggle" group=${true}><${Toggle} label="Pricing deputy" checked=${on} onChange=${setOn} /><//>
          <${Field} label="Modal" group=${true}><${Btn} onClick=${() => setModal(true)}>Open modal<//><//>
        </div>
        <p class="muted small mt-3">Regional partner type for a 50-seat line in 1996: ${regionalFor(50, 1996)?.name || '—'}</p>
      <//>
      <${Panel} class="c12" title="KpiTile and Sparkline"><div class="tiles">
        <${KpiTile} label="Jet fuel 2000" value=${usd(H.fuel[2000], 2)} delta=${pct(H.fuel[2000] / H.fuel[1999] - 1, 0, { sign: true })} trend=${Math.sign(H.fuel[2000] - H.fuel[1999])} goodWhen="down" sub="vs 1999" spark=${years.slice(0, 24).map((y) => H.fuel[y])} />
        <${KpiTile} label="Base rate 1981" value=${`${H.baseRate[1981]}%`} sub="no delta" spark=${years.slice(0, 24).map((y) => H.baseRate[y])} />
        <${KpiTile} label="Aircraft types" value=${num(types.length)} delta="+3" trend=${1} sub="clickable" onClick=${() => toast('clicked')} />
        <${KpiTile} label="No data" value=${null} spark=${[]} />
      </div><//>
      <${Panel} class="c6" title="LineChart"><${LineChart} title="Fuel price and base rate, indexed to 1981 = 100" height=${220} labels=${years.map(String)} format=${(v) => num(v)}
        series=${[{ name: 'Jet fuel', data: years.map((y) => (H.fuel[y] / H.fuel[1981]) * 100) }, { name: 'Consumer prices', data: years.map((y) => (H.cpi[y] / H.cpi[1981]) * 100) }, { name: 'Base rate', data: years.map((y) => (H.baseRate[y] / H.baseRate[1981]) * 100), muted: true }]} /><//>
      <${Panel} class="c6" title="LineChart, one series with area"><${LineChart} height=${220} area=${true} zero=${true} labels=${years.map(String)} format=${(v) => usd(v, 2)} series=${[{ name: 'Jet fuel, $ per gallon', data: years.map((y) => H.fuel[y]) }]} /><//>
      <${Panel} class="c6" title="BarChart (columns)"><${BarChart} title="Aircraft types entering production, by decade" height=${200} data=${decades.map((d) => ({ label: `${d}s`, value: types.filter((t) => t.from >= d && t.from < d + 10).length }))} /><//>
      <${Panel} class="c6" title="BarChart (signed columns)"><${BarChart} title="Change in fuel price on the year before" height=${200} format=${(v) => pct(v, 0, { sign: true })} data=${years.slice(1, 21).map((y) => ({ label: `’${String(y).slice(2)}`, value: H.fuel[y] / H.fuel[y - 1] - 1 }))} /><//>
      <${Panel} class="c6" title="BarChart (horizontal, ranked)"><${BarChart} horizontal=${true} title="Largest airports by origin-destination traffic (millions a year)" data=${big.map((x) => ({ label: `${x.id} ${x.city}`, value: x.od, note: x.name }))} format=${(v) => num(v, 1)} /><//>
      <${Panel} class="c6" title="StackedBars"><${StackedBars} title="Aircraft types by maker and decade of first delivery" height=${220}
        keys=${[...top.map((k) => ({ key: k, name: k })), { key: 'other', name: 'Other', color: 'var(--s-other)' }]}
        data=${decades.map((d) => { const l = types.filter((t) => t.from >= d && t.from < d + 10); const v = { other: l.filter((t) => !top.includes(t.maker)).length }; for (const k of top) v[k] = l.filter((t) => t.maker === k).length; return { label: `${d}s`, values: v }; })} /><//>
      <${Panel} class="c6" title="Donut"><${Donut} title="Airports by region" center=${num(airports().length)} sub="airports" data=${[...groupBy(airports(), (x) => x.region).entries()].map(([k, l]) => ({ label: k, value: l.length }))} /><//>
      <${Panel} class="c6" title="Waterfall"><${Waterfall} title=${`Seats: ${m?.name || ''} against the 727-200`} format=${(v) => num(v)} share=${false}
        steps=${[{ label: 'Boeing 727-200', value: aircraft('B722')?.seats, total: true }, { label: 'Difference', value: (m?.seats || 0) - (aircraft('B722')?.seats || 0) }, { label: m?.name || 'Chosen type', total: true }]} /><//>
      <${Panel} class="c12" title="DataTable" sub="sortable · selectable · sticky header · 85 rows" flush=${true}>
        <${DataTable} rows=${types} maxHeight=${320} selectable=${true} defaultSort=${{ key: 'from', dir: 'asc' }} onRowClick=${(r) => setAc(r.id)} activeKey=${ac}
          toolbar=${(rows, clear) => html`<${Btn} small=${true} onClick=${() => { toast(`${rows.length} types, ${num(rows.reduce((t, r) => t + r.seats, 0))} seats`); clear(); }}>Sum seats<//>`}
          footer=${{ id: 'All', seats: Math.round(types.reduce((t, r) => t + r.seats, 0) / types.length), price: types.reduce((t, r) => t + r.price, 0) / types.length }}
          columns=${[
            { key: 'id', label: 'Type', render: (r) => html`<${Code}>${r.id}<//>`, sort: (r) => r.id, width: 70 },
            { key: 'name', label: 'Name' }, { key: 'maker', label: 'Maker' }, { key: 'cat', label: 'Cat', align: 'center' },
            { key: 'seats', label: 'Seats', align: 'right', format: (v) => num(v) }, { key: 'range', label: 'Range', align: 'right', format: (v) => num(v) },
            { key: 'from', label: 'From', align: 'right' }, { key: 'to', label: 'To', align: 'right' },
            { key: 'price', label: 'Price (2020 $M)', align: 'right', format: (v) => num(v, 1) },
            { key: 'trend', label: 'Fuel in its first decade', sort: false, render: (r) => html`<${Sparkline} data=${Array.from({ length: 10 }, (_, i) => H.fuel[Math.min(2031, Math.max(1981, r.from + i))])} width=${70} height=${18} />` },
          ]} />
      <//>
      <${Panel} class="c6" title="EmptyState"><${EmptyState} title="Nothing here yet" text="Explain what will appear and how to get it." action=${html`<${Btn}>Do it<//>`} /><//>
      <${Panel} class="c6" title="Series colours" sub="fixed order — never cycle past eight"><div class="row">${SERIES.map((c, i) => html`<span class="chip" key=${i}><span class="dot" style=${{ background: c }}></span>s${i + 1}</span>`)}<span class="chip"><span class="dot" style="background:var(--s-other)"></span>other</span></div>
        <div class="banner warn mt-3"><span class="ico">!</span><div>Banner: <span class="mono">.banner.warn</span> (also .bad .good .info)</div></div><//>
    </div>
    <div class="grid">
      <${Panel} class="c6" title="Rich tooltip" sub="one mechanism: data-tip / title / tip props" tip=${tip('Panel tip', 'A panel can carry an ⓘ that says what it shows and how to read it.')}>
        <div class="row">
          <${Btn} tip=${tip('Sell to a dealer', 'An immediate sale at 88% of appraised value.', ['Appraised', '$4.9M'], ['You receive', '$4.3M'], { note: 'Cannot be undone.' })}>Rich tip<//>
          <${Btn} disabled=${true} tip=${tip(null, { warn: 'Save the timetable first.' })}>Disabled, says why<//>
          <span title="A plain native title becomes the same tooltip">plain title</span>
          <${Tooltip} text=${gloss('lf')}><span class="term">glossary: load factor</span><//>
          <span>Inline <${Term} id="slots">slots<//>, <${Term} id="gates">gates<//> and <${Term} id="rights">rights<//> <${Info} tip=${gloss('scarce')} /></span>
        </div>
        <p class="muted small mt-2"><span class="mono">tip(title, ...parts)</span> builds the text: strings are lines, <span class="mono">[label, value]</span> pairs are table rows, <span class="mono">{ note }</span> a footnote, <span class="mono">{ warn }</span> a warning. <span class="mono">gloss(id, ...extra)</span> takes it from the glossary.</p>
      <//>
      <${Panel} class="c6" title="Tail fins" sub="TailFin: deterministic per airline">
        <div class="row">${[['#e8743b', 'GW', 'ah'], ['#3a8ee6', 'RM', 'a1g'], ['#3fb27f', 'CX', 'a1w'], ['#c98500', 'SK', 'b2'], ['#b0b0a8', 'NA', 'c9'], ['#6250d6', 'PA', 'd4'], ['#e34948', 'TW', 'e5']].map(([c, code, id]) => html`<span class="row tight" key=${id}><${TailFin} color=${c} code=${code} seed=${id} size=${40} /><${TailFin} color=${c} code=${code} seed=${id} size=${26} /><${TailFin} color=${c} code=${code} seed=${id} size=${16} /></span>`)}</div>
      <//>
      <${Panel} class="c12" title="Liveries" sub="LiveryDesigner edits { color, pat, sym, c2, c3, tag, body }; TailFin and LiveryPlane draw it">
        <${LiveryDesigner} value=${liv} onChange=${setLiv} code="GW" name="Gateway Air" model=${ac} />
        <div class="row loose mt-3">${Object.keys(PLANE_CLASS).map((k) => html`<${LiveryPlane} key=${k} cls=${k} color=${liv.color} code="GW" livery=${liv} width=${150} />`)}</div>
      <//>
      <${Panel} class="c12" title="Aircraft silhouettes" sub="PlaneIcon: one drawing per broad class, chosen from static data">
        <div class="row loose">${Object.entries(PLANE_CLASS).map(([k, label]) => html`<span class="col tight" key=${k} style="align-items:flex-start"><${PlaneIcon} cls=${k} width=${110} /><span class="muted xs">${label}</span></span>`)}</div>
        <div class="row mt-3">${['B722', 'DC93', 'B732', 'L101', 'B741', 'A388', 'B703', 'A30B', 'B463', 'DH8A', 'CRJ2'].map((id) => html`<span class="plane-cell" key=${id}><${PlaneIcon} model=${id} tip=${true} /><span class="code">${id}</span></span>`)}</div>
      <//>
      <${Panel} class="c4" title="SeasonStrip"><${SeasonStrip} values=${[0.84, 0.88, 1.03, 1.0, 1.02, 1.13, 1.22, 1.18, 0.94, 0.97, 0.93, 0.92]} month=${6} label="Network demand" caption="July: the peak of the year" /><//>
      <${Panel} class="c4" title="CompanyHistory"><${CompanyHistory} airline=${{ name: 'Gateway Air', foundedT: 0, milestones: [{ id: 'profit1', t: 14, title: 'First profitable year' }, { id: 'intl1', t: 20, title: 'First international route' }, { id: 'fleet50', t: 60, title: '50 aircraft' }], trophies: [{ t: 119, title: 'Most punctual', decade: '1981–90' }] }} /><//>
      <${Panel} class="c4" title="Trophies"><${Trophies} airline=${{ trophies: [{ t: 119, title: 'Most punctual', decade: '1981–90' }, { t: 239, title: 'Largest fleet', decade: '1991–2000' }] }} /><//>
      <div class="c12"><${FrontPage} st=${{ game: { t: 51, name: 'Gallery', year: 1985 }, world: { fuel: 0.81, baseRate: 0.108, cycle: 0.96 }, airlines: [{ id: 'ah', name: 'Gateway Air', code: 'GW', color: '#e8743b' }], news: [
        { t: 50, kind: 'shock', title: 'Oil price collapses', text: 'Crude falls by half in four months as producers flood the market. Jet fuel follows it down: about 30% cheaper until further notice.' },
        { t: 51, kind: 'milestone', title: 'Gateway Air: first profitable year', text: 'Twelve months in the black for Gateway Air.' },
        { t: 49, kind: 'market', title: 'Air Florida grounded', text: 'The deregulation darling runs out of cash and stops flying. Lessors are looking for new homes for its 737s.' },
        { t: 48, kind: 'regulation', title: 'Domestic fares fully deregulated', text: 'Airlines may now price every market as they see fit.' }] }} /></div>
      <${Panel} class="c12" title="Glossary"><${GlossaryList} /><//>
    </div>
    ${modal && html`<${Modal} title="Modal" onClose=${() => setModal(false)} footer=${html`<${Btn} onClick=${() => setModal(false)}>Cancel<//><${Btn} kind="primary" onClick=${() => setModal(false)}>Done<//>`}><p class="dim">Escape, the close button or a click outside closes it.</p><div class="mt-3"><${AirportPicker} label="Pickers work inside modals" value=${ap} onChange=${setAp} /></div><//>`}
    <${Overlays} />
  </div>`;
}
render(html`<${Gallery} />`, document.getElementById('app'));
