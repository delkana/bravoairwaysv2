// People: morale, contracts, negotiation by numbers, strikes.
import { P } from './params.js';
import { cpi } from './world.js';
import { clamp, rngNext, rngInt, fmtT } from './util.js';
import { trailing } from './econ.js';

export const GROUPS = { pilots: 'Pilots', staff: 'Cabin & Ground' };
export const windowOf = (game) => game.settings.window || (game.settings.turnMode === 'clock' ? P.window.clock : P.window.manual);

/** what the union wants this round, as a fraction: more when the airline is profitable or pays below the industry; concessions when it is bleeding */
export function unionAsk(game, air, key) {
  const g = air.labor[key];
  const rev = trailing(air, 12, 'rev'), net = trailing(air, 12, 'net');
  const margin = rev.sum > 0 ? net.sum / rev.sum : 0;
  // pay above the industry norm tempers the ask but does not turn it into a gift: a union offers concessions only to an airline that is losing money
  const base = 0.02 + 0.6 * margin + (g.wage < 1 ? 0.5 : 0.22) * (1 - g.wage);
  return clamp(margin > -0.03 ? Math.max(0.005, base) : base, -0.1, 0.15);
}

/**
 * What the union would sign for a given package. The airline proposes numbers; this returns the smallest raise the union accepts.
 * terms: { term (36..72 months), ps (profit-sharing share 0..0.2), scope (ask for a scope step), prod (ask for a productivity step) }
 */
export function requiredRaise(game, air, key, terms = {}) {
  const g = air.labor[key];
  const ask = unionAsk(game, air, key);
  let need = ask >= 0 ? ask * 0.5 : ask * 0.8; // the union's bottom line sits below its opening ask
  need += ((clamp(terms.term || 48, 36, 72) - 48) / 12) * 0.004;       // longer contracts cost a little more
  need -= clamp(terms.ps || 0, 0, 0.2) * 0.9;                          // profit sharing buys wage restraint
  if (terms.scope && key === 'pilots' && g.scope < P.scopeLevels.length - 1) need += 0.03;
  if (terms.prod && (g.prodSteps || 0) < P.maxProdSteps) need += 0.045;
  let base = (ask >= 0 ? ask * 0.5 : ask * 0.8) + clamp((50 - g.morale) / 50, 0, 1) * 0.02 + (g.mood || 0); // morale and this round's committee (unknown to management) move the bottom line…
  if (ask > 0) base = Math.min(base, ask);                              // …but a union never turns down its own opening figure on a plain deal
  need += base - (ask >= 0 ? ask * 0.5 : ask * 0.8);
  return { ask, need };
}

/** The airline's offer. Signed if it meets the union's bottom line; otherwise talks continue (a hold). */
export function proposeLabor(game, air, key, offer, who = 'default') {
  const g = air.labor[key], t = game.t;
  if (!g.union) return { ok: false, error: 'This group has no union contract; pay follows your wage policy.' };
  if (t < g.endT && !g.open) return { ok: false, error: `The contract runs to ${fmtT(g.endT)}.` };

  const terms = { term: clamp(Math.round(Number(offer.term)) || 48, 36, 72), ps: clamp(Number(offer.ps) || 0, 0, 0.2), scope: !!offer.scope, prod: !!offer.prod };
  const raise = clamp(Number(offer.raise) || 0, -0.15, 0.25);
  const { ask, need } = requiredRaise(game, air, key, terms);
  // a second offer in the same month has to be a real improvement: the union does not sit through a string of half-point probes
  if (who !== 'default' && g.hold && g.offerT === t && raise < (g.lastOffer ?? -1) + 0.005 - 1e-9) return { ok: false, error: `${GROUPS[key]} have already turned down ${((g.lastOffer || 0) * 100).toFixed(1)}% this month. Come back with at least half a point more, or wait for next month's round.` };
  if (raise < need - 1e-9) {
    const gap = need - raise, again = g.offerT === t; g.offerT = t;
    g.hold = true; g.holdWage = g.holdWage || g.wage; g.rejects = again ? (g.rejects || 0) + 1 : 0; g.lastOffer = raise; g.morale = clamp(g.morale - 3 - 2 * g.rejects, 0, 100); // each further rejection in the same month stings more
    g.mood = (g.mood || 0) + 0.002;                                      // every rejected offer hardens the committee a little: probing for the bottom line is not free
    air.log.push({ t, who, text: `${GROUPS[key]} rejected an offer of ${(raise * 100).toFixed(1)}%.` });
    return { ok: true, signed: false, message: `${GROUPS[key]} rejected ${(raise * 100).toFixed(1)}%. ${gap > 0.03 ? 'Their negotiators call it an insult: the two sides are far apart' : gap > 0.012 ? 'Their negotiators say the two sides are still some way apart' : 'Their negotiators say a deal is close'} on these terms. Talks continue: wages are frozen, morale is slipping, and the strike clock is running.` };
  }
  air.decisions = air.decisions.filter((d) => !(d.kind === 'labor' && d.group === key));
  if (g.holdWage) { // signing after a hold: half the erosion is restored and half the saving is paid back
    g.wage = (g.wage + g.holdWage) / 2; const back = (g.holdSaved || 0) * 0.5; air.cash -= back; air.fin.oneTime = (air.fin.oneTime || 0) + back; g.holdWage = null; g.holdSaved = 0;
  }
  g.wage = Math.max(0.55, g.wage * (1 + raise));
  g.morale = clamp(g.morale + (raise - need) * 120 + (raise >= ask && ask > 0 ? 4 : 0), 0, 100);
  g.meetBonus = raise >= ask && ask > 0 ? 6 : 0;
  if (terms.scope && key === 'pilots') g.scope = Math.min(P.scopeLevels.length - 1, g.scope + 1);
  if (terms.prod && (g.prodSteps || 0) < P.maxProdSteps) { g.prod = (g.prod || 0) + 0.04; g.prodSteps = (g.prodSteps || 0) + 1; }
  g.ps = terms.ps;
  air.pol.profitShare = Math.max(air.labor.pilots.ps || 0, air.labor.staff.ps || 0);
  g.endT = t + terms.term; g.open = 0; g.cooling = 0; g.hold = false;
  if (air.strike?.group === key) { air.strike = null; game.news.push({ t, kind: 'airline', title: `Strike at ${air.name} ends`, text: `${GROUPS[key]} return to work under a new contract.` }); }
  air.log.push({ t, who, text: `${GROUPS[key]} contract signed: ${(raise * 100).toFixed(1)}% for ${terms.term} months (wage index ${g.wage.toFixed(2)}).` });
  return { ok: true, signed: true, message: `${GROUPS[key]} signed: ${(raise * 100).toFixed(1)}% over ${terms.term} months.` };
}

export function moraleTarget(air, g, info, t) {
  const norm = g.union ? P.normUnion : P.normNonUnion;
  let target = P.moraleBase + P.moraleWage * (g.wage - norm) + (g.ps || 0) * 80 + (g.meetBonus || 0);
  if (info.growthYoY > 0.05) target += 4; else if (info.growthYoY < -0.05) target -= 8;
  if (air.bankrupt && t < air.bankrupt.sinceT + 36) target -= 10;
  if (info.strain > 0) target -= Math.min(10, info.strain * 30);
  return clamp(target, 5, 95);
}

/** monthly labor update */
export function laborTick(game, air, t, info, alerts) {
  const nFleet = air.fleet.length, W = windowOf(game);
  const infl = t >= 12 ? cpi(t) / cpi(t - 1) - 1 : 0.007;
  for (const key of ['pilots', 'staff']) {
    const g = air.labor[key];
    if (g.hold && g.open > 0) {
      g.morale -= 2.5; g.wage = Math.max(0.5, g.wage * (1 - infl));
      g.holdSaved = (g.holdSaved || 0) + (info.crewCost || 0) * (key === 'pilots' ? 0.6 : 0.4) * (g.holdWage ? (g.holdWage - g.wage) / g.holdWage : 0);
    }
    g.morale = clamp(g.morale + (moraleTarget(air, g, info, t) - g.morale) * P.moraleDrift, 0, 100);
    if (g.wage < 1 && info.growthYoY < 0.08 && !g.hold) g.wage = Math.min(1, g.wage + 0.01 / 12); // seniority creep
    if (!g.union) {
      if (nFleet > 25 && rngNext(game) < 0.03) {
        g.union = true; g.endT = t + 6; g.open = 0;
        if (key === 'pilots') g.scope = Math.min(g.scope, 1);
        alerts.push({ kind: 'people', pri: 2, text: `${GROUPS[key]} have voted to unionise. A first contract is due in 6 months.` });
        game.news.push({ t, kind: 'airline', title: `${air.name} ${GROUPS[key].toLowerCase()} unionise`, text: `Employees at ${air.name} voted for union representation.` });
      }
      continue;
    }
    if (t < g.endT) continue;
    g.open = (g.open || 0) + 1;
    const dec = air.decisions.find((d) => d.kind === 'labor' && d.group === key);
    if (g.open === 1 && !dec) {
      g.mood = (rngNext(game) - 0.5) * 0.03;
      air.decisions.push({ id: `labor-${key}-${t}`, kind: 'labor', group: key, title: `${GROUPS[key]} contract is amendable`, deadlineT: t + W });
      alerts.push({ kind: 'people', pri: 2, text: `${GROUPS[key]} contract is open. Make an offer within ${W} months, or your negotiators will settle about 2.5 points above the union's bottom line.` });
    } else if (dec && t >= dec.deadlineT && !g.hold) {
      const { need } = requiredRaise(game, air, key, { term: 48, ps: g.ps || 0 });
      const give = need + 0.025;                                          // unattended negotiators settle well above the bottom line: bargaining yourself is worth it
      proposeLabor(game, air, key, { raise: give, term: 48, ps: g.ps || 0 }, 'default');
      alerts.push({ kind: 'people', text: `${GROUPS[key]}: your negotiators settled at ${(give * 100).toFixed(1)}% for 4 years.` });
      continue;
    }
    if (g.hold && g.open >= Math.max(6, W) && !air.strike) {
      g.cooling = (g.cooling || 0) + 1;
      if (g.cooling === 1) alerts.push({ kind: 'people', pri: 3, text: `${GROUPS[key]} have been released to strike after a 2-month cooling-off period. Settle now or risk a walkout.` });
      if (g.cooling > 2) {
        const p = 0.04 + P.strikeBase * Math.max(0, (60 - g.morale) / 50);
        if (rngNext(game) < p) {
          air.strike = { group: key, monthsLeft: rngInt(game, 1, 3), ask: Math.max(0.03, unionAsk(game, air, key)) };
          air.rep = Math.max(0, air.rep - 6);
          alerts.push({ kind: 'people', pri: 3, text: `STRIKE: ${GROUPS[key]} have walked out.` });
          game.news.push({ t, kind: 'airline', title: `Strike at ${air.name}`, text: `${GROUPS[key]} at ${air.name} are on strike; ${key === 'pilots' ? 'all mainline flights are grounded' : 'about 60% of flights are cancelled'}.` });
        }
      }
    }
  }
  if (air.strike) {
    air.strike.monthsLeft -= 1;
    if (air.strike.monthsLeft < 0) {
      const key = air.strike.group, g = air.labor[key];
      if (g.holdWage) { g.wage = g.holdWage; g.holdWage = null; g.holdSaved = 0; }
      g.wage *= 1 + air.strike.ask; g.morale = clamp(g.morale + 12, 0, 100); g.endT = t + 48; g.open = 0; g.cooling = 0; g.hold = false;
      air.decisions = air.decisions.filter((d) => !(d.kind === 'labor' && d.group === key));
      air.strike = null;
      alerts.push({ kind: 'people', pri: 2, text: `The ${GROUPS[key]} strike is over: settled at the union's full ask on a 4-year contract.` });
    }
  }
}
