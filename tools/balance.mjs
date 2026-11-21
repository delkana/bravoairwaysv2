// Headless balance harness: founds scripted airlines (deputies are the strategy) and runs the engine.
//   node tools/balance.mjs [--years=10] [--mode=historical|echoes|calm] [--passive] [-v] [--n=4]
import { newGame, foundAirline, draftNetwork, grantFounding } from '../server/sim/state.js';
import { runTurn } from '../server/sim/turn.js';
import { computeOps, syncRoutes } from '../server/sim/ops.js';
import { eventsAt } from '../server/sim/events.js';
import { fmtT, money, monthOf } from '../server/sim/util.js';
import { ac } from '../server/sim/world.js';
import { hasChain } from '../server/sim/sched.js';

const args = process.argv.slice(2);
const arg = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1] || d;
const quick = args.includes('--quick');
const years = Number(arg('years', quick ? 2 : 5));
const verbose = args.includes('-v'), passive = args.includes('--passive');
const mode = arg('mode', 'historical');
const all = [
  { name: 'Trunk Air', code: 'TA', ctry: 'US', home: 'ATL', archetype: 'trunk', preset: 'boeing' },
  { name: 'Local Jet', code: 'LJ', ctry: 'US', home: 'DEN', archetype: 'local', preset: 'dc9' },
  { name: 'Startup Air', code: 'SU', ctry: 'US', home: 'MDW', archetype: 'startup', preset: 'b737' },
  { name: 'Maple Air', code: 'MA', ctry: 'CA', home: 'YYZ', archetype: 'trunk', preset: 'douglas' },
  { name: 'Douglas Trunk', code: 'DT', ctry: 'US', home: 'DFW', archetype: 'trunk', preset: 'douglas' },
  { name: 'Seven Three', code: 'ST', ctry: 'US', home: 'PHX', archetype: 'local', preset: 'b737' },
  { name: 'Cheap Seats', code: 'CS', ctry: 'US', home: 'BWI', archetype: 'startup', preset: 'dc9' },
  { name: 'Western Can', code: 'WC', ctry: 'CA', home: 'YYC', archetype: 'local', preset: 'b737' },
  { name: 'TriStar Lines', code: 'TL', ctry: 'US', home: 'ORD', archetype: 'trunk', preset: 'tristar' },
  { name: 'Sun Startup', code: 'SS', ctry: 'US', home: 'LAS', archetype: 'startup', preset: 'b727' },
];
const setup = all.slice(0, Number(arg('n', 4)));
const startYear = Number(arg('start', 1981));
const game = newGame({ id: 'bal', name: 'balance', code: 'BAL', eventMode: mode, seed: arg('seed', '1'), startYear, endYear: Math.min(2031, startYear + years) }, { id: 'u0', name: 'host' });
const t0 = Date.now();
setup.forEach((s, i) => {
  const a = foundAirline(game, { id: 'u' + i, name: 'bot' + i }, startYear > 1983 ? { ...s, preset: 'modern' } : s);
  draftNetwork(game, a, s.home);
  syncRoutes(game, a);
  grantFounding(game, a, computeOps(game, a, eventsAt(game, game.t), game.t, { noLimits: true }));
  if (!passive) { a.pol.deputies.growth = 0; a.pol.deputies.renew = 24; }
});
console.log(`setup ${Date.now() - t0}ms`);
for (const a of game.airlines) {
  const idle = a.fleet.filter((p) => !hasChain(p)).length;
  console.log(`${a.name} @${a.home} ${a.archetype}/${a.preset}: fleet ${a.fleet.length} (${idle} idle), routes ${a.routes.length}, cash ${money(a.cash)}, debt ${money(a.loans.reduce((s, l) => s + l.principal, 0))}, stake0 ${money(a.stake0)}`);
  if (verbose) console.log('  ' + a.fleet.slice(0, 4).map((p) => `${p.reg} ${p.model} ${p.base}>${(p.chain || []).join('>')}`).join(' | '));
}
/** a simple fleet-buying strategy so that scripted airlines grow */
function fleetBot(a) {
  if (passive || a.dead) return;
  const idle = a.fleet.filter((p) => p.status === 'active' && !hasChain(p)).length;
  const rev = a.fin.m.at(-1)?.rev || 0, net3 = a.fin.m.slice(-6).reduce((s, r) => s + r.net, 0);
  if (idle > 1 || net3 <= 0 || a.cash < rev * 1.2) return;
  const fams = new Set(a.fleet.map((p) => ac(p.model).family));
  const picks = game.market.used.filter((L) => !L.seller && (game.t - L.plane.builtT) / 12 < 16 && !L.offers[a.id])
    .map((L) => ({ L, m: ac(L.plane.model) })).filter((x) => x.m.cat === 'NB' || a.archetype === 'trunk')
    .sort((x, y) => (fams.has(y.m.family) ? 1 : 0) - (fams.has(x.m.family) ? 1 : 0) || x.L.ask / x.m.seats - y.L.ask / y.m.seats);
  const n = a.archetype === 'startup' ? 1 : 2;
  for (const { L } of picks.slice(0, n)) L.offers[a.id] = a.cash > L.ask * 2.5 ? { mode: 'buy', amount: L.ask, finance: 'loan' } : { mode: L.leasable ? 'lease' : 'buy', amount: L.ask, finance: 'loan', term: 60 };
}
let maxMs = 0;
const pct = (a, b) => (b ? ((a / b) * 100).toFixed(0) : '0');
for (let i = 0; i < years * 12; i++) {
  if (i % 3 === 0) game.airlines.forEach(fleetBot);
  const r = runTurn(game); maxMs = Math.max(maxMs, r.ms);
  if (monthOf(game.t) === 0 || (verbose && i < 2)) {
    console.log(`\n== ${fmtT(game.t - 1)} == fuel $${game.world.fuel.toFixed(2)} cycle ${game.world.cycle.toFixed(2)} hUS ${game.world.hUS.toFixed(2)} itins ${r.itineraries} mkts ${r.markets} ${r.ms}ms`);
    for (const a of game.airlines) {
      const h = a.fin.m.slice(-12); const s = (k) => h.reduce((x, row) => x + (row[k] || 0), 0);
      const rev = s('rev');
      console.log(`${a.code}${a.dead ? '+' : ' '} rev ${money(rev)} net ${money(s('net'))} (${((s('net') / rev) * 100).toFixed(1)}%) ebitdar ${pct(s('ebitdar'), rev)}% LF ${pct(s('rpm'), s('asm'))}% yld ${((s('paxRev') / s('rpm')) * 100).toFixed(1)}c cash ${money(a.cash)} debt ${money(h.at(-1)?.debt || 0)} fleet ${a.fleet.length} rt ${a.routes.length} util ${(a.util || 0).toFixed(1)}h ot ${(a.ontime * 100).toFixed(0)} rep ${a.rep.toFixed(0)} idx ${a.score.idx.toFixed(0)} ${a.credit.grade} mor ${a.labor.pilots.morale.toFixed(0)}/${a.labor.staff.morale.toFixed(0)}`);
      if (verbose) console.log(`     fuel ${pct(s('fuel'), rev)}% crew ${pct(s('crew'), rev)}% mx ${pct(s('maint'), rev)}% apt ${pct(s('airport'), rev)}% stn ${pct(s('stations'), rev)}% svc ${pct(s('service'), rev)}% dist ${pct(s('dist'), rev)}% oh ${pct(s('overhead'), rev)}% lease ${pct(s('lease'), rev)}% dep ${pct(s('deprec'), rev)}% int ${pct(s('interest'), rev)}% 1x ${pct(s('oneTime'), rev)}%`);
    }
  }
}
console.log('\nmax turn ms', maxMs, 'roi entries', Object.keys(game.roi).length, 'state bytes', JSON.stringify({ ...game, _markets: undefined, _hubMetros: undefined }).length);
// --assert: fail loudly when the campaign misses its targets (used by `npm run campaign`)
if (args.includes('--assert')) {
  const alive = game.airlines.filter((x) => !x.dead).length, need = Math.ceil(game.airlines.length * 0.5);
  const bad = [];
  if (alive < need) bad.push(`only ${alive} of ${game.airlines.length} airlines survived (need ${need})`);
  if (maxMs > 3000) bad.push(`slowest month took ${maxMs} ms (limit 3000)`); // airlines grow to 100+ aircraft since the deputies learned to expand; a month is still seconds, not minutes
  for (const x of game.airlines) for (const r of x.fin.m.slice(-24)) for (const [k, v] of Object.entries(r)) if (typeof v === 'number' && !Number.isFinite(v)) bad.push(`${x.code} has a non-finite ${k}`);
  console.log(bad.length ? 'CAMPAIGN CHECK FAILED: ' + [...new Set(bad)].join('; ') : `CAMPAIGN CHECK OK: ${alive}/${game.airlines.length} airlines alive at the end, slowest month ${maxMs} ms`);
  if (bad.length) process.exitCode = 1;
}
for (const d of game.decades) console.log('DECADE', d.label, d.rows.map((r) => `${r.name} idx ${Math.round(r.end)} ${r.pts}pts`).join(' | '));
if (verbose) {
  for (const a of game.airlines.slice(0, 3)) {
    console.log('\n' + a.name);
    console.log(a.routes.slice(0, 8).map((r) => `${r.a}-${r.b} f${r.stat?.freq?.toFixed(0)} lf ${((r.stat?.lf || 0) * 100) | 0} share ${((r.stat?.share || 0) * 100) | 0} roi ${((r.stat?.roiShare || 0) * 100) | 0} conn ${r.stat?.conn}/${r.stat?.pax} profit ${money(r.stat?.profit || 0)} pL ${r.pL.toFixed(2)} pB ${r.pB.toFixed(2)}`).join('\n'));
    console.log(a.inbox.slice(-6).map((x) => '  * ' + x.text).join('\n'));
  }
}
