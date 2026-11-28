// Spelling and money by flag. The game's text is written once (British-leaning) and its books are kept in US dollars;
// what a player reads follows their airline:
//   'us' — American spelling (traveler, canceled, color, program, utilization, center, license, check a box, vacation mode)
//   'ca' — Canadian spelling (traveller, cancelled, colour, centre, licence — but -ize and "program", as Canadian usage has it),
//          and amounts in Canadian dollars at the year's exchange rate
// respell() and recurrency() are pure and are also used by the server for the notifications it sends. setSpelling() applies
// them to everything the page shows (text, tooltips, labels), leaving what players typed themselves alone.

const lower = (s) => s.toLowerCase();
/** copy the capitalisation of `from` onto `to` (word → Word → WORD) */
function likeCase(from, to) {
  if (from === lower(from)) return to;
  if (from.length > 1 && from === from.toUpperCase()) return to.toUpperCase();
  return from[0] === from[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to;
}

// ---- rules shared by both flags: -ise → -ize, and a few words that are British only ----
const IZE = 'unionis|utilis|normalis|itemis|realis|rationalis|minimis|maximis|liberalis|formalis|emphasis|cannibalis|organis|reorganis|recognis|prioritis|optimis|standardis|authoris|specialis|summaris|capitalis|recapitalis|customis|finalis|stabilis|subsidis|modernis|privatis|nationalis|harmonis|centralis|decentralis|computeris|economis|categoris|characteris|criticis|apologis|memoris|penalis|legalis|equalis|generalis|globalis|initialis|localis|mobilis|monopolis|neutralis|personalis|popularis|publicis|randomis|regularis|synchronis|visualis|amortis|monetis|incentivis|commercialis|digitis|scrutinis|symbolis|theoris|familiaris|jeopardis|mechanis|materialis|patronis|revitalis|energis|fertilis|hospitalis|immobilis|socialis|sterilis|urbanis|weaponis|marginalis';
const RE_IZE = new RegExp(`\\b(${IZE})(e|ed|es|er|ers|ing|ation|ations|able)\\b`, 'gi');
const BOTH = { analyse: 'analyze', analysed: 'analyzed', analysing: 'analyzing', paralyse: 'paralyze', paralysed: 'paralyzed', programme: 'program', programmes: 'programs', tyre: 'tire', tyres: 'tires', kerb: 'curb', aluminium: 'aluminum', aeroplane: 'airplane', aeroplanes: 'airplanes' };

// ---- American only ----
const US = {
  centre: 'center', centres: 'centers', centred: 'centered', centring: 'centering', metre: 'meter', metres: 'meters', kilometre: 'kilometer', kilometres: 'kilometers', litre: 'liter', litres: 'liters',
  theatre: 'theater', theatres: 'theaters', fibre: 'fiber', calibre: 'caliber', sombre: 'somber', meagre: 'meager', lustre: 'luster', spectre: 'specter',
  manoeuvre: 'maneuver', manoeuvres: 'maneuvers', manoeuvred: 'maneuvered', manoeuvring: 'maneuvering',
  licence: 'license', licences: 'licenses', defence: 'defense', defences: 'defenses', offence: 'offense', offences: 'offenses', pretence: 'pretense',
  cheque: 'check', cheques: 'checks', grey: 'gray', greys: 'grays', greyed: 'grayed', plough: 'plow', draught: 'draft', sceptical: 'skeptical', sceptic: 'skeptic', sceptics: 'skeptics', storey: 'story', storeys: 'stories', cosy: 'cozy',
  mould: 'mold', moulds: 'molds', catalogue: 'catalog', catalogues: 'catalogs', catalogued: 'cataloged', analogue: 'analog',
  judgement: 'judgment', judgements: 'judgments', acknowledgement: 'acknowledgment', ageing: 'aging', sizeable: 'sizable', speciality: 'specialty', specialities: 'specialties',
  maths: 'math', whilst: 'while', amongst: 'among', learnt: 'learned', burnt: 'burned', orientated: 'oriented', anticlockwise: 'counterclockwise',
  fulfil: 'fulfill', fulfils: 'fulfills', fulfilment: 'fulfillment', enrol: 'enroll', enrols: 'enrolls', enrolment: 'enrollment', instalment: 'installment', instalments: 'installments', skilful: 'skillful', wilful: 'willful',
  practise: 'practice', practised: 'practiced', practises: 'practices', practising: 'practicing', jewellery: 'jewelry', marvellous: 'marvelous', woollen: 'woolen', counsellor: 'counselor', counsellors: 'counselors',
  enquiry: 'inquiry', enquiries: 'inquiries', artefact: 'artifact', artefacts: 'artifacts', moustache: 'mustache', sulphur: 'sulfur',
  untick: 'uncheck', unticked: 'unchecked', unticking: 'unchecking', ticked: 'checked', ticking: 'checking',
};
const RE_WORDS = (map) => new RegExp(`\\b(${Object.keys(map).sort((a, b) => b.length - a.length).join('|')})\\b`, 'gi');
const RE_US = RE_WORDS(US), RE_BOTH = RE_WORDS(BOTH);
// colour → color and friends (with their endings)
const RE_OUR = /\b(col|fav|lab|behavi|neighb|hon|flav|harb|rum|hum|endeav|vig|rig|sav|arm|od|vap|splend|cand|clam|tum|val|parl|ferv|ranc|demean|misdemean|discol|dishon|unfav)our(?=(s|ed|ing|ful|fully|less|ite|ites|able|ably|er|ers|hood|hoods|ly|y|ist|ists|ation|al)?\b)/gi;
// travelled → traveled and friends (American English does not double the l of an unstressed final syllable)
const RE_LL = /\b(\w*?)(travel|cancel|model|label|fuel|level|total|signal|channel|panel|tunnel|dial|marshal|counsel|jewel|initial|equal|rival|pencil|funnel|shovel|quarrel|unravel)l(ed|ing|er|ers)\b/gi;
// "tick" as an instruction (tick rows, tick a type, you tick): American forms say "check". A tick on a chart stays a tick.
const RE_TICK = /\btick(?=\s+(?:rows?|an?|all|at least|types?|every|it|them|one|the aircraft|aircraft|here|or|this|that|any|each|several)\b)/gi;
const RE_YOU_TICK = /\b(you|to|then|and)\s+tick\b(?!\s+(?:on|mark|marks|of|is|in)\b)/gi;
const RE_HOLIDAY = /\bholiday mode\b/gi, RE_AWAY_HOLIDAY = /\b(away (?:and|or|\/) )holiday\b/gi, RE_PERCENT = /\bper cent\b/gi;
// a capitalised word after another capitalised word is part of a name (Edmonton City Centre, Coral Harbour): leave it
const NAMEY = /^(centre|harbour|theatre|grey|colour|labour|honour|defence|metre)s?$/i;
const inName = (text, at, word) => NAMEY.test(word) && word[0] === word[0].toUpperCase() && word !== word.toUpperCase() && /[A-Z][\w'’.-]*\s$/.test(text.slice(Math.max(0, at - 24), at));

const RE_LABOR = /\blabor(s|ed|ing|er|ers)?\b/gi;
const QUICK_CA = new RegExp(`\\blabor|\\b(?:${IZE})(?:e|ed|es|er|ers|ing|ation|ations|able)\\b|\\b(?:${Object.keys(BOTH).join('|')})\\b`, 'i');
const QUICK_US = new RegExp(`${QUICK_CA.source}|\\b(?:${Object.keys(US).join('|')})\\b|our(?:s|ed|ing|ful|fully|less|ite|ites|able|ably|er|ers|hood|hoods|ly|y|ist|ists|ation|al)?\\b|l(?:led|ling|ler|lers)\\b|\\btick\\b|\\bholiday\\b|\\bper cent\\b`, 'i');

// names players chose (airlines, the game) are never respelled, wherever they appear
let kept = [];
/** names to leave exactly as written (only those a respelling would change are remembered) */
export function setProtectedNames(names) { kept = [...new Set((names || []).filter((n) => typeof n === 'string' && n.length >= 4 && words(n, 'us') !== n))]; }

/** text in the spelling of a flag: mode 'us' | 'ca' (anything else returns the text unchanged). keep: extra names to leave alone */
export function respell(text, mode, keep) {
  if (typeof text !== 'string' || text.length < 4 || (mode !== 'us' && mode !== 'ca')) return text;
  if (!(mode === 'us' ? QUICK_US : QUICK_CA).test(text)) return text;
  const names = (keep ? kept.concat(keep.filter((n) => typeof n === 'string' && n.length >= 4)) : kept).filter((n) => text.includes(n));
  if (!names.length) return words(text, mode);
  // hide the names, respell the rest, put them back
  let s = text; const held = [];
  for (const n of names.sort((a, b) => b.length - a.length)) s = s.split(n).join(`\u0001${held.push(n) - 1}\u0001`);
  return words(s, mode).replace(/\u0001(\d+)\u0001/g, (m, i) => held[Number(i)]);
}
function words(text, mode) {
  let s = text.replace(RE_IZE, (m, stem, end) => stem.slice(0, -1) + (stem[stem.length - 1] === 'S' ? 'Z' : 'z') + end);
  s = s.replace(RE_BOTH, (m) => likeCase(m, BOTH[lower(m)]));
  if (mode !== 'us') return s.replace(RE_LABOR, (m) => likeCase(m, 'labour' + m.slice(5).toLowerCase())); // the source says "labor"; Canada writes labour
  s = s.replace(RE_US, (m, _w, at) => (inName(s, at, m) ? m : likeCase(m, US[lower(m)])));
  s = s.replace(RE_OUR, (m, stem, _end, at) => (inName(s, at, m) ? m : stem + (m.slice(-3) === 'OUR' ? 'OR' : 'or')));
  s = s.replace(RE_LL, (m, pre, stem, end) => pre + stem + end);
  s = s.replace(RE_TICK, (m) => likeCase(m, 'check')).replace(RE_YOU_TICK, (m, w) => `${w} check`);
  s = s.replace(RE_HOLIDAY, (m) => likeCase(m, 'vacation mode')).replace(RE_AWAY_HOLIDAY, (m, a) => `${a}vacation`).replace(RE_PERCENT, (m) => likeCase(m, 'percent'));
  return s;
}

// =====================================================================================================
// money: the game keeps its books in US dollars; a Canadian airline's player reads Canadian dollars
// =====================================================================================================
/** Canadian dollars per US dollar, annual average (history to 2025, then held) */
export const FX_CAD = { 1981: 1.2, 1982: 1.23, 1983: 1.23, 1984: 1.3, 1985: 1.37, 1986: 1.39, 1987: 1.33, 1988: 1.23, 1989: 1.18, 1990: 1.17, 1991: 1.15, 1992: 1.21, 1993: 1.29, 1994: 1.37, 1995: 1.37,
  1996: 1.36, 1997: 1.38, 1998: 1.48, 1999: 1.49, 2000: 1.49, 2001: 1.55, 2002: 1.57, 2003: 1.4, 2004: 1.3, 2005: 1.21, 2006: 1.13, 2007: 1.07, 2008: 1.07, 2009: 1.14, 2010: 1.03, 2011: 0.99, 2012: 1.0,
  2013: 1.03, 2014: 1.1, 2015: 1.28, 2016: 1.33, 2017: 1.3, 2018: 1.3, 2019: 1.33, 2020: 1.34, 2021: 1.25, 2022: 1.3, 2023: 1.35, 2024: 1.37, 2025: 1.39 };
export const cadPerUsd = (year) => FX_CAD[Math.round(year)] ?? (year < 1981 ? 1.2 : 1.38);
/** the rate a flag's players see amounts at: 1 for a US airline, Canadian dollars per US dollar for a Canadian one */
export const fxFor = (ctry, year) => (ctry === 'CA' ? cadPerUsd(year) : 1);

const DOLLAR = String.fromCharCode(36);
const RE_USD = new RegExp('(^|[^A-Za-z\\d.,' + '\\' + DOLLAR + '])\\' + DOLLAR + '(\\d[\\d,]*(?:\\.\\d+)?)(\\s?(?:K|M|B|bn|k|m)\\b)?', 'g');
const RE_DOLLARS = /\b(\d[\d,]*(?:\.\d+)?)( (?:US )?dollars?\b)/g;
const group = (n, dec) => n.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
/**
 * Dollar amounts written out in a text (a dollar sign and a number, or "0.55 dollars a gallon"), converted at a rate and
 * marked with the currency's sign. For text that did not come through the money formatters: server messages, news, hand-written tooltips.
 */
export function recurrency(text, fx, sym = 'C' + DOLLAR) {
  if (typeof text !== 'string' || !(fx > 0) || fx === 1 || (text.indexOf(DOLLAR) < 0 && text.indexOf('dollar') < 0)) return text;
  let s = text.replace(RE_USD, (m, pre, num, unit) => {
    const dec = (num.split('.')[1] || '').length, k = (unit || '').trim();
    let v = Number(num.replace(/,/g, '')) * fx, u = unit || '';
    if (!Number.isFinite(v)) return m;
    if ((k === 'K' || k === 'k') && v >= 999.5) { v /= 1000; u = u.replace(/k/i, 'M'); return pre + sym + group(v, 1) + u; }
    if ((k === 'M' || k === 'm') && v >= 999.5) { v /= 1000; u = u.replace(/m/i, 'B'); return pre + sym + group(v, 2) + u; }
    return pre + sym + group(v, dec) + u;
  });
  s = s.replace(RE_DOLLARS, (m, num, word) => {
    const raw = num.replace(/,/g, ''), v = Number(raw);
    if (!Number.isFinite(v) || (/^(19|20)\d\d$/.test(raw) && !num.includes(','))) return m; // "2020 dollars" is a year
    return group(v * fx, (num.split('.')[1] || '').length) + word;
  });
  return s;
}

// =====================================================================================================
// the page: every text node, tooltip and label is shown in the player's spelling (and currency)
// =====================================================================================================
const ATTRS = ['title', 'data-tip', 'aria-label', 'placeholder', 'alt'];
const SKIP = '[data-nospell], input, textarea, script, style, [contenteditable="true"]';
let mode = null, observer = null, rate = 1;
// airport codes of the month: before Incheon opens the game's ICN is Seoul Gimpo, GMP, so server text naming ICN reads GMP
let aliases = null, RE_ALIAS = null;
const alias = (t) => (RE_ALIAS ? t.replace(RE_ALIAS, (m) => aliases[m]) : t);
const localize = (t) => alias(recurrency(respell(t, mode), rate));
/** codes to show for airport ids in running text ({ ICN: 'GMP' }); safe to call on every render */
export function setCodeAliases(map) {
  const keys = Object.keys(map || {}).filter((k) => /^[A-Z0-9]{3}$/.test(k) && map[k] !== k).sort();
  const sig = keys.map((k) => k + map[k]).join(',');
  if (sig === (aliases ? Object.keys(aliases).map((k) => k + aliases[k]).join(',') : '')) return;
  aliases = keys.length ? Object.fromEntries(keys.map((k) => [k, map[k]])) : null;
  RE_ALIAS = aliases ? new RegExp(`\\b(${keys.join('|')})\\b`, 'g') : null;
  if (typeof document === 'undefined' || !observer) return;
  restore(document.body); sweep(document.body);
}
const origText = new WeakMap(); // text node → { from, to }
const origAttr = new WeakMap(); // element → { attr: { from, to } }

const LEAD_NUM = /^(\d[\d,]*(?:\.\d+)?)(\s?(?:K|M|B|bn|k|m)\b)?/;
function fixText(node) {
  const t = node.data;
  if (!t) return;
  const done = origText.get(node);
  if (done && done.to === t) return; // our own write
  // a dollar sign in one text node and its number in the next (two parts of a template): convert the number, mark the sign
  if (rate !== 1 && LEAD_NUM.test(t)) {
    const prev = node.previousSibling;
    if (prev && prev.nodeType === 3 && !node.parentElement?.closest(SKIP)) {
      const pd = prev.data, ours = origText.get(prev)?.split && pd.endsWith('C' + DOLLAR), bare = pd.endsWith(DOLLAR) && !/[A-Za-z\d.,]$/.test(pd.slice(0, -1)) && !pd.slice(0, -1).endsWith(DOLLAR);
      if (ours || bare) {
        const m = LEAD_NUM.exec(t), conv = recurrency(DOLLAR + m[0], rate, '');
        if (bare) { origText.set(prev, { from: pd, to: pd.slice(0, -1) + 'C' + DOLLAR, split: true }); prev.data = pd.slice(0, -1) + 'C' + DOLLAR; }
        const out = conv + t.slice(m[0].length);
        origText.set(node, { from: t, to: out }); node.data = out; return;
      }
    }
  }
  if (t.length < 2) return;
  const n = localize(t);
  if (n === t || node.parentElement?.closest(SKIP)) return;
  origText.set(node, { from: t, to: n }); node.data = n;
}
function fixAttrs(el) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v || v.length < 2) continue;
    const n = localize(v);
    if (n === v || el.closest('[data-nospell]')) continue;
    const rec = origAttr.get(el) || {}; rec[a] = { from: v, to: n }; origAttr.set(el, rec);
    el.setAttribute(a, n);
  }
}
function sweep(root) {
  if (!root) return;
  if (root.nodeType === 3) { fixText(root); return; }
  if (root.nodeType !== 1) return;
  fixAttrs(root);
  const w = document.createTreeWalker(root, 5 /* elements and text */);
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) fixText(n); else fixAttrs(n); }
}
/** put back what was changed (when the flag or the rate changes), so the new pass starts from the original text */
function restore(root) {
  const w = document.createTreeWalker(root, 5);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) { const r = origText.get(n); if (r && n.data === r.to) n.data = r.from; origText.delete(n); }
    else { const rec = origAttr.get(n); if (rec) { for (const [a, r] of Object.entries(rec)) if (n.getAttribute(a) === r.to) n.setAttribute(a, r.from); origAttr.delete(n); } }
  }
}
/** the spelling for someone with no airline yet: Canadian (and other Commonwealth) browsers get Canadian, everyone else American */
export function defaultSpelling() {
  const l = String((typeof navigator !== 'undefined' && navigator.language) || 'en-US').toLowerCase();
  return /^en-(ca|gb|au|nz|ie|za|in)\b/.test(l) || l.startsWith('fr-ca') ? 'ca' : 'us';
}
export const spellingFor = (ctry) => (ctry === 'US' ? 'us' : ctry === 'CA' ? 'ca' : defaultSpelling());
export const getSpelling = () => mode;

/** set the page's spelling ('us' | 'ca') and the rate that dollar amounts in running text are shown at (1 = US dollars); safe to call on every render */
export function setSpelling(next, fx = 1) {
  if (typeof document === 'undefined' || (next !== 'us' && next !== 'ca')) return;
  if (!(fx > 0)) fx = 1;
  if (next === mode && fx === rate) return;
  const had = mode; mode = next; rate = fx;
  if (observer) observer.disconnect();
  if (had) restore(document.body);
  sweep(document.body);
  if (!observer) observer = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') fixText(m.target);
      else if (m.type === 'attributes') fixAttrs(m.target);
      else for (const n of m.addedNodes) sweep(n);
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
