// Bravo Airways v2 — shared client logic: API, auth, store, lookups, formatters, router.
// Everything here is framework-light; only the hooks touch Preact. See client/README.md for the contract.
import { useState, useEffect } from '/vendor/preact.mjs';

// =====================================================================================================
// local storage (JSON, prefixed, never throws)
// =====================================================================================================
import { fxFor, spellingFor } from './spell.js';
const LS = 'ba2.';
export const local = {
  /** read a JSON value saved with local.set (fallback when missing or unreadable) */
  get(key, fallback = null) { try { const v = localStorage.getItem(LS + key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, value) { try { if (value == null) localStorage.removeItem(LS + key); else localStorage.setItem(LS + key, JSON.stringify(value)); } catch { /* private mode */ } },
};

// =====================================================================================================
// toasts (the queue lives here so the store can raise them; ui.js renders them)
// =====================================================================================================
let toastSeq = 1;
let toastList = [];
const toastSubs = new Set();
const toastEmit = () => toastSubs.forEach((f) => f(toastList));
/**
 * Show a toast. kind: 'ok' | 'err' | 'warn' | 'info'. msg may be a string or { title, items:[string] }.
 * Warnings and errors stay longer; opts.sticky keeps it until dismissed. Returns the toast id.
 */
export function toast(msg, kind = 'info', opts = {}) {
  if (msg == null || msg === '') return 0;
  const id = toastSeq++;
  const ms = opts.sticky ? 0 : opts.ms ?? (kind === 'warn' ? 14000 : kind === 'err' ? 8000 : 4000);
  toastList = [...toastList.slice(-5), { id, msg, kind }];
  toastEmit();
  if (ms) setTimeout(() => dismissToast(id), ms);
  return id;
}
export function dismissToast(id) { toastList = toastList.filter((t) => t.id !== id); toastEmit(); }
export function subscribeToasts(fn) { toastSubs.add(fn); fn(toastList); return () => toastSubs.delete(fn); }

// =====================================================================================================
// API
// =====================================================================================================
let token = local.get('token');
export const getToken = () => token;
export function setToken(t) { token = t || null; local.set('token', token); }

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(path, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch { throw Object.assign(new Error('Cannot reach the server. Check your connection and try again.'), { status: 0 }); }
  let data = null;
  try { data = await res.json(); } catch { /* empty or non-JSON body */ }
  if (res.status === 401 && token && !path.startsWith('/api/login')) signedOut();
  if (!res.ok) throw Object.assign(new Error(data?.error || `The server said no (${res.status}).`), { status: res.status, data });
  if (data && typeof data.error === 'string' && Object.keys(data).length === 1) throw Object.assign(new Error(data.error), { status: 200, data }); // query routes answer 200 {error}
  return data;
}
const gpath = (sub) => { if (!state.gameId) throw new Error('No game is open.'); return `/api/g/${state.gameId}/${String(sub).replace(/^\//, '')}`; };
const qs = (q) => { const s = new URLSearchParams(Object.entries(q || {}).filter(([, v]) => v != null)).toString(); return s ? '?' + s : ''; };
/** HTTP helpers. Errors are thrown as Error(message from the server). `gget`/`gpost` address the open game: api.gget('hub/STL'), api.gpost('plan', {...}). */
export const api = {
  get: (path, query) => request('GET', path + qs(query)),
  post: (path, body = {}) => request('POST', path, body),
  gget: (sub, query) => request('GET', gpath(sub) + qs(query)),
  gpost: (sub, body = {}) => request('POST', gpath(sub), body),
};

// =====================================================================================================
// store
// =====================================================================================================
const state = {
  booted: false,      // first auth check and static data done
  user: null,         // { id, name }
  staticData: null,   // GET /api/static
  games: [],          // lobby summaries
  gameId: null,       // id of the open game (from the URL hash)
  game: null,         // last GET state payload of the open game: { game, world, airlines, news, chat, market, docket, trades, me, ... }
  loading: false,     // a state fetch is in flight
  error: null,        // last load error (string)
  live: false,        // websocket connected
  pending: 0,         // actions in flight
  ending: false,      // an End month / Advance N request is in flight (buttons show busy; a second request is ignored)
};
const subs = new Set();
function set(patch) { Object.assign(state, patch); subs.forEach((f) => f()); }

/** Hook: the whole store (re-renders on every change). Fields: user, staticData, games, game, gameId, me, loading, error, live, pending + the functions below. */
export function useStore() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((x) => (x + 1) | 0); subs.add(f); return () => subs.delete(f); }, []);
  return getStore();
}
/** The store outside components (same object shape as useStore()). */
export function getStore() {
  return { ...state, me: state.game?.me || null, refresh, act, hostOp, openGame, leaveGame, loadGames, createGame, joinGame, found, sendChat, login, register, logout };
}

// ----- boot and auth -----
let bootP = null;
/** Called once by main.js: loads static data, checks the saved token, then follows the URL hash into a game. */
export function boot() {
  if (bootP) return bootP;
  bootP = (async () => {
    try {
      const [st, me] = await Promise.all([api.get('/api/static'), token ? api.get('/api/me').catch(() => null) : null]);
      indexStatic(st);
      set({ staticData: st, user: me?.user || null });
      if (!me) setToken(null);
    } catch (e) { set({ error: e.message }); }
    set({ booted: true });
    window.addEventListener('hashchange', syncRoute);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && state.gameId) refresh(); });
    setInterval(() => { if (state.gameId && !state.live && !document.hidden) refresh(); }, 45000);
    syncRoute();
  })();
  return bootP;
}
async function authed(path, name, password) {
  const r = await api.post(path, { name, password });
  setToken(r.token); set({ user: r.user, error: null });
  syncRoute(); loadGames();
  return r.user;
}
export const login = (name, password) => authed('/api/login', name, password);
export const register = (name, password) => authed('/api/register', name, password);
function signedOut() { setToken(null); closeWs(); set({ user: null, game: null, games: [], gameId: null }); }
export function logout() { signedOut(); if (location.hash && location.hash !== '#/') location.hash = '#/'; }

// ----- lobby -----
export async function loadGames() {
  if (!state.user) return [];
  try { const r = await api.get('/api/games'); set({ games: r.games || [] }); return r.games || []; } catch (e) { toast(e.message, 'err'); return []; }
}
/** POST /api/games with the host settings; returns the summary and opens the game. */
export async function createGame(settings) { const r = await api.post('/api/games', settings); await loadGames(); openGame(r.game.id); return r.game; }
export async function joinGame(code) { const r = await api.post('/api/games/join', { code }); await loadGames(); openGame(r.game.id); return r.game; }

// ----- the open game -----
let refreshP = null, refreshAgain = false;
/** Refetch the state of the open game. Concurrent calls are coalesced. Resolves to the new payload (or null). */
export function refresh() {
  const id = state.gameId;
  if (!id || !state.user) return Promise.resolve(null);
  if (refreshP) { refreshAgain = true; return refreshP; }
  set({ loading: true });
  refreshP = (async () => {
    let out = null;
    try {
      do {
        refreshAgain = false;
        const v = await api.get(`/api/g/${id}/state`);
        if (state.gameId !== id) return null;
        out = v; set({ game: v, error: null });
      } while (refreshAgain);
    } catch (e) {
      if (state.gameId === id) {
        set({ error: e.message });
        if (e.status === 404 || e.status === 403) { toast(e.message, 'err'); leaveGame(); }
      }
    } finally { refreshP = null; set({ loading: false }); }
    return out;
  })();
  return refreshP;
}
/** Open a game (sets the URL; the state loads and the websocket connects). */
export function openGame(id, screen = 'home') { location.hash = `#/${id}/${screen}`; }
export function leaveGame() { location.hash = '#/'; }
function enterGame(id) {
  closeWs();
  set({ gameId: id, game: null, error: null });
  if (!id) { loadGames(); return; }
  refresh(); openWs(id);
}

/**
 * Send a player action. Shows the server's message as a toast and its warnings as a sticky-ish warning toast,
 * then refreshes the state. Never throws: resolves to { ok, message, warnings, ... } or { ok:false, error }.
 * opts: { quiet: true } no success toast · { refresh: false } skip the refetch (call store.refresh() yourself after a batch).
 */
export async function act(action, opts = {}) {
  let a = action;
  // the advisor suggests { type:'routeFreq', routeId, delta } (weekly); the server speaks rtAdd / rtRemove (daily round trips)
  if (a?.type === 'routeFreq') {
    const r = state.game?.me?.routes?.find((x) => x.id === a.routeId);
    if (!r) { toast('That route no longer exists.', 'err'); return { ok: false, error: 'That route no longer exists.' }; }
    a = { type: a.delta >= 0 ? 'rtAdd' : 'rtRemove', a: r.a, b: r.b, n: Math.max(1, Math.round(Math.abs(a.delta) / 7)) };
  }
  set({ pending: state.pending + 1 });
  let res;
  try {
    res = await api.gpost('action', a);
    if (!opts.quiet && res?.message) toast(res.message, 'ok');
    if (res?.warnings?.length) showWarnings(res.warnings);
  } catch (e) {
    res = { ok: false, error: e.message };
    toast(e.message, 'err');
  } finally { set({ pending: Math.max(0, state.pending - 1) }); }
  if (opts.refresh !== false) await refresh();
  return res;
}
/** Show a list of server warnings prominently (one warning toast with every line). */
export function showWarnings(warnings, title = 'Heads up') {
  if (!warnings?.length) return;
  toast({ title: warnings.length === 1 ? title : `${title} (${warnings.length})`, items: warnings.slice(0, 12).concat(warnings.length > 12 ? [`…and ${warnings.length - 12} more`] : []) }, 'warn');
}
/**
 * Host operation: hostOp('endTurn', { n: 3 }), hostOp('pause'), hostOp('settings', { settings }). Resolves like act().
 * Only one endTurn runs at a time: a second one while `store.ending` is set (a double click) resolves to { ok:false, busy:true } and sends nothing.
 */
export async function hostOp(op, extra = {}) {
  const turn = op === 'endTurn';
  if (turn && state.ending) return { ok: false, busy: true };
  set(turn ? { pending: state.pending + 1, ending: true } : { pending: state.pending + 1 });
  let res;
  try { res = await api.gpost('host', { op, ...extra }); }
  catch (e) { res = { ok: false, error: e.message }; toast(e.message, 'err'); }
  finally { set({ pending: Math.max(0, state.pending - 1) }); }
  if (op === 'delete' && res.ok) { leaveGame(); return res; }
  try { await refresh(); } finally { if (turn) set({ ending: false }); } // stay busy until the new month is on screen
  return res;
}
/** POST found (new airline, or { invite } to co-manage one). Throws on error so the wizard can show it inline. */
export async function found(body) { const r = await api.gpost('found', body); await refresh(); loadGames(); return r; }
export async function sendChat(text) { try { await api.gpost('chat', { text }); return true; } catch (e) { toast(e.message, 'err'); return false; } }

// ----- websocket -----
let ws = null, wsRetry = 0, wsTimer = null, refreshTimer = null;
function closeWs() { clearTimeout(wsTimer); if (ws) { const w = ws; ws = null; try { w.onclose = null; w.close(); } catch { /* ignore */ } } if (state.live) set({ live: false }); }
function openWs(id) {
  if (!token || typeof WebSocket === 'undefined') return;
  let sock;
  try { sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?token=${encodeURIComponent(token)}&game=${encodeURIComponent(id)}`); } catch { return; }
  ws = sock;
  sock.onopen = () => { if (ws !== sock) return; if (wsRetry > 0) refresh(); wsRetry = 0; set({ live: true }); };
  sock.onmessage = (ev) => {
    if (ws !== sock) return;
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.type === 'chat' && m.m && state.game) {
      const chat = state.game.chat || [];
      if (!chat.some((c) => c.at === m.m.at && c.who === m.m.who && c.text === m.m.text)) set({ game: { ...state.game, chat: [...chat, m.m].slice(-200) } });
    } else if (m.type === 'tick' || m.type === 'update') {
      if (m.type === 'tick' && state.game?.game && m.t !== state.game.game.t) toast(`The calendar moved on: ${m.date}.`, 'info', { ms: 3000 });
      clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 120); // coalesce bursts
    }
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null; set({ live: false });
    if (state.gameId === id && token) { wsRetry++; wsTimer = setTimeout(() => { if (state.gameId === id && !ws) openWs(id); }, Math.min(30000, 1000 * 2 ** Math.min(wsRetry, 5))); }
  };
  sock.onerror = () => { /* onclose follows */ };
}

// =====================================================================================================
// router: #/<gameId>/<screen>/<arg>/<arg>…   (no game: #/ = lobby)
// =====================================================================================================
const GAME_ID = /^g[0-9a-f]{6,}$/;
function parseHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  const gameId = parts[0] && GAME_ID.test(parts[0]) ? parts.shift() : null;
  return { gameId, screen: parts[0] || (gameId ? 'home' : 'lobby'), args: parts.slice(1) };
}
function syncRoute() {
  const r = parseHash();
  if (!state.user) { if (state.gameId) enterGame(null); return; }
  if (r.gameId !== state.gameId) enterGame(r.gameId);
  else if (!r.gameId && !state.games.length) loadGames();
}
/** Hook: { screen, args, gameId } from the URL hash. Screens read deep links from `args`. */
export function useRoute() {
  const [r, setR] = useState(parseHash);
  useEffect(() => { const f = () => setR(parseHash()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  return r;
}
/** Navigate inside the open game: go('routes', routeId) · go('routes', 'plan', 'STL', 'SEA', 'B722') · go('schedule', 'STL'). */
export function go(screen, ...args) {
  const id = state.gameId || parseHash().gameId;
  const tail = [screen, ...args].filter((x) => x != null && x !== '').map((x) => encodeURIComponent(String(x))).join('/');
  location.hash = id ? `#/${id}/${tail}` : `#/${tail}`;
}
/** href for an <a> that does what go() does. */
export function href(screen, ...args) {
  const id = state.gameId || parseHash().gameId;
  const tail = [screen, ...args].filter((x) => x != null && x !== '').map((x) => encodeURIComponent(String(x))).join('/');
  return id ? `#/${id}/${tail}` : `#/${tail}`;
}
/** Open the route planner (routes screen) for an airport pair, optionally with a type preselected. */
export const planRoute = (a, b, model) => go('routes', 'plan', a, b, model);

// =====================================================================================================
// lookups (built once from static data)
// =====================================================================================================
const AP = new Map(), AC = new Map(), ICAO = new Map();
let REG = [];
function indexStatic(st) {
  AP.clear(); AC.clear(); ICAO.clear(); ERA_BASE.clear(); eraSig = '';
  for (const a of st.airports || []) { AP.set(a.id, a); if (a.icao) ICAO.set(String(a.icao).toUpperCase(), a.id); }
  for (const m of st.aircraft || []) AC.set(m.id, m);
  REG = st.regional || [];
  for (const r of REG) if (!AC.has(r.id)) AC.set(r.id, { ...r, regional: true });
}
/** airport record by id: { id, icao, name, city, sub, ctry, region, lat, lon, metro, od, cost, rwy, gates, eas, slot, hub, tz, con } */
export const airport = (id) => AP.get(id);
/** aircraft type by id (mainline or regional): { id, name, maker, family, cat:'NB'|'WB', seats, range, speed, from, to, ... } */
export const aircraft = (id) => AC.get(id);
/** all airports / all mainline aircraft types (arrays from static data) */
export const airports = () => state.staticData?.airports || [];
export const aircraftTypes = () => state.staticData?.aircraft || [];
/** public airline record of the open game by id */
export const airlineById = (id) => state.game?.airlines?.find((a) => a.id === id);

// ----- display codes: IATA (default) or ICAO -----
// A per-browser preference (localStorage). It only changes what is DISPLAYED: ids used as keys, in go(...) links, in API
// payloads and in comparisons are always the IATA ids. Display with apCode / airlineCode, key by id.
let codeMode = local.get('codes') === 'icao' ? 'icao' : 'iata';
const codeSubs = new Set();
/** the display-code preference: 'iata' | 'icao' */
export const getCodeMode = () => codeMode;
/** set the display-code preference; every mounted component re-renders at once (no reload) */
export function setCodeMode(mode) {
  const m = mode === 'icao' ? 'icao' : 'iata';
  if (m === codeMode) return;
  codeMode = m; local.set('codes', m);
  codeSubs.forEach((f) => f(m));
  subs.forEach((f) => f()); // the shell re-renders from the root, like a theme change
}
/** Hook: the display-code preference; the component re-renders when it changes. Put the value in useMemo / useCallback deps that build code text. */
export function useCodeMode() {
  const [, setM] = useState(codeMode);
  useEffect(() => { const f = (m) => setM(m); codeSubs.add(f); setM(codeMode); return () => codeSubs.delete(f); }, []);
  return codeMode;
}
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === LS + 'codes') { let v = null; try { v = JSON.parse(e.newValue); } catch { /* ignore */ } const m = v === 'icao' ? 'icao' : 'iata'; if (m !== codeMode) { codeMode = m; codeSubs.forEach((f) => f(m)); subs.forEach((f) => f()); } } });
/** the code to SHOW for an airport id: its ICAO code in icao mode when it has one, else the IATA id ('' for no id) */
export const apCode = (id) => (codeMode === 'icao' && AP.get(id)?.icao) || AP.get(id)?.code || id || '';
/** the other code of an airport (ICAO in iata mode, IATA in icao mode), or '' when it has none: the dimmed secondary code in pickers and tooltips */
export const apCodeAlt = (id) => { const a = AP.get(id), iata = a?.code || id; return !a?.icao || a.icao === iata ? '' : codeMode === 'icao' ? iata : a.icao; };

// ----- airports as they were in the open game's month (server/sim/eras.js): Stapleton before Denver International, Seoul Gimpo
// (GMP) before Incheon. Laid over the static records in place, so every lookup, list and map sees them; ids never change. -----
const ERA_BASE = new Map(); let eraSig = '';
/** apply the open game's airport changes ({ id: { name, code, icao, lat, lon, gates, cost, cap, closed } }), undoing the previous ones; safe on every render */
export function setEras(over) {
  const sig = over ? JSON.stringify(over) : '';
  if (sig === eraSig) return;
  eraSig = sig;
  for (const [id, base] of ERA_BASE) { const a = AP.get(id); if (!a) continue; for (const k of Object.keys(a)) if (!(k in base)) delete a[k]; Object.assign(a, base); }
  ERA_BASE.clear();
  for (const [id, d] of Object.entries(over || {})) { const a = AP.get(id); if (!a) continue; ERA_BASE.set(id, { ...a }); Object.assign(a, d); }
}
/** the codes airports show under this month instead of their ids ({ ICN: 'GMP' }) */
export const eraCodes = () => { const out = {}; for (const id of ERA_BASE.keys()) { const c = AP.get(id)?.code; if (c && c !== id) out[id] = c; } return out; };
/** a route pair in the chosen codes: pairCode('STL', 'DCA') → "STL–DCA" / "KSTL–KDCA" */
export const pairCode = (a, b, sep = '–') => `${apCode(a)}${sep}${apCode(b)}`;
/** a chain of airports in the chosen codes: chainCode(['STL', 'DCA', 'STL']) → "STL→DCA→STL" */
export const chainCode = (ids, sep = '→') => (ids || []).map(apCode).join(sep);
/** airport id for a typed code of either kind (case-insensitive), or null: findAirport('kstl') → 'STL' */
export const findAirport = (text) => { const s = String(text || '').trim().toUpperCase(); return !s ? null : AP.has(s) ? s : ICAO.get(s) || null; };
/** lower-case "stl kstl" for an airport id: match free-text searches against both codes */
export const apSearch = (id) => { const a = AP.get(id); return `${id || ''} ${a?.icao || ''}`.toLowerCase(); };
/** the code to SHOW for an airline record (public or own): its ICAO designator in icao mode when it has one, else the 2-character IATA code */
export const airlineCode = (al) => (codeMode === 'icao' && al?.icao) || al?.code || '';
/** an airline's identity on one line: 'GW · GWA · "GATEWAY"' (older saves without icao / callsign fall back to what there is) */
export const airlineIdent = (al) => (!al ? '' : [al.code, al.icao, al.callsign && `“${al.callsign}”`].filter(Boolean).join(' · '));
/** short label for an airport in the chosen codes: "STL · St. Louis" / "KSTL · St. Louis" */
export const airportLabel = (id) => { const a = AP.get(id); return a ? `${apCode(id)} · ${a.city}` : id || ''; };
/** short name of an aircraft type id */
export const aircraftName = (id) => AC.get(id)?.name || id || '';

const R_MI = 3958.8, rad = (d) => (d * Math.PI) / 180;
const distCache = new Map();
/** great-circle distance in statute miles between two airports (ids or airport records) */
export function distanceMi(a, b) {
  const A = typeof a === 'string' ? AP.get(a) : a, B = typeof b === 'string' ? AP.get(b) : b;
  if (!A || !B) return 0;
  const k = A.id < B.id ? A.id + B.id : B.id + A.id;
  let d = distCache.get(k);
  if (d == null) {
    const dLat = rad(B.lat - A.lat), dLon = rad(B.lon - A.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(A.lat)) * Math.cos(rad(B.lat)) * Math.sin(dLon / 2) ** 2;
    d = 2 * R_MI * Math.asin(Math.min(1, Math.sqrt(h)));
    distCache.set(k, d);
  }
  return d;
}
/** the regional aircraft partners fly for a seat class (19|34|50|76) in a year; rwy = shortest runway class on the route */
export function regionalFor(cls, year, rwy = 2) {
  let best = null;
  for (const r of REG) {
    if (r.cls !== Number(cls) || year < r.from || year > r.to || r.rwy > rwy) continue;
    if (!best || r.from > best.from || (r.from === best.from && r.jet && !best.jet)) best = r;
  }
  return best;
}

// =====================================================================================================
// time and formatters
// =====================================================================================================
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MINUS = '−';
export const yearOf = (t) => 1981 + Math.floor(t / 12);
export const monthOf = (t) => ((t % 12) + 12) % 12;
export const tOf = (year, month0 = 0) => (year - 1981) * 12 + month0;
/** "Mar 1984" for a month index t (months since Jan 1981) */
export const dateOf = (t) => (t == null || !Number.isFinite(t) ? '—' : `${MONTHS[monthOf(t)]} ${yearOf(t)}`);
/** "Mar ’84" — for dense tables and axis ticks */
export const dateShort = (t) => (t == null || !Number.isFinite(t) ? '—' : `${MONTHS[monthOf(t)]} ’${String(yearOf(t)).slice(2)}`);

const ok = (x) => x != null && Number.isFinite(Number(x));
/** money(1234567) → "$1.2M"; 340000 → "$340K"; 1.25e9 → "$1.25B"; negatives with a minus. opts.sign forces "+". */
// ---- the player's country: currency and date order (set once per render by the shell; see spell.js for the rate table) ----
const LOCALE = { ctry: null, fx: 1, sym: '$', mdy: true };
/** ctry: the player's airline flag ('US' | 'CA' | null = none yet); t: the game month (for the exchange rate) */
export function setLocale(ctry, t) {
  LOCALE.ctry = ctry || null;
  LOCALE.fx = fxFor(ctry, t == null ? 1981 : yearOf(t));
  LOCALE.sym = ctry === 'CA' ? 'C$' : '$';
  LOCALE.mdy = spellingFor(ctry) === 'us';
}
/** what one US dollar is shown as (1 for US airlines; Canadian dollars per US dollar for Canadian ones) and its sign */
export const moneyFx = () => LOCALE.fx;
export const moneySym = () => LOCALE.sym;
/** day and month in the country's order: "Apr 20" (US) or "20 Apr" (Canada); with a year, "Apr 20, 1985" or "20 Apr 1985" */
export const usDates = () => LOCALE.mdy;
export const dayMonth = (d, mon, year) => (LOCALE.mdy ? `${mon} ${d}${year != null ? `, ${year}` : ''}` : `${d} ${mon}${year != null ? ` ${year}` : ''}`);

/** money in the player's currency (amounts are US dollars inside the game): money(19.6e6) → "$19.6M" or "C$26.9M" */
export function money(x, opts = {}) {
  if (!ok(x)) return '—';
  const a = Math.abs(x * LOCALE.fx), s = x < 0 ? MINUS : opts.sign && x > 0 ? '+' : '', c = LOCALE.sym;
  if (a >= 999.5e6) return `${s}${c}${(a / 1e9).toFixed(2)}B`;
  if (a >= 999.5e3) return `${s}${c}${(a / 1e6).toFixed(a >= 99.95e6 ? 0 : 1)}M`;
  if (a >= 999.5) return `${s}${c}${(a / 1e3).toFixed(0)}K`;
  return `${s}${c}${a.toFixed(0)}`;
}
/** exact dollars for small amounts: usd(140.7) → "$141", usd(140.7, 2) → "$140.70" (fares, fees) */
export function usd(x, digits = 0) {
  if (!ok(x)) return '—';
  return `${x < 0 ? MINUS : ''}${LOCALE.sym}${Math.abs(x * LOCALE.fx).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}
/** unit revenue / cost per seat-mile in cents: cents(0.0772) → "7.72¢" */
export const cents = (x, digits = 2) => (ok(x) ? `${(x * 100 * LOCALE.fx).toFixed(digits)}¢` : '—');
/** pct(0.684) → "68%"; pct(0.684, 1) → "68.4%"; opts.sign forces "+" */
export function pct(x, digits = 0, opts = {}) {
  if (!ok(x)) return '—';
  const v = x * 100, s = v < 0 ? MINUS : opts.sign && v > 0 ? '+' : '';
  return `${s}${Math.abs(v).toFixed(digits)}%`;
}
/** num(12345.6) → "12,346"; num(1.234, 1) → "1.2" */
export function num(x, digits = 0) {
  if (!ok(x)) return '—';
  const s = Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (x < 0 && Number(Math.abs(x).toFixed(digits)) !== 0 ? MINUS : '') + s;
}
/** compact count: 1284 → "1,284", 12900 → "12.9K", 4.2e6 → "4.2M" */
export function compact(x) {
  if (!ok(x)) return '—';
  const a = Math.abs(x), s = x < 0 ? MINUS : '';
  if (a >= 1e9) return `${s}${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e4) return `${s}${(a / 1e3).toFixed(a >= 1e5 ? 0 : 1)}K`;
  return `${s}${Math.round(a).toLocaleString('en-US')}`;
}
/** minutes of day → "06:15" (wraps around midnight) */
export function hhmm(minutes) {
  if (!ok(minutes)) return '—';
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
/** a duration in minutes → "2h 05m" (block times, holds) */
export function durMin(minutes) {
  if (!ok(minutes)) return '—';
  const m = Math.max(0, Math.round(minutes));
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}
/** UTC minutes of day → local "HH:MM" at an airport (static tz is minutes from UTC) */
export const localTime = (utcMin, airportId) => (ok(utcMin) ? hhmm(utcMin + (AP.get(airportId)?.tz || 0)) : '—');
/** local minutes of day at an airport → UTC minutes of day */
export const toUtcMin = (localMin, airportId) => (((localMin - (AP.get(airportId)?.tz || 0)) % 1440) + 1440) % 1440;
const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
/** operating-days bitmask (Mon=1 … Sun=64) → "Daily" | "Weekdays" | "Weekends" | "M·W·F··" */
export function daysMaskLabel(mask) {
  const m = (mask ?? 127) & 127;
  if (m === 127) return 'Daily';
  if (m === 31) return 'Weekdays';
  if (m === 96) return 'Weekends';
  if (m === 0) return 'Never';
  return DAY_LETTERS.map((l, i) => (m & (1 << i) ? l : '·')).join('');
}
/** how many days a week a mask operates */
export const daysCount = (mask) => { let n = 0; for (let i = 0, m = (mask ?? 127) & 127; i < 7; i++) if (m & (1 << i)) n++; return n; };

const metaOf = (game) => (game?.settings ? game : game?.game?.settings ? game.game : null);
function spanLabel(ms) {
  const min = ms / 60e3;
  if (min < 1) return 'under a minute';
  if (min < 90) return `${Math.round(min)} min`;
  const h = min / 60;
  if (h < 48) return `${h < 10 ? Math.round(h * 2) / 2 : Math.round(h)} h`;
  const d = h / 24;
  return `${d < 10 ? Math.round(d * 2) / 2 : Math.round(d)} days`;
}
/**
 * Game months → real time, for deadlines. `game` is the state payload or its `.game`.
 * Clock mode: "≈ 14 h" (the month in progress counts as what is left of it). End-turn mode: "3 turns".
 */
export function realTimeFor(months, game) {
  const g = metaOf(game);
  if (!g || !ok(months)) return '';
  const n = Math.max(0, Math.round(months));
  if (g.settings.turnMode !== 'clock') return n === 0 ? 'this turn' : n === 1 ? '1 turn' : `${n} turns`;
  const tick = (g.settings.tickMinutes || 120) * 60e3;
  if (n === 0) return 'this month';
  const first = g.nextTickAt ? Math.min(tick, Math.max(0, g.nextTickAt - Date.now())) : tick;
  return `≈ ${spanLabel(first + (n - 1) * tick)}${g.paused ? ' (clock paused)' : ''}`;
}
/** A deadline at game month T as "Jun 1982 · ≈ 14 h". Pass { inclusive:true } when it resolves at the end of month T (docket lots). */
export function deadlineLabel(T, game, opts = {}) {
  const g = metaOf(game);
  if (!g || !ok(T)) return dateOf(T);
  const rt = realTimeFor(T - g.t + (opts.inclusive ? 1 : 0), g);
  return rt ? `${dateOf(T)} · ${rt}` : dateOf(T);
}
/** time left until a wall-clock timestamp: "1:05:09" / "4:09"; "—" when there is no clock running */
export function countdown(nextTickAt, now = Date.now()) {
  if (!nextTickAt) return '—';
  const s = Math.max(0, Math.round((nextTickAt - now) / 1000));
  if (s <= 0) return 'any moment';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}
/** Hook: re-render every `ms` (for countdowns); returns Date.now(). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}
/** "3 min ago" for wall-clock timestamps (chat) */
export function ago(ts, now = Date.now()) {
  if (!ts) return '';
  const s = Math.max(0, (now - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

// =====================================================================================================
// small shared helpers
// =====================================================================================================
export const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
export const sum = (arr, f = (x) => x) => { let s = 0; for (const x of arr || []) s += Number(f(x)) || 0; return s; };
/** group an array into a Map by key function */
export function groupBy(arr, f) { const m = new Map(); for (const x of arr || []) { const k = f(x); (m.get(k) || m.set(k, []).get(k)).push(x); } return m; }
/** plural('route', 2) → "2 routes" */
export const plural = (word, n, many) => `${num(n)} ${n === 1 ? word : many || word + 's'}`;

/** Theme: 'dark' (default) | 'light'. */
export const getTheme = () => document.documentElement.dataset.theme || 'dark';
export function setTheme(t) { document.documentElement.dataset.theme = t; try { localStorage.setItem('ba2.theme', t); } catch { /* ignore */ } subs.forEach((f) => f()); }

/**
 * Figures derived from the own airline that several screens need. Null-safe: pass state.me (may be null).
 * → { scheduled, idle, down, aircraft, destinations, depsWeek, connWeek, util, last (latest month of me.fin or null), noSpare:[model ids flying with no idle spare] }
 */
export function airlineSummary(me) {
  if (!me) return null;
  const fleet = me.fleet || [];
  const flying = fleet.filter((p) => p.chain?.length && !p.problem);
  const active = fleet.filter((p) => p.status === 'active');
  const idle = active.filter((p) => !(p.chain?.length)).length;
  const dests = new Set(); for (const r of me.routes || []) { dests.add(r.a); dests.add(r.b); }
  const flyingModels = new Set(flying.map((p) => p.model));
  const noSpare = [...flyingModels].filter((m) => !(me.spares?.[m] > 0));
  return {
    scheduled: flying.length, idle, down: fleet.length - active.length, aircraft: fleet.length,
    destinations: dests.size, depsWeek: me.depsWeek || 0, connWeek: me.connWeek || 0, util: me.util || 0,
    last: me.fin?.length ? me.fin[me.fin.length - 1] : null, noSpare,
  };
}

/** labels shared by the lobby and the host settings form */
export const MODE_LABEL = { manual: 'End-turn mode', clock: 'Clock mode' };
export const EVENT_MODES = [
  { value: 'echoes', label: 'Echoes — real shocks, shifted in time and size' },
  { value: 'historical', label: 'Historical — events as they happened' },
  { value: 'calm', label: 'Calm — no shocks' },
];
