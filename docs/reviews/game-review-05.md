# Bravo Airways v2 — Game Review 05 (the whole game: engine, server, web client)

Reviewed: `docs/DESIGN.md` rev 4 with the post-review-04 changes, `docs/API.md`, `README.md`, the
engine (`server/sim`), the server (`server/index.js`, `server/store.js`), the client (`client/js`,
`client/css`) and the tools. This is the first round in which the game can be played, so it is
reviewed as a product a friend group is about to play.

Scale is the same as reviews 01–04: 5 mediocre, 6 decent with real problems, 7 good, 8 very good
and ready for this friend group with only minor issues, 9 exceptional.

## 0. What I could and could not verify

**Verified by playing in a browser** (the desktop app's built-in browser pane against the running
server at `localhost:3000`; no console errors or failed screens in the whole session):
- The seeded demo game as `demo` (Gateway Air, 33 aircraft, St. Louis hub, 1985): Home, Network
  (map and fleet panel), the tail editor (added two legs to a rotation and saved), Schedule (bank
  chips, Align, Undo align, waves, gate curve, Gantt), Fleet (aircraft table, cabin editor),
  Routes (table and one route panel), Markets, Commercial (pricing tab), People, Finance, Industry
  (docket; placed a sealed bid and won the slot), Game (members, handbook). Ended two months.
- A fresh game from nothing: create game → founding wizard → Local-service carrier at Kansas City →
  make hub → one manual round trip → auto-draft → three months.
- Phone width (375 px): Home and Schedule.
- Screenshots worked about two times in three and were scaled to roughly 800 px wide, so fine
  typography and colour judgements are from a mix of screenshots, page text and DOM inspection.

**Verified by running code:** `npm test` (7 of 7 pass, 1.0 s); `tools/balance.mjs` for 10 years ×
10 airlines, 50 years × 6 and × 10, era starts 1995 / 2005 / 2015, Echoes seed 3; my own probe
scripts importing `server/sim` (kept outside the repository); a private server instance on another
port for clock mode, hard-kill restart, rewind and access checks; the live demo server's HTTP API
for timings.

**Not exercised through the UI** (forms seen, engine paths run by script or covered by the test
suite): submitting a labor offer (no contract was open in the demo), a used-aircraft offer, a
player trade, applying a cabin refit or a manual fare, joining an airline as co-manager, host
tools other than End month. **Not verified at all:** Postgres storage, an actual Railway deploy,
ten simultaneous human players, a human-played campaign past a few months.

One thing I ruled out: the demo's inbox repeats "ORD: only 4 slots…" every month for four years.
That is old data — the demo was seeded at 18:17 and `turn.js` was fixed at 18:18; the current code
reports a standing problem once (probe: one message in eight months).

---

## 1. Scores

| # | Category | Review 01 (plan) | Review 02 (plan) | Review 03 (plan) | Review 04 (engine) | **Review 05 (whole game)** | One-line reason |
|---|---|---|---|---|---|---|---|
| 1 | Fit to the brief and later instructions | 8.0 | 8.3 | 8.7 | 8.2 | **8.4** | Every bullet and every later instruction now has a mechanism *and* a screen; the tail editor and hub timeline match the client's reference closely. Short of 8.5+ because seasonality is modelled but cannot be seen in results, and the campaign's last 25 years are still unproven. |
| 2 | Fun / quality of decisions | 6.8 | 7.0 | 7.5 | 7.0 | **7.5** | Most sliders now have an optimum that moves with era and airline. The early game is still "everything fills, buy aircraft", bag fees and labor are solved, and banks are worth about ±1% of revenue. |
| 3 | Balance | 5.0 | 6.0 | 6.9 | 5.5 | **6.3** | Fresh airlines are profitable in every era, which was the big hole. US trunks and locals still earn 9–15% through the 1980s and sit on cash equal to a year's revenue by 1990; Canadian 1981 carriers and two of three startup presets lose money; one money-moving exploit. |
| 4 | Realism / industry credibility | 7.8 | 8.0 | 8.2 | 7.6 | **7.7** | Rules, fleets and cost structure are credible, yields land within about 15% of history. A 32-aircraft airline owns Atlanta at 1.6× leisure fares, summer is not a peak, bag fees never pay even in 2015, and the 1985 docket sells rights to Pudong, Incheon and Doha. |
| 5 | Manageability | 6.8 | 7.3 | 7.9 | 7.2 | **7.5** | 30 aircraft is a pleasure; 80 is fine with the deputies and bulk actions; 150 works day to day but fleet replacement and new-route building are still one tail and one route at a time. |
| 6 | Multiplayer & pacing | 5.8 | 6.2 | 7.6 | 7.3 | **7.4** | The clock, restart recovery, rewind, ready-advance and phone check-in all work when run. Still no per-player notification, no quiet hours, no voluntary restart; any player can advance twelve months in test mode with one unconfirmed click. |
| 7 | UI and data visualisation as built | 6.8 | 6.8 | 7.3 | 7.2 | **8.0** | Dense, dark, consistent and unusually well explained: live formulas next to every slider, a real Gantt with waves and a gate curve, waterfalls, sparklines, a usable phone layout. Loses points for problems it does not surface and tools that act without a preview. |
| 8 | Technical quality and risk | 6.5 | 7.0 | 7.3 | 7.0 | **7.2** | Small, clean, fast, tested, rolls back a failed month, survives a hard kill. Risks: unvalidated numbers can still set cash to NaN, the advisor can block the server for 15 seconds a turn at full scale, no save migration, no response compression. |
| | **OVERALL** | **6.6** | **7.0** | **7.6** | **6.9** | **7.5** | A complete, good-looking, playable game whose best parts are exactly what the client asked for. Not yet at the "ready for the friends" line: about a week of specific fixes separates it from 8. |

---

## 2. Verdict in short

**What is good.** The game exists end to end and holds together. A new player can found an
airline, pick a hub, schedule by hand or auto-draft, and end a month in under ten minutes without
reading anything. The scheduling screens are the real thing: per-tail base, first departure, days
and chain with holds; bank chips; align and undo; arrival and departure waves; gates in use
through the day. Review 04's biggest problem, an economy that died after 2000, is fixed for any
airline that renews its fleet. Turns take 20–40 ms in a normal game.

**What is wrong.**
1. Six bugs that matter, two of which corrupt or distort a live game (section 4).
2. Demand is far larger than the founding fleets can carry — 2.4 times the sellable seats on
   every route of a 1981 trunk in every month — so flights fill regardless, fares ratchet to the
   deputy's cap, seasons disappear, and the 1980s are easy.
3. Where you start still decides too much: Canada in 1981 and two startup presets lose money
   under the game's own deputies.
4. The interface hides some things the player most needs: slot and gate shortages never reach
   "Needs you", and the big tools (draft, align) change dozens of timetables without a preview.

---

## 3. Status of review 04's must-fix list

| # | Review 04 item | Status | Evidence (run today unless marked "read") |
|---|---|---|---|
| 1 | Calibrate 1981–2031 end to end | **Partly** | The productivity index works: fresh four-airline fields earn, for trunk / local / Canadian trunk, +6 to +15% (1995 start), +3 to +9% (2005, with −1 to −3% for two of them in 2008), +5 to +16% (2015). Review 04 measured −14 to −31% for 2005. Not done: the 1980s are still too easy (section 5.1); the ten-airline 50-year deputy run ends with 2 of 10 alive (target was 6), because scripted airlines never replace aircraft; there is no automated target check — `balance.mjs` prints and never fails. |
| 2 | Validate trade quantities and every numeric input; `oldIdx` from the server | **Partly** | Trades and bids: fixed and tested. `oldIdx` now comes from the dead airline's record (`state.js:158`, read). Still open: `order` with a non-numeric quantity sets cash to NaN; `tailSet` with a non-numeric time stores `dep0 = NaN`; `align` stores strings; `policy` without a key and `labor` with an unknown group throw (problem B2). |
| 3 | Close the four paying exploits | **Fixed, one over-corrected** | Trunk at Atlanta, five years, baseline $174M: $60 bag fee −$185M (was +$146M); all-economy tight pitch +$33M in 1981 (was +$124M) and −$97M from a 2010 start; maintenance at 80% +$15M in 1981 with reputation 60 → 46 and on-time 82.7 → 76.7%, and −$52M from 2010; premium fares use the clamped band (`routecalc.js:55`, `actions.js:209`, read; covered by the test suite). Bag fees now lose in every era (problem D4). |
| 4 | Trustworthy automation | **Mostly fixed** | Suggestions carry planner values and working `rtAdd` / `rtRemove` / `routeClose` actions (live `/suggest` and probe); the growth deputy opens only positive ideas. New problem: the cost of doing it this way (B5). |
| 5 | Founding traps | **One of three fixed** | Slot-airport headquarters: fixed — the O'Hare trunk ends the first decade at index 1,665 and +10% (was 29 and −2%). Canadian packages: not fixed — Toronto trunk −2.5 / −2.6 / −2.1 / +0.9 / −3.8% (1981, 82, 83, 85, 90), Calgary local −8.6% and zero cash in 1990. Startup presets: not fixed — two 727-200s at Las Vegas fly 1.6–3.7 hours a day and lose 8–15% a year. |
| 6 | Bank tool | **Partly** | Done: waves sized to traffic, rolling default, undo. Not done: a list of the flights it could not place (still a count), any before/after preview. It can now pay: at 89 tails, 6 banks +$4.5M and tight 6 banks +$8.2M a year over no banks ($62.1M); 3 banks −$11.5M. At founding size (31 tails) 6 banks are −$8M against no banks, and the draft sets 6 banks for every trunk hub. The undo has a bug (B4). |
| 7 | Fleet swap tool | **Partly** | `tailMove` hands one rotation to one idle aircraft of any type. There is no bulk form, so retiring forty aircraft is forty moves (D5). |
| 8 | Engineering hygiene | **Mostly** | `trust proxy` set; a failed month restores the pre-turn state and pauses (`index.js:158–159`, read); seven tests pass. Not done: save migration (a schema change still makes the server skip the game at boot, `index.js:236`), a campaign run in CI. |
| 9 | B4 (finding grounds spares) and B5 (rejected timetable leaves debris) | **Fixed, one remnant** | The oldest third of a type is grounded and spares cover (`turn.js:301–305`, read). `tailSet` validates before creating anything. Remnant: a Canadian airline before 1988 is still charged the route licence for a *failed* `rtAdd` or `routeOpen` (−$88K each, reproduced). |

Review 04's "smaller defects": fixed — rate limits behind a proxy, credit grade for a debt-free
loss-maker, `tailCopy` with a zero shift. Not fixed — lease renewal ignores away mode
(`market.js:242–244`), "Quarterly docket results" in annual mode (`docket.js:166`), align skips
non-daily tails silently (`sched.js:207`), dead tier tables in `params.js` still sent to the
client, the WebSocket does not check game membership, responses are not compressed.

---

## 4. Ranked problems

Fourteen: six bugs, five design and balance issues, three interface issues.

### Bugs

**B1. A used-aircraft purchase "on a loan" lends 75% of any bid with no check on cash, credit or
the aircraft's value. Two players can move hundreds of millions between airlines.**
*Where.* `market.js:163–164` (a loan offer skips the cash test), `:174` (`takeLoan(amount × 0.75)`),
`actions.js:333` (a player listing's ask is anything above $10K).
*Reproduction (script).* Trunk lists its oldest 737-200 with `sell {how:'list', ask: 400e6}`. A
startup with $17.1M cash sends `offer {mode:'buy', amount: 400e6, finance:'loan'}`. Month end: the
sale completes. Seller cash $71.9M → $363.9M four months later (the gain is taxed); buyer holds $296M of loans, is
in Chapter 11 within four months.
*Why it matters.* It bypasses the "cash moves only with assets at appraised value" rule and the
host's trade guard. A late joiner, a second account or a player about to quit can crown a friend.
The same hole lets anyone "buy" an industry listing with no money.
*Fix.* Lend 75% of `min(bid, appraisal)`; require the other part in cash plus undrawn credit for
both finance modes; send any player-to-player sale above 1.5× appraisal through the trade guard.

**B2. Unvalidated numbers still corrupt state: an aircraft order with a bad quantity sets cash to
NaN.**
*Where.* `market.js:106` (`clamp(Math.floor(qty), 1, 60)` is NaN for a non-number, the deposit is
NaN, `air.cash -= deposit`); `actions.js:155` (`depLocal`), `:256` (`perSlot`, `window`), `:322`
(standing order `qty`), `:400` (`repay` with a bad amount repays the whole loan); `util.js` `clamp`
passes NaN through.
*Reproduction (script).* `{type:'order', model:'B732', qty:'x', finance:'cash'}` → "Ordered x ×
Boeing 737-200 … Deposit $NaN", `cash` is NaN, no order exists. Same with `qty` missing.
`{type:'tailSet', …, depLocal:'abc'}` → "scheduled", `dep0` NaN. `{type:'policy'}` and
`{type:'labor', group:'xx'}` throw and return a 500.
*Why it matters.* The client's own number fields guard against this, so a normal player will not
hit it — but it is the class of bug review 04 put first, it is one stray empty field or one
curious friend away, and NaN cash poisons the score, the credit rating and the save.
*Fix.* One helper at the action boundary: `num(v, lo, hi, fallback)` that rejects non-finite
values; make `clamp` return `lo` for NaN; add each case to `tools/test.mjs`.

**B3. Slot, gate and rights shortfalls never reach "Needs you" or the "operating problems"
counter.**
*Where.* `view.js:88` builds the player's view with `computeOps(…, { noLimits: true })` and
`:120` sends `ops.notes`; the shortage notes are only written when limits are applied
(`ops.js:163–176`).
*Seen in the UI.* Gateway Air flew five daily O'Hare departures on four slots for four game years
(a fifth of its Chicago flights cancelled every month). Home said "Nothing needs you right now —
deputies are minding the store". The docket had 47 O'Hare slots at a $769K reserve; I bid and won
one in a turn. The only warning is a toast at the moment of a timetable edit.
*Also.* The one note that does appear is a month late: after a heavy check the aircraft is shown
as "out of service … flights are cancelled this month" for the month in which it is back
(status is reset at the start of the next turn, `market.js:260`).
*Fix.* Build `me.notes` from the limited computation; give each note an action ("Bid for slots",
"Remove one round trip", "Reserve gates"); list aircraft *due* for a heavy check next month.

**B4. "Undo align" never expires and silently rewrites timetables long after the fact.**
*Where.* `actions.js:255` stores `air.alignUndo`; `:260–264` restores first departure and holds for
every tail whose chain has the same *length*; nothing clears it.
*Reproduction (UI).* Demo game, Schedule → STL. The last align was at founding, 49 months and many
deputy changes earlier. Press **Undo align**: "Restored the previous timetable of 29 aircraft at
STL"; connections fall from 591 to 583 a day. By script: align, run 30 months, undo → 28 aircraft
changed.
*Fix.* Drop the undo record when the month runs or when any of its tails is edited; store the
chain itself and skip tails whose chain changed; show the button only while the record is valid.

**B5. The advisor and the growth deputy can block the whole server for seconds.**
*Where.* `advisor.js:131–140`: each new-route idea calls `planRoute`, which runs two full-world
demand simulations (`:46`, `:59`), with no caching; up to 16 ideas for the Home screen, up to 60
for the growth deputy (`deputies.js:60`). `GET /suggest` has no rate limit (`index.js:142`).
*Measured.* Ten airlines of 150 aircraft: a normal turn 230–540 ms; `suggestions()` as Home calls
it 1.25 s; as the growth deputy calls it 4.0 s; with three of ten airlines on holiday the turn
takes **15.2 s every second month**. In ordinary harness games the median turn is 23 ms and the
maximum 2.4–3.7 s for the same reason. Node is single-threaded, so nobody's request is answered
during that time.
*Why it matters.* Away mode is the feature that lets a 2-hour clock work, and it is the expensive
path. Ten players opening Home at the same check-in queue behind each other.
*Fix.* Compute the base simulation once per turn and reuse it; cap planner calls at 8; compute
each airline's suggestions once after the turn (in slices, off the request path) and serve
`/suggest` from that cache until the airline's timetable changes.

**B6. Smaller defects, each reproduced.**
- Any signed-in account can open the WebSocket of any game id and receives its chat
  (`index.js:224–230`; an outsider who got 403 on `/state` received the host's chat line).
- "Ready" does nothing in the founding month after the host has started the clock
  (`index.js:133` requires `phase === 'running'`): both airlines ready, date did not move.
- Test mode: **End month** and **Advance 12 months** in the top bar have no confirmation, and
  "anyone can end the month" is on by default (`main.js:337–342`). One friend's slip costs
  everyone a year; the only remedy is the host's rewind.
- Canadian route licence charged on a failed `rtAdd` / `routeOpen` (`actions.js:51`): −$88K each.
- Airport typeahead: type "STL" and press Enter at once (no pause) and the stale first option is
  taken — LAX was added to my chain (`ui.js:203`). A human typist is rarely that fast; paste is.
- The inbox says "your negotiators settled at −4.5%" when the contract was signed at −3.5%
  (`labor.js:104–105`); "Load-factor rule: added a daily flight on 1 route" never names the route
  (`deputies.js:49`).
- A hard kill loses up to four seconds of orders (`index.js:37`); a graceful stop saves. Fine for
  Railway deploys, worth knowing.

### Design and balance

**D1. Demand dwarfs the founding fleets, so flights fill regardless, seasons vanish and the 1980s
are easy.**
*Evidence (run).*
- Trunk at Atlanta, 1983, fares fixed at 1.00×, deputies off: travellers who want to fly 1.09–1.17M
  a month against 0.45–0.51M sellable seats; **33 of 33 routes over their ceiling in all twelve
  months**. Carried passengers by month: 415 400 413 425 428 432 435 458 457 459 458 458 thousand —
  a growth trend with no summer peak. An Orlando startup (a "sun" market that swings ±30% in the
  demand table): 62 62 62 62 62 63 64 66 65 66 67 67.
- Demo airline, 1984–85 monthly revenue: 64.4, 64.3, 67.0, 63.5, 65.1, 65.0, 67.5, 68.3, 67.9,
  66.0, 71.2, 67.7 ($M). January beats July.
- With the pricing deputy on, the response is the 3%-a-month ratchet: 14 of the demo's 32 routes
  sit at the deputy's 1.60× leisure ceiling. Price position 1.25 is worth +$84M over five years
  for the 1981 trunk (0.85: −$83M), so the end stop wins.
- Ten airlines, 1981–1990: US trunks 9.1–11.1% net in 1990, the Denver local 15.2%; Trunk Air
  holds $923M cash on $1.12B revenue in 1990 and $2.8B by 2000. Idle cash still earns interest.
*Why it matters.* The brief asks for seasonal demand "balanced for the number of players". The
season tables are in `world.js:17–23` and the Rest of Industry does scale, but a 32-aircraft
airline that designates a hub inherits most of a real hub city's traffic, and from then on the
only question is how fast it can find aircraft. Service, punctuality and bank quality matter only
through the price the deputy can hold.
*Fix.* (1) Tie how far the industry retreats at a hub to the seats the player actually offers
there, not to the designation: target demand ÷ sellable seats of 0.9–1.2 at reference fares for a
drafted founding network. (2) Let the pricing deputy price by season around its position instead
of ratcheting, and draw the twelve-month demand curve on the route panel. (3) Pay interest on
cash only up to three months of revenue. (4) Add to the harness: fail if a drafted 1981 trunk has
more than a third of its routes over the ceiling in February.

**D2. Flag and archetype still decide the first decade, and late joiners are forced into the
weakest package.**
*Evidence (run, deputies as strategy).* Decade-one points: US trunks 9 / 6.5 / 5, US locals 7.5 /
3.5, startups 4.5 / 1 / 1, Canadians 2 / 1 (Echoes seed 3 gives a similar order). Canadian trunk
and local: section 3 row 5. A fresh startup loses money under deputies in every era: −5 to −9% a
year from 1995, −8 to −39% from 2005 (reputation falls to 8), −5 to −24% from 2015. Late joiners
and restarts are always startups (`state.js:90`), with three leased aircraft and, in my 1989 test,
$150M of catch-up cash they must turn into a fleet through a 17-listing used market.
*Fix.* Canadian 1981 packages: narrowbody-heavy fleets and transborder rights instead of
long-haul widebodies, or a protected-market bonus until 1988. Replace the two-727 startup. Give
late joiners a choice of archetype scaled to the weakest survivor, with aircraft rather than
cash. Then tune to ±1.5 decade points with the harness.

**D3. A full campaign is still unproven, and nothing renews a fleet for an absent player.**
*Evidence (run).* Ten airlines, 600 months, 5 min 20 s: liquidations in the 1990s (two startups),
2000s (both Canadians), 2010s (one), 2020s (three); two alive in December 2030, one of them with
$10M left. Six airlines: three alive. Survivors lose 4–18% in most years after 2005 with
reputations of 3–25 and on-time of 64–72% — they are flying their 1981 aircraft at fifty years
old. Fresh fleets in the same years are profitable (section 3 row 1), so this is the harness's
strategy, not the economy. But it means (a) nobody has yet seen 2001–2031 played by airlines that
behave like players, and (b) an airline left on holiday for a real week decays the same way.
*Fix.* A fleet-renewal deputy: when a type's average age passes a threshold, place standing
orders for the nearest current type and hand rotations over with `tailMove` as aircraft arrive.
Use it in the harness, and make the harness exit non-zero when fewer than six of ten survive or
any decade has no failures at all.

**D4. Four levers still have one answer.**
- **Bag fee: never.** −$185M at $60 in 1981 is right. But from a 2010 start $30 costs $97M over
  five years and $60 costs $160M, in the years real airlines made 3–5% of revenue from it. The
  slider went from "always maximum" to "always zero". Fix: from about 2010, bias 0.0015 per dollar
  for leisure and none for business, so a low-cost carrier wants it and a premium one may not.
- **Labor.** Ten years, 12-month window: do nothing $730M; sign at the union's number at once
  $735M; add a productivity step every round $756M with morale 83; 20% profit sharing $636M; hold
  out $693M; take the strikes $575M. The default is within 1% of the best plain strategy and one
  option is free. Fix as review 04 said: two packages that differ in kind, or automate it.
- **Price position** in the regulated and early deregulated years: 1.25 (see D1).
- **Banks.** Real but small: ±1% of revenue at 89 tails, negative at founding size, and "145
  flights could not be fitted into a bank" out of about 470 with no way to see which.

**D5. At 80–150 aircraft, two recurring jobs are still one at a time.**
- Fleet replacement: open a tail, **Move to…**, pick the new aircraft, confirm — per tail.
- Building a bank of new routes: the Add round trip form takes one route per submission, and so
  does the planner.
- Every action refetches the whole state (233 KB at 33 aircraft, 0.41 MB at 150, uncompressed —
  the server has no compression middleware; gzip would make it 0.08 MB).
*Fix.* `tailMove` with lists (or "move every rotation of type A onto idle type B, report
misfits"); a multi-row Add round trips form; `compression()` in `server/index.js`.

### Interface

**U1. The big tools act without a preview, and the deputies do not say what they did.**
Auto-draft wrote 19 routes and 16 timetables in one click; Align retimed 20 aircraft and reported
"28 flights could not be fitted". Neither shows before and after (connections a day, gate peak,
block hours, flights in bad hours) or lets the player back out before committing. The cabin
editor shows floor area and refit cost but not how many premium travellers the type's routes
actually have. *Fix:* a dry-run flag on `draft` and `align` returning the summary; show it in a
confirm panel; list unplaced flights; name routes in deputy messages.

**U2. One route shows three different "leisure fares".** STL–LGA: the routes table says $146
(1.42×); the route panel says the reference fare is $96; the "who carried the market" row says
Gateway Air $88. Each is defensible (leg fare with the fuel adjustment; metro reference; the
airline's cheapest fare into any New York airport), none is labelled. *Fix:* one reference per
route panel, and label the market row "lowest fare to New York (JFK)".

**U3. First-session rough edges** (details in section 6): the wizard gives no market size or slot
information for the headquarters choice and never uses the brief's words "low-cost" or "hybrid";
after founding the page is left scrolled to the bottom; a new hub has no banks and nothing says
so; the "Auto-draft" banner disappears after one manual round trip; the draft used all 16
aircraft and the top bar immediately warned "2 types without a spare"; the airline then lost
money for three months under "Nothing needs you right now".

---

## 5. Numbers

### 5.1 Ten airlines, 1981–1990 (historical; deputies plus the harness's simple buyer)

| Airline | Type, flag, base | 1985 net | 1990 net | Cash 1990 | Decade index | Points |
|---|---|---|---|---|---|---|
| Trunk Air | trunk, US, Atlanta | 10.3% | 11.1% | $923M | 1,752 | 9 |
| Local Jet | local, US, Denver | 14.7% | 15.2% | $504M | 3,127 | 7.5 |
| Douglas Trunk | trunk, US, Dallas | 11.3% | 9.1% | $831M | 1,675 | 6.5 |
| TriStar Lines | trunk, US, O'Hare | 11.0% | 10.1% | $884M | 1,665 | 5 |
| Cheap Seats | startup, US, Baltimore (5 DC-9-10) | 15.2% | 11.5% | $164M | 1,693 | 4.5 |
| Seven Three | local, US, Phoenix | 5.2% | 6.5% | $238M | 1,491 | 3.5 |
| Maple Air | trunk, Canada, Toronto | 0.9% | −3.8% | $70M | 182 | 2 |
| Startup Air | startup, US, Midway (3 737-200) | 0.8% | −14.3% | $0.8M | 90 | 1 |
| Western Can | local, Canada, Calgary | −1.5% | −8.6% | $0 | 144 | 1 |
| Sun Startup | startup, US, Las Vegas (2 727-200) | −15.3% | −10.8% | $0 | 15 | 1 |

Turn time: 24–40 ms typical, 3.6 s maximum (growth deputy). State 2.1 MB. No liquidations in the
decade.

### 5.2 Era starts (four airlines, fresh "modern" fleets, five years, net margin by year)

| Start | Trunk, Atlanta | Local, Denver | Startup, Midway | Trunk, Toronto |
|---|---|---|---|---|
| 1995 | 6.4 → 12.6% | 13.5 → 14.0% | −5.7 → −8.8% | 10.9 → 8.9% |
| 2005 | 3.5, 7.1, 6.5, 3.8, 9.4% | 2.9, 5.7, 5.1, −2.6, 7.7% | −7.8 → −38.7% | 3.6, 4.3, 5.7, −1.3, 6.6% |
| 2015 | 10.3 → 15.6% | 9.4 → 8.9% | −24.0 → −7.9% | 7.3 → 9.1% |

### 5.3 Lever sweep (trunk at Atlanta, five-year net against baseline; single seed, read ±$5M as noise)

| Lever | 1981 start (baseline $174M) | 2010 start (baseline $126M) | Reading |
|---|---|---|---|
| Maintenance 80% / 125% | +$15M / −$51M | −$52M / +$18M | Moves with era: a decision now |
| Cabin crew 1.0 / 2.0 | −$9M / −$15M | −$44M / +$5M | Interior optimum |
| Bag fee $30 / $60 | −$53M / −$185M | −$97M / −$160M | Never (D4) |
| Fare restrictions 0 / 0.5 / 1 | −$42M / −$10M / −$5M | −$37M / −$19M / +$6M | Tight for a trunk in both eras |
| Price position 0.85 / 1.15 / 1.25 | −$83M / +$49M / +$84M | −$42M / −$68M / −$120M | End stop in 1981, interior in 2010 |
| All-economy tight / premium-heavy | +$33M / −$71M | −$97M / −$86M | Moves with era |
| Lounge at hub, 150 / 800 seats | +$17M / +$0.3M | +$62M / +$40M | Always build one; size is forgiving |
| Loyalty 1.2% no card / 1.2% / 2.5% / 4% with card | not available yet | −$23M / +$78M / +$140M / +$70M | Interior near 2.5%; the card is a must |
| Narrowbody turn 22 / 30 min | +$4M / −$1M | −$48M / −$16M | Moves with era |

### 5.4 Scale and server

- Ten trunks of 150 aircraft (6,780 daily departures): turns 228–536 ms; one player's view 0.41 MB
  (0.08 MB gzipped), built in 15 ms; save 1.5 MB, 0.37 MB gzipped, 38 ms; an action 6 ms; planner
  what-if 154 ms; advisor 1.25–4.0 s (B5).
- Live demo server, three airlines: `/state` 10 ms and 233 KB; `/suggest` 66–72 ms.
- Clock mode at one minute a month on a private instance: first month ran on time; after a hard
  kill and restart the game loaded with 53 s left on the countdown and ran the next month; rewind
  to January restored the founding state, paused. A non-member got 403 on `/state`; a non-host got
  403 on host operations.

---

## 6. First session: what a new player meets in twenty minutes

1. **Sign in, lobby (1 min).** Name and password; "New game" with sensible defaults (full
   campaign, Echoes, end-turn mode). Clear. The join code is on the card.
2. **Founding wizard (3–4 min).** Four numbered steps on one page: flag and headquarters, name
   and livery (the code suggests itself), kind of airline, starting fleet. The cards show cash,
   credit, debt rate, union status and each fleet with seat counts and ages; a banner says plainly
   that founding gives a company and aircraft and nothing else. *Stuck:* which city? The picker is
   a bare typeahead — no market size, no "slot-controlled", no "another player is already here".
   *Unexplained:* which package is the low-cost or hybrid one the group will ask for; that the
   Canadian choice is the hard mode; what the wage index will do to them.
3. **Home after founding.** A four-step checklist ("Pick a hub", "Schedule aircraft — or
   auto-draft", "Set fares and product", "End the month") with a button on each step, and the
   founding allowance spelled out. Good. The page opens scrolled to where the wizard's button was,
   so the first thing seen is "Nothing needs you right now"; the checklist is above the fold.
4. **Network (5 min).** A "Start here: pick a hub" banner with **Make MCI my hub** and a focus-city
   alternative, then a two-way choice between scheduling by hand and auto-draft, with an honest
   description of what the draft will do. I added MCI–DEN by hand (From, To, type, round trips a
   day; the form states distance and block time but gives no hint of demand or profit — that
   lives in the planner on another screen), then pressed auto-draft: 19 routes, 616 departures a
   week, 938 connections a week, 12.1 hours average utilisation, slots at O'Hare, Kennedy and
   LaGuardia granted from the founding allowance, all in about a second. *Stuck:* nothing, which
   is the point. *Unexplained:* that the hub has no bank times and what that means; why every
   aircraft was used and no spare kept; that fares are being set for them.
5. **End month ×3 (1 min).** Instant. Home shows the last three months: revenue $47.4M, net −$2.9M,
   index 88 → 77, load factor 67%, a P&L waterfall, and six advisor ideas that all need aircraft
   the airline does not have. *Stuck here:* the airline is losing 4% and the page says nothing
   needs attention. The useful next steps — trim the weakest rotation to free a spare, look at
   price position, set banks — are not suggested.
6. **Exploring (10 min).** The tail editor, the Schedule Gantt, the route panel's "why" boxes and
   the Commercial screen's formula panels teach the model better than a manual would. The handbook
   on the Game screen is short and uses the game's own numbers.

Net: a player gets flying without help in about ten minutes, which v1 never managed. The gap is
between "flying" and "knowing what to do about a loss".

---

## 7. A five-minute check-in on the 2-hour clock with 60 aircraft

From the interface as built, desktop or phone:

- **0:00 Home.** "While you were away: N months" with revenue, profit, cash, index and up to
  eight lines from deputies, docket, unions and lenders. Works on a 375 px screen with no sideways
  scrolling. (15 s)
- **0:15 Needs you.** Contract decisions with a real-time deadline, incoming trades, insolvency
  and strike banners. One click to the right screen. It will *not* show cancelled flights from a
  slot or gate shortage (B3). (30 s)
- **0:45 Suggested moves.** Add / Cut / Drop with **Apply**; each is one click and about a quarter
  of a second. New-route ideas offer **Plan** and need an idle aircraft. Three to five applied.
  (1 min)
- **1:45 Deliveries and spares.** New aircraft arrive idle. Options: Add round trip (one route per
  form), auto-draft from a hub, or leave the growth deputy on. The top bar shows types without a
  spare. (1 min)
- **2:45 Once a real day:** the docket (one annual closing in clock mode; 174 lots in a
  three-airline game, filterable to slots / rights / EAS / "not for my flag") and any labor
  contract (type four numbers, read the union's reply). (1–2 min)
- **4:30 Glance at Routes** sorted by profit, bulk-select the losers, set fares or close. Done.

So yes: five minutes covers a 60-aircraft airline, provided the deputies are on. What the player
cannot do in five minutes is find out *that* they should check in: Discord gets one standings post
per game year with no names, and there is no email or per-player ping for "contract open", "trade
offer" or "out of cash". With twelve game months a day and a 24-hour window nothing is lost by
sleeping, but a player who forgets for two days comes back to defaults.

---

## 8. The best three things about the game as it stands

1. **Scheduling is real and it is not a chore.** A tail is a base, a first departure, days and a
   chain; connections, gate peaks and utilisation are read off the actual timetable; and the
   tools (draft, add a round trip, align, drag, nudge, copy, move) mean you touch a tail only when
   you want to. The Schedule screen is the client's reference picture, working.
2. **The game explains itself in its own numbers.** Every slider sits next to what it does today:
   "each 0.10× moves leisure appeal about 26%", "10 points of pilot morale ≈ 1.5 points of
   on-time", the route panel's demand against seats, the waterfall from revenue to contribution.
   Detail-loving players get the detail without a wiki.
3. **It is fast and sturdy.** 20–40 ms a month, sub-second with ten 150-aircraft airlines, a
   clock that survives a kill, a turn that rolls back if it fails, a host rewind to any January,
   and not one console error in a long session.

---

## 9. Must fix before friends play, and tune later

### Must fix (about a week)
1. **B1** used-aircraft loan exploit.
2. **B2** numeric validation at the action boundary, with tests.
3. **B3** surface slot / gate / rights shortages and coming heavy checks in "Needs you".
4. **B4** stale Undo align.
5. **B5** cache and cap the advisor; keep it off the turn's critical path.
6. **B6** confirmation on End month / Advance N when more than one airline is in the game, or
   default "anyone can end the month" to off; WebSocket membership check; licence fee on failure.
7. **D1, first step:** stop the pricing ratchet at a seasonal target and cap interest on idle
   cash, so the first week of play is not a walkover for whoever picked a US trunk.
8. **D2, first step:** re-fleet the Canadian 1981 packages and the two-727 startup, or mark them
   "hard" in the wizard.
9. **Save migration hook** before the first balance patch has to be deployed mid-campaign, and
   **response compression**.
10. **Per-player notification** (a Discord mention per decision, or one line per airline in the
    yearly digest at minimum).

### Tune later (with the harness, between or during campaigns)
- Demand against founding capacity and the hub retreat rule (the rest of D1); visible seasonality.
- Fleet-renewal deputy and a harness that proves 2001–2031 (D3).
- Bag fees after 2010, labor packages, bank economics at small hubs (D4).
- Bulk fleet replacement and multi-route add (D5); previews for draft and align (U1).
- Archetype parity to ±1.5 decade points; late-joiner package.
- Voluntary restart, quiet hours, partial deputy cover before 24 months.
- Docket: hide airports that did not exist yet; appraise rights by market rather than a flat
  $7.2M.
- Fare labels (U2), onboarding edges (U3), dead tables in `params.js`.

---

## 10. The three changes that would raise the overall score most

1. **Make the world push back from month one (D1, D2, D3).** Size the industry's retreat to the
   seats a player really offers, let seasons show, drain the cash pile, fix the two losing
   starts, and add a fleet-renewal deputy so the harness can play all fifty years — then have the
   harness fail loudly on its targets. Balance 6.3 → about 7.5, fun 7.5 → 8.0, realism 7.7 → 8.1,
   fit 8.4 → 8.7.
2. **Close the six bugs and add the missing safety rails (B1–B6, migration, compression,
   confirmations, notifications).** None is large; together they are the difference between a
   demo and something that can run unattended for 51 days with ten people on it. Technical 7.2 →
   about 8.0, multiplayer 7.4 → 8.0.
3. **Tell the player what is wrong and what a tool will do before it does it (B3, U1, D5).**
   Shortages and upcoming checks in "Needs you" with an action each; dry-run previews for draft,
   align and bulk moves; deputies that name what they changed; bulk fleet replacement. UI 8.0 →
   8.5, manageability 7.5 → 8.2.

With those three I would expect 8.0–8.3 overall, which is the "ready for this friend group" line
with room to spare.

---

## 11. How the numbers were produced

- `npm test`; `node tools/balance.mjs --years=10 --n=10`; the same with `--mode=echoes --seed=3`;
  `--years=5 --start=1995 | 2005 | 2015`; `--years=50 --n=6` and `--years=50 --n=10`.
- Probe scripts (outside the repository) that build games with `newGame` / `foundAirline` /
  `draftNetwork`, apply actions through `applyAction` and call `runTurn`: the loan exploit;
  malformed-input sweeps; stale undo; licence fee; late joiner; lever sweeps for 1981 and 2010;
  bank variants at 31 and 89 tails with schedule-changing deputies off; labor strategies over ten
  years; ten airlines padded to 150 aircraft for timings, with three put on holiday; monthly
  demand, sellable seats and passengers with fares fixed.
- A private server on another port for clock mode, kill-and-restart, rewind, access and WebSocket
  checks; the demo server's API for response times and sizes.
- Limits: scripted airlines do not renew fleets and are worse than people at growth; lever and
  bank sweeps are single-seed; the stress fleets are clones of 1981 narrowbodies; browser
  screenshots were intermittent and reduced in size.
