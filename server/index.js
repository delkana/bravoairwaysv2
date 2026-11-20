// Bravo Airways v2 server: accounts, lobby, the clock, actions, persistence.
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import * as store from './store.js';
import { newGame, foundAirline, airlineOf, SCHEMA } from './sim/state.js';
import { runTurn } from './sim/turn.js';
import { applyAction, afterSchedule } from './sim/actions.js';
import { buildView, staticData, hubView, airportInfo, cabinInfo } from './sim/view.js';
import { planRoute, marketInfo, suggestions } from './sim/advisor.js';
import { fmtT, monthOf, money } from './sim/util.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const PORT = process.env.PORT || 3000;
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '300kb' }));

// ---------------- state ----------------
let users = {};            // id -> { id, name, lname, salt, hash, tokens: [] }
const games = new Map();   // id -> game
const dirty = new Set();
const sockets = new Map(); // gameId -> Set(ws)
const STATIC = staticData();

const scrypt = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const tokenUser = (tok) => (tok ? Object.values(users).find((u) => u.tokens.includes(tok)) : null);
const saveUsers = () => store.put('users', users).catch((e) => console.error('save users', e.message));
const stripGame = (g) => { const { _markets, _marketsT, _hubMetros, ...rest } = g; return rest; };
async function saveGame(g) { try { await store.put(`game-${g.id}`, stripGame(g)); } catch (e) { console.error('save game', g.id, e.message); } }
function touch(g) { dirty.add(g.id); }
setInterval(() => { for (const id of dirty) { const g = games.get(id); if (g) saveGame(g); } dirty.clear(); }, 4000).unref();

function broadcast(gameId, msg) {
  const set = sockets.get(gameId); if (!set) return;
  const s = JSON.stringify(msg);
  for (const ws of set) if (ws.readyState === 1) ws.send(s);
}

// ---------------- auth ----------------
const auth = (req, res, next) => {
  const u = tokenUser((req.headers.authorization || '').replace(/^Bearer /, ''));
  if (!u) return res.status(401).json({ error: 'Please sign in.' });
  req.user = u; next();
};
const rate = new Map();
const limit = (key, max, ms) => { const now = Date.now(); const a = (rate.get(key) || []).filter((x) => now - x < ms); a.push(now); rate.set(key, a); return a.length > max; };

app.post('/api/register', (req, res) => {
  if (limit('reg' + req.ip, 10, 3600e3)) return res.status(429).json({ error: 'Too many attempts. Try later.' });
  const name = String(req.body.name || '').trim(), pw = String(req.body.password || '');
  if (!/^[\w .-]{2,20}$/.test(name)) return res.status(400).json({ error: 'Name: 2–20 letters, digits, spaces, dots or dashes.' });
  if (pw.length < 6) return res.status(400).json({ error: 'Password: at least 6 characters.' });
  if (Object.values(users).some((u) => u.lname === name.toLowerCase())) return res.status(400).json({ error: 'That name is taken.' });
  const salt = crypto.randomBytes(12).toString('hex'), token = crypto.randomBytes(24).toString('hex');
  const u = { id: 'u' + crypto.randomBytes(6).toString('hex'), name, lname: name.toLowerCase(), salt, hash: scrypt(pw, salt), tokens: [token], created: Date.now() };
  users[u.id] = u; saveUsers();
  res.json({ token, user: { id: u.id, name: u.name } });
});
app.post('/api/login', (req, res) => {
  if (limit('login' + req.ip, 20, 600e3)) return res.status(429).json({ error: 'Too many attempts. Try later.' });
  const name = String(req.body.name || '').trim().toLowerCase(), pw = String(req.body.password || '');
  const u = Object.values(users).find((x) => x.lname === name);
  if (!u || !crypto.timingSafeEqual(Buffer.from(u.hash, 'hex'), Buffer.from(scrypt(pw, u.salt), 'hex'))) return res.status(400).json({ error: 'Wrong name or password.' });
  const token = crypto.randomBytes(24).toString('hex');
  u.tokens = [...u.tokens.slice(-4), token]; saveUsers();
  res.json({ token, user: { id: u.id, name: u.name } });
});
app.get('/api/me', auth, (req, res) => res.json({ user: { id: req.user.id, name: req.user.name } }));
app.get('/api/static', (req, res) => { res.set('Cache-Control', 'public, max-age=300'); res.json(STATIC); });

// ---------------- lobby ----------------
const gameSummary = (g, u) => ({ id: g.id, name: g.name, code: g.code, phase: g.phase, date: fmtT(g.t), over: g.over, turnMode: g.settings.turnMode, tickMinutes: g.settings.tickMinutes,
  airlines: g.airlines.filter((a) => !a.dead).map((a) => ({ name: a.name, code: a.code, color: a.color, members: a.members.map((m) => m.name) })), mine: !!airlineOf(g, u.id) || g.host === u.id, isHost: g.host === u.id });
app.get('/api/games', auth, (req, res) => res.json({ games: [...games.values()].filter((g) => g.host === req.user.id || airlineOf(g, req.user.id) || (g.members || []).includes(req.user.id)).map((g) => gameSummary(g, req.user)) }));
app.post('/api/games', auth, (req, res) => {
  if ([...games.values()].filter((g) => g.host === req.user.id && !g.over).length >= 6) return res.status(400).json({ error: 'You already host 6 games.' });
  const id = 'g' + crypto.randomBytes(5).toString('hex');
  let code; do code = crypto.randomBytes(3).toString('hex').toUpperCase(); while ([...games.values()].some((g) => g.code === code));
  const g = newGame({ ...req.body, id, code }, req.user);
  g.members = [req.user.id];
  games.set(id, g); touch(g);
  res.json({ game: gameSummary(g, req.user) });
});
app.post('/api/games/join', auth, (req, res) => {
  const code = String(req.body.code || '').trim().toUpperCase();
  const g = [...games.values()].find((x) => x.code === code);
  if (!g) return res.status(404).json({ error: 'No game with that code.' });
  g.members = g.members || []; if (!g.members.includes(req.user.id)) g.members.push(req.user.id); touch(g);
  res.json({ game: gameSummary(g, req.user) });
});

const withGame = (req, res, next) => {
  const g = games.get(req.params.id);
  if (!g) return res.status(404).json({ error: 'Game not found.' });
  if (!(g.members || []).includes(req.user.id) && g.host !== req.user.id && !airlineOf(g, req.user.id)) return res.status(403).json({ error: 'Join this game with its code first.' });
  req.game = g; req.air = airlineOf(g, req.user.id); next();
};
const G = '/api/g/:id';
app.get(`${G}/state`, auth, withGame, (req, res) => { try { res.json(buildView(req.game, req.user)); } catch (e) { console.error(e); res.status(500).json({ error: e.message }); } });

app.post(`${G}/found`, auth, withGame, (req, res) => {
  const g = req.game;
  if (req.air) return res.status(400).json({ error: 'You already run an airline in this game.' });
  if (g.over) return res.status(400).json({ error: 'This game is over.' });
  if (g.phase !== 'lobby' && !g.settings.lateJoin) return res.status(400).json({ error: 'This game is closed to new airlines.' });
  try {
    if (req.body.invite) {
      const a = g.airlines.find((x) => !x.dead && x.invite === String(req.body.invite).trim().toUpperCase());
      if (!a) return res.status(404).json({ error: 'No airline with that invite code.' });
      a.members.push({ user: req.user.id, name: req.user.name, role: 'manager' }); a.log.push({ t: g.t, who: req.user.name, text: 'joined as a manager.' });
    } else foundAirline(g, req.user, req.body);
    touch(g); broadcast(g.id, { type: 'update' });
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post(`${G}/action`, auth, withGame, (req, res) => {
  const g = req.game;
  if (!req.air) return res.status(400).json({ error: 'Found an airline first.' });
  if (g.over) return res.status(400).json({ error: 'This game is over.' });
  if (limit('act' + req.user.id, 240, 60e3)) return res.status(429).json({ error: 'Slow down a little.' });
  let r;
  try { r = applyAction(g, req.air, req.user, req.body || {}); } catch (e) { console.error('action', req.body?.type, e); return res.status(500).json({ error: `Something went wrong applying that order (${e.message}).` }); }
  if (!r.ok) return res.status(400).json(r);
  touch(g);
  if (['tradeOffer', 'tradeAccept', 'codeshare', 'ready', 'bid'].includes(req.body.type)) broadcast(g.id, { type: 'update' });
  if (req.body.type === 'ready' && g.settings.earlyAdvance && g.phase === 'running' && g.airlines.filter((a) => !a.dead && !a.away).every((a) => a.ready)) advance(g, 1);
  res.json(r);
});

// ---------------- queries ----------------
app.post(`${G}/plan`, auth, withGame, (req, res) => { if (!req.air) return res.status(400).json({ error: 'No airline.' }); if (limit('plan' + req.user.id, 60, 60e3)) return res.status(429).json({ error: 'Slow down a little.' }); try { res.json(planRoute(req.game, req.air, req.body)); } catch (e) { console.error(e); res.status(400).json({ ok: false, error: e.message }); } });
app.get(`${G}/market`, auth, withGame, (req, res) => res.json(marketInfo(req.game, String(req.query.a), String(req.query.b)) || { error: 'No such market.' }));
app.get(`${G}/airport/:ap`, auth, withGame, (req, res) => res.json(airportInfo(req.game, req.params.ap, req.air) || { error: 'Unknown airport.' }));
app.get(`${G}/hub/:ap`, auth, withGame, (req, res) => res.json((req.air && hubView(req.game, req.air, req.params.ap)) || { error: 'No station there.' }));
app.get(`${G}/suggest`, auth, withGame, (req, res) => res.json({ items: req.air ? suggestions(req.game, req.air) : [] }));
app.get(`${G}/cabins`, auth, withGame, (req, res) => res.json(cabinInfo(req.game, req.air, String(req.query.model)) || { error: 'Unknown type.' }));
app.post(`${G}/chat`, auth, withGame, (req, res) => {
  const text = String(req.body.text || '').trim().slice(0, 400); if (!text) return res.json({ ok: true });
  if (limit('chat' + req.user.id, 20, 60e3)) return res.status(429).json({ error: 'Slow down a little.' });
  const m = { at: Date.now(), t: req.game.t, who: req.user.name, air: req.air?.code || null, text };
  req.game.chat.push(m); if (req.game.chat.length > 300) req.game.chat.shift(); touch(req.game);
  broadcast(req.game.id, { type: 'chat', m }); res.json({ ok: true });
});

// ---------------- host tools and the clock ----------------
function scheduleNext(g) { g.nextTickAt = g.settings.turnMode === 'clock' && g.phase === 'running' && !g.paused && !g.over ? Date.now() + g.settings.tickMinutes * 60e3 : null; }
async function advance(g, n = 1) {
  let last = null;
  for (let i = 0; i < n && !g.over; i++) {
    if (monthOf(g.t) === 0) await store.put(`snap-${g.id}-${g.t}`, stripGame(g)).catch(() => {});
    try { last = runTurn(g); } catch (e) { console.error('turn failed', g.id, fmtT(g.t), e); g.paused = true; g.news.push({ t: g.t, kind: 'info', title: 'The clock was paused', text: `The month could not be processed (${e.message}). The host has been asked to look.` }); break; }
    if (g.settings.discord && (monthOf(g.t) === 0 || g.over)) discord(g);
  }
  scheduleNext(g); touch(g); await saveGame(g);
  broadcast(g.id, { type: 'tick', t: g.t, date: fmtT(g.t), nextTickAt: g.nextTickAt });
  return last;
}
function discord(g) {
  const rows = g.airlines.filter((a) => !a.dead).sort((x, y) => y.score.idx - x.score.idx).map((a, i) => `${i + 1}. **${a.name}** — index ${Math.round(a.score.idx)}, ${a.fleet.length} aircraft, cash ${money(a.cash)}`);
  fetch(g.settings.discord, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: `**${g.name}** — ${fmtT(g.t)}\n${rows.join('\n')}`.slice(0, 1900) }) }).catch(() => {});
}
app.post(`${G}/host`, auth, withGame, async (req, res) => {
  const g = req.game, op = req.body.op, isHost = g.host === req.user.id;
  const canEnd = isHost || (g.settings.anyoneEndsTurn && req.air);
  if (op === 'endTurn') {
    if (g.settings.turnMode !== 'manual' && !isHost) return res.status(403).json({ error: 'Only the host can force the clock.' });
    if (!canEnd) return res.status(403).json({ error: 'Only the host can end the turn in this game.' });
    if (g.busy) return res.status(409).json({ error: 'A turn is already being processed.' });
    g.busy = true;
    try { const r = await advance(g, Math.min(24, Math.max(1, Math.round(req.body.n || 1)))); return res.json({ ok: true, date: fmtT(g.t), ms: r?.ms }); } finally { g.busy = false; }
  }
  if (!isHost) return res.status(403).json({ error: 'Host only.' });
  if (op === 'start') { // leaves the founding phase: the clock starts counting down to the first month
    if (g.phase !== 'lobby' || g.started) return res.status(400).json({ error: 'Already started.' });
    for (const a of g.airlines) afterSchedule(g, a);
    g.started = true; g.paused = false;
    g.nextTickAt = g.settings.turnMode === 'clock' ? Date.now() + g.settings.tickMinutes * 60e3 : null;
  }
  else if (op === 'pause') { g.paused = true; g.nextTickAt = null; }
  else if (op === 'resume') { g.paused = false; scheduleNext(g); if (g.settings.turnMode === 'clock' && !g.nextTickAt) g.nextTickAt = Date.now() + g.settings.tickMinutes * 60e3; }
  else if (op === 'settings') {
    const s = req.body.settings || {}, cur = g.settings;
    if (s.turnMode) cur.turnMode = s.turnMode === 'clock' ? 'clock' : 'manual';
    if (s.tickMinutes) cur.tickMinutes = Math.min(1440, Math.max(1, Number(s.tickMinutes) || 120));
    if ('window' in s) cur.window = s.window ? Math.min(24, Math.max(1, Math.round(Number(s.window)))) : null;
    for (const k of ['earlyAdvance', 'anyoneEndsTurn', 'lateJoin', 'tradeGuard']) if (k in s) cur[k] = !!s[k];
    if ('discord' in s) cur.discord = typeof s.discord === 'string' && /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(s.discord) ? s.discord : null;
    if (g.started || g.phase === 'running') { g.nextTickAt = cur.turnMode === 'clock' && !g.paused ? Date.now() + cur.tickMinutes * 60e3 : null; }
  } else if (op === 'kick') { const a = g.airlines.find((x) => x.id === req.body.airline); if (a) { a.members = a.members.filter((m) => m.user !== req.body.user); if (!a.members.length) a.holiday = true; } }
  else if (op === 'approveTrade') { const tr = g.trades.find((x) => x.id === req.body.trade && x.status === 'review'); if (tr) { tr.approved = true; tr.status = 'open'; } }
  else if (op === 'rewind') {
    const snap = await store.get(`snap-${g.id}-${Number(req.body.t)}`); if (!snap) return res.status(404).json({ error: 'No snapshot for that January.' });
    snap.members = g.members; snap.paused = true; snap.nextTickAt = null; games.set(g.id, snap); touch(snap); broadcast(g.id, { type: 'update' }); return res.json({ ok: true });
  } else if (op === 'delete') { games.delete(g.id); await store.del(`game-${g.id}`); return res.json({ ok: true }); }
  else return res.status(400).json({ error: 'Unknown host operation.' });
  touch(g); broadcast(g.id, { type: 'update' }); res.json({ ok: true });
});
setInterval(() => {
  for (const g of games.values()) {
    if (g.settings.turnMode !== 'clock' || g.paused || g.over || g.busy || !g.nextTickAt) continue;
    if (Date.now() >= g.nextTickAt) { g.busy = true; advance(g, 1).finally(() => { g.busy = false; }); } // after downtime: one overdue month, then the countdown restarts
  }
}, 5000).unref();

// ---------------- static client ----------------
const vendor = { 'preact.mjs': 'node_modules/htm/preact/standalone.module.js', 'd3-array.js': 'node_modules/d3-array/dist/d3-array.min.js', 'd3-geo.js': 'node_modules/d3-geo/dist/d3-geo.min.js', 'topojson.js': 'node_modules/topojson-client/dist/topojson-client.min.js',
  'world-110m.json': 'node_modules/world-atlas/countries-110m.json', 'world-50m.json': 'node_modules/world-atlas/countries-50m.json', 'us-states.json': 'node_modules/us-atlas/states-10m.json' };
app.get('/vendor/:f', (req, res) => { const f = vendor[req.params.f]; if (!f) return res.status(404).end(); res.set('Cache-Control', 'public, max-age=86400'); res.sendFile(path.join(root, f)); });
app.use(express.static(path.join(root, 'client'), { maxAge: 0, etag: true }));
app.get('/healthz', (req, res) => res.json({ ok: true, games: games.size }));
app.use((req, res) => (req.path.startsWith('/api/') ? res.status(404).json({ error: 'Not found.' }) : res.sendFile(path.join(root, 'client', 'index.html'))));

// ---------------- boot ----------------
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws, req) => {
  const q = new URL(req.url, 'http://x').searchParams;
  const u = tokenUser(q.get('token')), g = games.get(q.get('game'));
  if (!u || !g) return ws.close();
  const set = sockets.get(g.id) || sockets.set(g.id, new Set()).get(g.id);
  set.add(ws); ws.on('close', () => set.delete(ws)); ws.on('error', () => {});
});
async function boot() {
  await store.initStore();
  users = (await store.get('users')) || {};
  for (const k of await store.keys('game-')) {
    const g = await store.get(k); if (!g) continue;
    if (g.v !== SCHEMA) { console.warn(`game ${g.id} was saved by schema ${g.v} (now ${SCHEMA}); skipping`); continue; }
    g.busy = false; games.set(g.id, g);
  }
  server.listen(PORT, () => console.log(`Bravo Airways v2 on :${PORT} — ${games.size} game(s), ${Object.keys(users).length} account(s)`));
}
const shutdown = async () => { for (const g of games.values()) await saveGame(g); await store.put('users', users).catch(() => {}); process.exit(0); };
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
boot().catch((e) => { console.error(e); process.exit(1); });
