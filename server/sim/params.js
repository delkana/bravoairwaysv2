// Every tunable number in one place. Dollar amounts are 2020 dollars unless noted (scaled by CPI at runtime).

export const P = {
  // ---- demand / choice model ----
  potential: 1.15,          // potential demand vs realised real-world traffic
  noFly: 0.6, noFlyEAS: 1.2, // attractiveness of "don't fly / drive"
  roiPaxPerFlight: 95, roiMinFreq: 3, roiMatchFloor: 0.85,
  roiErodeMonths: 24, roiDrift: 0.07, roiDeadband: 0.1, roiPaxShareFull: 0.8, roiIntlFloor: 0.4, roiReentryFrom: 1.15, roiReentrySpan: 0.4, roiReentryMax: 0.8, roiHubMult: 1.6, roiHubCap: 0.85, roiHubMinDeps: 40,
  marketKappa: { biz: 0.9, leis: 1.6 }, // market size x exp(-kappa * (average fare / reference - 1)): elasticity rises with price
  allianceBeyond: 0.32,
  fareBeta: { biz: 1.25, leis: 3.0 },  // utility = -beta * (fare / reference): linear, so elasticity rises with price
  freqBeta: { biz: 1.15, leis: 0.95 },
  connPenalty: { biz: 1.8, leis: 1.3 },  // a one-stop itinerary is worth about a sixth (business) or a quarter (leisure) of a nonstop at the same frequency
  timeBeta: { biz: 0.22, leis: 0.1 },     // per extra hour vs fastest possible
  repBeta: { biz: 0.012, leis: 0.007 },    // per reputation point vs 50
  serviceBeta: { biz: 0.11, leis: 0.035 }, // per service level vs 3
  ontimeBeta: { biz: 1.6, leis: 0.5 },     // per unit on-time vs 0.8
  loyaltyBeta: 1.6,         // × ffp strength × share of departures in home metro (biz only; leis ×0.35)
  loungeBeta: 0.07,         // per lounge level at an endpoint (biz)
  premiumCabinBeta: 0.12,   // biz bonus for having a premium cabin on flights > 2.5 h
  rampMonths: 4, rampStart: 0.6,
  recapture: 0.55,
  circuity: 1.45, circuityShort: 1.8, minConnDist: 250,
  connDiscount: 0.93,
  airlineNest: 0.65,        // <1 damps the benefit of one airline offering many itineraries in a market

  // ---- world size by player count ----
  hUS: (n) => Math.min(1, 0.18 + 0.09 * n),
  hCA: (n) => Math.min(1, 0.6 + 0.18 * n),
  capScale: (n) => Math.min(1, 0.16 + 0.085 * n),
  // runway congestion (congest.js): players' share of an airport's runway capacity on top of capScale; punctuality lost per flight
  // end = k × (use − free)^1.5 above 'free' use of it, at most 'max'; 'move': lost at an airport in the month it moves
  congest: { share: 1, free: 0.8, k: 0.28, max: 0.12, move: 0.04 },
  // moving to a replacement airport (2020 dollars): per station, per gate held, doubled at a hub
  moveCost: { station: 150e3, gate: 40e3 },
  hShareBase: 0.2, hShareSlope: 1.4, // the industry cap also lifts as players carry more of the real traffic

  // ---- stations / hubs ----
  station: { fixed: 22e3, depsPerGate: 8 },
  focus: { fixed: 140e3, depsPerGate: 8, q: 0.5, lay: 2.2 },
  hub: { fixed: 520e3, perDep: 9e3, rollingDeps: 9, rollingQ: 0.65, rollingLay: 1.9, bankLay: 1.0, bankLabor: 1.1, bankLaborPeaky: 1.15, minBanks: 3, maxBanks: 6 },
  mct: { hub: 35, focus: 50 }, maxWait: { hub: 180, focus: 150 }, // minutes: minimum connecting time and longest sold layover
  bankDepOffset: 30, gateDwell: 55, schedPad: 5,
  regionalGateUse: 0.5, wideGateUse: 1.5,
  gateRent: 30e3,           // per gate-month × airport cost level
  slotFee: 1500,            // per slot-month admin fee
  gateHoldFactor: 1.25, gateHoldExtra: 2,

  // ---- operating policies ----
  archetypes: {
    trunk: { label: 'Trunk carrier', blurb: 'An established full-service airline: about fifteen jets including widebodies, loyal business travellers — and 1970s costs and debt.',
      turn: 'std', wage: 1.08, union: true, rep: 60, struct: 'complex', service: 3, cash: 42e6, revolver: 30e6, debtRate: 0.095, gates: 12 },
    local: { label: 'Local-service carrier', blurb: 'A small jet operator: about eight aircraft, moderate costs and room to grow in either direction.',
      turn: 'quick', wage: 1.03, union: true, rep: 50, struct: 'medium', service: 3, cash: 16e6, revolver: 10e6, debtRate: 0.11, gates: 6 },
    startup: { label: 'Startup', blurb: 'Two to four leased jets, cheap non-union labor, fast turns and simple low fares. Small, nimble, fragile.',
      turn: 'fast', wage: 0.74, union: false, rep: 42, struct: 'simple', service: 2, cash: 18e6, revolver: 5e6, debtRate: 0, gates: 2 },
  },
  // starting fleets for a 1981 founding: [model, count, youngest age, oldest age]
  fleetPresets: {
    // about fifteen aircraft. Measured: adding elderly aircraft on top made every trunk start worse (they sat idle or flew at a loss)
    trunk: [
      { id: 'airbus', label: 'Early Airbus adopter', blurb: 'A300 twins sip fuel but cannot cross oceans yet; 727s and DC-9s do the rest.', fleet: [['B722', 7, 4, 11], ['DC93', 4, 7, 13], ['A30B', 3, 1, 4]] },
      { id: 'modern', label: 'New-generation fleet', blurb: 'Four factory-fresh MD-80s, DC-9s, a few 727s and two DC-10s. Lower fuel bills and fewer widebody seats to fill.', fleet: [['MD82', 4, 0, 1], ['DC93', 6, 7, 13], ['B722', 3, 4, 11], ['DC101', 2, 5, 9]] },
      { id: 'boeing', label: 'Boeing fleet', blurb: '727s for the trunk routes, 737s for the thin ones, and one early 747: huge, thirsty, three in the cockpit.', fleet: [['B722', 9, 4, 11], ['B732', 5, 3, 10], ['B741', 1, 8, 11]] },
      { id: 'douglas', label: 'Douglas fleet', blurb: 'DC-9s in two sizes and five DC-10s. One manufacturer, flexible gauge, a lot of widebody seats to fill.', fleet: [['DC93', 6, 7, 13], ['DC95', 4, 3, 6], ['DC101', 3, 5, 9], ['DC103', 2, 3, 8]] },
      { id: 'tristar', label: '727s and TriStars', blurb: 'A big 727 fleet, older 727-100s for short hops, and L-1011s for the dense routes.', fleet: [['B722', 8, 4, 11], ['B721', 4, 12, 16], ['L101', 3, 4, 8]] },
      { id: 'longhaul', label: 'Long-range TriStars', blurb: 'Three nearly new L-1011-500s that can cross oceans, with 727s and 737s at home. Built for a city with overseas traffic, and carrying the debt of new widebodies.', fleet: [['B722', 8, 4, 11], ['B732', 4, 3, 10], ['L105', 3, 0, 2]] },
    ],
    local: [
      { id: 'dc9', label: 'DC-9 operator', blurb: 'Eight DC-9s, two of them the short early model. Simple, sturdy, common.', fleet: [['DC93', 6, 6, 13], ['DC91', 2, 13, 15]] },
      { id: 'b737', label: '737 operator', blurb: 'Seven 737-200s: two-pilot cockpits and a little more range than the DC-9.', fleet: [['B732', 7, 3, 11]] },
      { id: 'smalljets', label: 'Small-jet mix', blurb: 'Fokker F28s for thin routes plus DC-9s: cheap to fill, two families to support.', fleet: [['F284', 5, 2, 5], ['DC93', 4, 6, 13]] },
      { id: 'oneeleven', label: 'One-Eleven operator', blurb: 'Nine BAC One-Elevens: paid for and cheap to buy more of, but noisy, short-legged and about to go out of production.', fleet: [['BA11', 9, 6, 13]] },
      { id: 'b727', label: '727 hand-me-downs', blurb: 'Six elderly 727-100s bought from a trunk: range and seats for longer routes, three in the cockpit and a thirst to match.', fleet: [['B721', 6, 12, 17]] },
      { id: 'fokker737', label: '737s and Fokkers', blurb: 'Four 737-200s for the main routes and five F28s for the thin ones.', fleet: [['B732', 4, 3, 11], ['F284', 5, 2, 5]] },
    ],
    startup: [
      { id: 'b737', label: 'Three leased 737-200s', blurb: 'The classic low-fare starter kit.', fleet: [['B732', 3, 6, 11]] },
      { id: 'dc9', label: 'Four leased DC-9-10s', blurb: 'Old, small and cheap to rent: more aircraft, fewer seats each.', fleet: [['DC91', 4, 13, 15]] },
      { id: 'b727', label: 'Two leased 727-200s', blurb: 'Hard mode: big aircraft for a newcomer. Only dense routes will fill them.', fleet: [['B722', 2, 6, 11]] },
      { id: 'f28', label: 'Four leased F28s', blurb: 'Small jets for thin routes nobody else wants. Short range, few seats, easy to fill.', fleet: [['F284', 4, 2, 5]] },
      { id: 'b721', label: 'Three leased 727-100s', blurb: 'Elderly trijets at bargain rents: they reach across the country, with three crew and a heavy fuel bill.', fleet: [['B721', 3, 12, 17]] },
      { id: 'oneeleven', label: 'Four leased One-Elevens', blurb: 'British short-haul jets nobody is queuing for: the cheapest hundred seats you can rent.', fleet: [['BA11', 4, 8, 13]] },
    ],
  },
  premiumGens: [null, { label: 'Recliners', from: 1981 }, { label: 'Sleeper seats', from: 1989 }, { label: 'Lie-flat beds', from: 2000 }, { label: 'Suites', from: 2012 }],
  regionalStage: { 19: 300, 34: 450, 50: 500, 76: 600, jet50: 1100, jet76: 1400 },
  turnPolicies: {
    std: { label: 'Standard turns (45 min)', turn: 0.75, day: 12.6, ontime: 0.01, serviceMax: 5, connAdj: 0, ground: 1 },
    quick: { label: 'Quick turns (37 min)', turn: 0.62, day: 13.2, ontime: 0, serviceMax: 4, connAdj: 0, ground: 1 },
    fast: { label: 'Fast turns (27 min)', turn: 0.45, day: 14.2, ontime: -0.012, serviceMax: 3, connAdj: -0.2, ground: 1.06 },
  },
  fareStruct: { // multipliers on the reference fares, distribution cost factor, connection appeal
    complex: { label: 'Fenced fares', leis: 1.0, biz: 1.0, dist: 1.0, connAdj: 0 },
    medium: { label: 'Semi-restricted', leis: 0.97, biz: 0.84, dist: 0.9, connAdj: -0.15 },
    simple: { label: 'Simple low fares', leis: 0.93, biz: 0.66, dist: 0.6, connAdj: -0.45 },
  },
  ancillary: {
    bundled: { label: 'Bundled', perPax: 0, service: 0, leisBias: 1 },
    bags: { label: 'Bag fees', perPax: 9, service: -0.3, leisBias: 0.97 },
    unbundled: { label: 'Unbundled', perPax: 24, service: -1.0, leisBias: 0.88 },
  },
  rm: [{ lf: 0.74, prot: 0.55, from: 1981 }, { lf: 0.80, prot: 0.7, from: 1985 }, { lf: 0.86, prot: 0.85, from: 1995 }, { lf: 0.91, prot: 0.95, from: 2010 }], // automatic by era
  wideTurnAdd: 0.6, longHaulTurn: 1.75, // hours
  spareThreshold: 0.92, overUtilCompletion: 0.006,
  growthStrainAbove: 0.3,
  restructureMonths: 12, restructurePctRev: 0.03,

  // ---- unit costs (2020 $) ----
  productivity: [[1981, 1.0], [1990, 0.98], [2000, 0.91], [2004, 0.73], [2010, 0.62], [2020, 0.58], [2031, 0.56]], // real non-fuel unit cost index
  denseBiz: 0.3, denseLeis: 0.07, noPremiumBiz: 0.1, // comfort: tight pitch and no premium cabin cost you travellers, business ones most
  cockpitBase: 440, cockpitPerSeat: 2.9, cockpit3: 1.38,
  cabinPerHr: 68, seatsPerFA: 42,
  maintPerHr: 880, smallFamily: 5, smallFamilyMaint: 1.25, heavyCheckPct: 0.045, heavyCheckMonths: [72, 96],
  landingPerTonne: 6.5, paxFee: 5.5,
  groundNB: 800, groundWB: 2300, groundRJ: 330,
  service: [null, { pax: 1.2, hr: 0.6 }, { pax: 2.6, hr: 1.6 }, { pax: 4.2, hr: 3.0 }, { pax: 6.5, hr: 5.0 }, { pax: 9.5, hr: 8.0 }],
  overheadPct: 0.075, overheadFixed: 480e3, canadaFuel: 1.12,
  salesPct: [0.085, 0.03], salesYears: [1981, 2012], // reservations, ticket offices and advertising as a share of revenue, falling with the internet
  familyFixed: 300e3,
  maintProg: {
    lean: { cost: 0.86, reliab: -0.03, incident: 2.4, resale: 0.93, label: 'Lean' },
    std: { cost: 1.0, reliab: 0, incident: 1.0, resale: 1.0, label: 'Standard' },
    prem: { cost: 1.14, reliab: 0.02, incident: 0.5, resale: 1.05, label: 'Premium' },
  },
  securityFromEvents: true,

  // ---- aircraft market ----
  depositPct: 0.15, launchDiscount: 0.2,
  volumeDisc: [[40, 0.14], [20, 0.11], [10, 0.08], [5, 0.04]],
  leaseDeprec: 0.005, leaseMargin: 0.015, leaseDepositMonths: 3, leaseEarlyMonths: 6,
  dealerHaircut: 0.88, saleLeaseback: 0.90, usedLoanPct: 0.75, refiPct: 0.6, refiFee: 0.02, cashYieldSpread: 0.045,
  usefulLife: 30, scrapPct: 0.04,
  hushkitPct: 0.06, reconfigPct: 0.012,

  // ---- finance ----
  loanTermMonths: 144, creditLinePctRev: 0.9, // credit line = 0.9 × monthly revenue
  taxRate: 0.3,
  window: { clock: 12, manual: 3 }, // decision window in game months
  equityBookFloor: 0.35, equityMultiple: 7, equityMonths: 60, maxIssuePct: 0.2, issueDiscount: 0.1,
  decadePts: [10, 8, 6, 5, 4, 3, 2, 1, 1, 1],

  // ---- labor ----
  moraleDrift: 0.08, moraleBase: 56, moraleWage: 110, normUnion: 1.0, normNonUnion: 0.78,
  strikeBase: 0.15, maxProdSteps: 3,
  scopeLevels: [
    { label: 'Turboprops and jets up to 50 seats, 20% of block hours', maxCls: 50, share: 0.2 },
    { label: 'Up to 50 seats, 35% of block hours', maxCls: 50, share: 0.35 },
    { label: 'Up to 76 seats, 45% of block hours', maxCls: 76, share: 0.45 },
    { label: 'Up to 76 seats, 65% of block hours', maxCls: 76, share: 0.65 },
  ],

  // ---- regional ----
  regionalOwnedDisc: 0.88, regionalOwnedSetup: 12e6, regionalOwnedFixed: 260e3, regionalMargin: 0.78, // the regional partner flies at cost less this: thin spokes that feed a hub can pay

  // ---- commercial ----
  ffp: { low: { cost: 0.008, pull: 0.5 }, med: { cost: 0.018, pull: 1.0 }, high: { cost: 0.032, pull: 1.45 } },
  loungeSeat: 1000,         // per lounge seat per month x airport cost level
  allianceDues: 350e3, allianceMinService: 2.6,
};
