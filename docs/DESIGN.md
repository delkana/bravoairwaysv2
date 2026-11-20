# Bravo Airways v2 — Game Design Plan (rev 3)

Multiplayer airline management sim. 1–10+ human airlines (no AI airlines), US and Canadian carriers,
January 1981 → December 2031, one turn = one month (612 turns). One Node service (GitHub → Railway).

**How it is played.** A persistent online world: **the month advances automatically every 2 real
hours** (12 months a day; a decade in ten days; the campaign in ~51 days). Players check in for a
few minutes when they like. A **test mode** replaces the clock with an **End turn** button.

Rev 3 responds to outside reviews #1 and #2 (docs/reviews/). Main changes from rev 2: every
deadline is now sized in *real hours* through one "decision window"; the docket is annual on a
clock; the score cannot be engineered (no dividends/buybacks, floors, split decade points); fare
response is linear so monopolies have an interior optimum and the industry re-enters gouged
markets; hubs work at low player counts; policies have a stated cost on every row; the union asks
for something; leases are priced on the real rate; revenue-management level and other no-brainers
are automated; the unattended airline has fleet, growth and solvency deputies.

---

## 1. Design pillars

1. **Real airline levers, no busywork.** Systems with no real trade-off are automated or cut.
2. **Shared, contested world.** Demand comes from metros, not airports; gates, slots, rights, EAS
   contracts and used aircraft are scarce and contested by humans.
3. **History as the map.** Nominal dollars; regulation, technology and shocks change the right
   answer.
4. **The airline runs itself well when you are asleep.** Standing rules and deputies are
   first-class; nothing contested or irreversible resolves in less than a real day.
5. **Readable numbers.** Every outcome has a breakdown; every formula here is in the in-game
   handbook.

---

## 2. Game structure

### 2.1 Lobby and founding phase
- Account = username + password (scrypt-hashed). Join a game by code.
- Host settings: years (default 1981–2031; presets 1981–2001, 1995–2031), event mode, turn mode,
  month length (default 2 h), decision window, late join, trade approval, Discord webhook.
- **Founding phase**: the game sits in the lobby (date frozen at the start month) while players
  found airlines and edit their drafted networks. The host starts the clock when ready; anyone who
  founds later is a late joiner (§5).
- **Event mode**: *Echoes* (default: real shocks shifted ±24 months, ±30% magnitude; fuel follows
  history with a random walk), *Historical*, *Calm*. Regulation/technology dates are always
  historical.

### 2.2 The clock and the decision window
- **Clock mode**: month advances every 2 h (host: 15 min–24 h, pause, advance now). The clock
  survives restarts; after downtime one overdue month runs and the countdown restarts.
- **Test mode**: no clock; **End turn** (and End turn ×12) advances on demand — host, or anyone if
  the host allows. Switchable at any time.
- **Decision window W** — one setting that sizes every deadline: default **12 game months (= 24
  real hours) in clock mode**, 3 months in test mode. Rule: *nothing contested or irreversible
  resolves in less than W.*

| Thing | Resolves |
|---|---|
| Docket auctions (slots, rights, EAS, alliance seats, scarce gates) | **Annual docket** each December in clock mode (once per real day, at the same wall-clock time; host picks the phase); quarterly in test mode. Lots are visible a full window ahead. Standing bids allowed. |
| Used aircraft | A listing accepts offers for at least W/2 months before any offer can win; then the best offer ≥ ask wins at month end. **Standing buy orders** ("up to 3 × 737-200, ≤12 years, ≤ $4.0M") bid automatically. |
| Gates at constrained airports | Granted at month end while ≥25% of the pool is free; once scarce, requests go to the docket and are allocated smallest-holder-first. |
| Labor offer | Default (*Split*) signed after W months. |
| Insolvency → bankruptcy | After W months below the credit limit, with the solvency deputy acting first. |
| Slot / gate use-or-lose | 1.5 × W months under the threshold. |
| Trade offers between players | Expire after W months. |
| Lease expiry, EAS renewal | Handled by deputies (renew if in use / if still profitable). |

- Orders are queued and editable until the month runs; a **Pending orders** panel lists exactly
  what will happen at month end. There is no advantage to being online at a particular minute.
- **Away handling**: an airline with no human action for 24 game months switches to the
  Chief-of-staff preset (§13). After 36 more the host is prompted to keep it as a caretaker
  airline, hand it to another player, or wind it up. A player can set "holiday" explicitly.
- **Check-in digest**: on login, "while you were away": months elapsed, P&L and cash trend, what
  the deputies did, decisions taken by default, docket results, rivals' moves, and what needs you.
- Player counts for world scaling use airlines active in the last 60 months and move by at most
  0.25 per year.
- Optional Discord webhook: daily digest (year-end results, docket, strikes, bankruptcies, decade
  standings).
- Host tools: pause, interval, advance now, caretaker/kick, rewind to any January snapshot.
  Engine patches are applied only at January boundaries.

### 2.3 Co-managed airlines
Owner + Managers (all actions except dissolve/kick/equity) + Observers; join by invite code. The
server is authoritative and applies orders in arrival order; every order shows its author in the
Pending panel and the activity log, and any manager can revert a pending order. A multi-person
airline's only edge is coverage, which the decision window neutralises.

### 2.4 Score — decade standings on a stake index
- **Equity value** = max(0.35 × book equity, 0.5 × book equity + 0.5 × 7 × average annual net
  income over the trailing 60 months), min $1M (1981 dollars, CPI-scaled). No dividends or
  buybacks exist; equity can be issued (≤20% of shares a year at −10%), which dilutes founders.
- **Stake index** = founders' share of equity value, indexed to **100 at founding** — so a
  startup and a trunk are compared on what they made of what they were given.
- **Decades** (1981–90, 1991–2000, 2001–10, 2011–20, 2021–31), endpoints averaged over 24 months.
  Each decade awards two rankings on a flat curve (10/8/6/5/4/3/2/1/1/1), half weight each:
  *growth* of the stake index within the decade, measured from max(own start, 50% of the field
  median) so collapsing before a boundary buys nothing; and *level* of the stake index at decade
  end. Champion = most points; final index breaks ties.
- The index carries through bankruptcy and restart (a restarted airline continues its old index
  from the value of the new capital). A late joiner's first decade is capped at 5 points.
- Solo play: an "Industry index" benchmark line.
- Decade awards (Most Profitable, Largest, Best Service, Best On-time) are cosmetic.

### 2.5 Failure is not elimination
- **Chapter 11 / CCAA** after W months insolvent: unsecured debt cut 50%, leases rejectable
  penalty-free for 12 months, wage indices reset to max(0.70, −20%), founders diluted 50–85% in
  proportion to creditor losses, reputation −15, no new orders for 12 months, debtor-in-possession
  loan at base + 6%.
- Second insolvency within 36 months → liquidation at the docket. The player may found a Startup
  with capital = 50% of the smallest survivor's equity (min standard). The stake index continues.

---

## 3. The world

### 3.1 Airports and metros
- 331 airports: 204 US (large/medium/small hubs, 45 EAS towns, Alaska, Hawaii, PR/USVI/Guam),
  36 Canada, 91 international. Coordinates from OpenFlights; sizes are 2019 O&D estimates.
- Airports belong to **metro catchments** (NYC: JFK/LGA/EWR/HPN/ISP/SWF; LA: LAX/BUR/SNA/ONT/LGB;
  SFO/OAK/SJC; ORD/MDW; DCA/IAD/BWI; DFW/DAL; IAH/HOU; MIA/FLL/PBI; BOS/PVD/MHT; YYZ/YTZ/YHM;
  LHR/LGW; NRT/HND …). Demand is metro-to-metro; every airport in the metro competes with a
  catchment weight and a business-access factor (DCA 1.3, LGA 1.25, IAD 0.85, ISP 0.6).
- Per airport: cost level 0.5–2.0, runway class, gates, slot status, special rules.

### 3.2 Gates — explicit only where they bind
- **Constrained airports** (~40: US/Canadian large hubs, slot airports, close-in secondaries DAL,
  MDW, SNA, BUR, LGB, HOU, OAK, YTZ) have a finite pool = real gates × capScale for that country.
  Requests per §2.2. An airline may hold ≤125% of what its filed schedule needs (+2); use-or-lose
  under 65% use. Pools only grow. Full airports change hands by trade.
- **Elsewhere** gates are automatic: rent is charged for what the schedule needs.
- Productivity: 8 departures per gate per day (hubs per §6.3); widebody ×1.5, regional ×0.5.
  Rent $30K/gate-month × cost level (2020 dollars; **all constants in this document are 2020
  dollars scaled by CPI unless marked "1981 dollars"**).

### 3.3 Slots and special rules
- Slot airports: ORD (to 2002), LGA, JFK, DCA, EWR (2008–2016). 1 slot = 1 daily departure. Pool =
  5 × the airport's gate pool. Founding networks receive grandfathered slots, capped at 24 per
  airport and 40 in total per airline; the rest go to the docket. Tradable. Use-or-lose below 80%.
- Perimeters: LGA 1,500 mi from 1984 (Denver exempt); DCA 1,000 → 1,250 mi (1986). Wright
  Amendment at DAL until 2014. YTZ turboprops only. Runway classes restrict aircraft.
- Cabotage: no domestic flying in the other country; international routes start at home.

### 3.4 International rights
- A foreign airport needs **bilateral rights** until its country's Open Skies year for your flag
  (NL 1992, DE 1996, FR 2002, EU/UK 2008, JP 2010, US–Canada 1995; China never; LHR/NRT/HND stay
  capped all game). 1 right = 1 daily round trip from any home gateway.
- Supply per airport and flag = 70% of the daily flights the flag's accessible market justifies
  (min 1), growing with traffic; new rights go to the docket. Tradable; worthless at Open Skies.
- ETOPS: twins fly oceanic routes from 1985 and only once the type is approved.
- Stated simplification: real route cases were beauty contests, not auctions.

### 3.5 Essential Air Service
- 45 US and 8 northern Canadian communities with no Rest-of-Industry service. 2-year subsidy
  contracts: ≥12 weekly round trips to a medium/large hub. Reverse sealed bid (lowest subsidy,
  paid the second-lowest ask); ceiling = modelled cost − revenue + 5% for a 19-seat turboprop. No
  phantom bidder: an unbid town stays unserved. Renewal goes back to the docket; the incumbent's
  deputy re-bids at its current subsidy if the route covers its costs.
- Missing the service level forfeits the subsidy plus three months' penalty; three misses end it.

---

## 4. Demand model

### 4.1 Market size
- Metro size (≈2019 O&D), growth profile (1981 share per metro), business and leisure indices,
  seasonality type (sun / summer / ski / business / flat).
- Metro-pair demand: gravity (size × size × (distance + 250)^−0.72, driving suppresses trips under
  ~400 mi, US–Canada border factor 0.3, affinity table), balanced so each metro's total equals its
  size. Business share 5–70%. Premium-cabin demand 5% (short) to 25% (long haul) of business.
- Monthly: × regional traffic index × seasonality × events.
- Market-level price response: market × (share-weighted average fare ÷ reference)^ε, ε = −1.2
  leisure / −0.5 business, clamped 0.6–1.8×.

### 4.2 Rest of Industry (ROI) — the anchor
Every market between non-EAS metros contains a non-player competitor (all unmodelled airlines;
foreign flags on international routes):
- Frequency = real demand ÷ 95 passengers per flight (min 3/week), fare 1.0× reference (matches
  the cheapest player nonstop down to 0.85×), reputation 50, service 3, unlimited seats; thin
  markets (< 2 daily flights' worth) carry the connection penalty.
- **Strength r** multiplies ROI's attractiveness in a metro-pair market (r is stored per market;
  connecting passengers count in the market they travel in, not on the segments they use).
  Each month r moves 1/24 toward r* = max(floor, 1 − player passengers ÷ (0.8 × real demand),
  re-entry), where **re-entry** = (average player fare − 1.25) ÷ 0.5, capped at 0.6: gouge a
  market and the industry comes back. Founding networks start at their target, not at 1.
- **Floor** = 1 − h, where h = min(1, 0.18 + 0.09 × N) for US markets and min(1, 0.35 + 0.22 × N)
  for Canadian ones (N = airlines of that flag); **doubled h on markets touching any player's hub
  metro**, so a solo player can still build a real hub (floor 0.46 instead of 0.73).
  International markets never fall below 0.40 (foreign flag carriers).
- Result: 2 of 15 daily flights earn roughly a frequency share; 1981 load factors of ~58–62%
  emerge at reference fares.

### 4.3 Passenger choice
Nested logit (airline nest 0.65) over nonstops and one-stops on one airline or partners, plus ROI
and a small "don't fly" option.
- **Fare enters linearly**: utility −β × (fare ÷ reference), β = 3.0 leisure / 1.25 business. Own
  elasticity is β × price × (1 − share), so it rises with price: a 50%-share carrier's best
  business fare is ≈1.6× reference — an interior optimum, not the cap. Fares are bounded 0.4–2.5×
  (US domestic 0.5–1.3× until 1983; Canada domestic 0.85–1.15× until 1988; with rights 0.7–1.4×).
- Frequency exponent 0.95 leisure / 1.15 business; connection penalty and elapsed time; airport
  access; reputation; service; on-time; loyalty pull; new-route ramp (60%→100% over 4 months,
  skipped on purchased routes).
- Reference fare = distance curve × real-yield history × CPI × (1 + 0.15 × fuel gap vs trend).
- Capacity: sustainable monthly load factor rises with the era's revenue-management technology
  (74% → 80% in 1985 → 86% in 1995 → 91% in 2010; automatic, no purchase) and so does the share of
  seats protected for business. Spill: 55% recaptured by other itineraries with seats.

### 4.4 Belly cargo
Automatic revenue on widebodies/long haul.

---

## 5. Founding an airline

Pick flag, home airport, name, code, colour and a **founding archetype**. Amounts are **nominal
1981 dollars** (scaled for later start years). Stake index 100 for all.

| | Trunk carrier | Local-service carrier | Startup |
|---|---|---|---|
| Fleet | 20 × 727-200, 8 × DC-9-30, 4 × DC-10-10, 2 × DC-10-30 (owned) | 10 × DC-9-30, 6 × 737-200 (owned) | 3 × 737-200 (leased) |
| Network | banked hub (6 banks), 20 gates, auto-drafted routes tuned by the demand model | rolling hub, 8 gates | focus city, 2 gates |
| Cash / revolver | $80M / $60M | $25M / $20M | $18M / $5M |
| Debt | legacy notes 85% of fleet value (≤$280M), fixed 9.5%, 15 yr | 80% of fleet value (≤$60M), 11% | none |
| Wage index | 1.15 union | 1.03 union | 0.74 non-union |
| Policies | standard turns, fenced fares, service 3 | quick turns, semi-restricted, service 3 | fast turns, simple fares, service 2, dense cabins |
| Reputation | 60 | 50 | 42 |

Canadian packages are 60% of the fleet and debt (the home market is a tenth the size) and include
two transborder rights. Above 10 players, fleets and capital scale by 10/N.

**Policies are choices, each with a price** (changing fare structure or turn policy later triggers
a 12-month restructuring: 3% of revenue, morale −8):

| Policy | Option | You get | You pay |
|---|---|---|---|
| Turn time | Standard 45 min | on-time +1 pt; any service level | 12.6 h operating day |
| | Quick 37 min | 13.2 h day | service level ≤ 4 |
| | Fast 27 min | 14.2 h day (≈ +12% aircraft productivity) | on-time −1.2 pt; service ≤ 3; connections −20% (bags miss); ground labor +6% |
| Fare structure | Fenced | business pays 1.6× reference; full connections | distribution cost ×1.0 |
| | Semi-restricted | wins some business on price | business fare ×0.84; connection appeal −15%; distribution ×0.9 |
| | Simple | wins business and leisure on price; distribution ×0.6 | business fare ×0.66; leisure ×0.93; connection appeal −45% |
| Cabin | Dense / Standard / Premium-heavy | seats vs premium revenue | reconfiguration 1.2% of new price per aircraft |
| Hub banks | §6.3 | connectivity | gates, aircraft time, labor |

- Wage index drifts +1%/yr toward 1.0 unless capacity grows >8%/yr; union drives above 25 aircraft.
- **Growth strain**: capacity growth above 30%/yr costs on-time (−1 pt per 10% excess) and morale;
  regional capacity counts.
- Acceptance tests (headless harness, deputies as strategies): 1990 and 2000 stake index within
  ±25% across archetypes and flags; trunk Chapter 11 by 1985 in 5–25% of runs; 1981–83 industry
  margin −6%…+3%; a late (1995) founder reaches the field median index within 15 years in ≥30% of
  runs.
- Late joiners: Startup with capital = 50% of the smallest airline's equity (min standard).

---

## 6. Network and scheduling

### 6.1 Routes
- A route = airport pair + one or more **fleet lines** (model × weekly frequency) + pricing.
- **Route Planner** (what-if): runs the real demand model with the change applied and shows demand
  by segment, ROI and competitor fares/frequencies, share, load factor, route profit, the change
  in *network* profit (connections and cannibalisation included) and fleet-pool impact.

### 6.2 Fleet pools instead of tail scheduling
- Aircraft of one model form a pool of hours; a line uses frequency × (block + turn) cycle time.
- **Spare ratio** is the one number: above 92% utilisation completion and on-time fall.
- Standing rules: **load-factor rule** (add a daily flight where demand is being turned away and
  the route is profitable; cut one where the route loses money below break-even load; never
  touches EAS minimums), **seasonal flex** (±30% frequency following demand; exempt from severance),
  per-route opt-out. Bulk re-fleet and an optimiser with profit delta.

### 6.3 Stations, hubs and banks
- **Station** ($22K/month), **Focus city** ($140K; connections at 0.5, rolling), **Hub** ($520K).
- Hub **banks per day**:
  - *Rolling*: 9 departures per gate-day; daily connections between two spokes = 0.65 × min(f₁, f₂),
    +0.9 h average layover.
  - *3–6 banks*: B departures per gate-day; a spoke flown f times a day is in f of the B banks;
    daily connections = min(f₁, f₂) if the larger ≥ B, else min(f₁, f₂, f₁·f₂/B). Aircraft wait for
    the bank (+15 min turn at the hub); station labor +10% (+15% at 3–4 banks).
  - 3 banks: every spoke meets every spoke, at 3 departures per gate. 6 banks: twice the gate
    productivity, thin spokes miss each other. Rolling: most gate-efficient, weakest connections.
    The hub screen previews connectivity % and gates needed for each setting.

### 6.4 Trades and the docket
- **Player trades**: bundles of gates, slots, rights, EAS contracts, aircraft and cash; a **route
  sale** transfers what the route needs plus goodwill (no ramp-up; 50% of loyalty pull). Cash may
  move only as part of a trade with assets on the other side; with the host's guard on, trades
  outside 50–200% of appraised value need approval.
- **Docket** (§2.2): sealed bids, multi-unit uniform price (winners pay the highest losing bid, or
  the reserve = 60% of appraised value), seeded tie-break; a phantom **industry bidder** bids
  70–110% of appraised for up to half the slots/rights so thin games do not hand out assets free.
- Appraised value shown for everything (slot ≈ 30 months × 11% margin on a typical departure's
  revenue, floor at reserve; right likewise).

### 6.5 Regional flying — hassle-free
- Add a **regional fleet line** by seat class (19 / 34 / 50 / 76); the era's best type flies it.
  All-in rate per block hour (2020 dollars: 19-seat ≈ $1,200, 34 ≈ $1,850, 50 turboprop ≈ $2,300,
  50 jet ≈ $2,750, 76 jet ≈ $3,500) + fuel; you keep the revenue. 76-seaters exist from 1989.
- Brakes: must touch your hub or focus city; stage limits (300 / 450 / 500 turboprop, 1,100 jet /
  1,400 mi); +8 aircraft-equivalents per quarter; pilot scope clause (§9).
- **Contract** vs **Wholly-owned** ($12M setup + $260K/month, rate −12%; pays above ≈25
  aircraft-equivalents; shares your labor relations).

---

## 7. Fleet

### 7.1 Aircraft
- 85 mainline and 27 regional types with real seats, range, speed, fuel burn, engines, cockpit
  crew, runway class, noise stage, ETOPS, production years, price.
- Weak types are cheap, not buffed: manufacturers discount unwanted types; used value = age curve
  × desirability (fuel per seat vs the era's best × real fuel price, 3-crew, Stage 2 deadline,
  months to heavy check) × market cycle (0.6–1.3; real failures dump aircraft).

### 7.2 Four channels

| Channel | Cash | Monthly | Notes |
|---|---|---|---|
| New order | 15% deposit, 85% at delivery (cash or 12-yr loan at base + spread) | — | queue 12–36 months by manufacturer backlog; same-month orders share the queue pro rata; launch −20%; volume −4…−14% |
| Buy used | winning offer (cash, or loan for 75% of appraisal over 8 yr) | — | §2.2 timing; asks ±10% of appraisal |
| Operating lease | 3-month deposit | **value × [(real base rate, min 1%, + credit spread + 1.5%) ÷ 12 + 0.5%]**, fixed at signing: ≈1.4% in 1981, ≈1.0% in 2003; 3-yr term +10%, 8–10 yr −8% | early return = 6 months rent; lessors place at most 4 aircraft per airline per year in 1981, +2 each year, unlimited from 1990 |
| Sale-leaseback | +90% of value | lease as above, 5-yr minimum | counts against the lessor quota and as debt for the credit rating |

- Refinancing: borrow against unencumbered aircraft up to 60% of appraisal at base + spread, 2% fee.
- Idle cash earns base rate − 2%.
- Each aircraft **family** beyond the first costs $120K/month, and a family of fewer than five
  aircraft pays +25% maintenance (no spares pooling) — commonality scales.
- Players may list aircraft at their own price or sell to dealers at 88%.

### 7.3 Maintenance — three decisions, no scheduling
1. **Programme**: Lean (cost −14%, on-time −3 pts, incident risk ×2.4, resale −7%) / Standard /
   Premium (+14%, +2 pts, ×0.5, +5%). An **incident** is a regulator finding: a fine of $2–8M and
   reputation −5; base chance ≈1.4% a year for a large Standard-programme fleet, rising with fleet
   age.
2. **Heavy check** every 6–8 years: 4.5% of new price, one month out of the pool; per-aircraft
   "sell/return instead" flag.
3. **Stage 3** (US 2000, Canada 2002): hush-kit (6% of new price, +3% fuel) or retire.

---

## 8. Pricing and commercial

### 8.1 Pricing
- **Pricing deputy** (default): each month, per route, it moves fares toward the revenue-maximising
  point it can observe — raises when demand is being turned away, lowers when seats are empty
  below break-even load, and otherwise tracks an anchor set by the airline's stance (Undercut /
  Match / Premium) and by how much of the market the industry still holds.
- Manual per route or bulk; leisure and business separately.
- **Ancillaries** (from 2008): Bundled / Bag fees (+$9 per passenger, service −0.3) / Unbundled
  (+$24, service −1.0, fares look 12% lower to leisure).

### 8.2 Programmes
- **Frequent-flyer programme** (from May 1981): Low / Medium / High = 0.8 / 1.8 / 3.2% of revenue;
  loyalty pull scales with your share of the passenger's home metro; awards displace 2 / 4 / 7% of
  seats.
- **Co-brand card** (from 1987): deals every 5–7 years — bonus now with a lower rate, or no bonus
  with a higher rate. Needs Medium+ generosity.
- **Lounge programme**: None / Hubs / Hubs + focus cities. $90K/month per lounge; +7% business
  attractiveness there; +15% card income per tier; required for alliances.
- **Service level** 1–5 and **premium cabin generation** (widebodies).
- **Fuel hedging** (from 1989): up to 50% of the next 12 months at spot + 4%.

### 8.3 Codeshares and alliances
- **Codeshare** between two players: cross-airline connections at 0.85; revenue by √distance.
- **Alliances** (Star 1997, oneworld 1999, SkyTeam 2000) differ by their foreign hubs — the choice
  is which gateways get +32% beyond-gateway demand. Seats per alliance = ceil(N/4), so with four
  or more airlines not everyone gets their first choice; entry by docket bid; dues $350K/month;
  needs service ≥3 and a lounge programme. Exit = 12 months' dues and lockout.

---

## 9. People

Groups: **Pilots** and **Cabin & Ground**: wage index (1.0 = industry average), morale 0–100,
contract date, union status.

- **Morale target** = 56 + 110 × (wage index − norm) + 5 if profit sharing + 4 if growing >5%/yr
  − 8 if shrinking − 10 for 3 years after bankruptcy − strain; norm = 1.0 union, 0.78 non-union.
  Morale moves 8% of the gap each month. Effects: 10 points of Cabin & Ground morale = ±1.5%
  attractiveness and ±2 reputation target; 10 points of pilot morale = ±1.5 pts on-time.
- **The union asks.** When a contract becomes amendable the union's ask = 2% + 0.6 × trailing
  12-month net margin + 0.5 × (1 − wage index), clamped 0–15%, minus 2 pts if profit sharing is
  in the contract. Choose:
  - *Meet*: the full ask, 5 years, morale +10.
  - *Split* (default after W): half the ask, 4 years, morale +0.
  - *Trade*: half the ask + 2% for one scope step or one productivity step (5% fewer crew hours;
    max three steps ever), morale +3.
  - *Hold*: no deal. Nominal wages freeze (the index falls with inflation — real savings every
    month), morale −1.5/month, and the strike clock runs.
  - *Concessions* (−10%, only after four losing quarters; morale −12).
  - Profit sharing (10% of pre-tax profit) can be added or removed only when signing.
- **Strike**: after a contract has been on Hold for W months (min 6) there is a 2-month cooling-off
  warning, then monthly probability 0.15 × max(0, (50 − morale)/50). Pilots: all flying stops;
  Cabin & Ground: 60% stops. 1–3 months; settles at the full ask; reputation −6.
- **Scope clause**: (0) ≤50 seats, 20% of block hours; (1) ≤50, 35%; (2) ≤76, 45%; (3) ≤76, 65%.
- Capacity cuts (filed schedule down >6% in a month; seasonal flex exempt) pay severance.

---

## 10. Finance

- Nominal dollars, real CPI, historical base rates and fuel.
- Costs: fuel; cockpit and cabin crew; maintenance; airport; ownership; passenger service;
  distribution (≈9–12.5% of revenue to the mid-1990s, ~3% after 2010); stations and hubs;
  families; overhead 4.5% of revenue + fixed.
- Debt: secured loans, revolver (≥ archetype base, up to 90% of a month's revenue), credit rating
  from leverage (incl. 7× lease rent) → spread 1–8 pts. Tax 30% with loss carry-forward.
- Equity issuance only (≤20%/yr at −10%).
- Statements: P&L, balance sheet, cash flow; RASM / CASM / yield / load factor / break-even load;
  route contribution and fully-allocated views; cash-runway projection.

---

## 11. Era and events

- Regulation: US fare freedom 1983; Canada 1988; transborder Open Skies 1995; Open Skies by country.
- Operations/technology: PATCO strike 1981 (caps at 22 airports), ETOPS, Stage 3, internet
  distribution, alliances, post-2001 security fees, 737 MAX grounding.
- Shocks (jittered in Echoes): 1981–82, 1986 fuel, 1990–91, 2001, SARS, 2008, 2020, 2022 fuel.
- A handful of local events with real stakes (Olympics, expos, major hurricanes).
- 2026–2031: random shocks of historical frequency. News states every numeric effect.

---

## 12. Balancing for player count

- ROI floors per flag (§4.2) with the hub exception; host may fix world size.
- capScale per flag = min(1, 0.16 + 0.085 × N_flag) sizes gate pools, slots, rights and EAS on
  offer; pools only grow.
- Reserve prices and the industry bidder keep assets priced at low N.
- No rubber bands: decade scoring, seniority cost creep, growth strain, use-or-lose, cheap fresh
  starts.

---

## 13. Management aids and deputies

Deputies are also the scripted strategies of the balance harness, so they are built first.
- **Pricing**, **load-factor rule**, **seasonal flex**, **lease renewal**, **labor default**.
- **Growth deputy**: when the fleet has spare hours (a delivery arrived, a route was cut) it
  applies the best advisor suggestions above a chosen monthly-profit threshold — the deployment
  plan for new aircraft.
- **Fleet deputy**: sells or returns aircraft flagged at heavy check; hush-kits Stage 2 aircraft
  still earning their keep six months before the deadline.
- **Solvency deputy**: when cash runway < 6 months it draws the revolver, cuts routes losing money
  after ownership cost, then sells-and-leases-back the youngest owned aircraft.
- **Chief of staff** preset = all of the above; it runs away/holiday airlines.
- **Network advisor**: ranked suggestions with profit delta and one-click apply.
- **Inbox** with deadlines and defaults; **Pending orders**; bulk tools; first-turn checklist;
  handbook; a practice sandbox (solo test-mode game) from the lobby.

---

## 14. Interface and data visualisation

Responsive single-page app (desktop first; the check-in flow is usable on a phone), dark/light.

**The check-in screen is the home page** (wireframe, top to bottom):
1. Header strip: date · countdown to next month · cash · stake index (with rank) · inbox count.
2. *While you were away* card: months elapsed; revenue/profit/cash sparkline for that span;
   bullets — "deputies added 4 flights, cut 2", "pilots signed Split by default", "docket: won 3
   LGA slots", "Maple Air opened YYZ–LAX against you".
3. *Needs you* list: decisions with deadlines shown in real hours ("Pilot contract — default in
   14 h"), each with inline choices.
4. *Suggested moves*: top advisor items with profit delta and Apply.
5. KPI tiles with 24-month sparklines (revenue, profit, load factor, yield, RASM vs CASM, cash
   runway, on-time, reputation) and the month's P&L waterfall.

**Route panel** (wireframe): header (pair, distance, aircraft lines, frequency editor); left —
demand by segment bars, local vs connecting, load factor and profit history; right — "who flies
this market" table (you, each rival, Rest of Industry: frequency, fares, share) and the **why
breakdown**: the choice-model terms for your itinerary vs the leader's (fare, frequency, loyalty,
service, on-time, airport access) as a signed bar chart. This decomposition is an engine output.

**Hub screen** (wireframe): bank chart (departures per bank vs gates), banks-per-day selector with
live connectivity % and gates-needed preview, top connecting flows, gates/slots held.

Other screens: **Map** (canvas; arcs by load factor or profit; layers for rivals, ROI strength,
under-served demand, gate/slot ownership); **Routes** table (sparklines, multi-select, bulk edit);
**Fleet** (pool utilisation, aircraft list, order timeline, market with a cost-per-seat-mile
comparison at today's fuel price, standing buy orders); **Markets** explorer with a seasonality
heatmap; **Commercial**; **People**; **Finance** (statements, stacked costs, debt schedule, cash
runway); **Industry** (decade standings, stake-index chart, rival benchmarking table on unit
metrics, docket, trades, news); **Game** (members, settings, chat, activity log, handbook).

---

## 15. Technical plan

- Node ≥ 22, Express + WebSocket; no client build step (ES modules + Preact/htm, canvas map, SVG
  charts).
- Pure deterministic engine (seeded RNG) runs headless: < 1 s per month with 10 large airlines
  (first runs: 4 airlines ≈ 15 ms). Planner what-ifs reuse the same pass (tens of ms).
- Persistence: versioned save schema; full state as compressed JSON each month (Postgres when
  `DATABASE_URL` is set, else `DATA_DIR`); January snapshots for rewind; activity log.
- Data pipeline: `tools/build_airports.mjs` (OpenFlights join + validation), hand-authored
  aircraft and history tables with validators.
- **Milestones**: (1) data, engine, deputies and balance harness passing the §5 tests, plus a
  ten-airline soak test on a one-minute clock; (2) server, lobby, clock, persistence; (3) check-in
  screen, routes, fleet, map; (4) commercial/people/finance/industry; (5) docket, trades,
  standing orders; (6) outside play-review and tuning.

---

## 16. Deliberately not included

Tail scheduling, crew rostering, departure times, freighters, catering/handling contracts,
individual hiring, AI airlines, mergers and takeovers, dividends and buybacks, CRS ownership,
marketing sliders, market-research budgets, per-airport lounges, revenue-management purchases,
A/B/C checks, airport ownership.
