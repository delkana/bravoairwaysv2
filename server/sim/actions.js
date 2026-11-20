// Player actions: validate and apply. Every action returns { ok, error?, message?, warnings? }.
import { W, ap, ac, cpi, baseRate, distance, regionalType, HIST } from './world.js';
import { P } from './params.js';
import { clamp, yearOf, money, fmtT, ymToT } from './util.js';
import { routeLegal, aircraftFits, slotControlled, allianceList } from './rules.js';
import { computeOps, syncRoutes, isConstrained, isRegModel, stationRank, gatePool } from './ops.js';
import { eventsAt } from './events.js';
import { foundAirline, draftNetwork, grantFounding } from './state.js';
import { addRoundTrip, removeRoundTrip, clearPairFromTails, clearTail, hasChain, chainProblem, legsOf, toUtc, defaultBanks, alignToBanks, clearHolds, pairKey, dayCount } from './sched.js';
import { placeOrder, takeLoan, disposePlane, saleLeaseback, hushkit, addListing, nid, lessorCap } from './market.js';
import { aircraftValue, newPrice, totalDebt, creditSpread, loanPayment } from './econ.js';
import { checkCfg, resolveCfg, cabinPresets } from './cabins.js';
import { setPolicyValue, LIMITS, IFE, hasLounge } from './policy.js';
import { proposeLabor, windowOf } from './labor.js';
import { bidError, slotAppraisal, rightAppraisal } from './docket.js';

const fail = (error) => ({ ok: false, error });
const done = (message, extra = {}) => ({ ok: true, message, ...extra });
const inLobby = (game) => game.phase === 'lobby';
const founding = (game, air) => inLobby(game) || (air.founding && game.t <= air.founding.untilT);

/** after any timetable change: create missing routes/stations, hand out founding allowances, report what is short */
export function afterSchedule(game, air) {
  syncRoutes(game, air);
  const ops = computeOps(game, air, eventsAt(game, game.t), game.t, { noLimits: true });
  const got = grantFounding(game, air, ops);
  const warnings = [];
  for (const apId of Object.keys(ops.deps.raw)) {
    const a = ap(apId);
    if ((a.ctry === 'US' || a.ctry === 'CA') && slotControlled(a, game.t) && ops.deps.raw[apId] > (air.slots[apId] || 0) + 0.01) warnings.push(`${apId}: ${ops.deps.raw[apId].toFixed(1)} daily departures but only ${air.slots[apId] || 0} slots — the excess will be cancelled. Slots are sold on the docket or by other airlines.`);
    if (a.ctry !== air.ctry) { const leg = routeLegal(air.ctry, air.home, apId, game.t); if (leg.ok && leg.rightsAt && ops.deps.raw[apId] > (air.rights[apId] || 0) + 0.01) warnings.push(`${apId}: bilateral rights for ${air.rights[apId] || 0} daily flights, ${ops.deps.raw[apId].toFixed(1)} scheduled.`); }
    if (isConstrained(a)) {
      const free = gatePool(game, a) - game.airlines.reduce((s, o) => s + (o.dead ? 0 : o.stations[apId]?.gates || 0), 0);
      const short = (ops.gatesNeed[apId] || 0) - (air.stations[apId]?.gates || 0);
      if (short > free) warnings.push(`${apId}: the timetable peaks at ${ops.gatesNeed[apId]} gates; only ${free} more are free at the airport.`);
    }
  }
  for (const p of air.fleet) { const pr = chainProblem(air, p); if (pr) warnings.push(`${p.reg}: timetable ${pr}.`); }
  if (got.length) warnings.unshift(`Founding allowance granted: ${got.join(', ')}.`);
  return { ops, warnings };
}

function ensureRoute(game, air, a, b) {
  const k = pairKey(a, b);
  let r = air.routes.find((x) => pairKey(x.a, x.b) === k);
  if (r) return { r };
  const legal = routeLegal(air.ctry, a, b, game.t);
  if (!legal.ok) return { error: legal.reason };
  r = { id: nid(game, 'r'), a, b, d: legal.d, reg: [], pL: 1, pB: 1, auto: true, openT: game.t, goodwill: !!(air.founding?.established && founding(game, air)), hist: [], stat: null };
  air.routes.push(r);
  if (ap(a).ctry === 'CA' && ap(b).ctry === 'CA' && game.t < ymToT(HIST.REGULATION.caDeregulation) && !inLobby(game)) { const fee = 250e3 * cpi(game.t); air.cash -= fee; air.fin.oneTime += fee; }
  return { r, isNew: true };
}

function regionalCheck(game, air, r, lines) {
  const t = game.t;
  if (!lines.length) return null;
  if (!(stationRank(air, r.a) > 0 || stationRank(air, r.b) > 0)) return 'Regional flying must touch one of your hubs or focus cities.';
  const minRwy = Math.min(ap(r.a).rwy, ap(r.b).rwy), d = r.d ?? distance(r.a, r.b);
  let add = 0;
  for (const ln of lines) {
    const cls = Number(ln.model.slice(1));
    const type = regionalType(cls, t, minRwy);
    if (!type) return `No ${cls}-seat regional aircraft is available${minRwy < 2 ? ' for that runway' : ' yet'}.`;
    const lim = type.jet ? (cls >= 76 ? P.regionalStage.jet76 : P.regionalStage.jet50) : P.regionalStage[cls];
    if (d > lim) return `${Math.round(d)} miles is beyond the ${lim}-mile stage limit for a ${type.name}.`;
    const g = air.labor.pilots;
    if (g.union && cls > P.scopeLevels[g.scope].maxCls) return `Your pilot scope clause allows regional aircraft up to ${P.scopeLevels[g.scope].maxCls} seats.`;
    const old = (r.reg || []).find((x) => x.model === ln.model)?.freq || 0;
    add += Math.max(0, ln.freq - old) * 2 * (d / type.speed / 0.87 + 0.9) / (7 * 9); // aircraft-equivalents
  }
  if ((air.regionalAdds || 0) + add > 8 && !inLobby(game)) return 'Regional partners can add at most 8 aircraft-worth of flying per quarter.';
  // scope: share of block hours
  const g = air.labor.pilots;
  if (g.union) {
    let regBH = 0, mainBH = 0;
    for (const x of air.routes) { const dd = x.d ?? distance(x.a, x.b); for (const ln of x === r ? lines : x.reg || []) regBH += ln.freq * 2 * (dd / 300 + 0.4); }
    for (const p of air.fleet) if (hasChain(p)) for (const l of legsOf(air, p)) mainBH += (l.block / 60) * dayCount(p.days ?? 127);
    const share = regBH / Math.max(1, regBH + mainBH);
    if (share > P.scopeLevels[g.scope].share + 0.005 && regBH > 0) return `That would put regional flying at ${Math.round(share * 100)}% of block hours; the scope clause allows ${Math.round(P.scopeLevels[g.scope].share * 100)}%.`;
  }
  air.regionalAdds = (air.regionalAdds || 0) + add;
  return null;
}

function appraise(game, air, side) {
  const t = game.t; let v = side.cash || 0;
  for (const [id, n] of Object.entries(side.slots || {})) v += slotAppraisal(ap(id), t) * n;
  for (const [id, n] of Object.entries(side.rights || {})) v += rightAppraisal(ap(id), t) * n;
  for (const [id, n] of Object.entries(side.gates || {})) v += 12 * P.gateRent * ap(id).cost * cpi(t) * n;
  for (const pid of side.planes || []) { const p = air.fleet.find((x) => x.id === pid); if (p) v += aircraftValue(game, p, t); }
  for (const rid of side.routes || []) { const r = air.routes.find((x) => x.id === rid); if (r) v += 12 * Math.max(0, r.stat?.profit || 0); }
  return v;
}
function hasAssets(air, side) {
  if ((side.cash || 0) > air.cash + Math.max(0, air.revolver.limit - air.revolver.drawn)) return 'not enough cash';
  for (const [id, n] of Object.entries(side.slots || {})) if ((air.slots[id] || 0) < n) return `not enough slots at ${id}`;
  for (const [id, n] of Object.entries(side.rights || {})) if ((air.rights[id] || 0) < n) return `not enough rights at ${id}`;
  for (const [id, n] of Object.entries(side.gates || {})) if ((air.stations[id]?.gates || 0) < n) return `not enough gates at ${id}`;
  for (const pid of side.planes || []) { const p = air.fleet.find((x) => x.id === pid); if (!p || p.own !== 'own') return 'an aircraft in the deal is not owned by the seller'; }
  for (const rid of side.routes || []) if (!air.routes.some((x) => x.id === rid)) return 'a route in the deal no longer exists';
  return null;
}
function transfer(game, from, to, side) {
  const t = game.t;
  if (side.cash) { from.cash -= side.cash; to.cash += side.cash; }
  for (const [id, n] of Object.entries(side.slots || {})) { from.slots[id] -= n; to.slots[id] = (to.slots[id] || 0) + n; }
  for (const [id, n] of Object.entries(side.rights || {})) { if (from.ctry !== to.ctry) continue; from.rights[id] -= n; to.rights[id] = (to.rights[id] || 0) + n; }
  for (const [id, n] of Object.entries(side.gates || {})) { from.stations[id].gates -= n; if (!to.stations[id]) to.stations[id] = { type: 'station', gates: 0, since: t }; to.stations[id].gates = (to.stations[id].gates || 0) + n; }
  for (const pid of side.planes || []) { const i = from.fleet.findIndex((x) => x.id === pid); if (i < 0) continue; const p = from.fleet.splice(i, 1)[0]; clearTail(p); p.cfg = p.cfg || resolveCfg(ac(p.model), from.cfg[p.model] || 'std', yearOf(t)); p.acqT = t; to.fleet.push(p); if (!to.cfg[p.model]) to.cfg[p.model] = 'std'; }
  for (const rid of side.routes || []) {
    const i = from.routes.findIndex((x) => x.id === rid); if (i < 0) continue;
    const r = from.routes.splice(i, 1)[0]; clearPairFromTails(from, r.a, r.b);
    if (!to.routes.some((x) => pairKey(x.a, x.b) === pairKey(r.a, r.b))) { to.routes.push({ ...r, id: nid(game, 'r'), reg: [], goodwill: true, hist: [], stat: null, openT: t }); for (const e of [r.a, r.b]) if (!to.stations[e]) to.stations[e] = { type: 'station', gates: 0, since: t }; }
  }
}
const cleanSide = (s = {}) => ({ cash: Math.max(0, Math.round(Number(s.cash) || 0)), slots: s.slots || {}, rights: s.rights || {}, gates: s.gates || {}, planes: s.planes || [], routes: s.routes || [] });
const sideEmpty = (s) => !Object.keys(s.slots).length && !Object.keys(s.rights).length && !Object.keys(s.gates).length && !s.planes.length && !s.routes.length;

export function cardOffers(game, air) {
  const y = yearOf(game.t);
  if (y < HIST.REGULATION.cobrandFrom || air.card || (air.pol.ffpPct || 0) < 0.012) return [];
  const rev = (air.fin.m.at(-1)?.paxRev || 0) * 12, era = clamp(0.012 + (y - 1987) * 0.0018, 0.012, 0.075);
  return [
    { id: 'bonus', label: 'Signing bonus', text: `${money(rev * era * 0.75 * 0.8)} up front, then 75% of the standard rate for 6 years.`, bonus: rev * era * 0.75 * 0.8, rate: 0.75, term: 72 },
    { id: 'rate', label: 'Full rate', text: 'No bonus; the full rate for 5 years.', bonus: 0, rate: 1, term: 60 },
  ];
}

export function applyAction(game, air, user, a) {
  const t = game.t, who = user?.name || 'system';
  const log = (text) => air.log.push({ t, who, text });
  const role = air.members.find((m) => m.user === user?.id)?.role;
  if (role === 'observer') return fail('Observers cannot give orders.');
  air.lastActT = t; air.away = false;
  const planes = (ids) => (ids || []).map((id) => air.fleet.find((p) => p.id === id)).filter(Boolean);
  switch (a.type) {
    // ---------------- timetable ----------------
    case 'tailSet': {
      const p = air.fleet.find((x) => x.id === a.planeId); if (!p) return fail('Unknown aircraft.');
      const base = ap(a.base); if (!base) return fail('Pick a base airport.');
      const chain = (a.chain || []).filter((id) => ap(id));
      if (!chain.length) { clearTail(p); const r0 = afterSchedule(game, air); return done(`${p.reg}: timetable cleared.`, { warnings: r0.warnings }); }
      let from = base.id;
      for (const to of chain) {
        if (to === from) return fail(`Two stops in a row at ${to}.`);
        const fit = aircraftFits(p.model, from, to, t, p.hush, air.ctry); if (!fit.ok) return fail(`${from}–${to}: ${fit.reason}`);
        const er = ensureRoute(game, air, from, to); if (er.error) return fail(`${from}–${to}: ${er.error}`);
        from = to;
      }
      const old = { base: p.base, dep0: p.dep0, days: p.days, chain: p.chain, holds: p.holds };
      p.base = base.id; p.chain = chain; p.days = (Number(a.days) & 127) || 127;
      p.dep0 = toUtc(clamp(Math.round(Number(a.depLocal ?? 420)), 0, 1439), base);
      p.holds = chain.map((_, i) => (i === 0 ? 0 : clamp(Math.round(Number(a.holds?.[i]) || 0), 0, 600)));
      const prob = chainProblem(air, p);
      if (prob && !a.force) { Object.assign(p, old); return fail(`${p.reg}: timetable ${prob}.`); }
      const res = afterSchedule(game, air);
      log(`${p.reg}: ${base.id}–${chain.join('–')}`);
      return done(`${p.reg} scheduled.`, { warnings: res.warnings });
    }
    case 'tailClear': { const ps = planes(a.planeIds); for (const p of ps) clearTail(p); afterSchedule(game, air); log(`Cleared timetables of ${ps.length} aircraft.`); return done(`${ps.length} timetable${ps.length === 1 ? '' : 's'} cleared.`); }
    case 'tailCopy': {
      const src = air.fleet.find((x) => x.id === a.from); if (!src || !hasChain(src)) return fail('Pick a scheduled aircraft to copy from.');
      let n = 0;
      for (const p of planes(a.to)) { if (p.model !== src.model || p === src) continue; p.base = src.base; p.chain = src.chain.slice(); p.holds = (src.holds || []).slice(); p.days = src.days; p.dep0 = (src.dep0 + (Number(a.shift) || 30) * (n + 1)) % 1440; n++; }
      const res = afterSchedule(game, air);
      return done(`Timetable copied to ${n} aircraft.`, { warnings: res.warnings });
    }
    case 'rtAdd': {
      const er = ensureRoute(game, air, a.a, a.b); if (er.error) return fail(er.error);
      const nWant = clamp(Math.round(a.n || 1), 1, 12); let ok = 0, err = null;
      if (a.model && !aircraftFits(a.model, a.a, a.b, t, true, air.ctry).ok) { const f = aircraftFits(a.model, a.a, a.b, t, true, air.ctry); if (er.isNew) air.routes.pop(); return fail(f.reason); }
      for (let i = 0; i < nWant; i++) {
        let res2 = null;
        if (a.model || a.planeId) res2 = addRoundTrip(game, air, er.r, { model: a.model, planeId: a.planeId });
        else for (const m of [...new Set(air.fleet.map((p) => p.model))].map((id) => ac(id)).sort((x, y) => x.seats - y.seats)) { if (!aircraftFits(m.id, a.a, a.b, t, true, air.ctry).ok) continue; res2 = addRoundTrip(game, air, er.r, { model: m.id }); if (res2.ok) break; }
        if (res2?.ok) ok++; else { err = res2?.error || 'No aircraft in your fleet can fly this route.'; break; }
      }
      if (!ok) { if (er.isNew && !(er.r.reg || []).length) air.routes.splice(air.routes.indexOf(er.r), 1); return fail(err); }
      const res = afterSchedule(game, air);
      log(`Added ${ok} daily round trip${ok > 1 ? 's' : ''} ${a.a}–${a.b}.`);
      return done(`Added ${ok} daily round trip${ok > 1 ? 's' : ''} on ${a.a}–${a.b}${ok < nWant ? ` (${err})` : ''}.`, { warnings: res.warnings });
    }
    case 'rtRemove': {
      let n = 0; for (let i = 0; i < clamp(Math.round(a.n || 1), 1, 30); i++) if (removeRoundTrip(air, a.a, a.b, a.model || null)) n++;
      if (!n) return fail('No round trip on that route could be removed (edit the aircraft timetable directly).');
      afterSchedule(game, air); log(`Removed ${n} round trip(s) ${a.a}–${a.b}.`);
      return done(`Removed ${n} daily round trip${n > 1 ? 's' : ''}.`);
    }
    case 'routeSet': {
      const ids = a.ids || [a.routeId]; let n = 0;
      for (const id of ids) {
        const r = air.routes.find((x) => x.id === id); if (!r) continue;
        if (a.pL != null) r.pL = clamp(Number(a.pL), 0.4, 2.5);
        if (a.pB != null) r.pB = clamp(Number(a.pB), 0.4, 2.5);
        if (a.auto != null) r.auto = !!a.auto;
        if (a.lfRule != null) r.lfRule = !!a.lfRule;
        if (a.reg && ids.length === 1) {
          const lines = a.reg.filter((x) => isRegModel(x.model) && x.freq > 0).map((x) => ({ model: x.model, freq: clamp(Math.round(x.freq), 1, 140) }));
          const err = regionalCheck(game, air, r, lines); if (err) return fail(err);
          r.reg = lines;
        }
        n++;
      }
      const res = afterSchedule(game, air);
      return done(n > 1 ? `${n} routes updated.` : 'Route updated.', { warnings: res.warnings });
    }
    case 'routeOpen': { // a route with only regional flying (or to be scheduled later)
      const er = ensureRoute(game, air, a.a, a.b); if (er.error) return fail(er.error);
      if (a.reg) { const lines = a.reg.filter((x) => isRegModel(x.model) && x.freq > 0).map((x) => ({ model: x.model, freq: clamp(Math.round(x.freq), 1, 140) })); const err = regionalCheck(game, air, er.r, lines); if (err) { if (er.isNew) air.routes.pop(); return fail(err); } er.r.reg = lines; }
      const res = afterSchedule(game, air); log(`Opened ${a.a}–${a.b}.`);
      return done(`Route ${a.a}–${a.b} opened.`, { warnings: res.warnings, routeId: er.r.id });
    }
    case 'routeClose': {
      const ids = a.ids || [a.routeId]; let n = 0;
      for (const id of ids) { const i = air.routes.findIndex((x) => x.id === id); if (i < 0) continue; const r = air.routes[i]; clearPairFromTails(air, r.a, r.b); air.routes.splice(i, 1); n++; }
      afterSchedule(game, air); log(`Closed ${n} route(s).`);
      return done(`${n} route${n === 1 ? '' : 's'} closed.`);
    }
    case 'station': {
      const x = ap(a.ap); if (!x) return fail('Unknown airport.');
      if (!['station', 'focus', 'hub', 'close'].includes(a.kind)) return fail('Unknown station type.');
      if (a.kind === 'close') { if (air.routes.some((r) => r.a === x.id || r.b === x.id)) return fail('Close the routes first.'); delete air.stations[x.id]; return done(`${x.id} station closed.`); }
      const st = air.stations[x.id] || (air.stations[x.id] = { type: 'station', gates: 0, since: t });
      if (a.kind !== 'station' && x.ctry !== air.ctry) return fail('Hubs and focus cities must be in your home country.');
      st.type = a.kind; if (a.kind === 'station') { st.bankT = null; }
      log(`${x.id} is now a ${a.kind === 'focus' ? 'focus city' : a.kind}.`);
      return done(`${x.id} is now a ${a.kind === 'focus' ? 'focus city' : a.kind}.`);
    }
    case 'banks': {
      const st = air.stations[a.ap]; if (!st || st.type === 'station') return fail('Bank times can be set at hubs and focus cities.');
      const times = a.preset ? defaultBanks(clamp(Math.round(a.preset), 1, 12)) : (a.times || []).map((x) => clamp(Math.round(Number(x)), 0, 1439)).filter((x, i, arr) => arr.indexOf(x) === i).sort((x, y) => x - y).slice(0, 14);
      st.bankT = times.length ? times : null;
      return done(times.length ? `${a.ap}: ${times.length} banks set.` : `${a.ap}: banks cleared.`);
    }
    case 'align': {
      const st = air.stations[a.ap]; if (!st?.bankT?.length) return fail('Set bank times first.');
      const r = alignToBanks(game, air, a.ap, { perSlot: a.perSlot, window: a.window });
      const res = afterSchedule(game, air); log(`Aligned timetables to banks at ${a.ap}.`);
      return done(`${r.moved} aircraft retimed to the banks at ${a.ap}${r.off ? `; ${r.off} flights could not be fitted into a bank` : ''}.`, { warnings: res.warnings });
    }
    case 'clearHolds': { const n = clearHolds(air, a.ap || null); afterSchedule(game, air); return done(`Holds cleared on ${n} aircraft.`); }
    case 'gates': {
      const x = ap(a.ap); const st = air.stations[a.ap]; if (!x || !st) return fail('No station there.');
      if (!isConstrained(x)) return fail('Gates are leased automatically at this airport.');
      const req = clamp(Math.round(Number(a.req) || 0), 0, 400);
      if (req < (st.gates || 0)) { const n = st.gates - req; st.gates = req; st.req = req; log(`Released ${n} gates at ${a.ap}.`); return done(`Released ${n} gate${n > 1 ? 's' : ''} at ${a.ap}.`); }
      st.req = req; return done(`Gate reservation at ${a.ap} set to ${req}. Extra gates beyond 125% of what your timetable needs (+2) are not granted.`);
    }
    case 'lounge': {
      const x = ap(a.ap), st = air.stations[a.ap]; if (!x || !st) return fail('No station there.');
      const seats = clamp(Math.round(Number(a.seats) || 0), 0, 800);
      const add = Math.max(0, seats - (st.lounge || 0)), cost = add * P.loungeSeat * 9 * x.cost * cpi(t);
      if (cost > air.cash + Math.max(0, air.revolver.limit - air.revolver.drawn)) return fail(`Fitting out ${add} lounge seats costs ${money(cost)}.`);
      air.cash -= cost; air.fin.oneTime += cost; st.lounge = seats;
      log(`${a.ap} lounge set to ${seats} seats.`);
      return done(seats ? `${a.ap} lounge: ${seats} seats${add ? ` (fit-out ${money(cost)})` : ''}.` : `${a.ap} lounge closed.`);
    }
    case 'draft': {
      const x = ap(a.hub); if (!x || x.ctry !== air.ctry) return fail('Pick a hub in your home country.');
      const n = draftNetwork(game, air, x.id, clamp(Math.round(a.max || 99), 1, 99));
      const res = afterSchedule(game, air); log(`Drafted ${n} routes from ${x.id}.`);
      return done(n ? `Drafted ${n} routes from ${x.id} using idle aircraft. Review and adjust them as you like.` : 'No idle aircraft could be put to work from there.', { warnings: res.warnings });
    }
    // ---------------- fleet ----------------
    case 'order': {
      if (a.finance === 'lease') {
        const m = ac(a.model), y = yearOf(t); if (!m || y < m.from || y > m.to) return fail('That type is not in production.');
        if (y < 1988) return fail('Lessors only start ordering new aircraft for airlines in 1988.');
        const qty = clamp(Math.round(a.qty || 1), 1, 20); const cap = Math.max(0, lessorCap(t) - (air.leasedThisYear || 0));
        if (qty > cap) return fail(`Lessors will place ${cap} more aircraft with you this year.`);
        air.leasedThisYear = (air.leasedThisYear || 0) + qty;
        for (let i = 0; i < qty; i++) air.orders.push({ id: nid(game, 'o'), model: a.model, t: t + 7 + (i % 3), price: newPrice(m, t), deposit: 0, finance: 'lease', orderedT: t });
        log(`Lessor order: ${qty} × ${m.name}.`); return done(`${qty} × ${m.name} will arrive on lease in 7–9 months.`);
      }
      const r = placeOrder(game, air, a.model, a.qty, a.finance, t); if (!r.ok) return r;
      log(`Ordered ${a.qty} × ${ac(a.model).name}.`);
      return done(`Ordered ${a.qty} × ${ac(a.model).name} at ${money(r.price)} each; first delivery in ${r.lead} months. Deposit ${money(r.deposit)}.`);
    }
    case 'orderCancel': { const i = air.orders.findIndex((o) => o.id === a.orderId); if (i < 0) return fail('Unknown order.'); const o = air.orders.splice(i, 1)[0]; air.fin.oneTime += o.deposit; log(`Cancelled an order for a ${ac(o.model).name}.`); return done(`Order cancelled; the ${money(o.deposit)} deposit is forfeited.`); }
    case 'offer': {
      const L = game.market.used.find((x) => x.id === a.listingId); if (!L) return fail('That aircraft is no longer listed.');
      if (L.seller === air.id) return fail('That is your own listing.');
      const mode = a.mode === 'lease' ? 'lease' : 'buy';
      if (mode === 'lease' && !L.leasable) return fail('That aircraft is for sale only.');
      const amount = Math.round(Number(a.amount) || L.ask);
      if (mode === 'buy' && amount < L.ask) return fail(`The asking price is ${money(L.ask)}.`);
      const first = !Object.keys(L.offers).length;
      L.offers[air.id] = { mode, amount, finance: a.finance === 'loan' ? 'loan' : 'cash', term: clamp(Math.round(a.term || 60), 36, 120) };
      if (first && t >= L.firmT && !inLobby(game)) L.firmT = t + Math.max(1, Math.floor(windowOf(game) / 4)); // a stale listing gives rivals a short window to respond
      return done(`Offer placed. It will be decided ${t >= L.firmT ? 'at month end' : `in ${fmtT(L.firmT)}`}; the best offer at or above the asking price wins.`);
    }
    case 'offerCancel': { const L = game.market.used.find((x) => x.id === a.listingId); if (L) delete L.offers[air.id]; return done('Offer withdrawn.'); }
    case 'standingAdd': {
      if (!ac(a.model)) return fail('Unknown type.');
      if (air.standing.length >= 8) return fail('At most 8 standing orders.');
      air.standing.push({ id: nid(game, 's'), model: a.model, maxAge: clamp(Number(a.maxAge) || 15, 1, 40), maxPrice: Math.max(0, Number(a.maxPrice) || 0), qty: clamp(Math.round(a.qty || 1), 1, 20), mode: a.mode === 'lease' ? 'lease' : 'buy', finance: a.finance === 'loan' ? 'loan' : 'cash', term: 60 });
      return done('Standing order placed: matching listings will be bid at their asking price.');
    }
    case 'standingDel': { air.standing = air.standing.filter((s) => s.id !== a.id); return done('Standing order removed.'); }
    case 'sell': {
      const ps = planes(a.planeIds); if (!ps.length) return fail('Select aircraft.');
      let total = 0, n = 0;
      for (const p of ps) {
        if (p.own !== 'own') continue;
        if (a.how === 'list') {
          const i = air.fleet.indexOf(p); air.fleet.splice(i, 1); clearTail(p);
          const L = addListing(game, p.model, (t - p.builtT) / 12, t, { seller: air.id }); L.plane = { ...p }; L.book = p.book; L.ask = Math.max(1e4, Math.round(Number(a.ask) || L.value)); L.expT = t + 24; n++;
        } else { clearTail(p); const r = disposePlane(game, air, p, t, 'dealer'); if (r.ok) { total += r.proceeds; n++; } }
      }
      afterSchedule(game, air); log(`${a.how === 'list' ? 'Listed' : 'Sold'} ${n} aircraft.`);
      return done(a.how === 'list' ? `${n} aircraft listed for sale.` : `Sold ${n} aircraft to dealers for ${money(total)}.`);
    }
    case 'unlist': {
      const i = game.market.used.findIndex((x) => x.id === a.listingId && x.seller === air.id); if (i < 0) return fail('Not your listing.');
      const L = game.market.used.splice(i, 1)[0]; air.fleet.push({ ...L.plane, status: 'active' }); return done('Listing withdrawn; the aircraft is back in your fleet.');
    }
    case 'returnLease': {
      let pen = 0, n = 0; for (const p of planes(a.planeIds)) { if (p.own !== 'lease') continue; clearTail(p); const r = disposePlane(game, air, p, t); if (r.ok) { pen += r.penalty || 0; n++; } }
      afterSchedule(game, air); log(`Returned ${n} leased aircraft.`);
      return done(`Returned ${n} leased aircraft${pen ? `; early-return charges ${money(pen)}` : ''}.`);
    }
    case 'slb': { let cash = 0, n = 0, err = null; for (const p of planes(a.planeIds)) { const r = saleLeaseback(game, air, p, t); if (r.ok) { cash += r.cash; n++; } else err = r.error; } if (!n) return fail(err || 'Select owned aircraft.'); log(`Sale-leaseback of ${n} aircraft.`); return done(`Sold and leased back ${n} aircraft for ${money(cash)}.`); }
    case 'flag': { for (const p of planes(a.planeIds)) { if (a.retireAtCheck != null) p.retireAtCheck = !!a.retireAtCheck; if (a.returnAtEnd != null) p.returnAtEnd = !!a.returnAtEnd; } return done('Updated.'); }
    case 'hushkit': { let n = 0, cost = 0, err = null; for (const p of planes(a.planeIds)) { const r = hushkit(game, air, p, t); if (r.ok) { n++; cost += r.cost; } else err = r.error; } return n ? done(`Hush-kitted ${n} aircraft for ${money(cost)}.`) : fail(err || 'Nothing to hush-kit.'); }
    case 'cfg': {
      const y = yearOf(t), gen = air.pol.premiumGen || 1;
      const ps = a.planeIds ? planes(a.planeIds) : air.fleet.filter((p) => p.model === a.model);
      const m = ac(a.model || ps[0]?.model); if (!m) return fail('Pick aircraft.');
      let cfg;
      if (typeof a.cfg === 'string') { const pr = cabinPresets(m, y, gen).find((x) => x.id === a.cfg); if (!pr) return fail('Unknown layout.'); cfg = pr.cfg; }
      else { const c = checkCfg(m, a.cfg || {}, y, gen); if (!c.ok) return c; cfg = c.cfg; }
      const targets = ps.filter((p) => p.model === m.id && JSON.stringify(p.cfg || null) !== JSON.stringify(cfg));
      const cost = founding(game, air) ? 0 : targets.length * newPrice(m, t) * P.reconfigPct;
      if (cost > air.cash + Math.max(0, air.revolver.limit - air.revolver.drawn)) return fail(`Refitting ${targets.length} aircraft costs ${money(cost)}.`);
      air.cash -= cost; air.fin.oneTime += cost;
      for (const p of targets) p.cfg = { ...cfg };
      if (!a.planeIds) air.cfg[m.id] = { ...cfg };
      log(`Refitted ${targets.length} × ${m.name}.`);
      return done(`${targets.length} × ${m.name} refitted${cost ? ` for ${money(cost)}` : ''}.`);
    }
    // ---------------- policies ----------------
    case 'policy': {
      const k = a.key, v = a.value;
      if (k.startsWith('deputies.')) { const d = k.slice(9); if (!(d in air.pol.deputies)) return fail('Unknown deputy.'); air.pol.deputies[d] = d === 'growth' ? (v == null || v === false ? null : Math.max(0, Number(v) || 0)) : !!v; return done('Updated.'); }
      if (k === 'ife') { const lv = clamp(Math.round(Number(v)), 0, 3); if (yearOf(t) < IFE[lv].from) return fail(`${IFE[lv].label} arrives in ${IFE[lv].from}.`); const cost = Math.max(0, lv - (air.pol.product.ife || 0)) * air.fleet.length * 0.35e6 * cpi(t); if (cost > air.cash) return fail(`Fitting the fleet costs ${money(cost)}.`); air.cash -= cost; air.fin.oneTime += cost; air.pol.product.ife = lv; return done(`In-flight entertainment: ${IFE[lv].label}${cost ? ` (${money(cost)})` : ''}.`); }
      if (k === 'premiumGen') { const lv = clamp(Math.round(Number(v)), 1, 4); if (yearOf(t) < P.premiumGens[lv].from) return fail(`${P.premiumGens[lv].label} arrive in ${P.premiumGens[lv].from}.`); if (lv <= (air.pol.premiumGen || 1)) return fail('Already fitted.'); const cost = air.fleet.filter((p) => ac(p.model).cat === 'WB').reduce((s, p) => s + newPrice(ac(p.model), t) * 0.02, 0); if (cost > air.cash) return fail(`Refitting the widebodies costs ${money(cost)}.`); air.cash -= cost; air.fin.oneTime += cost; air.pol.premiumGen = lv; return done(`Premium cabins upgraded to ${P.premiumGens[lv].label}${cost ? ` for ${money(cost)}` : ''}. Flat seats take more floor: check your layouts.`); }
      if (k === 'regionalOwned') { if (v && !air.pol.regionalOwned) { const cost = P.regionalOwnedSetup * cpi(t); if (cost > air.cash) return fail(`Setting up a subsidiary costs ${money(cost)}.`); air.cash -= cost; air.fin.oneTime += cost; } air.pol.regionalOwned = !!v; return done(v ? 'Regional subsidiary established: lower rates, fixed overhead, and it strikes when your pilots do.' : 'Regional flying returned to contract carriers.'); }
      if (k === 'ffpPct' && t < ymToT(HIST.REGULATION.ffpFrom)) return fail('Frequent-flyer programmes arrive in May 1981.');
      try { if (!setPolicyValue(air, k, v)) return fail('Unknown policy.'); } catch (e) { return fail(e.message); }
      if (k === 'turnNB' || k === 'turnWB') { const res = afterSchedule(game, air); return done('Turn times updated; timetables were recalculated.', { warnings: res.warnings }); }
      return done('Updated.');
    }
    case 'hedge': {
      if (yearOf(t) < HIST.REGULATION.hedgingFrom) return fail(`Fuel hedging becomes available in ${HIST.REGULATION.hedgingFrom}.`);
      const pct = clamp(Number(a.pct) || 0, 0, LIMITS.hedgePct[1]), months = clamp(Math.round(a.months || 12), 3, 24);
      if (air.pol.hedge && t < air.pol.hedge.untilT && pct < air.pol.hedge.pct) return fail('Existing hedges run to their end date.');
      if (!pct) return done('No new hedge.');
      const price = game.world.fuel * (1.02 + 0.002 * months);
      air.pol.hedge = { pct, price, untilT: t + months }; log(`Hedged ${Math.round(pct * 100)}% of fuel for ${months} months.`);
      return done(`Hedged ${Math.round(pct * 100)}% of fuel at $${price.toFixed(2)}/gal for ${months} months.`);
    }
    // ---------------- finance ----------------
    case 'borrow': {
      const amount = Math.round(Number(a.amount) || 0); if (amount <= 0) return fail('Enter an amount.');
      let coll = 0; for (const p of air.fleet) if (p.own === 'own') coll += aircraftValue(game, p, t);
      const secured = air.loans.reduce((s, l) => s + l.principal, 0);
      const room = coll * P.refiPct - secured;
      if (amount > room) return fail(`Lenders will advance up to ${money(Math.max(0, room))} against your unencumbered aircraft.`);
      const fee = amount * P.refiFee; takeLoan(game, air, amount, 96, 'secured', t); air.cash -= fee; air.fin.oneTime += fee;
      log(`Borrowed ${money(amount)}.`); return done(`Borrowed ${money(amount)} over 8 years at ${((baseRate(t) + creditSpread(air)) * 100).toFixed(1)}% (fee ${money(fee)}).`);
    }
    case 'repay': {
      const l = air.loans.find((x) => x.id === a.loanId); if (!l) return fail('Unknown loan.');
      const amt = Math.min(l.principal, Math.max(0, Number(a.amount) || l.principal), Math.max(0, air.cash)); if (amt <= 0) return fail('No cash to repay with.');
      l.principal -= amt; air.cash -= amt; if (l.principal > 1) l.pay = loanPayment(l.principal, l.rate, Math.max(1, l.months)); else air.loans = air.loans.filter((x) => x !== l);
      return done(`Repaid ${money(amt)}.`);
    }
    case 'issue': {
      if (role !== 'owner') return fail('Only the owner can issue shares.');
      const pct = clamp(Number(a.pct) || 0, 0.01, P.maxIssuePct);
      if ((air.issuedThisYear || 0) + pct > P.maxIssuePct + 1e-9) return fail(`At most ${Math.round(P.maxIssuePct * 100)}% of the shares can be issued in a year.`);
      const n = air.shares.total * pct, cash = n * (air.price || air.stake0 / air.shares.total) * (1 - P.issueDiscount);
      air.shares.total += n; air.cash += cash; air.issuedThisYear = (air.issuedThisYear || 0) + pct;
      log(`Issued ${Math.round(pct * 100)}% new shares for ${money(cash)}.`);
      return done(`Raised ${money(cash)} by issuing new shares. Founders now hold ${Math.round((air.shares.founders / air.shares.total) * 100)}%.`);
    }
    case 'labor': { const r = proposeLabor(game, air, a.group, a, who); return r.ok ? done(r.message, { signed: r.signed }) : r; }
    case 'card': {
      const o = cardOffers(game, air).find((x) => x.id === a.option); if (!o) return fail('No such offer.');
      air.card = { rate: o.rate, endT: t + o.term }; air.cash += o.bonus; air.fin.gain += 0; if (o.bonus) air.fin.m.length && (air.cardBonus = o.bonus);
      log(`Signed a co-brand card deal (${o.label}).`); return done(`Card deal signed${o.bonus ? `: ${money(o.bonus)} received` : ''}.`);
    }
    // ---------------- docket ----------------
    case 'bid': {
      const lot = game.docket.lots.find((x) => x.id === a.lotId); if (!lot) return fail('That lot has closed.');
      const err = bidError(game, air, lot, a); if (err) return fail(err);
      lot.bids[air.id] = { price: Number(a.price), qty: Math.floor(Number(a.qty || 1)), standing: !!a.standing };
      return done(`Sealed bid recorded for ${lot.title}. It is decided in ${fmtT(lot.closeT)}.`);
    }
    case 'bidCancel': { const lot = game.docket.lots.find((x) => x.id === a.lotId); if (lot) delete lot.bids[air.id]; return done('Bid withdrawn.'); }
    // ---------------- trades and partnerships ----------------
    case 'tradeOffer': {
      const to = game.airlines.find((x) => x.id === a.to && !x.dead && x !== air); if (!to) return fail('Pick another airline.');
      const give = cleanSide(a.give), get = cleanSide(a.get);
      if (sideEmpty(give) && sideEmpty(get)) return fail('Cash can only change hands as part of a deal that includes assets.');
      const e = hasAssets(air, give); if (e) return fail(`You have ${e}.`);
      const vGive = appraise(game, air, give), vGet = appraise(game, to, get);
      game.trades.push({ id: nid(game, 'x'), t, from: air.id, to: to.id, give, get, vGive: Math.round(vGive), vGet: Math.round(vGet), status: 'open', note: String(a.note || '').slice(0, 200) });
      to.inbox.push({ t, kind: 'trade', pri: 2, text: `${air.name} has sent you a trade offer.` });
      return done(`Offer sent to ${to.name}. It expires in ${windowOf(game)} months.`);
    }
    case 'tradeAccept': {
      const tr = game.trades.find((x) => x.id === a.id && x.to === air.id && x.status === 'open'); if (!tr) return fail('That offer is no longer open.');
      const from = game.airlines.find((x) => x.id === tr.from); if (!from || from.dead) return fail('The other airline no longer exists.');
      const e1 = hasAssets(from, tr.give), e2 = hasAssets(air, tr.get);
      if (e1) return fail(`${from.name} has ${e1}.`); if (e2) return fail(`You have ${e2}.`);
      const ratio = tr.vGet > 0 ? tr.vGive / tr.vGet : 9;
      if (game.settings.tradeGuard && (ratio < 0.5 || ratio > 2) && !tr.approved) { tr.status = 'review'; return done('This deal is lopsided against appraised values and now needs the host\'s approval.'); }
      transfer(game, from, air, tr.give); transfer(game, air, from, tr.get); tr.status = 'done';
      afterSchedule(game, from); afterSchedule(game, air);
      from.inbox.push({ t, kind: 'trade', pri: 2, text: `${air.name} accepted your trade offer.` });
      game.news.push({ t, kind: 'airline', title: `${from.name} and ${air.name} strike a deal`, text: `Assets worth about ${money(tr.vGive)} and ${money(tr.vGet)} changed hands.` });
      return done('Deal done.');
    }
    case 'tradeDecline': { const tr = game.trades.find((x) => x.id === a.id && (x.to === air.id || x.from === air.id) && (x.status === 'open' || x.status === 'review')); if (tr) tr.status = tr.from === air.id ? 'cancelled' : 'declined'; return done('Offer closed.'); }
    case 'codeshare': {
      const o = game.airlines.find((x) => x.id === a.with && !x.dead && x !== air); if (!o) return fail('Pick another airline.');
      if (a.end) { air.codeshares = air.codeshares.filter((id) => id !== o.id); o.codeshares = o.codeshares.filter((id) => id !== air.id); o.inbox.push({ t, kind: 'trade', text: `${air.name} ended your codeshare.` }); return done(`Codeshare with ${o.name} ended.`); }
      if (air.codeshares.includes(o.id)) return fail('Already partners.');
      air.csOut = air.csOut || []; o.csOut = o.csOut || [];
      if (o.csOut.includes(air.id)) { air.codeshares.push(o.id); o.codeshares.push(air.id); o.csOut = o.csOut.filter((id) => id !== air.id); game.news.push({ t, kind: 'airline', title: `${air.name} and ${o.name} begin a codeshare`, text: 'Passengers can now connect between the two airlines on one ticket.' }); return done(`Codeshare with ${o.name} is live.`); }
      if (!air.csOut.includes(o.id)) air.csOut.push(o.id);
      o.inbox.push({ t, kind: 'trade', pri: 2, text: `${air.name} proposes a codeshare. Propose one back to accept.` });
      return done(`Codeshare proposed to ${o.name}.`);
    }
    case 'allianceLeave': {
      if (!air.alliance) return fail('Not in an alliance.');
      const fee = P.allianceDues * 12 * cpi(t); air.cash -= fee; air.fin.oneTime += fee; const al = allianceList().find((x) => x.id === air.alliance);
      air.alliance = null; air.allianceLock = t + 12; log(`Left ${al?.name}.`); return done(`Left ${al?.name}; exit fee ${money(fee)}.`);
    }
    // ---------------- housekeeping ----------------
    case 'ready': air.ready = !!a.on; return done(air.ready ? 'Marked ready.' : 'Not ready.');
    case 'holiday': air.holiday = !!a.on; return done(air.holiday ? 'Holiday mode: the chief of staff runs every deputy until you return.' : 'Welcome back.');
    case 'inboxClear': air.inbox = air.inbox.filter((x) => x.t >= t - (a.keep ?? 0)); return done('Inbox cleared.');
    case 'member': {
      if (role !== 'owner') return fail('Only the owner manages members.');
      const m = air.members.find((x) => x.user === a.user); if (!m || m.role === 'owner') return fail('Unknown member.');
      if (a.kick) air.members = air.members.filter((x) => x !== m); else if (['manager', 'observer'].includes(a.role)) m.role = a.role;
      return done('Members updated.');
    }
    default: return fail(`Unknown action "${a.type}".`);
  }
}
export { foundAirline };
