#!/usr/bin/env node
// Bravo Airways v2 - airport dataset builder.
//
//   node tools/build_airports.mjs
//
// Joins the hand-authored rows in tools/airports_src.mjs with real coordinates from the OpenFlights
// airport database (ODbL) and writes server/data/airports.json. The JSON is the committed artifact:
// tools/vendor-data/ is git-ignored, so this script is only run by hand when the source table
// changes. Fetch the database first with:
//
//   mkdir -p tools/vendor-data/openflights
//   curl -L -o tools/vendor-data/openflights/airports.dat \
//     https://raw.githubusercontent.com/jpatokal/openflights/master/data/airports.dat
//
// (fallback: https://davidmegginson.github.io/ourairports-data/airports.csv into
//  tools/vendor-data/ourairports/airports.csv)
//
// The vendor file is treated strictly as data: it is parsed as CSV text and nothing else.
// Any validation error aborts the build without writing the output.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import rows from './airports_src.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OPENFLIGHTS = path.join(HERE, 'vendor-data', 'openflights', 'airports.dat');
const OURAIRPORTS = path.join(HERE, 'vendor-data', 'ourairports', 'airports.csv');
const OUT = path.join(HERE, '..', 'server', 'data', 'airports.json');

// ------------------------------------------------------------------------------------
// Reference tables
// ------------------------------------------------------------------------------------
const REGIONS = ['US', 'CA', 'MEX', 'CARIB', 'CAM', 'SAM', 'EUR', 'MEA', 'ASIA', 'OCE'];
const SEASONS = ['flat', 'sun', 'summer', 'ski', 'biz'];
const HUBS = ['L', 'M', 'S', 'N'];

const US_SUBS = new Set(('AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY ' +
  'NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC PR VI GU').split(' '));
const CA_SUBS = new Set('AB BC MB NB NL NS NT NU ON PE QC SK YT'.split(' '));

// ISO country -> [region, ...country names as they appear in OpenFlights]
const COUNTRIES = {
  US: ['US', 'United States', 'Puerto Rico', 'Virgin Islands', 'Guam'],
  CA: ['CA', 'Canada'],
  MX: ['MEX', 'Mexico'],
  BS: ['CARIB', 'Bahamas'], JM: ['CARIB', 'Jamaica'], DO: ['CARIB', 'Dominican Republic'], CU: ['CARIB', 'Cuba'],
  AW: ['CARIB', 'Aruba'], BB: ['CARIB', 'Barbados'], SX: ['CARIB', 'Sint Maarten', 'Netherlands Antilles'],
  KY: ['CARIB', 'Cayman Islands'], BM: ['CARIB', 'Bermuda'], TT: ['CARIB', 'Trinidad and Tobago'],
  TC: ['CARIB', 'Turks and Caicos Islands'],
  HT: ['CARIB', 'Haiti'], AG: ['CARIB', 'Antigua and Barbuda'], LC: ['CARIB', 'Saint Lucia'],
  CW: ['CARIB', 'Curacao', 'Netherlands Antilles'],
  PA: ['CAM', 'Panama'], CR: ['CAM', 'Costa Rica'], GT: ['CAM', 'Guatemala'], SV: ['CAM', 'El Salvador'],
  HN: ['CAM', 'Honduras'], BZ: ['CAM', 'Belize'], NI: ['CAM', 'Nicaragua'],
  CO: ['SAM', 'Colombia'], VE: ['SAM', 'Venezuela'], EC: ['SAM', 'Ecuador'], PE: ['SAM', 'Peru'], CL: ['SAM', 'Chile'],
  AR: ['SAM', 'Argentina'], BR: ['SAM', 'Brazil'], UY: ['SAM', 'Uruguay'], GY: ['SAM', 'Guyana'],
  GB: ['EUR', 'United Kingdom'], IE: ['EUR', 'Ireland'], FR: ['EUR', 'France'], NL: ['EUR', 'Netherlands'],
  BE: ['EUR', 'Belgium'], DE: ['EUR', 'Germany'], CH: ['EUR', 'Switzerland'], AT: ['EUR', 'Austria'],
  ES: ['EUR', 'Spain'], PT: ['EUR', 'Portugal'], IT: ['EUR', 'Italy'], GR: ['EUR', 'Greece'], TR: ['EUR', 'Turkey'],
  DK: ['EUR', 'Denmark'], SE: ['EUR', 'Sweden'], NO: ['EUR', 'Norway'], IS: ['EUR', 'Iceland'], PL: ['EUR', 'Poland'],
  RU: ['EUR', 'Russia'], CZ: ['EUR', 'Czech Republic'], FI: ['EUR', 'Finland'],
  IL: ['MEA', 'Israel'], AE: ['MEA', 'United Arab Emirates'], QA: ['MEA', 'Qatar'], EG: ['MEA', 'Egypt'],
  MA: ['MEA', 'Morocco'], NG: ['MEA', 'Nigeria'], ET: ['MEA', 'Ethiopia'], KE: ['MEA', 'Kenya'],
  ZA: ['MEA', 'South Africa'], SA: ['MEA', 'Saudi Arabia'], JO: ['MEA', 'Jordan'], GH: ['MEA', 'Ghana'],
  JP: ['ASIA', 'Japan'], KR: ['ASIA', 'South Korea'], CN: ['ASIA', 'China'], HK: ['ASIA', 'Hong Kong'],
  TW: ['ASIA', 'Taiwan'], PH: ['ASIA', 'Philippines'], SG: ['ASIA', 'Singapore'], TH: ['ASIA', 'Thailand'],
  IN: ['ASIA', 'India'], VN: ['ASIA', 'Vietnam'],
  AU: ['OCE', 'Australia'], NZ: ['OCE', 'New Zealand'], PF: ['OCE', 'French Polynesia'], FJ: ['OCE', 'Fiji'],
  CK: ['OCE', 'Cook Islands'],
};
// US territories: which OpenFlights country name each `sub` must resolve to.
const US_TERRITORY_COUNTRY = { PR: 'Puerto Rico', VI: 'Virgin Islands', GU: 'Guam' };

const SLOT_AIRPORTS = ['ORD', 'LGA', 'JFK', 'DCA', 'EWR', 'LHR', 'NRT', 'HND'];
const MAX_METRO_SPREAD_KM = 200;

// ------------------------------------------------------------------------------------
// Coordinate database (data only)
// ------------------------------------------------------------------------------------
function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '\\' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

function loadCoordinateDb() {
  const db = new Map();
  const put = (iata, rec) => {
    if (!/^[A-Z0-9]{3}$/.test(iata)) return;
    if (!Number.isFinite(rec.lat) || !Number.isFinite(rec.lon)) return;
    if (!db.has(iata)) db.set(iata, rec);
  };
  if (existsSync(OPENFLIGHTS)) {
    // id, name, city, country, IATA, ICAO, lat, lon, alt, tz, dst, tzname, type, source
    for (const line of readFileSync(OPENFLIGHTS, 'utf8').split(/\r?\n/)) {
      if (!line.trim()) continue;
      const f = parseCsvLine(line);
      if (f.length < 8) continue;
      put(f[4], { name: f[1], city: f[2], country: f[3], iso: null, lat: Number(f[6]), lon: Number(f[7]) });
    }
    return { db, source: 'OpenFlights airports.dat' };
  }
  if (existsSync(OURAIRPORTS)) {
    const lines = readFileSync(OURAIRPORTS, 'utf8').split(/\r?\n/);
    const head = parseCsvLine(lines[0]);
    const col = (n) => head.indexOf(n);
    const [cName, cLat, cLon, cIso, cCity, cIata, cType] =
      ['name', 'latitude_deg', 'longitude_deg', 'iso_country', 'municipality', 'iata_code', 'type'].map(col);
    for (const line of lines.slice(1)) {
      if (!line.trim()) continue;
      const f = parseCsvLine(line);
      if (f[cType] === 'closed' || f[cType] === 'heliport') continue;
      put(f[cIata], { name: f[cName], city: f[cCity], country: null, iso: f[cIso], lat: Number(f[cLat]), lon: Number(f[cLon]) });
    }
    return { db, source: 'OurAirports airports.csv' };
  }
  console.error('No coordinate database found. Expected one of:\n  ' + OPENFLIGHTS + '\n  ' + OURAIRPORTS +
    '\nSee the header of this script for the download commands.');
  process.exit(2);
}

function shortenName(n) {
  return n.replace(/\bInternational\b/g, 'Intl').replace(/\s+Airport\b/g, '').replace(/\s+/g, ' ').trim();
}

function haversineKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// ------------------------------------------------------------------------------------
// Build + validate
// ------------------------------------------------------------------------------------
const errors = [];
const warnings = [];
const err = (id, msg) => errors.push(`[${id}] ${msg}`);
const warn = (msg) => warnings.push(msg);

const { db, source } = loadCoordinateDb();
const manualCoords = [];
const out = [];
const seen = new Set();

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const inRange = (v, lo, hi) => isNum(v) && v >= lo && v <= hi;
const isStr = (v) => typeof v === 'string' && v.trim().length > 0 && v === v.trim();

for (const r of rows) {
  const id = r.id;
  if (typeof id !== 'string' || !/^[A-Z]{3}$/.test(id)) { err(String(id), 'id is not a 3-letter IATA code'); continue; }
  if (seen.has(id)) { err(id, 'duplicate id'); continue; }
  seen.add(id);

  // --- coordinates
  const rec = db.get(id);
  let lat, lon;
  if (r.lat !== undefined || r.lon !== undefined) {
    lat = r.lat; lon = r.lon;
    manualCoords.push(id);
    if (rec) warn(`${id}: manual coordinates used although the database has this code`);
  } else if (rec) {
    lat = rec.lat; lon = rec.lon;
  } else {
    err(id, 'not found in the coordinate database and no manual lat/lon in the source row');
  }
  if (lat !== undefined && (!inRange(lat, -90, 90) || !inRange(lon, -180, 180))) err(id, `bad coordinates ${lat},${lon}`);

  // --- strings
  const name = isStr(r.name) ? r.name : (rec ? shortenName(rec.name) : '');
  if (!isStr(name)) err(id, 'missing name');
  if (!isStr(r.city)) err(id, 'missing city');
  if (!isStr(r.metro) || !/^[A-Z]{3}$/.test(r.metro)) err(id, `bad metro id "${r.metro}"`);

  // --- country / region / sub
  const c = COUNTRIES[r.ctry];
  if (!c) err(id, `unknown country code "${r.ctry}"`);
  if (!REGIONS.includes(r.region)) err(id, `bad region "${r.region}"`);
  if (c && c[0] !== r.region) err(id, `region ${r.region} inconsistent with ctry ${r.ctry} (expected ${c[0]})`);
  if (r.ctry === 'US') { if (!US_SUBS.has(r.sub)) err(id, `bad US state/territory "${r.sub}"`); }
  else if (r.ctry === 'CA') { if (!CA_SUBS.has(r.sub)) err(id, `bad Canadian province "${r.sub}"`); }
  else if (r.sub !== r.ctry) err(id, `foreign airport sub "${r.sub}" must equal ctry "${r.ctry}"`);
  // cross-check the joined record's country so a re-used or mistyped IATA code cannot slip through
  if (c && rec && r.lat === undefined) {
    if (rec.iso) {
      const okIso = rec.iso === r.ctry || (r.ctry === 'US' && rec.iso === r.sub);
      if (!okIso) err(id, `database places this code in ${rec.iso}, source row says ${r.ctry}`);
    } else {
      const want = r.ctry === 'US' && US_TERRITORY_COUNTRY[r.sub] ? [US_TERRITORY_COUNTRY[r.sub]] : c.slice(1);
      const okName = r.ctry === 'US' && !US_TERRITORY_COUNTRY[r.sub] ? rec.country === 'United States' : want.includes(rec.country);
      if (!okName) err(id, `database places this code in "${rec.country}", source row says ${r.ctry}/${r.sub}`);
    }
  }

  // --- numbers
  if (!inRange(r.od, 0.005, 80)) err(id, `od out of range: ${r.od}`);
  if (!inRange(r.g81, 0.005, 3)) err(id, `g81 out of range: ${r.g81}`);
  if (!inRange(r.leis, 0, 1)) err(id, `leis out of range: ${r.leis}`);
  if (!inRange(r.biz, 0, 1)) err(id, `biz out of range: ${r.biz}`);
  if (!SEASONS.includes(r.season)) err(id, `bad season "${r.season}"`);
  if (!inRange(r.bizAcc, 0.5, 1.3)) err(id, `bizAcc out of range: ${r.bizAcc}`);
  if (!inRange(r.cost, 0.5, 2.0)) err(id, `cost out of range: ${r.cost}`);
  if (!Number.isInteger(r.rwy) || r.rwy < 1 || r.rwy > 4) err(id, `rwy must be an integer 1-4: ${r.rwy}`);
  if (!Number.isInteger(r.gates) || r.gates < 1 || r.gates > 250) err(id, `gates must be an integer 1-250: ${r.gates}`);
  if (typeof r.eas !== 'boolean') err(id, 'eas must be boolean');
  if (typeof r.slot !== 'boolean') err(id, 'slot must be boolean');
  if (!HUBS.includes(r.hub)) err(id, `bad hub class "${r.hub}"`);

  // --- cross-field rules
  if (r.eas) {
    if (r.region !== 'US' && r.region !== 'CA') err(id, 'eas airport outside US/Canada');
    if (r.hub !== 'N') err(id, 'eas airport must be hub class N');
    if (r.od > 0.2) err(id, `eas airport with od ${r.od} > 0.2`);
    if (r.slot) err(id, 'eas airport cannot be slot-controlled');
  }
  if (r.region !== 'US' && r.region !== 'CA' && r.hub !== 'L' && r.hub !== 'M') err(id, 'foreign airport hub class must be L or M');
  if (r.slot !== SLOT_AIRPORTS.includes(id)) err(id, `slot flag ${r.slot} disagrees with the slot-controlled list`);

  out.push({
    id, name, city: r.city, sub: r.sub, ctry: r.ctry, region: r.region,
    lat: lat === undefined ? null : Math.round(lat * 1e4) / 1e4,
    lon: lon === undefined ? null : Math.round(lon * 1e4) / 1e4,
    metro: r.metro, od: r.od, g81: r.g81, leis: r.leis, biz: r.biz, season: r.season,
    bizAcc: r.bizAcc, cost: r.cost, rwy: r.rwy, gates: r.gates, eas: r.eas, slot: r.slot, hub: r.hub,
  });
}

for (const s of SLOT_AIRPORTS) if (!seen.has(s)) err(s, 'slot-controlled airport missing from the source table');

// --- metro groups
const metros = new Map();
for (const a of out) {
  if (!metros.has(a.metro)) metros.set(a.metro, []);
  metros.get(a.metro).push(a);
}
const byId = new Map(out.map((a) => [a.id, a]));
for (const [m, list] of metros) {
  const first = list[0];
  for (const a of list) {
    if (a.g81 !== first.g81) err(a.id, `g81 ${a.g81} differs from ${first.id} (${first.g81}) in metro ${m}`);
    if (a.ctry !== first.ctry) err(a.id, `metro ${m} spans countries (${a.ctry} vs ${first.ctry})`);
  }
  if (list.length === 1) {
    if (first.metro !== first.id) err(first.id, `single-airport metro must use its own id, got "${m}"`);
    if (first.bizAcc !== 1) err(first.id, `single-airport metro must have bizAcc 1.0, got ${first.bizAcc}`);
  } else {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (list[i].lat === null || list[j].lat === null) continue;
        const d = haversineKm(list[i], list[j]);
        if (d > MAX_METRO_SPREAD_KM) err(list[i].id, `is ${d.toFixed(0)} km from ${list[j].id} but shares metro ${m}`);
      }
    }
  }
  // a metro id that is also an airport id must contain that airport
  const namesake = byId.get(m);
  if (namesake && namesake.metro !== m) err(namesake.id, `metro id "${m}" collides with this airport, which is in metro ${namesake.metro}`);
}

// --- totals
const sum = (list, f) => list.reduce((t, a) => t + f(a), 0);
const us = out.filter((a) => a.region === 'US');
const usOd = sum(us, (a) => a.od);
const usG81 = sum(us, (a) => a.od * a.g81) / usOd;
if (usOd < 1200 || usOd > 1700) err('US', `US od total ${usOd.toFixed(1)}M is far outside the plausible 1,350-1,600M band`);
else if (usOd < 1350 || usOd > 1600) warn(`US od total ${usOd.toFixed(1)}M is outside the expected 1,350-1,600M band`);
if (usG81 < 0.27 || usG81 > 0.35) warn(`US od-weighted g81 is ${usG81.toFixed(3)} (system average should be about 0.31)`);
if (out.length < 560 || out.length > 640) warn(`airport count ${out.length} is outside the 560-640 target`);

// ------------------------------------------------------------------------------------
// Report
// ------------------------------------------------------------------------------------
const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);

console.log(`Coordinate source: ${source} (${db.size} IATA codes)`);
console.log(`Source rows: ${rows.length}`);

if (errors.length) {
  console.error(`\nBUILD FAILED - ${errors.length} error(s):`);
  for (const e of errors) console.error('  ' + e);
  if (warnings.length) { console.error('\nWarnings:'); for (const w of warnings) console.error('  ' + w); }
  console.error(`\n${OUT} was NOT written.`);
  process.exit(1);
}

console.log('\nCounts by region (airports / od millions):');
for (const reg of REGIONS) {
  const list = out.filter((a) => a.region === reg);
  console.log(`  ${pad(reg, 6)} ${lpad(list.length, 4)}   ${lpad(sum(list, (a) => a.od).toFixed(1), 8)}`);
}
console.log(`  ${pad('TOTAL', 6)} ${lpad(out.length, 4)}   ${lpad(sum(out, (a) => a.od).toFixed(1), 8)}`);

console.log('\nUS airports by hub class: ' + HUBS.map((h) => `${h}=${us.filter((a) => a.hub === h).length}`).join('  '));
console.log(`US od total: ${usOd.toFixed(1)} million  (expected roughly 1,350-1,600)`);
console.log(`US od-weighted g81: ${usG81.toFixed(3)}  (system average should be about 0.31)`);
const ca = out.filter((a) => a.region === 'CA');
console.log(`Canada od total: ${sum(ca, (a) => a.od).toFixed(1)} million`);

console.log('\nMulti-airport metros (od millions, g81):');
for (const [m, list] of [...metros].filter(([, l]) => l.length > 1).sort((a, b) => sum(b[1], (x) => x.od) - sum(a[1], (x) => x.od))) {
  console.log(`  ${pad(m, 4)} ${lpad(sum(list, (a) => a.od).toFixed(1), 6)}  g81 ${list[0].g81}  ${list.map((a) => a.id).join(' ')}`);
}

console.log('\nTop 30 airports by od:');
[...out].sort((a, b) => b.od - a.od).slice(0, 30).forEach((a, i) => {
  console.log(`  ${lpad(i + 1, 2)}. ${a.id}  ${lpad(a.od.toFixed(1), 5)}  ${a.name}`);
});

console.log('\nTop 15 metros by od:');
[...metros].map(([m, l]) => [m, sum(l, (a) => a.od)]).sort((a, b) => b[1] - a[1]).slice(0, 15).forEach(([m, v], i) => {
  console.log(`  ${lpad(i + 1, 2)}. ${pad(m, 4)} ${lpad(v.toFixed(1), 6)}`);
});

const eas = out.filter((a) => a.eas);
console.log(`\nEAS / subsidised airports (${eas.length}: ${eas.filter((a) => a.ctry === 'US').length} US, ${eas.filter((a) => a.ctry === 'CA').length} Canada):`);
for (const a of eas) console.log(`  ${a.id}  ${pad(a.city + ', ' + a.sub, 28)} od ${a.od.toFixed(3)}  g81 ${a.g81}`);

console.log('\nSlot-controlled: ' + out.filter((a) => a.slot).map((a) => a.id).join(' '));
console.log('Runway class 1: ' + out.filter((a) => a.rwy === 1).map((a) => a.id).join(' '));
console.log('Runway class 2: ' + out.filter((a) => a.rwy === 2 && !a.eas).map((a) => a.id).join(' ') + '  (+ most EAS fields)');
console.log('Manual coordinates: ' + (manualCoords.length ? manualCoords.join(' ') : 'none'));

if (warnings.length) { console.log('\nWarnings:'); for (const w of warnings) console.log('  ' + w); }

mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, '[\n' + out.map((a) => '  ' + JSON.stringify(a)).join(',\n') + '\n]\n');
console.log(`\nWrote ${out.length} airports to ${path.relative(path.join(HERE, '..'), OUT)}`);

// ICAO codes are joined in a second pass
await import('./add_icao.mjs');
