# Book a flight ("Bravo Travel") — outside review 02

Reviewer: outside product designer (consumer flight search, fare calendars, checkout) with airline pricing background.
Date of review: 20 Nov 2026. Build reviewed: the working tree at `I:\bravoairwaysv2` as served on :3404 ("Booking skies 2012", Jan 2013) and :3000 ("Demo skies", Apr 1985), plus a private copy of the 2013 game on :3421 for anything that changes a game.
Previous review: `booking-review-01.md` (7.2 / 10, below the 7.5 pass mark).

## Verdict

**Overall: 8.1 / 10 — pass (mark 7.5).**

The five faults that kept review 01 under the line are gone, and I could not make any of them come back:

- the fare ladder never inverts (0 cases in 1,246,095 fares; review 01 found 476 itineraries);
- a player's own fare change shows on the open page without a reload;
- round trips apply the Saturday-night rule, say so, and offer the date that fixes it;
- four travellers in Business get Business; fares with too few seats are shown and marked, not removed;
- no duplicate cards, no shared flight numbers, no wrong day marks, and every price is base + taxes to the cent.

On top of that the page gained what a competitive-research tool needs: an airline-by-airline comparison with "vs yours" figures, prices in Explore, filters and sort in the link, a per-traveller / whole-party switch, a 12-hour clock, and a fare list that folds on a phone.

**"Popular routes": confirmed gone.** There is no such section on the home page (which is: hero form, recent searches, a compact Explore), and the word "popular" does not occur anywhere under `client/`.

What keeps this at 8.1 and not higher is one theme with two halves, and a handful of smaller things:

1. The "Other airlines" stand-in now produces up to ten separate cards a day, each with the same three fares, and they sort above the player airlines' flights in most markets. On a phone the first real flight in Chicago–San Francisco is 4.8 screens down.
2. Those cards are also priced without the fences the player airlines get, so inside a week they undercut every restrictive player airline by about 40%.
3. On a round trip the fare calendar prices days after the return date against the old return date; click one and the price is different.
4. A rival's fare change does not reach an open page until something else makes the client refetch the game.

None of these is deep. Details, causes and fixes are below.

## Scores

| # | Criterion | R01 | R02 | Why |
|---|---|---|---|---|
| 1 | Fit to the client's request | 8.3 | **8.7** | Everything asked for is there and works: routes, prices, fares, classes, far-out dates and the booking day moving prices, all the furniture of a modern site. Explore now has prices and round trips are real. Held back because "a sense of what is out there" is partly drowned by generic rows (N1). |
| 2 | Search and results experience | 7.7 | **8.0** | Compare table, shareable filters and sort, party toggle, honest "not enough seats" state, arrival sort, withheld-fare notes, folded ladders on phones. Held back by N1, the round-trip calendar (N3), the Business / First split in the cabin picker (N7), and the home form losing its airports when the booking day changes (N9). |
| 3 | Pricing realism and consistency | 6.3 | **7.8** | Arithmetic exact, ladders monotonic, 3.1× from Basic to Flexible on a 2013 legacy carrier, premium cabins move, Saturday rule applied, period taxes with a carrier surcharge. Held back by Other airlines pricing (N2), scarcity lines on nine cards in ten inside seven weeks (N5), odd connecting points (N6), and very mild seasonality. |
| 4 | Use of the game world | 7.4 | **8.0** | Fresh after the player's own changes, unique paired flight numbers, merged double departures, alliance badge / filter and codeshare line in place, "vs yours" in the comparison, links into route planning. Held back by rivals' changes not arriving (N4), codeshares being a label only, and Explore listing only where player airlines fly. |
| 5 | Visual design and polish | 8.2 | **8.4** | Still confident and consistent in both themes; no horizontal overflow at 375 px; the comparison table and the folded ladder are good additions. Held back by the wall of identical grey cards, restricted fares that do not say "Non-refundable" on the card (N10), mixed per-person and whole-party figures, a dot map. |
| 6 | Robustness and technical quality | 6.8 | **8.2** | 0 invariant failures in 70,880 scripted searches; determinism; exact rate limits that recover; deep links, reload, back / forward and a month tick all behave; no console errors beyond expected 400s. Held back by N3 and N4. |
| | **Overall (holistic)** | **7.2** | **8.1** | |

## Review 01 findings: pass / fail

| ID | Finding in review 01 | Now | Evidence |
|---|---|---|---|
| A1 | Basic dearer than Main / Flexible 3–8 days out | **Fixed** | 0 ladder inversions, 0 restricted ≥ flexible, 0 unsorted ladders in 434,363 itineraries. `ORD/SFO/2013-01-05`: Basic withdrawn with "Basic fares must be bought at least 7 days before departure"; Main $487, Flexible $772. Ladder is built top-down (`booking.js:217-230`). |
| A2 | Own changes not shown until reload | **Fixed** for the player's own changes | Private copy, signed in as Meridian's owner, `ORD/SFO/2013-02-04` open: fare action sent through the app's own `act()` → Meridian $179 → $264 on the page with no reload, 4 `flights` + 2 `farecal` requests re-sent. Engine cache keyed on `game.rev` (`booking.js:82`), client scope on `state.game.rev` (`_book.js:259-262`). Rivals' changes: see N4. |
| A3 | Round trips ignore the Saturday-night rule | **Fixed** | 1985 `STL/LGA/1985-05-06/1985-05-09`: Super Saver withdrawn on both directions, card note "a stay over Saturday would save about $36", banner with "Return Sun 12 May instead". With a Sunday return the Super Saver is back. Rule text says "Round trips need a Saturday-night stay"; in 2013 the rule and the text are both absent. |
| A4 | Same flight listed twice | **Fixed** | 0 duplicate ids; `ORD/MCO/2013-01-12` shows one MD36 15:50 with a "2 aircraft" badge; no duplicate DOM ids on any page checked. Small leftover: N11. |
| A5 | Flight numbers shared | **Fixed** | 0 reuse across the sweep; all 8 airlines unique, paired by direction (MD2 / MD3, GW2 / GW3), regional partners from 3000. |
| A6 | "+2" on other-airline connections | **Fixed** | 0 arrival-day or arrival-time errors, player or other, against my own clock arithmetic. HNL–JFK shows +1. |
| A7 | 4 travellers told there is no Business cabin | **Fixed** | `ORD/SFO/2013-01-09?pax=4&cabin=J`: 4 flights, $4,200–$5,640 for 4. Short fares are flagged (`short`), greyed, sorted last, and explain themselves when clicked. |
| A8 | Total ≠ base + taxes in a fifth of fares | **Fixed** | 0 of 1,246,095. Breakdown lines add to the total on every panel I summed (e.g. 569.20 + 42.70 + 16.10 + 18.00 + 10.00 = 656.00). |
| A9 | Strip and calendar ignore the cabin | **Fixed** | `SFO/LHR/2013-03-15?cabin=J`: strip $1,968, calendar foot "Lowest one-way fare per person, Business", insight "all in Business". |
| A10a | Scroll kept when going to Explore | **Fixed** | `book.js:744-745`; scroll position 0 on arrival. |
| A10b | "9 seats left" on every saver | **Partly** | Gone far out (0 of 355 savers at 4 months, was 139 of 139). Inside 7 weeks still on about 90% of player cards: N5. |
| A10c | Fare cells out of price order | **Fixed** | Sorted by cabin, then price (`booking.js:248-249`). |
| A10d | 29 Feb / silent clamping | **Documented** | `booking.js:3`, `docs/API.md:33`. 29 Feb still answers as 28 Feb with `ok: true`. |
| A10e | "new york" misses Newark | **Fixed** | Picker lists JFK, LGA, EWR ("New York area"), HPN, ISP, SWF. No "all airports" row, but the toggle covers it. |
| A10f | Limiter counts rejected attempts | **Fixed** | 429 on exactly the 121st / 41st / 21st request; all three answer 200 again 61 s after a burst that kept hammering. |
| A10g | "No flights" strip beside a same-city error | **Fixed** | Strip hidden on a 400. |
| B1 | Economy ladder too flat on top | **Fixed** | Meridian ORD–SFO: Basic $232–$259, Main $311–$345, Flexible $752–$808 (3.1×). |
| B2 | Business and First never move | **Fixed** | ORD–SFO Business $1,149 (79 days) to $1,546 (0 days); a 14-day "Business saver" at about 65%; Friday dearer than Tuesday in Business too. |
| B3 | Party pricing | **Fixed** (by flagging) | The party falls to the next fare up when a bucket is short. Extra legroom / Premium economy has a single bucket, so it can be unsellable to a party (4 of 6 flights for 5 travellers on ORD–SFO, 22 days out). |
| B4 | "Other airlines" thin and odd | **Partly** | Fixed: up to 10 departures; dense long hauls nonstop (ORD–LHR, LAX–LHR, JFK–NRT); 0 departures outside 05:30–23:30; label "Lowest available" inside a week. Not fixed: connecting points (N6), discount never steps up (N2), long-haul times (N14). And the extra rows created N1. |
| B5 | International taxes light | **Fixed** | 2013 ORD–LHR Basic: $269.11 fare + $132.55 government charges + $115.34 carrier surcharge = $517. 1985 JFK–LHR: $3 + $7.50. |
| B6 | What to keep | **Kept** | Lead-time curve, Friday / Sunday premium (+17%), connection discount, two-price simple-fare carriers, bag fees, year-correct US taxes, determinism (0 differences). |
| C1 | Explore has no prices | **Fixed** | Lowest fare per destination, date, cabin, "Under $X" chips, nonstop only, sort, rest-of-industry price beside each. 14 of 14 Explore prices equal a real search's lowest. |
| C2 | Round trip is two one-ways | **Mostly fixed** | "Round trip from $X" on outbound cards, running total on return cards, stay rule applied and explained. Still priced as two directions added, which the review page says. New fault: N3. |
| C3 | Filters and sort not in the link | **Fixed** | `?sort=…&f=st-1.xa-roi.dp-m-a.pr-400` round-trips through reload, back / forward and a shared link; junk tokens are ignored. |
| C4 | No alliance or codeshare presence | **Partly; not testable here** | Badge, alliance filter and "Also sold by" are in the code (`book.js:179-180, 361-363, 328-329`); neither test game has an alliance or a codeshare, so I never saw them render. Connections are still within one airline only. |
| C5 | No airline comparison | **Fixed** | "Compare airlines" above the list; click a row to isolate an airline; "+$86 vs yours" when you run one. |
| C6 | No total-for-party view | **Fixed** | Cards, comparison and sort bar switch; filter panel, strip and calendar stay per person (see N13). |
| C7 | Smaller items | **Partly** | Done: arrival sort, 12 / 24-hour clock, folded ladder on phones. Not done: two-month date picker, ±3-day grid for round trips, coastlines on the map. |

Summary: of 16 A-items 14 are fixed, 1 is documented and 1 is partly fixed; B1, B2, B3, B5 fixed and B4 partly; C1, C3, C5, C6 fixed, C2 mostly, C4 and C7 partly.

## New and remaining problems, ranked

### N1. Generic "Other airlines" rows bury the player airlines' flights. *(client; optionally engine)* — medium-high

- See it: `#/<game>/book/ORD/SFO/2013-01-05`. Cards 1–10 are "Other airlines" at $282–$296, each with the same Full fare $767 and First $1,118. The first real flight (Meridian MD49) is card 11. At 375 px, on `ORD/SFO/2013-02-04/2013-02-07?pax=2`, the first Meridian card starts 3,880 px down: 4.8 screens (measured with the comparison table open; closed, about 4.4).
- Scale ("Best" order, all airport pairs where a player flies nonstop and the industry is present): 2013, 3 days out, the first player flight is below five or more generic cards in 66 of 106 markets (median position 8); 35 days out, 45 of 106. 1985: 57 and 47 of 96.
- Cause: the engine emits up to 10 separate itineraries (`booking.js:314-315, 326-353`), the "Best" score gives them only a 0.05 handicap (`_book.js:390`), and each is drawn as a full card (`book.js:494`).
- Why it matters: the page exists to show what the airlines in the game fly. The comparison table helps on a desktop; on a phone it starts closed (`book.js:430`).
- Fix: draw the rest of the industry as one block: "Other airlines · 10 typical departures 06:55–20:30 · from $282", expandable to the times, with one fare list. Or show its two best rows and fold the rest behind "8 more typical departures". Keep all ten in the counts and filters.

### N2. "Other airlines" are priced without the fences player airlines get. *(engine)* — medium-high

- See it: ORD–SFO, cheapest nonstop by days before departure.

  | Days out | Cheapest player nonstop | Cheapest Other | Gap |
  |---|---|---|---|
  | 0 | $664 | $376 | −43% |
  | 5 | $544 | $315 | −42% |
  | 7 | $384 | $297 | −23% |
  | 14 | $319 | $254 | −20% |
  | 27 | $248 | $209 | −16% |

  ORD–LHR and SFO–JFK show the same step (−42% and −40% inside a week). Across 106 markets the median gap is −32% at 3 days and −9% at 35 days.
- Cause: a restrictive player airline loses its saver inside 7 days and sells Main at saver × 1.3 (`booking.js:218, 225`); the industry's "Lowest available" is the saver-level price at any lead time (`booking.js:342, 346`). Only the label changes.
- Why it matters: a player reading the comparison table a few days before departure concludes the rest of the industry undercuts them by 40%. That is an artefact of the display, not something they can respond to.
- Fix: give the industry the same step. Inside 7 days use `min(full × 0.9, disc × 1.3 + ref × 0.05)`, and withdraw the discount on the day. Check the result against what `market.js` assumes the industry charges.

### N3. Round-trip calendars price days after the return against the old return date. *(client and engine)* — medium

- See it, 1985: `#/<game>/book/STL/LGA/1985-05-06/1985-05-09`. The fare calendar shows 22 May at $83. Click it: the search opens 22–25 May (the page keeps the three-night stay) and the lowest fare is $114.
- Scale: 13 of the 19 days after the return disagree, both ways (10 May: calendar $137, search $101; 12 May: calendar $104, search $142). The date strip and the hero form's calendars share the logic.
- Cause: `calParams` sends the fixed other date (`_book.js:268-271`); the engine measures the stay between the two dates whichever is first (`booking.js:157`); the page then moves the return (`book.js:671`).
- Reach: only where a Saturday-night rule exists (restrictive airlines and the industry before 2008), so the whole of a 1985 game.
- Fix: send the length of stay (`nights=3`) and let `fareCalendar` price each day against its own return date (`booking.js:382`). For the return calendar keep `out` fixed, as now.

### N4. A rival's change does not reach an open page. *(server and client)* — medium

- See it (private copy): Meridian's owner has `ORD/SFO/2013-02-04` open. Pacific Crest cuts its fare; the API immediately answers $199. The open page still shows Pacific Crest at $274 after 8 s, and after going to Routes and back; no request is sent. It corrects itself only when the client refetches the game state (own action, tab hidden and shown, month tick).
- Cause: `touch()` bumps `rev` (`index.js:53`) but only five action types broadcast `update` (`index.js:149`); the client's scope comes from the last state it fetched (`_book.js:259-262`); the `rev` echoed in each booking answer is ignored (`_book.js:186`).
- Fix, any one: when a booking answer carries a `rev` different from the scope, call the store's refresh; or broadcast a debounced `update` after every `touch()`; or give cache entries a 60 s life.

### N5. "N seats left at this price" is on nine cards in ten inside seven weeks. *(engine)* — low-medium

- Share of player cards with at least one such line, 2013 game: 91% at 22 days (2.3 lines a card: 76% of Basic fares, 85% of Extra legroom, 95% of Business savers), 77% at 49 days, 22% at 4 months. 1985: 94%, 57%, 20%; First carries it on 773 of 827 flights inside 9 days.
- Cause: with flights as full as these games run them, `cheapSeats` lands at 1–4 and the premium counts at 3–6 (`booking.js:197-198, 235`); anything ≤ 6 is announced.
- Knock-on: Extra legroom is one bucket, so "only 4 left" makes the cabin unsellable to five travellers on most flights three weeks out.
- Fix: announce only ≤ 4 (≤ 3 in warning colour, as now); soften `0.8 × near` for premium cabins; when the Extra legroom bucket is short, offer the remaining cabin seats at a higher price.

### N6. Where the rest of the industry connects. *(engine)* — low-medium

- 232 of 734 sampled industry one-stops change planes at an airport within 12% of the trip length of one end: Albany–Boston (145 mi) via JFK; Fort Myers–Tampa (110 mi) via Orlando; Anchorage–Miami via Orlando. Orlando, Los Angeles and JFK serve as connecting points 105, 104 and 90 times; Atlanta 45 and Dallas 19.
- Cause: the hub is the largest local market that is not much of a detour (`booking.js:304-312`), and every thin market is forced through one, however short.
- Fix: under about 400 miles sell a nonstop (two or three a day on small aircraft). Otherwise pick from connecting hubs of the era (Atlanta, Chicago, Dallas, Denver, St. Louis, Pittsburgh, Charlotte, Minneapolis, Detroit, Houston, Salt Lake City, Memphis…), or rank by how much connecting traffic the game gives an airport, and skip any hub closer than a quarter of the trip to either end.

### N7. The cabin picker treats Business and First as different products. *(client)* — low-medium

- See it: `ORD/SFO/2013-01-09?pax=4&cabin=J` says "12 flights without a Business cabin are not shown". Among the hidden ones are Pacific Crest's two nonstops, which sell First at $1,176 each, and every "Other airlines" row. The comparison table above lists all of them under "Business / First".
- Scale: 77 airport pairs in the 2013 game and 69 in the 1985 game have some flights selling F and others J.
- Cause: exact cabin match (`_book.js:309`; choices at `_book.js:69`).
- Fix: one "Business / First" choice; or when Business is chosen, include First on flights with no Business cabin, and the reverse.

### N8. "The allocation is gone this close to departure", five weeks out. *(engine)* — low

- See it, 1985: `STL/LGA/1985-05-06` booked 1 April, GW148: "The Super Saver allocation on this flight is gone this close to departure." 192 of 5,418 player itineraries at 21 days or more carry it.
- Cause: the test "is the saver still a discount" (`booking.js:226`) fails whenever the airline's leisure fare is set high against its business fare (Gateway's auto-pricing has 1.5 against 1.04 on this route); the wording assumes lateness.
- Fix: when `daysOut ≥ 14`, say "No Super Saver on this flight: the Excursion fare is already its lowest."

### N9. Changing "Booking on" on the home page empties the form. *(client)* — low

- See it: home page, enter JFK and Newark, change "Booking on" from 21 to 1: both airport fields are blank.
- Cause: the form resets whenever its signature changes, and the signature includes the booking day (`book.js:96, 100, 714`).
- Fix: on a booking-day change only re-clamp the dates.

### N10. Restricted fares do not always say so on the card. *(client)* — low

- See it: `ORD/LHR/2013-01-23?on=2`, Meridian: "Business saver $1,601 · 4 seats left at this price · Lie-flat bed". Neither "Non-refundable" nor "14-day advance purchase" appears; the Business cell next to it says "Refundable". Basic often shows seats and advance purchase but not "Non-refundable", while Main cabin does.
- Cause: only the first two notes are drawn (`book.js:247-251, 260`), refundability last.
- Fix: always draw refundability; drop the others first.

### N11. A double departure shows one aircraft's seats. *(engine)* — low

- `ORD/MCO/2013-01-12` MD36: "2 aircraft", 143 seats, one seat map. Operating days are OR-ed (`booking.js:102`), so the badge would show on days when only one of the two flies. Sum the cabins; keep days per aircraft.

### N12. Hawaii and Alaska are an hour off. *(world data, outside the booking files)* — low

- Time zones come from longitude (`sched.js:12`): Honolulu UTC−11, Anchorage UTC−10. HNL 07:25 → JFK shows 23:42; it should be 22:42. Seen on this page, caused elsewhere.

### N13. Small things. *(client)*

- Explore keeps date, cabin, price cap, nonstop, sort and airline in memory only: not in the address, lost on reload, not shareable (`_bookui.js:347-352`).
- With "Total for 2" on, cards, comparison and sort bar show $486 while the filter panel, strip, calendar and insight still show $243 (`book.js:176, 187`). Label the panel "per traveller" or switch it too.
- Explore's footnote says "Others" where the rows say "other airlines" (`_bookui.js:433`).
- The "Booking on" select's accessible name is its value ("1 January 2013"), not "Booking on" (`book.js:83-88`).
- A price cap above the dearest flight (`pr-400`) counts as an active filter.
- Date picker shows one month; the map has no coastlines.

### N14. Long-haul industry departures are spread evenly through the day. *(engine)* — low

- JFK–LHR "Other" departures at 12:50, 14:20, 15:45 arriving 01:05–04:00; ORD–LHR 10:30 → 00:44. Flights over six hours are excused from the arrival check (`booking.js:328, 332`). Bank eastbound ocean crossings in the evening with one morning daylight flight.

### Pricing notes that are not faults

- Seasonality is very mild: ORD–LHR Tue / Wed lowest fare runs $443–$472 across the year (±3%); a real transatlantic summer was 50% or more above winter. ORD–MCO and STL–MIA do move the right way (dearer in winter).
- In the 1985 game Gateway's ladder reads Super Saver $143–$160 / Excursion $192 / Full coach $214 on STL–LGA, about 1.5× bottom to top, and 44% of its itineraries have no Super Saver 7–20 days out. That is the game's own fare setting showing through (leisure multiplier 1.5, business 1.04), not the booking engine: the industry rows beside it read Discount $94–$101 / Full $207 / First $280, which is right for 1985.
- Flexible moves ±4% from date to date ($752 one day, $798 another). Harmless, slightly odd for a published fare.

## What is right and should be kept

- The top-down ladder and the `withheld` reasons. Telling the traveller why the cheapest fare is missing is better than most real sites manage.
- The Saturday-night handling: rule applied on both directions, saving quoted, one-click return date that fixes it.
- `short` fares: shown, greyed, sorted last, explained on click, with a banner when nothing can be bought.
- The comparison table with "vs yours", and click-to-isolate.
- One revision number for both the engine cache and the client scope, with the old answer left on screen ("refreshing fares…") while the new one loads.
- Filters and sort in the address, normalised, tolerant of junk.
- The price-insight panel: everything on it is derived from fetched fares and says so.
- Period detail: Super Saver / Excursion / Full coach (Y) in 1985, Basic / Main cabin / Flexible in 2013; 8% ticket tax in 1985; 7.5% + segment tax + PFC + security fee in 2013; carrier surcharge on 2013 long haul; lie-flat flags; bag fees.
- Unique, paired flight numbers; overnight connections dated correctly on every leg.
- The "Booking on" day. It remains the neatest answer to "dates far out affect pricing" in a monthly game.
- Error and empty states: same city, date passed, beyond 11 months, unknown airport, unserved town with a "plan this route" link, month turning under an open search.

## The changes that would raise the score most

1. **Fold the rest of the industry into one block** (N1). Client only; the biggest visible gain, most of all on a phone.
2. **Give the industry the same close-in step as the player airlines** (N2). A few lines in the engine; removes a misleading 40% gap from the comparison table.
3. **Price round-trip calendars by length of stay** (N3). One parameter in the client, a few lines in `fareCalendar`.
4. **Refetch when the game has moved on** (N4): compare the echoed `rev`, or broadcast after `touch()`.
5. **Calm the scarcity lines and merge Business with First in the picker** (N5, N7).

After those: connecting points (N6), Explore state in the address, a two-month date picker.

## Measurements

| Check | Result |
|---|---|
| Scripted searches | 70,880 (31,680 in the 2013 game, 39,200 in the 1985 game); 434,363 itineraries; 1,246,095 fares |
| Fares where base + taxes ≠ total | 0 (R01: 31,973 of 155,705) |
| Ladder inversions; restricted ≥ flexible in a cabin; unsorted ladders | 0; 0; 0 (R01: 476 itineraries) |
| Duplicate itinerary ids; flight numbers used twice | 0; 0 (R01: 96; collisions in both games) |
| Arrival day or time wrong; layover ≠ clock difference; under minimum connecting time; duration ≠ legs + layover | 0; 0; 0; 0 |
| `short` flag inconsistent with seats left; itineraries with every fare short | 0; 0 |
| Determinism (every 7th search repeated) | 0 differences |
| Engine: cold search / warm search / month calendar / Explore | 1.2 ms / 0.10 ms / 3.2 ms / 2–6 ms; slowest of 70,880 searches 8.3 ms |
| HTTP: flights / farecal / explore | 1.8 ms / 7.0 ms / 4.8 ms; 27 KB for 16 itineraries, 3.5–6 KB for Explore |
| Rate limits | 429 on the 121st, 41st and 21st request in a minute; 200 again after 61 s |
| Explore price = lowest fare of a real search | 14 of 14 |
| Other-airline departures outside 05:30–23:30 | 0 |
| First player flight below ≥ 5 generic cards ("Best") | 66 of 106 markets at 3 days, 45 of 106 at 35 days (2013) |
| Other cheapest vs player cheapest, median | −32% at 3 days, −9% at 35 days (2013) |
| Round-trip calendar ≠ search after click | 13 of 19 days after the return (1985 STL–NYC) |
| Player cards with a seats-left line | 91% at 22 days, 77% at 49 days, 22% at 4 months (2013) |
| Industry one-stops connecting next to an end | 232 of 734 |
| `tools/test.mjs` "flight search: …" | passes |
| Console errors | none from the page beyond the expected 400s (but see the note on `spell.js` below) |

### Advance-purchase sample (one way, per person, taxes included)

ORD–SFO, travel Wed 23 Jan 2013, booking day varied; later rows are the 20th of later months booked on 1 Jan. Meridian is the first nonstop of the day.

| Days out | Meridian Basic / Main / Flexible | Extra legroom | Business saver / Business | Sunbird MDW–DEN Low / Anytime | Other Discount / Full / First |
|---|---|---|---|---|---|
| 0 | — / 572 / 752 | 614 | — / 1,546 | 171 / 202 | 341 / 767 / 1,197 |
| 3 | — / 508 / 752 | 549 | — / 1,455 | 160 / 202 | 305 / 767 / 1,140 |
| 7 | 331 / 439 / 752 | 481 | — / 1,359 | 147 / 202 | 269 / 767 / 1,080 |
| 14 | 275 / 366 / 752 | 408 | 834 / 1,256 | 134 / 202 | 230 / 767 / 1,018 |
| 22 | 241 / 322 / 752 | 363 | 793 / 1,193 | 127 / 202 | 207 / 767 / 981 |
| 49 | 232 / 311 / 798 | 353 | — / 1,181 | 128 / 199 | 197 / 767 / 958 |
| 139 | 236 / 316 / 802 | 357 | 802 / 1,223 | 136 / 195 | 210 / 767 / 971 |
| 349 | 259 / 345 / 808 | 387 | 888 / 1,280 | 142 / 209 | 247 / 767 / 1,022 |

Against review 01's table: the inversion at 3 days is gone, Flexible has gone from about $400 to about $750–$800, Business moves and has a saver.

ORD–LHR, same dates (Meridian A340-500): Basic $440–$539 in advance, Main $553–$1,084, Flexible $1,332–$1,380, Premium economy $801–$1,333, Business saver $1,508–$1,744, Business $2,255–$3,111. 1985 industry: JFK–LAX Discount $190 / Full $393 / First $640; JFK–LHR Discount $258 / Full $478 / Business $997. All believable for their years.

## What I did, and what I did not verify

**In the browser** (built-in pane, 1355 px wide, real clicks and typing):

- 2013 game as a non-player: home (no "Popular routes"), airport picker ("new york", "KLAX", "newark"), priced date pickers for both directions, keyboard in the calendar (arrows, PageDown, Enter, Escape, focus returning), one-way and round trip, 2 / 4 / 5 travellers, Any / Premium economy / Business, per-traveller vs total, comparison table and click-to-isolate, every sort order and eleven filter combinations through the address (order and counts checked by reading the cards), select → return → review with the lines summed, reload and back / forward on the review link, booking day 1 → 21 → 1, the short-fare state and its toast, flight details and price breakdown on domestic and London flights, Explore (date, under-$X, nonstop, sort), light and dark themes, a 375 × 812 viewport with overflow measured, empty-form and same-city errors.
- 1985 game as Gateway Air's player: midweek and Saturday-stay round trips, the "Return Sun 12 May instead" path, the calendar-click mismatch (N3), 12-hour clock, ICAO codes, an unserved town, same city, a date beyond the window, a malformed link.
- Private copy on :3421, started and stopped by me: own fare change through the app's `act()` (I did not click through the Routes screen), a rival's change through the API, a month tick with a search open.

**By script** (Node importing `server/sim/booking.js` against copies of both saved games, kept outside the repository; HTTP against the private copy only): the sweep above; lead-time tables on six routes; weekday and month-by-month prices; party sizes 1–9; Saturday rule cases including same-day and Friday–Saturday returns; taxes for 16 route types; 27 industry markets in each era; cache behaviour after fare, policy, operating-day and layout changes; edge inputs; rate limits and recovery; `tools/test.mjs`.

**Not verified:**

- A large game (dozens of airlines, hundreds of routes): the 80-itinerary cap and Explore's 140-destination cap never triggered.
- Alliances and codeshares on screen: no test game has either.
- The "reservations desk is busy" state in the page (limits were hit by script only), and the client's own throttle.
- Clipboard copy for "Share".
- Screen readers, touch input, other browsers.
- Whether the industry prices shown match what the simulation's market model assumes (I compared them with period fares, not with `market.js`).
- Era boundaries between 1985 and 2013 (1995 fare names, 2004 surcharges, 2008 end of the Saturday rule) beyond reading the code.

**The tree was changing while I worked.** Someone else was editing the repository during the review. From 21:52 to 21:54 `client/js/spell.js` line 98 was truncated mid-statement and the whole client stuck on its loading spinner on every port; it was repaired without my involvement, and I have not counted it against this page. At 21:54 `book.js`, `_book.js` and `_bookui.js` were touched (dates now follow the airline's flag: "Mon, Apr 15, 1985"); most of my browser work predates that. I re-checked every file:line cited above afterwards; `server/sim/booking.js` did not change during the review.

**Side effects:** nothing in the repository was changed except this file; nothing committed. Game data on :3404 and :3000 was not modified. In the browser pane's profile: recent-search lists on both servers gained entries; theme, code mode, clock and booking day were put back; a sign-in to the stopped :3421 copy remains in that origin's storage. Temporary scripts and data copies are in the session scratch folder, outside the repository.
