// Builds server/data/navaids.json from OurAirports' navaids.csv (public domain): the VOR family of beacons in and near
// North America, which the flight tracker uses as the fixes of a synthetic airway network.
//   download https://davidmegginson.github.io/ourairports-data/navaids.csv into tools/vendor-data/ourairports/, then
//   node tools/build_navaids.mjs
import fs from 'node:fs';

const src = 'tools/vendor-data/ourairports/navaids.csv';
const text = fs.readFileSync(src, 'utf8');
/** a small CSV reader: quoted fields, commas inside quotes */
function rows(s) {
  const out = []; let row = [], cur = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cur); out.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); out.push(row); }
  return out;
}
const all = rows(text), head = all.shift(), col = (n) => head.indexOf(n);
const I = { ident: col('ident'), name: col('name'), type: col('type'), lat: col('latitude_deg'), lon: col('longitude_deg'), ctry: col('iso_country'), use: col('usageType') };
const KEEP_TYPES = new Set(['VOR', 'VOR-DME', 'VORTAC']);
// North America, the Caribbean and the North Atlantic/Pacific coasts the game's routes leave from
const COUNTRIES = new Set(['US', 'CA', 'MX', 'BS', 'CU', 'JM', 'HT', 'DO', 'PR', 'VI', 'TC', 'KY', 'BM', 'GL', 'IS', 'BZ', 'GT', 'SV', 'HN', 'NI', 'CR', 'PA']);
const out = [];
const seen = new Set();
for (const r of all) {
  if (!KEEP_TYPES.has(r[I.type]) || !COUNTRIES.has(r[I.ctry])) continue;
  const lat = Number(r[I.lat]), lon = Number(r[I.lon]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
  const use = (r[I.use] || '').toUpperCase(); // HI (high altitude), LO, BOTH, TERMINAL, RNAV
  if (use === 'TERMINAL') continue; // terminal VORs are for approaches, not airways
  const key = `${r[I.ident]}|${lat.toFixed(2)}|${lon.toFixed(2)}`;
  if (seen.has(key)) continue; seen.add(key);
  // [ident, name, lat, lon, use: 0 = high and low, 1 = high only, 2 = low only]
  out.push([r[I.ident], r[I.name], Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4, use === 'HI' ? 1 : use === 'LO' ? 2 : 0]);
}
out.sort((a, b) => a[0].localeCompare(b[0]));
const meta = { source: 'OurAirports navaids.csv (public domain), https://ourairports.com/data/', built: new Date().toISOString().slice(0, 10), fields: ['ident', 'name', 'lat', 'lon', 'use (0 both, 1 high, 2 low)'] };
fs.writeFileSync('server/data/navaids.json', JSON.stringify({ meta, v: out }));
console.log(`navaids.json: ${out.length} beacons (${(fs.statSync('server/data/navaids.json').size / 1024).toFixed(0)} KB)`);
