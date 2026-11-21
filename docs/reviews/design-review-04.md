# Bravo Airways v2 — Design Review 04 (the design as built)

Reviewed: `docs/DESIGN.md` rev 4, `docs/API.md`, and the engine and server under `server/`
(about 5,400 lines). The web client was not reviewed. Unlike reviews 01–03 this one tests the
document's claims by running the engine: `tools/balance.mjs` and a set of throwaway probe scripts
that import `server/sim` (kept outside the repository). Every number below marked "run" came from
the engine as it stands today, historical event mode, seed 1 unless stated.

Scale is the same as reviews 01–03: 5 mediocre, 6 decent with real problems, 7 good, 8 ready to
ship to this friend group with minor issues, 9 exceptional.

---

## 1. Scores

| # | Category | Rev 1 (review 01) | Rev 2 (review 02) | Rev 3 (review 03) | **Rev 4 as built (this review)** | One-line reason |
|---|---|---|---|---|---|---|
| 1 | Fit to the brief and later instructions | 8.0 | 8.3 | 8.7 | **8.2** | Every bullet and every later instruction has a working mechanism. Two are not yet served in substance: the campaign cannot reach 2031, and several "numbers, not tiers" are numbers with one right answer. |
| 2 | Fun / quality of decisions | 6.8 | 7.0 | 7.5 | **7.0** | Tail timetables with connections read off the real schedule, and seat maps on real floor area, are the right kind of depth. But about ten sliders are solved, the bank tool does not pay, and the advisor steers players wrong. |
| 3 | Balance | 5.0 | 6.0 | 6.9 | **5.5** | 1981–1995 works for US carriers and is too easy. After 2000 every archetype loses 15–40% and a ten-airline run goes extinct by 2015. Canadian packages, startups and slot-airport headquarters are traps. Four exploits pay. |
| 4 | Realism / industry credibility | 7.8 | 8.0 | 8.2 | **7.6** | Regulation, fleet and airport rules are accurate and well chosen. The economics are not: $60 bag fees in 1981, no penalty for tight pitch, a trunk cannot be based at O'Hare or Kennedy, 1980s margins two to three times history, flat nominal yields for 30 years. |
| 5 | Manageability | 6.8 | 7.3 | 7.9 | **7.2** | Draft, add-a-round-trip, the load-factor deputy and bulk cabin/fare actions make a 150-aircraft airline workable in steady state. Fleet replacement is still tail by tail, the align tool gives no diagnostics or undo, and the growth deputy loses money. |
| 6 | Multiplayer & pacing | 5.8 | 6.2 | 7.6 | **7.3** | Clock, decision window, founding phase, holiday mode, rewind and trade guard all exist and behave as documented. Still missing: per-player notifications, quiet hours, a voluntary restart, and a campaign that survives its third week. |
| 7 | UI / data visualisation plan | 6.8 | 6.8 | 7.3 | **7.2** | The engine now supplies the data the reference interface needs (5-minute gate curve, waves, connection flows, per-route cost breakdown). The document's interface section has shrunk to one paragraph. |
| 8 | Technical quality and risk | 6.5 | 7.0 | 7.3 | **7.0** | Clean, small, fast (0.13–0.35 s a month with ten 150-aircraft airlines), sound persistence. No tests, no save migration, a turn that is not atomic, and unvalidated inputs that corrupt state. |
| | **OVERALL** | **6.6** | **7.0** | **7.6** | **6.9** | A real engine with the right architecture and an unusually honest document. Not ready for the friend group: calibration stops at about 1995 and the numeric-policy layer has not yet been tuned to produce trade-offs. |

The overall score is lower than review 03's because that review scored a plan and this one can
check it. Most of the gap is calibration and validation, which a harness-driven fortnight can
close. The structure does not need to change.

---

## 2. Verdict in short

**What is good.** The client asked for individual tails, banks, seat maps and numeric policies,
and the engine delivers them as real mechanisms. Connections are computed from the actual
timetable (`sched.js:283`), gate need is the real peak of aircraft on the ground
(`sched.js:255`), cabins are constrained by floor area (`cabins.js`), and the Rest of Industry
shrinks with player share (`turn.js:122`). The pricing model has an interior optimum and the
re-entry rule holds: a monopoly-fare strategy loses to the pricing deputy (section 5.2). The
labor hold-out that review 03 found is closed. Speed is not a risk at any plausible size.

**What is wrong.**
1. The economy has only been calibrated for the first third of the campaign. A fresh airline
   founded in 2005, 2010, 2015 or 2022 with that year's modern fleet loses 15–40% of revenue in
   every archetype (section 5.1). A full ten-airline run ends with all ten liquidated.
2. Many numeric levers have a monotone answer for the main archetype: maximum bag fee, tightest
   pitch, minimum maintenance, maximum cabin crew, zero spares. The interface will show sliders;
   the players will find the end stop in the first week.
3. The bank tool the client asked for works mechanically and loses money in every setting I
   tried. The default add-a-flight tool already produces waves, so "Align to banks" has nothing
   to add and pushes flights into bad hours.
4. Five engine bugs, two of which let a crafted or sloppy request corrupt game state.

---

## 3. Status of review 03's ranked problems

| # | Review 03 problem | Status as built | Evidence |
|---|---|---|---|
| P1 | Score undefined at start, end and restart | **Fixed in rules; parity not met** | Zero-padded earnings, founding value ½ marked equity, level ranked on constant-dollar stake, 60-month final window, restart at half the weakest index are all in `econ.js:136`, `turn.js:375`, `state.js:156`. But decade-1 points in a ten-airline run are trunk 9 / 7 / 1, local 8 / 5, startup 4 / 2.5 / 1, Canadian 2.5 / 1; review 03's test was ±1.5. The index itself runs from 29 to 2,595 after ten years. The "old index if higher" rule reads `oldIdx` from the request body (`state.js:158`), so the server never supplies it and a client can. |
| P2 | A dozen rules left to the implementer | **Mostly fixed** | The document now describes the engine and I found little drift. Leftovers: `params.js` still carries the old tier tables (`turnPolicies`, `fareStruct`, `ancillary`, `maintProg`, `ffp`) and archetype fields `turn/struct/service` are still sent to the client; I found no handbook generator on the server. |
| P3 | Labor: Hold risk-free, filler options, profit sharing | **Half fixed** | Hold no longer pays (run: −5 to −6% ten-year profit against settling). The rest is now a number with one answer: offer the hint. See D7. |
| P4 | ROI floor zero at hubs; hub status a lookup | **Fixed** | Hub multiplier 1.6 capped at 0.85, 40-departure test, per-departure hub cost (`state.js:292`, `params.js:36`). Re-entry is on the market's blended fare, not per segment; it still held under test. |
| P5 | Banks formula, default, gate grab | **Replaced; half working** | The formula is gone; connections come from the timetable, which is better than what review 03 asked for. Gate reservation is capped at 125% of need + 2. The trade-off between a truly rolling timetable and waves is real. The bank count and the align tool are not (section 5.3). |
| P6 | Three fast timers and an empty first session | **Mostly fixed** | Stale-listing clock, automatic EAS service with a W-month grace, founding market for used aircraft. Not done: partial chief-of-staff cover at W (still all-or-nothing at 24 months), per-player Discord mentions (one digest a game year), quiet hours, docket lots during the founding phase. |
| P7 | Leasing supply and a new-build channel | **Fixed** | Leasable listings, lessor order book from 1988 at +8%, 12-month trailing inflation with a first-year value. A sale-leaseback spree does not pay (run: index 1,184 against 1,311). |
| P8 | Tail of lookups (lounges, alliances, own regional, incident, EAS) | **Half fixed** | Own-regional trade-off stated; alliance seats ceil(N/3); the incident now grounds a type. Lounges are still "build to the number shown" (`policy.js:73`), and Lean maintenance is still the right answer (run: +21% five-year profit at 80%). |
| P9 | Calibration is one unstaged milestone | **Not done, and disclosed** | §15 says the 1990s–2020s are uncalibrated. Stage (a) of review 03's proposal, passive airlines within ±4 points of history every year, fails from about 2001 onward. |

Review 03 expected 8.0–8.2 once its three changes were made. The first and third largely were.
The second ("remove the dominated options") was converted from tiers to sliders without being
re-derived, which is the same pattern reviews 02 and 03 both noted.

---

## 4. Ranked problems

Thirteen (five bugs, eight design issues), bugs first. "Run" figures are reproducible with the
methods in section 10.

### Bugs (the engine does something other than intended)

**B1. Trade quantities are not validated; a string or a negative number corrupts state.**
*Where.* `actions.js:117` (`cleanSide` passes `slots`, `rights`, `gates` through untouched),
`:95–103` (`hasAssets`), `:104–110` (`transfer`).
*Evidence (run).* Alpha gives `{slots:{DCA:"2"}}` to Beta, who holds 2: Alpha ends with 2, Beta
with the string `"22"`, which every later comparison reads as twenty-two slots. A `give` of
`{slots:{LGA:-10}}` is accepted, appraised at −$13.1M, and leaves the offerer's holding as `NaN`.
*Why it matters.* An HTML number input returns a string. One missed `Number()` in the client
duplicates slots tenfold in a live game; a curious friend can do it on purpose.
*Fix.* In `cleanSide`, coerce every quantity with `Math.floor(Number(n))`, drop entries that are
not integers ≥ 1, cap at 999, and reject unknown airport ids. Apply the same rule to `bid.qty`
and `gates.req`. Add a test.

**B2. The advisor's one-click "apply" for frequency changes calls an action that does not exist.**
*Where.* `advisor.js:103–104` emit `{type:'routeFreq', routeId, delta}`; `actions.js` has no such
case.
*Evidence (run).* Eight months into a game the trunk had 24 suggestions; 15 carried the
`routeFreq` payload; applying one returns `Unknown action "routeFreq"`. Only "drop route" works.
*Fix.* Emit `{type:'rtAdd', a, b, n:1}` and `{type:'rtRemove', a, b, n:1}`.

**B3. Premium-cabin revenue ignores the regulated fare band.**
*Where.* `routecalc.js:54` uses the stored `r.pB` / `r.pL`; demand uses the clamped values
(`ops.js:261`). `routeSet` accepts 0.4–2.5 whatever the band.
*Evidence (run).* Trunk, 1981–82, band 0.75–1.15. Fares set to 1.15: premium-cabin revenue $28.5M
over 23 months. Fares set to 2.5: the displayed fare is unchanged ($325 Atlanta–Los Angeles),
passengers are unchanged, premium-cabin revenue is $60.7M and net profit is $15.6M higher.
*Why it matters.* The same hole is open all game on every route that needs bilateral rights (band
0.7–1.4), which is where First and Business earn most.
*Fix.* Use `row.leg.fareL` and the pre-buy-down clamped business multiplier in `rowEconomics`;
clamp `pL`/`pB` to the band in `routeSet` and tell the player.

**B4. A maintenance finding grounds the spares as well; the document says spares matter.**
*Where.* `ops.js:29–35` (`planeActive` is false for every aircraft of the grounded type, idle
ones included), `:93–103`.
*Evidence (run).* Trunk with three unscheduled 727-200s: grounding the type cancels 17 of 28
tails, completion 68%. For a single-type local or startup the whole airline stops for a month.
*Why it matters.* §7.2 sells spares as the answer to findings. They are no answer, and section
5.2 shows they do not pay for heavy checks either, so "how many spares" is always "none".
*Fix.* Ground a share, not the type: the oldest third of that type for one month (rounded up,
at least one), covered by spares in the normal way.

**B5. A rejected `tailSet` still creates routes and stations (and can charge a licence fee).**
*Where.* `actions.js:145–156`: `ensureRoute` runs for every leg before `chainProblem`; the
rollback restores only the tail.
*Evidence (run).* A 25-hour rotation is rejected; three route records and three stations remain
and bill station fees (about $10K a month each in 1981 dollars) until closed by hand. By
reading, a Canadian airline before 1988 is also charged the $250K route licence (`:51`) for an
order that failed.
*Fix.* Validate legality and the 24-hour fit on a trial object first; create routes only on
success. Also drop a route record automatically when no tail or regional line flies it for W
months.

*Smaller defects, one line each.*
- `req.ip` rate limits without `trust proxy` (`index.js:51–65`): behind Railway every player
  shares one address, so ten registration attempts an hour for the whole group, failures included.
- Credit grade is "A" for a debt-free airline losing 32% of revenue (`econ.js:146`: leverage is
  set to 0 when EBITDAR is negative and debt is zero).
- `align` silently skips tails that do not fly daily (`sched.js:201`); "Clear holds" does not
  restore the first-departure times that align moved, so it is not an undo.
- `tailCopy` treats a shift of 0 as 30 minutes, skips other types without saying so, and does not
  check that the copy fits its day (`actions.js:162–167`).
- `processLeases` reads the lease-renewal switch directly, so away mode does not turn it on
  (`market.js:244`).
- News still says "Quarterly docket results" in annual mode (`docket.js:166`).
- `air.founding.gates`, `a.wound`, `a.deadDecade`, `connFreqDaily`, `maxLF` and the tier tables in
  `params.js` are dead.

### Design issues

**D1. The economy after about 2000 is unplayable, and a full campaign goes extinct.**
*Evidence (run).* Section 5.1. Fresh foundings with modern fleets: +5 to +13% in 1981–1995,
+6 to −18% from a 2000 start, −14 to −42% from 2005 and 2010, −3 to −40% from 2015 and 2022.
The ten-airline 51-year run: every airline liquidated, the last in 2015, zero itineraries after.
Nominal yield is 12–14 cents in 1983 and 11–13 cents in 2010 while fuel triples and wages and
airport costs follow CPI from 0.39 to 0.89. Fuel reaches 34–43% of revenue in 2008–13.
*Why it matters.* On the 2-hour clock the group reaches 2000 on day 19 of 51. Three weeks of
play would end in a mass bankruptcy nobody caused.
*Fix.* Stage it as review 03 proposed and automate it: (a) passive airlines founded every five
years from 1981 to 2021 must earn within ±4 points of that year's `industryIndex` margin table
(`turn.js:365`) for five years; (b) a ten-airline deputy run must have between one and four
liquidations per decade and at least six survivors in 2031. Likely levers, in order: the real
yield index after 1998 (the table falls 2.15 → 1.05 with nothing offsetting it; real mainline
unit costs fell about 35% over the same span through utilisation, density and labor
productivity, so add a productivity index to `cockpitBase`, `cabinPerHr`, `ground*` and
`maintPerHr`); default bag-fee and ancillary income after 2008; the load-factor cap (82% in the
2010 run against a cap of 91%). Make the run a script that fails loudly.

**D2. Ten numeric levers have one right answer.**
*Evidence (run, trunk at Atlanta, 1981–85, baseline five-year net $153M; seed noise ±$3M).*

| Lever | Setting | Five-year net | Why it is solved |
|---|---|---|---|
| Bag fee (`policy.js:13,69–70`) | $60 in 1981 | **+$146M** | No era gate. Business travellers pay it and feel nothing; only the leisure fare "looks dearer". Passengers −2.9%, revenue +10%. In a 2005 start it is worth +$151M. |
| Cabin (`cabins.js:9`) | all economy, tight pitch | **+$124M** | Tight pitch costs nothing: not in the service score, reputation or choice. With the 74% load-factor cap binding, seats are revenue. Premium-heavy is −$65M. |
| Maintenance spend | 80% | **+$33M** | On-time −2.3 points, reputation −2. A finding at roughly 3% a year costs far less than the 20% saved. 125% is −$43M. |
| Cabin crew per 50 seats | 2.0 | +$14M trunk; **+41% profit for the startup** | An extra attendant costs about $18–28 a block hour in 1981 dollars and buys +1.4 service points and +10 reputation. |
| Widebody turn minutes | 50 | +$10M | `turnOntime` reads only the narrowbody value (`policy.js:30`). |
| Spares | none | +$17M over 8 years by selling the idle aircraft; keeping three spare 727s costs **$75M** and avoids 21 cancelled tail-months | A cancelled tail-month is cheap; an idle aircraft is not. |
| Lounge seats | exactly the "need" shown | +$32M (2005 start, 150 seats); 800 seats −$7M | `loungeFit` is `min(1, seats/need)`. |
| Labor raise | the hint | within 1% of every alternative | See D7. |
| Productivity step | always | +4–5% ten-year profit and morale rises | The +3-point raise lifts morale by more than the step costs. |
| Profit sharing | never when profitable | −15% ten-year profit at 20% | One rate applies to the whole pre-tax profit for either group's concession (`labor.js:57`). |

The startup shows the model can do better: with spare seats, its best price position is 0.95–1.0,
a $60 bag fee loses $13M and loose fare rules beat tight ones. The interior optima exist where
the airline is demand-constrained. The big carriers sit on the load-factor cap, where only supply
matters.
*Why it matters.* This is the client's instruction ("not just picking your bonuses") failing in
a new way: the options became continuous, but the best choice is still one fixed setting.
*Fix (specific).*
- Bag fee: unavailable before 2008 (or allowed earlier at three times the demand penalty);
  apply the bias to business at 40% of the leisure rate; service score −fee/60.
- Pitch: replace the `dense` flag with seat pitch in inches (28–34). Area per seat scales with
  pitch; each inch below 31 costs 0.25 service points and 2% leisure utility on flights over two
  hours.
- Maintenance: findings scale with fleet age and utilisation, cost 2% of annual revenue and
  ground a third of the type (B4); below 90% add dispatch cancellations of 1.5% of flights per
  5 points.
- Cabin crew: cost per attendant should be the loaded 2020 figure (about $95 a block hour with
  hotels and per diems), and the service benefit concave: `1.4 × (1 − e^(−2.2(crew−1)))`.
- Widebody turns: give them the same punctuality curve around their own 50-minute minimum.
- Spares: a cancelled tail-month should cost the completion factor on the whole route group that
  tail serves (re-accommodation), about 6% of that month's route revenue, plus reputation −1.
- Lounges: benefit rises to 1.25 × need with diminishing returns and crowding below 0.7 × need
  costs reputation, so the size is a judgement about growth.

**D3. The bank tool does not pay, and the bank count does not matter.**
*Evidence (run).* Section 5.3. At a 156-departure Atlanta hub: default timetable 1,769
connections a day and +$30.3M; aligned to 3, 6 or 10 banks 1,898 / 1,612 / 1,659 and +$20.3M /
+$22.8M / +$23.4M; a truly rolling timetable 1,372–1,404 and −$22.8M to +$3.2M. Utilisation is
7.28 hours in every row. Align reports "85 flights could not be fitted into a bank" at 6 banks.
*Why.* (1) `addRoundTrip` starts every idle tail at one of six fixed times (`sched.js:126`), so
the untouched timetable is already six waves with no holds. (2) The default stagger of 2 per
5 minutes over 40 minutes holds 16 movements a bank; a 156-departure hub with 6 banks needs 26.
(3) Holds push later legs past 22:00, where `todWeight` cuts their value to 0.35–0.7: flights in
bad hours rise from 21 to 50. (4) Align never removes a flight, so the stated cost of banking
("fewer flights per day") never shows up, and gate rent is about 0.6% of revenue, so the peak
does not matter unless the pool binds.
*Why it matters.* Banks are a named item in the brief and the reference interface is built
around this button. Today the correct play is never to press it.
*Fix.*
- Give the unbanked tool a genuinely rolling default: space first departures evenly from 06:00
  to 09:30 so that waves are a choice.
- Align sizes its own window: `perSlot = ceil(movements per bank ÷ (window ÷ 5))`, capped by
  gates held, and returns the list of legs it could not place.
- Score candidate bank assignments by connections gained minus bad-hour legs, and keep the best
  of a few shifted start times instead of the first free slot.
- When a hold makes a rotation overrun its day, offer "drop the last round trip" instead of
  silently reverting, so the utilisation cost is visible.
- Raise gate rent at constrained airports to about $90K a gate-month (2020 dollars), or price the
  peak: gates above 60% of the pool cost double.
- Return a before/after preview (connections a day, gate peak, block hours, bad-hour legs) and a
  one-step undo that restores first-departure times.

**D4. The advisor ranks new routes by market size, and the growth deputy applies them blindly.**
*Where.* `advisor.js:121–129` (`pot = passengers × share^0.6 × reference fare`, value = 2% of
that); `deputies.js:60` (threshold 0 always passes).
*Evidence (run).* After one year, the game's own planner scores the trunk's top ten "new route"
ideas at 0 of 10 profitable (Atlanta–Honolulu with a 747: −$2.4M a month at 30% load). Canadian
trunk: 0 of 10 (Toronto–Prince George with a DC-10: −$1.6M a month at 4% load). Startup 6 of 10,
with the best idea ranked 24th. In the harness, the same four airlines left passive all earn
money in 1990 (+12.8 / +15.9 / +13.1 / +4.0%); with the growth deputy and a simple buyer the
startup is at −1.1% and the Canadian trunk at −10.7%.
*Why it matters.* Pillar 4 says the airline runs itself while you sleep. Away mode switches this
deputy on.
*Fix.* Pre-screen 40 candidates per base by the present formula, then run `planRoute` on the top
12 with the smallest type that fits and rank by network delta per aircraft-day (about 95 ms each
at full scale, 10 ms in a small game; run it in the turn, every second month, and cache). The
growth deputy opens only positive ideas and its threshold is dollars per aircraft per month.

**D5. Founding has three traps, and the archetypes are not at parity.**
*Evidence (run).*
- **Slot-airport headquarters.** A trunk drafted from O'Hare, LaGuardia, National or Kennedy
  gets 24 slots for a 65–83 departure hub. Year-one margin: Atlanta −3.1%, O'Hare −14.0%,
  LaGuardia −18.5%, National −22.2%, Kennedy −19.4%. In the ten-year run the O'Hare trunk
  finishes the decade at index 29 against 1,433–1,778 for the other US trunks. These are the
  historical trunk bases.
- **Canadian packages.** The Canadian trunk starts with six of 15 aircraft idle after the draft
  (its DC-10s have nowhere legal and profitable to go before 1988) and loses money in every
  year of the decade under active play (−0.4 to −11.3%); the Canadian local ends at −14.6%.
- **Startup presets.** Five DC-9-10s at Baltimore: +8.7% in 1990. Two 727-200s at Las Vegas:
  −15.2%, 1.5 hours a day.
- **Points.** Decade 1: US trunks and locals take 5–9 points, startups 1–4, Canadians 1–2.5.
*Fix.* An established carrier founded at a slot airport is grandfathered the slots its founding
timetable needs up to 35% of the pool (history: incumbents held them free until 1985). Canadian
trunks swap the long-range widebodies for two more transborder rights and cash, or start with
charter-style rights to sun destinations. Drop or re-fleet the two-727 startup. Then tune to
review 03's ±1.5 decade points per archetype and flag, using the harness.

**D6. The 1980s are too easy, the index is unreadable, and the bottom of the table is a hole.**
*Evidence (run).* A trunk that drafts a network and never touches the game again reaches index
1,623 by 1990 at 12.8% net; the local-service bot reaches 16–20% by the mid-1990s; the trunk
holds $925M of cash on $1.14B of revenue in 1990 and $2.6B by 2000. Idle cash earns base −2%
(14.5% in 1981), which then counts again in the 7× earnings term. At the other end four of ten
airlines spend years below index 30, three of them with cash at exactly zero, alive on the
revolver, with no bankruptcy and no way to restart. First-decade liquidations: none.
*Why it matters.* The interesting years of airline history (1981–83, 1990–93) should be
dangerous. A stuck player on a 2-hour clock has ten real days of nothing to play for.
*Fix.* Bring 1984–99 margins down to the historical ±5 band (the lever is ROI fare matching:
let the industry undercut to 0.85 without waiting for a player to lead, in boom years). Pay
interest on cash only up to three months of revenue. Publish the index on a log scale or as
constant-dollar stake. Add a "wind up and restart" action that is available after W months
below index 20 and uses the existing late-joiner rule.

**D7. Labor negotiation is "type the hint".**
*Evidence (run, trunk, ten years, W = 12).* Do nothing $668M; sign at the hint at once $676M;
72-month term $673M; hold to the last safe month $632M; hold forever with three strikes $511M;
hint plus a productivity step every time $704M with morale 86; hint plus 20% profit sharing
$565M. The view already sends the hint (`view.js:99`).
*Assessment.* The exploit is gone and strikes are real, which is progress. What is left is one
dominated option, one free one, and a number the game tells you. Scope is the only live choice.
*Fix.* Either automate it (the negotiators already do as well as a player) and keep only scope
and the strike decision, or give the union a counter-offer with two packages that differ in kind:
for example "+2% and a scope step" against "+5%, no scope change, 60 months". Price the
productivity step at +5 points and −4 morale target; make profit sharing per group.

**D8. Fleet replacement and schedule repair are still one tail at a time.**
*What works.* A two-hub, 150-aircraft timetable took six actions (station, banks and draft at each hub)
plus extra frequencies; `rtAdd`/`rtRemove`
choose the tail and time; `cfg` and `routeSet` take sets; standing orders, the hush-kit deputy
and the load-factor deputy run unattended; every action costs about 12 ms.
*What does not.*
- Replacing a type: `tailCopy` refuses another model, so retiring forty 727s for 757s is forty
  `tailSet` calls with hand-copied chains. This will happen five or six times in a 50-year game.
- Align says how many flights it could not fit, not which.
- Draft and align have no preview and no undo.
- `rtAdd` is one route per call; a new bank needs 20 calls.
- No way to move a group of tails to another base or shift a group by N minutes.
- Lounges, labor and used-aircraft offers are per item (standing orders help the last).
*Fix.* `tailSwap {from:[ids], toModel | to:[ids]}` that moves rotations onto idle aircraft of
another type, re-checks range and runway per leg and reports misfits; `rtAdd` with a list of
routes; `tailShift {planeIds, minutes}`; a server-side dry-run flag on `draft`, `align` and
`tailSwap` that returns the same before/after summary without applying.

---

## 5. Demonstrations

### 5.1 Ten airlines, ten years (and what happens after)

`node tools/balance.mjs --years=10 --n=10` (historical). Four trunks, three locals, three
startups; eight US, two Canadian. Deputies plus the harness's simple used-aircraft buyer.

- **Time per month:** 13–23 ms typical, 52 ms maximum; 640–900 itineraries; state 1.9 MB.
- **Bankruptcies:** none in the decade. Three airlines sit at cash $0 on the revolver for years.
- **Net margin, calendar 1990, and decade points:**

| Airline | Type, flag, base | 1985 | 1990 | Index (decade average) | Points |
|---|---|---|---|---|---|
| Trunk Air | trunk, US, Atlanta | 10.8% | 11.6% | 1,778 | 9 |
| Douglas Trunk | trunk, US, Dallas | 9.9% | 9.2% | 1,433 | 7 |
| TriStar Lines | trunk, US, **O'Hare** | 2.4% | −2.1% | 29 | 1 |
| Local Jet | local, US, Denver | 14.7% | 16.4% | 2,595 | 8 |
| Seven Three | local, US, Phoenix | 7.2% | 10.0% | 1,409 | 5 |
| Cheap Seats | startup, US, Baltimore (5 DC-9-10) | 9.6% | 8.7% | 561 | 4 |
| Startup Air | startup, US, Midway (3 737-200) | −2.3% | −2.3% | 230 | 2.5 |
| Sun Startup | startup, US, Las Vegas (2 727-200) | −12.4% | −15.2% | 31 | 1 |
| Maple Air | trunk, Canada, Toronto | −0.6% | −6.3% | 113 | 2.5 |
| Western Can | local, Canada, Calgary | −6.1% | −14.6% | 98 | 1 |

By archetype: US trunks and locals not based at a slot airport earn 9–16%; startups −15 to +9%
depending on preset; both Canadians lose money. Echoes mode with seed 2 gives the same ordering.

- **Large airlines.** Ten trunks padded to 150 aircraft each on two banked hubs (5,700 daily
  departures): 129–348 ms a month, 7,961 itineraries, 2,005 markets. One player's state view is
  0.27 MB (0.05 MB gzipped; the server does not compress), built in 6 ms. Planner what-if 95 ms.
  Save is 1.4 MB of JSON, 0.33 MB gzipped, 33 ms. The 1-second budget holds with room to spare.
- **Continuing the same run to 2031.** Liquidated by: Western Can 1993, Sun Startup 1996,
  Startup Air 2000, Maple Air 2001, TriStar Lines 2003, Cheap Seats 2009, Seven Three 2010,
  Trunk Air and Douglas Trunk 2011, Local Jet 2015. Margins of the survivors: 2004 −2 to −39%,
  2006 −9 to −41%, 2008 −30 to −107%, 2010 −27 to −131%. Decades four and five score nobody.
  The bots never renew their fleets, which makes this worse than a human game would be, so I
  also founded fresh airlines with each year's modern preset:

| Founded | Trunk (US) | Local (US) | Startup (US) | Trunk (Canada) | Fuel share of revenue |
|---|---|---|---|---|---|
| 1981 | +4.7% | +10.5% | +9.8% | +4.6% | 20–22% |
| 1988 | +11.6% | +7.6% | +7.9% | +13.3% | 13–17% |
| 1995 | +9.8% | +7.4% | +9.0% | +9.2% | 10–11% |
| 2000 | +6.2% | −4.1% | −18.4% | 0.0% | 11–14% |
| 2005 | −14.1% | −22.3% | −31.1% | −23.0% | 34–37% |
| 2010 | −17.3% | −35.3% | −37.3% | −42.2% | 37–43% |
| 2015 | −2.8% | −22.9% | −27.0% | −31.2% | 20–27% |
| 2022 | −4.1% | −40.0% | −33.1% | −18.1% | 19–25% |

(Net margin in the third year after founding; drafted network, deputies, no purchases.)

### 5.2 Exploits

Four that pay, three that do not.

| Attempt | Result (run) | Verdict |
|---|---|---|
| **$60 bag fee from January 1981** (trunk) | Five-year net $153M → $300M. With deputies frozen: passengers −2.9%, revenue +10%, monthly net −$3.2M → +$0.2M | **Pays. Nearly doubles profit.** |
| **All economy, tight pitch** (trunk) | Five-year net $153M → $277M; reputation unchanged | **Pays.** |
| **Maintenance at 80%** (trunk) | $153M → $186M; on-time 82.5% → 80.2% | **Pays.** |
| **Fares above the legal band for the premium cabins** (B3) | Premium revenue $28.5M → $60.7M in 23 months, no demand effect | **Pays; a bug.** |
| Monopoly-hub fares held 1983–87 (trunk, fixed leisure / business multiples) | Deputy 11.0% margin (12.4% at price position 1.25). Fixed 1.3 / 1.8: 10.2%. 1.6 / 2.2: 10.3% at 49% load. 2.2 / 2.2: −4.1% at 26% load, industry share 89% | Does not pay. Re-entry and linear utility work. |
| Labor hold-out to the last safe month, then sign | Ten-year net $676M → $632M; reputation 58 → 55 | Does not pay. |
| Sale-leaseback up to the lessor quota every year | Eight-year index 1,311 → 1,184 | Does not pay. |

### 5.3 Banks

Trunk at Atlanta with the 1981 Boeing preset plus 60 cloned narrowbodies (90 scheduled tails, 156
hub departures a day). One network, drafted with no banks; the load-factor and growth deputies
off so the timetable is fixed. Each variant then run 24 months; profit is the last twelve.

| Timetable | Connections a day | City pairs connected | Gate peak | Utilisation (block h) | Avg hold (min) | Legs in bad hours | Revenue | Net | On-time |
|---|---|---|---|---|---|---|---|---|---|
| None (tool defaults: six start times) | 1,769 | 1,566 | 38 | 7.28 | 0 | 21 | $987M | **+$30.3M** | 80.4% |
| Truly rolling, starts spread over 4 h | 1,372 | 952 | 24 | 7.28 | 0 | 28 | $895M | −$22.8M | 80.4% |
| Truly rolling, starts spread over 8 h | 1,404 | 951 | 24 | 7.28 | 0 | 41 | $934M | +$3.2M | 80.4% |
| 3 banks, aligned | 1,898 | 1,584 | 35 | 7.28 | 16 | 44 | $971M | +$20.3M | 81.2% |
| 6 banks, aligned | 1,612 | 1,465 | 30 | 7.28 | 19 | 50 | $973M | +$22.8M | 81.4% |
| 10 banks, aligned | 1,659 | 1,503 | 25 | 7.28 | 13 | 51 | $973M | +$23.4M | 81.1% |
| 6 banks, tight (6 per 5 min, 20-min window) | 1,913 | 1,603 | 38 | 7.28 | 17 | 55 | $987M | +$28.4M | 81.3% |

Flights align could not place: 145 (3 banks), 85 (6), 51 (10), 55 (6 tight). The same test with
the unpadded 31-tail fleet: none +$6.8M; 3 / 6 / 10 banks −$1.1M / −$7.2M / −$4.0M; rolling
−$11.0M with a gate peak of 11 against 17.

**Reading.** The underlying trade-off is real and of a realistic size: waves against a genuinely
rolling timetable are worth 5–9% of revenue and cost about 60% more gates. The decision the player is
actually offered is not: 3, 6 and 10 banks land within $3M of each other, all below the untouched
default, and utilisation never moves. See D3.

---

## 6. Tiers that could be continuous, and numbers that are no-brainers

**Still "pick a tier".**
- **Economy pitch** is a boolean (`dense`). Make it inches (D2).
- **Station / focus city / hub** is a three-way label that sets connecting time (35 or 50
  minutes), longest layover and a fixed fee. Let it emerge: any station sells connections;
  minimum connecting time falls from 60 to 35 minutes with a "connection staff" spend per daily
  departure; the fixed cost is a function of departures.
- **Entertainment generation (0–3)** and **premium generation (1–4)** are airline-wide tiers
  bought in one click. Make them per aircraft at refit, so a mixed fleet is a real state and the
  refit programme is a multi-year decision.
- **Drinks** is a checkbox; **regional seat class** is four sizes plus an own/contract switch;
  **scope** is four steps; **card deal** is two options; **alliance** is one of three.
- **Founding archetype** fixes wage index, union status, debt and reputation as a bundle. A
  points-buy at founding (fleet value, debt, cash, wage level) would serve the client's "hybrid"
  better than three packages.

**Numbers with one answer today** (evidence in D2, D7 and section 5): bag fee at the maximum for
any airline near its load-factor cap; tightest pitch; maintenance 80%; cabin crew 2.0; widebody
turn 50 minutes; zero spares; lounge seats equal to the displayed need; labor raise equal to the
hint; productivity step yes; profit sharing no; loyalty spend 0% before 1987 and about 2.5% with
a card after (the card multiplier tops out at spend ÷ 1.8% = 1.4; in the 2005 run 2.5% with a
card is +$110M, 4% is +$15M, 1.2% without a card is −$82M); price position 1.25 for a
capacity-capped trunk; "Align to banks" never.

**Numbers that are real decisions today:** price position and fare restriction for a
demand-constrained airline (startup optimum near 0.95 and loose rules; trunk indifferent above
0.5); narrowbody turn minutes once the player is adding flights by hand; the cabin split on long
widebody routes; fuel hedge ratio in Echoes mode; lease against buy; how many round trips and at
what hour, which is where most of the game's depth actually is.

---

## 7. Category notes

**Fit (8.2).** Later instructions, one by one: 2-hour clock with catch-up and test-mode End turn
(served); ROI scales back and can vanish (served: the cap reaches 1 at a 57% player share by formula; in the 10 × 150 run players
carried 57% of US traffic and the floor was 0);
several fleet presets (served, but not at parity); no automatic hub or routes (served); tails
with base, first departure, days, chain and holds, plus auto-bank (served mechanically, D3);
seat configurations (served); numbers, not buttons (served in form, D2). The brief's 1981–2031
span is not yet served (D1). "Buy/sell routes" exists only inside trades with a 12-month profit
appraisal, which is enough.

**Realism (7.6).** Strong: perimeter and Wright rules, ETOPS by type, Stage 3, scope clauses,
Open Skies by country, 85 types that are cheap when bad. Weak, beyond D1 and D2: a 727-200 added
on Atlanta–Kennedy loses $0.5M a month at 73% load by the game's own planner while a DC-9-30 on a
Denver route makes $0.4M, so the Boeing trunk has no growth path with its own type; domestic
First loses money for a 1981 trunk; 1980s margins are two to three times the industry's best
years; airports carry 2019 gate counts in 1981.

**Multiplayer and pacing (7.3).** What exists is sound: `busy` guard, one overdue month after
downtime, January snapshots and rewind, all-ready early advance, trade guard with host approval,
co-managers with a log. Gaps: Discord posts one digest per game year and never mentions a
player; no quiet hours; the docket has no lots during the founding phase; an airline is "away"
only after 24 months, and the deputy it then gets is D4; a player cannot restart by choice (D6).

**Interface plan (7.2).** `hubView` returns flights in local time, bank times, a 288-bucket
gates-in-use curve, parked aircraft and ranked connection flows: everything the reference
timeline needs. Route `stat` carries the cost and share breakdown for a "why" panel. The
document's §14 is a list of tabs. It should specify, at least: the before/after preview for
draft, align and swap; what the Gantt shows for a tail that does not fit its day; the phone
check-in; the docket night; and how a 150-row fleet table is filtered and bulk-selected.

**Technical (7.0).** Strengths: pure functions, one deterministic RNG in state, one parameter
file, atomic file writes and a single upsert, scrypt, capped histories, turn failures pause the
game instead of crashing it. Risks:
- **No tests.** 5,400 lines that will run unattended for 51 days have a harness and a smoke
  script. B1–B5 would each have been caught by a ten-line test.
- **No save migration.** A game whose schema number differs is skipped at boot (`index.js:234`).
  The balance patches D1 requires will arrive mid-campaign; there must be a `migrate(game)` step.
- **The turn is not atomic.** `runTurn` mutates in place; an exception half-way leaves some
  airlines settled and the month not advanced, and resuming settles them again. Run the turn on
  a structured clone and swap on success (33 ms at full scale).
- **Inputs.** B1; `oldIdx` from the request body; `policy` with a missing key throws and is
  reported as a 500.
- Minor: the WebSocket does not check game membership; responses are not compressed; the
  rate-limit map is never pruned.

---

## 8. Must fix before friends play, and tune later

### Must fix
1. **Calibrate 1981–2031 end to end** with the staged, automated targets in D1. Nothing else
   matters if the campaign dies in its third week.
2. **Validate trade quantities and every numeric input** (B1); take `oldIdx` from the server.
3. **Close the four paying exploits:** bag-fee era gate and business penalty, a cost for tight
   pitch, a maintenance floor that bites (D2), premium fares inside the band (B3).
4. **Make automation trustworthy:** advisor ranked by planner delta, growth deputy with a profit
   threshold (D4), working one-click apply (B2).
5. **Founding traps:** grandfathered slots for established carriers, a workable Canadian trunk,
   re-fleet the weakest startup preset (D5).
6. **Bank tool:** self-sizing window, list of unplaced legs, preview and undo, rolling default
   for the unbanked tool (D3). It is the centre of the client's reference interface.
7. **Fleet swap tool** (D8) before anyone has 80 aircraft.
8. **Engineering hygiene:** `trust proxy`, save migration hook, atomic turn, twenty tests around
   actions and one full-campaign harness run in CI.
9. B4 and B5.

### Tune later (with the harness, after the above)
- 1984–99 margins and the cash pile; interest on idle cash (D6).
- Index presentation; decade-points parity to ±1.5 by archetype and flag.
- Labor: counter-offers or automation; productivity and profit-sharing prices (D7).
- Spares economics; cabin-crew cost and benefit; lounge sizing curve; widebody turn curve.
- Loyalty before 1987; card multiplier cap; alliance magnitude.
- Gate rent and peak pricing at constrained airports.
- 727 and other three-crew economics in 1981–85; domestic First.
- Pricing deputy's default position for capacity-capped airlines (1.25 beat 1.0 by $44M).
- Per-player notifications, quiet hours, partial cover at W, voluntary restart.
- Tiers to make continuous or per aircraft (section 6).

---

## 9. The three changes that would raise the overall score most

1. **Calibrate the whole span, by machine (D1, D5, D6).** Passive airlines founded every five
   years within ±4 points of history; a ten-airline deputy run with six survivors in 2031 and one
   to four failures a decade; decade points within ±1.5 across archetypes and flags; no founding
   base worse than −8% in year one. Balance 5.5 → about 7.5, realism 7.6 → 8.0, pacing 7.3 →
   7.7, and it turns a three-week campaign into a seven-week one.

2. **Make the numbers bite (D2, D3, D7, B3, B4).** Re-derive each slider so that the harness
   finds an interior optimum that moves with archetype and era: pitch in inches, bag fees with an
   era and a business penalty, maintenance with a real downside, spares that cover what the
   document says they cover, a bank tool that can win. Acceptance test: for each lever, the best
   setting for the 1981 trunk, the 1981 startup and a 2010 hybrid must differ, and no end stop may
   be best for all three. Fun 7.0 → about 7.8, fit 8.2 → 8.6.

3. **Trustworthy automation and bulk tools, with tests (D4, D8, B1, B2, B5, section 7).** Advisor
   and growth deputy on planner deltas; fleet swap, multi-route add, group shift; dry-run and undo
   for draft, align and swap; input validation; atomic turn; save migration; a small test suite.
   Manageability 7.2 → about 8.0, technical 7.0 → about 7.8.

With those three I would expect about 7.8–8.0 for the design as built, which is the "ready for
this friend group" line.

---

## 10. How the numbers were produced

- `node tools/balance.mjs --years=10 --n=10`; the same with `--years=51`, with
  `--mode=echoes --seed=2`, with `--n=1`, and with `--n=4 --passive`.
- Probe scripts (not in the repository) that build a game with `newGame` / `foundAirline` /
  `draftNetwork`, apply player actions through `applyAction`, and call `runTurn`:
  - policy sweeps: one setting changed for one airline in the standard four-airline world, five
    years, compared with a baseline (seed-to-seed spread of the baseline is ±$3M on $153M);
  - banks: one drafted network, timetable variants applied, deputies that change schedules off;
  - labor strategies over ten years with W = 12;
  - fixed-fare strategies 1983–87;
  - fresh foundings in eight start years;
  - ten airlines padded to 150 aircraft on two hubs each for timing;
  - direct calls for B1–B5.
- Limits of this evidence: scripted airlines are worse than people at fleet renewal and better at
  patience; the padded stress fleets are clones of 1981 narrowbodies; each sweep is a single
  seed. Differences under about $10M over five years should be read as noise.
