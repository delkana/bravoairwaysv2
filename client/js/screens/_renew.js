// The fleet-renewal deputy control, shared by Commercial › Deputies (the full version) and Fleet › Aircraft (a compact row
// next to the spares controls). Server contract: action `policy { key: 'deputies.renew', value: <age in years 10–40> | null }`,
// state `me.pol.deputies.renew` (null = off). Away / holiday airlines run it at AWAY_AGE automatically.
import { html, useState, useEffect } from '/vendor/preact.mjs';
import { num, plural, href } from '../lib.js';
import { cx, Btn, Toggle, SliderField, tip, confirmDialog } from '../ui.js';
import { gloss } from '../glossary.js';

export const RENEW_MIN = 10, RENEW_MAX = 40, RENEW_DEFAULT = 24, AWAY_AGE = 26;
export const RENEW_NAME = 'Fleet renewal';
/** exactly what the deputy does (one paragraph; used wherever the deputies are described) */
export const RENEW_TEXT = 'Every quarter, aircraft older than the age you set hand their timetables to younger aircraft. Idle younger aircraft beyond the spares you keep are used first; '
  + 'otherwise the deputy bids on a suitable used aircraft (leasing it if cash is tight) or orders a new one — at most two acquisitions a quarter — swaps the timetable over when the replacement arrives, '
  + 'and then sells the old aircraft or returns it to its lessor. It prefers aircraft families already in your fleet and reports every step in the inbox as “Fleet renewal: …”.';
export const RENEW_AWAY_TEXT = `Away and holiday airlines run it at ${AWAY_AGE} years automatically.`;

const clampAge = (v) => Math.max(RENEW_MIN, Math.min(RENEW_MAX, Math.round(Number(v) || RENEW_DEFAULT)));
/** tooltip of the on/off switch: what the deputy does (glossary), what it would touch today, and that it can be switched off again */
const renewTip = (me, age, on, away) => { const s = renewSummary(me, age), cover = Math.min(s.oldScheduled, s.younger);
  return gloss('depRenew', ['Renewal age', `${age} years${on || away ? '' : ' (when switched on)'}`], ['Scheduled aircraft older than that', `${num(s.oldScheduled)}${s.oldScheduled > cover ? ` · ${num(s.oldScheduled - cover)} to buy or lease` : ''}`],
    away ? { warn: `This airline is away: the deputy runs at ${AWAY_AGE} years and cannot be changed until someone gives an order.` } : { note: 'Switching it on or off is free and takes effect when the next quarter starts. What it has bought or sold stays bought or sold.' }); };
const AGE_TIP = tip('Renewal age', 'Scheduled aircraft older than this hand their timetables to younger aircraft, a few each quarter.', `Between ${RENEW_MIN} and ${RENEW_MAX} years. A low age keeps maintenance, punctuality and reputation up and costs capital; a high age flies aircraft until they are nearly worn out.`, { note: 'Change it at any time.' });

/**
 * What the deputy would find today, from me.fleet and me.spareTarget (null-safe):
 * → { n, avgAge, oldScheduled (scheduled aircraft older than `age`), oldIdle, younger (idle younger aircraft beyond the spare targets), oldest }
 */
export function renewSummary(me, age) {
  const fleet = me?.fleet || [], ages = fleet.map((p) => Number(p.age) || 0);
  const byModel = new Map();
  let oldScheduled = 0, oldIdle = 0;
  for (const p of fleet) {
    const a = Number(p.age) || 0, timed = p.chain?.length > 0;
    if (a > age) { if (timed) oldScheduled++; else oldIdle++; }
    if (!timed && p.status === 'active') { const e = byModel.get(p.model) || byModel.set(p.model, { idle: 0, young: 0 }).get(p.model); e.idle++; if (a <= age) e.young++; }
  }
  let younger = 0; // idle aircraft of a type beyond the spares being kept, as far as they are young enough
  for (const [model, e] of byModel) younger += Math.min(e.young, Math.max(0, e.idle - (me?.spareTarget?.[model] || 0)));
  return { n: fleet.length, avgAge: fleet.length ? ages.reduce((s, x) => s + x, 0) / fleet.length : null, oldScheduled, oldIdle, younger, oldest: fleet.length ? Math.max(...ages) : null };
}

/** the live summary as one line of text pieces */
function SummaryLine({ me, age, on }) {
  const s = renewSummary(me, age);
  if (!s.n) return html`<span class="muted small">No aircraft yet.</span>`;
  const cover = Math.min(s.oldScheduled, s.younger), buy = s.oldScheduled - cover;
  return html`<span class="small dim" aria-live="polite">
    <span data-tip=${tip('Due for renewal', `Aircraft on a timetable that are older than ${age} years: the ones the deputy would replace, oldest first.`, s.oldIdle ? ['Idle aircraft over the age', `${num(s.oldIdle)} (not replaced: they fly nothing)`] : null)}><b class=${cx('num', s.oldScheduled > 0 && 'warn-text')}>${num(s.oldScheduled)}</b> scheduled ${s.oldScheduled === 1 ? 'aircraft is' : 'aircraft are'} older than ${age} years</span>
    · <span data-tip=${gloss('age', ['Fleet average', `${num(s.avgAge, 1)} years`], ['Oldest', `${num(s.oldest, 1)} years`])}>average fleet age <b class="num">${num(s.avgAge, 1)}</b> years (oldest ${num(s.oldest, 1)})</span>
    · <span data-tip=${tip('Ready to swap in', `Idle aircraft no older than ${age} years, beyond the spares you asked to keep of each type. The deputy uses these before it buys anything.`)}><b class="num">${num(s.younger)}</b> idle younger aircraft available beyond your spare targets</span>${s.oldScheduled > 0 ? html` — ${cover > 0 ? `${plural('swap', cover)} can come from the idle fleet` : 'nothing idle to swap in'}${buy > 0 ? `${cover > 0 ? ', ' : '; '}${plural('replacement', buy)} would have to be bought or leased (at most two a quarter)` : ''}` : on ? ' — nothing to renew at this age' : ''}
  </span>`;
}

/**
 * RenewControl: toggle + age (slider, or a stepper when `compact`) + live summary. props: store, compact (the one-row version for Fleet)
 */
export function RenewControl({ store, compact }) {
  const me = store.me, saved = me?.pol?.deputies?.renew ?? null, away = !!me?.away;
  const on = saved != null;
  const [age, setAge] = useState(clampAge(saved ?? (away ? AWAY_AGE : RENEW_DEFAULT)));
  useEffect(() => { setAge(clampAge(saved ?? (away ? AWAY_AGE : RENEW_DEFAULT))); }, [saved, away]);
  if (!me) return null;
  const send = (value) => store.act({ type: 'policy', key: 'deputies.renew', value });
  const toggle = (v) => send(v ? clampAge(on ? age : RENEW_DEFAULT) : null); // switched on: 24 years unless an age is already set
  const step = (d) => { const v = clampAge(age + d); setAge(v); return send(v); };
  const shownAge = away ? AWAY_AGE : age; // an away airline runs it at 26 whatever is saved

  if (compact) {
    return html`<div class="nsf-note row" style="gap:var(--sp-3);align-items:center" role="group" aria-label="Fleet renewal deputy">
      <${Toggle} label=${`${RENEW_NAME} deputy`} checked=${on || away} disabled=${away} onChange=${toggle}
        tip=${renewTip(me, shownAge, on, away)} />
      ${(on || away) && html`<span class="row tight nowrap">replace aircraft older than
        <span class="nsf-stepper" role="group" aria-label="Renewal age in years">
          <${Btn} small=${true} icon=${true} disabled=${away || age <= RENEW_MIN} tip=${away ? tip(null, { warn: `Away airlines run it at ${AWAY_AGE} years.` }) : age <= RENEW_MIN ? tip(null, { warn: `${RENEW_MIN} years is the youngest renewal age.` }) : 'Renew one year earlier: more aircraft are due'} aria-label="One year younger" onClick=${() => step(-1)}>−<//>
          <b class="num" aria-live="polite" data-tip=${AGE_TIP}>${shownAge}</b>
          <${Btn} small=${true} icon=${true} disabled=${away || age >= RENEW_MAX} tip=${away ? tip(null, { warn: `Away airlines run it at ${AWAY_AGE} years.` }) : age >= RENEW_MAX ? tip(null, { warn: `${RENEW_MAX} years is the oldest renewal age.` }) : 'Renew one year later: fewer aircraft are due'} aria-label="One year older" onClick=${() => step(1)}>+<//>
        </span> years</span>`}
      <${SummaryLine} me=${me} age=${shownAge} on=${on || away} />
      <span class="spacer"></span>
      <a class="small" href=${href('commercial', 'deputies')} title="The other deputies: pricing, load-factor rule, growth, fleet, solvency, lease renewal">All deputies →</a>
    </div>`;
  }
  return html`<li>
    <div style="flex:none;padding-top:2px"><${Toggle} checked=${on || away} disabled=${away} onChange=${toggle} tip=${renewTip(me, shownAge, on, away)} /></div>
    <div class="grow">
      <div class="strong">${RENEW_NAME}${(on || away) && html` <span class="muted" style="font-weight:500">· aircraft older than ${shownAge} years</span>`}</div>
      <div class="dim small">${RENEW_TEXT} ${RENEW_AWAY_TEXT}</div>
      ${on && !away && html`<div class="mt-2" style="max-width:420px"><${SliderField} label="Replace aircraft older than" tip=${AGE_TIP} value=${saved} min=${RENEW_MIN} max=${RENEW_MAX} step=${1} format=${(v) => `${v} years`}
        ticks=${[`${RENEW_MIN} years`, `${RENEW_MAX} years`]} onInput=${(v) => setAge(clampAge(v))} onCommit=${(v) => { setAge(clampAge(v)); return send(clampAge(v)); }} /></div>`}
      <div class="mt-2"><${SummaryLine} me=${me} age=${shownAge} on=${on || away} /></div>
      ${!on && !away && html`<div class="muted xs mt-1">Switching it on starts at ${RENEW_DEFAULT} years; the figures above are for that age.</div>`}
    </div>
  </li>`;
}

// =====================================================================================================
// deputy presets: one choice instead of seven switches (Home's checklist and Commercial › Deputies)
// Server contract: action `deputyPreset { preset: 'handsoff' | 'balanced' | 'handson' }`. It flips the switches in me.pol.deputies;
// 'handsoff' also puts every route on auto-pricing and the load-factor rule, 'handson' takes every route off auto-pricing.
// =====================================================================================================
/** [id, name, one line on what it means] */
export const DEPUTY_PRESETS = [
  ['handsoff', 'Hands-off', 'Deputies run the airline: fares, frequencies, new routes for idle aircraft, fleet renewal and leases. You can still change anything yourself.'],
  ['balanced', 'Balanced', 'Deputies set fares and frequencies and keep the airline solvent. Opening routes and renewing the fleet stay with you.'],
  ['handson', 'Hands-on', 'You set fares and frequencies yourself. Deputies only renew leases and step in before the cash runs out.'],
];
// what each preset switches: [pricing, load-factor rule, lease renewal, fleet (hush kits), solvency, growth, fleet renewal]
const PRESET_SW = { handsoff: [1, 1, 1, 1, 1, 1, 1], balanced: [1, 1, 1, 1, 1, 0, 0], handson: [0, 0, 1, 0, 1, 0, 0] };
const SW_NAME = ['Pricing', 'Load-factor rule', 'Lease renewal', 'Fleet (hush kits)', 'Solvency', 'Growth', RENEW_NAME];
/** the preset the deputy switches match right now, or null when they have been set by hand to something else */
export function presetOf(me) {
  const d = me?.pol?.deputies; if (!d) return null;
  const now = [!!d.pricing, !!d.lfRule, !!d.leaseRenew, !!d.fleet, !!d.solvency, d.growth != null, d.renew != null];
  return Object.keys(PRESET_SW).find((k) => PRESET_SW[k].every((v, i) => !!v === now[i])) || null;
}
/**
 * DeputyPresets: the three-way "How much should deputies do?" choice. props: store, compact (narrower cards, for Home's checklist)
 * A preset that would rewrite per-route switches on an airline that already has routes asks first.
 */
export function DeputyPresets({ store, compact }) {
  const me = store.me, away = !!me?.away;
  if (!me) return null;
  const cur = presetOf(me), routes = me.routes || [];
  const pick = async (id, name) => {
    const hit = id === 'handson' ? routes.filter((r) => r.auto).length : id === 'handsoff' ? routes.filter((r) => !r.auto || r.lfRule === false).length : 0;
    if (hit > 0 && !(await confirmDialog({ title: `Switch to ${name}?`, confirmLabel: `Switch to ${name}`,
      text: id === 'handson' ? `${plural('route', hit)} on auto-pricing will keep today’s fares until you change them yourself: the pricing deputy and the load-factor rule are switched off.`
        : `${plural('route', hit)} with manual fares or outside the load-factor rule will be handed to the deputies: auto-pricing and the load-factor rule are switched on for every route.` }))) return null;
    return store.act({ type: 'deputyPreset', preset: id });
  };
  return html`<div class=${cx('dep-presets', compact && 'compact')} role="group" aria-label="How much should deputies do?">
    ${DEPUTY_PRESETS.map(([id, name, text]) => html`<button type="button" key=${id} class=${cx('card', cur === id && !away && 'selected')} aria-pressed=${String(cur === id && !away)} disabled=${away} onClick=${() => pick(id, name)}
      data-tip=${tip(`${name} deputies`, text, ...SW_NAME.map((n, i) => [n, PRESET_SW[id][i] ? (i === 5 ? 'on, any route expected to pay' : i === 6 ? `on, at ${RENEW_DEFAULT} years` : 'on') : 'off']),
        id === 'handson' ? 'Every route is taken off auto-pricing.' : id === 'handsoff' ? 'Every route is put on auto-pricing and the load-factor rule. Growth and fleet renewal keep a threshold or age you set earlier.' : 'Per-route switches are left as they are: the pricing deputy only sets fares on routes that are on auto-pricing (Routes screen).',
        id === 'balanced' && routes.length > 0 && ['Routes on auto-pricing now', `${num(routes.filter((r) => r.auto).length)} of ${num(routes.length)}`],
        away ? { warn: 'The airline is away, so every deputy is running. Give any order to take back control.' } : { note: 'Free, and takes effect when the next month runs. Each switch can still be changed on Commercial › Deputies.' })}>
      <span class="row between nowrap"><span class="strong">${name}</span>${cur === id && !away && html`<span class="badge accent">in force</span>`}</span>
      <span class="dim small">${text}</span>
    </button>`)}
    ${cur == null && !away && html`<span class="muted xs dep-custom">The switches are set by hand and match none of the three.</span>`}
  </div>`;
}
