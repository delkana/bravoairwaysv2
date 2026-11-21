# Bravo Airways v2 — Game Review 06 (the whole game after the round-5 fixes, the 601-airport world and the globe)

Reviewed: `docs/DESIGN.md` rev 4 with the "after outside review #4" and "#5" sections, `docs/API.md`,
`README.md`, reviews 01–05, the engine (`server/sim`), the server (`server/index.js`,
`server/store.js`), the client (`client/js`, with `network.js` read in full) and the tools.

Scale is the same as before: 5 mediocre, 6 decent with real problems, 7 good, 8 very good and
ready for this friend group with only minor issues, 9 exceptional.

One note on method. Four source files changed while I was reviewing (`server/sim/actions.js`,
`server/sim/view.js`, `server/index.js`, `client/js/screens/_nsf.js`, all stamped 19:08–19:09; the
change I can see leases gates at once after a timetable edit and hides gate notes the pool can
cover). I re-ran the test suite and every probe that backs a finding below against the files as
they stood afterwards; line numbers are from that state.

## 0. What I could and could not verify

**Played in a browser** (the desktop app's browser pane against a private server on port 3066
running the current code, seeded with `tools/seed-demo.mjs`; no console errors in the session):
- Demo game as `demo`: Home ("Needs you" with the O'Hare slot shortage and its button), Network
  (globe: drag to turn, wheel zoom from the whole sphere to a region, lakes, province lines, dot
  sizes, detail fading, the flat US/Canada alternate, slot/gate markers, airport card, deep link
  that turns the globe), the tail editor, Routes (table and one route panel), People (made a
  labor offer; it was rejected with a hint), Schedule (text only), phone width on seven screens.
- A fresh game through the wizard: Canada, Toronto, trunk, Douglas fleet → make hub → auto-draft →
  End month → "Advance 3 months" with its confirmation (double-clicked on purpose) → Home with the
  "Why am I losing money?" card.
- Screenshots worked for the first half of the session and then timed out (the pane was hidden);
  from then on I used page text and DOM reads. The globe, lakes, dot sizes and detail fading are
  from screenshots; People, Routes, Schedule, the wizard after the first step and the "Why" card
  are from page text.

**Run as code:** `npm test` (7 of 7, twice); `tools/balance.mjs` for 10 years × 10 airlines (twice),
1995 / 2005 / 2015 starts, 50 years × 6 and 50 years × 10; my own probes (kept outside the
repository) for B1–B6, a 798-case malformed-input sweep, a stress game of ten 150-aircraft
airlines, lever sweeps for 1981 and 2010, monthly demand against seats, the world-reconcile path,
and HTTP/WebSocket checks against the private server (membership, gzip, concurrent end-turn,
rewind, docket bid, used-aircraft offer).

**Not exercised through the UI:** the used-aircraft offer form and the docket bid form (both done
through the API the forms call), a player trade, a cabin refit, joining as co-manager, the planner
form (its engine call was timed). **Not verified at all:** Postgres, a Railway deploy, clock mode
over real hours and the kill-and-restart path (unchanged code that review 05 ran), ten simultaneous
humans, a human-played campaign past a few years.

---

## 1. Scores

| # | Category | R01 (plan) | R02 (plan) | R03 (plan) | R04 (engine) | R05 (whole game) | **R06** | One-line reason |
|---|---|---|---|---|---|---|---|---|
| 1 | Fit to the brief and later instructions | 8.0 | 8.3 | 8.7 | 8.2 | 8.4 | **8.7** | Every later request is now built and works: 601 airports, a globe that turns and zooms, lakes, province lines, dots by importance, detail fading, Mainline / Hybrid / Low-cost. Seasons still cannot be seen in results and 2001–2031 is still unproven. |
| 2 | Fun / quality of decisions | 6.8 | 7.0 | 7.5 | 7.0 | 7.5 | **7.6** | The price ratchet is gone, but fares now sit at a fixed +30% on almost every route, labor is still "read the hint, type the hint", and a bag fee pays in 1981 and loses in 2010. |
| 3 | Balance | 5.0 | 6.0 | 6.9 | 5.5 | 6.3 | **6.7** | The loan exploit is closed; US trunks earn −1 to +3% in 1981–83 and 5–11% later instead of 9–15%; the Canadian local is profitable. The Canadian trunk breaks even at best, startups lose in every later era, and a 3× appraisal bid still moves cash between friends. |
| 4 | Realism / industry credibility | 7.8 | 8.0 | 8.2 | 7.6 | 7.7 | **7.8** | A bigger and better world. Demand is still 1.4–1.8 times the sellable seats on nearly every route, so there is no summer peak; the 1984 docket still sells rights to Pudong, Incheon and Kansai. |
| 5 | Manageability | 6.8 | 7.3 | 7.9 | 7.2 | 7.5 | **7.7** | Shortages and coming heavy checks reach "Needs you", the "Why" card is useful, deputies name routes. But the advisor's one-click "Add" walks a player into cancelled flights, and the load-factor deputy cannot add flights at a gate-constrained hub. |
| 6 | Multiplayer & pacing | 5.8 | 6.2 | 7.6 | 7.3 | 7.4 | **7.7** | Worst turn at full scale fell from 15 s to under 2 s (4–5 s if all ten run the growth deputy); multi-month advance is confirmed and guarded; chat is private to members. Still no per-player notification and no save migration for a 51-day run. |
| 7 | UI and data visualisation as built | 6.8 | 6.8 | 7.3 | 7.2 | 8.0 | **8.4** | The globe is the best screen in the game and costs under 40 ms a redraw; fares now have one vocabulary; the wizard and the first hour are much clearer. Draft and align still act without a preview. |
| 8 | Technical quality and risk | 6.5 | 7.0 | 7.3 | 7.0 | 7.2 | **7.5** | Round 5's reproductions pass; API responses are gzipped; cash can no longer become NaN. No test was added for any of the fixes, and I found six more defects by playing for an hour, two of them in core loops. |
| | **OVERALL** | **6.6** | **7.0** | **7.6** | **6.9** | **7.5** | **7.8** | Clearly better, and the new map is a real asset. It is a short, specific fix list away from 8: ready for a test-mode shakedown today, not yet for an unattended 51-day clock campaign. |

---

## 2. Verdict in short

**What improved.** All six round-5 bug reproductions now pass or pass with a small remainder. The
big-server stall is gone. A new player gets market size and gate/slot facts when choosing a
headquarters, sees the brief's own words on the archetype cards, lands at the top of the page
after founding, and is told why the airline is losing money. The globe works as asked: it turns
by drag, zooms from the whole sphere to a single province, shows all five Great Lakes, sizes
airports by traffic and brings the small ones in as you zoom.

**What is still wrong.**
1. Six defects round 5 did not list (section 4). None corrupts a save. Two sit in core loops: an
   offer on a used aircraft can vanish without a word, and the advisor's "Apply" button schedules
   flights the airline has no slots or rights for.
2. The deputies under-serve the player exactly where it matters: the load-factor rule added 0
   flights in three years for a Denver airline with 6 idle aircraft, because it wants a spare gate
   already in hand at a gate-constrained hub.
3. Demand still dwarfs the seats. The ratchet is bounded, so the answer is now "1.30× everywhere,
   all year" rather than "1.60×". Seasons remain invisible.
4. The second half of the campaign is still unproven: 2 of 6 scripted airlines are alive in
   December 2030 (was 3 of 6), because nothing renews a fleet. The developer lists this as open.

---

## 3. Round-5 bug reproductions: pass or fail

| Bug | Result | Evidence (run today) |
|---|---|---|
| **B1** used-aircraft loan | **Pass, one remainder** | A $400M ask on a 737-200 appraised at $4.5M is stored as $6.7M (1.5×). A $400M bid is refused. A loan is 75% of the lower of bid and appraisal and the buyer must fund the rest (`market.js:164–166, 176`). Remainder: a *bid* may still be up to 3× appraisal in cash (`actions.js:336`). Six DC-10s appraised at $102M were bought for $306M with the trade guard on and no host review: $204M moved from one airline to another. It needs real cash and the seller pays tax on the gain, so it is a kingmaking channel, not free money. |
| **B2** NaN at the action boundary | **Pass for the reported cases; the general fix is partial** | `order` with a bad or missing quantity is refused and cash is untouched; `policy` with no key and `labor` with an unknown group return clean errors; `tailSet` with `depLocal:'abc'` falls back to 07:00. A last-line guard restores cash if it ever becomes non-finite (`actions.js:149–153`). In a 798-case sweep: 0 cases of non-finite money; 51 cases still throw (eight distinct paths, e.g. `planeIds:'x'`, `routeClose {ids:{}}`, `policy ife 'x'`) and return a 500 with state unchanged; five fields can still hold NaN, Infinity or a string (`leasedThisYear`, an offer's `term`, a standing order's `qty` and `maxPrice`, `deputies.growth`, a station's `perSlot` / `window`). `repay` with a non-numeric amount still repays everything cash allows ($75.5M in my run, `actions.js:426`). The client's own fields guard all of these. No test was added. |
| **B3** shortages in "Needs you" | **Pass, one remainder** | `me.alerts` carries slot, rights, gate, unflyable-timetable and out-of-service notes with a link each, and a next-month heavy-check warning (`view.js:88–93`). Seen in the UI: "ORD: only 4 slots for 5.0 daily departures — the excess is cancelled" with **Buy slots/rights on the docket**. Remainder, the heavy-check timing: the warning appears one month early ("next month"), is absent in the month whose orders decide it, and then a false "out of service… cancelled this month" shows for the month the aircraft is back (status is reset at the start of the next turn, `market.js:262`). |
| **B4** stale Undo align | **Pass** | Undo works immediately and restores the timetable exactly. The record is gone after any timetable action, after a fare change, after the month runs and after 30 months ("Nothing to undo"). Only the latest align can be undone. |
| **B5** advisor blocks the server | **Pass, with a remainder at full scale** | Ten airlines × 150 aircraft, 6,384 daily departures: normal turn 220–540 ms; Home suggestions 0.63–0.77 s cold and 1 ms cached (was 1.25 s); with three of ten on holiday the turn is 1.5–1.7 s every second month (was 15.2 s). Harness maximum turn 433 ms over 10 years × 10 and 272 ms over 50 years × 6 (was 2.4–3.7 s). Remainder: with the growth deputy on for all ten, 3.5–4.7 s every second month; ten players opening Home in the same instant after a tick queue for 7.2 s in total; the cache is per call size, so Home and the growth deputy do not share it; `/suggest` still has no rate limit. |
| **B6** smaller defects | **5 of 7 fixed, 1 explained, 1 unchanged** | WebSocket: an outsider's socket is closed and received nothing; a member received the chat line. Licence fee: failed `rtAdd` (range, no aircraft), failed `routeOpen` and a rejected `tailSet` cost $0; a successful opening costs $88K. Airport picker: typing "YYZ" and Enter at once selects YYZ. Labor message: says "settled at −4.5%" and the history shows −4.5%. Deputies: "added a daily flight on STL–DTW, STL–MCI; cut one on STL–BOS, STL–MCO". Advance: 3 and 12 months ask for confirmation, a double-click advanced exactly three months, and a second concurrent `endTurn` gets 409. A single **End month** has no confirmation and "anyone can end the month" is still on by default — acceptable in test mode. "Ready" in the founding month still does nothing, but the client now says so. Hard kill still loses up to four seconds (unchanged). |

Round-5 design and interface items, briefly: **D1** first step done as claimed (interest is paid
on at most three months of revenue; the scarcity premium is capped at 1.3× the anchor) — the
cause is untouched (section 5). **D2** first step done as claimed (Canadian industry floor lowered,
two-727 startup labelled "Hard mode", a Canada warning in the wizard). **D3**, **D5**, **U1** open
and admitted. **D4** unchanged. **U2** fixed: the route panel now reads "Your leisure fare $116
last month · set to 1.29× reference = $119 now", "Reference fare $92 / $184", and the market table
explains "lowest one-way fare between the two metro areas". **U3** mostly fixed.

---

## 4. Defects round 5 did not list

Six, each reproduced on the current files. Only **N6** was introduced by this round's changes (it
came with the airport-list reconcile), along with the two remainders in section 3 that sit in new
code: the 3× bid left beside the new 1.5× ask cap (B1) and the heavy-check alert timing (B3).
**N1–N5** are older code that round 5 did not catch; I found them by playing a Canadian airline,
following the advisor, and bidding on used aircraft.

**N1. An offer on a used aircraft can disappear without a message.**
*Where.* `actions.js:340` (the first offer on a stale listing sets a new decision month),
`market.js:58` (the monthly refresh expires listings regardless of pending offers).
*Reproduction.* Local carrier, month 14. Offer the asking price on a listing with `firmT ≤ t` and
`expT = t + 1`. Reply: "Offer placed. It will be decided in Apr 1982". Two months later: no
aircraft, no inbox message, the listing is gone. 2 of 2 in the script; the same happened to a
lease offer placed through the live API in the demo game.
*Why it matters.* In clock mode the response window is three months and a stale listing lives
4–10 months, so by the code's own timings roughly four offers in ten on stale listings would be
lost this way (an estimate; I measured it only in test mode). Used aircraft are how every airline
grows before 1990.
*Fix.* Never expire a listing with offers pending (`L.expT = max(L.expT, L.firmT + 1)` when an
offer is placed), and always tell a bidder when a listing closes.

**N2. Canadian airlines have only 26 possible tail numbers.**
*Where.* `market.js:13–17`: all three letters are functions of `tailSeq mod 26`.
*Reproduction.* Found a Canadian trunk: 15 aircraft, 14 distinct registrations (two aircraft are
C-FXFW, seen in the fleet panel). After 100 more deliveries: 26 distinct registrations in total.
*Why it matters.* The game's core object is the individual tail. A 40-aircraft Canadian airline
has every registration twice; "C-FXFW goes into heavy check next month" names two aircraft.
*Fix.* Three base-26 digits of the sequence: `L(n/676) L(n/26) L(n)`.

**N3. The advisor's "Add a daily flight" ignores slots, rights and gates, and feeds on its own
cancellations.**
*Where.* `advisor.js:109` (no room check; the deputy's `roomFor` is not used).
*Reproduction.* Canadian trunk at Toronto, auto-draft, then press **Apply** on every suggestion
each month. Home offers "Add a daily flight on YYZ–ORD — 88% of demand turned away". After three
months: five daily O'Hare departures on one slot and one right, three daily to Denver, Miami and
Fort Lauderdale on one right each. Four of five O'Hare flights are cancelled every month, which
keeps "demand turned away" high, which keeps the suggestion coming. The toast does warn, and
"Needs you" lists it afterwards.
*Fix.* Run `roomFor` before offering an "add"; when it fails, offer "Needs one more slot / right at
ORD — bid on the docket" with a link instead of **Apply**.

**N4. The load-factor deputy cannot add flights at a gate-constrained airport.**
*Where.* `deputies.js:19`: room requires `gatesNeed + 1 ≤ gates held`, but gates are leased to
exactly the need, so there is never a spare one unless the player reserved extras by hand.
*Reproduction.* Three years, six extra idle aircraft each: St. Louis trunk (not constrained) 37
adds; Atlanta trunk 8 adds with 1,015 of 1,020 "demand turned away" route-months blocked; Denver
local 0 adds, 423 of 423 blocked, six aircraft still idle. The pool had dozens of free gates.
*Why it matters.* Every large hub is gate-constrained. Away mode and the harness therefore do not
grow at the airports most players will pick, which also explains part of the scripted airlines'
cash piles.
*Fix.* Test the airport's free pool (as `leaseGatesNow` now does), not gates already held.

**N5. A routine heavy check with no spare is billed as a "schedule cut".**
*Where.* `turn.js:251–258`: the filed schedule is summed from tails operating this month.
*Reproduction.* 14-aircraft local carrier, one aircraft into its check with no spare: "Schedule
cuts cost $440K in severance and dented morale", pilot morale 59.7 → 56.0. The demo inbox shows
the same in April 1981 and February 1982.
*Why it matters.* Any airline with 16 or fewer scheduled aircraft trips the 6% threshold each
time one tail is down: every startup and every Canadian package.
*Fix.* Sum the filed schedule from all scheduled tails, operating or not.

**N6. Host rewind skips the airport-list reconcile (and the schema check).**
*Where.* `index.js:213–215`.
*Reproduction.* Mark a January snapshot with an older `worldSig` and a junk industry table, rewind
to it: the live game keeps the old signature and the junk; no "map has been updated" news.
*Why it matters.* The industry-strength table is keyed by metro position. Rewinding across an
airport-list change attaches it to the wrong markets until the next restart.
*Fix.* `reconcileWorld(snap)` and a `snap.v` check before `games.set`.

Smaller, each seen: `align` given a non-numeric `window` stores it, and later aligns without a
`window` then place nothing ("0 aircraft retimed; 122 could not be fitted", `sched.js:190–195`; the
client always sends one). Static files are not compressed: the globe's first load is about 1.3 MB
(`world-50m.json` 756 KB, `lakes.json` 234 KB, `us-states.json` 115 KB, `network.js` 88 KB,
`index.js:231`). The labor form's inputs have no accessible names. The route panel can say
"3,136 people could not get a seat" on a route at 66% against a ceiling of 80%. Selecting a tail
turns the globe only when its airports are more than 60° from the centre, so a selection can stay
a small smear at the rim. The headquarters list quotes 2019 traffic ("35 M passengers/yr" for
Toronto) in 1981.

---

## 5. The remaining problems, ranked

1. **N1 and N3** — two core loops (buying used aircraft, following the advisor) fail quietly.
2. **N4, with the fleet-renewal gap (old D3)** — the airline does not run itself well enough for
   a 2-hour clock. The load-factor rule is blocked at big hubs, nothing replaces ageing aircraft,
   and nobody is told when a decision opens. 50 years × 6: liquidations in the 1990s (startup),
   2000s (Canadian trunk), 2010s (Atlanta trunk) and 2020s (Dallas trunk); two alive in December
   2030, one with $0 cash. 50 years × 10: two alive, the same as review 05.
3. **Demand against seats (old D1).** Atlanta trunk, 1983, fares fixed at 1.00×, deputies off:
   demand is 1.41–1.81 times the sellable seats in every month (was 2.4) and 26–33 of 33 routes
   are over the ceiling in every month. Passengers by month: 391 414 417 416 421 425 427 447 432
   456 452 450 thousand — a trend, no summer. With the pricing deputy: the average leisure fare is
   1.25–1.26× in all twelve months, the median route sits at 1.30× and the maximum at 1.35×.
   July revenue ($52.2M) is below June ($57.7M). Price position 1.25 is still the best 1981
   setting (+$92M over five years; 1.15: +$81M; 0.85: −$164M).
4. **Where you start (old D2).** Decade one, ten airlines: Dallas trunk 9 points, Denver local
   7.5, Atlanta trunk 7, O'Hare trunk 5, Phoenix local 4.5, Baltimore startup 3, Calgary local 2
   (+4 to +7% a year by 1988–90), Midway startup 1, Toronto trunk 1 (−5.9% in 1990), Las Vegas
   startup 1 (flying 2.0 hours a day). The Toronto trunk's draft uses 9 of 15 aircraft and says
   nothing about the other six; applying every suggestion for 30 months gave −4% to +6% in most
   months (one at −12%) and cash from $38M to $52M. A fresh startup loses 14–21% a year from 1995, 22–41% from 2005 and 30–46%
   from 2015 under deputies, and late joiners are still always startups (`state.js:90`).
5. **Levers with one answer (old D4).** Bag fee, five-year net against baseline: 1981 $30
   +$14M, $60 −$150M; 2010 $30 −$108M, $60 −$202M — it pays in the era that had none and loses in
   the era built on it. Labor: the union's "ask" was negative for four years in both games I
   played (default settlements of −4.5% and −3.0%), and a rejection still returns the answer
   ("something near 0.5% would settle it").
6. **No preview for draft and align, no bulk fleet replacement (old U1, D5).** Admitted.
7. **B1 remainder** — cap bids on player listings at 1.5× appraisal or route them through the
   trade guard.
8. **Docket realism.** 181 lots in March 1984: 103 rights (Pudong, Incheon, Kansai and Dubai among
   them), 74 EAS, 4 slot lots. Doha has gone; airports that did not exist have not.

---

## 6. Numbers

### 6.1 Ten airlines, 1981–1990 (historical; deputies plus the harness's simple buyer)

| Airline | Type, flag, base | 1982 net | 1985 net | 1988 net | 1990 net | Cash 1990 | Decade index | Points |
|---|---|---|---|---|---|---|---|---|
| Douglas Trunk | trunk, US, Dallas | 0.2% | 9.3% | 11.0% | 6.4% | $648M | 1,263 | 9 |
| Local Jet | local, US, Denver | 7.1% | 14.0% | 15.9% | 11.6% | $339M | 1,906 | 7.5 |
| Trunk Air | trunk, US, Atlanta | 0.1% | 7.0% | 11.1% | 6.6% | $640M | 1,221 | 7 |
| TriStar Lines | trunk, US, O'Hare | 0.3% | 7.1% | 8.1% | 5.1% | $547M | 1,026 | 5 |
| Seven Three | local, US, Phoenix | 2.8% | 10.9% | 12.4% | 7.4% | $186M | 1,029 | 4.5 |
| Cheap Seats | startup, US, Baltimore | 9.8% | 14.0% | 16.1% | 11.5% | $101M | 903 | 3 |
| Western Can | local, Canada, Calgary | 0.3% | 0.6% | 7.1% | 4.2% | $54M | 538 | 2 |
| Startup Air | startup, US, Midway | −2.2% | 1.5% | 8.5% | −1.5% | $23M | 216 | 1 |
| Maple Air | trunk, Canada, Toronto | −4.0% | 1.6% | 2.7% | −5.9% | $43M | 124 | 1 |
| Sun Startup | startup, US, Las Vegas | −5.4% | −23.4% | −14.5% | −14.7% | $0.3M | 15 | 1 |

Against review 05: US trunks 5–7% in 1990 (was 9–11%) and near zero in 1981–82; trunk cash is 58%
of a year's revenue in 1990 (was 82%); the local is still at 12–16%. Maximum turn 433 ms (was
3.6 s). State 1.7 MB. No liquidations in the decade.

### 6.2 Era starts (four airlines, fresh fleets, five years, net margin by year)

| Start | Trunk, Atlanta | Local, Denver | Startup, Midway | Trunk, Toronto |
|---|---|---|---|---|
| 1995 | 6.7, 9.9, 9.7, 11.9, 10.2% | 12.6 → 11.2% | −14.3 → −20.8% | 11.4 → 9.7% |
| 2005 | 2.5, 5.6, 3.7, −0.7, 6.6% | 3.5, 4.1, 3.7, −3.3, 6.7% | −25.6 → −41.3% | 2.9, 2.6, 3.2, −6.2, 5.9% |
| 2015 | 9.5 → 10.7% | 9.4 → 5.7% | −30.0 → −45.8% | 7.9 → 7.5% |

### 6.3 Long runs

- 50 years × 6: two alive in December 2030 (Denver local, index 585; Phoenix local, index 23,
  $0 cash). Maximum turn 272 ms, state 2.6 MB.
- 50 years × 10: two alive in December 2030 (Denver local, index 444; Phoenix local, index 135),
  both losing 13–14% a year. Dead by year: 1 by 1995, 3 by 2010, 6 by 2015, 7 by 2020, 8 by 2025.
  The same count as review 05. Maximum turn 405 ms, state 4.0 MB.
- The 10 years × 10 run repeated after the mid-review code change gave identical standings
  (maximum turn 317 ms).

### 6.4 Lever sweep (trunk at Atlanta, three-airline field, five-year net against baseline, one seed)

| Lever | 1981 start (baseline $97M) | 2010 start (baseline $26M) |
|---|---|---|
| Price position 0.85 / 1.15 / 1.25 | −$164M / +$81M / +$92M | −$144M / −$55M / −$116M |
| Bag fee $30 / $60 | +$14M / −$150M | −$108M / −$202M |
| Maintenance 80% / 125% | +$1M / −$58M | −$96M / −$23M |
| Fare restrictions 0 / 1 | −$81M / −$2M | −$161M / +$6M |

### 6.5 Scale and server

- Ten airlines × 150 aircraft: section 3, B5. One player's state 0.46 MB, 0.088 MB gzipped, built
  in 14 ms; gzip 5 ms; save 2.6 MB; a draft from a hub at that size takes about 1.6 s.
- Demo game over HTTP: `/state` 239 KB plain, 57 KB gzipped, 6–12 ms; `/static` 214 KB → 42 KB;
  `/suggest` 42 ms cold, 1 ms cached.
- Globe (954 × 636 canvas): outlines rebuilt in 14–36 ms when the globe comes to rest, a frame
  drawn in under 1 ms.
- World reconcile after an airport-list change (three airlines, 1985): revenue −6% and profit
  about −30% for the first six months, back to the control by months 13–18. It works; say so in
  the news item.

---

## 7. The new work: world and globe

- **601 airports.** The static payload has 601; the wizard lists market size and "gate-constrained"
  per city; small Canadian and northern-US fields (Thunder Bay, Timmins, Sudbury, North Bay,
  Traverse City, Escanaba) appear as you zoom.
- **Globe.** Drag turns it, the wheel zooms about the centre from the whole sphere (scale 232) to
  a province (4,300+), double-click and the +/− buttons zoom, ⟲ returns to the main hub. At rest
  it redraws with fine coastlines for the visible cap only. With the whole globe in view only the
  largest airports and the player's own stations are drawn; regional airports and their labels
  fade in between. All five Great Lakes, Georgian Bay and the Ontario–Quebec line are visible at
  regional zoom. The flat US/Canada map keeps the lakes, state and province lines and the
  slot/gate markers.
- **Selection.** A deep link to an airport on the far side turned the globe and opened its card.
  Selecting a tail draws its day in orange. It does not zoom in to a small rotation, and it does
  not turn while the airports are within about 60° of the centre.
- **Phone.** No sideways scrolling on Home, Network, Fleet, Schedule, Routes, People or Industry
  at 375 px. The globe has no pinch zoom; the buttons work.

---

## 8. Would I let the friend group start today?

**A test-mode shakedown: yes, today.** End-turn mode, 1981 start, three to six players, one or
two evenings, "anyone can end the month" switched off once more than three people are in, trade
guard on. Tell the group: Canadian trunk and the two-727 startup are hard mode; do not press
**Apply** on an "Add a daily flight" to a slot airport or a foreign city without checking slots
and rights; if a used-aircraft offer produces no message after two months, place it again;
reserve two or three extra gates at a gate-constrained hub if you want the load-factor deputy to
grow there.

**The 51-day clock campaign: not yet.** Fix the must-fix list first (two or three days), then
run **1981–2001** ("deregulation to 9/11" is already a preset) with four to eight players on the
2-hour clock, the default 12-month window, late join off or accepted as hard mode, and a Discord
webhook. Leave 2001–2031 for a second campaign, after a fleet-renewal deputy exists and the
harness has shown six of ten scripted airlines reaching 2031.

---

## 9. Must fix, and tune later

### Must fix before the clock campaign
1. **N1** — offers on stale listings.
2. **N3** — room check on advisor "Add" suggestions.
3. **N4** — `roomFor` against the free gate pool.
4. **N2** — Canadian tail numbers.
5. **N5** — severance on an unspared heavy check.
6. **N6** and a **save-migration hook** — the first balance patch will land mid-campaign, and
   today a schema bump makes the server skip the game at boot (`index.js:250`).
7. **Per-player notification** — at least one Discord line per airline per game year, with a
   mention when a contract, a trade or insolvency is waiting.
8. **B1 remainder** — bids on player listings capped at 1.5× appraisal.
9. **B3 remainder** — heavy-check alert in the month that decides it; no false alert after.
10. **Tests** for B1, B2, B4 and N1–N5. The suite is still the seven tests of round 5.

### Tune later
- Demand against seats, visible seasons, the constant +30% fare (D1).
- Fleet-renewal deputy; a harness that fails when fewer than six of ten survive (D3).
- Canadian trunk package and what the draft does with aircraft it cannot place; a late-joiner
  package that is not always a startup (D2).
- Bag fees by era, labor hints, bank economics (D4).
- Previews for draft and align; bulk fleet replacement; multi-route add (U1, D5).
- Docket: hide airports before they opened; fewer lots.
- Compress static files; rate-limit `/suggest`; one shared suggestion cache per airline per month.
- Remaining malformed-input throws; pinch zoom; zoom-to-selection on the globe.

---

## 10. The three changes that would raise the score most

1. **Make the automation trustworthy end to end (N1, N3, N4, N5, a fleet-renewal deputy,
   per-player notification).** These are what a 2-hour clock leans on. Manageability 7.7 → 8.3,
   multiplayer 7.7 → 8.2, technical 7.5 → 8.0, and the harness becomes evidence for 2001–2031.
2. **Size demand to the seats and let the seasons show (D1), then fix the two weak starts (D2).**
   Tie the industry's retreat to seats offered, price by season around the position, and re-fleet
   the Canadian trunk. Balance 6.7 → 7.5, fun 7.6 → 8.0, realism 7.8 → 8.2.
3. **Lock the fixes in (tests for every round-5 and round-6 bug, a save-migration hook, a
   campaign run that fails on its targets).** Small work that turns "passes when I probe it" into
   "cannot regress". Technical → 8.2, and it is what lets a balance patch ship in week three of a
   campaign.

With the first and third I would expect 8.0–8.2 overall; with all three, about 8.4.

---

## 11. How the numbers were produced

- `npm test`; `node tools/balance.mjs --years=10 --n=10`; `--years=5 --start=1995 | 2005 | 2015`;
  `--years=50 --n=6`; `--years=50 --n=10`.
- Probe scripts outside the repository, importing `server/sim`: the loan exploit and a 3× cash
  purchase; a 798-case malformed-input sweep with a non-finite scan of the airline, market, docket
  and trades after each case; alerts and heavy-check timing; align-undo expiry; licence refunds;
  ten airlines padded to 150 aircraft on two hubs each; advisor and turn timings with three of ten
  on holiday and with the growth deputy on for all; monthly demand, seats and fares; lever sweeps;
  load-factor-rule adds at Atlanta, St. Louis and Denver; tail numbers; severance; stale-listing
  offers; world reconcile against an identical control game.
- A private server for WebSocket membership, gzip, concurrent end-turn, rewind onto an edited
  snapshot, a docket bid, a lease offer, and a 30-month Canadian-trunk game played by applying
  every advisor suggestion through the API.
- Limits: scripted airlines do not renew fleets and grow poorly (partly N4); sweeps are one seed
  in a three-airline field, so read ±$10M as noise; the stress fleets are clones of 1981
  narrowbodies; browser screenshots failed for the second half of the session.
