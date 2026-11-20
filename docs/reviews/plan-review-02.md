# Bravo Airways v2 — Plan Review 02

Reviewed document: `docs/DESIGN.md` (rev 2). Code is only starting; this scores the plan as written.
Reviewer stance: outside strategy/tycoon designer with airline-industry background and shipped
asynchronous, tick-based multiplayer browser games.

Method: I formed a view of rev 2 on its own, did the arithmetic on its stated numbers, and only then
read `plan-review-01.md` and checked its fifteen problems one by one (section 6).

Calibration: 5 = mediocre/generic, 6 = decent with real problems, 7 = good, 8 = very good and ready
to build with minor issues, 9 = exceptional.

The 2-hour automatic month is treated as a fixed client requirement. I judge how well the plan
serves it, not whether it is a good idea.

---

## 1. Scores

| # | Category | Rev 2 | (Review 01 gave rev 1) | One-line reason |
|---|---|---|---|---|
| 1 | Fit to the client brief | **8.3** | 8.0 | Every bullet and both later instructions are covered. "Hybrid" is still a starting package, staff relations only just pass "meaningful or cut", co-management is three lines. |
| 2 | Fun / quality of decisions | **7.0** | 6.8 | Strong contested-asset core, real hub and fleet decisions. Still a long tail of always-buy or never-pick options, and the scoring meta rewards financial engineering over running an airline. |
| 3 | Balance | **6.0** | 5.0 | Demand is now anchored and there are acceptance tests. But the score formula has a 2:1 dividend arbitrage, decade scoring pays for being at the floor on a boundary, restart resets the base, and ROI can be driven to zero with no fare ceiling. |
| 4 | Realism / industry credibility | **8.0** | 7.8 | Timeline, regulation and fleet are accurate and well chosen. Weak spots: foreign carriers can vanish, lease pricing in inflationary years, unions with no agency. |
| 5 | Manageability | **7.3** | 6.8 | Fleet pools, automatic gates, standing rules and the Chief-of-staff preset are right. Deputies do not cover fleet, deliveries, bids or solvency, and the default load-factor band is wrong for 1981. |
| 6 | Multiplayer & pacing | **6.2** | 5.8 | The plan embraces the clock, but nearly every timer is still in game months sized for a ready-up game. Several are 4–12 real hours. Used aircraft and free gates are effectively first-come by 2-hour window. |
| 7 | UI / data visualisation plan | **6.8** | 6.8 | Good inventory, a few strong charts, a digest. Still not a design, and no phone view for a game played in five-minute check-ins. |
| 8 | Technical feasibility / risk | **7.0** | 6.5 | Sound architecture, versioned saves, snapshots, milestones. Risk is scope, the data pipeline, deputies arriving in milestone 5, and live operations over a 51-day campaign. |
| | **OVERALL** | **7.0** | 6.6 | A good plan that fixed most of what review 01 found. Not yet ready to build: the two systems that will decide whether a live campaign survives its first fortnight — the real-time clock and the score — were bolted on from the last review without being re-derived. |

---

## 2. Verdict in short

Rev 2 is a clear improvement. The Rest-of-Industry competitor is the right anchor, the numbers now
exist, and the plan stopped pretending ten people will sit together for 612 turns.

Two things hold it at 7.0 rather than the high 7s that review 01 predicted:

1. **Rev 2 adopted review 01's fixes almost verbatim, and review 01 was written for a ready-up
   game.** The 3-month labor deadline, the quarterly docket, 6-month use-or-lose and the "active in
   the last N months" rule were all sized for turns that take minutes. On a 2-hour clock they are
   6, 6, 12 and 12 real hours. The plan's own claim that "a player who checks in twice a day never
   loses a decision to the clock" is arithmetically false (section 4.1).
2. **The score formula is new and has not been attacked.** It took me a few minutes to find a
   dividend arbitrage, a bankruptcy-proof looting line, and a decade-boundary exploit
   (section 4.2). A friend group will find them in the first week, and a 51-day campaign whose
   scoring is discovered to be broken on day 9 is a dead campaign.

Both are cheap to fix on paper. Neither is cheap to fix after launch.

---

## 3. What rev 2 gets right (keep)

- **ROI as an explicit competitor with slow erosion.** Fares mean something, a two-player map is
  not hollowed out, and "where is the industry still entrenched?" is a good map layer.
- **Gates explicit only at ~45 constrained airports.** Removes the largest remaining click sink.
- **Banks per day as one number.** A real trade-off between gates and connectivity for B = 3–6.
- **Starting packages with legacy fixed-rate debt.** The 9.5% notes in a 16.5% world are a nice,
  historically true asset.
- **Echoes event mode** (shocks jittered ±24 months) as default. Hindsight gives direction, not
  timing.
- **Published morale and strike functions, 2-month cooling-off, Chapter 11 wage floor.**
- **Acceptance tests in a headless harness as milestone 1.** The single most valuable line in the
  technical plan.
- **Test mode with an End turn button**, switchable by the host — exactly what the client asked.
- **Clock survives restarts with one overdue month, not a burst.**
- **Regional flying**: still the best-designed system in the document.
- **Cut list**: CRS, marketing slider, research budget, mergers — all correct cuts.

---

## 4. Arithmetic on the stated numbers

Figures are my own order-of-magnitude estimates. They are checks, not calibration.

### 4.1 The clock: what the stated timers are in real hours

One month = 2 h. A night's sleep = 4 months. A working day away from the game = 4–5 months.
A weekend away = 24 months. A week's holiday = 7 game years.

| Rule in the plan | Game time | Real time | Problem |
|---|---|---|---|
| Labor offer defaults to Pattern | 3 months | 6 h | Lapses during one night's sleep. |
| "Checks in twice a day never loses a decision" (3+ month deadlines) | 3 months vs a 6-month gap | 6 h vs 12 h | False as stated. Twice a day needs deadlines of at least 6 months; allowing for sleep plus a commute, 12. |
| Docket lot visibility | one quarter | 6 h minimum | One of the four daily dockets is biddable only overnight. |
| Used-aircraft listing resolves | month end | 2 h | Whoever is awake in that window gets the ±10% bargains. |
| Free gates at a constrained airport | month end | 2 h | Same. |
| Slot use-or-lose | 6 months below 80% | 12 h | Win slots at the midnight docket, sleep, work, and they are half-way to forfeited before you see them. |
| Insolvency → Chapter 11 | 3 months | 6 h | An airline can go from first warning to Chapter 11 while its owner sleeps. |
| Second insolvency → liquidation | within 24 months | 2 days | A weekend away can end in liquidation. |
| Strike cooling-off | 2 months | 4 h | Only reachable by stalling, so low impact — but it is not a warning anyone will see. |
| "Human active in the last 6 months" for h(N) | 6 months | 12 h | N changes every time someone has a busy day (section 4.3). |
| Gate reclaim | 12 months under 65% | 24 h | Acceptable. |
| Restructuring, lease minimums, contracts | 1–5 years | 1–5 days | Good: these timescales suit daily play. |

**Phase lock.** Twelve months per day means every calendar month always falls at the same clock
time. If a campaign starts at 08:00, January is always 08:00–10:00 and the four docket resolutions
are always at 14:00, 20:00, 02:00 and 08:00. New international rights "released each January"
always resolve at 14:00 after a window of 08:00–14:00. A player who works those hours never bids
on a single right in fifty years. This is systematic, not random, unfairness.

The slow systems (aircraft queues of 1.5–3 real days, ROI erosion over 2 days, contracts of 3–5
days, a decade every 10 days) are well matched to the clock. The fast ones were not converted.

### 4.2 Score: equity value, stake index, decade points

Equity value (EV) = 0.5 × book equity + 3.5 × average annual net income (trailing 36 months),
floored at 10% of book, minimum $1M. Stake index = founders' share of EV + dividends received,
compounding at the base rate.

**(a) Dividends are a 2:1 arbitrage.** A dollar of cash inside the airline is a dollar of book
equity, worth $0.50 of EV. Paid out, it is worth $1.00 of stake index and then compounds at the
base rate (16.5% in 1981).

| Use of $1 | Change in stake index |
|---|---|
| Hold as cash (no interest on cash is specified) | 0 (it is already counted at $0.50) |
| Repay 12% debt | +$0.29 (interest saved × 0.7 after tax × 3.5) |
| Pay a dividend | +$0.50 immediately, then compounding |
| **Borrow** $1 at 12% and pay it as a dividend | −$0.50 − $0.29 + $1.00 = **+$0.21**, then compounding |

Borrowing to pay dividends is score-positive until the credit spread reaches roughly 8 points.
The score-optimal airline is levered to junk and pays out everything. In low-rate eras a
sale-leaseback of the fleet followed by a special dividend is also positive (about +0.25 × fleet
value at 2003 rates).

**(b) Dividends are bankruptcy-proof.** Nothing claws them back. Strip the airline through
dividends, let it hit the revolver limit, take Chapter 11 (which halves unsecured debt and cuts
wages 20%), and the founders are "diluted 50–85%" of an EV that is already at the floor. The
dividend account is untouched.

**(c) Buybacks undo dilution at half price.** After Chapter 11 with founders at 20%: EV = 100.
Spend 50 of cash buying back half the shares from non-founders. EV falls only 25 (cash is
half-weighted). Founders now hold 40% of 75 = 30, up from 20. A 50% instant return, repeatable.

**(d) Decade points pay for being at the floor on the boundary.** Ranking is by growth *ratio*
within the decade.
- A trunk with book equity $140M and a bad three years has EV at the 10% floor: $14M. Normal
  earnings ten years later give EV near $160–300M: an 11–21× decade. A healthy rival manages 2–3×.
- The product of an airline's decade ratios is its total growth, so tanking moves growth from
  decade N to decade N+1 at no cost in total. Points are convex (10/7/5/4/3/2/1), so concentrating
  growth beats spreading it. With 4 players, alternating last/first scores 4+10+4+10+4 = 32,
  against 25 for a steady third place. With 10 players it is 0+10+0+10+0 = 20, against 15 for a
  steady fifth. For anyone in the bottom half of the table, sandbagging is correct play.
- Timing a hoarded-cash mega-dividend for the month after the 24-month averaging window moves
  stake index across the boundary at will, because of (a).

**(e) Restart resets the base.** A liquidated player re-founds a Startup at index 100 with a tiny
equity base. A three-aircraft airline that reaches thirty is a 10× decade. The "liquidated decade
scores zero" penalty is small against a likely 10 points next decade, so a trailing player should
liquidate deliberately in year 8 or 9. Late joiners get the same effect.

**(f) Base-size asymmetry.** My estimate of founders' book equity: trunk roughly $140M (fleet
~$340M + $80M cash − $280M debt), local-service ~$45M, startup $18M. All index to 100. Without
tuning, a startup growing from 3 to 30 aircraft by 1990 shows roughly 11× EV against roughly 4×
for a well-run trunk. The ±25% acceptance test can be met by throttling the startup, but only at
one date (1990) and one founding year. It says nothing about decades 2–5 or restarts.

**(g) Volatility.** The 3.5× earnings term on an industry whose margins cycle around zero means
the stake index of a normal airline will swing 5–10× between trough (the floor) and peak. Decade
endpoints land near 1990, 2000, 2010 and 2020 — a peak, a peak, a trough and, depending on the
Echoes jitter, the middle of the 2020 shock. Decade 4 standings will mostly record who was least
exposed in the averaging window.

**(h) Undefined.** EV at founding (no trailing income exists); whether cash earns interest; the
exact 24-month windows; points below seventh place; tie handling.

### 4.3 Rest of Industry, erosion, h(N) and capScale

| N (US airlines) | 1 | 2 | 3 | 4 | 5 | 6 | 8 | 10 |
|---|---|---|---|---|---|---|---|---|
| h (US) | 0.27 | 0.36 | 0.45 | 0.54 | 0.63 | 0.72 | 0.90 | 1.00 |
| ROI floor (1 − h) | 0.73 | 0.64 | 0.55 | 0.46 | 0.37 | 0.28 | 0.10 | 0 |
| capScale | 0.245 | 0.33 | 0.415 | 0.50 | 0.585 | 0.67 | 0.84 | 1.00 |

Canada: h = 0.57 / 0.79 / 1.00 for 1 / 2 / 3 airlines.

**Does the core mechanic work?** Yes. If players supply a fraction s ≤ h of the seats a market
needs, ROI settles at 1 − s and player share ≈ s (frequency exponents are near 1). Load factors
come out normal. Supply beyond h and share = s ÷ (s + 1 − h): a solo player supplying half a
market gets 41% of it; supplying all of it gets 58%. So h is not a hard cap; it is the point where
load factor starts sliding. That is a clean, readable rule.

**Problems.**

1. **N flickers daily.** "A human active in the last 6 months" is 12 real hours. Each US player
   who has a busy day drops h by 0.09 for everyone; ROI starts returning to every eroded market at
   1/24 per month, then leaves again when they log in. If capScale uses the same N, gate pools
   move too, and what happens to gates already held is unspecified.
2. **At h = 1 the anchor disappears.** With 9–10 US players any single airline alone on a route
   can erode ROI to zero. US fare bounds are only stated "until 1983". Market-level business
   elasticity is −0.5, so a monopolist's revenue rises with fare without limit. Nothing brings
   ROI back in response to price — only to seats.
3. **The published elasticities imply "price at the cap" long before monopoly.** If itinerary
   attractiveness is proportional to fare^−1.25 for business (constant elasticity — the form is
   not stated), an airline's own-fare elasticity is −1.25 × (1 − share). That is inelastic above
   20% share. Example at N = 6 with ROI at its 0.28 floor: raising the business fare from 1.0× to
   1.5× takes share from ~75% to ~64% and revenue from 0.75 to 0.96. Every hub carrier pushes
   business fares to whatever the bound is, so the bound is the price and "meaningful pricing"
   is not.
4. **Erosion is undefined for connecting traffic.** "Player seats ÷ seats the market needs" is
   clear for a nonstop metro pair. For the thousands of O&D markets served only through a hub, a
   seat belongs to many markets at once. Is r tracked per metro pair or per segment? An
   implementer must guess, and the two answers produce different games.
5. **Initial r.** "r starts at 1" means a trunk's thirty drafted routes open with the full
   industry still sitting on them: 24 months of built-in overcapacity in exactly the years the
   acceptance test (1981–83 margin −6% to +3%) is trying to calibrate.
6. **Low-N games cannot have fortress hubs.** h is applied per market, so a solo player's
   profitable seat share at their own hub is 27%, and 36–45% with two or three players. Hub
   dominance, loyalty pull and the frequency S-curve — half of airline strategy — are muted
   exactly in the 1–3 player games the brief starts with.
7. **Foreign carriers can vanish.** On international routes ROI "stands for foreign flag
   carriers", and after Open Skies ten US players can erode it to zero. British Airways does not
   leave JFK–LHR.
8. **Erosion is a public good.** One airline pays 24 months of overcapacity to clear a market; a
   second can enter the cleared market on day one. Second-mover advantage, partly offset by
   loyalty. Likewise a market a large airline exits is nearly empty of ROI for two years: easy
   pickings for whoever is online to see it.
9. **What r multiplies** (frequency? utility? both?) and ROI's business fare under a fenced
   structure (is it 1.0× or 1.6× reference?) are not stated. If ROI sells business seats at 1.0×
   while the trunk's fence charges 1.6×, the trunk's starting structure loses 44% of its business
   attractiveness against the background industry from month one.

**capScale.** Scaling "lessor supply" by capScale on top of "4 aircraft per airline per year" gives
a solo player one leased aircraft a year. Per-airline quotas should not be scaled again. capScale
also appears to use total N while h is per country: with 6 US + 2 Canadian airlines, Toronto's
gate pool is at 84% for two airlines. Nothing is said about N above 10.

### 4.4 Starting packages

**Units.** Section 3.2 says "all dollar constants in this document are 2020 dollars scaled by
CPI". Taken literally, the trunk's $80M cash is about $28M in 1981 money and the startup's $18M
is $6.3M. The table reads as nominal 1981 dollars (the figures are review 01's, which were
nominal). The two readings differ by 2.85×. This must be stated.

**Trunk, nominal reading.** ~6.9B seat-miles a year, revenue roughly $530M. Wage index 1.15 on a
~35% labor share is +5% unit cost. Interest on the legacy notes is $26.6M (5% of revenue). On a
1981 industry margin of about −1%, cash burn is in the region of $40–45M a year against $140M of
cash plus revolver: about three years. Plausible, and consistent with a 5–25% Chapter 11 rate by
1985.

**Startup, nominal reading.** Three leased 737-200s worth ~$7–8M each at 2.1–2.3% a month (the
formula with a startup's spread) is $5.5–6.6M a year in rent on revenue of roughly $22–30M:
**20–25% of revenue**, about double what real 1981 startups carried (People Express bought used
737-100s for under $4M each). At 0.6× reference fares and a 74% load-factor cap my rough P&L is
around −20%; at 0.85× it is near break-even. The deep-discount opening the archetype is named for
may not be available in 1981. The harness will show this, but the cause is the lease formula
(section 4.6), not tuning.

**Startup, 2020-dollar reading.** $6.3M cash, less ~$1.5M of lease deposits, is about three months
of costs. Dead on arrival.

**Gates.** Trunk: ~85–95 hub departures a day on 20 gates fits B = 4 or 5 (80 or 100 departures).
Good. Local-service: ~50–55 on 8 gates needs B ≥ 7 or rolling; B ≥ 7 is dominated by rolling
(section 4.5), so the "hybrid" still has no bank decision at founding.

**Founding grabs.** "Grandfathered slots for their drafted schedule" plus "the auto-drafted
network is editable before month 1" lets a trunk redraft its network through LaGuardia, National
and O'Hare and receive, free, as many slots as its 34 aircraft can fly — assets the plan values
at 30 months of contribution each. "2 international rights of choice" has no rule for six trunks
all choosing Heathrow and Narita, where supply may be one or two.

### 4.5 Banks per day

Connections per day between two spokes = min(f₁, f₂, f₁·f₂ ÷ B) at quality 1.0. Rolling =
min(f₁, f₂) at quality 0.65 with +0.8 h. Gates needed = departures ÷ B (rolling: ÷ 9).

| Two spokes, 3 flights a day each | Connections × quality | Gates for 150 departures |
|---|---|---|
| B = 3 | 3.0 | 50 |
| B = 4 | 2.25 | 38 |
| B = 5 | 1.8 | 30 |
| B = 6 | 1.5 | 25 |
| Rolling | 3 × 0.65 = 1.95, less the layover penalty ≈ 1.75 | 17 |
| B = 8 | 1.1 | 19 |
| B = 10 | 0.9 | 15 |

- B = 3–6 against rolling is a real trade of gates for connectivity. Good.
- **B = 7–10 is dominated by rolling** for typical spoke frequencies: fewer effective
  connections, +15 minutes of turn, +10% station labor, and no better gate use except at B = 10.
  Banks beat rolling only when B is below about 1.7 × the larger spoke frequency.
- Rolling is still penalised twice (quality 0.65 *and* +0.8 h elapsed time). Review 01 asked for
  one; I agree.
- The "rounded up to the smaller if the larger ≥ B" clause is redundant: min() already gives it.
- Gate cap is 125% of what the filed schedule needs, and need depends on B. Setting B = 3
  legitimately triples a hub carrier's gate entitlement at its own hub. Historically apt, but it
  makes the bank setting a gate-hoarding tool. Decide whether that is intended.
- Hub status costs $520K a month in 2020 dollars — trivial against a hub's revenue. With no limit
  on hub count, "make every sizeable station a hub" is a threshold lookup, not a decision.

### 4.6 Lease against owning

Monthly rent = value × [(base + spread + 1.5%) ÷ 12 + 0.35%].

| Year | Base rate | Lease, % of value a year | 12-year secured loan on 85%, % of price a year | Inflation |
|---|---|---|---|---|
| 1981 | 16.5% | 23.2% | 17.4% | ~10% |
| 1987 | ~8% | 13.0% | 10.9% | ~4% |
| 2003 | 4.5% | 11.2% | 9.9% | ~2% |
| 2023 | ~8% | 14.7% | 11.8% | ~4% |

- In cash terms the lease is always dearer than a loan, and the owner keeps the aircraft. That
  was review 01's intent ("pay for flexibility"), and outside high-inflation years the premium is
  reasonable.
- In 1981 it is not. Aircraft values scale with CPI, so the owner's economic cost is roughly
  17.5% interest + 5% depreciation − 10% appreciation ≈ 12.5%, against 23% for the lessee. Real
  lessors price the residual; this formula charges the nominal rate and keeps the appreciation.
  The right base is the real rate. This is where I disagree with review 01, whose fix this is.
- **Fixed or floating?** Not stated. If rent re-marks monthly, the 3–10 year term choice is
  meaningless: always take 3. If it is fixed at signing, the rate path is historical and not
  jittered, so the answer is known: short terms until rates bottom, then long.
- **Term is unpriced** either way: a 3-year and a 10-year lease cost the same per month.
- **Sale-leaseback loop.** Buy used at ask, sell-and-lease-back at 90%: net outlay about 16% of
  value (10% haircut plus deposit) for an aircraft on lease, with no reference to the "4 per
  airline per year" lessor limit. The startup's growth brake has a hole in it.
- Used purchases appear to be cash-only; loans are mentioned only for new orders. Refinancing of
  fixed-rate debt is not mentioned. With a known rate path these matter.

### 4.7 Labor menu

| Deal | Wage vs current | Morale | Notes |
|---|---|---|---|
| Rich | +8%, 5 years | +15 | 0.53% of wages per morale point |
| Pattern (default) | 0% real | 0 | Free, forever |
| Trade (productivity) | +6% for +5% productivity ≈ +1% unit cost | +5 | 0.19% per morale point: dominates Rich |
| Trade (scope) | +6% | +5 | The one genuinely interesting option |
| Concessions | −10% | −12 (−6 with profit sharing) | Only after four loss-making quarters |
| Stall | ? | −2 a month | No stated benefit |

- **Pattern costs nothing and the union never asks for anything.** The player picks from a menu;
  the other side has no demands. A trunk at 1.15 stays at 1.15 for fifty years by doing nothing.
- **Strikes are unreachable.** They need a contract open 12 months, which needs a year of
  deliberate stalling, and Stall has no stated payoff (are wages frozen in nominal terms? In 1981
  that would be worth ~9% a year; in 2015, nothing). Either it is the best option in the 1980s
  or it is never picked. Unspecified.
- **Profit sharing is always on.** 10% of pre-tax profit is about 0.5% of revenue at a 5% margin
  and nothing in a loss year, for +8 morale: about +1.2% attractiveness, +0.8 reputation a year
  and better on-time. Not a choice.
- Productivity trades have no cap: twelve contracts compound to +80%.
- Morale "drifts toward a target" with no function and no speed, so none of the above can
  actually be priced.
- "Wage index drifts +1%/yr toward 1.0" is ambiguous for indices above 1.0. Does the trunk drift
  *down*? That would contradict "seniority cost creep on the big".
- Chapter 11 remains the only fast way down for a trunk, and on my numbers a 1983 filing can be
  accretive to founders: about +$50M a year of wage and interest relief on $530M revenue lifts
  recovered EV to roughly $300M, of which 15–50% is $45–150M against ~$70M before. With dividends
  taken out first (4.2b), it is clearly so.

### 4.8 Deputies against their own rules

- **Load-factor band 62–80% in 1981.** The plan says industry load factors of 58–62% emerge at
  reference fares. The default band's floor is 62%, so the deputy cuts frequency on most routes
  for the first three years.
- **Band ceiling against revenue-management caps.** Sustainable load factor is capped at 74% at
  level 1 and 80% at level 2. A route can never exceed 80% before 1995, so the deputy never adds
  frequency. It has to act on spilled demand, not on load factor.
- **Seasonal flex against severance.** Flex moves frequency ±30%; capacity cuts over 5% in a
  quarter trigger severance and a morale hit. As written the deputy lays people off every autumn.
- **Growth strain and regional.** Regional lines can grow by 8 aircraft-equivalents a quarter with
  no capital. Whether they count toward the 30% growth-strain threshold is not stated. If not, a
  non-union startup below 25 aircraft has an unbraked growth path.
- The regional block-hour rate, which review 01 asked for, is still "published" but not given.

---

## 5. Top problems, ranked by impact

### P1. Timers are in game months and were never converted to real hours; time-of-day decides who gets contested assets
**What is wrong.** Section 4.1. Decisions default in 6 hours, slots lapse in 12, an airline can
enter Chapter 11 overnight, used aircraft and free gates go to whoever is awake in a 2-hour
window, and the 12-months-a-day phase lock hands the same dockets to the same people every day.
**Why it matters.** This is the client's one fixed requirement. A player who wakes up to a
defaulted contract, forfeited slots or a bankruptcy they never saw will not log in a second week.
**Fix.**
- One rule, stated in pillar 4: **no irreversible outcome and no contested allocation resolves in
  under 12 game months (24 real hours) from the moment it becomes visible.** Add a host setting
  "minimum decision window (real hours)", default 24, and express every deadline through it.
- **Annual docket**: one resolution per game year, at a host-chosen clock time ("docket night").
  Lots are visible for the full preceding year. This removes the phase lock and makes the docket
  a daily social event with a Discord post. Liquidation lots wait for it.
- **Used aircraft**: listings stay open at least 6 months; highest offer at close wins. Add
  standing buy orders ("up to 4 × 737-200, under 12 years, at most 95% of appraisal").
- **Standing docket bids**: "any slot at LGA up to X% of appraisal", "any gate at my hubs".
- **Free gates** at constrained airports go through the annual docket, not month-end requests.
- Use-or-lose: slots 18 months, gates 24, measured from first availability.
- Insolvency: 12 months below the revolver limit before Chapter 11, with a deputy acting first
  (see P4) and per-player Discord mentions at 12, 6 and 2 months.
- h(N) and capScale: count airlines with a human active in the last **60 months** (5 real days)
  and move the effective N by at most 0.25 a year.
- Optional host setting, off by default: quiet hours during which the clock pauses. This does not
  change the 2-hour month; it lets a single-time-zone group avoid four unattended months a night.

### P2. The score can be gamed four ways, and rewards leverage over operations
**What is wrong.** Section 4.2: dividend arbitrage, bankruptcy-proof payouts, half-price buybacks,
decade-boundary sandbagging, restart reset, base-size asymmetry, floor-driven volatility.
**Why it matters.** Players optimise the formula. This one says: lever up, pay everything out,
be at the floor in year ten, and consider liquidating in year nine.
**Fix.**
- **Cut dividends and buybacks.** They add no airline decision. Stake index = founders' share of
  EV. (If kept: at most 40% of trailing-12-month net income, none below a BB rating or within 36
  months of a decade end, compounding at CPI, and clawed back in Chapter 11.)
- EV = 0.5 × book + 3.5 × average net income over **60** months, floored at **35%** of positive
  book. At founding, EV = 0.5 × book and the earnings term phases in over 36 months.
- Decade score = **half the points for growth rank, half for absolute stake-index rank** at decade
  end. Flatter curve: 10/8/6/5/4/3/2/1/1/1.
- Growth is measured from **max(own start index, 50% of the field's median start index)**. Being
  on the floor at the boundary then buys nothing.
- 36-month averaged endpoints, windows stated explicitly.
- **Restart and Chapter 11 continuity**: a re-founded airline carries its predecessor's index
  (minimum 10) as its baseline, not 100. A late joiner's first decade is capped at 5 points.
- Extend the acceptance test: index parity within ±25% across archetypes at 1990 **and** 2000,
  and for a Startup founded in 1991 against incumbents by 2000.

### P3. ROI erosion has holes at both ends of the player count, and the price model has no interior optimum
**What is wrong.** Section 4.3: no fare ceiling or price-driven re-entry at high N; no hub
dominance at low N; erosion undefined for connecting markets; initial r; vanishing foreign
carriers; what r multiplies; ROI's business fare.
**Why it matters.** This is the mechanism every other balance number hangs from. The harness
cannot calibrate what the spec does not define.
**Fix.**
- **Utility linear in fare**: term = −β × fare ÷ reference, β = 3.0 leisure, 1.25 business.
  Elasticity equals the published figure at the reference fare and rises with price, so there is
  always an interior optimum. At 50% share the revenue-maximising business fare is
  1 ÷ (1.25 × 0.5) = 1.6× — which reproduces the plan's own fenced fare.
- Hard post-deregulation bounds of 0.4–2.5×, stated.
- **Price-driven re-entry**: r* = max(1 − h, 1 − seat share, 2 × (seat-weighted player fare ÷
  reference − 1.25)), capped at 1. Gouge and the industry comes back.
- Track r **per nonstop metro-pair segment** using seats. Connecting O&D markets inherit the
  smaller r of their two segments. State it.
- Initialise r at its target for every drafted founding route.
- Per-market cap for routes touching a player's hub: min(1, 2 × h(N)). A solo player can then
  hold 54% at home and 27% elsewhere.
- International floor: ROI never below 0.40 (the foreign flag).
- State that r scales ROI frequency, and that ROI uses a fenced structure with business at 1.4×.

### P4. The unattended airline is not fully covered, and two default rules contradict the model
**What is wrong.** Section 4.8, plus: no deputy orders, deploys or retires aircraft; delivered
aircraft and newly won slots sit idle until the owner logs in; nothing acts before insolvency;
"caretaker" is undefined; there is no rule for a player who quits or goes on holiday for a week
(7 game years).
**Why it matters.** Most players miss most ticks. The Chief of staff is the game for 70% of
every player's months.
**Fix.**
- Load-factor band defined relative to break-even load factor (default: break-even +2 to +14
  points) and driven by spilled demand.
- Seasonal flex exempt from severance; severance tests capacity year on year.
- **Deployment plans**: every order, lease or docket bid carries "when this arrives: replace type
  X on these routes / let the advisor place it".
- **Fleet deputy**: retire-at-heavy-check rule by age and type; renew or return leases by route
  contribution.
- **Solvency deputy**, on by default: at 6 months of runway it suspends the worst routes, then
  sells-and-leases-back, then issues equity — in an order the player sets.
- **Regent**: an absent owner can hand a named player or the host Manager rights for a stated
  period. After 36 months with no human, the host is prompted: caretaker (deputies only, no
  score), or liquidate to the next docket.
- Regional capacity counts toward growth strain. Publish the regional rate.

### P5. Archetype policies are not defined as trade-offs; the start has a unit ambiguity and two free grabs
**What is wrong.** The plan says archetypes are "starting policies" that can all be changed, but
never says what a 27-minute turn costs or which policy drives the −15% / −45% connection appeal.
If a trunk can take fast turns and long operating days while keeping fenced fares and banked hubs,
that is the dominant airline. Plus section 4.4: 2020 or 1981 dollars; startup rent burden;
uncapped grandfathered slots; uncontested "rights of choice"; no founding phase before the clock
starts.
**Why it matters.** Archetype is the first decision, and "mainline, low-cost or hybrid" is a
headline bullet in the brief.
**Fix.**
- A **policy table**, each row with a stated cost. For example, turn policy Fast (27 min): no
  interline baggage so connection appeal −45%, no premium cabin, on-time −2 points at slot
  airports, +15 minutes at banked hubs. Standard (37) and Full (45) accordingly. Fare structure
  and service level likewise.
- "Hybrid" as a real combination (simple fares + connections + one cabin), available to anyone.
- State that the section 5 table is nominal 1981 dollars. Give fleet ages and book values.
- Startup: own 3 older aircraft outright (737-100 or DC-9-10 class) or lease on the corrected
  formula (P7).
- Grandfathered slots capped at 24 per slot airport and 40 in total, × capScale.
- Founding rights: one per airport per airline; conflicts resolved by sealed bid from starting
  cash.
- **Founding phase**: the clock does not start until every airline is marked ready or the host
  starts it. Offer a personal practice sandbox in test mode.

### P6. Labor still fails "meaningful or cut"
**What is wrong.** Section 4.7.
**Why it matters.** The brief is explicit. As specified, the correct play is: Pattern forever,
profit sharing on, trade for scope when regional flying needs it. Strikes, Rich and Stall never
occur.
**Fix.** Give the union an **ask**.
- At each amendable date the union demands max(0, 0.4 × trailing-3-year pre-tax margin + gap to
  the best-paid peer airline + 2% if the airline shrank), typically 0–12%.
- Options become: Meet the ask (morale +10) / Split (half, morale 0) / Trade (half, plus scope or
  productivity; productivity limited to three steps) / Hold (0%; contract stays open; morale −2
  a month; wages frozen in nominal terms; strike clock runs).
- Default for an absent player: Split.
- Profitable airlines now face real cost creep (a proper anti-runaway sink), Hold is priced
  differently in each era, and strikes can happen.
- Profit sharing reduces the ask by a third instead of adding flat morale.
- Publish the morale target function and a drift of 2 points a month.

### P7. Fleet finance is under-specified where the trade-offs live
**What is wrong.** Section 4.6.
**Why it matters.** "Interesting pricing trade-offs" in buy/sell/lease is a brief bullet.
**Fix.**
- Rent fixed at signing. Rate = value × [(base − trailing inflation + spread + 1.5%) ÷ 12 +
  0.45%], with a term adjustment: 3 years +0.10% a month, 5 years 0, 10 years −0.08%.
  That gives roughly 1.25% in 1981 and 1.0% in 2003.
- Sale-leasebacks count against lessor supply.
- Secured loans available for used aircraft at 75% of appraisal.
- Refinancing allowed with a 2% fee.
- Lessor supply is per airline and is **not** multiplied by capScale.
- Specify residual curves and same-month allocation of production slots and launch-customer
  discounts.

### P8. A tail of always-buy and never-pick options
**What is wrong.** Revenue-management levels (0.6% of revenue for +6 points of load factor: buy
on the day); banks 7–10; profit sharing; alliance membership (+32% for $350K a month, and with
ceil(N ÷ 3) seats in each of three alliances there is a seat for everyone, so the admission bid
is moot); hub status; the $190K family cost (decisive for a 5-aircraft startup, invisible to a
300-aircraft trunk); own-versus-contract regional ("break-even ≈ 25" is a lookup); maintenance
programme (set once; "incident" is still undefined); lease term.
**Why it matters.** Each is a screen element a detail-loving group will examine once and resent.
**Fix.**
- RM levels arrive automatically by era, or become an annual fee with a per-level downside.
- Bank range 3–6.
- Alliance seats = ceil(N ÷ 4) per alliance, with alliances differing in their foreign hubs.
- Family cost = $120K + 1.5% of that family's ownership cost while it has fewer than 10 aircraft.
- Define an incident (for example: 0.02% a month per aircraft at Standard; reputation −10, the
  type grounded one month) or cut the programme.

### P9. Co-management and the social layer are three lines
**What is wrong.** No concurrency rule for two managers editing one order queue. No roles
(network, fleet, finance). A three-person airline across time zones has round-the-clock coverage
in a game where coverage wins used aircraft and dockets. Nothing on players who quit. Cash-only
gifts and loans between players sit outside the 50–200% trade guard. The Discord webhook posts
twelve month-summaries a day to a channel but cannot mention the one player whose deadline is
near. Offers and codeshare proposals have no expiry.
**Why it matters.** "More than one person per airline" is in the brief, and a friend group's
arguments will be about exactly these edges.
**Fix.**
- Orders are per-author with last-write-wins per object, an edit lock, and a visible "who queued
  this".
- Optional role presets.
- P1's 24-hour windows remove most of the coverage advantage.
- Cash transfers between airlines only as interest-bearing loans or inside appraised trades.
- Offers expire after 12 months.
- Discord: one daily digest post, plus per-player mentions for deadlines.

### P10. The interface is an inventory, and there is no phone view
**What is wrong.** Section 14 lists screens. It does not design the check-in. "Desktop-first" for
a game whose unit of play is five minutes, several times a day, is the wrong priority for at
least the inbox, digest, pending orders and docket. The "why" breakdown is still described as a
UI feature rather than an engine output. No colour-blind-safe palette for ten liveries on
load-factor ramps. No cash-runway chart. No map performance budget.
**Why it matters.** "Good data visualisation" is a brief bullet, and v1's complaint was clicking.
**Fix.**
- Design the **check-in flow** as the primary screen: digest → decisions with deadlines →
  advisor batch-apply → pending orders, usable one-handed on a phone.
- Make the per-route utility decomposition an engine output in milestone 1.
- Add a cash-runway chart, a seasonality heatmap (route × month), a hub connectivity matrix, and
  a rival benchmarking view (unit revenue and cost by airline).
- Write three wireframes before milestone 3.

### P11. Delivery risk: the pieces the clock depends on arrive last, and the data has no source plan
**What is wrong.** Deputies, advisor, docket and trades are milestone 5, but the unattended
airline is the product and the harness's "scripted strategies" are deputies by another name.
There is no plan for sourcing metro traffic (US data is public; Canadian and international are
not), 1981 shares, or 110 aircraft types. Route Planner "runs the real demand model" per request
and the advisor ranks candidates by profit delta, with no compute budget for either on a
single-threaded server. No policy for balance patches during a live 51-day campaign whose
formulas are published. Password storage is unstated.
**Why it matters.** The first real test of the 2-hour clock would come after all the UI is built.
**Fix.**
- Deputies and standing rules move to milestone 1 and are what the harness runs.
- Milestone 2 ends with a **soak test**: ten scripted airlines on a 1-minute clock for a full
  campaign (about ten hours).
- Planner and advisor use an incremental "affected markets only" evaluation in a worker thread,
  budget 150 ms per what-if.
- Pin the engine version in every snapshot.
- Patches apply only at a January boundary, with a changelog in the inbox.
- Hashed passwords and rate-limited logins.
- A data appendix naming a source and a fallback for each table.

### P12. Player-count scaling at the edges
**What is wrong.** capScale by total N rather than per country; pool changes when N moves
mid-game; nothing above 10 players though the brief says "potentially higher"; Canada is a pond
roughly a tenth the size of the US with cabotage both ways, so a Canadian trunk's decade growth
is structurally capped while a lone Canadian is structurally safe; whether Canadian starting
packages are the same is not stated.
**Why it matters.** "US or Canadian" and "1 to 10, potentially higher" are both in the brief.
**Fix.**
- capScale per country.
- Pools only ever grow during a campaign.
- Above 10 airlines per country, scale starting fleets by 10 ÷ N.
- Canadian packages at 60% of US fleet sizes, with two transborder rights.
- Add a Canadian case to the acceptance tests.

---

## 6. Status of review 01's problems

| # | Review 01 problem | Status in rev 2 | What changed, what is left |
|---|---|---|---|
| P1 | Demand not anchored; h(N) by airline count | **Mostly fixed** | Explicit ROI, erosion, published elasticities. New holes: activity window of 6 months is 12 real hours; per-market floor rather than a calibration target; no price-driven re-entry; connecting markets and initial r undefined; no named Canadian incumbent (acceptable). |
| P2 | Starting packages fail arithmetic | **Partly fixed** | Review 01's numbers adopted nearly verbatim; acceptance tests added; trunk gates now fit 4–5 banks. Not done: equal founders' equity (indexing alone leaves an 8:1 base). New: 2020-versus-1981 dollar ambiguity; uncapped grandfathered slots. |
| P3 | Lease and sale-leaseback solved | **Partly fixed** | Rate-linked formula, lessor ramp, 90% / 5 years / counted as debt. The solved opening is gone. New: fixed versus floating, unpriced term, nominal-rate overcharge, sale-leaseback bypasses the lessor cap. Residual curves still missing. |
| P4 | Score undefined; dividends dead | **Partly fixed, new exploits** | Formula, stake index and decade scoring now exist. Dividends went from dead to dominant. Decade scoring is gameable. End-game dressing is not addressed. |
| P5 | Pacing for 612 turns × 10 humans | **Superseded, partly served** | The client's 2-hour clock replaces ready-up. Defaults, docket and webhook adopted — at ready-up sizes. The time bank is rightly dropped. |
| P6 | First-come-first-served | **Fixed for ready-up, not for the clock** | Month-end resolution and one auction format everywhere. But a month is now a 2-hour window. Same-month production-slot allocation still unstated. |
| P7 | Labor menu broken | **Partly fixed** | Relative deals, published morale effects, strike function, cooling-off, floor. No dominated *wrong* option now, but Pattern is free and the union is passive. |
| P8 | Hub modes | **Mostly fixed** | Banks per day with gates as the cost; station costs specified. Left: B = 7–10 dominated; rolling penalised twice; local-service still forced to rolling. |
| P9 | Choice model | **Mostly fixed** | Nested logit (0.65), RM levels, 1981–82 bounds. Not done: cost-index blend in reference fares (30% fuel pass-through only), deputy objective, functional form of fare response. |
| P10 | Manageability gaps | **Fixed on paper** | Standing rules, automatic gates, multiple fleet lines, pending orders, digest, checklist, Chief of staff. See P4 above for contradictions in defaults. |
| P11 | Low player counts | **Mostly fixed** | Reserve prices, phantom bidder, EAS ceiling, solo benchmark. EAS phantom bidder and renewal-versus-rebid unstated. |
| P12 | Regional and startup brakes | **Mostly fixed** | Hub requirement, stage limits, quarterly cap, growth strain. Rate still not given; regional and growth strain interaction unstated. |
| P13 | Bankruptcy incentives | **Partly fixed** | Dilution scaled, restart at 50% of smallest, unsecured only. Left: restart resets the index; strategic Chapter 11; payouts immune. |
| P14 | "Meaningful or cut" failures | **Mostly fixed** | CRS, marketing, research cut; lounges are one decision with numbers; hedging capped; Echoes default; awards cosmetic. "Incident" still undefined. |
| P15 | Trades, co-management, technical | **Partly fixed** | Trade guard, gate use-or-lose, mergers deleted, versioning, snapshots, order log, milestones, canvas map. Not done: co-manager concurrency and limits, quitting players, data pipeline, state diffs, account security. |

From review 01's category notes: ancillaries added (fixed); policy trade-off table (not done);
explicit foreign-flag share (not done); "why" breakdown as an engine requirement (not done);
colour-blind palette, cash-runway chart, map time scrubber (not done); EAS seat size (fixed).

**Where I disagree with review 01.**
- **Lease formula.** Its claim that 1981 leasing at 12% was "half the cost of owning at 23%"
  ignored that owners keep the nominal appreciation. Its fix overcorrects and charges lessees the
  inflation premium without the residual. The startup's rent doubled as a result, while rev 2
  also cut its cash from $30M to $18M.
- **Dividends compounding at a market rate.** This fixed "dead" by creating "dominant", because
  review 01's own EV formula half-weights book equity. The two suggestions were never checked
  against each other.
- **Decade scoring by within-decade return.** A good idea delivered without an anti-reset rule.
  The exploit is in the suggestion, not in rev 2's reading of it.
- **"A solo player gets 27% — more than any real carrier ever held."** That treats h as national
  share. As a per-market cap, 27% is too *low* to allow a hub.
- **Equal founders' equity.** I agree with review 01 here and rev 2 was wrong to skip it. Either
  equalise equity or normalise the score for base size.
- **Three-month default deadlines and a quarterly docket** were reasonable for ready-up play and
  are the direct cause of P1 here. Rev 2 should have re-derived them when the clock changed.

---

## 7. Cut, missing, under-specified

**Cut (or automate).**
- Dividends and buybacks.
- Revenue-management level as a purchase.
- Bank settings 7–10.
- Lease term as a free choice (price it or fix it at 5 years).
- Stall as written (replaced by Hold in P6).
- Profit sharing as a flat toggle.
- The alliance admission bid, unless seats are made scarce.
- Olympics, expos and World Cups beyond a handful: high data cost, low decision value.
- The maintenance programme, if "incident" stays undefined.
- The Flagship lounge tier, unless given a distinct effect.

**Missing.**
- A rule tying every deadline to real hours; the annual docket; standing bids and buy orders.
- Deployment plans for arriving aircraft and assets; fleet deputy; solvency deputy.
- Regent / holiday mode; a policy for airlines whose owners quit.
- Founding phase before the clock starts; practice sandbox; conflict rules for founding picks.
- Phone layout for the check-in flow; per-player notifications.
- Policy trade-off table (turn time, fare structure, service, connections).
- A union ask.
- Fare ceiling and price-driven ROI re-entry; foreign-flag floor; a hub exception at low N.
- Loans for used aircraft; refinancing; interest on cash.
- Co-manager concurrency and roles.
- Data-sourcing appendix; soak test; live-patch policy; engine-version pinning.
- What happens in January 2032: final standings, a campaign retrospective, an export.

**Under-specified to the point of guessing.**
- Whether the section 5 table is in 1981 or 2020 dollars; fleet ages and book values; Canadian
  packages.
- EV and index at founding; the earnings term in the first 36 months; averaging windows; points
  below seventh; ties.
- What r multiplies; segment or O&D; connecting markets; initial r; "seats the market needs".
- Functional form of the fare response; fare bounds after 1983; ROI's business fare.
- Which policy carries the connection-appeal penalty; what triggers and what limits
  restructuring.
- Lease: fixed or floating, value basis, deposit refund, quota treatment of sale-leasebacks.
- Same-month allocation of production slots and launch discounts; ties in smallest-holder-first.
- Grandfathered slot limits; founding rights conflicts.
- Morale target function and drift; wages during Stall; how unionisation happens above 25
  aircraft and what it does to the index; direction of drift for indices above 1.0.
- Regional block-hour rate; whether regional capacity counts for growth strain.
- "Incident".
- EAS renewal against re-bid; the phantom bidder in a lowest-bid auction.
- Slot appraisal when contribution is negative, and whose average it uses.
- How alliances differ; where admission bids go.
- Which N feeds capScale; pools when N changes; N above 10.
- RM cost one-off or annual; what the pricing deputy maximises.
- What "caretaker" does.
- Hedging forward price; whether fuel history shifts with jittered shocks.

---

## 8. The three changes that would raise the overall score most

1. **Convert the game to real hours (P1, with P4).** A 24-hour minimum window on anything
   contested or irreversible; an annual docket at a fixed clock time; standing bids and buy
   orders; deployment plans; a solvency deputy; a 60-month activity window for N. This is the
   difference between a clock that players check and a clock that punishes them.
   Multiplayer & pacing 6.2 → about 7.8; manageability 7.3 → about 7.8.

2. **Rebuild the score so it cannot be engineered (P2).** Cut dividends and buybacks; lengthen
   and floor the earnings term; split decade points between growth and absolute rank; floor the
   growth baseline at half the field median; carry the index through restarts; extend the
   acceptance tests to 2000 and to late founders. Balance 6.0 → about 7.0, and it protects the
   campaign from being abandoned when someone finds the trick.

3. **Close the demand and policy specification before the harness is written (P3, P5, P6).**
   Linear-in-fare utility with price-driven ROI re-entry; r defined per segment and initialised
   at target; hub exception at low N; the archetype policy table; a union that asks for things.
   These are the definitions milestone 1 will otherwise have to invent.
   Balance → about 7.5; fun 7.0 → about 7.6.

With those three, plus moving deputies into milestone 1 (P11), I would expect the plan to score
about 7.8–8.0 and be ready to build.
