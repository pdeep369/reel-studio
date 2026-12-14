// Toolbar (changes with the selection) and the property panels for clips. Overlay, text, caption and audio panels are in panels2.js.
import { h, mount } from './dom.js';
import { icon } from './icons.js';
import { btn, tool, field, slider, numField, toggle, segmented, chips, colorField, toast, showError, progressBox } from './widgets.js';
import { store, edit } from './app.js';
import * as M from '../model.js';
import * as media from '../media.js';
import { kfValue, kfSet, kfRemove } from '../keyframes.js';
import { GRADE_KEYS, GRADE_LABELS, GRADE_GROUPS, HSL_BANDS, FILTERS, autoEnhance } from '../looks.js';
import { TRANSITIONS, EFFECTS } from '../fx.js';
import { REMOVAL_MODES, regionAt, trackSequence } from '../removal.js';
import { reverseRange } from '../converter.js';
import { uid, clamp, fmtTime } from '../util.js';

export const PANELS = {};
const FRAME = 1 / 30;
const timeNudges = [[-0.1, '−0.1s'], [-FRAME, '−1f'], [FRAME, '+1f'], [0.1, '+0.1s']];

/** What the panels work on: the selection, freshly looked up in the current project. */
export function context(ed) {
  const p = store.project, sel = store.sel;
  const f = sel && sel.id && sel.kind !== 'captions' ? M.findItem(p, sel.id) : null;
  const item = f ? f.item : null;
  const start = !f ? 0 : f.kind === 'clip' ? M.clipStart(p, item.id) : item.start;
  const len = !f ? M.duration(p) : f.kind === 'clip' ? M.clipLen(item) : f.kind === 'overlay' ? item.end - item.start : M.audioLen(item);
  return {
    ed, p, sel, f, item, kind: f ? f.kind : sel ? sel.kind : null, start, len,
    local: () => clamp(ed.time - start, 0, len),
    /** Changes the selected item (looked up again inside the edit, so undo/redo stay consistent). */
    set(fn, opts = {}) { const id = item && item.id; edit(pr => { const x = id ? M.findItem(pr, id)?.item : null; if (id && !x) return; fn(x, pr); }, opts); },
  };
}
const pct = v => Math.round(v) + '%';

// ---------------- toolbar ----------------
export function toolsFor(cx) {
  const { kind, item, ed } = cx;
  const T = (ic, label, run, extra) => tool(ic, label, () => Promise.resolve(run()).catch(e => showError(e)), extra);
  const P = name => () => ed.openPanel(name);
  const common = [T('split', 'Split', () => ed.splitSelected()), T('duplicate', 'Duplicate', () => ed.duplicateSelected()), T('trash', 'Delete', () => ed.deleteSelected())];
  if (!kind) {
    const back = T('back', 'Back', () => ed.setDock(null), { cls: 'back' });
    const group = (ic, label, g) => T(ic, label, () => ed.setDock(g), { cls: 'big' });
    if (ed.dockGroup === 'add') return [back, T('plus', 'Add clips', () => ed.addClips()), T('layers', 'Picture in picture', () => ed.addPip())];
    if (ed.dockGroup === 'text') return [back, T('text', 'Add text', () => ed.addText()), T('captions', 'Captions', P('captions'))];
    if (ed.dockGroup === 'effects') return [back, T('fx', 'Add effect', P('addEffect')), T('color', 'Filters', P('colour')), T('aspect', 'Format', P('format'))];
    return [
      T('plus', 'Add', () => ed.setDock('add'), { cls: 'big accent' }), T('edit', 'Edit', () => ed.editAtPlayhead(), { cls: 'big' }), T('music', 'Audio', P('audio'), { cls: 'big' }),
      group('text', 'Text', 'text'), T('sticker', 'Stickers', P('stickers'), { cls: 'big' }), group('fx', 'Effects', 'effects'),
    ];
  }
  const done = T('check', 'Done', () => ed.select(null), { cls: 'back' });
  if (kind === 'captions') return [done, T('captions', 'Captions', P('captions')), T('trash', 'Delete', () => ed.deleteSelected())];
  if (kind === 'clip') {
    const v = item.kind === 'video', card = item.kind === 'card';
    return [
      done, T('time', 'Timing', P('timing')), common[0], v ? T('speed', 'Speed', P('speed')) : null, T('transition', 'Transition', P('transition')),
      card ? T('color', 'Card', P('card')) : T('color', 'Colour', P('colour')), T('fx', 'Effects', P('effects')), v ? T('volume', 'Volume', P('volume')) : null,
      card ? null : T('eraser', 'Remove', P('remove')), card ? null : T('chroma', 'Cut-out', P('cutout')), T('crop', 'Transform', P('transform')), T('keyframe', 'Keyframe', P('keyframe')),
      card ? null : T('replace', 'Replace', () => ed.replaceSelected()), v ? T('freeze', 'Freeze', () => ed.freezeFrame()) : null, v ? T('reverse', 'Reverse', () => ed.reverseSelected()) : null,
      common[1], common[2],
    ].filter(Boolean);
  }
  if (kind === 'overlay') {
    const t = item.type, m = ['gif', 'image', 'video'].includes(t);
    return [
      done, t === 'text' ? T('edit', 'Edit', P('text')) : T('edit', 'Edit', P(m ? 'media' : 'sticker')), T('time', 'Timing', P('timing')), T('crop', 'Transform', P('transform')),
      t !== 'text' && t !== 'effect' ? T('magic', 'Animation', P('anim')) : null, m ? T('color', 'Colour', P('colour')) : null, m ? T('chroma', 'Cut-out', P('cutout')) : null,
      t === 'video' ? T('volume', 'Volume', P('volume')) : null, t !== 'effect' ? T('keyframe', 'Keyframe', P('keyframe')) : null, m ? T('replace', 'Replace', () => ed.replaceSelected()) : null, ...common,
    ].filter(Boolean);
  }
  return [done, T('volume', 'Volume', P('volume')), T('time', 'Timing', P('timing')), common[0], T('beat', 'Beats', P('beats')), T('mic', 'Voice', P('voice')), T('replace', 'Replace', () => ed.replaceSelected()), common[1], common[2]];
}

// ---------------- timing ----------------
PANELS.timing = { title: () => 'Timing', render(cx) {
  const { item, kind } = cx, id = item.id;
  const out = [];
  if (kind === 'clip') {
    out.push(h('p', { class: 'mute small', text: `Starts at ${fmtTime(cx.start, 2)} on the reel.` }));
    out.push(numField('Length', M.clipLen(item), { id: 'f-len', time: true, min: M.MIN_LEN, step: FRAME, nudges: timeNudges, onChange: v => cx.set((c, p) => M.setClipLen(p, id, v), { key: 'len:' + id, audio: true }) }));
    if (item.kind === 'video') {
      out.push(numField('Speed', item.speed || 1, { id: 'f-speed2', min: 0.1, max: 10, step: 0.1, big: 0.5, unit: '×', onChange: v => cx.set(c => { c.speed = v; }, { key: 'speed:' + id, audio: true }) }));
      out.push(h('div', { class: 'grid2' },
        numField('In (from the video)', item.in, { id: 'f-in', time: true, min: 0, max: item.out - 0.05, step: FRAME, nudges: [[-FRAME, '−1f'], [FRAME, '+1f']], onChange: v => cx.set(c => { c.in = Math.min(v, c.out - 0.05); }, { key: 'in:' + id, audio: true }) }),
        numField('Out (from the video)', item.out, { id: 'f-out', time: true, min: item.in + 0.05, max: item.srcDur || item.out, step: FRAME, nudges: [[-FRAME, '−1f'], [FRAME, '+1f']], onChange: v => cx.set(c => { c.out = Math.max(v, c.in + 0.05); }, { key: 'out:' + id, audio: true }) })));
    }
    const i = cx.p.clips.indexOf(item);
    if (i < cx.p.clips.length - 1 && item.tr?.type !== 'none') out.push(numField('Transition length', item.tr.dur, { id: 'f-trdur2', min: 0.1, max: 2, step: 0.1, unit: ' s', onChange: v => cx.set(c => { c.tr = { ...c.tr, dur: v }; }, { key: 'tr:' + id, audio: true }) }));
  } else if (kind === 'overlay') {
    out.push(numField('Start', item.start, { id: 'f-start', time: true, min: 0, step: FRAME, nudges: timeNudges, onChange: v => cx.set(o => { const d = o.end - o.start; o.start = v; o.end = v + d; }, { key: 'start:' + id }) }));
    out.push(numField('End', item.end, { id: 'f-end', time: true, min: 0.1, step: FRAME, nudges: timeNudges, onChange: v => cx.set(o => { o.end = Math.max(o.start + 0.1, v); }, { key: 'end:' + id }) }));
    out.push(numField('Length', item.end - item.start, { id: 'f-len', time: true, min: 0.1, step: FRAME, nudges: timeNudges, onChange: v => cx.set(o => { o.end = o.start + v; }, { key: 'len:' + id }) }));
    out.push(h('div', { class: 'row' }, btn('Start at playhead', { small: true, onClick: () => cx.set(o => { const d = o.end - o.start; o.start = cx.ed.time; o.end = o.start + d; }) }), btn('End at playhead', { small: true, onClick: () => cx.set(o => { if (cx.ed.time > o.start + 0.1) o.end = cx.ed.time; }) })));
  } else {
    out.push(numField('Start on the reel', item.start, { id: 'f-start', time: true, min: 0, step: FRAME, nudges: timeNudges, onChange: v => cx.set(a => { a.start = v; }, { key: 'start:' + id, audio: true }) }));
    out.push(numField('Start inside the song', item.in, { id: 'f-in', time: true, min: 0, max: item.out - 0.1, step: 0.1, nudges: timeNudges, onChange: v => cx.set(a => { a.in = Math.min(v, a.out - 0.1); }, { key: 'in:' + id, audio: true }) }));
    out.push(numField('Length', M.audioLen(item), { id: 'f-len', time: true, min: 0.1, step: 0.1, nudges: timeNudges, onChange: v => cx.set((a, p) => M.setClipLen(p, id, v), { key: 'len:' + id, audio: true }) }));
    out.push(toggle('Loop (repeat to fill the length)', item.loop, v => cx.set(a => { if (v) { a.loop = true; a.len = Math.max(M.audioLen(a), M.duration(cx.p) - a.start); } else { a.loop = false; delete a.len; } }, { audio: true })));
  }
  return out;
} };

// ---------------- speed ----------------
const CURVE_NAMES = [['none', 'Normal'], ['montage', 'Montage'], ['hero', 'Hero'], ['bullet', 'Bullet'], ['flashIn', 'Flash in'], ['flashOut', 'Flash out'], ['custom', 'Custom']];
function curveEditor(cx) {
  const W = 300, H = 120, ymax = 5, ymin = 0.1;
  const toY = v => H - (Math.log(v / ymin) / Math.log(ymax / ymin)) * H, fromY = y => ymin * Math.pow(ymax / ymin, clamp((H - y) / H, 0, 1));
  const svg = h('svg:svg', { viewBox: `0 0 ${W} ${H}`, class: 'curve', role: 'img', 'aria-label': 'Speed curve' });
  const draw = () => {
    while (svg.firstChild) svg.firstChild.remove();
    const c = cx.item.curve || M.CURVES.montage;
    svg.appendChild(h('svg:line', { x1: 0, x2: W, y1: toY(1), y2: toY(1), class: 'curve-one' }));
    svg.appendChild(h('svg:polyline', { points: c.map(pt => `${pt.x * W},${toY(pt.y)}`).join(' '), class: 'curve-line' }));
    c.forEach((pt, i) => {
      const dot = h('svg:circle', { cx: pt.x * W, cy: toY(pt.y), r: 9, class: 'curve-pt', tabindex: '0', 'aria-label': `Point ${i + 1}: ${pt.y.toFixed(1)}×` });
      dot.addEventListener('pointerdown', e => {
        e.preventDefault(); dot.setPointerCapture(e.pointerId);
        const move = ev => { const r = svg.getBoundingClientRect(); const y = (ev.clientY - r.top) * H / r.height; cx.set(cl => { const cc = (cl.curve || M.CURVES.montage).map(q => ({ ...q })); cc[i].y = +fromY(y).toFixed(2); cl.curve = cc; }, { key: 'curve:' + cx.item.id, tl: false }); cx.item = M.findItem(store.project, cx.item.id).item; draw(); };
        const up = () => { dot.removeEventListener('pointermove', move); dot.removeEventListener('pointerup', up); edit(() => {}, { audio: true, history: false }); };
        dot.addEventListener('pointermove', move); dot.addEventListener('pointerup', up);
      });
      svg.appendChild(dot);
    });
  };
  draw();
  return h('div', { class: 'curve-box' }, svg, h('p', { class: 'hint', text: 'Drag the points up to speed up, down to slow down.' }));
}
PANELS.speed = { title: () => 'Speed', render(cx) {
  const { item } = cx, id = item.id;
  if (item.kind !== 'video') return [h('p', { class: 'mute', text: 'Photos and cards have a length instead of a speed. Use Timing.' })];
  const toS = v => +(0.1 * Math.pow(100, v / 100)).toFixed(2), fromS = s => Math.round(Math.log(s / 0.1) / Math.log(100) * 100);
  const nf = numField('Speed', item.speed || 1, { id: 'f-speed', min: 0.1, max: 10, step: 0.1, big: 0.5, unit: '×', onChange: v => cx.set(c => { c.speed = v; }, { key: 'speed:' + id, audio: true }) });
  const cur = item.curve ? (Object.entries(M.CURVES).find(([, c]) => JSON.stringify(c) === JSON.stringify(item.curve))?.[0] || 'custom') : 'none';
  return [
    slider('Speed', fromS(item.speed || 1), { min: 0, max: 100, def: 50, fmt: v => toS(v) + '×', id: 's-speed', onInput: v => { cx.set(c => { c.speed = toS(v); }, { key: 'speed:' + id, tl: false }); nf.setValue(toS(v)); }, onChange: () => edit(() => {}, { audio: true, history: false }) }),
    nf,
    h('h3', { class: 'panel-h', text: 'Speed curve' }),
    chips(CURVE_NAMES.map(([cid, name]) => ({ id: cid, name })), cur, v => { cx.set(c => { c.curve = v === 'none' ? null : v === 'custom' ? (c.curve || M.CURVES.montage).map(q => ({ ...q })) : M.CURVES[v].map(q => ({ ...q })); }, { audio: true }); cx.ed.panels.refresh(); }),
    item.curve ? curveEditor(cx) : null,
    item.curve ? h('p', { class: 'hint', text: 'Clips with a speed curve play without their own sound; music covers them.' }) : null,
    toggle('Smooth slow motion (blends frames)', !!item.smooth, v => cx.set(c => { c.smooth = v; }, { tl: false })),
    toggle('Keep voice pitch', item.keepPitch !== false, v => cx.set(c => { c.keepPitch = v; }, { audio: true, tl: false })),
  ];
} };

// ---------------- transition ----------------
const EASES = [{ id: 'inOut', name: 'Smooth' }, { id: 'linear', name: 'Linear' }, { id: 'in', name: 'Speed up' }, { id: 'out', name: 'Slow down' }, { id: 'back', name: 'Spring' }];
PANELS.transition = { title: () => 'Transition', render(cx) {
  const { item, p } = cx, id = item.id, i = p.clips.indexOf(item);
  if (i >= p.clips.length - 1) return [h('p', { class: 'mute', text: 'The last clip has no cut after it. Select an earlier clip, or tap the square between two clips.' })];
  const tr = item.tr || { type: 'none', dur: 0.4, ease: 'inOut' };
  return [
    h('p', { class: 'mute small', text: `Between clip ${i + 1} and clip ${i + 2}.` }),
    h('div', { class: 'grid-chips' }, TRANSITIONS.map(t => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(t.id === tr.type), text: t.name, onClick: () => { cx.set(c => { c.tr = { ...tr, ...c.tr, type: t.id }; }, { audio: true }); cx.ed.panels.refresh(); cx.ed.previewTransition(i); } }))),
    numField('Length', tr.dur ?? 0.4, { id: 'f-trdur', min: 0.1, max: 2, step: 0.1, unit: ' s', onChange: v => cx.set(c => { c.tr = { ...c.tr, dur: v }; }, { key: 'trd:' + id, audio: true }) }),
    field('Easing', segmented(EASES, tr.ease || 'inOut', v => cx.set(c => { c.tr = { ...c.tr, ease: v }; }, { tl: false }), { label: 'Easing' })),
    btn('Apply to all cuts', { icon: 'check', onClick: () => { const t = M.findItem(store.project, id).item.tr; edit(pr => pr.clips.forEach((c, k) => { if (k < pr.clips.length - 1) c.tr = { ...t }; }), { audio: true }); toast('Transition applied to every cut', { type: 'ok' }); } }),
  ];
} };

// ---------------- colour ----------------
function lookTarget(cx, scope) {
  if (scope === 'reel' || !cx.item) return { get: () => store.project.look, set: (fn, o) => edit(pr => { pr.look = pr.look || { grade: {}, filter: null, amt: 1 }; fn(pr.look); }, o) };
  return { get: () => ({ grade: cx.item.grade || {}, filter: cx.item.filter, amt: cx.item.amt ?? 1 }), set: (fn, o) => cx.set(x => { const L = { grade: x.grade || {}, filter: x.filter, amt: x.amt ?? 1 }; fn(L); x.grade = L.grade; x.filter = L.filter; x.amt = L.amt; }, o) };
}
let colourScope = 'item', hslBand = 0;
PANELS.colour = { title: cx => (cx.item && colourScope === 'item' ? 'Colour' : 'Colour: whole reel'), render(cx) {
  const scope = cx.item ? colourScope : 'reel', T = lookTarget(cx, scope), L = T.get(), g = L.grade || {}, sid = (cx.item?.id || 'reel');
  const setG = (k, v) => T.set(look => { look.grade = { ...(look.grade || {}), [k]: v }; if (!v) delete look.grade[k]; }, { key: `g:${k}:${sid}`, tl: false });
  const auto = async () => {
    const it = cx.item && media.getItem(cx.item.media);
    let rgba, w = 96, hh = 96;
    if (it) { const cv = await media.frameAt(it, cx.f.kind === 'clip' ? M.sourceTime(cx.item, cx.local()) : 0, w); hh = cv.height; rgba = cv.getContext('2d').getImageData(0, 0, w, hh).data; }
    else { const c = cx.ed.player.renderer.canvas; const t = document.createElement('canvas'); t.width = w; t.height = Math.round(w * c.height / c.width); hh = t.height; t.getContext('2d').drawImage(c, 0, 0, w, hh); rgba = t.getContext('2d').getImageData(0, 0, w, hh).data; }
    const a = autoEnhance(rgba, w, hh);
    T.set(look => { look.grade = { ...(look.grade || {}), ...a }; });
    cx.ed.panels.refresh();
    toast('Auto colour applied', { type: 'ok', fix: 'Fine-tune with the sliders' });
  };
  const band = HSL_BANDS[hslBand], hv = (g.hsl && g.hsl[hslBand]) || [0, 0, 0];
  const setH = (j, v) => T.set(look => { const hs = (look.grade?.hsl || Array.from({ length: 8 }, () => [0, 0, 0])).map(b => [...b]); hs[hslBand][j] = v; look.grade = { ...(look.grade || {}), hsl: hs }; }, { key: `hsl:${hslBand}:${j}:${sid}`, tl: false });
  return [
    cx.item ? segmented([{ id: 'item', name: cx.f.kind === 'clip' ? 'This clip' : 'This item' }, { id: 'reel', name: 'Whole reel' }], scope, v => { colourScope = v; cx.ed.panels.refresh(); }, { label: 'Apply colour to' }) : null,
    h('div', { class: 'row' }, btn('Auto', { icon: 'magic', onClick: () => auto().catch(showError) }), btn('Reset', { kind: 'ghost', onClick: () => { T.set(look => { look.grade = {}; look.filter = null; look.amt = 1; }); cx.ed.panels.refresh(); } })),
    h('h3', { class: 'panel-h', text: 'Filters' }),
    h('div', { class: 'grid-chips' }, [{ id: null, name: 'None' }, ...FILTERS].map(f => h('button', { type: 'button', class: 'chip', 'aria-pressed': String((L.filter || null) === f.id), text: f.name, onClick: () => { T.set(look => { look.filter = f.id; }, { tl: false }); cx.ed.panels.refresh(); } }))),
    L.filter ? slider('Filter strength', Math.round((L.amt ?? 1) * 100), { min: 0, max: 100, def: 100, fmt: pct, id: 'g-amt', onInput: v => T.set(look => { look.amt = v / 100; }, { key: 'amt:' + sid, tl: false }) }) : null,
    ...GRADE_GROUPS.map(([title, keys]) => h('section', { class: 'pgroup' }, h('h3', { class: 'panel-h', text: title }), keys.map(k => slider(GRADE_LABELS[k], g[k] || 0, { min: -100, max: 100, def: 0, id: 'g-' + k, onInput: v => setG(k, v) })))),
    h('section', { class: 'pgroup' }, h('h3', { class: 'panel-h', text: 'Colour bands (HSL)' }),
      h('div', { class: 'bands' }, HSL_BANDS.map(([name, , col], i) => h('button', { type: 'button', class: 'band', 'aria-pressed': String(i === hslBand), 'aria-label': name, title: name, style: { background: col }, onClick: () => { hslBand = i; cx.ed.panels.refresh(); } }))),
      slider(`${band[0]} hue`, hv[0], { min: -100, max: 100, id: 'hsl-h', onInput: v => setH(0, v) }), slider(`${band[0]} saturation`, hv[1], { min: -100, max: 100, id: 'hsl-s', onInput: v => setH(1, v) }), slider(`${band[0]} lightness`, hv[2], { min: -100, max: 100, id: 'hsl-l', onInput: v => setH(2, v) })),
  ];
} };
PANELS.card = { title: () => 'Card', render(cx) {
  const c = cx.item;
  return [h('p', { class: 'mute small', text: 'A plain or gradient card: good for titles, details and end cards.' }),
    h('div', { class: 'row wrap' }, colorField('Colour', c.color, v => cx.set(x => { x.color = v; }, { key: 'cc:' + c.id })), colorField('Second colour', c.color2 || c.color, v => cx.set(x => { x.color2 = v; }, { key: 'cc2:' + c.id }))),
    toggle('Gradient', !!c.color2, v => { cx.set(x => { x.color2 = v ? (x.color2 || '#F6A623') : null; }); cx.ed.panels.refresh(); })];
} };

// ---------------- effects ----------------
PANELS.effects = { title: () => 'Effects', render(cx) {
  const fx = cx.item.fx || [], id = cx.item.id;
  return [h('p', { class: 'mute small', text: 'Effects on this clip. To cover several clips, use Effects with nothing selected.' }),
    h('div', { class: 'grid-chips' }, EFFECTS.map(e => { const on = fx.find(x => x.type === e.id); return h('button', { type: 'button', class: 'chip', 'aria-pressed': String(!!on), text: e.name, onClick: () => { cx.set(c => { c.fx = (c.fx || []).some(x => x.type === e.id) ? c.fx.filter(x => x.type !== e.id) : [...(c.fx || []), { type: e.id, amt: 0.7 }]; }); cx.ed.panels.refresh(); } }); })),
    ...fx.map(f => slider(EFFECTS.find(e => e.id === f.type)?.name || f.type, Math.round((f.amt ?? 0.7) * 100), { min: 0, max: 100, def: 70, fmt: pct, onInput: v => cx.set(c => { const t = c.fx.find(x => x.type === f.type); if (t) t.amt = v / 100; }, { key: `fx:${f.type}:${id}`, tl: false }) }))];
} };

// ---------------- volume (clips, video overlays, audio) ----------------
PANELS.volume = { title: () => 'Volume', render(cx) {
  const { item, kind } = cx, id = item.id, local = cx.local();
  const isAudio = kind === 'audio';
  const kfs = item.volKf || [];
  const near = l => (item.volKf || []).find(k => Math.abs(k.t - l) < 0.06);
  const here = near(local);
  const out = [
    slider('Volume', Math.round((item.volume ?? 1) * 100), { min: 0, max: 200, def: 100, fmt: pct, id: 'a-volume', onInput: v => cx.set(x => { x.volume = v / 100; if (v > 0 && x.mute) x.mute = false; }, { key: 'vol:' + id, audio: true, tl: false }) }),
  ];
  if (!isAudio && kind === 'clip') out.push(toggle('Mute this clip', !!item.mute, v => cx.set(x => { x.mute = v; }, { audio: true })));
  out.push(h('div', { class: 'grid2' },
    numField('Fade in', item.fadeIn || 0, { id: 'f-fadein', min: 0, max: 10, step: 0.1, big: 0.5, unit: ' s', onChange: v => cx.set(x => { x.fadeIn = v; }, { key: 'fi:' + id, audio: true }) }),
    numField('Fade out', item.fadeOut || 0, { id: 'f-fadeout', min: 0, max: 10, step: 0.1, big: 0.5, unit: ' s', onChange: v => cx.set(x => { x.fadeOut = v; }, { key: 'fo:' + id, audio: true }) })));
  out.push(h('h3', { class: 'panel-h', text: 'Volume at a moment' }),
    h('p', { class: 'hint', text: 'Move the playhead, add a keyframe, then set its level. The sound glides between keyframes.' }),
    h('div', { class: 'row' },
      btn(here ? 'Remove this keyframe' : 'Add volume keyframe', { icon: 'keyframe', onClick: () => { const l = cx.local(), hit = near(l); cx.set(x => { x.volKf = hit ? kfRemove(x.volKf, hit.t) : kfSet(x.volKf, l, kfValue(x.volKf, l, 1)); }, { audio: true }); cx.ed.panels.refresh(); } })));
  if (here) out.push(slider(`Level at ${fmtTime(local, 1)}`, Math.round(here.v * 100), { min: 0, max: 200, def: 100, fmt: pct, id: 'a-kfv', onInput: v => cx.set(x => { x.volKf = kfSet(x.volKf, here.t, v / 100); }, { key: 'kfv:' + id, audio: true, tl: false }) }));
  if (kfs.length) out.push(h('ul', { class: 'kf-list' }, kfs.map(k => h('li', {}, icon('keyframe', 12), h('button', { type: 'button', class: 'linkish', text: `${fmtTime(k.t, 2)}: ${Math.round(k.v * 100)}%`, onClick: () => cx.ed.seek(cx.start + k.t) }),
    h('button', { type: 'button', class: 'linkish', 'aria-label': `Delete keyframe at ${fmtTime(k.t, 2)}`, text: 'Delete', onClick: () => { cx.set(x => { x.volKf = (x.volKf || []).filter(q => q.t !== k.t); }, { audio: true }); cx.ed.panels.refresh(); } })))));
  if (isAudio) out.push(toggle('Dip under speech (ducking)', item.duck !== false, v => cx.set(x => { x.duck = v; }, { audio: true, tl: false })));
  if (kind === 'clip') out.push(toggle('Keep voice pitch when speed changes', item.keepPitch !== false, v => cx.set(x => { x.keepPitch = v; }, { audio: true, tl: false })));
  return out;
} };

// ---------------- transform & keyframes ----------------
const KF_PROPS = { clip: [['x', 'Position'], ['y', null], ['s', 'Zoom'], ['r', 'Rotation'], ['o', 'Opacity']], overlay: [['x', 'Position'], ['y', null], ['s', 'Size'], ['r', 'Rotation'], ['o', 'Opacity']] };
/** Current value of a transform property (keyframe value at the playhead when keyframed). */
export function tfGet(cx, key) {
  const it = cx.item, l = cx.local(), k = it.kf?.[key];
  if (cx.kind === 'clip') { const base = key === 'o' ? 1 : key === 's' ? (it.tf?.s ?? 1) : (it.tf?.[key] ?? 0); return kfValue(k, l, base); }
  const base = key === 's' ? 1 : key === 'o' ? (it.o ?? 1) : key === 'r' ? (it.r || 0) : it[key];
  return kfValue(k, l, base);
}
/** Sets a transform property: on a keyframe at the playhead if the property is keyframed, else the base value. */
export function tfSet(x, kind, key, v, local) {
  if (x.kf?.[key]?.length) { x.kf = { ...x.kf, [key]: kfSet(x.kf[key], local, v) }; return; }
  if (kind === 'clip') { if (key === 'o') { x.kf = { ...(x.kf || {}), o: kfSet([], local, v) }; return; } x.tf = { ...(x.tf || {}), [key]: v }; return; }
  if (key === 's') { x.w = clamp((x.w || 0.3) * v, 0.02, 3); if (x.type === 'text') x.size = clamp((x.size || 72) * v, 10, 600); return; }
  if (key === 'o') x.o = v; else if (key === 'r') x.r = v; else x[key] = v;
}
PANELS.transform = { title: () => 'Transform', render(cx) {
  const { item, kind } = cx, id = item.id, isClip = kind === 'clip';
  const S = (label, key, min, max, def, fmt, scale = 1) => slider(label, Math.round(tfGet(cx, key) * scale), { min, max, def, fmt, id: 'tf-' + key, onInput: v => cx.set(x => tfSet(x, kind, key, v / scale, cx.local()), { key: `tf:${key}:${id}`, tl: false }) });
  const out = [];
  if (isClip) {
    out.push(field('Fit', segmented([{ id: 'fill', name: 'Fill the frame' }, { id: 'fit', name: 'Show it all' }], item.fit === 'fit' ? 'fit' : 'fill', v => cx.set(x => { x.fit = v; }, { tl: false }), { label: 'Fit' })));
    out.push(S('Zoom', 's', 50, 400, 100, pct, 100));
  } else {
    out.push(slider('Size', Math.round((item.w || 0.3) * 100), { min: 3, max: 200, def: 30, fmt: pct, id: 'tf-w', onInput: v => cx.set(x => { const k = v / 100 / (x.w || 0.3); x.w = v / 100; if (x.type === 'text') x.size = clamp((x.size || 72) * k, 10, 600); }, { key: 'tfw:' + id, tl: false }) }));
  }
  out.push(S('Left / right', 'x', isClip ? -100 : -20, isClip ? 100 : 120, isClip ? 0 : 50, v => v + '%', 100), S('Up / down', 'y', isClip ? -100 : -20, isClip ? 100 : 120, isClip ? 0 : 50, v => v + '%', 100), S('Rotation', 'r', -180, 180, 0, v => v + '°'), S('Opacity', 'o', 0, 100, 100, pct, 100));
  if (isClip || ['gif', 'image', 'video'].includes(item.type)) out.push(h('div', { class: 'row' },
    btn('Flip left–right', { small: true, onClick: () => cx.set(x => { if (isClip) x.tf = { ...x.tf, fh: !x.tf?.fh }; else x.fh = !x.fh; }, { tl: false }) }),
    btn('Flip upside down', { small: true, onClick: () => cx.set(x => { if (isClip) x.tf = { ...x.tf, fv: !x.tf?.fv }; else x.fv = !x.fv; }, { tl: false }) })));
  if (isClip && item.kind === 'image') out.push(toggle('Slow zoom (Ken Burns)', !!item.ken, v => cx.set(x => { x.ken = v ? { from: { s: 1, x: 0, y: 0 }, to: { s: 1.15, x: 0, y: 0 } } : null; }, { tl: false })));
  out.push(btn('Reset', { kind: 'ghost', onClick: () => { cx.set(x => { if (isClip) { x.tf = { x: 0, y: 0, s: 1, r: 0, fh: false, fv: false }; x.kf = {}; } else { x.x = 0.5; x.y = 0.5; x.r = 0; x.o = 1; x.kf = {}; } }); cx.ed.panels.refresh(); } }));
  return out;
} };
PANELS.keyframe = { title: () => 'Keyframes', render(cx) {
  const { item, kind } = cx, l = cx.local(), props = KF_PROPS[kind === 'clip' ? 'clip' : 'overlay'];
  const times = [...new Set(Object.values(item.kf || {}).flat().map(k => Math.round(k.t * 100) / 100))].sort((a, b) => a - b);
  const here = times.find(t => Math.abs(t - l) < 0.05);
  const add = () => { cx.set(x => { const kf = { ...(x.kf || {}) }; for (const [k] of props) kf[k] = kfSet(kf[k], l, tfGet({ ...cx, item: x }, k)); x.kf = kf; }, { tl: true }); cx.ed.panels.refresh(); };
  const del = t => { cx.set(x => { const kf = {}; for (const [k, list] of Object.entries(x.kf || {})) { const r = kfRemove(list, t); if (r.length) kf[k] = r; } x.kf = kf; }); cx.ed.panels.refresh(); };
  return [
    h('p', { class: 'hint', text: 'Add a keyframe, move the playhead, then drag, pinch or use Transform. A new keyframe is added for you, and the item moves between them.' }),
    h('div', { class: 'row' }, btn(here != null ? 'Remove keyframe here' : 'Add keyframe here', { icon: 'keyframe', kind: here != null ? '' : 'primary', onClick: () => (here != null ? del(here) : add()) })),
    times.length ? h('ul', { class: 'kf-list' }, times.map(t => h('li', {}, icon('keyframe', 12), h('button', { type: 'button', class: 'linkish', text: fmtTime(t, 2), onClick: () => cx.ed.seek(cx.start + t) }),
      h('button', { type: 'button', class: 'linkish', text: 'Delete', 'aria-label': `Delete keyframe at ${fmtTime(t, 2)}`, onClick: () => del(t) })))) : h('p', { class: 'mute small', text: 'No keyframes yet.' }),
    times.length > 1 ? field('Movement between keyframes', segmented([{ id: 'linear', name: 'Even' }, { id: 'inOut', name: 'Smooth' }, { id: 'out', name: 'Slow down' }, { id: 'hold', name: 'Jump' }], (Object.values(item.kf || {}).flat()[0] || {}).e || 'linear', v => cx.set(x => { const kf = {}; for (const [k, list] of Object.entries(x.kf || {})) kf[k] = list.map(q => ({ ...q, e: v })); x.kf = kf; }, { tl: false }), { label: 'Easing' })) : null,
  ];
} };

// ---------------- cut-out: chroma key, mask, blend ----------------
const MASKS = [{ id: null, name: 'None' }, { id: 'circle', name: 'Circle' }, { id: 'rect', name: 'Rectangle' }, { id: 'heart', name: 'Heart' }, { id: 'star', name: 'Star' }, { id: 'linear', name: 'Linear' }];
const BLENDS = [{ id: 'normal', name: 'Normal' }, { id: 'screen', name: 'Screen' }, { id: 'multiply', name: 'Multiply' }, { id: 'overlay', name: 'Overlay' }, { id: 'lighten', name: 'Lighten' }];
PANELS.cutout = { title: () => 'Cut-out', render(cx) {
  const it = cx.item, id = it.id, ch = it.chroma, m = it.mask;
  return [
    h('h3', { class: 'panel-h', text: 'Green screen' }),
    toggle('Remove a colour (chroma key)', !!ch, v => { cx.set(x => { x.chroma = v ? { color: '#00ff00', sim: 0.3, smooth: 0.1 } : null; }, { tl: false }); cx.ed.panels.refresh(); }),
    ch ? h('div', {}, h('div', { class: 'row' }, colorField('Colour to remove', ch.color, v => cx.set(x => { x.chroma = { ...x.chroma, color: v }; }, { key: 'chc:' + id, tl: false })), btn('Green', { small: true, onClick: () => cx.set(x => { x.chroma = { ...x.chroma, color: '#00ff00' }; }, { tl: false }) }), btn('Blue', { small: true, onClick: () => cx.set(x => { x.chroma = { ...x.chroma, color: '#0047bb' }; }, { tl: false }) })),
      slider('Similarity', Math.round(ch.sim * 100), { min: 1, max: 100, def: 30, fmt: pct, onInput: v => cx.set(x => { x.chroma = { ...x.chroma, sim: v / 100 }; }, { key: 'chs:' + id, tl: false }) }),
      slider('Smoothness', Math.round(ch.smooth * 100), { min: 0, max: 100, def: 10, fmt: pct, onInput: v => cx.set(x => { x.chroma = { ...x.chroma, smooth: v / 100 }; }, { key: 'chm:' + id, tl: false }) })) : null,
    h('h3', { class: 'panel-h', text: 'Mask' }),
    h('div', { class: 'grid-chips' }, MASKS.map(s => h('button', { type: 'button', class: 'chip', 'aria-pressed': String((m?.shape || null) === s.id), text: s.name, onClick: () => { cx.set(x => { x.mask = s.id ? { shape: s.id, w: x.mask?.w ?? 0.8, h: x.mask?.h ?? 0.8, x: 0, y: 0, feather: x.mask?.feather ?? 0.1, invert: !!x.mask?.invert } : null; }, { tl: false }); cx.ed.panels.refresh(); } }))),
    m ? h('div', {}, slider('Feather (soft edge)', Math.round((m.feather ?? 0.1) * 100), { min: 0, max: 100, def: 10, fmt: pct, onInput: v => cx.set(x => { x.mask = { ...x.mask, feather: v / 100 }; }, { key: 'mf:' + id, tl: false }) }),
      m.shape !== 'linear' ? slider('Mask size', Math.round((m.w ?? 0.8) * 100), { min: 10, max: 150, def: 80, fmt: pct, onInput: v => cx.set(x => { x.mask = { ...x.mask, w: v / 100, h: v / 100 }; }, { key: 'ms:' + id, tl: false }) }) : null,
      toggle('Invert (keep the outside)', !!m.invert, v => cx.set(x => { x.mask = { ...x.mask, invert: v }; }, { tl: false }))) : null,
    h('h3', { class: 'panel-h', text: 'Blend' }),
    chips(BLENDS, it.blend || 'normal', v => { cx.set(x => { x.blend = v; }, { tl: false }); cx.ed.panels.refresh(); }),
  ];
} };

// ---------------- object removal ----------------
const newRegion = () => ({ id: uid('r'), mode: 'blur', x: 0.5, y: 0.45, w: 0.3, h: 0.18, shape: 'ellipse', feather: 0.25, amount: 0.7, dx: 0.25, dy: 0 });
async function followRegion(cx, reg) {
  const c = cx.item, it = media.getItem(c.media);
  if (!it || it.type !== 'video') { toast('Follow works on videos', { type: 'warn', fix: 'Photos don\'t move, so the region already stays in place' }); return; }
  const s0 = clamp(M.sourceTime(c, cx.local()), c.in, c.out), fps = 10, W = 160, H = Math.max(16, Math.round(160 * (it.h || 16) / (it.w || 9)));
  const fwd = [], back = [];
  for (let t = s0; t <= c.out + 1e-6; t += 1 / fps) fwd.push(t);
  for (let t = s0; t >= c.in - 1e-6; t -= 1 / fps) back.push(t);
  let stop = false;
  const pb = progressBox('Following the object', { onCancel: () => { stop = true; } });
  try {
    const grab = async times => {
      const out = [];
      for (let i = 0; i < times.length; i += 20) {
        if (stop) throw Object.assign(new Error('Cancelled'), { code: 'cancelled' });
        const part = times.slice(i, i + 20), fr = await media.grabFrames(it, part, W, H);
        fr.forEach((d, k) => { if (!d) return; const g = new Uint8Array(W * H); for (let j = 0; j < g.length; j++) g[j] = (d[j * 4] * 77 + d[j * 4 + 1] * 150 + d[j * 4 + 2] * 29) >> 8; out.push({ t: part[k], data: g, w: W, h: H }); });
        pb.set((out.length) / (fwd.length + back.length), `Looking at ${out.length} frames…`);
      }
      return out;
    };
    const pos = regionAt({ ...reg, start: null, end: null }, s0) || reg;
    const init = { cx: pos.x, cy: pos.y, w: reg.w, h: reg.h };
    const A = trackSequence(await grab(fwd), init), B = back.length > 1 ? trackSequence(await grab(back), init) : [];
    const track = [...B.reverse(), ...A.slice(1)].sort((a, b) => a.t - b.t).map(q => ({ t: +q.t.toFixed(3), x: +q.x.toFixed(4), y: +q.y.toFixed(4) }));
    pb.close();
    cx.set(x => { const r = x.regions.find(q => q.id === reg.id); if (r) r.track = track; });
    cx.ed.panels.refresh();
    toast('The region now follows the object', { type: 'ok', fix: 'Play it back. Drag the box at any moment to correct it' });
  } catch (e) { pb.close(); if (e.code !== 'cancelled') showError(e, 'Following failed'); }
}
export let activeRegion = null;
export function setActiveRegion(id) { activeRegion = id; }
PANELS.remove = { title: () => 'Remove an object', render(cx) {
  const c = cx.item, regs = c.regions || [], id = c.id;
  if (!regs.find(r => r.id === activeRegion)) activeRegion = regs.length ? regs[regs.length - 1].id : null;
  const reg = regs.find(r => r.id === activeRegion);
  const setR = (fn, opts = {}) => cx.set(x => { const r = (x.regions || []).find(q => q.id === activeRegion); if (r) fn(r, x); }, { tl: false, ...opts });
  const out = [h('p', { class: 'hint', text: 'Draw a region over the thing to hide, choose how to remove it, then tap Follow object if it moves.' }),
    h('div', { class: 'row' }, btn('Add a region', { icon: 'plus', kind: reg ? '' : 'primary', onClick: () => { const r = newRegion(); activeRegion = r.id; cx.set(x => { x.regions = [...(x.regions || []), r]; }); cx.ed.panels.refresh(); } }))];
  if (regs.length > 1) out.push(chips(regs.map((r, i) => ({ id: r.id, name: `Region ${i + 1}` })), activeRegion, v => { activeRegion = v; cx.ed.panels.refresh(); }));
  if (!reg) { out.push(h('p', { class: 'mute small', text: 'No regions on this clip yet.' })); return out; }
  out.push(h('h3', { class: 'panel-h', text: 'How to remove it' }),
    h('div', { class: 'modes' }, REMOVAL_MODES.map(mo => h('button', { type: 'button', class: 'mode', 'aria-pressed': String(reg.mode === mo.id), onClick: () => { setR(r => { r.mode = mo.id; }); cx.ed.panels.refresh(); } }, h('strong', { text: mo.name }), h('span', { text: mo.hint })))));
  if (reg.mode === 'patch') out.push(h('p', { class: 'hint', text: 'Drag the dashed box on the preview onto a clean spot that looks like the background.' }));
  if (reg.mode === 'plate') out.push(h('p', { class: 'hint', text: 'Move the playhead to a moment when the area is empty, then:' }), btn(reg.plate ? 'Use this moment instead' : 'Use this moment as the clean plate', { icon: 'image', onClick: () => cleanPlate(cx, reg).catch(showError) }));
  out.push(field('Shape', segmented([{ id: 'ellipse', name: 'Oval' }, { id: 'rect', name: 'Box' }], reg.shape || 'rect', v => setR(r => { r.shape = v; }), { label: 'Region shape' })),
    slider('Soft edge', Math.round((reg.feather ?? 0.15) * 100), { min: 0, max: 60, def: 25, fmt: pct, onInput: v => setR(r => { r.feather = v / 100; }, { key: 'rf:' + reg.id }) }));
  if (reg.mode === 'blur' || reg.mode === 'pixelate') out.push(slider('Strength', Math.round((reg.amount ?? 0.7) * 100), { min: 5, max: 100, def: 70, fmt: pct, onInput: v => setR(r => { r.amount = v / 100; }, { key: 'ra:' + reg.id }) }));
  out.push(h('div', { class: 'row wrap' },
    btn(reg.track?.length ? 'Follow again from here' : 'Follow object', { icon: 'magic', onClick: () => followRegion(cx, reg) }),
    reg.track?.length ? btn('Stop following', { kind: 'ghost', onClick: () => { setR(r => { delete r.track; }); cx.ed.panels.refresh(); } }) : null),
    h('div', { class: 'row wrap' },
      btn('Starts here', { small: true, onClick: () => setR((r, x) => { r.start = M.sourceTime(x, cx.local()); }) }), btn('Ends here', { small: true, onClick: () => setR((r, x) => { r.end = M.sourceTime(x, cx.local()); }) }),
      reg.start != null || reg.end != null ? btn('Whole clip', { small: true, kind: 'ghost', onClick: () => setR(r => { delete r.start; delete r.end; }) }) : null),
    btn('Delete region', { icon: 'trash', kind: 'danger', onClick: () => { cx.set(x => { x.regions = x.regions.filter(r => r.id !== reg.id); }); activeRegion = null; cx.ed.panels.refresh(); } }),
    h('p', { class: 'hint', text: 'Big objects or people in the middle of the shot can\'t be erased in a browser. Use Clean plate on a steady shot, zoom them out with Transform, cover them with a sticker, or cut that moment.' }));
  void id;
  return out;
} };
async function cleanPlate(cx, reg) {
  const c = cx.item, it = media.getItem(c.media); if (!it) return;
  const cv = await media.frameAt(it, M.sourceTime(c, cx.local()), Math.min(1280, it.w || 1080));
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.92));
  const [plate] = await cx.ed.storeGenerated([new File([blob], `clean-plate-${Date.now()}.jpg`, { type: 'image/jpeg' })]);
  if (!plate) return;
  await media.imageBitmap(plate.id);
  cx.set(x => { const r = x.regions.find(q => q.id === reg.id); if (r) r.plate = plate.id; });
  toast('Clean plate set', { type: 'ok', fix: 'The region now shows that empty moment' });
}

export { FRAME, timeNudges };
export async function reverseClip(ed, cx) {
  const c = cx.item;
  if (c.reverse && c.reverseMedia) { cx.set(x => { const orig = x.reverseMedia; x.reverseMedia = null; x.media = orig; x.in = x.revIn ?? 0; x.out = x.revOut ?? x.out; x.srcDur = media.getItem(orig)?.duration || x.srcDur; x.reverse = false; }, { audio: true }); toast('Clip plays forwards again', { type: 'ok' }); return; }
  const it = media.getItem(c.media); if (!it) return;
  if (c.out - c.in > 30.01) { toast('Reverse works on up to 30 seconds', { type: 'warn', fix: 'Split the clip and reverse a shorter part' }); return; }
  let stop = null;
  const ctrl = new AbortController();
  const pb = progressBox('Reversing the clip', { onCancel: () => ctrl.abort() });
  try {
    const blob = await reverseRange(it, c.in, c.out, { signal: ctrl.signal, onProgress: p => pb.set(p) });
    pb.close();
    const [rev] = await ed.storeGenerated([new File([blob], `${it.name.replace(/\.[^.]+$/, '')}-reversed.mp4`, { type: 'video/mp4' })]);
    if (!rev) return;
    cx.set(x => { x.reverseMedia = x.media; x.revIn = x.in; x.revOut = x.out; x.media = rev.id; x.in = 0; x.out = rev.duration || (x.out - x.in); x.srcDur = rev.duration || x.out; x.reverse = true; }, { audio: true });
    toast('Clip reversed', { type: 'ok', fix: 'Tap Reverse again to play it forwards' });
  } catch (e) { pb.close(); if (e.code !== 'cancelled') showError(e, 'Couldn\'t reverse the clip'); }
  void stop;
}
