# Bravo Airways v2 — Plan Review 03

Reviewed document: `docs/DESIGN.md` (rev 3). An engine is being built in parallel under
`server/sim`; I skimmed it and ran the balance harness once for evidence of feasibility
(section 9), but the scores below are for the plan as written.

Reviewer stance: outside strategy/tycoon designer with airline-industry background and shipped
asynchronous, tick-based multiplayer browser games.

Method: I read rev 3 on its own and did the arithmetic on its stated numbers before opening the
earlier reviews. Then I read `plan-review-01.md` and `plan-review-02.md` and checked review 02's
twelve problems one by one (section 6).

Calibration (same scale as reviews 01 and 02): 5 = mediocre/generic, 6 = decent with real
problems, 7 = good, 8 = very good and ready to build with minor issues, 9 = exceptional.

The 2-hour automatic month is a fixed client requirement. I judge how well the plan serves it.

---

## 1. Scores

| # | Category | Rev 1 (review 01) | Rev 2 (review 02) | **Rev 3 (this review)** | One-line reason |
|---|---|---|---|---|---|
| 1 | Fit to the client brief | 8.0 | 8.3 | **8.7** | Every bullet and both later instructions are served. Lounges and cards still sit on the edge of "meaningful or cut"; alliance seats can lock one of four airlines out for 30 years. |
| 2 | Fun / quality of decisions | 6.8 | 7.0 | **7.5** | Policy table, union ask, real-rate leases and a pricing model with an interior optimum are real gains. A shorter tail of dominated options remains (Hold-then-sign, Trade over Split, profit sharing, lounges, hub status). |
| 3 | Balance | 5.0 | 6.0 | **6.9** | The score exploits review 02 found are closed. Still open: the 6.6:1 base-size gap behind an index that is a percentage return, an undefined founding valuation, ROI floor of zero at hubs from four US airlines, risk-free Hold, and no end-game rule. |
| 4 | Realism / industry credibility | 7.8 | 8.0 | **8.2** | Lease pricing is now structurally right, unions have agency, foreign flags persist, fortress hubs produce a believable premium. Weak spots: no new-build operating leases, bank counts, strike mechanics. |
| 5 | Manageability | 6.8 | 7.3 | **7.9** | Fleet, growth and solvency deputies, standing buy orders and holiday mode cover the unattended airline. Gaps: EAS start-up is manual on a 6-hour fuse, deputies do not bid or order. |
| 6 | Multiplayer & pacing | 5.8 | 6.2 | **7.6** | The decision window is the right idea and is applied almost everywhere. Three things still resolve in 2–6 real hours, the first 12 hours of a new airline are nearly empty, and a restarted player has nothing to play for. |
| 7 | UI / data visualisation plan | 6.8 | 6.8 | **7.3** | Check-in screen as home page, three described layouts, "why" breakdown as an engine output. Still prose, no docket-night screen, no palette or map budget. |
| 8 | Technical feasibility / risk | 6.5 | 7.0 | **7.3** | Deputies and soak test are in milestone 1 and the engine already runs a month in ~10 ms. The risk has moved to calibration: milestone 1 must pass four interlocking acceptance tests, and the spec leaves the implementer guessing in a dozen places. |
| | **OVERALL** | **6.6** | **7.0** | **7.6** | A good plan, close to ready. Rev 3 fixed the two things review 02 said would kill a live campaign. What is left is a set of definitions that must be written down before the harness is tuned, and a handful of holes that the fixes themselves opened. |

Review 02 predicted 7.8–8.0 if its three headline changes were made. They were mostly made. I
land at 7.6 because (a) one item was dodged rather than fixed (base-size asymmetry in the score),
(b) several of review 02's fixes were again adopted verbatim without re-checking the arithmetic
(the hub exception, the Hold option, restart continuity), and (c) the commercial layer the brief
cares about most (service, cabins, loyalty, cards) is still a list of names without numbers.

---

## 2. Verdict in short

Rev 3 is the first revision where the clock and the game agree with each other. A player who
checks in once a day will not lose a contract, a slot or the airline to the time of day. The score
can no longer be won by financial engineering in the first week. Fares have an interior optimum.
Those were the campaign-killers and they are gone.

What holds it below 8:

1. **The score is safe but not finished.** The index is a percentage return on founders' equity
   and the three archetypes start with equity of roughly $123M, $39M and $19M. The plan's answer
   is an acceptance test (±25% at 1990 and 2000), which is a tuning target, not a mechanism.
   The value at founding, the phase-in of the earnings term, how aircraft are carried in book
   equity and what happens in the last five years are all undefined.
2. **About a dozen rules must be guessed by the implementer**, and the engine in progress shows
   they are being guessed (section 9). Some guesses change the game.
3. **A short list of options is still dominated**, and two of them (Hold, the hub ROI exception)
   are new in rev 3.
4. **The real-hours conversion missed three timers** and did not look at what a new player's first
   session contains.

None of these needs a redesign. All of them are cheaper to settle in the document than in the
harness.

---

## 3. What rev 3 gets right (keep)

- **One decision window W** that sizes every deadline, with separate defaults for clock and test
  mode. This is the correct abstraction and it makes the host's month-length setting safe.
- **Annual docket at a fixed wall-clock time.** A daily event the group can gather around.
- **Standing buy orders and standing bids.** The asleep player competes.
- **No dividends, no buybacks.** The right cut. Equity issuance is now a costly last resort: at
  the stated terms a maximum issue costs the founders 9–11% of index on the day (section 4.2).
- **Growth baseline of max(own start, 50% of field median).** Closes sandbagging cleanly.
- **Fare utility linear in price** with β = 3.0 / 1.25. I checked it: it works (section 4.3).
- **r stored per O&D market, with connecting passengers counted where they travel.** Review 02
  asked for per-segment tracking; rev 3's choice is better (section 6).
- **Policy table with a price on each row** and a 12-month restructuring cost. Archetypes are now
  coherent bundles that anyone can reassemble, which is what "mainline, low cost or hybrid" needs.
- **Lease rate built on the real rate, fixed at signing, with a priced term.** By construction a
  lease now costs about 2 points of aircraft value a year more than the economic cost of owning,
  in every era (section 4.6). That is a trade-off, not a lookup.
- **The union asks.** Wages now creep at profitable airlines and strikes are reachable.
- **Revenue-management level automated by era.** Correct.
- **Fleet, growth and solvency deputies; deputies double as harness strategies and are built
  first.** The best structural decision in the technical plan.
- **Founding phase with the date frozen, practice sandbox, End turn and End turn ×12.**
- **Regional flying.** Still the best-designed system in the document, now with published rates.

---

## 4. Arithmetic on the new mechanics

Figures are my own order-of-magnitude estimates unless a formula in the plan gives them exactly.

### 4.1 The decision-window table in real hours (clock mode, W = 12 months)

| Thing | Game time | Real time | Verdict |
|---|---|---|---|
| Docket (slots, rights, EAS, alliance seats, scarce gates) | annual, lots visible ≥ 12 months | one resolution per day; a lot that appears mid-year waits 24–48 h | Good. Slow in game terms (a freed slot idles 1–2 years) but that is the right side to err on. |
| Used aircraft | ≥ 6 months open, then best offer ≥ ask at month end | ≥ 12 h, then 2-hour rounds | Good for fresh listings. A listing that is past its 6 months with no offers is first-come again (see below). |
| New aircraft order | 12–36 months | 1–3 days | Good. |
| Gates at a constrained airport while ≥ 25% of the pool is free | month end | **2 h** | **Still too fast.** This is the land-rush phase, exactly when it matters. |
| Scarce gates | annual docket, smallest holder first | 24–48 h | Acceptable, but see P5 on what it does to an incumbent hub. |
| Labor default (Split) | 12 months | 24 h | Good. |
| Earliest possible strike | 12 months on Hold + 2 cooling-off | 28 h after choosing Hold; the warning itself is 4 h | Acceptable: Hold is a deliberate act. |
| Insolvency → Chapter 11 | 12 months, solvency deputy first | 24 h | Good. |
| Second insolvency → liquidation | within 36 months | 3 days | Good. |
| Slot / gate use-or-lose | 18 months | 36 h | Good. |
| Trade offers | 12 months | 24 h | Good. |
| EAS service level: "three misses end it" | 3 months | **6 h** | **Too fast.** Win a contract at the evening docket, sleep, and it is gone with nine months of penalties before breakfast. Not in the window table at all. |
| Away → Chief-of-staff preset | 24 months | 48 h | Too slow for the unhandled items (see P6). |
| Host prompt for an abandoned airline | 24 + 36 months | 5 days | Good. |
| Player-count activity window | 60 months | 5 days | Good. |
| Restructuring, order ban after Chapter 11 | 12 months | 1 day | Good. |
| ROI erosion, contracts, a decade | 24 months, 4–5 years, 10 years | 2 days, 4–5 days, 10 days | Good. |

**Is waiting a real day for a docket or 12 hours for a used aircraft acceptable?** Yes. For a
friend group that checks in once or twice a day those are the natural units, and both are faster
than the 1–3 days a new order takes. Nothing in the table is now too slow in real time.

**Still first-come in a 2-hour window:**
- Gates at a constrained airport while the pool is more than 25% free. A player who is awake at
  the start of a campaign can file a schedule and take the pool down to the 25% line month by
  month (the 125% + 2 entitlement is the only brake, and the bank setting stretches it: P5).
- A used listing after its firm date. If nobody bid during the 6 months, the next offer at or
  above ask wins at the next month end. Standing orders mitigate this for types you anticipated.
- Entering a route a rival has just vacated. Reversible, so acceptable.

**A brand-new player's first real day.** The founding phase gives a long first session, which is
right. After the host starts the clock:
- Hours 0–12 (January–June 1981): nothing contested can resolve. No used aircraft or lease can
  arrive before month 6, no new order before month 12, no docket lot before month 12. A Trunk has
  34 aircraft, a hub and a policy table to tune. A **Startup has three aircraft, two gates and
  two or three routes** and nothing it can add for twelve hours.
- Hours 12–24: first used aircraft and leases arrive (lessors place 4 in 1981). PATCO caps land at
  about hour 14–16. First docket at hour 24.
- Day 2–3: first new-order deliveries.

That is acceptable for the Trunk and thin for the Startup, the Local-service carrier and every
late joiner. The fix is cheap (P6: a founding market that resolves in month 1).

**Weekend arithmetic.** Friday 18:00 to Monday 08:00 is 31 game months. The Chief-of-staff preset
takes over after 24. Until then the airline runs on whatever deputies its owner left on. Delivered
aircraft, won slots and amendable contracts are covered only if the right deputy was enabled.

**Phase lock.** The docket is fixed. Everything else still falls at the same clock time every day
(July is always the same two hours). With deputies running the months this is cosmetic.

### 4.2 The score

Equity value EV = max(0.35 × book, 0.5 × book + 3.5 × average annual net income over 60 months),
minimum $1M in 1981 dollars. Stake index = founders' share of EV, 100 at founding. Each decade:
half the points for growth from max(own start, 50% of field median), half for level; curve
10/8/6/5/4/3/2/1/1/1.

**What is closed.**
- Dividend arbitrage, bankruptcy-proof payouts, half-price buybacks: gone with the feature.
- Sandbagging at a boundary: the 50%-of-median baseline removes the payoff, and the level half
  punishes it.
- Equity issuance as free money: issuing 20% at −10% raises 0.18 × EV in cash, which the formula
  values at half. Founders go from 100% of EV to 83.3% of 1.09 × EV = 0.91 × EV (0.89 on the
  floor branch). A 9–11% index hit per maximum issue. Correctly priced as a last resort.
- Strategic Chapter 11: with 50–85% dilution I get a 1983 trunk filing at an index of roughly
  20–30 against roughly 15–80 for one that limps through. No longer clearly accretive.
- One-off gains are not over-rewarded relative to recurring income: $1 of one-off gain is worth
  $1.20 of EV for five years; $1 a year of recurring income is worth $6.00 after five years.

**What is still open.**

(a) **Value at founding is undefined, and the obvious readings give different games.** With no
earnings history, is EV₀ = 0.5 × book (the formula with zero income) or 1.0 × book? Is the
60-month average zero-padded or taken over months flown? The engine in progress chose "1.0 × book
for the first 12 months, then the formula". Under that reading every airline's index falls off a
cliff in month 13 unless it earns 14% on book equity in 1981 (0.5 × book + 3.5 × NI ≥ book needs
NI ≥ book ÷ 7). In a realistic 1981, the whole table drops to an index of 35–50 on the same day.

(b) **Base-size asymmetry was dodged.** Founders' book equity is about $123M (Trunk), $39M
(Local-service), $19M (Startup), $75M (Canadian Trunk) on the engine's own founding numbers: a
6.6:1 spread. The index is a multiple of that base.
- A Trunk that doubles its fleet by 1990 and earns $80M on $350M of book: EV ≈ 455, index ≈ 370.
- A Startup that reaches 30 aircraft and earns $28M on $100M of book: EV ≈ 148, index ≈ 790.
- A Startup that never adds an aircraft and earns $3–5M a year: index ≈ 200–250.
(Indices on the engine's reading of EV₀; the ratio between archetypes is the same on any reading.)
So equally competent play gives the Startup about twice the Trunk's index, and a Startup that
does nothing is not far behind a Trunk that does a great deal. To pass the ±25% test the harness
must hold a well-run Startup to roughly half that size by 1990. That can be tuned, at two dates,
for one founding year, with the scripted strategies. It will not hold for human play, and under rank-based points
the consequence is that the best player should always found a Startup.
Review 01 said equalise founders' equity. Review 02 said equalise or normalise. Rev 3 did
neither.

(c) **Decade 1 counts one ranking twice.** Everyone starts at 100, so growth rank and level rank
are identical in 1981–90. Harmless, but it shows the two halves are not yet measuring different
things.

(d) **Restart and late join are inconsistent.** A late joiner enters at index 100. A liquidated
player who re-founds "continues its old index", which after a Chapter 11 dilution and a
liquidation is in single digits. Both receive the same Startup with the same capital. Two
consequences: a bankrupt player is better off quitting and rejoining under a new account, and a
player who restarts honestly is last on level and (because of the 50%-of-median baseline) earns
no growth credit until the index has multiplied twenty-fold or more. With a flat points curve they
still collect last-place points every decade, so they are not eliminated on paper, but they have
nothing to play for. That is the outcome "failure is not elimination" was written to avoid.

(e) **No end-game rule.** How aircraft are carried in book equity is not stated. If at depreciated
cost (the engine's reading), a fleet bought in the 2000s and 2010s carries large unrealised gains
by the late 2020s in nominal dollars. A sale-leaseback at 90% of appraisal realises them: each
dollar of gain adds $1.20 to EV for five years. Lessor quotas are unlimited after 1990. Expect
every fleet to be sold and leased back in 2027–29, alongside Lean maintenance, service cuts and
labor on Hold. Review 01 raised end-game dressing; it has now survived two revisions.

(f) **Small tables.** With two to four players the flat curve pays last place 5–8 of 10. The
champion is whoever wins more of ten rank contests, by any margin. Acceptable, but state it, and
break ties on final index as the plan does.

(g) **Unstated:** the exact 24-month windows; whether debt forgiven in Chapter 11 passes through
net income (if it does, a filing adds 0.7 × the debt cut to EV for five years); what a liquidated
airline scores in the decade it dies.

### 4.3 Linear-in-fare utility, ROI re-entry and the hub exception

**Interior optimum: yes.** With utility −β × fare ÷ reference, own-price elasticity is
β × p × (1 − share).
- Business, β = 1.25, 50% share: revenue peaks where 1.25 × p × 0.5 = 1, p = 1.6×. Matches the
  plan's claim.
- Business, 80% share (a fortress hub with ROI gone), adding the plan's market-level response of
  −0.5: revenue ∝ p^0.5 × share(p). I get 0.80 at 1.0×, 0.84 at 1.3–1.5×, 0.76 at 2.0×. Optimum
  about 1.4×, well inside the 2.5× bound.
- Leisure, β = 3.0, 30% share: elasticity 2.1 at reference. The carrier wants to discount until
  the load-factor ceiling binds. For a 60% load factor and a 74% ceiling that is a cut of about
  8–10% for about +12% revenue. Sensible.
- Pulse-gouging (raise to 2.0× for a day, drop back before ROI returns) does not pay: even with
  ROI at zero, the "don't fly" option and the market response cost more volume than the fare
  gains. The price model is sound without the re-entry rule; re-entry is a second lock.

**Can players still farm?** Not in the way review 02 feared. The monopoly premium the model
produces is about 20–40% on business fares at a dominated hub, which is what US fortress hubs
actually showed. I would keep it.

**New hole: the hub exception takes the floor to zero.** Floor = 1 − min(1, 2h) on any market
touching any player's hub metro.

| US airlines | 1 | 2 | 3 | 4 | 5+ |
|---|---|---|---|---|---|
| Floor, ordinary market | 0.73 | 0.64 | 0.55 | 0.46 | ≤ 0.37 |
| Floor, hub-metro market | 0.46 | 0.28 | 0.10 | **0** | **0** |

A lone Canadian airline: h = 0.57, doubled and capped = 1, floor **0** on every domestic market
touching its hub. Hub status costs $520K a month with no minimum size and no limit on number, so a
lone Canadian declares Toronto, Montréal, Vancouver and Calgary hubs and may clear the industry
out of the whole domestic trunk network. The "anchor" that pillar 2 depends on is absent in
exactly the cases review 02 used to argue for it. This is review 02's own formula adopted as
written.

**Under-specified, and the answers matter.**
- **What "fare ÷ reference" means for business.** The policy table says a fenced carrier's
  "business pays 1.6× reference". If business and leisure are both multiples of one reference,
  ROI at "1.0× reference" undercuts every fenced carrier's business fare by 37% from month one,
  and the re-entry test (average player fare above 1.25×) is tripped by the default trunk fare in
  any business-heavy market. If each segment has its own reference (the engine's reading:
  leisure 0.8, business 1.6 of the distance curve, ROI matching business down to 0.9), neither
  happens. The plan must say which.
- **"Average player fare"** for re-entry: passenger- or seat-weighted, segments blended or
  separate? Blended, a carrier with 30% business traffic can hold business at 2.0× and leisure
  at 0.9× and stay under 1.25.
- **"Moves 1/24 toward r*"**: 1/24 of the gap (exponential) or of the full range (linear)?
- **Tipping.** r* depends on player passengers and passengers depend on r. With seats to spare a
  market tips to its floor once a player offers roughly half of ROI's frequency. That is fine
  where seats are the brake. State that capacity, not the formula, is what bounds erosion.
- The market-level elasticity and the "don't fly" option both shrink demand when fares rise. They
  must be calibrated together or the response is counted twice.

### 4.4 Banks 3–6 against rolling

Formula: rolling = 0.65 × min(f₁, f₂) with +0.9 h; B banks = min(f₁, f₂) if the larger ≥ B, else
min(f₁, f₂, f₁·f₂ ÷ B). Gates: 9 departures per gate rolling, B per gate banked.

| Daily flights on the two spokes | Rolling | 3 banks | 4 banks | 5 banks | 6 banks |
|---|---|---|---|---|---|
| 1 and 1 | **0.65** | 0.33 | 0.25 | 0.20 | 0.17 |
| 2 and 2 | 1.30 | **1.33** | 1.00 | 0.80 | 0.67 |
| 3 and 3 | 1.95 | **3.00** | 2.25 | 1.80 | 1.50 |
| 4 and 4 | 2.60 | **4.00** | **4.00** | 3.20 | 2.67 |
| 4 and 1 | 0.65 | **1.00** | **1.00** | 0.80 | 0.67 |
| 6 and 6 | 3.90 | 6.00 | 6.00 | 6.00 | 6.00 |
| Gates for 90 hub departures | 10 | 30 | 23 | 18 | 15 |

- **"3 banks: every spoke meets every spoke" is false under the plan's own formula.** Two
  once-daily spokes meet one day in three; two twice-daily spokes make 1.33 of a possible 2.
  A real scheduler puts thin spokes into the same banks. The formula treats bank choice as random.
- **Rolling beats every banked setting for once-daily spokes, and beats 5 and 6 banks for anything
  up to three a day**, with more gate productivity, no +15-minute turn and no labor premium. Five
  and six banks only earn their place when most spokes fly four or more times a day.
- **The Trunk's founding setting is nearly dominated.** About 90 hub departures on 20 gates forces
  B ≥ 5. At a typical four-a-day spoke, 6 banks give 2.67 connections against rolling's 2.60, for
  50% more gates, longer turns and +10% station labor. Five banks (3.2) is the only setting that
  both fits and pays. Three and four are unaffordable at founding.
- Rolling is still penalised twice (0.65 and the extra layover). Reviews 01 and 02 both asked for
  one penalty.
- **Bank setting still triples gate entitlement.** "≤ 125% of what the filed schedule needs" at
  three departures per gate is three times the entitlement at nine. Combined with month-end
  grants while the pool is 25% free, choosing 3 banks is a legitimate way to take most of a pool
  before rivals log in. Review 02 asked the plan to decide whether this is intended. It is still
  silent.
- Verdict: not dominated as a system, and the hub screen's live preview will make it playable.
  But the formula contradicts the text, the default is wrong, and two of the four banked settings
  are weak for small hubs.

### 4.5 The union-ask menu

Ask = 2% + 0.6 × margin + 0.5 × (1 − wage index), clamped 0–15%, −2 points with profit sharing.
Morale moves 8% of the gap to target each month; target = 56 + 110 × (index − norm) + bonuses.

**Is Hold dominant? In most eras, for the first 14 months, yes.**
- No strike can start until the contract has been on Hold for W months (minimum 6) plus a 2-month
  cooling-off. Fourteen months of Hold are **free of strike risk by rule**.
- The −1.5 a month does not accumulate without limit. With 8% drift toward target it settles
  about 17 points below target (1.5 × 0.92 ÷ 0.08). A Trunk at index 1.15 has a target of 72.5,
  so its morale on Hold settles near 55, and the strike probability
  0.15 × max(0, (50 − morale) ÷ 50) is **exactly zero** for as long as the index stays above
  about 1.10. At index 1.00 the hazard is 3.4% a month.
- Payoff: the index falls with inflation. Fourteen months is worth about 11% of wages in 1981,
  5–6% in 1989–90 and 2021–23, about 2.5% in the 2010s. The saving is permanent, less a clawback
  of half through the next ask.
- Cost: about 17 points of morale for the duration (roughly −2.5% attractiveness, −2.5 points
  on-time), recovering within a year of signing.
- So "Hold to the cooling-off warning, then sign" beats signing on day one whenever inflation is
  above roughly 3%, and for a high-wage Trunk in 1981–83 it is the dominant line by a wide margin.
  It is era-dependent, which is good. It is risk-free, which is not.
- When founding contracts first become amendable is not stated. If on day one, every Trunk Holds
  through the 1981–82 inflation and sheds its 1.15 index without Chapter 11.

**Is Meet ever right? Only when the ask is zero.**
- For any index above 1.04 + 1.2 × margin the ask clamps to 0. A Trunk at 1.15 faces a zero ask
  until its margin exceeds 9%. Meet then costs nothing, gives +10 morale and a five-year term, and
  strictly dominates Split.
- With a real ask (say 8%), Meet pays an extra 4% of that group's wages forever for a +10 that
  decays with a half-life of eight months. Never right.

**Trade dominates Split** while steps remain. +2% wages for 5% fewer crew hours is a net 3% saving
on that group, plus +3 morale. Split is the default the absent player gets.

**Profit sharing is still always on.** 10% of pre-tax profit is about 0.5% of revenue at a 5%
margin and nothing in a loss year. It buys +5 morale and 2 points off every future ask, which
compounds: three contract cycles are worth about 6% of wages, roughly 2% of revenue a year.

**Unionisation is a cliff with no stated mechanics.** "Union drives above 25 aircraft." On the
day a 0.74-index Startup unionises, its norm moves from 0.78 to 1.0, its morale target falls from
about 52 to about 27, and the first ask is the 15% maximum. How likely per month, whether
regional aircraft count, and what the player can do about it are not stated.

### 4.6 Lease formula against owning

Rent = value × [(real base, min 1%, + spread + 1.5%) ÷ 12 + 0.5%], fixed at signing. Economic cost
of owning with debt ≈ nominal base + spread + ~5.5% depreciation − inflation.

| Year | Real base | Lease, % of value a year (spread 3%) | 12-year loan payment, % of principal a year | Economic cost of owning |
|---|---|---|---|---|
| 1981 | ~6% | 16.6 | 21.6 | 14.6 |
| 1987 | 4.7% | 15.2 | 15.4 | 13.2 |
| 2003 | 2.2% | 12.7 | 12.7 | 10.7 |
| 2012 | 1.5% | 12.0 | 12.0 | 10.0 |
| 2023 | 4.0% | 14.5 | 15.1 | 12.5 |

- The lease premium over the economic cost of owning is **2.0 points in every era** (1.5% margin
  plus 0.5% extra depreciation). In cash terms a lease is much lighter than a loan when nominal
  rates are high and about equal when they are low. That is the right shape: no era is solved.
- The 1% real floor only bites when the real rate is below 1% (for example 2021–22), where it
  makes leasing a few points dearer than owning. Short-lived, and defensible.
- Sale-leaseback at 90% is not an arbitrage in cash terms. Its only abuse is realising book gains
  for the score (4.2e).
- Capitalising leases at 7× rent means a leased aircraft counts as 85–115% of its value in debt.
  Leasing does not dodge the credit rating. Good.
- **Remaining problems.**
  - The plan never says what can be leased. The engine's reading is "60% of used listings". Then
    there are no new-build operating leases at any date, and "unlimited from 1990" is bounded by
    how many used aircraft appear. After 1990 the lessor order book was the main way a new or weak
    airline obtained new aircraft. This is the largest realism gap left in fleet finance.
  - How trailing inflation is measured is not stated. In the engine's first year the term
    evaluates to about zero, which gives a lease factor of 2.1–2.2% a month in 1981 against the
    plan's 1.4% (section 9).
  - The rate path is historical and is not jittered in Echoes mode, so "short terms until 2003,
    long terms after" is known in advance. Small.

### 4.7 The policy table

- **Turn time.** The stated benefit understates itself. Turn time enters the cycle directly, so
  on a 1.5-hour stage Quick is about +11% aircraft productivity over Standard and Fast about +30%
  (shorter cycle × longer day), not "+12%". On a 3-hour stage about +8% and +22%.
  - Fast for a point-to-point carrier, Quick for a hub carrier: clear and correct.
  - Standard against Quick: +1 point on-time and access to service level 5, for about 8–11% less
    aircraft productivity. What service level 5 is worth is not in the plan, so this cannot be
    priced. As written the Trunk's default is mildly wrong.
- **Fare structure.** Simple fares (business ×0.66, leisure ×0.93, distribution ×0.6, connections
  −45%) roughly double business volume at a small share and lose revenue at a large one. A real
  interior choice that tracks market position. This is the best row in the table.
- **Cabin** and **service level** have no numbers.
- **Combination check.** I could not find a dominant bundle. Fast + Simple + Dense is right for a
  small-share leisure carrier and wrong for a hub. Fenced + Quick + banks is right for a hub. The
  12-month, 3%-of-revenue restructuring makes switching a real commitment.
- Whether policies can be changed free of charge during the founding phase is not stated.

---

## 5. Top problems, ranked by impact

Nine problems. The first four should be settled before the harness is tuned.

### P1. The score is defined for the middle of the game but not for its start, its end, or its restarts
**What is wrong.** Section 4.2: founding value and phase-in undefined; a 6.6:1 base-size gap under
a percentage-return index, papered over by an acceptance test; decade 1 ranks the same thing
twice; restart and late join are inconsistent; no end-game rule; book valuation of aircraft
unstated.
**Why it matters.** The first archetype choice, the last ten days of the campaign and every
bankruptcy are the moments the group will argue about. A tuning target that holds for scripted
play at two dates will not hold for humans.
**Fix.**
- **Founding and phase-in.** EV = max(0.35 × book, 0.5 × book + 3.5 × (net income over the last
  60 months ÷ 5)), with months before founding counted as zero. EV₀ = 0.5 × book. No cliff.
- **Make the two rankings measure different things.** Keep the *growth* ranking on the stake
  index with the 50%-of-median baseline. Change the *level* ranking to **founders' equity value in
  constant dollars**. Small bases win growth early, large bases win level early, and both
  advantages fade by the second decade. Replace the ±25% index-parity test with "expected decade
  points for each archetype within ±1.5 of each other in decades 1 and 2".
  (Alternative: equal founders' equity for all archetypes, as review 01 proposed. It is cleaner
  for the score and worse for the archetypes; I prefer the split.)
- **Restart and late join enter at the same index: 50% of the smallest surviving airline's
  index**, or their own old index if higher. The index then matches the capital they are handed
  (50% of the smallest survivor's equity). Nobody jumps a rank by failing, nobody is buried, and
  quitting to rejoin gains nothing. A liquidated airline scores zero for the decade it dies in.
- **End game.** Carry aircraft in book equity at appraisal, not cost. Exclude gains and losses on
  disposals and forgiven debt from the earnings term. Use a 60-month endpoint window for the
  final decade (2027–31) instead of 24.
- State the windows, and that ties break on final index.

### P2. A dozen rules are left for the implementer to guess, including the commercial layer the brief singles out
**What is wrong.** Pillar 5 says every formula is in the handbook. These are not in the plan:
- what a fare multiple is relative to, and ROI's business fare (4.3);
- the re-entry average and the shape of r's movement (4.3);
- EV at founding, book valuation, treatment of forgiven debt (4.2);
- what can be leased and how inflation is measured for the real rate (4.6);
- service levels 1–5 (cost and effect), cabin densities, premium-cabin generation;
- frequent-flyer pull strength, co-brand card terms and income, lounge effect on what;
- the weights of on-time, reputation and service in passenger choice; the reputation function;
- the credit-rating function behind the 1–8 point spread;
- union-drive probability; when founding contracts are amendable;
- whether scarce gates are auctioned or allocated (the table says "docket auctions", the text
  says "smallest-holder-first");
- what a single EAS bidder is paid ("second-lowest ask" with one bid);
- what a hub must be to count as a hub;
- founding rights when several airlines want the same ones.
**Why it matters.** "Lounges, credit cards … meaningful or don't include" cannot be judged without
numbers, and the engine in progress has already filled most of these in with its own choices
(section 9). Some of those choices are fine. They are not the plan's.
**Fix.** A two-page numeric appendix covering the list above. Generate the handbook tables from
the engine's parameter file so the document and the code cannot drift.

### P3. Labor: Hold is risk-free, Meet and Split are filler, profit sharing is still not a choice
**What is wrong.** Section 4.5.
**Why it matters.** The brief says meaningful trade-offs or cut. The menu now has agency on both
sides, but its correct play is a rule: Hold to the warning in any year with inflation above 3%,
then Trade; Meet only at a zero ask; profit sharing always.
**Fix.**
- **Back pay.** When a contract that was on Hold is finally signed (or struck), pay 50% of the
  wages saved during the Hold as a one-off, and restore half of the index erosion. Standard under
  the Railway Labor Act, and it halves the inflation windfall.
- **A strike hazard that is never zero**: after cooling-off,
  0.04 + 0.15 × max(0, (60 − morale) ÷ 50) a month. Hold morale −2.5 a month.
- **Meet buys lasting morale**: +6 to the morale *target* for the life of the contract instead of
  a one-off +10. Ten points of cabin-and-ground morale are worth about 1% of revenue; half an 8%
  ask on that group is about 0.6% of costs. That is a close call, which is what is wanted.
- **Trade** at half the ask + 3% for a productivity step worth 4%.
- **Profit sharing**: 15% of pre-tax profit, ask reduced by 1 point.
- State when founding contracts open (suggest: pilots at month 18, cabin and ground at month 30).
- **Unionisation**: 2.5% a month above 25 mainline aircraft, 12-month notice, and a stated way to
  delay it (wage index within 0.10 of the industry halves the chance).

### P4. The ROI floor reaches zero at hubs, and hub status is still a lookup
**What is wrong.** Section 4.3. Floor 0 on hub-metro markets from four US airlines, and for a
single Canadian. Hub status has a flat cost, no size requirement and no limit, and now carries a
second benefit.
**Why it matters.** The anchor is what keeps fares and load factors sane. Removing it at every hub
in a four-player game, and across domestic Canada for a solo Canadian, hands the outcome to the
re-entry rule alone.
**Fix.**
- Hub-market h = min(0.85, 1.6 × h). Solo US floor 0.57; four US airlines 0.15; lone Canadian
  0.15. ROI never leaves a domestic market entirely.
- The exception applies only at a hub with at least 40 daily departures by that airline.
- Hub cost = $520K + $9K per daily departure a month, so the decision scales.
- Re-entry tested per segment (business above 1.35×, leisure above 1.20×, each against its own
  reference), returning at 1/8 of the gap a month and leaving at 1/24.

### P5. Banks: the formula contradicts the text, the default is wrong, and the setting doubles as a gate grab
**What is wrong.** Section 4.4.
**Why it matters.** The hub is the central decision for two of three archetypes and "banks" is a
named item in the brief.
**Fix.**
- Assume thin spokes are scheduled into the same core banks: connections = min(f₁, f₂) ×
  (0.5 + 0.5 × min(1, max(f₁, f₂) ÷ B)). Once-daily pairs get 0.67 at 3 banks and 0.58 at 6;
  twice-daily pairs 1.67 and 1.33; three-a-day pairs 3.0 and 2.25. Every banked setting now
  matches or beats rolling for spokes flown twice a day or more and loses on gates, turns and
  labor, and fewer banks always means more connections for more gates.
- One penalty for rolling: keep 0.65, drop the extra layover to +0.4 h.
- Trunk founds at 5 banks.
- At an airport that is more than 75% allocated, gate entitlement is computed at no fewer than 5
  departures per gate, whatever B is.
- State whether scarce gates are sold or allocated. If allocated smallest-first, add: an airline
  holding more than 40% of a pool is served only after all others. That is honest about what the
  rule does to a hub incumbent.

### P6. The real-hours conversion missed three timers and the first session
**What is wrong.** Section 4.1: month-end gate grants while a pool is free; stale used listings;
EAS compliance in 6 hours; twelve empty hours for a Startup or late joiner; 48 hours before the
Chief of staff touches anything; no per-player notification; no optional calendar.
**Why it matters.** These are the remaining places where time of day, not judgement, decides.
**Fix.**
- Gate requests at constrained airports are granted in a batch every W ÷ 2 months, smallest
  holder first.
- A first offer on a stale listing starts a W ÷ 4 clock (6 h) before it can win.
- **EAS is hassle-free:** the bid form names the hub and the seat class; winning creates the
  regional line automatically. Misses are counted only after W months.
- **Founding market:** during the founding phase each airline may place used-aircraft offers,
  lease requests and bids on a small first docket. They resolve in month 1. Late joiners get the
  same on entry. Day one then opens with results instead of a wait.
- After W months without a human action the Chief of staff handles *unassigned* items only
  (idle aircraft, won slots, expiring leases, open contracts). Full preset at 2W as now.
- Discord: per-player mentions for "defaults in 6 h", "insolvent", "docket closes in 3 h and you
  have no bids".
- Optional host calendar (for example, the clock runs 07:00–23:00). The month stays 2 hours.
  Review 02 asked for this; it is still absent.

### P7. Leasing has no stated supply and no new-build channel
**What is wrong.** Section 4.6.
**Why it matters.** "Buy/sell/lease/used market with interesting trade-offs" is a brief bullet.
After 1990 the interesting trade-off is speed against cost through a lessor's order book, and it
is not there.
**Fix.**
- State that operating leases are available on used listings (the same W ÷ 2 rule), and
- from 1988, on **new aircraft from lessor order books**: delivery in 6–9 months instead of 12–36,
  rate +8%, no launch or volume discount, at most 2 per airline per year in 1988 rising by 2 a
  year. Speed for money.
- Define trailing inflation as the 12-month change, using 1980 for the first year.
- In Echoes mode, jitter the base-rate path by a random walk of ±1.5 points.

### P8. A shorter tail of lookups
**What is wrong.**
- **Lounges.** $90K a month for +7% business attractiveness at a hub that earns tens of millions
  a month in business revenue pays back many times over. At a focus city it pays above roughly ten
  daily departures. A threshold, not a choice.
- **Alliances.** +32% beyond-gateway demand for $350K a month is an automatic yes for any
  international airline. With ceil(N ÷ 4) seats, four airlines share three seats and one is
  locked out for the 30 years after 1997–2000 unless someone leaves.
- **Own or contract regional.** Still "pays above ≈ 25 aircraft-equivalents".
- **Maintenance incident.** A $2–8M fine at 1.4–3.4% a year is an expected cost of about $0.2M a
  year on Lean, against a saving of 14% of maintenance. The on-time effect carries the decision;
  the incident is decoration.
- **EAS at low player counts.** With one bidder a town pays close to the ceiling, which is a 5%
  margin on about $1.8M a year. The system is harmless and nearly worthless except as feed.
**Fix.**
- Lounge cost = max($90K, 0.6% of that station's business revenue). Or fold lounges into service
  level 4+ at hubs and keep only the alliance requirement.
- Alliance membership in 10-year terms, re-bid with a 25% credit to the incumbent; or
  seats = ceil(N ÷ 4) + 1 from four airlines up.
- Wholly-owned regional: state the real trade-off (a pilot strike grounds it too) or drop the
  option.
- Incident: reputation −8 and the affected family grounded for a month, or cut it.
- EAS: fine as a small system once P6 makes it automatic.

### P9. Milestone 1 is the whole economy, and its tests interlock
**What is wrong.** "Data, engine, deputies and balance harness passing the §5 tests" asks for
industry margin by year, a bankruptcy rate, index parity across three archetypes and two flags at
two dates, and a late-founder catch-up rate, all at once, over about 120 parameters. There is no
intermediate target. The data sources for Canadian and international traffic are still unnamed.
Full state is written as one JSON document every month, and it grows with history.
**Why it matters.** The first run of the engine in progress (section 9) is a long way from the
tests. Without stages, "milestone 1 passes" may never be declared and UI work will start on an
uncalibrated economy.
**Fix.**
- Stage the calibration: (a) passive founding airlines earn within ±4 points of the historical
  industry margin in every year 1981–2019; (b) add deputies and hit the 1981–85 bankruptcy band;
  (c) then the score tests from P1.
- Run the acceptance tests at W = 12. Test mode's W = 3 changes labor and use-or-lose timing.
- Keep monthly history outside the hot state document, or cap it.
- Add a data appendix: source and fallback for each table.
- Patch policy: January only (already stated), with no retroactive re-scoring of closed decades.

---

## 6. Status of review 02's problems

| # | Review 02 problem | Status in rev 3 | What changed, what is left |
|---|---|---|---|
| P1 | Timers in game months; time of day decides contested assets | **Fixed (about 90%)** | Decision window, annual docket at a fixed time, 6-month listings, standing orders and bids, 18-month use-or-lose, 12-month insolvency, 60-month activity window. Left: month-end gates while a pool is free, stale listings, EAS compliance, per-player mentions, optional quiet hours. |
| P2 | Score gameable four ways | **Mostly fixed; one item dodged** | Dividends and buybacks cut, 60 months and 35% floor, split points, flat curve, median baseline, late-join cap, tests at 1990 and 2000. Dodged: base-size asymmetry. Not done: founding value and phase-in, stated windows. New: restart rule conflicts with late join. Untouched: end game. |
| P3 | ROI holes at both ends; no interior optimum | **Mostly fixed; one new hole** | Linear utility, 0.4–2.5× bounds, price re-entry, r per market with connecting traffic defined, initial r at target, hub exception, international floor 0.40. New: hub floor reaches zero from four US airlines or one Canadian. Left: ROI business fare, the re-entry average, shape of r's movement. |
| P4 | Unattended airline not covered; default rules contradict the model | **Fixed** | Load-factor rule on spill and break-even, flex exempt from severance, fleet, growth and solvency deputies, holiday, host prompt, regional counts for strain, rates published. Left: deputies do not bid or order; hand-over to a named player only via the host. |
| P5 | Archetype policies not trade-offs; unit ambiguity; free grabs | **Mostly fixed** | Policy table, nominal-1981 statement, slot caps 24 and 40, founding phase, sandbox. Left: service and cabin rows have no numbers, fleet ages and book values, founding rights conflicts, policy changes during founding. |
| P6 | Labor fails "meaningful or cut" | **Mostly fixed; new dominance** | Union ask, five options, Hold priced, strikes reachable, productivity capped at three, morale function published. Left: Hold risk-free for 14 months, Trade over Split, Meet only at zero ask, profit sharing always on, unionisation mechanics. |
| P7 | Fleet finance under-specified | **Mostly fixed** | Real-rate formula, fixed at signing, priced term, sale-leaseback counted against the quota, loans for used aircraft, refinancing, interest on cash, pro-rata production slots. Left: what can be leased, new-build leases, residual curve. |
| P8 | Always-buy and never-pick tail | **Half fixed** | Fixed: revenue management automated, banks 3–6, lease term, incident defined, alliances differ by hub. Not fixed: profit sharing, hub status, own-or-contract regional, lounges, rolling penalised twice. Changed sideways: alliance seats now exclude one of four. |
| P9 | Co-management and social layer thin | **Partly fixed, adequate** | Author shown, any manager can revert, cash only inside trades, offers expire, daily digest, abandoned-airline rule. Not done: roles, per-player mentions. |
| P10 | Interface is an inventory; no phone view | **Partly fixed** | Check-in screen as home, three described layouts, "why" as an engine output, phone-usable check-in, cash runway, seasonality heatmap, rival benchmarking. Not done: drawn wireframes, docket screen, palette, map budget. |
| P11 | Delivery risk | **Mostly fixed** | Deputies in milestone 1, soak test, January-only patches, scrypt. Not done: data appendix, staged calibration, rate-limited logins. |
| P12 | Player-count edges | **Fixed** | capScale per flag, pools only grow, 10 ÷ N above ten, Canadian packages at 60% with two transborder rights, flags in the acceptance test. Left: the lone-Canadian floor (P4). |

**Did the fixes introduce new problems?** Four:
1. The hub exception (review 02's formula) drives the floor to zero (P4).
2. Hold (review 02's option) is free of risk for 14 months and its morale penalty saturates (P3).
3. Restart continuity (review 02's rule, adopted without its "minimum 10") buries the restarted
   player and conflicts with the late-join rule (P1).
4. Alliance seats at ceil(N ÷ 4) (review 02's number) leave one of four airlines with no alliance
   for the rest of the game (P8).

Review 02 observed that rev 2 had adopted review 01's fixes "almost verbatim" without re-deriving
them. Rev 3 did the same with review 02's. The lesson is the same: every adopted number needs one
line of arithmetic at N = 1, N = 4 and N = 10.

**Where I disagree with review 02.**
- **r per segment.** Review 02 wanted ROI strength tracked per nonstop segment, with connecting
  markets inheriting the weaker segment. Rev 3 tracks it per O&D market. Rev 3 is right: under the
  segment rule a hub carrier's connecting flow would erode the industry in every local market it
  merely passes through.
- **"With those three I would expect 7.8–8.0."** Slightly optimistic, because three of its own
  fixes had holes it did not check (above).
- **Profit sharing "reduces the ask by a third".** Still always-on at any plausible margin; the
  price has to rise, not the form change.
- **Bank range 3–6 as the whole fix.** Review 02 called B = 3–6 against rolling "a real trade".
  For spokes flown up to three times a day, rolling beats 5 and 6 (4.4). The range was right; the
  formula needed the fix.
- **Lounges.** Review 02 let them pass as "one decision with numbers". Review 01 was right that
  it is a threshold.
- **Where I agree with review 02 against review 01:** the lease rate belongs on the real rate;
  equal founders' equity or a size-normalised score is needed; the quarterly docket and 3-month
  defaults were ready-up numbers.
- **Where review 01 was right and has been ignored twice:** end-game dressing.

---

## 7. Cut, missing, under-specified

### Must fix before building (changes what milestone 1 implements)

**Under-specified.**
- EV at founding and the earnings phase-in; aircraft in book equity at cost or appraisal;
  forgiven debt in net income; the 24-month windows; a liquidated airline's decade score.
- Restart and late-join entry index (currently contradictory).
- Fare multiples relative to which reference; ROI's business fare; the re-entry average; whether
  r moves by a fraction of the gap.
- Hub-market floor at 2h ≥ 1; what qualifies as a hub.
- Bank formula against its own description.
- What can be leased; how the real rate is measured.
- When founding contracts open; union-drive odds and notice; whether Hold's −1.5 is applied before
  or after drift.
- Scarce gates: auction or allocation.
- EAS: single-bidder payment; grace before a miss counts.
- Service level, cabin and premium-cabin numbers; frequent-flyer pull; card terms; the weights of
  on-time, reputation and service; the credit-rating function.
- Founding: free policy changes; rights conflicts; fleet ages and book values.

**Missing.**
- An end-game rule and what happens in January 2032 (final standings, retrospective, export).
  Review 02 listed this; still absent.
- A founding market, or anything else for a Startup's first twelve hours.
- Automatic EAS service on winning.
- Staged calibration targets ahead of the full acceptance tests.
- A numeric appendix generated from the engine's parameters.

### Tune during balance testing

- Hold: hazard, back-pay share, morale rate. Meet: target bonus. Trade premium. Profit-sharing
  price.
- Re-entry thresholds and speeds; joint calibration of market elasticity and the "don't fly"
  share.
- Hub cost slope and the 40-departure threshold; lounge price; alliance seat count and term.
- Rolling penalty; bank labor premium; gate-entitlement floor.
- Standard against Quick turns once service level 5 has a value.
- Lease margin, the 1% real floor, new-build lease premium and quota.
- Family fee against the small-family maintenance penalty (two mechanisms for one idea).
- Growth-strain slope; lessor quota ramp; Startup wage creep.
- Equity-issue discount (a 9–11% index hit may be too harsh to ever use short of insolvency).
- Phantom industry bidder range.

### Cut (or automate)

- **Profit sharing as a separate toggle**: make it a term inside Trade, or reprice it.
- **Maintenance incident** as a fine: replace with a consequence that matters, or cut.
- **Lounge tiers** unless repriced: fold into service level at hubs.
- **Wholly-owned regional** unless its strike exposure is stated as the trade-off.
- **Bank settings 5 and 6 as written** survive only with the corrected formula.
- **"Second-price" language for EAS** at one bidder: say "paid the ceiling less 5%" and move on.
- Keep fuel hedging (it is honest insurance at spot + 4%), but let a deputy hold a chosen ratio.

---

## 8. The three changes that would raise the overall score most

1. **Finish the score (P1).** Define the founding value with a zero-padded earnings term; rank
   level on constant-dollar founders' value and growth on the index; enter restarts and late
   joiners at half the smallest survivor's index; carry aircraft at appraisal and exclude disposal
   gains; use a 60-month window for the final decade. Balance 6.9 → about 7.6, and it protects the
   first archetype choice, every bankruptcy and the last ten days of the campaign.

2. **Close the specification and remove the remaining dominated options (P2, P3, P4, P5, P8).**
   The numeric appendix; back pay and a non-zero hazard on Hold; lasting morale for Meet; a real
   price on profit sharing; hub floor capped at 0.85 with a size test; the corrected bank formula;
   lounges and alliances repriced. Fun 7.5 → about 8.0; balance and technical risk both improve
   because the harness stops calibrating guesses.

3. **Finish the real-hours conversion and give day one something to resolve (P6, P7).** Batched
   gate grants; a clock on stale listings; automatic EAS service with W-sized compliance; a
   founding market; partial Chief-of-staff cover after W; per-player notifications; an optional
   clock calendar; new-build leases as the fast channel. Multiplayer & pacing 7.6 → about 8.2;
   manageability → about 8.2.

With those three, and calibration staged as in P9, I would expect about 8.0–8.2 and a plan that
is ready to build.

---

## 9. Evidence from the engine in progress (not scored)

I read `server/sim` (about 3,000 lines) and ran `tools/balance.mjs --years=10` once: four scripted
airlines, historical events.

- **Speed is not a risk.** 8–19 ms a month for four airlines, 231 itineraries, 160 markets. The
  plan's "< 1 s for ten large airlines" is credible. State after ten years is 0.73 MB of JSON and
  grows with history.
- **Calibration is far from the acceptance tests.** Passive airlines that never add an aircraft
  earn net margins of 7–22% in 1981–83 (target −6% to +3%); the three larger ones reach 27–30% by
  the late 1980s. Stake
  index in December 1990: Trunk 1,536, Local-service 1,748, Canadian Trunk 1,573, Startup 254
  (target: within ±25%). No airline fails. The harness does not yet use deputies as strategies.
  This is expected for a first run; it is why P9 asks for staged targets.
- **The implementer has had to guess**, as P2 predicts. Examples of choices the plan does not
  make: equity value is 1.0 × book for the first twelve months and the formula thereafter;
  aircraft are carried at cost less depreciation and disposal gains flow through net income;
  business and leisure have separate reference fares (1.6 and 0.8 of the curve) and ROI matches
  business only down to 0.9; operating leases exist only on 60% of used listings; a single EAS
  bidder is paid its bid × 1.15 up to the ceiling; scarce gates are allocated, not sold;
  unionisation is 3% a month above 25 aircraft; founding contracts open at month 18.
- **Drift between document and code already exists.** Alliance seats are ceil(N ÷ 3) in the
  engine and ceil(N ÷ 4) in the plan; docket labels still say "quarterly"; the semi-restricted
  structure carries a leisure discount the plan's table omits.
- **One formula evaluates differently from the plan's example.** The lease factor uses trailing
  12-month inflation, which in the first game year evaluates to about zero, giving 2.1–2.2% of
  value a month in 1981 against the plan's "≈ 1.4%". The Startup's founding leases are priced on
  it.

None of this changes the scores. It does support the two process recommendations: write the
numeric appendix now, and generate the handbook from the parameter file.
