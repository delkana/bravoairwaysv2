// Quarterly docket: sealed multi-unit uniform-price auctions for slots, bilateral rights, alliance seats;
// reverse auctions for Essential Air Service subsidy contracts.
import { W, ap, cpi, refFare, marketDemand, metroGrowth, regionalType, blockHours, HIST, KG_PER_GAL } from './world.js';
import { P } from './params.js';
import { clamp, rngRange, rngNext, yearOf, fmtT, money, tOf } from './util.js';
import { slotControlled, needsRights, isForeign, allianceList, airportOpen } from './rules.js';
import { slotPool, slotsHeld, rightsHeld } from './ops.js';
import { nid } from './market.js';

import { serviceScore, hasLounge } from './policy.js';
import { windowOf } from './labor.js';
import { apAt } from './eras.js';
/** the docket runs once a year in clock mode (one real day), quarterly in test mode */
export function nextDocketT(game, from) {
  const annual = windowOf(game) >= 12;
  const phase = game.settings.docketMonth ?? 11;
  for (let t = from; t < from + 14; t++) { const m = ((t % 12) + 12) % 12; if (annual ? m === phase : m % 3 === 2) return t; }
  return from + 11;
}
export const docketDue = (game, t) => game.docket.nextT === t;

export function slotAppraisal(a, t) { return 30 * 0.11 * 30 * 95 * refFare(800, t) * (0.6 + apAt(a.id, t).cost * 0.35); }
export function rightAppraisal(a, t, homeLat = 40, homeLon = -95) {
  const d = Math.max(700, Math.hypot((a.lat - homeLat) * 69, (a.lon - homeLon) * 50));
  return 30 * 0.09 * 30 * 180 * refFare(Math.min(d, 6500), t);
}

/** how many daily flights' worth of rights exist for a flag at a foreign airport at t */
export function rightsSupply(game, a, ctry, t, raw = false) {
  let pax = 0; const mi = a.metroIdx;
  for (const m of W.metros) { if (m.ctry !== ctry) continue; const [b, l] = marketDemand(mi, m.idx, t); pax += (b + l) * 12; }
  const share = a.od / W.metros[mi].od;
  const h = ctry === 'CA' ? game.world.hCA : game.world.hUS;
  const v = 0.7 * h * pax * share / (365 * 2 * 150 * 0.62);
  return raw ? v : Math.max(1, Math.round(v));
}

/** nearest medium/large hub in the same country */
export function nearestHub(a) {
  let best = null, bd = 1e9;
  for (const h of W.airports) {
    if (h.ctry !== a.ctry || (h.hub !== 'L' && h.hub !== 'M') || h.id === a.id) continue;
    const d = W.dist[a.idx * W.n + h.idx]; if (d < bd) { bd = d; best = h; }
  }
  return { hub: best, d: bd };
}
/** the smallest regional aircraft that can fly d miles at time t (seat class), or null */
export function easClass(d, t, rwy = 4) {
  for (const cls of [19, 34, 50, 76]) { const type = regionalType(cls, t, rwy); if (!type) continue; const lim = type.jet ? (cls >= 76 ? P.regionalStage.jet76 : P.regionalStage.jet50) : P.regionalStage[cls]; if (d <= lim) return cls; }
  return null;
}
export function easCeiling(game, a, t) {
  const { hub, d } = nearestHub(a);
  const rt = regionalType(19, t, a.rwy); if (!rt || !hub) return 0;
  const block = blockHours(d, rt.speed), deps = 12 * (52 / 12) * 2, bh = deps * block;
  const cost = bh * rt.costHr * cpi(t) + (bh * rt.fuel / KG_PER_GAL) * game.world.fuel + deps * 420 * cpi(t) + 40e3 * cpi(t);
  const pax = Math.min(deps * rt.seats * 0.55, (a.od * 1e6 * metroGrowth(W.metros[a.metroIdx], t)) / 12 * 0.5);
  const rev = pax * refFare(Math.max(d, 250), t) * 0.9;
  // what a twice-daily 19-seater to the hub really loses each month in this game (fitted to the route model: a station, a gate, crews, fuel, almost no fares), plus a margin worth bidding for
  const real = (44e3 + 207 * d) * (cpi(t) / cpi(0));
  return Math.max(15e3 * cpi(t), (cost - rev) * 1.05 + cost * 0.05, real * 1.3);
}

/** Create lots that will close at the end of next quarter. Called at game start and after each docket resolution. */
export function generateLots(game, t, closeT) {
  const lots = game.docket.lots;
  const add = (lot) => lots.push({ id: nid(game, 'k'), bids: {}, openT: t, closeT, ...lot });
  const y = yearOf(closeT);
  const flags = ['US', 'CA'].filter((c) => game.airlines.some((a) => !a.dead && a.ctry === c));
  for (const a of W.airports) {
    if (!airportOpen(a, closeT)) continue; // not built yet
    // slots
    if ((a.ctry === 'US' || a.ctry === 'CA') && slotControlled(a, closeT) && flags.includes(a.ctry)) {
      const free = slotPool(game, a) - slotsHeld(game, a.id);
      const qty = Math.min(free, Math.max(2, Math.round(slotPool(game, a) * 0.12)));
      if (qty > 0) { const v = slotAppraisal(a, t); add({ kind: 'slot', ap: a.id, flag: a.ctry, qty, appraised: v, reserve: v * 0.6, title: `${qty} slot${qty > 1 ? 's' : ''} at ${a.id}` }); }
    }
    // bilateral rights
    for (const c of flags) {
      if (a.ctry === c || !needsRights(c, a, closeT)) continue;
      if (a.ctry === 'CU' && c === 'US' && y < 2016) continue;
      if (a.id === 'HND' && y < HIST.REGULATION.hndIntlFrom) continue;
      if (rightsSupply(game, a, c, closeT, true) < 0.75) continue; // no route case for a market that cannot yet fill a flight every third day
      const supply = rightsSupply(game, a, c, closeT);
      const k = `${a.id}|${c}`;
      const issued = Math.max(game.rightsIssued[k] || 0, rightsHeld(game, a.id, c));
      const qty = Math.min(supply - issued, Math.max(1, Math.ceil(supply * 0.4)));
      if (qty > 0) { const v = rightAppraisal(a, t); add({ kind: 'right', ap: a.id, flag: c, qty, appraised: v, reserve: v * 0.6, title: `${qty} daily flight right${qty > 1 ? 's' : ''} to ${a.city} (${a.id}) for ${c === 'US' ? 'US' : 'Canadian'} carriers` }); }
    }
    // essential air service
    if (a.eas && flags.includes(a.ctry)) {
      const c = game.eas.contracts[a.id];
      const turn = (a.idx + Math.floor(closeT / 3)) % 3 === 0; // unserved communities are re-tendered in rotation
      if (((!c && turn) || (c && c.endT <= closeT + 1)) && easClass(nearestHub(a).d, closeT, a.rwy)) {
        const ceil = easCeiling(game, a, t);
        if (ceil > 0) add({ kind: 'eas', ap: a.id, flag: a.ctry, qty: 1, appraised: ceil, reserve: ceil, reverse: true, title: `Essential Air Service: ${a.city} (${a.id})`,
          terms: `2-year contract. At least 12 weekly round trips to a medium or large hub. Bid the monthly subsidy you need (ceiling ${money(ceil)}).` });
      }
    }
  }
  // alliance seats
  for (const al of allianceList()) {
    if (closeT < al.t) continue;
    const act = game.airlines.filter((x) => !x.dead);
    const seats = Math.max(1, Math.ceil(act.length / 3)) - act.filter((x) => x.alliance === al.id).length;
    if (seats > 0 && act.some((x) => !x.alliance)) add({ kind: 'alliance', alliance: al.id, qty: seats, appraised: P.allianceDues * 12 * cpi(t), reserve: P.allianceDues * 6 * cpi(t), title: `${seats} seat${seats > 1 ? 's' : ''} in ${al.name}`,
      terms: `Requires service level ${P.allianceMinService}+ and a lounge programme. Dues ${money(P.allianceDues * cpi(t))}/month. Bid a one-time entry fee.` });
  }
}

export function bidError(game, air, lot, bid) {
  if (lot.flag && lot.flag !== air.ctry) return 'This lot is for carriers of the other flag.';
  if (lot.kind === 'alliance') {
    if (air.alliance) return 'Already in an alliance.';
    if (serviceScore(air) < P.allianceMinService || !hasLounge(air)) return `Alliances require a service score of ${P.allianceMinService}+ and at least one lounge.`;
    if (air.allianceLock && game.t < air.allianceLock) return 'Locked out after leaving an alliance.';
  }
  if (lot.kind === 'eas' && game.eas.contracts[lot.ap]?.holder === air.id && false) return null;
  const price = Number(bid.price), qty = Math.floor(Number(bid.qty || 1));
  if (!(price > 0) || !(qty >= 1)) return 'Enter a price and a quantity.';
  if (lot.reverse) { if (price > lot.reserve) return `The subsidy ceiling is ${money(lot.reserve)}.`; }
  else if (price < lot.reserve) return `The reserve price is ${money(lot.reserve)} per unit.`;
  if (qty > lot.qty) return `Only ${lot.qty} on offer.`;
  return null;
}

/** Resolve all lots closing at t. */
export function resolveDocket(game, t) {
  const byId = new Map(game.airlines.map((a) => [a.id, a]));
  const closing = game.docket.lots.filter((l) => l.closeT <= t);
  game.docket.lots = game.docket.lots.filter((l) => l.closeT > t);
  const results = [];
  for (const lot of closing) {
    const bids = Object.entries(lot.bids).map(([id, b]) => ({ air: byId.get(id), price: b.price, qty: b.qty || 1, r: rngNext(game) })).filter((b) => b.air && !b.air.dead);
    const res = { id: lot.id, t, kind: lot.kind, title: lot.title, ap: lot.ap, winners: [], price: null };
    if (lot.reverse) {
      bids.sort((a, b) => a.price - b.price || a.r - b.r);
      const w = bids[0];
      if (w) {
        const pay = bids[1] ? Math.min(bids[1].price, lot.reserve) : Math.min(lot.reserve, w.price * 1.15); // second-price: paid the next-lowest ask
        game.eas.contracts[lot.ap] = { ap: lot.ap, holder: w.air.id, subsidy: pay, startT: t + 1, endT: t + 25, strikes: 0 };
        res.winners.push({ id: w.air.id, name: w.air.name, qty: 1 }); res.price = pay;
        const town = ap(lot.ap), air = w.air;
        if (!air.routes.some((r) => r.a === lot.ap || r.b === lot.ap)) {
          const near = nearestHub(town);
          let best = null; for (const [id, st] of Object.entries(air.stations)) { const h = ap(id); if (st.type === 'station' || (h.hub !== 'L' && h.hub !== 'M') || h.ctry !== town.ctry) continue; const d = W.dist[town.idx * W.n + h.idx]; if (d <= near.d + 80 && (!best || d < best.d)) best = { id, d }; }
          const hubId = best?.id || near.hub?.id, dHub = best?.d ?? near.d;
          const cls = easClass(dHub, t + 1, Math.min(town.rwy, ap(hubId)?.rwy ?? 4));
          if (hubId && cls) { air.routes.push({ id: nid(game, 'r'), a: hubId, b: lot.ap, reg: [{ model: `R${cls}`, freq: 14 }], pL: 1, pB: 1, auto: true, openT: t, hist: [], stat: null }); for (const e of [hubId, lot.ap]) if (!air.stations[e]) air.stations[e] = { type: 'station', gates: 0, since: t }; }
          lot._set = hubId && cls ? `A ${cls}-seat regional service to ${hubId} has been set up; adjust it as you like.` : 'No regional aircraft can fly that far yet: schedule the service yourself.';
        }
        w.air.inbox.push({ t, kind: 'docket', pri: 2, text: `Won the EAS contract for ${ap(lot.ap).city}: ${money(pay)}/month for 2 years. ${lot._set || 'Your existing service there counts.'}` });
      }
    } else {
      // phantom industry bidder keeps prices honest in small games
      if (lot.kind === 'slot' || lot.kind === 'right') bids.push({ air: null, price: lot.appraised * rngRange(game, 0.7, 1.1), qty: Math.max(1, Math.floor(lot.qty / 2)), r: rngNext(game) });
      bids.sort((a, b) => b.price - a.price || a.r - b.r);
      let left = lot.qty; const wins = []; let clearing = lot.reserve;
      for (const b of bids) {
        if (left <= 0) { clearing = Math.max(clearing, b.price); break; }
        const q = Math.min(left, b.qty); left -= q; wins.push({ b, q });
        if (q < b.qty) { clearing = Math.max(clearing, b.price); break; }
      }
      for (const { b, q } of wins) {
        if (!b.air) continue;
        const cost = clearing * q, air = b.air;
        if (air.cash + (air.revolver.limit - air.revolver.drawn) < cost) { air.inbox.push({ t, kind: 'docket', text: `Bid for ${lot.title} failed: not enough cash or credit.` }); continue; }
        air.cash -= cost; air.fin.oneTime = (air.fin.oneTime || 0) + cost;
        if (lot.kind === 'slot') air.slots[lot.ap] = (air.slots[lot.ap] || 0) + q;
        else if (lot.kind === 'right') { air.rights[lot.ap] = (air.rights[lot.ap] || 0) + q; const k = `${lot.ap}|${lot.flag}`; game.rightsIssued[k] = (game.rightsIssued[k] || 0) + q; }
        else if (lot.kind === 'alliance') { air.alliance = lot.alliance; game.news.push({ t, kind: 'airline', title: `${air.name} joins ${lot.title.replace(/^\d+ seats? in /, '')}`, text: `${air.name} has been admitted to the alliance.` }); }
        res.winners.push({ id: air.id, name: air.name, qty: q });
        air.inbox.push({ t, kind: 'docket', pri: 2, text: `Won ${q} × ${lot.title.replace(/^\d+ /, '')} at ${money(clearing)} each.` });
      }
      res.price = clearing;
      for (const b of bids) if (b.air && !res.winners.some((w) => w.id === b.air.id)) b.air.inbox.push({ t, kind: 'docket', text: `Outbid on ${lot.title} (cleared at ${money(clearing)}).` });
    }
    if (Object.keys(lot.bids).length) results.push(res);
  }
  game.docket.results = [...results, ...game.docket.results].slice(0, 60);
  if (results.length) game.news.push({ t, kind: 'docket', title: 'Quarterly docket results', text: results.slice(0, 8).map((r) => `${r.title}: ${r.winners.length ? r.winners.map((w) => w.name).join(', ') + ' at ' + money(r.price) : 'no award'}`).join(' · ') });
}

/** monthly EAS compliance and subsidy; returns subsidy earned */
export function easMonthly(game, air, opsRows, t, alerts) {
  let sub = 0;
  for (const c of Object.values(game.eas.contracts)) {
    if (c.holder !== air.id || t < c.startT) continue;
    if (t >= c.endT) continue;
    let freq = 0;
    for (const row of opsRows) {
      const r = row.route; if (r.a !== c.ap && r.b !== c.ap) continue;
      const other = ap(r.a === c.ap ? r.b : r.a);
      if (other.hub === 'L' || other.hub === 'M') freq += Math.max(row.freq, (row.lines || []).reduce((s, L) => s + (L.req || 0), 0));
    }
    if (freq >= 11.5) { sub += c.subsidy; c.strikes = 0; }
    else if (t - c.startT >= windowOf(game) || c.strikes > 0) {
      c.strikes = (c.strikes || 0) + 1;
      const pen = c.subsidy * 3;
      air.cash -= pen; air.fin.oneTime = (air.fin.oneTime || 0) + pen;
      alerts.push({ kind: 'docket', pri: 3, text: `EAS ${ap(c.ap).city}: service below 12 weekly round trips to a hub. Subsidy forfeited and ${money(pen)} penalty.` });
      if (c.strikes >= 3) { delete game.eas.contracts[c.ap]; alerts.push({ kind: 'docket', pri: 3, text: `EAS contract for ${ap(c.ap).city} was terminated for non-performance.` }); }
    }
  }
  for (const [k, c] of Object.entries(game.eas.contracts)) if (t >= c.endT) delete game.eas.contracts[k];
  return sub;
}
