// Game and airline creation.
import { W, ap, ac, cpi, marketDemand, fuelBase, HIST, refFare, metroGrowth, distance, WORLD_SIG } from './world.js';
import { P } from './params.js';
import { clamp, tOf, yearOf, rngInt, rngRange, hashStr, fmtT } from './util.js';
import { buildSchedule } from './events.js';
import { makePlane, refreshMarket, nid, tailNumber } from './market.js';
import { aircraftValue, equityValue, updateCredit, loanPayment, leaseRate } from './econ.js';
import { seatsFor } from './cabins.js';
import { routeLegal, aircraftFits, slotControlled, needsRights } from './rules.js';
import { isConstrained, gatePool, gatesHeldByOthers, slotPool, slotsHeld, syncRoutes } from './ops.js';
import { simAll } from './advisor.js';
import { WEEKS } from './demand.js';
import { addRoundTrip, removeRoundTrip, hasChain, pairFlights, pairKey, defaultBanks, alignToBanks, tzOf, tzLegacy } from './sched.js';
import { ARCH_POLICY } from './policy.js';
import { windowOf } from './labor.js';

export const SCHEMA = 3;

export function newGame(opts, host) {
  const s = {
    startYear: clamp(Number(opts.startYear) || 1981, 1981, 2025), endYear: clamp(Number(opts.endYear) || 2031, 1985, 2031),
    eventMode: ['echoes', 'historical', 'calm'].includes(opts.eventMode) ? opts.eventMode : 'echoes',
    turnMode: opts.turnMode === 'clock' ? 'clock' : 'manual', tickMinutes: clamp(Number(opts.tickMinutes) || 120, 1, 1440),
    window: opts.window ? clamp(Math.round(Number(opts.window)), 1, 24) : null,
    earlyAdvance: !!opts.earlyAdvance, anyoneEndsTurn: opts.anyoneEndsTurn !== false, lateJoin: opts.lateJoin !== false,
    tradeGuard: !!opts.tradeGuard, worldSize: opts.worldSize ? clamp(Number(opts.worldSize), 0.2, 1) : null,
    discord: typeof opts.discord === 'string' && /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(opts.discord) ? opts.discord : null,
  };
  if (s.endYear <= s.startYear) s.endYear = Math.min(2031, s.startYear + 10);
  const seed = hashStr(`${opts.name}|${opts.seed ?? Date.now()}|${opts.seed ?? Math.random()}`);
  const t0 = tOf(s.startYear, 0);
  const game = {
    v: SCHEMA, id: opts.id, name: String(opts.name || 'Bravo Airways').slice(0, 40), code: opts.code, host: host.id, createdAt: Date.now(),
    settings: s, phase: 'lobby', t: t0, t0, tEnd: tOf(s.endYear, 11), seed, seq: 0, paused: false, nextTickAt: null, over: false,
    airlines: [], roi: {}, poolHW: {}, worldSig: WORLD_SIG, tzVer: 2,
    world: { fuelNoise: 1, fuel: fuelBase(t0), cycle: 1, hUS: P.hUS(1), hCA: P.hCA(1), capUS: P.capScale(1), capCA: P.capScale(1), nUS: 1, nCA: 1, dump: {} },
    market: { used: [] }, docket: { lots: [], results: [] }, eas: { contracts: {} }, trades: [],
    news: [], chat: [], decades: [], industry: [], rightsIssued: {},
  };
  game.schedule = buildSchedule(game);
  game.dumpShift = {};
  if (s.eventMode === 'echoes') { const r = { seed: seed ^ 0xd00d }; for (const d of HIST.USED_DUMPS) game.dumpShift[d.ym] = rngInt(r, -12, 12); }
  refreshMarket(game, t0);
  for (const L of game.market.used) L.firmT = t0; // founding market: the first listings resolve in month one
  game.news.push({ t: t0, kind: 'info', title: `Welcome to ${fmtT(t0)}`, text: s.startYear <= 1982
    ? 'The Airline Deregulation Act is three years old. Routes are free, fares nearly so, fuel costs a dollar a gallon and money costs 16%. Good luck.'
    : 'A new airline era begins.' });
  return game;
}

/** world size follows the number of active airlines per flag; after the start it moves at most 0.25 airline per year */
export function recalcWorldSize(game, smooth = false) {
  const act = game.airlines.filter((a) => !a.dead && !a.wound);
  const tgtUS = Math.max(1, act.filter((a) => a.ctry === 'US').length), tgtCA = Math.max(1, act.filter((a) => a.ctry === 'CA').length);
  const w = game.world;
  const step = (cur, tgt) => (smooth ? cur + clamp(tgt - cur, -0.25, 0.25) : tgt);
  w.nUS = step(w.nUS ?? 1, tgtUS); w.nCA = step(w.nCA ?? 1, tgtCA);
  const fixed = game.settings.worldSize;
  if (!smooth || fixed) { w.hUS = fixed ?? P.hUS(w.nUS); w.hCA = fixed ?? P.hCA(w.nCA); }
  w.capUS = fixed ?? P.capScale(w.nUS); w.capCA = fixed ?? P.capScale(w.nCA);
}

// ---------- founding ----------
/** starting-fleet presets available for an archetype in a given year */
export function fleetPresets(arch, y) {
  if (y <= 1983) return P.fleetPresets[arch];
  const pick = (cat, lo, hi, minAge) => {
    let best = null;
    for (const m of W.aircraft) {
      if (m.cat !== cat || m.seats < lo || m.seats > hi || m.from > y - minAge || m.to < y - 14) continue;
      if (!best || m.from > best.from) best = m;
    }
    return best?.id;
  };
  const mk = (id, label, blurb, age, k) => {
    const nb = pick('NB', 125, 195, age), small = pick('NB', 85, 135, age) || nb, wb = pick('WB', 200, 310, age);
    const f = arch === 'trunk' ? [[nb, Math.round(9 * k), age, age + 8], [small, Math.round(4 * k), age, age + 9], [wb, Math.round(3 * k), age, age + 8]]
      : arch === 'local' ? [[small, Math.round(5 * k), age, age + 9], [nb, Math.round(3 * k), age, age + 7]] : [[small, Math.max(3, Math.round(3.6 * k)), age + 2, age + 8]];
    const merged = {}; for (const [m, n, a, b] of f) if (m) { merged[m] = merged[m] || [m, 0, a, b]; merged[m][1] += n; }
    return { id, label, blurb, fleet: Object.values(merged) };
  };
  return [mk('young', 'Brand-new, smallest fleet', 'A handful of factory-fresh aircraft of the newest types, and the debt that comes with them.', 0, 0.6),
    mk('modern', 'Younger, smaller fleet', 'Fewer aircraft, but recent types.', 3, 0.8), mk('mature', 'Older, larger fleet', 'More aircraft of the previous generation.', 9, 1.1),
    mk('veteran', 'Elderly, largest fleet', 'The most aircraft, all of them old: cheap to own, dear to fly and due for replacement.', 14, 1.35)].filter((p) => p.fleet.length);
}

const baseLabor = (wage, union, t, offset) => ({ wage, morale: 60, endT: t + 18 + offset, open: 0, cooling: 0, union, prod: 0, prodSteps: 0, hold: false });
/** ICAO three-letter designator and radio callsign: taken from the player if valid and free, otherwise derived from the name */
export function airlineIdent(game, name, code, icaoIn, callsignIn, self = null) {
  const taken = new Set(game.airlines.filter((a) => !a.dead && a !== self).map((a) => a.icao));
  let icao = String(icaoIn || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
  if (icao.length === 3 && taken.has(icao)) throw new Error(`Another airline already uses the ICAO code ${icao}.`);
  if (icao.length !== 3) {
    const letters = name.toUpperCase().replace(/[^A-Z ]/g, ''), words = letters.split(/\s+/).filter(Boolean);
    const cands = [words.map((w) => w[0]).join('').slice(0, 3), (words[0] || '').slice(0, 3), (words[0] || '').slice(0, 2) + (words[1]?.[0] || 'A'), code + 'A', code + 'X'];
    icao = cands.find((c) => /^[A-Z]{3}$/.test(c) && !taken.has(c)) || '';
    for (let i = 0; !icao && i < 26; i++) { const c = (letters.replace(/ /g, '').slice(0, 2) || 'BA') + String.fromCharCode(65 + i); if (/^[A-Z]{3}$/.test(c) && !taken.has(c)) icao = c; }
  }
  let callsign = String(callsignIn || '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim().slice(0, 18);
  if (callsign.length < 2) callsign = name.toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\b(AIRLINES?|AIRWAYS|AIR|EXPRESS|AVIATION)\b/g, '').trim().split(/\s+/).slice(0, 2).join(' ') || name.toUpperCase().slice(0, 18);
  return { icao, callsign };
}

const HEX6 = /^#[0-9a-fA-F]{6}$/, LIVERY_ID = /^[a-z0-9]{1,12}$/;
/**
 * The livery beyond the base colour: { pat (tail design), sym (tail symbol), body (fuselage paint), c2 (trim colour), c3 (symbol and lettering colour), tag (false = no code on the fin) }.
 * The designs are the client's: the server keeps well-formed ids and colours and drops the rest. Fields left out are drawn from the airline's code, as every fin was before.
 */
export function cleanLivery(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const out = {};
  for (const k of ['pat', 'sym', 'body']) if (typeof o[k] === 'string' && LIVERY_ID.test(o[k])) out[k] = o[k];
  for (const k of ['c2', 'c3']) if (typeof o[k] === 'string' && HEX6.test(o[k])) out[k] = o[k].toLowerCase();
  if (o.tag === false) out.tag = false;
  return Object.keys(out).length ? out : null;
}

/** how well a city carries a full-service trunk carrier: the 1981 size of its market, weighted to business travel (shown to founders: a trunk in a small or holiday market loses money) */
export function trunkFit(home) {
  const m = W.metros[home.metroIdx];
  // holiday traffic counts for little (its fares do not carry a trunk's costs); Canada has fewer rivals; a slot-controlled home caps what can be flown
  const score = m.od * metroGrowth(m, 0) * (0.4 + m.biz) * Math.max(0, 1 - 1.1 * m.leis) * (home.ctry === 'CA' ? 1.5 : 1);
  const slots = !!home.slot;
  const fit = score >= 6 && !slots ? 'strong' : score >= 4 ? 'fair' : 'hard';
  return { score, fit, why: fit === 'strong' ? null : slots && score >= 6 ? 'slots' : m.leis >= 0.55 ? 'leisure' : 'small' };
}

/** the same question for all three kinds of airline: { trunk, local, startup } each 'strong' | 'fair' | 'hard', with a reason for anything short of strong */
export function startFit(home) {
  const m = W.metros[home.metroIdx], size = m.od * metroGrowth(m, 0), slots = !!home.slot;
  const tf = trunkFit(home);
  const grade = (score, hi, lo) => (score >= hi && !slots ? 'strong' : score >= lo ? 'fair' : 'hard');
  const local = grade(size * (0.6 + 0.4 * m.biz) * (home.ctry === 'CA' ? 1.5 : 1), 2.2, 0.9), startup = grade(size * (home.ctry === 'CA' ? 1.5 : 1), 1.6, 0.6);
  const why = (g) => (g === 'strong' ? null : slots ? 'slots' : 'small');
  return { trunk: tf.fit, trunkWhy: tf.why, local, localWhy: why(local), startup, startupWhy: why(startup) };
}

/** Founding creates the company and its aircraft. Hubs, routes and timetables are the player's to build. */
export function foundAirline(game, user, o) {
  const t = game.t, y = yearOf(t);
  const late = game.phase !== 'lobby' && t > game.t0;
  // late joiners may come in as a startup or a small local-service carrier (never a trunk)
  const arch = late ? (o.archetype === 'local' ? 'local' : 'startup') : P.archetypes[o.archetype] ? o.archetype : 'startup';
  const A = P.archetypes[arch];
  const presets = fleetPresets(arch, y);
  const preset = presets.find((p) => p.id === o.preset) || presets[0];
  const home = ap(o.home);
  const ctry = o.ctry === 'CA' ? 'CA' : 'US';
  if (!home || home.ctry !== ctry || home.eas) throw new Error('Pick a headquarters city in your own country (not an Essential Air Service community).');
  const name = String(o.name || '').trim().slice(0, 28), code = String(o.code || '').trim().toUpperCase().slice(0, 2);
  if (name.length < 2 || !/^[A-Z0-9]{2}$/.test(code)) throw new Error('Give the airline a name and a 2-character code.');
  if (game.airlines.some((a) => !a.dead && (a.code === code || a.name.toLowerCase() === name.toLowerCase()))) throw new Error('Another airline already uses that name or code.');
  const ident = airlineIdent(game, name, code, o.icao, o.callsign);
  const nAct = game.airlines.filter((a) => !a.dead).length + 1;
  const bigN = nAct > 10 ? 10 / nAct : 1;
  const flagScale = bigN; // Canadian and US airlines start with the same package (fleet, cash, credit, gates)
  // the headquarters city never changes the size of the starting package: a smaller city is a harder market, not a smaller airline
  const fleetScale = flagScale;
  const scale = cpi(t) / cpi(0);
  const air = {
    id: nid(game, 'a'), name, code, icao: ident.icao, callsign: ident.callsign, color: HEX6.test(o.color || '') ? o.color : '#2a78d6', livery: cleanLivery(o.livery), ctry, home: home.id, archetype: arch, preset: preset.id, foundedT: t,
    members: [{ user: user.id, name: user.name, role: 'owner' }], invite: Math.random().toString(36).slice(2, 8).toUpperCase(),
    cash: 0, revolver: { limit: 0, drawn: 0, base: 0 }, loans: [], deposits: 0,
    shares: { total: 1e6, founders: 1e6 }, issuedThisYear: 0,
    pol: { ...JSON.parse(JSON.stringify(ARCH_POLICY[arch])), bagFee: 0, maintPct: 1, ffpPct: 0, premiumGen: 1,
      profitShare: 0, hedge: null, regionalOwned: false,
      deputies: { pricing: true, lfRule: true, leaseRenew: true, growth: null, fleet: true, solvency: true, renew: null } },
    cfg: {}, fleet: [], orders: [], routes: [], stations: {}, slots: {}, rights: {}, standing: [],
    labor: { pilots: { ...baseLabor(A.wage, A.union, t, 0), scope: A.union ? 0 : 3 }, staff: baseLabor(A.wage, A.union, t, 9) },
    rep: A.rep, ontime: 0.8, completion: 0.985, metroShare: {},
    ffp: { since: null }, card: null, alliance: null, codeshares: [],
    fin: { m: [], lossCarry: 0, gain: 0, oneTime: 0 }, inbox: [], log: [], decisions: [],
    restructure: null, bankrupt: null, strike: null, ready: false, hold: false, lastSeen: Date.now(), lastActT: t, away: false,
    growth: { asm12: [] }, regionalAdds: 0, stake0: 1, late, score: { idx: 100, pts: 0, decadeStart: 100, hist: [] }, credit: { score: 55, grade: 'BB', spread: 0.0415, lev: 5 },
  };
  game.airlines.push(air);
  recalcWorldSize(game, game.phase !== 'lobby');

  // capital (nominal dollars of the founding year)
  let cash = A.cash * scale * (arch === 'startup' ? bigN : flagScale);
  if (late) {
    const eq = game.airlines.filter((a) => a !== air && !a.dead).map((a) => equityValue(game, a));
    if (eq.length) cash = Math.max(cash, 0.5 * Math.min(...eq));
  }
  air.cash = cash;
  air.revolver.base = A.revolver * scale * (arch === 'startup' ? 1 : flagScale); air.revolver.limit = air.revolver.base;

  for (const [model, n0, ageLo, ageHi] of preset.fleet) {
    const n = arch === 'startup' ? n0 : Math.max(2, Math.round(n0 * fleetScale));
    for (let i = 0; i < n; i++) {
      const p = makePlane(game, model, t - Math.round(rngRange(game, ageLo, ageHi) * 12), t);
      p.reg = tailNumber(game, air);
      const v = aircraftValue(game, p, t);
      if (arch === 'startup') { p.own = 'lease'; const rent = v * leaseRate(game, air, t); p.lease = { rent, endT: t + 60, deposit: rent * 3, value0: v }; air.deposits += rent * 3; }
      else p.book = v;
      air.fleet.push(p);
    }
    air.cfg[model] = arch === 'startup' ? 'dense' : arch === 'trunk' && ac(model).cat === 'WB' ? 'three' : 'std';
  }
  // founding allowances: scarce assets for the first network are granted on request while the allowance lasts
  air.founding = { untilT: t + Math.max(3, windowOf(game)), gates: Math.round(A.gates * 1.6 * (arch === 'startup' ? 1 : flagScale)), slots: arch === 'startup' ? 18 : arch === 'trunk' ? 60 : 40, slotsPerAirport: arch === 'startup' ? 12 : arch === 'trunk' ? 44 : 32, rights: ctry === 'CA' ? (arch === 'trunk' ? 8 : arch === 'local' ? 4 : 1) : arch === 'trunk' ? 2 : 0, established: arch !== 'startup' };

  if (arch !== 'startup') {
    const fleetValue = air.fleet.reduce((s, p) => s + p.book, 0);
    const lev = ctry === 'CA' ? 0.55 : arch === 'trunk' ? 0.85 : 0.8;
    const debt = arch === 'trunk' ? Math.min(110e6 * scale * fleetScale, fleetValue * lev) : Math.min(32e6 * scale * flagScale, fleetValue * lev);
    const l = { id: nid(game, 'l'), kind: 'legacy', principal: debt, rate: A.debtRate, months: 180, startT: t };
    l.pay = loanPayment(debt, l.rate, l.months); air.loans.push(l);
  }
  updateCredit(game, air);
  air.stake0 = equityValue(game, air);
  if (late) { // late joiners and restarts enter the index at half the weakest survivor's level
    const others = game.airlines.filter((a) => a !== air && !a.dead).map((a) => a.score.idx);
    const prior = game.airlines.filter((a) => a.dead && a.members.some((m) => m.user === user.id)).map((a) => a.score.lastIdx || 0);
    const entry = others.length ? Math.max(...prior, 0.5 * Math.min(...others)) : 100;
    air.stake0 = air.stake0 * (100 / Math.max(1, entry)); air.score.idx = entry; air.score.decadeStart = entry;
  }
  air.log.push({ t, who: user.name, text: `Founded ${name} (${preset.label}).` });
  game.news.push({ t, kind: 'airline', title: `${name} takes off`, text: `${name} (${code}), a ${ctry === 'US' ? 'US' : 'Canadian'} ${A.label.toLowerCase()}, is headquartered in ${home.city}.` });
  return air;
}

/**
 * Founding allowance: while it lasts, slots, rights and gates the timetable needs are granted on the spot (subject to the pools).
 * Called after timetable edits. Returns a list of what was granted.
 */
export function grantFounding(game, air, ops) {
  const f = air.founding, t = game.t, got = [];
  if (!f || (game.phase !== 'lobby' && t > f.untilT)) return got;
  for (const apId of Object.keys(ops.deps.raw)) {
    const a = ap(apId), st = air.stations[apId];
    if ((a.ctry === 'US' || a.ctry === 'CA') && slotControlled(a, t)) {
      const need = Math.ceil(ops.deps.raw[apId] - 1e-6), have = air.slots[apId] || 0;
      const free = slotPool(game, a) - slotsHeld(game, apId);
      const n = Math.max(0, Math.min(need - have, f.slots, free, (f.slotsPerAirport || 24) - have));
      if (n > 0) { air.slots[apId] = have + n; f.slots -= n; got.push(`${n} slots at ${apId}`); }
    }
    if (a.ctry !== air.ctry && needsRights(air.ctry, a, t)) {
      const need = Math.ceil(ops.deps.raw[apId] - 1e-6), have = air.rights[apId] || 0;
      const n = Math.max(0, Math.min(need - have, f.rights));
      if (n > 0) { air.rights[apId] = have + n; f.rights -= n; const k = `${apId}|${air.ctry}`; game.rightsIssued[k] = (game.rightsIssued[k] || 0) + n; got.push(`${n} daily rights to ${apId}`); }
    }
  }
  return got;
}

/**
 * Optional helper (the player asks for it): draft routes from one hub using idle aircraft, then tune frequencies
 * with the real demand model. Everything it creates can be edited or undone tail by tail.
 */
export function draftNetwork(game, air, hubId, maxNew = 99) {
  const t = game.t, home = ap(hubId);
  if (!home) return 0;
  if (!air.stations[hubId]) air.stations[hubId] = { type: air.archetype === 'startup' ? 'focus' : 'hub', gates: 0, since: t };
  const st = air.stations[hubId];
  const isHub = st.type === 'hub';
  const before = air.routes.length;
  const idleModels = () => [...new Set(air.fleet.filter((p) => p.status === 'active').map((p) => p.model))].map((id) => ac(id)).sort((a, b) => a.seats - b.seats);
  const served = new Set(air.routes.filter((r) => r.a === hubId || r.b === hubId).map((r) => (r.a === hubId ? r.b : r.a)));
  const cands = [];
  for (const dst of W.airports) {
    if (dst.id === hubId || dst.metroIdx === home.metroIdx || dst.eas || dst.rwy < 2 || served.has(dst.id)) continue;
    const leg = routeLegal(air.ctry, hubId, dst.id, t);
    if (!leg.ok) continue;
    if (leg.rightsAt && (air.rights[leg.rightsAt] || 0) < 1 && !(air.founding?.rights > 0)) continue;
    const [b, l] = marketDemand(home.metroIdx, dst.metroIdx, t);
    const m = W.metros[dst.metroIdx];
    const local = (b + l) * (dst.od / m.od) ** 0.7;
    // connecting feed: a hub draws on the whole of a domestic spoke city, but only a little of a foreign one (it can carry those travellers to home-country points only)
    const feed = isHub ? (dst.od * 1e6 * metroGrowth(m, t) / 12) * 0.02 * (dst.ctry === air.ctry ? 1 : 0.3) : 0;
    cands.push({ dst, d: leg.d, local, feed, score: ((local * 0.25 + feed) * refFare(leg.d, t)) / Math.pow(leg.d / 460 + 0.9, 0.7), rightsAt: leg.rightsAt });
  }
  cands.sort((a, b) => b.score - a.score);
  const idleCount = () => air.fleet.filter((p) => p.status === 'active' && !hasChain(p)).length;
  const keepSpare = Math.max(0, Math.round(air.fleet.length * 0.03));
  const mine = (r) => r._draft;
  // hold back a spare or two, then keep adding routes while any aircraft still has room in its day
  const held = air.fleet.filter((p) => p.status === 'active' && !hasChain(p)).slice(0, keepSpare); for (const p of held) p.status = 'reserve';
  let ci = 0, misses = 0;
  // traffic rights are counted in daily flights: never draft more foreign departures than the airline may fly
  // rights and slots are counted per airport: what the airline holds there, less what its timetable already uses, plus what the founding allowance can still grant
  const depsAt = {}; for (const p of air.fleet) { if (!hasChain(p)) continue; let prev = p.base; for (const s of p.chain) { depsAt[prev] = (depsAt[prev] || 0) + 1; prev = s; } }
  const fOpen = !!air.founding && (game.phase === 'lobby' || t <= air.founding.untilT);
  let fRights = fOpen ? air.founding.rights || 0 : 0, fSlots = fOpen ? air.founding.slots || 0 : 0;
  const slotAp = (id) => { const a = ap(id); return (a.ctry === 'US' || a.ctry === 'CA') && slotControlled(a, t); };
  const rightsRoom = (id) => Math.max(0, (air.rights[id] || 0) - (depsAt[id] || 0)) + fRights;
  const slotRoom = (id) => { if (!slotAp(id)) return 99; const have = air.slots[id] || 0; const grant = fOpen ? Math.max(0, Math.min(fSlots, (air.founding.slotsPerAirport || 24) - have, slotPool(game, ap(id)) - slotsHeld(game, id))) : 0; return Math.max(0, have + grant - (depsAt[id] || 0)); };
  /** n daily round trips added to (or, negative, taken off) a route: move the per-airport counts and the founding pools */
  const book = (r, n) => { for (const id of [r.a, r.b]) { const was = depsAt[id] || 0, now = Math.max(0, was + n); depsAt[id] = now;
    if (r._rightsAt === id) { const have = air.rights[id] || 0; fRights -= Math.max(0, now - have) - Math.max(0, was - have); }
    if (slotAp(id)) { const have = air.slots[id] || 0; fSlots -= Math.max(0, now - have) - Math.max(0, was - have); } } };
  // only aircraft that are idle now are scheduled: timetables built by hand are never extended
  const only = new Set(air.fleet.filter((p) => !hasChain(p)).map((p) => p.id));
  const metroServed = new Set(air.routes.filter((r) => r.a === hubId || r.b === hubId).map((r) => ap(r.a === hubId ? r.b : r.a).metroIdx));
  const addNext = (count) => {
    let added = 0; misses = 0; // aircraft time freed by the last tuning round makes earlier failures worth another look
    while (added < count && ci < cands.length && air.routes.length - before < maxNew && misses < 14) {
      const c = cands[ci++];
      const cap = Math.min(3, c.rightsAt ? Math.floor(rightsRoom(c.rightsAt)) : 3, Math.floor(slotRoom(hubId)), Math.floor(slotRoom(c.dst.id)));
      if (cap < 1) continue; // no rights or slots left for it
      // a city's second airport is drafted only when it is a major airport in its own right
      if (metroServed.has(c.dst.metroIdx) && c.dst.od < 0.3 * W.metros[c.dst.metroIdx].od) continue;
      const e = (c.local * 0.2 + c.feed) / 60;
      let chosen = null;
      for (const m of idleModels()) {
        if (!aircraftFits(m.id, hubId, c.dst.id, t, false, air.ctry).ok) continue;
        chosen = m;
        if (seatsFor(m, air.cfg[m.id] || 'std') * 0.62 * 3 >= e) break;
      }
      if (!chosen) continue;
      const r = { id: nid(game, 'r'), a: hubId, b: c.dst.id, d: c.d, reg: [], pL: 1, pB: 1, auto: true, openT: t, goodwill: !!(air.founding?.established && (game.phase === 'lobby' || t <= air.founding.untilT)), hist: [], stat: null, _draft: true };
      air.routes.push(r);
      const daily = Math.min(clamp(Math.round(e / (seatsFor(chosen, air.cfg[chosen.id] || 'std') * 0.62)), 1, 3), cap);
      let ok = 0; for (let k = 0; k < daily; k++) if (addRoundTrip(game, air, r, { model: chosen.id, only }).ok) ok++;
      if (!ok) { // try any model that fits
        for (const m of idleModels()) if (aircraftFits(m.id, hubId, c.dst.id, t, false, air.ctry).ok && addRoundTrip(game, air, r, { model: m.id, only }).ok) { ok = 1; break; }
      }
      if (!ok) { air.routes.pop(); misses++; continue; }
      misses = 0;
      if (!air.stations[c.dst.id]) air.stations[c.dst.id] = { type: 'station', gates: 0, since: t };
      r._rightsAt = c.rightsAt || null; r._n = ok; book(r, ok);
      metroServed.add(c.dst.metroIdx);
      added++;
    }
    return added;
  };
  const tune = (rounds) => {
    for (let i = 0; i < rounds; i++) {
      if (air.founding?.established && game.phase === 'lobby' && i % 2 === 0) seedRoi(game);
      const { opsByAir } = simAll(game, { only: air, noLimits: true });
      const ops = opsByAir[game.airlines.indexOf(air)];
      const flown = pairFlights(air);
      for (const row of ops.rows) {
        const r = row.route, o = row.out; if (!o || !mine(r)) continue;
        const lf = (o.paxB + o.paxL) / Math.max(1, row.freq * WEEKS * 2 * row.seats);
        const models = flown.get(pairKey(r.a, r.b)); if (!models) continue;
        const model = [...models.entries()].sort((x, y) => y[1] - x[1])[0][0];
        if (lf > 0.66 && !r._rightsAt && slotRoom(r.a) >= 1 && slotRoom(r.b) >= 1) { if (addRoundTrip(game, air, r, { model, only }).ok) { r._n = (r._n || 0) + 1; book(r, 1); } }
        else if (lf < 0.46) {
          const weekly = [...models.values()].reduce((s, x) => s + x, 0) / 2;
          if (weekly > 7) { removeRoundTrip(air, r.a, r.b); r._n = Math.max(0, (r._n || 1) - 1); book(r, -1); }
          else if (lf < 0.34 && air.routes.filter(mine).length > 3) { removeRoundTrip(air, r.a, r.b); air.routes.splice(air.routes.indexOf(r), 1); book(r, -(r._n || 1)); r._n = 0; }
        }
      }
    }
  };
  addNext(Math.max(3, Math.ceil(idleCount() * 0.8))); tune(5);
  for (let k = 0; k < 8; k++) { if (!addNext(6)) break; tune(3); }
  for (const p of held) p.status = 'active';
  for (const r of air.routes) { delete r._draft; delete r._rightsAt; delete r._n; }
  for (const [id, s2] of Object.entries(air.stations)) if (s2.type === 'station' && !air.routes.some((r) => r.a === id || r.b === id)) delete air.stations[id];
  syncRoutes(game, air, t);
  return air.routes.length - before;
}

/** established carriers start with the industry already pushed back to its equilibrium in their markets */
export function seedRoi(game) {
  game._hubMetros = hubMetros(game);
  for (let i = 0; i < 3; i++) {
    const { res } = simAll(game, { noLimits: true });
    for (const [key, mk] of res.markets) {
      const real = mk.realB + mk.realL; if (real <= 0) continue;
      const mi = Math.floor(key / W.M), mj = key % W.M;
      if (W.metros[mi].eas || W.metros[mj].eas) continue;
      const target = Math.max(roiFloor(game, mi, mj), 1 - mk.pax / Math.max(1, P.roiPaxShareFull * real));
      if (target < 0.999) game.roi[key] = Math.round(Math.min(game.roi[key] ?? 1, target) * 1000) / 1000;
    }
  }
}

/** how far the Rest of Industry can be pushed out of a market */
export function roiFloor(game, mi, mj) {
  const a = W.metros[mi], b = W.metros[mj];
  const hOf = (m) => (m.ctry === 'CA' ? game.world.hCA : m.ctry === 'US' ? game.world.hUS : null);
  const hA = hOf(a), hB = hOf(b);
  const intl = hA == null || hB == null;
  let h = intl ? (hA ?? hB) : (hA + hB) / 2;
  const hubs = game._hubMetros || hubMetros(game);
  if (hubs.has(mi) || hubs.has(mj)) h = Math.max(h, Math.min(P.roiHubCap, h * P.roiHubMult));
  return intl ? Math.max(1 - h, P.roiIntlFloor) : 1 - h;
}
/** metros where some player runs a real hub (designated, with at least 40 daily departures) */
export function hubMetros(game) {
  const s = new Set();
  for (const a of game.airlines) {
    if (a.dead) continue;
    for (const [id, st] of Object.entries(a.stations)) if (st.type === 'hub' && (st.deps || 0) >= P.roiHubMinDeps) s.add(ap(id).metroIdx);
  }
  return s;
}

/**
 * Called when a saved game is loaded: if the airport list has changed since it was saved, drop the caches that are keyed by
 * airport/metro position (industry strength per market, loyalty share per metro). They rebuild within a few months of play.
 * Everything else in a save refers to airports by code and survives.
 */
/** fill in fields added after a game was created (cheap, idempotent) */
export function upgradeGame(game) {
  // real time zones (was: longitude): every aircraft keeps the local departure time at its base that its timetable was built with
  if ((game.tzVer || 1) < 2) {
    for (const a of game.airlines) {
      for (const p of a.fleet) { const b = p.base && ap(p.base); if (!b || p.dep0 == null) continue; const shift = tzOf(b) - tzLegacy(b); if (shift) p.dep0 = (((p.dep0 - shift) % 1440) + 1440) % 1440; }
      a.alignUndo = null; a.draftUndo = null;
    }
    game.tzVer = 2; game._book = null; game._markets = null;
  }
  for (const a of game.airlines) {
    if (!a.icao || !a.callsign) { try { const id = airlineIdent(game, a.name, a.code, a.icao, a.callsign, a); a.icao = a.icao || id.icao; a.callsign = a.callsign || id.callsign; } catch { a.icao = a.icao || a.code + 'A'; a.callsign = a.callsign || a.name.toUpperCase(); } }
    if (a.pol?.deputies && !('renew' in a.pol.deputies)) a.pol.deputies.renew = null;
    a.spareTarget = a.spareTarget || {};
  }
}

export function reconcileWorld(game) {
  if (game.worldSig === WORLD_SIG) return false;
  game.roi = {}; game._markets = null; game._hubMetros = null;
  for (const a of game.airlines) {
    a.metroShare = {};
    a.routes = a.routes.filter((r) => ap(r.a) && ap(r.b));
    for (const id of Object.keys(a.stations)) if (!ap(id)) delete a.stations[id];
    for (const p of a.fleet) if (p.base && (!ap(p.base) || (p.chain || []).some((x) => !ap(x)))) { p.base = null; p.chain = []; p.holds = []; p.dep0 = null; }
  }
  game.worldSig = WORLD_SIG;
  game.news.push({ t: game.t, kind: 'info', title: 'The map has been updated', text: 'New airports are available. Market shares against the rest of the industry are being re-measured over the next few months.' });
  return true;
}

export function airlineOf(game, userId) {
  return game.airlines.find((a) => !a.dead && a.members.some((m) => m.user === userId));
}
