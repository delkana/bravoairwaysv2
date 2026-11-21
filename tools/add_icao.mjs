// Adds the ICAO code to every record in server/data/airports.json (run automatically at the end of build_airports.mjs).
// Sources, in order: OpenFlights airports.dat, OurAirports airports.csv, then the national prefix rule (K + IATA in the
// contiguous US, C + IATA in Canada) for the few fields missing from both.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '../server/data/airports.json');
const parse = (line) => { const out = []; let cur = '', q = false; for (let i = 0; i < line.length; i++) { const c = line[i]; if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; };
const ok = (s) => typeof s === 'string' && /^[A-Z0-9]{4}$/.test(s);
const byIata = new Map();
const of = path.join(here, 'vendor-data/openflights/airports.dat');
if (existsSync(of)) for (const line of readFileSync(of, 'utf8').split(/\r?\n/)) { if (!line) continue; const f = parse(line); if (/^[A-Z0-9]{3}$/.test(f[4]) && ok(f[5]) && !byIata.has(f[4])) byIata.set(f[4], f[5]); }
const oa = path.join(here, 'vendor-data/ourairports/airports.csv');
if (existsSync(oa)) {
  const lines = readFileSync(oa, 'utf8').split(/\r?\n/); const head = parse(lines[0]);
  const cI = head.indexOf('iata_code'), cC = head.indexOf('icao_code'), cG = head.indexOf('gps_code'), cId = head.indexOf('ident');
  for (const line of lines.slice(1)) { if (!line) continue; const f = parse(line); const iata = f[cI]; if (!/^[A-Z0-9]{3}$/.test(iata) || byIata.has(iata)) continue; const code = [f[cC], f[cG], f[cId]].find(ok); if (code) byIata.set(iata, code); }
}
const list = JSON.parse(readFileSync(OUT, 'utf8'));
let found = 0, guessed = 0; const missing = [];
for (const a of list) {
  let c = byIata.get(a.id) || (ok(a.icao) ? a.icao : null);
  if (c) found++;
  else if (a.ctry === 'CA') { c = 'C' + a.id; guessed++; }
  else if (a.ctry === 'US' && !['HI', 'AK', 'PR', 'VI', 'GU'].includes(a.sub)) { c = 'K' + a.id; guessed++; }
  else missing.push(a.id);
  a.icao = c || null;
}
writeFileSync(OUT, '[\n' + list.map((a) => '  ' + JSON.stringify(a)).join(',\n') + '\n]\n');
console.log(`ICAO codes: ${found} from the databases, ${guessed} by national prefix, ${missing.length} missing${missing.length ? ' (' + missing.join(' ') + ')' : ''}`);
