# Bravo Airways v2 — Game Review 08 (the whole game after the round-7 fixes: no forced banks, finished deputies, labor, Essential Air Service, flag-aware money and spelling, six starting fleets)

Reviewed: `docs/reviews/game-review-07.md`, `docs/DESIGN.md` §15.1 and §15.2, `docs/API.md`,
`README.md`, `client/README.md`, the engine (`server/sim`: `state.js`, `actions.js`, `deputies.js`,
`labor.js`, `docket.js`, `advisor.js`, `turn.js`, `view.js`, `params.js`, `routecalc.js`, `ops.js`
read in full or nearly; the rest by search), `server/index.js`, `server/store.js`, the tools, and
the client as it runs in a browser.

Scale as before: 5 mediocre, 6 decent with real problems, 7 good, 8 very good and ready for this
friend group with only minor issues, 9 exceptional. The owner's target is above 8.5.

Three notes on method.
- **The code changed twice while I reviewed it, so there are three builds.** I label them:
  - **Build A** — the files as they stood at 22:18 (trunks 15 aircraft, four trunk presets, trunk
    wage 1.11, trunk debt cap $140M).
  - **Build B** — 22:22:41 (six presets a type, trunks about 18 aircraft). I was told of it
    mid-session. No number in this review comes from it: it was replaced three minutes later.
  - **Build C** — `params.js` 22:25:29, `state.js` 22:24:38 (six presets a type, trunks back to
    about 15 aircraft, trunk wage 1.08, trunk debt cap $110M). My scripts print a hash of
    `server/sim` when they start; build C is `0f320438`. **Every number below is from build C
    unless it says "build A".** Both browser games ran on a server started at 22:35 (build C).
    Nothing under `server/`, `client/` or `tools/` changed between 22:25:29 and the end of the
    session at 23:05.
  - `docs/DESIGN.md` §15.2 still says "the trunk wage premium is 1.11"; the code says 1.08
    (`params.js:47`) and so does the founding wizard.
- **Scripted results are auto-play.** Unless I say otherwise an airline is founded, drafted from its
  headquarters through the real `draft` action, and left to the default deputies. That is the floor
  a new or absent player stands on, not what a good player reaches. Where I played by hand I say so.
- **Real-world traffic figures in §6.8 are from memory**, good to a factor of about 1.5. Treat the
  percentages there as order of magnitude.

## 0. What I could and could not verify

**Played in a browser** (the desktop app's browser pane against my own server on port 3581 with an
empty data folder; ports 3000 and 3404 were never written to — port 3000 got two `GET /healthz`):
- **US trunk, Atlanta, Boeing fleet, 19 game months** (Jan 1981 – Aug 1982): register → create an
  End-turn game → the founding wizard (headquarters picker, the "how well this city suits a trunk"
  note for Orlando and Atlanta, six fleet cards) → make ATL a hub → schedule a tail by hand in the
  tail editor → draft preview → apply → undo → apply again → Schedule (five banks, align, undo
  align, clear banks) → Fleet (by-type table, **Free up a spare** with its confirmation, the bulk
  replacement dialog with a dry run, Cabins) → Fleet › Market (a used 727-200 with a loan,
  **Compare types** and its group chips, a new MD-82 order) → Commercial (price position, meal
  threshold, Deputies, growth deputy on) → Industry › Docket (a sealed bid on the Meridian
  Essential Air Service lot at its ceiling, won) → Game (the Discord webhook field, with an
  invalid string only) → End month × 7, Advance 12 → Home ("Why am I losing money?", "Needs you",
  suggestions) → **Move to…** for a tail going into heavy check → Routes (cut a 747 round trip) →
  Finance (P&L, Score) → People (a labor offer, signed) → Industry › News front page → Game ›
  Handbook → light theme → ICAO codes → the globe (drag and wheel zoom) → 375 px on twenty screens.
- **Canadian trunk, Vancouver, New-generation fleet, 13 game months**: the wizard with the Canada
  flag → hub at YVR → draft preview and apply → Toronto as a focus city → a second draft, applied
  and undone → a typed C$ loan on Finance › Capital → Book a flight (date order, currency) → the
  route planner → Advance 12 → Home, Markets. A scan of 25 screens for American spellings, plain
  `$` amounts and date order. Then the same Book-a-flight checks in the US game.
- No console errors except the 400 from my deliberately invalid webhook.
- The pane's screenshots are scaled; I read most text through the page's own text and took
  pictures of Home, Network, Schedule, Fleet, Market, Compare types, Commercial, Routes, Finance,
  Score, News, Handbook, Markets, the planner, the docket, People and two phone screens.

**Run as code:** `npm test` (14 of 14, builds A and C); `npm run campaign` (51 years × 6);
`tools/balance.mjs` for 51 × 10 `--assert`, 10 × 10, 10 × 4 and the 1995 / 2005 / 2015 starts;
`tools/probe.mjs 4 6`; and my own scripts (kept outside the repository, importing the engine by
file URL) for: monthly demand against sellable seats with deputies off and on at Atlanta, St
Louis, Denver, Midway, Toronto and Calgary; seasons; a **693-draft sweep** (29 US and 8 Canadian
headquarters × three airline types in 1-, 4- and 10-airline worlds, plus every preset at twelve
cities), each run three years, and a ten-year version at eighteen cities; lever sweeps at seven
airline/era combinations; labor (40 seeds of "offer the ask", what a rejection reveals, nine
strategies over eight years); every review-07 item; Essential Air Service at five bases; regional
feed; island and roadless markets and fourteen island airlines; second drafts; a 3,851-case
malformed-input sweep; 51 years × 10 with per-month timing.

**Against my own server over HTTP and WebSocket:** three more accounts, join by code mid-game, a
late joiner asking for a trunk and one asking for a local carrier, whether another player's change
reaches an open socket, concurrent end-turn, membership checks, the billion-flight planner request,
24 malformed requests, compression of each asset, host rewind, a clock game at one-minute months
with pause and resume, and two hard kills of the process during clock mode.

**Not exercised through the UI:** a player trade, a codeshare, joining as co-manager, standing buy
orders, lounges, fuel hedging, alliance seats, Book a flight beyond date and currency (out of
scope). **Not verified at all:** Postgres, a Railway deploy, delivery of a Discord webhook (I
entered no real one), the clock over real hours or days, ten simultaneous humans, a human-played
campaign past 1982, pinch zoom on a real phone, rewind across a schema bump (code read only).

---

## 1. Scores

| # | Category | R07 | **R08** | One-line reason |
|---|---|---|---|---|
| 1 | Fit to the brief and later instructions | 9.0 | **9.1** | The last absences are filled: a per-airline Discord field, spelling, dollars and date order by flag, island markets, six starting fleets a type, a founding note on trunk cities. What is left is quality: Canadian display leaks, a regional partner that never pays, Canadian trunks outside Toronto and Calgary. |
| 2 | Fun / quality of decisions | 7.8 | **8.1** | Price position, fare rules, meals and bag fees now have interior answers that differ by airline and era, and the starting fleet is a real choice (trunk index 190–306 by preset at the same cities). Loyalty before the card, regional feed, profit sharing and hard bargaining are still "don't". |
| 3 | Balance | 7.0 | **7.6** | A trunk no longer depends on the player count (median year-3 margin −1.8 / 1.4 / −0.3% with 1 / 4 / 10 airlines) and is profitable in year one at a good city. It is still the weakest start: 1.4% against 5.4% and 11.6%, 13 of 29 US cities losing, 12 of them ruined inside three years. Canada outside Toronto and a 2005 start are worse. |
| 4 | Realism / industry credibility | 7.9 | **8.0** | Fares follow the seasons, the red-eye banks are gone, bag fees and airports follow the calendar. Against that: July still earns no more than June, subsidised flights carry 1–6% loads, Atlanta keeps Chicago time, the headquarters list quotes today's traffic in 1981, and a deputy puts a 747 on Atlanta–Philadelphia. |
| 5 | Manageability | 8.1 | **8.5** | All four deputy gaps from review 07 are closed and I watched them work in play. The draft is now the weak tool: a second draft schedules cross-border flights without rights, it adds legs to a tail the player built by hand, and its preview shows neither. |
| 6 | Multiplayer & pacing | 7.8 | **8.3** | The crash is closed, a change reaches other open pages in five seconds, looking counts as presence, the clock survives two hard kills, the webhook has a screen. Rewind still deletes late joiners without a word and nothing here has met real people or real hours. |
| 7 | UI and data visualisation as built | 8.7 | **8.7** | Still the best part of the game: the planner, Markets with its season strip, the hub timeline, Compare types, the handbook. Held level by new small errors: the Canadian wizard shows the wrong fleet and cash, three numbers for one suggestion, two phone screens that scroll sideways. |
| 8 | Technical quality and risk | 7.6 | **8.0** | 14 tests including the round-7 fixes, 51 years × 10 with all ten alive at 108 ms a median month, nothing lost across kills. The founding package is computed twice and the two copies disagree, the server still imports a client file, the tree is one commit with everything since uncommitted, and it was being edited under the review. |
| | **OVERALL** | **8.0** | **8.3** | A real step, mostly in balance and automation. Not yet above 8.5: the trunk and Canada, three first-hour traps in the draft and the wizard, and the levers that are still one-way. |

---

## 2. Verdict in short

**What improved.** Six of review 07's nine ranked problems are fixed or mostly fixed. The planner
crash is gone. The draft no longer banks a small hub through the night: 59 of 2,098 drafted trunk
departures leave between midnight and 05:00 (review 07: 14 of 78 at Atlanta). A small trunk at a
big hub no longer sells out all year: at Atlanta with the deputy on, demand is 0.95–1.20 times the
sellable seats and the leisure fare moves between 1.14× and 1.22× with the season (review 07: 1.30×
in all twelve months). My Atlanta trunk, played as a newcomer would, made $4.0M in its first
sixteen months and had its first profitable year in 1981; review 07's Minneapolis trunk lost $24M
in nineteen. The deputies do what their text says. The union signs its own ask. Essential Air
Service pays, just. Canadian airlines read C$ and day-first dates, and a typed C$1.2M became
exactly US$1.0M in the books.

**What stands between this build and 8.5.**
1. **The trunk is still the weak start and the founding note does not catch all of it.** Two cities
   it calls "strong" (New York JFK, Fort Lauderdale) and two it calls "workable" (Tampa, San Diego)
   end three years at index 16 or less. Canadian trunks lose at six of eight headquarters with a
   third to three-quarters of the fleet idle after the draft.
2. **Three first-hour traps** (§4 D1–D3): the second draft that overdraws rights, the Canadian
   wizard that shows 9 aircraft and $21M when the server gives 12 and US$31.5M, and the draft that
   quietly extends a hand-built tail into a 00:49 arrival.
3. **Levers that are still one-way**: regional feed (every feeder loses), loyalty before 1987,
   profit sharing, bargaining below the ask, and Essential Air Service as anything but pocket money.
4. **Nothing absorbs late-game cash** (0.5 to 2.1 years of revenue in 2031).
5. **A list of small correctness errors** that a group will find in the first evening (§4, §5).

---

## 3. Review-07 items: fixed, partly, or not

### The nine ranked problems (review 07 §5)

| # | Item | Result | Evidence (run today, build C) |
|---|---|---|---|
| 1 | **N1** one planner request stops the server | **Fixed** | `POST /plan` with `freq: 1e9` on my server: 200 in 2 ms, the line clamped to 140 a week; 2,000 lines in one request: 2 ms (8 kept); a 400 KB body: 413; `/healthz` fine afterwards. In-process 7 ms and 3 MB of heap. `advisor.js:55`. Two leftovers: `pL: "abc", pB: -3` returns `NaN` for profit and network change (no state is touched), and `/suggest` still has no rate limit (40 in parallel: 29 ms, all 200). |
| 2 | **The trunk start** (N5 and table 6.2) | **Partly** | The draft sets no banks (`banks null` at six hubs) and 2.8% of drafted trunk departures are between 00:00 and 05:00. US trunk, 29 cities, four-airline world, Boeing fleet, three years: median year-3 margin 1.4% (was 0.0%), 13 losing (was 14 of 30), median index 64 (was 47), **12 at index 10 or less (was 8)**. Local 5.4% / 282, startup 11.6% / 289. By player count the trunk is now flat: Atlanta index 265 alone, 330 with three rivals, 326 with nine (was 52 / 82 / 190). Played by hand, Atlanta: +$4.0M on $367M in 16 months, index 125 before the Braniff month. The draft still retouches a hand-built tail (D3) and the preview still shows no money. |
| 3 | **N2, N3, N4, N8 and the per-airline webhook** | **Fixed** | **N2**: five extra idle aircraft, growth on, three years — Denver local opened 4 routes (all four at gate-constrained airports), Atlanta 2, Phoenix 4, Toronto 2, O'Hare 4; idle 5 → 0 or 1 everywhere (was 0–1 opened, 13 of 13 blocked). **N3**: Atlanta with three idle DC-9-30s and two idle 747-100s of types it did not fly: idle 5 → 0 within six months, "added a daily flight on ATL–BOS (with an idle McDonnell Douglas DC-9-30)". In the browser my MD-82 was delivered in July 1982 and flew ATL–DEN the same month. **N4**: 113 "Add a daily flight" cards over 18 months at a Minneapolis trunk, 0 that could not be flown; 179 "no aircraft has room in its day" cards at Atlanta, 0 where a round trip could in fact be added. **N8**: a visit every month and no order for 40 months, or one visit every 12 months for 60: never away; no visits: away in month 24. **Webhook**: Game › "Notify me on Discord" with a Save button; an invalid string is refused with a clear message. Delivery not tested. |
| 4 | **Demand against seats at US hubs; one-answer levers** | **Mostly fixed for pricing; partly for the rest** | Fares fixed at 1.00×, 1983: Atlanta 1.13–1.49 (was 1.57–2.18), Denver local 1.23–1.62 (was 1.29–1.79), Toronto 0.86–1.13. Deputy on, 1988: Atlanta 0.96–1.20 with fares 1.11–1.22×. Price position now peaks at 1.15 at Atlanta (+$16.5M over five years; 1.25 gives +$9.6M), at 1.05–1.10 at St Louis, at 1.00 at Toronto, at 0.95 for a Baltimore startup. Fare rules: best near the trunk default (0.9) at Atlanta in 1981, at 1.0 for the Denver local and for Atlanta in 2010, at 0.3 for St Louis and Toronto, at 0 for the startup. Meals: a 3-hour threshold beats both "never" and the trunk default in 1981. Still one-way: loyalty before the card (−$6M at 0.8% to −$60M at 4%), regional feed (§6.7). |
| 5 | **Labor (N6)** | **Mostly fixed; little to win** | The ask shown signs 40 of 40 on a plain four-year deal, 40 of 40 at three years and with 10% profit sharing, 25 of 40 at six years (the screen says those terms move the bottom line). A second offer in the month must be half a point better. A rejection says only far / some way / close. Over eight years at a Dallas trunk: negotiators $236.0M; meet the ask +$1.7M; ask plus a productivity step +$4.8M; half the ask then +0.5 a month −$10.4M; 10% profit sharing −$18.3M; 20% −$29.4M; stonewalling −$70.4M. The best play is one click on the ask. New defect D4 (the rejection penalty never resets) and three different descriptions of what the negotiators do (D5). |
| 6 | **N7** Essential Air Service | **Fixed, with edges** | Ceiling bids won at Denver, Minneapolis, Atlanta, Winnipeg (12 contracts): subsidy $81K–$277K a month against a service that loses $61K–$252K; net +$11K to +$26K a month in nine, −$5K to −$19K in three where the winner's hub is further than the nearest hub the ceiling assumes (Atlanta–Owensboro, Atlanta–Beckley, Denver–Vernal). No penalty notice in 30 months of historical events including the controllers' cap; all contracts ran their two years. 24 lots a round for a US airline instead of 74. Edges in D8. |
| 7 | **Late-game cash** | **Not fixed** (listed as open) | 51 years × 10, 2031: cash 0.5–2.1 years of revenue (Las Vegas startup $8.65B on $4.16B, Calgary local $8.31B on $4.41B, O'Hare trunk $10.8B on $11.5B). |
| 8 | **Half-fixed items from review 06** | **One of four fixed** | Vendor files are now gzipped (`world-50m.json`, `us-states.json`, `preact.mjs` all `content-encoding: gzip`). The false out-of-service alert is unchanged: 11 shown in 60 months at a Minneapolis trunk, 11 of 11 for an aircraft that is back in service when the month runs (`view.js:93`, `market.js:263`). Rewind still refuses an older schema and does not call `upgradeGame` (`index.js:240–242`, read only). The docket is 84 lots for a US airline (was 133). |
| 9 | **N9, N10 and the wording errors** | **Mostly not** | **N9** reproduced: ORD ⏎ ATL ⏎ DEN ⏎ ATL ⏎ leaves ATL → ORD → DEN and "does not return to its base". **N10** unchanged: `index.js:21` imports `../client/js/spell.js` (the test suite now imports that file too, so a syntax error fails `npm test`). Wording: "Five leased DC-9-10s" now says four; the pricing text now says 2%; People still says "half the gap to the industry's pay" (`people.js:122`, `glossary.js:253`; the code uses 0.22 above the norm, `labor.js:16`). |

### Review 07's smaller items

| Item | Result |
|---|---|
| Two monthly figures on a suggestion card | **Still there**, and worse for a Canadian airline (D6). |
| "would open 4 routes … with 0 aircraft" | Not seen in 693 previews; the count is right when all aircraft are new to the draft. |
| The draft keeps no spare in a 15-aircraft fleet | **Still**: `state.js:247` rounds 0.45 to 0; the panel says "a large fleet keeps a spare or two back" and the next screen warns "No spare for 727-200 Advanced, 737-200 Advanced, 747-100". |
| Connections count pairs nobody would fly | **Still**: the top row of Atlanta's flow table is Fort Lauderdale → Miami, 2.8 a day. |
| Undoing a draft in the lobby re-seats the industry for everyone | **Still** (`actions.js:405`): the stored industry-strength table changed after one undo (seen on build A; the line is unchanged in C). |
| Honolulu, Anchorage, Halifax, Winnipeg trunks | **Flagged now** ("hard"), still ruinous: index 4–33 after three years. |
| Each further late joiner enters at half the weakest index | **Still**: 82 → 41 → 21 on my server. |
| Late joiners "found startups" | **Still** the text (`main.js:294`, `:338`, `game.js:147`); the server gave a late joiner a local carrier (8 aircraft, $17M) when asked, and a startup when asked for a trunk. |
| Schedule scrolls sideways at 375 px | **Still** (441 px), and Commercial › Product now does too (D12). |
| Headquarters list quotes present-day traffic in 1981 | **Still** (`ui.js:423`): Orlando 47 M and Las Vegas 46 M above Chicago 44 M and Atlanta 38 M. |
| Malformed input | **Unchanged in kind**: 3,851 cases, 176 throw (a 500, state unchanged; all "an array was expected" or `policy ife` with no value), 42 leave a non-finite number or a string in state, the month still runs after every one. Two new places in D10. |

---

## 4. Defects review 07 did not list

Each was reproduced on build C.

**D1. A second draft schedules cross-border flights the airline has no rights for.**
*Where.* `state.js:253`: `rightsLeft` adds the founding allowance to **every right the airline
already holds**, including those its existing flights use.
*Reproduction (browser and script).* Found a Canadian trunk at Vancouver with the New-generation
fleet. Draft from YVR: 9 routes, 7 of the 8 founding rights used, 4 aircraft idle. Make Toronto a
focus city and draft from YYZ: 11 routes, 7 of them to the US, and the toast lists "JFK: bilateral
rights for 0 daily flights, 1.0 scheduled" for JFK, BOS, BWI, FLL, MCO and ORD; "Needs you" shows
six items. Script: Vancouver → Toronto 6 routes without rights, Toronto → Vancouver 1, Montreal →
Toronto 3, Calgary → Vancouver 0. The preview said nothing ("Flights still need slots, rights and
gates like any others").
*Why it matters.* The preview itself tells a Canadian trunk "4 aircraft would stay idle … Try a
second hub". Following that advice breaks the timetable. The test that guards this covers a first
draft only.
*Fix.* Count rights free at each destination (`held − scheduled`), and put any shortfall in the
preview.

**D2. The founding wizard shows a Canadian airline the wrong package.**
*Where.* `client/js/main.js:269` scales Canadian packages by 0.5; `server/sim/state.js:129` uses
0.75. The banner on the same page says "three-quarters".
*Reproduction.* New game → Canada → Vancouver → Trunk carrier. The wizard shows "Starting cash ≈
$21.0M · Credit line $15.0M" and the New-generation card "2× MD-81/82, 3× DC-9-30, 2× 727-200,
2× DC-10-10 · 9 aircraft". After **Found**: 12 aircraft (3, 5, 2, 2), US$31.5M shown as C$37.8M,
credit US$22.5M.
*Also on that page.* Amounts are in plain `$` although the Canada flag is selected; the card's
blurb says "Four factory-fresh MD-80s" beside "2×"; and the name being typed is respelled: I
entered "Harbour Air Lines" and the button read "Found **Harbor** Air Lines" (the airline was then
created with the right name).
*Fix.* Send the package from the server (`founding.presets` already comes from it) instead of
computing it twice; let the flag chosen in the wizard set spelling and currency.

**D3. The draft adds flights to an aircraft the player scheduled by hand, and does not say so.**
*Reproduction.* Atlanta trunk. Schedule N119PT by hand: ATL–ORD–ATL–DEN–ATL, home at 18:31.
Preview a draft: "17 routes, 37 daily round trips, 14 aircraft put to work". Apply: N119PT now
also flies ATL–BOS at 19:16 and BOS–ATL at 23:25, landing 00:49, a day of 17 h 49 m. In the script
the hand-built tail was extended in six of six cases (Atlanta, Dallas, O'Hare, Minneapolis,
Toronto, Denver).
*Related.* Undo restored the tail exactly, with the message "17 routes removed, **15** aircraft
idle again" when 14 were (`actions.js:393`, `:406` counts every tail whose chain changed).
*Fix.* Leave tails that already have a timetable alone, or list them in the preview.

**D4. The cost of a rejected labor offer grows for the rest of the campaign.**
*Where.* `labor.js:50–51`: `g.offerT = t` is set on the line before
`g.rejects = g.offerT === t ? g.rejects + 1 : 0`, so the reset never happens; signing does not
clear it either.
*Reproduction.* Dallas trunk, one offer two points short at each contract round, then settle:
Aug 1982 morale 60 → 55; Oct 1986 74 → 67; Dec 1990 69 → 60. The counter reads 1, 2, 3.
*Fix.* Compare with the previous `offerT` before overwriting it; zero the counter on signing.

**D5. Three descriptions of the hands-off negotiators; one is true.**
The code settles 2.5 points above the bottom line (`labor.js:112`), and one tooltip says so
(`people.js:68`). The offer panel and the handbook say "at the union's bottom line plus a point"
(`people.js:64`, `glossary.js:263`). The Cabin & Ground panel, Commercial › Deputies, the vacation
text and the inbox message say "at the union's bottom line" (`people.js:122`, `commercial.js:535`,
`labor.js:109`). A player deciding whether to bargain is told three different stakes.

**D6. Canadian display leaks.**
- **"labor" is never "labour".** `spell.js` turns British source text into American; it has no
  rule the other way, and about fourteen source strings are written "labor" (People, the
  decision-window tooltip in the footer of every screen, the vacation text, the bankruptcy
  message). A Canadian airline reads "labor" on all 25 screens I scanned.
- **Advisor text carries dollar figures with no sign**, so the page cannot convert them
  (`advisor.js:168`, `:133–134`). One idea, three numbers: "would add about 198K a month" (US
  dollars, unlabelled), "≈ +C$167K/mo" on the card, and "+C$238K" in the planner it opens.
- **Industry › News** shows "Jet fuel $1.04 / gal", "Reference fare, 1,000 mi $122" and the
  Gazette header "FUEL $1.04" in plain dollars to a Canadian airline, and "Players' share of
  **US** traffic" (`industry.js:449–455`, `gfx.js:220`).
- Everything else I checked was right: C$ on Home, Routes, Finance, the planner, Book a flight;
  "traveller", "cancelled", "Holiday mode"; "Sun 15 Feb 1981" against "Fri, Jan 15, 1982" and
  "traveler" in the US game; registrations C-FJCD.

**D7. The trunk note mislabels six cities that matter.**
*Where.* `state.js:105–108` (market size × business share, thresholds 6 and 3.5).
*Evidence (four-airline world, three years, Boeing fleet).* "Strong": New York JFK −2.9%, index
16; Fort Lauderdale −5.0%, index 4. "Workable": Tampa index 4, San Diego index 4, Vancouver −4.2%,
Montreal −6.5%. "Hard": Calgary +5.0%, index 192; Salt Lake City +1.3%. Overall the note is
useful — "hard" loses in 13 of 15, "strong" in 2 of 16 — but its two wrong "strong" labels are the
largest city in the game and one that scores above Atlanta.
*Fix.* Derive the label from the same sweep that measures it (run the draft and one simulated
year at founding time, or ship a table), and say "workable" only where the median outcome is
positive.

**D8. Essential Air Service: four edges.**
- The winner's service is created without the checks a player faces (`docket.js:139–141`): a
  Winnipeg local that won Kuujjuaq was given **Montreal–Kuujjuaq, 901 miles, with a 19-seat
  turboprop**, from a city it did not serve; asking for the same route by hand is refused (300-mile
  stage limit; "must touch one of your hubs").
- The ceiling assumes the nearest hub, the service flies from the winner's (three of twelve
  contracts lose $5K–$19K a month at the ceiling).
- The flights are empty: load factors 1–6%. Alamosa has 1,250 passengers a month in the airport
  data; the twice-daily service carried about 46.
- In the browser the Routes table lists Atlanta–Meridian at −$94K a month, fourth-worst, with no
  sign of the $99K subsidy; Home counts it among "6 of 20 routes lost money"; the lot list gives
  no distance and does not say where the service would fly from.

**D9. The draft overdraws slots for a local carrier at a slot-controlled headquarters.**
JFK, LaGuardia and Washington National, local carrier: 25–27 daily departures drafted against a
22-slot founding cap (`state.js:173`), with the warning "the excess will be cancelled". Trunks
(cap 44) are fine.

**D10. Two inputs that corrupt an airline's own books** (hand-made requests only).
`cfg {Y: "abc"}` is accepted and stored as `Y: NaN` (`cabins.js:52`; the "at least 10 seats" test
is false for `NaN`): every aircraft of the type then sells nothing — a Detroit trunk's monthly
revenue went from $22.3M to $9.4M. `labor {term: "abc"}` signs a contract with `endT: NaN`
(`labor.js:44`), which is then open for ever. Neither stops the month or touches another airline.

**D11. Local time is solar time.** `sched.js:12` takes the zone from longitude, so Atlanta,
Detroit, Indianapolis and Cincinnati are on Chicago's clock. "Times are local at each airport":
ATL 07:00 → ORD 08:42 for a 1 h 42 m flight. It is consistent inside the game and wrong against
any real timetable, which is what Book a flight invites the player to compare with.

**D12. Commercial › Product scrolls sideways at 375 px** once the fleet has four types: the value
"B722 4 · B732 3 · B741 10 · MD82 4" sits in a no-wrap row and ends at 429 px. Eighteen of twenty
screens fit.

**D13. The score can fall by a third in one month with no explanation on Home.** May 1982
(Braniff's fleet reaches the used market at 30% below value): my Atlanta trunk's index went 125 →
70; in a script 161 → 114 while a local and a startup rose. The Score tab shows the cliff and the
formula; Home, "Needs you" and the inbox say nothing. A line in the monthly recap ("Aircraft
values fell: your fleet is marked $X lower") would do.

**D14. Smaller, each seen.**
- Turning the growth deputy on in the UI sets a $50K threshold; my idle aircraft then sat for a
  year beside suggestions worth "+$41K" and "+$24K", with no message that the deputy had looked.
- Deputy switches: clicking the deputy's name does nothing (only the 30-pixel switch works); the
  switches and the three airline-type cards have no accessible name.
- The offer field shows `2150000` with no separators; the order dialog names a deposit without
  the amount ($2.4M appears only in the confirmation toast); the loan choice for a used aircraft
  shows no rate or payment.
- "Founding allowance granted: 1 slots at ORD."
- Home after month one: "Stake index 92 → 92" (it was 100).
- Cabins, 1981: "Business: a transcontinental flat seat" while the premium generation is
  "Recliners".
- The 1981 docket offers rights to Punta Cana, which opened in 1984.
- Align leased two extra gates at Atlanta; undoing the align kept them (8 needed, 10 held).

---

## 5. The remaining problems, ranked

1. **The trunk start and Canada** (§6.2). The type most people pick first is profitable at about
   half the cities and ruined at twelve of twenty-nine; the note warns about most but not all
   (D7). Every Canadian trunk outside Toronto and Calgary loses with 2–9 of 12 aircraft idle, and
   the tool the game suggests for those aircraft is broken (D1). A 2005 start kills a local
   (index 16 after five years) and bleeds a startup every year.
2. **The first-hour traps**: D1, D2, D3, D9. All four are in the path a new player is led down.
3. **One-way levers**: regional feed (every one of nine feeders I opened loses $12K–$41K a month
   at 55–74% loads, and the planner says so beforehand); loyalty before 1987; profit sharing;
   bargaining below the ask (D4 makes it worse over time); Essential Air Service as a choice
   (about $0.2M a year per town before the station's cost).
4. **Late-game cash** has no use.
5. **Realism list**: July ≤ June revenue (0.90–1.00 for five of six airlines in 1984 and 1988);
   empty subsidised flights; solar time zones (D11); present-day traffic in the 1981 headquarters
   list; island markets at a quarter to a half of real size by my rough figures; a 747 drafted
   onto Atlanta–Orlando and Atlanta–Las Vegas (the two lost $0.8M a month in my game) and a
   deputy putting one on Atlanta–Philadelphia.
6. **Presence and rewind**: rewind to January removes every airline founded since, without
   warning (verified: both late joiners gone); each later joiner starts at half the weakest
   index; "Host approves lopsided trades" still defaults to off.
7. **Display leaks for Canadian airlines** (D6) and the wording contradictions (D5).
8. **Carried over**: the false out-of-service alert (11 of 11), the tail editor dropping the base,
   Schedule and Product at phone width, the server importing a client file, malformed inputs
   (D10 and the 176 throws), no rate limit on `/suggest`, snapshots that a schema bump will orphan.
9. **Process risk**: the repository has one commit and every later change is uncommitted; engine
   parameters were changed twice in four minutes during this review; the campaign check's
   time limit (2,000 ms) was missed once on a busy machine (2,840 ms, build A) and is 1,805 ms
   when the machine is idle; `DESIGN.md` disagrees with `params.js` on the trunk wage.

---

## 6. Numbers

### 6.1 Ten airlines, 1981–1990 (`tools/balance.mjs --years=10 --n=10`: historical events, deputies, growth and renewal on, plus the harness's buyer)

| Airline | Type, flag, base | 1981 | 1982 | 1985 | 1988 | 1990 | Cash 1990 | Fleet 1990 | Index 1990 |
|---|---|---|---|---|---|---|---|---|---|
| Trunk Air | trunk, US, Atlanta | 4.2% | 3.4% | 10.4% | 13.7% | 8.9% | $796M | 63 | 3,445 |
| Local Jet | local, US, Denver | 7.4% | 5.0% | 11.5% | 13.3% | 7.8% | $313M | 40 | 3,868 |
| Seven Three | local, US, Phoenix | 7.7% | 3.4% | 3.2% | 10.5% | 4.9% | $220M | 42 | 2,878 |
| Douglas Trunk | trunk, US, Dallas | 5.8% | 4.1% | 8.0% | 10.2% | 6.5% | $525M | 53 | 2,050 |
| Western Can | local, Canada, Calgary | 12.6% | 5.3% | 6.0% | 11.3% | 6.1% | $189M | 30 | 1,932 |
| Startup Air | startup, US, Midway | 3.9% | 6.6% | 7.2% | 13.8% | 8.3% | $107M | 15 | 1,410 |
| Cheap Seats | startup, US, Baltimore | 12.1% | 12.3% | 12.9% | 15.6% | 8.5% | $125M | 20 | 1,400 |
| Sun Startup | startup, US, Las Vegas | 1.5% | 4.4% | 6.5% | 11.7% | 8.4% | $91M | 13 | 1,132 |
| TriStar Lines | trunk, US, O'Hare | 3.6% | 2.4% | 6.4% | 8.5% | 4.8% | $241M | 38 | 1,056 |
| Maple Air | trunk, Canada, Toronto | 5.5% | 4.0% | 1.4% | 7.0% | 0.6% | $149M | 27 | 476 |

One losing year in a hundred (Phoenix, 1983, −4.5%). Against review 07: Atlanta 1,014 → 3,445,
O'Hare 938 → 1,056, Toronto 394 → 476. Every airline is profitable in 1981 and 1982, years in
which the real industry lost money; that is a playability choice, and I think the right one.
Slowest month 195 ms; state 1.9 MB.

### 6.2 Where and what you start (draft and default deputies, three years, one seed a city, first preset of each type)

| Flag, type | Airlines in the world | Cities | Year-3 margin: lowest / quartile / median / quartile / highest | Losing in year 3 | Median year-1 margin | Median index | Index ≤ 10 |
|---|---|---|---|---|---|---|---|
| US trunk (Boeing) | 1 | 29 | −74 / −7.0 / **−1.8** / 2.5 / 5.5% | 16 | −5.5% | 37 | 12 |
| US trunk | 4 | 29 | −57 / −7.0 / **1.4** / 3.0 / 6.6% | 13 | −4.0% | 64 | 12 |
| US trunk | 10 | 29 | −29 / −4.1 / **−0.3** / 3.5 / 6.2% | 15 | −3.1% | 54 | 7 |
| US local (DC-9) | 1 / 4 / 10 | 29 | median **4.3 / 5.4 / 7.1%** | 4 / 3 / 1 | 2.2 / 3.1 / 4.9% | 225 / 282 / 345 | 0 |
| US startup (737) | 1 / 4 / 10 | 29 | median **9.9 / 11.6 / 11.8%** | 1 / 1 / 1 | 8.8 / 9.9 / 9.7% | 276 / 289 / 300 | 0 |
| Canadian trunk | 1 / 4 / 10 | 8 | median **−4.6 / −4.2 / −2.7%** | 6 / 6 / 5 | −3.6 / −1.4 / −0.1% | 63 / 63 / 90 | 1 |
| Canadian local | 1 / 4 / 10 | 8 | median **8.5 / 6.1 / 7.0%** | 1 / 1 / 3 | — | 381 / 264 / 291 | 0 |
| Canadian startup | 1 / 4 / 10 | 8 | median **14.7 / 14.3 / 15.4%** | 1 / 1 / 1 | — | 292 / 283 / 302 | 0 |

Build A, four-airline world, for comparison: US trunk median 1.1%, 13 losing, index 58; local and
startup identical to build C. The wage and debt changes between A and C moved the trunk median by
0.3 points.

In the sixteen cities the wizard calls "strong", four-airline world: trunk median year-3 margin
3.0% (year one 0.9%), index 190; local 7.0%, index 322; startup 12.2%, index 335.

Selected cities (trunk year-3 margin alone / 4 / 10 airlines; index after three years, 4-airline
world, trunk / local / startup; the wizard's note):

| City | Note | Trunk margin 1 / 4 / 10 | Index trunk / local / startup |
|---|---|---|---|
| Atlanta | strong | 5.5 / 6.6 / 6.0% | 330 / 322 / 335 |
| San Francisco | strong | 3.0 / 4.6 / 5.7% | 256 / 352 / 339 |
| O'Hare | strong | 3.8 / 4.2 / 5.8% | 229 / 403 / 237 |
| Dallas | strong | 2.5 / 3.9 / 5.4% | 200 / 403 / 355 |
| Boston | strong | 4.1 / 3.0 / 6.2% | 190 / 289 / 274 |
| Denver | strong | 0.8 / 2.3 / −0.3% | 100 / 437 / 352 |
| Seattle | strong | −5.4 / 1.7 / 2.8% | 89 / 244 / 310 |
| **New York JFK** | **strong** | 0.3 / **−2.9** / −2.8% | **16** / 102 / 106 |
| **Fort Lauderdale** | **strong** | −7.5 / **−5.0** / −4.5% | **4** / 309 / 202 |
| Minneapolis | workable | 0.7 / 2.2 / 3.5% | 145 / 409 / 332 |
| Tampa | workable | −3.9 / −7.0 / −4.9% | 4 / 188 / 306 |
| San Diego | workable | −4.6 / −7.6 / −3.9% | 4 / 177 / 348 |
| Orlando | hard | −20.7 / −10.4 / −11.8% | 4 / 210 / 289 |
| Salt Lake City | hard | −2.9 / 1.3 / 2.8% | 57 / 249 / 271 |
| Toronto | strong | 8.1 / 9.7 / 10.0% | 381 / 867 / 479 |
| Calgary | hard | 1.0 / 5.0 / 5.1% | 192 / 450 / 397 |
| Vancouver | workable | −1.3 / −4.2 / 1.7% | 63 / 264 / 283 |
| Montreal | workable | −7.2 / −6.5 / −2.7% | 50 / 821 / 263 |
| Ottawa | hard | −49 / −47 / −56% | 17 / 208 / 40 |

Canadian trunk aircraft idle after the draft, of 12: Toronto 0, Vancouver 2, Montreal 3, Calgary
5, Edmonton 6, Ottawa 7, Winnipeg 8, Halifax 9.

**By starting fleet** (median year-3 margin and index; eight strong US cities, four-airline world):

| Trunk | Margin, index | Local | Margin, index | Startup | Margin, index |
|---|---|---|---|---|---|
| New-generation | 6.5%, 306 | 737 operator | 9.9%, 463 | Three 737-200s | 11.9%, 332 |
| Early Airbus | 5.4%, 242 | One-Eleven operator | 8.0%, 405 | Four DC-9-10s | 11.1%, 309 |
| Long-range TriStars | 4.9%, 199 | DC-9 operator | 7.9%, 403 | Four One-Elevens | 9.8%, 306 |
| Douglas | 3.3%, 256 | 737s and Fokkers | 7.7%, 319 | Four F28s | 7.8%, 244 |
| 727s and TriStars | 3.3%, 199 | Small-jet mix | 5.1%, 238 | Three 727-100s | 3.5%, 164 |
| Boeing | 3.0%, 190 | 727 hand-me-downs | 4.0%, 221 | Two 727-200s ("hard mode") | 1.7%, 105 |

The fleet cards are honest about which are hard. The Boeing fleet, first on the list and selected
by default, is the weakest trunk choice; at four Canadian cities it loses in two where
New-generation, Airbus and Long-range lose in none.

**First decade** (default deputies only, no buyer; index in December 1990):

| World | US trunk (12 cities) | US local | US startup | Canadian trunk (6) | Canadian local | Canadian startup |
|---|---|---|---|---|---|---|
| 4 airlines, median | 843 | 1,253 | 808 | 372 | 1,727 | 1,323 |
| 10 airlines, median | 934 | 1,364 | 787 | 744 | 1,809 | 1,432 |
| range, 4 airlines | 6 (Orlando) – 1,496 (Atlanta) | 651 – 1,547 | 213 – 924 | dead (Ottawa) – 1,098 | 571 – 2,560 | Chapter 11 (Ottawa) – 1,678 |

Over ten years a trunk at a good city ends level with a startup and behind a local. JFK is the
weak large city for every type (307 / 651 / 213).

**The draft itself**, 693 drafts: the preview never changed anything and always matched what was
then applied; undo always restored routes, timetables, stations, slots, rights and the founding
allowance; 33 came back with a slot or gate warning (JFK, O'Hare, Boston, Minneapolis); no engine
error. 59 of 2,098 drafted trunk departures and 32 of 1,400 local ones leave between 00:00 and
05:00; 51 of 435 trunk aircraft have days of 18 hours or more.

### 6.3 Demand against seats, and seasons (six airlines, calm events)

| Airline | Fares fixed at 1.00×, 1983: demand ÷ sellable seats, low–high month | Deputy on, 1988: demand ÷ seats | Load factor 1988 | Leisure fare 1988 | Revenue Jul ÷ Jan (1984, 1988) | Jul ÷ Jun |
|---|---|---|---|---|---|---|
| Atlanta trunk | 1.13–1.49 (review 07: 1.57–2.18) | 0.96–1.20 | 72–77% | 1.11–1.22× | 0.99, 1.10 | 0.90, 0.99 |
| St Louis trunk | 1.13–1.45 | 0.87–1.10 | 66–74% | 1.12–1.21× | 1.08, 1.10 | 0.98, 0.99 |
| Denver local | 1.23–1.62 (1.29–1.79) | 0.93–1.14 | 73–80% | 1.11–1.24× | 1.07, 1.26 | 0.98, 1.00 |
| Midway startup | 0.67–0.92 | 0.66–0.87 | 53–69% | 0.95× | 1.07, 1.07 | 1.04, 1.05 |
| Toronto trunk | 0.86–1.13 | 0.75–0.96 | 54–70% | 1.04× | 1.20, 1.21 | 0.98, 0.99 |
| Calgary local | 0.92–1.27 | 0.81–1.08 | 68–78% | 1.05–1.16× | 1.13, 1.18 | 0.97, 0.99 |

Seasons now land where they should: load factors move 5–16 points through the year and the fare
follows. July still does not beat June for anyone but the startup, because business travel drops
8–13% in July and August in the season table. `tools/probe.mjs 4 6`: Atlanta 1.06, Dallas 1.00,
Denver 0.94, routes over the ceiling 37%, 50%, 0%; fares 1.15–1.19×.

### 6.4 Era starts (`balance.mjs --start`, four airlines, "modern" fleet, five years, net margin by year)

| Start | Trunk, Atlanta | Local, Denver | Startup, Midway | Trunk, Toronto |
|---|---|---|---|---|
| 1995 | 12.7, 13.6, 13.6, 14.2, 12.9% | 12.9, 12.6, 12.6, 10.8, 8.5% | 5.3, 6.8, 8.0, 9.1, −1.3% | 12.6, 11.8, 12.5, 13.1, 11.3% |
| 2005 | 5.7, 3.2, −0.7, −2.6, 8.8% | −2.7, −2.3, −5.7, −13.1, −2.3% (index 16) | −16.6, −8.2, −4.6, −9.3, −4.6% (index 43) | 4.8, 2.8, 2.1, −1.6, 7.4% |
| 2015 | 11.2, 13.1, 6.3, 7.3, 10.2% | 9.6, 11.2, 6.0, 3.6, 7.2% | 2.4, 0.1, 2.3, 0.9, 4.1% | 15.8, 17.1, 13.7, 9.4, 10.5% |

The harness forces the "modern" preset; later-era starts now offer four (young, modern, mature,
veteran) and I did not sweep them.

### 6.5 Lever sweep (three fixed rivals, five-year net against the baseline)

| Lever | Atlanta trunk 1981 (baseline $119M; seed 2: $117M) | St Louis trunk 1981 ($53M) | Toronto trunk 1981 ($95M) | Denver local 1981 ($57M) | Baltimore startup 1981 ($32M) | Atlanta trunk 1995 ($233M) | Atlanta trunk 2010 ($100M) |
|---|---|---|---|---|---|---|---|
| Price position 0.85 / 0.95 / 1.05 / 1.10 / 1.15 / 1.25 | −67 / −13 / +10 / +16 / **+17** / +10 | −44 / −8 / **+5** / **+5** / +2 / −10 | −30 / −3 / −3 / −11 / −16 / −24 (**1.00 best**) | −18 / −3 / +4 / +8 / **+11** / **+11** | −4 / **0** / −3 / −6 / −10 / −15 | −66 / −17 / +14 / **+18** / +17 / +1 | −69 / −11 / +22 / +27 / **+35** / −2 |
| Bag fee $15 / $30 / $45 / $60 | −79 / −301 / bankrupt / bankrupt | −80 / bankrupt | −68 / −168 / bankrupt | −32 / −98 / bankrupt | −36 / bankrupt | −120 / −294 / −467 / bankrupt | **+14 / +15** / −2 / −47 |
| Maintenance 80 / 90 / 110 / 125% | −11 / −5 / −10 / −26 | −6 / −3 / −9 / −22 | −17 / −7 / −5 / −11 | −3 / −1 / −2 / −7 | −5 / −2 / −1 / −3 | −20 / −10 / −9 / −20 | −25 / −8 / −5 / −13 |
| Fare restrictions 0 / 0.3 / 0.6 / 1 | −23 / −7 / −5 / −3 | −4 / **+6** / +4 / −5 | +2 / **+10** / +5 / −3 | −5 / 0 / 0 / **+4** | **+1** / −2 / −5 / −8 | −22 / −13 / −12 / +2 | −50 / −26 / −13 / **+10** |
| Loyalty 0.8 / 1.5 / 3 / 4% | −6 / −15 / −40 / −60 | −7 / −15 / −38 / −55 | 0 / −3 / −14 / −23 | −4 / −7 / −16 / −22 | −1 / −2 / −5 / −7 | −8 / −19 / −43 / −61 | −10 / −22 / −53 / −76 |
| Loyalty 1.8% with the card when offered | −19 | −19 | −5 | −9 | −3 | **+12** | **+56** |
| Meals from 0.5 / 1 / 3 hours / never | −17 / −16 / **+13** / +10 | −19 / −15 / **+22** / +16 | −13 / −7 / −2 / −16 | −11 / −11 / **+2** / −4 | 0 / +1 / **+5** / 0 | −13 / −8 / +22 / **+24** | −3 / +3 / +15 / **+23** |
| Narrowbody turn 25 / 35 / 60 min | −21 / 0 / −12 | +2 / **+6** / −2 | −11 / −9 / −4 | −7 / 0 / −2 | −1 / −10 / −19 | −21 / −5 / −6 | −19 / −1 / +4 |

Millions of dollars. Review 07's Atlanta rows were: price position +43 at 1.25 (the cap was best),
meals never +11, restrictions best at the maximum everywhere. Most levers now have an interior
answer that depends on the airline. Three do not: maintenance (the default is best in all seven),
loyalty without a card (less is better in all seven), cabin crew (flat, within ±$9M).

### 6.6 Labor (Dallas trunk; ask 1.8–3.1% at the first pilot opening across 40 seeds, bottom line −0.4 to +2.9%)

| Strategy, eight years, same seed | Net against the negotiators (Dallas trunk, $236.0M) | Denver local ($108.3M) | Pilot morale at the end (Dallas / Denver) |
|---|---|---|---|
| Leave it to the negotiators | — | — | 74 / 71 |
| Meet the ask at once | +$1.7M | +$4.3M | 80 / 81 |
| The ask plus 0.8, six years | +$2.9M | +$4.5M | 82 / 82 |
| The ask plus 4.5 with a productivity step | **+$4.8M** | **+$4.7M** | 90 / 90 |
| Half the ask, then +0.5 a month | −$10.4M | +$0.3M | 69 / 66 |
| Half the ask +1, then +1 a month | −$11.1M | +$0.1M | 71 / 69 |
| 10% profit sharing, ask −5.5 | −$18.3M | −$4.7M | 67 / 68 |
| 20% profit sharing, ask −11 | −$29.4M | −$10.9M | 64 / 65 |
| Stonewall at −5% | −$70.4M (2 strikes) | −$13.4M (2 strikes) | 57 / 44 |

In the browser the pilots signed 0.8% against an ask of 1.9% on my first offer. That was luck
with this round's committee: the same opening over eight years costs a trunk $10M through morale
and punctuality. There is about 2% of net profit to win and 30% to lose.

### 6.7 Essential Air Service and regional feed

| Base | Town | Subsidy won at the ceiling | Service result before subsidy | Net |
|---|---|---|---|---|
| Denver local | Alamosa / McCook / Vernal | $95K / $107K / $86K | −$75K / −$82K / −$90K a month, loads 1–2% | +$21K / +$24K / **−$5K** |
| Minneapolis local | Watertown / Rhinelander / Mason City | $101K / $100K / $82K | −$76K / −$74K / −$61K, loads 3–6% | +$25K / +$26K / +$21K |
| Atlanta trunk | Meridian / Beckley / Owensboro | $99K / $97K / $81K | −$88K / −$106K / −$100K | +$11K / **−$9K** / **−$19K** |
| Winnipeg local | Kuujjuaq / Fort Nelson / Kuujjuarapik | $277K / $181K / $225K | −$252K / −$165K / −$208K (flown from Montreal, Edmonton, Ottawa) | +$24K / +$16K / +$17K |

No forfeits and no terminations through the 1981 controllers' cap. The figures leave out the
town's station (about $8K a month in 1981).

Regional feed, opened in month six, four years: Dallas with three feeders (Tyler, Lubbock,
Shreveport) −$2.9M against no feed; Atlanta with six (Columbus, Macon, Augusta, Chattanooga,
Montgomery, Huntsville) −$6.3M. Loads 55–74% on the 34-seaters with 95% of passengers connecting;
each route −$12K to −$41K a month. The planner predicted a loss for every one (−$60K to −$138K a
month across the network) before I opened it.

### 6.8 Island and roadless markets

Model market size (both directions, 1981) against rough real traffic:

| Market | Model | Real, roughly | Model ÷ real |
|---|---|---|---|
| Honolulu–Maui | 0.66M | 2–2.6M | 25–33% |
| Honolulu–Lihue | 0.45M | 1.5M | 30% |
| Honolulu–Hilo | 0.42M | 1.2M | 35% |
| Honolulu–Kona | 0.36M | 1.0M | 36% |
| Anchorage–Fairbanks | 0.09M | 0.35M | 25% |
| Anchorage–Juneau | 0.06M | 0.12M | 50% |
| San Juan–St Thomas | 0.15M | 0.45M | 32% |
| Boston–Nantucket | 0.10M | 0.2M | 50% |
| Calgary–Edmonton | 0.25M | 0.9M | 28% |
| Los Angeles–San Francisco (metro pair) | 2.7M | 3.2M airport pair | 85% |
| Honolulu–Los Angeles | 0.67M | 1.6M | 42% |

These are demand at reference fares with the 1981 scaling; a frequent low-fare service stimulates
more (my Honolulu startup carried 29,000 a month on Maui at a 36% share, about 0.97M a year in
the market). DESIGN §15.1 says 40–100% of real size; by my figures it is 25–50%. Honolulu–Maui
peaks December–March (64–71K a month) and bottoms in September (39K), with no summer peak.

**An inter-island airline is playable — as a startup.** Honolulu, four-airline world, three years:

| Start | Aircraft | Routes | Year 1 | Year 3 | Index |
|---|---|---|---|---|---|
| Startup, four DC-9-10s | 4 | 4, all inter-island, 5–8 a day each | 9.6% | 9.2% | 262 |
| Startup, three 737-200s | 3 | 4 | 10.7% | 11.7% | 222 |
| Startup, four F28s | 4 | 4 | 8.8% | 8.5% | 235 |
| Local, DC-9 | 8 | 5 | −9.5% | −7.7% | 26 |
| Local, 737 | 7 | 4 | −7.0% | −5.0% | 40 |
| Trunk, Boeing | 15 (6 idle) | 5 | −33.7% | −34.6% | 4 |

Scheduled by hand as four shuttles (seven or eight round trips an aircraft a day): startup +7.6%
and +8.5% in year three; the eight-aircraft local −14.5%. Anchorage loses with every type
(startup −14%, local −18%, trunk −57%); the draft opens Anchorage–Kenai, 60 miles, by 737 at a 1%
load. San Juan: startup −2.7%, local −39%. Kahului as a base: −16%.

### 6.9 Long runs, scale and server

- **51 years × 6** (`npm run campaign`): four alive (Midway startup and Toronto trunk fail in
  2001–10); slowest month 695 ms; state 3.5 MB. Build A: five alive.
- **51 years × 10** (`--assert`): **ten alive**; slowest month 1,805 ms (limit 2,000); state
  6.6 MB. Build A: nine alive and the check **failed on time** (2,840 ms) while other jobs ran.
  My own timed run: median month 108 ms, 90th percentile 302, 99th 397, one month of 1,443 ms
  (September 2020), four over a second, all in the 2020s; growth-deputy months (even) cost about
  three times odd ones. 1,527 aircraft in the world in 2031. Save 6.4 MB, 1.7 MB gzipped.
- The largest airline in 2031 (264 aircraft): state view 19 ms, 0.68 MB, 145 KB gzipped;
  suggestions cold 266 ms; one plan 53 ms; hub view 8 ms; add a round trip 7 ms.
- Routes: the scripted airlines end 2031 with 18–49 routes and 31–264 aircraft (Denver local 19
  routes, Phoenix 18; review 07 had both at 8).
- **Own server**: a late joiner's first state 32 KB in 5 ms; two simultaneous end-turns → 200 and
  409; an outsider gets 403 on state and plan and a closed socket; another member's socket heard
  `update` 5.0 s after a policy change, chat in 2 ms, `tick` at once; non-host pause, rewind,
  delete, settings and kick → 403; 70 plans in a row → the last 12 refused with 429.
  One-minute clock: a month after 60 s; pause and resume; killed mid-countdown and restarted 20 s
  later: the stored countdown carried on (33 s left) and the month ran on time; killed again and
  restarted 45 s after the tick was due: exactly one overdue month, countdown restarted at 60 s.
  Five games and four accounts intact after both kills.

---

## 7. The new work as built

- **Founding.** Three type cards with cash, credit, workforce and reputation; six fleet cards a
  type with silhouettes, counts, seats and ages; the trunk note in a coloured banner ("Orlando as
  a home for a trunk carrier: hard. Orlando is mostly holiday traffic … A local-service carrier or
  a startup fits this city much better"). It is the right idea and reads well. See D2 and D7 for
  where its numbers are wrong.
- **"Why am I losing money?"** now compares each cost line with "airlines that make money here"
  and says which is out of line ("Fuel: 33% of revenue … about 27% at today's fuel price — yours
  is high"). Review 07's dead end is gone.
- **Draft preview.** Routes, miles, daily flights by type, and — new and valuable — "4 aircraft
  would stay idle (1 MD-81/82, 2 727-200, 1 DC-10-10): nothing from YVR fills them yet." Still no
  money, and see D1 and D3.
- **Schedule.** Bank presets from 3 to 10 with the interval in the tooltip; align reported "15
  aircraft retimed … 18 flights could not be fitted into a bank" with what to do about it;
  connections 97 → 155 a day and peak gates 8 → 10 shown at once; undo put all fifteen back.
- **Fleet tools.** Free up a spare (confirmation, honest about what is dropped), the replacement
  dialog's dry run ("1 of 4 timetables can move … 3 cannot: no idle 727-200 left"), **Move to…**
  in the tail editor, which cleared my heavy-check warning in two clicks.
- **Commercial.** Every lever shows its consequence in this airline's own dollars before it is
  released (the meal threshold: "Routes that get a meal 4 of 20 … Service score from meals
  +0.72"). This is the best answer I have seen to "depth beyond a handful of buttons".
- **Route planner and Markets.** A what-if with passengers, load, a cost waterfall, the market
  split against the rest of the industry, and a month-by-month season strip for business and
  leisure. Better than most commercial tycoon games.
- **Money, spelling, dates by flag.** Works for the bulk of the game (D6 lists the leaks). A C$
  amount typed into a field is converted on the way in and confirmed in C$.
- **Phone and themes.** The light theme is complete, including the globe. At 375 px eighteen of
  twenty screens fit; the header still takes 268 of 812 pixels.

---

## 8. Multiplayer and pacing

- **Clock logic** behaves (§6.9). A week of downtime costs one month, by design; say so in the
  README beside the Railway notes.
- **Away for a day** (12 months at two hours): the docket closes once (annual in clock mode); a
  labor round opens and is settled 2.5 points above the bottom line, which §6.6 shows is within 2%
  of the best a player can do; a heavy check with no spare cancels one aircraft's month; the
  load-factor deputy uses any idle aircraft, including a new delivery. Nothing irreversible is
  missed. Looking in once a day now keeps the airline out of away mode.
- **Away for a week** (84 months): away mode from month 24; growth runs with no minimum and
  renewal at 26 years. The airline survives and now grows (review 07: it could not open a route to
  a large hub). The player's own webhook can ping decisions and warnings; I could not test
  delivery.
- **Joining late.** By code at any time; a startup or, if asked through the API, a local carrier;
  entry at half the weakest index. The wizard still says startups only.
- **Open pages** hear of another player's change within five seconds and refetch.
- **Risks left.** A host rewind silently deletes every airline founded after the snapshot.
  "Host approves lopsided trades" is off by default. Registration is open to anyone with the
  address (ten accounts an hour per address).

---

## 9. Would I let the friend group start today?

**A test-mode shakedown: yes, now.** Tell them: a trunk only at a city marked strong, and not JFK
or Fort Lauderdale; take the New-generation or Airbus fleet; after the draft sell or park the
747s if you took the Boeing fleet; Canadians start in Toronto or Calgary, or as a local or
startup, and do not use a second draft; skip regional feed and loyalty until the card arrives in
1987; meet the union's ask.

**The 51-day clock campaign: after the must-fix list below.** It is shorter than last round's and
none of it is structural. The second half of the campaign is proven for survival and speed, not
for interest.

---

## 10. Must fix, and tune later

### Must fix before the clock campaign
1. **D1** — count free rights per destination in the draft; show shortfalls in the preview.
2. **D2** — one source for the founding package; wizard currency and spelling from the chosen flag.
3. **D3** — the draft leaves scheduled tails alone (or lists them).
4. **D7** — fix the two wrong "strong" and the losing "workable" labels; make New-generation or
   Airbus the default trunk fleet, or re-tune the Boeing one.
5. **D4, D5** — reset the rejection counter; one true sentence about the negotiators.
6. **D6** — "labour"; currency signs in advisor text; the News panel.
7. **D8** — create the subsidised service through the same checks as a player's, from the
   winner's own nearest hub, with the ceiling computed for that hub; show the subsidy on the route.
8. **Rewind** — warn the host which airlines a rewind will remove.
9. **D10** and the false out-of-service alert.
10. **Process** — commit the tree; put the city × type sweep (§6.2) in the campaign check so the
    next parameter change is measured before it ships; raise or re-base the 2,000 ms limit.

### Tune later
- Trunk and Canadian-trunk economics; the 2005 start.
- Regional feed that can pay; loyalty with a reason before the card; a labor trade worth making
  (profit sharing that buys more than it costs); a use for late-game cash.
- July above June; loads on subsidised routes; real time zones; 1981 traffic in the headquarters
  list; island market sizes and Hawaii's summer.
- N9, D9, D11–D14, phone header, `/suggest` limit, the 176 throwing inputs, server import of a
  client file, snapshots across a schema bump.

---

## 11. The changes that would raise the score most

1. **Close the first-hour traps and make the founding note true (D1, D2, D3, D7, D9, the default
   fleet).** A day's work. Manageability 8.5 → 8.8, balance 7.6 → 7.9 (fewer players walk into
   the twelve ruinous starts), UI 8.7 → 8.9, technical 8.0 → 8.2. Overall about **8.5**.
2. **Bring the trunk and Canada inside the pack.** Target: in strong cities the three types'
   median year-3 margins within about five points and indices within 1.5×, at 1, 4 and 10
   airlines; a Canadian trunk viable at Vancouver and Montreal (a fleet the draft can employ, or
   more founding rights); a 2005 start that a local survives. Put the sweep in the campaign check.
   Balance 7.9 → 8.4, fun 8.1 → 8.3, fit 9.1 → 9.2.
3. **Turn the last one-way levers into choices and give the late game a sink.** Regional feed that
   pays on thin spokes, loyalty that builds toward the card, profit sharing priced to be worth
   offering, something to spend $5–10B on after 2010 (a second flag's worth of rights, terminal
   projects, a dividend that scores). Fun 8.3 → 8.6, realism 8.0 → 8.3, multiplayer and pacing
   8.3 → 8.5 with the rewind warning and one real evening with the group.

With the first, about 8.5. With the first two, 8.7. With all three, 8.8–8.9.

---

## 12. How the numbers were produced

- `npm test`; `npm run campaign`; `node tools/balance.mjs --years=51 --n=10 --assert`;
  `--years=10 --n=10`; `--years=10 --n=4`; `--years=5 --n=4 --start=1995 | 2005 | 2015`;
  `node tools/probe.mjs 4 6`. All run alone after the sweeps had finished, on build C, 22:29–22:36.
- Scripts outside the repository importing `server/sim` by file URL, founding through
  `foundAirline` and drafting through the `draft` action; each prints the build hash:
  the sweep (found, preview, apply, undo, apply, 36 or 120 months; rivals in fixed order: Denver
  local, Phoenix local, Calgary local, then Dallas trunk, O'Hare trunk, Baltimore startup, Toronto
  trunk, Las Vegas startup, Seattle local; a rival whose home is the test city moves to
  Minneapolis or Edmonton); seasons (calm events, 72 and 96 months, six airlines); levers
  (historical events, 60 months, seeds 1 and 2 at Atlanta); labor; review-07 reproductions;
  Essential Air Service (historical and calm); regional feed; islands; second drafts; the
  malformed-input sweep with a restore after every case that changed state; the timed 51-year run
  with a copy of the harness's buyer.
- A private server on port 3581 for the two browser games and the HTTP, WebSocket, rewind, clock
  and kill tests; stopped at the end; its data folder is outside the repository.
- Limits: one seed a city in the sweeps, so read single cities as ±3 points of margin and the
  medians as firmer; index 4 is the floor an airline reaches when its equity is gone; auto-play
  understates what a player can do and says nothing about what a strong player can do to a weak
  one; real traffic figures are from memory; the clock was tested at one-minute months; the source
  changed twice during the session and build B was never measured.
