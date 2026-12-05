// Game: members and invite codes, chat, host tools, the activity log and the handbook.
import { html, useState, useEffect, useMemo, useRef } from '/vendor/preact.mjs';
import { go, money, pct, num, dateOf, dateShort, realTimeFor, deadlineLabel, yearOf, monthOf, plural, ago, useNow, MODE_LABEL, EVENT_MODES, airlineCode, airlineIdent } from '../lib.js';
import { Panel, Btn, Tabs, PillTabs, Badge, AirlineTag, DataTable, Field, TextField, NumberField, Select, Toggle, CopyCode, Countdown, EmptyState, Modal, CodeToggle, confirmDialog, confirmAdvance, TailFin, tip as tipText } from '../ui.js';
import { gloss, Term, GlossaryList } from '../glossary.js';
import { CompanyHistory, Trophies, historyOf, LiveryDesigner, LiveryPlane, liveryPayload } from '../gfx.js';

const ROLE = { owner: 'Owner', manager: 'Manager', observer: 'Observer' };
const ROLE_TIP = { owner: 'Founded the airline: everything a manager can do, plus issuing shares, editing the identity and managing members.', manager: 'Can give every order except issuing shares and managing members.', observer: 'Can look at everything and give no orders.' };
const HEX = /^#[0-9a-fA-F]{6}$/;

// ---------------------------------------------------------------------------------------------------
function Chat({ store }) {
  const chat = store.game.chat || [];
  const [text, setText] = useState('');
  const box = useRef(null);
  const now = useNow(30000);
  useEffect(() => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; }, [chat.length]);
  const send = async (e) => { e?.preventDefault?.(); const t = text.trim(); if (!t) return; setText(''); if (!(await store.sendChat(t))) setText(t); };
  // a chat line carries the sender's 2-character airline code: show that airline in the chosen display code (live airlines win over liquidated ones)
  const byCode = new Map((store.game.airlines || []).slice().sort((a, b) => !!b.dead - !!a.dead).map((a) => [a.code, a]));
  return html`<${Panel} title="Chat" sub="Everyone in this game" flush=${true}>
    <div class="chat-log" ref=${box} aria-live="polite">
      ${chat.length === 0 && html`<div class="muted center" style="padding:24px 0">No messages yet. Say hello.</div>`}
      ${chat.map((m, i) => html`<div class="chat-msg" data-nospell key=${m.at + '' + i}><span class="who">${m.who}</span>${m.air && html` <span class="code muted xs" title=${airlineIdent(byCode.get(m.air)) || undefined}>${airlineCode(byCode.get(m.air)) || m.air}</span>`}<span class="at">${dateShort(m.t)} · ${ago(m.at, now)}</span><div>${m.text}</div></div>`)}
    </div>
    <form class="row nowrap" style="padding:8px 12px;border-top:1px solid var(--border)" onSubmit=${send}>
      <input class="input grow" value=${text} maxlength="400" placeholder="Message everyone" aria-label="Chat message" onInput=${(e) => setText(e.target.value)} />
      <${Btn} type="submit" disabled=${!text.trim()} tip=${text.trim() ? 'Everyone in this game sees it, with your name and airline code.' : tipText(null, { warn: 'Type a message first.' })} tipPos="left">Send<//>
    </form>
  <//>`;
}

// ---------------------------------------------------------------------------------------------------
// airline identity: IATA code (fixed at founding) · ICAO designator · radio callsign, and the livery (colours, tail, fuselage paint)
// ---------------------------------------------------------------------------------------------------
/** the type an airline flies most of: the aircraft its livery is shown on */
const flagshipOf = (me) => { const n = new Map(); for (const p of me.fleet || []) n.set(p.model, (n.get(p.model) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; };
const ICAO_ERR = 'The ICAO code must be exactly three letters.';
const CALLSIGN_ERR = 'The callsign must be 2 to 18 characters.';
/** owner only: edit the ICAO designator, the radio callsign and the livery; only changed fields are sent (the livery goes whole) */
function IdentityModal({ store, me, onClose }) {
  const icao0 = me.icao || '', callsign0 = me.callsign || '', color0 = me.color || '';
  const [icao, setIcao] = useState(icao0);
  const [callsign, setCallsign] = useState(callsign0);
  const flagship = flagshipOf(me);
  const liv0 = useMemo(() => ({ ...(me.livery || {}), color: color0 }), [me.id]);
  const [liv, setLiv] = useState(liv0);
  const color = liv.color || '';
  const [tried, setTried] = useState(false);
  const [error, setError] = useState(null); // the server's refusal, shown in the form
  const [, redraw] = useState(0);
  // the fields clean what is typed; when cleaning swallows a keystroke the state does not change, so force a render to put the input back in step
  const typed = (set, clean) => (v) => { const c = clean(v); set(c); setError(null); if (c !== v) redraw((n) => n + 1); };
  const cs = callsign.trim();
  const icaoBad = !/^[A-Z]{3}$/.test(icao), csBad = cs.length < 2 || cs.length > 18;
  const colorChanged = HEX.test(color) && color.toLowerCase() !== color0.toLowerCase();
  const livery = liveryPayload(liv), liveryChanged = JSON.stringify(livery) !== JSON.stringify(liveryPayload(liv0));
  const changed = icao !== icao0 || cs !== callsign0 || colorChanged || liveryChanged;
  const saving = useRef(false);
  const save = async () => {
    setTried(true);
    if (icaoBad || csBad || saving.current) return;
    const action = { type: 'identity' };
    if (icao !== icao0) action.icao = icao;
    if (cs !== callsign0) action.callsign = cs;
    if (colorChanged) action.color = color;
    if (liveryChanged) action.livery = livery;
    if (Object.keys(action).length === 1) { onClose(); return; }
    setError(null); saving.current = true;
    const r = await store.act(action);
    saving.current = false;
    if (r?.ok) onClose(); else setError(r?.error || 'The identity could not be saved.'); // the form stays open with the server's reason
  };
  const preview = { code: me.code, icao: icao || null, callsign: cs || null };
  return html`<${Modal} wide=${true} title="Edit identity" onClose=${onClose} footer=${html`<span class="muted small" style="align-self:center">${changed ? '' : 'Nothing changed yet'}</span><span class="spacer"></span><${Btn} onClick=${onClose}>Cancel<//><${Btn} kind="primary" tip="Applies at once for everyone. Free, and you can change it again whenever you like." tipPos="top" onClick=${save}>Save<//>`}>
    <div class="col loose">
      <div class="row nowrap">
        <${TailFin} color=${HEX.test(color) ? color : me.color} code=${me.code} livery=${liv} size=${48} />
        <div style="min-width:0"><div class="big strong ellipsis">${me.name}</div><div class="mono dim">${airlineIdent(preview)}</div></div>
      </div>
      ${error && html`<div class="banner bad" role="alert"><span class="ico">!</span><div>${error}</div></div>`}
      <${TextField} label="ICAO code (3 letters)" value=${icao} mono=${true} maxlength="3" autocapitalize="characters" autocomplete="off" spellcheck=${false} placeholder="GWA"
        onInput=${typed(setIcao, (v) => v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3))} onEnter=${save}
        error=${icaoBad && (tried || icao !== icao0) ? ICAO_ERR : undefined} hint="The three-letter designator on flight plans. No other airline in this game may use it." />
      <${TextField} label="Radio callsign" value=${callsign} mono=${true} maxlength="18" autocapitalize="characters" autocomplete="off" spellcheck=${false} placeholder="GATEWAY"
        onInput=${typed(setCallsign, (v) => v.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 18))} onEnter=${save}
        error=${csBad && (tried || cs !== callsign0) ? CALLSIGN_ERR : undefined} hint="What controllers call you: 2 to 18 letters, digits and spaces." />
      <div><h4 class="mb-2">Livery</h4>
        <${LiveryDesigner} value=${liv} onChange=${(v) => { setLiv(v); setError(null); }} code=${me.code} name=${me.name} model=${flagship} /></div>
      <p class="muted small">The two-character code ${me.code ? html`<span class="code">${me.code}</span> ` : ''}was fixed at founding and cannot be changed.</p>
    </div>
  <//>`;
}
/** the airline's identity card on the room page: everyone in the airline sees it, the owner may edit it */
/** a private Discord webhook for this airline: the server pings it when a decision, shortage or warning needs its managers */
function AirlineWebhook({ store, me }) {
  const [url, setUrl] = useState('');
  const on = me.webhook === 'set';
  return html`<div style="padding:0 12px 12px">
    <${TextField} label=${`Notify me on Discord ${on ? '(a webhook is set)' : '(off)'}`} value=${url} onInput=${setUrl} placeholder="https://discord.com/api/webhooks/…"
      hint="A private webhook for this airline. It is pinged after a month runs when a decision, a deadline, a shortage or a warning needs you: useful when months tick by the clock." />
    <div class="row mt-2"><${Btn} small=${true} kind="primary" disabled=${!url.trim()} tip=${url.trim() ? 'Saves the webhook. In Discord: Server settings › Integrations › Webhooks › New webhook › Copy URL.' : 'Paste a Discord webhook URL first.'} onClick=${async () => { const r = await store.act({ type: 'notify', webhook: url.trim() }); if (r?.ok) setUrl(''); }}>Save webhook<//>
      ${on && html`<${Btn} small=${true} kind="ghost" tip="Stops the notifications and forgets the webhook." onClick=${() => store.act({ type: 'notify', webhook: '' })}>Turn off<//>`}</div>
  </div>`;
}

function IdentityPanel({ store, me }) {
  const [editing, setEditing] = useState(false);
  const owner = me.role === 'owner';
  const ident = airlineIdent(me);
  const pub = (store.game.airlines || []).find((a) => a.id === me.id) || me, rec = { ...pub, name: me.name, foundedT: pub.foundedT ?? me.foundedT };
  const nHist = historyOf(rec).length;
  return html`<${Panel} title="Airline identity" actions=${html`<${Trophies} airline=${rec} max=${3} />${owner && html`<${Btn} small=${true} tip="Change the ICAO code, the radio callsign and the livery: colours, tail design and symbol, fuselage paint. Free; the 2-character code is fixed." tipPos="left" onClick=${() => setEditing(true)}>Edit identity<//>`}`}>
    <div class="row nowrap">
      <${TailFin} airline=${me} size=${48} />
      <div style="min-width:0">
        <div class="big strong ellipsis">${me.name}</div>
        <div class="mono dim" data-tip=${tipText('Identity', ['IATA code', me.code], ['ICAO code', me.icao || 'not set'], ['Radio callsign', me.callsign || 'not set'], { note: 'The top bar’s IATA | ICAO switch chooses which codes the game shows you.' })}>${ident || '—'}</div>
      </div>
      <span class="spacer"></span>
      <${LiveryPlane} airline=${me} model=${flagshipOf(me)} width=${190} tip=${tipText('Your livery', 'The airline’s paint on the type it flies most.', owner ? { note: 'Edit identity changes the colours, the tail and the fuselage paint.' } : null)} />
    </div>
    <p class="muted small mt-2">IATA code · ICAO code · radio callsign${!me.icao || !me.callsign ? `. No ${[!me.icao && 'ICAO code', !me.callsign && 'callsign'].filter(Boolean).join(' or ')} has been set yet` : ''}. ${owner ? 'As the owner you can change the ICAO code, the callsign and the livery (colours, tail and fuselage paint).' : 'Only the owner can change the airline’s identity.'}</p>
    ${nHist > 1 && html`<h4 class="mt-3 mb-2">Company history</h4><${CompanyHistory} airline=${rec} limit=${6} />`}
    ${editing && owner && html`<${IdentityModal} store=${store} me=${me} onClose=${() => setEditing(false)} />`}
  <//>`;
}

function Room({ store }) {
  const st = store.game, g = st.game, me = st.me;
  const live = (st.airlines || []).filter((a) => !a.dead);
  const setRole = (m, role) => store.act({ type: 'member', user: m.user, role });
  const kick = async (m) => { if (await confirmDialog({ title: `Remove ${m.name}?`, text: `${m.name} will no longer be able to give orders for ${me.name}.`, confirmLabel: 'Remove', danger: true })) store.act({ type: 'member', user: m.user, kick: true }); };
  return html`<div class="grid">
    <div class="c7 stack">
      <${Chat} store=${store} />
      <${Panel} title="Airlines in this game" sub=${plural('airline', live.length)} flush=${true}>
        <${DataTable} rows=${st.airlines || []} activeKey=${me?.id} sortable=${false} empty="Nobody has founded an airline yet."
          columns=${[
            { key: 'name', label: 'Airline', render: (a) => html`<${AirlineTag} airline=${a} code=${true} link=${true} />` },
            { key: 'members', label: 'Run by', render: (a) => (a.members || []).length ? (a.members || []).map((m, i) => html`<span key=${i}>${i ? ', ' : ''}${m.name}${m.role !== 'owner' ? html` <span class="muted">(${(ROLE[m.role] || m.role).toLowerCase()})</span>` : ''}</span>`) : html`<span class="muted">Nobody (caretaker)</span>` },
            { key: 'status', label: 'Status', render: (a) => (a.dead ? html`<${Badge} kind="bad">Liquidated<//>` : a.away ? html`<${Badge} tip=${gloss('away')}>Away<//>` : a.ready ? html`<${Badge} kind="ok" tip=${gloss('ready')}>Ready<//>` : html`<span class="muted">Active</span>`) },
          ]} />
      <//>
    </div>
    <div class="c5 stack">
      <${Panel} title=${g.name} sub=${`${yearOf(g.t0)}–${yearOf(g.tEnd)}`}>
        <dl class="dl">
          <dt>Date</dt><dd>${g.date}${g.phase === 'lobby' ? ' (founding phase)' : ''}</dd>
          <dt data-tip=${gloss('deadline')}>Months advance</dt><dd>${g.settings.turnMode === 'clock' ? `Every ${g.settings.tickMinutes} min of real time` : g.settings.anyoneEndsTurn ? 'When anyone ends the month' : 'When the host ends the month'}</dd>
          ${g.settings.turnMode === 'clock' && html`<dt>Next month in</dt><dd>${g.paused ? 'Clock paused' : g.nextTickAt ? html`<${Countdown} to=${g.nextTickAt} />` : 'Not started'}</dd>`}
          <dt data-tip=${gloss('window')}>Decision window</dt><dd>${plural('month', g.window)}${g.settings.turnMode === 'clock' ? ` (${realTimeFor(g.window, { ...g, nextTickAt: null, paused: false })})` : ''}</dd>
          <dt data-tip=${tipText('World events', (EVENT_MODES.find((e) => e.value === g.settings.eventMode)?.label || ''), 'Regulation and technology follow the real calendar in every mode; this setting only decides the shocks.', { note: 'Chosen when the game was created; it cannot be changed.' })}>World events</dt><dd>${(EVENT_MODES.find((e) => e.value === g.settings.eventMode)?.label || g.settings.eventMode).split(' — ')[0]}</dd>
          <dt data-tip="Whether new airlines may be founded after the first month. They start as startups at half the weakest survivor’s stake index and can score at most 5 points in their first decade.">Late joiners</dt><dd>${g.settings.lateJoin ? 'Allowed (as startups)' : 'Closed'}</dd>
          <dt data-tip="With the guard on, a trade worth less than half or more than double its appraised counter-value waits for the host’s approval.">Trade approval</dt><dd>${g.settings.tradeGuard ? 'Host reviews lopsided deals' : 'Off'}</dd>
          <dt data-tip=${gloss('docket')}>Next docket closes</dt><dd>${deadlineLabel(g.docketNext, g, { inclusive: true })}</dd>
        </dl>
        <div class="row mt-3"><${CopyCode} code=${g.code} label="Game code" /><span class="muted small">Share it so others can join this game.</span></div>
      <//>
      ${me && html`<${IdentityPanel} store=${store} me=${me} />`}
      ${me && html`<${Panel} title=${`${me.name} — management`} flush=${true} actions=${html`<${CopyCode} code=${me.invite} label="Invite code" />`}>
        <${DataTable} rows=${me.members || []} rowKey="user" sortable=${false} roomy=${true}
          columns=${[
            { key: 'name', label: 'Member', render: (m) => html`<span class="strong">${m.name}</span>${m.name === store.user?.name ? html` <span class="muted">(you)</span>` : ''}` },
            { key: 'role', label: 'Role', tip: tipText('Roles', ['Owner', 'everything, plus shares, identity, members'], ['Manager', 'every order except those'], ['Observer', 'looks, gives no orders']), render: (m) => (me.role === 'owner' && m.role !== 'owner' ? html`<div style="width:120px"><${Select} small=${true} value=${m.role} options=${[{ value: 'manager', label: 'Manager' }, { value: 'observer', label: 'Observer' }]} onChange=${(r) => setRole(m, r)} aria-label=${`Role of ${m.name}`} /></div>` : ROLE[m.role] || m.role) },
            me.role === 'owner' && { key: 'act', label: '', align: 'right', render: (m) => (m.role !== 'owner' ? html`<${Btn} small=${true} kind="danger" tip=${tipText('Remove from the airline', `${m.name} can no longer look at or give orders for ${me.name}.`, { note: 'You are asked to confirm.' })} tipPos="left" onClick=${() => kick(m)}>Remove<//>` : '') },
          ]} />
        <p class="muted small" style="padding:8px 12px">Give the invite code to a friend: on the founding page they choose “join an existing airline”. Managers can do everything except <${Term} id="issue">issue shares<//> and manage members; observers can only look.</p>
        <div class="row" style="padding:0 12px 12px"><${Toggle} label="Holiday mode" checked=${!!me.holiday} onChange=${(on) => store.act({ type: 'holiday', on })} tip=${gloss('holiday', gloss('chief').split('\n')[1])} />
          ${g.settings.earlyAdvance && g.phase !== 'lobby' && html`<${Toggle} label="Ready for the next month" checked=${!!me.ready} onChange=${(on) => store.act({ type: 'ready', on }, { quiet: true })} tip=${gloss('ready')} />`}
          ${g.settings.earlyAdvance && g.phase === 'lobby' && html`<span class="muted small">“Ready” is not counted during the founding phase: it opens once the first month has run.</span>`}</div>
        <${AirlineWebhook} store=${store} me=${me} />
      <//>`}
      ${!me && html`<${Panel}><${EmptyState} title="You have no airline in this game" text="Found one, or join a friend's with an invite code." action=${html`<${Btn} kind="primary" onClick=${() => go('found')}>Found an airline<//>`} /><//>`}
      <${Panel} title="Display" sub="Your own view of the game">
        <${Field} label="Codes" group=${true} hint="Show airports and airlines by IATA codes (STL, GW) or ICAO codes (KSTL, GWA). Saved in this browser only; the same switch is in the top bar.">
          <${CodeToggle} small=${false} tipPos="top" />
        <//>
      <//>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
function Host({ store }) {
  const st = store.game, g = st.game, s = g.settings;
  const [f, setF] = useState({ turnMode: s.turnMode, tickMinutes: s.tickMinutes, window: s.window, earlyAdvance: !!s.earlyAdvance, anyoneEndsTurn: !!s.anyoneEndsTurn, lateJoin: !!s.lateJoin, tradeGuard: !!s.tradeGuard, discord: '' });
  const [rewT, setRewT] = useState(null);
  const up = (p) => setF((x) => ({ ...x, ...p }));
  if (!g.isHost) return html`<${Panel}><${EmptyState} title="Host tools" text="Only the host of this game can start, pause or change its settings." /><//>`;
  const clock = s.turnMode === 'clock';
  const dirty = f.turnMode !== s.turnMode || f.tickMinutes !== s.tickMinutes || (f.window || null) !== (s.window || null) || ['earlyAdvance', 'anyoneEndsTurn', 'lateJoin', 'tradeGuard'].some((k) => f[k] !== !!s[k]) || f.discord.trim() !== '';
  const save = async () => {
    const settings = { turnMode: f.turnMode, tickMinutes: f.tickMinutes, window: f.window || null, earlyAdvance: f.earlyAdvance, anyoneEndsTurn: f.anyoneEndsTurn, lateJoin: f.lateJoin, tradeGuard: f.tradeGuard };
    if (f.discord.trim()) settings.discord = f.discord.trim() === '-' ? null : f.discord.trim();
    const r = await store.hostOp('settings', { settings });
    if (r.ok) { up({ discord: '' }); store.refresh(); }
  };
  const advance = async (n) => { if (store.ending || !(await confirmAdvance(n))) return; await store.hostOp('endTurn', { n }); }; // one month: no dialog; several: always
  const januaries = []; for (let t = g.t0; t < g.t; t++) if (monthOf(t) === 0) januaries.push(t);
  const rewind = async () => { if (rewT == null) return; if (await confirmDialog({ title: `Rewind to ${dateOf(rewT)}?`, text: `Everything every airline did after that January is lost${(() => { const late = (store.game?.airlines || []).filter((a) => !a.dead && a.foundedT > rewT).map((a) => a.name); return late.length ? `, and ${late.length === 1 ? 'one airline' : `${late.length} airlines`} founded since then will be removed: ${late.join(', ')}` : ''; })()}. Anyone who joined after it will have to found again. The clock is paused afterwards.`, confirmLabel: 'Rewind the game', danger: true })) store.hostOp('rewind', { t: rewT, confirmLost: true }); };
  const del = async () => { if (await confirmDialog({ title: `Delete ${g.name}?`, text: 'The game and every airline in it are removed for everyone. This cannot be undone.', confirmLabel: 'Delete game', danger: true })) store.hostOp('delete'); };
  const review = (st.trades || []).filter((x) => x.status === 'review');
  const waiting = g.phase === 'lobby' && !g.nextTickAt && !g.paused;
  return html`<div class="grid">
    <${Panel} class="c6" title="The calendar" sub=${`${g.date} · ${MODE_LABEL[s.turnMode]}`}>
      <div class="col loose">
        <div class="row">
          ${g.over ? html`<${Badge}>Campaign over<//>` : clock ? (g.paused ? html`<${Badge} kind="warn">Clock paused<//>` : waiting ? html`<${Badge} kind="accent">Founding phase: clock not started<//>` : html`<span>Next month in <b><${Countdown} to=${g.nextTickAt} /></b></span>`) : html`<span class="dim">No clock: months pass when ${s.anyoneEndsTurn ? 'anyone' : 'you'} press${s.anyoneEndsTurn ? 'es' : ''} End month.</span>`}
          ${g.lastTurnMs != null && html`<span class="muted small">last month took ${num(g.lastTurnMs)} ms to run</span>`}
        </div>
        ${!g.over && html`<div class="row">
          ${clock && waiting && html`<${Btn} kind="primary" tip=${tipText('Start the clock', `Ends the founding phase. The first month runs ${realTimeFor(1, { ...g, nextTickAt: null })} from now, then one every ${s.tickMinutes} minutes.`, { note: 'You can pause at any time. Airlines founded afterwards are late joiners.' })} onClick=${() => store.hostOp('start')}>Start the clock<//>`}
          ${clock && !waiting && !g.paused && html`<${Btn} tip="Stop the countdown for everyone. Orders can still be given; no month runs until you resume." onClick=${() => store.hostOp('pause')}>Pause<//>`}
          ${clock && g.paused && html`<${Btn} kind="primary" tip="Restart the countdown to the next month." onClick=${() => store.hostOp('resume')}>Resume<//>`}
          <span class="btn-group"><${Btn} disabled=${!!store.ending} tip=${store.ending ? tipText(null, { warn: 'A month is running.' }) : gloss('endMonth', 'As host you can run a month at any time, in either mode.')} onClick=${() => advance(1)}>Advance 1 month<//><${Btn} disabled=${!!store.ending} aria-label="Advance 3 months" tip=${store.ending ? tipText(null, { warn: 'A month is running.' }) : 'Run 3 months in a row. Deputies act for every airline; you are asked to confirm.'} onClick=${() => advance(3)}>3<//><${Btn} disabled=${!!store.ending} aria-label="Advance 12 months" tip=${store.ending ? tipText(null, { warn: 'A month is running.' }) : 'Run 12 months in a row. Deputies act for every airline; you are asked to confirm.'} onClick=${() => advance(12)}>12<//></span>
        </div>`}
        ${clock && waiting && html`<p class="muted small">Starting the clock ends the founding phase: the first month runs ${realTimeFor(1, { ...g, nextTickAt: null })} later. Airlines founded after that are late joiners.</p>`}
        ${review.length > 0 && html`<div class="banner warn"><span class="ico">!</span><div>${plural('lopsided trade', review.length)} wait${review.length === 1 ? 's' : ''} for your approval. <a href="#" onClick=${(e) => { e.preventDefault(); go('industry', 'trades'); }}>Review</a></div></div>`}
      </div>
    <//>
    <${Panel} class="c6" title="Settings" sub="Changes apply at once">
      <div class="col loose">
        <${Field} label="How months advance" group=${true}>
          <div class="row"><${PillTabs} small=${true} tabs=${[{ id: 'manual', label: 'End turn (test mode)' }, { id: 'clock', label: 'Clock' }]} value=${f.turnMode} onChange=${(v) => up({ turnMode: v })} />
            ${f.turnMode === 'clock' && html`<${NumberField} value=${f.tickMinutes} min=${1} max=${1440} unit="min" width=${110} onChange=${(v) => up({ tickMinutes: Math.round(v) })} />`}</div>
        <//>
        <div style="max-width:260px"><${NumberField} label="Decision window" value=${f.window ?? ''} min=${1} max=${24} unit="mo" placeholder=${String(f.turnMode === 'clock' ? 12 : 3)} onChange=${(v) => up({ window: v ? Math.round(v) : null })}
          hint=${`Blank = default (${f.turnMode === 'clock' ? 12 : 3} months). Sizes every deadline: docket, labor, trades, insolvency.`} /></div>
        <div class="row loose">
          <${Toggle} label="Anyone can end the month" checked=${f.anyoneEndsTurn} onChange=${(v) => up({ anyoneEndsTurn: v })} tip="End-turn mode: every airline may press End month, not only you." />
          <${Toggle} label="Advance when everyone is ready" checked=${f.earlyAdvance} onChange=${(v) => up({ earlyAdvance: v })} tip=${gloss('ready')} />
          <${Toggle} label="Allow late joiners" checked=${f.lateJoin} onChange=${(v) => up({ lateJoin: v })} tip="New airlines may be founded after the first month, as startups at half the weakest survivor’s stake index." />
          <${Toggle} label="Host approves lopsided trades" checked=${f.tradeGuard} onChange=${(v) => up({ tradeGuard: v })} tip="A trade worth less than half or more than double its appraised counter-value waits for your approval." />
        </div>
        <${TextField} label=${`Discord webhook ${s.discord ? '(one is set)' : '(none)'}`} value=${f.discord} onInput=${(v) => up({ discord: v })} placeholder="https://discord.com/api/webhooks/…" hint=${s.discord ? 'Paste a new URL to replace it, or a single dash to remove it.' : 'Posts the standings each game year.'} />
        <div><${Btn} kind="primary" disabled=${!dirty} tip=${dirty ? 'Applies at once, for everyone in the game.' : tipText(null, { warn: 'Nothing has been changed.' })} onClick=${save}>Save settings<//></div>
      </div>
    <//>
    <${Panel} class="c6" title="Rewind" sub="A snapshot is kept of every January that has been played" tip=${gloss('rewind')}>
      ${januaries.length === 0 ? html`<p class="muted">No snapshot yet: the first one is taken when the first January is played.</p>` : html`<div class="row">
        <div style="width:180px"><${Select} value=${rewT} options=${januaries.slice().reverse().map((t) => ({ value: t, label: dateOf(t) }))} placeholder="Choose a January" onChange=${setRewT} aria-label="Snapshot" /></div>
        <${Btn} kind="danger" disabled=${rewT == null} tip=${rewT == null ? tipText(null, { warn: 'Choose a January first.' }) : gloss('rewind', 'The clock is paused afterwards. You are asked to confirm.')} onClick=${rewind}>Rewind to it<//>
      </div>`}
    <//>
    <${Panel} class="c6" title="Delete this game">
      <div class="row between"><span class="dim">Removes the game for everyone.</span><${Btn} kind="danger" tip=${tipText('Delete the game', 'Removes the game and every airline in it, for every player.', { note: 'Cannot be undone; you are asked to confirm.' })} tipPos="left" onClick=${del}>Delete game<//></div>
    <//>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
function Activity({ store }) {
  const me = store.me;
  if (!me) return html`<${Panel}><${EmptyState} title="No airline yet" text="The activity log lists every order given for your airline and who gave it." /><//>`;
  const rows = (me.log || []).map((x, i) => ({ ...x, i })).reverse();
  return html`<${Panel} title="Activity log" sub="Every order given for this airline, newest first" flush=${true}>
    <${DataTable} rows=${rows} rowKey="i" maxHeight=${640} empty="No orders yet."
      columns=${[{ key: 't', label: 'Month', width: 90, format: (v) => dateOf(v) }, { key: 'who', label: 'Who', width: 140 }, { key: 'text', label: 'What', sort: false, class: 'wrap' }]} />
  <//>`;
}

// ---------------------------------------------------------------------------------------------------
function Handbook({ store }) {
  const st = store.game, S = store.staticData || {}, P = S.params || {}, L = S.limits || {}, H = S.history?.regulation || {};
  const k = st.world?.cpi || 1;                 // params are in 2020 dollars; × cpi = today's game dollars
  const $ = (x) => money(x * k);
  const y = st.game.year;
  const rm = (P.rm || []).filter((r) => r.from <= y).pop();
  const range = (key, f = (v) => v) => (L[key] ? `${f(L[key][0])}–${f(L[key][1])}` : '—');
  const pts = (P.decadePts || []).join(' · ');
  const sec = (title, body) => html`<div class="c6"><h4>${title}</h4>${body}</div>`;
  return html`<div class="col loose">
  <${Panel} title="Glossary" sub="Every term the game uses, with this game’s numbers today"><${GlossaryList} /><//>
  <${Panel} title="Handbook" sub=${`The rules that matter, with this game's numbers in ${y} dollars`}>
    <div class="grid handbook">
      ${sec('Time and deadlines', html`<ul>
        <li>One turn is one month. ${st.game.settings.turnMode === 'clock' ? `In this game a month lasts ${st.game.settings.tickMinutes} minutes of real time.` : 'In this game a month passes when End month is pressed.'}</li>
        <li>The <b>decision window</b> is ${plural('month', st.game.window)} here (default ${P.window?.clock} in clock mode, ${P.window?.manual} in end-turn mode). Nothing contested resolves faster: docket lots, labor defaults, trade offers and the road from insolvency to bankruptcy all take one window.</li>
        <li>Orders take effect when the month runs; being online at a particular minute earns nothing.</li>
      </ul>`)}
      ${sec('Winning', html`<ul>
        <li>Your <b>stake index</b> is the founders' share of what the airline is worth, 100 at founding — so a startup and a trunk are judged on what they made of what they were given.</li>
        <li>Each decade (to 1990, 2000, 2010, 2020 and the end) awards points twice: once ranked by index growth in the decade, once by the stake at its end. Places score ${pts}, half for each ranking.</li>
        <li>Issuing shares raises cash but dilutes the founders' stake.</li>
      </ul>`)}
      ${sec('Aircraft timetables', html`<ul>
        <li>Every aircraft flies its own chain of airports from a base and back. A daily pattern must fit in 24 hours; if it does not, the aircraft does not fly and says why.</li>
        <li>Minimum turn times you may schedule: narrowbody ${range('turnNB')} min, widebody ${range('turnWB')} min. The aircraft itself needs ${S.techTurn?.NB} / ${S.techTurn?.WB} min, and ${S.techTurn?.long} min after flights over five hours. Short turns fly more but cost punctuality.</li>
        <li>Keep an idle aircraft of each family: when one goes in for maintenance a spare of its type or a sister type covers it, otherwise its flights are cancelled that month.</li>
        <li>A heavy check costs about ${pct(P.heavyCheckPct, 1)} of the aircraft's new price; a new cabin layout ${pct(P.reconfigPct, 1)}; a hush kit ${pct(P.hushkitPct)}. Each extra aircraft family costs ${$(P.familyFixed)} a month in training and spares.</li>
      </ul>`)}
      ${sec('Stations, hubs and banks', html`<ul>
        <li>An ordinary station costs ${$(P.station?.fixed)} a month, a focus city ${$(P.focus?.fixed)}, a hub ${$(P.hub?.fixed)} plus ${$(P.hub?.perDep)} per daily departure.</li>
        <li>Passengers connect when the layover is at least ${P.mct?.hub} min at a hub (${P.mct?.focus} at a focus city) and at most ${P.maxWait?.hub} min (${P.maxWait?.focus}). Banks line arrivals up before departures; departures leave about ${P.bankDepOffset} min after a bank's arrival time.</li>
        <li>Gates are only counted where they are scarce: about ${$(P.gateRent)} per gate a month times the airport's cost level. A lounge seat costs ${$(P.loungeSeat)} a month.</li>
      </ul>`)}
      ${sec('Demand and fares', html`<ul>
        <li>Fares are multipliers of a reference fare for the distance. Business travellers are less sensitive to price (weight ${P.fareBeta?.biz}) than leisure travellers (${P.fareBeta?.leis}), and care more about frequency (${P.freqBeta?.biz} vs ${P.freqBeta?.leis}).</li>
        <li>A connection is worth less than a nonstop: penalty ${P.connPenalty?.biz} for business, ${P.connPenalty?.leis} for leisure.</li>
        <li>Revenue management improves with the era: in ${y} flights fill to about ${pct(rm?.lf)} before demand is turned away.</li>
        <li>The <b>Rest of Industry</b> flies every market you do not dominate. It leaves slowly as you carry the traffic and returns quickly if you leave or price too high.</li>
      </ul>`)}
      ${sec('Policies you can set', html`<ul>
        <li>Fare restrictions ${range('restrict', (v) => pct(v))}, price position ${range('pricePos', (v) => pct(v))} of the reference fare (pricing deputy).</li>
        <li>Meals on flights longer than a threshold you choose (from ${L.mealHrs?.[0]} hours up, or never), cabin crew ${range('crew')} per 50 seats, entertainment level ${range('ife')}.</li>
        <li>Bag fee $${range('bagFee')} (2020 dollars), maintenance spend ${range('maintPct', (v) => pct(v))} of the manufacturer's programme, loyalty programme up to ${pct(L.ffpPct?.[1] ?? 0, 1)} of ticket revenue, fuel hedging up to ${pct(L.hedgePct?.[1] ?? 0)}.</li>
      </ul>`)}
      ${sec('Regional partners', html`<ul>
        <li>Partners fly small aircraft for you on routes touching a hub or focus city: 19 seats up to ${P.regionalStage?.[19]} mi, 34 up to ${P.regionalStage?.[34]}, 50-seat turboprops ${P.regionalStage?.[50]}, 76-seat ${P.regionalStage?.[76]}; regional jets reach ${num(P.regionalStage?.jet50)} mi (50 seats) and ${num(P.regionalStage?.jet76)} mi (76).</li>
        <li>Unionised pilots limit it through the scope clause: ${(S.scope || []).map((s, i) => `level ${i}: ${s.label.toLowerCase()}`).join('; ')}.</li>
      </ul>`)}
      ${sec('Dates worth knowing', html`<ul>
        <li>US fares fully free from ${H.usFareFreedom?.slice(0, 4)}; Canada deregulates in ${H.caDeregulation?.slice(0, 4)}; the US–Canada border opens in ${H.transborderOpen?.slice(0, 4)}.</li>
        <li>Twin-engine ocean crossings: 120 minutes from ${H.etops120}, 180 from ${H.etops180}. Noisy Stage 2 jets are banned in the US from ${H.stage3DeadlineUS?.slice(0, 4)} and in Canada from ${H.stage3DeadlineCA?.slice(0, 4)} unless hush-kitted.</li>
        <li>Frequent-flyer programmes from ${String(H.ffpFrom || "").slice(0, 4)}, co-brand cards from ${H.cobrandFrom}, fuel hedging from ${H.hedgingFrom}, alliances from ${H.allianceFrom} (dues ${$(P.allianceDues)} a month).</li>
        <li>Premium cabins: ${(S.premiumGens || []).filter(Boolean).map((p) => `${p.label.toLowerCase()} (${p.from})`).join(', ')}.</li>
      </ul>`)}
    </div>
  <//>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------
export default function Game({ store, args }) {
  const st = store.game;
  if (!st) return null;
  const tabs = [{ id: 'room', label: 'Members and chat', tip: 'Chat, the airlines in this game, the game’s settings, your airline’s identity, history and members.' }, st.game.isHost && { id: 'host', label: 'Host tools', tip: 'Start, pause and advance the calendar, change the settings, rewind or delete the game.' },
    { id: 'log', label: 'Activity log', tip: 'Every order given for your airline, and who gave it.' }, { id: 'handbook', label: 'Handbook', tip: 'A searchable glossary of every term, and the rules with this game’s numbers.' }].filter(Boolean);
  const tab = tabs.some((t) => t.id === args?.[0]) ? args[0] : 'room';
  return html`<div class="col loose">
    <${Tabs} tabs=${tabs} value=${tab} onChange=${(id) => go('game', id)} />
    ${tab === 'room' && html`<${Room} store=${store} />`}
    ${tab === 'host' && html`<${Host} store=${store} />`}
    ${tab === 'log' && html`<${Activity} store=${store} />`}
    ${tab === 'handbook' && html`<${Handbook} store=${store} />`}
  </div>`;
}
