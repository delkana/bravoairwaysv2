# Bravo Airways v2 — Game Review 07 (the whole game after the round-6 fixes: spares, renewal, draft preview, seasons, tooltips)

Reviewed: `docs/DESIGN.md` rev 4 with the three "after outside review" sections and §15.1,
`docs/API.md`, `README.md`, `client/README.md`, review 06, the engine (`server/sim`, read in full
except `booking.js`, `cabins.js`, `econ.js`, `events.js`, `world.js`), `server/index.js`,
`server/store.js`, the tools, and the client as it runs in a browser.

Scale as before: 5 mediocre, 6 decent with real problems, 7 good, 8 very good and ready for this
friend group with only minor issues, 9 exceptional. The owner's target is above 8.5.

Two notes on method.
- **The code changed while I reviewed it.** `server/index.js` (21:44 and 21:59), `server/sim/world.js`
  (21:50), `server/sim/sched.js` and `booking.js` (21:59) and a new `client/js/spell.js` were saved
  during the session, and the test suite grew from 11 to 13 tests. Line numbers below were re-read
  at 22:00 from the files as they stood then. The balance runs and probes ran between 21:30 and
  21:55; the last `npm test` (13 of 13) ran at 22:00.
- **Scripted results are auto-play.** Unless I say otherwise an airline is founded, drafted from
  its headquarters with the game's own draft, and left to the default deputies. That measures the
  floor a new or absent player stands on, not what a good player can reach.

## 0. What I could and could not verify

**Played in a browser** (the desktop app's browser pane against my own server on port 3577 with an
empty data folder; ports 3000 and 3404 were never written to — I sent port 3000 one `GET /healthz`):
- Register → create an End-turn game → the founding wizard (US, Minneapolis, trunk, Douglas
  fleet) → Home's "Getting off the ground" → make MSP a hub → schedule one tail by hand in the tail
  editor → draft preview → apply the draft → Schedule (banks, waves, gates-in-use, Gantt) → Fleet
  (by-type table, spares stepper, **Free up a spare** with its confirmation) → Fleet › Market (a
  used-aircraft offer with a loan, **Compare types** with group chips, a new-aircraft order) →
  Cabins → Commercial › Pricing → End month → Advance 3 and Advance 12 with confirmation → Home
  ("Why am I losing money?", "Needs you", suggestions, P&L) → Finance → Industry › Docket (a sealed
  bid on an O'Hare slot, won two months later) → Routes → People (a labor offer, signed) →
  Industry › News front page → Game › Handbook → the bulk replacement dialog → light theme →
  IATA/ICAO toggle → 375 px on twelve screens. Nineteen game months in all. No console errors.
- Screenshots worked for most of the session (two timed out); every screen named above was seen
  as a picture at least once except Markets, the Handbook body below the fold and Book a flight.

**Run as code:** `npm test` (11 of 11 at 21:30, 13 of 13 at 22:00); `npm run campaign` (51 years ×
6, passes); `tools/balance.mjs` for 10 years × 10, 51 years × 10 with `--assert`, and 1995 / 2005 /
2015 starts; `tools/probe.mjs 4 6`; and my own scripts (kept outside the repository, importing the
engine by file URL) for: monthly demand against seats with deputies off and on; seasons; a 114-case
and a 50-case draft sweep (38 home cities × 3 airline types, then every preset at five cities),
each run for three years; a 26-setting lever sweep for 1981 and 2010 (two seeds) and for Toronto;
growth and loyalty strategies over 10 years; labor (asks, what a rejection reveals, seven
strategies over six years, 40 seeds of "offer the union its own ask"); every review-06 item; the
growth and load-factor deputies with idle aircraft; night departures in drafted timetables;
airports not yet open; Essential Air Service, regional feed, an alliance seat; away mode; a
3,305-case malformed-input sweep; ten airlines × 120 aircraft.

**Against my own server over HTTP and WebSocket:** a second and third account, join by code
mid-game, founding as a late joiner, membership checks, concurrent end-turn, 22 malformed requests,
compression of each asset, host rewind, a switch to clock mode with one-minute months, a hard kill
of the process during clock mode and a restart 75 seconds later.

**Not exercised through the UI:** a player trade, a codeshare, joining as co-manager, standing buy
orders, lounges, fuel hedging, the route planner form, the globe's drag and zoom (it rendered and
re-labelled in ICAO; review 06 tested the gestures), Book a flight (out of scope; it loaded at
375 px without an error). **Not verified at all:** Postgres, a Railway deploy, the clock over real
hours or days, ten simultaneous humans, a human-played campaign past 1982, pinch zoom. I did not
open the demo games on port 3000.

---

## 1. Scores

| # | Category | R06 | **R07** | One-line reason |
|---|---|---|---|---|
| 1 | Fit to the brief and later instructions | 8.7 | **9.0** | Everything the brief names now exists and works when clicked: spares as a setting, bulk replacement, a renewal deputy, draft preview and undo, group chips, tooltips and a live glossary, a newspaper. What is left is quality, not absence: "balanced for the player count" is not yet true for trunks, and Essential Air Service loses money by construction. |
| 2 | Fun / quality of decisions | 7.6 | **7.8** | Bag fees and maintenance now have interior answers and the labor hint no longer hands over the number. But at a US hub the best price is still the cap, loyalty and meals are still "less is better", labor has no upside, and the default trunk bleeds for a year and a half whatever the player presses. |
| 3 | Balance | 6.7 | **7.0** | Ten of ten scripted airlines are profitable through the 1980s and 8 of 10 reach 2031 (was 2). The spread moved rather than closed: in a four-airline world a trunk is the weakest start (median year-3 margin 0.0%, 14 of 30 cities losing, 8 at index 8 or less) against 5.0% for a local and 10.7% for a startup, and the same trunk does three times better in a ten-airline world than alone. |
| 4 | Realism / industry credibility | 7.8 | **7.9** | Seasons now show in load factors (4–13 points) where seats are not sold out, airports open on their dates, bag fees follow the era. Against that: July earns less than June, the drafted trunk flies short hops at 01:00–03:00, loyalty programmes lose money all through the 1980s, and a union asks a profitable trunk for 0.5%. |
| 5 | Manageability | 7.7 | **8.1** | The fleet tools are the round's real gain and they are good. The automation still stops short where it matters: the growth deputy cannot open a route to any large hub, the load-factor deputy will not use an idle aircraft of a different type, and the advisor offers flights no aircraft can fly. |
| 6 | Multiplayer & pacing | 7.7 | **7.8** | Clock, pause, rewind, restart after a kill and late joining all behaved. A per-airline webhook exists on the server but no screen sets it; a player who looks daily but gives no order is declared away after two days and has aircraft bought and sold for him; one request can stop the server for everyone. |
| 7 | UI and data visualisation as built | 8.4 | **8.7** | Dense, consistent, explained. The by-type fleet table, the hub timeline, Compare types, the tooltip layer and the handbook with this game's own numbers are better than most commercial tycoon games. Small wording errors and one phone overflow. |
| 8 | Technical quality and risk | 7.5 | **7.6** | 13 tests and a campaign assertion; every round-6 reproduction holds; a hard kill lost nothing I could see; ten airlines × 120 aircraft run a month in 0.1–1.7 s. One unbounded number in the planner takes the process down, the server now imports a client file to boot, and the malformed-input picture is unchanged. |
| | **OVERALL** | **7.8** | **8.0** | A clear step, mostly in tools and interface. It is now a very good game with a specific list between it and 8.5: the trunk start, three gaps in the deputies, and a handful of levers that are still not choices. |

---

## 2. Verdict in short

**What improved.** Seven of review 06's ten must-fix items are fixed and the other three are partly fixed. Spares, bulk
replacement, fleet renewal and the draft preview are not stubs: each did what its tooltip said the
first time I used it. Bag fees went from "pays in 1981, loses in 2010" to the reverse. Startups
founded in 1995 and 2015 no longer die under deputies. The scripted 51-year runs end with 4 of 6
and 8 of 10 airlines alive. The interface explains itself everywhere I pointed.

**What stands between this build and 8.5.**
1. **The trunk start.** The class most players will pick first is the weakest under the game's own
   draft and deputies, by a wide margin in small games, and part of the cause is the draft itself
   (it banks a 40-departure hub six times and runs DC-9s at two in the morning).
2. **The deputies stop one step short** in three places (sections 4 N2–N4), which is what a 2-hour
   clock leans on.
3. **Several levers are still not choices** at a sold-out hub: price position, loyalty spend,
   meals, fare restrictions, labor, Essential Air Service, regional feed.
4. **One request can crash the server** (N1). It is a one-line fix and must be made before anyone
   outside the owner is given the address.

---

## 3. Review-06 items: fixed, partly, or not

### Must-fix list (review 06 §9)

| # | Item | Result | Evidence (run today) |
|---|---|---|---|
| 1 | **N1** offers on stale listings vanish | **Fixed** | Local carrier, four offers at the asking price on listings with `firmT ≤ t` and `expT = t + 1`: 4 of 4 delivered with an inbox line ("Bought a 5-year-old Fokker F28 … for $4.2M"). `actions.js:436` extends the listing; `market.js:59` no longer expires one with offers. In the browser: offer placed in January, aircraft in the fleet in February. |
| 2 | **N3** advisor "Add" ignores slots and rights | **Fixed; a sibling remains** | Toronto trunk, every "Add" applied for 18 months: 0 months with slots or rights overdrawn; 30 suggestions arrived as "… is turning passengers away — needs a slot at ORD" with a docket link instead. Remaining: "Add" still does not check that any aircraft has room in its day (new item N4). |
| 3 | **N4** load-factor deputy blocked at gate-constrained hubs | **Fixed in `roomFor`; the same test survives in the growth deputy** | With six extra idle aircraft over three years: Denver 17 adds (was 0), Atlanta 19, Dallas 16, none idle at the end. The growth deputy still carries the old test (`deputies.js:71`) — new item N2. |
| 4 | **N2** Canadian tail numbers | **Fixed** | 612 registrations, 612 distinct (`market.js:16–17`). |
| 5 | **N5** unspared heavy check billed as a schedule cut | **Fixed** | No severance line and pilot morale 59.8 → 59.7 across the check month. |
| 6 | **N6** rewind skips the checks; save-migration hook | **Mostly fixed** | Rewind now checks the schema and reconciles the airport list (`index.js:236–240`); rewinding my game to January 1982 worked and left it paused. `upgradeGame()` fills new fields at boot. Remainders: rewind does not call `upgradeGame` on the snapshot and refuses any snapshot from an older schema, so the first schema bump makes every earlier January unreachable; two airlines founded after the snapshot disappear on rewind with no warning to their owners. |
| 7 | Per-player notification | **Partly** | The server has it: action `notify {webhook}` (`actions.js:607`) and `notifyAirlines` (`index.js:193`). No client file contains the word `notify` or sets an airline webhook, so no player can turn it on. |
| 8 | **B1** bids capped at 1.5× appraisal | **Fixed** | A $400M ask is stored as 1.50× appraisal; bids at 3×, 1.6× and 1.51× are refused, 1.5× accepted. A trade of one aircraft for $30M goes to host review with the guard on. With the guard off — the default in the create-game form — the same trade completes ($38.2M → $8.2M). That is the host's choice; say so beside the switch. |
| 9 | **B3** heavy-check alert timing | **Half** | The alert now appears in the month that decides it ("goes into heavy check when this month runs and no spare … is free", `view.js:94`). The false alert the month after is still there: in May 1981 my "Needs you" said N118NS "is out of service … its flights are cancelled this month" when it was back in service (status is reset inside the next turn, `market.js:263`; the alert is built before it, `view.js:93`). |
| 10 | Tests for the fixes | **Done** | 13 tests including spares, registrations, market bounds, the international floor, fare ladders, draft preview and undo; `npm run campaign` fails below 50% survival, above 2 s a month or on a non-finite number. |

### Tune-later list

| Item | Result | Evidence |
|---|---|---|
| Demand against seats, visible seasons, the constant +30% fare (D1) | **Partly** | Seasons show where seats are not sold out (table 6.3). At Atlanta with fares fixed at 1.00× demand is still 1.57–2.18 times the sellable seats in every month (review 06: 1.41–1.81) and 15–17 of 18 routes are over the ceiling all year. With the pricing deputy the median leisure fare is 1.30× in all twelve months of 1986. |
| Fleet-renewal deputy; a harness that fails on survival (D3) | **Done** | `renewalDeputy` (`deputies.js:98`) replaced, bid and ordered as described; 51 × 6: 4 alive, 51 × 10: 8 alive. |
| Canadian trunk; late joiners not always startups (D2) | **Partly** | Toronto trunk now +2.5% to +8.9% in year 3 across presets. Every other Canadian headquarters still leaves 2–9 of 12 trunk aircraft idle after the draft and 6 of 8 lose money. The server lets a late joiner found a local carrier (`state.js:106–107`); the wizard still says "Late joiners found startups". |
| Bag fees by era, labor hints, bank economics (D4) | **Bag fees fixed; labor changed, not fixed; banks worse** | Tables 6.5 and 6.6; item N5 for banks. |
| Previews for draft and align; bulk replacement; multi-route add (U1, D5) | **Draft and bulk done** | Align has an undo and no preview; multi-route add not built. |
| Docket: hide unopened airports; fewer lots | **First done, second not** | No lot at an unopened airport in 1984; Pudong refused until January 1999 by route, tail, round trip and planner alike. 133 lots for one US airline in 1981 (74 of them Essential Air Service), 248 with both flags in 1984. |
| Compress static files; rate-limit `/suggest`; shared cache | **Partly** | Client files are gzipped. `/vendor/*` is skipped (`index.js:257`): `world-50m.json` 739 KB, `us-states.json` 112 KB and the libraries still go out uncompressed. `/suggest` has no limit. The cache is keyed by size, so Home (8) and the growth deputy (6) still do not share it. |
| Remaining malformed-input throws; pinch zoom; zoom to selection | **Unchanged / not tested** | 3,305 cases: 170 throw a 500 with state unchanged (twelve paths, all "an array was expected": `planeIds:'x'`, `chain:null`, `reg:'x'`, `give:null`, `policy ife` with no value); 22 leave a non-finite number or a string in the same five places as before (`standing.maxPrice`, an offer's `term`, a bid's `price` from `"1e999"`, `deputies.growth`, a station's `perSlot`). The month still runs afterwards. |

---

## 4. Defects review 06 did not list

Each was reproduced on the files as they stood at the time stated in the introduction.

**N1. One planner request stops the server for every game.**
*Where.* `advisor.js:54` rounds the requested frequency without an upper bound; `ops.js:62` then
builds one pair of flight objects per daily round trip; `index.js:159` exposes it.
*Reproduction.* As any signed-in member with an airline:
`POST /api/g/<id>/plan {"a":"DTW","b":"ORD","lines":[{"model":"B732","freq":1e9}]}`. My server ran
to a 4 GB heap and died with "JavaScript heap out of memory" (exit 134). In-process the cost is
linear: 700,000 weekly round trips 174 ms and 58 MB, 7,000,000 1.7 s and 656 MB.
*Why it matters.* Registration is open, so anyone who has the address can do it. `railway.json`
restarts on failure five times and then stays down. The planner form clamps at 140, so this needs
a hand-made request.
*Fix.* Clamp `freq` to 140 and `lines` to a handful in `planRoute`, as `routeSet` already does.

**N2. The growth deputy cannot open a route to a gate-constrained airport.**
*Where.* `deputies.js:71` asks for a spare gate already held at the destination — the test
review 06 had removed from `roomFor`.
*Reproduction.* Five extra idle aircraft, growth deputy on, three years, counting the advisor's
profitable new-route ideas and why each was skipped: Denver local 13 of 13 "no spare gate held",
1 route opened; Atlanta trunk 19 of 19, 0 opened; Phoenix local 10 of 10, 1 opened; Toronto trunk
not blocked, 2 opened.
*Why it matters.* Every worthwhile destination from a US hub is a large hub. It is also why the
scripted Denver and Phoenix airlines fly 8 routes in 1981 and 8 routes in 2031.
*Fix.* Call `roomFor` here too.

**N3. The load-factor deputy leaves idle aircraft on the ground if they are a different type.**
*Where.* `deputies.js:45` adds only with the type that already flies the route most.
*Reproduction.* Atlanta trunk; my script leased one more aircraft of a family it already flew
whenever fewer than two were idle, 747s among them. December 1982 to December 1986: two to four
747s idle throughout, 10–15 routes over the ceiling and
profitable, room at both ends on all but one (Atlanta–Orlando at 3.25 times its seats). In the
browser my MD-82 was delivered in July 1982 and sat idle while Home listed ten "Add a daily
flight" ideas.
*Fix.* Fall back to the smallest idle type that fits the route, as `rtAdd` with no model does.

**N4. The advisor offers "Add a daily flight" when no aircraft has room.**
*Where.* `advisor.js:121` checks slots and rights (`:105–112`) but not aircraft time.
*Reproduction.* My Minneapolis trunk from April 1981 to August 1982: six to ten standing "Add"
cards ("Load factor 74% with 293% of demand turned away") with every aircraft at 10–14 hours a
day. The load-factor deputy, which reads the same condition, added three flights in sixteen months.
*Fix.* Try the add on a clone, or say "needs another aircraft" and link to the market.

**N5. The draft's six automatic banks make a small trunk hub worse and run it through the night.**
*Where.* `state.js:219` gives every trunk hub six banks, `state.js:300` aligns to them;
`sched.js:119` stops a rotation at 01:15 before alignment, and alignment then adds holds with only
the 24-hour test behind it (`sched.js:236`).
*Reproduction.* Drafted networks: Atlanta 14 of 78 daily flights leave between 00:00 and 05:00 on
short and medium stages (Tampa–Atlanta 01:38), 9 of 15 aircraft on days of 18 hours or more, 20
aircraft-hours a day of holds; Dallas 10 of 80; O'Hare 15 of 82 (O'Hare–Milwaukee 01:14,
Milwaukee–O'Hare 02:33). Locals and startups, which are not banked: none. In the browser the tail
I had scheduled by hand (MSP–ORD–MSP–DEN–MSP, home by 15:03) came back from the draft with 136
and 41 minutes of holds and two more rotations ending at 03:56.
Clearing the banks and holds after the draft, same seed, Atlanta: year-1 margin −5.7% → −0.8%,
year-3 3.6% → 5.6%, index after three years 82 → 236. Connecting share of passengers 60% both
ways.
*Why it matters.* "Auto-bank at hubs" is in the brief as a help. As drafted it costs the trunk
about five points of margin in its first year.
*Fix.* Do not bank a hub under about 80 daily departures by default; give alignment the same
late-night limit as `addRoundTrip`; never retime a tail the player built by hand without saying so.

**N6. The union rejects its own ask.**
*Where.* `labor.js:27` sets the bottom line at half the ask, `:33` adds a hidden ±1.5 points, and
`:17` floors the ask at 0.5% for any airline not losing 3%.
*Reproduction.* Forty games, Dallas trunk, first pilot opening: the People screen shows "The
union's opening position: 0.5%"; an offer of exactly that for 48 months with nothing else is
rejected in 18 of 40 ("Their negotiators say a deal is close").
*Related, same file.* Each rejection costs 3 morale at once (`:47`) with no pause between offers,
so five quick tries cost 15 points; raising the offer half a point at a time took 9–14 rejections
and ended 2.3–3.9 points above the original bottom line.
*Fix.* `need = min(need, ask)`; one offer per group per month.

**N7. An Essential Air Service contract loses money at its own ceiling, and the 1981 flow cap
cancels it.**
*Where.* `docket.js:46–54` (ceiling), `docket.js:138` (the service set up for the winner),
`docket.js:184` (the 12-a-week test, taken after airport limits), `ops.js:177` (event caps).
*Reproduction.* Denver local bids the ceiling on North Platte and Scottsbluff in February 1981
and wins both: subsidy $29K and $14K a month; the automatic 14-a-week service loses $88K and $73K
a month before subsidy. In July the controllers' strike caps Denver at 78%, the service counts as
10.9 a week, and from August each town forfeits its subsidy and pays three months' worth; both
contracts are "terminated for non-performance" in October (in a first run with Dodge City added,
all three were gone within fourteen months). The player did nothing.
*Why it matters.* 74 of the 133 lots on a new player's docket are these.
*Fix.* Compute the ceiling with `rowEconomics` on the service the winner is actually given; test
compliance on scheduled, not capped, frequency.

**N8. Looking is not counted as being there.**
*Where.* `turn.js:45` (24 months since the last *action*), `deputies.js:99` (away ⇒ renewal at
26 years), `view.js:88` (a view sets `lastSeen`, which nothing reads).
*Reproduction.* Clock game, a player who opens the game every month and gives no order: marked
away in month 25 (2.1 real days); "Fleet renewal: bid on a 9-year-old 737-200 to replace N101LJ;
ordered a new 737-200 …", then "… took over from N101LJ, sold for $505K".
*Fix.* Use `lastSeen`, or ask on the next visit.

**N9. The tail editor drops the base when it is typed mid-chain.**
*Reproduction.* Network › tail N101NS, base MSP, type `ORD` Enter `MSP` Enter `DEN` Enter `MSP`
Enter. The chain reads MSP → ORD → DEN with "This timetable does not return to its base MSP".
The **↩ Return to MSP** button is the only way to add the base; nothing says the typed code was
ignored.

**N10. The server needs a client file to start.**
*Where.* `index.js:19` imports `../client/js/spell.js`.
*Seen.* At 21:52 that file was half-saved and `node server/index.js` exited with a syntax error.
A browser-only file should not be able to stop the game server; move the shared table under
`server/` or a `shared/` folder covered by the tests.

**Smaller, each seen.**
- "Five leased DC-9-10s" gives four (`params.js:68`).
- Commercial › Pricing says the deputy "adds 3% a month" on full flights; the code adds 2%
  (`commercial.js:62`, `deputies.js:171`). People says the ask includes "half the gap to the
  industry's pay"; above the norm the code uses 0.22 (`labor.js:16`).
- A suggestion card gives two monthly figures for one idea ("would add about 155K a month" and
  "≈ +$109K/mo").
- A draft preview at an already-busy airline reads "would open 4 routes from CLT with 0 aircraft".
- The draft keeps no spare in a 15-aircraft fleet (`state.js:238` rounds 0.45 to 0) although its
  text promises "a spare or two"; the next screen warns "No spare for DC-9-30, DC-9-50, DC-10-10,
  DC-10-30".
- "Connections / week" and the hub's flow table count pairs nobody would fly (New York–Boston and
  Atlanta–Orlando through Minneapolis); the demand model rightly ignores them.
- Undoing a draft in the lobby resets industry strength in every airline's markets
  (`actions.js:405`): up to 0.33 on a rival's market; an Atlanta trunk's first year went from
  −$0.5M to −$0.9M because a rival pressed undo and drafted again.
- Honolulu, Anchorage, Halifax and Winnipeg headquarters put 2–5 of 12–15 trunk aircraft to work
  and lose from 38% to well over 100% of revenue; the wizard shows market size and
  "gate-constrained" but not this.
- Each further late joiner enters at half the weakest index, including earlier late joiners
  (14, then 6).
- Schedule scrolls sideways at 375 px (441 px wide); the header uses a third of a phone screen.
- The headquarters list still quotes present-day traffic in 1981 (review 06).
- The Gazette parks Braniff at Love Field.

---

## 5. The remaining problems, ranked

1. **N1** — one request, every game down.
2. **The trunk start** (N5, and table 6.2). Thirty US cities, four-airline world, Boeing preset,
   three years: median year-3 margin 0.0%, 14 losing, index 8 or less (cash $0–6M) at Miami, Las
   Vegas, Orlando, Salt Lake City, Charlotte, Tampa, JFK and San Diego. A local at the same
   thirty: 5.0%, 3 losing. A startup: 10.7%, 3 losing. My own Minneapolis trunk, played as a new
   player would (draft, one spare, one used DC-9, one slot): −$24.4M on $419M in 19 months,
   index 100 → 28, credit CC; the "Why am I losing money?" card ends "None of the big cost lines
   is out of line". The same Atlanta trunk scores index 52 alone in the world, 82 with three
   rivals and 190 with nine.
3. **N2, N3, N4, N8 and the per-airline webhook** — the automation a 2-hour clock depends on.
4. **Demand against seats at US hubs (old D1).** Unchanged where it was worst. With demand at
   1.3–2.2 times the seats, anything that attracts travellers is worth nothing and anything that
   saves money is right: price position 1.25 is the best 1981 setting (+$43M over five years),
   fare restrictions at maximum, meals off (+$11M), loyalty off (a 1.5% programme costs $46M over
   the decade, $35M with a card), and four regional feeder routes at Dallas cost $3.3M a year,
   as the planner said they would. At Toronto, where demand is 0.85–1.1 times the seats, the same
   levers have interior optima.
5. **Labor (N6).** Six years, Dallas trunk: default negotiators $90.6M net; meet the ask +$0.6M;
   half the ask plus 1.5 points −$0.2M; a productivity step −$0.2M; 20% profit sharing −$12.7M;
   feeling for the number −$76M; stonewalling −$62M. There is nothing to win and a lot to lose,
   so the right play is never to open the screen.
6. **N7** — Essential Air Service.
7. **Late-game shape.** In 2031 the larger scripted survivors hold $0.8–7.6B in cash, 1.4 to 3
   years of revenue (Dallas trunk $7.3B on $4.5B, Calgary local $4.6B on $1.5B). Nothing in the game asks for it.
8. **Half-fixed items from review 06**: the false out-of-service alert, vendor files uncompressed,
   snapshots that a schema bump will orphan, 133–248 docket lots.
9. **N9, N10 and the wording errors.**

---

## 6. Numbers

### 6.1 Ten airlines, 1981–1990 (historical; deputies, growth and renewal on, plus the harness's buyer)

| Airline | Type, flag, base | 1982 | 1985 | 1988 | 1990 | Cash 1990 | Fleet 1981 → 1990 | Decade index | Points |
|---|---|---|---|---|---|---|---|---|---|
| Douglas Trunk | trunk, US, Dallas | 2.2% | 9.9% | 12.0% | 7.6% | $399M | 15 → 20 | 1,425 | 7.5 |
| Local Jet | local, US, Denver | 5.1% | 11.5% | 13.9% | 9.0% | $182M | 8 → 16 | 1,973 | 7 |
| Western Can | local, Canada, Calgary | 9.0% | 6.0% | 12.5% | 5.8% | $195M | 5 → 22 | 1,791 | 6.5 |
| Trunk Air | trunk, US, Atlanta | −2.5% | 6.0% | 10.6% | 6.8% | $279M | 15 → 19 | 1,014 | 6 |
| Seven Three | local, US, Phoenix | 6.0% | 10.9% | 13.1% | 8.5% | $173M | 7 → 13 | 1,584 | 4.5 |
| TriStar Lines | trunk, US, O'Hare | −0.3% | 7.5% | 9.5% | 3.2% | $244M | 15 → 20 | 938 | 4.5 |
| Maple Air | trunk, Canada, Toronto | 0.1% | 4.5% | 6.1% | 0.8% | $139M | 12 → 23 | 394 | 1.5 |
| Cheap Seats | startup, US, Baltimore | 12.0% | 13.4% | 14.1% | 9.1% | $76M | 4 → 9 | 726 | 1.5 |
| Startup Air | startup, US, Midway | 3.8% | 0.5% | 6.7% | 1.4% | $26M | 3 → 7 | 267 | 1 |
| Sun Startup | startup, US, Las Vegas | 2.1% | 2.3% | 9.1% | 6.1% | $40M | 2 → 5 | 361 | 1 |

From 1982 on the worst year anyone has is −2.5%, and nobody fails. Against review 06: Calgary 538 → 1,791, Las Vegas
15 → 361, Toronto 124 → 394. Slowest month 360 ms; state 1.6 MB.

### 6.2 Where and what you start (four-airline world, draft and default deputies, three years, one seed a city)

| Flag, type | Cities | Year-3 margin: lowest / quartile / median / quartile / highest | Losing in year 3 | Index after 3 years (median) |
|---|---|---|---|---|
| US trunk (Boeing) | 30 | −385% / −5.2% / 0.0% / 1.7% / 7.7% | 14 | 47 |
| US local (DC-9) | 30 | very large loss at HNL, ANC / 3.7% / 5.0% / 7.3% / 9.7% | 3 | 238 |
| US startup (737) | 30 | very large loss at HNL, ANC / 5.7% / 10.7% / 11.8% / 13.9% | 3 | 268 |
| Canadian trunk | 8 | −127% / −17.8% / −3.8% / 1.4% / 8.9% | 6 | 55 |
| Canadian local | 8 | −3.8% / 4.6% / 6.1% / 14.5% / 15.2% | 1 | 290 |
| Canadian startup | 8 | −77.9% / 3.8% / 10.5% / 13.0% / 14.5% | 2 | 184 |

Samples (trunk / local / startup index after three years): Atlanta 82 / 292 / 350; Dallas 75 /
398 / 343; Denver 48 / 375 / 308; Los Angeles 56 / 341 / 295; JFK 8 / 29 / 93; Miami 5 / 229 /
123; Orlando 5 / 231 / 298; Toronto 321 / 833 / 320; Vancouver 44 / 290 / 184. By preset at
Atlanta: Boeing 82, Douglas 214, TriStar 131, Airbus 193. 164 drafts: the preview never changed
anything and always matched what was then applied; undo always restored routes, timetables,
stations, slots and rights; 8 of the 114 first-preset drafts came back with a slot or gate
warning, all at JFK, LaGuardia, O'Hare and National.

### 6.3 Seasons (six airlines, deputies on, 1986, calm events)

| Airline | Demand ÷ sellable seats, low–high month | Load factor, low–high | Passengers Jul ÷ Jan | Revenue Jul ÷ Jan | Median leisure fare |
|---|---|---|---|---|---|
| Atlanta trunk | not captured; 12–16 of 18 routes over the ceiling every month | 68–72% | 1.04 | 0.96 | 1.30× every month |
| Denver local | 0.94–1.15 | 75–80% | 1.05 | 0.99 | 1.19–1.30× |
| Dallas trunk | 0.99–1.22 | 70–74% | 1.05 | 0.98 | 1.15–1.30× |
| Midway startup | 0.71–0.89 | 58–69% | 1.14 | 1.06 | 0.95× |
| Toronto trunk | 0.83–1.11 | 62–75% | 1.18 | 1.04 | 1.04–1.10× |
| Calgary local | 0.77–1.09 | 65–78% | 1.23 | 1.07 | 1.05–1.10× |

In five of the six July revenue is below June's (Atlanta $27.7M → $26.1M, Dallas $32.6M →
$31.0M; only the startup's rises, $3.5M → $3.6M):
business travel falls 8–13% in July and August in the season table and the deputy does not price
by month. DESIGN §15.1's "July revenue runs 10–20% above January" is met by some airlines in
1983–84 (1.01–1.17 in my runs, 1.04–1.17 in `tools/probe.mjs`), when fares are also climbing from
the regulated cap, and by none in 1986. Deputies off, fares at 1.00×, 1983:
Atlanta 1.57–2.18, Denver 1.29–1.79, Midway 0.67–0.92, Toronto 0.96–1.30.

### 6.4 Era starts (four airlines, fresh fleets, five years, net margin by year)

| Start | Trunk, Atlanta | Local, Denver | Startup, Midway | Trunk, Toronto |
|---|---|---|---|---|
| 1995 | 8.3, 9.7, 9.2, 9.2, 9.1% | 14.9 → 9.5% | 9.9, 8.5, 8.4, 6.6, 1.0% | 10.2 → 8.5% |
| 2005 | −2.8, −2.1, −2.0, −6.4, 6.4% | 1.3, 2.0, −1.7, −4.3, 4.0% | −18.0, −21.5, −19.7, −25.0, −13.0% | 2.3, 3.3, −0.1, −4.8, 4.9% |
| 2015 | 10.6, 13.6, 10.7, 9.0, 11.2% | 11.7 → 9.1% | 2.7, 2.3, 0.6, −6.5, −4.4% | 11.3 → 11.5% |

Review 06 had the startup at −14% to −46% in all three. 2005 is still not survivable for it.

### 6.5 Lever sweep (trunk, three-airline field, five-year net against baseline; two seeds for Atlanta)

| Lever | Atlanta 1981 (baseline $40M / $45M) | Atlanta 2010 (baseline $105M / $110M) | Toronto 1981 (baseline $52M) |
|---|---|---|---|
| Price position 0.85 / 0.95 / 1.10 / 1.15 / 1.25 | −$85M / −$19M / +$32M / +$39M / **+$43M** | −$109M / −$29M / +$43M / **+$51M** / +$46M | −$25M / −$6M / **+$2M** / −$0.5M / −$2M |
| Bag fee $15 / $30 / $45 / $60 | −$24M / −$91M / −$227M / failed | +$18M / **+$32M** / +$26M / +$13M | −$54M / −$157M / −$223M / failed |
| Maintenance 80 / 90 / 110 / 125% | −$3M / −$2M / −$10M / −$24M | −$27M / −$13M / −$6M / −$15M | −$10M / −$5M / −$4M / −$10M |
| Fare restrictions 0 / 0.5 / 1 | −$40M / −$15M / +$0.4M | −$86M / −$40M / +$10M | −$13M / **+$1M** / −$1M |
| Narrowbody turn 25 / 35 / 60 min | +$4M / +$0.5M / −$29M | −$34M / +$9M / −$57M | −$20M / −$4M / −$10M |
| Loyalty 1.5% / 3% (no card) | −$46M (10 yr) | −$28M / −$64M | — |
| Cabin crew 1.0 / 1.8 per 50 seats | −$5M / −$5M | −$11M / −$1M | −$3M / 0 |
| Meals never / on every flight | **+$11M** / −$16M | **+$11M** / −$11M | −$5M / −$12M |

Review 06's bag-fee row was +$14M / −$150M in 1981 and −$108M / −$202M in 2010.

### 6.6 Labor

| First pilot opening | Trailing margin | Ask shown | True bottom line |
|---|---|---|---|
| Atlanta trunk | −0.9% | 0.50% | 0.19% |
| Atlanta trunk priced at 0.80× | −10.5% | −7.61% | −6.15% |
| Denver local | 7.7% | 5.98% | 2.76% |
| Toronto trunk | 3.5% | 0.82% | −0.65% |
| Dallas trunk priced at 1.25× | 3.0% | 0.52% | 0.51% |

A rejection now says only "far apart / some way apart / close" and review 06's "something near
0.5% would settle it" is gone. The six-year values are in section 5, item 5.

### 6.7 Long runs, scale and server

- 51 years × 6: four alive (Midway startup fails 2001–05, Toronto trunk 2005–10). Slowest month
  241 ms; state 2.9 MB.
- 51 years × 10: eight alive (Midway startup by 2010, Baltimore startup by 2020). Denver and
  Phoenix locals hold 8 routes from 1981 to 2031; fleets 8 → 31 and 7 → 21. Slowest month 450 ms;
  state 5.2 MB.
- Ten airlines × 120 aircraft, 5,500 daily departures: a month 141–1,720 ms with the growth
  deputy on for all (heavier every second month), 165–1,197 ms with all ten on holiday. One
  player's state 0.46 MB, 87 KB gzipped, built in 12 ms. Suggestions 504 ms cold, 1 ms cached;
  ten cold in a row 3.0 s. Save 1.56 MB, 0.39 MB gzipped.
- Own server: late joiner's first state 46 KB in 4 ms; two simultaneous end-turns → one 200, one
  409; an outsider gets 403 on state and a closed socket; a member's socket received `tick`.
  One-minute clock: one month after 60 s; killed mid-clock and restarted 75 s later: exactly one
  overdue month ran and the countdown restarted at 58 s. A hard crash (N1) and restart: 1 game,
  3 accounts, nothing missing that I could find.

---

## 7. The new work as built

- **Spares.** Fleet › Aircraft opens with a by-type table: aircraft, scheduled, idle, a "spares to
  keep" stepper, in check, leased, age, utilisation, seats, value. **Free up a spare** confirmed,
  took N109NS off its timetable and reported "Dropped: MSP–DTW, MSP–PHL, MSP–DFW" — honest about
  the cost (504 → 462 departures a week). Automatic scheduling left the reserved one alone.
- **Bulk replacement.** A dialog with from-type, to-type (only types with idle aircraft, spares
  held back), what to do with the old ones, and a dry run. The engine test covers preview = apply.
- **Renewal deputy.** One row with an age and a live count of aircraft over it. It prefers idle
  younger aircraft, then a used one of a family already flown, then a new order, two a quarter.
- **Draft preview.** Routes, miles, daily flights and types before anything changes; undo until a
  timetable changes. It shows no money: add the planner's expected margin, which is what would
  have warned a Miami or Orlando trunk.
- **Compare types.** Stage length, hours a day, twelve group chips, stacked cost per seat-mile and
  a range-by-seats scatter, with the formula written out underneath. Maker chips cover Boeing,
  Douglas and Lockheed only; Airbus, Fokker, BAe and BAC have none.
- **Tooltips and handbook.** Every control I hovered had a title, what it does, a small table of
  this game's numbers and a note on undo. The handbook's 122 terms carry the airline's own figures
  ("Your grade CC (0) · spread 8.0%").
- **Flavour.** "The Airline Gazette" front page, milestones, tail-fin badges, silhouettes, era
  captions. All of it reads as the same product.
- **Phone and themes.** Light theme is complete. At 375 px eleven of twelve screens fit.

---

## 8. Multiplayer and pacing

- **Clock logic** (`index.js:177–189, 245–250`): one month per tick, a January snapshot, a
  rollback and pause if a month throws, one overdue month after downtime. Verified at one-minute
  months and across a kill.
- **Away for a day** (12 months): one docket closes (annual in clock mode, lots open a year);
  a used listing takes offers for six months before deciding, so a daily player sees each one;
  an open contract is settled by negotiators at the bottom line plus a point, which section 5
  shows is as good as playing it; a heavy check with no spare cancels one aircraft's month.
  Nothing irreversible is missed.
- **Away for a week** (84 months): away mode starts after 24. The airline survives — the 51-year
  deputy-only runs are the evidence — but it does not grow (N2, N3), it may be re-fleeted without
  being asked (N8), and insolvency runs its 12-month course to Chapter 11 unseen because nothing
  pings the player (the webhook has no screen).
- **Joining late.** By code at any time; the wizard offers a startup (the server would also allow
  a local). Entry cash is at least half the weakest rival's equity; three leased 737s; index
  half the weakest. In my game the newcomer had ten drafted routes within a minute.
- **Defaults worth changing for a group:** "Anyone can end the month" on, "Host approves lopsided
  trades" off.

---

## 9. Would I let the friend group start today?

**A test-mode shakedown: yes.** Tell them: pick a local or a startup, or a trunk at Atlanta, San
Francisco, Boston, Detroit or Toronto; after the draft at a trunk hub open Schedule, clear the
banks and **Clear all holds**; do not bid on Essential Air Service; leave labor to the negotiators.

**The 51-day clock campaign: after the must-fix list.** It is short. Then 1981–2001 with four to
eight players, as review 06 proposed. The second half is no longer unproven for survival; it is
unproven for interest, because nothing absorbs the cash.

---

## 10. Must fix, and tune later

### Must fix before the clock campaign
1. **N1** — clamp the planner.
2. **N2** — growth deputy uses `roomFor`.
3. **N3** — load-factor deputy falls back to any idle type that fits.
4. **N5** — no automatic banks at small hubs; a night limit in alignment; hand-built tails left alone.
5. **N8** and a screen for the airline webhook — presence from `lastSeen`; one field on Game.
6. **N6** — the union accepts its own ask; one offer a month.
7. **N7** — Essential Air Service ceiling and compliance.
8. **B3 remainder** — clear the out-of-service alert when the aircraft returns.
9. **N10** — the server must not import from `client/`.
10. **Tests** for 1–7, and a city × type sweep in the campaign check (for example: no archetype's
    median year-3 margin more than four points from another's in 1-, 4- and 10-airline worlds).

### Tune later
- Trunk economics by player count; Canadian trunk outside Toronto; a warning in the wizard for
  headquarters the fleet cannot serve.
- Demand against seats at US hubs; monthly pricing by the deputy so July out-earns June.
- Loyalty in the 1980s, meals, fare restrictions, regional feed: each needs a case where more is
  better.
- Labor with something to win.
- A use for late-game cash.
- N4, N9, the wording list, the connections count, the docket's length, vendor compression,
  `/suggest` limit, the remaining malformed-input paths, rewind across a schema bump.

---

## 11. The three changes that would raise the score most

1. **Make the trunk a fair start and stop the draft hurting it (N5, table 6.2).** Remove the
   automatic banks below a real hub's size, hold alignment to the same curfew as the scheduler,
   retune trunk costs or the industry floor so that trunk, local and startup land within a few
   points of each other at one, four and ten airlines, show expected margin in the draft preview,
   and put the sweep in the campaign check. Balance 7.0 → 7.8, fun 7.8 → 8.1, realism 7.9 → 8.1.
2. **Finish the automation and close the crash (N1–N4, N8, the webhook screen, the false
   alert).** Each is a few lines. Manageability 8.1 → 8.5, multiplayer 7.8 → 8.3, technical
   7.6 → 8.2.
3. **Turn the one-answer levers into choices (N6, N7, section 5 items 4–5).** Give labor an
   upside and a cooldown, make Essential Air Service pay what it costs, let loyalty and service
   matter when a hub is full (award seats out of empty seats, a premium that survives the cap),
   and let the deputy price by month. Fun 8.1 → 8.5, realism 8.1 → 8.4, balance +0.2.

With the first two I would expect about 8.4. With all three, 8.6 — above the owner's mark.

---

## 12. How the numbers were produced

- `npm test`; `npm run campaign`; `node tools/balance.mjs --years=10 --n=10`;
  `--years=51 --n=10 --assert`; `--years=5 --n=4 --start=1995 | 2005 | 2015`;
  `node tools/probe.mjs 4 6`.
- Scripts outside the repository importing `server/sim` by file URL, founding through
  `foundAirline` and drafting through the `draft` action: seasons and demand (36 and 72 months,
  four and six airlines, calm events); the draft sweep (found, preview, apply, undo, apply, 36
  months; three fixed rivals at Denver, Phoenix and Calgary); lever sweeps (historical events, 60
  months, seeds 1 and 2); growth and loyalty (120 months from 1981, 96 from 2005, four airlines);
  labor; review-06 reproductions; deputies with idle aircraft; night departures; opening years;
  Essential Air Service, regional, alliance; away mode; the malformed-input sweep with a restore
  after every case that changed state; the stress game (ten airlines padded to 120 narrowbodies
  on two hubs each).
- A private server for the browser session and the HTTP, WebSocket, rewind, clock and kill tests.
- Limits: one seed per city in the draft sweep, so read single cities as ±3 points of margin and
  the medians as firmer; auto-play understates what a player can do and says nothing about what a
  strong player can do to a weak one; the stress fleets are clones of 1981 narrowbodies; the
  clock was tested at one-minute months, not two hours; the source changed during the session.
