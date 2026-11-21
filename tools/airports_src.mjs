// Bravo Airways v2 - hand-authored airport source table.
//
// One compact row per airport. Coordinates are NOT here: tools/build_airports.mjs joins these rows
// with the OpenFlights database on IATA code and writes server/data/airports.json.
//
// Row columns (positional):
//   id, name, city, sub, od, g81, leis, biz, season, cost, rwy, gates, hub, opts?
//
//   od     2019 annual origin-and-destination passengers, millions (local traffic, no connections).
//          Outside US/Canada: only passengers travelling to/from the US and Canada.
//   g81    the metro's 1981 O&D as a fraction of 2019 (same for every airport in a metro).
//   leis   0-1 leisure-destination strength       biz   0-1 business-travel intensity
//   season flat | sun | summer | ski | biz
//   cost   0.5-2.0 airline cost level             rwy   runway class 1-4
//   gates  approx. 2019 gate count (foreign: gates realistically usable by North American carriers)
//   hub    L | M | S | N
//   opts   { m: shared metro id (default = own id), ba: bizAcc (default 1.0), eas: 1, slot: 1,
//            lat, lon: manual coordinates, only if the code is missing from the database }
//
// Values are informed estimates: relative magnitudes matter more than exact figures.

const rows = [];

const mk = (region, fixedCtry) => (id, name, city, sub, od, g81, leis, biz, season, cost, rwy, gates, hub, o = {}) => {
  const row = {
    id, name, city,
    sub,
    ctry: fixedCtry ?? sub,          // foreign rows pass the ISO country code in the `sub` column
    region,
    metro: o.m ?? id,
    od, g81, leis, biz, season,
    bizAcc: o.ba ?? 1.0,
    cost, rwy, gates,
    eas: !!o.eas,
    slot: !!o.slot,
    hub,
  };
  if (o.lat !== undefined) { row.lat = o.lat; row.lon = o.lon; }
  rows.push(row);
};

const US = mk('US', 'US');
const CA = mk('CA', 'CA');
const MEX = mk('MEX');
const CARIB = mk('CARIB');
const CAM = mk('CAM');
const SAM = mk('SAM');
const EUR = mk('EUR');
const MEA = mk('MEA');
const ASIA = mk('ASIA');
const OCE = mk('OCE');

// =====================================================================================
// UNITED STATES - large hubs and their metro siblings
// =====================================================================================
//  id     name                                   city               sub    od   g81  leis  biz  season   cost rwy gates hub
US('ATL', 'Hartsfield-Jackson Atlanta Intl',      'Atlanta',         'GA',  38,  .24, .35, .75, 'biz',    1.2, 4, 192, 'L');

US('LAX', 'Los Angeles Intl',                     'Los Angeles',     'CA',  70,  .36, .60, .75, 'flat',   1.75, 4, 146, 'L', { m: 'LAX', ba: 1.0 });
US('BUR', 'Hollywood Burbank',                    'Burbank',         'CA',  5.9, .36, .50, .75, 'flat',   1.0, 2, 14,  'M', { m: 'LAX', ba: 1.0 });
US('SNA', 'John Wayne Orange County',             'Santa Ana',       'CA', 10.3, .36, .55, .80, 'flat',   1.25, 2, 22, 'M', { m: 'LAX', ba: 1.1 });
US('ONT', 'Ontario Intl',                         'Ontario',         'CA',  5.4, .36, .50, .60, 'flat',   0.9, 4, 26,  'M', { m: 'LAX', ba: 0.75 });
US('LGB', 'Long Beach',                           'Long Beach',      'CA',  3.5, .36, .55, .60, 'flat',   0.9, 3, 11,  'S', { m: 'LAX', ba: 0.85 });

US('ORD', "Chicago O'Hare Intl",                  'Chicago',         'IL',  44,  .40, .40, .85, 'biz',    1.7, 4, 191, 'L', { m: 'CHI', ba: 1.05, slot: 1 });
US('MDW', 'Chicago Midway Intl',                  'Chicago',         'IL', 13.5, .40, .40, .70, 'biz',    1.0, 2, 43,  'L', { m: 'CHI', ba: 0.9 });

US('DFW', 'Dallas/Fort Worth Intl',               'Dallas',          'TX',  30,  .25, .30, .80, 'biz',    1.25, 4, 165, 'L', { m: 'DFW', ba: 1.0 });
US('DAL', 'Dallas Love Field',                    'Dallas',          'TX',  11,  .25, .30, .80, 'biz',    0.95, 3, 20, 'M', { m: 'DFW', ba: 1.15 });

US('DEN', 'Denver Intl',                          'Denver',          'CO',  44,  .27, .50, .65, 'flat',   1.35, 4, 135, 'L');

US('JFK', 'John F. Kennedy Intl',                 'New York',        'NY',  50,  .42, .55, .95, 'flat',   2.0, 4, 128, 'L', { m: 'NYC', ba: 0.9, slot: 1 });
US('LGA', 'LaGuardia',                            'New York',        'NY',  28,  .42, .50, .95, 'flat',   1.95, 2, 72, 'L', { m: 'NYC', ba: 1.25, slot: 1 });
US('EWR', 'Newark Liberty Intl',                  'Newark',          'NJ',  33,  .42, .50, .95, 'flat',   1.9, 4, 121, 'L', { m: 'NYC', ba: 1.0, slot: 1 });
US('HPN', 'Westchester County',                   'White Plains',    'NY',  1.7, .42, .40, .90, 'flat',   1.2, 2, 6,   'S', { m: 'NYC', ba: 0.9 });
US('ISP', 'Long Island MacArthur',                'Islip',           'NY',  1.6, .42, .50, .50, 'flat',   0.8, 2, 12,  'S', { m: 'NYC', ba: 0.6 });
US('SWF', 'New York Stewart Intl',                'Newburgh',        'NY',  0.5, .42, .50, .40, 'flat',   0.7, 4, 7,   'N', { m: 'NYC', ba: 0.5 });

US('SFO', 'San Francisco Intl',                   'San Francisco',   'CA',  45,  .36, .50, .85, 'flat',   1.75, 4, 115, 'L', { m: 'SFO', ba: 1.1 });
US('OAK', 'Oakland Intl',                         'Oakland',         'CA',  12,  .36, .45, .65, 'flat',   1.0, 4, 29,  'M', { m: 'SFO', ba: 0.85 });
US('SJC', 'Norman Y. Mineta San Jose Intl',       'San Jose',        'CA', 14.5, .36, .35, .90, 'flat',   1.15, 4, 36, 'M', { m: 'SFO', ba: 1.0 });

US('SEA', 'Seattle-Tacoma Intl',                  'Seattle',         'WA',  37,  .20, .45, .70, 'summer', 1.4, 4, 95,  'L');
US('LAS', 'Harry Reid Intl',                      'Las Vegas',       'NV',  46,  .14, .90, .45, 'flat',   1.2, 4, 110, 'L');

US('MCO', 'Orlando Intl',                         'Orlando',         'FL',  47,  .15, .90, .30, 'sun',    1.15, 4, 129, 'L', { m: 'ORL', ba: 1.05 });
US('SFB', 'Orlando Sanford Intl',                 'Sanford',         'FL',  3.3, .15, .95, .10, 'sun',    0.7, 4, 16,  'S', { m: 'ORL', ba: 0.6 });

US('CLT', 'Charlotte Douglas Intl',               'Charlotte',       'NC',  14,  .14, .30, .70, 'biz',    1.05, 4, 115, 'L');

US('PHX', 'Phoenix Sky Harbor Intl',              'Phoenix',         'AZ',  30,  .20, .60, .55, 'sun',    1.1, 4, 117, 'L', { m: 'PHX', ba: 1.1 });
US('AZA', 'Phoenix-Mesa Gateway',                 'Mesa',            'AZ',  1.8, .20, .75, .15, 'sun',    0.7, 4, 10,  'S', { m: 'PHX', ba: 0.6 });

US('IAH', 'George Bush Intercontinental',         'Houston',         'TX',  20,  .30, .30, .80, 'biz',    1.3, 4, 130, 'L', { m: 'HOU', ba: 1.0 });
US('HOU', 'William P. Hobby',                     'Houston',         'TX',  9.5, .30, .30, .75, 'biz',    0.95, 3, 30, 'M', { m: 'HOU', ba: 1.0 });

US('MIA', 'Miami Intl',                           'Miami',           'FL',  28,  .30, .70, .65, 'sun',    1.6, 4, 131, 'L', { m: 'MIA', ba: 1.1 });
US('FLL', 'Fort Lauderdale-Hollywood Intl',       'Fort Lauderdale', 'FL',  33,  .30, .75, .45, 'sun',    1.05, 3, 63, 'L', { m: 'MIA', ba: 0.9 });
US('PBI', 'Palm Beach Intl',                      'West Palm Beach', 'FL',  6.8, .30, .75, .50, 'sun',    0.95, 4, 28, 'M', { m: 'MIA', ba: 0.85 });

US('BOS', 'Boston Logan Intl',                    'Boston',          'MA',  40,  .38, .45, .80, 'biz',    1.65, 4, 102, 'L', { m: 'BOS', ba: 1.15 });
US('PVD', 'Rhode Island T.F. Green Intl',         'Providence',      'RI',  3.9, .38, .35, .55, 'biz',    0.85, 3, 22, 'S', { m: 'BOS', ba: 0.7 });
US('MHT', 'Manchester-Boston Regional',           'Manchester',      'NH',  1.7, .38, .35, .50, 'biz',    0.8, 3, 14,  'S', { m: 'BOS', ba: 0.7 });

US('MSP', 'Minneapolis-St. Paul Intl',            'Minneapolis',     'MN',  22,  .30, .35, .70, 'biz',    1.25, 4, 131, 'L');

US('DTW', 'Detroit Metropolitan Wayne County',    'Detroit',         'MI',  19,  .42, .30, .70, 'biz',    1.25, 4, 129, 'L', { m: 'DTW', ba: 1.05 });
US('FNT', 'Bishop Intl',                          'Flint',           'MI',  0.7, .42, .35, .40, 'biz',    0.8, 3, 9,   'N', { m: 'DTW', ba: 0.65 });

US('PHL', 'Philadelphia Intl',                    'Philadelphia',    'PA',  21,  .38, .35, .70, 'biz',    1.4, 4, 126, 'L');

US('DCA', 'Ronald Reagan Washington National',    'Washington',      'DC', 18.5, .32, .45, .90, 'biz',    1.45, 2, 58, 'L', { m: 'WAS', ba: 1.3, slot: 1 });
US('IAD', 'Washington Dulles Intl',               'Washington',      'DC',  15,  .32, .45, .90, 'biz',    1.5, 4, 123, 'L', { m: 'WAS', ba: 0.85 });
US('BWI', 'Baltimore/Washington Intl',            'Baltimore',       'MD',  20,  .32, .45, .70, 'biz',    1.0, 4, 73,  'L', { m: 'WAS', ba: 0.8 });

US('SLC', 'Salt Lake City Intl',                  'Salt Lake City',  'UT', 14.5, .20, .45, .60, 'flat',   1.15, 4, 80, 'L');
US('SAN', 'San Diego Intl',                       'San Diego',       'CA',  24,  .25, .65, .65, 'flat',   1.3, 3, 51,  'L');

US('TPA', 'Tampa Intl',                           'Tampa',           'FL',  21,  .28, .70, .50, 'sun',    1.1, 4, 58,  'L', { m: 'TPA', ba: 1.1 });
US('PIE', 'St. Pete-Clearwater Intl',             'St. Petersburg',  'FL',  2.3, .28, .90, .10, 'sun',    0.7, 3, 12,  'S', { m: 'TPA', ba: 0.7 });
US('SRQ', 'Sarasota Bradenton Intl',              'Sarasota',        'FL',  2.0, .28, .80, .35, 'sun',    0.85, 3, 13, 'S', { m: 'TPA', ba: 0.8 });

US('PDX', 'Portland Intl',                        'Portland',        'OR', 17.5, .20, .45, .60, 'summer', 1.3, 4, 60,  'L');
US('HNL', 'Daniel K. Inouye Intl',                'Honolulu',        'HI', 16.5, .50, .95, .35, 'sun',    1.4, 4, 54,  'L');

// =====================================================================================
// UNITED STATES - medium hubs
// =====================================================================================
US('STL', 'St. Louis Lambert Intl',               'St. Louis',       'MO', 13.5, .55, .30, .60, 'biz',    1.05, 4, 56, 'M');
US('BNA', 'Nashville Intl',                       'Nashville',       'TN', 15.5, .14, .55, .60, 'flat',   0.95, 4, 44, 'M');
US('AUS', 'Austin-Bergstrom Intl',                'Austin',          'TX',  16,  .12, .45, .75, 'flat',   1.05, 4, 34, 'M');
US('MSY', 'Louis Armstrong New Orleans Intl',     'New Orleans',     'LA',  13,  .45, .70, .45, 'flat',   0.95, 4, 35, 'M');
US('RDU', 'Raleigh-Durham Intl',                  'Raleigh',         'NC', 13.5, .14, .30, .75, 'biz',    1.0, 4, 45,  'M');
US('MCI', 'Kansas City Intl',                     'Kansas City',     'MO',  11,  .42, .30, .60, 'biz',    0.95, 4, 50, 'M');
US('SMF', 'Sacramento Intl',                      'Sacramento',      'CA', 12.5, .20, .35, .60, 'flat',   1.15, 3, 32, 'M');
US('SAT', 'San Antonio Intl',                     'San Antonio',     'TX',  9.8, .28, .50, .50, 'flat',   0.95, 3, 24, 'M');
US('RSW', 'Southwest Florida Intl',               'Fort Myers',      'FL',  10,  .08, .90, .20, 'sun',    0.95, 4, 28, 'M');
US('CLE', 'Cleveland Hopkins Intl',               'Cleveland',       'OH',  9.6, .60, .25, .60, 'biz',    1.1, 3, 52,  'M', { m: 'CLE', ba: 1.05 });
US('CAK', 'Akron-Canton',                         'Akron',           'OH', 0.83, .60, .30, .40, 'biz',    0.75, 3, 11, 'S', { m: 'CLE', ba: 0.75 });
US('PIT', 'Pittsburgh Intl',                      'Pittsburgh',      'PA',  9.4, .60, .25, .60, 'biz',    1.15, 4, 75, 'M');
US('IND', 'Indianapolis Intl',                    'Indianapolis',    'IN',  9.2, .30, .30, .60, 'biz',    1.0, 4, 40,  'M');
US('CVG', 'Cincinnati/Northern Kentucky Intl',    'Cincinnati',      'OH',  8.4, .30, .30, .65, 'biz',    1.0, 4, 50,  'M');
US('CMH', 'John Glenn Columbus Intl',             'Columbus',        'OH',  8.3, .30, .30, .60, 'biz',    0.95, 4, 36, 'M');
US('SJU', 'Luis Munoz Marin Intl',                'San Juan',        'PR',  8.5, .45, .75, .35, 'sun',    1.05, 4, 40, 'M');
US('OGG', 'Kahului',                              'Kahului',         'HI',  7.2, .25, .97, .10, 'sun',    1.2, 3, 20,  'M');
US('JAX', 'Jacksonville Intl',                    'Jacksonville',    'FL',  7.0, .25, .45, .50, 'flat',   0.9, 4, 20,  'M');
US('BDL', 'Bradley Intl',                         'Hartford',        'CT',  6.6, .50, .20, .65, 'biz',    1.1, 3, 23,  'M');
US('MKE', 'Milwaukee Mitchell Intl',              'Milwaukee',       'WI',  6.6, .45, .30, .55, 'biz',    0.95, 3, 40, 'M');
US('ABQ', 'Albuquerque Intl Sunport',             'Albuquerque',     'NM',  5.2, .40, .45, .50, 'flat',   0.9, 4, 22,  'M');
US('ANC', 'Ted Stevens Anchorage Intl',           'Anchorage',       'AK',  4.2, .40, .60, .50, 'summer', 1.2, 4, 28,  'M');
US('BUF', 'Buffalo Niagara Intl',                 'Buffalo',         'NY',  4.9, .50, .35, .50, 'flat',   0.95, 3, 24, 'M');
US('OMA', 'Eppley Airfield',                      'Omaha',           'NE',  4.9, .38, .30, .55, 'biz',    0.9, 3, 20,  'M');
US('MEM', 'Memphis Intl',                         'Memphis',         'TN',  4.5, .45, .40, .50, 'flat',   0.9, 4, 60,  'M');
US('CHS', 'Charleston Intl',                      'Charleston',      'SC',  4.8, .12, .70, .45, 'flat',   0.9, 3, 15,  'M');

// =====================================================================================
// UNITED STATES - small hubs / regional centres
// =====================================================================================
// --- Northeast
US('ALB', 'Albany Intl',                          'Albany',          'NY',  3.0, .40, .30, .60, 'biz',    0.9, 3, 16,  'S');
US('SYR', 'Syracuse Hancock Intl',                'Syracuse',        'NY',  2.6, .55, .30, .50, 'flat',   0.85, 3, 19, 'S');
US('ROC', 'Frederick Douglass Greater Rochester Intl', 'Rochester',  'NY',  2.6, .55, .25, .55, 'biz',    0.85, 3, 20, 'S');
US('PWM', 'Portland Intl Jetport',                'Portland',        'ME',  2.2, .25, .55, .45, 'summer', 0.85, 2, 11, 'S');
US('BTV', 'Burlington Intl',                      'Burlington',      'VT',  1.4, .35, .50, .45, 'flat',   0.85, 3, 10, 'S');
US('BGR', 'Bangor Intl',                          'Bangor',          'ME',  0.6, .50, .50, .35, 'summer', 0.8, 4, 8,   'N');
US('MDT', 'Harrisburg Intl',                      'Harrisburg',      'PA',  1.5, .50, .25, .55, 'biz',    0.85, 4, 12, 'S');
// --- Mid-Atlantic / Southeast
US('RIC', 'Richmond Intl',                        'Richmond',        'VA',  4.3, .30, .30, .60, 'biz',    0.9, 3, 22,  'S');
US('ORF', 'Norfolk Intl',                         'Norfolk',         'VA',  3.9, .40, .40, .50, 'flat',   0.9, 3, 24,  'S');
US('CRW', 'West Virginia Intl Yeager',            'Charleston',      'WV',  0.4, .90, .20, .50, 'flat',   0.75, 2, 8,  'N');
US('GSO', 'Piedmont Triad Intl',                  'Greensboro',      'NC',  2.1, .60, .25, .60, 'biz',    0.85, 4, 18, 'S');
US('AVL', 'Asheville Regional',                   'Asheville',       'NC',  1.6, .20, .65, .35, 'summer', 0.8, 3, 7,   'S');
US('SAV', 'Savannah/Hilton Head Intl',            'Savannah',        'GA',  3.0, .15, .70, .40, 'flat',   0.85, 3, 15, 'S');
US('MYR', 'Myrtle Beach Intl',                    'Myrtle Beach',    'SC',  2.6, .10, .92, .15, 'summer', 0.8, 3, 12,  'S');
US('CAE', 'Columbia Metropolitan',                'Columbia',        'SC', 1.35, .50, .30, .50, 'flat',   0.8, 3, 12,  'S');
US('GSP', 'Greenville-Spartanburg Intl',          'Greenville',      'SC',  2.6, .25, .30, .60, 'biz',    0.85, 4, 13, 'S');
US('TLH', 'Tallahassee Intl',                     'Tallahassee',     'FL', 0.85, .60, .20, .60, 'biz',    0.8, 3, 12,  'N');
US('PNS', 'Pensacola Intl',                       'Pensacola',       'FL',  2.2, .25, .60, .40, 'summer', 0.8, 2, 10,  'S');
US('VPS', 'Destin-Fort Walton Beach',             'Fort Walton Beach', 'FL', 1.7, .10, .80, .30, 'summer', 0.8, 4, 8,  'S');
US('HSV', 'Huntsville Intl',                      'Huntsville',      'AL',  1.4, .40, .20, .70, 'biz',    0.9, 4, 12,  'S');
US('BHM', 'Birmingham-Shuttlesworth Intl',        'Birmingham',      'AL',  3.1, .50, .30, .55, 'biz',    0.85, 4, 19, 'S');
US('MOB', 'Mobile Regional',                      'Mobile',          'AL',  0.6, .80, .30, .45, 'flat',   0.75, 3, 6,  'N');
US('TYS', 'McGhee Tyson',                         'Knoxville',       'TN',  2.5, .40, .45, .50, 'flat',   0.8, 3, 12,  'S');
US('CHA', 'Chattanooga Metropolitan',             'Chattanooga',     'TN',  1.1, .50, .35, .50, 'flat',   0.8, 2, 7,   'S');
US('SDF', 'Louisville Muhammad Ali Intl',         'Louisville',      'KY',  4.1, .40, .35, .55, 'flat',   0.85, 4, 24, 'S');
US('LEX', 'Blue Grass',                           'Lexington',       'KY',  1.5, .40, .35, .50, 'flat',   0.8, 2, 13,  'S');
US('JAN', 'Jackson-Medgar Wiley Evers Intl',      'Jackson',         'MS',  1.2, .60, .25, .50, 'flat',   0.8, 3, 12,  'S');
US('BTR', 'Baton Rouge Metropolitan',             'Baton Rouge',     'LA',  0.8, .70, .25, .50, 'flat',   0.8, 3, 9,   'N');
US('SHV', 'Shreveport Regional',                  'Shreveport',      'LA',  0.7, .80, .30, .45, 'flat',   0.75, 3, 8,  'N');
US('LIT', 'Clinton National',                     'Little Rock',     'AR',  2.2, .50, .30, .50, 'flat',   0.8, 3, 12,  'S');
US('XNA', 'Northwest Arkansas National',          'Fayetteville',    'AR',  1.8, .05, .15, .85, 'biz',    0.9, 3, 12,  'S');
// --- Midwest
US('DAY', 'Dayton Intl',                          'Dayton',          'OH',  1.8, .80, .20, .55, 'biz',    0.85, 4, 20, 'S');
US('GRR', 'Gerald R. Ford Intl',                  'Grand Rapids',    'MI',  3.6, .25, .30, .55, 'biz',    0.85, 4, 14, 'S');
US('MSN', 'Dane County Regional',                 'Madison',         'WI',  2.2, .30, .30, .60, 'biz',    0.85, 3, 13, 'S');
US('DSM', 'Des Moines Intl',                      'Des Moines',      'IA',  2.9, .30, .25, .55, 'biz',    0.85, 3, 12, 'S');
US('CID', 'The Eastern Iowa',                     'Cedar Rapids',    'IA',  1.3, .40, .25, .50, 'flat',   0.8, 3, 12,  'S');
US('SGF', 'Springfield-Branson National',         'Springfield',     'MO',  1.2, .30, .35, .45, 'flat',   0.8, 3, 10,  'S');
US('ICT', 'Wichita Dwight D. Eisenhower National', 'Wichita',        'KS',  1.7, .60, .20, .60, 'biz',    0.8, 4, 12,  'S');
US('FSD', 'Sioux Falls Regional',                 'Sioux Falls',     'SD',  1.2, .30, .25, .50, 'flat',   0.8, 3, 7,   'S');
US('RAP', 'Rapid City Regional',                  'Rapid City',      'SD',  0.7, .40, .60, .35, 'summer', 0.8, 3, 6,   'N');
US('FAR', 'Hector Intl',                          'Fargo',           'ND',  0.9, .25, .25, .50, 'flat',   0.8, 3, 6,   'S');
US('BIS', 'Bismarck Municipal',                   'Bismarck',        'ND',  0.6, .40, .20, .50, 'flat',   0.8, 3, 5,   'N');
// --- South-central / Southwest
US('OKC', 'Will Rogers World',                    'Oklahoma City',   'OK',  4.3, .45, .30, .55, 'biz',    0.85, 3, 17, 'S');
US('TUL', 'Tulsa Intl',                           'Tulsa',           'OK',  3.0, .50, .30, .55, 'biz',    0.85, 4, 22, 'S');
US('LBB', 'Lubbock Preston Smith Intl',           'Lubbock',         'TX',  1.0, .80, .25, .45, 'flat',   0.75, 4, 9,  'S');
US('AMA', 'Rick Husband Amarillo Intl',           'Amarillo',        'TX',  0.7, .90, .25, .45, 'flat',   0.75, 4, 7,  'N');
US('MAF', 'Midland Intl Air & Space Port',        'Midland',         'TX',  1.3, .60, .15, .65, 'biz',    0.8, 3, 9,   'S');
US('CRP', 'Corpus Christi Intl',                  'Corpus Christi',  'TX',  0.7, .90, .40, .40, 'flat',   0.75, 3, 6,  'N');
US('HRL', 'Valley Intl',                          'Harlingen',       'TX',  0.7, .60, .55, .30, 'sun',    0.75, 3, 8,  'N');
US('ELP', 'El Paso Intl',                         'El Paso',         'TX',  3.4, .50, .35, .50, 'flat',   0.85, 4, 15, 'S');
US('TUS', 'Tucson Intl',                          'Tucson',          'AZ',  3.7, .35, .60, .45, 'sun',    0.9, 4, 20,  'S');
// --- Mountain West
US('COS', 'Colorado Springs',                     'Colorado Springs', 'CO', 1.7, .40, .50, .50, 'flat',   0.8, 4, 12,  'S');
US('BIL', 'Billings Logan Intl',                  'Billings',        'MT',  0.9, .60, .40, .45, 'summer', 0.8, 4, 8,   'S');
US('BZN', 'Bozeman Yellowstone Intl',             'Bozeman',         'MT',  1.6, .10, .80, .30, 'summer', 0.85, 3, 8,  'S');
US('MSO', 'Missoula Montana',                     'Missoula',        'MT',  0.9, .25, .60, .35, 'summer', 0.8, 3, 6,   'S');
US('BOI', 'Boise',                                'Boise',           'ID',  4.0, .18, .40, .55, 'flat',   0.85, 4, 20, 'S');
US('RNO', 'Reno-Tahoe Intl',                      'Reno',            'NV',  4.3, .30, .70, .40, 'flat',   0.9, 4, 23,  'S');
// --- Pacific
US('GEG', 'Spokane Intl',                         'Spokane',         'WA',  4.0, .30, .40, .50, 'flat',   0.85, 4, 22, 'S');
US('EUG', 'Eugene',                               'Eugene',          'OR',  1.2, .35, .40, .45, 'flat',   0.8, 3, 9,   'S');
US('FAT', 'Fresno Yosemite Intl',                 'Fresno',          'CA',  1.9, .40, .40, .40, 'flat',   0.8, 3, 13,  'S');
US('PSP', 'Palm Springs Intl',                    'Palm Springs',    'CA',  2.6, .20, .90, .25, 'sun',    0.9, 4, 18,  'S');
US('SBA', 'Santa Barbara',                        'Santa Barbara',   'CA', 0.95, .50, .60, .50, 'flat',   0.9, 2, 5,   'S');

// =====================================================================================
// UNITED STATES - further small hubs and non-hub regional airports
// (places that lost most or all of their service by 2019 carry a small od and a high g81)
// =====================================================================================
// --- Northeast
US('ABE', 'Lehigh Valley Intl',                   'Allentown',       'PA', 0.86, .75, .30, .50, 'flat',   0.8, 3, 8,   'N');
US('ACY', 'Atlantic City Intl',                   'Atlantic City',   'NJ',  1.1, .10, .60, .20, 'flat',   0.75, 4, 7,  'S');
US('AVP', 'Wilkes-Barre/Scranton Intl',           'Scranton',        'PA', 0.53, .75, .25, .45, 'flat',   0.8, 3, 6,   'N');
US('BGM', 'Greater Binghamton',                   'Binghamton',      'NY', 0.10, 3.0, .20, .50, 'flat',   0.75, 2, 4,  'N');
US('ELM', 'Elmira Corning Regional',              'Elmira',          'NY', 0.30, .90, .25, .55, 'flat',   0.75, 2, 4,  'N');
US('ERI', 'Erie Intl',                            'Erie',            'PA', 0.20, 2.5, .25, .45, 'flat',   0.75, 3, 4,  'N');
US('ITH', 'Ithaca Tompkins Intl',                 'Ithaca',          'NY', 0.21, 1.1, .25, .55, 'flat',   0.75, 2, 3,  'N');
US('SCE', 'University Park',                      'State College',   'PA', 0.39, .20, .30, .50, 'flat',   0.75, 2, 4,  'N');
US('TTN', 'Trenton-Mercer',                       'Trenton',         'NJ', 0.80, .05, .55, .30, 'flat',   0.75, 2, 4,  'N');
US('HYA', 'Cape Cod Gateway',                     'Hyannis',         'MA', 0.10, 3.0, .75, .25, 'summer', 0.8, 2, 4,   'N');
US('ACK', 'Nantucket Memorial',                   'Nantucket',       'MA', 0.28, 1.0, .92, .20, 'summer', 0.9, 2, 5,   'N');
US('MVY', "Martha's Vineyard",                    'Vineyard Haven',  'MA', 0.11, 1.2, .92, .20, 'summer', 0.9, 2, 3,   'N');
// --- Mid-Atlantic / Southeast
US('ROA', 'Roanoke-Blacksburg Regional',          'Roanoke',         'VA', 0.70, .85, .25, .50, 'flat',   0.8, 2, 6,   'N');
US('LYH', 'Lynchburg Regional',                   'Lynchburg',       'VA', 0.17, 1.2, .20, .45, 'flat',   0.75, 2, 3,  'N');
US('CHO', 'Charlottesville-Albemarle',            'Charlottesville', 'VA', 0.76, .20, .35, .55, 'flat',   0.8, 2, 5,   'N');
US('HTS', 'Huntington Tri-State',                 'Huntington',      'WV', 0.21, 1.4, .25, .40, 'flat',   0.75, 2, 4,  'N');
US('TRI', 'Tri-Cities',                           'Tri-Cities',      'TN', 0.43, 1.3, .25, .50, 'flat',   0.75, 3, 5,  'N');
US('FAY', 'Fayetteville Regional',                'Fayetteville',    'NC', 0.46, 1.0, .25, .45, 'flat',   0.75, 3, 5,  'N');
US('ILM', 'Wilmington Intl',                      'Wilmington',      'NC', 1.08, .25, .55, .40, 'summer', 0.8, 3, 8,   'S');
US('OAJ', 'Albert J. Ellis',                      'Jacksonville',    'NC', 0.33, .50, .25, .40, 'flat',   0.75, 2, 3,  'N');
US('EWN', 'Coastal Carolina Regional',            'New Bern',        'NC', 0.22, .55, .40, .35, 'flat',   0.75, 2, 3,  'N');
US('HHH', 'Hilton Head',                          'Hilton Head Island', 'SC', 0.21, .30, .92, .15, 'summer', 0.85, 2, 3, 'N');
US('AGS', 'Augusta Regional',                     'Augusta',         'GA', 0.63, .70, .35, .45, 'flat',   0.75, 3, 6,  'N');
US('CSG', 'Columbus',                             'Columbus',        'GA', 0.10, 3.0, .20, .45, 'flat',   0.75, 2, 3,  'N');
US('VLD', 'Valdosta Regional',                    'Valdosta',        'GA', 0.08, .80, .20, .40, 'flat',   0.7, 3, 2,   'N');
US('DHN', 'Dothan Regional',                      'Dothan',          'AL', 0.09, 1.8, .20, .40, 'flat',   0.7, 3, 2,   'N');
US('MGM', 'Montgomery Regional',                  'Montgomery',      'AL', 0.35, 1.4, .20, .50, 'flat',   0.75, 3, 5,  'N');
US('GPT', 'Gulfport-Biloxi Intl',                 'Gulfport',        'MS', 0.72, .30, .55, .35, 'flat',   0.75, 3, 6,  'N');
US('DAB', 'Daytona Beach Intl',                   'Daytona Beach',   'FL', 0.70, 1.1, .75, .25, 'sun',    0.8, 4, 6,   'N');
US('MLB', 'Melbourne Orlando Intl',               'Melbourne',       'FL', 0.47, 1.3, .55, .50, 'sun',    0.8, 4, 6,   'N');
US('GNV', 'Gainesville Regional',                 'Gainesville',     'FL', 0.56, .65, .25, .50, 'flat',   0.75, 3, 5,  'N');
US('ECP', 'Northwest Florida Beaches Intl',       'Panama City',     'FL', 1.25, .16, .80, .25, 'summer', 0.8, 4, 7,   'S');
US('MTH', 'Florida Keys Marathon Intl',           'Marathon',        'FL', 0.02, 2.5, .95, .10, 'sun',    0.8, 2, 2,   'N');
US('LFT', 'Lafayette Regional',                   'Lafayette',       'LA', 0.50, 1.0, .20, .60, 'flat',   0.75, 3, 5,  'N');
US('LCH', 'Lake Charles Regional',                'Lake Charles',    'LA', 0.12, 1.3, .30, .45, 'flat',   0.7, 2, 3,   'N');
US('MLU', 'Monroe Regional',                      'Monroe',          'LA', 0.21, 1.4, .20, .45, 'flat',   0.7, 3, 4,   'N');
US('FSM', 'Fort Smith Regional',                  'Fort Smith',      'AR', 0.18, 1.4, .20, .45, 'flat',   0.7, 3, 3,   'N');
US('TXK', 'Texarkana Regional',                   'Texarkana',       'AR', 0.07, 1.4, .20, .40, 'flat',   0.7, 2, 2,   'N');
// --- Midwest
US('TOL', 'Eugene F. Kranz Toledo Express',       'Toledo',          'OH', 0.20, 3.0, .25, .45, 'flat',   0.75, 4, 6,  'N');
US('EVV', 'Evansville Regional',                  'Evansville',      'IN', 0.47, 1.0, .25, .50, 'flat',   0.75, 3, 6,  'N');
US('FWA', 'Fort Wayne Intl',                      'Fort Wayne',      'IN', 0.77, .80, .25, .50, 'flat',   0.75, 4, 8,  'N');
US('SBN', 'South Bend Intl',                      'South Bend',      'IN', 0.80, 1.0, .30, .50, 'flat',   0.75, 3, 8,  'N');
US('RFD', 'Chicago Rockford Intl',                'Rockford',        'IL', 0.23, .30, .40, .30, 'flat',   0.7, 4, 4,   'N');
US('PIA', 'General Wayne A. Downing Peoria Intl', 'Peoria',          'IL', 0.67, .90, .25, .55, 'flat',   0.75, 4, 8,  'N');
US('BMI', 'Central Illinois Regional',            'Bloomington',     'IL', 0.40, .20, .25, .60, 'biz',    0.75, 3, 5,  'N');
US('CMI', 'University of Illinois Willard',       'Champaign',       'IL', 0.20, 1.7, .20, .50, 'flat',   0.75, 3, 4,  'N');
US('SPI', 'Abraham Lincoln Capital',              'Springfield',     'IL', 0.16, 2.2, .25, .50, 'flat',   0.75, 3, 3,  'N');
US('MLI', 'Quad Cities Intl',                     'Moline',          'IL', 0.70, .85, .25, .50, 'flat',   0.75, 4, 8,  'N');
US('GRB', 'Green Bay Austin Straubel Intl',       'Green Bay',       'WI', 0.65, .75, .30, .45, 'flat',   0.75, 3, 7,  'N');
US('ATW', 'Appleton Intl',                        'Appleton',        'WI', 0.75, .40, .25, .55, 'flat',   0.75, 3, 7,  'N');
US('CWA', 'Central Wisconsin',                    'Wausau',          'WI', 0.26, .80, .25, .45, 'flat',   0.75, 3, 4,  'N');
US('LSE', 'La Crosse Regional',                   'La Crosse',       'WI', 0.17, 1.3, .25, .45, 'flat',   0.75, 3, 3,  'N');
US('LAN', 'Capital Region Intl',                  'Lansing',         'MI', 0.36, 1.7, .25, .50, 'flat',   0.75, 3, 6,  'N');
US('AZO', 'Kalamazoo/Battle Creek Intl',          'Kalamazoo',       'MI', 0.28, 1.6, .20, .55, 'flat',   0.75, 2, 5,  'N');
US('MBS', 'MBS Intl',                             'Saginaw',         'MI', 0.22, 2.5, .20, .50, 'flat',   0.75, 3, 5,  'N');
US('TVC', 'Cherry Capital',                       'Traverse City',   'MI', 0.57, .40, .65, .30, 'summer', 0.8, 2, 5,   'N');
US('DLH', 'Duluth Intl',                          'Duluth',          'MN', 0.31, 1.1, .35, .40, 'flat',   0.75, 4, 4,  'N');
US('RST', 'Rochester Intl',                       'Rochester',       'MN', 0.36, 1.0, .15, .65, 'flat',   0.8, 3, 4,   'N');
US('GFK', 'Grand Forks Intl',                     'Grand Forks',     'ND', 0.23, .90, .20, .45, 'flat',   0.75, 2, 3,  'N');
US('MOT', 'Minot Intl',                           'Minot',           'ND', 0.30, .60, .15, .55, 'flat',   0.75, 3, 4,  'N');
US('ISN', 'Sloulin Field Intl',                   'Williston',       'ND', 0.14, .60, .10, .70, 'flat',   0.75, 2, 2,  'N');
US('LNK', 'Lincoln',                              'Lincoln',         'NE', 0.31, 2.0, .20, .50, 'flat',   0.75, 4, 6,  'N');
US('MHK', 'Manhattan Regional',                   'Manhattan',       'KS', 0.14, .40, .15, .50, 'flat',   0.7, 2, 2,   'N');
US('JLN', 'Joplin Regional',                      'Joplin',          'MO', 0.09, 1.5, .20, .40, 'flat',   0.7, 2, 2,   'N');
US('COU', 'Columbia Regional',                    'Columbia',        'MO', 0.25, .60, .20, .50, 'flat',   0.7, 2, 3,   'N');
// --- South-central / Southwest
US('BRO', 'Brownsville South Padre Island Intl',  'Brownsville',     'TX', 0.24, 1.0, .45, .30, 'flat',   0.7, 2, 4,   'N');
US('GRK', 'Killeen Regional',                     'Killeen',         'TX', 0.26, .50, .15, .45, 'flat',   0.7, 4, 4,   'N');
US('LRD', 'Laredo Intl',                          'Laredo',          'TX', 0.20, .60, .25, .40, 'flat',   0.7, 3, 3,   'N');
US('MFE', 'McAllen Intl',                         'McAllen',         'TX', 0.72, .40, .40, .40, 'flat',   0.75, 2, 6,  'N');
US('TYR', 'Tyler Pounds Regional',                'Tyler',           'TX', 0.10, 1.0, .20, .45, 'flat',   0.7, 2, 2,   'N');
US('SAF', 'Santa Fe Regional',                    'Santa Fe',        'NM', 0.27, .10, .75, .35, 'flat',   0.8, 3, 3,   'N');
US('ROW', 'Roswell Air Center',                   'Roswell',         'NM', 0.13, .55, .25, .40, 'flat',   0.7, 4, 2,   'N');
US('HOB', 'Lea County Regional',                  'Hobbs',           'NM', 0.05, .50, .10, .60, 'flat',   0.7, 2, 1,   'N');
US('FLG', 'Flagstaff Pulliam',                    'Flagstaff',       'AZ', 0.23, .50, .60, .30, 'flat',   0.8, 3, 2,   'N');
US('YUM', 'Yuma Intl',                            'Yuma',            'AZ', 0.20, .60, .40, .35, 'sun',    0.75, 4, 3,  'N');
// --- Mountain West
US('GJT', 'Grand Junction Regional',              'Grand Junction',  'CO', 0.48, .80, .45, .40, 'flat',   0.8, 4, 6,   'N');
US('DRO', 'Durango-La Plata County',              'Durango',         'CO', 0.39, .40, .70, .25, 'summer', 0.8, 3, 4,   'N');
US('GUC', 'Gunnison-Crested Butte Regional',      'Gunnison',        'CO', 0.08, .70, .90, .15, 'ski',    0.9, 3, 3,   'N');
US('TEX', 'Telluride Regional',                   'Telluride',       'CO', 0.02, .05, .97, .15, 'ski',    1.0, 2, 2,   'N');
US('SGU', 'St. George Regional',                  'St. George',      'UT', 0.26, .12, .55, .30, 'flat',   0.75, 3, 3,  'N');
US('CPR', 'Casper/Natrona County Intl',           'Casper',          'WY', 0.18, 3.0, .20, .55, 'flat',   0.75, 4, 4,  'N');
US('CYS', 'Cheyenne Regional',                    'Cheyenne',        'WY', 0.04, 3.0, .20, .50, 'flat',   0.7, 3, 2,   'N');
US('GCC', 'Northeast Wyoming Regional',           'Gillette',        'WY', 0.055, 1.5, .10, .60, 'flat',  0.7, 3, 2,   'N');
US('RKS', 'Southwest Wyoming Regional',           'Rock Springs',    'WY', 0.045, 2.2, .10, .60, 'flat',  0.7, 4, 2,   'N');
US('SHR', 'Sheridan County',                      'Sheridan',        'WY', 0.03, 1.6, .30, .40, 'flat',   0.7, 3, 1,   'N');
US('RIW', 'Central Wyoming Regional',             'Riverton',        'WY', 0.02, 3.0, .25, .40, 'flat',   0.7, 3, 1,   'N');
US('GTF', 'Great Falls Intl',                     'Great Falls',     'MT', 0.37, 1.2, .30, .45, 'flat',   0.75, 4, 5,  'N');
US('HLN', 'Helena Regional',                      'Helena',          'MT', 0.23, .75, .30, .50, 'flat',   0.75, 3, 3,  'N');
US('FCA', 'Glacier Park Intl',                    'Kalispell',       'MT', 0.70, .17, .80, .25, 'summer', 0.8, 3, 5,   'N');
US('IDA', 'Idaho Falls Regional',                 'Idaho Falls',     'ID', 0.33, .70, .35, .45, 'flat',   0.75, 3, 4,  'N');
US('PIH', 'Pocatello Regional',                   'Pocatello',       'ID', 0.085, 1.9, .20, .45, 'flat',  0.7, 3, 2,   'N');
US('TWF', 'Magic Valley Regional',                'Twin Falls',      'ID', 0.10, 1.0, .25, .40, 'flat',   0.7, 3, 2,   'N');
US('LWS', 'Lewiston-Nez Perce County',            'Lewiston',        'ID', 0.13, .90, .25, .40, 'flat',   0.7, 2, 2,   'N');
// --- Pacific
US('PSC', 'Tri-Cities',                           'Pasco',           'WA', 0.86, .35, .25, .55, 'flat',   0.8, 3, 7,   'N');
US('YKM', 'Yakima Air Terminal',                  'Yakima',          'WA', 0.14, 1.6, .25, .40, 'flat',   0.75, 3, 2,  'N');
US('BLI', 'Bellingham Intl',                      'Bellingham',      'WA', 0.74, .13, .50, .30, 'flat',   0.75, 2, 5,  'N');
US('PUW', 'Pullman-Moscow Regional',              'Pullman',         'WA', 0.135, .50, .20, .50, 'flat',  0.75, 2, 2,  'N');
US('EAT', 'Pangborn Memorial',                    'Wenatchee',       'WA', 0.12, .80, .35, .40, 'flat',   0.75, 2, 2,  'N');
US('ALW', 'Walla Walla Regional',                 'Walla Walla',     'WA', 0.095, .90, .35, .40, 'flat',  0.75, 2, 2,  'N');
US('MFR', 'Rogue Valley Intl-Medford',            'Medford',         'OR', 1.05, .30, .40, .40, 'flat',   0.8, 3, 7,   'S');
US('RDM', 'Roberts Field (Redmond/Bend)',         'Redmond',         'OR',  1.0, .10, .65, .35, 'flat',   0.8, 2, 6,   'S');
US('OTH', 'Southwest Oregon Regional',            'North Bend',      'OR', 0.04, 1.5, .40, .30, 'flat',   0.7, 2, 1,   'N');
US('LMT', 'Crater Lake-Klamath Regional',         'Klamath Falls',   'OR', 0.025, 3.0, .30, .35, 'flat',  0.7, 4, 1,   'N');
US('BFL', 'Meadows Field',                        'Bakersfield',     'CA', 0.30, 1.3, .15, .50, 'flat',   0.75, 4, 5,  'N');
US('SMX', 'Santa Maria Public',                   'Santa Maria',     'CA', 0.05, 2.0, .35, .35, 'flat',   0.75, 3, 2,  'N');
US('SBP', 'San Luis Obispo County Regional',      'San Luis Obispo', 'CA', 0.54, .22, .50, .45, 'flat',   0.8, 2, 4,   'N');
US('MRY', 'Monterey Regional',                    'Monterey',        'CA', 0.44, 1.3, .65, .40, 'flat',   0.85, 2, 5,  'N');
US('STS', 'Charles M. Schulz-Sonoma County',      'Santa Rosa',      'CA', 0.48, .10, .60, .40, 'flat',   0.85, 2, 4,  'N');
US('RDD', 'Redding Regional',                     'Redding',         'CA', 0.09, 1.3, .30, .40, 'flat',   0.75, 2, 2,  'N');
US('ACV', 'California Redwood Coast-Humboldt County', 'Arcata',      'CA', 0.14, 1.1, .35, .35, 'flat',   0.75, 2, 2,  'N');
US('MOD', 'Modesto City-County',                  'Modesto',         'CA', 0.02, 3.0, .15, .40, 'flat',   0.7, 2, 1,   'N');
US('SCK', 'Stockton Metropolitan',                'Stockton',        'CA', 0.17, 1.1, .35, .30, 'flat',   0.7, 4, 3,   'N');

// =====================================================================================
// UNITED STATES - secondary / reliever airports inside existing metros
// (same catchment as the metro's main airport: they share its metro id and g81)
// =====================================================================================
US('ORH', 'Worcester Regional',                   'Worcester',       'MA', 0.19, .38, .35, .45, 'biz',    0.75, 2, 4,  'N', { m: 'BOS', ba: 0.6 });
US('PSM', 'Portsmouth Intl at Pease',             'Portsmouth',      'NH', 0.20, .38, .50, .25, 'biz',    0.7, 4, 3,   'N', { m: 'BOS', ba: 0.5 });
US('ILG', 'Wilmington (New Castle)',              'Wilmington',      'DE', 0.08, .38, .40, .40, 'biz',    0.7, 2, 2,   'N', { m: 'PHL', ba: 0.6 });
US('LBE', 'Arnold Palmer Regional',               'Latrobe',         'PA', 0.30, .60, .60, .15, 'biz',    0.7, 3, 3,   'N', { m: 'PIT', ba: 0.5 });
US('PHF', 'Newport News/Williamsburg Intl',       'Newport News',    'VA', 0.40, .40, .35, .45, 'flat',   0.75, 3, 6,  'N', { m: 'ORF', ba: 0.75 });
US('PGD', 'Punta Gorda',                          'Punta Gorda',     'FL',  1.6, .08, .92, .08, 'sun',    0.7, 2, 6,   'S', { m: 'RSW', ba: 0.6 });
US('LCK', 'Rickenbacker Intl',                    'Columbus',        'OH', 0.30, .30, .70, .10, 'biz',    0.7, 4, 3,   'N', { m: 'CMH', ba: 0.5 });
US('GYY', 'Gary/Chicago Intl',                    'Gary',            'IN', 0.03, .40, .45, .25, 'biz',    0.7, 3, 2,   'N', { m: 'CHI', ba: 0.5 });
US('BLV', 'MidAmerica St. Louis',                 'Belleville',      'IL', 0.30, .55, .70, .10, 'biz',    0.7, 4, 3,   'N', { m: 'STL', ba: 0.5 });
US('PAE', 'Seattle Paine Field Intl',             'Everett',         'WA',  1.0, .20, .40, .65, 'summer', 1.1, 3, 2,   'S', { m: 'SEA', ba: 0.85 });
US('BFI', 'King County Intl-Boeing Field',        'Seattle',         'WA', 0.05, .20, .30, .75, 'summer', 1.0, 4, 2,   'N', { m: 'SEA', ba: 1.15 });
US('CCR', 'Buchanan Field',                       'Concord',         'CA', 0.02, .36, .35, .60, 'flat',   0.9, 2, 1,   'N', { m: 'SFO', ba: 0.7 });
US('PMD', 'Palmdale Regional',                    'Palmdale',        'CA', 0.02, .36, .40, .45, 'flat',   0.8, 4, 2,   'N', { m: 'LAX', ba: 0.5 });
US('OXR', 'Oxnard',                               'Oxnard',          'CA', 0.03, .36, .40, .50, 'flat',   0.8, 2, 2,   'N', { m: 'LAX', ba: 0.6 });

// =====================================================================================
// UNITED STATES - resort airports
// =====================================================================================
US('ASE', 'Aspen/Pitkin County',                  'Aspen',           'CO',  0.6, .30, .95, .30, 'ski',    1.3, 2, 6,   'N');
US('EGE', 'Eagle County Regional',                'Vail',            'CO',  0.4, .03, .97, .20, 'ski',    1.1, 2, 6,   'N');
US('HDN', 'Yampa Valley',                         'Steamboat Springs', 'CO', 0.2, .10, .97, .10, 'ski',   1.0, 3, 6,   'N');
US('MTJ', 'Montrose Regional',                    'Montrose',        'CO',  0.4, .10, .85, .20, 'ski',    1.0, 3, 5,   'N');
US('JAC', 'Jackson Hole',                         'Jackson',         'WY',  0.9, .12, .95, .20, 'ski',    1.2, 2, 9,   'N');
US('SUN', 'Friedman Memorial',                    'Sun Valley',      'ID',  0.2, .30, .90, .25, 'ski',    1.1, 2, 3,   'N');
US('EYW', 'Key West Intl',                        'Key West',        'FL', 0.95, .25, .95, .15, 'sun',    1.0, 2, 5,   'N');

// =====================================================================================
// UNITED STATES - Hawaii, Alaska, territories
// =====================================================================================
US('KOA', 'Ellison Onizuka Kona Intl',            'Kailua-Kona',     'HI',  3.6, .20, .97, .10, 'sun',    1.15, 4, 10, 'S');
US('LIH', 'Lihue',                                'Lihue',           'HI',  3.2, .30, .97, .10, 'sun',    1.15, 2, 8,  'S');
US('ITO', 'Hilo Intl',                            'Hilo',            'HI',  1.4, .60, .60, .30, 'sun',    1.0, 3, 8,   'S');

US('FAI', 'Fairbanks Intl',                       'Fairbanks',       'AK',  1.1, .50, .60, .40, 'summer', 1.1, 4, 7,   'S');
US('JNU', 'Juneau Intl',                          'Juneau',          'AK', 0.75, .50, .60, .50, 'summer', 1.1, 2, 6,   'S');
US('KTN', 'Ketchikan Intl',                       'Ketchikan',       'AK', 0.45, .50, .55, .40, 'summer', 1.1, 2, 4,   'N');
US('SIT', 'Sitka Rocky Gutierrez',                'Sitka',           'AK', 0.17, .50, .50, .40, 'summer', 1.1, 2, 2,   'N');
US('ADQ', 'Kodiak',                               'Kodiak',          'AK', 0.16, .60, .40, .40, 'summer', 1.1, 2, 2,   'N');
US('BET', 'Bethel',                               'Bethel',          'AK', 0.28, .50, .10, .50, 'flat',   1.2, 2, 3,   'N');
US('OME', 'Nome',                                 'Nome',            'AK', 0.12, .60, .15, .50, 'flat',   1.2, 2, 2,   'N');
US('OTZ', 'Ralph Wien Memorial',                  'Kotzebue',        'AK', 0.12, .60, .10, .50, 'flat',   1.2, 2, 2,   'N');
US('BRW', 'Wiley Post-Will Rogers Memorial',      'Utqiagvik',       'AK', 0.10, .50, .10, .60, 'flat',   1.3, 2, 2,   'N');

US('STT', 'Cyril E. King',                        'Charlotte Amalie', 'VI', 1.4, .50, .95, .15, 'sun',    1.0, 2, 11,  'S');
US('STX', 'Henry E. Rohlsen',                     'Christiansted',   'VI', 0.45, .80, .80, .25, 'sun',    0.9, 4, 6,   'N');
US('GUM', 'Antonio B. Won Pat Intl',              'Hagatna',         'GU',  3.0, .25, .80, .30, 'sun',    1.2, 4, 18,  'S');

// --- more Alaska
US('ENA', 'Kenai Municipal',                      'Kenai',           'AK', 0.19, .90, .35, .45, 'summer', 1.0, 3, 2,   'N');
US('HOM', 'Homer',                                'Homer',           'AK', 0.075, .80, .50, .35, 'summer', 1.0, 2, 1,  'N');
US('VDZ', 'Valdez Pioneer Field',                 'Valdez',          'AK', 0.022, 2.5, .35, .50, 'summer', 1.0, 2, 1,  'N');
US('AKN', 'King Salmon',                          'King Salmon',     'AK', 0.07, 1.0, .50, .40, 'summer', 1.1, 3, 1,   'N');
US('DLG', 'Dillingham',                           'Dillingham',      'AK', 0.06, .80, .25, .45, 'summer', 1.1, 2, 1,   'N');
US('DUT', 'Unalaska (Tom Madsen)',                'Unalaska',        'AK', 0.06, .60, .10, .65, 'flat',   1.2, 2, 1,   'N');
US('SCC', 'Deadhorse',                            'Prudhoe Bay',     'AK', 0.15, 1.0, .02, .95, 'flat',   1.3, 2, 2,   'N');
US('HNS', 'Haines',                               'Haines',          'AK', 0.016, 1.0, .50, .35, 'summer', 1.0, 1, 1,  'N');
US('SGY', 'Skagway',                              'Skagway',         'AK', 0.02, 1.0, .80, .20, 'summer', 1.0, 1, 1,   'N');
// --- more Hawaii (JHM shares Maui's catchment with OGG)
US('MKK', 'Molokai',                              'Kaunakakai',      'HI', 0.14, 2.0, .50, .30, 'sun',    0.9, 1, 2,   'N');
US('LNY', 'Lanai',                                'Lanai City',      'HI', 0.10, .80, .85, .20, 'sun',    0.9, 2, 2,   'N');
US('JHM', 'Kapalua',                              'Lahaina',         'HI', 0.04, .25, .97, .10, 'sun',    1.1, 1, 2,   'N', { m: 'OGG', ba: 0.8 });
// --- more Puerto Rico
US('BQN', 'Rafael Hernandez',                     'Aguadilla',       'PR', 0.54, .10, .50, .25, 'sun',    0.8, 4, 4,   'N');
US('PSE', 'Mercedita',                            'Ponce',           'PR', 0.20, .60, .40, .35, 'sun',    0.8, 3, 3,   'N');
US('VQS', 'Antonio Rivera Rodriguez',             'Vieques',         'PR', 0.07, .80, .80, .15, 'sun',    0.8, 1, 1,   'N');
US('CPX', 'Benjamin Rivera Noriega',              'Culebra',         'PR', 0.03, .80, .85, .10, 'sun',    0.8, 1, 1,   'N');

// =====================================================================================
// UNITED STATES - Essential Air Service communities (45)
// =====================================================================================
const E = { eas: 1 };
// --- Great Plains
US('LBF', 'North Platte Regional',                'North Platte',    'NE', 0.030, 0.9, .15, .30, 'flat',  0.6, 2, 1,   'N', E);
US('BFF', 'Western Nebraska Regional',            'Scottsbluff',     'NE', 0.030, 1.0, .15, .30, 'flat',  0.6, 2, 1,   'N', E);
US('DDC', 'Dodge City Regional',                  'Dodge City',      'KS', 0.012, 1.0, .15, .30, 'flat',  0.6, 2, 1,   'N', E);
US('GCK', 'Garden City Regional',                 'Garden City',     'KS', 0.055, 0.5, .15, .35, 'flat',  0.6, 2, 2,   'N', E);
US('PIR', 'Pierre Regional',                      'Pierre',          'SD', 0.030, 1.2, .15, .40, 'flat',  0.6, 2, 2,   'N', E);
US('ATY', 'Watertown Regional',                   'Watertown',       'SD', 0.020, 1.0, .15, .30, 'flat',  0.6, 2, 1,   'N', E);
US('DVL', 'Devils Lake Regional',                 'Devils Lake',     'ND', 0.012, 0.7, .20, .30, 'flat',  0.6, 2, 1,   'N', E);
US('JMS', 'Jamestown Regional',                   'Jamestown',       'ND', 0.022, 0.8, .15, .30, 'flat',  0.6, 2, 1,   'N', E);
US('GGW', 'Glasgow Valley County',                'Glasgow',         'MT', 0.010, 1.0, .15, .30, 'flat',  0.6, 2, 1,   'N', E);
// --- Mountain West / Southwest / Pacific
US('COD', 'Yellowstone Regional',                 'Cody',            'WY', 0.070, 0.5, .50, .25, 'summer', 0.6, 2, 2,  'N', E);
US('LAR', 'Laramie Regional',                     'Laramie',         'WY', 0.030, 0.9, .20, .35, 'flat',  0.6, 2, 1,   'N', E);
US('ALS', 'San Luis Valley Regional',             'Alamosa',         'CO', 0.015, 1.0, .25, .30, 'flat',  0.6, 2, 1,   'N', E);
US('CDC', 'Cedar City Regional',                  'Cedar City',      'UT', 0.035, 0.6, .30, .30, 'summer', 0.6, 2, 1,  'N', E);
US('CNM', 'Cavern City Air Terminal',             'Carlsbad',        'NM', 0.020, 1.0, .25, .35, 'flat',  0.6, 2, 1,   'N', E);
// SVC is absent from OpenFlights; coordinates taken from the OurAirports database (KSVC).
US('SVC', 'Grant County',                         'Silver City',     'NM', 0.010, 1.2, .20, .30, 'flat',  0.6, 2, 1,   'N', { eas: 1, lat: 32.636701, lon: -108.154736 });
US('PGA', 'Page Municipal',                       'Page',            'AZ', 0.030, 0.8, .50, .20, 'summer', 0.6, 2, 1,  'N', E);
US('SOW', 'Show Low Regional',                    'Show Low',        'AZ', 0.015, 0.6, .30, .25, 'flat',  0.6, 2, 1,   'N', E);
US('PDT', 'Eastern Oregon Regional',              'Pendleton',       'OR', 0.010, 1.5, .15, .30, 'flat',  0.6, 2, 1,   'N', E);
US('CEC', 'Del Norte County Regional',            'Crescent City',   'CA', 0.025, 1.0, .30, .25, 'flat',  0.6, 2, 1,   'N', E);
// --- Upper Midwest
US('INL', 'Falls Intl',                           'International Falls', 'MN', 0.030, 0.8, .25, .30, 'summer', 0.6, 2, 1, 'N', E);
US('RHI', 'Rhinelander-Oneida County',            'Rhinelander',     'WI', 0.045, 0.8, .30, .30, 'summer', 0.6, 2, 2,  'N', E);
US('CMX', 'Houghton County Memorial',             'Hancock',         'MI', 0.055, 0.8, .20, .35, 'flat',  0.6, 2, 2,   'N', E);
US('ESC', 'Delta County',                         'Escanaba',        'MI', 0.035, 0.8, .20, .30, 'flat',  0.6, 2, 1,   'N', E);
US('MCW', 'Mason City Municipal',                 'Mason City',      'IA', 0.020, 1.5, .15, .30, 'flat',  0.6, 2, 1,   'N', E);
US('UIN', 'Quincy Regional',                      'Quincy',          'IL', 0.020, 1.2, .15, .30, 'flat',  0.6, 2, 1,   'N', E);
US('IRK', 'Kirksville Regional',                  'Kirksville',      'MO', 0.012, 0.8, .15, .30, 'flat',  0.6, 2, 1,   'N', E);
// --- Appalachia
US('BKW', 'Raleigh County Memorial',              'Beckley',         'WV', 0.010, 1.5, .20, .30, 'flat',  0.6, 2, 1,   'N', E);
US('CKB', 'North Central West Virginia',          'Clarksburg',      'WV', 0.070, 0.5, .25, .30, 'flat',  0.6, 2, 2,   'N', E);
US('LWB', 'Greenbrier Valley',                    'Lewisburg',       'WV', 0.025, 0.8, .30, .30, 'flat',  0.6, 2, 1,   'N', E);
US('AOO', 'Altoona-Blair County',                 'Altoona',         'PA', 0.010, 2.0, .15, .30, 'flat',  0.6, 2, 1,   'N', E);
US('SHD', 'Shenandoah Valley Regional',           'Staunton',        'VA', 0.030, 0.8, .25, .30, 'flat',  0.6, 2, 1,   'N', E);
US('PAH', 'Barkley Regional',                     'Paducah',         'KY', 0.040, 1.0, .15, .30, 'flat',  0.6, 2, 2,   'N', E);
// --- New England / upstate New York
US('PQI', 'Presque Isle Intl',                    'Presque Isle',    'ME', 0.050, 1.0, .15, .30, 'flat',  0.6, 2, 1,   'N', E);
US('BHB', 'Hancock County-Bar Harbor',            'Bar Harbor',      'ME', 0.022, 1.0, .60, .20, 'summer', 0.6, 1, 1,  'N', E);
US('LEB', 'Lebanon Municipal',                    'Lebanon',         'NH', 0.020, 2.0, .25, .40, 'flat',  0.6, 1, 1,   'N', E);
US('MSS', 'Massena Intl',                         'Massena',         'NY', 0.012, 1.2, .15, .30, 'flat',  0.6, 1, 1,   'N', E);
US('SLK', 'Adirondack Regional',                  'Saranac Lake',    'NY', 0.020, 1.0, .50, .25, 'summer', 0.6, 2, 1,  'N', E);
// --- Deep South / Texas
US('GLH', 'Mid-Delta Regional',                   'Greenville',      'MS', 0.010, 2.0, .15, .30, 'flat',  0.6, 2, 1,   'N', E);
US('MEI', 'Meridian Regional',                    'Meridian',        'MS', 0.035, 1.2, .15, .35, 'flat',  0.6, 2, 1,   'N', E);
US('MSL', 'Northwest Alabama Regional',           'Muscle Shoals',   'AL', 0.015, 1.5, .15, .30, 'flat',  0.6, 2, 1,   'N', E);
US('HOT', 'Memorial Field',                       'Hot Springs',     'AR', 0.010, 1.5, .40, .25, 'flat',  0.6, 2, 1,   'N', E);
US('JBR', 'Jonesboro Municipal',                  'Jonesboro',       'AR', 0.015, 0.8, .15, .35, 'flat',  0.6, 2, 1,   'N', E);
US('VCT', 'Victoria Regional',                    'Victoria',        'TX', 0.010, 2.0, .15, .35, 'flat',  0.6, 2, 1,   'N', E);
// --- Alaska
US('CDV', 'Merle K. (Mudhole) Smith',             'Cordova',         'AK', 0.035, 0.8, .30, .35, 'summer', 0.6, 2, 1,  'N', E);
US('YAK', 'Yakutat',                              'Yakutat',         'AK', 0.022, 0.9, .40, .30, 'summer', 0.6, 2, 1,  'N', E);

// =====================================================================================
// UNITED STATES - further Essential Air Service communities (29)
// =====================================================================================
// --- Northeast / Mid-Atlantic
US('RKD', 'Knox County Regional',                 'Rockland',        'ME', 0.012, 1.5, .50, .25, 'summer', 0.6, 2, 1,  'N', E);
US('PBG', 'Plattsburgh Intl',                     'Plattsburgh',     'NY', 0.15, 0.2, .55, .20, 'flat',   0.6, 4, 2,   'N', E);
US('HGR', 'Hagerstown Regional',                  'Hagerstown',      'MD', 0.020, 1.5, .30, .30, 'flat',  0.6, 2, 1,   'N', E);
// --- South
US('MCN', 'Middle Georgia Regional',              'Macon',           'GA', 0.020, 3.0, .15, .35, 'flat',  0.6, 2, 1,   'N', E);
US('TUP', 'Tupelo Regional',                      'Tupelo',          'MS', 0.015, 1.5, .15, .35, 'flat',  0.6, 2, 1,   'N', E);
US('OWB', 'Owensboro-Daviess County Regional',    'Owensboro',       'KY', 0.035, 0.8, .30, .30, 'flat',  0.6, 3, 1,   'N', E);
// --- Midwest / Great Plains
US('EAU', 'Chippewa Valley Regional',             'Eau Claire',      'WI', 0.040, 1.2, .15, .35, 'flat',  0.6, 3, 1,   'N', E);
US('PLN', 'Pellston Regional',                    'Pellston',        'MI', 0.050, 0.9, .50, .25, 'summer', 0.6, 2, 1,  'N', E);
US('BJI', 'Bemidji Regional',                     'Bemidji',         'MN', 0.055, 0.7, .25, .35, 'flat',  0.6, 2, 1,   'N', E);
US('ABR', 'Aberdeen Regional',                    'Aberdeen',        'SD', 0.055, 0.9, .15, .35, 'flat',  0.6, 2, 1,   'N', E);
US('DIK', 'Dickinson Theodore Roosevelt Regional', 'Dickinson',      'ND', 0.040, 0.6, .10, .55, 'flat',  0.6, 2, 1,   'N', E);
US('MCK', 'McCook Ben Nelson Regional',           'McCook',          'NE', 0.008, 1.5, .15, .30, 'flat',  0.6, 2, 1,   'N', E);
US('SLN', 'Salina Regional',                      'Salina',          'KS', 0.020, 2.0, .15, .35, 'flat',  0.6, 4, 1,   'N', E);
// --- Mountain West / Southwest
US('PRC', 'Prescott Regional',                    'Prescott',        'AZ', 0.050, 0.8, .30, .35, 'flat',  0.6, 3, 1,   'N', E);
US('CEZ', 'Cortez Municipal',                     'Cortez',          'CO', 0.016, 1.2, .35, .30, 'flat',  0.6, 2, 1,   'N', E);
US('PUB', 'Pueblo Memorial',                      'Pueblo',          'CO', 0.012, 3.0, .20, .40, 'flat',  0.6, 4, 1,   'N', E);
US('CNY', 'Canyonlands Regional',                 'Moab',            'UT', 0.030, 0.3, .80, .15, 'summer', 0.6, 2, 1,  'N', E);
US('VEL', 'Vernal Regional',                      'Vernal',          'UT', 0.012, 1.0, .15, .50, 'flat',  0.6, 2, 1,   'N', E);
// --- Alaska
US('ADK', 'Adak',                                 'Adak',            'AK', 0.008, 2.0, .10, .60, 'flat',  0.6, 3, 1,   'N', E);
US('WRG', 'Wrangell',                             'Wrangell',        'AK', 0.025, 0.9, .35, .35, 'summer', 0.6, 2, 1,  'N', E);
US('PSG', 'Petersburg James A. Johnson',          'Petersburg',      'AK', 0.040, 0.8, .35, .40, 'summer', 0.6, 2, 1,  'N', E);
US('GST', 'Gustavus',                             'Gustavus',        'AK', 0.020, 0.7, .85, .15, 'summer', 0.6, 2, 1,  'N', E);
US('ANI', 'Aniak',                                'Aniak',           'AK', 0.020, 0.8, .10, .45, 'flat',  0.6, 2, 1,   'N', E);
US('GAL', 'Edward G. Pitka Sr.',                  'Galena',          'AK', 0.015, 1.5, .10, .50, 'flat',  0.6, 2, 1,   'N', E);
US('MCG', 'McGrath',                              'McGrath',         'AK', 0.008, 1.5, .10, .45, 'flat',  0.6, 2, 1,   'N', E);
US('UNK', 'Unalakleet',                           'Unalakleet',      'AK', 0.015, 0.8, .10, .45, 'flat',  0.6, 2, 1,   'N', E);
// --- Hawaii / Puerto Rico
US('HNM', 'Hana',                                 'Hana',            'HI', 0.006, 1.0, .85, .10, 'sun',   0.6, 1, 1,   'N', E);
US('MUE', 'Waimea-Kohala',                        'Kamuela',         'HI', 0.006, 2.0, .50, .25, 'sun',   0.6, 2, 1,   'N', E);
US('MAZ', 'Eugenio Maria de Hostos',              'Mayaguez',        'PR', 0.015, 3.0, .30, .30, 'sun',   0.6, 2, 1,   'N', E);

// =====================================================================================
// CANADA
// =====================================================================================
CA('YYZ', 'Toronto Pearson Intl',                 'Toronto',         'ON',  35,  .28, .45, .85, 'biz',    1.8, 4, 106, 'L', { m: 'YTO', ba: 1.0 });
CA('YTZ', 'Billy Bishop Toronto City',            'Toronto',         'ON',  2.6, .28, .30, .90, 'biz',    1.3, 1, 11,  'S', { m: 'YTO', ba: 1.3 });
CA('YHM', 'John C. Munro Hamilton Intl',          'Hamilton',        'ON',  0.9, .28, .60, .25, 'biz',    0.8, 4, 8,   'S', { m: 'YTO', ba: 0.6 });
CA('YUL', 'Montreal-Trudeau Intl',                'Montreal',        'QC',  16,  .38, .45, .75, 'summer', 1.6, 4, 62,  'L', { m: 'YMQ', ba: 1.1 });
CA('YMX', 'Montreal-Mirabel Intl',                'Montreal',        'QC',  0.5, .38, .50, .40, 'summer', 0.9, 4, 18,  'S', { m: 'YMQ', ba: 0.6 });
CA('YVR', 'Vancouver Intl',                       'Vancouver',       'BC',  20,  .25, .55, .70, 'summer', 1.5, 4, 70,  'L', { m: 'YVR', ba: 1.05 });
CA('YXX', 'Abbotsford Intl',                      'Abbotsford',      'BC', 0.95, .25, .60, .20, 'summer', 0.7, 3, 5,   'S', { m: 'YVR', ba: 0.6 });
CA('YYC', 'Calgary Intl',                         'Calgary',         'AB',  12,  .25, .40, .75, 'flat',   1.45, 4, 62, 'L');
CA('YEG', 'Edmonton Intl',                        'Edmonton',        'AB',  7.4, .35, .35, .65, 'flat',   1.25, 4, 34, 'M');
CA('YOW', 'Ottawa Macdonald-Cartier Intl',        'Ottawa',          'ON',  5.0, .40, .30, .80, 'biz',    1.25, 4, 27, 'M');
CA('YWG', 'Winnipeg Richardson Intl',             'Winnipeg',        'MB',  4.2, .50, .35, .60, 'flat',   1.2, 4, 20,  'M');
CA('YHZ', 'Halifax Stanfield Intl',               'Halifax',         'NS',  3.9, .40, .45, .55, 'summer', 1.2, 4, 24,  'M');
CA('YQB', 'Quebec City Jean Lesage Intl',         'Quebec City',     'QC', 1.75, .30, .50, .55, 'summer', 1.1, 3, 14,  'S');
CA('YYJ', 'Victoria Intl',                        'Victoria',        'BC', 1.85, .30, .55, .50, 'summer', 1.0, 2, 10,  'S');
CA('YLW', 'Kelowna Intl',                         'Kelowna',         'BC', 1.95, .15, .60, .45, 'summer', 1.0, 3, 10,  'S');
CA('YXE', 'Saskatoon John G. Diefenbaker Intl',   'Saskatoon',       'SK', 1.45, .40, .30, .55, 'flat',   1.0, 3, 9,   'S');
CA('YQR', 'Regina Intl',                          'Regina',          'SK', 1.15, .50, .30, .55, 'flat',   1.0, 3, 8,   'S');
CA('YYT', "St. John's Intl",                      "St. John's",      'NL',  1.4, .40, .40, .55, 'summer', 1.05, 3, 9,  'S');
CA('YQM', 'Greater Moncton Romeo LeBlanc Intl',   'Moncton',         'NB', 0.67, .40, .35, .50, 'summer', 0.95, 4, 5,  'S');
CA('YFC', 'Fredericton Intl',                     'Fredericton',     'NB', 0.42, .50, .30, .55, 'flat',   0.9, 3, 3,   'N');
CA('YYG', 'Charlottetown',                        'Charlottetown',   'PE', 0.38, .40, .60, .40, 'summer', 0.9, 2, 3,   'N');
CA('YQT', 'Thunder Bay Intl',                     'Thunder Bay',     'ON', 0.75, .70, .30, .50, 'flat',   0.95, 2, 5,  'S');
CA('YXU', 'London Intl',                          'London',          'ON', 0.68, .50, .30, .50, 'flat',   0.9, 3, 5,   'S');
CA('YKF', 'Region of Waterloo Intl',              'Kitchener',       'ON', 0.08, .10, .30, .60, 'flat',   0.8, 2, 3,   'N');
CA('YXS', 'Prince George',                        'Prince George',   'BC', 0.50, .50, .30, .50, 'flat',   0.9, 4, 5,   'N');
CA('YMM', 'Fort McMurray Intl',                   'Fort McMurray',   'AB', 0.70, .25, .10, .80, 'flat',   1.0, 3, 6,   'S');
CA('YZF', 'Yellowknife',                          'Yellowknife',     'NT', 0.50, .40, .30, .60, 'summer', 1.1, 3, 4,   'N');
CA('YXY', 'Erik Nielsen Whitehorse Intl',         'Whitehorse',      'YT', 0.38, .40, .45, .50, 'summer', 1.0, 3, 3,   'N');
// --- remote / subsidised northern communities
CA('YFB', 'Iqaluit',                              'Iqaluit',         'NU', 0.15, .40, .15, .60, 'flat',   1.0, 3, 3,   'N', E);
CA('YRT', 'Rankin Inlet',                         'Rankin Inlet',    'NU', 0.05, .40, .10, .50, 'flat',   0.9, 2, 1,   'N', E);
CA('YCB', 'Cambridge Bay',                        'Cambridge Bay',   'NU', 0.03, .50, .15, .50, 'flat',   0.9, 2, 1,   'N', E);
CA('YEV', 'Inuvik Mike Zubko',                    'Inuvik',          'NT', 0.06, .60, .20, .50, 'flat',   0.9, 2, 1,   'N', E);
CA('YHY', 'Hay River/Merlyn Carter',              'Hay River',       'NT', 0.03, .80, .15, .50, 'flat',   0.9, 2, 1,   'N', E);
CA('YVP', 'Kuujjuaq',                             'Kuujjuaq',        'QC', 0.06, .50, .15, .50, 'flat',   0.9, 2, 1,   'N', E);
CA('YYQ', 'Churchill',                            'Churchill',       'MB', 0.03, 1.0, .60, .30, 'summer', 0.9, 3, 1,   'N', E);
CA('YYR', 'Goose Bay',                            'Happy Valley-Goose Bay', 'NL', 0.09, .80, .15, .50, 'flat', 0.9, 4, 2, 'N', E);

// --- further regional cities (od is roughly 2019 terminal passengers)
// Ontario
CA('YQG', 'Windsor Intl',                         'Windsor',         'ON', 0.38, .60, .35, .50, 'flat',   0.9, 3, 4,   'N');
CA('YGK', 'Kingston Norman Rogers',               'Kingston',        'ON', 0.07, 1.0, .30, .50, 'flat',   0.85, 2, 2,  'N');
CA('YYB', 'North Bay Jack Garland',               'North Bay',       'ON', 0.06, 1.8, .25, .45, 'flat',   0.85, 4, 2,  'N');
CA('YSB', 'Greater Sudbury',                      'Sudbury',         'ON', 0.27, .80, .25, .50, 'flat',   0.9, 2, 3,   'N');
CA('YTS', 'Timmins Victor M. Power',              'Timmins',         'ON', 0.20, .80, .20, .55, 'flat',   0.9, 2, 3,   'N');
CA('YAM', 'Sault Ste. Marie',                     'Sault Ste. Marie', 'ON', 0.20, .90, .25, .50, 'flat',  0.9, 2, 3,   'N');
// Quebec
CA('YBG', 'Saguenay-Bagotville',                  'Saguenay',        'QC', 0.13, 1.0, .30, .50, 'flat',   0.9, 4, 2,   'N');
CA('YUY', 'Rouyn-Noranda',                        'Rouyn-Noranda',   'QC', 0.12, .80, .15, .60, 'flat',   0.9, 2, 2,   'N');
CA('YVO', "Val-d'Or",                             "Val-d'Or",        'QC', 0.10, .90, .15, .60, 'flat',   0.9, 4, 2,   'N');
CA('YGP', 'Michel-Pouliot Gaspe',                 'Gaspe',           'QC', 0.04, 1.0, .45, .35, 'summer', 0.85, 2, 1,  'N');
CA('YZV', 'Sept-Iles',                            'Sept-Iles',       'QC', 0.14, 1.4, .20, .55, 'flat',   0.9, 2, 2,   'N');
CA('YBC', 'Baie-Comeau',                          'Baie-Comeau',     'QC', 0.05, 2.0, .20, .50, 'flat',   0.85, 2, 1,  'N');
// Atlantic
CA('YSJ', 'Saint John',                           'Saint John',      'NB', 0.28, .80, .30, .55, 'flat',   0.9, 2, 3,   'N');
CA('YQY', 'J.A. Douglas McCurdy Sydney',          'Sydney',          'NS', 0.19, 1.0, .40, .40, 'summer', 0.9, 2, 2,   'N');
CA('YDF', 'Deer Lake Regional',                   'Deer Lake',       'NL', 0.37, .25, .50, .40, 'summer', 0.9, 3, 3,   'N');
CA('YQX', 'Gander Intl',                          'Gander',          'NL', 0.15, 1.0, .30, .45, 'flat',   0.9, 4, 3,   'N');
CA('YWK', 'Wabush',                               'Wabush',          'NL', 0.09, 1.0, .10, .70, 'flat',   0.9, 2, 2,   'N');
// Prairies
CA('YBR', 'Brandon Municipal',                    'Brandon',         'MB', 0.065, .60, .30, .40, 'flat',  0.85, 2, 1,  'N');
CA('YTH', 'Thompson',                             'Thompson',        'MB', 0.10, 1.0, .15, .55, 'flat',   0.9, 2, 2,   'N');
CA('YQD', 'The Pas',                              'The Pas',         'MB', 0.03, 1.5, .15, .45, 'flat',   0.85, 2, 1,  'N');
CA('YQU', 'Grande Prairie',                       'Grande Prairie',  'AB', 0.40, .30, .20, .65, 'flat',   0.95, 3, 4,  'N');
CA('YQL', 'Lethbridge',                           'Lethbridge',      'AB', 0.10, 1.5, .25, .50, 'flat',   0.9, 2, 2,   'N');
CA('YXH', 'Medicine Hat',                         'Medicine Hat',    'AB', 0.035, 2.0, .20, .50, 'flat',  0.85, 2, 1,  'N');
CA('YOJ', 'High Level',                           'High Level',      'AB', 0.02, 1.2, .10, .60, 'flat',   0.85, 2, 1,  'N');
// Edmonton's downtown airport (closed 2013): same catchment as YEG, far better for business travel
CA('YXD', 'Edmonton City Centre',                 'Edmonton',        'AB', 0.25, .35, .20, .90, 'flat',   1.0, 2, 6,   'N', { m: 'YEG', ba: 1.3 });
// British Columbia
CA('YKA', 'Kamloops',                             'Kamloops',        'BC', 0.35, .40, .45, .45, 'flat',   0.9, 3, 3,   'N');
CA('YXC', 'Cranbrook/Canadian Rockies Intl',      'Cranbrook',       'BC', 0.18, .50, .50, .40, 'flat',   0.9, 3, 2,   'N');
CA('YQQ', 'Comox Valley',                         'Comox',           'BC', 0.41, .15, .50, .40, 'summer', 0.9, 4, 3,   'N');
CA('YCD', 'Nanaimo',                              'Nanaimo',         'BC', 0.48, .15, .45, .45, 'summer', 0.9, 2, 3,   'N');
CA('YBL', 'Campbell River',                       'Campbell River',  'BC', 0.05, 1.5, .45, .40, 'summer', 0.85, 2, 1,  'N');
CA('YPR', 'Prince Rupert',                        'Prince Rupert',   'BC', 0.06, 2.0, .35, .45, 'summer', 0.9, 2, 1,   'N');
CA('YXT', 'Northwest Regional Terrace-Kitimat',   'Terrace',         'BC', 0.22, .50, .20, .60, 'flat',   0.9, 2, 2,   'N');
CA('YXJ', 'North Peace Regional',                 'Fort St. John',   'BC', 0.27, .35, .10, .75, 'flat',   0.9, 2, 3,   'N');
CA('YYE', 'Northern Rockies Regional',            'Fort Nelson',     'BC', 0.015, 2.5, .10, .60, 'flat',  0.85, 2, 1,  'N', E);
CA('YYF', 'Penticton Regional',                   'Penticton',       'BC', 0.11, 1.0, .55, .35, 'summer', 0.9, 2, 2,   'N');
CA('YCG', 'West Kootenay Regional',               'Castlegar',       'BC', 0.07, 1.2, .40, .40, 'flat',   0.9, 2, 1,   'N');
CA('YWL', 'Williams Lake',                        'Williams Lake',   'BC', 0.025, 2.0, .20, .50, 'flat',  0.85, 2, 1,  'N');
CA('YZT', 'Port Hardy',                           'Port Hardy',      'BC', 0.025, 2.0, .35, .40, 'summer', 0.85, 2, 1, 'N');
CA('YPW', 'Powell River',                         'Powell River',    'BC', 0.03, 1.5, .35, .40, 'flat',   0.85, 1, 1,  'N');
// --- further remote / subsidised communities (fly-in or island points)
CA('YGR', 'Iles-de-la-Madeleine',                 'Iles-de-la-Madeleine', 'QC', 0.06, .70, .60, .30, 'summer', 0.9, 1, 1, 'N', E);
CA('YNA', 'Natashquan',                           'Natashquan',      'QC', 0.008, 1.0, .15, .45, 'flat',  0.9, 1, 1,   'N', E);
CA('YKL', 'Schefferville',                        'Schefferville',   'QC', 0.015, 3.0, .10, .60, 'flat',  0.9, 2, 1,   'N', E);
CA('YGW', 'Kuujjuarapik',                         'Kuujjuarapik',    'QC', 0.03, .70, .10, .50, 'flat',   0.9, 2, 1,   'N', E);
CA('YPX', 'Puvirnituq',                           'Puvirnituq',      'QC', 0.03, .40, .10, .50, 'flat',   0.9, 2, 1,   'N', E);
CA('YMO', 'Moosonee',                             'Moosonee',        'ON', 0.03, 1.0, .20, .45, 'flat',   0.9, 1, 1,   'N', E);
CA('YZP', 'Sandspit',                             'Sandspit',        'BC', 0.025, 2.0, .40, .35, 'summer', 0.9, 2, 1,  'N', E);
CA('YDA', 'Dawson City',                          'Dawson City',     'YT', 0.015, .80, .60, .30, 'summer', 0.9, 2, 1,  'N', E);
CA('YSM', 'Fort Smith',                           'Fort Smith',      'NT', 0.015, 1.2, .15, .50, 'flat',  0.9, 2, 1,   'N', E);
CA('YVQ', 'Norman Wells',                         'Norman Wells',    'NT', 0.02, 1.5, .10, .70, 'flat',   0.9, 2, 1,   'N', E);
CA('YUX', 'Sanirajak (Hall Beach)',               'Sanirajak',       'NU', 0.008, .80, .10, .50, 'flat',  0.9, 2, 1,   'N', E);
CA('YZS', 'Coral Harbour',                        'Coral Harbour',   'NU', 0.008, .60, .10, .50, 'flat',  0.9, 2, 1,   'N', E);
CA('YRB', 'Resolute Bay',                         'Resolute',        'NU', 0.008, 2.0, .20, .60, 'flat',  0.9, 2, 1,   'N', E);
CA('YBX', 'Lourdes-de-Blanc-Sablon',              'Blanc-Sablon',    'QC', 0.03, 1.0, .20, .45, 'flat',   0.9, 1, 1,   'N', E);
// --- fly-in communities with short gravel strips (class 1). Not flagged eas: the subsidy contract needs
//     flights to a medium/large hub, and nothing that can use these strips has the range to reach one.
CA('YPH', 'Inukjuak',                             'Inukjuak',        'QC', 0.02, .40, .10, .50, 'flat',   0.9, 1, 1,   'N');
CA('YBK', 'Baker Lake',                           'Baker Lake',      'NU', 0.015, .50, .10, .50, 'flat',  0.9, 1, 1,   'N');
CA('YHK', 'Gjoa Haven',                           'Gjoa Haven',      'NU', 0.010, .50, .10, .50, 'flat',  0.9, 1, 1,   'N');
CA('YGT', 'Igloolik',                             'Igloolik',        'NU', 0.012, .50, .10, .50, 'flat',  0.9, 1, 1,   'N');
CA('YIO', 'Pond Inlet',                           'Pond Inlet',      'NU', 0.012, .50, .20, .50, 'flat',  0.9, 1, 1,   'N');
CA('YTE', 'Kinngait (Cape Dorset)',               'Kinngait',        'NU', 0.010, .50, .15, .50, 'flat',  0.9, 1, 1,   'N');
CA('YXP', 'Pangnirtung',                          'Pangnirtung',     'NU', 0.012, .50, .25, .45, 'flat',  0.9, 1, 1,   'N');

// =====================================================================================
// INTERNATIONAL - od counts only passengers to/from the US and Canada.
// The 4th column is the ISO country code (used for both `sub` and `ctry`).
// =====================================================================================
// --- Europe
EUR('LHR', 'London Heathrow',                     'London',          'GB',  17,  .30, .60, .90, 'summer', 2.0, 4, 30,  'L', { m: 'LON', ba: 1.15, slot: 1 });
EUR('LGW', 'London Gatwick',                      'London',          'GB',  3.5, .30, .75, .50, 'summer', 1.5, 4, 14,  'L', { m: 'LON', ba: 0.8 });
EUR('MAN', 'Manchester',                          'Manchester',      'GB',  1.9, .15, .60, .50, 'summer', 1.4, 4, 10,  'M');
EUR('EDI', 'Edinburgh',                           'Edinburgh',       'GB',  0.7, .15, .75, .45, 'summer', 1.3, 3, 5,   'M');
EUR('DUB', 'Dublin',                              'Dublin',          'IE',  4.2, .12, .70, .60, 'summer', 1.4, 3, 16,  'L');
EUR('SNN', 'Shannon',                             'Shannon',         'IE',  0.4, 1.0, .75, .35, 'summer', 1.0, 4, 6,   'M');
EUR('CDG', 'Paris Charles de Gaulle',             'Paris',           'FR',  8.5, .30, .75, .75, 'summer', 1.75, 4, 22, 'L');
EUR('AMS', 'Amsterdam Schiphol',                  'Amsterdam',       'NL',  6.5, .20, .60, .70, 'summer', 1.6, 4, 18,  'L');
EUR('BRU', 'Brussels',                            'Brussels',        'BE',  1.3, .45, .40, .75, 'summer', 1.5, 4, 8,   'M');
EUR('FRA', 'Frankfurt',                           'Frankfurt',       'DE',  7.0, .32, .45, .85, 'summer', 1.75, 4, 22, 'L');
EUR('MUC', 'Munich',                              'Munich',          'DE',  3.2, .08, .55, .75, 'summer', 1.6, 4, 12,  'L');
EUR('ZRH', 'Zurich',                              'Zurich',          'CH',  2.6, .35, .50, .80, 'summer', 1.7, 4, 10,  'M');
EUR('VIE', 'Vienna Intl',                         'Vienna',          'AT',  0.8, .15, .60, .50, 'summer', 1.5, 4, 6,   'M');
EUR('MAD', 'Madrid-Barajas',                      'Madrid',          'ES',  3.2, .22, .70, .55, 'summer', 1.4, 4, 12,  'L');
EUR('BCN', 'Barcelona-El Prat',                   'Barcelona',       'ES',  2.2, .03, .85, .45, 'summer', 1.4, 4, 10,  'M');
EUR('LIS', 'Lisbon Humberto Delgado',             'Lisbon',          'PT',  1.8, .25, .80, .35, 'summer', 1.3, 4, 8,   'M');
EUR('FCO', 'Rome Fiumicino',                      'Rome',            'IT',  3.6, .35, .90, .40, 'summer', 1.5, 4, 12,  'L');
EUR('MXP', 'Milan Malpensa',                      'Milan',           'IT',  1.6, .25, .60, .65, 'summer', 1.4, 4, 8,   'M');
EUR('ATH', 'Athens Intl',                         'Athens',          'GR',  1.0, .45, .90, .25, 'summer', 1.4, 4, 6,   'M');
EUR('IST', 'Istanbul',                            'Istanbul',        'TR',  1.9, .03, .70, .45, 'summer', 1.3, 4, 8,   'M');
EUR('CPH', 'Copenhagen',                          'Copenhagen',      'DK',  1.5, .40, .60, .55, 'summer', 1.5, 4, 8,   'M');
EUR('ARN', 'Stockholm Arlanda',                   'Stockholm',       'SE',  1.0, .30, .55, .60, 'summer', 1.5, 4, 6,   'M');
EUR('OSL', 'Oslo Gardermoen',                     'Oslo',            'NO',  0.7, .30, .55, .50, 'summer', 1.5, 4, 5,   'M');
EUR('KEF', 'Keflavik Intl',                       'Reykjavik',       'IS',  2.0, .12, .85, .20, 'summer', 1.3, 4, 12,  'M');
EUR('WAW', 'Warsaw Chopin',                       'Warsaw',          'PL',  0.9, .15, .55, .45, 'summer', 1.2, 4, 5,   'M');
EUR('SVO', 'Moscow Sheremetyevo',                 'Moscow',          'RU',  0.7, .08, .50, .50, 'summer', 1.4, 4, 5,   'M');
// --- Middle East / Africa
MEA('TLV', 'Tel Aviv Ben Gurion',                 'Tel Aviv',        'IL',  2.2, .20, .60, .55, 'summer', 1.4, 4, 10,  'M');
MEA('DXB', 'Dubai Intl',                          'Dubai',           'AE',  3.6, .01, .50, .60, 'flat',   1.4, 4, 10,  'L');
MEA('DOH', 'Doha Hamad Intl',                     'Doha',            'QA',  1.9, .01, .35, .55, 'flat',   1.4, 4, 6,   'M');
MEA('CAI', 'Cairo Intl',                          'Cairo',           'EG',  0.5, .30, .70, .30, 'flat',   1.1, 4, 5,   'M');
MEA('CMN', 'Casablanca Mohammed V',               'Casablanca',      'MA',  0.4, .30, .60, .30, 'summer', 1.1, 4, 4,   'M');
MEA('LOS', 'Lagos Murtala Muhammed',              'Lagos',           'NG',  0.4, .30, .30, .50, 'flat',   1.3, 4, 4,   'M');
MEA('ADD', 'Addis Ababa Bole',                    'Addis Ababa',     'ET',  0.5, .05, .50, .35, 'flat',   1.0, 4, 4,   'M');
MEA('NBO', 'Nairobi Jomo Kenyatta',               'Nairobi',         'KE', 0.15, .30, .65, .40, 'flat',   1.1, 4, 3,   'M');
MEA('JNB', 'Johannesburg O.R. Tambo',             'Johannesburg',    'ZA',  0.6, .25, .60, .45, 'flat',   1.2, 4, 5,   'M');
// --- Asia
ASIA('NRT', 'Tokyo Narita',                       'Tokyo',           'JP',  7.0, .35, .50, .75, 'flat',   2.0, 4, 24,  'L', { m: 'TYO', ba: 0.8, slot: 1 });
ASIA('HND', 'Tokyo Haneda',                       'Tokyo',           'JP',  2.6, .35, .50, .75, 'flat',   1.9, 4, 10,  'M', { m: 'TYO', ba: 1.25, slot: 1 });
ASIA('KIX', 'Osaka Kansai',                       'Osaka',           'JP',  1.3, .30, .60, .55, 'flat',   1.8, 4, 8,   'M');
ASIA('ICN', 'Seoul Incheon',                      'Seoul',           'KR',  6.2, .08, .50, .65, 'flat',   1.5, 4, 18,  'L');
ASIA('PEK', 'Beijing Capital',                    'Beijing',         'CN',  3.2, .015, .45, .75, 'flat',  1.5, 4, 12,  'L');
ASIA('PVG', 'Shanghai Pudong',                    'Shanghai',        'CN',  4.0, .01, .40, .80, 'flat',   1.5, 4, 14,  'L');
ASIA('HKG', 'Hong Kong Intl',                     'Hong Kong',       'HK',  4.2, .12, .50, .80, 'flat',   1.7, 4, 14,  'L');
ASIA('TPE', 'Taiwan Taoyuan',                     'Taipei',          'TW',  3.3, .12, .50, .65, 'flat',   1.4, 4, 10,  'L');
ASIA('MNL', 'Manila Ninoy Aquino',                'Manila',          'PH',  2.2, .20, .60, .30, 'flat',   1.1, 4, 8,   'M');
ASIA('SIN', 'Singapore Changi',                   'Singapore',       'SG',  1.0, .10, .45, .80, 'flat',   1.5, 4, 6,   'M');
ASIA('BKK', 'Bangkok Suvarnabhumi',               'Bangkok',         'TH',  0.8, .15, .85, .35, 'flat',   1.2, 4, 6,   'M');
ASIA('DEL', 'Delhi Indira Gandhi',                'Delhi',           'IN',  2.6, .03, .50, .50, 'flat',   1.2, 4, 8,   'M');
ASIA('BOM', 'Mumbai Chhatrapati Shivaji',         'Mumbai',          'IN',  1.8, .03, .40, .65, 'flat',   1.2, 4, 6,   'M');
// --- Oceania
OCE('SYD', 'Sydney Kingsford Smith',              'Sydney',          'AU',  2.7, .18, .70, .55, 'flat',   1.7, 4, 10,  'M');
OCE('MEL', 'Melbourne',                           'Melbourne',       'AU',  0.9, .12, .65, .50, 'flat',   1.6, 4, 6,   'M');
OCE('AKL', 'Auckland',                            'Auckland',        'NZ',  1.3, .20, .80, .35, 'flat',   1.4, 4, 6,   'M');
OCE('PPT', "Tahiti Faa'a",                        'Papeete',         'PF', 0.35, .50, .98, .05, 'flat',   1.3, 4, 3,   'M');
OCE('NAN', 'Nadi Intl',                           'Nadi',            'FJ', 0.30, .40, .97, .05, 'flat',   1.1, 4, 3,   'M');
// --- Mexico
MEX('MEX', 'Mexico City Benito Juarez',           'Mexico City',     'MX',  7.0, .30, .50, .70, 'flat',   1.3, 4, 20,  'L');
MEX('CUN', 'Cancun Intl',                         'Cancun',          'MX',  11,  .05, .98, .05, 'sun',    1.2, 4, 30,  'L');
MEX('GDL', 'Guadalajara',                         'Guadalajara',     'MX',  4.2, .20, .50, .45, 'flat',   1.1, 4, 12,  'L');
MEX('MTY', 'Monterrey',                           'Monterrey',       'MX',  1.8, .12, .20, .80, 'biz',    1.1, 3, 8,   'M');
MEX('PVR', 'Puerto Vallarta',                     'Puerto Vallarta', 'MX',  3.4, .20, .97, .05, 'sun',    1.1, 4, 12,  'L');
MEX('SJD', 'Los Cabos',                           'San Jose del Cabo', 'MX', 4.2, .03, .98, .05, 'sun',   1.2, 3, 14,  'L');
MEX('ACA', 'Acapulco',                            'Acapulco',        'MX',  0.3, 2.0, .95, .05, 'sun',    1.0, 4, 6,   'M');
MEX('MZT', 'Mazatlan',                            'Mazatlan',        'MX',  0.5, .60, .92, .08, 'sun',    1.0, 3, 5,   'M');
// --- Caribbean
CARIB('NAS', 'Nassau Lynden Pindling',            'Nassau',          'BS',  3.2, .55, .95, .15, 'sun',    1.3, 4, 16,  'L');
CARIB('MBJ', 'Montego Bay Sangster',              'Montego Bay',     'JM',  3.9, .15, .97, .05, 'sun',    1.2, 3, 16,  'L');
CARIB('KIN', 'Kingston Norman Manley',            'Kingston',        'JM',  1.3, .35, .50, .40, 'flat',   1.1, 3, 8,   'M');
CARIB('PUJ', 'Punta Cana',                        'Punta Cana',      'DO',  4.6, .01, .99, .02, 'sun',    1.2, 4, 16,  'L');
CARIB('SDQ', 'Santo Domingo Las Americas',        'Santo Domingo',   'DO',  2.6, .20, .55, .35, 'flat',   1.1, 4, 10,  'M');
CARIB('STI', 'Santiago Cibao',                    'Santiago',        'DO',  1.5, .05, .50, .20, 'flat',   1.0, 3, 6,   'M');
CARIB('HAV', 'Havana Jose Marti',                 'Havana',          'CU',  1.3, .05, .70, .15, 'sun',    1.1, 4, 8,   'M');
CARIB('AUA', 'Aruba Queen Beatrix',               'Oranjestad',      'AW',  1.9, .20, .98, .03, 'sun',    1.2, 3, 10,  'M');
CARIB('BGI', 'Barbados Grantley Adams',           'Bridgetown',      'BB',  0.6, .60, .92, .12, 'sun',    1.2, 4, 6,   'M');
CARIB('SXM', 'St. Maarten Princess Juliana',      'Philipsburg',     'SX',  0.9, .30, .96, .05, 'sun',    1.2, 3, 8,   'M');
CARIB('GCM', 'Grand Cayman Owen Roberts',         'George Town',     'KY',  0.9, .20, .85, .40, 'sun',    1.3, 3, 6,   'M');
CARIB('BDA', 'Bermuda L.F. Wade',                 'Hamilton',        'BM', 0.75, 1.2, .75, .50, 'summer', 1.5, 3, 8,   'M');
CARIB('POS', 'Port of Spain Piarco',              'Port of Spain',   'TT',  0.7, .50, .40, .50, 'flat',   1.1, 4, 5,   'M');
CARIB('PLS', 'Providenciales',                    'Providenciales',  'TC', 0.75, .03, .98, .03, 'sun',    1.3, 3, 6,   'M');
// --- Central America
CAM('PTY', 'Panama City Tocumen',                 'Panama City',     'PA',  2.4, .15, .45, .60, 'flat',   1.1, 4, 12,  'M');
CAM('SJO', 'San Jose Juan Santamaria',            'San Jose',        'CR',  3.0, .10, .75, .35, 'sun',    1.1, 3, 12,  'L');
CAM('LIR', 'Liberia Guanacaste',                  'Liberia',         'CR',  1.1, .01, .97, .03, 'sun',    1.1, 3, 6,   'M');
CAM('GUA', 'Guatemala City La Aurora',            'Guatemala City',  'GT',  1.7, .20, .45, .40, 'flat',   1.0, 3, 8,   'M');
CAM('SAL', 'San Salvador',                        'San Salvador',    'SV',  2.4, .10, .40, .35, 'flat',   1.0, 4, 10,  'M');
CAM('SAP', 'San Pedro Sula',                      'San Pedro Sula',  'HN',  0.9, .15, .40, .40, 'flat',   1.0, 3, 5,   'M');
CAM('BZE', 'Belize City Philip Goldson',          'Belize City',     'BZ',  0.8, .10, .90, .10, 'sun',    1.0, 3, 5,   'M');
// --- South America
SAM('BOG', 'Bogota El Dorado',                    'Bogota',          'CO',  3.2, .20, .50, .60, 'flat',   1.2, 4, 12,  'L');
SAM('MDE', 'Medellin Jose Maria Cordova',         'Medellin',        'CO',  0.9, .10, .60, .40, 'flat',   1.1, 4, 5,   'M');
SAM('CCS', 'Caracas Simon Bolivar',               'Caracas',         'VE',  0.4, 2.5, .40, .60, 'flat',   1.3, 4, 8,   'M');
SAM('UIO', 'Quito Mariscal Sucre',                'Quito',           'EC',  0.9, .20, .60, .35, 'flat',   1.2, 4, 5,   'M');
SAM('LIM', 'Lima Jorge Chavez',                   'Lima',            'PE',  2.2, .20, .65, .45, 'flat',   1.2, 4, 8,   'M');
SAM('SCL', 'Santiago Arturo Merino Benitez',      'Santiago',        'CL',  1.2, .10, .50, .55, 'flat',   1.3, 4, 6,   'M');
SAM('EZE', 'Buenos Aires Ezeiza',                 'Buenos Aires',    'AR',  1.5, .25, .60, .50, 'flat',   1.3, 4, 8,   'M');
SAM('GRU', 'Sao Paulo Guarulhos',                 'Sao Paulo',       'BR',  2.8, .15, .45, .75, 'flat',   1.4, 4, 10,  'M');
SAM('GIG', 'Rio de Janeiro Galeao',               'Rio de Janeiro',  'BR',  0.8, .60, .75, .40, 'flat',   1.3, 4, 8,   'M');

// =====================================================================================
// INTERNATIONAL - further destinations (same conventions as above)
// =====================================================================================
// --- Europe (ORY shares the Paris catchment with CDG)
EUR('GLA', 'Glasgow',                             'Glasgow',         'GB',  0.4, .45, .65, .40, 'summer', 1.3, 3, 4,   'M');
EUR('ORY', 'Paris Orly',                          'Paris',           'FR',  0.7, .30, .80, .50, 'summer', 1.6, 4, 6,   'M', { m: 'CDG', ba: 0.95 });
EUR('GVA', 'Geneva',                              'Geneva',          'CH',  0.5, .45, .45, .80, 'summer', 1.6, 4, 4,   'M');
EUR('DUS', 'Dusseldorf',                          'Dusseldorf',      'DE',  0.6, .30, .35, .75, 'summer', 1.5, 3, 5,   'M');
// BER is absent from OpenFlights; coordinates taken from the OurAirports database (EDDB).
EUR('BER', 'Berlin Brandenburg',                  'Berlin',          'DE',  0.6, .12, .60, .55, 'summer', 1.4, 4, 5,   'M', { lat: 52.361738, lon: 13.502341 });
EUR('PRG', 'Prague Vaclav Havel',                 'Prague',          'CZ', 0.45, .03, .75, .40, 'summer', 1.2, 4, 4,   'M');
EUR('HEL', 'Helsinki Vantaa',                     'Helsinki',        'FI', 0.45, .20, .50, .55, 'summer', 1.4, 4, 4,   'M');
EUR('VCE', 'Venice Marco Polo',                   'Venice',          'IT',  0.6, .03, .95, .15, 'summer', 1.4, 4, 4,   'M');
// --- Middle East / Africa
MEA('AUH', 'Abu Dhabi Zayed Intl',                'Abu Dhabi',       'AE',  1.1, .01, .35, .55, 'flat',   1.4, 4, 6,   'M');
MEA('JED', 'Jeddah King Abdulaziz',               'Jeddah',          'SA',  0.4, .15, .30, .45, 'flat',   1.3, 4, 4,   'M');
MEA('AMM', 'Amman Queen Alia',                    'Amman',           'JO', 0.45, .15, .50, .35, 'flat',   1.2, 4, 4,   'M');
MEA('ACC', 'Accra Kotoka',                        'Accra',           'GH',  0.4, .03, .35, .45, 'flat',   1.2, 4, 3,   'M');
MEA('CPT', 'Cape Town Intl',                      'Cape Town',       'ZA',  0.2, .03, .85, .30, 'flat',   1.2, 4, 3,   'M');
// --- Asia
ASIA('CAN', 'Guangzhou Baiyun',                   'Guangzhou',       'CN',  0.9, .01, .35, .70, 'flat',   1.4, 4, 6,   'M');
ASIA('NGO', 'Nagoya Chubu Centrair',              'Nagoya',          'JP',  0.4, .25, .35, .75, 'flat',   1.7, 4, 5,   'M');
ASIA('SGN', 'Ho Chi Minh City Tan Son Nhat',      'Ho Chi Minh City', 'VN', 0.9, .01, .50, .30, 'flat',   1.1, 4, 5,   'M');
// --- Oceania
OCE('BNE', 'Brisbane',                            'Brisbane',        'AU',  0.5, .08, .70, .40, 'flat',   1.5, 4, 4,   'M');
OCE('RAR', 'Rarotonga Intl',                      'Avarua',          'CK', 0.04, .30, .98, .03, 'flat',   1.2, 3, 2,   'M');
// --- Mexico
MEX('BJX', 'Leon/Guanajuato Del Bajio',           'Leon',            'MX',  0.8, .08, .40, .50, 'flat',   1.0, 4, 6,   'M');
MEX('ZIH', 'Ixtapa-Zihuatanejo',                  'Zihuatanejo',     'MX',  0.3, .50, .97, .03, 'sun',    1.0, 3, 4,   'M');
MEX('CZM', 'Cozumel',                             'Cozumel',         'MX',  0.4, .60, .98, .03, 'sun',    1.1, 3, 4,   'M');
MEX('QRO', 'Queretaro Intercontinental',          'Queretaro',       'MX',  0.3, .01, .20, .85, 'biz',    1.0, 4, 4,   'M');
// --- Caribbean
CARIB('FPO', 'Freeport Grand Bahama',             'Freeport',        'BS',  0.2, 2.5, .95, .10, 'sun',    1.2, 4, 4,   'M');
CARIB('POP', 'Puerto Plata Gregorio Luperon',     'Puerto Plata',    'DO',  0.6, .10, .95, .05, 'sun',    1.1, 4, 6,   'M');
CARIB('VRA', 'Varadero Juan Gualberto Gomez',     'Varadero',        'CU',  0.9, .03, .99, .01, 'sun',    1.0, 4, 8,   'M');
CARIB('PAP', 'Port-au-Prince Toussaint Louverture', 'Port-au-Prince', 'HT', 0.9, .30, .30, .25, 'flat',   1.1, 3, 5,   'M');
CARIB('ANU', 'Antigua V.C. Bird',                 "St. John's",      'AG', 0.45, .50, .95, .10, 'sun',    1.2, 3, 5,   'M');
CARIB('UVF', 'St. Lucia Hewanorra',               'Vieux Fort',      'LC', 0.55, .20, .97, .05, 'sun',    1.2, 3, 5,   'M');
CARIB('CUR', 'Curacao Hato',                      'Willemstad',      'CW',  0.3, .70, .90, .15, 'sun',    1.2, 4, 4,   'M');
// --- Central America
CAM('MGA', 'Managua Augusto C. Sandino',          'Managua',         'NI', 0.55, .20, .45, .35, 'flat',   1.0, 3, 4,   'M');
CAM('TGU', 'Tegucigalpa Toncontin',               'Tegucigalpa',     'HN', 0.45, .25, .35, .40, 'flat',   1.0, 2, 4,   'M');
CAM('RTB', 'Roatan Juan Manuel Galvez',           'Roatan',          'HN',  0.2, .03, .98, .03, 'sun',    1.0, 2, 3,   'M');
// --- South America
SAM('BAQ', 'Barranquilla Ernesto Cortissoz',      'Barranquilla',    'CO',  0.3, .60, .35, .40, 'flat',   1.0, 3, 4,   'M');
SAM('CTG', 'Cartagena Rafael Nunez',              'Cartagena',       'CO',  0.5, .10, .90, .20, 'flat',   1.1, 3, 4,   'M');
SAM('CLO', 'Cali Alfonso Bonilla Aragon',         'Cali',            'CO', 0.45, .30, .40, .40, 'flat',   1.0, 3, 4,   'M');
SAM('GYE', 'Guayaquil Jose Joaquin de Olmedo',    'Guayaquil',       'EC',  0.8, .30, .40, .40, 'flat',   1.1, 3, 5,   'M');
SAM('MVD', 'Montevideo Carrasco',                 'Montevideo',      'UY', 0.15, .30, .50, .50, 'flat',   1.3, 4, 3,   'M');
SAM('GEO', 'Georgetown Cheddi Jagan',             'Georgetown',      'GY', 0.35, .25, .35, .30, 'flat',   1.1, 3, 3,   'M');
SAM('CNF', 'Belo Horizonte Confins',              'Belo Horizonte',  'BR',  0.2, .02, .30, .65, 'flat',   1.3, 3, 3,   'M');

export default rows;
export { rows };
