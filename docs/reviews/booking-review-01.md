# Book a flight ("Bravo Travel") — outside review 01

Reviewer: outside product designer (consumer flight search, fare calendars, checkout) with airline pricing background.
Date of review: 20 Nov 2026. Build reviewed: the working tree at `I:\bravoairwaysv2` as served on :3404 ("Booking skies 2012", Jan 2013) and :3000 ("Demo skies", Apr 1985).

## Verdict

**Overall: 7.2 / 10 — just under the 7.5 pass mark.**

This is a far more complete booking product than a "flavor page" needs to be: a hero search with a priced date picker, a seven-day fare strip, a month fare calendar, a price-insight panel that is honestly derived from fetched data, branded fare ladders, seat maps, era-correct tax breakdowns, a three-step select → return → review flow, deep links that survive reload and back/forward, Explore, recents, and clean light, dark and 375 px layouts. It looks and behaves like a credible consumer site.

It misses the mark because of a handful of defects a player will hit in ordinary use, most of them in pricing consistency and data freshness:

- the cheapest "Basic" fare is routinely priced **above** Main cabin and Flexible when booking 3–8 days out;
- a player who changes a fare and comes back to check sees the **old price** until the page is reloaded;
- round trips never apply the Saturday-night rule the fare rules print;
- four travellers asking for Business are told no flight "has a Business cabin";
- the same flight can appear twice, and two different flights can share a flight number.

None of these is deep. Fixing the five items in "What would raise the score most" should put this at 8 or better.

## Scores

| # | Criterion | Score |
|---|---|---|
| 1 | Fit to the client's request | 8.3 |
| 2 | Search and results experience | 7.7 |
| 3 | Pricing realism and consistency | 6.3 |
| 4 | Use of the game world | 7.4 |
| 5 | Visual design and polish | 8.2 |
| 6 | Robustness and technical quality | 6.8 |
| | **Overall (holistic)** | **7.2** |

Why each score:

1. **Fit (8.3).** Everything the client listed is present: routes, prices, fares, classes, far-out dates changing the price, the trappings of a modern site. The "Booking on" day selector is a clever answer to "dates far out affect pricing" in a game whose clock is monthly. Held back by Explore having no prices and by round trips being two unrelated one-ways.
2. **Search and results (7.7).** Form, strip, calendar, sorting, facets with counts and lowest fares, "only" shortcuts, details and review are all good. Held back by the duplicate-card bug, the wrong "+2" day marks, the misleading empty state for parties, a strip and calendar that ignore the chosen cabin, and filters that are lost on share or reload.
3. **Pricing (6.3).** The shape is right: lowest fares 6–15 weeks out, a steep climb inside 21 days, Friday and Sunday about 17% dearer than Tuesday, Wednesday and Saturday, mild seasonality, excellent era taxes, fully deterministic. But the ladder inverts, totals do not equal base plus taxes in a fifth of fares, the Saturday rule is printed and not applied, premium cabins never move, and the top of the Economy ladder is too flat.
4. **Game world (7.4).** Real tail timetables, real cabin layouts, hub connections with minimum connecting times, regional partners, lie-flat flags, era fare names, links back into route planning. Held back by stale data after a player's own changes, colliding flight numbers, no alliance or codeshare presence, and a thin and sometimes odd "Other airlines" picture.
5. **Design (8.2).** Confident, consistent, legible in both themes, no horizontal overflow at 375 px. Minor: fare cells out of price order, urgency styling on "9 seats left", tall cards on a phone, a plain dot map.
6. **Robustness (6.8).** No console errors beyond expected 400s, good error and empty states, fast (0.14 ms warm search, 4 ms calendar), sensible rate limiting with a client throttle. Held back by two stale caches, duplicate DOM ids and keys, and the arithmetic slips below.

## What I verified, and how

**In the browser** (built-in browser pane, 1355 px wide, real clicks and typing; screenshots worked except for two timeouts that succeeded on retry):

- 2013 game as a non-player (bk6): home, hero form, airport picker (typed "new york" and "KLAX"), priced date picker, one-way and round trip, 1, 2 and 4 travellers, Any cabin and Business, searches ORD–SFO, ORD–MCO, ORD–LHR, SFO–LHR, LGA–LAX (multi-airport cities), HNL–JFK, YYZ–YVR, LBF–ORD (unserved town), ORD–MDW (same city), an out-of-window date, a malformed link.
- Flight details (seat map, amenities, fare rules, price breakdown), select → return → review, reload of the review deep link, back and forward through the steps, "Booking on" day 1 → 21, a filter checkbox, the sort menu, a fare-calendar day, Explore, light theme, ICAO toggle, a 375 × 812 viewport.
- 1985 game as a player (demo, Gateway Air): home defaults, STL–NYC round trip, DEN–BWI connection, details, Explore from DEN.
- Stale-price test on a private copy of the 2013 server (port 3411, started and stopped by me): changed one fare through the API as the airline's owner, then revisited the search in the open page.

**By script** (Node, importing `server/sim/booking.js` against a copy of the saved game; and the HTTP API on :3404):

- 19,488 searches across 29 airports, 12 date and booking-day combinations and 1 or 4 travellers: 70,584 itineraries, 155,705 fares checked for arithmetic, ladder order, seats versus party size, minimum connecting time, duration sums, unique ids, and determinism.
- Advance-purchase tables on three routes, weekday averages, month-by-month prices, edge inputs, the Saturday rule, party size 1–9, seats-left distribution, "Other airlines" samples, arrival-day arithmetic, flight-number collisions (in the game and simulated at scale), server cache staleness, endpoint timings, and both rate limits.

**Not verified:** a large game (dozens of airlines, hundreds of routes) — only a 5-airline and a 3-airline game were available, so performance and the 80-itinerary cap are judged from these plus code reading. A month tick while the page is open. Screen readers, touch input, browsers other than the built-in pane. Clipboard copy for "Share". The on-screen "reservations desk is busy" state (the limits were triggered by script only). Keyboard navigation inside the calendar grid beyond Escape returning focus (read in code, not exercised). Alliance and codeshare behaviour (neither test game has one).

Side effects of the review: nothing in the repository was changed except this file. Game data on :3404 and :3000 was not modified. In the browser profile I signed in to the local servers with the seed test accounts, and bk6's recent-searches list on :3404 gained entries; theme, code mode and booking day were put back.

## Problems, ranked

### A. Bugs

**A1. The cheapest fare brand costs more than the brands above it, 3–8 days before departure.** *(engine)*

- See it: `#/<game>/book/ORD/SFO/2013-01-05` with "Booking on" 1 Jan. Pacific Crest PC185 shows Basic **$437**, Main cabin **$386**, Flexible **$419**. `#/…/book/ORD/LHR/2013-01-04`: Meridian MD394 shows Basic **$805**, Main cabin **$618**, Flexible **$670**.
- Scale: in the scripted sweep, 476 itineraries had Basic above Main, 379 had Basic at or above Flexible, 299 had Basic at or above Premium economy. They sit between 3 and about 8 days out, on airlines with `restrict > 0.6`; at 7 days Pacific Crest still shows Basic $401 against Main $380.
- Cause: `booking.js:139` lets the saver climb with `advanceCurve × DOW × squeeze` with no ceiling, while `booking.js:157` pins Main at `min(flex × 0.92, …)`.
- Knock-on: the cheapest price on the flight stops rising about a week out, because Main is already the lowest fare; the "Basic" cell is then a dearer, more restricted fare nobody would choose.
- Fix: build the ladder top-down. Compute Flexible, then Main, then offer the saver only while `saver ≤ main × 0.93`; otherwise withdraw it (that *is* what "sold out of the discount bucket" means) and let Main be the walk-up price. Add an invariant test: within a cabin, non-refundable ≤ refundable and each brand ≤ the next.

**A2. A player's own changes do not show until the page is reloaded.** *(client and engine)*

- See it (done on a private copy): search ORD–SFO for 4 Feb as Meridian's owner: Basic $245. Cut the route's leisure fare (`routeSet pL 0.8`). The API now answers $179. In the open page, go to Routes and back to the same search: still **$245**, and no `/flights` request is sent.
- Cause, client: `scopeOf` (`_book.js:198-203`) keys the cache on game month plus route count and frequency only; the module-level `cache` (`_book.js:110`) never expires.
- Cause, engine: `world()` (`booking.js:45`) reuses its flight list while `stampOf` (`booking.js:70`) is unchanged, and that stamp ignores operating days, cabin layouts and aircraft type. Script: set `days = 0` on the aircraft flying ORD–SFO, search again, the three flights are still sold; clear `game._book` and they are gone.
- Why it matters: "I changed my fare, how do I look next to the competition now?" is the main competitive-intelligence use, and it silently shows the old answer.
- Fix: bump a per-game revision counter on every successful action and tick; send it in `state`; use it as both the client scope and the engine cache stamp. Failing that, give client entries a 30–60 s lifetime and clear them on the WebSocket `update` message.

**A3. Round trips ignore the Saturday-night rule that the fare rules print.** *(client; small engine wording change)*

- See it, 1985 game: `#/…/book/STL/LGA/1985-05-06/1985-05-09` (Monday to Thursday). Super Saver $100 is on sale; its rules read "No changes; Saturday-night stay required".
- Cause: the engine supports this (`booking.js:112-113, 154`; with `ret=1985-05-09` the saver is withdrawn), and `docs/API.md` documents `ret`/`out`, but `flightParams` (`_book.js:204`) never sends either. Confirmed in the network log: no request carries `ret` or `out`.
- Fix: send `ret` on the outbound query and `out` on the return query (and in `calParams`, so the return calendar reflects the stay). When the rule removes the saver, show a one-line reason on the card ("Super Saver needs a Saturday-night stay — move the return to Sun 12 May to save $62"). In the engine, decide whether the rule still applies to player airlines after about 2005 (line 225 already drops it for other airlines) and make the rule text say so in every era: from 1995 the text reads only "No changes" while the rule is still enforced.

**A4. The same flight is listed twice, and choosing one selects both.** *(engine, then client)*

- See it: `#/…/book/ORD/MCO/2013-01-12`. Two identical cards "MD134 15:50 → 19:13". Click Select on one: two cards are marked selected, two details panels open, and the DOM has a duplicate id `bkd-ah_MD134ORD15_50`.
- Cause: two aircraft fly the same leg at the same minute (a copied timetable). `it.id` (`booking.js:230`) is airline + flight + origin + time, so it is not unique; 96 duplicate ids in the sweep.
- Fix: in the engine, merge legs with the same airline, pair and departure minute into one itinerary (sum the seats, or mark "2 aircraft"); include the tail or an index in the id as a backstop. In the client, never key or select on an id that can repeat.

**A5. Different flights share a flight number.** *(engine)*

- See it, 1985 game: STL–LGA lists **GW750** at 12:50 and **GW750** at 13:00, both Boeing 727-200. In the 2013 game: LS1464 at 21:30 and 21:35; MD590 at 23:34 and 00:04.
- Cause: `flightNo` (`booking.js:73-77`) is `100 + hash(pair) % 90 × 20 + floor(dep / 75) × 2`: one number per 75-minute slot, 90 route buckets, and neighbouring buckets overlap (slot offsets run to 38, bucket spacing is 20).
- Scale (simulated with the real hash): a hub with 20 spokes and four daily flights each way has 8% of flights sharing a number; 80 spokes 16%; 150 spokes 29%.
- Fix: assign numbers once per airline per month inside `world()`: sort flights by route rank then departure, hand out the next free even or odd number, keep 1–99 for the trunk routes, and store them so both directions pair up (GW740/741). Uniqueness is then guaranteed.

**A6. "+2" arrival day on connections of "Other airlines" that cross midnight.** *(engine or client; pick one convention)*

- See it: `#/…/book/HNL/JFK/2013-01-12`. The 17:27 departure, 12 h 14 m, shows arrival "11:41 **+2**"; the true answer is +1. Same for the 13:44.
- Scale: 42 of 1,270 itineraries in a sample of big-city pairs; all are other-airline one-stops. Player flights were right in all 524 legs checked.
- Cause: `booking.js:219` sets the second leg's `arrDay` relative to the start of the journey, while `legView` uses "relative to this leg's departure"; `enrich` (`_book.js:213-221`) adds them up as per-leg values and counts the midnight twice.
- Fix: make line 219 per-leg like everything else, or better, have the engine send `depDay` and `arrDay` relative to the journey date for every leg and delete the inference in `enrich`.

**A7. Four travellers asking for Business are told there is no Business cabin.** *(engine and client)*

- See it: `#/…/book/ORD/SFO/2013-01-09?pax=4&cabin=J`. "No flights match your filters. None of the 8 flights on this day has a Business cabin." Four of them have a Business cabin (19 seats on each Meridian 737). The header reads "0 flights from 0 airlines".
- Cause: `booking.js:164-165` drops every fare with fewer seats left than the party. Premium cabins usually come out with 2–5 seats "left", so with 4 or more travellers Premium economy, Business and First vanish from every flight, and so do all saver fares. The client's "Not enough seats" state (`fareShort`, `_book.js:232`; `book.js:184-196`) is ready and can never trigger.
- Fix: do not strip. Return the fare with `seatsLeft` and either let the client show it disabled ("only 2 left at $802"), or do what airlines do: price the whole party in the next bucket up (for example the next brand's price, or `base × 1.15`) and say so. Correct the empty-state wording in `book.js:365`.

**A8. Total is not base plus taxes in about one fare in five.** *(engine)*

- Evidence: 31,973 of 155,705 fares. Example `MD394 flex 632 + 24 ≠ 655`.
- Cause: `mk` (`booking.js:144`) and `mkR` (`booking.js:223`) round base, taxes and total independently.
- The page hides it by recomputing base as total − taxes (`_book.js:316`), so the breakdown shows "Base fare $331.00" for a fare the API calls 332.
- Fix: round base and taxes, then `total = base + taxes`. Better: keep cents for taxes, as real itineraries do.

**A9. The date strip and fare calendar ignore the chosen cabin.** *(client)*

- See it: `#/…/book/SFO/LHR/2013-03-15?cabin=J`. The only card is Business $1,969; the selected day in the strip says **$434**, and the calendar and "is typical for March" verdict are Economy too. The insight footnote admits it; the strip does not.
- Cause: `calParams` (`_book.js:205`) has no `cabin`, although `fareCalendar` accepts one (`booking.js:247`).
- Fix: pass `cabin` when it is not "any".

**A10. Smaller defects.**

- Scroll position is kept when going from a scrolled results page to Explore (`window.scrollTo` exists only in `ResultsPage`, `book.js:525`). *(client)*
- "9 seats left at this price" appears on essentially every saver fare booked more than a month out (139 of 139 at four months) because `seatsLeft` is clamped to 9 (`booking.js:156`) and the card prints any non-null value in a warning colour (`book.js:184`). Real sites only speak up when few are left. Fix: send `null` above 6, or show the line only at ≤ 5. *(engine or client)*
- Fare cells are not in price order: "Flexible $400" sits left of "Extra legroom $373". Sort within the ladder by cabin, then price. *(client, `book.js:297`)*
- 29 February can never be booked, and the booking day stops at the 28th (`DAYS_IN`, `booking.js:14, 102, 106`). Invalid days are clamped silently (31 Feb → 28 Feb with `ok: true`). Acceptable as a documented simplification; worth one line in the API notes. *(engine)*
- Typing "new york" in the airport picker offers JFK, LGA and Newburgh but not Newark, while the hint under the form says "New York = JFK, LGA, EWR and more". Match on metro membership too, and offer a "New York — all airports" row. *(client, shared `AirportPicker`)*
- The rate limiter records rejected attempts as well (`index.js:68`), so a client that keeps hammering never recovers. Only count accepted requests. *(server)*
- On a same-city search the strip says "No flights" under every day beside the correct error. Hide the strip on a 400. *(client)*

### B. Pricing and realism

**B1. The Economy ladder is too flat at the top for restrictive carriers.** *(engine)*
ORD–SFO, 2013, Meridian: lowest advance fare $218–$254; walk-up cheapest $369; Flexible $400. That is 1.5–1.8× from bottom to top. A legacy carrier in 2013 sold that market at roughly $180–$250 in advance and $600–$900 unrestricted, 3–4×. The cause is structural: `REF_BIZ / REF_LEIS = 2`, and Main is capped at 92% of Flexible. The 1985 game reads much better (Super Saver $100, Full coach $206, First $414 on a TriStar), because 2× was about right then. Suggestion: scale the booking-page Flexible fare by era and restrictiveness (say `flex × (1 + 0.9 × restrict × clamp((year − 1985) / 20, 0, 1))`) for display, leaving the simulation's reference fares alone.

**B2. Business and First never move.** *(engine)*
`booking.js:161-162` price them from `flex` only. ORD–SFO Business is $802–$832 at 0 days and at 349 days, Tuesday or Friday, January or July. By the 2000s discounted advance-purchase premium fares were normal. Suggestion: after about 1995 add a non-refundable "Business saver" at roughly 60–70% of the flexible price with a 14-day rule, and give premium cabins a third of the Economy lead-time and weekday swing.

**B3. Party size.** *(engine)* Covered in A7. Besides the vanishing cabins, the price for four is always 4 × the one-seat price or nothing; real systems reprice the whole party at the highest bucket needed.

**B4. "Other airlines" are thin and sometimes odd.** *(engine, `booking.js:199-229`)*

- At most four departures a day in any market: JFK–LAX and BOS–MIA at full strength show three. For the largest markets scale with demand, up to 8–10 rows, or one row labelled "about 14 more departures through the day".
- Anything over 2,600 miles is forced through a hub (`booking.js:211`): ORD–LHR via Detroit, LAX–LHR via Salt Lake City, JFK–Tokyo via Philadelphia, Honolulu–Seattle via Portland. These trunk routes had many nonstops. Let dense long-haul markets be nonstop, and choose hubs by size and plausibility rather than least detour (Seattle–Miami via Tampa is the least-detour answer, not a real one).
- Times are not checked: Seattle 16:51 → Tampa 00:16, depart 01:20 → Miami 03:11. Clamp connections to 06:00–23:00 or shift the departure.
- The discount fare is never withdrawn, even on the day (DEN–BWI 1985, 2 days out: Discount $206 against Full $278). Fine as a simplification, but then the label "Discount" at 0 days could read "Lowest available".

**B5. International taxes are light.** *(engine, `booking.js:35`)* SFO–LHR Business shows $16.90 + $4.50 + $2.50. A 2013 transatlantic ticket carried well over $100 in government charges each way from London, plus carrier surcharges of several hundred dollars. A single "Foreign government taxes" line and, from about 2005, a "Carrier-imposed surcharge" line would add a lot of period flavour.

**B6. What is right, and should be kept.** The lead-time curve (minimum at 45–110 days, about +59% at 0–2 days on restrictive carriers, about +35% on the simple-fare carrier), weekday pattern, connection discount, the two-price structure for low-`restrict` airlines, bag fees by policy, US ticket tax by year (8% in 1985; 7.5% + segment tax + PFC + security fee in 2013), and complete determinism (0 differences across 19,488 repeated searches).

### C. Gaps against a modern booking site

1. **Explore has no prices.** *(client; one new engine call)* It lists destinations and weekly frequency only. "Where can I go from here for under $200" is the heart of a modern Explore. A `GET explore?from=` returning the lowest fare per destination for a default date would do it.
2. **Round trip is two one-ways.** *(client)* Stated honestly on the review page, but there is no combined "round trip from $X" on outbound cards and, until A3 is fixed, no round-trip rule either.
3. **Filters and sort are not in the link.** *(client, `book.js:313-314`)* "Share this search" drops them, and they reset on reload.
4. **No alliance or codeshare presence.** *(engine and client)* The engine already sends `alliance` on each airline; the page never shows it, there is no alliance filter, and connections are only ever within one airline at its own hubs. Players who sign a codeshare would expect to see it sold here.
5. **No airline-by-airline comparison.** *(client)* For competitive intelligence a small matrix (airlines down, lowest Economy / Premium / Business across, nonstop or connection, flights a day) above the list would say more than the facet panel.
6. **Per-traveller prices only on cards** with no "show total for 4" toggle. *(client)*
7. **Smaller:** calendar popover shows one month (two is the norm on desktop); no "nearby dates ±3" grid for round trips; no arrival-time sort; 24-hour clock in a 1985 US setting; the route map is dots without coastlines; five fare cells make each card about a screen tall on a phone (collapse to "from $245 · 5 fares" until tapped).

## The five changes that would raise the score most

1. **Make the fare ladder monotonic and widen its top** (A1, B1, B2). Engine. The single most visible fault; it also undermines the page's own "prices rise sharply inside 21 days" story.
2. **Make the page tell the truth after a change** (A2). Client and engine: one revision counter used as cache scope on both sides.
3. **Make round trips real** (A3, A9, C2): send `ret`/`out` and `cabin`, explain a withdrawn saver, show a round-trip total on outbound cards. Mostly client.
4. **Give flights a sound identity** (A4, A5, A6): unique flight numbers assigned per airline, identical departures merged, unique itinerary ids, one convention for day offsets. Engine.
5. **Handle parties and seat counts like an airline** (A7, B3, the "9 seats left" noise): flag short fares instead of stripping them, reprice the party in the next bucket, show scarcity only when it is scarce. Engine and client.

After those, the next most valuable are prices in Explore (C1) and a more believable "Other airlines" picture (B4).

## Measurements

| Check | Result |
|---|---|
| Warm search, engine | 0.14 ms (first search of the month 8.8 ms) |
| Month fare calendar, engine | 3.6 ms |
| `GET flights` / `GET farecal` over HTTP | 12 ms / 8 ms; 13 KB for 8 itineraries |
| Slowest of 19,488 searches | 8.3 ms |
| Determinism | 0 differences |
| Fares where base + taxes ≠ total | 31,973 of 155,705 |
| Ladder inversions (Basic > Main) | 476 itineraries, 3 to about 8 days out |
| Duplicate itinerary ids | 96 |
| Fares offered with fewer seats than the party | 0 (they are removed instead) |
| Connections under minimum connecting time | 0 |
| Connection duration ≠ legs + layover | 0 |
| Player-leg arrival time or day wrong | 0 of 524 |
| Other-airline itineraries with wrong day mark in the page | 42 of 1,270 sampled |
| Rate limits | 429 on the 121st search and 41st calendar within a minute, as documented |
| Console errors in the browser | none, other than the expected 400 responses for invalid searches |

## Advance-purchase sample (one way, per person, taxes included)

ORD–SFO, travel Wed 23 Jan 2013, booking day varied; later rows are the 20th of later months booked on 1 Jan.

| Days out | Meridian (restrictive) lowest / Main / Flexible | Sunbird MDW–DEN (simple fares) Low / Anytime | Other airlines Discount / Full |
|---|---|---|---|
| 0 | — / 369 / 400 | 171 / 202 | 341 / 409 |
| 3 | **402** / 369 / 400 | 160 / 202 | 305 / 409 |
| 7 | 331 / 370 / 401 | 147 / 202 | 269 / 409 |
| 14 | 275 / 370 / 401 | 134 / 202 | 230 / 409 |
| 22 | 241 / 326 / 401 | 127 / 202 | 207 / 409 |
| 49 | 218 / 297 / 407 | 128 / 199 | 197 / 409 |
| 109 | 212 / 289 / 406 | 133 / 204 | 197 / 409 |
| 349 | 259 / 350 / 430 | 142 / 209 | 247 / 409 |

The bold cell is the inversion in A1.
