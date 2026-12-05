// Aircraft market: used listings, offers, leases, new orders, deliveries.
import { W, ac, cpi, baseRate } from './world.js';
import { P } from './params.js';
import { clamp, rngNext, rngInt, rngRange, yearOf, tOf, fmtT, money } from './util.js';
import { aircraftValue, newPrice, orderPrice, leaseRate, loanPayment, creditSpread, desirability, heavyCheckCost } from './econ.js';
import { windowOf } from './labor.js';
import { maintResale } from './policy.js';
import { dumpsAt } from './events.js';

let seq = 1;
export const nid = (game, p) => `${p}${(game.seq = (game.seq || 0) + 1).toString(36)}`;

export function tailNumber(game, air) {
  air.tailSeq = (air.tailSeq || 100) + 1 + ((game.seq || 0) % 3);
  const L = (n) => String.fromCharCode(65 + (n % 26));
  const n = air.tailSeq * 37 + (air.code.charCodeAt(0) * 26 + air.code.charCodeAt(1)) * 101; // unique per airline sequence
  return air.ctry === 'CA' ? `C-${air.tailSeq % 2 ? 'F' : 'G'}${L(Math.floor(n / 676))}${L(Math.floor(n / 26))}${L(n)}` : `N${air.tailSeq}${air.code}`;
}

export function makePlane(game, model, builtT, t, extra = {}) {
  const life = P.heavyCheckMonths;
  const sinceCheck = ((t - builtT) % 84 + 84) % 84;
  return { id: nid(game, 'p'), model, builtT, own: 'own', book: 0, checkT: t + Math.max(3, rngInt(game, life[0], life[1]) - sinceCheck),
    hush: false, status: 'active', acqT: t, ...extra };
}

const inUsedWindow = (m, y) => m.from <= y - 2 && y - m.from <= 38;
function pickUsedModel(game, y) {
  let tot = 0; const w = [];
  for (const m of W.aircraft) {
    if (!inUsedWindow(m, y)) { w.push(0); continue; }
    const span = Math.max(1, Math.min(y - 1, m.to) - m.from + 1);
    let x = Math.min(span, 18) * (m.cat === 'NB' ? 2.2 : 1) * (m.seats < 110 ? 0.8 : 1);
    if (y - Math.min(m.to, y) > 22) x *= 0.3; // long out of production: few left
    w.push(x); tot += x;
  }
  let r = rngNext(game) * tot;
  for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return W.aircraft[i]; }
  return W.aircraft.find((m) => inUsedWindow(m, y));
}

export function addListing(game, model, ageYears, t, opts = {}) {
  const m = ac(model);
  const builtT = t - Math.round(ageYears * 12);
  const plane = makePlane(game, model, builtT, t);
  if (m.stage === 2 && m.hushkit && yearOf(t) >= 1996 && rngNext(game) < 0.5) plane.hush = true;
  const value = aircraftValue(game, plane, t);
  const ask = value * (opts.priceMult || rngRange(game, 0.9, 1.1));
  const half = Math.max(1, Math.floor(windowOf(game) / 2));
  const L = { id: nid(game, 'u'), plane, ask: Math.round(ask / 1e4) * 1e4, value, listedT: t, firmT: t + half, expT: t + half + rngInt(game, 4, 10), seller: opts.seller || null,
    leasable: opts.seller ? false : rngNext(game) < 0.6, offers: {}, note: opts.note || null };
  game.market.used.push(L);
  return L;
}

export function refreshMarket(game, t) {
  const y = yearOf(t), mk = game.market;
  // expire
  mk.used = mk.used.filter((L) => L.seller || L.expT > t || Object.keys(L.offers || {}).length > 0); // never withdrawn while an offer is waiting
  // dumps
  for (const d of dumpsAt(game, t)) {
    game.world.dump = game.world.dump || {};
    let n = 0;
    for (const [id, cnt] of Object.entries(d.types)) {
      game.world.dump[id] = { mult: d.priceMult, until: t + 18 };
      const k = Math.max(1, Math.round(cnt * Math.max(game.world.capUS, game.world.capCA) * 0.25));
      const m = ac(id);
      for (let i = 0; i < k; i++) { addListing(game, id, clamp(rngRange(game, 3, 16), 1, y - m.from + 0.5), t, { priceMult: d.priceMult * rngRange(game, 0.92, 1.05), note: d.title }); n++; }
    }
    game.news.push({ t, kind: 'market', title: d.title, text: `${d.text} ${n} aircraft reach the used market at about ${Math.round((1 - d.priceMult) * 100)}% below normal values.` });
  }
  const target = Math.round((10 + 3 * game.airlines.filter((a) => !a.dead).length) * (0.7 + Math.max(game.world.capUS, game.world.capCA) * 0.6) * (1.35 - game.world.cycle * 0.4));
  let guard = 0;
  while (mk.used.filter((L) => !L.seller).length < target && guard++ < 40) {
    const m = pickUsedModel(game, y); if (!m) break;
    const maxAge = Math.min(28, y - m.from + 0.5), minAge = Math.max(1, y - m.to - 0.5);
    if (minAge > maxAge) continue;
    addListing(game, m.id, rngRange(game, minAge, maxAge), t);
  }
  // re-appraise standing listings
  for (const L of mk.used) L.value = aircraftValue(game, L.plane, t);
  // lessor capacity per airline per year: thin before 1990
  if (t % 12 === 0 || mk.lessorYear == null) { mk.lessorYear = y; for (const a of game.airlines) a.leasedThisYear = 0; }
}
export const lessorCap = (t) => { const y = yearOf(t); return y >= 1990 ? 99 : 4 + (y - 1981) * 2; };

/** catalogue of new types orderable at t */
export function orderCatalogue(game, t) {
  const y = yearOf(t);
  return W.aircraft.filter((m) => !m.convertFrom && y >= m.from - 3 && y <= m.to).map((m) => ({ id: m.id, launch: y < m.from, lead: leadMonths(game, m, t) }));
}
export function leadMonths(game, m, t) {
  const y = yearOf(t);
  let backlog = 0;
  for (const a of game.airlines) for (const o of a.orders) if (ac(o.model).maker === m.maker) backlog += 1;
  const boom = clamp((game.world.cycle - 0.9) * 20, -4, 8);
  let lead = Math.round(clamp(16 + backlog * 0.35 + boom, 12, 36));
  const first = tOf(m.from, 0) + 2;
  if (t + lead < first) lead = first - t;
  return lead;
}

/** Place an order: returns { ok, error } */
export function placeOrder(game, air, modelId, qty, finance, t) {
  const m = ac(modelId); const y = yearOf(t);
  if (!m || y < m.from - 3 || y > m.to) return { ok: false, error: 'That type cannot be ordered now.' };
  if (m.convertFrom) return { ok: false, error: `The ${m.name} is not built new: it is a conversion of the ${ac(m.convertFrom).name}.` };
  qty = Math.floor(Number(qty)); if (!Number.isFinite(qty) || qty < 1) return { ok: false, error: 'Enter how many aircraft to order.' };
  qty = clamp(qty, 1, 60);
  if (air.bankrupt && t < air.bankrupt.untilT) return { ok: false, error: 'No new-aircraft orders while in bankruptcy protection.' };
  const launch = y < m.from;
  const price = orderPrice(game, m, t, qty, launch);
  const deposit = price * P.depositPct * qty;
  if (air.cash + (air.revolver.limit - air.revolver.drawn) < deposit) return { ok: false, error: `Deposit of ${money(deposit)} exceeds available cash and credit.` };
  air.cash -= deposit;
  const lead = leadMonths(game, m, t);
  const perMonth = qty > 12 ? 2 : 1;
  for (let i = 0; i < qty; i++) {
    air.orders.push({ id: nid(game, 'o'), model: modelId, t: t + lead + Math.floor(i / perMonth), price, deposit: price * P.depositPct, finance: finance === 'loan' ? 'loan' : 'cash', orderedT: t });
  }
  return { ok: true, price, lead, deposit };
}

export function takeLoan(game, air, amount, months, kind, t, rate) {
  const r = rate ?? baseRate(t) + creditSpread(air);
  const loan = { id: nid(game, 'l'), kind, principal: amount, rate: r, months, pay: loanPayment(amount, r, months), startT: t };
  air.loans.push(loan); air.cash += amount;
  return loan;
}

/** deliveries due this month */
export function processDeliveries(game, air, t, alerts) {
  const due = air.orders.filter((o) => o.t <= t);
  if (!due.length) return;
  air.orders = air.orders.filter((o) => o.t > t);
  for (const o of due) {
    const balance = o.price - o.deposit;
    const m = ac(o.model);
    const plane = makePlane(game, o.model, t, t, { book: o.price });
    plane.reg = tailNumber(game, air);
    plane.checkT = t + rngInt(game, P.heavyCheckMonths[0], P.heavyCheckMonths[1]);
    if (o.finance === 'lease') { // lessor's order-book aircraft: no purchase, a new-aircraft lease at a premium
      const rent = o.price * leaseRate(game, air, t, 96) * 1.08;
      plane.own = 'lease'; plane.book = 0; plane.lease = { rent, endT: t + 96, deposit: rent * P.leaseDepositMonths, value0: o.price };
      air.cash -= plane.lease.deposit; air.deposits = (air.deposits || 0) + plane.lease.deposit;
      air.fleet.push(plane); alerts.push({ kind: 'fleet', text: `Delivered on lease: new ${m.name} at ${money(rent)}/month.` });
      continue;
    }
    if (o.finance === 'loan' || air.cash < balance) {
      const amt = Math.min(balance, o.price * 0.8);
      takeLoan(game, air, amt, P.loanTermMonths, 'secured', t);
    }
    air.cash -= balance;
    air.fleet.push(plane); if (!air.cfg[plane.model]) air.cfg[plane.model] = air.archetype === 'startup' ? 'dense' : 'std';
    alerts.push({ kind: 'fleet', text: `Delivered: new ${m.name} (${plane.reg}).` });
  }
}

/** Resolve all used-market offers at month end. Highest buy offer wins; otherwise a lease request. */
export function resolveOffers(game, t) {
  const byId = new Map(game.airlines.map((a) => [a.id, a]));
  const keep = [];
  for (const L of game.market.used) {
    const offers = Object.entries(L.offers || {}).map(([id, o]) => ({ air: byId.get(id), ...o })).filter((o) => o.air && !o.air.dead);
    if (!offers.length || t < (L.firmT ?? 0)) { keep.push(L); continue; }
    const loanFor = (o) => (o.finance === 'loan' ? P.usedLoanPct * Math.min(o.amount, L.value) : 0); // lenders advance against appraised value, not the bid
    const buys = offers.filter((o) => o.mode === 'buy' && o.amount >= L.ask && Number.isFinite(o.amount)).map((o) => ({ ...o, r: rngNext(game) }))
      .filter((o) => Math.max(0, o.air.cash) + Math.max(0, o.air.revolver.limit - o.air.revolver.drawn) + loanFor(o) >= o.amount);
    buys.sort((a, b) => b.amount - a.amount || a.r - b.r);
    const leases = offers.filter((o) => o.mode === 'lease' && L.leasable && (o.air.leasedThisYear || 0) < lessorCap(t)).map((o) => ({ ...o, r: rngNext(game) })).sort((a, b) => a.r - b.r);
    const win = buys[0] || leases[0];
    for (const o of offers) if (!win || o.air !== win.air) o.air.inbox.push({ t, kind: 'fleet', text: `Your offer on a used ${ac(L.plane.model).name} was not successful${win ? ' (another airline won it).' : '.'}` });
    if (!win) { L.offers = {}; keep.push(L); continue; }
    const air = win.air, plane = { ...L.plane, id: nid(game, 'p'), acqT: t, status: 'active', base: null, chain: [], holds: [], dep0: null };
    plane.reg = tailNumber(game, air); if (!air.cfg[plane.model]) air.cfg[plane.model] = air.archetype === 'startup' ? 'dense' : 'std';
    plane.cfg = null; // it takes the buyer's standard cabin for the type, whatever its last owner fitted
    if (win.mode === 'buy') {
      plane.own = 'own'; plane.book = win.amount;
      if (win.finance === 'loan') takeLoan(game, air, P.usedLoanPct * Math.min(win.amount, L.value), 96, 'secured', t);
      air.cash -= win.amount;
      if (L.seller) {
        const s = byId.get(L.seller);
        if (s) { s.cash += win.amount; s.inbox.push({ t, kind: 'fleet', text: `${air.name} bought your ${ac(plane.model).name} for ${money(win.amount)}.` }); s.fin.gain = (s.fin.gain || 0) + win.amount - (L.book || win.amount); }
      }
      air.inbox.push({ t, kind: 'fleet', text: `Bought a ${Math.round((t - plane.builtT) / 12)}-year-old ${ac(plane.model).name} for ${money(win.amount)}.` });
    } else {
      const term = clamp(win.term || 60, 36, 120);
      const rent = L.value * leaseRate(game, air, t, term);
      plane.own = 'lease'; plane.book = 0; plane.lease = { rent, endT: t + term, deposit: rent * P.leaseDepositMonths, value0: L.value };
      air.cash -= plane.lease.deposit; air.deposits = (air.deposits || 0) + plane.lease.deposit;
      air.leasedThisYear = (air.leasedThisYear || 0) + 1;
      air.inbox.push({ t, kind: 'fleet', text: `Leased a ${ac(plane.model).name} at ${money(rent)}/month for ${term} months.` });
    }
    air.fleet.push(plane);
    if (win.standing) { const so = air.standing?.find((x) => x.id === win.standing); if (so) { so.qty -= 1; if (so.qty <= 0) air.standing = air.standing.filter((x) => x !== so); } }
  }
  game.market.used = keep;
}

/** Sell an owned aircraft to dealers right now, or return a leased one. */
export function disposePlane(game, air, plane, t, how) {
  const i = air.fleet.indexOf(plane); if (i < 0) return { ok: false, error: 'Not in fleet.' };
  if (plane.own === 'lease') {
    const left = plane.lease.endT - t;
    const pen = left > 0 && !(air.bankrupt && t < air.bankrupt.untilT) ? plane.lease.rent * Math.min(P.leaseEarlyMonths, left) : 0;
    air.cash -= pen; air.cash += plane.lease.deposit; air.deposits = Math.max(0, (air.deposits || 0) - plane.lease.deposit);
    air.fleet.splice(i, 1);
    air.fin.oneTime = (air.fin.oneTime || 0) + pen;
    return { ok: true, penalty: pen };
  }
  const value = aircraftValue(game, plane, t) * maintResale(air);
  const proceeds = value * (how === 'scrap' ? 0.5 : P.dealerHaircut);
  air.cash += proceeds; air.fin.gain = (air.fin.gain || 0) + proceeds - plane.book;
  repaySecured(air, proceeds * 0.6);
  air.fleet.splice(i, 1);
  return { ok: true, proceeds };
}
function repaySecured(air, amount) {
  // selling collateral pays down secured debt first
  for (const l of air.loans) {
    if (amount <= 0) break;
    if (l.kind !== 'secured') continue;
    const x = Math.min(l.principal, amount);
    l.principal -= x; amount -= x; air.cash -= x;
    if (l.principal > 1) l.pay = loanPayment(l.principal, l.rate, Math.max(1, l.months));
  }
  air.loans = air.loans.filter((l) => l.principal > 1);
}

export function saleLeaseback(game, air, plane, t, force = false) {
  if (plane.own !== 'own') return { ok: false, error: 'Only owned aircraft.' };
  if (!force && (air.leasedThisYear || 0) >= lessorCap(t)) return { ok: false, error: `Lessors will only do ${lessorCap(t)} aircraft a year with you in ${yearOf(t)}.` };
  air.leasedThisYear = (air.leasedThisYear || 0) + 1;
  const value = aircraftValue(game, plane, t);
  const cash = value * P.saleLeaseback;
  air.cash += cash; air.fin.gain = (air.fin.gain || 0) + cash - plane.book;
  repaySecured(air, cash * 0.6);
  const rent = value * leaseRate(game, air, t, 60);
  plane.own = 'lease'; plane.book = 0; plane.lease = { rent, endT: t + 60, deposit: 0, value0: value, slb: true };
  return { ok: true, cash, rent };
}

/** monthly lease housekeeping: expiry -> auto-renew or return */
export function processLeases(game, air, t, alerts) {
  for (const p of [...air.fleet]) {
    if (p.own !== 'lease') continue;
    if (p.lease.endT - t === 3) alerts.push({ kind: 'fleet', text: `Lease on a ${ac(p.model).name} expires in 3 months${air.pol.deputies.leaseRenew ? ' (will auto-renew if still needed).' : '.'}` });
    if (p.lease.endT > t) continue;
    if (p.returnAtEnd || !air.pol.deputies.leaseRenew) {
      air.cash += p.lease.deposit; air.deposits = Math.max(0, (air.deposits || 0) - p.lease.deposit);
      air.fleet.splice(air.fleet.indexOf(p), 1);
      alerts.push({ kind: 'fleet', text: `Lease ended: a ${ac(p.model).name} was returned to the lessor.` });
    } else {
      const value = aircraftValue(game, p, t);
      p.lease.rent = value * leaseRate(game, air, t, 48); p.lease.endT = t + 48; p.lease.value0 = value;
      alerts.push({ kind: 'fleet', text: `Lease renewed for 4 years on a ${ac(p.model).name} at ${money(p.lease.rent)}/month.` });
    }
  }
}

/** heavy checks: aircraft due this month are out of service for the month and cost money (or leave the fleet) */
export function processChecks(game, air, t, alerts) {
  let cost = 0;
  for (const p of [...air.fleet]) {
    if (p.status === 'check') { p.status = 'active'; }
    if (p.checkT > t || p.status !== 'active') continue;
    const m = ac(p.model);
    if (p.retireAtCheck) {
      const r = disposePlane(game, air, p, t, 'dealer');
      alerts.push({ kind: 'fleet', text: `${m.name} reached its heavy check and was ${p.own === 'lease' ? 'returned' : `sold for ${money(r.proceeds || 0)}`} as instructed.` });
      continue;
    }
    const c = heavyCheckCost(m, t) * (1 + Math.max(0, (t - p.builtT) / 12 - 12) * 0.03) * air.pol.maintPct;
    cost += c; p.status = 'check'; p.checkT = t + rngInt(game, P.heavyCheckMonths[0], P.heavyCheckMonths[1]);
  }
  return cost;
}

/** standing buy orders bid the asking price on matching listings automatically */
export function runStandingOrders(game, air, t) {
  if (!air.standing?.length) return;
  for (const so of air.standing) {
    let open = so.qty - game.market.used.filter((L) => L.offers?.[air.id]?.standing === so.id).length;
    for (const L of game.market.used) {
      if (open <= 0) break;
      if (L.plane.model !== so.model || L.seller === air.id || L.offers[air.id]) continue;
      if ((t - L.plane.builtT) / 12 > so.maxAge || L.ask > so.maxPrice) continue;
      if (so.mode === 'lease' && !L.leasable) continue;
      L.offers[air.id] = { mode: so.mode, amount: L.ask, finance: so.finance, term: so.term || 60, standing: so.id };
      open--;
    }
  }
}

/** the type an aircraft can be converted to this year (the DC-8-61's CFM56 re-engine into the DC-8-71), or null */
export function conversionOf(plane, t) { const y = yearOf(t); return W.aircraft.find((m) => m.convertFrom === plane.model && y >= m.from && y <= m.to + 2) || null; }
export const CONVERT_PCT = 0.42; // of the converted type's new price: new engines and nacelles, the airframe is kept
/** re-engine an aircraft into its converted type: same airframe, cabin, timetable and age */
export function convert(game, air, plane, t) {
  const to = conversionOf(plane, t);
  if (!to) return { ok: false, error: `No conversion is offered for the ${ac(plane.model).name} now.` };
  if (plane.own !== 'own') return { ok: false, error: 'Only aircraft you own can be converted: a leased one belongs to its lessor.' };
  const cost = newPrice(to, t) * CONVERT_PCT;
  if (air.cash + (air.revolver.limit - air.revolver.drawn) < cost) return { ok: false, error: 'Not enough cash.' };
  air.cash -= cost; air.fin.oneTime = (air.fin.oneTime || 0) + cost; plane.book = (plane.book || 0) + cost;
  plane.model = to.id; plane.hush = false;
  if (!air.cfg[to.id]) air.cfg[to.id] = air.cfg[to.convertFrom] || (air.archetype === 'startup' ? 'dense' : 'std');
  return { ok: true, cost, to };
}

export function hushkit(game, air, plane, t) {
  const m = ac(plane.model);
  if (m.stage !== 2 || plane.hush) return { ok: false, error: 'Not needed.' };
  if (!m.hushkit) return { ok: false, error: `No hush kit exists for the ${m.name}.` };
  const cost = newPrice(m, t) * P.hushkitPct;
  if (air.cash + (air.revolver.limit - air.revolver.drawn) < cost) return { ok: false, error: 'Not enough cash.' };
  air.cash -= cost; air.fin.oneTime = (air.fin.oneTime || 0) + cost; plane.hush = true;
  return { ok: true, cost };
}
