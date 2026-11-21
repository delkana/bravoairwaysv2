// Bravo Airways v2 — small graphics shared by the screens: aircraft silhouettes, the era caption, the seasonality strip,
// the company-history timeline and the news front page. Inline SVG and type only: no images, no dependencies.
// (The airline tail-fin badge is `TailFin` in ui.js, because `AirlineTag` uses it.)
import { html } from '/vendor/preact.mjs';
import { aircraft, num, pct, dateOf, dateShort, yearOf, monthOf, getStore, plural } from './lib.js';
import { cx, tip, TailFin, Badge } from './ui.js';

// =====================================================================================================
// aircraft silhouettes: side view, nose left, drawn from a few numbers per broad class; monochrome (currentColor)
// =====================================================================================================
/** the broad classes, with the words used for them in tooltips */
export const PLANE_CLASS = {
  tp: 'Regional turboprop', rj: 'Regional jet', nbr: 'Rear-engined twinjet', nb2: 'Narrowbody twinjet', tri: 'Narrowbody tri-jet', nb4: 'Four-engined narrowbody', hw4: 'High-wing four-engined jet',
  wb2: 'Widebody twinjet', wb3: 'Widebody tri-jet', wb4: 'Four-engined widebody', b747: 'Four-engined widebody with an upper deck', a380: 'Double-deck four-engined widebody',
};
// L body length, H body height, wing 'low' | 'high', under: under-wing pods visible from the side, rear: pods on the rear fuselage, tailEng: an engine through the fin,
// sduct: centre-engine intake at the fin root, ttail, hump (747 upper deck), prop
const SHAPES = {
  tp: { L: 62, H: 6.6, wing: 'high', under: 0, ttail: true, prop: true },
  rj: { L: 74, H: 6, wing: 'low', rear: true, ttail: true },
  nbr: { L: 84, H: 7.2, wing: 'low', rear: true, ttail: true },
  nb2: { L: 86, H: 7.6, wing: 'low', under: 1 },
  tri: { L: 92, H: 7.6, wing: 'low', rear: true, sduct: true, ttail: true },
  nb4: { L: 98, H: 7.4, wing: 'low', under: 2 },
  hw4: { L: 76, H: 7.6, wing: 'high', under: 2, ttail: true },
  wb2: { L: 102, H: 10, wing: 'low', under: 1, big: true },
  wb3: { L: 104, H: 10.2, wing: 'low', under: 1, tailEng: true, big: true },
  wb4: { L: 108, H: 9.4, wing: 'low', under: 2 },
  b747: { L: 110, H: 10.4, wing: 'low', under: 2, hump: true, big: true },
  a380: { L: 112, H: 13.2, wing: 'low', under: 2, deck2: true, big: true },
};
const f1 = (v) => Math.round(v * 10) / 10;
function planePath(k) {
  const x1 = 116, x0 = x1 - k.L, cy = k.deck2 ? 21 : 22, h = k.H, top = cy - h / 2, bot = cy + h / 2, nose = h * (k.deck2 ? 1.0 : 1.35), tail = h * 2.7;
  const d = [];
  // fuselage: rounded nose, flat top, belly that sweeps up to the tail
  d.push(`M${f1(x0)},${f1(cy + h * 0.14)} Q${f1(x0 + nose * 0.12)},${f1(top)} ${f1(x0 + nose)},${f1(top)} H${f1(x1 - 2)} Q${x1},${f1(top)} ${x1},${f1(top + 1.3)} L${f1(x1 - tail)},${f1(bot)} H${f1(x0 + nose)} Q${f1(x0 + nose * 0.22)},${f1(bot)} ${f1(x0)},${f1(cy + h * 0.14)} Z`);
  if (k.hump) { const a = x0 + nose * 0.55, b = x0 + k.L * 0.34, y = top - h * 0.36; d.push(`M${f1(a)},${f1(top + 1)} Q${f1(a + 2)},${f1(y)} ${f1(a + 8)},${f1(y)} H${f1(b - 7)} Q${f1(b - 1)},${f1(y)} ${f1(b + 5)},${f1(top + 1)} Z`); }
  // fin, swept back
  const fh = h * (k.big ? 1.25 : 1.5), fx = x1 - h * (k.big ? 2.0 : 2.3);
  d.push(`M${f1(fx)},${f1(top + 0.6)} L${f1(x1 - h * 0.62)},${f1(top - fh)} H${f1(x1 + 1.6)} L${f1(x1 - 0.8)},${f1(top + 0.6)} Z`);
  // tailplane: across the fin top (T-tail) or at the tail cone
  if (k.ttail) d.push(`M${f1(x1 - h * 1.25)},${f1(top - fh + 0.1)} L${f1(x1 + 3.4)},${f1(top - fh - 0.8)} V${f1(top - fh + 0.6)} L${f1(x1 - h * 0.95)},${f1(top - fh + 1.3)} Z`);
  else d.push(`M${f1(x1 - h * 2.1)},${f1(cy - h * 0.05)} L${f1(x1 + 3.2)},${f1(cy - h * 0.62)} V${f1(cy - h * 0.3)} Z`);
  // wing
  const wx = x0 + k.L * 0.36;
  if (k.wing === 'high') d.push(`M${f1(wx)},${f1(top - 1.3)} H${f1(wx + k.L * 0.2)} L${f1(wx + k.L * 0.2 + 1.6)},${f1(top + 0.6)} H${f1(wx - 1.2)} Z`);
  else d.push(`M${f1(wx)},${f1(bot - h * 0.35)} L${f1(wx + k.L * 0.29)},${f1(bot + h * 0.78)} H${f1(wx + k.L * 0.345)} L${f1(wx + k.L * 0.25)},${f1(bot - h * 0.35)} Z`);
  // engines
  const pod = (x, y, w, t) => d.push(`M${f1(x + t / 2)},${f1(y)} H${f1(x + w - t / 2)} Q${f1(x + w)},${f1(y)} ${f1(x + w)},${f1(y + t / 2)} Q${f1(x + w)},${f1(y + t)} ${f1(x + w - t / 2)},${f1(y + t)} H${f1(x + t / 2)} Q${f1(x)},${f1(y + t)} ${f1(x)},${f1(y + t / 2)} Q${f1(x)},${f1(y)} ${f1(x + t / 2)},${f1(y)} Z`);
  const pw = h * (k.big ? 1.15 : 1.0), pt = h * (k.big ? 0.52 : 0.4);
  if (k.wing === 'low' && k.under >= 1) pod(wx + k.L * 0.005, bot + h * 0.06, pw, pt);
  if (k.wing === 'low' && k.under >= 2) pod(wx + k.L * 0.125, bot + h * 0.4, pw * 0.9, pt * 0.9);
  if (k.wing === 'high' && k.under >= 2) { pod(wx + 0.5, top + 0.2, pw * 0.8, pt * 0.9); pod(wx + k.L * 0.1, top + 0.2, pw * 0.8, pt * 0.9); }
  if (k.rear) pod(x1 - tail * 1.3, top - pt * 0.5, pw * 1.1, pt);
  if (k.sduct) d.push(`M${f1(fx - h * 0.7)},${f1(top + 0.6)} Q${f1(fx - h * 0.55)},${f1(top - h * 0.42)} ${f1(fx + h * 0.2)},${f1(top - h * 0.42)} L${f1(fx + h * 0.8)},${f1(top + 0.6)} Z`);
  if (k.tailEng) pod(x1 - h * 1.95, top - fh * 0.5, h * 1.7, h * 0.44);
  if (k.prop) { const px = wx - 2.2; d.push(`M${f1(px)},${f1(top - h * 0.72)} h1.1 V${f1(top + h * 0.7)} h-1.1 Z`); pod(px + 0.6, top - 0.9, h * 1.1, h * 0.36); }
  return d.join(' ');
}
const PATHS = {};
const pathOf = (cls) => PATHS[cls] || (PATHS[cls] = planePath(SHAPES[cls] || SHAPES.nb2));
/** planeClass(type): the silhouette class for a static aircraft record (mainline or regional) — from its category, engine count and family */
export function planeClass(t) {
  if (!t) return 'nb2';
  if (t.cls != null || t.regional || t.costHr != null) return t.jet ? 'rj' : 'tp';
  const fam = String(t.family || '');
  if (fam === 'A380' || t.id === 'A388') return 'a380';
  if (fam === '747CL' || fam === '744' || /^B74/.test(t.id || '')) return 'b747';
  if (fam === 'BAE146') return 'hw4';
  if (t.cat === 'WB') return t.engines >= 4 ? 'wb4' : t.engines === 3 ? 'wb3' : 'wb2';
  if (t.engines >= 4) return 'nb4';
  if (t.engines === 3) return 'tri';
  if (/^(DC9|MD80|717|FOKKER|BAC111)$/.test(fam)) return 'nbr';
  return 'nb2';
}
/**
 * planeTip(type | id, ...extra) → tooltip text for an aircraft type from static data: what it is, seats, range, speed, crew, noise stage, ETOPS, years built.
 * `extra` parts (see tip() in ui.js) are appended — a tail's age, value or timetable.
 */
export function planeTip(model, ...extra) {
  const t = typeof model === 'string' ? aircraft(model) : model;
  if (!t) return tip(typeof model === 'string' ? model : null, ...extra);
  const reg = t.cls != null || t.costHr != null, y = getStore().game?.game?.year;
  return tip(t.name, [PLANE_CLASS[planeClass(t)], t.family && !reg ? `${t.family} family` : null, reg ? 'flown by regional partners' : null].filter(Boolean).join(' · '),
    ['Seats', `${num(t.seats)}${t.seatsMax && t.seatsMax !== t.seats ? ` typical · ${num(t.seatsMax)} at most` : ''}`],
    t.range != null && ['Range', `${num(t.range)} mi`], t.speed != null && ['Cruise', `${num(t.speed)} kt`],
    !reg && t.engines != null && ['Engines · cockpit crew', `${t.engines} · ${t.crew ?? '—'}`],
    !reg && t.stage != null && ['Noise', t.stage >= 3 ? 'Stage 3' : `Stage 2${t.hushkit ? ' (hush kit available)' : ' (no hush kit)'}`],
    !reg && t.cat && t.engines === 2 && t.range > 3000 && ['ETOPS', t.etops || t.etopsYear ? (t.etopsYear && y != null && y < t.etopsYear ? `from ${t.etopsYear}` : 'cleared') : 'not cleared'],
    t.from != null && ['Built', `${t.from}–${t.to >= 2099 ? '' : t.to}`], ...extra);
}
/**
 * PlaneIcon: a small side-view silhouette of an aircraft type. props: model (type id) or type (static record) or cls (a class id), width (px, default 52),
 * tip (true = the type's facts, or your own text; default none), class. Colour: currentColor (give the parent a text colour).
 */
export function PlaneIcon({ model, type, cls, width = 52, tip: help, class: c }) {
  const t = type || (model ? aircraft(model) : null), k = cls || planeClass(t);
  const text = help === true ? planeTip(t || model) : help || undefined;
  return html`<svg class=${cx('plane-ico', c)} width=${width} height=${Math.round(width * 0.3)} viewBox="0 4 120 36" role=${text ? 'img' : undefined} aria-label=${text ? t?.name || PLANE_CLASS[k] : undefined} aria-hidden=${text ? undefined : 'true'}
    data-tip=${text} style="flex:none;display:inline-block;vertical-align:middle"><path d=${pathOf(k)} fill="currentColor" /></svg>`;
}

// =====================================================================================================
// the era caption beside the date: regulation and technology follow the calendar in every event mode
// =====================================================================================================
const ERAS = [
  [1981, 'Deregulation'], [1983, 'Free pricing'], [1985, 'Hubs and yield management'], [1990, 'Global reach'], [1995, 'Open skies'],
  [2002, 'The low-cost decade'], [2010, 'Fees and consolidation'], [2020, 'New-generation fleets'],
];
/** eraOf(st) → { name, tip }: a two-or-three-word name for the period and what is true in the game this year (fare freedom, booking technology, ETOPS, noise rules, what has been invented) */
export function eraOf(st) {
  const g = st?.game; if (!g) return null;
  const y = g.year ?? yearOf(g.t), S = getStore().staticData || {}, H = S.history?.regulation || {}, P = S.params || {};
  const name = (ERAS.filter((e) => e[0] <= y).pop() || ERAS[0])[1];
  const yy = (v) => Number(String(v ?? '').slice(0, 4)) || null;
  const since = (v, yes, no) => { const n = yy(v); return n == null ? null : y >= n ? yes : `${no} ${n}`; };
  const rm = st.world?.rm || (P.rm || []).filter((r) => r.from <= y).pop();
  const stage = yy(H.stage3DeadlineUS);
  return { name, tip: tip(`${dateOf(g.t)} · ${name}`, 'What the calendar means for an airline this year:',
    ['US fares', since(H.usFareFreedom, 'free', 'regulated until')], ['Canada', since(H.caDeregulation, 'deregulated', 'regulated until')], ['US–Canada border', since(H.transborderOpen, 'open skies', 'rights needed until')],
    rm && ['Flights fill to', pct(rm.lf)], ['Twins over oceans', y >= (H.etops180 ?? 1988) ? '180 min' : y >= (H.etops120 ?? 1985) ? '120 min' : `from ${H.etops120 ?? 1985}`],
    stage && ['Stage 2 jets', y >= stage ? 'banned unless hush-kitted' : `banned from ${stage}`],
    ['Co-brand cards', since(H.cobrandFrom, 'available', 'from')], ['Fuel hedging', since(H.hedgingFrom, 'available', 'from')], ['Alliances', since(H.allianceFrom, 'formed', 'from')],
    { note: 'Regulation and technology follow the real calendar; shocks depend on the game’s event mode.' }) };
}

// =====================================================================================================
// seasonality strip: twelve small bars for the year, the current month marked
// =====================================================================================================
const M1 = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'], M3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/**
 * SeasonStrip: where this month sits in the year. props: values [12 demand indices, 1.00 = the year's average], month (0–11, marked),
 * label (what the values are, for the tooltip), width, height. One series, so no legend: the tooltip and the caption name it.
 */
export function SeasonStrip({ values, month, label = 'Demand', width = 132, height = 26, caption }) {
  const v = (values || []).map(Number);
  if (v.length !== 12 || v.some((x) => !Number.isFinite(x))) return null;
  // bars diverge from the average month (1.00) at mid-height; the largest swing of the year fills half the strip (never less than ±6%, so a flat year looks flat)
  const dev = Math.max(0.06, ...v.map((x) => Math.abs(x - 1))), bw = width / 12, base = height / 2, y = (x) => base - ((x - 1) / dev) * (height / 2 - 1);
  const rank = v.slice().sort((a, b) => b - a).indexOf(v[month]) + 1;
  const text = tip(`${label} through the year`, month != null ? `${M3[month]} is ${v[month] >= 1 ? `${pct(v[month] - 1)} above` : `${pct(1 - v[month])} below`} the year’s average: month ${rank} of 12.` : null,
    ...[0, 1, 2, 3].map((q) => [M3.slice(q * 3, q * 3 + 3).join(' · '), v.slice(q * 3, q * 3 + 3).map((x) => num(x * 100)).join(' · ')]), { note: '100 = the average month. You fly one timetable all year; fares do the seasonal work.' });
  return html`<span class="season-strip" data-tip=${text} tabindex="0" role="img" aria-label=${`${label} by month; ${M3[month] || ''} is ${num((v[month] || 1) * 100)} against an average of 100`}>
    <svg width=${width} height=${height + 11} viewBox=${`0 0 ${width} ${height + 11}`} aria-hidden="true">
      <line x1="0" x2=${width} y1=${f1(base)} y2=${f1(base)} stroke="var(--axis)" stroke-width="1" />
      ${v.map((x, i) => { const top = Math.min(y(x), base), hh = Math.max(1.5, Math.abs(y(x) - base)); return html`<rect key=${i} x=${f1(i * bw + 1)} y=${f1(top)} width=${f1(bw - 2)} height=${f1(hh)} rx="1.5" fill=${i === month ? 'var(--accent-2)' : 'var(--s-other)'} opacity=${i === month ? 1 : 0.55} />`; })}
      ${v.map((x, i) => html`<text key=${'t' + i} x=${f1(i * bw + bw / 2)} y=${height + 9} text-anchor="middle" style=${`font:${i === month ? 700 : 500} 8px var(--font);fill:${i === month ? 'var(--text)' : 'var(--muted)'}`}>${M1[i]}</text>`)}
    </svg>${caption && html`<span class="cap">${caption}</span>`}
  </span>`;
}

// =====================================================================================================
// company history: milestones and decade trophies on one dated line
// =====================================================================================================
/** the items of an airline's history, oldest first: founding, milestones, trophies (null-safe: older saves have neither) */
export function historyOf(a) {
  if (!a) return [];
  const out = [];
  if (a.foundedT != null && Number.isFinite(a.foundedT)) out.push({ t: a.foundedT, kind: 'founded', title: `${a.name} is founded` });
  for (const m of a.milestones || []) if (m && m.title) out.push({ t: m.t, kind: 'milestone', title: m.title, id: m.id });
  for (const x of a.trophies || []) if (x && x.title) out.push({ t: x.t, kind: 'trophy', title: x.title, decade: x.decade });
  return out.sort((p, q) => (p.t ?? 0) - (q.t ?? 0));
}
/**
 * CompanyHistory: a dated list of an airline's founding, milestones and trophies, newest first. props: airline (public record or `me`), limit (rows shown), empty (text)
 */
export function CompanyHistory({ airline, limit = 8, empty }) {
  const items = historyOf(airline).reverse();
  if (items.length <= 1) return html`<div class="history-empty">
    ${items[0] && html`<div class="history-row"><span class="when">${dateShort(items[0].t)}</span><span class="mk founded" aria-hidden="true"></span><span>${items[0].title}</span></div>`}
    <p class="muted small">${empty || 'Firsts and round numbers are recorded here as they happen: the first profitable year, the first international route, 25 aircraft, a million passengers in a month.'}</p></div>`;
  const shown = items.slice(0, limit);
  return html`<ol class="plain history">
    ${shown.map((x, i) => html`<li class="history-row" key=${i}><span class="when">${dateShort(x.t)}</span><span class=${cx('mk', x.kind)} aria-hidden="true"></span>
      <span class="grow">${x.kind === 'trophy' ? html`<b>${x.title}</b> <span class="muted">${x.decade ? `· ${x.decade}` : ''} decade award</span>` : x.title}</span></li>`)}
    ${items.length > shown.length && html`<li class="muted xs" style="padding-left:66px">${plural('earlier entry', items.length - shown.length, 'earlier entries')}</li>`}
  </ol>`;
}
/** Trophies: an airline's decade awards as small badges (nothing when it has none). props: airline, max */
export function Trophies({ airline, max = 4 }) {
  const tr = airline?.trophies || [];
  if (!tr.length) return null;
  return html`<span class="trophies">${tr.slice(-max).map((x, i) => html`<${Badge} key=${i} kind="accent" tip=${tip(x.title, `Decade award${x.decade ? `, ${x.decade}` : ''}${x.t != null ? ` · awarded ${dateOf(x.t)}` : ''}.`, { note: 'Bragging rights only: awards carry no points.' })}>★ ${x.title}<//>`)}${tr.length > max && html`<span class="muted xs">+${tr.length - max}</span>`}</span>`;
}

// =====================================================================================================
// the front page: the latest big stories, set as a newspaper's top of page (type only)
// =====================================================================================================
const KIND_WORD = { airline: 'Airlines', market: 'Aircraft market', regulation: 'Regulation', shock: 'Economy', docket: 'Docket', info: 'Bulletin', tech: 'Technology', milestone: 'Milestone', local: 'Local' };
const isDecade = (n) => /^Decade standings/.test(n.title || '');
/** how big a story is: decade standings and shocks lead, then bankruptcies and regulation, then milestones and airline news; docket results and bulletins only fill a quiet page */
const weight = (n) => (isDecade(n) ? 6 : n.kind === 'shock' ? 5 : /bankrupt|liquidat|Chapter 11|ceases operations/i.test(`${n.title} ${n.text}`) ? 4.5 : n.kind === 'regulation' ? 4 : n.kind === 'milestone' ? 3 : n.kind === 'airline' ? 3
  : n.kind === 'tech' ? 2.5 : n.kind === 'market' ? 2 : n.kind === 'local' ? 1.5 : n.kind === 'docket' ? 0.6 : 0.4);
/**
 * the stories for the front page: lead + up to three more. Recent big stories first (a story loses a little weight every month it ages);
 * in a quiet stretch the page reaches further back rather than going blank.
 */
export function frontPageStories(st, months = 9) {
  const t = st?.game?.t ?? 0, news = (st?.news || []).filter((n) => n && n.title && n.text && !/^Welcome to/.test(n.title));
  const score = (n, i) => weight(n) - Math.max(0, t - n.t) * (t - n.t <= months ? 0.35 : 0.6) + i * 1e-4;
  return news.map((n, i) => ({ n, w: score(n, i) })).sort((x, y) => y.w - x.w).slice(0, 4).map((x) => x.n);
}
/**
 * FrontPage: a compact newspaper top-of-page for the latest big items — world events, regulation, decade standings, bankruptcies, milestones.
 * Typographic only. props: st (state payload), months (how far back to look). Renders nothing when there is no big story.
 */
export function FrontPage({ st, months = 9 }) {
  const g = st?.game; if (!g) return null;
  const stories = frontPageStories(st, months);
  if (!stories.length) return null;
  const [lead, ...rest] = stories;
  const w = st.world || {};
  const byName = new Map((st.airlines || []).map((a) => [a.name, a]));
  const finOf = (n) => { if (n.kind !== 'milestone') return null; const a = byName.get(String(n.title).split(':')[0]); return a ? html`<${TailFin} airline=${a} size=${14} />` : null; };
  return html`<article class="frontpage" aria-label="Front page">
    <header class="fp-mast">
      <span class="fp-rule" aria-hidden="true"></span>
      <div class="fp-name">The Airline Gazette</div>
      <div class="fp-line"><span>${dateOf(g.t)}</span><span>${g.name}</span><span data-tip=${tip('The world this month', ['Jet fuel', w.fuel != null ? `$${w.fuel.toFixed(2)} a gallon` : null], ['Base interest rate', pct(w.baseRate, 1)], ['Economy against trend', pct((w.cycle ?? 1) - 1, 1, { sign: true })])} tabindex="0">Fuel $${(w.fuel ?? 0).toFixed(2)} · Money ${pct(w.baseRate, 1)}</span></div>
    </header>
    <div class="fp-body">
      <section class="fp-lead">
        <div class="fp-kicker">${KIND_WORD[lead.kind] || lead.kind} · ${dateOf(lead.t)}</div>
        <h2>${finOf(lead)}${lead.title}</h2>
        <p>${lead.text}</p>
      </section>
      ${rest.length > 0 && html`<section class="fp-more">${rest.map((n, i) => html`<div class="fp-item" key=${i}>
        <div class="fp-kicker">${KIND_WORD[n.kind] || n.kind} · ${dateShort(n.t)}</div>
        <h3>${finOf(n)}${n.title}</h3>
        <p>${n.text}</p>
      </div>`)}</section>`}
    </div>
  </article>`;
}

/** the calendar month (0–11) of the game date, for strips and captions */
export const gameMonth = (st) => (st?.game?.t != null ? monthOf(st.game.t) : null);
