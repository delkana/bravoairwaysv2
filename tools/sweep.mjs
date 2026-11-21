// City × airline-type sweep: how each starting package does from several headquarters under auto-play
// (found, draft from the headquarters, default deputies), three years, in an n-airline world.
// Run it before shipping any change to demand, costs or the starting fleets.
//   node tools/sweep.mjs [cities=ATL,ORD,DFW,DEN,MSP,BOS,SEA,SLC,MIA,YYZ,YVR,YUL] [types=trunk,local,startup] [n=4] [--all-presets] [--assert]
import { newGame, foundAirline, draftNetwork, grantFounding, fleetPresets, trunkFit } from '../server/sim/state.js';
import { runTurn } from '../server/sim/turn.js';
import { computeOps, syncRoutes } from '../server/sim/ops.js';
import { eventsAt } from '../server/sim/events.js';
import { ap } from '../server/sim/world.js';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--')), flags = new Set(process.argv.slice(2).filter((a) => a.startsWith('--')));
const cities = (args[0] || 'ATL,ORD,DFW,DEN,MSP,BOS,SEA,SLC,MIA,YYZ,YVR,YUL').split(',');
const types = (args[1] || 'trunk,local,startup').split(','), n = Number(args[2] || 4);
const RIVALS = [['Local Jet', 'LJ', 'US', 'DEN', 'local'], ['Startup Air', 'SU', 'US', 'BWI', 'startup'], ['Seven Three', 'ST', 'US', 'PHX', 'local'], ['Douglas T', 'DT', 'US', 'DFW', 'trunk'], ['Trunk B', 'TB', 'US', 'ORD', 'trunk'], ['Cheap', 'CS', 'US', 'MDW', 'startup'], ['West', 'WC', 'CA', 'YYC', 'local'], ['Sun', 'SS', 'US', 'LAS', 'startup'], ['TriStar', 'TL', 'US', 'ATL', 'trunk']];
const med = (xs) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const summary = {};
for (const arch of types) {
  const all = [];
  for (const home of cities) {
    const ctry = ap(home).ctry, line = [];
    const presets = fleetPresets(arch, 1981).map((p) => p.id);
    for (const preset of flags.has('--all-presets') ? presets : presets.slice(0, 1)) {
      const g = newGame({ id: 's', name: 's', code: 'S', eventMode: 'calm', seed: '3' }, { id: 'h', name: 'h' });
      const defs = [['Test Air', 'TA', ctry, home, arch, preset], ...RIVALS.filter((d) => d[3] !== home).slice(0, n - 1)];
      const airs = defs.map(([name, code, c, h, archetype, pre], i) => { const a = foundAirline(g, { id: 'u' + i, name: 'u' + i }, { name, code, ctry: c, home: h, archetype, preset: pre }); draftNetwork(g, a, h); syncRoutes(g, a); grantFounding(g, a, computeOps(g, a, eventsAt(g, g.t), g.t, { noLimits: true })); return a; });
      const a = airs[0], idle = a.fleet.filter((p) => !(p.chain?.length)).length, size = a.fleet.length;
      for (let i = 0; i < 36; i++) runTurn(g);
      const m = a.fin.m.slice(24, 36), rev = m.reduce((s, r) => s + r.rev, 0), y3 = rev > 0 ? (m.reduce((s, r) => s + r.net, 0) / rev) * 100 : NaN, idx = a.fin.m.at(-1)?.idx || 0;
      all.push({ home, y3, idx, fit: arch === 'trunk' ? trunkFit(ap(home)).fit : null });
      line.push(`${preset} ${size}ac(${idle} idle) ${y3.toFixed(1)}% idx ${Math.round(idx)}`);
    }
    console.log(`${home} ${arch}${arch === 'trunk' ? ` [${trunkFit(ap(home)).fit}]` : ''}: ${line.join(' | ')}`);
  }
  summary[arch] = { margin: med(all.map((r) => r.y3)), index: med(all.map((r) => r.idx)), losing: all.filter((r) => r.y3 < 0).length, of: all.length, rows: all };
  console.log(`${arch} n=${n}: median year-3 margin ${summary[arch].margin.toFixed(1)}%, losing ${summary[arch].losing}/${all.length}, median index ${Math.round(summary[arch].index)}\n`);
}
if (flags.has('--assert')) {
  const bad = [];
  for (const [arch, s] of Object.entries(summary)) { if (!(s.margin > -1)) bad.push(`${arch}: median year-3 margin ${s.margin.toFixed(1)}%`); if (s.losing > s.of * 0.5) bad.push(`${arch}: ${s.losing} of ${s.of} starts losing money in year 3`); }
  const strong = (summary.trunk?.rows || []).filter((r) => r.fit === 'strong');
  if (strong.some((r) => r.idx < 40)) bad.push(`a city marked "strong" for a trunk ended at index ${Math.round(Math.min(...strong.map((r) => r.idx)))}`);
  if (bad.length) { console.log('SWEEP CHECK FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
  console.log('SWEEP CHECK OK');
}
