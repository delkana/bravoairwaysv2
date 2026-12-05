# Bravo Airways v2 — Game Design Plan (rev 4)

Multiplayer airline management sim. 1–10+ human airlines (no AI airlines), US and Canadian carriers,
January 1981 → December 2031, one turn = one month (612 turns). One Node service (GitHub → Railway).

**How it is played.** A persistent online world: the month advances automatically every 2 real hours
(12 months a day; the campaign in ~51 days), played in short check-ins. A **test mode** replaces the
clock with an **End turn** button.

**Rev 4** follows outside review #3 and five instructions from the client given during the build:
1. **Individual tails are scheduled** — each aircraft has a base, a first departure, operating days and
   a route chain — with tools (auto-assign, align-to-banks) so it is not a chore.
2. **Founding gives a company and aircraft only**; the player picks hubs and builds routes. Each
   airline type has several **starting-fleet presets**.
3. **Cabins are seat maps** (First / Business / Premium Economy / Economy) on real floor area.
4. **Decisions are numbers and things you build, not tiers with bonuses**: turn minutes, fare
   restrictions, product components, spend levels, lounge sizes, numeric labor offers.
5. **The Rest of Industry shrinks as the players grow**, and can vanish.

The engine exists (`server/sim`) and this document describes it as built; §15 says what is and is
not yet calibrated.

**Changes after outside review #4** (the first review that ran the engine; 6.9/10):
- Bugs fixed: trade quantities and bids are coerced and bounded; advisor suggestions apply real
  actions; premium-cabin revenue respects the fare band; a maintenance finding grounds the oldest
  third of a type (spares can cover) instead of the whole type; a rejected timetable edit creates
  nothing; rate limits see the real client address; a failed month rolls the game back.
- **The economy now spans the half-century**: a productivity index on non-fuel unit costs (1.00 in
  1981 → 0.91 in 2000 → 0.62 in 2010 → 0.56 in 2031, with the post-2001 restructuring step) lets
  real fares halve without bankrupting everyone. Idle cash earns base − 4.5%.
- **Levers that had one right answer now bite**: bag fees look like a price rise to leisure *and*
  business travellers and were resented before ~2008 (×2.6 until 2004); tight-pitch cabins and
  flights with no premium cabin lose travellers (business most); maintenance under-spend costs
  6 pts of punctuality at 80%, cancels flights and multiplies finding risk ×4; cabin-crew benefit
  is concave; widebody turn time now counts for punctuality.
- **Labor**: the union's bottom line carries a hidden per-round component and is no longer shown;
  a rejection costs morale and yields only a rounded hint; a productivity step costs 4.5 pts;
  profit sharing buys twice the wage restraint; unattended negotiators overpay by a point.
- **Scheduling tools**: unbanked stations now get first departures spread through the day (a
  rolling default, so banks are a choice); *Align* sizes its waves to the traffic and has an
  **undo**; **Move timetable** hands a tail's whole rotation to another aircraft of any type that
  can fly it (fleet replacement in one click).
- **Advisor**: new-route ideas are scored with the real planner (network profit change) and only
  profitable ones are offered or auto-applied by the growth deputy.
- **Founding**: established carriers get far larger grandfathered slot allowances (so a hub at a
  slot airport is viable); founding grants cannot be resold during the founding period.
- An engine test suite (`npm test`) covers rules, founding, timetables, input validation, a
  three-airline three-year run and labor.

**Changes after outside review #5** (the first review of the whole game, played in a browser;
7.5/10 overall, UI as built 8.0):
- Bugs fixed: loans on used aircraft are sized to appraisal and the buyer must fund the rest
  (player listings are capped at 1.5× appraisal); invalid numbers are rejected at the action
  boundary; the Home screen's "Needs you" now lists the shortages the next month will really hit
  (slots, rights, gates, unflyable timetables, aircraft down without a spare, heavy checks due)
  with a button to the place that fixes each; align-undo expires when the timetable changes or
  the month runs; the advisor shares one base simulation and caches its ideas; the websocket
  checks game membership; a failed route opening refunds the Canadian licence fee.
- Economy: the pricing deputy's scarcity premium is bounded (no endless ratchet); idle cash earns
  interest only on working balances; Canada's industry floor is lower (a larger accessible
  market) to offset the bigger map; rights are only put on the docket for markets that can fill
  a flight every other day.
- Interface: confirmation and double-click protection on advancing months; Mainline / Hybrid /
  Low-cost labels and headquarters facts in the founding wizard; one vocabulary for fares; a
  "Why am I losing money?" card; deputies name the routes they changed.
- **World**: 601 airports (375 US, 96 Canada, 130 international). Saved games survive airport
  additions. The map is a rotatable **globe** with lakes, airports sized by importance and
  detail that fades in as you zoom.
- Still open (tracked for tuning): a fleet-renewal deputy for very long absences, bulk fleet
  replacement, previews for draft/align, startup parity under scripted play, per-player
  notifications.

**Changes after outside review #6** (7.8/10 overall; UI as built 8.4; all round-5 bug
reproductions pass) and client requests made while playing:
- **Gates are leased the moment a timetable needs them** whenever the airport has room; only a
  genuinely full airport produces an alert. (A founding-phase screen full of false "0 gates"
  alerts prompted this.)
- **Spares are a setting**: a "spares to keep" number per aircraft type that every automatic tool
  respects, and **Free up a spare**, which takes the least-used tail of a type off its timetable
  and re-times its flights onto sister ships where they fit.
- Fixed: used-aircraft offers no longer vanish when a listing expires before its decision month;
  bids are limited to 1.5× appraisal; Canadian registrations are unique; the advisor does not
  suggest flights that slots or rights cannot support (it points to the docket instead); the
  load-factor deputy can use free gates at an airport; a heavy check is no longer billed as a
  schedule cut; the heavy-check alert appears in the month it applies; a host rewind runs the
  same schema and airport-list checks as loading; static client files are served compressed.
- Tests: eight engine tests, now including spares, registrations and market bounds.
- Still open, in the critic's priority order: a fleet-renewal deputy and per-player notifications
  (needed before a multi-decade clock campaign with absent players); demand sized closer to
  founding capacity so seasons show in loads rather than only in fares; Canadian-trunk and
  late-joiner starting packages; bag-fee and labor tuning; previews for draft/align and bulk
  fleet replacement; a save-schema migration hook.

---

## 1. Design pillars

1. **Real airline levers, no menus of bonuses.** Outcomes emerge from the timetable, the seat map,
   the fare and the cheque you write. Where a real trade-off cannot be modelled, the system is
   automatic or absent.
2. **Shared, contested world.** Demand comes from metros; gates, slots, rights, EAS contracts and
   used aircraft are scarce and contested.
3. **History as the map.** Nominal dollars; regulation, technology and shocks change the answer.
4. **The airline runs itself when you are asleep.** Deputies are first-class; nothing contested
   or irreversible resolves in under a real day.
5. **Readable numbers.** Every outcome has a breakdown; the handbook is generated from the
   engine's parameter file.

---

## 2. Game structure

### 2.1 Lobby and founding phase
- Account = name + password (scrypt). Join by game code. Host settings: years, event mode
  (*Echoes* default: real shocks shifted ±24 months, ±30%; *Historical*; *Calm*), turn mode, month
  length, decision window, late join, trade guard, Discord webhook.
- **Founding phase**: the date is frozen while players found airlines, choose hubs and build
  timetables. A **founding market** (the first used listings, lease requests) resolves in month
  one. The host starts the clock.

### 2.2 The clock and the decision window
- Clock mode: a month every 2 h (host: 1 min–24 h, pause, advance). After downtime one overdue
  month runs and the countdown restarts. Test mode: End turn (×1/×3/×12).
- **Decision window W**: 12 game months (24 real hours) in clock mode, 3 in test mode.

| Thing | Resolves |
|---|---|
| Docket (slots, rights, EAS, alliance seats) | annual in clock mode (once a real day), quarterly in test mode; sealed bids |
| Used aircraft | a listing takes offers for W/2 months before any can win; the first offer on a stale listing starts a W/4 clock; best offer ≥ ask wins at month end; standing buy orders bid automatically |
| Gates at constrained airports | leased automatically each month as the timetable needs them; if the pool cannot cover everyone, smallest holder first |
| Labor | if no offer is made within W, negotiators settle at the union's bottom line |
| Insolvency → bankruptcy | W months, solvency deputy first |
| Slot / gate use-or-lose | 1.5 × W |
| Trade offers | expire after W |

- Orders are editable until the month runs. No advantage to being online at a given minute.
- **Away**: 24 game months without a human action (or "holiday") switches every deputy on.
- Check-in digest on login; optional Discord digest; host pause / rewind to any January.

### 2.3 Co-managed airlines
Owner + Managers + Observers by invite code; orders applied in arrival order; activity log.

### 2.4 Score — decade standings on a stake index
- **Marked equity** = cash + deposits + aircraft at appraisal less 10% − debt.
- **Equity value** = max(35% of marked equity, ½ marked equity + ½ × 7 × average annual *core*
  earnings over five years). The five-year sum is zero-padded for young airlines; core earnings
  exclude gains on asset sales and forgiven debt. No dividends or buybacks; share issues (≤20% a
  year at −10%) dilute founders.
- **Stake index** = founders' share of equity value, 100 at founding (which is ½ marked equity).
- **Decades** (1981–90 … 2021–31; 24-month averaged endpoints, 60 for the final one): half the
  points rank *growth of the index* in the decade (from max(own start, half the field median)),
  half rank *founders' stake in constant dollars* — so both "what you made of it" and "how big you
  built" count. Curve 10/8/6/5/4/3/2/1/1/1. Late joiners and restarts enter at half the weakest
  survivor's index (or their old index if higher), capped at 5 points in their first decade; a
  liquidated airline scores zero that decade. The campaign ends in December 2031 with final
  standings.

### 2.5 Failure is not elimination
Chapter 11 / CCAA after W months insolvent: unsecured debt halved, wage indices −20% (floor 0.70),
founders diluted 50–85% by creditor losses, reputation −15, DIP loan. A second failure within 36
months liquidates; the player may found a Startup.

---

## 3. The world

- 601 airports (375 US incl. 74 EAS towns, 96 Canada incl. 23 remote communities, 130 international) in **metro catchments**
  (NYC six airports, LA five, …): demand is metro-to-metro and every airport in the metro competes
  with a catchment weight and a business-access factor.
- **Gates** are leased automatically for what the timetable needs (rent $30K/gate-month × airport
  cost level; all constants are 2020 dollars scaled by CPI). About 40 **constrained airports**
  (large hubs, slot airports, close-in secondaries) have finite pools sized by player count; an
  airline may reserve up to 125% of its need + 2; under 65% use for 1.5 × W reclaims. **Gates
  needed = the timetable's real peak of aircraft on the ground** — a tightly banked hub needs many
  more gates than a rolling one.
- **Slots**: ORD (to 2002), LGA, JFK, DCA, EWR (2008–16); 1 slot = 1 daily departure; founding
  allowance up to 24 per airport / 40 total; the rest on the docket; tradable; use-or-lose.
  Perimeters (LGA, DCA), Wright Amendment (DAL), YTZ turboprops only, runway classes, cabotage.
- **International rights** until a country's Open Skies year for your flag (LHR/NRT/HND capped all
  game); 1 right = 1 daily round trip; supply 70% of what the market justifies; docket; tradable.
  ETOPS for twins from 1985 by type.
- **Essential Air Service**: 53 communities with no industry service; 2-year subsidy contracts by
  reverse sealed bid (ceiling = modelled cost − revenue + 5%). Winning sets up a 19-seat regional
  service automatically; service misses count only after W.

---

## 4. Demand

### 4.1 Market size
Gravity model balanced to each metro's size; business share 5–70%; seasonality by destination
type; regional traffic growth; events. Market size also responds to price:
× exp(−κ × (average fare ÷ reference − 1)), κ = 1.6 leisure / 0.9 business.

### 4.2 Rest of Industry (ROI)
Every market between non-EAS metros has a non-player competitor: frequency = real demand ÷ 95 per
flight, fare 1.0× reference (matches the cheapest player nonstop down to 0.85×), unlimited seats.
- **Strength r** per market moves toward max(floor, 1 − player passengers ÷ (0.8 × real demand),
  re-entry). It leaves slowly (1/24 a month) and returns fast (1/8 of the gap) — and **re-entry**
  rises to 0.8 as average player fares pass 1.15–1.55× reference.
- **Floor = 1 − h.** h starts from the number of airlines of the flag (US 0.18 + 0.09 N; Canada
  0.35 + 0.22 N) and **rises with the share of the flag's real traffic the players actually carry**
  (h ≥ 0.2 + 1.4 × share, drifting 1 point a month): as player airlines grow, or with many of them,
  the industry scales back and can vanish. At real hubs (designated, ≥40 daily departures) h is
  1.6× (max 0.85) so a small field can still build a hub. International floor 0.40.

### 4.3 Choice
Nested logit by airline (0.65) over nonstops and timetable-real one-stop connections, ROI and
"don't fly". Utility is **linear in fare** (β 3.0 leisure / 1.25 business), so there is an interior
optimum; frequency exponent 0.95 / 1.15 on an **attractiveness-weighted frequency** (red-eye
departures count less; flights bunched within 40 minutes add little); elapsed time and layover of
the actual connection; airport access; reputation; service score; on-time; loyalty; new-route
ramp. Load factor is capped by the era's revenue-management technology (74% → 91%); spill is 55%
recaptured.

---

## 5. Founding an airline

Flag, HQ city, name, code, colour, **archetype** and a **fleet preset**. Nothing else is created.

| | Trunk | Local-service | Startup |
|---|---|---|---|
| Presets (1981) | *Boeing* 20×727-200, 8×737-200, 4×747-100 · *Douglas* 12×DC-9-30, 8×DC-9-50, 6×DC-10-10, 4×DC-10-30 · *727s and TriStars* 18×727-200, 8×727-100, 7×L-1011 · *Early Airbus* 16×727-200, 8×DC-9-30, 7×A300B4 | *DC-9* 12×DC-9-30, 4×DC-9-10 · *737* 14×737-200 · *Small jets* 10×F28, 7×DC-9-30 | 3 leased 737-200 · 5 leased DC-9-10 · 2 leased 727-200 |
| Cash / revolver (1981 $) | $80M / $60M | $25M / $20M | $18M / $5M |
| Debt | 85% of fleet value (≤$280M) at a fixed 9.5% | 80% (≤$60M) at 11% | none |
| Wage index | 1.15 union | 1.03 union | 0.74 non-union |
| Starting policies | 45-min turns, restrictive fares, meals over 1.5 h, 1.3 crew per 50 seats | 37 min, moderate | 27 min, unrestricted fares, no meals, minimum crew, dense cabins |

- Later start years offer "younger, smaller" and "older, larger" presets of era types. Canadian
  airlines get exactly the US package (fleet, cash, credit line, debt cap, founding gates): an earlier
  rule gave them three-quarters, dropped as unfair. Canada’s smaller market is the handicap.
- **Founding allowance** (until W months in): slots, rights (2 for a US trunk) and gates the first
  timetable needs are granted on the spot, subject to pools.
- The player then designates stations, builds tail timetables (§6) — or asks for an optional
  **auto-draft** from a chosen hub, which uses idle aircraft, tunes frequencies with the real
  demand model, and can be edited tail by tail.

---

## 6. Scheduling: tails, banks, connections

### 6.1 The tail timetable
- Each aircraft has a **base** (where it overnights), a **first departure**, **operating days**
  and a **chain** of airports flown in order and returning to base (LAX → STL → DCA → STL → LAX),
  with optional **holds** (extra ground minutes before a leg). Legs follow at block time +
  scheduled turn + hold. A daily rotation must fit in 24 h; long rotations run on alternate days.
- Route records (fares, statistics) are created for every airport pair flown.
- **Tools**: *add a daily round trip* on a route — the engine picks a tail with room in its day and
  a good time (prefers aircraft already working, good local hours, spacing from your other
  flights, bank times at banked hubs); *remove a round trip*; copy a timetable to sister ships;
  clear; auto-draft. A Gantt view edits any tail directly.
- **Spares are real**: an aircraft with no timetable is a spare. When a scheduled tail is in heavy
  check or grounded, an idle sister ship covers it; with none, its flights are cancelled that
  month. How many spares to carry is the player's call. A spare covers its own type first, then a sister type of the same family (a DC-9-10 for a DC-9-30) if it can fly every leg; it flies with its own seats and costs.

### 6.2 Stations, banks and connections
- **Station** ($22K/month), **Focus city** ($140K; connections sold, minimum connecting time 50
  min, layovers to 2.5 h), **Hub** ($520K + $9K per daily departure; MCT 35 min, layovers to 3 h).
- A hub's **bank times** are a list the player edits ("arrivals end at 06:30, 08:30, …") or a
  preset of N evenly spaced banks. **Align schedules to banks** retimes every tail touching the
  hub: arrivals are staggered into the window before each bank (default up to 2 per 5 minutes over
  40 minutes), departures leave from bank + 30, and holds are added where an aircraft must wait.
  *Clear holds* undoes it.
- **Connections are computed from the real timetable**: an arrival connects to the first
  departure to each other city between MCT and the maximum layover; quality falls with the wait.
  So banks are not a setting with a bonus: tight banks make more spokes meet (connectivity and
  layover are read off the timetable), but aircraft sit on holds (fewer flights per day) and the
  **gate peak** — computed from aircraft actually on the ground — rises. A rolling timetable is
  cheap on gates and aircraft time and connects poorly.
- The schedule screen shows the arrival/departure waves around each bank, gates in use against
  gates held through the day, and every tail's day as flights / ground / holds.

### 6.3 Regional flying — hassle-free
A route can carry **regional lines** by seat class (19 / 34 / 50 / 76): no aircraft, crew or
maintenance; a published rate per block hour plus fuel; times are spread or banked automatically.
Must touch a hub or focus city; stage limits; +8 aircraft-equivalents a quarter; pilot scope
clause. **Contract** carriers keep flying through your strikes; a **wholly-owned** subsidiary
($12M + $260K/month, rate −12%) stops when your pilots do.

### 6.4 Trades and the docket
Player trades bundle gates, slots, rights, aircraft, routes (with goodwill) and cash; cash moves
only with assets; optional host guard on lopsided deals. The docket is sealed multi-unit
uniform-price with a reserve and a phantom industry bidder on slots and rights.

---

## 7. Fleet

- 85 mainline and 27 regional types with real performance. Weak types are cheap, not buffed.
- **Channels**: new orders (15% deposit; queue 12–36 months; launch and volume discounts; cash or
  12-year loan); used market (§2.2); operating lease on used listings — **rent = value × [(real
  base rate, min 1%, + credit spread + 1.5%) ÷ 12 + 0.5%]**, fixed at signing, term-adjusted;
  lessor quota 4 per airline in 1981, +2 a year, open from 1990; **lessor order-book** new
  aircraft from 1988 (7–9 months, rent +8%); sale-leaseback at 90% (counts against the quota).
  Refinancing against unencumbered aircraft at 60% of appraisal, 2% fee. Idle cash earns base −4.5%.
- Each **family** beyond the first costs $300K/month (2020 dollars); under five aircraft a family pays +25%
  maintenance.

### 7.1 Cabins — seat maps
- Each aircraft's floor area = its high-density seat count. Seats cost area: narrowbody First
  1.9, extra-legroom 1.2, Economy 1.1 (tight pitch 1.0), flat-bed Business 2.6; widebody First
  4.2, Business 2.5–3.25 (grows with product generation), Premium Economy 1.5, Economy 1.12.
- The player types seat counts per cabin (or picks a ready-made layout: all-economy tight,
  all-economy, two-class, three-class, premium-heavy, transcon flat-bed…), per aircraft or per
  type; refit 1.2% of new price per aircraft.
- Each cabin sells to the passengers who buy it: shares of business and leisure travellers by
  distance and era (international First fades after 2000 as flat-bed Business arrives; Premium
  Economy from 1999), capped by seats fitted, at a fare premium over what they would have paid.
  Empty premium seats earn nothing; too few leave money on the table. Premium cabins cost more to
  cater and crew.

### 7.2 Maintenance
- **Spend** is a number (80–125% of the manufacturer's programme): cost scales with it;
  punctuality (−6…+2.5 pts), cancellations, finding risk (×4…×0.17) and resale (±7%) move continuously.
- A **finding** = a fine of $2–8M, reputation −5, and the airline's oldest type grounded for
  inspection the next month (spares matter).
- **Heavy check** every 6–8 years: 4.5% of new price and a month out of service; per-aircraft
  "sell/return instead". **Stage 3** (2000 / 2002): hush-kit or retire.

---

## 8. Product, pricing and commercial — all numbers

- **Turn times**: minimum scheduled ground minutes for narrowbodies (22–90) and widebodies
  (50–150). Short turns fit more flying into the day; punctuality falls off sharply near the
  technical minimum (−3 pts at 22 min, break-even ≈ 35, +1 at 55+) and the ramp needs more hands.
- **Fares**: every route has a leisure and a business fare (the pricing deputy sets them unless
  the player does), bounded by the era's regulation. **Fare restrictions** (0–1): with loose
  rules business travellers buy the discount fare (up to 85% of them), leisure travellers like
  the freedom (+12% appeal) and distribution is cheaper (×0.6); tight rules protect the business
  fare. The deputy's **price position** (0.8–1.25× reference) replaces "stance".
- **Product**: meals on flights longer than N hours; complimentary drinks; cabin crew per 50
  seats (1.0–2.0); entertainment generation; a **bag fee** in dollars (revenue per passenger,
  dearer-looking fares, lower service score). Each has a per-passenger cost; together they make
  the **service score** that enters choice and reputation.
- **Loyalty**: programme cost as a % of revenue (0–4%); pull is concave in spend and scales with
  your share of the traveller's home metro; awards displace seats. **Co-brand card** deals from
  1987 need ≥1.2% and pay more with lounges.
- **Lounges**: built per airport with a seat count; fit-out and monthly cost per seat; the benefit
  (business appeal there) is proportional to how well the size fits the premium traffic through
  that station.
- **Fuel hedging** from 1989: any share up to 50% for 3–24 months at spot + 2% + 0.2%/month.
- **Codeshares** between players; **alliances** (Star 1997, oneworld 1999, SkyTeam 2000) differ by
  foreign hubs (+32% beyond-gateway demand there); seats ceil(N/3) by docket bid; dues; need a
  service score ≥2.6 and a lounge.

---

## 9. People

Pilots and Cabin & Ground: wage index, morale, contract date, union.
- **Morale target** = 56 + 110 × (wage index − norm) + profit share × 50 + 6 if the last deal met
  the ask + growth/shrink/bankruptcy terms; norm 1.0 union, 0.78 non-union; morale moves 8% of the
  gap a month. 10 points of Cabin & Ground morale ≈ ±1.5% attractiveness; 10 points of pilot
  morale ≈ ±1.5 pts on-time.
- **Negotiation by numbers.** The union's ask = 2% + 0.6 × trailing margin + 0.5 × (1 − wage
  index), from −10% (concessions when bleeding) to +15%. The airline proposes a raise, a term
  (36–72 months), a profit-sharing percentage (0–20%) and may ask for a scope step or a
  productivity step. The union signs if the raise meets its bottom line (about half the ask, +3 pts for a scope
  step, +4.5 for a productivity step, −0.3 pt per point of profit share, a little more for long
  terms and angry workforces, plus a hidden component for that round's bargaining committee); otherwise it rejects with a hint and talks continue.
- **Holding out**: wages freeze in dollars (the index slips with inflation), morale falls 2.5 a
  month, and on signing half the erosion is restored and half the saving is back pay. After
  max(6, W) months a 2-month cooling-off, then monthly strike probability 4% + 15% × (60 −
  morale)/50. Strikes last 1–3 months and settle at the full ask.
- Scope clause levels cap regional seat size and share of block hours. Schedule cuts over 6%
  pay severance.

---

## 10. Finance
Nominal dollars; costs by category (fuel, crew, maintenance, airport, stations, service, sales
and distribution, ownership, overhead); secured loans, revolver, credit rating; tax with loss
carry-forward; monthly statements, unit metrics, route contribution, cash runway.

## 11. Era and events
Regulatory and technology dates are historical; shocks jitter in Echoes; random shocks after
2025; a few local events. News states numeric effects.

## 12. Player-count scaling
ROI floors per flag that also respond to player share (§4.2); gate/slot/rights/EAS pools by flag;
reserves and the industry bidder; fleets scale by 10/N above ten players.

## 13. Deputies and aids
Pricing; load-factor rule (adds a daily round trip where demand is turned away at a profit —
assigning a tail automatically — and cuts one where a route loses money on thin loads); growth
(puts idle aircraft on the advisor's best new routes: the deployment plan for deliveries); fleet
(hush-kits ahead of the deadline); solvency (cuts losing flying, then sale-leaseback); lease
renewal; labor default. Chief of staff = all of them (away/holiday). Network advisor with
one-click apply; route planner what-if using the real demand model; inbox; activity log.

## 14. Interface
Dark, dense, tabbed (client's reference): **Home** (check-in digest, needs-you, suggestions, KPIs,
P&L waterfall), **Network** (map + fleet panel with the tail editor: base, first departure, days,
route chain with holds), **Fleet** (aircraft, cabins editor, market, orders), **Schedule** (hub
timeline: bank times, align, waves, gates-in-use, every tail's day as a Gantt), **Routes**
(table, route panel with market breakdown and "why", planner), **Markets**, **Commercial**,
**People**, **Finance**, **Industry** (standings, docket, trades, news), **Game** (members, host
tools, chat, handbook). Top strip: aircraft, departures/week, destinations, connections/week,
utilisation, load factor, profit, spare warnings.

## 15. Technical state and calibration (honest)
- Node ≥ 22, Express + WebSocket, no client build step; Postgres or files; January snapshots.
- Engine speed: 10–40 ms a month with four airlines of 15–50 aircraft (budget 1 s).
- **Calibrated so far**: US passive-to-moderate play lands at −5%…+4% net margin in 1981–83 and
  +7…+12% by the late 1980s; load factors 60–72%; yields within 10% of history.
- **Not yet calibrated**: alliance and card magnitudes; late-era startups (a fresh startup founded
  after 1995 struggles under deputies alone). See 15.1 for what the later rounds changed.

### 15.1 Changes after outside review #6 (second batch)

Balance and the demand model
- **Seasons now land on the airlines.** The rest of the industry sets its frequency for the year
  (from deseasonalised demand), and its strength in a market only drifts near its level instead
  of tracking each month. Before, it absorbed every summer peak; now July revenue runs 10–20%
  above January for a typical airline and load factors move 4–10 points through the year.
- **The network draft was leaving money on the table.** Three faults fixed: it gave up for good
  after its first round of failed adds (aircraft idle, obvious routes skipped); it drafted more
  cross-border flights than the airline had rights for (routes that could not fly); it scored
  long routes by fare alone, not by the aircraft time they take, and drafted minor second
  airports of cities already served. Calgary local: −18% → +13% net in year 3; Toronto trunk
  +1% → +7%. Ten airlines, 1981–2031 under deputies: eight alive at the end (was two).
- **Bag fees are judged against what everyone else charges** (`bagNorm`: nothing until 2008,
  about $25–35 after). A fee in 1981 is a clear loss; from 2008 matching the norm is free
  money, more costs demand, less ("bags fly free") buys leisure share.
- **Labor.** A union offers concessions only to an airline losing money (it used to volunteer
  pay cuts to profitable trunks). A rejected offer no longer reveals the bottom line: the union
  says only "far apart / some way apart / close", and each rejection hardens it slightly.
- **Airports that did not exist yet** (Pudong, Incheon, Kansai, Northwest Arkansas, and a few
  more: `OPENED` in rules.js) cannot be served or bid for before they open.

Tools
- **Draft preview and undo.** The auto-draft shows its routes, daily flights and aircraft before
  anything changes, says which aircraft it could not place and why, and can be undone as a whole
  until a timetable changes or the month runs (founding slots and rights are handed back).
- **Compare types** (Fleet › Market) has group chips: my fleet, can fly this distance, size
  classes, widebodies, twins, two-pilot cockpits, by manufacturer. Click toggles a group,
  shift-click shows only it.
- **Tooltips everywhere** through one layer, a 122-term glossary (Game › Handbook), tail-fin
  badges in each airline's own livery (base, trim and mark colours, 16 tail designs, 17 symbols, 8 fuselage paints:
  chosen at founding, repainted free by the owner, looks only), aircraft silhouettes, company history and trophies, a newspaper front page, a fleet
  profile tab, and seasonality strips.
- **Book a flight** ("Bravo Travel", `server/sim/booking.js`): a traveller's search across every
  airline's real timetable with fare ladders, advance-purchase and Saturday-night rules, era
  taxes, seat maps, fare calendar, round trips, Explore with prices. A flavour and
  competitive-intelligence tool: nothing is bought.
- **Spelling follows the flag** (`client/js/spell.js`). The text is written once; a US airline's
  player reads American spelling (traveler, canceled, color, program, utilization, center,
  license, "check" a row, vacation mode), a Canadian airline's reads Canadian (traveller,
  cancelled, colour, centre, licence, with -ize and "program"). It is applied to everything on
  the page (text, tooltips, labels) and to the Discord notes the server sends. Names players
  chose (airlines, the game), chat and airport names are left as written. With no airline yet,
  the browser's language decides.
- **Money and dates follow the flag too.** The books are in US dollars; a Canadian airline's
  player sees every amount in Canadian dollars (C$) at that year's exchange rate (`FX_CAD` in
  spell.js: 1.20 in 1981, 1.57 in 2002, 0.99 in 2011), and types amounts in them. Display only:
  there is no exchange-rate risk in the simulation. US airlines read dates month first
  ("Mon, May 6, 1985"), Canadian ones day first ("Mon 6 May 1985").
- **Markets nobody can drive.** Short flights are suppressed by driving only where a road exists.
  Between islands and to roadless towns (`LAND` in world.js) they are not, and a set of affinities
  brings inter-island Hawaii, Alaska, Puerto Rico and the Virgin Islands, Nantucket, Newfoundland
  and corridors such as Calgary–Edmonton to 40–100% of their real size (they were at 1–15%).
- `game.rev` changes whenever the game does; clients and caches key on it.
- Six starting fleets per airline type for a 1981 start (four for later starts). Trunks keep about fifteen aircraft: three extra elderly ones were tried and made every trunk start worse.
- Tests: 18 (`npm test`), including fare-ladder invariants and draft preview/undo; `npm run
  campaign` asserts a 51-year, six-airline run.

Still open: demand still exceeds seats for a small trunk at a mega-hub at reference fares (by
design a 15-aircraft airline is tiny there), so a high price position remains the best 1981
setting for such an airline; a scripted startup and the Toronto trunk die in the 2000s in the
six-airline deputy-only run; late-game cash piles for passive, profitable airlines.

### 15.2 Changes after outside review #7 (8.0)

- **Crash closed.** The route planner clamps frequencies (one request for a billion flights used to
  exhaust the server's memory).
- **The draft no longer forces six bank times on a trunk hub** (it put flights at 01:00–03:00 and
  aircraft on 18-hour days). Banks are the player's tool. Atlanta trunk, four-airline world, three
  years: index 82 → about 310.
- **Connections are worth less against a nonstop** (`connPenalty` 1.8 business / 1.3 leisure): a
  small trunk at a big hub no longer sells out at the price cap all year. Demand is about equal to
  sellable seats, fares sit near 1.15× and move with the season. The trunk wage premium is 1.08.
- **Founding shows how well the city suits a trunk** (strong / workable / hard, from the size and
  business share of its market). Measured: shrinking the fleet in a weak city made it worse, so the
  fleet is not scaled; the founder is told instead.
- **Deputies finish the job.** Growth leases gates from the airport's pool instead of needing a
  spare one; the load-factor deputy uses any idle aircraft that can fly the route when the usual
  type has no room; "Add a flight" suggestions appear only when an aircraft could fly it;
  looking at the game counts as being present (away mode used to count orders only).
- **Labor.** A union never refuses its own opening figure on a plain deal; a second offer in the
  same month must be at least half a point better and stings more; hands-off negotiators settle
  2.5 points above the bottom line; profit sharing buys more restraint.
- **Essential Air Service pays what it costs.** The subsidy ceiling is fitted to what the service
  loses in the route model; the minimum-service test counts flights scheduled, not flights after an
  air-traffic cap; a third of the communities come up at each docket instead of all of them.
- **Markets nobody can drive**, **spelling, currency and dates by flag**, **draft preview and undo**
  are described in 15.1. A per-airline Discord webhook can now be set on the Game screen.
- Everyone in a game hears within a few seconds that something changed, so open pages refresh.

Still open after review #7: late-game cash has no sink; trunks from holiday and small cities lose
money (now flagged at founding); a fresh startup founded after 1995 struggles under deputies alone;
the false "out of service" note the month after a heavy check; the tail editor drops the base code
typed mid-chain; Schedule scrolls sideways on a phone.

### 15.3 Changes after outside review #8 (8.3) — the last round for now

- **The draft budgets rights and slots per airport** from what is really free (holdings less what
  the timetable already uses, plus what the founding allowance can still grant), so a second draft
  from a focus city no longer schedules flights that cannot fly; it only schedules aircraft that
  are idle when it starts, so hand-built timetables are never extended. Startups and locals get
  enough founding slots for their fleets at a slot-controlled home.
- **The founding note is honest and the default fleet is a good one.** Holiday traffic counts for
  little, a slot-controlled home is never "strong", Canada's thinner competition is allowed for.
  The first trunk fleet offered is the Airbus one; the Boeing fleet has one 747 instead of two.
  Neither the headquarters city nor the flag changes the size of the starting package (earlier rules
  cut Canadian packages to 75% and a Canadian trunk's fleet to 70–100% by city size; both dropped as
  unfair). In the sweep, full-size Canadian trunks at Vancouver and Montreal leave 3–4 of 14 aircraft
  idle after the auto-draft (3.0% and 0.0% year-3 margins); the 51-year campaign's Toronto trunk now
  survives. The wizard shows
  exactly what the server gives, in the chosen flag's currency and spelling.
- **Essential Air Service** is set up to the hub the subsidy was priced for, with a regional
  aircraft that can fly the distance; communities beyond any regional aircraft's reach are not
  tendered; the subsidy shows beside the route's result.
- **Labor:** the same-month rejection counter resets each month; one true sentence everywhere about
  hands-off negotiators (about 2.5 points above the bottom line); profit sharing buys more.
- **Levers:** the regional partner flies at 78% of the old cost, loyalty pulls harder and gives
  away fewer seats. (Parameter changes: not re-swept individually.)
- **Dividends** (Finance › Capital): cash the airline cannot use is valued at about half inside
  the company; paid out, the founders' share counts in full in the index and decade score.
- **Canadian display:** "labour"; a dollar sign and its number in two pieces of text are converted
  together; advisor amounts carry a currency sign.
- A fall of 20% or more in the company's value in one month is explained in "Needs you".
  A rewind tells the host which airlines it removes. An aircraft back from a heavy check is no
  longer shown as out of service. Malformed cabin and contract-term input is cleaned.
- `npm run sweep` runs a city × airline-type sweep with assertions (trunk 4.1% median year-3
  margin, local 8.6%, startup 11.8% in a four-airline world at the time of writing).
- The server keeps running if the shared spelling file cannot be loaded.

Done after the last review round:
- **Real time zones** (`tzOf` in sched.js): US states and Canadian provinces by their real zones,
  split states by where the line runs, other countries by their civil time; standard time, no
  daylight saving. 141 airports changed (Atlanta and Detroit are on Eastern time, Newfoundland is
  half an hour ahead). A saved game is adjusted once (`tzVer`) so every aircraft keeps the local
  departure time at its base that its timetable was built with.
- **Aircraft lock** (`tailLock`): a padlock on each Schedule row, and Lock all / Unlock all at a
  station. A locked aircraft keeps its times when the hub is aligned to its banks, and the
  automatic assign tools do not add flights to it; editing it by hand still works.
- **Tail editor:** the add-stop box keeps focus, so a whole day can be typed stop after stop
  (including the base mid-chain); an entry that cannot be added says why.
- **Phone widths:** no screen scrolls sideways at 375 px (Schedule and Commercial › Product did).

Not done from review #8: the 2005 local start; July above June.

### 15.4 Style, unbundling and the first session

- **Style readout.** `styleOf` (view.js) places every airline between low-cost (0) and
  full-service (100) from what it actually does: fare rules, service, cabins, turn times,
  network, loyalty and lounges, fees, fleet families. It is a description, not a setting. Default
  starts read 17 (startup, "Low-cost"), 55 (local, "Hybrid"), 74 (trunk, "Full-service");
  an airline charging for everything reads "Ultra-low-cost". Commercial shows the player's eight
  parts; Industry shows every airline on the axis and a cost-per-seat-mile against
  revenue-per-seat-mile chart (`unit`: twelve-month figures) with the break-even line.
- **Unbundling.** Four numeric fees: checked bag (was the only one), seat selection, carry-on bag,
  and food and drink sold on board (`FEES`, `onboard*` in policy.js). Each earns per passenger,
  costs a little service, and makes the fare look dearer than what the rest of the industry
  charges that year; a fee is felt less than it earns, but increasingly so as it grows, so each has
  a sweet spot. Before fees were normal (to about 2008) any fee is resented several times over.
  Measured, four years from 2012: a low-cost startup gains from moderate seat and carry-on fees
  and loses at the top of the range; an "everything extra, fares 15% lower" package is about level
  with the default for it; the same package costs a full-service trunk heavily.
- **First session.** The founding wizard rates the chosen city for all three kinds of airline
  (`startFit`) and shows who already flies where; Home has a one-click quick start (hub at
  headquarters, then the draft preview) and a three-way deputy choice (`deputyPreset`:
  hands-off / balanced / hands-on); a first-months note explains why new routes lose money at
  first; the lobby can create a private practice game.

### 15.5 Flight tracker and airways

- **Flight tracker** (client/js/screens/track.js): a radar map of every player aircraft in the air on a typical day of
  the month, with flight panels, each aircraft's day and airport boards, from `GET tracker` (booking.js `trackerFeed`).
- **Airways** (server/sim/airways.js). Display only: block times stay on the great circle. Each route comes with the
  string a dispatcher would file ("PHIIL3 HRTWL Q64 SAWED Q108 SIE CAMRN5"), shown in the flight panel.
  - **US flights** (either end a US airport) fly the real US airway system from the FAA's public-domain 28-day NASR data
    (server/data/airways.json.gz, ~390 KB, built by tools/build_airways.mjs: 15,800 points, 1,536 airways, the SIDs and
    STARs of ~130 game airports, 3,400 FAA preferred routes between game airports). Today's routes, not the period's.
    Order: the FAA preferred route for the pair if one exists (high-altitude types for jets, low-altitude and tower
    en route for turboprops); otherwise an A* search out on a SID, along J/Q routes (jets; on legs under 220 nm also the
    low airways) or Victor/T routes (turboprops), in on a STAR. Q and T routes, the Atlantic L and M routes and RNAV
    procedures only from 2005, so the 1980s fly conventional ones. Skipping a published procedure costs a flat 40 nm,
    and leaving the network costs 1.25× per nm, which is how routes reach Canada, Mexico and the oceans.
  - **Off the network** (Canada, Mexico, oceans, and all flights with no US end): beacon to beacon through the VOR family
    of North America (server/data/navaids.json, 1,235 beacons from OurAirports, tools/build_navaids.mjs). Legs lengthen
    through the decades. Over oceans the route leaves the last coastal beacon on the great circle.
  - **North Atlantic**: one fixed set of tracks, a typical day's: six eastbound (U–Z, Gander entry points ALLRY to SUPRY,
    49–54°N at 20°W) and six westbound further north (A–F, 53–58°N at 15°W to Labrador entry points). A flight crossing
    30°W between 42°N and 66°N takes the track that is shortest overall if it adds no more than 8%, otherwise a random
    route.
  - Before 2005, busy hubs with no conventional procedure send departures out through a gate on a cardinal bearing and
    take arrivals in over a corner post.
  - In a sweep of 28,000 pairs and eras, 25 routes over 150 nm run more than 30% past the great circle, mostly short
    Northeast-corridor preferred routes that really are that roundabout.

### 15.6 Airports through time and runway congestion

- **Airport eras** (server/data/airport_eras.js, server/sim/eras.js). airports.json is today's world; each era entry is a
  dated change whose `was` block holds the values before it. `apAt(id, t)` gives the airport as it was in month t (today's
  record with every later change's `was` laid over it, the earliest winning; cached per stage). It is resolved per game
  month, never by editing the shared world, because one server runs games in different years.
  - What varies: name, displayed code and ICAO (the internal id never changes, so routes, gates, slots and rights carry over:
    Seoul shows as GMP until Incheon opens in 2001, Osaka as ITM until Kansai in 1994), position (maps and the tracker only;
    distances and block times stay on today's site), gate pool, cost level, runway capacity, access weights, closure.
  - Entries: Denver (Stapleton until February 1995, with its five scripted delays from the promised October 1993; sixth
    runway 2003), Austin (Mueller until 1999), Northwest Arkansas (Drake Field), Fort Myers (Page Field), Panama City (Bay
    County), Montreal (overseas flights only from Mirabel until September 1997, a routeLegal rule plus Mirabel's access
    weights; Mirabel closed to passengers from November 2004), runways and terminals at ATL, ORD (four O'Hare
    Modernization runways), DFW, DTW, MSP, SEA, BOS, STL, IAD, CLT, PHL, IAH, MIA, CVG, LAX, PIT, IND, YYZ, YVR, YYC, and
    the replacement airports abroad (Munich, Kansai, Oslo, Hong Kong, Shanghai Pudong, Incheon, Athens, Guangzhou, Nagoya,
    Bangkok, Doha, Istanbul, Berlin with its nine-year slip). Airports that replaced another one were taken off the
    OPENED list: the game shows the predecessor under their id instead of closing the city.
  - News: an announcement years ahead (what was promised, never the real date), any slips, the opening. Airlines stationed
    there get the announcement, a six-month reminder and the opening in their inbox. A move charges each of them
    (150k + 40k a gate, doubled at a hub, 2020 dollars) and costs 4 points of punctuality at that airport for the month.
  - Gate pools still never shrink, so saved games that already reached today's pool keep it.
  - Client: `state.world.apEra` lists the airports that differ this month; lib.js `setEras` lays it over the static
    records in place (undone for another game or month), apCode shows the era code, and the spelling layer rewrites
    whole-word ids in running text to the era code (`setCodeAliases`).
- **Runway congestion** (server/sim/congest.js). Each airport has a runway capacity in arrivals plus departures an hour
  (CAP_NOW for the big ones, from gates and runway class for the rest, older values in the eras). The players' share is
  capacity × capScale (the gate-pool scaling by number of airlines) × `P.congest.share`. Every month, every airline's
  typical-day flights are counted in 15-minute buckets and the busiest sliding hour found. Above 80% of capacity each
  flight end there loses 0.28 × (use − 0.8)^1.5 of punctuality (2.5 points at 100%, 7 at 120%, at most 12). An airline
  loses the average over its flights of both ends' delays, subtracted from the month's on-time target. Whoever causes it,
  everyone at the airport pays, so two airlines banking in the same hour hurt each other; spreading a bank or a new
  runway eases it.
  - Shown on the hub panel of the Schedule screen (busiest hour, yours and everyone's, against capacity), the Network
    airport card and the Markets airport panel (with the airport's changes); an ops note names the worst airport.
  - Calibration: saved games' busiest hubs ran at 51–75% of their share, so ordinary play sees no delays. In 51-year bot
    campaigns (bots never spread banks) average on-time by 2030 is 77.5–78.5% against 81–82% without congestion, close to
    real US airline averages. Survival over four seeds was 3–5 of 6 airlines either way (noise).
    tools/congest_probe.mjs prints hub use through a bot campaign.

### 15.7 Links between screens

- **Linked tags** (ui.js `Code`, `Pair`, `AirlineTag` with `link`): an airport opens its card on the Network map, a route pair
  your route on it (or its market when you do not fly it), an airline its profile in Industry
  (`#/…/industry/standings/<airline id>`). Opt-in per use, so a tag inside a button or a clickable row does not hijack it; a
  click on the link does not also fire the row. Used in Schedule's tables, hub lists, the docket, trades, airline lists, the
  Fleet › All airlines tab, Markets ideas and holders, and the inbox.
- **Into the Flight tracker:** `#/…/track/tail/<registration>` opens the flight that aircraft is on (or its next one). Linked
  from Schedule's flight list, the tail editor, the Fleet aircraft panel; airport boards from the Network card and the Markets
  airport panel; flight numbers from Book a flight. From the tracker: the airline's profile, your route or the market, and the
  airport's Network card, Markets and Schedule.
- **Inbox:** airport codes and route pairs in messages are linked on the client (IATA ids; CAN and DAY only inside a pair, as
  they are also words); trades, docket, people, finance and fleet messages carry a link to where they are dealt with; each
  kind's badge says what it covers.

## 16. Deliberately not included
Crew rostering, freighters, catering/handling contracts, individual hiring, AI airlines, mergers,
dividends and buybacks, CRS ownership, marketing sliders, A/B/C checks, airport ownership,
seasonal schedule variants (one timetable; the pricing deputy handles the seasons).

### 15.8 Fleet › Market: the aircraft shop

The market is organised by aircraft type, not by how an aircraft is acquired (`client/js/screens/_shop.js`).

- **Get aircraft**: one card per type on offer, showing the three ways to get one side by side (new price and first
  delivery, used count and cheapest ask, lease rent). Filters work by job: one of your routes (range check, and costs are
  worked out for that distance), size band, how to get it, "only types I know" (yours and their sisters), and a search box.
- **Type page**: plain-language fit notes (new family or sister, how many of your routes it has the range for, noise class,
  cockpit crew, resale), then Order new / Buy used / Lease panels, the used listings of that type, and a standing bid
  ("Bid for me when one is listed") created in place.
- **Sell or hand back**: your aircraft with the cash each would bring today (dealer price, or deposit less early-return
  charge), idle first; tick and sell to a dealer, list at a price, or return to the lessor.
- **My deals**: your offers, standing bids, listings and aircraft on order in one place.
- The earlier three-table market and its comparison charts are retired. Fuel burn per hour, fuel per seat-hour and
  market appeal are folded into one cost per seat-mile and a resale phrase.

### 15.9 Fleet: the other tabs

Tabs are **My fleet · Plan ahead · Cabins · Market · Rivals' fleets**.

- **My fleet** opens with *Needs you*: plain sentences with a button each (aircraft that cannot fly, no spare, idle beyond
  spares, hush kits, leases ending, checks due). *Types and spares* keeps only aircraft, flying, idle, spares to keep and
  average age; the rest is in the aircraft list under "More columns".
- **Plan ahead** replaces Profile. It lists what is already fixed as dated events with a cost: heavy checks, leases
  ending, flagged disposals, deliveries and the noise deadline, with a year-by-year table and the cash needed in the next
  twelve months. The age chart stays. The average-age forecast chart and the cost-per-seat-mile scatter are gone.
- **Cabins** leads with ready-made layouts; the seat editor speaks in share of floor and economy seats displaced, not units.
- **Orders** is now Market › On order (`fleet/orders` still lands there).
- **Rivals' fleets** (was All airlines) opens by airline and drops share, seats, hours a day, leased and widebody columns.

### 15.10 Buying: can I afford it, and what cabin will it have

- The type page has **Can you afford one?**: every way to get the type with the cash it takes up front, the monthly bill
  after (loan payment at the airline's own rate, or rent) and a verdict against cash and unused credit line. The offer
  and order dialogs repeat the verdict for the exact bid or quantity, and say what happens on arrival (idle, cabin, a
  heavy check due within a year).
- **Cabin it arrives with**: an arrival takes the airline's standard layout for its type. Before the airline has one of
  the type, the type page offers the ready-made layouts free (action `cfg` with a model and no aircraft). A used aircraft
  takes the buyer's standard, whatever its last owner fitted.

The DC-9, MD-80, MD-90 and 717 are one aircraft family (one pilot rating in reality): they share the family overhead and
cover each other as spares.

### 15.11 Market accuracy, comparisons and regional flying in Fleet

- **Per-seat costs** are worked out at the airline's own layout for a type it flies, otherwise at one common density
  (83% of the floor's maximum for narrowbodies, 75% for widebodies), so long-range variants are not marked down for the
  roomier cabin their brochure assumes. Cockpit pay follows the engine: it rises with aircraft size.
- The used list has **All told**: asking price plus a hush kit (noisy types without one) plus a heavy check due within a year.
- **Side by side**: tick up to four cards for one table of seats, range, cost, price, cash up front, monthly bill and warnings.
- **Find a replacement** on a type in My fleet opens the market at types of 80–150% of its seats that can fly its longest flight.
- **Sell or hand back** shows why an aircraft is a candidate: idle, check due, lease ending, old, noisy, costly to run.
- **Regional partner flying** is listed on My fleet: type of the day per seat class, routes, weekly round trips and the
  aircraft that flying keeps busy. It is still managed per route on the Routes screen.
- Data: the 747-100 is Stage 3; the One-Eleven can take a hush kit; Embraer 170 and 175 added; the DC-8-71 is no longer
  built new but is a conversion of an owned DC-8-61 (action `convert`, 42% of its new price), 1982–88.
- An extra aircraft family costs $300K a month (2020 dollars), up from $120K.
