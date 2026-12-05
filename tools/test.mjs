// Engine test suite:  npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { W, ap, ac, marketDemand, refFare, HIST } from '../server/sim/world.js';
import { newGame, foundAirline, draftNetwork, fleetPresets } from '../server/sim/state.js';
import { runTurn } from '../server/sim/turn.js';
import { applyAction } from '../server/sim/actions.js';
import { buildView, hubView, staticData, cabinInfo } from '../server/sim/view.js';
import { planRoute, suggestions } from '../server/sim/advisor.js';
import { legsOf, chainProblem, hasChain } from '../server/sim/sched.js';
import { routeLegal, aircraftFits } from '../server/sim/rules.js';
import { checkCfg, cabinPresets, cfgArea, floorArea } from '../server/sim/cabins.js';
import { tOf } from '../server/sim/util.js';
import { P } from '../server/sim/params.js';

const host = { id: 'h', name: 'host' };
const mk = (opts = {}) => newGame({ id: 'g' + Math.random(), name: 't', code: 'T', eventMode: 'historical', seed: '7', ...opts }, host);
const user = (i) => ({ id: 'u' + i, name: 'p' + i });
const ok = (r) => { assert.equal(r.ok, true, r.error); return r; };
const finite = (o, path = '') => { for (const [k, v] of Object.entries(o)) { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${path}${k} is ${v}`); else if (v && typeof v === 'object' && !Array.isArray(v)) finite(v, `${path}${k}.`); } };

test('world data is consistent', () => {
  assert.ok(W.airports.length > 300 && W.aircraft.length > 80);
  for (const d of HIST.USED_DUMPS) assert.ok(d.ym);
  for (const m of W.aircraft) { assert.ok(m.seatsMax >= m.seats, m.id); for (const p of cabinPresets(m, 2005)) assert.ok(cfgArea(m, p.cfg) <= floorArea(m) + 0.5, `${m.id} ${p.id}`); }
  const nyc = W.metroById.get('NYC'), lax = W.metroById.get('LAX');
  const [b, l] = marketDemand(nyc.idx, lax.idx, 0);
  assert.ok(b + l > 100e3 && b + l < 400e3, `NYC-LAX 1981 monthly ${b + l}`);
  assert.ok(refFare(1000, 0) > 100 && refFare(1000, 0) < 150);
});

test('rules: cabotage, perimeter, ETOPS, range', () => {
  assert.equal(routeLegal('US', 'YYZ', 'YVR', 0).ok, false);
  assert.equal(routeLegal('US', 'LHR', 'CDG', 0).ok, false);
  assert.equal(routeLegal('US', 'DCA', 'LAX', 0).ok, false);
  assert.equal(routeLegal('US', 'LGA', 'LAX', tOf(1990)).ok, false);
  assert.equal(routeLegal('US', 'LGA', 'LAX', 0).ok, true);
  assert.ok(routeLegal('US', 'JFK', 'LHR', 0).rightsAt === 'LHR');
  assert.equal(aircraftFits('B762', 'JFK', 'LHR', tOf(1983), true).ok, false);   // twin before ETOPS
  assert.equal(aircraftFits('B742', 'JFK', 'LHR', 0, true).ok, true);
  assert.equal(aircraftFits('DC93', 'JFK', 'LAX', 0, true).ok, false);          // range
  assert.equal(aircraftFits('B722', 'ATL', 'ORD', tOf(2001), false).ok, false); // Stage 2 without hush kit
});

test('founding gives aircraft only; every preset founds', () => {
  for (const arch of Object.keys(P.archetypes)) for (const pr of fleetPresets(arch, 1981)) {
    const g = mk(); const a = foundAirline(g, user(1), { name: 'Test Air', code: 'TA', ctry: 'US', home: 'STL', archetype: arch, preset: pr.id });
    assert.equal(a.routes.length, 0); assert.equal(Object.keys(a.stations).length, 0);
    assert.ok(a.fleet.length >= 2 && a.fleet.every((p) => p.reg && !hasChain(p)), `${arch}/${pr.id}`);
    assert.ok(a.stake0 > 0);
  }
  assert.throws(() => foundAirline(mk(), user(1), { name: 'X', code: 'XX', ctry: 'US', home: 'YYZ', archetype: 'trunk' }));
});

test('tail timetables: validation, chains, tools', () => {
  const g = mk(), u = user(1);
  const a = foundAirline(g, u, { name: 'Test Air', code: 'TA', ctry: 'US', home: 'STL', archetype: 'trunk', preset: 'boeing' });
  const p = a.fleet.find((x) => x.model === 'B722');
  ok(applyAction(g, a, u, { type: 'station', ap: 'STL', kind: 'hub' }));
  // an illegal chain creates nothing
  const bad = applyAction(g, a, u, { type: 'tailSet', planeId: p.id, base: 'STL', depLocal: 420, chain: ['ORD', 'HNL', 'STL'] });
  assert.equal(bad.ok, false); assert.equal(a.routes.length, 0); assert.ok(!hasChain(p));
  // does not return to base
  assert.equal(applyAction(g, a, u, { type: 'tailSet', planeId: p.id, base: 'STL', depLocal: 420, chain: ['ORD', 'DEN'] }).ok, false);
  ok(applyAction(g, a, u, { type: 'tailSet', planeId: p.id, base: 'STL', depLocal: 420, chain: ['ORD', 'STL', 'DEN', 'STL'], holds: [0, 0, 30, 0] }));
  assert.equal(chainProblem(a, p), null);
  const legs = legsOf(a, p); assert.equal(legs.length, 4); assert.equal(legs[2].hold, 30);
  assert.ok(legs[1].dep >= legs[0].arr + a.pol.turnNB);
  assert.equal(a.routes.length, 2);
  ok(applyAction(g, a, u, { type: 'rtAdd', a: 'STL', b: 'ORD', n: 2 }));
  ok(applyAction(g, a, u, { type: 'rtRemove', a: 'STL', b: 'ORD', n: 1 }));
  const idle = a.fleet.find((x) => x.model === 'B732' && !hasChain(x));
  ok(applyAction(g, a, u, { type: 'tailMove', from: p.id, to: idle.id }));
  assert.ok(hasChain(idle) && !hasChain(p));
  ok(applyAction(g, a, u, { type: 'banks', ap: 'STL', preset: 5 }));
  ok(applyAction(g, a, u, { type: 'align', ap: 'STL' }));
  ok(applyAction(g, a, u, { type: 'alignUndo' }));
  ok(applyAction(g, a, u, { type: 'draft', hub: 'STL' }));
  assert.ok(a.routes.length > 15);
  for (const q of a.fleet) assert.equal(chainProblem(a, q), null, q.reg);
  const hv = hubView(g, a, 'STL'); assert.ok(hv.flights.length > 50 && hv.peak > 3 && hv.peak < 60 && hv.gatesUse.length === 288);
});

test('inputs are validated: trades, cabins, fares, policies', () => {
  const g = mk(), u1 = user(1), u2 = user(2);
  const a = foundAirline(g, u1, { name: 'Alpha Air', code: 'AA', ctry: 'US', home: 'ORD', archetype: 'trunk', preset: 'douglas' });
  const b = foundAirline(g, u2, { name: 'Beta Air', code: 'BB', ctry: 'US', home: 'DEN', archetype: 'local', preset: 'dc9' });
  ok(applyAction(g, a, u1, { type: 'rtAdd', a: 'ORD', b: 'LGA', n: 3 }));
  assert.ok(a.slots.LGA >= 3, 'founding slots granted');
  const s0 = a.slots.LGA;
  assert.equal(applyAction(g, a, u1, { type: 'tradeOffer', to: b.id, give: { slots: { LGA: 1 } }, get: { cash: 1e6 } }).ok, false); // founding grants cannot be flipped
  g.phase = 'running'; a.founding = null; b.founding = null;
  ok(applyAction(g, a, u1, { type: 'tradeOffer', to: b.id, give: { slots: { LGA: '2', ORD: -10, XXX: 5 } }, get: { cash: 1e6 } }));
  const tr = g.trades.at(-1); assert.deepEqual(tr.give.slots, { LGA: 2 });
  ok(applyAction(g, b, u2, { type: 'tradeAccept', id: tr.id }));
  assert.equal(a.slots.LGA, s0 - 2); assert.equal(b.slots.LGA, 2); assert.equal(typeof b.slots.LGA, 'number');
  assert.equal(applyAction(g, a, u1, { type: 'tradeOffer', to: b.id, give: { cash: 5e6 }, get: {} }).ok, false); // cash gifts are not trades
  const m = ac('DC101');
  assert.equal(applyAction(g, a, u1, { type: 'cfg', model: 'DC101', cfg: { F: 100, J: 100, Y: 300 } }).ok, false);
  ok(applyAction(g, a, u1, { type: 'cfg', model: 'DC101', cfg: { F: 12, J: 30, Y: 150 } }));
  assert.equal(checkCfg(m, { W: 20, Y: 100 }, 1981).ok, false); // no premium economy in 1981
  const r = a.routes[0];
  ok(applyAction(g, a, u1, { type: 'routeSet', routeId: r.id, pL: 9, pB: 'abc' }));
  assert.ok(r.pL <= 1.3 + 1e-9 && Number.isFinite(r.pB)); // 1981 fare band
  assert.equal(applyAction(g, a, u1, { type: 'policy', key: 'turnNB', value: 5 }).ok, true); assert.equal(a.pol.turnNB, 22);
  assert.equal(applyAction(g, a, u1, { type: 'policy', key: 'ffpPct', value: 0.02 }).ok, false); // before May 1981
  assert.equal(applyAction(g, a, u1, { type: 'hedge', pct: 0.5 }).ok, false);                    // before 1989
  assert.equal(applyAction(g, a, { id: 'zz', name: 'x' }, { type: 'nope' }).ok, false);
});

test('a three-airline game runs for three years with sane books', () => {
  const g = mk();
  const defs = [['Trunk Air', 'TR', 'US', 'ATL', 'trunk', 'tristar'], ['Local Jet', 'LJ', 'US', 'DEN', 'local', 'b737'], ['Maple Air', 'MA', 'CA', 'YYZ', 'local', 'dc9']];
  const airs = defs.map(([name, code, ctry, home, archetype, preset], i) => { const a = foundAirline(g, user(i), { name, code, ctry, home, archetype, preset }); draftNetwork(g, a, home); applyAction(g, a, user(i), { type: 'policy', key: 'deputies.growth', value: 0 }); return a; });
  let maxMs = 0;
  for (let i = 0; i < 36; i++) { const r = runTurn(g); assert.ok(r.ok); maxMs = Math.max(maxMs, r.ms); }
  assert.ok(maxMs < 1000, `slow turn: ${maxMs} ms`);
  for (const a of airs) {
    assert.equal(a.fin.m.length, 36);
    for (const row of a.fin.m) finite(row, `${a.code} fin.`);
    for (const r of a.routes) if (r.stat) finite(r.stat, `${a.code} ${r.a}-${r.b} `);
    const y1 = a.fin.m.slice(0, 12), rev = y1.reduce((s, r) => s + r.rev, 0), net = y1.reduce((s, r) => s + r.net, 0);
    assert.ok(rev > 0, `${a.code} has revenue`);
    assert.ok(net / rev > -0.45 && net / rev < 0.3, `${a.code} year-one margin ${(net / rev * 100).toFixed(1)}%`);
    const lf = y1.reduce((s, r) => s + r.rpm, 0) / y1.reduce((s, r) => s + r.asm, 0);
    assert.ok(lf > 0.35 && lf < 0.8, `${a.code} load factor ${lf}`);
    assert.ok(Number.isFinite(a.score.idx));
  }
  const v = buildView(g, user(0)); assert.ok(v.me && v.me.fleet.length && v.airlines.length === 3 && v.docket.lots.length > 0);
  JSON.stringify(v); // serialisable
  const plan = planRoute(g, airs[0], { a: 'ATL', b: 'SEA', lines: [{ model: airs[0].fleet[0].model, freq: 7 }] });
  assert.ok(plan.ok && Number.isFinite(plan.networkDelta));
  for (const s of suggestions(g, airs[0])) if (s.apply) assert.ok(['rtAdd', 'rtRemove', 'routeClose'].includes(s.apply.type));
  assert.ok(staticData().airports.length && cabinInfo(g, airs[0], airs[0].fleet[0].model).presets.length);
});

test('labor: a low offer is rejected, a generous one signs', () => {
  const g = mk(), u = user(1);
  const a = foundAirline(g, u, { name: 'Test Air', code: 'TA', ctry: 'US', home: 'ATL', archetype: 'trunk', preset: 'boeing' });
  draftNetwork(g, a, 'ATL');
  for (let i = 0; i < 20 && !(a.labor.pilots.open > 0); i++) runTurn(g);
  assert.ok(a.labor.pilots.open > 0, 'contract opened');
  const low = ok(applyAction(g, a, u, { type: 'labor', group: 'pilots', raise: -0.1, term: 48 })); assert.equal(low.signed, false); assert.ok(a.labor.pilots.hold);
  const high = ok(applyAction(g, a, u, { type: 'labor', group: 'pilots', raise: 0.2, term: 48 })); assert.equal(high.signed, true); assert.ok(!a.labor.pilots.hold);
});

test('spares are reserved; canadian registrations are unique; offers and bids are bounded', () => {
  const g = mk(), u = user(1), u2 = user(2);
  const a = foundAirline(g, u, { name: 'Maple Air', code: 'MA', ctry: 'CA', home: 'YYZ', archetype: 'trunk', preset: 'douglas' });
  assert.equal(new Set(a.fleet.map((p) => p.reg)).size, a.fleet.length, 'unique tail numbers');
  const model = 'DC93', n = a.fleet.filter((p) => p.model === model).length;
  ok(applyAction(g, a, u, { type: 'station', ap: 'YYZ', kind: 'hub' }));
  ok(applyAction(g, a, u, { type: 'spares', model, keep: 2 }));
  for (let i = 0; i < 40; i++) applyAction(g, a, u, { type: 'rtAdd', a: 'YYZ', b: i % 2 ? 'YUL' : 'YOW', n: 1, model });
  const idle = () => a.fleet.filter((p) => p.model === model && !hasChain(p)).length;
  assert.ok(idle() >= 2, `automatic scheduling kept ${idle()} spares of ${n}`);
  ok(applyAction(g, a, u, { type: 'spares', model, keep: 0 }));
  for (let i = 0; i < 40; i++) applyAction(g, a, u, { type: 'rtAdd', a: 'YYZ', b: 'YUL', n: 1, model });
  const before = idle();
  const r = ok(applyAction(g, a, u, { type: 'spareFree', model }));
  assert.equal(idle(), before + 1, r.message);
  // bulk fleet replacement: preview changes nothing; applying moves timetables to the other type
  ok(applyAction(g, a, u, { type: 'spares', model: 'DC95', keep: 0 }));
  const sched0 = a.fleet.filter((p) => p.model === model && hasChain(p)).length, idle95 = a.fleet.filter((p) => p.model === 'DC95' && !hasChain(p)).length;
  const pv = ok(applyAction(g, a, u, { type: 'fleetSwap', fromModel: model, toModel: 'DC95', preview: true }));
  assert.equal(a.fleet.filter((p) => p.model === model && hasChain(p)).length, sched0, 'preview is a dry run');
  assert.ok(pv.movable > 0 && pv.movable <= idle95);
  const sw = ok(applyAction(g, a, u, { type: 'fleetSwap', fromModel: model, toModel: 'DC95' }));
  assert.equal(a.fleet.filter((p) => p.model === 'DC95' && hasChain(p)).length, sw.moved);
  assert.equal(a.fleet.filter((p) => p.model === model && hasChain(p)).length, sched0 - sw.moved);
  // market: bids far above appraisal are refused; an offer keeps a listing alive
  const L = g.market.used[0];
  assert.equal(applyAction(g, a, u, { type: 'offer', listingId: L.id, mode: 'buy', amount: L.value * 4 }).ok, false);
  ok(applyAction(g, a, u, { type: 'offer', listingId: L.id, mode: 'buy', amount: L.ask }));
  assert.ok(L.expT > L.firmT);
  assert.equal(applyAction(g, a, u, { type: 'order', model: 'DC93', qty: 'x' }).ok, false);
  assert.ok(Number.isFinite(a.cash));
});

test('foreign carriers never vanish: international markets keep a rest-of-industry floor', async () => {
  const { roiFloor } = await import('../server/sim/state.js');
  const g = mk();
  for (let i = 0; i < 10; i++) foundAirline(g, user(i), { name: `Air ${String.fromCharCode(65 + i)}x`, code: `A${i}`, ctry: i % 2 ? 'CA' : 'US', home: i % 2 ? 'YYZ' : 'JFK', archetype: 'startup' });
  g.world.hUS = 1; g.world.hCA = 1; // players have become the whole domestic industry
  const m = (id) => W.metroById.get(ap(id).metro).idx;
  assert.equal(roiFloor(g, m('JFK'), m('ORD')), 0, 'a domestic market can be fully taken over');
  for (const [a, b] of [['JFK', 'LHR'], ['LAX', 'NRT'], ['YYZ', 'LHR'], ['MIA', 'GRU'], ['YVR', 'HKG']]) assert.ok(roiFloor(g, m(a), m(b)) >= P.roiIntlFloor - 1e-9 && P.roiIntlFloor >= 0.4, `${a}-${b} keeps foreign competition`);
});

test('flight search: fare ladders, arithmetic, flight identity, round-trip rules', async () => {
  const { searchFlights, fareCalendar, exploreFares } = await import('../server/sim/booking.js');
  const g = mk({ eventMode: 'calm' });
  const a = foundAirline(g, user(1), { name: 'Gateway', code: 'GW', ctry: 'US', home: 'STL', archetype: 'trunk', preset: fleetPresets('trunk')[0].id }); draftNetwork(g, a, 'STL');
  for (let i = 0; i < 3; i++) runTurn(g);
  const spokes = a.routes.filter((r) => r.a === 'STL' || r.b === 'STL').map((r) => (r.a === 'STL' ? r.b : r.a)).slice(0, 6);
  const y = 1981, m = (g.t % 12) + 1;
  const r0 = a.routes.find((r) => searchFlights(g, { from: r.a, to: r.b, year: y, month: m + 2, day: 8 }).itineraries?.some((i) => !i.other && i.stops === 0)); assert.ok(r0, 'a drafted route is on sale');
  let n = 0;
  for (const from of ['STL', ...spokes]) for (const to of ['STL', ...spokes, 'LHR']) {
    if (from === to) continue;
    for (const [mo, day, pax] of [[0, 2, 1], [0, 5, 1], [0, 9, 4], [0, 20, 1], [2, 14, 2], [6, 10, 1]]) {
      const r = searchFlights(g, { from, to, year: y, month: m + mo, day, pax });
      if (!r.ok) continue;
      const ids = new Set(), nos = new Map();
      for (const it of r.itineraries) {
        n++;
        assert.ok(!ids.has(it.id), `duplicate itinerary id ${it.id}`); ids.add(it.id);
        assert.equal(it.legs[0].depDay, 0);
        for (const l of it.legs) { assert.ok(l.arrDay >= l.depDay - 1 && l.arrDay <= l.depDay + 2, 'arrival day'); if (!it.other) { const k = l.flight, v = `${l.from}${l.dep}`; assert.ok(!nos.has(k) || nos.get(k) === v, `flight number ${k} used twice`); nos.set(k, v); } }
        for (const f of it.fares) { assert.ok(Math.abs(f.base + f.taxes - f.total) < 0.006 && f.base > 0, `fare arithmetic ${it.id} ${f.id}`); assert.equal(f.totalAll, f.total * r.pax); assert.equal(f.short, f.seatsLeft != null && f.seatsLeft < r.pax); }
        for (const cab of ['Y', 'W', 'J', 'F']) {
          const fs = it.fares.filter((f) => f.cabin === cab);
          for (let i = 1; i < fs.length; i++) assert.ok(fs[i].total >= fs[i - 1].total, 'ladder in price order');
          const nr = fs.filter((f) => !f.refundable), rf = fs.filter((f) => f.refundable);
          if (nr.length && rf.length) assert.ok(Math.max(...nr.map((f) => f.total)) < Math.min(...rf.map((f) => f.total)), `restricted fare dearer than a flexible one: ${it.id}`);
        }
      }
    }
  }
  assert.ok(n > 100, 'searched something');
  // a midweek round trip loses the Saturday-night-stay fare; a weekend one keeps it
  const q = { from: r0.a, to: r0.b, year: y, month: m + 2, day: 8 }; // 8 June 1981 is a Monday
  const pad = (x) => String(x).padStart(2, '0');
  const mid = searchFlights(g, { ...q, ret: `${y}-${pad(m + 2)}-11` }), wk = searchFlights(g, { ...q, ret: `${y}-${pad(m + 2)}-15` });
  const mine = (r) => r.itineraries.filter((i) => !i.other && i.stops === 0);
  assert.ok(mine(mid).length && mine(mid).every((i) => !i.fares.some((f) => f.id === 'saver') && i.withheld?.reason === 'saturday'));
  assert.ok(mine(wk).some((i) => i.fares.some((f) => f.id === 'saver')));
  // prices rise close to departure, and the cache follows a schedule change
  const far = Math.min(...mine(searchFlights(g, { ...q })).map((i) => i.best)), near = Math.min(...mine(searchFlights(g, { from: r0.a, to: r0.b, year: y, month: m, day: 2 })).map((i) => i.best));
  assert.ok(near > far * 1.2, `walk-up ${near} vs advance ${far}`);
  const cal = fareCalendar(g, { from: r0.a, to: r0.b, year: y, month: m + 2 }); assert.ok(cal.days.every((d) => d.price > 0));
  const ex = exploreFares(g, { from: 'STL' }); assert.ok(ex.ok && ex.destinations.length >= 5 && ex.destinations.every((d) => d.price > 0));
  const before = mine(searchFlights(g, q)).length;
  for (const p of a.fleet) p.days = 0;
  assert.equal(mine(searchFlights(g, q)).length, 0, 'grounded flights are not sold');
  assert.ok(before > 0);
});

test('network draft: preview changes nothing, undo puts everything back, rights are never overdrawn', () => {
  for (const [home, ctry, arch] of [['YYZ', 'CA', 'trunk'], ['YYC', 'CA', 'local'], ['ATL', 'US', 'trunk']]) {
    const g = mk({ eventMode: 'calm' });
    const a = foundAirline(g, user(1), { name: 'Draft Air', code: 'DA', ctry, home, archetype: arch, preset: fleetPresets(arch)[0].id });
    const shot = () => JSON.stringify({ routes: a.routes, tails: a.fleet.map((p) => [p.id, p.base ?? null, p.dep0 ?? null, p.chain || [], p.holds || []]), stations: a.stations, slots: a.slots, rights: a.rights, founding: a.founding, roi: g.roi, issued: g.rightsIssued });
    const before = shot();
    const pv = ok(applyAction(g, a, user(1), { type: 'draft', hub: home, preview: true }));
    assert.equal(shot(), before, 'a preview must not change the airline');
    assert.ok(pv.preview.routes.length >= 4 && pv.preview.routes.every((r) => r.daily >= 1 && r.types.length >= 1));
    const d = ok(applyAction(g, a, user(1), { type: 'draft', hub: home }));
    assert.equal(a.routes.length, pv.preview.routes.length, 'the draft does what the preview said');
    assert.ok(a.draftUndo && buildView(g, user(1)).me.draftUndo.n === a.routes.length);
    // every drafted foreign flight has the rights to fly, and the hub is not left with grounded routes
    const ops = d.warnings || []; assert.ok(!ops.some((w) => /bilateral rights/.test(w)), `rights overdrawn at ${home}: ${ops.join(' | ')}`);
    assert.ok(a.fleet.filter((p) => !hasChain(p)).length <= Math.ceil(a.fleet.length * 0.4), 'most aircraft are put to work');
    ok(applyAction(g, a, user(1), { type: 'draftUndo' }));
    assert.equal(shot(), before, 'undo restores routes, timetables, stations and the founding allowance');
    assert.equal(applyAction(g, a, user(1), { type: 'draftUndo' }).ok, false);
  }
});

test('spelling follows the flag: American for US airlines, Canadian for Canadian ones, names untouched', async () => {
  const { respell, setProtectedNames } = await import('../client/js/spell.js');
  const s = 'Travellers on cancelled flights: the lounge programme, airline colour, utilisation and the city centre. Tick rows; holiday mode. Licence fee 5 per cent.';
  assert.equal(respell(s, 'us'), 'Travelers on canceled flights: the lounge program, airline color, utilization and the city center. Check rows; vacation mode. License fee 5 percent.');
  assert.equal(respell(s, 'ca'), 'Travellers on cancelled flights: the lounge program, airline colour, utilization and the city centre. Tick rows; holiday mode. Licence fee 5 per cent.');
  for (const same of ['Edmonton City Centre', 'Coral Harbour', 'controlled, installed, called, selling', 'promise to raise the noise otherwise', 'four hours of your tour', 'cancellation fee', 'The tick on each bar is the ceiling', 'organism and emphasis']) assert.equal(respell(same, 'us'), same);
  setProtectedNames(['Harbour Air', 'Gateway Air']);
  assert.equal(respell('Harbour Air and its travellers like the harbour.', 'us'), 'Harbour Air and its travelers like the harbor.');
  assert.equal(respell('Colour Jet raised fares', 'us', ['Colour Jet']), 'Colour Jet raised fares');
  setProtectedNames([]);
  assert.equal(respell('UNIONISED TRAVELLERS', 'us'), 'UNIONIZED TRAVELERS');
});

test('money follows the flag: Canadian airlines read Canadian dollars at the year\'s rate; island markets carry real traffic', async () => {
  const { recurrency, fxFor, cadPerUsd } = await import('../client/js/spell.js');
  assert.equal(fxFor('US', 1985), 1); assert.equal(fxFor('CA', 1985), 1.37); assert.ok(cadPerUsd(2031) > 1.2 && cadPerUsd(2011) < 1);
  const usd = (n) => '$' + n;
  assert.equal(recurrency(`Cash ${usd('19.6M')}, fee ${usd('1,234.50')}, bag ${usd('25')}; C${usd('12')} and US${usd('5')} stay; 2020 dollars; 0.55 dollars a gallon`, 1.37), `Cash C${usd('26.9M')}, fee C${usd('1,691.27')}, bag C${usd('34')}; C${usd('12')} and US${usd('5')} stay; 2020 dollars; 0.75 dollars a gallon`);
  assert.equal(recurrency(`${usd('999K')} raised`, 1.37), `C${usd('1.4M')} raised`);
  assert.equal(recurrency(`${usd('100')}`, 1), usd('100'));
  // nobody drives between islands: Honolulu–Maui is one of the country's busiest markets, not one of its emptiest
  const pax = (a, b) => { const i = Math.min(ap(a).metroIdx, ap(b).metroIdx), j = Math.max(ap(a).metroIdx, ap(b).metroIdx); return W.base[i * W.M + j]; };
  assert.ok(pax('HNL', 'OGG') > 1.2e6 && pax('HNL', 'KOA') > 0.7e6 && pax('HNL', 'LIH') > 0.7e6, 'inter-island Hawaii');
  assert.ok(pax('ANC', 'FAI') > 0.1e6 && pax('SJU', 'STT') > 0.15e6 && pax('BOS', 'ACK') > 0.08e6 && pax('YYC', 'YEG') > 0.5e6, 'Alaska, the Virgin Islands, Nantucket, Calgary–Edmonton');
  assert.ok(pax('LAX', 'SFO') > 5e6 && pax('LAX', 'HNL') > 1e6, 'the big markets are still big');
});

test('round-7 fixes: bounded planner, honest labor, EAS that pays, room checks that change nothing', async () => {
  const { requiredRaise, unionAsk, proposeLabor } = await import('../server/sim/labor.js');
  const { easCeiling } = await import('../server/sim/docket.js');
  const { canAddRoundTrip } = await import('../server/sim/sched.js');
  const g = mk({ eventMode: 'calm' });
  const a = foundAirline(g, user(1), { name: 'Plains Air', code: 'PA', ctry: 'US', home: 'DEN', archetype: 'local', preset: fleetPresets('local')[0].id });
  ok(applyAction(g, a, user(1), { type: 'draft', hub: 'DEN' }));
  for (let i = 0; i < 6; i++) runTurn(g);
  // a planner request for a billion flights is clamped, not simulated
  const t0 = Date.now(), p = planRoute(g, a, { a: 'DEN', b: 'ORD', lines: [{ model: a.fleet[0].model, freq: 1e9 }, { model: 'nope', freq: NaN }] });
  assert.ok(Date.now() - t0 < 4000 && p && typeof p === 'object', 'planner returns promptly');
  // asking "is there room" leaves every timetable as it was
  const shot = () => JSON.stringify(a.fleet.map((x) => [x.base, x.dep0, x.chain, x.holds, x.days]));
  const before = shot(); for (const r of a.routes.slice(0, 4)) canAddRoundTrip(g, a, r); assert.equal(shot(), before);
  // a union never turns down its own opening figure on a plain deal, whatever the committee's mood
  for (const mood of [-0.015, 0, 0.015, 0.03]) { a.labor.pilots.mood = mood; a.labor.pilots.morale = 20; const ask = unionAsk(g, a, 'pilots'); if (ask > 0) assert.ok(requiredRaise(g, a, 'pilots', { term: 48 }).need <= ask + 1e-9, 'need above ask'); }
  // a second offer in the same month must be a real improvement
  const L = a.labor.staff; L.endT = g.t; L.open = 1; L.mood = 0; L.morale = 60; L.hold = false;
  const need = requiredRaise(g, a, 'staff', { term: 48 }).need;
  const r1 = proposeLabor(g, a, 'staff', { raise: need - 0.05, term: 48 }, 'me'); assert.equal(r1.signed, false);
  assert.equal(proposeLabor(g, a, 'staff', { raise: need - 0.049, term: 48 }, 'me').ok, false, 'a probe a tenth of a point higher is refused');
  assert.ok(!/\d\.\d% would settle/.test(r1.message), 'the rejection does not reveal the number');
  // Essential Air Service: the ceiling covers what the service loses
  const eas = W.airports.filter((x) => x.eas && x.ctry === 'US').map((x) => ({ x, d: W.dist[x.idx * W.n + ap('DEN').idx] })).sort((p1, q) => p1.d - q.d).slice(0, 4);
  for (const { x } of eas) { const plan = planRoute(g, a, { a: 'DEN', b: x.id, lines: [{ model: 'R19', freq: 14 }] }); if (plan.ok && plan.stat) assert.ok(easCeiling(g, x, g.t) + plan.stat.profit > -15e3, `EAS ${x.id}: ceiling ${Math.round(easCeiling(g, x, g.t))} vs loss ${Math.round(plan.stat.profit)}`); }
  // looking counts as being there
  a.lastActT = g.t - 40; a.lastSeenT = g.t; g.settings.turnMode = 'clock'; runTurn(g); assert.equal(a.away, false);
  a.lastSeenT = g.t - 40; runTurn(g); assert.equal(a.away, true);
});

test('round-8 fixes: second drafts, hand-built tails, trunk fit, dividends, labor counter, bad cabin input', async () => {
  const { trunkFit } = await import('../server/sim/state.js');
  const { proposeLabor, requiredRaise } = await import('../server/sim/labor.js');
  // the founding note: slot-controlled and holiday cities are never called strong
  assert.equal(trunkFit(ap('ATL')).fit, 'strong'); assert.notEqual(trunkFit(ap('JFK')).fit, 'strong'); assert.equal(trunkFit(ap('MIA')).fit, 'hard'); assert.equal(trunkFit(ap('MCO')).fit, 'hard');
  // a second draft from a focus city never schedules foreign flights without rights, and a hand-built timetable is left alone
  const g = mk({ eventMode: 'calm' });
  const a = foundAirline(g, user(1), { name: 'Pacific Maple', code: 'PM', ctry: 'CA', home: 'YVR', archetype: 'trunk', preset: 'modern' });
  ok(applyAction(g, a, user(1), { type: 'station', ap: 'YVR', kind: 'hub' }));
  const hand = a.fleet.find((p) => ac(p.model).cat === 'NB');
  ok(applyAction(g, a, user(1), { type: 'rtAdd', a: 'YVR', b: 'YYC', n: 1, planeId: hand.id }));
  const handChain = JSON.stringify(hand.chain);
  const d1 = ok(applyAction(g, a, user(1), { type: 'draft', hub: 'YVR' }));
  assert.equal(JSON.stringify(hand.chain), handChain, 'the draft extended a hand-built timetable');
  ok(applyAction(g, a, user(1), { type: 'station', ap: 'YYZ', kind: 'focus' }));
  const d2 = applyAction(g, a, user(1), { type: 'draft', hub: 'YYZ' });
  for (const d of [d1, d2]) assert.ok(!(d.warnings || []).some((w) => /bilateral rights|only \d+ slots/.test(w)), `draft overdrew: ${(d.warnings || []).join(' | ')}`);
  // dividends leave the airline and count in the index
  for (let i = 0; i < 3; i++) runTurn(g);
  a.cash += 500e6; runTurn(g);
  const idx0 = a.score.idx, cash0 = a.cash;
  const dv = ok(applyAction(g, a, user(1), { type: 'dividend', amount: 100e6 }));
  assert.ok(Math.abs(cash0 - a.cash - 100e6) < 1 && a.divReal > 0 && /Dividend/.test(dv.message));
  assert.equal(applyAction(g, a, user(1), { type: 'dividend', amount: 1e12 }).ok, false);
  runTurn(g); assert.ok(a.score.idx > idx0 * 0.9, 'paying out idle cash does not sink the index');
  // the same-month rejection counter starts again in a new month
  const L = a.labor.staff; L.endT = g.t; L.open = 1; L.mood = 0; L.morale = 70; L.hold = false; L.rejects = 0; L.offerT = -1;
  const need = requiredRaise(g, a, 'staff', { term: 48 }).need;
  proposeLabor(g, a, 'staff', { raise: need - 0.06, term: 'abc' }, 'me'); const m1 = L.morale;
  runTurn(g); const before = L.morale; proposeLabor(g, a, 'staff', { raise: need - 0.05, term: 48 }, 'me');
  assert.ok(Math.abs((before - L.morale) - 3) < 1e-6, `first rejection of a new month costs 3 morale, cost ${before - L.morale}`); assert.ok(m1 <= 70);
  assert.ok(Number.isFinite(L.endT));
  // a layout typed as text is refused or cleaned, never stored as NaN
  const c = checkCfg(ac(a.fleet[0].model), { Y: 'abc', F: null }, 1981); if (c.ok) finite(c.cfg, 'cfg.');
});

test('time zones are real, and a saved game keeps its local departure times when they change', async () => {
  const { tzOf, tzLegacy, toLocal } = await import('../server/sim/sched.js');
  const { upgradeGame } = await import('../server/sim/state.js');
  const z = (id) => tzOf(ap(id)) / 60;
  assert.deepEqual(['ATL', 'DTW', 'ORD', 'BNA', 'TYS', 'PNS', 'ELP', 'DEN', 'PHX', 'LAX', 'ANC', 'HNL', 'SJU'].map(z), [-5, -5, -6, -6, -5, -6, -7, -7, -7, -8, -9, -10, -4]);
  assert.deepEqual(['YVR', 'YYC', 'YWG', 'YYZ', 'YHZ', 'YYT', 'LHR', 'MAD', 'DEL', 'PEK', 'NRT'].map(z), [-8, -7, -6, -5, -4, -3.5, 0, 1, 5.5, 8, 9]);
  // a game saved under the old longitude zones: after the upgrade an Atlanta-based aircraft still leaves at the same local time
  const g = mk({ eventMode: 'calm' });
  const a = foundAirline(g, user(1), { name: 'Peach Air', code: 'PE', ctry: 'US', home: 'ATL', archetype: 'local', preset: fleetPresets('local')[0].id });
  ok(applyAction(g, a, user(1), { type: 'draft', hub: 'ATL' }));
  const tails = a.fleet.filter((p) => hasChain(p));
  const wanted = tails.map((p) => toLocal(p.dep0, ap(p.base)));
  for (const p of tails) p.dep0 = (((p.dep0 + (tzOf(ap(p.base)) - tzLegacy(ap(p.base)))) % 1440) + 1440) % 1440; // as the old build stored it
  g.tzVer = 1; upgradeGame(g);
  assert.deepEqual(tails.map((p) => toLocal(p.dep0, ap(p.base))), wanted);
  assert.equal(g.tzVer, 2); const again = tails.map((p) => p.dep0); upgradeGame(g); assert.deepEqual(tails.map((p) => p.dep0), again, 'the upgrade runs once');
});

test('a locked aircraft keeps its times when the hub is aligned to its banks', () => {
  const g = mk({ eventMode: 'calm' });
  const a = foundAirline(g, user(1), { name: 'Lock Air', code: 'LK', ctry: 'US', home: 'DFW', archetype: 'trunk', preset: fleetPresets('trunk')[0].id });
  ok(applyAction(g, a, user(1), { type: 'draft', hub: 'DFW' }));
  ok(applyAction(g, a, user(1), { type: 'banks', ap: 'DFW', preset: 5 }));
  const tails = a.fleet.filter((p) => hasChain(p)), keep = tails.slice(0, 3);
  ok(applyAction(g, a, user(1), { type: 'tailLock', planeIds: keep.map((p) => p.id), on: true }));
  assert.ok(buildView(g, user(1)).me.fleet.filter((p) => p.lock).length === 3);
  const snap = (ps) => JSON.stringify(ps.map((p) => [p.dep0, p.holds, p.chain]));
  const before = snap(keep), others = snap(tails.slice(3));
  const r = ok(applyAction(g, a, user(1), { type: 'align', ap: 'DFW' }));
  assert.equal(snap(keep), before, 'a locked aircraft was retimed'); assert.match(r.message, /3 locked aircraft left as they are/);
  assert.notEqual(snap(tails.slice(3)), others, 'the unlocked aircraft were aligned');
  // the automatic assign tool passes a locked aircraft by, but a named one can still be scheduled
  for (const r0 of a.routes.slice(0, 6)) applyAction(g, a, user(1), { type: 'rtAdd', a: r0.a, b: r0.b, n: 1 }); assert.equal(snap(keep), before, 'the automatic assign tool changed a locked aircraft');
  ok(applyAction(g, a, user(1), { type: 'tailLock', planeIds: keep.map((p) => p.id), on: false })); assert.ok(!a.fleet.some((p) => p.lock));
});

test('style readout, unbundled fees, city fit by type and deputy presets', async () => {
  const { styleOf } = await import('../server/sim/view.js');
  const { feeRevenue, bagBias, serviceScore, onboardTake } = await import('../server/sim/policy.js');
  const { startFit } = await import('../server/sim/state.js');
  const g = mk({ eventMode: 'calm' });
  const mkAir = (i, name, code, home, arch) => { const a = foundAirline(g, user(i), { name, code, ctry: 'US', home, archetype: arch, preset: fleetPresets(arch)[0].id }); ok(applyAction(g, a, user(i), { type: 'draft', hub: home })); return a; };
  const tr = mkAir(1, 'Trunk Line', 'TL', 'ATL', 'trunk'), lo = mkAir(2, 'Local Line', 'LL', 'DEN', 'local'), su = mkAir(3, 'Cheap Jet', 'CJ', 'BWI', 'startup');
  const s = [su, lo, tr].map((a) => styleOf(g, a)); if (process.env.SHOW) console.log(s.map((x) => `${x.score} ${x.label}`), s[0].parts.map((p) => `${p.k} ${p.v}`).join(' '));
  assert.ok(s[0].score < s[1].score && s[1].score < s[2].score, `style order startup < local < trunk: ${s.map((x) => x.score)}`);
  assert.equal(s[0].label, 'Low-cost'); assert.equal(s[2].label, 'Full-service'); assert.equal(s[1].label, 'Hybrid');
  assert.ok(s[0].parts.length === 8 && Math.abs(s[0].parts.reduce((x, p) => x + p.w, 0) - 1) < 1e-9);
  // fees: revenue per passenger, a dearer-looking fare, a lower service score; charging for everything reads as ultra-low-cost
  const rev0 = feeRevenue(su), bias0 = bagBias(su, g.t), svc0 = serviceScore(su);
  for (const [k, v] of [['bagFee', 30], ['seatFee', 15], ['carryOnFee', 35], ['onboard', 8]]) ok(applyAction(g, su, user(3), { type: 'policy', key: k, value: v }));
  assert.ok(feeRevenue(su) > rev0 + 25 && bagBias(su, g.t) > bias0 + 0.3 && serviceScore(su) <= svc0);
  assert.ok(onboardTake(9) * 9 > onboardTake(3) * 3 && onboardTake(9) * 9 > onboardTake(12) * 12 * 0.99, 'on-board takings peak at a middling price');
  assert.equal(styleOf(g, su).label, 'Ultra-low-cost');
  assert.equal(applyAction(g, su, user(3), { type: 'policy', key: 'seatFee', value: 'abc' }).ok, false);
  const view = buildView(g, user(3));
  assert.ok(view.me.style.score === styleOf(g, su).score && view.me.feeInfo.perPax > 25 && view.airlines.every((a) => a.style && a.style.label));
  // every month's books add up with the fees in them
  for (let i = 0; i < 14; i++) runTurn(g);
  const v2 = buildView(g, user(1)); assert.ok(v2.airlines.every((a) => a.unit && a.unit.casm > 0 && a.unit.rasm > 0 && a.unit.fare > 0));
  assert.ok(su.fin.m.at(-1).anc > 0, 'fee revenue reaches the books'); finite(su.fin.m.at(-1), 'fin.');
  // the city note covers all three kinds of airline
  const f = startFit(ap('DEN')); assert.ok(['strong', 'fair', 'hard'].includes(f.trunk) && f.local === 'strong' && f.startup === 'strong');
  assert.notEqual(startFit(ap('LGA')).startup, 'strong'); assert.ok(staticData().airports.find((a) => a.id === 'DEN').fit.local);
  // one choice instead of seven switches
  ok(applyAction(g, lo, user(2), { type: 'deputyPreset', preset: 'handsoff' })); assert.ok(lo.pol.deputies.growth != null && lo.pol.deputies.renew != null && lo.pol.deputies.pricing);
  ok(applyAction(g, lo, user(2), { type: 'deputyPreset', preset: 'handson' })); assert.ok(!lo.pol.deputies.pricing && !lo.pol.deputies.lfRule && lo.pol.deputies.solvency && lo.routes.every((r) => !r.auto));
  ok(applyAction(g, lo, user(2), { type: 'deputyPreset', preset: 'balanced' })); assert.ok(lo.pol.deputies.pricing && lo.pol.deputies.growth == null);
  assert.equal(applyAction(g, lo, user(2), { type: 'deputyPreset', preset: 'x' }).ok, false);
});

test('airports through time: replacement airports, closures, runways and congestion', async () => {
  const { apAt, eraOverrides, eraNews, eraChanges } = await import('../server/sim/eras.js');
  const { delayAt, congestion } = await import('../server/sim/congest.js');
  // Denver is Stapleton until February 1995, then Denver International; the sixth runway follows in 2003
  assert.equal(apAt('DEN', tOf(1985, 0)).name, 'Stapleton Intl');
  assert.equal(apAt('DEN', tOf(1995, 1)).name, 'Denver Intl');
  assert.ok(apAt('DEN', tOf(1999, 0)).cap < apAt('DEN', tOf(2004, 0)).cap);
  assert.equal(apAt('DEN', tOf(2010, 0)), ap('DEN')); // today's record once every change has happened
  // a code change keeps the id: Seoul is Gimpo (GMP) under ICN until Incheon opens
  assert.equal(apAt('ICN', tOf(1990, 0)).code, 'GMP');
  assert.equal(eraOverrides(tOf(1990, 0)).ICN.code, 'GMP');
  assert.equal(routeLegal('US', 'LAX', 'ICN', tOf(1990, 0)).ok, true);
  // Montreal: overseas only from Mirabel before September 1997; Mirabel closed to passengers from November 2004
  assert.equal(routeLegal('CA', 'YUL', 'LHR', tOf(1990, 0)).ok, false);
  assert.equal(routeLegal('CA', 'YMX', 'LHR', tOf(1990, 0)).ok, true);
  assert.equal(routeLegal('CA', 'YUL', 'LHR', tOf(1998, 0)).ok, true);
  assert.equal(routeLegal('CA', 'YMX', 'LHR', tOf(2005, 0)).ok, false);
  // news: announced years ahead, without giving away the real date while it is still to come
  assert.ok(eraNews(tOf(1989, 8)).news.some((n) => n.ap === 'DEN' && n.ahead));
  assert.ok(eraNews(tOf(1995, 1)).moves.some((m) => m.ap === 'DEN' && m.kind === 'move'));
  const ahead = eraChanges('DEN', tOf(1990, 0)).find((c) => !c.done);
  assert.ok(ahead && ahead.t == null && /1993/.test(ahead.text));
  // congestion: none below 80% of runway capacity, growing faster above it, capped
  assert.equal(delayAt(0.7), 0);
  assert.ok(delayAt(1.0) > 0 && delayAt(1.2) > delayAt(1.0) * 2 && delayAt(5) === P.congest.max);
  // a busy hub: two airlines' banks in the same hour at Stapleton cost both of them punctuality
  const g = mk();
  const flights = (n, dep) => Array.from({ length: n }, (_, i) => ({ from: 'DEN', to: i % 2 ? 'ORD' : 'LAX', dep: dep + (i % 4) * 10, arr: dep + 180, w: 1 }));
  g.airlines = [{ id: 'a' }, { id: 'b' }];
  const c = congestion(g, [{ flights: flights(60, 600) }, { flights: flights(60, 610) }], tOf(1985, 0));
  assert.ok(c.at.DEN.u > 1 && c.pen.get('a') > 0 && c.pen.get('b') > 0 && c.worst.get('a') === 'DEN');
  const quiet = congestion(g, [{ flights: flights(4, 600) }, { flights: flights(4, 900) }], tOf(1985, 0));
  assert.equal(quiet.pen.get('a'), 0);
});

test('a spare of a sister type covers a grounded aircraft with its own seats', async () => {
  const { computeOps } = await import('../server/sim/ops.js');
  const { eventsAt } = await import('../server/sim/events.js');
  const g = mk();
  const a = foundAirline(g, user(1), { name: 'Sister Air', code: 'SI', ctry: 'US', home: 'ATL', archetype: 'trunk', preset: 'douglas' }); draftNetwork(g, a, 'ATL');
  const fam = (p) => ac(p.model).family, ev = eventsAt(g, g.t);
  const p = a.fleet.find((x) => x.model === 'DC93' && hasChain(x)); assert.ok(p, 'a scheduled DC-9-30');
  let sis = a.fleet.find((x) => fam(x) === 'DC9' && x.model !== 'DC93');
  if (!sis) { sis = a.fleet.find((x) => x !== p && !hasChain(x)) || a.fleet.find((x) => x !== p); sis.model = 'DC95'; sis.cfg = null; }
  sis.status = 'active'; sis.chain = []; sis.holds = [];
  for (const x of a.fleet) if (x !== sis && !hasChain(x)) x.status = 'check'; // no other idle aircraft
  p.status = 'check';
  let ops = computeOps(g, a, ev);
  const mine = ops.flights.filter((f) => f.planeId === p.id);
  assert.ok(mine.length > 0 && mine.every((f) => f.model === sis.model), 'the sister flies the timetable as its own type');
  assert.equal(ops.cancelledTails, 0);
  sis.status = 'check';
  ops = computeOps(g, a, ev);
  assert.equal(ops.flights.filter((f) => f.planeId === p.id).length, 0, 'with no spare the flights are cancelled');
  assert.ok(ops.cancelledTails >= 1);
});

test('livery: founding and the identity action keep well-formed designs and colours, and publish them', () => {
  const g = mk(), u = user(1);
  const a = foundAirline(g, u, { name: 'Paint Air', code: 'PT', ctry: 'US', home: 'STL', archetype: 'trunk', preset: fleetPresets('trunk')[0].id, color: '#199e70',
    livery: { pat: 'sweep', sym: 'star', body: 'twin', c2: '#FFFFFF', c3: 'red', tag: false, junk: '<svg>', extra: { a: 1 } } });
  assert.deepEqual(a.livery, { pat: 'sweep', sym: 'star', body: 'twin', c2: '#ffffff', tag: false }); // bad colour and unknown fields dropped
  assert.equal(foundAirline(g, user(2), { name: 'Plain Air', code: 'PL', ctry: 'US', home: 'DEN', archetype: 'local', preset: fleetPresets('local')[0].id }).livery, null);
  ok(applyAction(g, a, u, { type: 'identity', livery: { pat: 'chevron', sym: 'leaf', c3: '#d9aa2b' } }));
  assert.deepEqual(a.livery, { pat: 'chevron', sym: 'leaf', c3: '#d9aa2b' }); // sent whole: the old trim and fuselage are gone
  assert.equal(a.icao.length, 3);
  ok(applyAction(g, a, u, { type: 'identity', color: '#2a78d6' })); // a colour-only edit leaves the livery alone
  assert.equal(a.livery.pat, 'chevron'); assert.equal(a.color, '#2a78d6');
  const v = buildView(g, u);
  assert.deepEqual(v.me.livery, a.livery);
  assert.deepEqual(v.airlines.find((x) => x.id === a.id).livery, a.livery);
  ok(applyAction(g, a, u, { type: 'identity', livery: { pat: 'DROP TABLE', sym: 7 } }));
  assert.equal(a.livery, null);
});
