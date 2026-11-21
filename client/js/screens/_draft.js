// Auto-draft with a preview: shows what the draft would schedule (nothing changes) and applies it only when confirmed.
// The server keeps an undo for the last draft until a timetable changes or the month runs (me.draftUndo).
import { html } from '/vendor/preact.mjs';
import { api, toast, apCode, num, plural } from '../lib.js';
import { confirmDialog } from '../ui.js';

let busy = false;
export async function draftFlow(store, hub) {
  if (busy) return null;
  busy = true;
  try {
    let pv;
    try { pv = await api.gpost('action', { type: 'draft', hub, preview: true }); } catch (e) { toast(e.message || 'The draft could not be previewed.', 'err'); return null; }
    const p = pv?.preview;
    if (!p || !p.routes?.length) { toast(pv?.message || pv?.error || 'No idle aircraft could be put to work from there.', 'warn'); return null; }
    const flights = p.routes.reduce((s, r) => s + r.daily, 0);
    const idleN = (p.idle || []).reduce((s, i) => s + i.n, 0);
    const yes = await confirmDialog({
      title: `Auto-draft from ${apCode(hub)}: preview`, confirmLabel: `Draft ${plural('route', p.routes.length)}`, cancelLabel: 'Not now',
      text: html`<span>
        <span class="strong">${plural('route', p.routes.length)}, ${num(flights)} daily round trips, ${plural('aircraft', p.aircraft, 'aircraft')} put to work.</span> Nothing has changed yet.
        <span class="table-wrap" style="display:block;max-height:320px;overflow:auto;margin-top:10px">
          <table class="dt"><thead><tr><th>Route</th><th class="r">Miles</th><th class="r">Daily</th><th>Aircraft</th></tr></thead>
          <tbody>${p.routes.map((r) => html`<tr key=${r.b}><td><span class="code">${apCode(r.a)}–${apCode(r.b)}</span></td><td class="r">${num(r.d)}</td><td class="r">${num(r.daily)}×</td><td>${r.types.map((t) => `${t.daily > 1 || r.types.length > 1 ? t.daily + '× ' : ''}${t.name}`).join(', ')}</td></tr>`)}</tbody></table>
        </span>
        ${idleN > 0 && html`<span class="banner warn" style="display:flex;margin-top:10px"><span class="ico">!</span><span>${plural('aircraft', idleN, 'aircraft')} would stay idle (${p.idle.map((i) => `${i.n} ${i.name}`).join(', ')}): nothing from ${apCode(hub)} fills them yet. Try a second hub, schedule them by hand, or lease them out or sell them.</span></span>`}
        <span class="muted small" style="display:block;margin-top:10px">Flights still need slots, rights and gates like any others. You can undo the whole draft until you change a timetable or the month runs; after that, edit or clear any aircraft’s day on Network.</span>
      </span>`,
    });
    if (!yes) return null;
    return await store.act({ type: 'draft', hub });
  } finally { busy = false; }
}
export const undoDraft = (store) => store.act({ type: 'draftUndo' });
