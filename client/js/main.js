// Bravo Airways v2 — app shell: sign-in, lobby, founding wizard, game chrome and the lazy screen registry.
import { html, render, Component, useState, useEffect, useLayoutEffect, useMemo } from '/vendor/preact.mjs';
import {
  boot, useStore, useRoute, go, href, toast, local, getTheme, setTheme, setLocale, moneyFx, setEras, eraCodes,
  airport, aircraft, money, pct, num, realTimeFor, airlineSummary, plural, yearOf, EVENT_MODES, MODE_LABEL,
  apCode, apCodeAlt, airlineCode, airlineIdent,
} from './lib.js';
import {
  cx, Panel, Btn, PillTabs, Field, TextField, NumberField, Select, Toggle, AirportPicker, Badge, Countdown,
  MenuBtn, EmptyState, Spinner, Overlays, CopyCode, confirmAdvance, airportFacts, CodeToggle, TailFin, airlineTip, tip as tipText,
} from './ui.js';
import { gloss, Term } from './glossary.js';
import { setSpelling, spellingFor, setProtectedNames, setCodeAliases } from './spell.js';
import { PlaneIcon, planeTip, eraOf } from './gfx.js';

/**
 * The screen registry. Each module default-exports a component that receives { store, args, route }.
 * A module that is not there yet (or fails to load) shows a friendly placeholder instead.
 */
export const SCREENS = [
  { id: 'home', label: 'Home', load: () => import('./screens/home.js') },
  { id: 'network', label: 'Network', load: () => import('./screens/network.js') },
  { id: 'fleet', label: 'Fleet', load: () => import('./screens/fleet.js') },
  { id: 'schedule', label: 'Schedule', load: () => import('./screens/schedule.js') },
  { id: 'routes', label: 'Routes', load: () => import('./screens/routes.js') },
  { id: 'markets', label: 'Markets', load: () => import('./screens/markets.js') },
  { id: 'commercial', label: 'Commercial', load: () => import('./screens/commercial.js') },
  { id: 'people', label: 'People', load: () => import('./screens/people.js') },
  { id: 'finance', label: 'Finance', load: () => import('./screens/finance.js') },
  { id: 'industry', label: 'Industry', load: () => import('./screens/industry.js') },
  { id: 'book', label: 'Book a flight', load: () => import('./screens/book.js') },
  { id: 'track', label: 'Flight tracker', load: () => import('./screens/track.js') },
  { id: 'game', label: 'Game', load: () => import('./screens/game.js') },
];
/** one line per screen for the tab bar's tooltips (ids from the registry; a screen without an entry simply has none) */
const SCREEN_TIP = {
  home: 'Check-in: what needs you, suggested moves, key figures, profit and loss, inbox and news.',
  network: 'The map: airports, your routes and stations, hubs, and the tail-by-tail timetable editor.',
  fleet: 'Aircraft, cabins, the used and new aircraft market, orders, and the fleet’s age profile.',
  schedule: 'A hub’s day: bank times, arrival and departure waves, gates in use, every aircraft’s timeline.',
  routes: 'Every route’s results, fares and frequency, the route planner, and why a route earns what it earns.',
  markets: 'Size up city pairs before you fly them: demand, seasons, competitors, slots, gates and rights.',
  commercial: 'Product, pricing policy, loyalty, lounges, fuel hedging and your deputies.',
  people: 'Pilots and cabin & ground staff: pay, morale and contract negotiations.',
  finance: 'Statements, unit costs, cash and debt, loans, share issues and the stake index.',
  industry: 'Standings, rival benchmarks, the docket auctions, trades, partners and the news.',
  track: 'A live radar map of every airline’s aircraft in the air on a typical day this month, with flight details and airport boards.',
  game: 'Members and chat, your airline’s identity and history, host tools, the activity log and the handbook.',
};
/** screens that work before the player has founded an airline */
const NO_AIRLINE_OK = new Set(['industry', 'game', 'book', 'track']);

// ---------------------------------------------------------------------------------------------------
// lazy screens
// ---------------------------------------------------------------------------------------------------
const loaded = new Map(); // id -> { status:'ok'|'missing'|'error', Comp?, error? }
async function loadScreen(s) {
  try {
    // a missing module is answered with index.html: check the type first so the console stays clean
    const head = await fetch(new URL(`./screens/${s.id}.js`, import.meta.url), { method: 'HEAD', cache: 'no-cache' });
    if (!head.ok || !/javascript/.test(head.headers.get('content-type') || '')) return { status: 'missing' };
    const mod = await s.load();
    if (typeof mod.default !== 'function') return { status: 'error', error: `screens/${s.id}.js has no default export.` };
    return { status: 'ok', Comp: mod.default };
  } catch (e) { console.error(`screen ${s.id}`, e); return { status: 'error', error: e?.message || String(e) }; }
}
function useScreen(id) {
  const [, force] = useState(0);
  const s = SCREENS.find((x) => x.id === id);
  useEffect(() => {
    if (!s || loaded.get(id)?.status === 'ok' || loaded.get(id)?.status === 'loading') return;
    loaded.set(id, { status: 'loading' });
    let live = true;
    loadScreen(s).then((r) => { loaded.set(id, r); if (live) force((x) => x + 1); });
    force((x) => x + 1);
    return () => { live = false; if (loaded.get(id)?.status === 'loading') loaded.delete(id); };
  }, [id]);
  return s ? loaded.get(id) || { status: 'loading' } : { status: 'missing' };
}
class Boundary extends Component {
  constructor() { super(); this.state = { error: null }; }
  componentDidCatch(error) { console.error(error); this.setState({ error }); }
  render() {
    if (!this.state.error) return this.props.children;
    return html`<${Panel} title="This screen hit a problem">
      <p class="dim">Something went wrong while drawing this screen. Your airline is fine: nothing was changed.</p>
      <p class="mono small muted mt-2">${String(this.state.error?.message || this.state.error)}</p>
      <div class="row mt-3"><${Btn} onClick=${() => this.setState({ error: null })}>Try again<//><${Btn} kind="ghost" onClick=${() => go('home')}>Back to Home<//></div>
    <//>`;
  }
}
function ScreenHost({ id, store, route }) {
  const scr = useScreen(id);
  const def = SCREENS.find((x) => x.id === id);
  if (scr.status === 'loading') return html`<div class="boot"><${Spinner} /> Loading ${def?.label || ''}</div>`;
  if (scr.status === 'ok') return html`<${Boundary} key=${id}><${scr.Comp} store=${store} args=${route.args} route=${route} /><//>`;
  return html`<div class="panel placeholder"><${EmptyState} glyph="✈" title=${!def ? 'No such screen' : scr.status === 'error' ? `${def.label} failed to load` : `${def.label} is not built yet`}
    text=${scr.status === 'error' ? `The ${def?.label} screen could not be loaded (${scr.error}).` : def ? `This screen arrives with the next build. Everything else keeps working.` : 'That address does not lead anywhere.'}
    action=${html`<div class="row"><${Btn} onClick=${() => go('home')}>Back to Home<//>${scr.status === 'error' && html`<${Btn} kind="ghost" onClick=${() => { loaded.delete(id); location.reload(); }}>Reload<//>`}</div>`} /></div>`;
}

// ---------------------------------------------------------------------------------------------------
// small shared bits
// ---------------------------------------------------------------------------------------------------
function ThemeToggle() {
  const dark = getTheme() !== 'light';
  return html`<${Btn} kind="ghost" small=${true} icon=${true} aria-label=${dark ? 'Switch to light theme' : 'Switch to dark theme'} tip=${dark ? 'Light theme' : 'Dark theme'} tipPos="left" onClick=${() => setTheme(dark ? 'light' : 'dark')}>${dark ? '☼' : '☾'}<//>`;
}

// ---------------------------------------------------------------------------------------------------
// sign in / register
// ---------------------------------------------------------------------------------------------------
function Auth({ store }) {
  const [mode, setMode] = useState(local.get('hasAccount') ? 'login' : 'register');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e?.preventDefault?.();
    if (busy) return;
    setBusy(true); setError(null);
    try { await (mode === 'login' ? store.login(name, password) : store.register(name, password)); local.set('hasAccount', true); }
    catch (err) { setError(err.message); }
    setBusy(false);
  };
  return html`<main class="auth"><div class="auth-card">
    <div class="auth-logo">Bravo Airways</div>
    <p class="dim mb-3">Run an airline from 1981 to 2031. One month at a time, one tail at a time.</p>
    <${Panel}>
      <${PillTabs} small=${true} tabs=${[{ id: 'login', label: 'Sign in' }, { id: 'register', label: 'Create account' }]} value=${mode} onChange=${(m) => { setMode(m); setError(null); }} />
      <form class="col loose mt-3" onSubmit=${submit}>
        <${TextField} label="Name" value=${name} onInput=${setName} autocomplete="username" maxlength="20" autofocus=${true} hint=${mode === 'register' ? '2–20 letters, digits, spaces, dots or dashes' : undefined} />
        <${TextField} label="Password" type="password" value=${password} onInput=${setPassword} autocomplete=${mode === 'login' ? 'current-password' : 'new-password'} hint=${mode === 'register' ? 'At least 6 characters' : undefined} />
        ${error && html`<div class="banner bad" role="alert">${error}</div>`}
        <${Btn} kind="primary" type="submit" busy=${busy} disabled=${!name.trim() || !password} tip=${!name.trim() || !password ? tipText(null, { warn: 'Enter a name and a password.' }) : undefined} tipPos="top">${mode === 'login' ? 'Sign in' : 'Create account'}<//>
      </form>
    <//>
    <div class="row between mt-3"><span class="muted small">Multiplayer airline management sim</span><${ThemeToggle} /></div>
  </div></main>`;
}

// ---------------------------------------------------------------------------------------------------
// lobby
// ---------------------------------------------------------------------------------------------------
const YEAR_PRESETS = [
  { value: 'full', label: '1981–2031 — the full campaign', startYear: 1981, endYear: 2031 },
  { value: 'early', label: '1981–2001 — deregulation to 9/11', startYear: 1981, endYear: 2001 },
  { value: 'late', label: '1995–2031 — open skies and low-cost carriers', startYear: 1995, endYear: 2031 },
  { value: 'custom', label: 'Custom years' },
];
function CreateGame({ store, onDone }) {
  const [f, setF] = useState({ name: `${store.user?.name || 'My'}'s airline world`, years: 'full', startYear: 1981, endYear: 2031, eventMode: 'echoes', turnMode: 'manual', tickMinutes: 120, window: null,
    earlyAdvance: false, anyoneEndsTurn: true, lateJoin: true, tradeGuard: false, discord: '' });
  const [error, setError] = useState(null);
  const up = (patch) => setF((x) => ({ ...x, ...patch }));
  const clock = f.turnMode === 'clock';
  const win = f.window || (clock ? 12 : 3);
  const submit = async () => {
    setError(null);
    const body = { name: f.name.trim() || 'Bravo Airways', startYear: f.startYear, endYear: f.endYear, eventMode: f.eventMode, turnMode: f.turnMode, tickMinutes: f.tickMinutes, window: f.window || undefined,
      earlyAdvance: f.earlyAdvance, anyoneEndsTurn: f.anyoneEndsTurn, lateJoin: f.lateJoin, tradeGuard: f.tradeGuard, discord: f.discord.trim() || undefined };
    if (body.endYear <= body.startYear) { setError('The end year must be after the start year.'); return; }
    try { await store.createGame(body); onDone?.(); } catch (e) { setError(e.message); }
  };
  return html`<div class="col loose">
    <div class="form-grid">
      <${TextField} label="Game name" value=${f.name} onInput=${(v) => up({ name: v })} maxlength="40" />
      <${Select} label="Years" value=${f.years} options=${YEAR_PRESETS} onChange=${(v) => { const p = YEAR_PRESETS.find((x) => x.value === v); up({ years: v, ...(p.startYear ? { startYear: p.startYear, endYear: p.endYear } : {}) }); }} />
      ${f.years === 'custom' && html`<${NumberField} label="Start year" value=${f.startYear} min=${1981} max=${2025} onChange=${(v) => up({ startYear: Math.round(v) })} />`}
      ${f.years === 'custom' && html`<${NumberField} label="End year" value=${f.endYear} min=${1985} max=${2031} onChange=${(v) => up({ endYear: Math.round(v) })} />`}
      <${Select} label="World events" value=${f.eventMode} options=${EVENT_MODES} onChange=${(v) => up({ eventMode: v })} />
    </div>
    <${Field} label="How months advance" group=${true} hint=${clock ? `A month passes every ${f.tickMinutes} minutes of real time, around the clock. Deadlines are sized so nobody has to be online at a particular minute.` : 'No clock: a month passes when someone presses End month. Best for testing and for playing in one sitting.'}>
      <div class="row">
        <${PillTabs} small=${true} tabs=${[{ id: 'manual', label: 'End turn (test mode)' }, { id: 'clock', label: 'Clock' }]} value=${f.turnMode} onChange=${(v) => up({ turnMode: v })} />
        ${clock && html`<${NumberField} value=${f.tickMinutes} min=${1} max=${1440} unit="min" width=${110} onChange=${(v) => up({ tickMinutes: Math.round(v) })} />`}
        ${clock && html`<span class="muted small">per game month</span>`}
      </div>
    <//>
    <div class="form-grid">
      <${NumberField} label="Decision window" value=${f.window ?? ''} min=${1} max=${24} unit="mo" placeholder=${String(clock ? 12 : 3)} onChange=${(v) => up({ window: v ? Math.round(v) : null })}
        hint=${`Nothing contested resolves faster than this. Default ${clock ? 12 : 3} months${clock ? ` (${realTimeFor(win, { settings: f, t: 0 })} of real time)` : ''}.`} />
      <${TextField} label="Discord webhook (optional)" value=${f.discord} onInput=${(v) => up({ discord: v })} placeholder="https://discord.com/api/webhooks/…" hint="Posts the standings each game year." />
    </div>
    <div class="row loose">
      <${Toggle} label="Anyone can end the month" checked=${f.anyoneEndsTurn} onChange=${(v) => up({ anyoneEndsTurn: v })} tip=${tipText('Anyone can end the month', 'End-turn mode: every airline may press End month, not only the host.', { note: 'The host can change this later (Game › Host tools).' })} />
      <${Toggle} label="Advance when everyone is ready" checked=${f.earlyAdvance} onChange=${(v) => up({ earlyAdvance: v })} tip=${tipText('Advance when everyone is ready', 'The month runs as soon as every active airline has marked itself Ready, instead of waiting for the clock.', 'Away airlines do not hold it up.', { note: 'The host can change this later.' })} />
      <${Toggle} label="Allow late joiners" checked=${f.lateJoin} onChange=${(v) => up({ lateJoin: v })} tip=${tipText('Late joiners', 'New airlines may be founded after the game has started. They start as startups, at half the weakest survivor’s stake index, and can score at most 5 points in their first decade.')} />
      <${Toggle} label="Host approves lopsided trades" checked=${f.tradeGuard} onChange=${(v) => up({ tradeGuard: v })} tip=${tipText('Trade guard', 'A trade worth less than half, or more than double, the appraised value of what it is exchanged for waits for the host’s approval.', 'Stops one airline from being stripped for another’s benefit.')} />
    </div>
    ${error && html`<div class="banner bad" role="alert">${error}</div>`}
    <div class="row"><${Btn} kind="primary" onClick=${submit}>Create game<//>${onDone && html`<${Btn} kind="ghost" onClick=${onDone}>Cancel<//>`}</div>
  </div>`;
}
function Lobby({ store }) {
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState('');
  const [joinErr, setJoinErr] = useState(null);
  useEffect(() => { store.loadGames(); document.title = 'Bravo Airways'; }, []);
  const games = store.games || [];
  const join = async () => { setJoinErr(null); try { await store.joinGame(code.trim()); } catch (e) { setJoinErr(e.message); } };
  // one click to a game of your own: the New game form's defaults in End-turn mode, closed to late joiners (store.createGame opens it)
  const practice = async () => {
    try { await store.createGame({ name: `${store.user?.name || 'My'}'s practice game`, startYear: 1981, endYear: 2031, eventMode: 'echoes', turnMode: 'manual', earlyAdvance: false, anyoneEndsTurn: true, lateJoin: false, tradeGuard: false }); }
    catch (e) { toast(e.message || 'The practice game could not be created.', 'err'); }
  };
  const practiceBtn = (small) => html`<${Btn} small=${small} tipPos=${small ? 'left' : 'top'} onClick=${practice}
    tip=${tipText('Practice game', 'Creates a game for you alone and opens it at once: the full 1981–2031 campaign in End-turn mode, so a month passes only when you press End month.', 'Nobody else is in it, and it is closed to new airlines once the first month has run.', { note: 'It counts toward the six games you may host. Nothing in it touches your other games.' })}>Practice game<//>`;
  return html`<div class="lobby col loose">
    <header class="row between">
      <div><h1>Bravo Airways</h1><div class="muted">Signed in as <b class="dim">${store.user?.name}</b></div></div>
      <div class="row">${store.user?.admin && html`<${Btn} tip="Site administration: every account and game on this server." onClick=${() => { location.hash = '#/admin'; }}>Admin<//>`}<${ThemeToggle} /><${Btn} kind="ghost" onClick=${store.logout}>Sign out<//></div>
    </header>
    <${Panel} title="My games" sub=${games.length ? plural('game', games.length) : undefined} actions=${!creating && html`${practiceBtn(true)}<${Btn} kind="primary" small=${true} tip="Set up a game yourself: years, world events, clock or End-turn mode, and who may join." tipPos="left" onClick=${() => setCreating(true)}>New game<//>`}>
      ${games.length === 0 && !creating && html`<${EmptyState} glyph="✈" title="No games yet" text="Create a game and invite friends with its code, join one below, or start a practice game of your own to learn the ropes."
        action=${html`<div class="row" style="justify-content:center"><${Btn} kind="primary" onClick=${() => setCreating(true)}>Create a game<//>${practiceBtn(false)}</div>`} />`}
      <div class="cards">
        ${games.map((g) => html`<button type="button" class="card game-card" key=${g.id} onClick=${() => store.openGame(g.id)}>
          <div class="row between nowrap"><h3 class="ellipsis">${g.name}</h3>${g.over ? html`<${Badge}>Finished<//>` : g.phase === 'lobby' ? html`<${Badge} kind="accent">Founding<//>` : html`<${Badge} kind="ok">Running<//>`}</div>
          <div class="row tight small dim"><span class="strong">${g.date}</span><span class="muted">·</span><span>${g.turnMode === 'clock' ? `Clock, ${g.tickMinutes} min / month` : 'End-turn mode'}</span>${g.isHost && html`<${Badge} kind="info">Host<//>`}</div>
          <div class="mt-1">${g.airlines.length === 0 ? html`<span class="muted small">No airlines founded yet</span>` : g.airlines.slice(0, 8).map((a) => html`<span class="air" key=${a.code}><span class="dot" style=${{ background: a.color }}></span>${a.name}</span>`)}${g.airlines.length > 8 && html`<span class="muted small">+${g.airlines.length - 8} more</span>`}</div>
          <div class="row between mt-2"><span class="muted xs">Join code <span class="code">${g.code}</span></span><span class="linkbtn">Open →</span></div>
        </button>`)}
      </div>
    <//>
    ${creating && html`<${Panel} title="New game" sub="You will be the host"><${CreateGame} store=${store} onDone=${() => setCreating(false)} /><//>`}
    <${Panel} title="Join a game" sub="Ask the host for the 6-character code">
      <form class="row top" onSubmit=${(e) => { e.preventDefault(); join(); }}>
        <div style="width:180px"><${TextField} value=${code} onInput=${(v) => setCode(v.toUpperCase())} placeholder="ABC123" mono=${true} maxlength="8" aria-label="Game code" /></div>
        <${Btn} type="submit" disabled=${code.trim().length < 4} tip=${code.trim().length < 4 ? tipText(null, { warn: 'Type the game’s 6-character code first.' }) : undefined} tipPos="top">Join<//>
        ${joinErr && html`<span class="neg" role="alert" style="align-self:center">${joinErr}</span>`}
      </form>
    <//>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// founding wizard
// ---------------------------------------------------------------------------------------------------
const LIVERY = ['#d96b3a', '#2a78d6', '#199e70', '#c98500', '#d55181', '#6250d6', '#e34948', '#0e8f9e', '#7a8a2a', '#8a5a44', '#4d5d7a', '#b0b0a8'];
/** the words the group uses for the three kinds of airline */
const ARCH_TAG = { trunk: 'Mainline', local: 'Hybrid', startup: 'Low-cost' };
const ARCH_NOUN = { trunk: 'trunk carrier', local: 'local-service carrier', startup: 'startup' };
const FIT_WORD = { strong: 'Strong here', fair: 'Workable here', hard: 'Hard here' }, FIT_SAY = { strong: 'strong', fair: 'workable', hard: 'hard' }, FIT_KIND = { strong: 'ok', fair: 'warn', hard: 'bad' }, FIT_RANK = { strong: 2, fair: 1, hard: 0 };
/**
 * How a headquarters city suits one kind of airline, from the server's airports[].fit ({ trunk, local, startup: 'strong' | 'fair' | 'hard', …Why }):
 * → { level, text } or null when the server sent nothing for it (foreign airports; an older server only knows the trunk: tf / tfWhy).
 */
function cityFit(k, A) {
  const f = A?.fit || (A?.tf ? { trunk: A.tf, trunkWhy: A.tfWhy } : null), level = f?.[k];
  if (!level) return null;
  const why = f[`${k}Why`], city = A.city;
  if (k === 'trunk') {
    const cause = why === 'leisure' ? 'mostly holiday traffic, and holiday fares rarely cover a full-service airline’s costs' : why === 'slots' ? 'a huge market, but slot-controlled: the slots you can get limit how much of it a new airline can fly' : 'a small market for a fifteen-aircraft airline with widebodies';
    return { level, text: level === 'strong' ? 'A large business market: it can fill a trunk’s fleet and pay its costs. Any kind of airline can work from here.' : level === 'fair' ? `${city} is ${cause}. A trunk can work here but will lean on connecting traffic; a local-service carrier is the safer start.`
      : `${city} is ${cause}. A trunk founded here usually loses money for years. A local-service carrier or a startup fits this city much better.` };
  }
  if (k === 'local') {
    const cause = why === 'slots' ? 'slot-controlled: the slots you can get limit how much a new airline can fly from here' : level === 'hard' ? 'too small a market to keep about eight jets busy' : 'a modest market for about eight jets';
    return { level, text: level === 'strong' ? 'Enough local traffic to keep about eight jets busy, with room to grow in either direction.' : level === 'fair' ? `${city} is ${cause}. A local-service carrier can work here, but expect to add a second city or lean on connections early.`
      : `${city} is ${cause}. Expect thin loads until you also fly from somewhere bigger.` };
  }
  const cause = why === 'slots' ? 'slot-controlled: beyond the founding allowance, every extra flight needs a slot bought on the docket' : level === 'hard' ? 'a very small market, even for two to four jets' : 'a small market that a few routes will fill';
  return { level, text: level === 'strong' ? 'Plenty of travellers for two to four jets with low fares, and room to add more.' : level === 'fair' ? `${city} is ${cause}. A startup can begin here, but will soon need to grow elsewhere.`
    : `${city} is ${cause}. A startup here will struggle to fill even its first aircraft.` };
}

/**
 * "The skies today": what a founder joining a game with airlines in it should know — who flies, from which hubs, with how many aircraft and in
 * what style, and the airports where the players' flights are thickest (airlines[].map = [a, b, weekly round trips]; zero until a month has run).
 */
function SkiesToday({ st }) {
  const live = (st.airlines || []).filter((a) => !a.dead).sort((a, b) => (b.fleet || 0) - (a.fleet || 0));
  const busy = useMemo(() => {
    const m = new Map();
    for (const a of live) for (const [x, y, f] of a.map || []) for (const id of [x, y]) {
      const e = m.get(id) || { id, deps: 0, routes: 0, who: new Map() };
      e.deps += f || 0; e.routes++; e.who.set(a.id, (e.who.get(a.id) || 0) + (f || 0)); m.set(id, e);
    }
    return [...m.values()].sort((x, y) => y.deps - x.deps || y.routes - x.routes).slice(0, 8);
  }, [st.airlines]);
  if (!live.length) return null;
  const flown = busy.some((e) => e.deps > 0);
  return html`<${Panel} title="The skies today" sub=${`${plural('airline', live.length)} already in this game`}
    tip=${tipText('The skies today', 'Who is flying, from which hubs, how big they are and what kind of airline each has become.', 'A rival’s hub is a market you would share with it; a city nobody serves is yours to take.', { note: 'From the public record. The full picture is on the Industry screen.' })}>
    <div class="skies-grid">
      <div class="table-wrap"><table class="dt">
        <thead><tr><th>Airline</th><th data-tip="Where it sits between low-cost and full-service, worked out from what it does.">Style</th><th data-tip="Hubs, and focus cities in brackets.">Hubs</th><th class="r" data-tip="Aircraft in its fleet.">Fleet</th><th class="r" data-tip="Airport pairs it flies.">Routes</th></tr></thead>
        <tbody>${live.map((a) => html`<tr key=${a.id}>
          <td><span class="row tight nowrap" data-tip=${airlineTip(a)}><${TailFin} airline=${a} size=${16} /><span class="ellipsis" style="max-width:150px">${a.name}</span><span class="code muted">${airlineCode(a)}</span></span></td>
          <td>${a.style ? html`<span class="badge" data-tip=${`${a.style.score} of 100 from low-cost to full-service`}>${a.style.label}</span>` : '—'}</td>
          <td class="code small">${(a.hubs || []).length ? a.hubs.map((h, i) => html`<span key=${h.id} data-tip=${`${airport(h.id)?.city || h.id} (${h.type === 'hub' ? 'hub' : 'focus city'})`}>${i ? ' ' : ''}${h.type === 'hub' ? apCode(h.id) : `(${apCode(h.id)})`}</span>`) : html`<span class="muted" data-tip=${`Headquarters: ${airport(a.home)?.city || a.home}. No hub chosen yet.`}>${apCode(a.home)}</span>`}</td>
          <td class="r">${num(a.fleet)}</td><td class="r">${num(a.routes)}</td></tr>`)}</tbody>
      </table></div>
      <div>
        <div class="chart-head"><span class="chart-title" tabindex="0" data-tip=${tipText('Busiest airports', flown ? 'Weekly departures by the players’ airlines, all of them together, at the airports they serve most.' : 'No month has run yet, so airports are ranked by the number of routes the players have drawn there.', 'The airlines nobody plays fly everywhere as well: they are not counted here.')}>Where the players fly most</span></div>
        ${busy.length === 0 ? html`<p class="muted small">Nobody has opened a route yet: every city is still open.</p>` : html`<ul class="skies-busy">${busy.map((e) => html`<li key=${e.id}>
          <span class="code" data-tip=${[airport(e.id)?.name, apCodeAlt(e.id)].filter(Boolean).join(' · ') || undefined}>${apCode(e.id)}</span><span class="ellipsis dim">${airport(e.id)?.city || ''}</span>
          <span class="who">${[...e.who.keys()].slice(0, 5).map((id) => { const a = live.find((x) => x.id === id); return a ? html`<${TailFin} key=${id} airline=${a} size=${14} title=${`${a.name}${e.who.get(id) ? `: ${num(e.who.get(id))} departures a week` : ''}`} />` : null; })}</span>
          <span class="num muted nowrap">${flown ? `${num(e.deps)} / wk` : plural('route', e.routes)}</span></li>`)}</ul>`}
      </div>
    </div>
  <//>`;
}
const suggestCode = (name) => { const w = name.trim().toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(/\s+/).filter(Boolean); return w.length >= 2 ? w[0][0] + w[1][0] : (w[0] || '').slice(0, 2); };
/** what the server will generate when the ICAO field is left blank (mirrors airlineIdent in server/sim/state.js; shown as the placeholder) */
function suggestIcao(name, code, taken) {
  const letters = name.toUpperCase().replace(/[^A-Z ]/g, ''), words = letters.split(/\s+/).filter(Boolean);
  const cands = [words.map((w) => w[0]).join('').slice(0, 3), (words[0] || '').slice(0, 3), (words[0] || '').slice(0, 2) + (words[1]?.[0] || 'A'), code + 'A', code + 'X'];
  let icao = cands.find((c) => /^[A-Z]{3}$/.test(c) && !taken.has(c)) || '';
  for (let i = 0; !icao && i < 26; i++) { const c = (letters.replace(/ /g, '').slice(0, 2) || 'BA') + String.fromCharCode(65 + i); if (/^[A-Z]{3}$/.test(c) && !taken.has(c)) icao = c; }
  return icao;
}
/** the radio callsign the server derives from the name when the field is left blank */
const suggestCallsign = (name) => name.toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\b(AIRLINES?|AIRWAYS|AIR|EXPRESS|AVIATION)\b/g, '').trim().split(/\s+/).slice(0, 2).join(' ') || name.toUpperCase().slice(0, 18);
function Founding({ store }) {
  const st = store.game, g = st.game, S = store.staticData;
  const late = !!st.founding?.late;
  const [ctry, setCtry] = useState('US');
  const [home, setHome] = useState(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const [icao, setIcao] = useState('');         // optional: blank = the server generates it from the name
  const [callsign, setCallsign] = useState(''); // optional, likewise
  const [color, setColor] = useState(LIVERY[(st.airlines?.length || 0) % LIVERY.length]);
  const [arch, setArch] = useState(late ? 'startup' : 'trunk');
  const [preset, setPreset] = useState(null);
  const [invite, setInvite] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const archetypes = S.archetypes || {};
  const presets = st.founding?.presets?.[arch] || [];
  const chosen = presets.find((p) => p.id === preset) || presets[0];
  const hqFilter = useMemo(() => (a) => a.ctry === ctry && !a.eas, [ctry]);
  // the same scaling the server applies, so the cards show what you will really get
  const live = (st.airlines || []).filter((a) => !a.dead);
  const bigN = live.length + 1 > 10 ? 10 / (live.length + 1) : 1;
  setLocale(ctry, st.game?.t); // the founder reads the chosen flag's currency and dates while choosing
  const flagScale = (ctry === 'CA' ? (S.params?.flagScaleCA ?? 0.75) : 1) * bigN;
  const fleetScale = flagScale * (ctry === 'CA' && arch === 'trunk' ? (airport(home)?.ts ?? 1) : 1); // a Canadian trunk's fleet follows its home market (server: caTrunkScale)
  const infl = (st.world?.cpi || 1) / (S.history?.cpi?.[1981] || st.world?.cpi || 1);
  const cashOf = (k) => { const A = archetypes[k]; let c = A.cash * infl * (k === 'startup' ? bigN : flagScale); if (late && live.length) c = Math.max(c, 0.5 * Math.min(...live.map((a) => a.equity || 0))); return c; };
  const countOf = (n0) => (arch === 'startup' ? n0 : Math.max(2, Math.round(n0 * fleetScale)));
  useEffect(() => { setProtectedNames([name, ...(st.airlines || []).map((a) => a.name), st.game?.name].filter(Boolean)); }, [name]); // the name being typed is never respelled
  useEffect(() => { setSpelling(spellingFor(ctry), moneyFx()); }, [ctry]); // and the chosen flag's spelling while founding
  const taken = live.some((a) => a.code === code.toUpperCase());
  const icaoTaken = new Set(live.map((a) => a.icao).filter(Boolean));
  const icaoErr = !icao ? null : !/^[A-Z]{3}$/.test(icao) ? 'Three letters A–Z, or leave it blank' : icaoTaken.has(icao) ? 'Another airline uses this ICAO code' : null;
  const callsignErr = callsign.trim().length === 1 ? 'At least 2 characters, or leave it blank' : callsign.length > 18 ? 'At most 18 characters' : null;
  const ready = home && name.trim().length >= 2 && /^[A-Z0-9]{2}$/.test(code) && !taken && !icaoErr && !callsignErr && chosen;
  const submit = async () => {
    setBusy(true); setError(null);
    try { await store.found({ name: name.trim(), code, icao: icao || undefined, callsign: callsign.trim() || undefined, ctry, home, archetype: arch, preset: chosen.id, color }); toast(`${name.trim()} is founded. Now build its network.`, 'ok'); go('home'); }
    catch (e) { setError(e.message); }
    setBusy(false);
  };
  const joinAirline = async () => {
    setBusy(true); setError(null);
    try { await store.found({ invite: invite.trim().toUpperCase() }); toast('You joined the airline as a manager.', 'ok'); go('home'); }
    catch (e) { setError(e.message); }
    setBusy(false);
  };
  const step = (n, title, sub) => html`<div class="row nowrap mb-2"><span class="step-n">${n}</span><h3>${title}</h3>${sub && html`<span class="muted small">${sub}</span>`}</div>`;
  return html`<div class="wizard col loose">
    <div>
      <h1>Found your airline</h1>
      <p class="dim mt-1">${g.name} · ${g.date}${late ? ' · the game is under way, so new airlines start as startups' : ''}</p>
    </div>
    <div class="banner info"><span class="ico">i</span><div>Founding gives you <b>a company and its aircraft</b> — nothing else. Hubs, routes and timetables are yours to build. If you would like a head start, Home offers a one-click quick start once you are founded: it makes your headquarters a hub and shows the routes an auto-draft would fly before anything is scheduled.</div></div>
    <${SkiesToday} st=${st} />

    <${Panel}>
      ${step(1, 'Flag and headquarters')}
      <div class="form-grid">
        <${Field} label="Flag" group=${true}><${PillTabs} small=${true} tabs=${[{ id: 'US', label: 'United States' }, { id: 'CA', label: 'Canada' }]} value=${ctry} onChange=${(c) => { setCtry(c); setHome(null); }} /><//>
        <${AirportPicker} label="Headquarters city" value=${home} onChange=${setHome} filter=${hqFilter} facts=${true}
          hint=${home ? [airport(home)?.name, airportFacts(airport(home))].filter(Boolean).join(' · ') : 'Any airport in your country except Essential Air Service communities. The list shows each market’s size and whether slots or gates are scarce there.'} />
      </div>
      ${home && (() => { const A = airport(home), r = cityFit(arch, A) || cityFit('trunk', A); if (!r) return null;
        const kind = cityFit(arch, A) ? arch : 'trunk';
        const better = r.level === 'strong' || kind === 'trunk' ? [] : Object.keys(archetypes).filter((k) => k !== kind && !(late && k !== 'startup') && FIT_RANK[cityFit(k, A)?.level] > FIT_RANK[r.level]);
        return html`<div class=${cx('banner mt-2', r.level === 'hard' ? 'bad' : r.level === 'fair' ? 'warn' : 'info')} role="status"><span class="ico">${r.level === 'strong' ? 'i' : '!'}</span><div><b>${A.city} as a home for a ${ARCH_NOUN[kind]}: ${FIT_SAY[r.level]}.</b> ${r.text}${better.length ? ` Better suited to ${A.city}: a ${better.map((k) => ARCH_NOUN[k]).join(' or a ')}.` : ''}</div></div>`; })()}
      ${ctry === 'CA' && html`<div class="banner warn mt-2"><span class="ico">!</span><div>Canada's home market is about a tenth the size of the US and transborder routes need bilateral rights until 1995: a tougher start with less competition. Canadian carriers also start at about three-quarters the size of US ones, and a trunk outside the largest cities with a smaller fleet still.</div></div>`}
      <p class="muted small mt-2"><${Term} id="hub">Hubs<//> and <${Term} id="focus">focus cities<//> must be in your home country. At a slot-controlled or gate-constrained headquarters the <${Term} id="founding">founding allowance<//> covers what your first timetable needs.</p>
    <//>

    <${Panel}>
      ${step(2, 'Name and livery')}
      <div class="form-grid">
        <${TextField} label="Airline name" value=${name} maxlength="28" onInput=${(v) => { setName(v); if (!codeTouched) setCode(suggestCode(v)); }} placeholder="Gateway Air" />
        <${TextField} label="Code" value=${code} maxlength="2" mono=${true} onInput=${(v) => { setCodeTouched(true); setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 2)); }} placeholder="GW"
          error=${taken ? 'Another airline uses this code' : undefined} hint="IATA-style: 2 letters or digits; it goes on your tail numbers" />
        <${TextField} label="ICAO code (3 letters)" value=${icao} maxlength="3" mono=${true} onInput=${(v) => setIcao(v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3))}
          placeholder=${name.trim().length >= 2 ? `${suggestIcao(name, code, icaoTaken) || 'auto'} (from the name)` : 'generated from the name'}
          error=${icaoErr || undefined} hint="Optional. The three-letter ICAO designator; left blank, it is generated from the name" />
        <${TextField} label="Radio callsign" value=${callsign} maxlength="18" mono=${true} onInput=${(v) => setCallsign(v.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 18))}
          placeholder=${name.trim().length >= 2 ? `${suggestCallsign(name.trim())} (from the name)` : 'generated from the name'}
          error=${callsignErr || undefined} hint="Optional, up to 18 characters: what controllers call you. Left blank, it is taken from the name" />
        <${Field} label="Colour" group=${true} tip=${tipText('Livery colour', 'Your colour on the map, in every chart and on your tail-fin badge. The fin’s stripe pattern is drawn from your code.', { note: 'The owner can change the colour later (Game › Airline identity). The 2-character code is fixed at founding.' })}>
          <div class="swatches">${LIVERY.map((c) => html`<button type="button" key=${c} class="swatch" style=${{ background: c }} aria-label=${`Colour ${c}`} aria-pressed=${String(c === color)} onClick=${() => setColor(c)}></button>`)}
            <input type="color" value=${color} aria-label="Custom colour" data-tip="Any other colour" onInput=${(e) => setColor(e.target.value)} style="width:28px;height:24px;padding:0;border:0;background:none" /></div>
        <//>
        <${Field} label="Your tail" group=${true}>
          <div class="livery-preview" aria-label="Livery preview">
            <${TailFin} color=${color} code=${code || '··'} size=${56} />
            <div style="min-width:0"><div class="nm ellipsis">${name.trim() || 'Your airline'}</div>
              <div class="row tight nowrap"><span class="code muted">${code || '··'}</span><${TailFin} color=${color} code=${code} size=${16} /><span class="muted xs">as it appears in tables</span></div></div>
          </div>
        <//>
      </div>
    <//>

    <${Panel}>
      ${step(3, 'What kind of airline', late ? 'Late joiners found startups' : undefined)}
      <div class="cards">
        ${Object.entries(archetypes).map(([k, A]) => { const dis = late && k !== 'startup'; return html`<button type="button" key=${k} class=${cx('card', arch === k && 'selected')} disabled=${dis} style=${dis ? { opacity: 0.45, cursor: 'not-allowed' } : null} aria-pressed=${String(arch === k)} onClick=${() => { setArch(k); setPreset(null); }}>
          <div class="row between nowrap"><h3>${A.label}</h3>${ARCH_TAG[k] && html`<${Badge} kind="accent">${ARCH_TAG[k]}<//>`}</div>
          ${(() => { const H = home && airport(home), r = H && cityFit(k, H); return r ? html`<span class="fit-line"><${Badge} kind=${FIT_KIND[r.level]} tip=${tipText(`${A.label} from ${H.city}: ${FIT_SAY[r.level]}`, r.text, dis ? { warn: 'Late joiners found startups.' } : null)}>${FIT_WORD[r.level]}<//><span class="muted xs ellipsis">${H.city}</span></span>` : null; })()}
          <p class="dim small">${A.blurb}</p>
          <dl class="dl mt-2">
            <dt data-tip=${tipText('Starting cash', 'Cash in the bank on day one, in dollars of the start year. Trunks and local-service carriers also start with debt on their aircraft; a startup leases its fleet and owes nothing.')}>Starting cash</dt><dd>≈ ${money(cashOf(k))}</dd>
            <dt data-tip=${gloss('revolver')}>Credit line</dt><dd>${money(A.revolver * infl * (k === 'startup' ? 1 : flagScale))}</dd>
            <dt data-tip=${k === 'startup' ? gloss('lease') : tipText('Owned aircraft', `You own the starting fleet and carry a loan on it at a fixed ${pct(A.debtRate, 1)}. Owned aircraft can be sold, refinanced or sold and leased back for cash.`)}>Aircraft</dt><dd>${k === 'startup' ? 'Leased' : `Owned, with debt at ${pct(A.debtRate, 1)}`}</dd>
            <dt data-tip=${gloss('wage', A.union ? 'Unionised: contracts are negotiated with the unions, and pilots hold a scope clause over regional flying.' : 'Non-union: lower pay, no scope clause; pay far below the norm still costs morale.')}>Workforce</dt><dd>${A.union ? 'Unionised' : 'Non-union'} · wage index ${A.wage.toFixed(2)}</dd>
            <dt data-tip=${gloss('rep')}>Reputation</dt><dd>${A.rep} / 100</dd>
          </dl>
        </button>`; })}
      </div>
      ${!home && html`<p class="muted small mt-2">Pick a headquarters city in step 1 and each card says how that city suits it.</p>`}
    <//>

    <${Panel}>
      ${step(4, 'Starting fleet', archetypes[arch]?.label)}
      <div class="cards">
        ${presets.map((p) => html`<button type="button" key=${p.id} class=${cx('card', chosen?.id === p.id && 'selected')} aria-pressed=${String(chosen?.id === p.id)} onClick=${() => setPreset(p.id)}>
          <h3>${p.label}</h3>
          <p class="dim small">${p.blurb}</p>
          <div class="col tight mt-2">${(p.fleet || []).map(([m, n0, lo, hi]) => { const ac = aircraft(m); return html`<div class="fleet-line" key=${m} data-tip=${ac ? planeTip(ac, ['In this fleet', `${countOf(n0)} aircraft, ${lo}–${hi} years old`]) : undefined}><span class="n">${countOf(n0)}×</span><${PlaneIcon} type=${ac} width=${44} /><span class="grow"><span class="strong">${ac?.name || m}</span><span class="d">${ac ? `${ac.seats} seats · ` : ''}${lo}–${hi} years old</span></span></div>`; })}</div>
          <div class="muted xs mt-2">${plural('aircraft', (p.fleet || []).reduce((s, x) => s + countOf(x[1]), 0), 'aircraft')} in ${plural('family', new Set((p.fleet || []).map((x) => aircraft(x[0])?.family || x[0])).size, 'families')}</div>
        </button>`)}
        ${presets.length === 0 && html`<${EmptyState} title="No fleet presets" text="The server offered no starting fleets for this year." />`}
      </div>
      <p class="muted small mt-2">An aircraft with no timetable is a <${Term} id="spare">spare<//> that covers <${Term} id="heavyCheck">heavy checks<//>; keep one or two per type. Each aircraft <${Term} id="family">family<//> beyond the first adds a monthly cost.</p>
    <//>

    ${error && html`<div class="banner bad" role="alert">${error}</div>`}
    <div class="row">
      <${Btn} kind="primary" busy=${busy} disabled=${!ready} tip=${ready ? tipText(`Found ${name.trim()}`, 'Creates the company with the fleet you chose. Flag, headquarters, type of airline and the 2-character code cannot be changed afterwards; name-plate details (ICAO code, callsign, colour) can.') : tipText(null, { warn: !home ? 'Pick a headquarters city.' : name.trim().length < 2 ? 'Give the airline a name.' : !/^[A-Z0-9]{2}$/.test(code) ? 'Give it a 2-character code.' : taken ? 'That code is taken.' : icaoErr ? 'Fix the ICAO code or leave it blank.' : callsignErr ? 'Fix the callsign or leave it blank.' : 'Choose a starting fleet.' })} tipPos="top" onClick=${submit}>Found ${name.trim() || 'airline'}<//>
      ${!ready && html`<span class="muted small">${!home ? 'Pick a headquarters city.' : name.trim().length < 2 ? 'Give the airline a name.' : !/^[A-Z0-9]{2}$/.test(code) ? 'Give it a 2-character code.' : taken ? 'That code is taken.' : icaoErr ? 'Fix the ICAO code or leave it blank.' : callsignErr ? 'Fix the callsign or leave it blank.' : ''}</span>`}
    </div>

    <${Panel} title="Or join an existing airline" sub="Co-manage with a friend: ask the owner for the airline's invite code (Game screen)">
      <form class="row" onSubmit=${(e) => { e.preventDefault(); joinAirline(); }}>
        <div style="width:180px"><${TextField} value=${invite} onInput=${(v) => setInvite(v.toUpperCase())} placeholder="Invite code" mono=${true} maxlength="8" aria-label="Airline invite code" /></div>
        <${Btn} type="submit" busy=${busy} disabled=${invite.trim().length < 4} tip=${invite.trim().length < 4 ? tipText(null, { warn: 'Type the airline’s invite code first (its owner finds it on the Game screen).' }) : 'Managers can do everything except issue shares and manage members.'} tipPos="top">Join as manager<//>
      </form>
    <//>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// game shell
// ---------------------------------------------------------------------------------------------------
function EndMonth({ store }) {
  const g = store.game.game, me = store.me;
  const manual = g.settings.turnMode !== 'clock';
  const allowed = !g.over && (g.isHost || (manual && g.settings.anyoneEndsTurn && !!me));
  const why = g.over ? 'The campaign is over.' : !allowed ? 'Only the host can end the month in this game.' : undefined;
  const busy = !!store.ending; // one request at a time: lib.hostOp ignores a second endTurn while this is set
  const anyone = allowed && !g.isHost && g.settings.anyoneEndsTurn ? ' · anyone may end the month in this game' : '';
  // a single month needs no dialog; several months at once do (deputies act for everyone and only a host rewind undoes it)
  const end = async (n) => { if (busy || (n > 1 && !(await confirmAdvance(n)))) return null; return store.hostOp('endTurn', { n }); };
  if (manual) {
    return html`<span class="split-btn">
      <${Btn} kind="primary" small=${true} busy=${busy} disabled=${!allowed || busy} tip=${why ? tipText(null, { warn: why }) : busy ? 'Running the month…' : gloss('endMonth', anyone ? 'Anyone may end the month in this game.' : null)} onClick=${() => end(1)}>${busy ? 'Running…' : 'End month'}<//>
      <${MenuBtn} kind="primary" small=${true} icon=${true} disabled=${!allowed || busy} tip=${why ? tipText(null, { warn: why }) : tipText('Advance several months', 'Runs 3 or 12 months in a row. Deputies act for every airline in between; you are asked to confirm first.', { note: 'Cannot be undone except by a host rewind to a January snapshot.' })} label="▾" align="left"
        items=${[{ label: 'Advance 3 months…', tip: 'A quarter: one docket closing in end-turn mode.', onClick: () => end(3) }, { label: 'Advance 12 months…', tip: 'A full year, to the same month next year.', onClick: () => end(12) }]} />
    </span>`;
  }
  const waiting = g.phase === 'lobby' && !g.nextTickAt;
  const founding = g.phase === 'lobby'; // "ready" is only counted once the first month has run
  return html`<span class="row tight nowrap">
    ${g.over ? html`<${Badge}>Campaign over<//>` : g.paused ? html`<${Badge} kind="warn" tip="The host has paused the clock: no month runs until it is resumed. Orders can still be given.">Clock paused<//>` : waiting ? html`<${Badge} kind="accent" tip="The host starts the clock from the Game screen.">Waiting for the host to start<//>`
      : html`<span class="muted">Next month in</span> <${Countdown} to=${g.nextTickAt} />`}
    ${!g.over && me && g.settings.earlyAdvance && !founding && html`<${Toggle} label="Ready" checked=${!!me.ready} tip=${gloss('ready')} onChange=${(on) => store.act({ type: 'ready', on }, { quiet: true })} />`}
    ${!g.over && me && g.settings.earlyAdvance && founding && !waiting && html`<span class="muted small" data-tip="The first month always waits for the countdown. From the second month on, marking yourself Ready lets the month run as soon as everyone is.">Ready opens after the first month</span>`}
  </span>`;
}

function TopBar({ store, route, tabs }) {
  const st = store.game, g = st.game, me = store.me;
  const sum = airlineSummary(me);
  const hubs = me ? Object.entries(me.stations || {}).filter(([, s]) => s.type === 'hub' || s.type === 'focus').sort((a, b) => (a[1].type === b[1].type ? (b[1].deps || 0) - (a[1].deps || 0) : a[1].type === 'hub' ? -1 : 1)) : [];
  const live = (st.airlines || []).filter((a) => !a.dead).sort((a, b) => b.idx - a.idx);
  const rank = me ? live.findIndex((a) => a.id === me.id) + 1 : 0;
  const fresh = me ? (me.inbox || []).filter((x) => x.t >= g.t - 1).length : 0;
  // problems next month will hit (slots, rights, gates, timetables that cannot fly, checks with no spare); older servers only send the plain notes
  const alerts = me ? me.alerts || (me.notes || []).map((text) => ({ text, go: null })) : [];
  const needs = me ? alerts.length + (me.decisions || []).length + (st.trades || []).filter((x) => x.to === me.id && x.status === 'open').length + (me.insolvent ? 1 : 0) + (me.strike ? 1 : 0) : 0;
  const [kpiOpen, setKpiOpen] = useState(() => local.get('kpis', true));
  const last = sum?.last;
  const era = eraOf(st);
  return html`<header class="topbar">
    <div class="brand-row">
      <div class="brand" data-tip=${me ? airlineTip((st.airlines || []).find((a) => a.id === me.id) || me, { note: me.icao || me.callsign ? 'IATA code · ICAO code · radio callsign. Edit them on the Game screen.' : 'Edit the identity on the Game screen.' }) : undefined}>${me ? html`<${TailFin} airline=${me} size=${28} /><span class="ellipsis">${me.name}</span><span class="tag">${airlineCode(me)}</span>` : html`<span class="ellipsis">${g.name}</span>`}</div>
      ${me && html`<div class="hubs"><span>Hubs</span>
        ${hubs.map(([id, s]) => html`<a key=${id} class=${cx('chip', s.type)} href=${href('schedule', id)} data-tip=${tipText(`${airport(id)?.city || id}${apCodeAlt(id) ? ` · ${apCodeAlt(id)}` : ''}`, s.type === 'hub' ? 'Hub: connections are sold through it and it has bank times.' : 'Focus city: a small connecting point.', ['Departures a day', num(s.deps)], (s.bankT || []).length > 0 && ['Banks a day', num(s.bankT.length)], s.need != null && ['Gates needed', `${num(s.need)}${s.constrained ? ` · ${num(s.gates)} held` : ''}`], s.lounge > 0 && ['Lounge seats', num(s.lounge)], { note: 'Click: its timeline, banks and gates on the Schedule screen.' })}>${s.type === 'hub' ? '★' : '◆'} ${apCode(id)}</a>`)}
        <a class="muted strong" href=${href('network')} data-tip=${gloss('hub', { note: 'Click: pick an airport on the Network map and make it a hub or focus city. It can be turned back into a station.' })}>${hubs.length ? '+ Add hub' : '+ Choose your first hub'}</a>
      </div>`}
      <span class="spacer"></span>
      <div class="row tight nowrap">
        <span class="dot" style=${{ background: store.live ? 'var(--good)' : 'var(--muted)' }} data-tip=${store.live ? 'Live: new months, chat and other airlines’ moves arrive as they happen.' : 'Offline: trying to reconnect. The page refreshes itself every 45 seconds meanwhile.'} data-tip-pos="left"></span>
        <span class="muted small hide-sm">${me ? g.name : ''}</span>
        <${MenuBtn} kind="ghost" small=${true} label=${store.user?.name || 'Account'} align="right" items=${[{ label: 'Back to my games', onClick: store.leaveGame }, { label: 'Sign out', onClick: store.logout }]} />
      </div>
    </div>
    <div class="tabs-row"><${PillTabs} tabs=${tabs} value=${route.screen} onChange=${(id) => go(id)} label="Screens" /></div>
    <div class="strip">
      <span class="date">${g.date}</span>${era && html`<span class="era" tabindex="0" data-tip=${era.tip}>${era.name}</span>`}
      ${me && html`<a class=${cx('cash-pill', me.cash < 0 && 'neg')} href=${href('finance')} data-tip=${tipText('Cash on hand', me.cash < 0 ? 'Overdrawn: the credit line is covering the gap.' : 'Working cash earns the base rate less 4.5 points.', ['Cash', money(me.cash)], me.revolver && ['Undrawn credit line', money(Math.max(0, me.revolver.limit - me.revolver.drawn))], last && ['Net profit last month', money(last.net, { sign: true })], last && last.net < 0 && me.cash > 0 && ['Runway at that rate', `${num(me.cash / -last.net, 1)} months`], me.debt != null && ['Debt', money(me.debt)], { note: 'Click: Finance.' })}>${money(me.cash)}</a>`}
      <${EndMonth} store=${store} />
      ${store.loading && html`<${Spinner} />`}
      ${me && html`<span class="sep"></span>
        <a class="row tight nowrap dim" href=${href('industry')} data-tip=${gloss('stake', { note: 'Click: standings and the index chart.' })}><span class="muted">Index</span><b class="mono">${num(me.score?.idx)}</b>${rank > 0 && html`<span class="muted">#${rank} of ${live.length}</span>`}</a>
        <a class="row tight nowrap dim" href=${href('home', 'inbox')} data-tip=${tipText('Inbox', 'Messages from your deputies, the docket, unions and lenders that arrived this month or last.', ['New', num(fresh)], ['In all', num((me.inbox || []).length)], { note: 'Click: the inbox on Home.' })}><span class="muted">Inbox</span><${Badge} count=${true} kind=${fresh ? 'info' : undefined}>${fresh}<//></a>
        <a class="row tight nowrap dim" href=${href('home')} data-tip=${tipText('Needs you', 'What will go wrong or be decided for you if you do nothing.', ['Operating problems next month', num(alerts.length)], ['Decisions with a deadline', num((me.decisions || []).length)], ['Trade offers to answer', num((st.trades || []).filter((x) => x.to === me.id && x.status === 'open').length)], me.insolvent ? ['Insolvent', 'yes'] : null, me.strike ? ['Strike', 'yes'] : null, { note: 'Click: the list on Home, each with a button to the place that fixes it.' })}><span class="muted">Needs you</span><${Badge} count=${true} kind=${needs ? 'solid' : undefined}>${needs}<//></a>`}
      <span class="spacer"></span>
      ${me && html`<${Btn} kind="ghost" small=${true} aria-expanded=${String(kpiOpen)} tip="Show or hide the row of network totals under this bar. Remembered in this browser." tipPos="left" onClick=${() => { local.set('kpis', !kpiOpen); setKpiOpen(!kpiOpen); }}>${kpiOpen ? 'Hide totals' : 'Show totals'}<//>`}
      <${CodeToggle} />
      <${ThemeToggle} />
    </div>
    ${me && sum && html`<div class=${cx('kpis', !kpiOpen && 'collapsed')}>
      <span class="kpi" tabindex="0" data-tip=${gloss('spare', ['Flying a timetable', num(sum.scheduled)], ['Idle (spares)', num(sum.idle)], sum.down > 0 && ['Out of service this month', num(sum.down)])}><b>${sum.scheduled}+${sum.idle}</b><span>aircraft</span></span>
      <span class="kpi" tabindex="0" data-tip=${tipText('Departures a week', 'Scheduled take-offs across the network, both directions of every route.', ['A day', num(sum.depsWeek / 7)], ['Routes', num((me.routes || []).length)])}><b>${num(sum.depsWeek)}</b><span>departures / week</span></span>
      <span class="kpi" tabindex="0" data-tip=${tipText('Destinations', 'Airports on at least one of your routes. Each is a station with a monthly overhead; hubs and focus cities cost more.', ['Hubs and focus cities', num(hubs.length)])}><b>${num(sum.destinations)}</b><span>destinations</span></span>
      <span class="kpi" tabindex="0" data-tip=${gloss('connection', ['Connections a week', num(sum.connWeek)])}><b>${num(sum.connWeek)}</b><span>connections / week</span></span>
      <span class="kpi" tabindex="0" data-tip=${gloss('util')}><b>${num(sum.util, 1)}</b><span>h avg utilisation</span></span>
      <span class="kpi" tabindex="0" data-tip=${gloss('lf')}><b>${last ? pct(last.lf) : '—'}</b><span>load factor</span></span>
      <span class=${cx('kpi', last && last.net < 0 && 'bad')} tabindex="0" data-tip=${tipText('Net profit last month', 'Revenue less every cost, interest and tax.', last && ['Revenue', money(last.rev)], last && ['Net profit', money(last.net, { sign: true })], last && last.rev > 0 && ['Margin', pct(last.net / last.rev, 1)], { note: 'The breakdown is on Home and Finance.' })}><b>${last ? money(last.net) : '—'}</b><span>profit / month</span></span>
      ${sum.noSpare.length > 0 && html`<a class="kpi alert" href=${href('fleet')} data-tip=${gloss('spare', `No idle spare for: ${sum.noSpare.map((m) => aircraft(m)?.name || m).join(', ')}.`, { note: 'Click: Fleet, where “Free up a spare” takes the least-used aircraft of a type off its timetable.' })}><b>${sum.noSpare.length}</b><span>${sum.noSpare.length === 1 ? 'type' : 'types'} without a spare</span></a>`}
      ${alerts.length > 0 && html`<a class="kpi alert" href=${href('home')} data-tip=${tipText('Operating problems next month', ...alerts.slice(0, 4).map((x) => x.text), alerts.length > 4 ? `…and ${alerts.length - 4} more.` : null, { note: 'Click: the list on Home, each with its way out.' })}><b>${alerts.length}</b><span>${alerts.length === 1 ? 'operating problem' : 'operating problems'}</span></a>`}
      ${sum.down > 0 && html`<span class="kpi" tabindex="0" data-tip=${tipText('In the hangar', 'Aircraft out of service this month: in heavy check or grounded for inspection. A spare of the same type flies their timetable; with none, those flights are cancelled.', ['Aircraft', num(sum.down)])}><b>${sum.down}</b><span>in the hangar</span></span>`}
    </div>`}
  </header>`;
}

function GameShell({ store, route }) {
  const st = store.game;
  useEffect(() => { if (st?.game) document.title = `${st.me?.name || st.game.name} · ${st.game.date} · Bravo Airways`; }, [st?.game?.date, st?.me?.name]);
  // Every screen opens at its top: the page otherwise keeps the scroll offset of the screen before it (after founding, the bottom
  // of the wizard). A layout effect, so a screen's own scrolling (Home's inbox deep link) still wins afterwards.
  const shown = !st ? null : st.me ? (route.screen === 'found' ? 'home' : route.screen) : NO_AIRLINE_OK.has(route.screen) ? route.screen : 'found';
  useLayoutEffect(() => { if (shown) window.scrollTo(0, 0); }, [shown]);
  if (!st) {
    return html`<div class="boot">${store.error ? html`<div class="col" style="align-items:center"><span>${store.error}</span><div class="row"><${Btn} onClick=${store.refresh}>Try again<//><${Btn} kind="ghost" onClick=${store.leaveGame}>My games<//></div></div>` : html`<${Spinner} /> Opening the game`}</div>`;
  }
  const g = st.game, me = st.me;
  const tabs = me ? SCREENS.map((s) => ({ id: s.id, label: s.label, tip: SCREEN_TIP[s.id] })) : [{ id: 'found', label: 'Found an airline', tip: 'Choose a flag, a headquarters, a name and a starting fleet.' }, ...SCREENS.filter((s) => NO_AIRLINE_OK.has(s.id)).map((s) => ({ id: s.id, label: s.label, tip: SCREEN_TIP[s.id] }))];
  const screen = shown;
  const canFound = !g.over && (g.phase === 'lobby' || g.settings.lateJoin);
  const manual = g.settings.turnMode !== 'clock';
  return html`<div class="app">
    <${TopBar} store=${store} route=${{ ...route, screen }} tabs=${tabs} />
    <main class=${cx('content', (screen === 'network' || screen === 'schedule' || screen === 'track') && 'wide')}>
      ${g.over && html`<div class="banner mb-3"><span class="ico">⚑</span><div><b>The campaign is over.</b> Final standings are on the Industry screen.</div></div>`}
      ${!g.over && g.phase === 'lobby' && html`<div class="banner info mb-3"><span class="ico">i</span><div><b>Founding phase.</b> The calendar is frozen at ${g.date} while airlines are founded and first networks are built.
        ${manual ? ' The game begins when someone ends the first month.' : g.nextTickAt ? ' The host has started the clock: the first month runs when the countdown ends.' : ' The host starts the clock from the Game screen.'}</div></div>`}
      ${screen === 'found'
        ? canFound ? html`<${Founding} store=${store} />` : html`<${Panel}><${EmptyState} title="This game is closed to new airlines" text=${g.over ? 'The campaign has finished. You can still look around the Industry screen.' : 'The host has turned off late joining. You can watch from the Industry and Game screens.'} action=${html`<${Btn} onClick=${() => go('industry')}>Industry<//>`} /><//>`
        : html`<${ScreenHost} id=${screen} store=${store} route=${route} />`}
    </main>
    <footer class="row between muted xs" style="padding:8px 16px">
      <span>${g.name} · ${yearOf(g.t0)}–${yearOf(g.tEnd)} · ${MODE_LABEL[g.settings.turnMode] || ''}${!manual ? `, ${g.settings.tickMinutes} min per month` : ''} · <${Term} id="window">decision window<//> ${g.window} months${!manual ? ` (${realTimeFor(g.window, { ...g, nextTickAt: null, paused: false })})` : ''}</span>
      <span class="row tight"><${CopyCode} code=${g.code} label="Join code" /></span>
    </footer>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// root
// ---------------------------------------------------------------------------------------------------
/** the site administration page, loaded only when an administrator opens it */
let AdminMod = null;
function AdminPage({ store }) {
  const [, bump] = useState(0);
  useEffect(() => { if (!AdminMod) import('./screens/admin.js').then((m) => { AdminMod = m.default; bump((x) => x + 1); }, () => toast('The admin page could not be loaded.', 'err')); }, []);
  return AdminMod ? html`<${AdminMod} store=${store} />` : html`<div class="boot"><${Spinner} /> Loading…</div>`;
}

function App() {
  const store = useStore();
  const route = useRoute();
  useEffect(() => { boot(); }, []);
  // American spelling for a US airline, Canadian for a Canadian one (see spell.js); names players chose are left as written
  const flag = route.gameId ? store.me?.ctry : null, names = route.gameId ? (store.game?.airlines || []).map((a) => a.name).concat(store.game?.game?.name || []).join('\n') : '';
  const gameT = route.gameId ? store.game?.game?.t : null;
  setLocale(flag, gameT); // currency and date order for everything rendered below
  setEras(route.gameId ? store.game?.world?.apEra : null); // airports as they were that month: Stapleton, Gimpo, Mirabel's monopoly
  setCodeAliases(eraCodes());
  const fx = moneyFx();
  useEffect(() => { setProtectedNames(names ? names.split('\n') : []); setSpelling(spellingFor(flag), fx); }, [flag, names, fx]);
  let view;
  if (!store.booted) view = html`<div class="boot"><${Spinner} /> Bravo Airways</div>`;
  else if (!store.staticData) view = html`<div class="boot"><div class="col" style="align-items:center"><span>${store.error || 'The game data could not be loaded.'}</span><${Btn} onClick=${() => location.reload()}>Reload<//></div></div>`;
  else if (!store.user) view = html`<${Auth} store=${store} />`;
  else if (!route.gameId && route.screen === 'admin') view = html`<${AdminPage} store=${store} />`;
  else if (!route.gameId) view = html`<${Lobby} store=${store} />`;
  else view = html`<${GameShell} store=${store} route=${route} />`;
  return html`${view}<${Overlays} />`;
}

const root = document.getElementById('app');
root.textContent = '';
render(html`<${App} />`, root);
