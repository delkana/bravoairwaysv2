# Bravo Airways v2 — server API (for the client)

All JSON. Authenticated calls send `Authorization: Bearer <token>`. Errors are `{ error: "message for the player" }` with a 4xx status.
Exact shapes live in the code — read these when in doubt:
- `server/sim/view.js` → `staticData()`, `buildView()` (the per-user state), `hubView()`, `airportInfo()`, `cabinInfo()`
- `server/sim/actions.js` → every action and its payload
- `server/sim/advisor.js` → `planRoute()`, `marketInfo()`, `suggestions()`
- `server/sim/sched.js` → the tail timetable model

## Accounts and lobby
| Call | Body | Returns |
|---|---|---|
| `POST /api/register` | `{name, password}` | `{token, user:{id,name}}` |
| `POST /api/login` | `{name, password}` | same |
| `GET /api/me` | | `{user}` |
| `GET /api/static` | | airports, aircraft, regional types, alliances, archetypes, limits, params, history (cache it) |
| `GET /api/games` | | `{games:[summary]}` — games the user hosts or joined |
| `POST /api/games` | `{name, startYear, endYear, eventMode:'echoes'|'historical'|'calm', turnMode:'manual'|'clock', tickMinutes, window?, earlyAdvance, anyoneEndsTurn, lateJoin, tradeGuard, discord?}` | `{game}` |
| `POST /api/games/join` | `{code}` | `{game}` |

## In a game (`/api/g/:id/...`)
| Call | Notes |
|---|---|
| `GET state` | everything the player may see: `game`, `world`, `airlines` (public), `news`, `chat`, `decades`, `industry`, `eas`, `founding.presets`, `market`, `docket`, `trades`, and `me` (own airline in full; `null` until founded). `world.apEra`: airports whose record differs this month `{id: {name, code, icao, lat, lon, gates, cost, cap, closed}}` (Stapleton for DEN before 1995, GMP for ICN before 2001); `world.congest`: last month's busy airports `{id: {peak, cap, u, delay, at, mine}}` |
| `POST found` | `{name, code(2 chars), ctry:'US'|'CA', home(airport id = HQ city), archetype:'trunk'|'local'|'startup', preset(id from founding.presets[archetype]), color, livery?}` or `{invite}` to join an existing airline as manager. Founding creates no hub and no routes. `livery` is `{pat, sym, body, c2, c3, tag}` (tail design, tail symbol, fuselage paint, trim colour, symbol-and-lettering colour, `tag:false` = no code on the fin): the ids are the client's (`FIN_PATTERNS`, `FIN_SYMBOLS`, `HULL_SCHEMES` in `client/js/ui.js`), the server keeps well-formed ids and `#rrggbb` colours and drops the rest; every field is optional and a missing one is drawn from the 2-character code. The owner repaints with action `identity {icao?, callsign?, color?, livery?}` (`livery` is sent whole; `null` clears it). Public airline records and `me` carry `livery` (or `null`). |
| `POST action` | `{type, ...}` → `{ok, message, warnings?:[string]}`. Show `message` as a toast and `warnings` prominently. |
| `POST plan` | `{a, b, lines:[{model, freq(weekly round trips)}]}` what-if for flights added on top of today's → `{ok, isNew, d, stat, networkDelta, market:{real, bizShare, roiPax, refL, refB, by:[...]}, warnings, lines, rampNote}` |
| `GET market?a=&b=` | market snapshot for an airport pair (demand by segment, reference fares, Rest-of-Industry strength, who carries what) |
| `GET airport/:ap` | public airport facts: gate pool, slot pool, holders, rights supply, EAS contract, `era` (its name this month), `runway: {cap, capAll, busy, delay}` (players' share of runway capacity an hour, the whole airport's, last month's busiest hour `{peak, cap, u, delay, at, mine}` or null, punctuality lost per flight), `changes: [{at, t, kind, title, text, done}]` (known changes; ones still to come give only the announcement, no date) |
| `GET hub/:ap` | own station timetable picture: flights (local times), bank times, gates-in-use per 5 min (`gatesUse`, `parked`, 288 buckets), peak, connection flows, `runway: {cap, capAll, mine, mineAt, all, allAt, delay, free}` (busiest hour of your timetable and of all airlines last month, local minutes) |
| `GET suggest` | `{items:[{kind:'add'|'cut'|'drop'|'new', title, why, value, apply?:action, plan?:{a,b,model}}]}` |
| `GET cabins?model=` | floor area, seat areas, preset layouts for a type |
| `GET flights?from=&to=&year=&month=&day=&pax=&metro=&today=&ret=|out=` | traveller's flight search across every airline's real timetable (see `server/sim/booking.js`). `today` = the day of the current game month the traveller books on; `ret`/`out` = the other date of a round trip (`yyyy-mm-dd`), which decides Saturday-night-stay rules. Returns `itineraries[]` (nonstop and one-stop; `legs[]` carry `depDay`/`arrDay` as local calendar days after the journey date; `withheld` says why a discount fare is not offered), `fares[]` per itinerary sorted by cabin then price (`base + taxes = total` exactly, `total` in whole dollars; `seatsLeft` is a number only when few are left; `short: true` = fewer seats at that price than travellers, shown but not sellable), `taxItems`, `taxPct`, amenities, `airline.alliance` and `airline.partners` (codeshares), plus "Other (and foreign) airlines" where the rest of the industry serves the market. Flight numbers are unique per airline. Calendar: every February has 28 days. 120 requests a minute (only accepted requests count). |
| `GET farecal?from=&to=&year=&month=&cabin=` (+ the search's `pax`, `metro`, `today`, `ret`/`out`) | cheapest sellable price per day of a month for the fare calendar, optionally for one cabin; each day also has `flights` (itineraries that day), so a null price with flights means sold out for this party or cabin. 40 a minute. |
| `GET tracker` | the flight tracker's feed: every flight every airline operates on a typical day this month. `{rev, date, t, airlines: [{id, name, code, icao, callsign, color, ctry}], types: [{id, name, cat, speed, jet}], flights: [[airlineIx, flightNo, from, to, dep, arr, typeIx, reg, days, regional, seats, sections]], paths: {"FROM>TO>j": [[lat, lon, ident, kind, via?]]}, routes: {"FROM>TO>j": "PHIIL3 HRTWL Q64 SAWED Q108 SIE CAMRN5"}}` (paths: the airway each city pair flies, j = 1 jet / 0 turboprop, kind 'apt' | 'vor' | 'ndb' | 'fix' | 'nat' | 'gate' | 'post' | 'oce', via the airway or procedure flown to the point; routes: the same route as filed); dep/arr are UTC minutes from the start of the day (arr may pass 1440), days a weekday mask (bit 0 = Monday). 30 a minute. |
| `GET explore?from=&year=&month=&day=&today=&metro=&cabin=` | lowest fare from one city to everywhere the airlines serving it fly, on one date (default: a month from the booking day): `destinations[] = {to, city, price (= the lowest player-airline fare), playerPrice, otherPrice (rest of industry, for comparison), nonstop, nonstopPrice, stops, via, duration, flights, airlines[], cheapestAirline, distance}` cheapest first. 20 a minute. |
| `state.game.rev` | a number that changes whenever anything in the game does; clients use it to refetch searches. `flights`, `farecal` and `explore` echo it as `rev`. |
| `POST chat` | `{text}` |
| `POST host` | `{op}`: `endTurn {n}` (test mode: host, or anyone if `anyoneEndsTurn`), `start`, `pause`, `resume`, `settings {settings}`, `kick`, `approveTrade {trade}`, `rewind {t}`, `delete` |

WebSocket `/ws?token=&game=` pushes `{type:'tick', t, date, nextTickAt}`, `{type:'update'}`, `{type:'chat', m}` — refetch `state` on tick/update.

## Time
`t` = months since Jan 1981 (`year = 1981 + floor(t/12)`). Timetable times are minutes of day; the server stores UTC and also sends local values. Airport `tz` (minutes from UTC) is in static data: `local = (utc + tz) mod 1440`.

## The tail timetable (the heart of scheduling)
Each aircraft in `me.fleet[]`: `{id, reg, model, base, depLocal, days(bitmask Mon=1…Sun=64, 127 daily), chain:[airport ids flown in order, ending at base], holds:[extra ground minutes before each leg], legs:[{from,to,dep(UTC min),block,turn,hold,day}], problem, blockDay, cfg:{F,J,W,Y,dense}, seats, own, lease, value, age, checkT, ...}`.
A rotation must return to base and fit in 24 h for a daily pattern (otherwise `problem` says why and it does not fly).

## Actions (`POST action`)
Timetable: `tailSet {planeId, base, depLocal, days, chain, holds}` · `tailClear {planeIds}` · `deputyPreset {preset: "handsoff"|"balanced"|"handson"}` · `tailLock {planeIds, on}` (a locked aircraft is skipped by `align` and by automatic tail assignment; `fleet[].lock`) · `tailCopy {from, to:[ids], shift}` · `tailMove {from, to}` (hand a timetable to another idle aircraft of any type that can fly it) · `fleetSwap {fromModel | planeIds, toModel, dispose?:'keep'|'sell'|'return', useSpares?, preview?}` (bulk: move many timetables to idle aircraft of another type; `preview:true` is a dry run returning `{movable,total,idle,kept,failed:[{reg,why}],seatsDelta}`) · `spares {model, keep}` · `spareFree {model}` · `rtAdd {a, b, n, model?, planeId?}` (auto-picks tail and time) · `rtRemove {a, b, n, model?}` · `draft {hub, max?, preview?}` (optional auto-draft from a hub with idle aircraft; `preview:true` changes nothing and returns `preview: {hub, routes:[{a,b,d,daily,types:[{model,name,daily}]}], aircraft, idle:[{model,name,n}]}`; a real draft returns the same under `drafted` and can be undone) · `dividend {amount}` (owner; pays cash out, at most cash less four months of costs; counts in the index) · `draftUndo` (removes the last draft's routes, idles its aircraft, hands back founding slots and rights; until a timetable changes or the month runs; `me.draftUndo = {hub, n}`)
Routes: `routeOpen {a, b, reg?:[{model:'R19'|'R34'|'R50'|'R76', freq}]}` · `routeSet {routeId|ids, pL?, pB?, auto?, lfRule?, reg?}` · `routeClose {routeId|ids}`
Stations: `station {ap, kind:'station'|'focus'|'hub'|'close'}` · `banks {ap, times:[local minutes] | preset:n}` · `align {ap, perSlot?, window?}` · `alignUndo` (restores the timetables the last align changed; `me.alignUndo` says if one is available) · `clearHolds {ap?}` · `gates {ap, req}` · `lounge {ap, seats}`
Fleet: `order {model, qty, finance:'cash'|'loan'|'lease'}` · `orderCancel {orderId}` · `offer {listingId, mode:'buy'|'lease', amount, finance, term}` · `offerCancel {listingId}` · `standingAdd {model, maxAge, maxPrice, qty, mode, finance}` · `standingDel {id}` · `sell {planeIds, how:'dealer'|'list', ask?}` · `unlist {listingId}` · `returnLease {planeIds}` · `slb {planeIds}` · `flag {planeIds, retireAtCheck?, returnAtEnd?}` · `hushkit {planeIds}` · `cfg {model | planeIds, cfg: presetId | {F,J,W,Y,dense}}`
Policies (numbers, not tiers): `policy {key, value}` with keys `turnNB, turnWB, restrict, mealHrs, drinks, crew, ife, bagFee, maintPct, ffpPct, pricePos, premiumGen, regionalOwned, deputies.pricing|lfRule|leaseRenew|growth|fleet|solvency` · `hedge {pct, months}`
Finance: `borrow {amount}` · `repay {loanId, amount}` · `issue {pct}`
People: `labor {group:'pilots'|'staff', raise, term, ps, scope, prod}` (numeric offer; the union signs or rejects with a hint)
Commercial: `card {option}` · `allianceLeave` · `codeshare {with, end?}`
Docket: `bid {lotId, price, qty}` · `bidCancel {lotId}`
Trades: `tradeOffer {to, give:{cash, slots:{ap:n}, rights:{}, gates:{}, planes:[ids], routes:[ids]}, get:{…}, note}` · `tradeAccept {id}` · `tradeDecline {id}`
Other: `ready {on}` · `holiday {on}` · `inboxClear` · `member {user, role|kick}`

## Money and units
All money is nominal dollars of the game date. Distances in statute miles; `stat.lf` is 0–1; route `freq` is weekly round trips; fares `pL`/`pB` are multipliers of the reference fares (`stat.fareL`/`fareB` are the dollar fares).


Fees and style: `policy {key, value}` also takes `seatFee` (0–40), `carryOnFee` (0–50) and `onboard` (0–12, price of food and drink sold on board), all 2020 dollars like `bagFee`. `static.fees[key] = {label, take, kL, kB, svc, soft}`; `me.feeInfo = {norms, era, perPax}`. `me.style = {score, label, parts:[{k,label,w,v,note}]}` and every `airlines[]` entry carries `style {score, label}` and `unit {casm, rasm, yield, fare, stage, lf, anc, months}` (twelve months; null before the first flights). `static.airports[].fit = {trunk, local, startup, trunkWhy, localWhy, startupWhy}`.


## Site administration (administrators only; 403 otherwise)

| Endpoint | |
|---|---|
| `GET /api/admin` | `{server: {uptime, rss, heap, node, store, online, adminEnv}, users: [{id, name, created, seen, admin: 'env'\|'granted'\|'first'\|null, disabled, sessions, games: [{game, name, role}], you}], games: [{id, name, code, phase, date, t, over, paused, started, busy, turnMode, tickMinutes, lateJoin, nextTickAt, lastTurnMs, updated, host: {id, name}, members, online, adminIn, airlines: [{id, name, code, color, ctry, dead, holiday, away, fleet, idx, members: [{user, name, role}]}]}], log: [{at, by, text}]}` |
| `POST /api/admin/user` | `{id, op}` with op `resetPassword` (returns `password` once; signs the account out), `signOut`, `disable`, `enable`, `admin` + `on`, `delete` |
| `POST /api/admin/game` | `{id, op}` with op `join`, `pause`, `resume`, `advance` + `n` (1–24), `setHost` + `user`, `holiday` + `airline`, `on`, `removeMember` + `airline`, `user`, `delete` + `confirm` (the game's exact name) |

`/api/me`, `/api/login` and `/api/register` also return `user.admin`. A disabled account's sessions stop working and it cannot sign in.
