// Site administration: every account and every game on this server. Only for site administrators (see ADMIN_USERS in README).
// Reads GET /api/admin; acts through POST /api/admin/user and /api/admin/game. Every action is recorded in the activity log.
import { html, useState, useEffect, useMemo } from '/vendor/preact.mjs';
import { api, toast, ago, openGame, loadGames, num, plural } from '../lib.js';
import { cx, Panel, Btn, Badge, EmptyState, TextField, MenuBtn, Modal, Spinner, confirmDialog, tip } from '../ui.js';

const when = (ts) => (ts ? new Date(ts).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const mb = (b) => `${num(b / 1048576, 0)} MB`;
const upFor = (s) => (s < 3600 ? `${Math.round(s / 60)} min` : s < 86400 ? `${(s / 3600).toFixed(1)} h` : `${(s / 86400).toFixed(1)} days`);
const ADMIN_WHY = { env: 'Administrator by the server’s ADMIN_USERS setting', granted: 'Made an administrator here', first: 'Administrator as the oldest account (ADMIN_USERS is not set)' };

export default function AdminScreen({ store }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [uq, setUq] = useState('');
  const [gq, setGq] = useState('');
  const [secret, setSecret] = useState(null); // { name, password } shown once after a reset
  const [hostFor, setHostFor] = useState(null); // game whose host is being changed
  const load = async () => { try { setData(await api.get('/api/admin')); setErr(null); } catch (e) { setErr(e); } };
  useEffect(() => { document.title = 'Site administration · Bravo Airways'; load(); const id = setInterval(load, 30000); return () => clearInterval(id); }, []);

  const run = async (path, body, after) => {
    setBusy(true);
    try { const r = await api.post(path, body); if (r.message) toast(r.message, 'ok', { ms: 6000 }); after?.(r); await load(); loadGames(); return r; }
    catch (e) { toast(e.message, 'err'); return null; }
    finally { setBusy(false); }
  };
  const userOp = (u, op, extra) => run('/api/admin/user', { id: u.id, op, ...extra }, (r) => { if (r.password) setSecret({ name: u.name, password: r.password }); });
  const gameOp = (g, op, extra) => run('/api/admin/game', { id: g.id, op, ...extra });

  const users = useMemo(() => { const q = uq.trim().toLowerCase(); return (data?.users || []).filter((u) => !q || u.name.toLowerCase().includes(q)).sort((a, b) => (b.seen || 0) - (a.seen || 0)); }, [data, uq]);
  const games = useMemo(() => { const q = gq.trim().toLowerCase(); return (data?.games || []).filter((g) => !q || g.name.toLowerCase().includes(q) || g.code.toLowerCase().includes(q) || g.host.name.toLowerCase().includes(q) || g.airlines.some((a) => a.name.toLowerCase().includes(q))).sort((a, b) => (b.updated || 0) - (a.updated || 0)); }, [data, gq]);

  if (err?.status === 403) return html`<div class="lobby col loose"><${Panel}><${EmptyState} glyph="🔒" title="Site administrators only" text="This page is for the person who runs this server." action=${html`<${Btn} onClick=${() => { location.hash = '#/'; }}>Back to my games<//>`} /><//></div>`;
  if (!data) return html`<div class="lobby col loose">${err ? html`<${Panel}><${EmptyState} glyph="!" title="The admin data could not be loaded" text=${err.message} action=${html`<${Btn} onClick=${load}>Try again<//>`} /><//>` : html`<div class="boot"><${Spinner} /> Loading…</div>`}</div>`;

  const s = data.server, now = Date.now();
  const askDelUser = async (u) => { if (await confirmDialog({ title: `Delete the account ${u.name}?`, text: `${u.name} can no longer sign in, and the name becomes free. ${u.games.length ? `They are in ${plural('game', new Set(u.games.map((x) => x.game)).size)}: their airlines are kept (an airline with no managers left is run by its deputies), and any game they host passes to you.` : 'They are in no games.'} This cannot be undone.`, confirmLabel: 'Delete account', danger: true })) userOp(u, 'delete'); };
  const askDelGame = async (g) => {
    const typed = window.prompt(`Delete "${g.name}" with all its airlines and snapshots? This cannot be undone.\n\nType the game's name to confirm:`);
    if (typed == null) return; if (typed !== g.name) { toast('The name did not match: nothing was deleted.', 'warn'); return; }
    gameOp(g, 'delete', { confirm: typed });
  };
  const open = async (g) => { if (!g.adminIn) { const r = await gameOp(g, 'join'); if (!r) return; } openGame(g.id); };

  return html`<div class="lobby col loose adm">
    <header class="row between">
      <div><h1>Site administration</h1><div class="muted">Every account and game on this server · signed in as <b class="dim">${store.user?.name}</b></div></div>
      <div class="row"><${Btn} kind="ghost" tip="Reload the figures (they also refresh every 30 seconds)." onClick=${load} disabled=${busy}>Refresh<//><${Btn} onClick=${() => { location.hash = '#/'; }}>My games<//></div>
    </header>

    ${!s.adminEnv && html`<div class="banner warn"><span class="ico">!</span><div><b>ADMIN_USERS is not set on this server.</b> The oldest account counts as the administrator. On a public server, set <span class="code">ADMIN_USERS</span> to your account name (comma-separate several) in the host's environment variables, so that nobody else can become one.</div></div>`}

    <div class="adm-stats">
      ${[['Accounts', num(data.users.length), `${data.users.filter((u) => u.seen && now - u.seen < 7 * 864e5).length} seen in the last 7 days`], ['Games', num(data.games.length), `${data.games.filter((g) => !g.over && !g.paused && g.started).length} running · ${data.games.filter((g) => g.paused).length} paused`],
        ['Connected now', num(s.online), 'open pages with a live connection'], ['Server', upFor(s.uptime), `up · ${mb(s.rss)} memory · ${s.store} · Node ${s.node}`]].map(([k, v, sub]) => html`<div class="card adm-stat" key=${k}><div class="muted small">${k}</div><div class="v">${v}</div><div class="muted xs">${sub}</div></div>`)}
    </div>

    <${Panel} title="Accounts" sub=${plural('account', data.users.length)} actions=${html`<${TextField} small=${true} value=${uq} onInput=${setUq} placeholder="Search names" aria-label="Search accounts" />`} flush=${true}>
      <div class="table-wrap"><table class="dt adm-table"><thead><tr><th>Name</th><th>Joined</th><th>Last seen</th><th>Games and airlines</th><th class="r" data-tip="Devices or browsers signed in to this account now">Sessions</th><th></th></tr></thead>
        <tbody>${users.map((u) => html`<tr key=${u.id} class=${cx(u.disabled && 'adm-off')}>
          <td><b>${u.name}</b>${u.you && html` <span class="muted xs">(you)</span>`} ${u.admin && html`<${Badge} kind="info" tip=${ADMIN_WHY[u.admin]}>Admin<//>`} ${u.disabled && html`<${Badge} kind="bad" tip="Cannot sign in. Their airlines keep running, under their deputies.">Disabled<//>`}</td>
          <td class="nowrap" title=${when(u.created)}>${u.created ? ago(u.created, now) : '—'}</td>
          <td class="nowrap" title=${when(u.seen)}>${u.seen ? ago(u.seen, now) : 'never'}</td>
          <td>${u.games.length ? u.games.slice(0, 4).map((x, i) => html`<div class="xs" key=${i}><span class="dim">${x.name}</span> · ${x.role}</div>`) : html`<span class="muted xs">none</span>`}${u.games.length > 4 && html`<div class="muted xs">and ${u.games.length - 4} more</div>`}</td>
          <td class="r">${u.sessions}</td>
          <td class="r nowrap"><${MenuBtn} small=${true} label="Manage ▾" align="right" disabled=${busy} items=${[
            { label: 'Reset password…', tip: 'Makes a new password, shown to you once, and signs the account out everywhere.', onClick: async () => { if (await confirmDialog({ title: `Reset ${u.name}'s password?`, text: 'A new password is made and shown to you once; pass it on privately. Their current password stops working and they are signed out on every device.', confirmLabel: 'Reset password' })) userOp(u, 'resetPassword'); } },
            !u.you && { label: 'Sign out everywhere', tip: 'Ends every session of this account. Their password still works.', onClick: () => userOp(u, 'signOut') },
            !u.you && (u.disabled ? { label: 'Enable account', onClick: () => userOp(u, 'enable') } : { label: 'Disable account…', disabled: u.admin === 'env', tip: u.admin === 'env' ? 'Set by ADMIN_USERS on the server.' : 'Signs them out and stops them signing in. Their airlines keep running under their deputies.', onClick: async () => { if (await confirmDialog({ title: `Disable ${u.name}?`, text: 'They are signed out and cannot sign in until you enable the account again. Their airlines keep running under their deputies.', confirmLabel: 'Disable', danger: true })) userOp(u, 'disable'); } }),
            !u.you && (u.admin ? { label: 'Remove administrator rights', disabled: u.admin === 'env', tip: u.admin === 'env' ? 'Set by ADMIN_USERS on the server: change it there.' : null, onClick: () => userOp(u, 'admin', { on: false }) } : { label: 'Make administrator…', disabled: u.disabled, tip: u.disabled ? 'Enable the account first.' : 'Gives them this admin page: every account and every game.', onClick: async () => { if (await confirmDialog({ title: `Make ${u.name} an administrator?`, text: 'They will see this page and can manage every account and game, including yours.', confirmLabel: 'Make administrator' })) userOp(u, 'admin', { on: true }); } }),
            !u.you && { label: 'Delete account…', disabled: u.admin === 'env', tip: u.admin === 'env' ? 'An administrator set by ADMIN_USERS on the server: remove the name there first.' : 'Deletes the account. Their airlines keep running under their deputies; games they host pass to you.', onClick: () => askDelUser(u) },
          ]} /></td>
        </tr>`)}</tbody></table></div>
      ${!users.length && html`<div class="muted small" style="padding:12px">No account matches.</div>`}
    <//>

    <${Panel} title="Games" sub=${plural('game', data.games.length)} actions=${html`<${TextField} small=${true} value=${gq} onInput=${setGq} placeholder="Search games, codes, hosts, airlines" aria-label="Search games" />`} flush=${true}>
      <div class="table-wrap"><table class="dt adm-table"><thead><tr><th>Game</th><th>Date</th><th>State</th><th>Host</th><th>Airlines</th><th class="r" data-tip="Members connected to this game right now">Online</th><th>Last change</th><th></th></tr></thead>
        <tbody>${games.map((g) => html`<tr key=${g.id}>
          <td><b>${g.name}</b><div class="muted xs">code <span class="code">${g.code}</span> · ${plural('member', g.members)}</div></td>
          <td class="nowrap">${g.date}</td>
          <td class="nowrap">${g.over ? html`<${Badge} tip="The campaign has reached its last month. Still open to look at.">Finished<//>` : g.paused ? html`<${Badge} kind="warn" tip="No months run until it is resumed (by you or the host).">Paused<//>` : !g.started ? html`<${Badge} kind="accent" tip="In the lobby: players are founding their airlines; the first month has not run.">Founding<//>` : html`<${Badge} kind="ok" tip="Months are running, on the clock or when everyone ends the turn.">Running<//>`}
            <div class="muted xs">${g.turnMode === 'clock' ? `clock, ${g.tickMinutes} min a month${g.nextTickAt && !g.paused ? ` · next ${new Date(g.nextTickAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}` : ''}` : 'End-turn mode'}${g.lastTurnMs ? ` · last month ${num(g.lastTurnMs)} ms` : ''}</div></td>
          <td>${g.host.name}</td>
          <td>${g.airlines.length ? g.airlines.map((a) => html`<div class="xs nowrap" key=${a.id}><span class="dot" style=${{ background: a.color, display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', marginRight: '4px' }}></span>${a.name}${a.dead ? ' (gone)' : ''}${a.holiday ? html` · <span class="term" tabindex="0" data-tip="Its managers are away (vacation mode), so its deputies run it: pricing, load factors, renewals and solvency">deputies</span>` : ''} <span class="muted">· ${a.members.map((m) => m.name).join(', ') || 'no managers'}</span></div>`) : html`<span class="muted xs">none yet</span>`}</td>
          <td class="r">${g.online}</td>
          <td class="nowrap">${g.updated ? ago(g.updated, now) : '—'}</td>
          <td class="r nowrap"><div class="row tight nowrap" style="justify-content:flex-end">
            <${Btn} small=${true} tip=${g.adminIn ? 'Open the game.' : 'Join it as a member (you can watch without founding an airline) and open it.'} onClick=${() => open(g)} disabled=${busy}>${g.adminIn ? 'Open' : 'Look in'}<//>
            <${MenuBtn} small=${true} label="Manage ▾" align="right" disabled=${busy} items=${[
              !g.over && (g.paused ? { label: 'Resume the clock', onClick: () => gameOp(g, 'resume') } : { label: 'Pause', tip: 'Stops the clock; nothing else changes.', onClick: () => gameOp(g, 'pause') }),
              !g.over && g.started && { label: 'Advance 1 month', onClick: () => gameOp(g, 'advance', { n: 1 }) },
              !g.over && g.started && { label: 'Advance 12 months…', onClick: async () => { if (await confirmDialog({ title: `Advance ${g.name} by 12 months?`, text: 'Deputies act for every airline. Only a host rewind to a January snapshot can take it back.', confirmLabel: 'Advance 12 months' })) gameOp(g, 'advance', { n: 12 }); } },
              { label: 'Change host…', onClick: () => setHostFor(g) },
              ...g.airlines.filter((a) => !a.dead).map((a) => ({ label: a.holiday ? `Take ${a.name} off holiday` : `Hand ${a.name} to its deputies`, tip: a.holiday ? 'Its managers run it again.' : 'Holiday mode: deputies run it. For an airline whose players have stopped coming.', onClick: () => gameOp(g, 'holiday', { airline: a.id, on: !a.holiday }) })),
              ...g.airlines.filter((a) => !a.dead).flatMap((a) => a.members.map((m) => ({ label: `Remove ${m.name} from ${a.name}…`, onClick: async () => { if (await confirmDialog({ title: `Remove ${m.name} from ${a.name}?`, text: `${m.name} stops managing ${a.name}.${a.members.length === 1 ? ' Nobody would be left: its deputies run it.' : ''}`, confirmLabel: 'Remove', danger: true })) gameOp(g, 'removeMember', { airline: a.id, user: m.user }); } }))),
              { label: 'Delete game…', onClick: () => askDelGame(g) },
            ]} />
          </div></td>
        </tr>`)}</tbody></table></div>
      ${!games.length && html`<div class="muted small" style="padding:12px">No game matches.</div>`}
    <//>

    <${Panel} title="Activity" sub="what administrators have done, newest first" tip=${tip('Activity', 'Every action taken on this page is recorded with who did it and when (the last 300 are kept).')}>
      ${data.log.length ? html`<ul class="plain adm-log">${data.log.map((l, i) => html`<li key=${i}><span class="muted xs nowrap" title=${when(l.at)}>${ago(l.at, now)}</span> <b>${l.by}</b> ${l.text}</li>`)}</ul>` : html`<div class="muted small">Nothing yet.</div>`}
    <//>

    ${secret && html`<${Modal} title=${`New password for ${secret.name}`} narrow=${true} onClose=${() => setSecret(null)} footer=${html`<${Btn} onClick=${() => { navigator.clipboard?.writeText(secret.password).then(() => toast('Copied.', 'ok'), () => {}); }}>Copy<//><${Btn} kind="primary" onClick=${() => setSecret(null)}>Done<//>`}>
      <p class="dim">Shown once. Pass it to ${secret.name} privately; they can sign in with it straight away.</p>
      <div class="adm-secret code" data-nospell>${secret.password}</div>
    <//>`}
    ${hostFor && html`<${Modal} title=${`New host for ${hostFor.name}`} narrow=${true} onClose=${() => setHostFor(null)}>
      <p class="dim">The host starts, pauses and sets up the game. Current host: <b>${hostFor.host.name}</b>.</p>
      <div class="col tight">${data.users.filter((u) => !u.disabled && u.id !== hostFor.host.id).sort((a, b) => (b.games.some((x) => x.game === hostFor.id) ? 1 : 0) - (a.games.some((x) => x.game === hostFor.id) ? 1 : 0) || a.name.localeCompare(b.name)).slice(0, 40).map((u) => html`<button type="button" class="menu-item" key=${u.id} onClick=${() => { const g = hostFor; setHostFor(null); gameOp(g, 'setHost', { user: u.id }); }}>${u.name}${u.games.some((x) => x.game === hostFor.id) ? html` <span class="muted xs">· in this game</span>` : ''}</button>`)}</div>
    <//>`}
  </div>`;
}
