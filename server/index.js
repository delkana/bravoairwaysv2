// Bravo Airways v2 server: accounts, lobby, the clock, actions, persistence.
import zlibV from 'node:zlib';
import fsV from 'node:fs';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import * as store from './store.js';
import { newGame, foundAirline, airlineOf, reconcileWorld, upgradeGame, SCHEMA } from './sim/state.js';
import { runTurn } from './sim/turn.js';
import { applyAction, afterSchedule, leaseGatesNow } from './sim/actions.js';
import { computeOps } from './sim/ops.js';
import { eventsAt } from './sim/events.js';
import { buildView, staticData, hubView, airportInfo, cabinInfo } from './sim/view.js';
import { planRoute, marketInfo, suggestions } from './sim/advisor.js';
import { searchFlights, fareCalendar, exploreFares, trackerFeed } from './sim/booking.js';
// one spelling and currency table for the page and for the notifications sent from here; without it notifications go out as written
let respell = (x) => x, recurrency = (x) => x, fxFor = () => 1;
try { ({ respell, recurrency, fxFor } = await import('../client/js/spell.js')); } catch (e) { console.error('spelling table not loaded:', e.message); }
import { fmtT, monthOf, money } from './sim/util.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const PORT = process.env.PORT || 3000;
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Railway terminates TLS in front of the app; rate limits need the real client address
app.use(express.json({ limit: '300kb' }));
// gzip JSON responses (the state payload is a few hundred KB for big airlines)
app.use((req, res, next) => {
  const json = res.json.bind(res);
  res.json = (obj) => {
    const body = JSON.stringify(obj);
    if (body.length < 2048 || !/\bgzip\b/.test(req.headers['accept-encoding'] || '')) { res.set('Content-Type', 'application/json; charset=utf-8'); return res.send(body); }
    zlib.gzip(body, { level: 5 }, (err, buf) => { if (err) return json(obj); res.set({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }); res.send(buf); });
    return res;
  };
  next();
});

// ---------------- state ----------------
let users = {};            // id -> { id, name, lname, salt, hash, tokens: [] }
const games = new Map();   // id -> game
const dirty = new Set();
const sockets = new Map(); // gameId -> Set(ws)
const STATIC = staticData();

const scrypt = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const tokenUser = (tok) => (tok ? Object.values(users).find((u) => !u.disabled && u.tokens.includes(tok)) : null);
const saveUsers = () => store.put('users', users).catch((e) => console.error('save users', e.message));
const stripGame = (g) => { const { _markets, _marketsT, _hubMetros, _viewHost, busy, ...rest } = g; return rest; };
async function saveGame(g) { try { await store.put(`game-${g.id}`, stripGame(g)); } catch (e) { console.error('save game', g.id, e.message); } }
function touch(g) { dirty.add(g.id); g.rev = Math.max((g.rev || 0) + 1, Date.now()); } // rev: changes whenever the game does (clients and caches key on it)
let usersDirty = false; // last-seen times are saved in batches, not on every request
setInterval(() => { for (const id of dirty) { const g = games.get(id); if (g) saveGame(g); } dirty.clear(); if (usersDirty) { usersDirty = false; saveUsers(); } }, 4000).unref();

/** a quiet "something changed" to everyone in the game, at most once every few seconds (fares, timetables and fleets are public) */
const pulses = new Map();
function pulse(g) { if (pulses.has(g.id)) return; const tm = setTimeout(() => { pulses.delete(g.id); broadcast(g.id, { type: 'update' }); }, 5000); tm.unref?.(); pulses.set(g.id, tm); }
function broadcast(gameId, msg) {
  const set = sockets.get(gameId); if (!set) return;
  const s = JSON.stringify(msg);
  for (const ws of set) if (ws.readyState === 1) ws.send(s);
}

// ---------------- auth ----------------
const auth = (req, res, next) => {
  const u = tokenUser((req.headers.authorization || '').replace(/^Bearer /, ''));
  if (!u) return res.status(401).json({ error: 'Please sign in.' });
  const now = Date.now(); if (!u.seen || now - u.seen > 60e3) { u.seen = now; usersDirty = true; }
  req.user = u; next();
};
const rate = new Map();
const limit = (key, max, ms) => { const now = Date.now(); const a = (rate.get(key) || []).filter((x) => now - x < ms); const over = a.length >= max; if (!over) a.push(now); rate.set(key, a); return over; }; // only accepted requests count

app.post('/api/register', (req, res) => {
  if (limit('reg' + req.ip, 10, 3600e3)) return res.status(429).json({ error: 'Too many attempts. Try later.' });
  const name = String(req.body.name || '').trim(), pw = String(req.body.password || '');
  if (!/^[\w .-]{2,20}$/.test(name)) return res.status(400).json({ error: 'Name: 2–20 letters, digits, spaces, dots or dashes.' });
  if (pw.length < 6) return res.status(400).json({ error: 'Password: at least 6 characters.' });
  if (Object.values(users).some((u) => u.lname === name.toLowerCase())) return res.status(400).json({ error: 'That name is taken.' });
  const salt = crypto.randomBytes(12).toString('hex'), token = crypto.randomBytes(24).toString('hex');
  const u = { id: 'u' + crypto.randomBytes(6).toString('hex'), name, lname: name.toLowerCase(), salt, hash: scrypt(pw, salt), tokens: [token], created: Date.now() };
  users[u.id] = u; saveUsers();
  res.json({ token, user: { id: u.id, name: u.name, admin: isAdmin(u) } });
});
app.post('/api/login', (req, res) => {
  if (limit('login' + req.ip, 20, 600e3)) return res.status(429).json({ error: 'Too many attempts. Try later.' });
  const name = String(req.body.name || '').trim().toLowerCase(), pw = String(req.body.password || '');
  const u = Object.values(users).find((x) => x.lname === name);
  if (!u || !crypto.timingSafeEqual(Buffer.from(u.hash, 'hex'), Buffer.from(scrypt(pw, u.salt), 'hex'))) return res.status(400).json({ error: 'Wrong name or password.' });
  if (u.disabled) return res.status(403).json({ error: 'This account has been disabled. Ask the site administrator.' });
  const token = crypto.randomBytes(24).toString('hex');
  u.tokens = [...u.tokens.slice(-4), token]; u.seen = Date.now(); saveUsers();
  res.json({ token, user: { id: u.id, name: u.name, admin: isAdmin(u) } });
});
app.get('/api/me', auth, (req, res) => res.json({ user: { id: req.user.id, name: req.user.name, admin: isAdmin(req.user) } }));
app.get('/api/static', (req, res) => { res.set('Cache-Control', 'public, max-age=300'); res.json(STATIC); });

// ---------------- site administration ----------------
// Who is an administrator: the account names in ADMIN_USERS (comma-separated, set on the host), plus any account an administrator
// has promoted. With ADMIN_USERS unset and nobody promoted, the oldest account is the administrator (fine locally; set ADMIN_USERS
// on a public server so a stranger who registers first cannot become one).
const ADMIN_NAMES = new Set(String(process.env.ADMIN_USERS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
const oldestUser = () => Object.values(users).filter((u) => !u.disabled).sort((a, b) => (a.created || 0) - (b.created || 0))[0] || null;
const adminSource = (u) => (!u || u.disabled ? null : ADMIN_NAMES.has(u.lname) ? 'env' : u.admin ? 'granted' : !ADMIN_NAMES.size && !Object.values(users).some((x) => x.admin && !x.disabled) && oldestUser()?.id === u.id ? 'first' : null);
const isAdmin = (u) => !!adminSource(u);
const adminOnly = (req, res, next) => (isAdmin(req.user) ? next() : res.status(403).json({ error: 'Site administrators only.' }));
let adminLog = []; // [{ at, by, text }] newest last; kept with the accounts
const audit = (req, text) => { adminLog.push({ at: Date.now(), by: req.user.name, text }); if (adminLog.length > 300) adminLog = adminLog.slice(-300); store.put('admin-log', adminLog).catch(() => {}); };
const readablePassword = () => { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = ''; for (const b of crypto.randomBytes(12)) s += a[b % a.length]; return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8, 12); };

app.get('/api/admin', auth, adminOnly, (req, res) => {
  const roles = new Map(); // user id -> [{ game, name, role }]
  const add = (uid, row) => { if (!uid) return; (roles.get(uid) || roles.set(uid, []).get(uid)).push(row); };
  const gameRows = [...games.values()].map((g) => {
    add(g.host, { game: g.id, name: g.name, role: 'host' });
    for (const a of g.airlines) for (const m of a.members) add(m.user, { game: g.id, name: g.name, role: a.dead ? `${a.name} (gone)` : `${a.name}${m.role && m.role !== 'owner' ? ` · ${m.role}` : ''}` });
    for (const id of g.members || []) if (id !== g.host && !g.airlines.some((a) => a.members.some((m) => m.user === id))) add(id, { game: g.id, name: g.name, role: 'member, no airline' });
    return { id: g.id, name: g.name, code: g.code, phase: g.phase, date: fmtT(g.t), t: g.t, over: !!g.over, paused: !!g.paused, started: !!g.started || g.phase !== 'lobby', busy: !!g.busy,
      turnMode: g.settings.turnMode, tickMinutes: g.settings.tickMinutes, lateJoin: !!g.settings.lateJoin, nextTickAt: g.nextTickAt || null, lastTurnMs: g.lastTurnMs || null, updated: g.rev || null,
      host: { id: g.host, name: users[g.host]?.name || '(deleted account)' }, members: (g.members || []).length, online: sockets.get(g.id)?.size || 0, adminIn: (g.members || []).includes(req.user.id) || g.host === req.user.id,
      airlines: g.airlines.map((a) => ({ id: a.id, name: a.name, code: a.code, color: a.color, livery: a.livery || null, ctry: a.ctry, dead: !!a.dead, holiday: !!a.holiday, away: !!a.away, fleet: a.fleet.length, idx: Math.round(a.score?.idx || 0),
        members: a.members.map((m) => ({ user: m.user, name: users[m.user]?.name || m.name, role: m.role })) })) };
  });
  const userRows = Object.values(users).map((u) => ({ id: u.id, name: u.name, created: u.created || null, seen: u.seen || null, admin: adminSource(u), disabled: !!u.disabled, sessions: u.tokens.length, games: roles.get(u.id) || [], you: u.id === req.user.id }));
  const mem = process.memoryUsage();
  res.json({ server: { uptime: Math.round(process.uptime()), rss: mem.rss, heap: mem.heapUsed, node: process.version, store: process.env.DATABASE_URL ? 'Postgres' : 'files', online: [...sockets.values()].reduce((s, x) => s + x.size, 0), adminEnv: ADMIN_NAMES.size > 0 },
    users: userRows, games: gameRows, log: adminLog.slice(-100).reverse() });
});

app.post('/api/admin/user', auth, adminOnly, (req, res) => {
  const u = users[String(req.body.id || '')], op = String(req.body.op || '');
  if (!u) return res.status(404).json({ error: 'No such account.' });
  const self = u.id === req.user.id;
  if (op === 'resetPassword') {
    const pw = readablePassword(); u.salt = crypto.randomBytes(12).toString('hex'); u.hash = scrypt(pw, u.salt); u.tokens = [];
    saveUsers(); audit(req, `reset the password of ${u.name}`);
    return res.json({ ok: true, password: pw, message: `New password for ${u.name}. It is shown once: pass it on privately. ${u.name} has been signed out everywhere.` });
  }
  if (op === 'signOut') { if (self) return res.status(400).json({ error: 'Use Sign out for your own account.' }); u.tokens = []; saveUsers(); audit(req, `signed ${u.name} out everywhere`); return res.json({ ok: true, message: `${u.name} is signed out on every device.` }); }
  if (op === 'disable' || op === 'enable') {
    if (self) return res.status(400).json({ error: 'You cannot disable your own account.' });
    if (op === 'disable' && adminSource(u) === 'env') return res.status(400).json({ error: `${u.name} is an administrator by the server's ADMIN_USERS setting.` });
    u.disabled = op === 'disable'; if (u.disabled) u.tokens = []; saveUsers(); audit(req, `${op}d ${u.name}`);
    return res.json({ ok: true, message: u.disabled ? `${u.name} is disabled: signed out and unable to sign in. Their airlines carry on under their deputies.` : `${u.name} can sign in again.` });
  }
  if (op === 'admin') {
    const on = !!req.body.on;
    if (self && !on) return res.status(400).json({ error: 'You cannot remove your own administrator rights.' });
    if (!on && adminSource(u) === 'env') return res.status(400).json({ error: `${u.name} is an administrator by the server's ADMIN_USERS setting; change it there.` });
    if (on && u.disabled) return res.status(400).json({ error: 'Enable the account first.' });
    if (on) { u.admin = true; if (adminSource(req.user) === 'first') req.user.admin = true; } else delete u.admin; // promoting someone keeps the first-account administrator one too
    saveUsers(); audit(req, `${on ? 'made' : 'removed'} ${u.name} ${on ? 'an administrator' : 'as an administrator'}`);
    return res.json({ ok: true, message: on ? `${u.name} is now an administrator.` : `${u.name} is no longer an administrator.` });
  }
  if (op === 'delete') {
    if (self) return res.status(400).json({ error: 'You cannot delete your own account.' });
    if (adminSource(u) === 'env') return res.status(400).json({ error: `${u.name} is an administrator by the server's ADMIN_USERS setting.` });
    let hosted = 0, airlines = 0;
    for (const g of games.values()) {
      let changed = false;
      if ((g.members || []).includes(u.id)) { g.members = g.members.filter((x) => x !== u.id); changed = true; }
      for (const a of g.airlines) {
        if (!a.members.some((m) => m.user === u.id)) continue;
        a.members = a.members.filter((m) => m.user !== u.id); airlines++; changed = true;
        if (!a.members.length) { a.holiday = true; a.log?.push({ t: g.t, who: 'admin', text: `${u.name}'s account was closed: the deputies run the airline.` }); }
        else if (!a.members.some((m) => m.role === 'owner')) a.members[0].role = 'owner';
      }
      if (g.host === u.id) { g.host = req.user.id; g.members = g.members || []; if (!g.members.includes(req.user.id)) g.members.push(req.user.id); hosted++; changed = true; }
      if (changed) { touch(g); broadcast(g.id, { type: 'update' }); }
    }
    delete users[u.id]; saveUsers(); audit(req, `deleted the account ${u.name}`);
    return res.json({ ok: true, message: `${u.name} deleted.${hosted ? ` You are now host of ${hosted === 1 ? 'the game' : `${hosted} games`} they hosted.` : ''}${airlines ? ` ${airlines === 1 ? 'Their airline is' : `Their ${airlines} airlines are`} kept; one with no managers left is run by its deputies.` : ''}` });
  }
  return res.status(400).json({ error: 'Unknown operation.' });
});

app.post('/api/admin/game', auth, adminOnly, async (req, res) => {
  const g = games.get(String(req.body.id || '')), op = String(req.body.op || '');
  if (!g) return res.status(404).json({ error: 'No such game.' });
  const done = (message) => { touch(g); broadcast(g.id, { type: 'update' }); res.json({ ok: true, message }); };
  if (op === 'join') { g.members = g.members || []; if (!g.members.includes(req.user.id)) g.members.push(req.user.id); audit(req, `joined ${g.name} to look in`); return done(`You are a member of ${g.name}: open it from the list or your lobby. You can watch without founding an airline.`); }
  if (op === 'pause') { g.paused = true; g.nextTickAt = null; audit(req, `paused ${g.name}`); return done(`${g.name} is paused.`); }
  if (op === 'resume') { g.paused = false; scheduleNext(g); if (g.settings.turnMode === 'clock' && (g.started || g.phase !== 'lobby') && !g.nextTickAt) g.nextTickAt = Date.now() + g.settings.tickMinutes * 60e3; audit(req, `resumed ${g.name}`); return done(`${g.name} is running again.`); }
  if (op === 'advance') {
    if (g.over) return res.status(400).json({ error: 'This game is over.' });
    if (g.busy) return res.status(409).json({ error: 'A month is already being processed.' });
    const n = Math.min(24, Math.max(1, Math.round(Number(req.body.n) || 1)));
    g.busy = true;
    try { await advance(g, n); } finally { g.busy = false; }
    audit(req, `advanced ${g.name} ${n} month${n === 1 ? '' : 's'} to ${fmtT(g.t)}`);
    return res.json({ ok: true, message: `${g.name} is now at ${fmtT(g.t)}.` });
  }
  if (op === 'setHost') {
    const u = users[String(req.body.user || '')]; if (!u) return res.status(404).json({ error: 'No such account.' });
    g.host = u.id; g.members = g.members || []; if (!g.members.includes(u.id)) g.members.push(u.id);
    audit(req, `made ${u.name} host of ${g.name}`); return done(`${u.name} is now host of ${g.name}.`);
  }
  if (op === 'holiday') {
    const a = g.airlines.find((x) => x.id === req.body.airline); if (!a) return res.status(404).json({ error: 'No such airline.' });
    a.holiday = !!req.body.on; audit(req, `${a.holiday ? 'handed' : 'took'} ${a.name} ${a.holiday ? 'to' : 'back from'} its deputies in ${g.name}`);
    return done(a.holiday ? `${a.name} is run by its deputies until someone switches holiday mode off.` : `${a.name} is no longer on holiday.`);
  }
  if (op === 'removeMember') {
    const a = g.airlines.find((x) => x.id === req.body.airline), uid = String(req.body.user || '');
    if (!a || !a.members.some((m) => m.user === uid)) return res.status(404).json({ error: 'No such manager.' });
    const name = users[uid]?.name || a.members.find((m) => m.user === uid)?.name;
    a.members = a.members.filter((m) => m.user !== uid); if (!a.members.length) a.holiday = true; else if (!a.members.some((m) => m.role === 'owner')) a.members[0].role = 'owner';
    audit(req, `removed ${name} from ${a.name} in ${g.name}`); return done(`${name} no longer manages ${a.name}.${a.members.length ? '' : ' With nobody left, its deputies run it.'}`);
  }
  if (op === 'delete') {
    if (String(req.body.confirm || '') !== g.name) return res.status(400).json({ error: 'Type the game’s name to confirm.' });
    broadcast(g.id, { type: 'update' }); games.delete(g.id); dirty.delete(g.id); sockets.get(g.id)?.forEach((ws) => ws.close()); sockets.delete(g.id);
    await store.del(`game-${g.id}`); for (const k of await store.keys(`snap-${g.id}-`)) await store.del(k);
    audit(req, `deleted the game ${g.name}`); return res.json({ ok: true, message: `${g.name} and its snapshots are deleted.` });
  }
  return res.status(400).json({ error: 'Unknown operation.' });
});

// ---------------- lobby ----------------
const gameSummary = (g, u) => ({ id: g.id, name: g.name, code: g.code, phase: g.phase, date: fmtT(g.t), over: g.over, turnMode: g.settings.turnMode, tickMinutes: g.settings.tickMinutes,
  airlines: g.airlines.filter((a) => !a.dead).map((a) => ({ name: a.name, code: a.code, color: a.color, livery: a.livery || null, members: a.members.map((m) => m.name) })), mine: !!airlineOf(g, u.id) || g.host === u.id, isHost: g.host === u.id });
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
app.get(`${G}/state`, auth, withGame, (req, res) => { try { if (req.air) req.air.lastSeenT = req.game.t; res.json(buildView(req.game, req.user)); } catch (e) { console.error(e); res.status(500).json({ error: e.message }); } });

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
  else if (!req.body.preview) pulse(g);
  if (req.body.type === 'ready' && g.settings.earlyAdvance && g.phase === 'running' && g.airlines.filter((a) => !a.dead && !a.away).every((a) => a.ready)) advance(g, 1);
  res.json(r);
});

// ---------------- queries ----------------
app.post(`${G}/plan`, auth, withGame, (req, res) => { if (!req.air) return res.status(400).json({ error: 'No airline.' }); if (limit('plan' + req.user.id, 60, 60e3)) return res.status(429).json({ error: 'Slow down a little.' }); try { const r = planRoute(req.game, req.air, req.body); res.status(r.ok ? 200 : 400).json(r); } catch (e) { console.error(e); res.status(400).json({ ok: false, error: e.message }); } });
app.get(`${G}/market`, auth, withGame, (req, res) => res.json(marketInfo(req.game, String(req.query.a), String(req.query.b)) || { error: 'No such market.' }));
app.get(`${G}/airport/:ap`, auth, withGame, (req, res) => res.json(airportInfo(req.game, req.params.ap, req.air) || { error: 'Unknown airport.' }));
app.get(`${G}/hub/:ap`, auth, withGame, (req, res) => res.json((req.air && hubView(req.game, req.air, req.params.ap)) || { error: 'No station there.' }));
app.get(`${G}/suggest`, auth, withGame, (req, res) => res.json({ items: req.air ? suggestions(req.game, req.air) : [] }));
app.get(`${G}/cabins`, auth, withGame, (req, res) => res.json(cabinInfo(req.game, req.air, String(req.query.model)) || { error: 'Unknown type.' }));
// the traveller's view: search what every airline in the game flies and charges (read-only; any member of the game)
app.get(`${G}/flights`, auth, withGame, (req, res) => { if (limit('fl' + req.user.id, 120, 60e3)) return res.status(429).json({ error: 'Slow down a little.' }); try { const r = searchFlights(req.game, req.query); res.status(r.ok ? 200 : 400).json(r); } catch (e) { console.error('flights', e); res.status(500).json({ error: 'The search failed.' }); } });
app.get(`${G}/explore`, auth, withGame, (req, res) => { if (limit('fx' + req.user.id, 20, 60e3)) return res.status(429).json({ error: 'Slow down a little.' }); try { const r = exploreFares(req.game, req.query); res.status(r.ok ? 200 : 400).json(r); } catch (e) { console.error('explore', e); res.status(500).json({ error: 'The search failed.' }); } });
app.get(`${G}/tracker`, auth, withGame, (req, res) => { if (limit('tr' + req.user.id, 30, 60e3)) return res.status(429).json({ error: 'Slow down a little.' }); try { res.json({ rev: req.game.rev || 0, date: fmtT(req.game.t), ...trackerFeed(req.game) }); } catch (e) { console.error('tracker', e); res.status(500).json({ error: 'The flight feed failed.' }); } });
app.get(`${G}/farecal`, auth, withGame, (req, res) => { if (limit('fc' + req.user.id, 40, 60e3)) return res.status(429).json({ error: 'Slow down a little.' }); try { res.json(fareCalendar(req.game, req.query)); } catch (e) { console.error('farecal', e); res.status(500).json({ error: 'The search failed.' }); } });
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
    const before = JSON.stringify(stripGame(g));
    try { last = runTurn(g); } catch (e) { console.error('turn failed', g.id, fmtT(g.t), e); const prev = JSON.parse(before); for (const k of Object.keys(g)) if (!(k in prev) && k !== 'busy') delete g[k]; Object.assign(g, prev); g.paused = true; g.news.push({ t: g.t, kind: 'info', title: 'The clock was paused', text: `The month could not be processed (${e.message}). The host has been asked to look.` }); break; }
    if (g.settings.discord && (monthOf(g.t) === 0 || g.over)) discord(g);
    notifyAirlines(g);
  }
  scheduleNext(g); touch(g); await saveGame(g);
  broadcast(g.id, { type: 'tick', t: g.t, date: fmtT(g.t), nextTickAt: g.nextTickAt });
  return last;
}
/** private pings: an airline with its own webhook hears about what needs it (decisions, shortages, warnings) */
function notifyAirlines(g) {
  for (const a of g.airlines) {
    if (a.dead || !a.webhook) continue;
    const items = a.inbox.filter((x) => x.t === g.t - 1 && (x.pri >= 2 || x.kind === 'docket' || x.kind === 'milestone')).map((x) => `• ${x.text}`);
    for (const d of a.decisions || []) if (d.deadlineT - g.t <= 3 || d.deadlineT - (g.t - 1) === (g.settings.window || 12)) items.push(`• Decision: ${d.title} (by ${fmtT(d.deadlineT)})`);
    if (!items.length) continue;
    const names = g.airlines.map((x) => x.name).concat(g.name); // American spelling and US dollars for a US airline, Canadian spelling and dollars for a Canadian one; names stay as written
    fetch(a.webhook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: `**${a.name}** — ${fmtT(g.t)} in *${g.name}*\n${recurrency(respell(items.slice(0, 12).join('\n'), a.ctry === 'US' ? 'us' : 'ca', names), fxFor(a.ctry, 1981 + Math.floor(g.t / 12)))}`.slice(0, 1900) }) }).catch(() => {});
  }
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
    if (snap.v !== SCHEMA) return res.status(400).json({ error: 'That snapshot was saved by an older version of the game and cannot be restored.' });
    upgradeGame(snap); reconcileWorld(snap);
    const lost = g.airlines.filter((a) => !a.dead && !snap.airlines.some((b) => b.id === a.id)).map((a) => a.name);
    if (lost.length && !req.body.confirmLost) return res.status(409).json({ error: `Rewinding removes ${lost.length === 1 ? 'an airline' : `${lost.length} airlines`} founded after that January: ${lost.join(', ')}.`, lost });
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
const vendorGz = new Map(); // the libraries and the world map are sent compressed (the map alone is 740 KB raw)
app.get('/vendor/:f', (req, res) => {
  const f = vendor[req.params.f]; if (!f) return res.status(404).end();
  res.set('Cache-Control', 'public, max-age=86400');
  if (!/\bgzip\b/.test(req.headers['accept-encoding'] || '')) return res.sendFile(path.join(root, f));
  let b = vendorGz.get(f);
  if (!b) { try { b = zlibV.gzipSync(fsV.readFileSync(path.join(root, f))); vendorGz.set(f, b); } catch { return res.sendFile(path.join(root, f)); } }
  res.set('Content-Encoding', 'gzip'); res.set('Vary', 'Accept-Encoding'); res.type(path.extname(f) || '.js'); res.send(b);
});
app.get(/\.(js|css|json|html)$/, (req, res, next) => { // gzip the client's text assets (the map data alone is ~250 KB)
  if (!/\bgzip\b/.test(req.headers['accept-encoding'] || '') || req.path.startsWith('/api/') || req.path.startsWith('/vendor/')) return next();
  const file = path.join(root, 'client', path.normalize(req.path).replace(/^([/\\])+/, ''));
  if (!file.startsWith(path.join(root, 'client'))) return next();
  fs.readFile(file, (err, buf) => {
    if (err) return next();
    zlib.gzip(buf, { level: 6 }, (e2, gz) => { if (e2) return next(); res.set({ 'Content-Type': { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.html': 'text/html' }[path.extname(file)] + '; charset=utf-8', 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding', 'Cache-Control': 'no-cache' }); res.send(gz); });
  });
});
app.use(express.static(path.join(root, 'client'), { maxAge: 0, etag: true }));
app.get('/healthz', (req, res) => res.json({ ok: true, games: games.size }));
app.use((req, res) => (req.path.startsWith('/api/') ? res.status(404).json({ error: 'Not found.' }) : res.sendFile(path.join(root, 'client', 'index.html'))));

// ---------------- boot ----------------
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws, req) => {
  const q = new URL(req.url, 'http://x').searchParams;
  const u = tokenUser(q.get('token')), g = games.get(q.get('game'));
  if (!u || !g || !((g.members || []).includes(u.id) || g.host === u.id || airlineOf(g, u.id))) return ws.close();
  const set = sockets.get(g.id) || sockets.set(g.id, new Set()).get(g.id);
  set.add(ws); ws.on('close', () => set.delete(ws)); ws.on('error', () => {});
});
async function boot() {
  await store.initStore();
  users = (await store.get('users')) || {};
  adminLog = (await store.get('admin-log')) || [];
  if (!ADMIN_NAMES.size && process.env.DATABASE_URL) console.warn('ADMIN_USERS is not set: the oldest account is the site administrator. Set ADMIN_USERS to your account name.');
  for (const k of await store.keys('game-')) {
    const g = await store.get(k); if (!g) continue;
    // saves from the current schema load as they are; upgradeGame() fills in fields added since. Older schemas are not loadable.
    if (!(g.v >= 3 && g.v <= SCHEMA)) { console.warn(`game ${g.id} was saved by schema ${g.v} (now ${SCHEMA}); skipping`); continue; }
    g.v = SCHEMA;
    g.busy = false; upgradeGame(g);
    try { for (const a of g.airlines) if (!a.dead) leaseGatesNow(g, a, computeOps(g, a, eventsAt(g, g.t), g.t, { noLimits: true })); } catch (e) { console.warn('gate catch-up skipped for', g.id, e.message); }
    if (reconcileWorld(g)) console.log(`game ${g.id}: airport list changed since it was saved; caches reset`); games.set(g.id, g); dirty.add(g.id);
  }
  server.listen(PORT, () => console.log(`Bravo Airways v2 on :${PORT} — ${games.size} game(s), ${Object.keys(users).length} account(s)`));
}
const shutdown = async () => { for (const g of games.values()) await saveGame(g); await store.put('users', users).catch(() => {}); process.exit(0); };
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
boot().catch((e) => { console.error(e); process.exit(1); });
