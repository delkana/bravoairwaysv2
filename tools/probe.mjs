// Calibration probe: how tight are seats against demand, and do seasons show?  node tools/probe.mjs [years=4] [n=4]
import { newGame, foundAirline, draftNetwork, grantFounding } from '../server/sim/state.js';
import { runTurn } from '../server/sim/turn.js';
import { computeOps, syncRoutes } from '../server/sim/ops.js';
import { eventsAt } from '../server/sim/events.js';
import { P } from '../server/sim/params.js';
const years = Number(process.argv[2] || 4), n = Number(process.argv[3] || 4);
if (process.env.PSET) { const o = JSON.parse(process.env.PSET); for (const [k, v] of Object.entries(o)) { if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(P[k], v); else P[k] = v; } console.log('overrides', process.env.PSET); }
const defs = [['Trunk Air', 'TA', 'US', 'ATL', 'trunk', 'boeing'], ['Local Jet', 'LJ', 'US', 'DEN', 'local', 'dc9'], ['Startup Air', 'SU', 'US', 'BWI', 'startup', 'b737'], ['Maple Air', 'MA', 'CA', 'YYZ', 'trunk', 'douglas'], ['Douglas Trunk', 'DT', 'US', 'DFW', 'trunk', 'douglas'], ['Western Can', 'WC', 'CA', 'YYC', 'local', 'b737']].slice(0, n);
const g = newGame({ id: 'p', name: 'p', code: 'P', eventMode: 'calm', seed: '3' }, { id: 'h', name: 'h' });
const airs = defs.map(([name, code, ctry, home, archetype, preset], i) => { const a = foundAirline(g, { id: 'u' + i, name: 'u' + i }, { name, code, ctry, home, archetype, preset }); draftNetwork(g, a, home); syncRoutes(g, a); grantFounding(g, a, computeOps(g, a, eventsAt(g, g.t), g.t, { noLimits: true })); a.pol.deputies.growth = 0; return a; });
for (let i = 0; i < years * 12; i++) runTurn(g);
for (const a of airs) {
  const rs = a.routes.filter((r) => r.stat && !r.stat.idle && r.stat.cap > 0);
  const spill = rs.filter((r) => r.stat.dmd > r.stat.cap * 1.03).length / Math.max(1, rs.length);
  const pL = rs.reduce((s, r) => s + r.pL, 0) / Math.max(1, rs.length), pB = rs.reduce((s, r) => s + r.pB, 0) / Math.max(1, rs.length);
  const dc = rs.reduce((s, r) => s + r.stat.dmd, 0) / Math.max(1, rs.reduce((s, r) => s + r.stat.cap, 0));
  const last = a.fin.m.slice(-12), rev = last.reduce((s, r) => s + r.rev, 0), net = last.reduce((s, r) => s + r.net, 0);
  const lfBy = last.map((r) => r.lf), revBy = last.map((r) => r.rev);
  const jan = revBy[0], jul = revBy[6];
  console.log(`${a.code}: margin ${(net / rev * 100).toFixed(1)}% | demand/sellable seats ${dc.toFixed(2)} | routes spilling ${(spill * 100).toFixed(0)}% | fares L ${pL.toFixed(2)} B ${pB.toFixed(2)} | LF min ${(Math.min(...lfBy) * 100).toFixed(0)} max ${(Math.max(...lfBy) * 100).toFixed(0)} | Jul/Jan revenue ${(jul / jan).toFixed(2)} | idx ${a.score.idx.toFixed(0)}`);
}
