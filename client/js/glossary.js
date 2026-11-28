// Bravo Airways v2 — the glossary: ONE wording for every concept the screens explain on hover.
//
//   gloss('lf')                      → tooltip text (title + definition + this game's numbers) for data-tip / title / tip props
//   gloss('lf', ['This route', '71%'], { note: 'Click to open the route' })   → the same with extra lines (see tip() in ui.js)
//   <${Term} id="slots">slots<//>    → an inline word with a dotted underline that explains itself on hover and keyboard focus
//   <${GlossaryList} />              → the searchable list (Game › Handbook)
//
// An entry: { term, cat, short (one plain sentence: what it is), body(c) → parts for tip(): strings, [label, value] rows, { note }, { warn } }.
// `c` is the live context (see ctx()): numbers come from the open game and the engine's parameter file, so the text never drifts from the rules.
// Keep an entry to a title, 1–4 short lines and at most a small table. Screens add what is specific to the thing under the pointer.
import { html, useState, useMemo } from '/vendor/preact.mjs';
import { getStore, money, pct, num, cents, usd, dateOf, realTimeFor, plural } from './lib.js';
import { tip } from './ui.js';

const range = (lim, f = (v) => v) => (lim ? `${f(lim[0])}–${f(lim[1])}` : '—');
const yr = (v) => (v == null ? '—' : String(v).slice(0, 4));
/** live context for the entries: null-safe before a game is open */
function ctx() {
  const s = getStore(), st = s.game || null, S = s.staticData || {}, P = S.params || {}, L = S.limits || {}, H = S.history?.regulation || {};
  const g = st?.game || null, w = st?.world || {}, me = st?.me || null;
  const k = w.cpi || 1; // params and limits are 2020 dollars; × cpi = dollars of the game date
  const y = g?.year ?? 1981;
  const rms = P.rm || [], rm = w.rm || rms.filter((r) => r.from <= y).pop() || null, rmNext = rms.find((r) => r.from > y) || null;
  const fin = me?.fin || [], last = fin.length ? fin[fin.length - 1] : null;
  const live = (st?.airlines || []).filter((a) => !a.dead).sort((a, b) => b.idx - a.idx);
  const W = g?.window ?? null;
  return { st, S, P, L, H, g, w, me, k, y, rm, rmNext, last, live, W, $: (x) => (x == null ? '—' : money(x * k)), rt: (months) => (g ? realTimeFor(months, g) : ''), clock: g?.settings?.turnMode === 'clock' };
}
/** what the rest of the industry charges for a fee this year (me.feeInfo.norms, 2020 dollars), as a tooltip row */
const feeNormRow = (c, key) => { const n = c.me?.feeInfo?.norms?.[key]; return n == null ? null : [`Other airlines charge, ${c.y}`, n > 0 ? usd(n * c.k) : 'nothing']; };
const win = (c, mult = 1) => (c.W ? `${plural('month', Math.round(c.W * mult))}${c.clock ? ` (${c.rt(Math.round(c.W * mult))})` : ''}` : 'one decision window');

export const CATS = [['results', 'Reading the results'], ['fares', 'Fares and demand'], ['network', 'Network, slots and gates'], ['schedule', 'Timetables and banks'], ['fleet', 'Fleet'],
  ['commercial', 'Product and commercial'], ['people', 'People'], ['finance', 'Finance'], ['game', 'The game']];

export const GLOSSARY = {
  // ------------------------------------------------------------------ reading the results
  lf: { term: 'Load factor', cat: 'results', short: 'Passenger-miles sold ÷ seat-miles flown: how full the seats were.',
    body: (c) => [c.rm && `Revenue management cannot fill a flight past about ${pct(c.rm.lf)} in ${c.y}${c.rmNext ? ` (${pct(c.rmNext.lf)} from ${c.rmNext.from})` : ''}: beyond that, demand is turned away.`,
      'Near the ceiling: add a round trip or raise fares. Under about 55%: seats are flying empty.',
      c.rm && ['Ceiling this year', pct(c.rm.lf)], c.last && ['Your network, last month', pct(c.last.lf, 1)]] },
  rm: { term: 'Revenue-management ceiling', cat: 'results', short: 'The highest load factor the era’s booking technology can sell a flight to.',
    body: (c) => [`${(c.P.rm || []).map((r) => `${pct(r.lf)} from ${r.from}`).join(' · ')}.`, 'Demand above it is turned away; about 55% of those travellers take another of your flights.', c.rm && ['This year', pct(c.rm.lf)]] },
  yield: { term: 'Yield', cat: 'results', short: 'Passenger revenue ÷ passenger-miles: the average price of carrying one passenger one mile.',
    body: (c) => ['Short and business-heavy routes yield more; long routes less. Compare routes of similar length.',
      c.last && ['Yours, last month', cents(c.last.yield)], c.w.refFare1000 && ['Reference fare at 1,000 mi', `${usd(c.w.refFare1000)} = ${cents(c.w.refFare1000 / 1000)} a mile`]] },
  rasm: { term: 'RASM', cat: 'results', short: 'Revenue per available seat-mile: all revenue ÷ seat-miles flown.',
    body: (c) => ['Roughly yield × load factor, plus cargo, fees and premium cabins. It must beat CASM for the airline to make money.', c.last && ['Yours, last month', cents(c.last.rasm)], c.last && ['Your CASM', cents(c.last.casm)]] },
  casm: { term: 'CASM', cat: 'results', short: 'Cost per available seat-mile: all costs ÷ seat-miles flown. Lower is better.',
    body: (c) => ['Falls with longer flights, bigger aircraft and more hours flown per aircraft; rises with fuel prices, wages and idle aircraft.', c.last && ['Yours, last month', cents(c.last.casm)], c.last && ['Your RASM', cents(c.last.rasm)]] },
  spread: { term: 'RASM − CASM', cat: 'results', short: 'What each seat-mile you fly earns after its cost. Positive means the flying pays.',
    body: (c) => [c.last && ['RASM', cents(c.last.rasm)], c.last && ['CASM', cents(c.last.casm)], c.last && ['Spread', `${c.last.rasm - c.last.casm >= 0 ? '+' : '−'}${Math.abs((c.last.rasm - c.last.casm) * 100).toFixed(2)}¢`]] },
  contribution: { term: 'Contribution profit', cat: 'results', short: 'Route revenue − direct costs − the ownership cost of the aircraft time it uses.',
    body: () => ['Direct costs: fuel, crews, maintenance, airport fees, onboard service, sales and distribution. Ownership: lease rent, or depreciation and interest, for the hours flown.',
      'Stations, hubs and head office are not charged to routes: the routes together must earn more than those.'] },
  margin: { term: 'Net margin', cat: 'results', short: 'Net profit ÷ revenue.',
    body: (c) => ['A few points either side of zero is normal in the early 1980s; 7–12% is a strong year later on.', c.last && c.last.rev > 0 && ['Yours, last month', pct(c.last.net / c.last.rev, 1)]] },
  ebitdar: { term: 'EBITDAR', cat: 'results', short: 'Earnings before interest, tax, depreciation and aircraft rent: what the flying earns before paying for the fleet.',
    body: () => ['Lenders compare your debt (and seven years of lease rent) with it to grade your credit.'] },
  util: { term: 'Block hours per day', cat: 'results', short: 'Hours a scheduled aircraft flies per day, gate to gate, averaged over the fleet.',
    body: (c) => ['Under 7 h aircraft are under-used; 9–11 h is a hard-working narrowbody fleet; long-haul widebodies fly more.',
      'Shorter turns and fewer holds raise it. Above 10.5 h punctuality starts to pay for it.', c.me && ['Yours', `${num(c.me.util, 1)} h`]] },
  ontime: { term: 'On-time performance', cat: 'results', short: 'Share of flights that ran to schedule (50–94%).',
    body: (c) => ['Starts near 80%. Moved by scheduled turns against the aircraft’s minimum, maintenance spend, pilot morale, slack in the timetable, fleet age over 15 years and flying over 10.5 h a day.',
      'Business travellers weigh it about three times as heavily as leisure travellers; it also feeds reputation.', c.me && ['Yours', pct(c.me.ontime, 1)]] },
  completion: { term: 'Completion', cat: 'results', short: 'Share of scheduled flights that operated.',
    body: (c) => ['Flights are cancelled when an aircraft is out of service with no spare, when slots, rights or gates are missing, under low maintenance spend and during strikes.', c.me && ['Yours', pct(c.me.completion, 1)]] },
  rep: { term: 'Reputation', cat: 'results', short: '0–100: how travellers think of you. It moves 5% of the way toward its target each month.',
    body: (c) => ['Target: 50, plus service score above 3, punctuality above 80%, cabin & ground morale, a lounge and newer premium cabins; minus cancellations and a fleet older than 12 years.',
      'A maintenance finding costs 5 points, bankruptcy 15. Every point brings a few more travellers, business travellers most.', c.me && ['Yours', num(c.me.rep)]] },
  service: { term: 'Service score', cat: 'results', short: '1–5: the sum of what you put on board.',
    body: (c) => ['Meals, complimentary drinks, cabin crew per 50 seats and entertainment add to it; every fee takes a little away, and a trolley to buy from adds a little.',
      'Business travellers care about three times as much as leisure travellers. Alliances require 2.6.', c.me && ['Yours', num(c.me.service, 2)]] },
  stake: { term: 'Stake index', cat: 'results', short: 'What the founders’ shares are worth, 100 at founding — so a startup and a trunk are judged on what they made of their start.',
    body: (c) => ['Founders’ share × equity value. Equity value = the greater of 35% of marked equity, or half marked equity + half of 7 × average yearly core earnings over five years.',
      'Marked equity = cash + deposits + aircraft at appraisal less 10% − debt. Issuing shares dilutes the founders.',
      c.me && ['Yours', num(c.me.score?.idx)], c.me && c.live.length > 1 && ['Rank', `#${c.live.findIndex((a) => a.id === c.me.id) + 1} of ${c.live.length}`]] },
  decadePts: { term: 'Decade points', cat: 'results', short: 'The score that decides the campaign: most points at the end wins; the final stake index breaks ties.',
    body: (c) => ['Each decade (to 1990, 2000, 2010, 2020 and the end) is ranked twice: by growth of the stake index within the decade, and by the stake at its end in constant dollars.',
      `Places score ${(c.P.decadePts || []).join(' · ')}, half from each ranking.`, 'A late joiner is capped at 5 points in its first decade; a liquidated airline scores zero that decade.', c.me && ['Your points', num(c.me.score?.pts, 1)]] },
  credit: { term: 'Credit grade', cat: 'results', short: 'Lenders’ view of the airline: A, BBB, BB, B, CCC, CC. It sets the spread you pay over the base rate.',
    body: (c) => ['Score = 100 − 9 × leverage, where leverage is debt plus seven years of lease rent, less cash, over yearly EBITDAR. Losses and a recent bankruptcy lower it.',
      'The spread is 1% plus 0.07 points for every point of score below 100; it prices new loans, leases and the credit line.',
      c.me?.credit && ['Your grade', `${c.me.credit.grade} (${c.me.credit.score})`], c.me?.credit && ['Spread', pct(c.me.credit.spread, 1)], c.w.baseRate != null && ['Base rate', pct(c.w.baseRate, 1)]] },
  revolver: { term: 'Credit line', cat: 'finance', short: 'A revolving loan that is drawn when cash runs short and repaid when it returns.',
    body: (c) => ['Limit: the greater of the founding line (raised with inflation) and 0.9 × a month’s revenue; halved for a credit score of 30 or less.',
      c.me?.revolver && ['Limit', money(c.me.revolver.limit)], c.me?.revolver && ['Drawn', money(c.me.revolver.drawn)]] },
  runway: { term: 'Cash runway', cat: 'finance', short: 'Months until the cash is gone at last month’s rate of loss: cash ÷ net loss.',
    body: (c) => ['The undrawn credit line adds to it. When cash and credit are both gone the airline is insolvent and has one decision window to raise money before it files for bankruptcy protection.',
      c.me && ['Cash', money(c.me.cash)], c.me?.revolver && ['Undrawn credit', money(Math.max(0, c.me.revolver.limit - c.me.revolver.drawn))]] },

  // ------------------------------------------------------------------ fares and demand
  fareYourL: { term: 'Your leisure fare', cat: 'fares', short: 'What you charged a leisure traveller on this route last month, one way.',
    body: () => ['Set as a multiple of the reference fare by you or by the pricing deputy. Leisure travellers are far more price-sensitive than business travellers.'] },
  fareYourB: { term: 'Your business fare', cat: 'fares', short: 'What a business traveller paid you on average last month, one way.',
    body: () => ['Some business travellers buy the discount fare when your fare restrictions are loose (buy-down), which pulls this average down.'] },
  fareRef: { term: 'Reference fare', cat: 'fares', short: 'The industry’s standard one-way fare for this distance this month (1.00×). Your fares are set as multiples of it.',
    body: (c) => ['It follows inflation, the fuel price and the long fall in real fares.', c.w.refFare1000 && ['At 1,000 mi this month', usd(c.w.refFare1000)]] },
  fareRoi: { term: 'Rest-of-industry fare', cat: 'fares', short: 'What the airlines nobody plays sell at: the reference fare, or less where they match a cheaper nonstop (down to 0.85×).', body: () => [] },
  roi: { term: 'Rest of Industry', cat: 'fares', short: 'Every airline nobody plays, as one competitor in each market, with unlimited seats at the reference fare.',
    body: (c) => ['Its strength in a market falls slowly as players carry the traffic (about 1/24 a month) and returns fast when you leave or price above about 1.15× reference.',
      'It never drops below a floor that falls as the players’ share of the country’s traffic grows; real hubs (40+ daily departures) push it lower.',
      c.w.hUS != null && ['Lowest strength, US markets', pct(1 - c.w.hUS)], c.w.hCA != null && ['Lowest strength, Canada', pct(1 - c.w.hCA)], c.w.shareUS != null && ['Players’ share of US traffic', pct(c.w.shareUS, 1)]] },
  share: { term: 'Market share', cat: 'fares', short: 'Your share of the passengers who flew between the two metro areas last month, by any airport or connection.',
    body: () => ['The rest flew the Rest of Industry or another player. Share follows frequency, fare, nonstop versus connection, reputation, service, punctuality and loyalty.'] },
  restrict: { term: 'Fare restrictions', cat: 'fares', short: 'How hard your discount fares are to use (advance purchase, Saturday-night stay): 0–100%.',
    body: () => ['Loose: up to 85% of business travellers buy the discount fare (buy-down), leisure travellers like the freedom (+12% appeal) and selling costs less (×0.6).',
      'Tight: the business fare is protected, at the price of leisure appeal and dearer distribution.'] },
  pricePos: { term: 'Price position', cat: 'fares', short: 'Where the pricing deputy aims your fares, as a multiple of the reference fare.',
    body: (c) => [`${range(c.L.pricePos, (v) => `${v.toFixed(2)}×`)}. Route by route it still moves fares up when flights fill and down when they do not.`, c.me?.pol && ['Yours', `${Number(c.me.pol.pricePos).toFixed(2)}×`]] },
  spill: { term: 'Demand turned away', cat: 'fares', short: 'Travellers who wanted a seat on a flight that was sold to the revenue-management ceiling.',
    body: () => ['About 55% rebook on another of your flights; the rest go to a competitor or stay home. Persistent spill at a profit is the signal to add a round trip.'] },
  demand: { term: 'Market size', cat: 'fares', short: 'Travellers a month between two metro areas at reference fares, both directions.',
    body: () => ['From the size of both metros, distance, the season, the economy and events. Lower average fares grow the market, higher fares shrink it; business travellers react less.'] },
  seasonality: { term: 'Seasonality', cat: 'fares', short: 'Demand moves through the year by the kind of destination: sun in winter, summer peaks elsewhere, steadier business cities.',
    body: () => ['You fly one timetable all year; fares, set by the pricing deputy, do the seasonal work.'] },

  // ------------------------------------------------------------------ network, slots and gates
  scarce: { term: 'Slots, gates and rights', cat: 'network', short: 'Three different permissions; a flight may need all of them.',
    body: () => [['Slot', 'one daily departure at a slot-controlled airport'], ['Gate', 'parking for your peak of aircraft on the ground'], ['Right', 'one daily international round trip'],
      { note: 'Slots and rights come from the founding allowance, the docket and trades. Gates are leased automatically where the airport has room.' }] },
  slots: { term: 'Slots', cat: 'network', short: 'At a slot-controlled airport every daily departure needs one slot.',
    body: (c) => [`Slot airports: Chicago O’Hare (to ${c.H.ordSlotsEnd || 2002}), LaGuardia, Kennedy, Washington National, Newark (${(c.H.ewrSlots || [2008, 2016]).join('–')}).`,
      `Sources: founding allowance, the docket, trades. Slots left unused for ${win(c, 1.5)} are taken back.`, c.me && Object.keys(c.me.slots || {}).length > 0 && ['You hold', Object.entries(c.me.slots).map(([a, n]) => `${a} ${n}`).join(' · ')]] },
  gates: { term: 'Gates', cat: 'network', short: 'Leased automatically for the timetable’s real peak of aircraft on the ground at each airport.',
    body: (c) => [`Rent is ${c.$(c.P.gateRent)} per gate a month × the airport’s cost level. A tightly banked hub needs many more gates than a rolling one.`,
      `Gate-constrained airports have a finite pool: you may hold up to 125% of your need + 2, and gates under 65% used for ${win(c, 1.5)} go back.`] },
  rights: { term: 'Bilateral rights', cat: 'network', short: 'An international route needs one right per daily round trip until the country signs Open Skies with your flag.',
    body: (c) => [`US–Canada opens in ${yr(c.H.transborderOpen)}. London Heathrow and Tokyo stay capped for the whole game.`, 'Sources: founding allowance, the docket, trades.',
      c.me && Object.keys(c.me.rights || {}).length > 0 && ['You hold', Object.entries(c.me.rights).map(([a, n]) => `${a} ${n}`).join(' · ')]] },
  perimeter: { term: 'Perimeter rules', cat: 'network', short: 'Some close-in airports may not have long nonstop flights.',
    body: (c) => [`LaGuardia: ${num(c.H.lgaPerimeterMi || 1500)} mi from ${c.H.lgaPerimeterFrom || 1984}. Washington National: ${(c.H.dcaPerimeter || []).map((p) => `${num(p.mi)} mi from ${p.from}`).join(', ') || '1,000 mi'}.`,
      'Dallas Love Field: only nearby states until the Wright Amendment ends in October 2014. Toronto Island: turboprops only.'] },
  eas: { term: 'Essential Air Service', cat: 'network', short: 'Small communities the industry does not serve; the government pays a subsidy to whoever will.',
    body: () => ['Two-year contracts go to the lowest sealed bid on the docket (ceiling: modelled cost − revenue + 5%). Winning sets up a 19-seat regional service automatically.'] },
  founding: { term: 'Founding allowance', cat: 'network', short: 'For one decision window after founding, the scarce assets your first timetable needs are granted on the spot.',
    body: (c) => ['Slots, international rights and gates at constrained airports, within limits and the airports’ pools. They cannot be resold during the founding period.',
      c.me?.founding && ['Open until', `${dateOf(c.me.founding.untilT)}${c.rt(c.me.founding.untilT - c.g.t) ? ` · ${c.rt(c.me.founding.untilT - c.g.t)}` : ''}`],
      c.me?.founding && ['Slots left', num(c.me.founding.slots)], c.me?.founding && ['Rights left', num(c.me.founding.rights)]] },
  station: { term: 'Station', cat: 'network', short: 'An airport you fly to. No connections are sold through it.',
    body: (c) => [['Overhead', `${c.$(c.P.station?.fixed)} a month`], { note: 'Opened automatically when a timetable first touches the airport.' }] },
  focus: { term: 'Focus city', cat: 'network', short: 'A small connecting point in your home country.',
    body: (c) => [`Connections are sold: at least ${c.P.mct?.focus} min between flights, layovers up to ${c.P.maxWait?.focus} min.`, ['Overhead', `${c.$(c.P.focus?.fixed)} a month`]] },
  hub: { term: 'Hub', cat: 'network', short: 'Your connecting complex, in your home country, with bank times you set.',
    body: (c) => [`Connections from ${c.P.mct?.hub} min; layovers up to ${c.P.maxWait?.hub} min. Regional partners can only fly routes touching a hub or focus city.`,
      'At a real hub (40+ daily departures) the Rest of Industry gives way faster.', ['Overhead', `${c.$(c.P.hub?.fixed)} + ${c.$(c.P.hub?.perDep)} per daily departure, a month`]] },
  connection: { term: 'Connections', cat: 'network', short: 'Read off the real timetable: an arrival connects to the first departure to each other city inside the layover window.',
    body: (c) => [`Window at a hub: ${c.P.mct?.hub}–${c.P.maxWait?.hub} min; at a focus city: ${c.P.mct?.focus}–${c.P.maxWait?.focus} min. The longer the wait, the fewer travellers accept it.`,
      'A connection always sells below a nonstop on the same pair, business travellers minding it most.'] },

  // ------------------------------------------------------------------ timetables and banks
  tail: { term: 'Tail timetable', cat: 'schedule', short: 'Each aircraft has a base, a first departure, operating days and a chain of airports flown in order and back to base.',
    body: () => ['Legs follow at block time + scheduled turn + any hold. A daily pattern must fit in 24 hours; longer rotations run on alternate days.', 'An aircraft whose timetable cannot fly says why and does not fly.'] },
  bank: { term: 'Bank', cat: 'schedule', short: 'A wave of arrivals followed by a wave of departures so passengers can connect.',
    body: (c) => [`A bank time is when its arrivals end; departures leave from about ${c.P.bankDepOffset ?? 30} min later. A hub has ${c.P.hub?.minBanks ?? 3}–${c.P.hub?.maxBanks ?? 6} banks a day, or none (a rolling timetable).`,
      'Tight banks make more spokes meet, but aircraft wait on the ground (fewer flights a day) and the gate peak rises.'] },
  hold: { term: 'Hold', cat: 'schedule', short: 'Extra ground minutes before a leg, so the aircraft meets a bank.',
    body: () => ['Holds cost flying time (fewer block hours a day) and gate space; a little slack helps punctuality. “Clear holds” removes them all.'] },
  align: { term: 'Align to banks', cat: 'schedule', short: 'Retimes every aircraft touching the hub so arrivals land before each bank and departures leave after it.',
    body: (c) => [`Arrivals are staggered into the window before each bank; departures leave from bank + ${c.P.bankDepOffset ?? 30} min; holds are added where an aircraft must wait.`,
      { note: 'Costs nothing. Undo is offered until a timetable changes or the month runs.' }] },
  rolling: { term: 'Rolling timetable', cat: 'schedule', short: 'No banks: departures spread through the day.',
    body: () => ['Cheap on gates and aircraft time, and it connects poorly. Good for point-to-point flying; a hub that lives on connections wants banks.'] },
  gatePeak: { term: 'Gate peak', cat: 'schedule', short: 'The most aircraft you have on the ground at the airport at one moment. It is the number of gates you need.',
    body: () => ['Read from the timetable minute by minute. Spreading arrivals over a longer window, or fewer per five minutes, lowers it.'] },
  turn: { term: 'Turn time', cat: 'schedule', short: 'Minimum scheduled minutes on the ground between two flights.',
    body: (c) => [`You choose: narrowbodies ${range(c.L.turnNB)} min, widebodies ${range(c.L.turnWB)} min. The aircraft itself needs ${c.S.techTurn?.NB ?? 22} / ${c.S.techTurn?.WB ?? 50} min, and ${c.S.techTurn?.long ?? 85} min after a flight over five hours.`,
      'Short turns fit more flying into the day. Punctuality falls off sharply near the technical minimum: about −3 points at the minimum, break-even near 35 min for a narrowbody, +1 at 55 min and over.',
      c.me?.pol && ['Yours', `${c.me.pol.turnNB} / ${c.me.pol.turnWB} min`]] },
  blockTime: { term: 'Block time', cat: 'schedule', short: 'Gate to gate: flying time at the type’s cruise speed plus about 27 minutes of taxi, climb and approach.', body: () => [] },

  // ------------------------------------------------------------------ fleet
  spare: { term: 'Spare aircraft', cat: 'fleet', short: 'An aircraft with no timetable. It covers an aircraft of its type, or of a sister type in the same family, that is in heavy check or grounded.',
    body: () => ['A sister type covers only if it can fly every leg of the timetable, and it flies with its own seats. With no spare of the type or a sister type, the flights of an aircraft out of service are cancelled for that month.', '“Spares to keep” is a number per type that every automatic tool respects; a spare still costs its lease or capital every month.'] },
  heavyCheck: { term: 'Heavy check', cat: 'fleet', short: 'Every 6–8 years an aircraft is taken apart and inspected.',
    body: (c) => [`It costs about ${pct(c.P.heavyCheckPct ?? 0.045, 1)} of the type’s new price and the aircraft is out of service for a month: have a spare.`, 'Mark an aircraft “sell or return at the check” to dispose of it instead of paying.'] },
  stage3: { term: 'Stage 3 noise rules', cat: 'fleet', short: 'Older, noisier Stage 2 jets are banned unless fitted with a hush kit.',
    body: (c) => [`United States from ${yr(c.H.stage3DeadlineUS)}, Canada from ${yr(c.H.stage3DeadlineCA)}. A hush kit costs about ${pct(c.P.hushkitPct ?? 0.06)} of the type’s new price; not every type can take one.`,
      'Unkitted Stage 2 aircraft lose resale value through the 1990s. The fleet deputy fits kits ahead of the deadline.'] },
  etops: { term: 'ETOPS', cat: 'fleet', short: 'The rule that lets twin-engine aircraft fly long overwater routes.',
    body: (c) => [`Up to 120 minutes from a diversion airport from ${c.H.etops120 ?? 1985}, 180 minutes from ${c.H.etops180 ?? 1988}, type by type. Before a type is cleared, ocean routes need three or four engines.`] },
  family: { term: 'Fleet family', cat: 'fleet', short: 'Aircraft that share crews, training and spare parts (all 737 Classics, all DC-9s).',
    body: (c) => [`Every family beyond your first costs ${c.$(c.P.familyFixed)} a month. A family of fewer than five aircraft pays 25% more for maintenance.`] },
  age: { term: 'Aircraft age', cat: 'fleet', short: 'Maintenance cost rises about 2.5% a year: 80% of the type’s norm when new, 100% at eight years.',
    body: () => ['A fleet averaging over 12 years weighs on reputation; over 15 years it costs punctuality. Value falls with age, fastest in the first decade.'] },
  appraisal: { term: 'Appraised value', cat: 'fleet', short: 'What the market would pay today: new price × age × how wanted the type is × the economy.',
    body: (c) => [`A dealer pays ${pct(c.P.dealerHaircut ?? 0.88)} of it at once; a lessor pays ${pct(c.P.saleLeaseback ?? 0.9)} in a sale and leaseback. Book value is what the accounts carry it at; the difference is a gain or loss when you sell.`] },
  lease: { term: 'Operating lease', cat: 'fleet', short: 'Rent an aircraft instead of buying it: no capital tied up, a fixed rent every month.',
    body: (c) => ['Monthly rent = value × [(real base rate, at least 1%, + your credit spread + 1.5%) ÷ 12 + 0.5%], fixed at signing.',
      `${plural('month', c.P.leaseDepositMonths ?? 3)} of rent as deposit. Returning early costs up to ${plural('month', c.P.leaseEarlyMonths ?? 6)} of rent (nothing under bankruptcy protection).`,
      c.st?.market?.leaseRate != null && ['Rent this month', `${pct(c.st.market.leaseRate, 2)} of value a month`], c.st?.market?.lessorCap != null && ['Lessor quota per airline', num(c.st.market.lessorCap)]] },
  slb: { term: 'Sale and leaseback', cat: 'fleet', short: 'Sell an owned aircraft to a lessor and rent it back: cash now, rent every month after.',
    body: (c) => [`The lessor pays ${pct(c.P.saleLeaseback ?? 0.9)} of appraised value. The timetable is untouched. It counts against the lessor quota.`, { note: 'Cannot be undone: getting the aircraft back means buying another.' }] },
  dealer: { term: 'Sell to a dealer', cat: 'fleet', short: 'An immediate sale, no waiting and no buyer needed.',
    body: (c) => [`The dealer pays ${pct(c.P.dealerHaircut ?? 0.88)} of appraised value. Listing on the used market can fetch more but takes time.`, { note: 'Cannot be undone. A scheduled aircraft leaves its timetable.' }] },
  listing: { term: 'Used-market listing', cat: 'fleet', short: 'Offer an aircraft to the other airlines at an asking price.',
    body: (c) => [`A listing takes offers for ${c.W ? plural('month', Math.max(1, Math.round(c.W / 2))) : 'half a decision window'} before one can win; the best offer at or above the asking price wins at month end. Asking prices are capped at 1.5× appraisal.`,
      { note: 'A listing can be withdrawn until it sells.' }] },
  order: { term: 'New aircraft order', cat: 'fleet', short: 'Buy from the manufacturer: a deposit now, the aircraft when your place in the queue comes up.',
    body: (c) => [`${pct(c.P.depositPct ?? 0.15)} deposit; delivery 12–36 months out. Launch customers get ${pct(c.P.launchDiscount ?? 0.2)} off; volume discounts: ${(c.P.volumeDisc || []).slice().reverse().map(([n, d]) => `${n}+ ${pct(d)}`).join(', ') || 'for large orders'}.`,
      'Paid in cash or with a 12-year loan on delivery.'] },
  cabin: { term: 'Cabin layout', cat: 'fleet', short: 'Seats per cabin on the aircraft’s real floor area: premium seats take the room of two to four economy seats.',
    body: (c) => [`Each cabin sells to the travellers who buy it, capped by the seats fitted: empty premium seats earn nothing, too few leave money behind. A refit costs ${pct(c.P.reconfigPct ?? 0.012, 1)} of the type’s new price per aircraft.`] },
  regional: { term: 'Regional lines', cat: 'fleet', short: 'Small aircraft flown for you by a partner, by seat class (19 / 34 / 50 / 76): no aircraft, crews or maintenance of your own.',
    body: (c) => ['You pay a rate per block hour plus fuel. The route must touch a hub or focus city.',
      `Stage limits: 19 seats ${num(c.P.regionalStage?.[19])} mi, 34 seats ${num(c.P.regionalStage?.[34])}, 50 seats ${num(c.P.regionalStage?.[50])}, 76 seats ${num(c.P.regionalStage?.[76])}; regional jets ${num(c.P.regionalStage?.jet50)} / ${num(c.P.regionalStage?.jet76)} mi. Growth is limited to 8 aircraft-equivalents a quarter.`] },
  scope: { term: 'Scope clause', cat: 'people', short: 'Your pilots’ contract limits how big regional aircraft may be and how much of your flying they may do.',
    body: (c) => [...(c.S.scope || []).map((s, i) => [`Level ${i + 1}${c.me?.labor?.pilots?.scope === i ? ' (yours)' : ''}`, s.label]), { note: 'A wider scope is bought in a pilot negotiation: the union wants about 3 points more for each step.' }] },

  // ------------------------------------------------------------------ product and commercial
  ffp: { term: 'Loyalty programme', cat: 'commercial', short: 'Miles for your regular travellers, costed as a share of ticket revenue.',
    body: (c) => [`${range(c.L.ffpPct, (v) => pct(v, 0))} of revenue. Its pull flattens as you spend more and is strongest where you already carry much of a city’s traffic; award seats displace paying passengers.`,
      `A co-brand card deal (from ${c.H.cobrandFrom ?? 1987}) needs at least 1.2%.`, c.me?.pol && ['Yours', pct(c.me.pol.ffpPct, 1)]] },
  card: { term: 'Co-brand card', cat: 'commercial', short: 'A bank pays you for the miles its cardholders earn.',
    body: (c) => [`Offered from ${c.H.cobrandFrom ?? 1987} to airlines whose loyalty programme costs at least 1.2% of revenue; it pays more if you have lounges.`] },
  lounge: { term: 'Lounge', cat: 'commercial', short: 'Built at one airport with a number of seats; it draws business travellers there.',
    body: (c) => [`${c.$(c.P.loungeSeat)} per seat a month, plus the fit-out. The benefit follows how well the size fits the premium traffic through the station: 100% fit is right-sized, too small or too big wastes it.`] },
  hedge: { term: 'Fuel hedge', cat: 'commercial', short: 'Fix the price of part of your fuel for a period.',
    body: (c) => [`From ${c.H.hedgingFrom ?? 1989}: up to ${pct(c.L.hedgePct?.[1] ?? 0.5)} of your fuel for 3–24 months at today’s price + 2% + 0.2% a month. It protects against a spike and loses if the price falls.`, { note: 'Cannot be cancelled once bought.' }] },
  bagFee: { term: 'Bag fee', cat: 'commercial', short: 'A charge per checked bag: revenue from nearly half of your passengers.',
    body: (c) => ['Travellers compare your fee with what other airlines charge. Until 2008 nobody charges, so any fee looks like a price rise and is resented (four times the later effect until 2004). From 2008 a fee is normal: matching it costs you nothing, a little more is barely noticed, a lot more is resented more than in proportion, and charging less or nothing makes your fares look cheaper. The service score falls a little with any fee.',
      c.S.fees?.bagFee && ['Passengers who pay it', pct(c.S.fees.bagFee.take)], feeNormRow(c, 'bagFee'), c.L.bagFee && ['Range', `${usd(0)}–${usd(c.L.bagFee[1] * c.k)} today`]] },
  seatFee: { term: 'Seat-selection fee', cat: 'commercial', short: 'A charge to choose a seat in advance.',
    body: (c) => ['Nobody charges before 2009; after that a modest fee is common and matching it costs you nothing. It is felt less than it earns, because the fare shown first is what travellers compare: a moderate fee usually pays, the top of the range does not.',
      c.S.fees?.seatFee && ['Passengers who pay it', pct(c.S.fees.seatFee.take)], feeNormRow(c, 'seatFee'), c.L.seatFee && ['Range', `${usd(0)}–${usd(c.L.seatFee[1] * c.k)} today`]] },
  carryOnFee: { term: 'Carry-on fee', cat: 'commercial', short: 'A charge for a bag in the overhead bin: the ultra-low-cost model.',
    body: (c) => ['No other airline charges for it, so there is no norm to hide behind: a small fee is barely noticed, a large one makes your fares look much dearer, and business travellers mind it most. A moderate fee can pay for a low-cost airline; a full-service airline loses with almost any.',
      'It costs more service score per dollar than any other fee.', c.S.fees?.carryOnFee && ['Passengers who pay it', pct(c.S.fees.carryOnFee.take)], c.L.carryOnFee && ['Range', `${usd(0)}–${usd(c.L.carryOnFee[1] * c.k)} today`]] },
  onboard: { term: 'On-board sales', cat: 'commercial', short: 'Food and drink sold from the trolley, at an average price you set.',
    body: (c) => [`The dearer the menu, the fewer buy: half the passengers at a token price, under a fifth at ${usd(9 * c.k, 2)}. Takings per passenger are highest near ${usd(9 * c.k, 2)} and flatten beyond it.`,
      'Fares do not look dearer for it, and having something to buy adds 0.15 to the service score. It sits beside free meals and drinks: both can be on.', c.L.onboard && ['Range', `nothing sold – ${usd(c.L.onboard[1] * c.k, 2)} today`]] },
  fees: { term: 'Fees and extras', cat: 'commercial', short: 'Charges on top of the fare: checked bags, seat selection, carry-on bags, and food and drink sold on board.',
    body: (c) => ['Each earns revenue from the share of passengers who pay it. Travellers compare each fee with what other airlines charge that year: a little above the norm is barely noticed, far above it is resented more than in proportion, so each fee has a sweet spot. Below the norm your fares look cheaper.',
      'Every fee takes a little off the service score. Fees are set in 2020 dollars and indexed to prices.', c.me?.feeInfo && ['Yours, per passenger', usd((c.me.feeInfo.perPax || 0) * c.k, 2)]] },
  style: { term: 'Airline style', cat: 'commercial', short: 'Where an airline sits between low-cost and full-service, 0–100. It is worked out from what the airline does: it is not a setting.',
    body: (c) => ['Eight things are weighed: fare rules and service on board (20% each), cabins (15%), turn times, network, loyalty and lounges, fees (10% each) and the variety of the fleet (5%).',
      'Under 14 ultra-low-cost · under 42 low-cost · under 62 hybrid · under 82 full-service · above that premium full-service.',
      'Neither end is better: a low-cost airline needs costs low enough for its fares, a full-service one needs fares that pay for what it offers.', c.me?.style && ['Yours', `${c.me.style.label} · ${c.me.style.score} of 100`]] },
  depPreset: { term: 'How much deputies do', cat: 'commercial', short: 'One choice instead of seven switches: how much of the airline the deputies run for you.',
    body: () => [['Hands-off', 'deputies set fares and frequencies, open routes with idle aircraft, renew the fleet and the leases'], ['Balanced', 'deputies set fares and frequencies and keep the airline solvent; routes and fleet are yours'],
      ['Hands-on', 'you set fares and frequencies; deputies only renew leases and step in before the cash runs out'], { note: 'A preset only flips the switches: each one can still be changed on Commercial › Deputies.' }] },
  maint: { term: 'Maintenance spend', cat: 'commercial', short: 'What you spend against the manufacturer’s programme.',
    body: (c) => [`${range(c.L.maintPct, (v) => pct(v))}. At the bottom: 6 points off punctuality, cancelled flights and four times the risk of a finding. At the top: +2.5 points, a sixth of the risk and better resale values (±7%).`,
      'A finding is a fine, 5 points of reputation and the oldest third of a type grounded for a month.'] },
  product: { term: 'Onboard product', cat: 'commercial', short: 'Meals, drinks, cabin crew and entertainment: each has a cost per passenger and adds to the service score.',
    body: (c) => [`Meals on flights longer than a threshold you choose; cabin crew ${range(c.L.crew)} per 50 seats (the benefit flattens); entertainment by generation: ${(c.S.ife || []).filter((x, i) => i > 0).map((x) => `${x.label.toLowerCase()} (${x.from})`).join(', ')}.`] },
  codeshare: { term: 'Codeshare', cat: 'commercial', short: 'Two player airlines sell connections onto each other’s flights on one ticket.',
    body: () => ['Both sides must propose it. Either side can end it at any time.'] },
  alliance: { term: 'Alliance', cat: 'commercial', short: 'Star Alliance (1997), oneworld (1999), SkyTeam (2000): members feed each other’s long-haul hubs.',
    body: (c) => [`+32% demand beyond the gateway at the alliance’s foreign hubs. Seats are won on the docket; dues ${c.$(c.P.allianceDues)} a month; you need a service score of 2.6 and a lounge.`,
      { note: 'Leaving costs twelve months of dues and locks you out of alliances for a year.' }] },
  depPricing: { term: 'Pricing deputy', cat: 'commercial', short: 'Sets the leisure and business fare on every route each month, around your price position.',
    body: () => ['Up where flights fill, down where they do not, within the era’s fare regulation; it also does the seasons. Switch it off per route to set fares by hand.'] },
  depLf: { term: 'Load-factor rule', cat: 'commercial', short: 'A deputy that adds a daily round trip where demand is turned away at a profit, and cuts one where a route loses money on thin loads.',
    body: () => ['It assigns an aircraft itself, respects your spares and needs slots, rights and gates like any flight. It reports the routes it changed in the inbox.'] },
  depGrowth: { term: 'Growth deputy', cat: 'commercial', short: 'Puts idle aircraft on the advisor’s best new routes: the deployment plan for deliveries.',
    body: () => ['Only routes the planner expects to earn at least the monthly profit you set. It acts every other month and leaves your spares alone.'] },
  depFleet: { term: 'Fleet deputy', cat: 'commercial', short: 'Fits hush kits ahead of the Stage 3 deadline.', body: () => [] },
  depSolvency: { term: 'Solvency deputy', cat: 'commercial', short: 'When cash and credit run out it cuts losing flying, then sells and leases back aircraft.',
    body: () => ['It acts only when the airline is insolvent. Its sales cannot be undone.'] },
  depLease: { term: 'Lease-renewal deputy', cat: 'commercial', short: 'Renews aircraft leases as they end, at the rent of the day.', body: () => ['It renews only aircraft that are still needed. Off, or for an aircraft marked “return at lease end”: the aircraft goes back to its lessor when the lease ends.'] },
  depRenew: { term: 'Fleet-renewal deputy', cat: 'commercial', short: 'Every quarter, aircraft older than the age you set hand their timetables to younger ones.',
    body: () => ['Idle younger aircraft beyond your spares are used first; otherwise it bids on a used aircraft or orders a new one (at most two a quarter), then sells or returns the old one.', 'Away and holiday airlines run it at 26 years.'] },
  chief: { term: 'Chief of staff', cat: 'game', short: 'Every deputy at once.',
    body: () => ['Switched on by holiday mode, or by itself after 24 game months without an order from a human (the airline is then shown as away).'] },
  advisor: { term: 'Network advisor', cat: 'commercial', short: 'Scores changes to your network with the same demand model the month uses.',
    body: () => ['Each suggestion states the monthly profit it expects. Apply acts at once; Plan opens the route planner with the idea filled in.'] },

  // ------------------------------------------------------------------ people
  wage: { term: 'Wage index', cat: 'people', short: 'Your pay scale against the industry’s: 1.00 is the union standard, 0.78 the non-union norm.',
    body: () => ['Crew costs scale with it. Pay above the group’s norm lifts morale; pay below drags it down.'] },
  morale: { term: 'Morale', cat: 'people', short: '0–100. It moves 8% of the way toward its target every month.',
    body: () => ['Target: 56, plus 110 × (wage index − norm), profit sharing, 6 if the last deal met the union’s ask; growth helps, cuts and bankruptcy hurt.',
      '10 points of pilot morale ≈ 1.5 points of punctuality; 10 points of cabin & ground morale ≈ 1.5% of traveller appeal. Under 60 the strike risk climbs.'] },
  ask: { term: 'Union ask', cat: 'people', short: 'The raise the union opens with: 2% + 0.6 × your recent margin + 0.5 × (1 − wage index), between −10% and +15%.',
    body: () => ['It signs for about half the ask: more for a scope or productivity step, less with profit sharing. The exact bottom line is not shown; a rejection costs morale and tells you only whether the two sides are far apart, some way apart or close. The union never refuses its own opening figure on a plain four-year deal.'] },
  profitShare: { term: 'Profit sharing', cat: 'people', short: 'A share of pre-tax profit paid to employees (0–20%).',
    body: () => ['Each point lowers the raise the union will accept by about 0.3 points and lifts morale. It costs nothing in a losing year.'] },
  prodStep: { term: 'Productivity step', cat: 'people', short: 'Work-rule changes that lower crew cost per hour flown.', body: () => ['The union wants about 4.5 points more raise for each step; at most three steps.'] },
  holdout: { term: 'Holding out', cat: 'people', short: 'Leaving a contract open: pay freezes in dollars while inflation erodes it.',
    body: (c) => ['Morale falls 2.5 points a month. On signing, half the erosion is restored and half the saving is paid as back pay.',
      `After ${c.W ? plural('month', Math.max(6, c.W)) : 'six months or a decision window'} comes a 2-month cooling-off, then a strike can start.`] },
  strike: { term: 'Strike', cat: 'people', short: 'After the cooling-off, a monthly chance of 4% + 15% × (60 − morale) ÷ 50.',
    body: () => ['A pilot strike grounds every mainline flight (contract regional partners keep flying); a cabin & ground strike cancels about 60% of flights.', 'It lasts 1–3 months and settles at the union’s full ask.'] },
  laborDefault: { term: 'Labor default', cat: 'people', short: 'If you make no offer within one decision window, your negotiators sign about 2.5 points above the union’s bottom line: bargaining yourself is worth it.', body: (c) => [c.W && ['Decision window', win(c)]] },

  // ------------------------------------------------------------------ finance
  loan: { term: 'Aircraft loan', cat: 'finance', short: 'Borrowing secured on aircraft, at the base rate plus your credit spread, fixed at signing. A loan on a new delivery runs 12 years.',
    body: (c) => [c.w.baseRate != null && ['Base rate', pct(c.w.baseRate, 1)], c.me?.credit && ['Your spread', pct(c.me.credit.spread, 1)]] },
  refi: { term: 'Refinancing', cat: 'finance', short: 'Borrow against owned aircraft that carry no loan.', body: (c) => [`Up to ${pct(c.P.refiPct ?? 0.6)} of appraised value, for a 2% fee.`] },
  issue: { term: 'Share issue', cat: 'finance', short: 'Sell new shares for cash.',
    body: (c) => [`Up to ${pct(c.P.maxIssuePct ?? 0.2)} of the shares in a year, at ${pct(c.P.issueDiscount ?? 0.1)} below their value. The founders own a smaller part afterwards, so the stake index falls by that share.`, { note: 'Cannot be undone: there are no buybacks.' }] },
  tax: { term: 'Tax', cat: 'finance', short: '30% of profit, after earlier losses have been used up (loss carry-forward).', body: (c) => [c.me && ['Losses carried forward', money(c.me.lossCarry || 0)]] },
  cashYield: { term: 'Interest on cash', cat: 'finance', short: 'Working cash earns the base rate less 4.5 points.', body: (c) => [c.w.baseRate != null && ['Base rate', pct(c.w.baseRate, 1)], c.w.baseRate != null && ['Cash earns', pct(Math.max(0, c.w.baseRate - 0.045), 1)]] },
  insolvency: { term: 'Insolvency', cat: 'finance', short: 'Cash and credit are both gone.',
    body: (c) => [`The solvency deputy acts first. If the airline is still insolvent after ${win(c)}, it files for bankruptcy protection.`] },
  bankruptcy: { term: 'Bankruptcy protection', cat: 'finance', short: 'Chapter 11 (US) or CCAA (Canada): the airline keeps flying under court protection.',
    body: () => ['Unsecured debt is halved, wage indices fall 20%, founders are diluted 50–85%, reputation −15, a rescue loan arrives. Leases can be returned without penalty; no new orders.',
      'A second failure within 36 months liquidates the airline; its player may found a startup.'] },
  dollars: { term: 'Dollars', cat: 'finance', short: 'All money is in dollars of the game date (nominal).',
    body: (c) => { const c81 = c.S.history?.cpi?.[1981]; return [c81 && c.w.cpi ? ['Prices since 1981', `×${(c.w.cpi / c81).toFixed(2)}`] : null, c.w.fuel != null && ['Jet fuel', `${usd(c.w.fuel, 2)} a gallon`], c.w.baseRate != null && ['Base interest rate', pct(c.w.baseRate, 1)]]; } },

  // ------------------------------------------------------------------ the game
  window: { term: 'Decision window', cat: 'game', short: 'Nothing contested or irreversible resolves faster than this.',
    body: (c) => ['It sizes every deadline: docket lots, labor defaults, trade offers, used-aircraft listings, the road from insolvency to bankruptcy.', c.W && ['In this game', win(c)]] },
  deadline: { term: 'Deadlines', cat: 'game', short: 'Every deadline is shown as a game month and, in clock mode, the real time until it.',
    body: (c) => [c.clock ? `A month lasts ${c.g.settings.tickMinutes} minutes of real time here.` : 'In end-turn mode it is counted in turns: a month passes when End month is pressed.', 'Orders take effect when the month runs; being online at a particular minute earns nothing.'] },
  docket: { term: 'The docket', cat: 'game', short: 'Sealed-bid auctions for slots, international rights, Essential Air Service contracts and alliance seats.',
    body: (c) => ['Every winner pays the same clearing price: the highest losing bid, or the reserve when all bids fit. The industry also bids for slots and rights.',
      'A bid can be changed or withdrawn until the lot closes; a winning bid is paid at once and cannot be undone.', c.g?.docketNext != null && ['Next closing', `end of ${dateOf(c.g.docketNext)}${c.rt(c.g.docketNext - c.g.t + 1) ? ` · ${c.rt(c.g.docketNext - c.g.t + 1)}` : ''}`]] },
  reverse: { term: 'Reverse auction', cat: 'game', short: 'For subsidies: the lowest ask wins and is paid the next-lowest ask.', body: () => ['Bid at or below the ceiling. Used for Essential Air Service contracts.'] },
  trade: { term: 'Trade', cat: 'game', short: 'A bundle of slots, rights, gates, aircraft, routes and cash exchanged between two airlines.',
    body: (c) => [`Cash only changes hands alongside assets. An offer expires after ${win(c)}; it can be withdrawn or declined until accepted.`, { note: 'An accepted trade cannot be undone.' }] },
  endMonth: { term: 'End month', cat: 'game', short: 'Runs the month for every airline: flights, fares, costs, deputies, the market, docket closings.',
    body: () => [{ note: 'Cannot be undone, except by the host rewinding the whole game to a January snapshot.' }] },
  away: { term: 'Away', cat: 'game', short: 'No order from a human for 24 game months: the chief of staff runs every deputy until someone returns.', body: () => [] },
  holiday: { term: 'Holiday mode', cat: 'game', short: 'Hand the airline to the chief of staff (every deputy on) until you switch it off.', body: () => [{ note: 'Costs nothing; switch it off at any time.' }] },
  ready: { term: 'Ready', cat: 'game', short: 'Tell the game you have nothing more to do this month.', body: () => ['When every active airline is ready the month runs at once instead of waiting for the clock. Clears itself each month.'] },
  rewind: { term: 'Rewind', cat: 'game', short: 'The host can take the whole game back to any January that has been played.', body: () => [{ note: 'Everything every airline did after that January is lost.' }] },

  // ------------------------------------------------------------------ further terms the screens use
  mct: { term: 'Minimum connecting time', cat: 'network', short: 'The shortest layover a passenger can be sold between two of your flights.',
    body: (c) => [['Hub', `${c.P.mct?.hub ?? 35} min, up to ${c.P.maxWait?.hub ?? 180} min`], ['Focus city', `${c.P.mct?.focus ?? 50} min, up to ${c.P.maxWait?.focus ?? 150} min`], { note: 'Ordinary stations sell no connections.' }] },
  airportSize: { term: 'Airport traffic', cat: 'network', short: 'Millions of passengers a year who begin or end their trip at the airport: the size of its own market, not counting people changing planes.',
    body: () => ['Airports outside the US and Canada count only their North America traffic.'] },
  costLevel: { term: 'Airport cost level', cat: 'network', short: 'A multiplier on landing fees, gate rent and station costs at the airport: 1.00 is typical, big-city airports cost more.', body: () => [] },
  runwayClass: { term: 'Runway class', cat: 'network', short: 'How long the runway is, 1 (short) to 4 (long). An aircraft type needs at least its own class at both ends of a route.', body: () => [] },
  frequency: { term: 'Frequency', cat: 'fares', short: 'Round trips a week on a route. More departures means more travellers find a flight at the hour they want.',
    body: () => ['Business travellers value frequency more than leisure travellers. Flights bunched within 40 minutes of each other add little, and red-eye departures count for less.', 'The Rest of Industry flies about one flight for every 95 travellers a day.'] },
  ramp: { term: 'New-route ramp', cat: 'fares', short: 'Travellers take time to find a new route: it starts at 60% of its appeal and reaches full strength after 4 months.', body: () => [] },
  fareBounds: { term: 'Legal fare range', cat: 'fares', short: 'How far from the reference fare you may price. Regulation narrows it until the market is freed.',
    body: (c) => [`US domestic fares are free from ${yr(c.H.usFareFreedom)}, Canada’s from ${yr(c.H.caDeregulation)}. International routes stay bounded until Open Skies.`] },
  bizShare: { term: 'Business share', cat: 'fares', short: 'The part of a market’s travellers flying on business (5–70%).',
    body: () => ['Higher between business cities and on short routes, lower to holiday destinations. Business travellers pay more, mind the fare less and care about frequency, punctuality and service.'] },
  bookValue: { term: 'Book value', cat: 'fleet', short: 'What the accounts carry an owned aircraft at: its cost less depreciation so far.', body: () => ['Selling above book is a gain, below it a loss; both land in that month’s profit but not in core earnings.'] },
  standingOrder: { term: 'Standing buy order', cat: 'fleet', short: 'An instruction to bid automatically on used aircraft of a type as they are listed, up to your price and count.', body: () => [{ note: 'Cancel it at any time; aircraft already bought stay bought.' }] },
  markedEquity: { term: 'Marked equity', cat: 'finance', short: 'Cash + deposits + aircraft at appraisal less 10% − debt.', body: (c) => [c.me?.mark != null && ['Yours', money(c.me.mark)], c.me?.equity != null && ['Equity value', money(c.me.equity)]] },
  coreEarnings: { term: 'Core earnings', cat: 'finance', short: 'Net profit without gains on asset sales and forgiven debt.', body: () => ['The stake index values the airline on its five-year average, so selling aircraft at a gain does not raise the multiple.'] },
  severance: { term: 'Severance', cat: 'people', short: 'Cutting the timetable by more than 6% in a month costs severance pay and morale.', body: () => [] },
  breakEvenLf: { term: 'Break-even load factor', cat: 'results', short: 'The load factor at which revenue just covers cost: CASM ÷ yield (roughly).', body: (c) => [c.last && c.last.yield > 0 && ['Yours, last month', pct(c.last.casm / c.last.yield)], c.last && ['Actual load factor', pct(c.last.lf, 1)]] },
};

/** the entry's parts, evaluated against the live game (null-safe) */
function partsOf(e) { try { return (e.body?.(ctx()) || []).filter((p) => p != null && p !== false && p !== ''); } catch { return []; } }
/**
 * gloss(id, ...extra) → tooltip text for a glossary entry, with this game's numbers; `extra` parts (strings, [label, value] rows, { note }, { warn })
 * are appended, so a screen can add what is specific to the thing under the pointer. An unknown id returns just the extra parts.
 */
export function gloss(id, ...extra) {
  const e = GLOSSARY[id];
  if (!e) return tip(null, ...extra);
  const parts = partsOf(e), rows = parts.filter(Array.isArray), rest = parts.filter((p) => !Array.isArray(p));
  const xr = extra.filter(Array.isArray), xo = extra.filter((p) => !Array.isArray(p));
  return tip(e.term, e.short, ...rest.filter((p) => typeof p === 'string'), ...xo.filter((p) => typeof p === 'string'), ...xr, ...rows, ...rest.filter((p) => typeof p === 'object'), ...xo.filter((p) => p && typeof p === 'object'));
}
/** the one-sentence definition only: glossShort('lf') → "Load factor: passenger-miles sold ÷ seat-miles flown…" (for table headers that need less) */
export const glossShort = (id) => { const e = GLOSSARY[id]; return e ? tip(e.term, e.short) : ''; };
/** the term's display name */
export const termOf = (id) => GLOSSARY[id]?.term || id;

/** Term: an inline word that explains itself — `<${Term} id="slots">slots<//>`; without children it prints the term's name. props: id, extra (parts appended to the tooltip), pos */
export function Term({ id, children, extra, pos }) {
  const e = GLOSSARY[id];
  if (!e) return children ?? null;
  return html`<span class="term" tabindex="0" data-tip=${gloss(id, ...(extra || []))} data-tip-pos=${pos}>${children ?? e.term.toLowerCase()}</span>`;
}

/** GlossaryList: every entry, grouped, with a search box (Game › Handbook). The numbers are this game's, today. */
export function GlossaryList() {
  const [q, setQ] = useState('');
  const all = useMemo(() => Object.entries(GLOSSARY).map(([id, e]) => { const parts = partsOf(e); return { id, e, parts, hay: `${e.term} ${e.short} ${parts.map((p) => (Array.isArray(p) ? p.join(' ') : typeof p === 'object' ? p.note || p.warn || '' : p)).join(' ')}`.toLowerCase() }; }), [getStore().game?.game?.t]);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? all.filter((x) => words.every((w) => x.hay.includes(w))) : all;
  return html`<div class="glossary">
    <div class="row mb-2">
      <input class="input" style="max-width:320px" type="search" value=${q} placeholder="Search the glossary: slots, yield, heavy check…" aria-label="Search the glossary" onInput=${(e) => setQ(e.target.value)} />
      <span class="muted small">${hits.length === all.length ? `${all.length} terms` : `${hits.length} of ${all.length} terms`} · the same text appears when you hover the term anywhere in the game</span>
    </div>
    ${hits.length === 0 && html`<p class="muted">Nothing matches “${q}”. Try a shorter word.</p>`}
    ${CATS.map(([cat, label]) => { const list = hits.filter((x) => x.e.cat === cat).sort((a, b) => a.e.term.localeCompare(b.e.term)); return list.length === 0 ? null : html`<section key=${cat}>
      <h4>${label}</h4>
      <dl class="gl-list">${list.map(({ id, e, parts }) => html`<div class="gl-item" key=${id} id=${`gl-${id}`}>
        <dt>${e.term}</dt>
        <dd>${e.short}${parts.filter((p) => typeof p === 'string').map((p, i) => html` <span key=${i}>${p}</span>`)}
          ${parts.some(Array.isArray) && html`<span class="gl-rows">${parts.filter(Array.isArray).map((p, i) => html`<span key=${i}><span class="muted">${p[0]}</span> <b class="num">${p[1]}</b></span>`)}</span>`}
          ${parts.filter((p) => !Array.isArray(p) && typeof p === 'object').map((p, i) => html` <span class="muted" key=${'n' + i}>${p.note || p.warn}</span>`)}</dd>
      </div>`)}</dl>
    </section>`; })}
  </div>`;
}
