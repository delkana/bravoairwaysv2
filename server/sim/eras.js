// Airports through time: an airport's record in a given month (server/data/airport_eras.js), and the news of the changes.
// World data (world.js) describes airports as they are today; everything that varies by month reads them through apAt.
import { W, ap } from './world.js';
import { ymToT } from './util.js';
import { ERAS, CAP_NOW, capGuess } from '../data/airport_eras.js';

// today's runway capacity on every airport record
for (const a of W.airports) a.cap = CAP_NOW[a.id] ?? capGuess(a);

/** id → [{ t, e }] in date order */
const byAp = new Map();
for (const e of ERAS) {
  if (!ap(e.ap)) continue;
  const l = byAp.get(e.ap) || byAp.set(e.ap, []).get(e.ap);
  l.push({ t: ymToT(e.at), e });
}
for (const l of byAp.values()) l.sort((x, y) => x.t - y.t);

/** how many of an airport's changes have happened by month t */
function stage(id, t) { const l = byAp.get(id); if (!l) return 0; let k = 0; while (k < l.length && l[k].t <= t) k++; return k; }
/** a key that changes when an airport's record does (for caches) */
export const eraKey = (id, t) => `${id}:${stage(id, t)}`;

const cache = new Map();
/**
 * The airport as it was in month t: today's record with the values of every change still to come laid over it (the earliest
 * winning), and closed once a closure has happened. Same object for the same airport and stage, so it can be compared.
 */
export function apAt(id, t) {
  const a = ap(id); if (!a) return a;
  const l = byAp.get(id); if (!l) return a;
  const k = stage(id, t);
  const closed = l.some((x) => x.e.kind === 'close' && x.t <= t);
  if (k === l.length && !closed) return a;
  const key = `${id}:${k}`;
  let out = cache.get(key);
  if (!out) {
    out = { ...a };
    for (let i = l.length - 1; i >= k; i--) {
      const { acc, ...rest } = l[i].e.was;
      Object.assign(out, rest);
      if (acc) { out.accL = acc[0]; out.accB = acc[1]; }
    }
    if (closed) out.closed = true;
    out.era = k < l.length ? k : null;
    cache.set(key, out);
  }
  return out;
}

/** the airports whose record in month t differs from today's: id → the fields that differ (for the client and the maps) */
export function eraOverrides(t) {
  const out = {};
  for (const id of byAp.keys()) {
    const a = apAt(id, t), b = ap(id); if (a === b) continue;
    const d = {};
    for (const f of ['name', 'code', 'icao', 'lat', 'lon', 'gates', 'cost', 'cap', 'closed']) if (a[f] !== b[f] && a[f] !== undefined) d[f] = a[f];
    if (Object.keys(d).length) out[id] = d;
  }
  return out;
}

/** access weights that differ from today's in month t: airport index → [leisure, business] */
export function accOverrides(t) {
  const out = new Map();
  for (const id of byAp.keys()) { const a = apAt(id, t), b = ap(id); if (a !== b && (a.accL !== b.accL || a.accB !== b.accB)) out.set(a.idx, [a.accL, a.accB]); }
  return out;
}

/** the changes at an airport known in month t: [{ at, t, kind, title, text, done }]. One still to come gives only what was announced
 * (its plan, no date: Denver International was promised for 1993 and opened in 1995) */
export function eraChanges(id, t) {
  return (byAp.get(id) || []).filter(({ t: at, e }) => at <= t || (e.announce && ymToT(e.announce) <= t)).map(({ t: at, e }) => ({
    at: at <= t ? e.at : null, t: at <= t ? at : null, kind: e.kind, title: e.title, text: at <= t ? e.text : e.plan || e.text, done: at <= t,
  }));
}

/** what happens to airports in month t: { news: [{ title, text, kind }], moves: [{ ap, kind, title }] } */
export function eraNews(t) {
  const news = [], moves = [];
  for (const [id, l] of byAp) for (const { t: at, e } of l) {
    if (at === t) { news.push({ ap: id, title: e.title, text: e.text, kind: 'info' }); moves.push({ ap: id, kind: e.kind, title: e.title, text: e.text }); }
    if (e.announce && ymToT(e.announce) === t) { const a = ap(id), what = { move: `A new airport for ${a.city}`, runway: `${a.city} plans a new runway`, terminal: `${a.city} plans a new terminal`, close: `${apAt(id, t).name} to close` }[e.kind]; news.push({ ap: id, title: what || e.title, text: e.plan || e.text, kind: 'info', ahead: true, at: e.at }); }
    for (const [ym, title, text] of e.news || []) if (ymToT(ym) === t) news.push({ ap: id, title, text, kind: 'info' });
  }
  return { news, moves };
}

/** changes announced but not yet happened in month t, nearest first: [{ ap, at, t, kind, title, plan }] */
export function eraAhead(t) {
  const out = [];
  for (const [id, l] of byAp) for (const { t: at, e } of l) if (at > t && e.announce && ymToT(e.announce) <= t) out.push({ ap: id, at: e.at, t: at, kind: e.kind, title: e.title, plan: e.plan || '' });
  return out.sort((x, y) => x.t - y.t);
}
