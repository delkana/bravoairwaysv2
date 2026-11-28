// How airports change through the game: replacement airports, new runways and terminals, closures.
//
// server/data/airports.json describes every airport as it is today. Each entry below is a dated change; its `was` block holds
// the values the airport had BEFORE that date (back to the previous change, or to the start of the game). So an airport's
// state in a given month is today's record with the `was` blocks of every change still to come laid over it, the earliest
// one winning.
//
//   { ap, at: "YYYY-MM", kind: "move" | "runway" | "terminal" | "close",
//     was: { name?, code?, icao?, lat?, lon?, gates?, cost?, cap?, acc?: [leisure, business], closed? },
//     title, text,                          // the news when it happens
//     announce?: "YYYY-MM", plan?: "text",  // the news when it is announced (plan: what was promised)
//     news?: [["YYYY-MM", title, text]] }   // anything in between (delays)
//
//   name / code / icao    what the airport was called and coded then (the game keys it by today's IATA code throughout, so routes,
//                         gates and slots carry over without moving: Seoul shows as GMP until Incheon opens)
//   lat / lon             where it was (maps and the flight tracker; distances and block times stay on today's site)
//   gates                 gate pool before scaling to the number of airlines (pools never shrink once reached)
//   cost                  airport cost level (landing fees, rents, station costs)
//   cap                   runway capacity: arrivals plus departures an hour in good conditions, all traffic
//   acc                   access weights for the metro's travellers (Mirabel's monopoly of Montreal's overseas flights)
//   closed                closed to passenger airlines
//
// kind "move" also charges the airlines stationed there a one-off move and costs them some punctuality in the month of the move.
// Capacity figures are rounded FAA / Transport Canada planning rates; gate counts for the old airports are approximate.

/** runway capacity today (movements an hour) where a round figure is known; other airports get one from their gates and runways */
export const CAP_NOW = {
  ATL: 190, ORD: 210, DFW: 270, DEN: 220, LAX: 150, JFK: 88, LGA: 78, EWR: 84, SFO: 105, SEA: 100, LAS: 102, MCO: 145, CLT: 150,
  PHX: 128, IAH: 140, MIA: 120, FLL: 70, BOS: 125, MSP: 150, DTW: 185, PHL: 110, DCA: 70, IAD: 135, BWI: 110, SLC: 130, SAN: 54,
  TPA: 102, PDX: 116, HNL: 120, MDW: 64, STL: 130, PIT: 140, CVG: 125, MEM: 140, CLE: 90, MCI: 120, BNA: 110, RDU: 80, SJC: 70,
  OAK: 70, SMF: 80, AUS: 70, SAT: 80, MSY: 80, IND: 100, CMH: 70, ANC: 100, SJU: 60, DAL: 50, HOU: 60,
  YYZ: 120, YUL: 70, YVR: 85, YYC: 90, YEG: 60, YOW: 50, YHZ: 40, YWG: 50, YTZ: 24,
};
/** runway capacity from gates and runway class, where CAP_NOW has no figure */
export const capGuess = (a) => Math.round(Math.max(24, Math.min(90, 10 + a.gates * 0.9)) * (a.rwy >= 4 ? 1 : a.rwy === 3 ? 0.85 : 0.7));

export const ERAS = [
  // ---- replacement airports in North America --------------------------------------------------------------------------
  {
    ap: 'DEN', at: '1995-02', kind: 'move',
    was: { name: 'Stapleton Intl', lat: 39.7742, lon: -104.8797, gates: 105, cost: 1.0, cap: 80 },
    title: 'Denver International opens',
    text: 'Stapleton closes overnight and Denver International opens 16 months late, its automated baggage system largely abandoned. Five runways replace Stapleton’s crosswind-bound layout, but landing fees and rents roughly double to pay for the $4.8 billion airport.',
    announce: '1989-09', plan: 'Denver breaks ground on a new airport 25 miles northeast of downtown to replace Stapleton, whose closely spaced runways jam up in bad weather. Opening is planned for October 1993.',
    news: [
      ['1993-03', 'Denver International delayed', 'Denver pushes the opening of its new airport from October to December 1993.'],
      ['1993-10', 'Denver International delayed again', 'The new airport will not open before March 1994; the automated baggage system is behind.'],
      ['1994-02', 'Denver International: May at the earliest', 'Opening slips to May 1994 as tests of the baggage system shred luggage in front of the press.'],
      ['1994-05', 'Denver International postponed indefinitely', 'The city calls off the May opening. Stapleton carries on while a conventional baggage system is built alongside the automated one.'],
      ['1994-09', 'Denver International to open in February', 'The city sets February 28, 1995 for the move from Stapleton.'],
    ],
  },
  {
    ap: 'DEN', at: '2003-09', kind: 'runway',
    was: { cap: 190 },
    title: 'Denver opens a sixth runway',
    text: 'Runway 16R/34L, the longest commercial runway in North America at 16,000 feet, raises Denver’s capacity in good weather to over 200 movements an hour.',
  },
  {
    ap: 'AUS', at: '1999-05', kind: 'move',
    was: { name: 'Robert Mueller Municipal', lat: 30.2994, lon: -97.7006, gates: 18, cost: 0.9, cap: 45 },
    title: 'Austin moves to Bergstrom',
    text: 'Austin-Bergstrom International opens on the former Bergstrom Air Force Base, with two long runways and 25 gates, replacing the cramped Robert Mueller airport in town.',
    announce: '1993-05', plan: 'Austin voters back turning the closing Bergstrom Air Force Base into the city’s new airport, to replace Robert Mueller Municipal by the end of the decade.',
  },
  {
    ap: 'XNA', at: '1998-11', kind: 'move',
    was: { name: 'Fayetteville Drake Field', code: 'FYV', icao: 'KFYV', lat: 36.0051, lon: -94.1701, gates: 4, cost: 0.8, cap: 30 },
    title: 'Northwest Arkansas Regional opens',
    text: 'Airline service moves from Fayetteville’s Drake Field, hemmed in by hills and short of runway, to the new Northwest Arkansas Regional Airport at Highfill (XNA).',
    announce: '1995-01', plan: 'Construction starts on a regional airport for Northwest Arkansas at Highfill, to take over from Fayetteville’s Drake Field in 1998.',
  },
  {
    ap: 'RSW', at: '1983-05', kind: 'move',
    was: { name: 'Fort Myers Page Field', code: 'FMY', icao: 'KFMY', lat: 26.5866, lon: -81.8633, gates: 5, cost: 0.8, cap: 30 },
    title: 'Southwest Florida Regional opens',
    text: 'Airline service at Fort Myers moves from Page Field to the new Southwest Florida Regional Airport (RSW), with a runway long enough for any airliner.',
    announce: '1981-01', plan: 'Southwest Florida Regional Airport, under construction east of Fort Myers, is due to take over from Page Field in 1983.',
  },
  {
    ap: 'ECP', at: '2010-05', kind: 'move',
    was: { name: 'Panama City-Bay County Intl', code: 'PFN', icao: 'KPFN', lat: 30.2121, lon: -85.6828, gates: 4, cost: 0.8, cap: 30 },
    title: 'Northwest Florida Beaches International opens',
    text: 'Panama City’s airport moves inland from the cramped Bay County field to a new airport (ECP), the first US airport built from scratch since 9/11. Southwest arrives with it.',
    announce: '2007-11', plan: 'Ground is broken on a replacement for Panama City-Bay County International, due in 2010.',
  },
  {
    ap: 'YMX', at: '1997-09', kind: 'terminal',
    was: { acc: [0.85, 0.75] },
    title: 'Montreal’s international flights return to Dorval',
    text: 'Scheduled international flights may use Dorval again. Since 1975 every Montreal flight overseas, to the Caribbean or to Mexico had to use Mirabel, 34 miles out of town; airlines start moving back at once.',
    announce: '1996-02', plan: 'Aéroports de Montréal will let scheduled international flights use Dorval from September 1997, ending Mirabel’s monopoly.',
  },
  {
    ap: 'YMX', at: '2004-11', kind: 'close',
    was: {},
    title: 'Mirabel closes to passengers',
    text: 'The last passenger flights leave Montreal-Mirabel. The terminal Ottawa built as Canada’s gateway of the future becomes a cargo and aircraft-assembly field.',
    announce: '2004-02', plan: 'Aéroports de Montréal will move Mirabel’s remaining passenger charters to Dorval and close the passenger terminal at the end of October 2004.',
  },

  // ---- new runways and terminals in North America ---------------------------------------------------------------------
  { ap: 'ATL', at: '1994-09', kind: 'terminal', was: { gates: 150 }, title: 'Atlanta opens Concourse E', text: 'Atlanta’s international concourse opens ahead of the 1996 Olympics, adding 24 widebody gates.' },
  { ap: 'ATL', at: '2006-05', kind: 'runway', was: { cap: 150 }, title: 'Atlanta’s fifth runway opens', text: 'Runway 10/28, built across a highway on a fill embankment, lifts Atlanta’s arrival rate by about a third.', announce: '2001-05', plan: 'Atlanta starts building a fifth runway, due in 2006.' },
  { ap: 'ATL', at: '2012-05', kind: 'terminal', was: { gates: 180 }, title: 'Atlanta opens the international terminal', text: 'The Maynard H. Jackson International Terminal and Concourse F open on Atlanta’s east side.' },
  { ap: 'ORD', at: '2008-11', kind: 'runway', was: { cap: 180 }, title: 'O’Hare opens its first new runway in decades', text: 'Runway 9L/27R, the first piece of the O’Hare Modernization Program, starts the change from crossing runways to an east–west parallel layout.', announce: '2005-09', plan: 'The FAA approves the O’Hare Modernization Program: six parallel east–west runways by about 2020.' },
  { ap: 'ORD', at: '2013-10', kind: 'runway', was: { cap: 190 }, title: 'O’Hare opens runway 10C/28C', text: 'A second new parallel runway opens at O’Hare.' },
  { ap: 'ORD', at: '2015-10', kind: 'runway', was: { cap: 200 }, title: 'O’Hare opens runway 10R/28L', text: 'A third new parallel runway opens at O’Hare.' },
  { ap: 'ORD', at: '2020-11', kind: 'runway', was: { cap: 205 }, title: 'O’Hare completes its parallel runways', text: 'Runway 9C/27C opens, completing the east–west layout of the O’Hare Modernization Program.' },
  { ap: 'DFW', at: '1996-10', kind: 'runway', was: { cap: 210 }, title: 'DFW opens its seventh runway', text: 'Runway 16R/34L lets DFW run three arrival streams at once in good weather.' },
  { ap: 'DFW', at: '2005-07', kind: 'terminal', was: { gates: 140 }, title: 'DFW opens Terminal D', text: 'DFW’s international terminal opens with the Skylink train between all terminals.' },
  { ap: 'DTW', at: '2001-12', kind: 'runway', was: { cap: 150 }, title: 'Detroit opens runway 4R/22L', text: 'A sixth runway at Detroit Metro allows triple arrivals.' },
  { ap: 'DTW', at: '2002-02', kind: 'terminal', was: { gates: 100 }, title: 'Detroit opens the McNamara Terminal', text: 'Northwest moves into the mile-long McNamara Terminal at Detroit Metro, with its own tram.' },
  { ap: 'DTW', at: '2008-09', kind: 'terminal', was: { gates: 120 }, title: 'Detroit opens the North Terminal', text: 'The North Terminal replaces Detroit Metro’s old Smith and Berry terminals.' },
  { ap: 'MSP', at: '2005-10', kind: 'runway', was: { cap: 120 }, title: 'Minneapolis opens runway 17/35', text: 'A north–south runway, after decades of argument over noise, adds about a quarter to Minneapolis–St. Paul’s capacity.' },
  { ap: 'SEA', at: '2008-11', kind: 'runway', was: { cap: 84 }, title: 'Sea-Tac opens its third runway', text: 'After 15 years of fights and a man-made embankment, Sea-Tac’s third runway allows two arrival streams in bad weather.', announce: '1997-07', plan: 'The Port of Seattle approves a third runway at Sea-Tac.' },
  { ap: 'BOS', at: '2006-11', kind: 'runway', was: { cap: 118 }, title: 'Logan opens runway 14/32', text: 'A unidirectional runway for northwest winds cuts Logan’s delays when the wind blows the wrong way.' },
  { ap: 'STL', at: '2006-04', kind: 'runway', was: { cap: 104 }, title: 'St. Louis opens runway 11/29', text: 'Lambert’s $1 billion new runway opens, just as American shrinks the hub it was built for.', announce: '1998-09', plan: 'The FAA approves a new parallel runway at Lambert, the W-1W project, for TWA’s hub.' },
  { ap: 'IAD', at: '1998-12', kind: 'terminal', was: { gates: 70 }, title: 'Dulles opens midfield concourses', text: 'Permanent midfield concourses at Dulles start replacing the mobile lounges.' },
  { ap: 'IAD', at: '2008-11', kind: 'runway', was: { cap: 120 }, title: 'Dulles opens a fourth runway', text: 'Runway 1L/19R adds a third north–south arrival stream at Dulles.' },
  { ap: 'CLT', at: '2010-02', kind: 'runway', was: { cap: 130 }, title: 'Charlotte opens a third parallel runway', text: 'Runway 18R/36L lets Charlotte land three streams at once.' },
  { ap: 'PHL', at: '1999-12', kind: 'runway', was: { cap: 95 }, title: 'Philadelphia opens runway 8/26', text: 'A commuter runway takes the regional flights off Philadelphia’s main runways.' },
  { ap: 'IAH', at: '2003-10', kind: 'runway', was: { cap: 120 }, title: 'Houston Intercontinental opens runway 8L/26R', text: 'A fifth runway and the new Terminal E at Bush Intercontinental.' },
  { ap: 'MIA', at: '2003-09', kind: 'runway', was: { cap: 105 }, title: 'Miami opens runway 8/26', text: 'A fourth runway at Miami International.' },
  { ap: 'CVG', at: '2005-12', kind: 'runway', was: { cap: 110 }, title: 'Cincinnati opens runway 18L/36R', text: 'A third north–south runway at Cincinnati/Northern Kentucky, Delta’s second-largest hub.' },
  { ap: 'LAX', at: '1984-06', kind: 'terminal', was: { gates: 120 }, title: 'LAX opens the Tom Bradley International Terminal', text: 'LAX opens its international terminal and a second level of roads in time for the Olympics.' },
  { ap: 'PIT', at: '1992-10', kind: 'terminal', was: { gates: 60, cost: 1.0 }, title: 'Pittsburgh opens its midfield terminal', text: 'USAir’s hub moves into a new X-shaped midfield terminal with 100 gates, among the most efficient connecting terminals ever built, paid for with higher rents.' },
  { ap: 'IND', at: '2008-11', kind: 'terminal', was: { gates: 30 }, title: 'Indianapolis opens its midfield terminal', text: 'The Col. H. Weir Cook Terminal replaces Indianapolis’s 1957 terminal.' },
  { ap: 'YYZ', at: '1991-02', kind: 'terminal', was: { gates: 70 }, title: 'Toronto opens Terminal 3', text: 'Pearson’s privately built Terminal 3 opens.' },
  { ap: 'YYZ', at: '1997-02', kind: 'runway', was: { cap: 85 }, title: 'Toronto opens runway 06R/24L', text: 'A third east–west runway at Pearson.' },
  { ap: 'YYZ', at: '2002-10', kind: 'runway', was: { cap: 105 }, title: 'Toronto opens runway 06L/24R', text: 'A fifth runway completes Pearson’s present layout.' },
  { ap: 'YYZ', at: '2004-04', kind: 'terminal', was: { gates: 90 }, title: 'Toronto opens the new Terminal 1', text: 'The first phase of Pearson’s new Terminal 1 replaces the 1964 round terminal.' },
  { ap: 'YVR', at: '1996-11', kind: 'runway', was: { cap: 55 }, title: 'Vancouver opens its north runway', text: 'A second parallel runway at Vancouver International.' },
  { ap: 'YYC', at: '2014-05', kind: 'runway', was: { cap: 70 }, title: 'Calgary opens its fourth runway', text: 'At 14,000 feet, the longest runway in Canada.' },

  // ---- replacement airports abroad ------------------------------------------------------------------------------------
  {
    ap: 'MUC', at: '1992-05', kind: 'move',
    was: { name: 'Munich-Riem', lat: 48.1333, lon: 11.6833, gates: 8, cost: 1.4, cap: 40 },
    title: 'Munich moves to Franz Josef Strauss',
    text: 'Munich-Riem closes overnight and the new Franz Josef Strauss airport opens on the Erdinger Moos.',
    announce: '1985-01', plan: 'Construction starts on a new Munich airport to replace Riem.',
  },
  {
    ap: 'KIX', at: '1994-09', kind: 'move',
    was: { name: 'Osaka Itami', code: 'ITM', icao: 'RJOO', lat: 34.7855, lon: 135.4382, gates: 6, cost: 1.8, cap: 30 },
    title: 'Kansai International opens',
    text: 'Osaka’s international flights move from Itami, in the middle of the city, to Kansai, Japan’s first 24-hour airport, built on an artificial island in Osaka Bay.',
    announce: '1987-01', plan: 'Work starts on an island airport in Osaka Bay to take over international flights from Itami.',
  },
  {
    ap: 'OSL', at: '1998-10', kind: 'move',
    was: { name: 'Oslo Fornebu', lat: 59.8958, lon: 10.6172, gates: 4, cost: 1.4, cap: 30 },
    title: 'Oslo moves to Gardermoen',
    text: 'Fornebu closes and Oslo’s flights move to Gardermoen, 30 miles north, with an airport express train.',
    announce: '1992-10', plan: 'Norway’s parliament chooses Gardermoen for Oslo’s new main airport.',
  },
  {
    ap: 'HKG', at: '1998-07', kind: 'move',
    was: { name: 'Hong Kong Kai Tak', lat: 22.3089, lon: 114.2133, gates: 9, cost: 1.9, cap: 36 },
    title: 'Hong Kong moves to Chek Lap Kok',
    text: 'The last flight leaves Kai Tak, with its famous checkerboard turn over Kowloon, and Hong Kong International opens on reclaimed land at Chek Lap Kok.',
    announce: '1989-10', plan: 'Hong Kong announces a new airport at Chek Lap Kok to replace Kai Tak.',
  },
  {
    ap: 'PVG', at: '1999-10', kind: 'move',
    was: { name: 'Shanghai Hongqiao', code: 'SHA', icao: 'ZSSS', lat: 31.1979, lon: 121.3363, gates: 6, cost: 1.2, cap: 30 },
    title: 'Shanghai Pudong opens',
    text: 'Shanghai’s international flights move from Hongqiao to the new Pudong International Airport.',
    announce: '1996-01', plan: 'Shanghai plans a new international airport at Pudong.',
  },
  {
    ap: 'ICN', at: '2001-03', kind: 'move',
    was: { name: 'Seoul Gimpo', code: 'GMP', icao: 'RKSS', lat: 37.5583, lon: 126.7906, gates: 12, cost: 1.3, cap: 40 },
    title: 'Seoul Incheon opens',
    text: 'Seoul’s international flights move from Gimpo to Incheon International, on reclaimed land between two islands west of the city.',
    announce: '1992-11', plan: 'Korea starts building a new international airport for Seoul at Incheon.',
  },
  {
    ap: 'ATH', at: '2001-03', kind: 'move',
    was: { name: 'Athens Hellinikon', lat: 37.8933, lon: 23.7261, gates: 5, cost: 1.2, cap: 30 },
    title: 'Athens moves to Eleftherios Venizelos',
    text: 'Hellinikon closes and Athens International opens at Spata, ahead of the 2004 Olympics.',
    announce: '1995-01', plan: 'Greece signs the contract for a new Athens airport at Spata.',
  },
  {
    ap: 'CAN', at: '2004-08', kind: 'move',
    was: { name: 'Guangzhou Baiyun (old)', lat: 23.1844, lon: 113.2659, gates: 4, cost: 1.1, cap: 30 },
    title: 'Guangzhou’s new Baiyun airport opens',
    text: 'Guangzhou moves overnight from the old Baiyun airport in the city to a new one 17 miles north.',
  },
  {
    ap: 'NGO', at: '2005-02', kind: 'move',
    was: { name: 'Nagoya Komaki', icao: 'RJNN', lat: 35.255, lon: 136.9244, gates: 4, cost: 1.6, cap: 30 },
    title: 'Nagoya’s Centrair opens',
    text: 'Nagoya’s airline flights move from Komaki to Chubu Centrair, on an island in Ise Bay.',
    announce: '1998-06', plan: 'Japan approves an island airport for Nagoya in Ise Bay.',
  },
  {
    ap: 'BKK', at: '2006-09', kind: 'move',
    was: { name: 'Bangkok Don Mueang', lat: 13.9126, lon: 100.6067, gates: 6, cost: 1.0, cap: 50 },
    title: 'Bangkok Suvarnabhumi opens',
    text: 'Bangkok’s flights move from Don Mueang to Suvarnabhumi, after more than 40 years of planning.',
    announce: '2002-01', plan: 'Construction of Suvarnabhumi, Bangkok’s long-planned second airport, restarts in earnest.',
  },
  {
    ap: 'DOH', at: '2014-05', kind: 'move',
    was: { name: 'Doha Intl (old)', lat: 25.2611, lon: 51.5651, gates: 4, cost: 1.1, cap: 30 },
    title: 'Doha’s Hamad International opens',
    text: 'Qatar Airways moves its hub from the old Doha International to Hamad International next door.',
  },
  {
    ap: 'IST', at: '2019-04', kind: 'move',
    was: { name: 'Istanbul Atatürk', icao: 'LTBA', lat: 40.9769, lon: 28.8146, gates: 7, cost: 1.2, cap: 60 },
    title: 'Istanbul’s new airport takes over',
    text: 'In a 45-hour operation, Turkish Airlines moves its hub from Atatürk to the new Istanbul Airport on the Black Sea coast.',
    announce: '2014-06', plan: 'Turkey breaks ground on a new Istanbul airport, planned as the world’s largest.',
  },
  {
    ap: 'BER', at: '2020-10', kind: 'move',
    was: { name: 'Berlin Tegel', code: 'TXL', icao: 'EDDT', lat: 52.5597, lon: 13.2877, gates: 4, cost: 1.3, cap: 40 },
    title: 'Berlin Brandenburg finally opens',
    text: 'Nine years late and billions over budget, Berlin Brandenburg opens and Tegel closes.',
    announce: '2006-09', plan: 'Construction starts on Berlin Brandenburg International, to replace Tegel, Tempelhof and Schönefeld by October 2011.',
    news: [
      ['2010-06', 'Berlin Brandenburg delayed', 'The opening of Berlin’s new airport slips to June 2012.'],
      ['2012-05', 'Berlin Brandenburg opening called off', 'Weeks before the move, the fire-safety systems fail inspection and the opening is cancelled; Tegel carries on.'],
      ['2017-12', 'Berlin Brandenburg sets a date', 'Berlin’s new airport is now due in October 2020.'],
    ],
  },
];
