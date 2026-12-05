# Bravo Airways v2 — client contract

No build step. Plain ES modules served from `client/`; Preact + htm from `/vendor/preact.mjs`.
Run the server (`PORT=3401 node server/index.js`), open `http://localhost:3401`. Client edits need only a browser reload.
`/gallery.html` shows every shared component live — look there before writing a new one.

```
client/
  index.html            shell page (theme applied before first paint)
  gallery.html          developer page: every ui.js component with live props
  css/app.css           design system: tokens, layout, controls, tables, charts, overlays
  js/lib.js             api, auth, store, websocket, router, lookups, formatters
  js/ui.js              shared components (forms, DataTable, charts, Modal, toasts, the tooltip layer, TailFin…)
  js/glossary.js        ONE wording for every concept: gloss(id) tooltip text, <Term>, the Handbook's searchable list
  js/gfx.js             small graphics: aircraft silhouettes, era caption, seasonality strip, company history, the front page
  js/main.js            app shell: sign-in, lobby, founding wizard, top bar, SCREENS registry
  js/screens/home.js    check-in page          (done)
  js/screens/industry.js standings, benchmark, docket, trades, partners, news (done)
  js/screens/game.js    members, chat, host tools, activity log, handbook (done)
  js/screens/<id>.js    network, fleet, schedule, routes, markets, commercial, people, finance (yours)
  js/screens/_nsf.js, _rcpf.js, _renew.js   helpers shared between screens (timetable maths, market pieces, the fleet-renewal control)
```

## 1. Writing a screen

`main.js` holds `SCREENS = [{ id, label, load: () => import('./screens/<id>.js') }]` in tab order:
home, network, fleet, schedule, routes, markets, commercial, people, finance, industry, game.
A screen is lazy-loaded the first time its tab opens. Until `screens/<id>.js` exists the tab shows a "not built yet"
placeholder; a module that throws while loading or rendering shows an error panel with the message (the rest of the app keeps working).
**Just add the file — no registration needed.**

```js
// client/js/screens/fleet.js
import { html, useState, useEffect, useMemo } from '/vendor/preact.mjs';
import { api, go, money, dateOf, aircraft } from '../lib.js';
import { Panel, DataTable, Btn, Code, EmptyState } from '../ui.js';

export default function Fleet({ store, args }) {      // also receives route = { screen, args, gameId }
  const st = store.game, me = store.me;               // st = last GET state payload; me = st.me
  if (!me) return null;                               // the shell only mounts you with an airline, but stay null-safe
  const sell = (p) => store.act({ type: 'sell', planeIds: [p.id], how: 'dealer' });
  return html`<${Panel} title="Fleet" sub=${`${me.fleet.length} aircraft`} flush=${true}>
    <${DataTable} rows=${me.fleet} onRowClick=${(p) => go('fleet', p.id)} activeKey=${args[0]}
      columns=${[
        { key: 'reg', label: 'Tail', render: (p) => html`<${Code}>${p.reg}<//>`, sort: (p) => p.reg },
        { key: 'model', label: 'Type', format: (v) => aircraft(v)?.name || v },
        { key: 'value', label: 'Value', align: 'right', format: (v) => money(v) },
        { key: 'act', label: '', sort: false, align: 'right', render: (p) => html`<${Btn} small=${true} onClick=${() => sell(p)}>Sell<//>` },
      ]} />
  <//>`;
}
```

Rules of the road
- Read everything from `store.game` (fetched once, refreshed on every tick/update/action). Fetch extra endpoints only for
  what is not in it: `api.gget('hub/STL')`, `api.gget('market', { a, b })`, `api.gget('airport/LGA')`, `api.gget('cabins', { model })`,
  `api.gpost('plan', { a, b, lines })`, `api.gget('suggest')`. They throw `Error(server message)`; re-fetch when `store.game.game.t` changes.
- Problems go to the player through `me.alerts = [{ text, go: [screen, ...args] | null }]` (what next month will hit: slots, rights, gates, timetables that cannot fly,
  heavy checks with no spare). Home lists them in "Needs you" with a button that runs `go(...alert.go)`; the top bar counts them. `me.notes` is the same list as plain strings — never show both.
- Null-safety: `store.me` is null before founding; `me.fin` is `[]` before the first month; `route.stat` is null until a month has run;
  `st.trades` is absent without an airline; lists can be empty. Use `EmptyState` for empty lists.
- htm does not decode HTML entities: write the character (`·`, `–`, `→`) or a `·` escape, not `&middot;`.
- **Display with `apCode` / `airlineCode`, key by id.** The player chooses IATA or ICAO codes (top bar and Game › Display; stored per browser). Airport ids (`'STL'`) and the
  airline's 2-character `code` stay the keys everywhere — `key=`, `go(...)` / `href(...)` links, API payloads, Map lookups, comparisons. Only what is *shown* goes through the helpers:
  `apCode(id)`, `pairCode(a, b)`, `chainCode(ids)`, `airportLabel(id)`, `airlineCode(airline)`, or the components `<Code ap=${id} />`, `Pair`, `AirlineTag`. Never print a raw `${r.a}–${r.b}`.
  A switch re-renders the whole app at once, but cached output does not follow by itself: a `useMemo` / `useCallback` that builds code text (table `columns`, option lists, canvas drawing)
  needs `const codes = useCodeMode()` in its deps (`memo()` from `_rcpf.js` already redraws on a switch). Free-text filters match both codes (`apSearch(id)`); typed codes resolve with `findAirport(text)`.
  Text written by the server (inbox, news, alerts, action messages, `p.problem`) is shown as it comes, in IATA. Older saves may lack `icao` / `callsign`: every helper falls back to the IATA code / name.
- Sub-pages are URL args, not local state: `go('fleet', 'market')` → `args = ['market']`. That keeps deep links and the back button working.
- Screens `network` and `schedule` get the full window width (no max-width); the others are capped at 1680px.

## 2. Store (`useStore()` / the `store` prop)

| Field | |
|---|---|
| `user` | `{ id, name }` or null |
| `staticData` | `GET /api/static` (airports, aircraft, regional, alliances, archetypes, limits, ife, premiumGens, scope, techTurn, params, history) |
| `games` | lobby summaries |
| `game` | **the last `GET state` payload**: `{ game, world, airlines, news, chat, decades, industry, eas, founding, market, docket, trades?, me }`. Note `store.game.game` is the game meta (`t`, `date`, `settings`, `isHost`, `window`, `nextTickAt`, `paused`, `phase`, `over`…) |
| `me` | shortcut for `game.me` (own airline in full, or null) |
| `gameId`, `loading`, `error`, `live` (websocket up), `pending` (actions in flight), `ending` (an End month / Advance N request is in flight) | |

| Function | |
|---|---|
| `act(action, opts?)` | `POST action`. Toasts the server's `message`, shows `warnings` as a warning toast, refreshes the state, **never throws** → `{ ok, message, warnings?, … }` or `{ ok:false, error }` (error already toasted). `opts.quiet` = no success toast; `opts.refresh === false` = skip the refetch (call `store.refresh()` yourself after a batch). Also accepts the advisor's `{ type:'routeFreq', routeId, delta }` and translates it to `rtAdd`/`rtRemove`. |
| `hostOp(op, extra?)` | `POST host`, e.g. `hostOp('endTurn', { n: 1 })`. Same return convention as `act`. Only one `endTurn` runs at a time: a second call while `store.ending` is set sends nothing and resolves to `{ ok:false, busy:true }`. Advancing more than one month goes through `await confirmAdvance(n)` (ui.js) first. |
| `refresh()` | refetch state (coalesced). |
| `openGame(id)`, `leaveGame()`, `loadGames()`, `createGame(settings)`, `joinGame(code)`, `found(body)` (throws), `sendChat(text)`, `login`, `register`, `logout` | |

Outside components use `getStore()`. The websocket refetches on `tick`/`update` and appends chat; no screen needs to poll.

Typical action handler:
```js
const r = await store.act({ type: 'tailSet', planeId, base, depLocal, days, chain, holds });
if (r.ok) close();           // message + warnings were already shown; state is already fresh
```
To show warnings from a query (e.g. `plan`) yourself: `showWarnings(res.warnings)` or render them in a `.banner.warn`.

## 3. Navigation

Hash routes: `#/<gameId>/<screen>/<arg>/<arg>…`. `useRoute()` → `{ screen, args, gameId }`; `go(screen, ...args)`; `href(screen, ...args)` for `<a href>`.

Deep-link conventions the shell and the finished screens already use — **please honour them in your screen**:

| Link | Meaning |
|---|---|
| `go('routes', 'plan', a, b, model?)` or `planRoute(a, b, model?)` | open the route planner for a pair (Home's "Plan" buttons) |
| `go('routes', routeId)` | open one route |
| `go('routes', 'losing')` | the route table filtered to routes that lost money (Home's "Why am I losing money?") |
| `go('schedule', airportId?)` | schedule for a hub (hub chips in the top bar) |
| `go('fleet', planeId?)`, `go('network', airportId?)`, `go('markets', a, b)` | open that item |
| `go('people', 'pilots' \| 'staff')` | labor negotiation (Home's decisions and strike banner) |
| `go('finance')`, `go('commercial')` | KPI tiles on Home |
| `go('industry', 'standings' \| 'benchmark' \| 'docket' \| 'trades' \| 'partners' \| 'news')`, `go('game', 'room' \| 'host' \| 'log' \| 'handbook')`, `go('home', 'inbox')` | done |

## 4. `lib.js` exports

- **API/auth**: `api.get(path, query?)`, `api.post(path, body)`, `api.gget(sub, query?)`, `api.gpost(sub, body)` (game-scoped), `getToken`, `setToken`, `login`, `register`, `logout`, `boot`.
- **Store**: `useStore`, `getStore`, `refresh`, `act`, `hostOp`, `showWarnings(list, title?)`, `openGame`, `leaveGame`, `loadGames`, `createGame`, `joinGame`, `found`, `sendChat`.
- **Router**: `useRoute`, `go`, `href`, `planRoute`.
- **Lookups** (from static data, O(1)): `airport(id)` (record with `id` = IATA and `icao`), `aircraft(id)` (mainline or regional type), `airports()`, `aircraftTypes()`, `airlineById(id)` (public record in the open game), `airportLabel(id)` → "STL · St. Louis" / "KSTL · St. Louis", `aircraftName(id)`, `distanceMi(a, b)` (ids or records; statute miles), `regionalFor(cls, year, rwy = 2)`.
- **Display codes** (the IATA / ICAO preference; display only — see the rule in §1): `getCodeMode()` → `'iata' | 'icao'` (default `'iata'`, localStorage `ba2.codes`), `setCodeMode(mode)` (everything re-renders, no reload),
  `useCodeMode()` (hook: re-renders its component on a switch; use the value in memo deps), `apCode(id)` → "STL" / "KSTL" (ICAO only when the airport has one; `''` for no id), `apCodeAlt(id)` → the other code or `''`
  (secondary text, tooltips), `pairCode(a, b, sep = '–')` → "KSTL–KDCA", `chainCode(ids, sep = '→')`, `apSearch(id)` → "stl kstl" (for filters), `findAirport(text)` → airport id for a typed IATA or ICAO code or null,
  `airlineCode(airline)` → "GW" / "GWA" (public record or `me`), `airlineIdent(airline)` → 'GW · GWA · “GATEWAY”'.
- **Time**: `yearOf(t)`, `monthOf(t)`, `tOf(year, month0)`, `dateOf(t)` → "Mar 1984", `dateShort(t)` → "Mar ’84", `hhmm(min)` → "06:15", `durMin(min)` → "2h 05m", `localTime(utcMin, airportId)`, `toUtcMin(localMin, airportId)`, `daysMaskLabel(mask)` → "Daily" / "Weekdays" / "M·W·F··", `daysCount(mask)`, `countdown(nextTickAt, now?)`, `useNow(ms)`, `ago(ts)`.
- **Deadlines**: `realTimeFor(months, game)` → "≈ 14 h" in clock mode, "3 turns" in end-turn mode (`game` = `store.game` or `store.game.game`); `deadlineLabel(T, game, { inclusive? })` → "Jun 1982 · ≈ 14 h". **Every deadline shown to the player goes through one of these two.** Use `inclusive: true` when the thing resolves at the end of month T (docket lots); plain for "by month T" (decisions, trade expiry `x.t + game.window`).
- **Numbers**: `money(x, { sign? })` → "$1.2M" / "$340K" / "$1.25B" / "−$502K"; `usd(x, digits)` exact dollars (fares); `cents(x)` per-seat-mile figures → "7.72¢"; `pct(x, digits = 0, { sign? })` for 0–1 fractions; `num(x, digits = 0)`; `compact(x)` → "12.9K". All return "—" for null/NaN.
- **Misc**: `clamp`, `sum(arr, f?)`, `groupBy(arr, f)` → Map, `plural('route', n)` → "2 routes", `local.get(key, fallback)` / `local.set(key, value)` (JSON in localStorage, `ba2.` prefix), `getTheme`, `setTheme`, `airlineSummary(me)` → `{ scheduled, idle, down, aircraft, destinations, depsWeek, connWeek, util, last, noSpare }`, `toast`, `dismissToast`, `subscribeToasts`, `MODE_LABEL`, `EVENT_MODES`.

Units: money is nominal dollars of the game date; `params`/`limits` dollar amounts in static data are 2020 dollars (× `world.cpi` = today);
`lf`, `ontime` are 0–1; `yield`/`rasm`/`casm` are dollars per mile (use `cents`); route `freq` is weekly round trips; fares `pL`/`pB` are multipliers.
`history.baseRate` is in percent, `world.baseRate` is a fraction.

## 5. `ui.js` components

Layout and text
- `Panel { title, sub, actions, flush, class }` — bordered surface; `flush` removes body padding (use it around a DataTable).
- `EmptyState { title, text, action, glyph }` · `Spinner` · `Badge { kind: 'ok'|'warn'|'bad'|'info'|'accent'|'solid', count, tip }`
- `Money { value, signed, plain }` (red when negative) · `Code { tip, ap }` (monospace code; `<Code ap=${airportId} />` shows the airport in the chosen IATA / ICAO code with city and the other code as tooltip; `apTip(id)` is that tooltip text) ·
  `Pair { a, b, sep }` (a route pair in the chosen codes) · `AirlineTag { id | airline, code }` (code = IATA or ICAO per the preference; tooltip = the full identity) · `CopyCode { code, label }` ·
  `CodeToggle { small, tipPos }` (the segmented "IATA | ICAO" switch)
- `Tooltip { text, pos }` — or put `data-tip="…"` (and `data-tip-pos="top"|"left"|"right"`) on your own element. See **Tooltips** below: one mechanism for the whole app.
- `Info { tip }` — a small ⓘ that explains the thing beside it (hover or keyboard focus). `Panel`, `Field`, `TextField`, `NumberField`, `SliderField`, `Select`, `AirportPicker` and `AircraftPicker` take `tip` and place one beside their title / label.
- `TailFin { airline | color + code, livery, size }` — the airline's livery badge: a fin in its base colour with its tail design, tail symbol and (from 26px up) its code. The livery is `airline.color` plus `airline.livery { pat, sym, c2, c3, tag, body }`; anything not chosen falls back to the fin the 2-character code gives (`liveryOf(airline, overrides)` resolves it). `LiveryPlane { airline | color + code, livery, model | cls, width }` (gfx.js) paints an aircraft in it; `MyPlane { model, width }` (gfx.js) is the same for your own airline, used wherever an aircraft you own or have on order is shown: the Fleet screens, the Schedule timeline's rows and the Network timetable editor (the market and the type catalogue keep the plain `PlaneIcon`); `LiveryDesigner { value, onChange, code, name, model }` (gfx.js) edits it in the founding wizard and Game › Edit identity, and `liveryPayload(value)` is what goes to the server. `AirlineTag` shows it; `airlineTip(airline)` is the profile tooltip (identity, hubs, size, index, trophies, milestones).
- `Countdown { to }` · `Meter { value, max, kind, width }` · `Why { items:[{label, value, note?, total?}], title, label }` — small "why?" popover with a breakdown.
- `KpiTile { label, value, delta, trend (+1/−1/0), goodWhen: 'up'|'down', sub, spark:[numbers], onClick, tip, right }`

Controls
- `Btn { kind: 'primary'|'accent'|'danger'|'ghost', small, icon, busy, disabled, tip, tipPos, onClick }` — if `onClick` returns a promise the button shows busy until it settles (`onClick=${() => store.act(…)}`).
- `PillTabs` / `Tabs { tabs:[{id, label, badge?, badgeKind?, disabled?}] | strings, value, onChange, small }`
- `Field { label, hint, error, inline, group, right }` — wraps one input in a `<label>`; pass `group` when the children are buttons/toggles.
- `TextField { label, value, onInput(text), onEnter, hint, error, mono, small, …input attrs }`
- `NumberField { label, value, onChange(n) live, onCommit(n) on blur/Enter (clamped), unit, prefix, min, max, step, digits, hint, error, small, width }`
- `SliderField { label, value, min, max, step, format(v), onCommit(v) on release, onInput(v)?, ticks:[lo, hi], hint, disabled }`
- `Select { label, value, options:[{value,label,disabled?}] | strings, onChange(value), placeholder, small }` (returns the original value type)
- `Toggle { label, checked, onChange(bool), disabled, tip }`
- `AirportPicker { label, value (id), onChange(id|null), filter(airport), placeholder, small, clearable, limit, facts }` — memoise `filter` (`useMemo`/`useCallback`).
  Matches IATA code, ICAO code, city and name in both display modes ("STL" and "KSTL" both find St. Louis); each row shows the chosen code first and the other one dimmed. Always returns the IATA id.
  `facts` adds market size and "slot-controlled" / "gate-constrained" tags to each row (the founding wizard); `airportFacts(airport)` gives the same text.
- `AircraftPicker { label, value (id), onChange, filter(type), year, models:[ids], small }`
- `Combo { value, onChange, search(q) → [{value, code?, code2?, label, sub?}], display(value) }` — the generic type-ahead behind both pickers (`code2` = a dimmed secondary code).
  Enter picks the best match for the text in the box at that moment (exact `code`, `code2` or `value` first, else the top result); an option chosen with the arrow keys wins; no text or no match = no pick.
- `MenuBtn { label, items:[{label, onClick, disabled?, tip?}], kind, small, align }` · `Popover { anchor (ref), open, onClose, align }`

Tables
- `DataTable { columns, rows, rowKey = 'id' | fn, sortable = true, defaultSort:{key, dir}, onRowClick(row), activeKey, selectable, selected (Set), onSelect(Set), toolbar(selectedRows, clear) → vnode, maxHeight, empty, footer (row object), rowClass(row), roomy, pageSize = 500 }`
  - column: `{ key, label, align: 'right'|'center', format(value, row), render(row, i), sort: false | fn(row) → value, width, tip (header tooltip: what the column measures; `title` is the older name for it), class }`. Falsy columns are skipped, so `cond && {…}` works.
  - Clicks on buttons/inputs/links inside a row do not trigger `onRowClick`. Smooth at 400 rows; beyond `pageSize` it offers "Show all".

Charts (hand-rolled SVG; each measures its own width — give the parent a width, not the chart)
- `Sparkline { data, width, height, color }` — no axes, no hover (tiles, table cells).
- `LineChart { series:[{name, data:[number|null], color?, muted?, dashed?}], labels:[text] | fn(i), height, format(v), title, yMin, yMax, zero, area }` — shared x index; pad shorter series with leading `null`s; legend click hides a series; crosshair readout.
- `BarChart { data:[{label, value, color?, note?}], horizontal, height, format, title, color, onPick }` — negative values diverge around zero (blue/red). `horizontal` for ranked names.
- `StackedBars { data:[{label, values:{key:n}}], keys:[{key, name, color?}], height, format, title }`
- `Donut { data:[{label, value, color?}], center, sub, size, thickness, format, maxSegments = 6 }` — the tail folds into "Other".
- `Waterfall { steps:[{label, value, total?, note?}], format = money, title, share }` — rows; `total` steps draw from zero (omit `value` to use the running total).
- `TrendChart { lines:[{name, data, color?}], bars:{name, data, color?}, labels, height, format, title, mark (index to highlight), onPick(i), table, actions }` — a compact trend: lines plus one bar series on a single zero-based y-axis, one month marked (Home's profit-and-loss panel).
- `Legend { items:[{name, color, line?}] }`, `SERIES` (the 8 series colours), `seriesColor(i)`, `useSize(ref)`.

Chart rules (the palette was validated for colour-blind separation in this order — keep it):
one y-axis per chart (index two measures to 100 instead of a second axis); colour = identity, assigned in `SERIES` order and never cycled past eight
(fold into "Other"); an airline is always drawn in its own `airline.color`; status colours (`--good/--warn/--bad`) are for status only;
text never takes the series colour; every chart keeps its hover readout and its "Table" toggle.

Tooltips (one mechanism — do not write another)
- Any element with `data-tip="…"` or a native `title="…"` gets the same rich tooltip: drawn in a fixed layer on `<body>` (never clipped by a scrolling table or panel), on hover (≈0.2 s) and on keyboard focus,
  at most 320px wide, dark in both themes, `aria-describedby` while it shows. Disabled buttons show theirs too. Native titles are set aside while ours is up, so nothing has to be migrated: every
  existing `tip` / `title` prop (Btn, KpiTile, Badge, Toggle, MenuBtn items, DataTable column `tip`, tab `tip`, Code) goes through it. Prefer `data-tip` for rich text (a `title` is also read as the accessible name).
- Build the text with `tip(title, ...parts)` (ui.js): a string is a line, a `[label, value]` pair is a row of a small table, `{ note }` a muted footnote ("Click: …", "Cannot be undone."), `{ warn }` a warning
  (why a button is disabled). `null` / `false` parts are skipped, so `cond && [...]` works. Keep it to a title, 1–4 short lines and a small table.
- For things that are not elements (canvas objects, chart marks): `showTip(text, { x, y })` with client coordinates and `hideTip()` on leave.
- A tooltip says what the number measures, how it is calculated and what is good **in this era**, with the real figure ("ceiling this year: 80%"); a control says what it does, what it costs and whether it can be undone;
  a disabled button says why. No "this shows…".
- **Glossary** (`js/glossary.js`): repeated explanations live in `GLOSSARY` — `{ term, cat, short, body(ctx) }`, where `body` returns `tip()` parts computed from the open game and the engine's parameters.
  `gloss('lf')` → the tooltip text; `gloss('lf', ['This route', '71%'], { note: 'Click to open' })` appends your own lines; `glossShort(id)` → title + one sentence; `<${Term} id="slots">slots<//>` → an inline word with a
  dotted underline that explains itself; `<${GlossaryList} />` is the searchable list in Game › Handbook. Add a term there rather than writing the same sentence on two screens. Fare names stay the four of `FARE` (`fareYourL`, `fareYourB`, `fareRef`, `fareRoi`).

Graphics (`js/gfx.js`; inline SVG and type only)
- `PlaneIcon { model | type | cls, width, tip }` — a monochrome (currentColor) side-view silhouette by broad class (`planeClass(type)`: turboprop, regional jet, rear-engined twin, narrowbody twin, tri-jet, four-engined
  narrowbody, widebody twin / tri-jet / quad, 747, A380), chosen from static data; `planeTip(model, ...extra)` → the type's facts as tooltip text. Wrap icon + name in `.plane-cell`.
- `eraOf(st)` → `{ name, tip }` for the caption beside the date · `SeasonStrip { values[12], month, label }` · `CompanyHistory { airline, limit }` and `Trophies { airline }` (null-safe: older saves have no
  `milestones` / `trophies`) · `FrontPage { st }` (the newspaper top-of-page in Industry › News; it reaches further back in a quiet stretch rather than going blank).

Overlays
- `Modal { title, onClose, footer, wide, narrow }` · `Confirm { title, text, confirmLabel, danger, onConfirm, onCancel }`
- `await confirmDialog({ title, text, confirmLabel, danger })` → boolean — use before anything irreversible.
- `await confirmAdvance(n)` → boolean — the one confirmation for advancing more than one month (resolves `true` at once for `n = 1`).
- `toast(msg, kind = 'info'|'ok'|'warn'|'err', { sticky?, ms? })`; `msg` may be `{ title, items:[…] }`. `Overlays`/`Toasts` are mounted by the shell.

## 6. CSS (`css/app.css`)

Tokens (use these, never raw hex): planes `--bg --surface --surface-2 --surface-3`, lines `--border --border-strong`,
ink `--text --text-2 --muted`, accents `--accent` (blue: flights, links) `--accent-2` (orange: hubs, selection) with `-soft` washes,
status `--good --warn --bad` (+ `--good-text --bad-text`, `-soft`), series `--s1 … --s8 --s-other`, chart chrome `--grid --axis`,
type `--font --mono`, sizes `--fs-xs 11 · sm 12 · md 13 · lg 15 · xl 18 · 2xl 24`, space `--sp-1 4 · 2 8 · 3 12 · 4 16 · 5 24 · 6 32`,
radii `--r-sm --r-md --r-lg --r-pill`, control height `--ctl-h`, table row `--row-h`. Light theme = `[data-theme="light"]` on `<html>`; both themes are always live, so test both.

Classes
- Layout: `.row` (`.nowrap .top .between .end .tight .loose`), `.col` (`.tight .loose`), `.spacer`, `.grow`, `.stack`,
  `.grid` + children `.c2 … .c9` (12-column, collapses on tablets/phones), `.tiles`, `.cards`, `.split` (main + 380px side panel: map + fleet list),
  `.form-grid`, `.scroll-y`, `.scroll-x`, `.mt-1…4`, `.mb-2/3`, `.hide`, `.hide-sm`, `.only-sm`.
- Text: `.mono`, `.code` (airport codes, tail numbers), `.num` (tabular figures), `.muted`, `.dim`, `.small`, `.xs`, `.big`, `.strong`, `.pos`, `.neg`, `.warn-text`, `.right`, `.center`, `.nowrap`, `.ellipsis`.
- Pieces: `.panel/.panel-head/.panel-body`, `.card` (`button.card.selected` for choice cards), `.banner` (`.info .warn .bad .good`, with a `.ico` span),
  `.chip` (`.hub .focus .on`), `.badge`, `.dot`, `.kbd`, `.dl` (definition grid), `ul.plain.list` rows with `.when`, `.btn-group`, `.linkbtn`,
  `.input/.select` (`.sm`, `.mono`), `table.dt` (if you must hand-write a table), `.meter`, `.empty`.

## 7. Conventions

- Dense, dark, compact: 13px base, monospace for codes/tails/figures in the header strip, pill tabs for screens, underlined `Tabs` inside a screen.
- Dates: `dateOf(t)`; times of day: `hhmm` / `localTime` and say which clock ("STL local"). Money: `money`. Never print raw floats.
- Deadlines: game date **and** real time via `deadlineLabel` / `realTimeFor`.
- Fares have four names and no others (`FARE` in `screens/_rcpf.js`): "Your leisure fare" / "Your business fare" (what you charge: `route.stat.fareL` / `fareB`),
  "Reference fare" (the market's 1.00× benchmark: `refL` / `refB` from `fetchMarket` or `POST plan`) and "Rest-of-industry fare" (`roiFareL` when the server sends it, else at most the reference).
- Buttons are `<button>`s (use `Btn`), inputs have labels (`Field`, or `aria-label` for bare inputs), keep `:focus-visible` rings.
- Phone width matters for Home only, but nothing may scroll the page sideways: wide content goes in `.table-wrap` / `.scroll-x`.
- Do not poll, do not cache the state yourself, do not write to `store.game`.

## 8. Shared screen pieces worth knowing

- `screens/_renew.js` — `RenewControl { store, compact }`: the fleet-renewal deputy (`policy { key: 'deputies.renew', value: age 10–40 | null }`, state `me.pol.deputies.renew`), as a list item in Commercial › Deputies
  and as a compact row on Fleet › Aircraft; `renewSummary(me, age)` → how many scheduled aircraft are older than the age, average fleet age, idle younger aircraft beyond `me.spareTarget`.
- `screens/_renew.js` — `DeputyPresets { store, compact }`: the three-way "How much should deputies do?" choice (action `deputyPreset { preset: 'handsoff' | 'balanced' | 'handson' }`), on Home's checklist and
  Commercial › Deputies; `presetOf(me)` → the preset the switches match, or null. It asks first when a preset would rewrite per-route switches.
- `screens/_rcpf.js` — fees: `policy.fees()` (the engine's coefficients from `staticData.fees`; never hard-code them), `policy.feeRevenue / feeBias / feeBiasOne / feeRevenueOne / feeNorm / feeServiceParts / feeExtra`;
  `serviceScore(product, fees)` and `serviceParts` take the policy object (or a bare bag fee). Style and positioning: `StyleBadge { airline }`, `StyleStrip { airlines, meId }` (everyone on the low-cost ↔ full-service
  line), `PositionChart { airlines, meId }` (cost against revenue per seat-mile with the break-even diagonal; `airline.unit` is null until a month has flown), `STYLE_ZONES`.
- Fleet › Aircraft "Replace aircraft on timetables…" (`SwapDialog` in `screens/fleet.js`): action `fleetSwap { fromModel | planeIds, toModel, dispose, useSpares, preview }`. The dry run is fetched with
  `api.gpost('action', { …, preview: true })` (no toast, no refetch); only Apply goes through `store.act`.
- Airline identity: `found` takes optional `icao` (3 letters) and `callsign` (the founding wizard shows what the server would generate as placeholders); the owner edits them with action
  `identity { icao?, callsign?, color?, livery? }` (Game › Airline identity; `livery` is sent whole). Show an identity with `airlineIdent(airline)`.
- The Network map ranks airports by a display importance, not by raw `od` (`airportLod` in `screens/network.js`): airports outside the US and Canada only count their North America traffic in `od`, so they are scaled up,
  floored at a medium US hub, and major gateways never fade. `canvas._nsfStats.seen` counts what a frame drew (for checks from the console).

## 9. Known server quirks (worked around in the client)

- `GET suggest` returns `apply: { type: 'routeFreq', … }` but the server has no such action — `store.act` translates it to `rtAdd`/`rtRemove`.
- The public airline records carry no aircraft or route ids, so a trade can only *request* cash, slots, rights and gates; aircraft and routes must be offered by their owner.
- Incoming codeshare proposals are only visible as inbox text (the Partners tab matches on it).
- `GET market` sends `refL` / `refB` without the month's fuel adjustment, while route results and `POST plan` include it; `fetchMarket` multiplies them by `fuelAdj()` (a mirror of `fuelAdjOf` in `routecalc.js`) so every fare on screen is in the same dollars.
- A route's `stat.fareL` is what was charged last month; `pL` / `pB` are the multiples set now (the pricing deputy moves them after the month has run), so the two can differ by a deputy step.
- `game.started` is not exposed; in clock mode "waiting for the host" is inferred from `phase === 'lobby' && !nextTickAt && !paused`.

## Spelling

Write UI text once, in the existing (British-leaning) spelling. `js/spell.js` shows it in American spelling to a US airline's player and in Canadian spelling to a Canadian airline's: it watches the page and respells text nodes and the `title`, `data-tip`, `aria-label`, `placeholder` and `alt` attributes. Nothing to call from a screen. Put `data-nospell` on an element whose text is the player's own (chat does); inputs are never touched, and airline and game names are protected automatically. `respell(text, 'us' | 'ca', keepNames?)` is the pure function (the server uses it for notifications); add a word to the tables at the top of that file when you introduce one that differs.

## Currency and dates

Amounts are US dollars everywhere in the code. Format them with `money()`, `usd()` or `cents()` and they come out in the player's currency (C$ at the year's rate for a Canadian airline). A `NumberField` with `prefix="$"` (or a `$` in its unit) shows and accepts the player's currency and still hands your `onChange` US dollars. Dollar amounts written by hand or sent by the server as text are converted on the page by the same layer that handles spelling. For a day and month use `dayMonth(day, monthName, year?)` from lib.js so the order follows the country.
