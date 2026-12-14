// Three quick tips the first time someone opens the editor. Shown again from More › Show tips.
import { h } from './dom.js';

const KEY = 'rs.tips.editor';
let seenThisVisit = false;
const seen = () => { if (seenThisVisit) return true; try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
const markSeen = () => { seenThisVisit = true; try { localStorage.setItem(KEY, '1'); } catch { /* storage blocked: once per visit */ } };

const STEPS = [
  { target: '.tl-wrap', title: 'Your timeline', text: 'Tap a clip, text or song here to change it. Drag its edges to make it longer or shorter.' },
  { target: '#toolbar', title: 'Add things', text: 'Add clips, music, text, stickers and effects with these buttons.' },
  { target: '#export-btn', title: 'Save your reel', text: 'When you\'re happy, tap Export to save the video to your phone or computer.' },
];

let open = null;
export function maybeShowTips() { if (!seen()) showTips(); }
export function showTips() {
  if (open) open.close();
  markSeen();
  let k = 0;
  const hole = h('div', { class: 'coach-hole', 'aria-hidden': 'true' });
  const count = h('p', { class: 'coach-count' }), title = h('h2', { id: 'coach-title' }), text = h('p', { class: 'coach-text' });
  const next = h('button', { type: 'button', class: 'btn primary', onClick: () => go(k + 1) });
  const skip = h('button', { type: 'button', class: 'btn ghost', text: 'Skip', onClick: () => close() });
  const card = h('div', { class: 'coach-card' }, count, title, text, h('div', { class: 'coach-actions' }, skip, next));
  const el = h('div', { class: 'coach', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'coach-title' }, hole, card);
  const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  const place = () => {
    const s = STEPS[k], t = document.querySelector(s.target), r = t ? t.getBoundingClientRect() : { left: innerWidth / 2 - 60, top: innerHeight / 2 - 30, width: 120, height: 60 };
    const pad = 6, x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad), w = Math.min(innerWidth - 8, r.width + pad * 2), hh = Math.min(innerHeight - 8, r.height + pad * 2);
    Object.assign(hole.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px' });
    const ch = card.offsetHeight || 170, below = y + hh + 12, above = y - 12 - ch;
    card.style.top = (below + ch <= innerHeight - 8 ? below : Math.max(8, above)) + 'px';
  };
  function go(i) {
    if (i >= STEPS.length) { close(); return; }
    k = i; const s = STEPS[k];
    count.textContent = `${k + 1} of ${STEPS.length}`; title.textContent = s.title; text.textContent = s.text;
    next.textContent = k === STEPS.length - 1 ? 'Got it' : 'Next';
    place(); next.focus();
  }
  function close() {
    document.removeEventListener('keydown', onKey, true); removeEventListener('resize', place);
    el.remove(); if (open && open.el === el) open = null;
  }
  document.body.appendChild(el);
  document.addEventListener('keydown', onKey, true); addEventListener('resize', place);
  open = { el, close };
  go(0);
}
