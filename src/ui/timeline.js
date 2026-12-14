// Timeline: fixed centre playhead, main clips with thumbnails, overlay / caption / audio rows, trim, move, reorder, snap, zoom.
import { h, mount } from './dom.js';
import { icon } from './icons.js';
import { store, edit } from './app.js';
import * as media from '../media.js';
import { layout, duration, clipLen, audioLen, setClipLen, moveClip, curveMean, MIN_LEN } from '../model.js';
import { lanes, snapTime } from '../edits.js';
import { peaks } from '../audio.js';
import { STICKERS, FRAMES } from '../stickers.js';
import { EFFECTS } from '../fx.js';
import { fmtTime, clamp } from '../util.js';

const OV_ICON = { text: 'text', emoji: 'smile', sticker: 'sticker', gif: 'gif', image: 'image', video: 'video', frame: 'frame', effect: 'fx' };
const nameOf = (list, id) => list.find(x => x.id === id)?.name || id;
function ovLabel(o) {
  if (o.type === 'text') return o.text || 'Text';
  if (o.type === 'emoji') return o.char || 'Emoji';
  if (o.type === 'sticker') return o.text || nameOf(STICKERS, o.kind);
  if (o.type === 'frame') return nameOf(FRAMES, o.kind) + ' frame';
  if (o.type === 'effect') return nameOf(EFFECTS, o.kind);
  return media.getItem(o.media)?.name || (o.type === 'video' ? 'Video' : o.type === 'gif' ? 'GIF' : 'Picture');
}
const wave = new Map(), waveLoading = new Set();
const strips = new Map(), stripLoading = new Set();
const OV_GROUP = { text: 'Text', emoji: 'Stickers', sticker: 'Stickers', gif: 'Pictures', image: 'Pictures', video: 'Pictures', frame: 'Frame', effect: 'Effects' };
const LANE_ICON = { Text: 'text', Stickers: 'sticker', Pictures: 'image', Frame: 'frame', Effects: 'fx' };

export function createTimeline(ed) {
  const scroller = h('div', { class: 'tl', id: 'tl', tabindex: '-1' });
  const inner = h('div', { class: 'tl-inner' });
  const ruler = h('div', { class: 'tl-ruler', 'aria-hidden': 'true' });
  const rows = h('div', { class: 'tl-rows' });
  const snapLine = h('div', { class: 'tl-snap', hidden: true });
  const marker = h('div', { class: 'tl-insert', hidden: true });
  inner.append(ruler, rows, snapLine, marker);
  scroller.append(inner);
  const wrap = h('div', { class: 'tl-wrap' }, scroller, h('div', { class: 'tl-playhead', 'aria-hidden': 'true' }));
  let pps = typeof matchMedia !== 'undefined' && matchMedia('(min-width: 1000px)').matches ? 72 : 56, pad = 180, expected = -1, drag = null, userScroll = false, pending = false;
  const X = t => pad + t * pps;

  function measure() { pad = Math.round((wrap.clientWidth || 360) / 2); }
  function refresh() {
    if (drag) { pending = true; return; }
    pending = false;
    const p = store.project; if (!p) return;
    measure();
    const d = duration(p);
    inner.style.width = (pad * 2 + Math.max(d, 0.5) * pps) + 'px';
    paintRuler(d);
    const L = layout(p), sel = store.sel || {};
    const lab = (ic, text) => h('span', { class: 'tl-lab', 'aria-hidden': 'true' }, icon(ic, 14), h('b', { text }));
    const main = h('div', { class: 'tl-row main' }, lab('film', 'Video'));
    L.forEach(it => main.appendChild(clipBlock(it, sel.id === it.clip.id)));
    for (let i = 0; i < L.length - 1; i++) main.appendChild(trButton(L, i));
    main.appendChild(h('button', { type: 'button', class: 'tl-add', style: { left: (X(L.length ? L[L.length - 1].end : 0) + 8) + 'px' }, 'aria-label': 'Add clips at the end', title: 'Add clips', onClick: () => ed.addClips() }, icon('plus', 20)));
    if (!L.length) main.appendChild(h('span', { class: 'tl-hint', style: { left: (X(0) + 56) + 'px' }, text: 'Add videos and photos' }));
    const out = [main];
    const ol = lanes(p.overlays, o => o.start, o => o.end), nOv = p.overlays.length ? Math.max(...ol) + 1 : 0;
    for (let k = 0; k < nOv; k++) {
      const here = p.overlays.filter((o, i) => ol[i] === k);
      const counts = {}; for (const o of here) { const g = OV_GROUP[o.type] || 'Layers'; counts[g] = (counts[g] || 0) + 1; }
      const g = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || 'Layers';
      const r = h('div', { class: 'tl-row ov' }, lab(LANE_ICON[g] || 'layers', g));
      p.overlays.forEach((o, i) => { if (ol[i] === k) r.appendChild(ovBlock(o, sel.id === o.id)); });
      out.push(r);
    }
    const caps = p.captions?.lines || [];
    if (caps.length) {
      const r = h('div', { class: 'tl-row cap' }, lab('captions', 'Captions'));
      const s = Math.min(...caps.map(l => l.start)), e = Math.max(...caps.map(l => l.end));
      const b = h('div', { class: 'tl-cap tl-block' + (sel.kind === 'captions' ? ' sel' : ''), style: { left: X(s) + 'px', width: Math.max(8, (e - s) * pps) + 'px' } }, icon('captions', 14), h('span', { text: `Captions (${caps.length})` }));
      for (const l of caps) b.appendChild(h('i', { class: 'cap-tick', style: { left: ((l.start - s) * pps) + 'px' } }));
      tapSelect(b, { kind: 'captions', id: 'captions' });
      r.appendChild(b); out.push(r);
    }
    const al = lanes(p.audio, a => a.start, a => a.start + audioLen(a)), nAu = p.audio.length ? Math.max(...al) + 1 : 0;
    for (let k = 0; k < nAu; k++) {
      const kinds = p.audio.filter((a, i) => al[i] === k).map(a => a.kind);
      const name = kinds.every(x => x === 'voice') ? 'Voice' : kinds.every(x => x === 'sfx') ? 'Sound' : 'Music';
      const r = h('div', { class: 'tl-row au' }, lab(name === 'Voice' ? 'mic' : 'music', name));
      p.audio.forEach((a, i) => { if (al[i] === k) r.appendChild(auBlock(a, sel.id === a.id)); });
      out.push(r);
    }
    mount(rows, ...out);
    setTime(ed.time, true);
  }

  function paintRuler(d) {
    const step = pps >= 90 ? 1 : pps >= 40 ? 2 : pps >= 18 ? 5 : 10, minor = step / (step === 1 ? 2 : step === 2 ? 2 : 5);
    const kids = [];
    for (let t = 0; t <= d + 0.001; t += minor) {
      const major = Math.abs(t / step - Math.round(t / step)) < 1e-6;
      kids.push(h('i', { class: major ? 'tk major' : 'tk', style: { left: X(t) + 'px' } }));
      if (major) kids.push(h('span', { class: 'tk-l', style: { left: X(t) + 'px' }, text: fmtTime(t, 0) }));
    }
    mount(ruler, ...kids);
  }

  // ---------- blocks ----------
  function handles(el) { el.append(h('span', { class: 'tl-h l', 'data-side': 'l', 'aria-hidden': 'true' }), h('span', { class: 'tl-h r', 'data-side': 'r', 'aria-hidden': 'true' })); }
  function kfDots(el, times, len) {
    for (const t of [...new Set(times.map(x => Math.round(x * 100) / 100))]) if (t >= -0.01 && t <= len + 0.01) el.appendChild(h('i', { class: 'kf-dot', style: { left: (t * pps) + 'px' } }));
  }
  function clipBlock(it, selected) {
    const c = it.clip, w = Math.max(6, it.len * pps);
    const el = h('div', { class: 'tl-clip tl-block' + (selected ? ' sel' : '') + (c.kind === 'card' ? ' card' : ''), 'data-id': c.id, style: { left: X(it.start) + 'px', width: w + 'px' }, title: c.label || media.getItem(c.media)?.name || 'Clip' });
    const itm = media.getItem(c.media);
    if (c.kind === 'card') el.style.background = c.color2 ? `linear-gradient(135deg, ${c.color}, ${c.color2})` : c.color;
    else if (!itm) el.classList.add('missing');
    else paintThumbs(el, c, itm, w);
    const badges = h('span', { class: 'tl-badges' });
    if (c.kind === 'video' && (c.speed !== 1 || c.curve)) badges.appendChild(h('b', { text: c.curve ? 'Curve' : `${+c.speed.toFixed(2)}×` }));
    if (c.kind === 'video' && c.mute) badges.appendChild(icon('mute', 13));
    if (c.regions?.length) badges.appendChild(icon('eraser', 13));
    if (c.fx?.length) badges.appendChild(icon('fx', 13));
    if (c.reverse) badges.appendChild(icon('reverse', 13));
    el.appendChild(badges);
    if (w >= 56) el.appendChild(h('span', { class: 'tl-len', text: `${it.len.toFixed(1)}s` }));
    if (!itm && c.kind !== 'card') el.appendChild(h('span', { class: 'tl-name', text: 'Missing file' }));
    if (selected) { handles(el); kfDots(el, Object.values(c.kf || {}).flat().map(k => k.t), it.len); }
    bindBlock(el, { kind: 'clip', id: c.id });
    return el;
  }
  function paintThumbs(el, c, it, w) {
    const key = `${it.id}`;
    if (it.type === 'video') {
      const n = clamp(Math.round((it.duration || 1) * 1.2), 4, 36);
      const url = strips.get(key);
      if (url) {
        const span = Math.max(0.05, c.out - c.in), full = (it.duration || span) / span * w;
        el.style.backgroundImage = `url(${url})`; el.style.backgroundSize = `${full}px 100%`; el.style.backgroundPositionX = `${-(c.in / (it.duration || 1)) * full}px`;
      } else if (!stripLoading.has(key)) { stripLoading.add(key); media.filmstrip(it, { h: 52, n }).then(u => { strips.set(key, u); stripLoading.delete(key); refreshSoon(); }).catch(() => stripLoading.delete(key)); }
    } else {
      const url = strips.get(key);
      if (url) { el.style.backgroundImage = `url(${url})`; el.style.backgroundSize = 'auto 100%'; el.style.backgroundRepeat = 'repeat-x'; }
      else if (!stripLoading.has(key)) { stripLoading.add(key); media.frameAt(it, 0, 60).then(cv => { strips.set(key, cv.toDataURL('image/jpeg', 0.7)); stripLoading.delete(key); refreshSoon(); }).catch(() => stripLoading.delete(key)); }
    }
  }
  function trButton(L, i) {
    const nx = L[i + 1], tr = L[i].clip.tr || {}, on = tr.type && tr.type !== 'none';
    const x = X(nx.start + (nx.trIn ? nx.trIn.dur / 2 : 0));
    return h('button', { type: 'button', class: 'tl-tr' + (on ? ' on' : ''), 'data-i': String(i), style: { left: x + 'px' }, 'aria-label': `Transition after clip ${i + 1}${on ? ': ' + tr.type : ''}`, title: 'Transition',
      onClick: e => { e.stopPropagation(); ed.select({ kind: 'clip', id: L[i].clip.id }); ed.openPanel('transition'); } }, icon('transition', 15));
  }
  function ovBlock(o, selected) {
    const el = h('div', { class: `tl-ov tl-block t-${o.type}` + (selected ? ' sel' : ''), 'data-id': o.id, style: { left: X(o.start) + 'px', width: Math.max(6, (o.end - o.start) * pps) + 'px' } },
      icon(OV_ICON[o.type] || 'layers', 14), h('span', { class: 'tl-name', text: ovLabel(o) }));
    if (selected) { handles(el); kfDots(el, Object.values(o.kf || {}).flat().map(k => k.t), o.end - o.start); }
    bindBlock(el, { kind: 'overlay', id: o.id });
    return el;
  }
  function auBlock(a, selected) {
    const len = audioLen(a), w = Math.max(6, len * pps);
    const it = media.getItem(a.media);
    const el = h('div', { class: `tl-au tl-block k-${a.kind}` + (selected ? ' sel' : '') + (it ? '' : ' missing'), 'data-id': a.id, style: { left: X(a.start) + 'px', width: w + 'px' } });
    const cv = h('canvas', { class: 'wave', 'aria-hidden': 'true' });
    el.appendChild(cv);
    el.appendChild(h('span', { class: 'tl-name' }, icon(a.kind === 'voice' ? 'mic' : a.kind === 'sfx' ? 'sound' : 'music', 13), ' ', a.label || it?.name || 'Audio'));
    if (a.loop) el.appendChild(h('span', { class: 'tl-badges' }, h('b', { text: 'Loop' })));
    if (it) paintWave(cv, a, it, w);
    if (a.fadeIn > 0) el.appendChild(h('i', { class: 'fade in', style: { width: (a.fadeIn * pps) + 'px' } }));
    if (a.fadeOut > 0) el.appendChild(h('i', { class: 'fade out', style: { width: (a.fadeOut * pps) + 'px' } }));
    for (const b of a.beats || []) { const t = b - a.in; if (t >= 0 && t <= len) el.appendChild(h('i', { class: 'beat', style: { left: (t * pps) + 'px' } })); }
    if (selected) { handles(el); kfDots(el, (a.volKf || []).map(k => k.t), len); }
    bindBlock(el, { kind: 'audio', id: a.id });
    return el;
  }
  function paintWave(cv, a, it, w) {
    const pk = wave.get(it.id);
    if (!pk) {
      if (!waveLoading.has(it.id)) { waveLoading.add(it.id); const n = clamp(Math.ceil((it.duration || 1) * 40), 50, 12000); peaks(it, n).then(v => { wave.set(it.id, { v, rate: n / Math.max(0.01, it.duration || 1) }); waveLoading.delete(it.id); refreshSoon(); }).catch(() => waveLoading.delete(it.id)); }
      return;
    }
    const W = Math.min(4000, Math.round(w)), H = 30;
    cv.width = W; cv.height = H; cv.style.width = w + 'px';
    const ctx = cv.getContext('2d'); ctx.fillStyle = 'rgba(255,255,255,.55)';
    const span = Math.max(0.01, a.out - a.in), k = w / W;
    for (let x = 0; x < W; x++) {
      let t = (x * k) / pps; if (a.loop) t = t % span;
      const s = a.in + (a.loopOffset ? (t + a.loopOffset) % span : t), i = Math.floor(s * pk.rate);
      const v = pk.v[Math.min(pk.v.length - 1, Math.max(0, i))] || 0, bh = Math.max(1, v * H * 0.95);
      ctx.fillRect(x, (H - bh) / 2, 1, bh);
    }
  }
  let soon = 0;
  function refreshSoon() { if (soon) return; soon = setTimeout(() => { soon = 0; refresh(); }, 60); }

  // ---------- pointer interaction ----------
  function tapSelect(el, sel) {
    let x0 = 0, y0 = 0, down = false;
    el.addEventListener('pointerdown', e => { down = true; x0 = e.clientX; y0 = e.clientY; });
    el.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - x0, e.clientY - y0) < 8) ed.select(sel); down = false; });
    el.addEventListener('pointercancel', () => { down = false; });
  }
  function targets(skipId) {
    const p = store.project, out = [ed.time];
    for (const it of layout(p)) { out.push(it.start, it.end); }
    for (const o of p.overlays) if (o.id !== skipId) out.push(o.start, o.end);
    for (const a of p.audio) { if (a.id !== skipId) out.push(a.start, a.start + audioLen(a)); for (const b of a.beats || []) out.push(a.start + b - a.in); }
    return out;
  }
  function snap(t, skipId) {
    const r = snapTime(t, targets(skipId), 9 / pps);
    if (r.hit != null) { snapLine.hidden = false; snapLine.style.left = X(r.hit) + 'px'; } else snapLine.hidden = true;
    return r.t;
  }
  function bindBlock(el, sel) {
    el.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const selected = store.sel && store.sel.id === sel.id;
      const side = e.target.closest('.tl-h')?.dataset.side;
      if (!selected && !side) { tapStart(el, e, sel); return; }
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      const p = store.project, f = sel.kind === 'clip' ? p.clips.find(c => c.id === sel.id) : sel.kind === 'overlay' ? p.overlays.find(o => o.id === sel.id) : p.audio.find(a => a.id === sel.id);
      if (!f) return;
      drag = { sel, side: side || 'move', x0: e.clientX, moved: false, el, orig: JSON.parse(JSON.stringify(f)), index: p.clips.indexOf(f), L: layout(p) };
    });
    el.addEventListener('pointermove', e => {
      if (!drag || drag.el !== el) return;
      const dx = e.clientX - drag.x0;
      if (!drag.moved && Math.abs(dx) < 4) return;
      drag.moved = true;
      e.preventDefault();
      applyDrag(dx / pps, e);
    });
    const end = () => {
      if (!drag || drag.el !== el) return;
      const d = drag; drag = null; snapLine.hidden = true; marker.hidden = true; el.style.transform = '';
      if (d.reorder != null && d.reorder !== d.index) edit(p => moveClip(p, d.index, d.reorder), { audio: true });
      else if (d.moved) edit(() => {}, { audio: true, history: false });
      refresh();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }
  function tapStart(el, e, sel) {
    const x0 = e.clientX, y0 = e.clientY;
    const up = ev => { el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', cancel); if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) ed.select(sel); };
    const cancel = () => { el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', cancel); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', cancel);
  }
  function applyDrag(dt, e) {
    const d = drag, o = d.orig, id = d.sel.id, key = 'tl:' + d.side + ':' + id;
    if (d.sel.kind === 'clip') {
      const it = d.L[d.index];
      if (d.side === 'move') {
        if (!d.L.length) return;
        d.el.style.transform = `translateX(${dt * pps}px)`;
        const cx = it.start + it.len / 2 + dt;
        let to = d.L.findIndex(x => cx < x.start + x.len / 2); if (to < 0) to = d.L.length;
        d.reorder = clamp(to > d.index ? to - 1 : to, 0, d.L.length - 1);
        marker.hidden = false; marker.style.left = X(to < d.L.length ? d.L[to].start : d.L[d.L.length - 1].end) + 'px';
        return;
      }
      edit(p => {
        const c = p.clips.find(x => x.id === id); if (!c) return;
        if (d.side === 'r') { const endT = snap(it.start + Math.max(MIN_LEN, o.kind === 'video' ? clipLen(o) : o.dur) + dt, id); setClipLen(p, id, Math.max(MIN_LEN, endT - it.start)); }
        else if (c.kind === 'video') { const k = (c.speed || 1) * curveMean(c.curve); c.in = clamp(o.in + dt * k, 0, o.out - MIN_LEN * k); }
        else c.dur = Math.max(MIN_LEN, o.dur - dt);
      }, { key, tl: false, audio: false });
    } else if (d.sel.kind === 'overlay') {
      edit(p => {
        const x = p.overlays.find(v => v.id === id); if (!x) return;
        const len = o.end - o.start;
        if (d.side === 'move') { let s = Math.max(0, o.start + dt); const sS = snap(s, id); if (sS !== s) s = sS; else { const eS = snap(s + len, id); s = eS - len; } x.start = Math.max(0, s); x.end = x.start + len; }
        else if (d.side === 'l') { x.start = clamp(snap(o.start + dt, id), 0, o.end - 0.1); }
        else x.end = Math.max(o.start + 0.1, snap(o.end + dt, id));
      }, { key, tl: false });
    } else {
      edit(p => {
        const a = p.audio.find(v => v.id === id); if (!a) return;
        const len = audioLen(o);
        if (d.side === 'move') { let s = Math.max(0, o.start + dt); const sS = snap(s, id); s = sS !== s ? sS : snap(s + len, id) - len; a.start = Math.max(0, s); }
        else if (d.side === 'l') { const ni = clamp(o.in + dt, 0, o.out - 0.1); a.in = ni; a.start = Math.max(0, o.start + (ni - o.in)); }
        else if (a.loop) a.len = Math.max(0.1, snap(o.start + len + dt, id) - o.start);
        else a.out = clamp(snap(o.start + len + dt, id) - o.start + o.in, o.in + 0.1, o.srcDur || itemOf(a)?.duration || o.out + 600);
      }, { key, tl: false });
    }
    live(d);
  }
  const itemOf = a => media.getItem(a.media);
  /** Moves/resizes the dragged block without rebuilding the rows. */
  function live(d) {
    const p = store.project, id = d.sel.id;
    if (d.sel.kind === 'clip') { const L = layout(p), x = L.find(q => q.clip.id === id); if (x) { d.el.style.left = X(x.start) + 'px'; d.el.style.width = Math.max(6, x.len * pps) + 'px'; } }
    else if (d.sel.kind === 'overlay') { const o = p.overlays.find(q => q.id === id); if (o) { d.el.style.left = X(o.start) + 'px'; d.el.style.width = Math.max(6, (o.end - o.start) * pps) + 'px'; } }
    else { const a = p.audio.find(q => q.id === id); if (a) { d.el.style.left = X(a.start) + 'px'; d.el.style.width = Math.max(6, audioLen(a) * pps) + 'px'; } }
  }

  // ---------- time & zoom ----------
  function setTime(t, force) {
    if (drag && !force) return;
    const target = Math.round(t * pps);
    if (Math.abs(scroller.scrollLeft - target) < 1) return;
    expected = target; scroller.scrollLeft = target;
  }
  scroller.addEventListener('scroll', () => {
    if (expected >= 0 && Math.abs(scroller.scrollLeft - expected) <= 1) { expected = -1; return; }
    expected = -1;
    if (userScroll && ed.playing) ed.pause();
    ed.seek(scroller.scrollLeft / pps, { fromTimeline: true });
  }, { passive: true });
  const markUser = () => { userScroll = true; };
  scroller.addEventListener('pointerdown', markUser); scroller.addEventListener('wheel', markUser, { passive: true }); scroller.addEventListener('touchstart', markUser, { passive: true });
  scroller.addEventListener('pointerup', () => { userScroll = false; });
  scroller.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15); } }, { passive: false });
  // two-finger pinch zoom
  const pts = new Map(); let pinch0 = 0, pps0 = pps;
  scroller.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') return; pts.set(e.pointerId, e.clientX); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.abs(a - b) || 1; pps0 = pps; } });
  scroller.addEventListener('pointermove', e => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, e.clientX); if (pts.size === 2 && pinch0) { const [a, b] = [...pts.values()]; setZoom(pps0 * (Math.abs(a - b) || 1) / pinch0); } });
  const lift = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch0 = 0; };
  scroller.addEventListener('pointerup', lift); scroller.addEventListener('pointercancel', lift);
  scroller.addEventListener('pointerdown', e => { if (e.target === scroller || e.target === inner || e.target.classList.contains('tl-row') || e.target === rows || e.target === ruler) ed.tapEmpty && ed.tapEmpty(); });
  function setZoom(v) { const t = ed.time; pps = clamp(v, 8, 400); refresh(); setTime(t, true); }
  function zoom(f) { setZoom(pps * f); }
  new ResizeObserver(() => { const old = pad; measure(); if (old !== pad) refresh(); }).observe(wrap);
  return { el: wrap, refresh, setTime, zoom, get pps() { return pps; }, get dragging() { return !!drag; }, flush: () => { if (pending) refresh(); } };
}
