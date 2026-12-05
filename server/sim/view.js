// What each client is allowed to see.
import { W, ap, ac, cpi, baseRate, refFare, HIST, regionalType, REGIONAL_CLASSES } from './world.js';
import { P } from './params.js';
import { yearOf, fmtT, clamp } from './util.js';
import { eventsAt } from './events.js';
import { computeOps, coverFor, isConstrained, gatePool, slotPool, slotsHeld, rmAt, capScaleOf } from './ops.js';
import { legsOf, chainProblem, tailStats, hasChain, toLocal, tzOf, DAY, dayCount, connectionsAt } from './sched.js';
import { aircraftValue, newPrice, orderPrice, leaseRate, heavyCheckCost, fuelPerSeatNm, desirability, markEquity, totalDebt } from './econ.js';
import { cabinPresets, resolveCfg, cfgSeats, cfgLabel, seatArea, floorArea } from './cabins.js';
import { leadMonths, lessorCap } from './market.js';
import { windowOf, unionAsk, requiredRaise, GROUPS } from './labor.js';
import { serviceScore, IFE, LIMITS, TECH_TURN, hasLounge, loungeFit, FEES, FEE_SOFT, onboardRevenue, feeRevenue, bagEra } from './policy.js';
import { slotControlled, needsRights, allianceList, fareBounds } from './rules.js';
import { cardOffers } from './actions.js';
import { fleetPresets, trunkFit, startFit } from './state.js';
import { rightsSupply } from './docket.js';
import { apAt, eraOverrides, eraChanges } from './eras.js';
import { runwayCap, peakHourOf, delayAt } from './congest.js';

export function staticData() {
  return {
    airports: W.airports.map((a) => ({ id: a.id, tf: a.ctry === 'US' || a.ctry === 'CA' ? trunkFit(a).fit : undefined, fit: a.ctry === 'US' || a.ctry === 'CA' ? startFit(a) : undefined, tfWhy: a.ctry === 'US' || a.ctry === 'CA' ? trunkFit(a).why || undefined : undefined, icao: a.icao || null, name: a.name, city: a.city, sub: a.sub, ctry: a.ctry, region: a.region, lat: a.lat, lon: a.lon, metro: a.metro, od: a.od, leis: a.leis, biz: a.biz, season: a.season, cost: a.cost, rwy: a.rwy, gates: a.gates, eas: a.eas, slot: a.slot, hub: a.hub, tz: tzOf(a), con: isConstrained(a) })),
    aircraft: W.aircraft, regional: W.regional, regionalClasses: REGIONAL_CLASSES,
    alliances: allianceList().map((x) => ({ id: x.id, name: x.name, year: x.year, hubs: x.hubs, note: x.note })),
    archetypes: P.archetypes, fees: Object.fromEntries(Object.entries(FEES).map(([k, f]) => [k, { label: f.label, take: f.take, kL: f.kL, kB: f.kB, svc: f.svc, soft: FEE_SOFT }])), limits: LIMITS, ife: IFE, premiumGens: P.premiumGens, scope: P.scopeLevels, techTurn: TECH_TURN,
    params: { flagScaleCA: 1, mct: P.mct, maxWait: P.maxWait, bankDepOffset: P.bankDepOffset, gateRent: P.gateRent, hub: P.hub, focus: P.focus, station: P.station, regionalStage: P.regionalStage, loungeSeat: P.loungeSeat, fareBeta: P.fareBeta, freqBeta: P.freqBeta, connPenalty: P.connPenalty, rm: P.rm, familyFixed: P.familyFixed, allianceDues: P.allianceDues, decadePts: P.decadePts, window: P.window, heavyCheckPct: P.heavyCheckPct, hushkitPct: P.hushkitPct, reconfigPct: P.reconfigPct, depositPct: P.depositPct, usedLoanPct: P.usedLoanPct, loanTermMonths: P.loanTermMonths, volumeDisc: P.volumeDisc, launchDiscount: P.launchDiscount, dealerHaircut: P.dealerHaircut, saleLeaseback: P.saleLeaseback,
      leaseDepositMonths: P.leaseDepositMonths, leaseEarlyMonths: P.leaseEarlyMonths, cockpitBase: P.cockpitBase, cockpitPerSeat: P.cockpitPerSeat, cockpit3: P.cockpit3, cabinPerHr: P.cabinPerHr, maintPerHr: P.maintPerHr, productivity: P.productivity, refiPct: P.refiPct, maxIssuePct: P.maxIssuePct, issueDiscount: P.issueDiscount },
    history: { fuel: HIST.FUEL, cpi: HIST.CPI, baseRate: HIST.BASE_RATE, regulation: HIST.REGULATION, openSkies: HIST.OPEN_SKIES, openSkiesCA: HIST.OPEN_SKIES_CA },
  };
}

/**
 * Where an airline sits between low-cost and full-service, 0..100, worked out from what it actually does:
 * fare rules, service, cabins, turn times, network, loyalty, fees and fleet. parts[].v is 0 (low-cost) .. 1 (full-service).
 */
export function styleOf(game, a) {
  const t = game.t, y = yearOf(t), p = a.pol, cl = (x) => clamp(x, 0, 1);
  let seats = 0, prem = 0, dense = 0;
  for (const pl of a.fleet) { const m = ac(pl.model); if (!m) continue; const c = pl.cfg && typeof pl.cfg === 'object' ? pl.cfg : resolveCfg(m, a.cfg[pl.model] || 'std', y, p.premiumGen || 1); const n = cfgSeats(c); seats += n; prem += (c.F || 0) + (c.J || 0) + (c.W || 0) * 0.5; if (c.dense) dense += n; }
  const st = Object.values(a.stations), hub = st.some((s) => s.type === 'hub'), banked = st.some((s) => s.type === 'hub' && s.bankT?.length), focus = st.some((s) => s.type === 'focus');
  const fams = new Set(a.fleet.map((pl) => ac(pl.model)?.family).filter(Boolean)).size;
  const extra = Object.entries(FEES).reduce((s, [k, f]) => s + Math.max(0, (p[k] || 0) - f.norm(t)) * f.take, 0) + onboardRevenue(a);
  const parts = [
    { k: 'fares', label: 'Fare rules', w: 0.2, v: cl(p.restrict ?? 0.5), note: (p.restrict ?? 0.5) < 0.35 ? 'simple fares' : (p.restrict ?? 0.5) > 0.7 ? 'fenced fares' : 'some restrictions' },
    { k: 'service', label: 'Service on board', w: 0.2, v: cl((serviceScore(a) - 1) / 3.4), note: `service score ${(Math.round(serviceScore(a) * 10) / 10).toFixed(1)}` },
    { k: 'cabins', label: 'Cabins', w: 0.15, v: seats ? cl(prem / seats / 0.12) * 0.8 + (1 - dense / seats) * 0.2 : 0.5, note: seats ? `${Math.round((prem / seats) * 100)}% premium seats${dense > seats / 2 ? ', tight pitch' : ''}` : 'no aircraft' },
    { k: 'turns', label: 'Turn times', w: 0.1, v: cl(((p.turnNB ?? 40) - 25) / 25), note: `${Math.round(p.turnNB ?? 40)} min` },
    { k: 'network', label: 'Network', w: 0.1, v: banked ? 1 : hub ? 0.7 : focus ? 0.35 : 0, note: banked ? 'banked hub' : hub ? 'hub' : focus ? 'focus cities' : 'point to point' },
    { k: 'loyalty', label: 'Loyalty and lounges', w: 0.1, v: cl((p.ffpPct || 0) / 0.02 * 0.6 + (hasLounge(a) ? 0.25 : 0) + (a.alliance ? 0.15 : 0)), note: [(p.ffpPct || 0) > 0 ? 'loyalty programme' : null, hasLounge(a) ? 'lounges' : null, a.alliance ? 'alliance' : null].filter(Boolean).join(', ') || 'none' },
    { k: 'fees', label: 'Fees and extras', w: 0.1, v: 1 - cl(extra / 14), note: extra > 0.5 ? `about ${Math.round(extra)} dollars a passenger above the norm` : 'at or below what others charge' },
    { k: 'fleet', label: 'Fleet', w: 0.05, v: fams <= 1 ? 0 : fams === 2 ? 0.4 : fams === 3 ? 0.7 : 1, note: `${fams || 0} aircraft ${fams === 1 ? 'family' : 'families'}` },
  ];
  const score = Math.round(parts.reduce((s, x) => s + x.w * x.v, 0) * 100);
  const label = score < 14 ? 'Ultra-low-cost' : score < 42 ? 'Low-cost' : score < 62 ? 'Hybrid' : score < 82 ? 'Full-service' : 'Premium full-service';
  return { score, label, parts: parts.map((x) => ({ k: x.k, label: x.label, w: x.w, v: Math.round(x.v * 100) / 100, note: x.note })) };
}
/**
 * What an airline flies, type by type — public knowledge (registrations, ages, lessors and order books are published).
 * [{ model, n, flying (with a timetable), idle, leased, age (average years), oldest, youngest, seats (average), blockDay (hours a day per aircraft flying), onOrder, nextDelivery }]
 */
function fleetDetail(game, a) {
  const t = game.t, y = yearOf(t), by = new Map();
  const row = (m) => by.get(m) || by.set(m, { model: m, n: 0, flying: 0, idle: 0, leased: 0, ageSum: 0, oldest: 0, youngest: 99, seatSum: 0, block: 0, onOrder: 0, nextDelivery: null }).get(m);
  for (const p of a.fleet) {
    const m = ac(p.model); if (!m) continue;
    const r = row(p.model), age = (t - p.builtT) / 12, cfg = p.cfg && typeof p.cfg === 'object' ? p.cfg : resolveCfg(m, a.cfg[p.model] || 'std', y, a.pol.premiumGen || 1);
    r.n++; r.ageSum += age; r.oldest = Math.max(r.oldest, age); r.youngest = Math.min(r.youngest, age); r.seatSum += cfgSeats(cfg);
    if (p.own === 'lease') r.leased++;
    if (hasChain(p)) { r.flying++; r.block += tailStats(a, p).blockDay; } else r.idle++;
  }
  for (const o of a.orders || []) { const r = row(o.model); r.onOrder++; if (r.nextDelivery == null || o.t < r.nextDelivery) r.nextDelivery = o.t; }
  return [...by.values()].map((r) => ({ model: r.model, n: r.n, flying: r.flying, idle: r.idle, leased: r.leased, onOrder: r.onOrder, nextDelivery: r.nextDelivery,
    age: r.n ? Math.round((r.ageSum / r.n) * 10) / 10 : null, oldest: r.n ? Math.round(r.oldest * 10) / 10 : null, youngest: r.n ? Math.round(r.youngest * 10) / 10 : null,
    seats: r.n ? Math.round(r.seatSum / r.n) : null, blockDay: r.flying ? Math.round((r.block / r.flying) * 10) / 10 : null })).sort((p, q) => q.n - p.n || q.onOrder - p.onOrder);
}
/** twelve-month unit figures: cost and revenue per seat-mile, yield, average fare and trip length */
function unitOf(a) {
  const m = a.fin.m.slice(-12), sum = (k) => m.reduce((s, r) => s + (r[k] || 0), 0);
  const asm = sum('asm'), rpm = sum('rpm'), pax = sum('pax'), rev = sum('rev'), net = sum('net'), paxRev = sum('paxRev') + sum('prem'), tax = sum('tax');
  if (!(asm > 0) || !(pax > 0)) return null;
  return { casm: (rev - net - tax) / asm, rasm: rev / asm, yield: rpm > 0 ? paxRev / rpm : 0, fare: paxRev / pax, stage: rpm / pax, lf: rpm / asm, anc: sum('anc') / pax, months: m.length };
}
const publicAirline = (game, a) => {
  const last = a.fin.m.at(-1);
  return {
    id: a.id, name: a.name, code: a.code, icao: a.icao || null, callsign: a.callsign || null, color: a.color, livery: a.livery || null, ctry: a.ctry, home: a.home, archetype: a.archetype, dead: !!a.dead, away: !!a.away,
    idx: Math.round(a.score.idx * 10) / 10, pts: a.score.pts, idxHist: a.score.hist.filter((_, i, h) => i % 3 === (h.length - 1) % 3),
    fleet: a.fleet.length, routes: a.routes.length, pax: last?.pax || 0, rev: last?.rev || 0, net: last?.net || 0, lf: last?.lf || 0, yield: last?.yield || 0, casm: last?.casm || 0, rasm: last?.rasm || 0,
    style: a.dead ? null : (({ score, label }) => ({ score, label }))(styleOf(game, a)), unit: unitOf(a),
    rep: Math.round(a.rep), ontime: a.ontime, alliance: a.alliance, equity: Math.round(a.equity || 0), credit: a.credit?.grade,
    hubs: Object.entries(a.stations).filter(([, s]) => s.type !== 'station').map(([id, s]) => ({ id, type: s.type })),
    members: a.members.map((m) => ({ name: m.name, role: m.role, user: game._viewHost ? m.user : undefined })), ready: !!a.ready,
    milestones: (a.milestones || []).slice(-40), trophies: a.trophies || [], foundedT: a.foundedT,
    net12: a.fin.m.slice(-12).reduce((s, r) => s + r.net, 0), rev12: a.fin.m.slice(-12).reduce((s, r) => s + r.rev, 0),
    map: a.routes.map((r) => [r.a, r.b, Math.round(r.stat?.freq || 0)]),
    fleetBy: Object.entries(a.fleet.reduce((m, p) => { m[p.model] = (m[p.model] || 0) + 1; return m; }, {})), fleetDetail: a.dead ? [] : fleetDetail(game, a),
  };
};

function tailView(game, air, p, t) {
  const m = ac(p.model);
  const legs = legsOf(air, p).map((l) => ({ from: l.from, to: l.to, dep: ((l.dep % DAY) + DAY) % DAY, block: l.block, turn: l.turn, hold: l.hold, day: Math.floor(l.dep / DAY) }));
  const st = tailStats(air, p);
  const cfg = p.cfg && typeof p.cfg === 'object' ? p.cfg : resolveCfg(m, air.cfg[p.model] || 'std', yearOf(t), air.pol.premiumGen || 1);
  return {
    id: p.id, lock: !!p.lock, reg: p.reg, model: p.model, age: Math.round(((t - p.builtT) / 12) * 10) / 10, own: p.own, status: p.status, hush: !!p.hush,
    value: Math.round(aircraftValue(game, p, t)), book: Math.round(p.book || 0), lease: p.own === 'lease' ? { rent: Math.round(p.lease.rent), endT: p.lease.endT, slb: !!p.lease.slb } : null,
    checkT: p.checkT, checkCost: Math.round(heavyCheckCost(m, t)), retireAtCheck: !!p.retireAtCheck, returnAtEnd: !!p.returnAtEnd,
    base: p.base, dep0: p.dep0, depLocal: p.base && p.dep0 != null ? toLocal(p.dep0, ap(p.base)) : null, days: p.days ?? 127, chain: p.chain || [], holds: p.holds || [],
    legs, problem: chainProblem(air, p), blockDay: Math.round(st.blockDay * 10) / 10, cfg, seats: cfgSeats(cfg), cfgLabel: cfgLabel(cfg),
  };
}

export function buildView(game, user) {
  const t = game.t, y = yearOf(t);
  const me = game.airlines.find((a) => !a.dead && a.members.some((m) => m.user === user.id));
  const ev = eventsAt(game, t);
  const W_ = windowOf(game);
  game._viewHost = game.host === user.id;
  const out = {
    game: { id: game.id, rev: game.rev || 0, name: game.name, code: game.code, phase: game.phase, t, date: fmtT(t), t0: game.t0, tEnd: game.tEnd, year: y, settings: { ...game.settings, discord: game.settings.discord ? 'set' : null },
      paused: game.paused, started: !!game.started || game.phase !== 'lobby', nextTickAt: game.nextTickAt, over: game.over, isHost: game.host === user.id, window: W_, docketNext: game.docket.nextT, lastTurnMs: game.lastTurnMs },
    world: { fuel: game.world.fuel, baseRate: baseRate(t), cpi: cpi(t), cycle: game.world.cycle, hUS: game.world.hUS, hCA: game.world.hCA, shareUS: game.world.shareUS || 0, shareCA: game.world.shareCA || 0,
      rm: rmAt(t), refFare1000: refFare(1000, t), events: game.schedule.filter((e) => t >= e.start && t < e.start + e.months && e.kind !== 'info').map((e) => ({ title: e.title, kind: e.kind, left: e.start + e.months - t })),
      caps: [...ev.caps.entries()],
      // airports as they were this month (eras.js), changes announced and still to come, and last month's busiest airports (congest.js)
      apEra: eraOverrides(t), congest: game.congest?.at || {} },
    airlines: game.airlines.map((a) => publicAirline(game, a)),
    news: game.news.slice(-80), chat: game.chat.slice(-100), decades: game.decades, industry: game.industry.filter((_, i, h) => i % 3 === (h.length - 1) % 3),
    eas: Object.values(game.eas.contracts),
    founding: { presets: Object.fromEntries(Object.keys(P.archetypes).map((k) => [k, fleetPresets(k, y)])), late: game.phase !== 'lobby' && t > game.t0 },
    me: null,
  };
  // market
  out.market = {
    used: game.market.used.map((L) => ({ id: L.id, model: L.plane.model, age: Math.round(((t - L.plane.builtT) / 12) * 10) / 10, ask: L.ask, value: Math.round(L.value), checkT: L.plane.checkT, hush: !!L.plane.hush,
      leasable: L.leasable, firmT: L.firmT, expT: L.expT, note: L.note, mine: me ? L.seller === me.id : false, seller: L.seller ? game.airlines.find((a) => a.id === L.seller)?.name : null,
      offers: Object.keys(L.offers || {}).length, myOffer: me ? L.offers?.[me.id] || null : null })),
    catalogue: W.aircraft.filter((m) => !m.convertFrom && y >= m.from - 3 && y <= m.to).map((m) => ({ id: m.id, launch: y < m.from, lead: leadMonths(game, m, t), price: Math.round(orderPrice(game, m, t, 1, y < m.from)), list: Math.round(newPrice(m, t)), des: Math.round(desirability(game, m, t, true) * 100) / 100 })),
    lessorCap: lessorCap(t), leaseRate: me ? leaseRate(game, me, t) : null,
  };
  out.docket = { nextT: game.docket.nextT, lots: game.docket.lots.map((l) => ({ id: l.id, kind: l.kind, ap: l.ap, flag: l.flag, alliance: l.alliance, qty: l.qty, appraised: Math.round(l.appraised), reserve: Math.round(l.reserve), reverse: !!l.reverse, title: l.title, terms: l.terms, closeT: l.closeT, myBid: me ? l.bids[me.id] || null : null })), results: game.docket.results.slice(0, 30) };
  if (!me) return out;
  me.lastSeen = Date.now();
  const ops = computeOps(game, me, ev, t, { noLimits: true });
  const lim = computeOps(game, me, ev, t);
  const coverable = (n) => { if (!n.ap || !/gates at its peak/.test(n.text)) return false; const a = ap(n.ap); const free = gatePool(game, a) - game.airlines.reduce((s2, o) => s2 + (o.dead ? 0 : o.stations[n.ap]?.gates || 0), 0); return (ops.gatesNeed[n.ap] || 0) - (me.stations[n.ap]?.gates || 0) <= free; };
  lim.notes = lim.notes.filter((n) => !coverable(n));
  const alerts = lim.notes.map((n) => ({ text: n.text, go: n.ap ? (/slot|rights/.test(n.text) ? ['industry', 'docket'] : ['schedule', n.ap]) : /timetable|cannot be flown/.test(n.text) ? ['network'] : /out of service/.test(n.text) ? ['fleet'] : null }));
  for (const p of me.fleet) if (p.checkT <= t && p.status === 'active' && !p.retireAtCheck && (p.chain || []).length && !coverFor(me, p, ops.idle, t)) alerts.push({ text: `${p.reg} (${ac(p.model).name}) goes into heavy check when this month runs and no spare of its type or a sister type is free: its flights will be cancelled for the month unless you free up a spare or move its timetable to another aircraft.`, go: ['fleet', 'aircraft', p.id] });
  const last = me.fin.m.at(-1);
  const describe = (airId, side) => { const o = game.airlines.find((a) => a.id === airId); return { planes: (side.planes || []).map((id) => { const p = o?.fleet.find((q) => q.id === id); return p ? { id, reg: p.reg, model: p.model, age: Math.round((t - p.builtT) / 12) } : { id }; }), routes: (side.routes || []).map((id) => { const r = o?.routes.find((q) => q.id === id); return r ? { id, a: r.a, b: r.b } : { id }; }) }; };
  out.trades = game.trades.filter((x) => x.from === me.id || x.to === me.id || (x.status === 'review' && game.host === user.id)).slice(-30).map((x) => ({ ...x, fromName: game.airlines.find((a) => a.id === x.from)?.name, toName: game.airlines.find((a) => a.id === x.to)?.name, giveInfo: describe(x.from, x.give), getInfo: describe(x.to, x.get) }));
  // what each rival could put into a deal (owned aircraft, routes, scarce holdings): public, as in real life
  out.tradables = Object.fromEntries(game.airlines.filter((a) => !a.dead && a.id !== me.id).map((a) => [a.id, { planes: a.fleet.filter((p) => p.own === 'own').map((p) => ({ id: p.id, reg: p.reg, model: p.model, age: Math.round((t - p.builtT) / 12), value: Math.round(aircraftValue(game, p, t)) })), routes: a.routes.map((r) => ({ id: r.id, a: r.a, b: r.b, freq: Math.round(r.stat?.freq || 0) })), slots: a.slots, rights: a.ctry === me.ctry ? a.rights : {}, gates: Object.fromEntries(Object.entries(a.stations).filter(([, st]) => st.gates > 0).map(([id, st]) => [id, st.gates])) }]));
  const stations = {};
  for (const [id, st] of Object.entries(me.stations)) {
    const a = ap(id), con = isConstrained(a);
    stations[id] = { ...st, need: ops.gatesNeed[id] || 0, deps: Math.round((ops.deps.raw[id] || 0) * 10) / 10, constrained: con, pool: con ? gatePool(game, a) : null,
      poolFree: con ? gatePool(game, a) - game.airlines.reduce((s, o) => s + (o.dead ? 0 : o.stations[id]?.gates || 0), 0) : null,
      slotControlled: (a.ctry === 'US' || a.ctry === 'CA') && slotControlled(a, t), slots: me.slots[id] || 0, rights: me.rights[id] || 0, needsRights: a.ctry !== me.ctry && needsRights(me.ctry, a, t), loungeFit: loungeFit(st) };
  }
  const labor = {};
  for (const k of ['pilots', 'staff']) {
    const g = me.labor[k]; const rr = g.union ? requiredRaise(game, me, k, { term: 48, ps: g.ps || 0 }) : null;
    labor[k] = { ...g, mood: undefined, label: GROUPS[k], ask: g.union ? unionAsk(game, me, k) : null, open: g.open > 0 || (g.union && t >= g.endT), openMonths: g.open || 0 };
  }
  out.me = {
    id: me.id, divPaid: Math.round(me.divPaid || 0), divKeep: (() => { const l = me.fin.m.slice(-12); return Math.round(Math.max(5e6 * cpi(t), (l.reduce((s, m) => s + (m.rev - m.net), 0) / Math.max(1, l.length)) * 4)); })(), name: me.name, code: me.code, icao: me.icao || null, callsign: me.callsign || null, color: me.color, livery: me.livery || null, ctry: me.ctry, home: me.home, archetype: me.archetype, preset: me.preset, foundedT: me.foundedT, invite: me.invite,
    role: me.members.find((m) => m.user === user.id)?.role, members: me.members,
    cash: Math.round(me.cash), revolver: me.revolver, loans: me.loans.map((l) => ({ ...l, principal: Math.round(l.principal), pay: Math.round(l.pay) })), debt: Math.round(totalDebt(me)), deposits: Math.round(me.deposits || 0),
    shares: me.shares, equity: Math.round(me.equity || me.stake0), mark: Math.round(markEquity(game, me)), price: me.price, credit: me.credit, issuedThisYear: me.issuedThisYear || 0,
    score: { idx: me.score.idx, pts: me.score.pts, hist: me.score.hist }, stake0: me.stake0,
    pol: me.pol, cfg: me.cfg, service: serviceScore(me), hasLounge: hasLounge(me), style: styleOf(game, me), unit: unitOf(me),
    feeInfo: { norms: Object.fromEntries(Object.entries(FEES).map(([k, f]) => [k, Math.round(f.norm(t) * 10) / 10])), era: bagEra(t), perPax: Math.round(feeRevenue(me) * 100) / 100 },
    fleet: me.fleet.map((p) => tailView(game, me, p, t)), orders: me.orders, standing: me.standing,
    routes: me.routes.map((r) => ({ id: r.id, subsidy: (() => { const c = game.eas.contracts[r.a]?.holder === me.id ? game.eas.contracts[r.a] : game.eas.contracts[r.b]?.holder === me.id ? game.eas.contracts[r.b] : null; return c && t >= c.startT && t < c.endT ? Math.round(c.subsidy) : 0; })(), a: r.a, b: r.b, d: Math.round(r.d || 0), reg: r.reg || [], pL: r.pL, pB: r.pB, auto: r.auto, lfRule: r.lfRule !== false, openT: r.openT, stat: r.stat, hist: r.hist, rightsAt: r.rightsAt || null, bounds: fareBounds(me.ctry, r.a, r.b, t) })),
    stations, slots: me.slots, rights: me.rights, founding: me.founding && (game.phase === 'lobby' || t <= me.founding.untilT) ? me.founding : null,
    labor, rep: me.rep, ontime: me.ontime, completion: me.completion, util: ops.util, spares: ops.spares, nTails: ops.nTails,
    ffp: me.ffp, card: me.card, cardOffers: cardOffers(game, me), alliance: me.alliance, allianceLock: me.allianceLock || null, codeshares: me.codeshares, csOut: me.csOut || [], csIn: game.airlines.filter((a) => !a.dead && (a.csOut || []).includes(me.id)).map((a) => a.id),
    fin: me.fin.m.slice(-120), finLen: me.fin.m.length, lossCarry: Math.round(me.fin.lossCarry || 0),
    inbox: me.inbox.slice(-120), log: me.log.slice(-80), decisions: me.decisions, strike: me.strike, bankrupt: me.bankrupt, insolvent: me.insolvent || 0, growth: me.growth, away: !!me.away, holiday: !!me.holiday, ready: !!me.ready,
    notes: lim.notes.map((n) => n.text), alerts, spareTarget: me.spareTarget || {}, webhook: me.webhook ? 'set' : null, alignUndo: me.alignUndo ? { ap: me.alignUndo.ap, t: me.alignUndo.t } : null, draftUndo: me.draftUndo ? { hub: me.draftUndo.hub, n: me.draftUndo.n } : null, regionalAdds: me.regionalAdds || 0, groundedType: me.groundedType || null,
    connWeek: Math.round([...ops.conn.values()].reduce((s, m) => s + [...m.values()].reduce((x, e) => x + e.raw, 0), 0) * 7), depsWeek: Math.round(Object.values(ops.deps.raw).reduce((s, x) => s + x, 0) * 7),
  };
  return out;
}

/** timetable picture of one station for the schedule screen */
export function hubView(game, air, apId) {
  const t = game.t, a = ap(apId); const st = air.stations[apId];
  if (!a || !st) return null;
  const ops = computeOps(game, air, eventsAt(game, t), t, { noLimits: true });
  const fl = ops.flights.filter((f) => f.from === apId || f.to === apId).map((f) => ({ dir: f.to === apId ? 'arr' : 'dep', other: f.to === apId ? f.from : f.to, t: toLocal(f.to === apId ? f.arr % DAY : f.dep, a), w: f.w, model: f.model, planeId: f.planeId, reg: !!f.reg }));
  // gates in use in 5-minute buckets (local time)
  const buckets = new Array(288).fill(0), parked = new Array(288).fill(0);
  const G = P.gateDwell;
  const mark = (arr, s, e, w) => { for (let x = Math.floor(s / 5); x < Math.ceil(e / 5); x++) arr[((x % 288) + 288) % 288] += w; };
  for (const p of air.fleet) {
    if (!hasChain(p) || chainProblem(air, p)) continue;
    const legs = legsOf(air, p), w = ac(p.model).cat === 'WB' ? P.wideGateUse : 1;
    for (let i = 0; i < legs.length; i++) {
      const l = legs[i]; if (l.to !== apId) continue;
      const until = legs[i + 1] ? legs[i + 1].dep : legs[0].dep + DAY;
      const s = toLocal(l.arr % DAY, a), dur = until - l.arr;
      if (dur <= G * 2 + 20) mark(buckets, s, s + dur, w); else { mark(buckets, s, s + G, w); mark(buckets, s + dur - G, s + dur, w); mark(parked, s + G, s + dur - G, w); }
    }
  }
  for (const f of ops.flights) if (f.reg) { if (f.to === apId) { const s = toLocal(f.arr % DAY, a); mark(buckets, s, s + 25, P.regionalGateUse); } if (f.from === apId) { const s = toLocal(f.dep, a); mark(buckets, s - 25, s, P.regionalGateUse); } }
  const conn = ops.conn.get(a.idx);
  const flows = conn ? [...conn.entries()].map(([k, e]) => { const [x, y] = k.split('|').map(Number); return { from: W.airports[x].id, to: W.airports[y].id, n: Math.round(e.n * 10) / 10, lay: Math.round(e.lay * 10) / 10 }; }).sort((x, y) => y.n - x.n) : [];
  return { ap: apId, type: st.type, bankT: st.bankT || [], perSlot: st.perSlot || 2, window: st.window || 40, flights: fl, gatesUse: buckets.map((x) => Math.round(x * 10) / 10), parked: parked.map((x) => Math.round(x * 10) / 10),
    runway: (() => { const cap = runwayCap(game, apId), mine = peakHourOf(ops.flights, apId), all = game.congest?.at?.[apId]; return { cap: Math.round(cap * 10) / 10, capAll: apAt(apId, t).cap, mine: Math.round(mine.peak * 10) / 10, mineAt: toLocal(mine.at, a), all: all ? all.peak : Math.round(mine.peak * 10) / 10, allAt: all ? toLocal(all.at, a) : toLocal(mine.at, a), delay: all ? all.delay : delayAt(mine.peak / cap), free: P.congest.free }; })(),
    peak: ops.gatesNeed[apId] || 0, gates: st.gates || 0, constrained: isConstrained(a), connDay: Math.round(flows.reduce((s, f) => s + f.n, 0)), pairs: flows.length, flows: flows.slice(0, 60), mct: P.mct[st.type === 'hub' ? 'hub' : 'focus'], tz: tzOf(a) };
}

/** public facts about an airport */
export function airportInfo(game, apId, viewer) {
  const a = ap(apId); if (!a) return null; const t = game.t;
  const con = isConstrained(a), slot = (a.ctry === 'US' || a.ctry === 'CA') && slotControlled(a, t);
  const holders = game.airlines.filter((o) => !o.dead && o.stations[apId]).map((o) => ({ id: o.id, name: o.name, color: o.color, type: o.stations[apId].type, gates: con ? o.stations[apId].gates || 0 : o.stations[apId].need || 0, deps: o.stations[apId].deps || 0, slots: o.slots[apId] || 0, rights: o.rights[apId] || 0, lounge: o.stations[apId].lounge || 0 }));
  const flags = {}; for (const c of ['US', 'CA']) if (a.ctry !== c) flags[c] = { needs: needsRights(c, a, t), supply: needsRights(c, a, t) ? rightsSupply(game, a, c, t) : null };
  const busy = game.congest?.at?.[apId] || null;
  return { id: apId, era: apAt(apId, t).name, runway: { cap: Math.round(runwayCap(game, apId) * 10) / 10, capAll: apAt(apId, t).cap, busy, delay: busy ? busy.delay : 0 }, changes: eraChanges(apId, t), constrained: con, pool: con ? gatePool(game, a) : null, slotControlled: slot, slotPool: slot ? slotPool(game, a) : null, slotsHeld: slot ? slotsHeld(game, apId) : null, holders, rights: flags, capScale: capScaleOf(game, a),
    eas: a.eas ? game.eas.contracts[apId] || null : null, metroOd: W.metros[a.metroIdx].od, metroAirports: W.metros[a.metroIdx].airports.map((i) => W.airports[i].id) };
}

export function cabinInfo(game, air, modelId) {
  const m = ac(modelId); if (!m) return null; const y = yearOf(game.t), gen = air?.pol.premiumGen || 1;
  return { model: modelId, area: floorArea(m), seatArea: seatArea(m, gen), presets: cabinPresets(m, y, gen).map((p) => ({ ...p, seats: cfgSeats(p.cfg), text: cfgLabel(p.cfg) })), current: air ? resolveCfg(m, air.cfg[modelId] || 'std', y, gen) : null };
}
