// Finance: statements, unit metrics, balance sheet and cash runway, raising capital, and the score.
// Deep link: #/…/finance/pnl | unit | balance | capital | score
import { html, useState, useMemo } from '/vendor/preact.mjs';
import { go, money, usd, pct, num, cents, compact, dateOf, dateShort, deadlineLabel, realTimeFor, yearOf, monthOf, plural, sum, clamp } from '../lib.js';
import { cx, Panel, Btn, Tabs, PillTabs, Badge, KpiTile, LineChart, StackedBars, Waterfall, Modal, NumberField, SliderField, EmptyState, Why, confirmDialog, tip } from '../ui.js';
import { gloss, Term } from '../glossary.js';
import { K, times, Stat, Fx, Gauge, Formula } from './_rcpf.js';

const TABS = [['pnl', 'Profit and loss'], ['unit', 'Unit metrics'], ['balance', 'Balance sheet & cash'], ['capital', 'Capital'], ['score', 'Score']];
const REV = [['paxRev', 'Tickets'], ['prem', 'Premium cabins'], ['anc', 'Bag and other fees'], ['cargo', 'Belly cargo'], ['card', 'Co-brand card'], ['subsidy', 'EAS subsidy'], ['other', 'Interest and other']];
const OPEX = [['fuel', 'Fuel'], ['crew', 'Crews'], ['maint', 'Maintenance'], ['airport', 'Airport fees'], ['stations', 'Stations and gates'], ['service', 'Onboard service'], ['dist', 'Sales and distribution'], ['regional', 'Regional partners'], ['overhead', 'Overhead']];
const BELOW = [['lease', 'Aircraft leases'], ['deprec', 'Depreciation'], ['interest', 'Interest'], ['oneTime', 'One-time items'], ['gain', 'Gains on asset sales', 1], ['profitShare', 'Profit sharing'], ['tax', 'Tax']];
const COST_KEYS = [
  { key: 'fuel', name: 'Fuel', of: ['fuel'] }, { key: 'crew', name: 'Crews', of: ['crew'] }, { key: 'maint', name: 'Maintenance', of: ['maint'] },
  { key: 'airport', name: 'Airports and stations', of: ['airport', 'stations'] }, { key: 'service', name: 'Onboard service', of: ['service'] }, { key: 'dist', name: 'Sales and distribution', of: ['dist'] },
  { key: 'aircraft', name: 'Aircraft and interest', of: ['lease', 'deprec', 'interest'] }, { key: 'other', name: 'Overhead and other', of: ['overhead', 'regional', 'oneTime', 'profitShare', 'tax'], color: 'var(--s-other)' },
];
const loanPayment = (p, rate, months) => { const r = rate / 12; return r === 0 ? p / months : (p * r) / (1 - Math.pow(1 + r, -months)); };
const LOAN_KIND = { legacy: 'Founding debt', secured: 'Secured on aircraft', aircraft: 'Aircraft loan' };
const LOAN_TIP = { legacy: 'Debt the airline was founded with, at a fixed rate.', secured: 'Borrowed against your owned aircraft on the Capital tab: eight years, rate fixed at signing.', aircraft: 'Taken with an aircraft purchase: twelve years, secured on that aircraft, rate fixed at signing.' };
const TAB_TIP = { pnl: 'The income statement by month or by year, with what is in every line', unit: 'RASM, CASM, yield, load factor and the break-even load factor over time',
  balance: 'What the airline owns and owes, the cash runway and every loan', capital: 'Borrow against aircraft, issue shares, your credit rating and today’s rates', score: 'The stake index, how equity value is worked out, and the decade standings' };
// what is in each line of the statement (hover the line's name)
const LINE_TIP = {
  rev: tip('Revenue', 'Everything earned in the period: the seven lines below.'),
  paxRev: tip('Tickets', 'Fares paid by your passengers, at your leisure and business fares.'),
  prem: tip('Premium cabins', 'What First, Business and Premium Economy passengers paid above the fare they would otherwise have bought. Empty premium seats earn nothing.'),
  anc: tip('Bag and other fees', 'Your checked-bag fee: about 45% of passengers pay it.'),
  cargo: tip('Belly cargo', 'Freight and mail carried in the holds of passenger flights.'),
  card: tip('Co-brand card', 'What the bank pays under your card deal: a share of ticket revenue that grows with the loyalty programme.'),
  subsidy: tip('EAS subsidy', 'Monthly payments for Essential Air Service contracts won on the docket.'),
  other: tip('Interest and other', 'Interest on working cash: the base rate less 4.5 points, on at most three months of revenue.'),
  opex: tip('Operating costs', 'The cost of flying the timetable, before paying for aircraft, debt and tax: the nine lines below.'),
  fuel: tip('Fuel', 'Gallons burned × the price you pay: spot, or your hedge price on the hedged share.'),
  crew: tip('Crews', 'Cockpit crews, cabin crews and ground staff for the hours flown, at your wage indices and productivity steps.'),
  maint: tip('Maintenance', 'Line maintenance by block hour: dearer for older aircraft and small families, scaled by your maintenance spend. Heavy checks are under one-time items.'),
  airport: tip('Airport fees', 'Landing and terminal charges for every departure, at each airport’s cost level.'),
  stations: tip('Stations and gates', 'The monthly overhead of every station, focus city and hub, plus gate rent and slot fees.'),
  service: tip('Onboard service', 'Meals, drinks and entertainment for the passengers carried.'),
  dist: tip('Sales and distribution', 'Commissions, reservations and advertising: a share of ticket revenue, lower with loose fare restrictions.'),
  regional: tip('Regional partners', 'The partners’ rate per block hour for your regional lines.'),
  overhead: tip('Overhead', 'Head office (a share of revenue plus a fixed part), the loyalty programme, lounge running costs, extra fleet families, alliance dues and a regional subsidiary’s fixed cost.'),
  lease: tip('Aircraft leases', 'Rent on leased aircraft, fixed when each lease was signed.'),
  deprec: tip('Depreciation', 'The fall in the book value of owned aircraft. A cost in the accounts; no cash leaves.'),
  interest: tip('Interest', 'On aircraft loans, founding debt and the credit line drawn.'),
  oneTime: tip('One-time items', 'Heavy checks, hush kits and refits, lounge fit-outs, docket purchases, fines, severance, back pay, loan fees, lease-return penalties and lost deposits.'),
  gain: tip('Gains on asset sales', 'Sale price less book value of aircraft sold; a loss shows as a negative. Left out of core earnings, and so of the equity value.'),
  net: tip('Net profit', 'Revenue − operating costs − leases, depreciation, interest and one-time items + gains on sales − profit sharing − tax.'),
};
/** tooltip for a statement line: the glossary where it has the term, else what the line contains */
const lineTip = (k) => (k === 'tax' ? gloss('tax') : k === 'profitShare' ? gloss('profitShare') : k === 'ebitdar' ? gloss('ebitdar') : LINE_TIP[k]);
const termCell = (label, help) => (help ? html`<span class="term" data-tip=${help}>${label}</span>` : label);
const NoData = ({ what = 'Statements' }) => html`<${Panel}><${EmptyState} title="No results yet" text=${`${what} appear after the first month has run.`} /><//>`;

// ---------------------------------------------------------------------------------------------------
// profit and loss
// ---------------------------------------------------------------------------------------------------
function Statement({ cols }) {
  const agg = (c, k) => sum(c.rows, (r) => r[k]);
  const opex = (c) => sum(OPEX, ([k]) => agg(c, k));
  const cell = (v, opts = {}) => html`<td class=${cx(!v && 'z', opts.cls, opts.signed && v < 0 && 'neg')}>${v ? money(v) : '—'}</td>`;
  const line = (cls, label, f, opts, help) => html`<tr class=${cls}><td>${termCell(label, help)}</td>${cols.map((c) => cell(f(c), { ...opts, cls: c.yr ? 'yr' : '' }))}</tr>`;
  return html`<div class="table-wrap"><table class="rc-pnl">
    <thead><tr><th></th>${cols.map((c) => html`<th key=${c.label} title=${c.title}>${c.label}</th>`)}</tr></thead>
    <tbody>
      ${line('grp', 'Revenue', (c) => agg(c, 'rev'), null, lineTip('rev'))}
      ${REV.map(([k, label]) => line('sub', label, (c) => agg(c, k), null, lineTip(k)))}
      ${line('grp', 'Operating costs', (c) => opex(c), null, lineTip('opex'))}
      ${OPEX.map(([k, label]) => line('sub', label, (c) => agg(c, k), null, lineTip(k)))}
      ${line('grp', html`EBITDAR <span class="muted xs" style="font-weight:400">before rent, depreciation, interest, tax</span>`, (c) => agg(c, 'ebitdar'), { signed: true }, lineTip('ebitdar'))}
      ${BELOW.map(([k, label, plus]) => line('sub', plus ? `${label} (+)` : label, (c) => agg(c, k), null, lineTip(k)))}
      ${line('net', 'Net profit', (c) => agg(c, 'net'), { signed: true }, lineTip('net'))}
      <tr><td>${termCell('Net margin', gloss('margin'))}</td>${cols.map((c) => { const rev = agg(c, 'rev'), net = agg(c, 'net'); return html`<td class=${cx(c.yr && 'yr', net < 0 && 'neg')}>${rev ? pct(net / rev, 1) : '—'}</td>`; })}</tr>
      <tr><td>${termCell('Passengers', 'Passengers carried in the period.')}</td>${cols.map((c) => html`<td class=${cx(c.yr && 'yr')}>${compact(agg(c, 'pax'))}</td>`)}</tr>
      <tr><td>${termCell('Load factor', gloss('lf'))}</td>${cols.map((c) => { const asm = agg(c, 'asm'); return html`<td class=${cx(c.yr && 'yr')}>${asm ? pct(agg(c, 'rpm') / asm, 1) : '—'}</td>`; })}</tr>
      <tr><td>${termCell('Cash at the end', 'Cash in the bank at the end of the last month in the column.')}</td>${cols.map((c) => { const v = c.rows[c.rows.length - 1]?.cash; return html`<td class=${cx(c.yr && 'yr', v < 0 && 'neg')}>${money(v)}</td>`; })}</tr>
    </tbody></table></div>`;
}

function PnL({ me }) {
  const fin = me.fin || [];
  const [view, setView] = useState('12');
  const months = useMemo(() => {
    const n = view === '24' ? 24 : 12, rows = fin.slice(-n);
    return [{ label: `Last ${rows.length} mo`, rows, yr: true, title: 'Sum of the months shown' }, ...rows.slice().reverse().map((r) => ({ label: dateShort(r.t), rows: [r] }))];
  }, [fin, view]);
  const years = useMemo(() => {
    const m = new Map(); for (const r of fin) { const y = yearOf(r.t); (m.get(y) || m.set(y, []).get(y)).push(r); }
    return [...m.entries()].sort((a, b) => b[0] - a[0]).map(([y, rows]) => ({ label: rows.length < 12 ? `${y} · ${rows.length} mo` : String(y), rows, title: rows.length < 12 ? `${rows.length} months of ${y} (${me.finLen > fin.length && rows[0] === fin[0] ? 'older months are no longer kept' : 'part year'})` : undefined }));
  }, [fin]);
  if (!fin.length) return html`<${NoData} />`;
  const tail = fin.slice(-24), labels = tail.map((r) => dateShort(r.t));
  const share = tail.map((r) => { const tot = sum(COST_KEYS, (k) => sum(k.of, (x) => r[x])) || 1; return { label: dateShort(r.t), values: Object.fromEntries(COST_KEYS.map((k) => [k.key, sum(k.of, (x) => r[x]) / tot])) }; });
  return html`<div class="grid">
    <div class="c12"><${Panel} title=${view === 'year' ? 'By calendar year' : 'By month'} sub="nominal dollars; costs are shown as positive figures" flush=${true} tip=${gloss('dollars', { note: 'Hover the name of a line for what is in it.' })}
      actions=${html`<${PillTabs} small=${true} value=${view} onChange=${setView} tabs=${[{ id: '12', label: '12 months' }, { id: '24', label: '24 months' }, { id: 'year', label: 'Years' }]} />`}>
      <${Statement} cols=${view === 'year' ? years : months} />
    <//></div>
    <div class="c6"><${Panel} title="Revenue and total cost" sub="a month" tip="Total cost is revenue less net profit: every cost line, tax included. The gap between the two lines is the month's net profit."><${LineChart} height=${230} labels=${labels} format=${(v) => money(v)} series=${[{ name: 'Revenue', data: tail.map((r) => r.rev) }, { name: 'Total cost', data: tail.map((r) => r.rev - r.net), color: 'var(--s8)' }]} /><//></div>
    <div class="c6"><${Panel} title="Where the money goes" sub="share of all costs, by month" tip="Each column is one month's costs split into eight groups, as shares of the total. Airports and stations are one group; so are leases, depreciation and interest."><${StackedBars} height=${230} data=${share} keys=${COST_KEYS} format=${(v) => pct(v)} /><//></div>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// unit metrics
// ---------------------------------------------------------------------------------------------------
function Unit({ me }) {
  const fin = me.fin || [];
  const [span, setSpan] = useState('36');
  if (!fin.length) return html`<${NoData} what="Unit revenue, unit cost and load factors" />`;
  const rows = fin.slice(-(span === 'all' ? 120 : Number(span))), labels = rows.map((r) => dateShort(r.t));
  const last = rows[rows.length - 1], prev = fin.length > 12 ? fin[fin.length - 13] : null;
  const belf = (r) => (r.rasm > 0 ? r.lf * (r.casm / r.rasm) : null);
  const d = (k, scale = 100, unit = '¢') => (prev && prev[k] != null ? { delta: `${last[k] >= prev[k] ? '+' : '−'}${Math.abs((last[k] - prev[k]) * scale).toFixed(2)}${unit} vs a year ago`, trend: Math.sign(last[k] - prev[k]) } : {});
  return html`<div>
    <div class="row between mb-3"><div class="tiles grow">
      <${KpiTile} label="RASM" tip=${gloss('rasm')} value=${cents(last.rasm)} ...${d('rasm')} />
      <${KpiTile} label="CASM" tip=${gloss('casm')} value=${cents(last.casm)} goodWhen="down" ...${d('casm')} />
      <${KpiTile} label="Yield" tip=${gloss('yield')} value=${cents(last.yield)} ...${d('yield')} />
      <${KpiTile} label="Load factor" tip=${gloss('lf')} value=${pct(last.lf, 1)} ...${d('lf', 100, ' pts')} />
      <${KpiTile} label="Break-even load factor" tip=${tip('Break-even load factor', 'How full the flights must be for revenue to cover every cost at today’s fares: load factor × CASM ÷ RASM.', ['Load factor', pct(last.lf, 1)], ['Break-even', pct(belf(last), 1)], ['RASM − CASM', `${last.rasm - last.casm >= 0 ? '+' : '−'}${Math.abs((last.rasm - last.casm) * 100).toFixed(2)}¢`])} value=${pct(belf(last), 1)} goodWhen="down" sub=${belf(last) != null ? `${last.lf >= belf(last) ? 'cleared by' : 'short by'} ${Math.abs((last.lf - belf(last)) * 100).toFixed(1)} pts` : undefined} />
    </div></div>
    <div class="row end mb-2"><${PillTabs} small=${true} value=${span} onChange=${setSpan} tabs=${[{ id: '12', label: '1 year' }, { id: '36', label: '3 years' }, { id: '60', label: '5 years' }, { id: 'all', label: '10 years' }]} /></div>
    <div class="grid">
      <div class="c6"><${Panel} title="Unit revenue against unit cost" sub="cents per available seat-mile" tip=${gloss('spread')}><${LineChart} height=${220} labels=${labels} format=${(v) => cents(v)} series=${[{ name: 'RASM', data: rows.map((r) => r.rasm) }, { name: 'CASM', data: rows.map((r) => r.casm), color: 'var(--s8)' }]} /><//></div>
      <div class="c6"><${Panel} title="Load factor against break-even" sub="share of seat-miles sold" tip="Break-even is load factor × CASM ÷ RASM. A month above the dashed line made money; a month below it lost."><${LineChart} height=${220} labels=${labels} format=${(v) => pct(v)} series=${[{ name: 'Load factor', data: rows.map((r) => r.lf) }, { name: 'Break-even', data: rows.map(belf), color: 'var(--s8)', dashed: true }]} /><//></div>
      <div class="c4"><${Panel} title="Yield" sub="cents per passenger-mile" tip=${gloss('yield')}><${LineChart} height=${190} labels=${labels} format=${(v) => cents(v)} series=${[{ name: 'Yield', data: rows.map((r) => r.yield) }]} /><//></div>
      <div class="c4"><${Panel} title="Passengers" sub="a month" tip="Passengers carried each month. The seasons show here and in yield: you fly one timetable all year."><${LineChart} height=${190} labels=${labels} format=${(v) => compact(v)} series=${[{ name: 'Passengers', data: rows.map((r) => r.pax) }]} /><//></div>
      <div class="c4"><${Panel} title="Capacity" sub="available seat-miles a month" tip="ASMs: seats × miles flown. RPMs: the seat-miles passengers paid for. RPMs ÷ ASMs is the load factor."><${LineChart} height=${190} labels=${labels} format=${(v) => compact(v)} series=${[{ name: 'ASMs', data: rows.map((r) => r.asm) }, { name: 'RPMs (sold)', data: rows.map((r) => r.rpm), muted: true }]} /><//></div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// balance sheet and cash
// ---------------------------------------------------------------------------------------------------
function RepayModal({ store, loan, onClose }) {
  const me = store.me, max = Math.max(0, Math.min(loan.principal, me.cash));
  const [amt, setAmt] = useState(Math.round(max));
  const left = loan.principal - amt;
  return html`<${Modal} narrow=${true} title="Repay a loan early" onClose=${onClose}
    footer=${html`<${Btn} onClick=${onClose}>Cancel<//><${Btn} kind="primary" disabled=${!(amt > 0)} tipPos="top" tip=${amt > 0 ? undefined : tip(null, { warn: max > 0 ? 'Enter an amount above zero.' : 'No cash to repay with.' })} onClick=${() => store.act({ type: 'repay', loanId: loan.id, amount: amt }).then((r) => { if (r.ok) onClose(); })}>Repay ${money(amt)}<//>`}>
    <p class="rc-note mb-3">${LOAN_KIND[loan.kind] || 'Loan'}: ${money(loan.principal)} outstanding at ${pct(loan.rate, 1)}, ${plural('month', loan.months)} to run. You have ${money(me.cash)} in cash.</p>
    <${NumberField} label="Amount" prefix="$" value=${amt} min=${0} max=${Math.round(max)} step=${1e6} onChange=${setAmt} />
    <div class="mt-3">
      <${Fx} label="Interest saved a month" value=${money((amt * loan.rate) / 12)} tone="pos" />
      <${Fx} label="Payment afterwards" value=${left > 1 ? `${money(loanPayment(left, loan.rate, Math.max(1, loan.months)))} a month` : 'loan closed'} was=${`${money(loan.pay)}`} />
    </div>
  <//>`;
}

function Balance({ store }) {
  const st = store.game, me = store.me, g = st.game, fin = me.fin || [];
  const [repay, setRepay] = useState(null);
  const owned = (me.fleet || []).filter((p) => p.own === 'own'), appraisal = sum(owned, (p) => p.value);
  const orderDep = sum(me.orders, (o) => o.deposit), loans = sum(me.loans, (l) => l.principal);
  const rev = me.revolver || { drawn: 0, limit: 0 }, undrawn = Math.max(0, rev.limit - rev.drawn);
  const revRate = (st.world?.baseRate || 0) + (me.credit?.spread || 0) + 0.02;
  // runway: trailing three-month average cash change, projected until cash and the credit line are both gone
  const hist = fin.slice(-12), n = hist.length;
  const k = Math.min(3, n - 1), avg = k > 0 ? (hist[n - 1].cash - hist[n - 1 - k].cash) / k : null;
  const liquid = me.cash + undrawn;
  const hit = avg != null && avg < 0 ? Math.max(1, Math.ceil(liquid / -avg)) : null;
  const horizon = hit != null ? clamp(hit + 2, 6, 24) : 12;
  const labels = [...hist.map((r) => dateShort(r.t)), ...Array.from({ length: horizon }, (_, i) => dateShort(g.t + i))];
  const proj = avg != null ? [...Array(Math.max(0, n - 1)).fill(null), hist[n - 1]?.cash, ...Array.from({ length: horizon }, (_, i) => hist[n - 1].cash + avg * (i + 1))] : [];
  const W = g.window;
  return html`<div class="grid">
    <div class="c5 stack">
      <${Panel} title="What the airline is worth on paper" sub=${dateOf(g.t)}
        tip=${tip('Marked equity', 'Cash + deposits + owned aircraft at appraisal less 10% − loans and the credit line drawn.', 'It is half of the equity value behind your stake index; earnings are the other half.', ['Marked equity', money(me.mark)], ['Equity value', money(me.equity)])}>
        <${Waterfall} share=${false} steps=${[{ label: 'Cash', value: me.cash, total: true }, { label: 'Deposits', value: (me.deposits || 0) + orderDep, note: 'lease deposits and deposits on aircraft orders' },
          { label: 'Aircraft', value: appraisal * 0.9, note: `${plural('owned aircraft', owned.length, 'owned aircraft')} at appraisal less 10% selling cost` }, { label: 'Loans', value: -loans }, rev.drawn > 0 ? { label: 'Credit line drawn', value: -rev.drawn } : null, { label: 'Marked equity', value: me.mark, total: true }]} />
        <dl class="dl mt-3">
          <dt><${Term} id="appraisal">Aircraft at full appraisal<//></dt><dd>${money(appraisal)}</dd>
          <dt data-tip="Leased aircraft belong to their lessors: no value and no debt here. Lenders still count seven years of their rent as debt when they grade your credit.">Leased aircraft</dt><dd>${num((me.fleet || []).length - owned.length)} (not on the balance sheet)</dd>
          <dt><${Term} id="stake">Equity value<//></dt><dd><b>${money(me.equity)}</b></dd>
          <dt data-tip=${`Equity value ÷ shares outstanding. New shares are sold ${pct(K.issueDiscount)} under it.`}>Share price</dt><dd>${usd(me.price || (me.stake0 || 0) / Math.max(1, me.shares?.total || 1), 2)} × ${compact(me.shares?.total)} shares</dd>
          <dt data-tip="The founders' part of all shares. It only ever falls: through share issues and in bankruptcy. The stake index is this share of the equity value.">Founders hold</dt><dd>${pct((me.shares?.founders || 0) / Math.max(1, me.shares?.total || 1), 1)}</dd>
          <dt><${Term} id="tax">Tax losses carried forward<//></dt><dd>${money(me.lossCarry || 0)}</dd>
        </dl>
        <div class="row mt-2"><${Btn} small=${true} kind="ghost" onClick=${() => go('finance', 'score')}>How equity value is worked out<//></div>
      <//>
    </div>
    <div class="c7 stack">
      <${Panel} title="Cash runway" tip=${gloss('runway')} sub="the last year, and where the last three months' trend leads">
        ${n < 2 ? html`<${EmptyState} title="Not enough history" text="The projection needs two months of results." />` : html`<div>
          <${LineChart} height=${230} labels=${labels} format=${(v) => money(v)} zero=${true}
            series=${[{ name: 'Cash', data: [...hist.map((r) => r.cash), ...Array(horizon).fill(null)] }, { name: 'Trend', data: proj, dashed: true, color: 'var(--s1)' }, { name: 'Credit line exhausted', data: labels.map(() => -undrawn), muted: true }]} />
          <div class="rc-cols mt-3">
            <${Stat} label="Cash change a month" value=${money(avg, { sign: true })} tone=${avg < 0 ? 'neg' : 'pos'} sub=${`average of the last ${plural('month', k)}`} tip="Average monthly change in cash: profit, less loan repayments and aircraft bought, plus anything sold, borrowed or raised." />
            <${Stat} label="Cash plus unused credit" value=${money(liquid)} sub=${`${money(undrawn)} of a ${money(rev.limit)} line unused`} tip=${gloss('revolver')} />
            <${Stat} label="Runs out" value=${hit != null ? dateOf(g.t + hit - 1) : 'not on this trend'} tone=${hit != null && hit <= 12 ? 'neg' : ''} sub=${hit != null ? `${plural('month', hit)} · ${realTimeFor(hit, st)}` : 'cash is not falling'} tip=${gloss('insolvency', 'The date cash and the unused credit line are both gone if the last three months repeat.')} />
          </div>
        </div>`}
        <div class=${cx('banner mt-3', me.insolvent > 0 ? 'bad' : '')}><span class="ico">${me.insolvent > 0 ? '!' : 'i'}</span><div>${me.insolvent > 0 ? html`<b><${Term} id="insolvency">Out of cash and credit<//> for ${plural('month', me.insolvent)}.</b> ` : ''}When cash is negative with the credit line full, the airline has ${plural('month', W)} (${realTimeFor(W, st)}) to raise money before it files for <${Term} id="bankruptcy">${me.ctry === 'CA' ? 'CCAA protection' : 'Chapter 11'}<//>: unsecured debt is halved, wages fall 20%, founders are diluted 50–85% and reputation drops 15. A second failure within three years is liquidation.${me.pol?.deputies?.solvency ? ' The solvency deputy cuts losing flying and sells and leases back aircraft before that.' : ' The solvency deputy is off.'}
          ${me.insolvent > 0 && html`<div class="row mt-2"><${Btn} small=${true} tip="Open Capital: borrow against owned aircraft or issue shares" onClick=${() => go('finance', 'capital')}>Raise capital<//><${Btn} small=${true} kind="ghost" tip=${gloss('slb', { note: 'Opens the Fleet screen.' })} onClick=${() => go('fleet')}>Sell or lease back aircraft<//></div>`}</div></div>
      <//>
      <${Panel} title="Debt" sub=${`${money(me.debt)} in all`} flush=${true} tip="Every loan and the credit line. Loan rates are fixed at signing; the credit line floats with the base rate and your credit spread.">
        <div class="table-wrap"><table class="dt roomy">
          <thead><tr><th title="Founding debt, a loan taken with an aircraft purchase, or one borrowed against the fleet on the Capital tab">Loan</th><th class="r" title="Principal still owed">Outstanding</th><th class="r" title="Yearly interest rate. Loans: fixed at signing (the base rate plus your credit spread then). Credit line: today's base rate plus your spread plus 2%.">Rate</th>
            <th class="r" title="Time until the loan is paid off at the scheduled payment">Remaining</th><th class="r" title="Level monthly payment of interest and principal. The credit line pays interest only.">Payment a month</th><th></th></tr></thead>
          <tbody>
            ${(me.loans || []).map((l) => html`<tr key=${l.id}><td title=${LOAN_TIP[l.kind]}>${LOAN_KIND[l.kind] || l.kind || 'Loan'} <span class="muted xs">since ${dateShort(l.startT)}</span></td><td class="r">${money(l.principal)}</td><td class="r">${pct(l.rate, 2)}</td><td class="r">${l.months >= 24 ? `${num(l.months / 12, 1)} years` : plural('month', l.months)}</td><td class="r">${money(l.pay)}</td>
              <td class="r"><${Btn} small=${true} disabled=${!(me.cash > 0)} tipPos="left" tip=${me.cash > 0 ? tip('Repay early', 'Pay down part or all of this loan from cash. You choose the amount next; the payment is recalculated over the months left.', ['Interest on it now', `${money((l.principal * l.rate) / 12)} a month`]) : tip(null, { warn: 'No cash to repay with.' })} onClick=${() => setRepay(l)}>Repay…<//></td></tr>`)}
            <tr><td><${Term} id="revolver">Revolving credit line<//> <span class="muted xs">drawn automatically when cash runs out, repaid automatically above a cash buffer</span></td><td class="r">${money(rev.drawn)}</td><td class="r">${pct(revRate, 2)}</td><td class="r">limit ${money(rev.limit)}</td><td class="r">${rev.drawn ? money((rev.drawn * revRate) / 12) : '—'}</td><td></td></tr>
          </tbody></table></div>
        ${(me.loans || []).length === 0 && html`<div class="muted small" style="padding:var(--sp-2) var(--sp-3)">No loans.</div>`}
      <//>
    </div>
    ${repay && html`<${RepayModal} store=${store} loan=${repay} onClose=${() => setRepay(null)} />`}
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// capital
// ---------------------------------------------------------------------------------------------------
function Capital({ store }) {
  const st = store.game, me = store.me, g = st.game;
  const owned = (me.fleet || []).filter((p) => p.own === 'own'), coll = sum(owned, (p) => p.value), loans = sum(me.loans, (l) => l.principal);
  const room = Math.max(0, coll * K.refiPct - loans);
  const rate = (st.world?.baseRate || 0) + (me.credit?.spread ?? 0.03);
  const [amtM, setAmtM] = useState(() => Math.max(0, Math.floor(room / 2e6)));
  const amount = Math.round(amtM * 1e6);
  const issued = me.issuedThisYear || 0, maxIssue = Math.max(0, K.maxIssuePct - issued);
  const [iss, setIss] = useState(Math.min(0.05, maxIssue));
  const total = me.shares?.total || 1, founders = me.shares?.founders || 0;
  const price = me.price || (me.stake0 || 0) / total; // before the first month the shares are priced at the founding stake
  const raised = total * iss * price * (1 - K.issueDiscount), after = founders / (total * (1 + iss));
  const owner = me.role === 'owner';
  const credit = me.credit || {};
  const lease = st.market?.leaseRate;
  const borrow = async () => { if (await confirmDialog({ title: `Borrow ${money(amount)}?`, text: `Eight years at ${pct(rate, 2)}, ${money(loanPayment(amount, rate, 96))} a month, secured on your aircraft. The ${pct(K.refiFee)} arrangement fee (${money(amount * K.refiFee)}) is paid now.`, confirmLabel: 'Borrow' })) store.act({ type: 'borrow', amount }); };
  const issue = async () => { if (await confirmDialog({ title: `Issue ${pct(iss)} new shares?`, text: `The airline receives about ${money(raised)}. The founders' holding falls from ${pct(founders / total, 1)} to ${pct(after, 1)} for good, and the stake index with it. This cannot be undone.`, confirmLabel: 'Issue shares', danger: true })) store.act({ type: 'issue', pct: iss }); };
  return html`<div class="grid">
    <div class="c6 stack">
      <${Panel} title="Borrow against aircraft" sub="an eight-year secured loan" tip=${gloss('refi', ['Lenders will advance', money(room)], ['Rate today', pct(rate, 2)], { note: 'The fee is paid at once and is not refunded if you repay early.' })}>
        <div class="rc-ctl" style="grid-template-columns:1fr 1fr">
          <div class="col">
            <${NumberField} label="Amount" tip="Millions of dollars to borrow, up to what lenders will advance. Nothing is borrowed until you press Borrow and confirm." prefix="$" unit="M" value=${amtM} min=${0} max=${Math.floor(room / 1e6)} step=${1} onChange=${setAmtM} hint=${`up to ${money(room)}`} />
            <div class="row"><${Btn} kind="primary" disabled=${!(amount > 0) || amount > room}
              tip=${room < 1e6 ? tip(null, { warn: `Nothing to borrow against: lenders advance ${pct(K.refiPct)} of owned aircraft at appraisal (${money(coll * K.refiPct)}) and ${money(loans)} is already borrowed.` })
                : !(amount > 0) ? tip(null, { warn: 'Enter an amount first.' }) : amount > room ? tip(null, { warn: `Lenders will advance at most ${money(room)}.` })
                : tip(`Borrow ${money(amount)}`, `Eight years at ${pct(rate, 2)}, fixed.`, ['Payment', `${money(loanPayment(amount, rate, 96))} a month`], ['Fee, paid now', money(amount * K.refiFee)], { note: 'Asks first. The loan can be repaid early from cash; the fee is not refunded.' })}
              onClick=${borrow}>Borrow ${money(amount)}<//></div>
          </div>
          <div class="side">
            <${Fx} label="Lenders will advance" value=${money(room)} note=${`${pct(K.refiPct)} of ${money(coll)} (${plural('owned aircraft', owned.length, 'owned aircraft')} at appraisal) less ${money(loans)} already borrowed.`} />
            <${Fx} label="Rate" value=${pct(rate, 2)} note=${`Base rate ${pct(st.world?.baseRate, 2)} plus your credit spread ${pct(credit.spread, 2)}, fixed for the term.`} />
            <${Fx} label="Payment" value=${amount ? `${money(loanPayment(amount, rate, 96))} a month` : '—'} note=${amount ? `Fee ${money(amount * K.refiFee)} now; ${money(loanPayment(amount, rate, 96) * 96 - amount)} of interest over eight years.` : undefined} />
          </div>
        </div>
      <//>
      <${DividendPanel} store=${store} me=${me} />
      <${Panel} title="Issue shares" tip=${gloss('issue')} sub=${`at most ${pct(K.maxIssuePct)} of the shares a year, sold ${pct(K.issueDiscount)} under the share price`}>
        ${maxIssue < 0.01 ? html`<p class="muted">This year's limit is used up (${pct(issued)} issued). It resets in January.</p>` : html`<div class="rc-ctl" style="grid-template-columns:1fr 1fr">
          <div class="col">
            <${SliderField} label="New shares" tip=${tip('New shares', `New shares as a share of those outstanding. They are sold ${pct(K.issueDiscount)} under the share price and the cash goes to the airline.`, ['Left this year', pct(maxIssue)], ['Founders hold now', pct(founders / total, 1)], { note: 'Nothing is issued until you press Issue and confirm.' })} value=${iss} min=${0.01} max=${Math.round(maxIssue * 100) / 100} step=${0.01} format=${(v) => pct(v)} onInput=${setIss} onCommit=${setIss} ticks=${['1%', pct(maxIssue)]} />
            <div class="row"><${Btn} kind="danger" disabled=${!owner} tip=${owner ? tip(`Issue ${pct(iss)} new shares`, ['Cash raised', money(raised)], ['Founders’ holding', `${pct(founders / total, 1)} → ${pct(after, 1)}`], ['Stake index, all else equal', `${num(me.score?.idx)} → ${num((((me.equity + raised * 0.5) * after) / (me.stake0 || 1)) * 100)}`], { note: 'Asks first. Cannot be undone: there are no buybacks.' }) : tip(null, { warn: 'Only the owner can issue shares.' })} onClick=${issue}>Issue ${pct(iss)}<//></div>
            ${issued > 0 && html`<p class="muted small">${pct(issued)} already issued this year.</p>`}
          </div>
          <div class="side">
            <${Fx} label="Cash raised" value=${money(raised)} tone="pos" note=${`${compact(total * iss)} shares at ${usd(price * (1 - K.issueDiscount), 2)} (share price ${usd(price, 2)}).`} />
            <${Fx} label="Founders' holding" value=${pct(after, 1)} was=${pct(founders / total, 1)} tone="neg" note="Your score is the founders' share of equity value: new cash adds to equity, the smaller share takes away. No money leaves the airline as dividends or buybacks, ever." />
            <${Fx} label="Stake index, all else equal" value=${num((((me.equity + raised * 0.5) * after) / (me.stake0 || 1)) * 100)} was=${num(me.score?.idx)} note="Counting the new cash at half weight, as the equity value does." />
          </div>
        </div>`}
      <//>
    </div>
    <div class="c6 stack">
      <${Panel} title="Credit rating" tip=${gloss('credit')} sub="what lenders and lessors think of you">
        <div class="row between"><span class="rc-stat"><span class="v">${credit.grade || '—'}</span></span><span class="small dim num">score ${num(credit.score)} of 100</span></div>
        <${Gauge} value=${credit.score} min=${0} max=${100} format=${(v) => num(v)} marks=${[{ at: 20, label: 'CCC' }, { at: 40, label: 'B' }, { at: 55, label: 'BB' }, { at: 70, label: 'BBB' }, { at: 85, label: 'A' }]} label="Credit score" />
        <div class="mt-2">
          <${Fx} label="Credit spread" value=${pct(credit.spread, 2)} note="Added to the base rate on new loans, the credit line (plus 2%) and lease rates." />
          <${Fx} label="Leverage" value=${`${num(credit.lev, 1)}×`} note="Debt plus seven times annual lease rent, less cash, over twelve months' EBITDAR. Each turn of leverage costs 9 points; losses and a recent bankruptcy cost more." />
          <${Fx} label=${html`<${Term} id="revolver">Credit line<//>`} value=${money(me.revolver?.limit)} note=${`About ${pct(K.creditLinePctRev)} of a month's revenue${credit.score <= 30 ? ' (halved while the score is 30 or under)' : ''}; ${money(me.revolver?.drawn || 0)} drawn.`} />
        </div>
        <${Why} label="formula" title="Credit"><${Formula}>leverage = (debt + 7 × lease rent a year − cash) ÷ EBITDAR (12 months), 0 to 12${'\n'}+ up to 6 when the last 12 months lost money${'\n'}score = 100 − 9 × leverage (−25 for three years after bankruptcy)${'\n'}spread = 1% + (100 − score) × 0.07%<//><//>
      <//>
      <${Panel} title="The price of money today" tip="What borrowing, leasing and holding cash cost this month. A loan or lease signed today keeps today's rate; the credit line floats.">
        <div class="rc-cols">
          <${Stat} label="Base rate" value=${pct(st.world?.baseRate, 2)} sub="the era's prime rate" tip=${`The era's prime interest rate. Loans, leases and the credit line are priced from it; working cash earns it less ${pct(K.cashYieldSpread, 1)}.`} />
          <${Stat} label="Your loan rate" value=${pct(rate, 2)} sub="secured, eight years" tip=${tip('Your loan rate', 'The base rate plus your credit spread, fixed for the life of a loan signed today.', ['Base rate', pct(st.world?.baseRate, 2)], ['Your credit spread', pct(credit.spread, 2)], ['Credit grade', credit.grade])} />
          <${Stat} label="Lease rate" value=${lease != null ? `${pct(lease, 2)} a month` : '—'} sub=${lease != null ? `of the aircraft's value · ${pct(lease * 12, 1)} a year` : undefined} tip=${gloss('lease', 'The rate shown is for a five-year lease on a used aircraft.')} />
        </div>
        <p class="rc-note mt-3">Lease rent = value × ((real base rate, at least 1%, + your credit spread + 1.5%) ÷ 12 + 0.5%). A sale and leaseback pays 90% of appraisal now for that rent afterwards (Fleet). Idle cash earns the base rate less ${pct(K.cashYieldSpread, 1)}${st.world?.baseRate > K.cashYieldSpread ? `: ${pct(st.world.baseRate - K.cashYieldSpread, 2)} today` : ': nothing today'}.</p>
      <//>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
// score
// ---------------------------------------------------------------------------------------------------
function Score({ store }) {
  const st = store.game, me = store.me, g = st.game, fin = me.fin || [], S = store.staticData;
  const hist = me.score?.hist || [];
  const core5 = sum(fin.slice(-K.equityMonths), (r) => r.core) / (K.equityMonths / 12);
  const mark = me.mark, floor = K.equityBookFloor * mark, blend = 0.5 * mark + 0.5 * K.equityMultiple * core5;
  const fShare = (me.shares?.founders || 0) / Math.max(1, me.shares?.total || 1);
  const live = (st.airlines || []).filter((a) => !a.dead).sort((a, b) => b.idx - a.idx), rank = live.findIndex((a) => a.id === me.id) + 1;
  const decades = (st.decades || []).map((d) => ({ d, row: (d.rows || []).find((r) => r.id === me.id), pos: (d.rows || []).findIndex((r) => r.id === me.id) + 1 })).filter((x) => x.row);
  const ptsCurve = S?.params?.decadePts || [10, 8, 6, 5, 4, 3, 2, 1, 1, 1];
  const ends = [1990, 2000, 2010, 2020, 2031].filter((y) => y >= g.year && y <= yearOf(g.tEnd)), nextEnd = ends[0] ?? yearOf(g.tEnd);
  const nextT = Math.min(g.tEnd, (nextEnd - 1981) * 12 + 11);
  return html`<div class="grid">
    <div class="c7 stack">
      <${Panel} title="Stake index" tip=${gloss('stake')} sub="the founders' share of equity value, 100 at founding" actions=${html`<${Btn} small=${true} tipPos="left" tip="Open Industry › Standings: every airline's index and points" onClick=${() => go('industry', 'standings')}>All airlines<//>`}>
        <div class="rc-stats mb-3">
          <${Stat} label="Index now" tip=${gloss('stake')} value=${num(me.score?.idx)} sub=${rank ? `${rank}${['st', 'nd', 'rd'][rank - 1] || 'th'} of ${live.length}` : undefined} />
          <${Stat} label="Decade points" tip=${gloss('decadePts')} value=${num(me.score?.pts, (me.score?.pts || 0) % 1 ? 1 : 0)} sub=${`${plural('decade', (st.decades || []).length)} scored`} />
          <${Stat} label="Equity value" tip="The greater of 35% of marked equity, or half marked equity plus half of 7 × average yearly core earnings over five years. Worked out step by step on the right." value=${money(me.equity)} sub=${`founders hold ${pct(fShare, 1)}`} />
          <${Stat} label="Next standings" tip=${tip('Next standings', `Decade points are awarded at the end of ${dateOf(nextT)}, on the index averaged over the last ${nextT >= g.tEnd ? 60 : 24} months.`, ['Time until then', realTimeFor(nextT - g.t + 1, st)])} value=${dateOf(nextT)} sub=${realTimeFor(nextT - g.t + 1, st)} />
        </div>
        ${hist.length < 2 ? html`<${EmptyState} title="The index starts moving with the first results" />` : html`<${LineChart} height=${250} area=${true} labels=${hist.map((_, i) => dateShort(g.t - hist.length + i))} format=${(v) => num(v)} series=${[{ name: 'Stake index', data: hist, color: me.color }]} />`}
      <//>
      <${Panel} title="Your decades" flush=${true} tip=${gloss('decadePts')}>
        ${decades.length === 0 ? html`<${EmptyState} title="No decade has closed yet" text=${`The first standings are drawn up in ${dateOf(nextT)}.`} />` : html`<div class="table-wrap"><table class="dt roomy"><thead><tr><th>Decade</th><th class="r" title="Your place by total points in the decade">Place</th><th class="r" title="Your stake index at the decade's end, averaged over its last 24 months (60 for the final decade)">Index</th><th class="r" title="Growth of the index within the decade, from your own starting index or half the field's median, whichever is higher">Growth</th>
            <th class="r" title="Points for your rank by growth: half the place's points">Growth pts</th><th class="r" title="Points for your rank by the founders' stake in constant dollars at the decade's end: half the place's points">Stake pts</th><th class="r" title="Growth points + stake points">Points</th></tr></thead>
          <tbody>${decades.map(({ d, row, pos }) => html`<tr key=${d.label}><td>${d.label}${row.late ? html` <span class="badge" title="Joined during the decade: capped at 5 points">late</span>` : ''}${row.dead ? html` <span class="badge bad" title="Liquidated during the decade: no points">out</span>` : ''}</td><td class="r">${pos} of ${d.rows.length}</td><td class="r">${num(row.end)}</td><td class="r">${pct(row.growth, 0, { sign: true })}</td><td class="r">${num(row.growthPts, 1)}</td><td class="r">${num(row.valuePts, 1)}</td><td class="r"><b>${num(row.pts, 1)}</b></td></tr>`)}</tbody></table></div>`}
      <//>
    </div>
    <div class="c5 stack">
      <${Panel} title="How equity value is worked out" sub=${dateOf(g.t)} tip=${gloss('stake')}>
        <${Waterfall} share=${false} steps=${[{ label: '½ marked equity', value: 0.5 * mark, total: true, note: `marked equity ${money(mark)}: cash, deposits and aircraft at 90% of appraisal, less debt` }, { label: '½ × 7 × earnings', value: 0.5 * K.equityMultiple * core5, note: `core earnings average ${money(core5)} a year over five years` }, { label: 'Blend', total: true }]} />
        <dl class="dl mt-3">
          <dt data-tip="Net profit without gains on asset sales and forgiven debt, averaged per year over the last 60 months. Months before the airline existed count as zero.">Core earnings, five-year average</dt><dd>${money(core5)} a year${fin.length < K.equityMonths ? ` (${fin.length} of 60 months: the rest count as zero)` : ''}</dd>
          <dt>Floor: 35% of marked equity</dt><dd>${money(floor)}</dd>
          <dt>Equity value: the higher of the two</dt><dd><b>${money(me.equity)}</b>${blend < floor ? ' (the floor applies)' : ''}</dd>
          <dt>Founders' share</dt><dd>${pct(fShare, 1)} = ${money(me.equity * fShare)}</dd>
          <dt data-tip="What the founders' shares were worth when the airline was founded: half of its marked equity then. It is the 100 of the index.">Stake at founding</dt><dd>${money(me.stake0)}</dd>
          <dt>Stake index</dt><dd><b>${num(me.score?.idx)}</b></dd>
        </dl>
        <${Why} label="formula" title="Equity value and the index"><${Formula}>marked equity = cash + deposits + 90% of aircraft appraisal − debt${'\n'}equity value = max(35% × marked equity,${'\n'}    ½ × marked equity + ½ × 7 × average annual core earnings over 5 years)${'\n'}stake index = equity value × founders' share ÷ stake at founding × 100<//>
          <div class="rc-note mt-2">Core earnings leave out gains on asset sales and forgiven debt, and months before the airline existed count as zero, so a young airline's earnings build into its value over five years.</div><//>
      <//>
      <${Panel} title="Decade standings" tip=${gloss('decadePts')}>
        <p class="rc-note">Standings are drawn up at the end of 1990, 2000, 2010, 2020 and the campaign (${yearOf(g.tEnd)}), on the index averaged over the last 24 months (60 for the final one).</p>
        <p class="rc-note"><b>Half the points</b> rank growth of the index within the decade, measured from your own starting index or half the field's median, whichever is higher. <b>The other half</b> rank the founders' stake in constant dollars at the end. So both what you made of it and how big you built count.</p>
        <div class="row tight mt-2">${ptsCurve.map((p, i) => html`<span class="chip" key=${i} title=${`Place ${i + 1}: ${p} points in all, ${p / 2} from each ranking`}><span class="muted">${i + 1}.</span><b class="num">${p}</b></span>`)}</div>
        <p class="rc-note mt-2">Each ranking pays half of those points. An airline founded during the decade scores at most 5; a liquidated one scores nothing that decade. The champion has the most points; the final index breaks ties.</p>
      <//>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
export default function Finance({ store, args = [] }) {
  const st = store.game, me = store.me;
  if (!st || !me) return html`<${EmptyState} title="No airline yet" text="Found an airline to see its books." />`;
  const tab = TABS.some(([id]) => id === args[0]) ? args[0] : 'pnl';
  const last = me.fin?.length ? me.fin[me.fin.length - 1] : null, yr = (me.fin || []).slice(-12);
  return html`<div>
    <div class="row between mb-3" style="align-items:flex-end">
      <${Tabs} value=${tab} onChange=${(id) => go('finance', id === 'pnl' ? null : id)} tabs=${TABS.map(([id, label]) => ({ id, label, tip: TAB_TIP[id], badge: id === 'balance' && me.insolvent > 0 ? '!' : null, badgeKind: 'bad' }))} />
      <div class="row loose small dim nowrap hide-sm" style="padding-bottom:6px">
        <span tabindex="0" data-tip-pos="left" data-tip=${gloss('cashYield', ['Cash', money(me.cash)], ['Unused credit line', money(Math.max(0, (me.revolver?.limit || 0) - (me.revolver?.drawn || 0)))])}>Cash <b class="num" style="color:var(--text)">${money(me.cash)}</b></span><span tabindex="0" data-tip-pos="left" data-tip=${tip('Debt', 'Loans outstanding plus the credit line drawn. Leases are not debt here, but lenders count them when they grade your credit.', ['Loans', money(sum(me.loans, (l) => l.principal))], ['Credit line drawn', money(me.revolver?.drawn || 0)])}>Debt <b class="num" style="color:var(--text)">${money(me.debt)}</b></span>
        ${last && html`<span tabindex="0" data-tip-pos="left" data-tip="Net profit summed over the last twelve months, or since founding.">Net, 12 months <b class=${cx('num', sum(yr, (r) => r.net) < 0 && 'neg')} style=${sum(yr, (r) => r.net) < 0 ? null : 'color:var(--text)'}>${money(sum(yr, (r) => r.net))}</b></span>`}
        <span tabindex="0" data-tip-pos="left" data-tip=${gloss('credit')}>Credit <b style="color:var(--text)">${me.credit?.grade || '—'}</b></span>
      </div>
    </div>
    ${tab === 'pnl' && html`<${PnL} me=${me} />`}
    ${tab === 'unit' && html`<${Unit} me=${me} />`}
    ${tab === 'balance' && html`<${Balance} store=${store} />`}
    ${tab === 'capital' && html`<${Capital} store=${store} />`}
    ${tab === 'score' && html`<${Score} store=${store} />`}
  </div>`;
}

/** Dividends: a use for cash the airline cannot put to work. The market values idle cash at about half; paid out, it counts in full. */
function DividendPanel({ store, me }) {
  const [amtM, setAmtM] = useState(0);
  const room = Math.max(0, (me.cash || 0) - (me.divKeep || 0)), amount = Math.round((amtM || 0) * 1e6);
  const owner = me.role === 'owner' || me.role == null;
  const why = !owner ? 'Only the owner can declare a dividend.' : room < 1e5 ? `The board keeps four months of costs in hand (${money(me.divKeep || 0)}): there is nothing spare to pay out.` : !(amount > 0) ? 'Enter an amount first.' : amount > room ? `At most ${money(room)} can be paid out.` : null;
  const pay = async () => { if (await confirmDialog({ title: `Pay a dividend of ${money(amount)}?`, text: 'The cash leaves the airline for good. The founders’ share of it is added to your index and decade score in full; cash left idle in the airline counts for about half as much.', confirmLabel: 'Pay the dividend' })) { const r = await store.act({ type: 'dividend', amount }); if (r?.ok) setAmtM(0); } };
  return html`<${Panel} title="Pay a dividend" sub="a use for cash the airline cannot put to work" tip=${tip('Dividend', 'Your company is valued half on what it owns and half on what it earns, so cash sitting idle counts for about half its face value. Paid to shareholders it counts in full: the founders’ share is added to your index and to the decade score.', ['Paid so far', money(me.divPaid || 0)], ['Kept in hand', money(me.divKeep || 0)], { note: 'It cannot be taken back, and an airline that runs short afterwards borrows at its own credit rating.' })}>
    <div class="rc-ctl" style="grid-template-columns:1fr 1fr">
      <div class="col">
        <${NumberField} label="Amount" prefix="$" unit="M" value=${amtM} min=${0} max=${Math.floor(room / 1e6)} step=${1} onChange=${setAmtM} hint=${`up to ${money(room)}`} />
        <div class="row"><${Btn} kind="primary" disabled=${!!why} tip=${why ? tip(null, { warn: why }) : tip(`Pay ${money(amount)}`, 'Counts in full toward your index and decade score.', { note: 'Cannot be undone.' })} onClick=${pay}>Pay dividend<//></div>
      </div>
      <div class="muted small">Paid so far: <b>${money(me.divPaid || 0)}</b>. A growing airline has better uses for cash: aircraft, slots, a second hub. A mature one that has run out of them returns it.</div>
    </div>
  <//>`;
}
