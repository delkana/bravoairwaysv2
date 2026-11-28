// Calibration probe for runway congestion: runs a bot campaign and prints, every few years, how busy each airline's hub is in
// its busiest hour (use of the players' share of runway capacity) and the punctuality each airline loses to it.
//   node tools/congest_probe.mjs [--years=20] [--n=6] [--seed=1] [--share=1]
import { newGame, foundAirline, draftNetwork, grantFounding } from '../server/sim/state.js';
import { runTurn } from '../server/sim/turn.js';
import { computeOps, syncRoutes } from '../server/sim/ops.js';
import { eventsAt } from '../server/sim/events.js';
import { fmtT } from '../server/sim/util.js';
import { P } from '../server/sim/params.js';

const args = process.argv.slice(2);
const arg = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1] || d;
const years = Number(arg('years', 20)), n = Number(arg('n', 6));
if (arg('share')) P.congest.share = Number(arg('share'));
const all = [
  { name: 'Trunk Air', code: 'TA', ctry: 'US', home: 'ATL', archetype: 'trunk', preset: 'boeing' },
  { name: 'Local Jet', code: 'LJ', ctry: 'US', home: 'DEN', archetype: 'local', preset: 'dc9' },
  { name: 'Startup Air', code: 'SU', ctry: 'US', home: 'MDW', archetype: 'startup', preset: 'b737' },
  { name: 'Maple Air', code: 'MA', ctry: 'CA', home: 'YYZ', archetype: 'trunk', preset: 'douglas' },
  { name: 'Douglas Trunk', code: 'DT', ctry: 'US', home: 'DFW', archetype: 'trunk', preset: 'douglas' },
  { name: 'Seven Three', code: 'ST', ctry: 'US', home: 'PHX', archetype: 'local', preset: 'b737' },
  { name: 'Hub Rival', code: 'HR', ctry: 'US', home: 'ATL', archetype: 'local', preset: 'dc9' },
];
const game = newGame({ id: 'cp', name: 'probe', code: 'CP', eventMode: 'historical', seed: arg('seed', '1'), startYear: 1981, endYear: 1981 + years }, { id: 'u0', name: 'bot' });
for (const [i, s] of all.slice(0, n).entries()) {
  const a = foundAirline(game, { id: 'u' + i, name: 'bot' + i }, s);
  draftNetwork(game, a, s.home); syncRoutes(game, a);
  grantFounding(game, a, computeOps(game, a, eventsAt(game, game.t), game.t, { noLimits: true }));
  a.pol.deputies.growth = 0; a.pol.deputies.renew = 24;
}
for (let m = 0; m < years * 12; m++) {
  runTurn(game);
  if (m % 36 === 35 || m === years * 12 - 1) {
    const c = game.congest?.at || {};
    const busy = Object.entries(c).sort((x, y) => y[1].u - x[1].u).slice(0, 8).map(([id, x]) => `${id} ${x.peak}/${x.cap} u${x.u}${x.delay ? ` −${(x.delay * 100).toFixed(1)}pt` : ''}`);
    console.log(`${fmtT(game.t - 1)}  ${busy.join(' · ')}`);
    console.log('   on time: ' + game.airlines.filter((a) => !a.dead).map((a) => `${a.code} ${(a.ontime * 100).toFixed(1)}%`).join(' · '));
  }
}
