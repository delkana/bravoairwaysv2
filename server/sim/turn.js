// The monthly simulation.
import { W, ap, ac, cpi, baseRate, fuelBase, metroGrowth } from './world.js';
import { P } from './params.js';
import { clamp, monthOf, yearOf, fmtT, money, rngNext, tOf } from './util.js';
import { eventsAt, fuelNoiseStep } from './events.js';
import { simulateDemand, WEEKS } from './demand.js';
import { computeOps, buildDemandInputs, isConstrained, gatePool, syncRoutes } from './ops.js';
import { aircraftValue, equityValue, updateCredit, totalDebt, loanPayment } from './econ.js';
import { processDeliveries, processLeases, processChecks, resolveOffers, refreshMarket, runStandingOrders } from './market.js';
import { lfRuleDeputy, growthDeputy, fleetDeputy, solvencyDeputy, pricingDeputy, renewalDeputy } from './deputies.js';
import { hasChain, legsOf, dayCount } from './sched.js';
import { laborTick, windowOf } from './labor.js';
import { docketDue, resolveDocket, generateLots, easMonthly, nextDocketT } from './docket.js';
import { slotControlled, REG_T } from './rules.js';
import { recalcWorldSize, roiFloor, hubMetros, seedRoi } from './state.js';
import { turnOntime, maintReliab, maintIncident, maintCompletion, serviceScore, hasLounge } from './policy.js';
import { makeCtx, rowEconomics, fuelAdjOf } from './routecalc.js';
import { apAt, eraNews, eraAhead } from './eras.js';
import { congestion } from './congest.js';

const DECADE_ENDS = [1990, 2000, 2010, 2020, 2031];

export function runTurn(game) {
  if (game.over) return { ok: false };
  const firstTurn = game.phase === 'lobby';
  if (firstTurn) game.phase = 'running';
  const t = game.t, started = Date.now();
  const live = game.airlines.filter((a) => !a.dead);
  const Wn = windowOf(game);
  // ---------- world ----------
  fuelNoiseStep(game);
  const ev = eventsAt(game, t);
  game.world.fuel = fuelBase(t) * game.world.fuelNoise * ev.fuel;
  const cycT = clamp(1 + 1.3 * ((ev.globalB + ev.globalL) / 2 - 1) + (yearOf(t) % 9 < 4 ? 0.06 : -0.05), 0.6, 1.3);
  game.world.cycle = clamp(game.world.cycle + (cycT - game.world.cycle) * 0.12 + (rngNext(game) - 0.5) * 0.02, 0.6, 1.3);
  if (monthOf(t) === 0 && t > game.t0) { recalcWorldSize(game, true); for (const a of live) a.issuedThisYear = 0; }
  for (const e of ev.started) game.news.push({ t, kind: e.kind, title: e.title, text: e.text });
  if (!game.docket.nextT) { game.docket.nextT = nextDocketT(game, t); generateLots(game, t, game.docket.nextT); }
  game._hubMetros = hubMetros(game);

  // ---------- pre-ops ----------
  const alerts = new Map(live.map((a) => [a.id, []]));
  const checkCost = new Map();
  for (const air of live) {
    const al = alerts.get(air.id);
    air.alignUndo = null; air.draftUndo = null;
    air.away = !!air.holiday || (game.settings.turnMode === 'clock' && t - Math.max(air.lastActT ?? t, air.lastSeenT ?? -1e9) >= 24);
    processDeliveries(game, air, t, al);
    processLeases(game, air, t, al);
    fleetDeputy(game, air, t, al);
    renewalDeputy(game, air, t, al);
    checkCost.set(air.id, processChecks(game, air, t, al));
    stage3Warnings(game, air, t, al);
    runStandingOrders(game, air, t);
  }
  resolveOffers(game, t);
  if (docketDue(game, t)) resolveDocket(game, t);
  const pre = new Map();
  for (const air of live) { syncRoutes(game, air, t); pre.set(air.id, computeOps(game, air, ev, t, { noLimits: true })); }
  autoGates(game, pre, alerts);
  for (const air of live) {
    const al = alerts.get(air.id);
    const o = computeOps(game, air, ev, t);
    lfRuleDeputy(game, air, o, t, al); growthDeputy(game, air, o, t, al);
    syncRoutes(game, air, t);
  }
  for (const air of live) pre.set(air.id, computeOps(game, air, ev, t, { noLimits: true }));
  autoGates(game, pre, alerts);
  if (firstTurn) seedRoi(game);

  // ---------- operations and demand ----------
  const opsByAir = game.airlines.map((a) => (a.dead ? null : computeOps(game, a, ev, t)));
  airportChanges(game, opsByAir, live, alerts, t);
  const { legs, alInfo, legRef } = buildDemandInputs(game, opsByAir, t);
  const roi = new Map(Object.entries(game.roi).map(([k, v]) => [Number(k), v]));
  const res = simulateDemand(legs, alInfo, { t, evMult: ev.evMult, roi, fuelAdj: fuelAdjOf(game, t) });
  legRef.forEach((ref, i) => { ref.row.out = res.legs[i]; ref.row.leg = legs[i]; });
  game._markets = res.markets; game._marketsT = t;

  // ---------- money ----------
  game.airlines.forEach((air, ai) => {
    if (air.dead) return;
    settleAirline(game, air, opsByAir[ai], ev, t, alerts.get(air.id), checkCost.get(air.id) || 0, Wn);
  });

  // ---------- Rest of Industry: shrinks where players carry the traffic, returns where they leave or gouge ----------
  updateIndustryCap(game, t);
  const seen = new Set();
  for (const [key, mk] of res.markets) {
    seen.add(key);
    const mi = Math.floor(key / W.M), mj = key % W.M;
    if (W.metros[mi].eas || W.metros[mj].eas) continue;
    const real = mk.realB + mk.realL;
    const reentry = clamp((mk.avgFare - P.roiReentryFrom) / P.roiReentrySpan, 0, 1) * P.roiReentryMax;
    const target = Math.max(roiFloor(game, mi, mj), 1 - mk.pax / Math.max(1, P.roiPaxShareFull * real), reentry);
    const cur = roi.get(key) ?? 1;
    // the industry leaves a market over a couple of years and returns as quickly when invited back, but it does not chase the seasons:
    // close to its level it only drifts, so a summer peak lands on the airlines that are there to carry it
    const diff = target - cur, far = Math.max(0, Math.abs(diff) - P.roiDeadband);
    const next = cur + clamp(diff * P.roiDrift + Math.sign(diff) * far * 0.4, -1 / P.roiErodeMonths, Math.max(1 / P.roiErodeMonths, diff / 8));
    if (next < 0.999) game.roi[key] = Math.round(next * 1000) / 1000; else delete game.roi[key];
  }
  for (const k of Object.keys(game.roi)) if (!seen.has(Number(k))) { const v = game.roi[k] + 1 / P.roiErodeMonths; if (v >= 0.999) delete game.roi[k]; else game.roi[k] = v; }

  // ---------- housekeeping ----------
  for (const air of live) {
    const al = alerts.get(air.id);
    // standing operational problems are reported when they appear, not every month (the Home screen always shows the current ones)
    const notes = (opsByAir[game.airlines.indexOf(air)]?.notes || []).map((n) => n.text);
    const seenNotes = new Set(air.lastNotes || []);
    for (const text of notes) if (!seenNotes.has(text)) al.push({ kind: 'ops', pri: 2, text });
    air.lastNotes = notes.slice(0, 40);
    for (const a of al) air.inbox.push({ t, ...a });
    if (air.inbox.length > 250) air.inbox = air.inbox.slice(-250);
    if (air.log.length > 300) air.log = air.log.slice(-300);
    air.ready = false;
  }
  for (const tr of game.trades) if (tr.status === 'open' && t - tr.t >= Wn) tr.status = 'expired';
  if (game.trades.length > 80) game.trades = game.trades.slice(-80);
  industryIndex(game, t);
  if (docketDue(game, t)) { game.docket.nextT = nextDocketT(game, t + 1); generateLots(game, t, game.docket.nextT); }
  if (monthOf(t) === 11 && (DECADE_ENDS.includes(yearOf(t)) || t >= game.tEnd)) scoreDecade(game, t);
  if (game.news.length > 400) game.news = game.news.slice(-400);
  for (const air of game.airlines) if (!air.dead) for (const p of air.fleet) if (p.status === 'check') p.status = 'active'; // back from the hangar: next month's picture must not show it out of service
  game.t = t + 1;
  refreshMarket(game, game.t);
  if (t >= game.tEnd) { game.over = true; game.news.push({ t, kind: 'info', title: 'The campaign is over', text: 'Final standings are in. Thank you for flying Bravo.' }); }
  game.lastTurnMs = Date.now() - started;
  return { ok: true, ms: game.lastTurnMs, itineraries: res.nItineraries, markets: res.nMarkets };
}

/**
 * Airports through time (eras.js) and runway congestion (congest.js), once the month's flights are known: the news of new airports
 * and runways, the cost of moving to a replacement airport, and the punctuality each airline loses to congested runways.
 */
function airportChanges(game, opsByAir, live, alerts, t) {
  const { news, moves } = eraNews(t);
  const at = (id) => live.filter((air) => air.stations[id]);
  for (const n of news) {
    game.news.push({ t, kind: n.kind, title: n.title, text: n.text });
    if (n.ahead) for (const air of at(n.ap)) alerts.get(air.id).push({ kind: 'ops', pri: 2, text: `${n.title} (${n.ap}): ${n.text}` });
  }
  for (const e of eraAhead(t)) if (e.t - t === 6) for (const air of at(e.ap)) alerts.get(air.id).push({ kind: 'ops', pri: 2, text: `In six months: ${e.title} (${e.ap}).${e.kind === 'move' ? ' Your station moves with it: a one-off moving cost, and a month of disrupted punctuality there.' : ''}` });
  const moving = {};
  for (const m of moves) {
    if (m.kind === 'move') moving[m.ap] = P.congest.move;
    for (const air of at(m.ap)) {
      const st = air.stations[m.ap];
      if (m.kind === 'move') {
        const cost = (P.moveCost.station + (st.gates || 0) * P.moveCost.gate) * (st.type === 'hub' ? 2 : 1) * cpi(t);
        air.fin.oneTime = (air.fin.oneTime || 0) + cost;
        alerts.get(air.id).push({ kind: 'ops', pri: 2, text: `${m.title}: moving your ${st.type === 'hub' ? 'hub' : st.type === 'focus' ? 'focus city' : 'station'} cost ${money(cost)}, and punctuality there suffers this month.` });
      } else if (m.kind === 'close') alerts.get(air.id).push({ kind: 'ops', pri: 3, text: `${m.title}: your flights there can no longer operate.` });
      else alerts.get(air.id).push({ kind: 'ops', pri: 1, text: `${m.title}.` });
    }
  }
  const c = congestion(game, opsByAir, t, moving);
  game.congest = { t, at: c.at };
  game.airlines.forEach((air, i) => {
    const o = opsByAir[i]; if (!o) return;
    o.congestPen = c.pen.get(air.id) || 0;
    const w = c.worst.get(air.id);
    if (o.congestPen >= 0.01 && w && !moving[w]) o.notes.push({ ap: w, text: `${w} is congested in its busiest hour, and delays there are costing you punctuality. Spreading your bank, or flying fewer flights in that hour, eases it.` });
  });
}

/**
 * The Rest of Industry can be pushed out further as the players become the industry:
 * the cap h rises with the number of airlines of a flag AND with the share of that flag's real traffic they carry.
 */
function updateIndustryCap(game, t) {
  const w = game.world;
  if (game.settings.worldSize) return;
  for (const flag of ['US', 'CA']) {
    let real = 0;
    for (const m of W.metros) if (m.ctry === flag) real += m.od * 1e6 * metroGrowth(m, t) / 12;
    real *= 0.55; // each domestic trip touches two home metros
    let pax = 0;
    for (const a of game.airlines) if (!a.dead && a.ctry === flag) pax += a.fin.m.at(-1)?.pax || 0;
    const share = real > 0 ? pax / real : 0;
    const byCount = flag === 'US' ? P.hUS(w.nUS) : P.hCA(w.nCA);
    const target = Math.min(1, Math.max(byCount, P.hShareBase + P.hShareSlope * share));
    const k = flag === 'US' ? 'hUS' : 'hCA';
    w[k] = w[k] + clamp(target - w[k], -0.01, 0.01);
    w[flag === 'US' ? 'shareUS' : 'shareCA'] = Math.round(share * 1000) / 1000;
  }
}

function stage3Warnings(game, air, t, al) {
  const dl = air.ctry === 'CA' ? REG_T.stage3CA : REG_T.stage3US;
  if (dl - t === 24 || dl - t === 12 || dl - t === 3) {
    const n = air.fleet.filter((p) => ac(p.model).stage === 2 && !p.hush).length;
    if (n) al.push({ kind: 'fleet', pri: 3, text: `${n} Stage 2 aircraft will be grounded in ${dl - t} months unless hush-kitted or replaced.` });
  }
}

function settleAirline(game, air, ops, ev, t, al, checkCost, Wn) {
  const ctx = makeCtx(game, air, ev, t), c = ctx.cpi;
  if (air.pol.hedge && t >= air.pol.hedge.untilT) air.pol.hedge = null;
  const F = { t, rev: 0, paxRev: 0, prem: 0, anc: 0, cargo: 0, card: 0, subsidy: 0, other: 0, fuel: 0, crew: 0, maint: 0, airport: 0, stations: 0, service: 0, dist: 0,
    regional: 0, lease: 0, deprec: 0, interest: 0, overhead: 0, oneTime: 0, profitShare: 0, tax: 0, net: 0, ebitdar: 0, pax: 0, rpm: 0, asm: 0, bh: 0, regBH: 0, fuelGal: 0 };
  const localAt = {};
  for (const row of ops.rows) {
    const r = row.route;
    if (!row.out) { r.stat = { pax: 0, lf: 0, rev: 0, cost: 0, own: 0, profit: 0, freq: 0, seats: 0, idle: true, dmd: 0, cap: 0 }; continue; }
    const { stat, parts } = rowEconomics(game, air, row, ctx, t);
    r.stat = stat;
    F.paxRev += parts.paxRev; F.prem += parts.prem; F.anc += parts.anc; F.cargo += parts.cargo; F.dist += parts.dist;
    F.fuel += parts.fuel; F.crew += parts.crew; F.maint += parts.maint; F.airport += parts.airport; F.service += parts.service; F.regional += parts.regional;
    F.pax += parts.pax; F.rpm += parts.rpm; F.asm += parts.asm; F.bh += parts.bh; F.regBH += parts.regBH; F.fuelGal += parts.fuelGal;
    r.hist.push({ t, pax: stat.pax, lf: Math.round(stat.lf * 1000) / 1000, profit: Math.round(stat.profit), rev: Math.round(stat.rev) });
    if (r.hist.length > 36) r.hist.shift();
    for (const end of [r.a, r.b]) { const mi = ap(end).metroIdx; localAt[mi] = (localAt[mi] || 0) + parts.local; }
    pricingDeputy(air, r, row, t);
  }
  air.metroShare = {};
  for (const [mi, pax] of Object.entries(localAt)) {
    const m = W.metros[mi];
    air.metroShare[mi] = Math.round(clamp(pax / (m.od * 1e6 * metroGrowth(m, t) / 12), 0, 1) * 1000) / 1000;
  }

  // ---- stations, gates, slots ----
  const wS = air.labor.staff.wage * ctx.wage;
  let loungeCost = 0;
  const bizAt = {}; for (const row of ops.rows) if (row.out) for (const end of [row.route.a, row.route.b]) bizAt[end] = (bizAt[end] || 0) + row.out.paxB / 2 / 30.4;
  for (const [apId, st] of Object.entries(air.stations)) {
    const a = apAt(apId, t);
    const hasRoutes = air.routes.some((r) => r.a === apId || r.b === apId);
    if (!hasRoutes && st.type === 'station' && !(st.gates > 0) && !(st.req > 0) && apId !== air.home) { delete air.stations[apId]; continue; }
    const dps = ops.deps.raw[apId] || 0; st.deps = Math.round(dps * 10) / 10;
    const fixed = (st.type === 'hub' ? P.hub.fixed + P.hub.perDep * dps : st.type === 'focus' ? P.focus.fixed : P.station.fixed) * (0.5 + 0.5 * a.cost) * (0.6 + 0.4 * wS);
    const need = ops.gatesNeed[apId] || 0; st.need = need;
    const gates = isConstrained(a) ? st.gates || 0 : need;
    F.stations += (fixed + gates * P.gateRent * a.cost) * c;
    st.bizDay = Math.round(bizAt[apId] || 0);
    if (st.lounge > 0) loungeCost += st.lounge * P.loungeSeat * a.cost * c;
    if (isConstrained(a) && st.gates > 0) {
      st.under = need < st.gates * 0.65 ? (st.under || 0) + 1 : 0;
      if (st.under >= Math.round(Wn * 1.5)) {
        const keep = Math.max(need + 1, Math.ceil(need * 1.4));
        if (keep < st.gates) { al.push({ kind: 'ops', pri: 2, text: `${apId}: ${st.gates - keep} under-used gates were reclaimed by the airport.` }); st.gates = keep; st.req = Math.min(st.req || 0, keep); }
        st.under = 0;
      }
    }
  }
  air.slotUnder = air.slotUnder || {};
  for (const [apId, n] of Object.entries(air.slots)) {
    if (!n) { delete air.slots[apId]; continue; }
    const a = ap(apId);
    if (!slotControlled(a, t)) { delete air.slots[apId]; al.push({ kind: 'ops', text: `${apId} is no longer slot controlled; your slots there have lapsed.` }); continue; }
    F.stations += n * P.slotFee * c;
    const used = ops.deps.raw[apId] || 0;
    air.slotUnder[apId] = used < n * 0.8 ? (air.slotUnder[apId] || 0) + 1 : 0;
    if (air.slotUnder[apId] === Math.round(Wn * 1.5) - 3 && Math.floor(n - used / 0.8) >= 1) al.push({ kind: 'ops', pri: 2, text: `${apId}: ${Math.floor(n - used / 0.8)} slots are under-used and will be withdrawn in 3 months.` });
    if (air.slotUnder[apId] >= Math.round(Wn * 1.5)) {
      const keep = Math.ceil(used / 0.8);
      if (keep < n) { al.push({ kind: 'ops', pri: 2, text: `${apId}: ${n - keep} unused slots were withdrawn (use-or-lose).` }); air.slots[apId] = keep; }
      air.slotUnder[apId] = 0;
    }
  }

  // ---- ownership ----
  for (const p of air.fleet) {
    if (p.own === 'lease') F.lease += p.lease.rent;
    else { const dep = p.book / Math.max(60, 300 - (t - p.builtT)); p.book -= dep; F.deprec += dep; }
  }
  let principal = 0;
  for (const l of air.loans) {
    const i = l.principal * l.rate / 12; F.interest += i;
    const pr = Math.min(l.principal, Math.max(0, l.pay - i)); l.principal -= pr; l.months -= 1; principal += pr;
  }
  air.loans = air.loans.filter((l) => l.principal > 1 && l.months > 0);
  F.interest += air.revolver.drawn * (baseRate(t) + air.credit.spread + 0.02) / 12;
  // interest on idle cash: working balances only (about a quarter of revenue); a cash mountain earns nothing more
  const lastRev = air.fin.m.at(-1)?.rev || 0;
  F.other = Math.min(Math.max(0, air.cash), lastRev * 3) * Math.max(0, baseRate(t) - P.cashYieldSpread) / 12;

  // ---- other income and overhead ----
  const families = new Set(air.fleet.map((p) => ac(p.model).family));
  const opRevBase = F.paxRev + F.prem;
  F.subsidy = easMonthly(game, air, ops.rows, t, al);
  if (air.card && t < air.card.endT && (air.pol.ffpPct || 0) >= 0.012) {
    const era = clamp(0.012 + (yearOf(t) - 1987) * 0.0018, 0.012, 0.075);
    F.card = opRevBase * era * air.card.rate * clamp((air.pol.ffpPct || 0) / 0.018, 0.6, 1.4) * (hasLounge(air) ? 1.15 : 1);
  } else if (air.card && t >= air.card.endT) { air.card = null; al.push({ kind: 'commercial', pri: 2, text: 'Your co-brand credit card deal has expired. New offers are available.' }); }
  if (air.cardBonus) { F.card += air.cardBonus; air.cardBonus = 0; } // signing bonus is booked (and paid) in the month it is signed
  F.rev = F.paxRev + F.prem + F.anc + F.cargo + F.card + F.subsidy + F.other;
  F.overhead = F.rev * P.overheadPct + P.overheadFixed * c * (0.6 + 0.4 * wS) * clamp(air.fleet.length / 20, 0.25, 1) + Math.max(0, families.size - 1) * P.familyFixed * c;
  F.overhead += opRevBase * (air.pol.ffpPct || 0);
  F.overhead += loungeCost;
  if (air.alliance) F.overhead += P.allianceDues * c;
  if (air.pol.regionalOwned) F.overhead += P.regionalOwnedFixed * c;
  if (ev.insurance > 1) F.overhead *= 1 + (ev.insurance - 1) * 0.04;
  // severance when the filed schedule (not seasonal flex) is cut
  // the filed schedule is what the timetables say, whether or not an aircraft was in the hangar this month
  let filedBH = 0;
  for (const p of air.fleet) if (hasChain(p)) for (const l of legsOf(air, p)) filedBH += (l.block / 60) * dayCount(p.days ?? 127) * (WEEKS / 1);
  for (const r of air.routes) for (const ln of r.reg || []) filedBH += ln.freq * WEEKS * 2 * ((r.d || 300) / 280 + 0.4);
  if (air.filedBH && filedBH < air.filedBH * 0.94 && !air.strike) {
    const sev = (F.crew / Math.max(F.bh, 1)) * (air.filedBH - filedBH) * 2.5;
    air.fin.oneTime += sev; for (const k of ['pilots', 'staff']) air.labor[k].morale = Math.max(0, air.labor[k].morale - 4);
    al.push({ kind: 'people', text: `Schedule cuts cost ${money(sev)} in severance and dented morale.` });
  }
  air.filedBH = filedBH;
  if (air.restructure && t < air.restructure.untilT) air.fin.oneTime += F.rev * P.restructurePctRev;
  else if (air.restructure) air.restructure = null;
  F.oneTime = (air.fin.oneTime || 0) + checkCost;
  air.fin.oneTime = 0;
  const gain = air.fin.gain || 0; air.fin.gain = 0;

  const opCostCash = F.fuel + F.crew + F.maint + F.airport + F.stations + F.service + F.dist + F.regional + F.overhead;
  F.ebitdar = F.rev - opCostCash;
  let pretax = F.ebitdar - F.lease - F.deprec - F.interest - F.oneTime + gain;
  if (air.pol.profitShare > 0 && pretax > 0) { F.profitShare = pretax * air.pol.profitShare; pretax -= F.profitShare; }
  if (pretax > 0) { const use = Math.min(air.fin.lossCarry, pretax); air.fin.lossCarry -= use; F.tax = (pretax - use) * P.taxRate; } else air.fin.lossCarry += -pretax;
  F.net = pretax - F.tax; F.gain = gain; F.core = F.net - gain * (1 - P.taxRate);

  // ---- cash (asset sale proceeds were received when they happened) ----
  air.cash += F.rev - opCostCash - F.lease - F.interest - F.oneTime - F.profitShare - F.tax - principal;
  if (air.cash < 0) { const draw = Math.min(-air.cash, Math.max(0, air.revolver.limit - air.revolver.drawn)); air.revolver.drawn += draw; air.cash += draw; }
  else if (air.revolver.drawn > 0) { const buf = F.rev * 0.15; const pay = Math.min(air.revolver.drawn, Math.max(0, air.cash - buf)); air.revolver.drawn -= pay; air.cash -= pay; }

  // ---- quality ----
  const asmPrev = air.growth.asm12.length >= 12 ? air.growth.asm12[air.growth.asm12.length - 12] : null;
  const growthYoY = asmPrev ? F.asm / Math.max(asmPrev, 1) - 1 : 0;
  air.growth.asm12.push(F.asm); if (air.growth.asm12.length > 13) air.growth.asm12.shift();
  const strain = Math.max(0, growthYoY - P.growthStrainAbove);
  air.growth.yoy = growthYoY; air.growth.strain = strain;
  if (t % 3 === 0) air.regionalAdds = 0;
  laborTick(game, air, t, { growthYoY, strain, crewCost: F.crew }, al);
  air.util = ops.util; air.spares = ops.spares;
  // slack in the timetable buys punctuality; flying the fleet flat out costs it
  const pad = clamp((ops.avgHold - 6) / 40, -0.15, 1) * 0.02;
  const hard = Math.max(0, ops.util - 10.5) * 0.008;
  let capHit = 0; for (const apId of Object.keys(ops.deps.raw)) if (ev.caps.has(apId)) capHit = 0.015;
  capHit += ops.congestPen || 0; // runway congestion where it flies (congest.js)
  const ot = 0.8 + turnOntime(air) + maintReliab(air) + (air.labor.pilots.morale - 56) * 0.0015
    + pad - hard - strain * 0.1 - Math.max(0, ctx.fleetAge - 15) * 0.003 - capHit;
  air.ontime = clamp(air.ontime * 0.5 + clamp(ot, 0.5, 0.94) * 0.5, 0.5, 0.94);
  air.completion = clamp(ops.completion + (air.labor.pilots.morale - 56) * 0.0004 + maintCompletion(air), 0.6, 0.997);
  const svc = serviceScore(air);
  const repT = 50 + 7 * (svc - 3) + 120 * (air.ontime - 0.8) + 0.2 * (air.labor.staff.morale - 56) - 0.5 * Math.max(0, ctx.fleetAge - 12) + (hasLounge(air) ? 2 : 0)
    + (air.completion - 0.985) * 300 + (ctx.premGen - 1) * 1.5;
  air.rep = clamp(air.rep + (clamp(repT, 5, 95) - air.rep) * 0.05, 0, 100);
  // incident: a regulator finding. Base ~1.4%/yr for a large Standard-programme fleet.
  const pInc = 0.0012 * maintIncident(air) * (1 + Math.max(0, ctx.fleetAge - 14) * 0.08) * Math.min(1, F.bh / 20000);
  if (rngNext(game) < pInc) {
    const fine = 2e6 * c * (1 + rngNext(game) * 3);
    air.cash -= fine; air.fin.oneTime += fine; air.rep = Math.max(0, air.rep - 5);
    const counts = {}; for (const p of air.fleet) counts[p.model] = (counts[p.model] || 0) + 1;
    const worst = Object.keys(counts).sort((x, y) => (ctx.avgAge[y] || 0) - (ctx.avgAge[x] || 0))[0];
    if (worst) { // the oldest third of that type goes in for inspection next month; spares can cover
      const same = air.fleet.filter((p) => p.model === worst).sort((x, y) => x.builtT - y.builtT);
      for (const p of same.slice(0, Math.max(1, Math.ceil(same.length / 3)))) p.groundT = t + 1;
    }
    al.push({ kind: 'ops', pri: 3, text: `Safety regulators fined the airline ${money(fine)} after a maintenance finding and ordered the oldest third of its ${worst ? ac(worst).name : ''} fleet inspected next month. Reputation -5.` });
    game.news.push({ t, kind: 'airline', title: `${air.name} fined after maintenance finding`, text: `Regulators fined ${air.name} ${money(fine)}.` });
  }
  if ((air.pol.ffpPct || 0) > 0 && air.ffp.since == null) air.ffp.since = t; else if (!(air.pol.ffpPct > 0)) air.ffp.since = null;

  // ---- record ----
  F.lf = F.asm > 0 ? F.rpm / F.asm : 0; F.yield = F.rpm > 0 ? (F.paxRev + F.prem) / F.rpm : 0;
  F.rasm = F.asm > 0 ? F.rev / F.asm : 0; F.casm = F.asm > 0 ? (F.rev - F.net) / F.asm : 0;
  F.cash = air.cash; F.debt = totalDebt(air); F.ontime = air.ontime; F.rep = air.rep; F.fleet = air.fleet.length; F.routes = air.routes.length;
  const keepFrac = new Set(['lf', 'yield', 'rasm', 'casm', 'ontime']);
  for (const k of Object.keys(F)) if (typeof F[k] === 'number' && !keepFrac.has(k)) F[k] = Math.round(F[k]);
  air.fin.m.push(F);
  if (air.fin.m.length > 620) air.fin.m.shift();
  updateCredit(game, air);

  // ---- equity and stake index ----
  const eq = equityValue(game, air);
  const stake = eq * (air.shares.founders / air.shares.total) + (air.divReal || 0) * cpi(t) / cpi(0); // dividends already paid to the founders count, in today's dollars
  air.equity = eq; air.price = eq / air.shares.total;
  const idxWas = air.score.hist.at(-1);
  air.score.idx = (stake / air.stake0) * 100;
  if (idxWas > 20 && air.score.idx < idxWas * 0.8) al.push({ kind: 'finance', pri: 2, text: `Your company's value fell ${Math.round((1 - air.score.idx / idxWas) * 100)}% this month (index ${Math.round(idxWas)} to ${Math.round(air.score.idx)}). The index follows what your fleet and other assets would fetch today and your recent earnings: a fall in used-aircraft prices, a loss-making month or new debt each pull it down. Finance shows which.` });
  air.score.hist.push(Math.round(air.score.idx * 10) / 10);
  (air.score.val || (air.score.val = [])).push(Math.round(stake / cpi(t) * cpi(0)));
  F.idx = air.score.hist.at(-1); F.equity = Math.round(eq);

  milestones(game, air, F, ops, t, al);

  // ---- solvency ----
  solvencyDeputy(game, air, F, t, al);
  if (air.cash < 0) {
    air.insolvent = (air.insolvent || 0) + 1;
    if (air.insolvent === 1) al.push({ kind: 'finance', pri: 3, text: `Cash is exhausted and the credit line is full. Raise cash within ${Wn} months or the airline files for bankruptcy protection.` });
    if (air.insolvent >= Wn) bankruptcy(game, air, t, al);
  } else air.insolvent = 0;
  if (air.cash > 0 && air.cash < F.rev * 0.2 && F.net < 0) al.push({ kind: 'finance', pri: 2, text: `Cash is down to ${money(air.cash)} and the airline is losing ${money(-F.net)} a month.` });
}

export function bankruptcy(game, air, t, al) {
  const label = air.ctry === 'CA' ? 'CCAA protection' : 'Chapter 11';
  if (air.bankrupt && t < air.bankrupt.sinceT + 36) return liquidate(game, air, t, al);
  let cut = 0, total = 0;
  for (const l of air.loans) { total += l.principal; if (l.kind !== 'secured') { const x = l.principal * 0.5; l.principal -= x; cut += x; l.pay = loanPayment(l.principal, l.rate, Math.max(12, l.months)); } }
  const rv = air.revolver.drawn * 0.5; air.revolver.drawn -= rv; cut += rv; total += air.revolver.drawn + rv;
  const overdraft = Math.max(0, -air.cash); cut += overdraft; total += overdraft; // unpaid suppliers are wiped out
  const loss = total > 0 ? cut / total : 0.5;
  const dilution = clamp(0.5 + 0.7 * loss, 0.5, 0.85);
  air.shares.total = air.shares.total / (1 - dilution);
  for (const k of ['pilots', 'staff']) { const g = air.labor[k]; g.wage = Math.max(0.7, g.wage * 0.8); g.morale = Math.max(10, g.morale - 15); g.endT = t + 48; g.open = 0; g.hold = false; g.cooling = 0; }
  air.decisions = air.decisions.filter((d) => d.kind !== 'labor'); air.strike = null;
  air.rep = Math.max(0, air.rep - 15);
  const dip = Math.max((air.fin.m.at(-1)?.rev || 0) * 0.8, 2e6 * cpi(t) / cpi(0));
  air.cash = dip;
  air.loans.push({ id: `dip${t}`, kind: 'secured', principal: dip, rate: baseRate(t) + 0.06, months: 60, pay: loanPayment(dip, baseRate(t) + 0.06, 60), startT: t });
  air.bankrupt = { sinceT: t, untilT: t + 12, n: (air.bankrupt?.n || 0) + 1 };
  air.insolvent = 0;
  al.push({ kind: 'finance', pri: 3, text: `The airline has entered ${label}. Unsecured debt cut by half, labor contracts reset, founders diluted ${Math.round(dilution * 100)}%. Leases can be rejected without penalty for 12 months.` });
  game.news.push({ t, kind: 'airline', title: `${air.name} files for ${label}`, text: `${air.name} will keep flying while it restructures its debts and contracts.` });
}
function liquidate(game, air, t, al) {
  air.dead = true; air.deadT = t; air.score.lastIdx = air.score.hist.at(-2) || 0;
  for (const [apId, n] of Object.entries(air.rights)) { const k = `${apId}|${air.ctry}`; game.rightsIssued[k] = Math.max(0, (game.rightsIssued[k] || 0) - n); }
  for (const p of air.fleet) if (p.own === 'own') { const v = aircraftValue(game, p, t); game.market.used.push({ id: `liq${p.id}`, plane: p, ask: Math.round(v * 0.8), value: v, listedT: t, expT: t + 14, seller: null, leasable: true, offers: {}, note: `${air.name} liquidation` }); }
  for (const c of Object.values(game.eas.contracts)) if (c.holder === air.id) delete game.eas.contracts[c.ap];
  for (const o of game.airlines) o.codeshares = (o.codeshares || []).filter((id) => id !== air.id);
  air.score.idx = 0; air.score.hist.push(0);
  al?.push({ kind: 'finance', pri: 3, text: 'The airline has been liquidated. You may found a new startup.' });
  game.news.push({ t, kind: 'airline', title: `${air.name} ceases operations`, text: `${air.name} has been liquidated. Its aircraft, gates and slots return to the market.` });
}

function industryIndex(game, t) {
  const y = yearOf(t);
  const margin = y < 1984 ? -0.01 : y < 1990 ? 0.03 : y < 1994 ? -0.03 : y < 2001 ? 0.05 : y < 2006 ? -0.06 : y < 2009 ? 0.0 : y < 2020 ? 0.07 : y < 2022 ? -0.2 : 0.04;
  const prev = game.industry.length ? game.industry.at(-1) : 100;
  game.industry.push(Math.round(Math.max(20, prev * (1 + (0.004 + margin * 0.05))) * 10) / 10);
}


/**
 * Decade standings. Half the points rank growth of the stake index within the decade (measured from at least half the
 * field's median starting index); half rank the founders' stake in constant dollars at decade end.
 */
function scoreDecade(game, t) {
  const y = yearOf(t), final = t >= game.tEnd;
  const first = game.decades.length === 0;
  const label = `${first ? yearOf(game.t0) : yearOf(game.decades.at(-1).t) + 1}–${y}`;
  const n = final ? 60 : 24;
  const avg = (h) => (h && h.length ? h.slice(-n).reduce((s2, x) => s2 + x, 0) / Math.min(n, h.length) : 0);
  const list = game.airlines.filter((a) => !a.wound);
  const starts = list.map((a) => a.score.decadeStart || 100).sort((x, z) => x - z);
  const median = starts.length ? starts[Math.floor(starts.length / 2)] : 100;
  const since = first ? game.t0 : game.decades.at(-1).t;
  const rows = list.map((a) => {
    const end = a.dead ? 0 : avg(a.score.hist), base = Math.max(a.score.decadeStart || 100, 0.5 * median);
    return { id: a.id, name: a.name, end, value: a.dead ? 0 : avg(a.score.val), growth: a.dead ? -1 : end / base - 1, dead: !!a.dead || (a.deadDecade === game.decades.length), late: a.foundedT > since };
  });
  const rank = (key, out) => { const s2 = rows.slice().sort((x, z) => z[key] - x[key]); s2.forEach((r, i) => { r[out] = r.dead ? 0 : (P.decadePts[i] ?? 1) / 2; }); };
  rank('growth', 'growthPts'); rank('value', 'valuePts');
  for (const r of rows) {
    r.pts = r.growthPts + r.valuePts; if (r.late) r.pts = Math.min(r.pts, 5);
    const a = game.airlines.find((q) => q.id === r.id); a.score.pts += r.pts; a.score.decadeStart = Math.max(1, r.end);
  }
  rows.sort((x, z) => z.pts - x.pts);
  // decade awards: bragging rights only
  const span = Math.max(12, t - since), alive = list.filter((a) => !a.dead && a.fin.m.length >= 12);
  const best = (fn) => alive.slice().sort((x, z) => fn(z) - fn(x))[0];
  const sumK = (a, k) => a.fin.m.slice(-span).reduce((x, r) => x + (r[k] || 0), 0), avgK = (a, k) => { const h = a.fin.m.slice(-span); return h.reduce((x, r) => x + (r[k] || 0), 0) / Math.max(1, h.length); };
  const awards = alive.length < 2 ? [] : [
    ['Most profitable', best((a) => sumK(a, 'net')), (a) => `${money(sumK(a, 'net'))} earned`],
    ['Largest airline', best((a) => sumK(a, 'rpm')), (a) => `${Math.round(sumK(a, 'pax') / 1e6)}M passengers carried`],
    ['Most punctual', best((a) => avgK(a, 'ontime')), (a) => `${(avgK(a, 'ontime') * 100).toFixed(1)}% on time`],
    ['Most admired', best((a) => avgK(a, 'rep')), (a) => `reputation ${Math.round(avgK(a, 'rep'))}`],
    ['Fullest aircraft', best((a) => sumK(a, 'rpm') / Math.max(1, sumK(a, 'asm'))), (a) => `${Math.round(sumK(a, 'rpm') / Math.max(1, sumK(a, 'asm')) * 100)}% load factor`],
  ].filter((x) => x[1]).map(([title, a, fmt]) => { (a.trophies || (a.trophies = [])).push({ t, title, decade: label }); return { title, id: a.id, name: a.name, detail: fmt(a) }; });
  game.decades.push({ label, t, rows, awards });
  game.news.push({ t, kind: 'info', title: `Decade standings ${label}`, text: rows.map((r, i) => `${i + 1}. ${r.name}: index ${Math.round(r.end)} (${r.growth >= 0 ? '+' : ''}${Math.round(r.growth * 100)}%) — ${r.pts} pts`).join(' · ') + (awards.length ? ' · Awards: ' + awards.map((w) => `${w.title} — ${w.name}`).join('; ') : '') });
}

/**
 * Gates at constrained airports are leased automatically as the timetable needs them (plus any extra the airline
 * asked to reserve, up to 125% of need + 2). When an airport's pool cannot cover everyone, the smallest holder is served first.
 */
export function autoGates(game, opsById, alerts) {
  const want = new Map();
  for (const air of game.airlines) {
    if (air.dead) continue;
    const ops = opsById.get(air.id); if (!ops) continue;
    for (const [apId, st] of Object.entries(air.stations)) {
      const a = ap(apId); if (!isConstrained(a)) continue;
      const need = ops.gatesNeed[apId] || 0;
      const target = Math.max(need, Math.min(st.req || 0, Math.ceil(need * P.gateHoldFactor) + P.gateHoldExtra));
      if (target > (st.gates || 0)) (want.get(apId) || want.set(apId, []).get(apId)).push({ air, st, target });
    }
  }
  for (const [apId, list] of want) {
    const a = ap(apId);
    let free = gatePool(game, a) - game.airlines.reduce((s2, o) => s2 + (o.dead ? 0 : o.stations[apId]?.gates || 0), 0);
    while (free > 0) {
      const open = list.filter((x) => x.target > (x.st.gates || 0));
      if (!open.length) break;
      open.sort((x, y) => (x.st.gates || 0) - (y.st.gates || 0) || rngNext(game) - 0.5);
      open[0].st.gates = (open[0].st.gates || 0) + 1; free--;
    }
    for (const x of list) if (x.target > (x.st.gates || 0) && !x.st.fullWarned) { x.st.fullWarned = true; alerts?.get(x.air.id)?.push({ kind: 'ops', pri: 3, text: `${apId} has no free gates: you hold ${x.st.gates || 0} but your timetable needs ${x.target}. Flights there are being cancelled — buy gates from another airline, retime to flatten the peak, or use another airport.` }); }
      else if (x.target <= (x.st.gates || 0)) x.st.fullWarned = false;
  }
}

/** Milestones: firsts and round numbers, recorded on the airline and announced in the news. */
function milestones(game, air, F, ops, t, al) {
  const have = new Set((air.milestones || (air.milestones = [])).map((m) => m.id));
  const hit = (id, title, text) => { if (have.has(id)) return; have.add(id); air.milestones.push({ id, t, title }); al.push({ kind: 'milestone', text: `${title}. ${text}` }); game.news.push({ t, kind: 'milestone', title: `${air.name}: ${title.toLowerCase()}`, text }); };
  const n = air.fleet.length, dest = Object.keys(air.stations).length;
  for (const k of [25, 50, 100, 200, 400]) if (n >= k) hit(`fleet${k}`, `${k} aircraft`, `${air.name} now operates ${n} aircraft.`);
  for (const k of [25, 50, 100, 150]) if (dest >= k) hit(`dest${k}`, `${k} destinations`, `${air.name} serves ${dest} airports.`);
  for (const [k, lbl] of [[250e3, 'a quarter of a million'], [1e6, 'one million'], [2.5e6, 'two and a half million'], [5e6, 'five million']]) if (F.pax >= k) hit(`pax${k}`, `${lbl[0].toUpperCase() + lbl.slice(1)} passengers in a month`, `${air.name} carried ${Math.round(F.pax).toLocaleString('en-US')} passengers in ${fmtT(t)}.`);
  const m12 = air.fin.m.slice(-12);
  if (m12.length === 12 && m12.reduce((x, r) => x + r.net, 0) > 0) hit('profit1', 'First profitable year', `Twelve months in the black for ${air.name}.`);
  if (m12.length === 12 && m12.reduce((x, r) => x + r.rev, 0) >= 1e9 * cpi(t) / cpi(tOf(2000, 0))) hit('rev1b', 'A billion-dollar airline', `${air.name}'s annual revenue has passed a billion dollars (in year-2000 money).`);
  let intl = null, ocean = null, wide = null, hub100 = null;
  for (const row of ops.rows) {
    if (row.freq <= 0) continue; const a = ap(row.route.a), b = ap(row.route.b);
    if (!intl && a.ctry !== b.ctry) intl = row.route;
    if (!ocean && (a.region !== b.region) && [a.region, b.region].some((r) => ['EUR', 'MEA', 'ASIA', 'OCE'].includes(r))) ocean = row.route;
    if (!wide && row.wide) wide = row.route;
  }
  for (const [id, st] of Object.entries(air.stations)) if (st.type === 'hub' && (ops.deps.raw[id] || 0) >= 100) hub100 = id;
  if (intl) hit('intl1', 'First international route', `${air.name} now flies ${intl.a}–${intl.b}.`);
  if (ocean) hit('ocean1', 'Across the ocean', `${air.name} has begun intercontinental service on ${ocean.a}–${ocean.b}.`);
  if (wide) hit('wide1', 'Widebody service', `${air.name} is flying widebodies on ${wide.a}–${wide.b}.`);
  if (hub100) hit('hub100', 'A hundred departures a day', `${air.name}'s ${hub100} hub now sends out more than 100 flights a day.`);
  if (air.alliance) hit('alliance', 'Alliance member', `${air.name} has joined a global alliance.`);
  for (const k of [500, 1000, 5000]) if (air.score.idx >= k) hit(`idx${k}`, `Stake index ${k}`, `Founders' stake in ${air.name} is worth ${k / 100} times its founding value.`);
  if (t - air.foundedT === 120) hit('ten', 'Ten years flying', `${air.name} marks its tenth anniversary.`);
  if (t - air.foundedT === 300) hit('silver', 'Twenty-five years flying', `${air.name} marks its silver anniversary.`);
}
