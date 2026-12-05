// Bravo Airways v2 — shared UI components (Preact + htm, no build step). See client/README.md for props.
import { html, useState, useEffect, useLayoutEffect, useMemo, useRef } from '/vendor/preact.mjs';
import { toast, subscribeToasts, dismissToast, money, num, pct, airports, aircraftTypes, airport, aircraft, airlineById, countdown, useNow,
  useCodeMode, setCodeMode, apCode, apCodeAlt, airlineCode, airlineIdent, airportLabel, dateOf, moneyFx, moneySym, href, getStore } from './lib.js';

export { toast };

/** join class names, skipping falsy ones */
export const cx = (...a) => a.filter(Boolean).join(' ');

// =====================================================================================================
// rich tooltip — the ONE mouseover mechanism of the app
// =====================================================================================================
// Any element with `data-tip="…"` or a native `title="…"` gets the same fast, themed tooltip, drawn in a fixed layer on <body>
// (never clipped by a scrolling table or panel), shown on hover and on keyboard focus, at most 320px wide.
// The text is plain, with four optional line prefixes — build it with tip():
//   "# Title"        a bold title line            "label<TAB>value"   a row of a small two-column table
//   "! Warning"      a warning (why a button is disabled)      "~ Note"   a muted footnote (what a click does, where a number comes from)
// Every component prop that already took a tooltip (Btn tip, KpiTile tip, Badge tip, Toggle tip, column title, tab title, MenuBtn item tip,
// Code tip, plain title= in a screen) goes through it; nothing has to be migrated by hand.
/**
 * tip(title, ...parts) → tooltip text. A part is a string (one line), a [label, value] pair (a table row; skipped when the value is null),
 * { warn: text }, { note: text }, or null / false (skipped): tip('Load factor', 'Seats sold ÷ seats flown.', ['Ceiling this year', '74%'], { note: 'Click for routes' })
 */
export function tip(title, ...parts) {
  const out = title ? ['# ' + title] : [];
  for (const p of parts) {
    if (p == null || p === false || p === '') continue;
    if (Array.isArray(p)) { if (p[1] != null && p[1] !== false && p[1] !== '') out.push(`${p[0]}\t${p[1]}`); }
    else if (typeof p === 'object') { if (p.warn) out.push('! ' + p.warn); if (p.note) out.push('~ ' + p.note); }
    else out.push(String(p));
  }
  return out.join('\n');
}
const TIP_SEL = '[data-tip], [title]', TIP_ID = 'ba2-tip', TIP_ACTS = 'button, a, input, select, textarea, label, summary, [role="tab"], [role="button"]';
const tipS = { box: null, owner: null, stash: null, obs: null, timer: 0, poll: 0, auto: 0, lastHide: 0, mute: null, described: false, pt: null, byFocus: false };
function tipBox() {
  if (!tipS.box) { const b = document.createElement('div'); b.className = 'tip-pop'; b.id = TIP_ID; b.setAttribute('role', 'tooltip'); document.body.appendChild(b); tipS.box = b; }
  return tipS.box;
}
function tipFill(box, text) {
  box.textContent = '';
  let grid = null;
  const add = (cls, s, into = box) => { const d = document.createElement(into === box ? 'div' : 'span'); d.className = cls; d.textContent = s; into.appendChild(d); return d; };
  for (const raw of String(text).split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) { grid = null; continue; }
    if (line.includes('\t')) { if (!grid) grid = add('tip-grid', ''); const i = line.indexOf('\t'); add('k', line.slice(0, i), grid); add('v', line.slice(i + 1).replace(/\t/g, ' '), grid); continue; }
    grid = null;
    const m = /^([#!~]) (.*)$/.exec(line);
    add(m ? { '#': 'tip-t', '!': 'tip-w', '~': 'tip-n' }[m[1]] : 'tip-l', m ? m[2] : line);
  }
}
function tipPlace(box, r, pos, pt) {
  const vw = window.innerWidth, vh = window.innerHeight, bw = box.offsetWidth, bh = box.offsetHeight, gap = 8, near = !!pt && (r.width > 280 || r.height > 110);
  const cxm = near && r.width > 280 ? Math.max(r.left, Math.min(r.right, pt.x)) : r.left + r.width / 2;
  let left = pos === 'left' ? r.right - bw : pos === 'right' ? r.left : cxm - bw / 2;
  left = Math.max(8, Math.min(left, vw - bw - 8));
  const below = near && r.height > 110 ? pt.y + 20 : r.bottom + gap, above = near && r.height > 110 ? pt.y - bh - 12 : r.top - bh - gap;
  const fitsB = below + bh <= vh - 8, fitsA = above >= 8;
  const top = pos === 'top' ? (fitsA ? above : fitsB ? below : 8) : fitsB ? below : fitsA ? above : Math.max(8, vh - bh - 8);
  box.style.left = Math.round(left) + 'px'; box.style.top = Math.round(top) + 'px';
}
function tipTextOf(el) { return (el.getAttribute('data-tip') || '').trim() ? el.getAttribute('data-tip') : tipS.owner === el && tipS.stash != null ? tipS.stash : el.getAttribute('title') || ''; }
/** the innermost element at or above `node` that carries tooltip text */
function tipTarget(node) {
  let el = node && node.nodeType === 1 ? node : node?.parentElement;
  for (el = el?.closest?.(TIP_SEL); el; el = el.parentElement?.closest?.(TIP_SEL)) if (tipTextOf(el).trim()) return el;
  return null;
}
function tipDraw() {
  const el = tipS.owner; if (!el) return;
  const text = tipTextOf(el);
  if (!text.trim()) { hideTip(); return; }
  const box = tipBox(); tipFill(box, text); box.classList.add('on'); tipPlace(box, el.getBoundingClientRect(), el.getAttribute('data-tip-pos'), tipS.pt);
}
function tipOpen(el) {
  if (!el.isConnected) return;
  tipClose();
  tipS.owner = el;
  // a native title would pop up as well: set it aside while ours is showing, put it back afterwards; the observer follows re-renders in between
  const t = el.getAttribute('title');
  if (t) { tipS.stash = t; el.removeAttribute('title'); }
  if (typeof MutationObserver !== 'undefined') {
    tipS.obs = new MutationObserver(() => {
      if (tipS.owner !== el) return;
      if (el.hasAttribute('title')) { const now = el.getAttribute('title'); tipS.stash = now || null; el.removeAttribute('title'); tipS.obs.takeRecords(); }
      else tipS.stash = null; // the app removed the title while we held it: nothing to restore
      tipDraw();
    });
    tipS.obs.observe(el, { attributes: true, attributeFilter: ['title', 'data-tip'] });
  }
  if (!el.hasAttribute('aria-describedby')) { el.setAttribute('aria-describedby', TIP_ID); tipS.described = true; }
  tipDraw();
  tipS.poll = setInterval(() => { if (!tipS.owner || !tipS.owner.isConnected || !tipS.owner.getClientRects().length) hideTip(); }, 400);
}
function tipClose() {
  clearTimeout(tipS.timer); clearInterval(tipS.poll); clearTimeout(tipS.auto);
  const el = tipS.owner;
  if (tipS.obs) { tipS.obs.disconnect(); tipS.obs = null; }
  if (el) {
    if (tipS.stash != null && el.isConnected && !el.hasAttribute('title')) el.setAttribute('title', tipS.stash);
    if (tipS.described && el.getAttribute('aria-describedby') === TIP_ID) el.removeAttribute('aria-describedby');
    tipS.lastHide = Date.now();
  }
  tipS.owner = null; tipS.stash = null; tipS.described = false; tipS.byFocus = false;
  if (tipS.box) tipS.box.classList.remove('on');
}
/** hide the tooltip (also the one opened with showTip) */
export function hideTip() { tipClose(); tipS.pt = null; }
/**
 * showTip(text, at): show the tooltip for something that is not an element — a canvas object, a chart mark. `at` is { x, y } in client
 * coordinates (the pointer) or a DOMRect. Call hideTip() when the pointer leaves. Text format as in tip().
 */
export function showTip(text, at) {
  if (typeof document === 'undefined') return;
  tipClose();
  if (!text || !at) return;
  const box = tipBox(); tipFill(box, text); box.classList.add('on');
  const r = at.width != null ? at : { left: at.x, right: at.x, top: at.y, bottom: at.y + 14, width: 0, height: 0 };
  tipPlace(box, r, at.pos, null);
}
if (typeof document !== 'undefined' && !window.__ba2Tip) {
  window.__ba2Tip = true;
  document.addEventListener('pointerover', (e) => {
    const el = tipTarget(e.target);
    if (el === tipS.owner && el) { tipS.pt = { x: e.clientX, y: e.clientY }; return; }
    if (tipS.owner && tipS.byFocus && !tipS.owner.contains(e.target)) hideTip(); // opened from the keyboard, and the mouse has gone elsewhere
    if (!el || el === tipS.mute) return;
    const touch = e.pointerType === 'touch';
    if (touch && el.closest(TIP_ACTS)) return; // a tap on a control acts; only passive things explain themselves on touch
    clearTimeout(tipS.timer);
    const pt = { x: e.clientX, y: e.clientY };
    if (tipS.owner) tipClose();
    tipS.timer = setTimeout(() => { tipS.pt = pt; tipOpen(el); if (touch) tipS.auto = setTimeout(hideTip, 4500); }, touch || Date.now() - tipS.lastHide < 500 ? 30 : 220);
  }, true);
  document.addEventListener('pointerout', (e) => {
    const to = e.relatedTarget;
    if (tipS.mute && !(to && tipS.mute.contains(to))) tipS.mute = null;
    if (e.pointerType === 'touch') return;
    if (tipS.owner) { if (!(to && tipS.owner.contains(to))) hideTip(); }
    else if (!(to && tipTarget(to) === tipTarget(e.target))) clearTimeout(tipS.timer);
  }, true);
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' && tipS.owner && tipS.owner.contains(e.target)) return;
    const el = tipTarget(e.target);
    hideTip(); tipS.mute = e.pointerType === 'touch' ? null : el; // a click dismisses the tip until the pointer has left the element
  }, true);
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (!t?.matches?.(':focus-visible') || !t.matches(TIP_SEL) || !tipTextOf(t).trim()) return;
    if (t.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea, select')) return; // typing is not asking
    tipS.pt = null; tipOpen(t); tipS.byFocus = true;
  });
  document.addEventListener('focusout', (e) => { if (tipS.owner === e.target) hideTip(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && tipS.owner) hideTip(); }, true);
  window.addEventListener('scroll', () => { if (tipS.owner || tipS.box?.classList.contains('on')) hideTip(); clearTimeout(tipS.timer); }, true);
  window.addEventListener('blur', hideTip);
}

// =====================================================================================================
// layout
// =====================================================================================================
/** Panel: bordered surface with an optional header. props: title, sub, actions (vnode, right side), flush (no body padding), class, tip (an ⓘ beside the title: what the panel shows and how to read it) */
export function Panel({ title, sub, actions, flush, children, class: cls, bodyClass, tip: help, ...rest }) {
  return html`<section class=${cx('panel', cls)} ...${rest}>
    ${(title || actions) && html`<header class="panel-head">${title && html`<h3>${title}</h3>`}${help && html`<${Info} tip=${help} />`}${sub && html`<span class="sub">${sub}</span>`}<span class="spacer"></span>${actions}</header>`}
    <div class=${cx('panel-body', flush && 'flush', bodyClass)}>${children}</div>
  </section>`;
}

/** EmptyState: centred message for empty lists. props: title, text, action (vnode), glyph */
export function EmptyState({ title, text, action, glyph = '—', children }) {
  return html`<div class="empty"><div class="glyph" aria-hidden="true">${glyph}</div>${title && html`<div class="t">${title}</div>`}${text && html`<div>${text}</div>`}${children}${action}</div>`;
}

/** Spinner: small inline busy indicator */
export const Spinner = () => html`<span class="spinner" role="status" aria-label="Loading"></span>`;

// =====================================================================================================
// buttons, tabs
// =====================================================================================================
/** Btn: button. props: kind 'primary'|'accent'|'danger'|'ghost', small, icon (square), busy, disabled, tip (tooltip), onClick (may return a promise: shows busy until settled) */
export function Btn({ kind, small, icon, busy, disabled, tip, tipPos, onClick, children, class: cls, type = 'button', ...rest }) {
  const [working, setWorking] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const isBusy = busy || working;
  const click = (e) => {
    if (disabled || isBusy) { e.preventDefault(); return; }
    const r = onClick?.(e);
    if (r && typeof r.then === 'function') { setWorking(true); r.then(() => {}, () => {}).then(() => { if (alive.current) setWorking(false); }); }
  };
  return html`<button type=${type} class=${cx('btn', kind, small && 'sm', icon && 'icon', isBusy && 'busy', cls)} disabled=${!!disabled} aria-busy=${isBusy ? 'true' : undefined}
    data-tip=${tip || undefined} data-tip-pos=${tipPos} onClick=${click} ...${rest}>${isBusy && html`<span class="spinner"></span>`}${children}</button>`;
}

function TabList({ tabs = [], value, onChange, cls, label }) {
  return html`<div class=${cls} role="tablist" aria-label=${label}>
    ${tabs.filter(Boolean).map((t) => { const tab = typeof t === 'string' ? { id: t, label: t } : t; return html`<button type="button" role="tab" key=${tab.id} aria-selected=${String(tab.id === value)} disabled=${!!tab.disabled} data-tip=${tab.tip || tab.title || undefined}
      onClick=${() => onChange?.(tab.id)}>${tab.label}${tab.badge != null && tab.badge !== 0 && tab.badge !== '' && html`<span class=${cx('badge count', tab.badgeKind || 'accent')}>${tab.badge}</span>`}</button>`; })}
  </div>`;
}
/** PillTabs: pill-style tab bar. props: tabs [{id,label,badge?,badgeKind?,disabled?}] (or strings), value, onChange(id), small */
export const PillTabs = ({ small, class: cls, ...p }) => html`<${TabList} ...${p} cls=${cx('pilltabs', small && 'sm', cls)} />`;
/** Tabs: underlined tab bar for sections inside a screen. Same props as PillTabs. */
export const Tabs = ({ class: cls, ...p }) => html`<${TabList} ...${p} cls=${cx('tabs', cls)} />`;

// =====================================================================================================
// form controls
// =====================================================================================================
/** Field: label + control + hint/error. props: label, hint, error, inline, group (true when the children are buttons rather than one input), right (vnode on the label line), tip (an ⓘ beside the label) */
export function Field({ label, hint, error, inline, group, right, tip: help, children, class: cls, style }) {
  const Tag = group ? 'div' : 'label';
  return html`<${Tag} class=${cx('field', inline && 'inline', cls)} style=${style} role=${group ? 'group' : undefined} aria-label=${group ? label : undefined}>
    ${label != null && html`<span class="label"><span>${label}${help && html` <${Info} tip=${help} />`}</span>${right}</span>`}
    ${children}
    ${error ? html`<span class="err" role="alert">${error}</span>` : hint && html`<span class="hint">${hint}</span>`}
  <//>`;
}

/** TextField: labelled text input. props: label, value, onInput(text), placeholder, mono, small, maxLength, type, hint, error, onEnter */
export function TextField({ label, value, onInput, onEnter, hint, error, mono, small, class: cls, right, tip: help, ...rest }) {
  const input = html`<input class=${cx('input', mono && 'mono', small && 'sm')} value=${value ?? ''} onInput=${(e) => onInput?.(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter') onEnter?.(e.target.value); }} ...${rest} />`;
  return label == null && !hint && !error ? input : html`<${Field} label=${label} hint=${hint} error=${error} class=${cls} right=${right} tip=${help}>${input}<//>`;
}

/** NumberField: numeric input. props: label, value, onChange(n) (live, valid numbers only), onCommit(n) (blur/Enter, clamped), unit (suffix), prefix, min, max, step, digits, hint, error, small, disabled, width */
export function NumberField(props) {
  const k = moneyFx(), isMoney = k !== 1 && (props.prefix === '$' || /\$/.test(String(props.unit || '')));
  if (!isMoney) return html`<${NumberFieldRaw} ...${props} />`;
  // the value is US dollars; the player sees and types their own currency
  const up = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? v : Number(v) * k), sym = moneySym();
  const big = Math.abs(Number(props.value) || 0) * k >= 1000 || (props.step || 1) >= 100;
  return html`<${NumberFieldRaw} ...${props} value=${up(props.value)} min=${up(props.min)} max=${up(props.max)} step=${(props.step || 1) * (big ? 1 : k)} digits=${props.digits ?? (big ? 0 : 2)}
    prefix=${props.prefix === '$' ? sym : props.prefix} unit=${props.unit ? String(props.unit).split('$').join(sym) : props.unit}
    onChange=${props.onChange && ((v) => props.onChange(v / k))} onCommit=${props.onCommit && ((v) => props.onCommit(v / k))} />`;
}
function NumberFieldRaw({ label, value, onChange, onCommit, unit, prefix, min, max, step = 1, digits, hint, error, small, disabled, width, placeholder, class: cls, right, tip: help }) {
  const show = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? '' : digits != null ? Number(v).toFixed(digits) : String(v));
  const [text, setText] = useState(show(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(show(value)); }, [value, digits]);
  const parse = (s) => { const n = Number(String(s).replace(/,/g, '')); return s === '' || !Number.isFinite(n) ? null : n; };
  const fit = (n) => { let v = n; if (min != null && v < min) v = min; if (max != null && v > max) v = max; return v; };
  const commit = () => {
    const n = parse(text);
    if (n == null) { setText(show(value)); return; }
    const v = fit(n);
    setText(show(v));
    if (v !== Number(value)) onChange?.(v);
    onCommit?.(v);
  };
  const input = html`<span class=${cx('with-unit', prefix && 'pre')} style=${width ? { width: typeof width === 'number' ? width + 'px' : width } : null} data-tip=${label == null && help ? help : undefined}>
    <input class=${cx('input', small && 'sm')} type="text" inputmode="decimal" value=${text} disabled=${!!disabled} placeholder=${placeholder}
      onFocus=${(e) => { focused.current = true; e.target.select(); }}
      onBlur=${() => { focused.current = false; commit(); }}
      onInput=${(e) => { setText(e.target.value); const n = parse(e.target.value); if (n != null && (min == null || n >= min) && (max == null || n <= max)) onChange?.(n); }}
      onKeyDown=${(e) => {
        if (e.key === 'Enter') { commit(); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const cur = parse(text) ?? Number(value) ?? 0; const v = fit(Math.round((cur + (e.key === 'ArrowUp' ? step : -step)) * 1e6) / 1e6); setText(show(v)); onChange?.(v); }
      }} />
    ${(unit || prefix) && html`<span class="unit">${prefix || unit}</span>`}
  </span>`;
  return label == null && !hint && !error ? input : html`<${Field} label=${label} hint=${hint} error=${error} class=${cls} right=${right} tip=${help}>${input}<//>`;
}

/** SliderField: range slider that shows its value live and commits on release. props: label, value, min, max, step, format(v), onCommit(v), onInput(v)?, hint, disabled, ticks ([lo, hi] captions) */
export function SliderField({ label, value, min = 0, max = 1, step = 0.01, format = (v) => String(v), onCommit, onInput, hint, disabled, ticks, class: cls, tip: help }) {
  const [v, setV] = useState(Number(value) || 0);
  const dragging = useRef(false);
  useEffect(() => { if (!dragging.current) setV(Number(value) || 0); }, [value]);
  const fill = max > min ? ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100 : 0;
  return html`<${Field} label=${label} hint=${hint} tip=${help} class=${cx('slider', cls)} right=${html`<span class="value">${format(v)}</span>`}>
    <input type="range" min=${min} max=${max} step=${step} value=${v} disabled=${!!disabled} style=${{ '--fill': fill + '%' }}
      onPointerDown=${() => { dragging.current = true; }}
      onInput=${(e) => { const n = Number(e.target.value); setV(n); onInput?.(n); }}
      onChange=${(e) => { dragging.current = false; const n = Number(e.target.value); setV(n); if (n !== Number(value)) onCommit?.(n); }}
      onPointerUp=${() => { dragging.current = false; }} onBlur=${() => { dragging.current = false; }} />
    ${ticks && html`<span class="ticks"><span>${ticks[0]}</span><span>${ticks[1]}</span></span>`}
  <//>`;
}

/** Select: native select. props: label, value, options [{value,label,disabled?}] or strings, onChange(value — the original option value, not a string), small, disabled, hint */
export function Select({ label, value, options = [], onChange, small, disabled, hint, error, class: cls, placeholder, tip: help, ...rest }) {
  const opts = options.filter((o) => o != null).map((o) => (typeof o === 'object' ? o : { value: o, label: String(o) }));
  const sel = html`<select class=${cx('select', small && 'sm')} disabled=${!!disabled} value=${value == null ? '' : String(value)}
    onChange=${(e) => { const o = opts.find((x) => String(x.value) === e.target.value); onChange?.(o ? o.value : null); }} ...${rest}>
    ${placeholder != null && html`<option value="" disabled=${true}>${placeholder}</option>`}
    ${opts.map((o) => html`<option key=${String(o.value)} value=${String(o.value)} disabled=${!!o.disabled} selected=${String(o.value) === String(value ?? '')}>${o.label ?? o.value}</option>`)}
  </select>`;
  return label == null && !hint && !error ? (help ? html`<span data-tip=${help} style="display:inline-flex;max-width:100%">${sel}</span>` : sel) : html`<${Field} label=${label} hint=${hint} error=${error} class=${cls} tip=${help}>${sel}<//>`;
}

/** Toggle: on/off switch. props: label, checked, onChange(bool), disabled, tip */
export function Toggle({ label, checked, onChange, disabled, tip, class: cls }) {
  return html`<label class=${cx('toggle', disabled && 'disabled', cls)} data-tip=${tip || undefined}>
    <input type="checkbox" checked=${!!checked} disabled=${!!disabled} onChange=${(e) => onChange?.(e.target.checked)} />
    <span class="track" aria-hidden="true"></span>${label != null && html`<span>${label}</span>`}
  </label>`;
}

/** Popover: floating box anchored under (or above) an element; closes on outside click or Escape. props: anchor (ref), open, onClose, align 'left'|'right', class, width */
export function Popover({ anchor, open, onClose, align = 'left', children, class: cls = 'popover', width, matchWidth }) {
  const box = useRef(null);
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    if (!open) { setPos(null); return undefined; }
    const place = () => {
      const a = anchor?.current, b = box.current; if (!a || !b) return;
      const r = a.getBoundingClientRect(), bw = b.offsetWidth, bh = b.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
      let left = align === 'right' ? r.right - bw : r.left;
      left = Math.max(8, Math.min(left, vw - bw - 8));
      const below = r.bottom + 4, above = r.top - bh - 4;
      const top = below + bh > vh - 8 && above > 8 ? above : below;
      setPos({ left, top, minWidth: matchWidth ? r.width : undefined });
    };
    place();
    const down = (e) => { if (box.current?.contains(e.target) || anchor?.current?.contains(e.target)) return; onClose?.(); };
    const key = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('scroll', place, true); window.addEventListener('resize', place);
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open, align, matchWidth]);
  if (!open) return null;
  return html`<div ref=${box} class=${cls} style=${{ left: (pos?.left ?? -9999) + 'px', top: (pos?.top ?? -9999) + 'px', minWidth: pos?.minWidth ? pos.minWidth + 'px' : undefined, width: width ? width + 'px' : undefined, visibility: pos ? 'visible' : 'hidden' }}>${children}</div>`;
}

/** MenuBtn: button that opens a small menu. props: label, items [{label, onClick, disabled?, tip?}], kind, small, tip, disabled */
export function MenuBtn({ label, items = [], kind, small, tip, disabled, icon, align = 'left' }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  return html`<span ref=${ref} style="display:inline-flex">
    <${Btn} kind=${kind} small=${small} icon=${icon} disabled=${disabled} tip=${open ? undefined : tip} aria-haspopup="menu" aria-expanded=${String(open)} onClick=${() => { setOpen(!open); }}>${label}<//>
    <${Popover} anchor=${ref} open=${open} onClose=${() => setOpen(false)} align=${align}>
      <div role="menu">${items.filter(Boolean).map((it, i) => html`<button type="button" role="menuitem" class="menu-item" key=${i} disabled=${!!it.disabled} data-tip=${it.tip || undefined} data-tip-pos="right"
        onClick=${() => { setOpen(false); it.onClick?.(); }}>${it.label}</button>`)}</div>
    <//>
  </span>`;
}

/**
 * Combo: generic type-ahead. props: value, onChange(value|null), search(query) → [{value, code?, code2?, label, sub?}], display(value) → text,
 * (code2 = a dimmed secondary code, e.g. an airport's other IATA / ICAO code; Enter matches either code exactly)
 * placeholder, small, disabled, clearable, autoFocus, mono
 */
export function Combo({ value, onChange, search, display, placeholder, small, disabled, clearable, autoFocus, mono, width, keepFocus }) {
  const wrap = useRef(null), input = useRef(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const nav = useRef(false);    // the highlight was moved with the arrow keys since the query last changed
  const typed = useRef(false);  // the box holds text the user typed (set at once, before the list has re-rendered)
  const opts = useMemo(() => (open ? search?.(q.trim()) || [] : []), [open, q, search]);
  useEffect(() => { if (autoFocus) input.current?.focus(); }, []);
  useEffect(() => { setHi(0); nav.current = false; }, [q]);
  const pick = (o) => { typed.current = false; setOpen(false); setQ(''); onChange?.(o ? o.value : null); if (keepFocus && o) { if (input.current) input.current.value = ''; input.current?.focus(); } else input.current?.blur(); };
  // Enter takes the best match for what is in the box *now*: a fast typist or a paste can press Enter before the list has
  // re-rendered, so the options are worked out again from the input's own value instead of trusting the drawn (stale) list.
  const enter = (e) => {
    if (!open && !typed.current) return;
    const text = e.target.value, cur = text.trim();
    if (nav.current && text === q && opts[hi]) { e.preventDefault(); pick(opts[hi]); return; } // an option chosen with the arrow keys
    if (!cur) return;                                                                         // nothing typed: nothing to match
    const list = search?.(cur) || [];
    if (!list.length) { e.preventDefault(); return; }                                         // no match: Enter does nothing
    const s = cur.toLowerCase();
    e.preventDefault();
    const exact = (o) => String(o.code ?? o.value).toLowerCase() === s || (o.code2 != null && String(o.code2).toLowerCase() === s) || String(o.value).toLowerCase() === s;
    pick(list.find(exact) || list[0]);                                                        // exact code (of either kind) first, else the top match
  };
  const shown = open ? q : value != null && value !== '' ? display?.(value) ?? String(value) : '';
  return html`<span class="combo" ref=${wrap} style=${width ? { width: width + 'px', display: 'inline-block' } : { display: 'block' }}>
    <input ref=${input} class=${cx('input', small && 'sm', mono && 'mono')} role="combobox" aria-expanded=${String(open)} aria-autocomplete="list" autocomplete="off" spellcheck=${false}
      value=${shown} placeholder=${placeholder} disabled=${!!disabled}
      onFocus=${() => { typed.current = false; setQ(''); setHi(0); nav.current = false; setOpen(true); }}
      onBlur=${() => { typed.current = false; setOpen(false); }}
      onInput=${(e) => { typed.current = true; setQ(e.target.value); setHi(0); nav.current = false; setOpen(true); }}
      onKeyDown=${(e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) setOpen(true); else { nav.current = true; setHi((h) => Math.min(opts.length - 1, h + 1)); } }
        else if (e.key === 'ArrowUp') { e.preventDefault(); nav.current = true; setHi((h) => Math.max(0, h - 1)); }
        else if (e.key === 'Enter') enter(e);
        else if (e.key === 'Escape') { if (open) { e.stopPropagation(); setOpen(false); input.current?.blur(); } }
        else if ((e.key === 'Backspace' || e.key === 'Delete') && clearable && q === '' && value != null) { onChange?.(null); }
      }} />
    <${Popover} anchor=${wrap} open=${open && !disabled} onClose=${() => setOpen(false)} class="combo-list" matchWidth=${true}>
      <div role="listbox">
        ${opts.length === 0 && html`<div class="combo-empty">${q ? 'No match' : 'Type to search'}</div>`}
        ${opts.map((o, i) => html`<div role="option" key=${String(o.value)} class="combo-opt" aria-selected=${String(i === hi)} data-tip=${o.tip || undefined} data-tip-pos="right"
          onMouseDown=${(e) => { e.preventDefault(); pick(o); }} onMouseEnter=${() => setHi(i)}>
          ${o.code && html`<span class="code">${o.code}</span>`}${o.code2 && html`<span class="code code2">${o.code2}</span>`}<span>${o.label}</span>${o.sub && html`<span class="sub">${o.sub}</span>`}</div>`)}
      </div>
    <//>
  </span>`;
}

/** the city an airport was offered for when it matched through its metropolitan area rather than its own name ("new york" → Newark): airport id → city */
const nearCity = new Map();
function rankAirports(list, q, limit) {
  if (!q) return list.slice().sort((a, b) => (b.od || 0) - (a.od || 0)).slice(0, limit);
  const s = q.toLowerCase(), score = new Map(), area = new Map(); // area: metro → [best city-match score, the city's name]
  for (const a of list) {
    const id = (a.code || a.id).toLowerCase(), icao = (a.icao || '').toLowerCase(), city = (a.city || '').toLowerCase(), name = (a.name || '').toLowerCase();
    // IATA and ICAO codes are matched in both display modes: "stl" and "kstl" both find St. Louis
    const sc = id === s || icao === s ? 0 : id.startsWith(s) || (icao && icao.startsWith(s)) ? 1 : city.startsWith(s) ? 2 : city.includes(s) ? 3 : name.includes(s) ? 4 : (a.sub || '').toLowerCase() === s ? 5 : -1;
    if (sc < 0) continue;
    score.set(a, sc - Math.min(0.9, (a.od || 0) / 100));
    if ((sc === 2 || sc === 3) && s.length >= 3 && a.metro != null && !(area.get(a.metro)?.[0] <= sc)) area.set(a.metro, [sc, a.city]);
  }
  // a city name also finds the other airports of that city's area (Newark for "new york"): they follow the city's own airports, largest first
  nearCity.clear();
  if (area.size) for (const a of list) {
    const m = area.get(a.metro);
    if (!m || a.city === m[1]) continue;
    const sc = m[0] + 0.05 - Math.min(0.04, (a.od || 0) / 2500);
    if (!score.has(a) || score.get(a) > sc) { score.set(a, sc); nearCity.set(a.id, m[1]); }
  }
  return [...score.entries()].sort((x, y) => x[1] - y[1]).slice(0, limit).map((x) => x[0]);
}
/** airportFacts(airport) → "38 M passengers/yr · slot-controlled · gate-constrained": market size and scarcity tags from static data */
export function airportFacts(a) {
  if (!a) return '';
  return [a.od > 0 && `${num(a.od, a.od < 10 ? 1 : 0)} M passengers/yr`, a.slot && 'slot-controlled', a.con && 'gate-constrained'].filter(Boolean).join(' · ');
}
/** AirportPicker: type-ahead by IATA code, ICAO code, city or name (both codes in either display mode; the row shows the chosen code first and the other one dimmed). props: label, value (airport id), onChange(id|null), filter(airport) → bool, placeholder, small, clearable, hint, error, limit, facts (rows also show market size and slot / gate tags) */
export function AirportPicker({ label, value, onChange, filter, placeholder = 'Code or city', hint, error, limit = 14, facts, optTip, class: cls, tip: help, ...rest }) {
  const mode = useCodeMode();
  const list = useMemo(() => (filter ? airports().filter(filter) : airports()), [filter, airports().length]);
  const search = useMemo(() => (q) => rankAirports(list, q, limit).map((a) => ({ value: a.id, code: apCode(a.id), code2: apCodeAlt(a.id) || undefined, label: a.city, sub: [[a.sub, a.ctry].filter(Boolean).join(', '), nearCity.has(a.id) && `${nearCity.get(a.id)} area`, facts && airportFacts(a)].filter(Boolean).join(' · '), tip: optTip ? optTip(a.id) : undefined })), [list, limit, facts, mode, optTip]);
  const combo = html`<${Combo} value=${value} onChange=${onChange} search=${search} display=${airportLabel} placeholder=${placeholder} ...${rest} />`;
  return label == null && !hint && !error ? combo : html`<${Field} label=${label} hint=${hint} error=${error} class=${cls} tip=${help}>${combo}<//>`;
}

/** AircraftPicker: type-ahead over aircraft types. props: label, value (type id), onChange(id|null), filter(type) → bool, year (only types in production that year), models (restrict to these ids, e.g. the own fleet), placeholder, small */
export function AircraftPicker({ label, value, onChange, filter, year, models, placeholder = 'Aircraft type', hint, error, limit = 16, class: cls, tip: help, ...rest }) {
  const list = useMemo(() => {
    let l = aircraftTypes();
    if (models) { const s = new Set(models); l = l.filter((m) => s.has(m.id)); }
    if (year != null) l = l.filter((m) => year >= m.from && year <= m.to);
    if (filter) l = l.filter(filter);
    return l;
  }, [filter, year, models && models.join(','), aircraftTypes().length]);
  const search = useMemo(() => (q) => {
    const s = q.toLowerCase();
    const hit = s ? list.filter((m) => m.id.toLowerCase().includes(s) || m.name.toLowerCase().includes(s) || (m.family || '').toLowerCase().includes(s) || (m.maker || '').toLowerCase().includes(s)) : list;
    return hit.slice().sort((a, b) => a.seats - b.seats).slice(0, s ? limit : 60).map((m) => ({ value: m.id, code: m.id, label: m.name, sub: `${m.seats} seats` }));
  }, [list, limit]);
  const combo = html`<${Combo} value=${value} onChange=${onChange} search=${search} display=${(id) => aircraft(id)?.name || id} placeholder=${placeholder} ...${rest} />`;
  return label == null && !hint && !error ? combo : html`<${Field} label=${label} hint=${hint} error=${error} class=${cls} tip=${help}>${combo}<//>`;
}

// =====================================================================================================
// small display pieces
// =====================================================================================================
/** Badge: small status pill. props: kind 'ok'|'warn'|'bad'|'info'|'accent'|'solid' (default neutral), count (monospace count style), tip */
export const Badge = ({ kind, count, tip, children, class: cls }) => html`<span class=${cx('badge', kind, count && 'count', cls)} data-tip=${tip || undefined}>${children}</span>`;

/** Money: formatted dollars, red when negative (green when positive if signed). props: value, signed (force +), plain (no colour), digits→ uses money() */
export function Money({ value, signed, plain, class: cls }) {
  const v = Number(value);
  return html`<span class=${cx('num', !plain && v < 0 && 'neg', !plain && signed && v > 0 && 'pos', cls)}>${money(value, { sign: signed })}</span>`;
}

/**
 * Code: monospace code (airport, tail number, type). props: children, tip, ap (an airport id: shown in the chosen IATA / ICAO code,
 * with the city and the other code as the tooltip — `<${Code} ap=${id} />`)
 */
// link (optional) on Code, Pair and AirlineTag: the tag becomes a link — an airport to its card on the Network map, a pair to your
// route on it (or its market when you do not fly it), an airline to its profile in Industry. A click on the link does not also
// trigger the row it sits in.
const stop = (e) => e.stopPropagation();
const noteFor = (text, note) => (text ? `${text}
~ ${note}` : `~ ${note}`);
/** where a click on a route pair goes: your route when you fly it, else the market */
export function pairHref(a, b) {
  const r = (getStore()?.game?.me?.routes || []).find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
  return r ? href('routes', r.id) : href('markets', a, b);
}
export const Code = ({ children, tip, ap, class: cls, link }) => (ap != null
  ? link ? html`<a class=${cx('code linkcode', cls)} href=${href('network', ap)} onClick=${stop} data-tip=${noteFor(tip ?? apTip(ap), 'Click: its card on the Network map')}>${apCode(ap) || '—'}</a>`
    : html`<span class=${cx('code', cls)} data-tip=${(tip ?? apTip(ap)) || undefined}>${apCode(ap) || '—'}</span>`
  : html`<span class=${cx('code', cls)} data-tip=${tip || undefined}>${children}</span>`);
/** tooltip text for an airport code: "St. Louis · KSTL" (the city and the code that is not on screen) */
export const apTip = (id) => { const a = airport(id); return a ? [a.city, apCodeAlt(id)].filter(Boolean).join(' · ') : undefined; };
/** Pair: a route pair in the chosen codes, "STL–DCA" / "KSTL–KDCA". props: a, b (airport ids), sep, class */
export const Pair = ({ a, b, sep = '–', class: cls, link }) => {
  const inner = html`<span class="code">${apCode(a)}</span><span class="dash">${sep}</span><span class="code">${apCode(b)}</span>`;
  if (!link) return html`<span class=${cx('code-pair', cls)}>${inner}</span>`;
  const mine = (getStore()?.game?.me?.routes || []).some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
  return html`<a class=${cx('code-pair linkcode', cls)} href=${pairHref(a, b)} onClick=${stop} data-tip=${noteFor(`${airport(a)?.city || a} – ${airport(b)?.city || b}`, mine ? 'Click: your route' : 'Click: the market')}>${inner}</a>`;
};

/** CodeToggle: the segmented "IATA | ICAO" control for the display-code preference (per browser; ids and links stay IATA). props: small, tipPos */
export function CodeToggle({ small = true, tipPos = 'left' }) {
  const mode = useCodeMode();
  return html`<span class=${cx('pilltabs', small && 'sm')} role="group" aria-label="Display codes" data-tip="Show airports and airlines by IATA codes (STL, GW) or ICAO codes (KSTL, GWA)" data-tip-pos=${tipPos}>
    ${[['iata', 'IATA'], ['icao', 'ICAO']].map(([id, text]) => html`<button type="button" key=${id} aria-pressed=${String(mode === id)} onClick=${() => setCodeMode(id)}>${text}</button>`)}
  </span>`;
}

// ----- airline identity: a tail fin in the airline's colours -----
// A livery is the base colour (airline.color: also the airline's colour on the map and in charts) plus airline.livery:
// { pat (tail design), sym (tail symbol), c2 (trim colour), c3 (symbol and lettering colour), tag (false = no code on the fin), body (fuselage paint) }.
// Every field is optional: what is missing is drawn as before (a design fixed by the 2-character code, washed trim, the code in white or dark ink).
const FIN = 'M2.5,22 L11.5,3.6 Q12.3,2 14.2,2 H19.6 Q21.6,2 21.7,4 L22.4,22 Z';
let finSeq = 0;
const finHash = (str) => { let h = 7; for (const ch of String(str || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
const HEX6 = /^#[0-9a-f]{6}$/i;
/** true when a #rrggbb colour is light enough to need dark ink on it */
export const lightHex = (c) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim()); if (!m) return false; const n = parseInt(m[1], 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62; };
const r2 = (v) => Math.round(v * 100) / 100;
const polar = (n, r0, r1, rot = -90) => Array.from({ length: n * 2 }, (_, i) => { const a = ((rot + (i * 180) / n) * Math.PI) / 180, r = i % 2 ? r1 : r0; return `${i ? 'L' : 'M'}${r2(r * Math.cos(a))},${r2(r * Math.sin(a))}`; }).join(' ') + ' Z';
const DISC = (r) => `M${-r},0 A${r},${r} 0 1 0 ${r},0 A${r},${r} 0 1 0 ${-r},0 Z`;
/** the founding palette: twelve base colours that stay apart on the map and in charts */
export const LIVERY_COLORS = ['#d96b3a', '#2a78d6', '#199e70', '#c98500', '#d55181', '#6250d6', '#e34948', '#0e8f9e', '#7a8a2a', '#8a5a44', '#4d5d7a', '#b0b0a8'];
/** paint for trim and symbols: neutrals and metallics first, then the base palette */
export const TRIM_COLORS = ['#ffffff', '#ece5cf', '#c4c9d1', '#d9aa2b', '#15161a', '#1c2d5c', '#8c1d2c', '#0f5a3c', ...LIVERY_COLORS.slice(0, 8)];
/** tail designs, drawn in the trim colour inside the fin (24 × 24 box): id → [label, path | 'fade'] */
export const FIN_PATTERNS = {
  solid: ['Solid', ''],
  sash: ['Sash', 'M8.6,22 H12.8 L22.6,2 H18.4 Z'],
  twin: ['Twin sash', 'M6.8,22 H9.2 L19,2 H16.6 Z M11.4,22 H13.8 L23.6,2 H21.2 Z'],
  edge: ['Leading edge', 'M1,22 H6.6 L16.4,2 H10.8 Z'],
  cap: ['Cap', 'M0,0 H24 V7.4 H0 Z'],
  foot: ['Base band', 'M0,16.6 H24 V22 H0 Z'],
  bars: ['Bars', 'M0,7.2 H24 V8.9 H0 Z M0,10.6 H24 V12.3 H0 Z'],
  pins: ['Pinstripes', 'M0,5.4 H24 V6.3 H0 Z M0,7.9 H24 V8.8 H0 Z M0,10.4 H24 V11.3 H0 Z M0,12.9 H24 V13.8 H0 Z'],
  split: ['Rudder', 'M17.6,0 H24 V22 H17.6 Z'],
  rise: ['Wedge', 'M2,22 L24,9.5 V22 Z'],
  chevron: ['Chevron', 'M3,22 L14.6,10.4 L26,22 V17 L14.6,5.6 L3,17 Z'],
  rays: ['Sunburst', [6, 30, 54, 78].map((a) => { const p = (d) => `${r2(22.4 - 32 * Math.cos((d * Math.PI) / 180))},${r2(22 - 32 * Math.sin((d * Math.PI) / 180))}`; return `M22.4,22 L${p(a)} L${p(a + 12)} Z`; }).join(' ')],
  wave: ['Wave', 'M0,15 C6,9 12,17 24,10 V14.5 C12,21.5 6,13.5 0,19.5 Z'],
  sweep: ['Sweep', 'M2,22 Q15,19 20.4,2 H24 V8 Q18,22 10,22 Z'],
  fade: ['Fade', 'fade'],
  checks: ['Chequers', Array.from({ length: 30 }, (_, i) => { const r = Math.floor(i / 10), c = i % 10; return (r + c) % 2 ? '' : `M${r2(c * 2.4)},${r2(3.6 + r * 2.4)} h2.4 v2.4 h-2.4 Z`; }).join(' ')],
};
/** tail symbols, drawn in the mark colour in a unit box (−1…1): id → [label, path, 'line' when it is stroked rather than filled] */
export const FIN_SYMBOLS = {
  none: ['None', ''],
  disc: ['Disc', DISC(1)],
  ring: ['Ring', `${DISC(1)} ${DISC(0.58)}`],
  star: ['Star', polar(5, 1.05, 0.44)],
  compass: ['Compass star', polar(4, 1.08, 0.3)],
  diamond: ['Diamond', 'M0,-1.05 L0.74,0 L0,1.05 L-0.74,0 Z'],
  bird: ['Bird', 'M-1.1,-0.25 Q-0.5,-0.85 0,0 Q0.5,-0.85 1.1,-0.25 Q0.5,-0.35 0,0.7 Q-0.5,-0.35 -1.1,-0.25 Z'],
  dart: ['Paper dart', 'M-1.05,0.05 L1.05,-0.9 L0.3,0.95 L-0.05,0.3 Z'],
  sun: ['Sun', `${DISC(0.5)} ${Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a); return `M${r2(1.08 * c)},${r2(1.08 * s)} L${r2(0.66 * c - 0.17 * s)},${r2(0.66 * s + 0.17 * c)} L${r2(0.66 * c + 0.17 * s)},${r2(0.66 * s - 0.17 * c)} Z`; }).join(' ')}`],
  moon: ['Crescent', 'M0.35,-0.95 A1,1 0 1 0 0.35,0.95 A0.78,0.78 0 1 1 0.35,-0.95 Z'],
  globe: ['Globe', 'M-0.92,0 A0.92,0.92 0 1 0 0.92,0 A0.92,0.92 0 1 0 -0.92,0 Z M0,-0.92 A0.42,0.92 0 1 0 0,0.92 A0.42,0.92 0 1 0 0,-0.92 Z M-0.92,0 H0.92', 'line'],
  leaf: ['Maple leaf', 'M0,-1.08 L0.18,-0.64 L0.42,-0.76 L0.34,-0.2 L0.62,-0.46 L0.7,-0.24 L1.02,-0.3 L0.88,0.02 L1.02,0.14 L0.5,0.5 L0.56,0.7 L0.08,0.62 L0.08,1.08 L-0.08,1.08 L-0.08,0.62 L-0.56,0.7 L-0.5,0.5 L-1.02,0.14 L-0.88,0.02 L-1.02,-0.3 L-0.7,-0.24 L-0.62,-0.46 L-0.34,-0.2 L-0.42,-0.76 L-0.18,-0.64 Z'],
  bolt: ['Bolt', 'M0.3,-1.08 L-0.6,0.16 L-0.06,0.16 L-0.32,1.08 L0.6,-0.2 L0.06,-0.2 Z'],
  crown: ['Crown', 'M-0.95,0.7 V-0.55 L-0.47,0 L0,-0.78 L0.47,0 L0.95,-0.55 V0.7 Z'],
  peak: ['Peaks', 'M-1.08,0.72 L-0.32,-0.66 L0.1,0.04 L0.42,-0.34 L1.08,0.72 Z'],
  heart: ['Heart', 'M0,0.95 C-1.5,-0.1 -0.75,-1.2 0,-0.4 C0.75,-1.2 1.5,-0.1 0,0.95 Z'],
  cross: ['Cross', 'M-0.28,-0.95 H0.28 V-0.28 H0.95 V0.28 H0.28 V0.95 H-0.28 V0.28 H-0.95 V-0.28 H-0.28 Z'],
};
/** fuselage paint, for the painted aircraft (LiveryPlane in gfx.js): id → label */
export const HULL_SCHEMES = { cheat: 'Cheatline', white: 'All white', twin: 'Twin stripe', metal: 'Bare metal', full: 'Full colour', belly: 'Coloured belly', top: 'Coloured top', tail: 'Painted tail cone' };
// before liveries could be designed, the 2-character code picked one of five fins: airlines that never chose keep theirs
const LEGACY = [['solid', 'none'], ['sash', 'none'], ['cap', 'none'], ['bars', 'none'], ['solid', 'disc']];
/**
 * liveryOf(airline, { color, code, seed, livery }) → the livery as drawn: { col (base), trim, mark (symbol), ink (lettering), pat, sym, tag, body, cd (the code), hex2 (the trim colour when one was chosen),
 * halo (symbol and lettering get a keyline, because a chosen trim may run under them in their own colour) }.
 * The overrides win over the airline's record (a preview while editing); fields nobody chose fall back to the fin the code gives.
 */
export function liveryOf(airline, o = {}) {
  const lv = o.livery || airline?.livery || {};
  const col = o.color || airline?.color || 'var(--muted)', cd = String(o.code ?? airline?.code ?? '').slice(0, 2).toUpperCase();
  const [pat0, sym0] = LEGACY[finHash(o.seed ?? (cd || airline?.id)) % LEGACY.length]; // from the code: fixed at founding, so the wizard's preview is the fin you get
  const pat = FIN_PATTERNS[lv.pat] ? lv.pat : pat0, sym = FIN_SYMBOLS[lv.sym] ? lv.sym : sym0;
  const hex2 = HEX6.test(lv.c2 || '') ? lv.c2 : null, hex3 = HEX6.test(lv.c3 || '') ? lv.c3 : null;
  const light = lightHex(col), wash = light ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.3)';
  const under = hex2 && (pat === 'foot' || pat === 'rise') ? hex2 : col; // what the lettering at the foot of the fin sits on
  return { col, trim: hex2 || wash, hex2, mark: hex3 || (FIN_SYMBOLS[lv.sym] ? (light ? '#16160f' : '#ffffff') : wash), ink: hex3 || (lightHex(under) ? '#16160f' : '#ffffff'),
    halo: !!hex2 && pat !== 'solid', pat, sym, tag: lv.tag !== false, body: HULL_SCHEMES[lv.body] ? lv.body : 'cheat', cd };
}
/** the tail design of a resolved livery, in the fin's 24 × 24 box (clip it to the fin). uid: a page-unique id for the gradient */
export function finPattern(L, uid) {
  const d = FIN_PATTERNS[L.pat]?.[1];
  if (!d) return null;
  if (d === 'fade') return html`<linearGradient id=${`fade-${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0.05" stop-color=${L.trim} /><stop offset="0.85" stop-color=${L.trim} stop-opacity="0" /></linearGradient><rect x="0" y="0" width="24" height="24" fill=${`url(#fade-${uid})`} />`;
  return html`<path d=${d} fill=${L.trim} />`;
}
const keyline = (c) => (lightHex(c) ? 'rgba(10,12,16,0.6)' : 'rgba(255,255,255,0.65)');
/** the tail symbol of a resolved livery, centred on (x, y) with radius r */
export function finSymbol(L, x, y, r) {
  const s = FIN_SYMBOLS[L.sym];
  if (!s || !s[1]) return null;
  return html`<path d=${s[1]} transform=${`translate(${x},${y}) scale(${r})`} fill=${s[2] ? 'none' : L.mark} fill-rule="evenodd" stroke=${s[2] ? L.mark : L.halo ? keyline(L.mark) : undefined} stroke-width=${s[2] ? 0.2 : L.halo ? 0.16 : undefined} stroke-linejoin="round" paint-order="stroke" />`;
}
/**
 * TailFin: the airline's livery badge — a tail fin in its colours with its tail design and symbol and, from 26px up, its 2-letter code.
 * props: airline (public record or `me`: { id, code, color, livery }) or color + code + seed, livery (overrides the record: a preview), size (px, default 18), title (tooltip; none by default)
 */
export function TailFin({ airline, color, code, seed, livery, size = 18, title, class: cls }) {
  const id = useRef(0); if (!id.current) id.current = ++finSeq;
  const L = liveryOf(airline, { color, code, seed, livery });
  const clip = `fin-${id.current}`, letters = size >= 26 && L.tag && L.cd;
  return html`<svg class=${cx('fin', cls)} width=${size} height=${size} viewBox="0 0 24 24" role=${title ? 'img' : undefined} aria-label=${title ? String(title).split('\n')[0].replace(/^# /, '') : undefined} aria-hidden=${title ? undefined : 'true'} data-tip=${title || undefined} style="flex:none;display:block">
    <clipPath id=${clip}><path d=${FIN} /></clipPath>
    <path d=${FIN} fill=${L.col} />
    <g clip-path=${`url(#${clip})`}>${finPattern(L, id.current)}${letters ? finSymbol(L, 15.8, 9.4, 3.6) : finSymbol(L, 15.2, 12.6, 4.5)}</g>
    <path d=${FIN} fill="none" stroke="var(--border-strong)" stroke-width="0.8" stroke-linejoin="round" />
    ${letters && html`<text x="15.2" y="19.8" text-anchor="middle" fill=${L.ink} stroke=${L.halo ? keyline(L.ink) : undefined} stroke-width=${L.halo ? 0.9 : undefined} stroke-linejoin="round" paint-order="stroke" style="font:800 7.2px var(--mono);letter-spacing:-0.02em">${L.cd}</text>`}
  </svg>`;
}
/**
 * airlineTip(airline) → tooltip text for a rival (or your own) airline from its public record: identity, kind, hubs, size, stake index,
 * milestones and decade trophies. Null-safe for older saves without milestones / trophies / icao.
 */
export function airlineTip(a, opts = {}) {
  if (!a) return '';
  const ARCH = { trunk: 'Trunk carrier', local: 'Local-service carrier', startup: 'Startup' };
  const hubs = (a.hubs || []).map((h) => `${apCode(h.id)}${h.type === 'hub' ? '' : ' (focus)'}`).join(' · ');
  const ms = a.milestones || [], tr = a.trophies || [], lastMs = ms[ms.length - 1];
  return tip(a.name, [airlineIdent(a), ARCH[a.archetype], a.foundedT != null && Number.isFinite(a.foundedT) ? `founded ${dateOf(a.foundedT)}` : null].filter(Boolean).join(' · '),
    a.dead ? { warn: 'Liquidated' } : null,
    hubs && ['Hubs', hubs], a.fleet != null && ['Aircraft', num(a.fleet)], a.routes != null && ['Routes', num(a.routes)],
    !a.dead && a.idx != null && ['Stake index', num(a.idx)], a.pts != null && ['Decade points', num(a.pts, a.pts % 1 ? 1 : 0)],
    tr.length > 0 && ['Trophies', tr.map((x) => `${x.title} ${x.decade || ''}`.trim()).slice(-3).join(' · ')],
    ms.length > 0 && ['Milestones', `${ms.length}${lastMs ? ` · latest: ${lastMs.title}` : ''}`],
    a.away && { note: 'Away: its deputies are running it.' }, opts.note && { note: opts.note });
}

/** AirlineTag: tail-fin badge + airline name. props: id (looked up in the open game) or airline (public record), code (show the IATA / ICAO code too, per the display preference), fin (false = the old 4px colour bar), tip (false = no tooltip; default: the airline's profile) */
export function AirlineTag({ id, airline, code, fin = true, tip: help, link }) {
  const a = airline || airlineById(id);
  if (!a) return html`<span class="muted">${id || '—'}</span>`;
  const full = a.id ? airlineById(a.id) || a : a; // a row that only carries a name and colour still gets the full profile when the airline is in the game
  const inner = html`${fin ? html`<${TailFin} airline=${a} size=${16} />` : html`<span class="sw" style=${{ background: a.color }}></span>`}<span class="ellipsis">${a.name}</span>${code && airlineCode(a) && html`<span class="code muted">${airlineCode(a)}</span>`}`;
  const t = help === false ? undefined : help || airlineTip(full) || undefined;
  if (link && full.id && airlineById(full.id)) return html`<a class="airline-tag linkcode" href=${href('industry', 'standings', full.id)} onClick=${stop} data-tip=${noteFor(t, 'Click: its profile in Industry')}>${inner}</a>`;
  return html`<span class="airline-tag" data-tip=${t}>${inner}</span>`;
}

/** CopyCode: a chip that copies its code to the clipboard. props: code, label */
export function CopyCode({ code, label }) {
  if (!code) return null;
  const copy = () => { const p = navigator.clipboard?.writeText(code); if (p) p.then(() => toast(`${label || 'Code'} copied.`, 'ok'), () => toast(String(code), 'info')); else toast(String(code), 'info'); };
  return html`<button type="button" class="chip" data-tip="Copy to clipboard" onClick=${copy}>${label && html`<span class="muted">${label}</span>`}<span class="code">${code}</span></button>`;
}

/** Tooltip: wraps children with the rich hover/focus tooltip (same as putting data-tip="…" on your own element). props: text (see tip()), pos 'top'|'left'|'right', focusable (default true: a tab stop, so the keyboard can read it — pass false around something that is already focusable) */
export const Tooltip = ({ text, pos, focusable = true, children, class: cls }) => html`<span class=${cls} data-tip=${text || undefined} data-tip-pos=${pos} tabindex=${text && focusable ? 0 : undefined} style="display:inline-flex">${children}</span>`;
/** Info: a small ⓘ that explains the thing beside it on hover or focus. props: tip (text, see tip()), pos */
export const Info = ({ tip: text, pos }) => (text ? html`<span class="info-dot" tabindex="0" role="note" aria-label=${String(text).replace(/^[#!~] /gm, '').replace(/\t/g, ': ').replace(/\n/g, '. ')} data-tip=${text} data-tip-pos=${pos}>i</span>` : null);

/** Countdown: live "1:05:09" until a wall-clock timestamp (ms). props: to */
export function Countdown({ to }) { const now = useNow(1000); return html`<span class="mono num">${countdown(to, now)}</span>`; }

/** Meter: thin progress bar. props: value, max (default 1), kind 'good'|'warn'|'bad', width */
export const Meter = ({ value, max = 1, kind, width }) => html`<span class=${cx('meter', kind)} style=${{ display: 'inline-block', width: width ? width + 'px' : '100%' }} role="meter" aria-valuenow=${value} aria-valuemax=${max}><i style=${{ width: Math.max(0, Math.min(100, (value / (max || 1)) * 100)) + '%' }}></i></span>`;

/** Why: a small "why?" button that opens a breakdown list. props: items [{label, value, note?, total?}], title, label (button text), children (free content instead of items) */
export function Why({ items, title, label = 'why?', children }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  return html`<span ref=${ref} style="display:inline-flex">
    <button type="button" class="why-btn" aria-expanded=${String(open)} onClick=${(e) => { e.stopPropagation(); setOpen(!open); }}>${label}</button>
    <${Popover} anchor=${ref} open=${open} onClose=${() => setOpen(false)}>
      ${title && html`<div class="strong mb-2">${title}</div>`}
      ${items && html`<div class="why-list">${items.filter(Boolean).map((it) => html`<span class=${cx(it.total && 'total')}>${it.label}</span><span class=${cx('v', it.total && 'total', typeof it.value === 'number' && it.value < 0 && 'neg')}>${typeof it.value === 'number' ? money(it.value) : it.value}</span>${it.note && html`<span class="note">${it.note}</span>`}`)}</div>`}
      ${children}
    <//>
  </span>`;
}

// =====================================================================================================
// DataTable
// =====================================================================================================
const cmp = (a, b) => (a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : typeof a === 'string' || typeof b === 'string' ? String(a).localeCompare(String(b), undefined, { numeric: true }) : a - b);
/**
 * DataTable: dense sortable table with a sticky header.
 * props: columns [{key, label, align 'right'|'center', format(value,row), sort (false | fn(row) → value), render(row,i) → vnode, width, tip (header tooltip: what the column measures; `title` is the older name), class}],
 * rows, rowKey ('id' | fn), sortable (default true), defaultSort {key, dir:'asc'|'desc'}, onRowClick(row), activeKey (highlighted row key),
 * selectable + selected (Set of keys) + onSelect(Set) (uncontrolled if omitted), toolbar(selectedRows, clear) → vnode shown while rows are selected,
 * maxHeight (px: scrolls inside), empty (text or vnode), footer (row object rendered with the same columns), rowClass(row), roomy, pageSize (default 500),
 * groupBy(row) → key + groupHead(key, rows) → vnode (rows are shown under a header per group, sorted inside it; groupOrder: keys in order),
 * collapsed (Set of group keys) + onCollapse(Set): groups folded to their header
 */
export function DataTable({ columns = [], rows = [], rowKey = 'id', sortable = true, defaultSort, onRowClick, activeKey, selectable, selected, onSelect, toolbar, maxHeight, empty = 'Nothing to show.', footer, rowClass, roomy, pageSize = 500, groupBy, groupHead, groupOrder, collapsed, onCollapse, class: cls }) {
  const cols = columns.filter(Boolean);
  const [sort, setSort] = useState(defaultSort || null);
  const [ownSel, setOwnSel] = useState(() => new Set());
  const [all, setAll] = useState(false);
  const sel = selected || ownSel;
  const setSel = (s) => { if (!selected) setOwnSel(s); onSelect?.(s); };
  const keyOf = typeof rowKey === 'function' ? rowKey : (r, i) => r?.[rowKey] ?? i;
  const sorted = useMemo(() => {
    const list = rows || [];
    if (!sort) return list;
    const col = cols.find((c) => c.key === sort.key); if (!col) return list;
    const val = typeof col.sort === 'function' ? col.sort : (r) => r?.[col.key];
    const dir = sort.dir === 'desc' ? -1 : 1;
    return list.map((r, i) => [val(r), i, r]).sort((x, y) => { const xn = x[0] == null || x[0] === '', yn = y[0] == null || y[0] === ''; if (xn || yn) return xn && yn ? x[1] - y[1] : xn ? 1 : -1; return dir * cmp(x[0], y[0]) || x[1] - y[1]; }).map((x) => x[2]);
  }, [rows, sort, columns]);
  const shown = all || sorted.length <= pageSize ? sorted : sorted.slice(0, pageSize);
  const clickSort = (col) => {
    if (!sortable || col.sort === false) return;
    const first = (rows || []).map(typeof col.sort === 'function' ? col.sort : (r) => r?.[col.key]).find((v) => v != null);
    const natural = typeof first === 'number' ? 'desc' : 'asc';
    setSort(sort?.key !== col.key ? { key: col.key, dir: natural } : sort.dir === natural ? { key: col.key, dir: natural === 'asc' ? 'desc' : 'asc' } : null);
  };
  const keys = selectable ? shown.map(keyOf) : [];
  const nSel = selectable ? keys.filter((k) => sel.has(k)).length : 0;
  const toggle = (k) => { const s = new Set(sel); if (s.has(k)) s.delete(k); else s.add(k); setSel(s); };
  const cell = (c, r, i) => (c.render ? c.render(r, i) : c.format ? c.format(r?.[c.key], r) : r?.[c.key] ?? '—');
  const tdc = (c) => cx(c.align === 'right' && 'r', c.align === 'center' && 'c', c.class);
  const selRows = selectable && sel.size ? (rows || []).filter((r, i) => sel.has(keyOf(r, i))) : [];
  const rowEl = (r, i) => { const k = keyOf(r, i); return html`<tr key=${k} class=${cx(onRowClick && 'clickable', activeKey != null && k === activeKey && 'active', selectable && sel.has(k) && 'selected', rowClass?.(r))}
    onClick=${onRowClick ? (e) => { if (e.target.closest('button, a, input, select, label')) return; onRowClick(r); } : undefined}>
    ${selectable && html`<td class="sel"><input type="checkbox" aria-label="Select row" checked=${sel.has(k)} onChange=${() => toggle(k)} /></td>`}
    ${cols.map((c) => html`<td key=${c.key} class=${tdc(c)}>${cell(c, r, i)}</td>`)}
  </tr>`; };
  // groups: a header row per group (fold, select the group), its rows under it in the table's sort order
  const groups = groupBy ? (() => {
    const m = new Map(); shown.forEach((r, i) => { const g = groupBy(r); (m.get(g) || m.set(g, []).get(g)).push([r, i]); });
    const order = groupOrder ? groupOrder.filter((g) => m.has(g)).concat([...m.keys()].filter((g) => !groupOrder.includes(g))) : [...m.keys()];
    return order.map((g) => [g, m.get(g)]);
  })() : null;
  const fold = (g) => { const s = new Set(collapsed || []); if (s.has(g)) s.delete(g); else s.add(g); onCollapse?.(s); };
  const groupEl = ([g, list]) => { const ks = list.map(([r, i]) => keyOf(r, i)), n = ks.filter((k) => sel.has(k)).length, shut = !!collapsed?.has(g);
    return html`<tr key=${'g:' + g} class="dt-group">
      ${selectable && html`<td class="sel"><input type="checkbox" aria-label="Select the group" checked=${n === ks.length} indeterminate=${n > 0 && n < ks.length} onChange=${(e) => { const s = new Set(sel); for (const k of ks) { if (e.target.checked) s.add(k); else s.delete(k); } setSel(s); }} /></td>`}
      <td colspan=${cols.length}><button type="button" class="dt-fold" aria-expanded=${String(!shut)} onClick=${() => fold(g)}><span class="arrow" aria-hidden="true">${shut ? '▸' : '▾'}</span>${groupHead ? groupHead(g, list.map((x) => x[0])) : g}</button></td>
    </tr>${shut ? null : list.map(([r, i]) => rowEl(r, i))}`; };
  return html`<div class=${cx('dt-box', cls)}>
    ${selectable && toolbar && selRows.length > 0 && html`<div class="dt-toolbar"><b>${selRows.length} selected</b>${toolbar(selRows, () => setSel(new Set()))}<span class="spacer"></span><button type="button" class="linkbtn" onClick=${() => setSel(new Set())}>Clear</button></div>`}
    <div class="table-wrap" style=${maxHeight ? { maxHeight: maxHeight + 'px' } : null}>
      <table class=${cx('dt', roomy && 'roomy')}>
        <thead><tr>
          ${selectable && html`<th class="sel"><input type="checkbox" aria-label="Select all" checked=${keys.length > 0 && nSel === keys.length} indeterminate=${nSel > 0 && nSel < keys.length}
            onChange=${(e) => { const s = new Set(sel); for (const k of keys) { if (e.target.checked) s.add(k); else s.delete(k); } setSel(s); }} /></th>`}
          ${cols.map((c) => { const can = sortable && c.sort !== false; const on = sort?.key === c.key; return html`<th key=${c.key} class=${cx(tdc(c), can && 'sortable', (c.tip || c.title) && 'has-tip')} style=${c.width ? { width: typeof c.width === 'number' ? c.width + 'px' : c.width } : null} data-tip=${c.tip || c.title || undefined}
            aria-sort=${on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined} tabindex=${can ? 0 : undefined}
            onClick=${() => clickSort(c)} onKeyDown=${(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clickSort(c); } }}><span class="th-l">${c.label}</span>${can && html`<span class="arrow" aria-hidden="true">${on && sort.dir === 'asc' ? '▴' : '▾'}</span>`}</th>`; })}
        </tr></thead>
        <tbody>
          ${groups ? groups.map(groupEl) : shown.map(rowEl)}
        </tbody>
        ${footer && shown.length > 0 && html`<tfoot><tr>${selectable && html`<td></td>`}${cols.map((c) => html`<td key=${c.key} class=${tdc(c)}>${footer[c.key] === undefined ? '' : c.format && typeof footer[c.key] !== 'string' ? c.format(footer[c.key], footer) : footer[c.key]}</td>`)}</tr></tfoot>`}
      </table>
      ${shown.length === 0 && html`<div class="dt-empty">${empty}</div>`}
      ${shown.length < sorted.length && html`<div class="dt-empty"><button type="button" class="linkbtn" onClick=${() => setAll(true)}>Show all ${sorted.length} rows</button></div>`}
    </div>
  </div>`;
}

// =====================================================================================================
// charts (hand-rolled SVG). One y-axis per chart; colour = identity; a legend whenever there are 2+ series;
// hover readout on every chart; a table twin behind the "Table" toggle.
// =====================================================================================================
/** the eight categorical series colours in their fixed order (never cycle: a 9th series is "other") */
export const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];
export const seriesColor = (i) => SERIES[i] ?? 'var(--s-other)';
const POS = 'var(--s1)', NEG = 'var(--s8)', NEUTRAL = 'var(--s-other)';

/** Hook: measured width of a ref'd element (ResizeObserver) */
export function useSize(ref) {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return undefined;
    setW(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return w;
}
function niceTicks(lo, hi, count = 4) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1];
  if (lo === hi) { const d = Math.abs(lo) || 1; lo -= d * 0.5; hi += d * 0.5; }
  const span = hi - lo, raw = span / Math.max(1, count), mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  const a = Math.floor(lo / step + 1e-9) * step, b = Math.ceil(hi / step - 1e-9) * step, out = [];
  for (let v = a; v <= b + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12)));
  return out;
}
const clean = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const textW = (s, px = 6.1) => String(s ?? '').length * px;

/** Legend: colour keys with names. props: items [{name, color, line?, off?, value?}], onToggle(name)? */
export function Legend({ items = [], onToggle }) {
  return html`<div class="legend">${items.map((it) => html`<span class=${cx('item', it.off && 'dimmed')} key=${it.name} style=${onToggle ? { cursor: 'pointer', opacity: it.off ? 0.45 : 1 } : null}
    role=${onToggle ? 'button' : undefined} tabindex=${onToggle ? 0 : undefined} aria-pressed=${onToggle ? String(!it.off) : undefined}
    onClick=${onToggle ? () => onToggle(it.name) : undefined} onKeyDown=${onToggle ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(it.name); } } : undefined}>
    <span class=${cx('key', it.line && 'line')} style=${{ background: it.color }}></span>${it.name}${it.value != null && html`<b class="num" style="color:var(--text)">${it.value}</b>`}</span>`)}</div>`;
}

function ChartTip({ tip, width }) {
  if (!tip) return null;
  const flip = tip.x > width / 2;
  return html`<div class="chart-tip" style=${{ top: Math.max(0, tip.y) + 'px', left: flip ? undefined : tip.x + 14 + 'px', right: flip ? width - tip.x + 14 + 'px' : undefined }}>
    ${tip.title != null && html`<div class="t">${tip.title}</div>`}
    ${(tip.rows || []).map((r, i) => html`<div class="r" key=${i}>${r.color && html`<span class="k" style=${{ background: r.color }}></span>`}<b>${r.value}</b><span>${r.name}</span></div>`)}
  </div>`;
}

/** frame shared by the charts: title, legend, a Chart/Table toggle and the table twin */
function ChartFrame({ title, legend, onToggle, table, actions, children, showTable = true }) {
  const [asTable, setAsTable] = useState(false);
  const head = title || (legend && legend.length > 1) || actions || (table && showTable);
  return html`<div>
    ${head && html`<div class="chart-head">
      ${title && html`<span class="chart-title">${title}</span>`}
      ${legend && legend.length > 1 && html`<${Legend} items=${legend} onToggle=${onToggle} />`}
      <span class="spacer"></span>${actions}
      ${table && showTable && html`<button type="button" class="btn ghost sm chart-toggle" aria-pressed=${String(asTable)} onClick=${() => setAsTable(!asTable)}>${asTable ? 'Chart' : 'Table'}</button>`}
    </div>`}
    ${asTable && table ? html`<div class="table-wrap" style="max-height:320px"><table class="dt"><thead><tr>${table.cols.map((c, i) => html`<th key=${i} class=${i ? 'r' : ''}>${c}</th>`)}</tr></thead>
      <tbody>${table.rows.map((r, i) => html`<tr key=${i}>${r.map((v, j) => html`<td key=${j} class=${j ? 'r' : ''}>${v ?? '—'}</td>`)}</tr>`)}</tbody></table></div>` : children}
  </div>`;
}

/** Sparkline: tiny trend line for tiles and table cells (no axes, no hover). props: data [numbers], width, height, color, zero (draw the zero line when the data crosses it) */
export function Sparkline({ data = [], width = 84, height = 24, color = 'var(--muted)', dot = 'var(--accent)', zero = true }) {
  const pts = (data || []).map(clean);
  const vals = pts.filter((v) => v != null);
  if (vals.length < 2) return html`<svg class="spark" width=${width} height=${height} role="img" aria-label="No trend yet"><line x1="2" x2=${width - 2} y1=${height / 2} y2=${height / 2} stroke="var(--border-strong)" stroke-width="1" /></svg>`;
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1, p = 3;
  const x = (i) => p + (i / (pts.length - 1)) * (width - 2 * p), y = (v) => p + (1 - (v - lo) / span) * (height - 2 * p);
  let d = '', pen = false, last = null;
  pts.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; last = [x(i), y(v)]; });
  return html`<svg class="spark" width=${width} height=${height} role="img" aria-label=${`Trend, latest ${vals[vals.length - 1]}`}>
    ${zero && lo < 0 && hi > 0 && html`<line x1=${p} x2=${width - p} y1=${y(0)} y2=${y(0)} stroke="var(--border-strong)" stroke-width="1" />`}
    <path d=${d} fill="none" stroke=${color} stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" />
    ${last && html`<circle cx=${last[0]} cy=${last[1]} r="2.5" fill=${dot} stroke="var(--surface)" stroke-width="1.5" />`}
  </svg>`;
}

/**
 * LineChart: multi-series line chart with axes, legend (click to hide a series) and a crosshair readout.
 * props: series [{name, data:[number|null], color?, dashed?, muted?}] (all series share the x index), labels ([text] or fn(i) → text),
 * height, format(v) for the y axis and readout, title, yMin, yMax, zero (include 0), area (wash under a single series), table (default true), actions
 */
export function LineChart({ series = [], labels, height = 220, format = num, title, yMin, yMax, zero, area, table = true, actions }) {
  const ref = useRef(null), w = useSize(ref);
  const [hi, setHi] = useState(null);
  const [off, setOff] = useState(() => new Set());
  const S = useMemo(() => (series || []).filter((s) => s && Array.isArray(s.data)).map((s, i) => ({ ...s, name: s.name ?? `Series ${i + 1}`, color: s.color || (s.muted ? NEUTRAL : seriesColor(i)), data: s.data.map(clean) })), [series]);
  const vis = S.filter((s) => !off.has(s.name));
  const n = Math.max(0, ...S.map((s) => s.data.length));
  const lab = (i) => (typeof labels === 'function' ? labels(i) : labels?.[i] ?? String(i + 1));
  const all = vis.flatMap((s) => s.data).filter((v) => v != null);
  let lo = all.length ? Math.min(...all) : 0, hiV = all.length ? Math.max(...all) : 1;
  if (zero) { lo = Math.min(lo, 0); hiV = Math.max(hiV, 0); }
  if (yMin != null) lo = yMin; if (yMax != null) hiV = yMax;
  const ticks = niceTicks(lo, hiV, Math.max(2, Math.round(height / 55)));
  const y0 = yMin != null ? yMin : ticks[0], y1 = yMax != null ? yMax : ticks[ticks.length - 1];
  const m = { l: Math.max(30, Math.max(...ticks.map((t) => textW(format(t)))) + 10), r: 12, t: 8, b: 22 };
  const pw = Math.max(10, w - m.l - m.r), ph = Math.max(10, height - m.t - m.b);
  const x = (i) => m.l + (n <= 1 ? pw / 2 : (i / (n - 1)) * pw), y = (v) => m.t + (1 - (v - y0) / (y1 - y0 || 1)) * ph;
  const path = (data) => { let d = '', pen = false; data.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; }); return d; };
  const nx = Math.max(2, Math.min(n, Math.floor(pw / 78)));
  const xstep = Math.max(1, Math.ceil((n - 1) / Math.max(1, nx - 1)));
  const xt = []; for (let i = n - 1; i >= 0; i -= xstep) xt.unshift(i); // evenly spaced, always ending on the latest point
  const move = (e) => { const r = ref.current.getBoundingClientRect(); const i = n <= 1 ? 0 : Math.round(((e.clientX - r.left - m.l) / pw) * (n - 1)); setHi(Math.max(0, Math.min(n - 1, i))); };
  const tip = hi != null && n > 0 ? { x: x(hi), y: m.t, title: lab(hi), rows: vis.map((s) => ({ name: s.name, color: s.color, v: s.data[hi] })).filter((r) => r.v != null).sort((a, b) => b.v - a.v).map((r) => ({ ...r, value: format(r.v) })) } : null;
  const tbl = table && n ? { cols: ['', ...S.map((s) => s.name)], rows: Array.from({ length: n }, (_, i) => [lab(i), ...S.map((s) => (s.data[i] == null ? null : format(s.data[i])))]).reverse() } : null;
  const one = vis.length === 1 && area && vis[0].data.length > 1 && vis[0].data.every((v) => v != null) ? vis[0] : null;
  return html`<${ChartFrame} title=${title} legend=${S.map((s) => ({ name: s.name, color: s.color, line: true, off: off.has(s.name) }))} table=${tbl} actions=${actions}
    onToggle=${S.length > 1 ? (name) => { const o = new Set(off); if (o.has(name)) o.delete(name); else if (o.size < S.length - 1) o.add(name); setOff(o); } : undefined}>
    <div class="chart" ref=${ref} style=${{ height: height + 'px' }}>
      ${w > 0 && n > 0 && all.length > 0 && html`<svg width=${w} height=${height} role="img" aria-label=${title || 'Line chart'} tabindex="0"
        onPointerMove=${move} onPointerLeave=${() => setHi(null)} onBlur=${() => setHi(null)}
        onKeyDown=${(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setHi((h) => Math.max(0, Math.min(n - 1, (h ?? n - 1) + (e.key === 'ArrowRight' ? 1 : -1)))); } }}>
        ${ticks.filter((t) => t >= y0 && t <= y1).map((t) => html`<g key=${t}><line class=${t === 0 ? 'axisline' : 'gridline'} x1=${m.l} x2=${m.l + pw} y1=${Math.round(y(t)) + 0.5} y2=${Math.round(y(t)) + 0.5} /><text x=${m.l - 6} y=${y(t)} text-anchor="end" dominant-baseline="middle">${format(t)}</text></g>`)}
        ${xt.map((i, k) => html`<text key=${i} x=${x(i)} y=${height - 6} text-anchor=${i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle'}>${lab(i)}</text>`)}
        ${one && html`<path d=${`${path(one.data)}L${x(one.data.length - 1).toFixed(1)},${y(Math.max(y0, Math.min(y1, 0))).toFixed(1)}L${x(0).toFixed(1)},${y(Math.max(y0, Math.min(y1, 0))).toFixed(1)}Z`} fill=${one.color} opacity="0.1" />`}
        ${vis.map((s) => html`<path key=${s.name} class="mark" d=${path(s.data)} fill="none" stroke=${s.color} stroke-width=${s.muted ? 1.5 : 2} stroke-dasharray=${s.dashed ? '5 4' : undefined} stroke-linejoin="round" stroke-linecap="round" />`)}
        ${vis.length <= 4 && vis.map((s) => { let li = -1; for (let i = s.data.length - 1; i >= 0; i--) if (s.data[i] != null) { li = i; break; } return li < 0 || hi != null ? null : html`<circle key=${s.name} cx=${x(li)} cy=${y(s.data[li])} r="4" fill=${s.color} stroke="var(--surface)" stroke-width="2" />`; })}
        ${hi != null && html`<g><line class="cross" x1=${Math.round(x(hi)) + 0.5} x2=${Math.round(x(hi)) + 0.5} y1=${m.t} y2=${m.t + ph} />
          ${vis.map((s) => (s.data[hi] == null ? null : html`<circle key=${s.name} cx=${x(hi)} cy=${y(s.data[hi])} r="4" fill=${s.color} stroke="var(--surface)" stroke-width="2" />`))}</g>`}
        <rect class="hit" x=${m.l} y=${m.t} width=${pw} height=${ph} />
      </svg>`}
      ${(n === 0 || all.length === 0) && html`<div class="empty" style=${{ height: height + 'px', justifyContent: 'center' }}>No data yet</div>`}
      <${ChartTip} tip=${tip} width=${w} />
    </div>
  <//>`;
}

function barPath(x, y, w, h, end, r = 4) {
  if (w <= 0 || h <= 0) return '';
  if (end === 'top') { const q = Math.min(r, w / 2, h); return `M${x},${y + h}V${y + q}Q${x},${y} ${x + q},${y}H${x + w - q}Q${x + w},${y} ${x + w},${y + q}V${y + h}Z`; }
  if (end === 'bottom') { const q = Math.min(r, w / 2, h); return `M${x},${y}V${y + h - q}Q${x},${y + h} ${x + q},${y + h}H${x + w - q}Q${x + w},${y + h} ${x + w},${y + h - q}V${y}Z`; }
  if (end === 'right') { const q = Math.min(r, h / 2, w); return `M${x},${y}H${x + w - q}Q${x + w},${y} ${x + w},${y + q}V${y + h - q}Q${x + w},${y + h} ${x + w - q},${y + h}H${x}Z`; }
  const q = Math.min(r, h / 2, w); return `M${x + w},${y}H${x + q}Q${x},${y} ${x},${y + q}V${y + h - q}Q${x},${y + h} ${x + q},${y + h}H${x + w}Z`;
}

/**
 * BarChart: one series of bars; signed data diverges around zero (blue up / red down).
 * props: data [{label, value, color?, note?}], horizontal (ranked rows with labels on the left — best for names), height (vertical only),
 * format(v), title, color, colors {pos, neg}, max, table (default true), onPick(datum)
 */
export function BarChart({ data = [], horizontal, height = 200, format = num, title, color, colors, max, table = true, onPick, actions }) {
  const ref = useRef(null), w = useSize(ref);
  const [hi, setHi] = useState(null);
  const D = (data || []).filter(Boolean).map((d) => ({ ...d, value: clean(d.value) }));
  const vals = D.map((d) => d.value).filter((v) => v != null);
  const signed = vals.some((v) => v < 0);
  const cPos = colors?.pos || color || POS, cNeg = colors?.neg || (signed ? NEG : color || POS);
  const fillOf = (d) => d.color || (d.value < 0 ? cNeg : cPos);
  const tbl = table ? { cols: ['', 'Value'], rows: D.map((d) => [d.label, d.value == null ? null : format(d.value)]) } : null;
  const n = D.length;
  let body = null, tip = null, H = height;
  if (!n || !vals.length) body = html`<div class="empty" style=${{ height: (horizontal ? 80 : height) + 'px', justifyContent: 'center' }}>No data yet</div>`;
  else if (horizontal) {
    const rowH = 22, lw = Math.min(170, Math.max(40, Math.max(...D.map((d) => textW(d.label, 6.4))) + 8)), vw = Math.max(...D.map((d) => textW(format(d.value), 6.6))) + 10;
    const lo = Math.min(0, ...vals), top = Math.max(0, ...vals, max ?? 0), span = top - lo || 1;
    const pw = Math.max(10, w - lw - vw * (signed ? 2 : 1)), x0 = lw + (signed ? vw : 0);
    const X = (v) => x0 + ((v - lo) / span) * pw;
    H = n * rowH + 4;
    body = w > 0 && html`<svg width=${w} height=${H} role="img" aria-label=${title || 'Bar chart'}>
      ${signed && html`<line class="axisline" x1=${Math.round(X(0)) + 0.5} x2=${Math.round(X(0)) + 0.5} y1="0" y2=${H} />`}
      ${D.map((d, i) => { const yy = i * rowH + 2, v = d.value ?? 0, a = Math.min(X(0), X(v)), bw = Math.abs(X(v) - X(0)); return html`<g key=${i} class=${cx('mark', hi != null && hi !== i && 'dimmed')} style=${onPick ? { cursor: 'pointer' } : null}
        onPointerEnter=${() => setHi(i)} onPointerLeave=${() => setHi(null)} onClick=${onPick ? () => onPick(d) : undefined}>
        <rect class="hit" x="0" y=${yy - 2} width=${w} height=${rowH} />
        <text class="lbl" x=${lw - 8} y=${yy + (rowH - 4) / 2} text-anchor="end" dominant-baseline="middle">${String(d.label).length > 26 ? String(d.label).slice(0, 25) + '…' : d.label}</text>
        <path d=${barPath(a, yy + 1, Math.max(1, bw), rowH - 6, v < 0 ? 'left' : 'right')} fill=${fillOf(d)} />
        <text class="val" x=${v < 0 ? a - 5 : a + bw + 5} y=${yy + (rowH - 4) / 2} text-anchor=${v < 0 ? 'end' : 'start'} dominant-baseline="middle">${d.value == null ? '—' : format(d.value)}</text>
      </g>`; })}
    </svg>`;
    if (hi != null && D[hi]?.note) tip = { x: Math.min(w - 40, lw + 20), y: hi * rowH + rowH, title: D[hi].label, rows: [{ value: format(D[hi].value), name: D[hi].note, color: fillOf(D[hi]) }] };
  } else {
    const lo = Math.min(0, ...vals), top = Math.max(0, ...vals, max ?? 0);
    const ticks = niceTicks(lo, top, Math.max(2, Math.round(height / 55)));
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const m = { l: Math.max(30, Math.max(...ticks.map((t) => textW(format(t)))) + 10), r: 8, t: 14, b: 22 };
    const pw = Math.max(10, w - m.l - m.r), ph = Math.max(10, height - m.t - m.b), band = pw / n, bw = Math.max(1, Math.min(24, band - 2));
    const Y = (v) => m.t + (1 - (v - y0) / (y1 - y0 || 1)) * ph;
    const every = Math.max(1, Math.ceil((Math.max(...D.map((d) => textW(d.label))) + 10) / band));
    const capLabels = n <= 14 && band >= 38;
    body = w > 0 && html`<svg width=${w} height=${height} role="img" aria-label=${title || 'Bar chart'}>
      ${ticks.map((t) => html`<g key=${t}><line class=${t === 0 ? 'axisline' : 'gridline'} x1=${m.l} x2=${m.l + pw} y1=${Math.round(Y(t)) + 0.5} y2=${Math.round(Y(t)) + 0.5} /><text x=${m.l - 6} y=${Y(t)} text-anchor="end" dominant-baseline="middle">${format(t)}</text></g>`)}
      ${D.map((d, i) => { const v = d.value ?? 0, cxm = m.l + band * (i + 0.5), top2 = Math.min(Y(v), Y(0)), hh = Math.abs(Y(v) - Y(0)); return html`<g key=${i} class=${cx('mark', hi != null && hi !== i && 'dimmed')} style=${onPick ? { cursor: 'pointer' } : null}
        onPointerEnter=${() => setHi(i)} onPointerLeave=${() => setHi(null)} onClick=${onPick ? () => onPick(d) : undefined}>
        <rect class="hit" x=${m.l + band * i} y=${m.t} width=${band} height=${ph + m.b} />
        <path d=${barPath(cxm - bw / 2, top2, bw, Math.max(d.value == null ? 0 : 1, hh), v < 0 ? 'bottom' : 'top', Math.min(4, bw / 2))} fill=${fillOf(d)} />
        ${capLabels && d.value != null && html`<text class="val" x=${cxm} y=${v < 0 ? top2 + hh + 11 : top2 - 5} text-anchor="middle">${format(d.value)}</text>`}
        ${i % every === 0 && html`<text x=${cxm} y=${height - 6} text-anchor="middle">${d.label}</text>`}
      </g>`; })}
    </svg>`;
    if (hi != null && D[hi]) tip = { x: m.l + band * (hi + 0.5), y: m.t, title: D[hi].label, rows: [{ value: D[hi].value == null ? '—' : format(D[hi].value), name: D[hi].note || '', color: fillOf(D[hi]) }] };
  }
  return html`<${ChartFrame} title=${title} table=${tbl} actions=${actions}><div class="chart" ref=${ref} style=${{ minHeight: (horizontal ? 24 : height) + 'px' }}>${body}<${ChartTip} tip=${tip} width=${w} /></div><//>`;
}

/**
 * StackedBars: stacked columns over a shared x (e.g. cost categories by month). Positive values only.
 * props: data [{label, values:{key:number}}], keys [{key, name, color?}] (stack order, bottom first; at most 8 — fold the rest into "Other" yourself),
 * height, format(v), title, table (default true)
 */
export function StackedBars({ data = [], keys = [], height = 220, format = num, title, table = true, actions }) {
  const ref = useRef(null), w = useSize(ref);
  const [hi, setHi] = useState(null);
  const K = keys.filter(Boolean).map((k, i) => ({ ...k, name: k.name ?? k.key, color: k.color || seriesColor(i) }));
  const D = (data || []).filter(Boolean);
  const totals = D.map((d) => K.reduce((s, k) => s + Math.max(0, clean(d.values?.[k.key]) || 0), 0));
  const n = D.length, top = Math.max(0, ...totals);
  const ticks = niceTicks(0, top || 1, Math.max(2, Math.round(height / 55)));
  const y1 = ticks[ticks.length - 1];
  const m = { l: Math.max(30, Math.max(...ticks.map((t) => textW(format(t)))) + 10), r: 8, t: 8, b: 22 };
  const pw = Math.max(10, w - m.l - m.r), ph = Math.max(10, height - m.t - m.b), band = pw / Math.max(1, n), bw = Math.max(1, Math.min(24, band - 2));
  const Y = (v) => m.t + (1 - v / (y1 || 1)) * ph;
  const every = n ? Math.max(1, Math.ceil((Math.max(...D.map((d) => textW(d.label))) + 10) / band)) : 1;
  const tip = hi != null && D[hi] ? { x: m.l + band * (hi + 0.5), y: m.t, title: D[hi].label, rows: [...K.map((k) => ({ name: k.name, color: k.color, value: format(clean(D[hi].values?.[k.key]) || 0) })).reverse(), { name: 'Total', value: format(totals[hi]) }] } : null;
  const tbl = table && n ? { cols: ['', ...K.map((k) => k.name), 'Total'], rows: D.map((d, i) => [d.label, ...K.map((k) => format(clean(d.values?.[k.key]) || 0)), format(totals[i])]).reverse() } : null;
  return html`<${ChartFrame} title=${title} legend=${K.map((k) => ({ name: k.name, color: k.color }))} table=${tbl} actions=${actions}>
    <div class="chart" ref=${ref} style=${{ height: height + 'px' }}>
      ${w > 0 && n > 0 && top > 0 ? html`<svg width=${w} height=${height} role="img" aria-label=${title || 'Stacked bar chart'}>
        ${ticks.map((t) => html`<g key=${t}><line class=${t === 0 ? 'axisline' : 'gridline'} x1=${m.l} x2=${m.l + pw} y1=${Math.round(Y(t)) + 0.5} y2=${Math.round(Y(t)) + 0.5} /><text x=${m.l - 6} y=${Y(t)} text-anchor="end" dominant-baseline="middle">${format(t)}</text></g>`)}
        ${D.map((d, i) => { let acc = 0; const x = m.l + band * (i + 0.5) - bw / 2; return html`<g key=${i} class=${cx('mark', hi != null && hi !== i && 'dimmed')} onPointerEnter=${() => setHi(i)} onPointerLeave=${() => setHi(null)}>
          <rect class="hit" x=${m.l + band * i} y=${m.t} width=${band} height=${ph + m.b} />
          ${K.map((k) => { const v = Math.max(0, clean(d.values?.[k.key]) || 0); if (!v) return null; const a = Y(acc + v), b = Y(acc); acc += v; const gap = b - a > 4 && bw > 3 ? 1 : 0; return html`<rect key=${k.key} x=${x} y=${a + gap} width=${bw} height=${Math.max(0.5, b - a - 2 * gap)} fill=${k.color} />`; })}
          ${i % every === 0 && html`<text x=${m.l + band * (i + 0.5)} y=${height - 6} text-anchor="middle">${d.label}</text>`}
        </g>`; })}
      </svg>` : html`<div class="empty" style=${{ height: height + 'px', justifyContent: 'center' }}>No data yet</div>`}
      <${ChartTip} tip=${tip} width=${w} />
    </div>
  <//>`;
}

/**
 * Donut: part-to-whole at a glance (use ranked bars to compare close values). Segments beyond `maxSegments` fold into "Other".
 * props: data [{label, value, color?}], size, thickness, center (text in the hole), format(v), title, maxSegments (default 6)
 */
export function Donut({ data = [], size = 132, thickness = 16, center, sub, format = num, title, maxSegments = 6 }) {
  const [hi, setHi] = useState(null);
  let D = (data || []).filter((d) => d && clean(d.value) > 0).map((d, i) => ({ ...d, value: clean(d.value), color: d.color || seriesColor(i) }));
  if (D.length > maxSegments) { const keep = D.slice().sort((a, b) => b.value - a.value).slice(0, maxSegments - 1), ks = new Set(keep); const rest = D.filter((d) => !ks.has(d)); D = [...D.filter((d) => ks.has(d)), { label: 'Other', value: rest.reduce((s, d) => s + d.value, 0), color: NEUTRAL }]; }
  const total = D.reduce((s, d) => s + d.value, 0);
  const R = size / 2, r1 = R - 1, r0 = r1 - thickness, pad = D.length > 1 ? 0.035 : 0;
  let a = -Math.PI / 2;
  const arcs = D.map((d) => { const span = (d.value / (total || 1)) * Math.PI * 2, s = a + pad / 2, e = Math.max(s + 0.002, a + span - pad / 2); a += span; const big = e - s > Math.PI ? 1 : 0; const p = (rr, t) => `${(R + rr * Math.cos(t)).toFixed(2)},${(R + rr * Math.sin(t)).toFixed(2)}`;
    return D.length === 1 ? `M${R},${R - r1}A${r1},${r1} 0 1 1 ${R - 0.01},${R - r1}Z M${R},${R - r0}A${r0},${r0} 0 1 0 ${R + 0.01},${R - r0}Z` : `M${p(r1, s)}A${r1},${r1} 0 ${big} 1 ${p(r1, e)}L${p(r0, e)}A${r0},${r0} 0 ${big} 0 ${p(r0, s)}Z`; });
  return html`<div>
    ${title && html`<div class="chart-head"><span class="chart-title">${title}</span></div>`}
    ${total <= 0 ? html`<div class="empty">No data yet</div>` : html`<div class="row nowrap loose">
      <div class="chart" style=${{ width: size + 'px', height: size + 'px', flex: 'none' }}>
        <svg width=${size} height=${size} role="img" aria-label=${title || 'Share chart'}>
          ${arcs.map((d, i) => html`<path key=${i} class=${cx('mark', hi != null && hi !== i && 'dimmed')} d=${d} fill=${D[i].color} fill-rule="evenodd" onPointerEnter=${() => setHi(i)} onPointerLeave=${() => setHi(null)} />`)}
          <text class="val" x=${R} y=${sub ? R - 4 : R} text-anchor="middle" dominant-baseline="middle" style="font-size:15px">${hi != null ? pct(D[hi].value / total) : center ?? ''}</text>
          ${(sub || hi != null) && html`<text x=${R} y=${R + 12} text-anchor="middle" dominant-baseline="middle">${hi != null ? String(D[hi].label).slice(0, 16) : sub}</text>`}
        </svg>
      </div>
      <div class="col tight grow small">${D.map((d, i) => html`<div class=${cx('row nowrap', hi != null && hi !== i && 'muted')} key=${i} onPointerEnter=${() => setHi(i)} onPointerLeave=${() => setHi(null)}>
        <span class="dot" style=${{ background: d.color, borderRadius: '2px' }}></span><span class="ellipsis grow">${d.label}</span><span class="num strong">${format(d.value)}</span><span class="num muted" style="width:38px;text-align:right">${pct(d.value / total)}</span></div>`)}</div>
    </div>`}
  </div>`;
}

/**
 * Waterfall: how a total is built up and taken apart (revenue → costs → net), drawn as rows so long labels fit.
 * props: steps [{label, value, total? (true: a bar from zero showing the running total — value is then optional), color?, note?}], format(v), title, share (show % of the first total in the readout, default true)
 */
export function Waterfall({ steps = [], format = money, title, share = true, table = true, actions }) {
  const ref = useRef(null), w = useSize(ref);
  const [hi, setHi] = useState(null);
  let run = 0;
  const S = (steps || []).filter(Boolean).map((s) => {
    if (s.total) { const v = s.value != null ? clean(s.value) || 0 : run; run = v; return { ...s, value: v, from: 0, to: v }; }
    const v = clean(s.value) || 0, from = run; run += v; return { ...s, value: v, from, to: run };
  });
  const base = S.find((s) => s.total)?.value || 0;
  const n = S.length, rowH = 22;
  const lo = Math.min(0, ...S.map((s) => Math.min(s.from, s.to))), top = Math.max(0, ...S.map((s) => Math.max(s.from, s.to))), span = top - lo || 1;
  const lw = Math.min(150, Math.max(50, Math.max(0, ...S.map((s) => textW(s.label, 6.4))) + 10)), vw = Math.max(48, ...S.map((s) => textW(format(s.value), 6.8) + 14));
  const pw = Math.max(10, w - lw - vw), X = (v) => lw + ((v - lo) / span) * pw, H = n * rowH + 4;
  const fill = (s) => s.color || (s.total ? NEUTRAL : s.value < 0 ? NEG : POS);
  const tip = hi != null && S[hi] ? { x: Math.min(Math.max(X(Math.max(S[hi].from, S[hi].to)), lw), w - 30), y: hi * rowH + rowH - 2, title: S[hi].label, rows: [{ value: format(S[hi].value), name: [share && base ? `${pct(Math.abs(S[hi].value) / Math.abs(base), 1)} of ${S.find((s) => s.total)?.label?.toLowerCase() || 'total'}` : '', S[hi].note].filter(Boolean).join(' · '), color: fill(S[hi]) }] } : null;
  const tbl = table ? { cols: ['', 'Amount', base && share ? 'Share' : null].filter((c) => c != null), rows: S.map((s) => [s.label, format(s.value), ...(base && share ? [pct(Math.abs(s.value) / Math.abs(base), 1)] : [])]) } : null;
  return html`<${ChartFrame} title=${title} table=${tbl} actions=${actions}>
    <div class="chart" ref=${ref} style=${{ minHeight: '24px' }}>
      ${n === 0 ? html`<div class="empty">No data yet</div>` : w > 0 && html`<svg width=${w} height=${H} role="img" aria-label=${title || 'Waterfall chart'}>
        <line class="axisline" x1=${Math.round(X(0)) + 0.5} x2=${Math.round(X(0)) + 0.5} y1="0" y2=${H} />
        ${S.map((s, i) => { const yy = i * rowH + 2, a = Math.min(X(s.from), X(s.to)), bw = Math.max(1.5, Math.abs(X(s.to) - X(s.from))), next = S[i + 1]; return html`<g key=${i} class=${cx('mark', hi != null && hi !== i && 'dimmed')} onPointerEnter=${() => setHi(i)} onPointerLeave=${() => setHi(null)}>
          <rect class="hit" x="0" y=${yy - 2} width=${w} height=${rowH} />
          <text class=${s.total ? 'val' : 'lbl'} x=${lw - 8} y=${yy + (rowH - 4) / 2} text-anchor="end" dominant-baseline="middle">${s.label}</text>
          ${s.total ? html`<path d=${barPath(a, yy + 3, bw, rowH - 10, s.value < 0 ? 'left' : 'right')} fill=${fill(s)} />` : html`<rect x=${a} y=${yy + 3} width=${bw} height=${rowH - 10} rx="2" fill=${fill(s)} />`}
          ${next && !next.total && html`<line class="gridline" x1=${Math.round(X(s.to)) + 0.5} x2=${Math.round(X(s.to)) + 0.5} y1=${yy + rowH - 6} y2=${yy + rowH + 2} />`}
          <text class="val" x=${w - 2} y=${yy + (rowH - 4) / 2} text-anchor="end" dominant-baseline="middle" style=${s.value < 0 && s.total ? { fill: 'var(--bad-text)' } : null}>${format(s.value)}</text>
        </g>`; })}
      </svg>`}
      <${ChartTip} tip=${tip} width=${w} />
    </div>
  <//>`;
}

/**
 * TrendChart: a compact time trend — a few lines plus (optionally) one series of bars, all on ONE shared y-axis that includes zero — with one index marked
 * (the month the surrounding panel is showing). Use it when the measures share a unit (revenue, total cost and net profit in dollars).
 * props: lines [{name, data:[number|null], color?}], bars {name, data:[number|null], color?} (optional; drawn from zero), labels ([text] or fn(i) → text),
 * height, format(v) for the axis and readout, title, mark (index to mark: a shaded column, ringed points and its x label), onPick(i) (click, or Enter on the hovered index),
 * table (default true), actions. Colours follow SERIES order (lines first, then the bars) unless given.
 */
export function TrendChart({ lines = [], bars, labels, height = 200, format = num, title, mark, onPick, table = true, actions }) {
  const ref = useRef(null), w = useSize(ref);
  const [hi, setHi] = useState(null);
  const L = (lines || []).filter((s) => s && Array.isArray(s.data)).map((s, i) => ({ ...s, name: s.name ?? `Series ${i + 1}`, color: s.color || seriesColor(i), data: s.data.map(clean) }));
  const B = bars && Array.isArray(bars.data) ? { ...bars, name: bars.name ?? 'Bars', color: bars.color || seriesColor(L.length), data: bars.data.map(clean) } : null;
  const all = B ? [...L, B] : L;
  const n = Math.max(0, ...all.map((s) => s.data.length));
  const lab = (i) => (typeof labels === 'function' ? labels(i) : labels?.[i] ?? String(i + 1));
  const vals = all.flatMap((s) => s.data).filter((v) => v != null);
  const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals), Math.max(2, Math.round(height / 55)));
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const m = { l: Math.max(30, Math.max(...ticks.map((t) => textW(format(t)))) + 10), r: 8, t: 8, b: 22 };
  const pw = Math.max(10, w - m.l - m.r), ph = Math.max(10, height - m.t - m.b), band = pw / Math.max(1, n), bw = Math.max(1, Math.min(14, band - 2));
  const x = (i) => m.l + band * (i + 0.5), y = (v) => m.t + (1 - (v - y0) / (y1 - y0 || 1)) * ph;
  const path = (data) => { let d = '', pen = false; data.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; }); return d; };
  const lone = (data) => data.map((v, i) => (v != null && data[i - 1] == null && data[i + 1] == null ? i : -1)).filter((i) => i >= 0); // points with no neighbour to join
  const mk = mark != null && mark >= 0 && mark < n ? mark : null;
  // x labels: the two ends, and the marked index in bold (an end label gives way when the marked one would touch it)
  const xl = [];
  if (n > 0) {
    const wm = mk != null ? textW(lab(mk), 6.6) : 0, cm = mk != null ? Math.max(m.l + wm / 2, Math.min(m.l + pw - wm / 2, x(mk))) : 0;
    const a = mk != null ? cm - wm / 2 : Infinity, b = mk != null ? cm + wm / 2 : -Infinity;
    const endA = m.l + textW(lab(0), 6), startB = m.l + pw - textW(lab(n - 1), 6);
    if (mk == null ? n === 1 || endA + 8 < startB : mk !== 0 && a > endA + 8) xl.push({ i: 0, x: n === 1 && mk == null ? x(0) : m.l, anchor: n === 1 && mk == null ? 'middle' : 'start' });
    if (n > 1 && (mk == null || (mk !== n - 1 && b < startB - 8))) xl.push({ i: n - 1, x: m.l + pw, anchor: 'end' });
    if (mk != null) xl.push({ i: mk, x: cm, anchor: 'middle', on: true });
  }
  const at = (e) => { const r = ref.current.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.floor((e.clientX - r.left - m.l) / band))); };
  const tip = hi != null && n > 0 ? { x: x(hi), y: m.t, title: lab(hi), rows: all.map((s) => ({ name: s.name, color: s.color, v: s.data[hi] })).filter((r) => r.v != null).map((r) => ({ ...r, value: format(r.v) })) } : null;
  const tbl = table && n ? { cols: ['', ...all.map((s) => s.name)], rows: Array.from({ length: n }, (_, i) => [lab(i), ...all.map((s) => (s.data[i] == null ? null : format(s.data[i])))]).reverse() } : null;
  return html`<${ChartFrame} title=${title} legend=${all.map((s) => ({ name: s.name, color: s.color, line: s !== B }))} table=${tbl} actions=${actions}>
    <div class="chart" ref=${ref} style=${{ height: height + 'px' }}>
      ${w > 0 && n > 0 && vals.length > 0 && html`<svg width=${w} height=${height} role="img" aria-label=${`${title || 'Trend chart'}${mk != null ? `, ${lab(mk)} marked` : ''}`} tabindex="0" style=${onPick ? { cursor: 'pointer' } : null}
        onPointerMove=${(e) => setHi(at(e))} onPointerLeave=${() => setHi(null)} onBlur=${() => setHi(null)} onClick=${onPick ? (e) => onPick(at(e)) : undefined}
        onKeyDown=${(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setHi((h) => Math.max(0, Math.min(n - 1, (h ?? mk ?? n - 1) + (e.key === 'ArrowRight' ? 1 : -1)))); }
          else if (onPick && hi != null && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onPick(hi); }
        }}>
        ${mk != null && html`<rect x=${x(mk) - Math.max(6, band) / 2} y=${m.t} width=${Math.max(6, band)} height=${ph} fill="var(--surface-3)" />`}
        ${ticks.map((t) => html`<g key=${t}><line class=${t === 0 ? 'axisline' : 'gridline'} x1=${m.l} x2=${m.l + pw} y1=${Math.round(y(t)) + 0.5} y2=${Math.round(y(t)) + 0.5} /><text x=${m.l - 6} y=${y(t)} text-anchor="end" dominant-baseline="middle">${format(t)}</text></g>`)}
        ${xl.map((t) => html`<text key=${`${t.i}${t.on ? 'm' : ''}`} class=${t.on ? 'val' : undefined} x=${t.x} y=${height - 6} text-anchor=${t.anchor}>${lab(t.i)}</text>`)}
        ${B && B.data.map((v, i) => (v == null ? null : html`<path key=${i} class=${cx('mark', hi != null && hi !== i && 'dimmed')} d=${barPath(x(i) - bw / 2, Math.min(y(v), y(0)), bw, Math.max(1, Math.abs(y(v) - y(0))), v < 0 ? 'bottom' : 'top', Math.min(4, bw / 2))} fill=${B.color} />`))}
        ${L.map((s) => html`<g key=${s.name}><path class="mark" d=${path(s.data)} fill="none" stroke=${s.color} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
          ${lone(s.data).map((i) => html`<circle key=${i} cx=${x(i)} cy=${y(s.data[i])} r="2.5" fill=${s.color} />`)}</g>`)}
        ${mk != null && hi == null && L.map((s) => (s.data[mk] == null ? null : html`<circle key=${s.name} cx=${x(mk)} cy=${y(s.data[mk])} r="4" fill=${s.color} stroke="var(--surface)" stroke-width="2" />`))}
        ${hi != null && html`<g><line class="cross" x1=${Math.round(x(hi)) + 0.5} x2=${Math.round(x(hi)) + 0.5} y1=${m.t} y2=${m.t + ph} />
          ${L.map((s) => (s.data[hi] == null ? null : html`<circle key=${s.name} cx=${x(hi)} cy=${y(s.data[hi])} r="4" fill=${s.color} stroke="var(--surface)" stroke-width="2" />`))}</g>`}
        <rect class="hit" x=${m.l} y=${m.t} width=${pw} height=${ph + m.b} />
      </svg>`}
      ${(n === 0 || vals.length === 0) && html`<div class="empty" style=${{ height: height + 'px', justifyContent: 'center' }}>No data yet</div>`}
      <${ChartTip} tip=${tip} width=${w} />
    </div>
  <//>`;
}

/**
 * KpiTile: headline number with an optional change and 24-month sparkline.
 * props: label, value (already formatted), delta (formatted text) + trend (+1/-1/0: its direction) + goodWhen 'up'|'down' (default up) — or neutral with trend omitted,
 * sub (small caption), spark [numbers], onClick, tip (rich tooltip: what it measures, how it is calculated, what is good), right (vnode in the label row, e.g. a Why), extra (vnode under the foot, e.g. a strip)
 */
export function KpiTile({ label, value, delta, trend, goodWhen = 'up', sub, spark, onClick, tip: help, right, extra }) {
  const good = trend == null || trend === 0 ? null : (trend > 0) === (goodWhen === 'up');
  const Tag = onClick ? 'button' : 'div';
  return html`<${Tag} class=${cx('tile', help && 'has-tip')} type=${onClick ? 'button' : undefined} onClick=${onClick} data-tip=${help || undefined} tabindex=${!onClick && help ? 0 : undefined}>
    <span class="label"><span>${label}</span>${right}</span>
    <span class="value">${value ?? '—'}</span>
    <span class="foot">
      <span class="txt">${delta != null && delta !== '' && html`<span class=${cx('delta', good === true && 'good', good === false && 'badd')}>${trend > 0 ? '▲ ' : trend < 0 ? '▼ ' : ''}${delta}</span>`}${sub && html`<span class="sub">${sub}</span>`}</span>
      ${spark && html`<${Sparkline} data=${spark} width=${72} height=${26} />`}
    </span>
    ${extra}
  <//>`;
}

// =====================================================================================================
// overlays: modal, confirm, toasts
// =====================================================================================================
/** Modal: dialog over a dimmed page; Escape or a click outside closes. props: title, onClose, footer (vnode: buttons), wide, narrow, children */
export function Modal({ title, onClose, footer, wide, narrow, children }) {
  const box = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    const first = box.current?.querySelector('input:not([disabled]), select, textarea, button.primary, button.accent');
    (first || box.current)?.focus?.();
    const key = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); prev?.focus?.(); };
  }, []);
  return html`<div class="overlay" onMouseDown=${(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
    <div class=${cx('modal', wide && 'wide', narrow && 'narrow')} role="dialog" aria-modal="true" aria-label=${typeof title === 'string' ? title : undefined} ref=${box} tabindex="-1">
      <div class="modal-head"><h3>${title}</h3>${onClose && html`<button type="button" class="btn ghost sm icon" aria-label="Close" onClick=${onClose}>✕</button>`}</div>
      <div class="modal-body">${children}</div>
      ${footer && html`<div class="modal-foot">${footer}</div>`}
    </div>
  </div>`;
}

/** Confirm: yes/no dialog component. props: title, text (or children), confirmLabel, cancelLabel, danger, onConfirm, onCancel. For one-liners use `await confirmDialog({...})`. */
export function Confirm({ title = 'Are you sure?', text, children, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger, onConfirm, onCancel }) {
  return html`<${Modal} title=${title} narrow=${true} onClose=${onCancel} footer=${html`<${Btn} onClick=${onCancel}>${cancelLabel}<//><${Btn} kind=${danger ? 'danger' : 'primary'} onClick=${onConfirm}>${confirmLabel}<//>`}>
    ${text && html`<p class="dim">${text}</p>`}${children}
  <//>`;
}
let askSeq = 1, asks = [];
const askSubs = new Set();
/** confirmDialog({ title, text, confirmLabel, danger }) → Promise<boolean>. Needs <Overlays/> mounted (the shell does). */
export function confirmDialog(opts = {}) {
  return new Promise((resolve) => { asks = [...asks, { id: askSeq++, opts: typeof opts === 'string' ? { text: opts } : opts, resolve }]; askSubs.forEach((f) => f(asks)); });
}

/** confirmAdvance(n) → Promise<boolean>: the one confirmation every "advance several months" control asks (a single End month needs none). */
let advanceAsk = null;
export function confirmAdvance(n) {
  if (!(n > 1)) return Promise.resolve(true);
  if (advanceAsk) return Promise.resolve(false); // a double click: one dialog, one answer
  advanceAsk = confirmDialog({ title: `Advance ${n} months?`, text: 'Deputies will act for every airline; nothing can be undone except by a host rewind to a January snapshot.', confirmLabel: `Advance ${n} months` });
  return advanceAsk.finally(() => { advanceAsk = null; });
}

/** Toasts: renders the toast stack (bottom right). Raise one with toast(msg, kind). */
export function Toasts() {
  const [list, setList] = useState([]);
  useEffect(() => subscribeToasts(setList), []);
  return html`<div class="toasts" role="status" aria-live="polite">${list.map((t) => html`<div class=${cx('toast', t.kind)} key=${t.id}>
    <div class="body">${typeof t.msg === 'string' ? t.msg : html`${t.msg.title && html`<div class="hd">${t.msg.title}</div>`}${t.msg.text && html`<div>${t.msg.text}</div>`}${t.msg.items?.length > 0 && html`<ul>${t.msg.items.map((x, i) => html`<li key=${i}>${x}</li>`)}</ul>`}`}</div>
    <button type="button" class="x" aria-label="Dismiss" onClick=${() => dismissToast(t.id)}>✕</button>
  </div>`)}</div>`;
}

/** Overlays: mount once at the app root — the toast stack plus the host for confirmDialog(). */
export function Overlays() {
  const [list, setList] = useState(asks);
  useEffect(() => { askSubs.add(setList); return () => askSubs.delete(setList); }, []);
  const cur = list[0];
  const done = (v) => { asks = asks.filter((a) => a !== cur); askSubs.forEach((f) => f(asks)); cur.resolve(v); };
  return html`<${Toasts} />${cur && html`<${Confirm} key=${cur.id} ...${cur.opts} onConfirm=${() => done(true)} onCancel=${() => done(false)} />`}`;
}
