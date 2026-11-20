# Bravo Airways v2 — Plan Review 01

Reviewed document: `docs/DESIGN.md` (rev 1). No code exists; this scores the plan as written.
Reviewer stance: outside strategy/tycoon designer with airline-industry and multiplayer browser-game background.

Calibration used: 5 = mediocre/generic, 6 = decent with real problems, 7 = good, 8 = ready to build with minor issues, 9 = exceptional.

---

## 1. Scores

| # | Category | Score | One-line reason |
|---|---|---|---|
| 1 | Fit to the client brief | 8.0 | Every bullet is addressed, most with the right instinct (abstract what v1 made painful). A few misreads and a few items the plan itself admits are no-brainers. |
| 2 | Fun / quality of decisions | 6.8 | Strong contested-asset core and era arc. But several options are dominated or dead as specified (tight banks, "Market deal", lounges, marketing slider, dividends, 1981 leasing). |
| 3 | Balance | 5.0 | The weakest area. The stated numbers do not survive arithmetic: trunk burns out in 1981 on realistic calibration, startup is over-capitalised 16:1 relative to it, lease pricing creates a solved opening, h(N) is tied to airline count rather than capacity, and the score formula is undefined. |
| 4 | Realism / industry credibility | 7.8 | The regulatory and technology timeline is accurate and well chosen. Finance is the naive part (flat lease factor, 1981 operating-lease market, cash auctions for CAB route cases and pre-1986 slots, equity on tap). |
| 5 | Manageability | 6.8 | Fleet pools, deputies and the hassle-free regional are exactly right. Gaps: no mainline frequency deputy, advisor is still click-per-suggestion, gates at 150 spokes, auction volume, no onboarding plan. |
| 6 | Multiplayer & pacing | 5.8 | "Ready until" is a good idea, but the 15–30 hour estimate does not hold for 8–10 humans, first-come-first-served contradicts month-end resolution, interrupts will kill fast-forward, and there are no defaults for absent players or guards against gifting/kingmaking. |
| 7 | UI / data visualisation plan | 6.8 | Sensible and complete screen list with a few genuinely good charts (bank chart, CASM-by-type at current fuel, P&L waterfall). It is an inventory, not a design: no hierarchy, no wireframes, no plan for how "why" breakdowns get produced. |
| 8 | Technical feasibility / risk | 6.5 | Architecture is appropriate and the <1 s/month target is realistic. Risk is elsewhere: no save versioning for a months-long campaign, no snapshot/rollback, no data pipeline, no milestones for a very large scope. |
| | **OVERALL** | **6.6** | A knowledgeable, well-scoped skeleton that makes the right structural calls. Not ready to build: the economic core (demand anchor, finance, scoring) is under-specified exactly where the stated numbers are wrong, and the pacing model has not been reconciled with 612 turns × 10 humans. |

---

## 2. What the plan gets right (keep these)

- **Metro catchments with airport access preference.** This is the correct way to do shared markets and gives the low-cost secondary-airport play for free.
- **Fleet pools instead of tail scheduling**, with a single "how tight do I run" number. Directly fixes v1's clicking problem without losing the fleet-sizing decision.
- **Regional as a per-route flag with a size class**, tied to pilot scope clauses. Hassle-free and still interacts with labor. Best single idea in the document.
- **Weak aircraft balanced by price, not buffed**, with used values tracking fuel and Stage 2 deadlines.
- **Heavy check as a "pay or retire" moment** that also explains cheap used listings.
- **"Route sale" interpreted as a package of the scarce rights** (gates, slots, authorities, EAS contracts). Correct reading of what a route is actually worth.
- **Orders resolve at month end; sealed bids for scarce assets.** The right simultaneity model (where the plan sticks to it).
- **Failure is not elimination**, and nominal dollars with a real interest-rate path.
- **Headless deterministic sim with scripted strategies.** Essential; it should be milestone 1, not a release check.
- **§16 exclusions list** is well judged.

---

## 3. Arithmetic sanity checks

All figures below are my own estimates from 1981 industry data; they are order-of-magnitude checks, not calibration.

### 3.1 Can the trunk survive 1981?

Assumed fleet: 18 × 727-200, 10 × DC-9-30/737-200, 6 × DC-10-10.

| Item | Estimate |
|---|---|
| Capacity | ~6.6 B ASM/yr (727: ~160 M each; DC-9: ~90 M; DC-10: ~460 M) |
| Revenue at 1981 industry RASM (~8.2 cents) | ~$540 M/yr, ~$45 M/month |
| Industry CASM 1981 (industry operating margin was about −1%) | ~8.3 cents |
| Labor index 1.25 on a ~35% labor share | +8.75% unit cost → ~9.0 cents → operating loss ~$55 M/yr |
| Interest on $350 M at the stated 16% + spread | ~$56–60 M/yr (~$5 M/month, ~10% of revenue) |
| Net cash burn | ~$9 M/month, before principal, PATCO caps (Aug 1981) and the recession |
| Cash on hand | $50 M → about 5–6 months |

To merely break even on cash the trunk needs a ~+11% operating margin in a year the real industry lost money. **As specified, on realistic 1981 calibration the trunk is insolvent before the PATCO strike arrives.** Its implied leverage (debt ≈ 65% of revenue) is Braniff's, and Braniff died in May 1982. Whether starting debt is legacy fixed-rate (real 1981 trunk debt averaged ~9–10% coupons) or floats at 16% is not stated; neither is the revolver size.

### 3.2 Can the startup survive?

Three leased 737-200s: ~375 M ASM/yr, People Express-like RASM ~5.8 cents → ~$22 M/yr (~$1.8 M/month). Lease at 1%/month on ~$6 M airframes = $180 K/month (10% of revenue; plausible). It roughly breaks even operationally.

Cash $30 M with zero debt = **16 months of revenue** in the bank. The 3-month lease deposit on a $6 M aircraft is $180 K, so cash covers deposits on ~160 aircraft. The startup cannot die and capital is not its constraint; the only brakes on growth are unspecified (lessor supply, gates, ramp-up).

### 3.3 Relative position

| | Trunk | Local-service | Startup |
|---|---|---|---|
| Est. monthly revenue | ~$45 M | ~$11.5 M | ~$1.8 M |
| Cash as months of revenue | 1.1 | 3.0 | 16 |
| Interest as % of revenue (at ~16.5%) | ~10% | ~10–12% | 0 |
| Implied founders' equity (fleet + cash − debt) | ~$110 M | ~$15–30 M (debt ≥ fleet value) | $30 M |
| Hub departures needed vs gate capacity | ~93/day needed; 14 gates = 84 banked, 126 rolling | ~49 needed; 6 gates = 36 banked, 54 rolling | fine |

Observations: (a) starting equity differs by up to 7× and the plan does not say whether score is absolute or indexed; (b) the local-service carrier is the most leveraged against its assets; (c) **both the trunk and the local carrier are forced into Rolling mode on day one** because their gates cannot carry their fleets in Banked mode. The headline hub decision is not available to the two archetypes that are supposed to be hub carriers.

### 3.4 Is the trunk doomed or dominant? Neither is knowable — and that is the problem

Two things in the plan pull in opposite directions:

- §3.1 above says doomed on realistic unit economics.
- But h(N) says the opposite. At N = 4, h = 0.54: players can access 54% of US demand while operating perhaps 85 jets against a real 1981 US fleet of ~2,400. **Accessible demand is roughly 15× starting capacity.** Every flight fills, the profit-maximising fare is the 2.0× cap, and scale wins — the trunk prints money and the 1981–82 recession is invisible.

Which world you get depends entirely on unstated parameters (elasticities, outside-option utility, debt coupon, revolver, lease factor). The plan gives precise-looking numbers for packages but nothing that determines their outcome.

### 3.5 Lease and sale-leaseback pricing

- Flat "~1% of value per month" = 12%/yr. Owning with debt in 1981 costs ~17% interest + ~6% depreciation = ~23%/yr. **Leasing is about half the cost of owning in the 1980s.** By the 2010s (2–3% base rates) owning costs ~9–10% and leasing at 12% is dominated. The channel choice is solved by era, in both directions.
- **Solved opening for the trunk:** sale-leaseback the whole ~$410 M fleet at 92% → $377 M cash, retire the $350 M debt, pay $4.1 M/month rent instead of ~$5 M interest + ~$2 M principal. Cash flow improves ~$3 M/month; the 8% haircut pays back in under a year. Every informed trunk player does this on turn 1.
- Used "bargains" at −10% combined with sale-leaseback at 92%: buy at 0.90, lease back at 0.92 → you are paid 2% to take an aircraft, versus paying a 3% deposit on a normal lease. Minor, but it makes the plain operating lease the worst way to lease.
- Dealer sale at 88% vs sale-leaseback at 92% is fine (no round-trip arbitrage).
- Realism: an operating-lease market on this scale did not exist in 1981 (ILFC and GPA were small; the market matured in the late 1980s).

### 3.6 h(N)

US h = min(1, 0.18 + 0.09N):

| N (US airlines) | 1 | 2 | 4 | 6 | 8 | 10 | 15 |
|---|---|---|---|---|---|---|---|
| h | 0.27 | 0.36 | 0.54 | 0.72 | 0.90 | 1.00 | 1.00 |
| Per-airline share of real US demand | 27% | 18% | 13.5% | 12% | 11.3% | 10% | 6.7% |

- Per-airline room is reasonably flat from 4 to 10 (good), but a solo player gets 27% — more than any real US carrier has ever held.
- h depends on the **count of airlines, not their capacity** (see 3.4).
- Applied uniformly it deletes thin markets: a 300-PDEW 2019 market is ~94 in 1981 and ~34 at N = 2. Low-N games get a sparse, hub-only map; EAS towns become too small to model.
- It is **double-counted** with the "outside option = rest of the industry" in §4.2. Which one represents non-player airlines is not stated.
- It is gameable: each extra airline adds 9 points of national demand for everyone. Two friends splitting into two shells, or a liquidated player re-founding, inflate the pie; a co-managed airline shrinks it.
- Canada: h = 0.65 with one Canadian airline. A lone Canadian player gets a cabotage-protected, human-free market, fare-regulated until 1988 and bilateral-restricted until 1995 — fourteen game-years with no opponent.

### 3.7 Hub mode table

- Gate-limited hub: Rolling gives 9 departures/gate vs 6. Connecting opportunities = min(freq) × quality → 1.5 × 0.65 = 0.975 vs 1.00. So Rolling delivers the same connectivity **plus 50% more seats**, no turn penalty, no labor premium. Rolling wins whenever demand is ample (which, per 3.4, is always in the early game).
- Gate-rich hub: Banked gives +54% connection quality for about +5–6% aircraft time and +1% of hub cost. Banked wins easily.
- So the "bank decision" reduces to "is this airport full?" — a lookup, not a decision.
- **Tight banks are dominated**: −17% gate throughput vs Banked for +10% quality on the ~55% of traffic that connects (≈ +5% passengers at best), plus worse on-time, +5 min turns and +5% station labor.
- "Quality" appears twice (as a utility term in §4.2 and as an opportunity multiplier in §6.3). If both apply, Rolling is penalised twice; an implementer must guess.
- Departures per gate for plain Stations and Focus cities, and all station fixed costs, are missing.

### 3.8 Labor options

- "Market deal: wages to industry average, morale steady" is absolute, not relative. For the trunk at 1.25 that is a **20% pay cut with no morale cost** — strictly dominant. For the startup at 0.75 it is a 33% raise for nothing.
- "Trade": +4% wages for +5% crew efficiency is net cost-negative before you even count scope relief. It dominates "Rich" except on morale, and morale has no quantified effect anywhere.
- "Stall" freezes nominal pay while the index is defined relative to the industry average for the year. With ~10% CPI in 1981 that is a ~9%/yr relative cut for −24 morale/yr; in the 2010s it is worth almost nothing. Interesting era dependence, but there is no strike-probability function to price it.
- A 3-month pilot strike at zero revenue is fatal for any leveraged airline. Realistic (Continental 1983, Eastern 1989), but the trigger needs a warning period.
- "Chapter 11 resets contracts −20%" has no floor (startup at 0.75 → 0.60).

### 3.9 Bankruptcy terms

- 85% founder dilution is permanent on a 50-year score. It reads as elimination from first place even though the airline continues.
- Liquidation then lets the player "found a new startup next month", and late joiners get capital "scaled to the current industry median". 100% of a median-capital startup can beat 15% of a reorganised airline, so **deliberately failing twice may be the better line**.
- Timing exploit: file when the stake is already near zero (1982). 85% of nothing costs nothing, and you emerge with half the debt and −20% labor.
- "Issue shares at the current price" has no limit, discount or market-capacity rule, so insolvency is avoidable for as long as price > 0.

### 3.10 Pacing

- 612 turns in 15 h = 88 s/turn; in 30 h = 176 s/turn. In ready-up mode turn length is the **maximum** over airlines. If each of 10 players needs a 5-minute turn 15% of the time and 45 s otherwise, P(someone is long) = 1 − 0.85^10 = 80% → ~250 s average → **~42 hours**, before the early game where every month matters. Realistic range for 8–10 players: 40–70 hours.
- Fast-forward: if each airline hits one auto-cancel interrupt every 6 months, P(a month with no interrupt among 10) = 0.833^10 = 16%. At a more likely one every 2 months it is under 1%. "Ready until end of year" will almost never run with a full table.

---

## 4. Top problems, ranked by impact

### P1. Demand is not anchored to anything: h(N) scales with airline count, not capacity, and overlaps the outside option
**What is wrong.** See 3.4 and 3.6. Players start with ~3–5% of the real fleet and access to 36–100% of demand; h thins every market uniformly; "rest of industry" is modelled twice; no elasticities are given.
**Why it matters.** This single mechanism decides whether the early game is a recession knife-fight or a free land-grab, whether fares mean anything, and whether a 2-player map has enough viable routes. Every other balance number depends on it.
**Fix.** Replace the scalar with an explicit, non-player **"Rest of Industry" (ROI) competitor present in every market**:
- ROI sells at 1.0× reference fare (matches down to 0.85× if undercut), service 3, reputation 50, unlimited capacity, and a frequency-equivalent sized so that against one average player product it holds (1 − target share).
- Keep the existing h(N) curve only as the **calibration target** for aggregate player share, not as a demand multiplier.
- ROI strength in a market **erodes over 24 months as player seat share rises** and returns if players leave. Weight it toward large markets so thin and EAS markets are not deleted at low N.
- Define "N" as airlines with a human active in the last 12 months; phase changes in over 24 months.
- Publish the elasticities: market-level −1.4 leisure / −0.7 business; airline-level cross-elasticity several times higher.
- For Canada, give the ROI a named incumbent presence so a lone Canadian player has an opponent.
Result: gouging sends passengers to ROI at reference fare, the 2.0× cap stops being the optimum, and market count is the same at any N.

### P2. Starting packages fail their own arithmetic and are not comparable
**What is wrong.** See 3.1–3.3. Trunk: ~5 months of cash. Startup: 16 months of revenue in cash and effectively unlimited lease deposits. Equity ranges ~$15 M to ~$110 M with no statement of how score treats that. Hub carriers cannot bank with the gates they are given. Slot-airport trunks apparently have to buy their own existing slots in a turn-1 auction.
**Why it matters.** Archetype choice is the first and most permanent decision. If one is a trap or a free win the group will find out in session one.
**Fix.**
- **Equal founders' equity (~$60 M) for all archetypes**, and index the score to 100 at founding.
- Trunk: debt $280 M at **legacy fixed 9.5%, 10-year amortising**; new borrowing at era rates; cash $80 M; revolver $60 M; labor 1.15; **20 gates**; slots for the starting network grandfathered.
- Local-service: debt $60 M legacy 10%; cash $25 M; 8 gates.
- Startup: cash $18 M; lessor supply capped (see P3).
- State the revolver size for each (suggest 1.5 months of revenue).
- **Acceptance test in the harness:** under scripted competent play in Historical mode, 1990 stake index for the three archetypes within ±25% of each other; trunk P(Chapter 11 by 1985) between 5% and 25%.

### P3. Lease and sale-leaseback pricing produce a solved opening and an era-solved channel choice
**What is wrong.** See 3.5.
**Why it matters.** The brief asks specifically for "interesting pricing trade-offs" in buy/sell/lease. As specified there is one right answer per decade.
**Fix.**
- Monthly rent = value × [(base rate + credit spread + 1.5%)/12 + 0.35%]. That gives ~2.0% in 1981, ~1.0% in 2003, ~1.3% in 2023 — always ~0.1–0.15%/month dearer than owning with debt, so you pay for flexibility and residual-risk transfer in every era.
- Lessor supply ramps: 4 lease aircraft per airline per year in 1981, growing to unconstrained by ~1990. Realistic and it is the startup's growth brake.
- Sale-leaseback at 90% (not 92%), minimum 5-year term, counted as debt for the credit rating.
- Remove the random ±10% on used prices or resolve competing offers at month end (P6).
- Specify residual-value curves and what "sell anytime at market" means when the cycle index is at 0.6.

### P4. The score is undefined, dividends are dead, and a 50-year compounding race is decided by 2000
**What is wrong.** "Share price" has no formula. Dividends are counted at face value in nominal dollars, so a 1985 dividend is strictly worse than reinvesting. Nothing prevents end-game dressing (Lean maintenance, zero marketing, stalled labor, sell everything in 2031). Decade awards give the leader a reputation bump (win-more). The only catch-up is cost creep.
**Why it matters.** Up to 372 turns after the outcome is settled is a long time for a friend group. Players optimise whatever the formula is, so it needs to exist before balance work.
**Fix.**
- Equity value = 0.5 × book equity + 0.5 × (7 × trailing-36-month average net income), floored at 0.3 × book, scaled by credit-rating factor. Final score uses the 24-month average.
- Dividends accrue in a founders' account compounding at the T-bill rate.
- **Score by decade:** each decade ranks total shareholder return *within that decade*; points 10/7/5/4/3/2/1…; campaign winner = sum of five decades plus a 10/7/5 bonus for final absolute stake. A 1982 bankrupt or a 1995 late joiner can still win decades.
- Awards give no gameplay bonus.
- Equity issuance: max 20% of shares outstanding per 12 months, at a 10% discount, unavailable below a B rating.

### P5. Pacing does not add up for 612 turns with up to 10 humans
**What is wrong.** See 3.10. Auto-cancel interrupts include trade offers (a griefing vector) and "outbid" events (which should not exist in a sealed-bid auction). No per-player time control.
**Why it matters.** This is the difference between finishing a campaign and abandoning it in 1987.
**Fix.**
- **Quarterly docket:** all public auctions (slots, gates, authorities, EAS, liquidation assets) resolve only in Mar/Jun/Sep/Dec, announced at least one quarter ahead, as **sealed second-price proxy bids**. No outbid interrupts.
- **Every blocking decision has a default and a deadline.** Labor: 3-month window, default = pattern deal. Trade offers never cancel ready-until; they wait in the inbox and expire after 3 months; max 2 open offers per airline pair.
- Only strikes, insolvency warnings and the docket month cancel ready-until.
- **Chess-clock time bank:** 60 s per turn plus a 20-minute bank per session per airline; out of bank → auto-ready.
- State honest expectations: full campaign 15–30 h for 1–4 players, 40–60 h for 8–10. Make 1981–2001 the suggested default for large groups.
- "Last airline not ready" notification via Discord webhook for asynchronous play.

### P6. First-come-first-served contradicts simultaneous resolution; several contested purchases have no tie-break
**What is wrong.** Used aircraft are "first come first served" with ±10% bargains; the new-order queue is "shared by all players"; gates at not-yet-full airports are leased on request. Meanwhile §2.2 says orders take effect at simulation and §6.4 says scarce assets use sealed bids. Slots are "auctioned in rounds", which is a third format.
**Why it matters.** In ready-up mode FCFS rewards whoever is online first after the tick. That is the classic browser-game fairness complaint.
**Fix.** One rule: **nothing contested is granted before month end.** Used listings: all offers ≥ ask collected, highest wins, ties by seeded random. Production slots: allocated at month end by order size then deposit time-bucket = same month counts as tied → random. Last gates at an airport: pro-rata to requests, remainder to docket auction. One auction format everywhere (sealed second-price).

### P7. Labor menu is broken as written and morale has no stated effect
**What is wrong.** See 3.8.
**Why it matters.** The brief says staff relations must have meaningful trade-offs or be cut. Today one option is dominant for the trunk and morale cannot be valued.
**Fix.**
- Make every proposal **relative to the current index**: Rich (+8% vs current, 5 yr, morale +15); Pattern (+CPI, 4 yr, morale 0); Trade (+6% for scope or +5% productivity, morale +5); Concessions (−10%, only allowed after losses in 4 of the last 6 quarters, morale −10, forces profit sharing); Hardball/B-scale; Stall.
- Publish the morale function: each 10 points of cabin & ground morale = ±1.5% share in contested markets via service score; each 10 points of pilot morale = ±0.4 points completion factor.
- Strike: only possible after a contract has been open 12 months; monthly probability = 0.15 × max(0, (50 − morale)/50); **a 2-month cooling-off warning** before any strike starts (mirrors the Railway Labor Act and lets the player settle).
- Floor the Chapter 11 reset at index 0.70.

### P8. Hub modes: one dominated option, hub archetypes cannot use the system at start, and "banks" is thinner than the brief asks
**What is wrong.** See 3.7 and 3.3. Also the brief lists "banks" as something players build; a three-way switch may underwhelm a detail-loving group.
**Why it matters.** Hub design is the central network decision for two of three archetypes.
**Fix.**
- Replace the mode with **banks per day B** (0 = rolling, or 4–10). Each gate handles one departure per bank (rolling = 9/day). A spoke with frequency f participates in min(f, B) banks. Connections between spokes = number of shared banks at ~50 min connect time; rolling connections = min(fA, fB) at ~100 min average wait feeding the travel-time term.
- Quality enters **once**, through availability and elapsed time, not as an extra utility multiplier.
- Cost of banking = peak gates (already implied), +3 min turn and +2% station labor per bank above 4.
- Still zero per-flight timing; the bank chart in §14 becomes meaningful.
- Specify Station (8 departures/gate, connection weight 0.2) and Focus city (9, weight 0.5) and all fixed costs.

### P9. Choice model: independence-of-irrelevant-alternatives inflation, exogenous reference fares, and an unspecified pricing deputy
**What is wrong.** A flat logit across "every nonstop plus every one-stop" lets an airline with three hubs or three airports in one metro triple-count its share. Reference fares follow real yield history regardless of what players do, while costs are endogenous — if modelled unit cost drifts 10% off history, everyone is broke or rich. The revenue-management deputy has no stated quality: if optimal, manual pricing is pointless; if not, players must hand-tune 300 routes. Fare limits for Jan 1981–Dec 1982 are not given.
**Why it matters.** Share inflation is a dominant strategy (spam itineraries); fare drift is the main 50-year calibration risk.
**Fix.**
- Nested logit: nest by airline within a market (nesting parameter ~0.6) so extra itineraries from the same airline mostly cannibalise each other.
- Reference fare = historical yield curve × a slow-moving industry cost index blend (70/30), so the sim self-corrects.
- **Revenue-management system level 1–4 as an investment** (available from 1985, à la DINAMO): each level improves fence effectiveness and spill handling by a stated %. Manual pricing remains for stance and fare wars. This turns "auto or meaningful" into a real choice.
- 1981–82: multiplier limited to 0.5×–1.3×.

### P10. Manageability gaps that will recreate v1's clicking
**What is wrong.** No mainline frequency/gauge deputy (only seasonal ±30% and regional). Advisor suggestions are one click *each*. Every route needs gates at both ends, so a 300-route airline manages gates at ~150 airports. One aircraft model per route. No onboarding. No pending-orders view.
**Why it matters.** The "300 routes in two minutes" pillar currently depends on the player pressing apply 40 times.
**Fix.**
- **Standing rules** per route group: "keep load factor in 65–80% by adjusting frequency within pool hours", "auto-apply advisor items above $X/month with confidence ≥ Y", "never touch these routes".
- Gates are explicit only at the ~40 constrained airports; elsewhere station cost scales with departures and capacity is automatic.
- Allow multiple fleet lines per route.
- Pending-orders panel with cancel, and a month-end "what changed and why" digest.
- Onboarding: a first-turn checklist, all deputies on by default ("Chief of staff" preset), archetype difficulty labels, and a 12-month guided opening.

### P11. Low player counts hollow out the "contested by humans" pillar
**What is wrong.** At 1–3 players auctions have one bidder, EAS bids land on the ceiling (a pure faucet), used aircraft and gates are uncontested, codeshares and alliance seat limits are moot.
**Why it matters.** The brief's range starts at 1; a friend group will often have 2–4 online.
**Fix.** Reserve prices at 60% of appraised value; a **phantom ROI bidder** at 70–100% of appraised value in every auction; EAS ceiling = modelled cost − expected revenue + 5% margin (the real DOT formula) with a phantom commuter bidding 90–100% of ceiling; solo mode scored against a benchmark index of historical "ghost" carriers.

### P12. Regional flying and startup growth have no brakes
**What is wrong.** A non-union startup has no scope clause. Regional routes need no aircraft or capital and the block-hour rate is unspecified, so an airline can be 100% contract flying at unlimited growth, spamming frequency to win the S-curve. Separately, low labor cost persists "if the airline keeps growing" with no cost to hyper-growth.
**Why it matters.** Likely dominant strategy for the startup; it also removes the fleet game.
**Fix.** Regional capacity must touch a hub or focus city; provider supply limited to +8 aircraft-equivalents per airline per quarter; stage limits (turboprop ≤ 400 mi, regional jet ≤ 900 mi); publish the rate (target unit cost ~1.6–2.0× mainline CASM at the same stage). Add **growth strain**: ASM growth above 30%/yr costs reliability and morale progressively (the People Express lesson), which sets a real tension against "grow to keep costs young".

### P13. Bankruptcy and liquidation incentives
**What is wrong.** See 3.9.
**Why it matters.** Insolvency is the main drama generator in an airline sim; it should be a hard choice, not an exploit or a death sentence.
**Fix.** Dilution scaled to creditor losses (50–85%); with decade scoring (P4) the bankrupt player still has something to play for. Liquidation restart capital = 50% of the *smallest* surviving airline's equity, never the median. Chapter 11 debt cut applies to unsecured debt only; secured aircraft debt is cured or the aircraft is returned.

### P14. Systems that fail the brief's own "meaningful or cut" test
**What is wrong.**
- **Lounges** — the plan itself says "worth it at hubs, a waste at spokes". That is a rule, not a choice.
- **Marketing budget** — a slider with diminishing returns has one optimum, found once.
- **Maintenance programme** Lean/Standard/Premium — set once; "incident risk" is undefined.
- **Market research budget** — taxes information, contradicting the "readable numbers" pillar.
- **CRS** — first-mover, trunk-only, zero-sum fee transfer between friends for 14 years, large scope.
- **Fuel hedging in Historical mode** — players know 2008 and 2014; hedging is hindsight.
- **Decade trophies** like "Best Regional Network" — filler.
**Fix.** Fold lounges into hub status + service level (automatic). Replace the marketing slider with a per-route launch campaign only. Either give the maintenance programme numbers that make Lean genuinely tempting (−12% maintenance cost, −1.5 points dispatch, −8% resale, defined incident event) or cut it. Cut market research. Cut CRS or reduce it to a one-time 1981–84 event choice. Make **Shuffled the default** event mode and cap hedging at 50%.

### P15. Trades, gifting and co-management are unguarded; technical plan omits what a months-long campaign needs
**What is wrong (multiplayer).** Packages with cash allow gifting and fire-sales to a friend before quitting. Gate hoarding at a rival's hub is cheap under a 24-month / 50% rule. "Merge" appears in the permissions list and nowhere else. Any manager can ready the airline while another is mid-edit. No manager spending limits.
**What is wrong (technical).** No save-schema versioning or migration, though a campaign will span many deploys and balance patches. No snapshots or rollback. Full-state compressed JSON written every month. Full airline state pushed over WebSocket each turn. No plan for sourcing metro O&D, airport and aircraft data. No milestones for a scope of ~330 airports, ~70 types, 50 years of events and ~12 screens. Account security is one line.
**Fix.** Trades below 50% or above 200% of appraised value need host approval; assets of an airline that quits go to the docket. Use-or-lose at 12 months / 65% for gates at full airports. Either specify player mergers (all-share, both owners consent, 12-month integration cost) or delete the word. Per-member "still working" hold; optional manager spending cap. Persist an **append-only order log plus a snapshot every 12 game-months** (determinism then gives rollback, bug reproduction and host "rewind" for free); version the schema from day one; send diffs or per-screen fetches; draw the map on canvas once competitor layers are on. Milestones: (1) headless sim + harness + calibration, (2) single-player vertical slice, (3) lobby/turns/co-management, (4) markets, auctions, labor, (5) eras, alliances, polish.

---

## 5. Category notes not covered above

**Fit to brief (8.0).** Coverage is close to complete. Misreads and thin spots:
- "Hybrid" is implemented as a mid-size 1981 local-service starting package, not a hybrid business model. Whether turn time, utilisation and fare spread are free policies or locked archetype traits is unclear; if free, everyone picks 25-minute turns. A policy trade-off table is needed.
- "Banks" is a mode switch (P8).
- No ancillary/unbundling policy, so the post-2008 ultra-low-cost model — 20+ years of the timeline — cannot be played.
- "Good data visualisation" is addressed by list rather than design.

**Realism (7.8).** Dates check out: High Density Rule airports, LGA 1984 perimeter with Denver exemption, DCA 1,000 → 1,250 miles, Wright Amendment steps, ETOPS 1985/1988, Stage 3 end-1999, Open Skies years, Bermuda II at Heathrow, alliance founding years, commission caps, B-scales, co-brand 1987, FAR 117 in 2014. Naive or wrong:
- Cash auctions for route authorities and a 1981 slot auction (historically proceedings and scheduling committees; acceptable as a game simplification but say so).
- EAS minimum seat size "later ≥30/50" runs opposite to history (it went down to 8–9 seats).
- Operating leases in 1981 (P3).
- International demand from a gravity model and no stated foreign-flag share on bilateral routes (should be an explicit ~45–55% ROI presence).
- No mergers in an era defined by them; no growth strain; no pensions (fine to omit).
- Where realism hurts play: PATCO caps land on the already-insolvent trunk in month 8; the lone Canadian's regulated years; COVID as 12+ months of pressing Ready.

**UI / data visualisation (6.8).** Missing: an explicit "decision → chart" mapping; a competitor-comparison view per market; a time scrubber on the map; a cash-runway chart; the mechanism for "why" breakdowns (the sim must emit a per-route utility decomposition each month — this is an engine requirement, not a tooltip); a pending-orders panel; a colour-blind-safe palette for 10 liveries plus load-factor ramps; map performance plan.

**Technical (6.5).** CPU is not the risk: ~150 K connecting itineraries × 3 segments × ~8 spill iterations is a few million operations, well inside 1 s. Risks are persistence format, live migrations, data preparation and sheer scope.

---

## 6. Cut, missing, under-specified

**Cut (or automate):** CRS; marketing-budget slider; market-research budget; lounges as a separate decision; Tight banks as written; maintenance programme unless given real numbers; gameplay bonuses on trophies; first-come-first-served anywhere.

**Missing:**
- Explicit background-industry competitor (P1) and price elasticities
- Share-price formula and equity-issuance rules
- Growth-strain mechanic
- Mainline frequency deputy / standing rules; gate automation at unconstrained airports
- Ancillary/unbundling policy (2006+) and an ultra-low-cost path
- Revenue-management system as an investment
- Onboarding / first-turn guidance; pending-orders panel
- Defaults for every blocking decision; time bank; out-of-game notifications
- Host tools: pause, rewind to snapshot, kick, compensate
- Trade fairness guard; rules for assets of quitting players
- Player mergers (specify or delete)
- Save versioning, snapshots, data pipeline, milestones
- Goodwill on route sales (buyer skips the 60% ramp) so routes at unconstrained airports are worth selling

**Under-specified to the point of guessing:**
- How h(N) is applied and how it relates to the outside option; what "world size" changes
- Starting debt coupon and amortisation; revolver size; tax treatment
- Lease-rate formula; residual-value curves; cycle-index effect on prices
- Share price; whether score is absolute or indexed
- Fare limits before 1983; what the pricing deputy optimises
- Whether archetype traits are policies; what triggers "restructuring"; LCC cost-creep rate
- Departures per gate outside hubs; all station/hub fixed costs; terminal-expansion cost
- Where connection quality enters the model
- Morale effects; strike probability; profit-sharing morale value
- Auction format (sealed vs rounds), reserve prices, tie-breaks
- Slots for starting networks
- Regional block-hour rates; subsidiary overhead
- Alliance dues and feed size; seat allocation when players < 3
- Maintenance "incident"
- What deputies do for an absent player facing a labor proposal or auction
- Concurrency rules for co-managers
- Foreign-carrier competition on international routes

---

## 7. The three changes that would raise the overall score most

1. **Re-anchor demand to an explicit Rest-of-Industry competitor and publish the elasticities (P1, P11).** Removes the 15× demand-to-capacity early game, makes fares meaningful, keeps the map intact at low player counts, and gives auctions a second bidder. Balance 5.0 → ~6.5; fun and realism both rise.
2. **Write the finance spec and prove it in the harness before any UI (P2, P3, P4, P7, P13).** Equal founders' equity with indexed score, legacy-coupon trunk debt, rate-linked lease factor, defined share price, relative labor deals, sane bankruptcy/restart terms, and the ±25%-by-1990 archetype acceptance test. This is what turns the precise-looking tables into ones that have been checked.
3. **Restructure pacing and scoring around 612 turns with 10 humans (P5, P6, P4).** Quarterly docket with sealed second-price proxy bids, month-end resolution for everything contested, default answers and a time bank, and decade-scored standings so each decade is a fresh race.

With those three done and the dominated options from P8/P14 cleaned up, I would expect this plan to score in the high 7s and be ready to build.
