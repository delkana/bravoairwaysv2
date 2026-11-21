// People: pilots and cabin & ground — wages, morale, contracts, and negotiation by numbers. Deep link: #/…/people/pilots | staff
import { html, useState, useEffect, useRef } from '/vendor/preact.mjs';
import { go, money, pct, num, dateOf, dateShort, deadlineLabel, realTimeFor, plural, sum, clamp } from '../lib.js';
import { cx, Panel, Btn, Badge, NumberField, SliderField, EmptyState, Why, tip } from '../ui.js';
import { gloss, Term } from '../glossary.js';
import { K, pts, Stat, Fx, Gauge, Formula } from './_rcpf.js';

const GROUPS = ['pilots', 'staff'];
const SHARE = { pilots: 0.6, staff: 0.4 }; // how the engine splits crew cost between the groups when it books a hold-out
const NAME = { pilots: 'Pilots', staff: 'Cabin & Ground' };

function moraleTarget(me, g, t) {
  const norm = g.union ? K.normUnion : K.normNonUnion;
  let x = K.moraleBase + K.moraleWage * (g.wage - norm) + (g.ps || 0) * 50 + (g.meetBonus || 0);
  const yoy = me.growth?.yoy || 0, strain = me.growth?.strain || 0;
  const parts = [{ label: 'Base', value: K.moraleBase }, { label: `Wage index ${num(g.wage, 2)} against ${num(norm, 2)}`, value: K.moraleWage * (g.wage - norm) }];
  if (g.ps) parts.push({ label: `Profit sharing ${pct(g.ps)}`, value: g.ps * 50 });
  if (g.meetBonus) parts.push({ label: 'Last deal met their ask', value: g.meetBonus });
  if (yoy > 0.05) { x += 4; parts.push({ label: 'The airline is growing', value: 4 }); } else if (yoy < -0.05) { x -= 8; parts.push({ label: 'The airline is shrinking', value: -8 }); }
  if (me.bankrupt && t < me.bankrupt.sinceT + 36) { x -= 10; parts.push({ label: 'Recent bankruptcy', value: -10 }); }
  if (strain > 0) { const v = Math.min(10, strain * 30); x -= v; parts.push({ label: 'Growing too fast', value: -v }); }
  return { target: clamp(x, 5, 95), parts };
}

function Offer({ store, k, g, decision, setResp }) {
  const st = store.game, me = store.me, S = store.staticData, t = st.game.t, W = st.game.window;
  const [raise, setRaise] = useState(() => Math.max(0, Math.round((g.ask || 0) * 1000) / 10)); // percent; starts at the union's own opening figure
  const [term, setTerm] = useState(48), [ps, setPs] = useState(Math.round((g.ps || 0) * 100));
  const [scope, setScope] = useState(false), [prod, setProd] = useState(false);
  const fin = (me.fin || []).slice(-12), n = fin.length || 1;
  const crewYear = (sum(fin, (r) => r.crew) * 12) / n, base = crewYear * SHARE[k];
  const pretax = (sum(fin, (r) => (r.net || 0) + (r.tax || 0) + (r.profitShare || 0)) * 12) / n;
  const canScope = k === 'pilots' && (g.scope ?? 0) < (S?.scope?.length || 4) - 1, canProd = (g.prodSteps || 0) < K.maxProdSteps;
  const cRaise = base * (raise / 100), cProd = prod && canProd ? -base * (1 + raise / 100) * 0.04 : 0;
  const psAll = Math.max(ps / 100, me.labor?.[k === 'pilots' ? 'staff' : 'pilots']?.ps || 0), psNow = me.pol?.profitShare || 0;
  const cPs = Math.max(0, pretax) * (psAll - psNow);
  const back = g.hold ? (g.holdSaved || 0) * 0.5 : 0;
  const shift = ((term - 48) / 12) * 0.4 - ps * 0.3 + (scope && canScope ? 3 : 0) + (prod && canProd ? 4.5 : 0);
  const submit = async () => {
    const r = await store.act({ type: 'labor', group: k, raise: raise / 100, term, ps: ps / 100, scope: scope && canScope, prod: prod && canProd }, { quiet: true });
    setResp(r.ok ? { signed: !!r.signed, text: r.message } : { error: true, text: r.error });
  };
  return html`<div class="rc-offer mt-3">
    <div class="row between"><h3>Your offer</h3><span class="small dim" tabindex="0" data-tip=${gloss('ask')} data-tip-pos="left">The union's opening position: <b class="num" style="color:var(--text)">${g.ask >= 0 ? `a ${pct(g.ask, 1)} raise` : `${pct(-g.ask, 1)} in concessions`}</b></span></div>
    <div class="form-grid mt-3">
      <${NumberField} label="Raise" tip=${gloss('ask', ['Union opened at', g.ask >= 0 ? `a ${pct(g.ask, 1)} raise` : `${pct(-g.ask, 1)} in concessions`], ['Wage index now', num(g.wage, 2)], { note: 'Applied once to the wage index when the contract is signed. Negative = a pay cut.' })} value=${raise} min=${-15} max=${25} step=${0.5} digits=${1} unit="%" onChange=${setRaise} hint="on the wage index, once; negative = a pay cut" />
      <${NumberField} label="Profit sharing" tip=${gloss('profitShare', ['In this group’s contract now', g.ps ? pct(g.ps) : 'none'], ['Rate the airline pays now', psNow ? pct(psNow) : 'none'])} value=${ps} min=${0} max=${20} step=${1} unit="%" onChange=${setPs} hint="of pre-tax profit, every profitable month" />
    </div>
    <div class="mt-3"><${SliderField} label="Contract length" tip=${tip('Contract length', 'Years until this contract can be reopened: 3 to 6.', 'The union wants about 0.4 points more raise for each year beyond four, and settles for 0.4 less for each year under.', ['Signed today it would run to about', dateOf(t + term)], { note: 'Nothing is sent until you press “Make this offer”.' })} value=${term} min=${36} max=${72} step=${6} format=${(v) => `${v / 12} years · ${realTimeFor(v, st)}`} onInput=${setTerm} onCommit=${setTerm} ticks=${['3 years', '6 years']} /></div>
    <div class="col mt-3">
      ${k === 'pilots' && html`<label class=${cx('rc-check', !canScope && 'disabled')} data-tip=${gloss('scope', canScope ? { note: 'Ticking it raises the union’s bottom line by about 3 points. A step, once signed, stays.' } : { warn: 'Already at the loosest scope clause.' })}><input type="checkbox" checked=${scope && canScope} disabled=${!canScope} onChange=${(e) => setScope(e.target.checked)} />
        <span>Ask for scope relief<span class="d">${canScope ? `Next level: ${S?.scope?.[(g.scope ?? 0) + 1]?.label}.` : 'Already at the loosest scope clause.'}</span></span></label>`}
      <label class=${cx('rc-check', !canProd && 'disabled')} data-tip=${gloss('prodStep', canProd ? { note: 'Worth about 4% of this group’s cost, for good. It raises the union’s bottom line by about 4.5 points.' } : { warn: 'All three productivity steps are already in the contract.' })}><input type="checkbox" checked=${prod && canProd} disabled=${!canProd} onChange=${(e) => setProd(e.target.checked)} />
        <span>Ask for a productivity step<span class="d">${canProd ? `Work rules worth 4% of this group's cost, for good (step ${(g.prodSteps || 0) + 1} of ${K.maxProdSteps}).` : 'All three productivity steps are already in the contract.'}</span></span></label>
    </div>
    <div class="mt-3">
      <${Fx} label="The raise, a year" value=${money(cRaise, { sign: true })} tone=${cRaise > 0 ? 'neg' : cRaise < 0 ? 'pos' : ''} note=${`${pct(raise / 100, 1)} of about ${money(base)}: ${NAME[k]} are roughly ${pct(SHARE[k])} of the last twelve months' ${money(crewYear)} crew cost.`} />
      ${cProd !== 0 && html`<${Fx} label="Productivity step, a year" value=${money(cProd, { sign: true })} tone="pos" />`}
      ${(ps > 0 || psNow > 0) && html`<${Fx} label="Profit sharing, a year at last year's profit" value=${money(cPs, { sign: true })} tone=${cPs > 0 ? 'neg' : ''} note=${`The airline pays one profit-sharing rate, the higher of the two contracts (${pct(psAll)} after this deal), on ${money(Math.max(0, pretax))} pre-tax. Nothing in a losing month.`} />`}
      ${back > 0 && html`<${Fx} label="Back pay on signing, once" value=${money(back)} tone="neg" note="Half of what the hold-out has saved so far; half of the wage erosion is restored too." />`}
      <${Fx} label="These terms move the union's bottom line by" value=${pts(shift / 100)} tone=${shift > 0 ? 'neg' : shift < 0 ? 'pos' : ''} note="Against a plain four-year deal with no profit sharing. Where the bottom line itself sits you learn only by offering." />
    </div>
    <div class="row mt-3"><${Btn} kind="primary" tip=${tip('Make this offer', 'The union signs on the spot if the raise meets its hidden bottom line.', 'If it does not: a rejection with a hint, 3 points of morale lost, and a hold-out begins.', { note: 'A signed contract cannot be undone or reopened before it ends.' })} onClick=${submit}>Make this offer<//>
      <span class="small dim" tabindex="0" data-tip=${gloss(g.hold ? 'holdout' : 'laborDefault')}>${g.hold ? 'Talks are in a hold-out: there is no default settlement any more.' : decision ? `No offer by ${deadlineLabel(decision.deadlineT, st)}: your negotiators sign four years at about 2.5 points above the union's bottom line.` : `You have ${plural('month', W)} (${realTimeFor(W, st)}) before your negotiators settle on their own.`}</span></div>
    <div class="mt-3"><${Why} label="what moves the union?" title="The union's bottom line">
      <div class="rc-note">It sits below the opening position: about half of a raise they ask for, or most of the concessions they offer. It is not shown, and each round's bargaining committee has a mood of its own (worth up to a point and a half either way).</div>
      <${Formula}>longer contract: +0.4 pt per year beyond four (−0.4 per year shorter)${'\n'}profit sharing: −0.3 pt per point shared${'\n'}scope relief asked: +3 pts${'\n'}productivity step asked: +4.5 pts${'\n'}morale under 50: up to +2 pts<//>
      <div class="rc-note mt-2">An offer at or above it is signed on the spot. One below it is rejected, costs 3 points of morale (more for each further rejection in the same month, when a new offer must also be at least half a point better), hardens the committee a little and starts a hold-out; the union says only whether the two sides are far apart, some way apart or close. A union offers concessions only to an airline that is losing money, and never turns down its own opening figure on a plain four-year deal. Leave it to your negotiators and they settle about 2.5 points above the bottom line. Meeting the full opening ask lifts morale (+4 now, +6 on the level it settles at).</div><//></div>
  </div>`;
}

function Group({ store, k, focus }) {
  const st = store.game, me = store.me, S = store.staticData, G = st.game, t = G.t, W = G.window;
  const g = me.labor?.[k], ref = useRef(null);
  const [resp, setResp] = useState(null); // the union's answer to the last offer made from this page
  useEffect(() => { if (focus) ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }, [focus]);
  if (!g) return null;
  const { target, parts } = moraleTarget(me, g, t);
  const decision = (me.decisions || []).find((d) => d.kind === 'labor' && d.group === k);
  const striking = me.strike?.group === k;
  const openedT = decision ? decision.deadlineT - W : null, monthsOpen = openedT != null ? t - openedT : null, release = Math.max(6, W);
  const pStrike = 0.04 + K.strikeBase * Math.max(0, (60 - g.morale) / 50);
  const scope = S?.scope?.[g.scope ?? 0];
  const status = striking ? html`<${Badge} kind="bad" tip=${gloss('strike')}>on strike<//>` : g.hold ? html`<${Badge} kind="bad" tip=${gloss('holdout')}>hold-out<//>`
    : g.open && g.union ? html`<${Badge} kind="warn" tip=${tip('Contract open', 'The contract is amendable: make an offer below.', decision && ['Negotiators settle by default', deadlineLabel(decision.deadlineT, st)])}>contract open<//>`
    : g.union ? html`<${Badge} kind="ok" tip=${`Nothing to negotiate until the contract becomes amendable: ${deadlineLabel(g.endT, st)}.`}>under contract<//>`
    : html`<${Badge} tip="No contract, no negotiations and no strikes. With more than 25 aircraft the group may vote to unionise.">no union<//>`;
  const eff = k === 'pilots'
    ? [['On-time performance', pts((g.morale - 56) * 0.0015), '10 points of pilot morale ≈ 1.5 points of on-time'], ['Flights completed', pts((g.morale - 56) * 0.0004, 2), 'unhappy crews call in sick']]
    : [['Attractiveness to travellers', pct((g.morale - 50) * 0.0015, 1, { sign: true }), '10 points of morale ≈ 1.5% on every route'], ['Pull on reputation', `${g.morale >= 56 ? '+' : '−'}${num(Math.abs(0.2 * (g.morale - 56)), 1)}`, 'reputation drifts toward a level that includes 0.2 per point of morale against 56']];
  return html`<div ref=${ref} style="scroll-margin-top:170px"><${Panel} class=${cx(focus && 'rc-focus')} title=${NAME[k]} sub=${g.union ? 'union contract' : 'not unionised'} actions=${status}>
    <div class="rc-cols">
      <div>
        <div class="row between"><span class="small dim"><${Term} id="wage">Wage index<//></span><b class="num big">${num(g.wage, 2)}</b></div>
        <${Gauge} value=${g.wage} min=${0.5} max=${1.5} format=${(v) => num(v, 1)} marks=${[{ at: 1, label: 'industry 1.0' }]} label="Wage index" />
        <p class="muted xs">${g.wage >= 1 ? `${pct(g.wage - 1)} above` : `${pct(1 - g.wage)} below`} the industry's pay for the era. ${k === 'pilots' ? 'Cockpit' : 'Cabin, ramp, station and sales'} costs scale with it.</p>
      </div>
      <div>
        <div class="row between"><span class="small dim"><${Term} id="morale">Morale<//> <${Why} title="Where morale is heading" items=${[...parts.map((p) => ({ label: p.label, value: `${p.value >= 0 && p.label !== 'Base' ? '+' : ''}${num(p.value, 1)}` })), { label: 'Settles at', value: num(target), total: true }]}><div class="rc-note mt-2">Morale moves 8% of the way there each month.</div><//></span><b class="num big">${num(g.morale)}</b></div>
        <${Gauge} value=${g.morale} min=${0} max=${100} format=${(v) => num(v)} marks=${[{ at: target, label: `heading to ${num(target)}` }]} label="Morale" />
        <p class="muted xs">${Math.abs(target - g.morale) < 1.5 ? 'Steady.' : target > g.morale ? `Rising toward ${num(target)}: about ${num((target - g.morale) * K.moraleDrift, 1)} a month.` : `Falling toward ${num(target)}: about ${num((g.morale - target) * K.moraleDrift, 1)} a month.`}${g.hold ? ' The hold-out takes another 2.5 a month.' : ''}</p>
      </div>
    </div>
    <dl class="dl mt-2">
      <dt data-tip="A unionised group works under a contract you negotiate when it becomes amendable, and it can strike. A non-union group has neither.">Union</dt><dd>${g.union ? 'yes' : 'no'}</dd>
      ${g.union && html`<dt data-tip=${tip('Contract', 'Its terms hold until the end date; then it is amendable and talks open.', !g.open && ['Runs to', deadlineLabel(g.endT, st)], ['Time to make an offer once open', `${plural('month', W)} · ${realTimeFor(W, st)}`])}>Contract</dt><dd>${g.open ? (decision ? `open since ${dateOf(openedT)}` : 'amendable now') : `runs to ${deadlineLabel(g.endT, st)}`}</dd>`}
      ${k === 'pilots' && html`<dt><${Term} id="scope">Scope clause<//></dt><dd>${g.union ? `level ${(g.scope ?? 0) + 1} of ${S?.scope?.length || 4}: ${scope?.label || ''}` : 'none (no union)'}</dd>`}
      <dt><${Term} id="prodStep">Productivity steps<//></dt><dd>${num(g.prodSteps || 0)} of ${K.maxProdSteps}${g.prod ? ` · ${pct(g.prod)} off this group's cost` : ''}</dd>
      <dt><${Term} id="profitShare">Profit sharing<//></dt><dd>${g.ps ? pct(g.ps) : 'none'}</dd>
    </dl>
    <div class="mt-2">${eff.map(([label, value, note]) => html`<${Fx} key=${label} label=${`${label}, from morale`} value=${value} note=${note} />`)}</div>

    ${striking && html`<div class="banner bad mt-3"><span class="ico">!</span><div><b><${Term} id="strike">On strike<//>.</b> ${k === 'pilots' ? 'Every mainline flight is grounded' : 'About 60% of flights are cancelled'}${k === 'pilots' && !me.pol?.regionalOwned ? '; contract regional carriers keep flying' : ''}. It lasts ${plural('more month', Math.max(0, me.strike.monthsLeft))} (${realTimeFor(Math.max(0, me.strike.monthsLeft), st)}) and then settles at the union's full ask, ${pct(me.strike.ask, 1)}, on a four-year contract.</div></div>`}
    ${g.hold && !striking && html`<div class="banner warn mt-3"><span class="ico">!</span><div><b><${Term} id="holdout">Hold-out<//>.</b> Your last offer${g.lastOffer != null ? ` (${pct(g.lastOffer, 1)})` : ''} was rejected and talks continue.
      <ul>
        <li>Wages are frozen in dollars: the index has slipped from ${num(g.holdWage, 2)} to ${num(g.wage, 2)} with inflation. On signing, half of that is restored.</li>
        <li>Saved so far: ${money(g.holdSaved || 0)}; half is due as back pay when you sign.</li>
        <li>Morale falls 2.5 a month on top of its normal drift.</li>
        <li>${g.cooling > 2 ? html`<b>The union is free to strike:</b> ${pct(pStrike)} chance each month at today's morale (4% + 15% × (60 − morale) ÷ 50).` : g.cooling > 0 ? `Cooling-off month ${g.cooling} of 2; after it the chance of a walkout is ${pct(pStrike)} a month at today's morale.` : monthsOpen != null ? `Strike clock: ${plural('month', Math.max(0, release - monthsOpen - 1))} (${realTimeFor(Math.max(0, release - monthsOpen - 1), st)}) until the union is released, then a 2-month cooling-off, then ${pct(pStrike)} a month at today's morale.` : `After ${release} months open the union is released to strike following a 2-month cooling-off.`} A strike lasts 1–3 months and settles at the full ask.</li>
      </ul></div></div>`}
    ${!g.union && html`<p class="rc-note mt-3">There is no contract to negotiate. Below the industry's pay the index creeps up about a point a year with seniority (unless the airline grows fast). With more than 25 aircraft there is a 3% chance each month that the group votes to unionise; a first contract then comes due six months later${k === 'pilots' ? ', with a tight scope clause' : ''}.</p>`}
    ${g.union && !g.open && html`<p class="rc-note mt-3">Talks open when the contract becomes amendable. You then have ${plural('month', W)} (${realTimeFor(W, st)}) to make an offer before your negotiators settle about 2.5 points above the union's bottom line. Today the union would open at ${g.ask >= 0 ? `a ${pct(g.ask, 1)} raise` : `${pct(-g.ask, 1)} in concessions`}: 2% plus 0.6 × your profit margin plus half the gap to the industry's pay.</p>`}
    ${resp && html`<div class=${cx('banner mt-3', resp.error ? 'bad' : resp.signed ? 'good' : 'warn')} role="status"><span class="ico">${resp.signed ? '✓' : '!'}</span><div><b>${resp.error ? 'Not sent' : resp.signed ? 'Signed' : 'Rejected'}.</b> ${resp.text}${resp.signed ? ` The new contract runs to ${dateOf(g.endT)}.` : ''}</div></div>`}
    ${g.union && g.open && !striking && html`<${Offer} store=${store} k=${k} g=${g} decision=${decision} setResp=${setResp} />`}
  <//></div>`;
}

export default function People({ store, args = [] }) {
  const st = store.game, me = store.me;
  if (!st || !me) return html`<${EmptyState} title="No airline yet" text="Found an airline to meet its people." />`;
  const focus = GROUPS.includes(args[0]) ? args[0] : null;
  const fin = (me.fin || []).slice(-12), last = fin[fin.length - 1];
  const log = (me.log || []).filter((x) => /contract|rejected|strike|unionis|severance/i.test(x.text)).slice().reverse();
  const inbox = (me.inbox || []).filter((x) => x.kind === 'people').slice(-6).reverse();
  return html`<div>
    ${me.strike && html`<div class="banner bad mb-3"><span class="ico">!</span><div><b>${NAME[me.strike.group]} are on strike</b> for ${plural('more month', Math.max(0, me.strike.monthsLeft))} (${realTimeFor(Math.max(0, me.strike.monthsLeft), st)}). They want ${pct(me.strike.ask, 1)}.</div></div>`}
    <div class="grid">
      <div class="c12"><${Panel}>
        <div class="rc-stats">
          <${Stat} label="Crew cost last month" tip=${tip('Crew cost', 'Cockpit crews, cabin crews and ground staff for the hours flown, at your wage indices.', ['Pilots, about', pct(SHARE.pilots)], ['Cabin & Ground, about', pct(SHARE.staff)], ['Pilot wage index', num(me.labor?.pilots?.wage, 2)], ['Cabin & Ground wage index', num(me.labor?.staff?.wage, 2)])} value=${money(last?.crew)} sub=${last ? `${pct(last.crew / Math.max(1, last.rev - last.net))} of all costs` : 'after the first month'} />
          <${Stat} label="Crew cost, last 12 months" tip="The monthly crew cost summed over the last twelve months, or since founding. A raise is priced against this figure." value=${fin.length ? money(sum(fin, (r) => r.crew)) : '—'} sub=${fin.length && fin.length < 12 ? `${fin.length} months so far` : undefined} />
          <${Stat} label="Profit sharing paid, 12 months" tip=${gloss('profitShare', ['Rate in force', me.pol?.profitShare ? pct(me.pol.profitShare) : 'none'])} value=${fin.length ? money(sum(fin, (r) => r.profitShare)) : '—'} sub=${me.pol?.profitShare ? `${pct(me.pol.profitShare)} of pre-tax profit` : 'no profit sharing'} />
          <${Stat} label="On time" value=${pct(me.ontime, 1)} sub="pilot morale moves it" tip=${gloss('ontime')} />
          <${Stat} label="Capacity growth, year on year" tip=${tip('Capacity growth, year on year', 'Seat-miles flown against a year earlier.', 'Growing more than 5% adds 4 points to the level morale settles at; shrinking more than 5% takes 8 away.', 'Growing faster than about 30% strains the workforce: up to 10 points of morale, and punctuality suffers.')} value=${me.growth?.yoy != null ? pct(me.growth.yoy, 0, { sign: true }) : '—'} sub=${(me.growth?.strain || 0) > 0 ? 'over 30%: straining the workforce' : 'over 5% lifts morale; cuts hurt it'} />
        </div>
      <//></div>
      ${GROUPS.map((k) => html`<div class="c6" key=${k}><${Group} store=${store} k=${k} focus=${focus === k} /></div>`)}
      <div class="c6"><${Panel} title="Contract history" flush=${true} tip="Signed contracts, rejected offers, strikes and severance, newest first. “By default” marks a deal your negotiators signed because no offer was made in time.">
        ${log.length === 0 ? html`<${EmptyState} title="Nothing yet" text="Signed contracts, rejected offers and strikes are recorded here." />` : html`<ul class="plain list scroll-y" style="max-height:300px">${log.map((x, i) => html`<li key=${i}><span class="when">${dateShort(x.t)}</span><div class="grow">${x.text}${x.who === 'default' ? html` <${Badge} tip="Settled by your negotiators because no offer was made in time">by default<//>` : x.who && x.who !== 'system' ? html` <span class="muted xs">${x.who}</span>` : ''}</div></li>`)}</ul>`}
      <//></div>
      <div class="c6"><${Panel} title="From the unions and the shop floor" flush=${true} tip="The latest People messages from your inbox: contract notices, severance and strikes.">
        ${inbox.length === 0 ? html`<${EmptyState} title="No messages" text="Notices about contracts, severance and strikes arrive here and in the inbox on Home." />` : html`<ul class="plain list">${inbox.map((x, i) => html`<li key=${i}><span class="when">${dateShort(x.t)}</span><div class="grow">${x.text}</div></li>`)}</ul>`}
        <div class="rc-note" style="padding:var(--sp-3);border-top:1px solid var(--border)">Cutting the filed schedule by more than 6% in a month pays severance (about two and a half months of the crew cost removed) and costs both groups 4 points of morale. In bankruptcy every contract is reset with wages 20% lower.</div>
      <//></div>
    </div>
  </div>`;
}
