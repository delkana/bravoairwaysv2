// Builds client/data/lakes.json and client/data/ca-provinces.json from Natural Earth GeoJSON (public domain).
//   node build-map-data.mjs <ne_50m_lakes.geojson> <ne_50m_admin_1_states_provinces_lines.geojson> <project root>
// The inputs are treated strictly as data: only numeric coordinates are copied to the output (no names or other strings).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const [lakesFile, linesFile, root] = process.argv.slice(2);
if (!lakesFile || !root) { console.error('usage: build-map-data.mjs lakes.geojson province-lines.geojson projectRoot'); process.exit(1); }
const require = createRequire(path.join(path.resolve(root), 'package.json'));
const d3 = require('d3-geo');
const R_KM = 6371;
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 1000) / 1000 : null);
/** round to 3 decimals and drop repeated points; null if the ring/line degenerates */
function cleanLine(coords, ring) {
  const out = [];
  for (const c of Array.isArray(coords) ? coords : []) {
    const x = num(c?.[0]), y = num(c?.[1]);
    if (x == null || y == null || Math.abs(x) > 180 || Math.abs(y) > 90) continue;
    const last = out[out.length - 1];
    if (!last || last[0] !== x || last[1] !== y) out.push([x, y]);
  }
  if (ring) { if (out.length && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1])) out.push(out[0].slice()); return out.length >= 4 ? out : null; }
  return out.length >= 2 ? out : null;
}
const inNorthAmerica = (c) => c[0] > -170 && c[0] < -50 && c[1] > 7 && c[1] < 75;

// ---- lakes
const lakes = JSON.parse(fs.readFileSync(lakesFile, 'utf8'));
const polys = [];
let kept = 0, seen = 0;
for (const f of lakes.features || []) {
  const g = f?.geometry; if (!g) continue;
  const parts = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  for (const part of parts) {
    seen++;
    let rings = (part || []).map((r) => cleanLine(r, true)).filter(Boolean);
    if (!rings.length) continue;
    // d3-geo wants clockwise exteriors: a ring wound the other way means "everything except the lake"
    if (d3.geoArea({ type: 'Polygon', coordinates: [rings[0]] }) > 2 * Math.PI) rings = rings.map((r) => r.slice().reverse());
    const km2 = d3.geoArea({ type: 'Polygon', coordinates: [rings[0]] }) * R_KM * R_KM;
    const c = d3.geoCentroid({ type: 'Polygon', coordinates: [rings[0]] });
    if (!(km2 >= 1500 || (inNorthAmerica(c) && km2 >= 380))) continue;
    // keep islands only when they are big enough to see
    const holes = rings.slice(1).filter((r) => { const a = d3.geoArea({ type: 'Polygon', coordinates: [r] }); return Math.min(a, 4 * Math.PI - a) * R_KM * R_KM >= 150; });
    polys.push({ km2, rings: [rings[0], ...holes] });
    kept++;
  }
}
polys.sort((a, b) => b.km2 - a.km2);
const outDir = path.join(path.resolve(root), 'client', 'data');
fs.mkdirSync(outDir, { recursive: true });
const lakesOut = { type: 'MultiPolygon', coordinates: polys.map((p) => p.rings) };
fs.writeFileSync(path.join(outDir, 'lakes.json'), JSON.stringify(lakesOut));
console.log(`lakes: kept ${kept} of ${seen} polygons, ${fs.statSync(path.join(outDir, 'lakes.json')).size} bytes; largest ${Math.round(polys[0]?.km2)} km2, smallest ${Math.round(polys[polys.length - 1]?.km2)} km2`);

// ---- Canadian province and territory borders (lines only)
if (linesFile) {
  const lines = JSON.parse(fs.readFileSync(linesFile, 'utf8'));
  const out = [];
  for (const f of lines.features || []) {
    if (f?.properties?.ADM0_A3 !== 'CAN' && f?.properties?.ADM0_NAME !== 'Canada') continue;
    const g = f.geometry; if (!g) continue;
    for (const l of g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []) { const c = cleanLine(l, false); if (c) out.push(c); }
  }
  fs.writeFileSync(path.join(outDir, 'ca-provinces.json'), JSON.stringify({ type: 'MultiLineString', coordinates: out }));
  console.log(`provinces: ${out.length} lines, ${fs.statSync(path.join(outDir, 'ca-provinces.json')).size} bytes`);
}
