// Reusable controls: buttons, sliders, number fields with nudges, toggles, segmented, sheets, dialogs, toasts.
import { h, clear } from './dom.js';
import { icon } from './icons.js';
import { fmtTime, parseTime, clamp, uid } from '../util.js';

export function btn(label, { icon: ic, kind = '', onClick, title, id, small, disabled, cls = '' } = {}) {
  return h('button', { type: 'button', class: `btn ${kind} ${small ? 'small' : ''} ${cls}`.trim(), onClick, title: title || null, 'aria-label': title || null, id, disabled }, ic ? icon(ic, small ? 18 : 20) : null, label ? h('span', { text: label }) : null);
}
export function iconBtn(ic, title, onClick, { id, cls = '', active } = {}) {
  return h('button', { type: 'button', class: `icon-btn ${cls}`, title, 'aria-label': title, onClick, id, 'aria-pressed': active == null ? null : String(!!active) }, icon(ic));
}
export function tool(ic, label, onClick, { active, id, disabled, cls = '' } = {}) {
  return h('button', { type: 'button', class: 'tool' + (active ? ' on' : '') + (cls ? ' ' + cls : ''), onClick, id, disabled }, h('span', { class: 'ic', 'aria-hidden': 'true' }, icon(ic, 22)), h('span', { class: 'lbl', text: label }));
}
/** A labelled control. Single inputs get a <label>; groups of buttons get a named group (a <label> would rename every button in it). */
export function field(label, control, hint) {
  const single = control instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(control.tagName);
  return h(single ? 'label' : 'div', { class: 'field', role: single ? null : 'group', 'aria-label': single ? null : label }, h('span', { class: 'field-label', text: label }), control, hint ? h('span', { class: 'hint', text: hint }) : null);
}
export function input(value, { id, ph, type = 'text', onInput, onChange, maxlength } = {}) {
  return h('input', { id, type, value: value ?? '', placeholder: ph || null, maxlength, onInput: onInput && (e => onInput(e.target.value)), onChange: onChange && (e => onChange(e.target.value)), autocomplete: 'off' });
}
export function textarea(value, { id, ph, rows = 3, onInput, onChange } = {}) {
  return h('textarea', { id, rows, placeholder: ph || null, onInput: onInput && (e => onInput(e.target.value)), onChange: onChange && (e => onChange(e.target.value)), text: value ?? '' });
}
/** Slider row with value read-out; double-tap the value to reset. */
export function slider(label, value, { min = -100, max = 100, step = 1, fmt = v => String(Math.round(v)), onInput, onChange, def = 0, id } = {}) {
  const out = h('button', { type: 'button', class: 'slider-val', title: 'Reset', text: fmt(value) });
  const r = h('input', { type: 'range', min, max, step, value, id, 'aria-label': label });
  r.addEventListener('input', () => { out.textContent = fmt(+r.value); onInput && onInput(+r.value); });
  r.addEventListener('change', () => onChange && onChange(+r.value));
  out.addEventListener('dblclick', () => { r.value = def; out.textContent = fmt(def); onInput && onInput(def); onChange && onChange(def); });
  out.addEventListener('click', () => { if (out.dataset.t && Date.now() - out.dataset.t < 350) out.dispatchEvent(new Event('dblclick')); out.dataset.t = Date.now(); });
  return h('div', { class: 'slider' }, h('div', { class: 'slider-top' }, h('span', { text: label }), out), r);
}
/** Number field with −/+ nudges. time=true shows m:ss.ss and accepts "1:02.5" or "62.5".
 *  nudges: [[delta, label], …] (defaults to ±big and ±step). */
export function numField(label, value, { step = 0.1, big = 1, min = -Infinity, max = Infinity, time = false, unit = '', onChange, id, dec = 2, nudges = null, hint = '' } = {}) {
  const show = v => (time ? fmtTime(v, 2) : (Math.round(v * 10 ** dec) / 10 ** dec) + unit);
  const inp = h('input', { type: 'text', inputmode: 'decimal', value: show(value), id, 'aria-label': label, autocomplete: 'off' });
  let cur = value;
  const set = v => { if (!isFinite(v)) { inp.value = show(cur); return; } const nv = clamp(v, min, max); if (Math.abs(nv - cur) < 1e-9) { inp.value = show(cur); return; } cur = nv; inp.value = show(cur); onChange && onChange(cur); };
  inp.addEventListener('change', () => set(time ? parseTime(inp.value) : parseFloat(String(inp.value).replace(unit, '').replace(',', '.'))));
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); inp.dispatchEvent(new Event('change')); inp.blur(); } if (e.key === 'ArrowUp') { e.preventDefault(); set(cur + step); } if (e.key === 'ArrowDown') { e.preventDefault(); set(cur - step); } });
  inp.addEventListener('focus', () => inp.select());
  const list = nudges || (big !== step ? [[-big, '−' + big], [-step, '−' + step], [step, '+' + step], [big, '+' + big]] : [[-step, '−'], [step, '+']]);
  const nb = ([d, txt], j) => h('button', { type: 'button', class: list.length >= 4 && (j === 0 || j === list.length - 1) ? 'nudge far' : 'nudge', text: txt, 'aria-label': `${label} ${d > 0 ? 'plus' : 'minus'} ${txt.replace(/[−+]/, '')}`, onClick: () => set(cur + d) });
  const half = Math.ceil(list.length / 2);
  const el = h('div', { class: 'numfield' }, h('span', { class: 'field-label', text: label }), h('div', { class: 'numrow' }, list.slice(0, half).map((x, j) => nb(x, j)), inp, list.slice(half).map((x, j) => nb(x, j + half))), hint ? h('span', { class: 'hint', text: hint }) : null);
  el.setValue = v => { cur = v; if (document.activeElement !== inp) inp.value = show(v); };
  return el;
}
export function toggle(label, value, onChange, { id } = {}) {
  const b = h('button', { type: 'button', role: 'switch', class: 'switch', 'aria-checked': String(!!value), id, 'aria-label': label });
  b.addEventListener('click', () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(v)); onChange && onChange(v); });
  return h('div', { class: 'toggle-row' }, h('span', { text: label }), b);
}
export function segmented(options, value, onChange, { id, label } = {}) {
  const wrap = h('div', { class: 'seg', role: 'radiogroup', id, 'aria-label': label || null });
  for (const o of options) {
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(o.id === value), text: o.name, onClick: () => { for (const x of wrap.children) x.setAttribute('aria-checked', 'false'); b.setAttribute('aria-checked', 'true'); onChange && onChange(o.id); } });
    wrap.appendChild(b);
  }
  return wrap;
}
export function select(options, value, onChange, { id, label } = {}) {
  const s = h('select', { id, 'aria-label': label || null, onChange: e => onChange && onChange(e.target.value) });
  for (const o of options) {
    if (o.group) { const g = h('optgroup', { label: o.group }); for (const x of o.items) g.appendChild(h('option', { value: x.id, text: x.name, selected: x.id === value })); s.appendChild(g); }
    else s.appendChild(h('option', { value: o.id, text: o.name, selected: o.id === value }));
  }
  return s;
}
export function colorField(label, value, onChange, { id } = {}) {
  const i = h('input', { type: 'color', value: value || '#ffffff', id, 'aria-label': label });
  i.addEventListener('input', () => onChange && onChange(i.value));
  return h('label', { class: 'color-field' }, i, h('span', { text: label }));
}
export function chips(options, value, onChange, { cls = 'chip', multi = false } = {}) {
  const wrap = h('div', { class: 'chips' });
  for (const o of options) {
    const on = multi ? (value || []).includes(o.id) : o.id === value;
    wrap.appendChild(h('button', { type: 'button', class: cls, 'aria-pressed': String(on), text: o.name, title: o.title || null, onClick: () => onChange && onChange(o.id) }));
  }
  return wrap;
}

// ---------- layers ----------
let layerRoot = null;
const root = () => { if (!layerRoot) { layerRoot = h('div', { class: 'layers' }); document.body.appendChild(layerRoot); } return layerRoot; };
/** Bottom sheet on phones, side drawer on wide screens. Returns {el, body, close}. */
export function sheet(title, content, { onClose, wide = false, id, actions = null } = {}) {
  const body = h('div', { class: 'sheet-body' }, content);
  let closed = false;
  const close = () => { if (closed) return; closed = true; el.classList.add('closing'); setTimeout(() => el.remove(), 160); document.removeEventListener('keydown', esc); onClose && onClose(); };
  const esc = e => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  const el = h('div', { class: 'scrim', id, onClick: e => { if (e.target === el) close(); } },
    h('section', { class: 'sheet' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('header', { class: 'sheet-head' }, h('h2', { text: title }), actions, iconBtn('close', 'Close', close)), body));
  document.addEventListener('keydown', esc);
  root().appendChild(el);
  setTimeout(() => el.querySelector('input,textarea,select,button:not(.icon-btn)')?.focus?.({ preventScroll: true }), 50);
  return { el, body, close };
}
/** In-page replacement for confirm(): resolves true/false. */
export function confirmBox(message, { ok = 'OK', cancel = 'Cancel', danger = false, detail = '' } = {}) {
  return new Promise(res => {
    let s;
    const done = v => { res(v); s.close(); };
    s = sheet(message, h('div', { class: 'dialog' }, detail ? h('p', { class: 'mute', text: detail }) : null, h('div', { class: 'row end' }, btn(cancel, { kind: 'ghost', onClick: () => done(false) }), btn(ok, { kind: danger ? 'danger' : 'primary', onClick: () => done(true) }))), { onClose: () => res(false) });
  });
}
/** In-page replacement for prompt(). */
export function askText(title, value = '', { ok = 'Save', ph = '' } = {}) {
  return new Promise(res => {
    let s; const i = input(value, { ph });
    const done = v => { res(v); s.close(); };
    i.addEventListener('keydown', e => { if (e.key === 'Enter') done(i.value); });
    s = sheet(title, h('div', { class: 'dialog' }, i, h('div', { class: 'row end' }, btn('Cancel', { kind: 'ghost', onClick: () => done(null) }), btn(ok, { kind: 'primary', onClick: () => done(i.value) }))), { onClose: () => res(null) });
  });
}
/** Progress dialog with cancel. */
export function progressBox(title, { onCancel, note } = {}) {
  const bar = h('div', { class: 'bar-fill' }), pct = h('span', { class: 'pct', text: '0%' }), txt = h('p', { class: 'mute', text: note || '' });
  let s = null;
  s = sheet(title, h('div', { class: 'dialog' }, h('div', { class: 'progress' }, bar), h('div', { class: 'row between' }, txt, pct), onCancel ? h('div', { class: 'row end' }, btn('Cancel', { kind: 'ghost', onClick: () => { onCancel(); } })) : null), { onClose: () => onCancel && onCancel() });
  return { set(p, t) { const v = Math.round(clamp(p, 0, 1) * 100); bar.style.width = v + '%'; pct.textContent = v + '%'; if (t != null) txt.textContent = t; }, close: () => s.close(), el: s.el };
}

// ---------- toasts ----------
let toastWrap = null;
export function toast(msg, { type = 'info', fix = '', action = null, ms } = {}) {
  if (!toastWrap) { toastWrap = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(toastWrap); }
  const t = h('div', { class: `toast ${type}`, id: uid('t') },
    icon(type === 'error' || type === 'warn' ? 'warn' : type === 'ok' ? 'check' : 'info', 20),
    h('div', { class: 'toast-text' }, h('strong', { text: msg }), fix ? h('span', { text: fix }) : null),
    action ? h('button', { type: 'button', class: 'toast-act', text: action.label, onClick: () => { action.fn(); t.remove(); } }) : null,
    h('button', { type: 'button', class: 'toast-x', 'aria-label': 'Dismiss', onClick: () => t.remove() }, icon('close', 16)));
  toastWrap.appendChild(t);
  while (toastWrap.children.length > 2) toastWrap.firstChild.remove();
  setTimeout(() => t.remove(), ms ?? (type === 'error' ? 12000 : type === 'warn' ? 8000 : 3500));
  return t;
}
/** Shows a structured error {msg, fix} (or any Error) as a toast. */
export function showError(e, prefix = '') {
  if (!e) return;
  if (e.code === 'cancelled' || e.name === 'AbortError') return;
  const msg = (prefix ? prefix + ': ' : '') + (e.msg || e.message || String(e));
  toast(msg, { type: 'error', fix: e.fix || 'If this keeps happening, save your project file, then reload the page' });
}
export function empty(el, text, action) { clear(el); el.appendChild(h('div', { class: 'empty' }, h('p', { text }), action || null)); }
