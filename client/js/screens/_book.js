// Book a flight — logic shared by the booking screen: the game calendar, deep links, the cached search client,
// itinerary helpers (sorting, filtering, facets) and the price-insight arithmetic. No markup in here.
import { useState, useEffect, useRef } from '/vendor/preact.mjs';
import { api, href, airport, airports, yearOf, monthOf, local, dayMonth, usDates } from '../lib.js';

// =====================================================================================================
// calendar (the server's calendar: real weekdays, but February always has 28 days)
// =====================================================================================================
export const DAYS_IN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WD_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const CUM = DAYS_IN.reduce((a, n) => { a.push(a[a.length - 1] + n); return a; }, [0]);
const pad = (n) => String(n).padStart(2, '0');

/** a calendar day is { y, m (0–11), d } */
export const iso = (x) => (x ? `${x.y}-${pad(x.m + 1)}-${pad(x.d)}` : '');
export function parseIso(s) {
  const k = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s || ''));
  if (!k) return null;
  const y = +k[1], m = +k[2] - 1, d = +k[3];
  return m < 0 || m > 11 || d < 1 || d > DAYS_IN[m] ? null : { y, m, d };
}
export const ord = (x) => x.y * 365 + CUM[x.m] + x.d - 1;
export function fromOrd(n) { const y = Math.floor(n / 365); let r = n - y * 365, m = 0; while (r >= DAYS_IN[m]) { r -= DAYS_IN[m]; m++; } return { y, m, d: r + 1 }; }
export const addDays = (x, n) => fromOrd(ord(x) + n);
export const cmpDate = (a, b) => ord(a) - ord(b);
export const sameDay = (a, b) => !!a && !!b && a.y === b.y && a.m === b.m && a.d === b.d;
/** weekday, 0 = Monday (the same rule as the server) */
export const weekdayOf = (x) => (new Date(Date.UTC(x.y, x.m, x.d)).getUTCDay() + 6) % 7;
/** "Sat 20 Apr 1985" (year: false → "Sat 20 Apr") */
export const dateLabel = (x, o = {}) => (x ? `${WD[weekdayOf(x)]}${usDates() ? ',' : ''} ${dayMonth(x.d, MON[x.m], o.year === false ? null : x.y)}` : '');
export const dateLong = (x) => (x ? `${WD_LONG[weekdayOf(x)]}, ${dayMonth(x.d, MONTHS[x.m], x.y)}` : '');
export const monthIdx = (x) => x.y * 12 + x.m;

/** what can be booked: from the booking day of the current game month to the end of the month 11 months ahead */
export function bookingWindow(t, today = 1) {
  const y0 = yearOf(t), m0 = monthOf(t), te = t + 11, ye = yearOf(te), me = monthOf(te);
  return { t, y0, m0, today, min: { y: y0, m: m0, d: today }, max: { y: ye, m: me, d: DAYS_IN[me] } };
}
export const inWindow = (x, win) => !!x && cmpDate(x, win.min) >= 0 && cmpDate(x, win.max) <= 0;
export const clampDate = (x, win) => (cmpDate(x, win.min) < 0 ? win.min : cmpDate(x, win.max) > 0 ? win.max : x);
/** days before departure as the server counts them (30-day months) */
export const daysOutOf = (x, win) => Math.max(0, ((x.y - win.y0) * 12 + (x.m - win.m0)) * 30 + (x.d - win.today));
export const monthsOutOf = (x, win) => (x.y - win.y0) * 12 + (x.m - win.m0);

// =====================================================================================================
// cities with several airports
// =====================================================================================================
let metroMap = null, metroN = 0;
/** every airport id of the city an airport serves (the airport itself first) */
export function metroAirports(id) {
  const a = airport(id);
  if (!a) return [];
  const all = airports();
  if (!metroMap || metroN !== all.length) { metroMap = new Map(); metroN = all.length; for (const x of all) { if (x.metro == null) continue; (metroMap.get(x.metro) || metroMap.set(x.metro, []).get(x.metro)).push(x.id); } }
  const list = metroMap.get(a.metro) || [id];
  return [id, ...list.filter((x) => x !== id)];
}
export const sameMetro = (a, b) => { const A = airport(a), B = airport(b); return !!A && !!B && (a === b || (A.metro != null && A.metro === B.metro)); };

// =====================================================================================================
// deep links:  #/<game>/book/<from>/<to>/<yyyy-mm-dd>[/<return yyyy-mm-dd>]?pax=2&cabin=J&metro=0&on=5&sel=…&rsel=…&step=return|review
//                                 &sort=price&f=st-1.xa-ah.dp-m-a   (sort and filters of the outbound list; rsort / rf for the return list)
//              #/<game>/book/explore[/<origin>]
// Every parameter is optional: an address without the newer ones opens exactly as before.
// =====================================================================================================
export const CABINS = [['any', 'Any cabin'], ['Y', 'Economy'], ['W', 'Premium economy'], ['J', 'Business'], ['F', 'First']];
export const CABIN_NAME = { Y: 'Economy', W: 'Premium economy', J: 'Business', F: 'First' };
export const CABIN_SHORT = { Y: 'Economy', W: 'Premium', J: 'Business', F: 'First' };
export const SORTS = [['best', 'Best'], ['price', 'Cheapest'], ['fast', 'Fastest'], ['early', 'Earliest departure'], ['late', 'Latest departure'], ['arrive', 'Earliest arrival']];
const int = (v, lo, hi, dflt) => { const n = Math.round(Number(v)); return Number.isFinite(n) && v != null && v !== '' ? Math.min(hi, Math.max(lo, n)) : dflt; };

// ----- the clock the page shows times in (per browser): 24-hour, or 12-hour for period flavour -----
let clockMode = local.get('book.clock') === 12 ? 12 : 24;
export const getClock = () => clockMode;
export function setClock(m) { clockMode = m === 12 ? 12 : 24; local.set('book.clock', clockMode === 12 ? 12 : null); }
/** "14:05" → "2:05 pm" when the 12-hour clock is chosen */
export function clockText(hhmm) {
  if (clockMode !== 12) return hhmm;
  const k = /^(\d+):(\d+)$/.exec(String(hhmm || ''));
  if (!k) return hhmm;
  const h = +k[1] % 24;
  return `${h % 12 || 12}:${k[2]} ${h < 12 ? 'am' : 'pm'}`;
}

// ----- filters in the address: "st-1.xa-ah-roi.dp-m-a.du-300.pr-450.rf.jet" (tokens joined by dots, values by hyphens) -----
const BAND_CODE = { night: 'n', morning: 'm', afternoon: 'a', evening: 'e' };
const BAND_ID = { n: 'night', m: 'morning', a: 'afternoon', e: 'evening' };
const SET_KEYS = [['st', 'stops'], ['xa', 'airlines'], ['xl', 'ally'], ['xv', 'via'], ['xo', 'orig'], ['xd', 'dest'], ['dp', 'dep'], ['ar', 'arr'], ['cb', 'cabins']];
export function encodeFilters(f) {
  if (!f) return '';
  const t = [];
  for (const [code, k] of SET_KEYS) {
    const vals = [...(f[k] || [])].map((v) => (k === 'dep' || k === 'arr' ? BAND_CODE[v] : String(v))).filter((v) => /^[A-Za-z0-9]+$/.test(v || '')).sort();
    if (vals.length) t.push(`${code}-${vals.join('-')}`);
  }
  if (f.maxDur != null) t.push(`du-${Math.round(f.maxDur)}`);
  if (f.maxPrice != null) t.push(`pr-${Math.round(f.maxPrice)}`);
  if (f.refundable) t.push('rf');
  if (f.noProps) t.push('jet');
  return t.join('.');
}
export function decodeFilters(s) {
  const f = emptyFilters();
  for (const tok of String(s || '').split('.')) {
    const [code, ...vals] = tok.split('-');
    const k = SET_KEYS.find((x) => x[0] === code)?.[1];
    if (k) for (const v of vals) { if (!/^[A-Za-z0-9]+$/.test(v)) continue; const x = k === 'stops' ? (v === '0' || v === '1' ? Number(v) : null) : k === 'dep' || k === 'arr' ? BAND_ID[v] : v; if (x != null) f[k].add(x); }
    else if (code === 'du' || code === 'pr') { const n = Math.round(Number(vals[0])); if (Number.isFinite(n) && n > 0) f[code === 'du' ? 'maxDur' : 'maxPrice'] = n; }
    else if (code === 'rf') f.refundable = true;
    else if (code === 'jet') f.noProps = true;
  }
  return f;
}

export function parseBookUrl(args) {
  const hash = typeof location !== 'undefined' ? location.hash : '';
  const qi = hash.indexOf('?');
  const q = new URLSearchParams(qi >= 0 ? hash.slice(qi + 1) : '');
  const a = (args || []).map((s) => String(s).split('?')[0]).filter((s) => s !== '');
  if (a[0] === 'explore') return { view: 'explore', origin: airport(String(a[1] || '').toUpperCase()) ? String(a[1]).toUpperCase() : null };
  if (!a.length) return { view: 'home' };
  const from = String(a[0] || '').toUpperCase(), to = String(a[1] || '').toUpperCase();
  const date = parseIso(a[2]), ret = parseIso(a[3]);
  const cabin = CABINS.some(([id]) => id === q.get('cabin')) ? q.get('cabin') : 'any';
  const sel = (k) => { const v = q.get(k); if (!v) return null; const i = v.lastIndexOf('~'); return i > 0 ? { it: v.slice(0, i), fare: v.slice(i + 1) } : null; };
  const step = q.get('step') === 'return' || q.get('step') === 'review' ? q.get('step') : null;
  const sort = (k) => (SORTS.some(([id]) => id === q.get(k)) && q.get(k) !== 'best' ? q.get(k) : null);
  const filt = (k) => encodeFilters(decodeFilters(q.get(k))); // normalised: what is not understood is dropped
  return { view: 'results', from, to, date, ret, rawDate: a[2] || '', pax: int(q.get('pax'), 1, 9, 1), cabin, metro: q.get('metro') !== '0', on: q.has('on') ? int(q.get('on'), 1, 28, 1) : null,
    sel: sel('sel'), rsel: sel('rsel'), step, sort: sort('sort'), rsort: sort('rsort'), f: filt('f'), rf: filt('rf'), bad: !airport(from) || !airport(to) || !date };
}
/** the address of a search (and, optionally, of the chosen flights and the step of the flow) */
export function bookHref(s) {
  const path = href('book', s.from, s.to, iso(s.date), s.ret ? iso(s.ret) : null);
  const q = new URLSearchParams();
  if (s.pax > 1) q.set('pax', String(s.pax));
  if (s.cabin && s.cabin !== 'any') q.set('cabin', s.cabin);
  if (s.metro === false) q.set('metro', '0');
  if (s.on > 1) q.set('on', String(s.on));
  if (s.sel) q.set('sel', `${s.sel.it}~${s.sel.fare}`);
  if (s.rsel) q.set('rsel', `${s.rsel.it}~${s.rsel.fare}`);
  if (s.step) q.set('step', s.step);
  if (s.sort && s.sort !== 'best') q.set('sort', s.sort);
  if (s.f) q.set('f', s.f);
  if (s.ret && s.rsort && s.rsort !== 'best') q.set('rsort', s.rsort);
  if (s.ret && s.rf) q.set('rf', s.rf);
  const qs = q.toString();
  return path + (qs ? '?' + qs : '');
}
/** go to an address; replace = do not add a history entry (selections, the booking day) */
export function navTo(url, replace) {
  if (replace && typeof history !== 'undefined' && history.replaceState) { history.replaceState(history.state, '', url); window.dispatchEvent(new HashChangeEvent('hashchange')); }
  else location.hash = url;
}

// =====================================================================================================
// the search client: one request per distinct query, cached; a client-side throttle that stays under the server's limits
// =====================================================================================================
const cache = new Map(); // key → { p: Promise, v?: result }
let liveScope = null;     // answers of an older scope (an earlier month, or the game before somebody changed something) are dropped
function limiter(max, ms) {
  const times = [];
  return () => new Promise((res) => {
    const tryNow = () => {
      const now = Date.now();
      while (times.length && now - times[0] >= ms) times.shift();
      if (times.length < max) { times.push(now); res(); } else setTimeout(tryNow, ms - (now - times[0]) + 25);
    };
    tryNow();
  });
}
const LIMIT = { flights: limiter(90, 60e3), farecal: limiter(30, 60e3), explore: limiter(15, 60e3) }; // the server allows 120, 40 and 20 a minute
export const stats = { flights: 0, farecal: 0, explore: 0 };                                          // requests actually sent (for checks from the console)
const keyOf = (scope, kind, params) => `${scope}|${kind}|${Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&')}`;

/** fetch (or reuse) a search. kind: 'flights' | 'farecal' | 'explore'. scope: a string that changes whenever the game does (scopeOf) */
export function loadQuery(scope, kind, params) {
  if (scope !== liveScope) { liveScope = scope; for (const k of [...cache.keys()]) if (!k.startsWith(scope + '|')) cache.delete(k); }
  const key = keyOf(scope, kind, params);
  const hit = cache.get(key);
  if (hit) return hit.p;
  const e = {};
  e.p = LIMIT[kind]().then(() => { stats[kind]++; return api.gget(kind, params); }).then((v) => { e.v = v; return v; }, (err) => { if (cache.get(key) === e) cache.delete(key); throw err; });
  cache.set(key, e);
  if (cache.size > 400) for (const k of cache.keys()) { cache.delete(k); if (cache.size <= 300) break; }
  return e.p;
}
export const peekQuery = (scope, kind, params) => (params ? cache.get(keyOf(scope, kind, params))?.v : undefined);

/**
 * Hook: one cached query. params = null → idle. → { data, error, loading, waiting (rate-limited, retrying), stale, retry() }
 * A "slow down" answer from the server is retried quietly a few times before it is shown as an error.
 * When the scope changes (the game changed) the same question is asked again; the previous answer stays on screen (stale: true)
 * until the new one arrives, so prices update in place instead of the page flashing empty.
 */
export function useQuery(scope, kind, params) {
  const key = params ? keyOf(scope, kind, params) : null;
  const pkey = params ? keyOf('', kind, params) : null;
  const [st, setSt] = useState({ key: null });
  const [tick, setTick] = useState(0);
  const tries = useRef({ key: null, n: 0 });
  const keep = useRef(null); // { pkey, data }: the last answer to this question, whatever the scope
  useEffect(() => {
    if (!key) return undefined;
    if (tries.current.key !== key) tries.current = { key, n: 0 };
    if (cache.get(key)?.v) { setSt({ key, data: cache.get(key).v }); return undefined; }
    let live = true, timer = null;
    setSt((s) => (s.key === key && s.waiting ? s : { key, loading: true }));
    loadQuery(scope, kind, params).then((v) => { if (live) setSt({ key, data: v }); }, (err) => {
      if (!live) return;
      if (err?.status === 429 && tries.current.n < 4) { tries.current.n++; setSt({ key, loading: true, waiting: true }); timer = setTimeout(() => setTick((x) => x + 1), 4000 * 2 ** (tries.current.n - 1)); } // 4 s, 8 s, 16 s, 32 s: the limit is per minute
      else setSt({ key, error: err });
    });
    return () => { live = false; clearTimeout(timer); };
  }, [key, tick]);
  if (!key) return { idle: true, retry: () => {} };
  const hit = cache.get(key)?.v;
  const retry = () => { tries.current = { key, n: 0 }; setTick((x) => x + 1); };
  if (hit) { keep.current = { pkey, data: hit }; return { data: hit, retry }; }
  const cur = st.key === key ? st : { loading: true };
  if (cur.data) { keep.current = { pkey, data: cur.data }; return { ...cur, retry }; }
  if (!cur.error && keep.current?.pkey === pkey) return { ...cur, data: keep.current.data, loading: false, stale: true, retry };
  return { ...cur, retry };
}
/** Hook: several cached queries of one kind at once (the "book now or wait" samples). → [{ data, error, loading }] in order */
export function useQueries(scope, kind, list) {
  const keys = (list || []).map((p) => keyOf(scope, kind, p));
  const sig = keys.join('\n');
  const [tick, bump] = useState(0);
  const errs = useRef(new Map()); // key → { err, n, retryAt (a "slow down" answer is tried again later) | null (final) }
  useEffect(() => {
    let live = true;
    const timers = [], again = () => { if (live) bump((x) => x + 1); };
    for (const [i, p] of (list || []).entries()) {
      const k = keys[i], e = errs.current.get(k);
      if (cache.get(k)?.v) continue;
      if (e) {
        if (e.retryAt == null) continue;
        const wait = e.retryAt - Date.now();
        if (wait > 0) { timers.push(setTimeout(again, wait + 30)); continue; }
      }
      loadQuery(scope, kind, p).then(again, (err) => { const n = (e?.n || 0) + 1; errs.current.set(k, { err, n, retryAt: err?.status === 429 && n <= 3 ? Date.now() + 8000 * 2 ** (n - 1) : null }); again(); });
    }
    return () => { live = false; timers.forEach(clearTimeout); };
  }, [sig, tick]);
  return keys.map((k) => { const v = cache.get(k)?.v, e = errs.current.get(k); return v ? { data: v } : e && e.retryAt == null ? { error: e.err } : { loading: true }; });
}
/** Hook: a value that follows its input after a pause (keeps the calendar from fetching while the user pages through months) */
export function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value);
  const sig = JSON.stringify(value);
  useEffect(() => { const id = setTimeout(() => setV(value), ms); return () => clearTimeout(id); }, [sig, ms]);
  return JSON.stringify(v) === sig ? value : v;
}
/** what changes when searches must be refetched: the game, its month, and its revision (state.game.rev moves on every action and tick) */
export function scopeOf(store) {
  const g = store.game?.game;
  return `${store.gameId}|${g?.t}|${g?.rev ?? 0}`;
}
/**
 * A search context is { from, to, pax, metro, on (booking day), cabin?, rtRet? | rtOut? }:
 * rtRet = the return date when this is the outbound of a round trip, rtOut = the outbound date when this is the return.
 * The server needs the other date to apply minimum-stay rules (a Saturday-night stay).
 */
const rtOf = (s) => (s.rtRet ? { ret: iso(s.rtRet) } : s.rtOut ? { out: iso(s.rtOut) } : {});
const metroOf = (s) => (s.metro === false ? 'false' : 'true');
export const flightParams = (s, date) => ({ from: s.from, to: s.to, year: date.y, month: date.m + 1, day: date.d, pax: s.pax, metro: metroOf(s), today: s.on, ...rtOf(s) });
export const calParams = (s, y, m) => ({ from: s.from, to: s.to, year: y, month: m + 1, pax: s.pax, metro: metroOf(s), today: s.on, ...rtOf(s), ...(s.cabin && s.cabin !== 'any' ? { cabin: s.cabin } : {}) });
/** lowest fares from one city to everywhere: s = { from, on, metro?, cabin?, date? (default: a month from the booking day) } */
export const exploreParams = (s) => ({ from: s.from, today: s.on, metro: metroOf(s), ...(s.date ? { year: s.date.y, month: s.date.m + 1, day: s.date.d } : {}), ...(s.cabin && s.cabin !== 'any' ? { cabin: s.cabin } : {}) });

// =====================================================================================================
// itineraries
// =====================================================================================================
const minOf = (hhmm) => { const k = /^(\d+):(\d+)$/.exec(String(hhmm || '')); return k ? +k[1] * 60 + +k[2] : null; };
export const airlineKey = (it) => it.airline?.id || 'roi';
export const allyKey = (it) => it.airline?.alliance || 'none';
/**
 * add what the cards need to an itinerary from the server: minutes of day, flags, the cabins on sale.
 * Day marks are the server's: every leg carries depDay / arrDay as local calendar days after the journey date (arrDayAbs here).
 */
export function enrich(it) {
  const legs = (it.legs || []).map((l) => {
    const depDay = Number(l.depDay) || 0;
    return { ...l, depMinute: l.depMin ?? minOf(l.dep) ?? 0, arrMinute: minOf(l.arr) ?? 0, depDay, arrDayAbs: l.arrDay == null ? depDay : Number(l.arrDay) || 0 };
  });
  const last = legs[legs.length - 1];
  return { ...it, legs, uid: String(it.id), key: airlineKey(it), depMinute: legs[0]?.depMinute ?? it.depMin ?? 0, arrMinute: last?.arrMinute ?? 0, arrDay: last?.arrDayAbs ?? 0,
    to: it.to || last?.to, from: it.from || legs[0]?.from, tight: (it.layovers || []).some((x) => x.tight), turboprop: legs.some((l) => l.turboprop), regional: legs.some((l) => l.regional),
    cabinSet: new Set((it.fares || []).map((f) => f.cabin)) };
}
/**
 * a whole answer, ready for the page: every itinerary enriched, numbered (n) and given a uid that cannot repeat.
 * The server's ids are unique; should one ever repeat, the later ones get a suffix so that keys, open panels and selections never collide.
 */
export function prepare(list) {
  const seen = new Map();
  return (list || []).map((raw, n) => {
    const it = enrich(raw), k = (seen.get(it.id) || 0) + 1;
    seen.set(it.id, k);
    it.n = n; it.uid = k > 1 ? `${it.id}*${k}` : String(it.id);
    return it;
  });
}
/** the fares of an itinerary that match the cabin preference and the refundable-only filter, in the server's order (cabin, then price) */
/** Business and First stand in for each other on a flight that has only one of them (the server's fare calendar does the same) */
const premiumSwap = (it, f, cabin) => (cabin === 'J' || cabin === 'F') && (f.cabin === 'J' || f.cabin === 'F') && !(it.fares || []).some((x) => x.cabin === cabin);
export const faresFor = (it, cabin, refundable) => (it.fares || []).filter((f) => (cabin === 'any' || !cabin || f.cabin === cabin || premiumSwap(it, f, cabin)) && (!refundable || f.refundable));
/** a fare is shown but cannot be chosen when fewer seats are left at that price than there are travellers (the server's `short` flag) */
export const fareShort = (f, pax) => (f.short != null ? !!f.short : f.seatsLeft != null && pax != null && f.seatsLeft < pax);
/** can this itinerary be bought by the whole party in the chosen cabin? */
export const sellable = (it, cabin, refundable) => faresFor(it, cabin, refundable).some((f) => !fareShort(f));
/** the "from" price: the lowest fare the party can buy; only when there is none, the lowest of the fares with too few seats */
export function priceOf(it, cabin, refundable) {
  const fs = faresFor(it, cabin, refundable);
  if (!fs.length) return null;
  const ok = fs.filter((f) => !fareShort(f));
  return Math.min(...(ok.length ? ok : fs).map((f) => f.total));
}
/** the lowest price the party can buy anywhere in a list (null when nothing is sellable) */
export function lowestOf(list, cabin, refundable) {
  let v = null;
  for (const it of list || []) for (const f of faresFor(it, cabin, refundable)) if (!fareShort(f) && (v == null || f.total < v)) v = f.total;
  return v;
}

export const BANDS = [
  { id: 'night', label: 'Before 06:00', lo: 0, hi: 360 },
  { id: 'morning', label: '06:00 – 12:00', lo: 360, hi: 720 },
  { id: 'afternoon', label: '12:00 – 18:00', lo: 720, hi: 1080 },
  { id: 'evening', label: 'After 18:00', lo: 1080, hi: 1440 },
];
export const bandOf = (min) => BANDS.find((b) => min >= b.lo && min < b.hi)?.id || 'night';
export const bandLabel = (b) => (clockMode !== 12 ? b.label : { night: 'Before 6 am', morning: '6 am – noon', afternoon: 'Noon – 6 pm', evening: 'After 6 pm' }[b.id] || b.label);
export const emptyFilters = () => ({ stops: new Set(), airlines: new Set(), ally: new Set(), via: new Set(), orig: new Set(), dest: new Set(), dep: new Set(), arr: new Set(), cabins: new Set(), maxDur: null, maxPrice: null, refundable: false, noProps: false });
export function filterCount(f) { return f.stops.size + f.airlines.size + f.ally.size + f.via.size + f.orig.size + f.dest.size + f.dep.size + f.arr.size + f.cabins.size + (f.maxDur != null ? 1 : 0) + (f.maxPrice != null ? 1 : 0) + (f.refundable ? 1 : 0) + (f.noProps ? 1 : 0); }
/** apply the filters. The "excluded" sets list what is switched off; the band and cabin sets list what is wanted (empty = any). */
export function applyFilters(list, f, cabin) {
  return list.filter((it) => {
    if (f.stops.has(it.stops ? 1 : 0)) return false;
    if (f.airlines.has(it.key)) return false;
    if (f.ally.size && f.ally.has(allyKey(it))) return false;
    if (it.via && f.via.has(it.via)) return false;
    if (f.orig.has(it.from) || f.dest.has(it.to)) return false;
    if (f.dep.size && !f.dep.has(bandOf(it.depMinute))) return false;
    if (f.arr.size && !f.arr.has(bandOf(it.arrMinute))) return false;
    if (f.maxDur != null && it.duration > f.maxDur) return false;
    if (f.noProps && it.turboprop) return false;
    for (const c of f.cabins) if (!it.cabinSet.has(c)) return false;
    const p = priceOf(it, cabin, f.refundable);
    if (p == null) return false;
    if (f.maxPrice != null && p > f.maxPrice) return false;
    return true;
  });
}
/** what the filter panel offers, counted over the unfiltered list. Prices are what the party can buy: fares with too few seats only count when nothing else is on sale. */
export function facets(list, cabin) {
  const anyOk = list.some((it) => sellable(it, cabin, false));
  const priced = (it) => (!anyOk || sellable(it, cabin, false) ? priceOf(it, cabin, false) : null);
  const row = (m, k, it, extra) => { const p = priced(it); const e = m.get(k) || m.set(k, { key: k, n: 0, min: null, ...extra }).get(k); e.n++; if (p != null && (e.min == null || p < e.min)) e.min = p; };
  const stops = new Map(), airlines = new Map(), ally = new Map(), via = new Map(), orig = new Map(), dest = new Map(), dep = new Map(), arr = new Map(), cabins = new Map();
  let durLo = Infinity, durHi = 0, priceLo = Infinity, priceHi = 0, props = 0, refundable = 0;
  for (const it of list) {
    row(stops, it.stops ? 1 : 0, it);
    row(airlines, it.key, it, { airline: it.airline });
    row(ally, allyKey(it), it);
    if (it.via) row(via, it.via, it);
    row(orig, it.from, it); row(dest, it.to, it);
    row(dep, bandOf(it.depMinute), it); row(arr, bandOf(it.arrMinute), it);
    for (const c of it.cabinSet) row(cabins, c, it);
    durLo = Math.min(durLo, it.duration); durHi = Math.max(durHi, it.duration);
    const p = priced(it); if (p != null) { priceLo = Math.min(priceLo, p); priceHi = Math.max(priceHi, p); }
    if (it.turboprop) props++;
    if ((it.fares || []).some((f) => f.refundable)) refundable++;
  }
  const sorted = (m) => [...m.values()].sort((a, b) => (a.min ?? 1e9) - (b.min ?? 1e9));
  return { stops, airlines: sorted(airlines), ally: sorted(ally), hasAlly: list.some((it) => !!it.airline?.alliance), via: sorted(via), orig: sorted(orig), dest: sorted(dest), dep, arr, cabins, anyOk,
    durLo: list.length ? durLo : 0, durHi, priceLo: Number.isFinite(priceLo) ? priceLo : 0, priceHi, props, refundable };
}
/**
 * sort a filtered list. "Best" weighs price against journey time, with a small penalty for a stop, a tight connection, and an entry that is not a specific flight.
 * Whatever the order, flights the party cannot buy (too few seats at every price) come after the ones it can.
 */
export function sortItins(list, sort, cabin, refundable) {
  const P = new Map(list.map((it) => [it, priceOf(it, cabin, refundable) ?? Infinity]));
  const S = new Map(list.map((it) => [it, sellable(it, cabin, refundable) ? 0 : 1]));
  const pool = list.filter((it) => !S.get(it)), ref = pool.length ? pool : list;
  const minP = Math.max(1, Math.min(...ref.map((it) => P.get(it)))), minD = Math.max(1, Math.min(...ref.map((it) => it.duration)));
  const score = (it) => 0.62 * (P.get(it) / minP) + 0.38 * (it.duration / minD) + (it.stops ? 0.04 : 0) + (it.tight ? 0.05 : 0) + (it.other ? 0.05 : 0);
  const arrAt = (it) => (it.arrDay || 0) * 1440 + it.arrMinute; // local clock at the destination, days after the journey date included
  const by = {
    best: (a, b) => score(a) - score(b) || P.get(a) - P.get(b),
    price: (a, b) => P.get(a) - P.get(b) || a.duration - b.duration,
    fast: (a, b) => a.duration - b.duration || P.get(a) - P.get(b),
    early: (a, b) => a.depMinute - b.depMinute || P.get(a) - P.get(b),
    late: (a, b) => b.depMinute - a.depMinute || P.get(a) - P.get(b),
    arrive: (a, b) => arrAt(a) - arrAt(b) || P.get(a) - P.get(b),
  }[sort] || (() => 0);
  return list.slice().sort((a, b) => S.get(a) - S.get(b) || by(a, b));
}
/**
 * Airline by airline: one row per airline over the whole day (every cabin, whatever the filters say).
 * → { rows: [{ key, airline, n, nonstop, conn, fastest, low: { Y, W, P }, short: { Y, W, P }, top (J | F: the cabin of the P price) }], best: { Y, W, P }, cols }
 * low = the cheapest fare the party can buy in Economy / Premium economy / Business or First; short = the cheapest with too few seats.
 */
export function airlineMatrix(list) {
  const m = new Map();
  for (const it of list || []) {
    const e = m.get(it.key) || m.set(it.key, { key: it.key, airline: it.airline, n: 0, nonstop: 0, conn: 0, fastest: Infinity, low: {}, short: {}, top: null }).get(it.key);
    e.n++; if (it.stops) e.conn++; else e.nonstop++;
    e.fastest = Math.min(e.fastest, it.duration);
    for (const f of it.fares || []) {
      const g = f.cabin === 'J' || f.cabin === 'F' ? 'P' : f.cabin, slot = fareShort(f) ? e.short : e.low;
      if (slot[g] == null || f.total < slot[g]) { slot[g] = f.total; if (g === 'P' && slot === e.low) e.top = f.cabin; }
    }
  }
  const rows = [...m.values()].sort((a, b) => (a.airline?.other ? 1 : 0) - (b.airline?.other ? 1 : 0) || (a.low.Y ?? a.low.W ?? a.low.P ?? 1e9) - (b.low.Y ?? b.low.W ?? b.low.P ?? 1e9));
  const best = {};
  for (const g of ['Y', 'W', 'P']) { const v = rows.map((r) => r.low[g]).filter((x) => x != null); best[g] = v.length > 1 ? Math.min(...v) : null; }
  return { rows, best, cols: ['Y', 'W', 'P'].filter((g) => rows.some((r) => r.low[g] != null || r.short[g] != null)) };
}

// =====================================================================================================
// price breakdown of one fare (per traveller)
// =====================================================================================================
/**
 * The server sends the fixed taxes and fees as taxItems (cents), the percentage tax rate as taxPct, and base + taxes = total exactly.
 * The percentage tax is what is left of fare.taxes after the fixed lines.
 * → { cents: { base, items: [{ label, cents }], taxes, total }, base, items: [{ label, amount }], taxes, total, pct }
 * Everything is worked in whole cents, so the lines add up to the total exactly, for one traveller and for any number.
 */
export function breakdown(fare, taxItems, taxPct) {
  const c = (x) => Math.round((Number(x) || 0) * 100);
  const total = c(fare.total), taxes = Math.min(total, Math.max(0, c(fare.taxes)));
  const items = (taxItems || []).map(([label, amount]) => ({ label: String(label), cents: c(amount) })).filter((x) => x.cents > 0);
  let rest = taxes - items.reduce((s, x) => s + x.cents, 0);
  const pct = Math.round((Number(taxPct) || 0) * 1000) / 10; // 0.075 → 7.5
  if (rest > 0) items.unshift({ label: pct ? `Ticket tax (${pct}% of the fare)` : 'Other taxes and fees', cents: rest, pct: true });
  else if (rest < 0) { // never expected: the fixed lines exceed the taxes sent; trim the last lines so the sum still holds
    for (let i = items.length - 1; i >= 0 && rest < 0; i--) { const cut = Math.min(items[i].cents, -rest); items[i].cents -= cut; rest += cut; }
  }
  const base = total - taxes;
  return { cents: { base, items, taxes, total }, base: base / 100, items: items.map((x) => ({ ...x, amount: x.cents / 100 })), taxes: taxes / 100, total: total / 100, pct };
}

// =====================================================================================================
// price insight (everything is derived from fetched calendars and searches)
// =====================================================================================================
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const quant = (sorted, q) => { if (!sorted.length) return null; const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo); };
/** where the chosen day's lowest fare sits within its month */
export function monthStats(cal, day) {
  const prices = (cal?.days || []).filter((d) => d.price != null).map((d) => d.price).sort((a, b) => a - b);
  if (prices.length < 3) return null;
  const lo = prices[0], hi = prices[prices.length - 1], q1 = quant(prices, 0.25), q3 = quant(prices, 0.75), med = quant(prices, 0.5);
  const mine = (cal.days || []).find((d) => d.day === day)?.price ?? null;
  const verdict = mine == null ? null : hi - lo < Math.max(2, lo * 0.03) ? 'flat' : mine <= q1 ? 'low' : mine >= q3 ? 'high' : 'typical';
  const cheapest = (cal.days || []).filter((d) => d.price === lo).map((d) => d.day);
  return { lo, hi, q1, q3, med, mine, verdict, cheapest, n: prices.length };
}
export const LEAD_BUCKETS = [{ lo: 0, hi: 2, label: '0–2 days' }, { lo: 3, hi: 6, label: '3–6 days' }, { lo: 7, hi: 13, label: '7–13 days' }, { lo: 14, hi: 20, label: '14–20 days' }, { lo: 21, hi: 44, label: '3–6 weeks' }, { lo: 45, hi: 999, label: '7+ weeks' }];
/** lowest fare by days before departure, from whole-month calendars: cals = [{ cal, monthsOut }] */
export function leadCurve(cals, today) {
  const pts = [];
  for (const { cal, monthsOut } of cals) for (const d of cal?.days || []) { if (d.price == null) continue; const out = monthsOut * 30 + d.day - today; if (out >= 0) pts.push({ out, price: d.price }); }
  const buckets = LEAD_BUCKETS.map((b) => { const ps = pts.filter((p) => p.out >= b.lo && p.out <= b.hi).map((p) => p.price); return { ...b, n: ps.length, avg: avg(ps), min: ps.length ? Math.min(...ps) : null }; }).filter((b) => b.n > 0);
  if (buckets.length < 2) return { buckets, tip: null };
  const far = buckets[buckets.length - 1], near = buckets[0];
  const rise = near.avg / far.avg - 1;
  let tip;
  if (rise > 0.12) {
    // the furthest-out bucket that already costs clearly more than booking early
    const first = buckets.slice(0, -1).reverse().find((b) => b.avg > far.avg * 1.08) || near;
    const inside = first.hi + 1;
    tip = { kind: 'rise', inside, rise, text: `Prices rise ${rise > 0.35 ? 'sharply ' : ''}inside ${inside} days: flights leaving in ${near.label} cost about ${Math.round(rise * 100)}% more than those ${far.label} away.` };
  } else if (rise < -0.08) tip = { kind: 'fall', rise, text: `Unusually, the nearest dates are about ${Math.round(-rise * 100)}% cheaper than later ones on this route right now.` };
  else tip = { kind: 'flat', rise, text: `Fares on this route barely move with the booking date (within ${Math.max(1, Math.round(Math.abs(rise) * 100))}%): there is no rush.` };
  return { buckets, tip, rise };
}
/** which weekdays are cheapest, from a calendar whose days are all a few weeks out (so the booking date does not blur the picture) */
export function weekdayPattern(cal) {
  const by = WD.map(() => []);
  for (const d of cal?.days || []) { if (d.price == null) continue; const i = WD.indexOf(d.weekday); if (i >= 0) by[i].push(d.price); }
  const rows = by.map((ps, i) => ({ wd: i, label: WD[i], long: WD_LONG[i], avg: avg(ps), n: ps.length })).filter((r) => r.n > 0);
  if (rows.length < 5) return { rows, tip: null };
  const lo = Math.min(...rows.map((r) => r.avg)), hi = Math.max(...rows.map((r) => r.avg));
  if (hi / lo - 1 < 0.04) return { rows, lo, hi, tip: `Every day of the week costs about the same on this route (within ${Math.max(1, Math.round((hi / lo - 1) * 100))}%).` };
  const cheap = rows.filter((r) => r.avg <= lo * 1.025), dear = rows.filter((r) => r.avg >= hi * 0.985);
  const list = (rs) => { const n = rs.map((r) => r.long + 's'); return n.length <= 1 ? n[0] : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`; };
  return { rows, lo, hi, cheap: new Set(cheap.map((r) => r.wd)), dear: new Set(dear.map((r) => r.wd)), tip: `${list(cheap)} are cheapest; ${list(dear)} cost about ${Math.round((hi / lo - 1) * 100)}% more.` };
}
/** the booking days worth sampling to show what waiting does to this trip's price (each is one search) */
export function waitSamples(date, win) {
  const mo = monthsOutOf(date, win), last = mo === 0 ? Math.min(28, date.d) : 28;
  const out = new Set([win.today]);
  if (mo >= 2) { if (last > win.today) out.add(last); }
  else for (const d of [win.today + 7, win.today + 14, last]) if (d > win.today && d <= last) out.add(d);
  return [...out].sort((a, b) => a - b);
}

// =====================================================================================================
// what the public route maps say (state.airlines[].map = [[a, b, weekly round trips], …])
// =====================================================================================================
/** weekly nonstop round trips from a city (all of its airports) to each destination city, every airline together: Map(metro id of the destination → flights a week) */
export function weeklyFrom(airlines, origin) {
  const m = new Map();
  if (!airport(origin)) return m;
  const mine = new Set(metroAirports(origin));
  for (const al of airlines || []) {
    if (al.dead) continue;
    for (const [a, b, f] of al.map || []) {
      const other = mine.has(a) ? b : mine.has(b) ? a : null, O = other ? airport(other) : null;
      if (!O || mine.has(other)) continue;
      const k = O.metro ?? other;
      m.set(k, (m.get(k) || 0) + (f || 0));
    }
  }
  return m;
}
/** airports with the most player-airline service (quick picks for Explore): [{ id, n (destinations), freq }] */
export function busiestOrigins(airlines, limit = 10) {
  const m = new Map();
  for (const al of airlines || []) { if (al.dead) continue; for (const [a, b, f] of al.map || []) for (const [x, y] of [[a, b], [b, a]]) { if (!airport(x) || !airport(y)) continue; const e = m.get(x) || m.set(x, { id: x, d: new Set(), freq: 0 }).get(x); e.d.add(y); e.freq += f || 0; } }
  return [...m.values()].map((e) => ({ id: e.id, n: e.d.size, freq: e.freq })).sort((x, y) => y.n - x.n || y.freq - x.freq).slice(0, limit);
}

// =====================================================================================================
// recent searches (per game, this browser)
// =====================================================================================================
const recentKey = (gameId) => `book.recent.${gameId}`;
export const recentSearches = (gameId) => { const v = local.get(recentKey(gameId), []); return Array.isArray(v) ? v.filter((r) => r && airport(r.from) && airport(r.to) && parseIso(r.date)) : []; };
export function rememberSearch(gameId, s, best) {
  const e = { from: s.from, to: s.to, date: iso(s.date), ret: s.ret ? iso(s.ret) : null, pax: s.pax, cabin: s.cabin, metro: s.metro !== false, best: best ?? null };
  const same = (r) => r.from === e.from && r.to === e.to && r.date === e.date && (r.ret || null) === e.ret;
  const list = recentSearches(gameId);
  const old = list.find(same);
  if (old && old.pax === e.pax && old.cabin === e.cabin && old.best === e.best && list[0] === old) return;
  local.set(recentKey(gameId), [e, ...list.filter((r) => !same(r))].slice(0, 6));
}
export const clearRecent = (gameId) => local.set(recentKey(gameId), null);
