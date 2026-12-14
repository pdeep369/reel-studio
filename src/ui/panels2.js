// Panels for text, stickers, GIFs, frames, layouts, captions, audio, beats, voice, format and effects on their own row.
import { h, mount } from './dom.js';
import { icon } from './icons.js';
import { btn, field, input, textarea, slider, numField, toggle, segmented, select, colorField, toast, showError, progressBox, sheet } from './widgets.js';
import { store, edit, importMedia } from './app.js';
import { PANELS, timeNudges } from './panels.js';
import { runAI } from './aiui.js';
import { openTryAnother } from './formats.js';
import * as M from '../model.js';
import * as media from '../media.js';
import { FONTS, customFonts, TEXT_PRESETS, TEXT_ANIMS, TEXT_LOOPS, CAPTION_STYLES, registerFont } from '../text.js';
import { EMOJI, STICKERS, FRAMES, LAYOUTS } from '../stickers.js';
import { EFFECTS } from '../fx.js';
import { BEAT_STYLES, SFX, makeBeat, makeSfx } from '../synth.js';
import { bufferToItem, decodeRange, encodeWav, mixdown } from '../audio.js';
import { detectBeats } from '../dsp.js';
import { cutToBeats, spreadLines, tapTimes, appendMedia } from '../edits.js';
import { canTranscribe, canSpeak, transcribe, translateLines, speak, segmentsFromText } from '../ai.js';
import { caps, pickFiles } from '../platform.js';
import * as storage from '../storage.js';
import { clamp, fmtTime } from '../util.js';

const pct = v => Math.round(v) + '%';
const fontOptions = () => [
  { group: 'English', items: FONTS.filter(f => f.tag === 'English').map(f => ({ id: f.name, name: f.name })) },
  { group: 'Hindi', items: FONTS.filter(f => f.tag === 'Hindi').map(f => ({ id: f.name, name: f.name })) },
  { group: 'Gujarati', items: FONTS.filter(f => f.tag === 'Gujarati').map(f => ({ id: f.name, name: f.name })) },
  ...(customFonts.length ? [{ group: 'My fonts', items: customFonts.map(f => ({ id: f.name, name: f.name })) }] : []),
];
async function importFont(ed) {
  const [f] = await pickFiles({ accept: '.ttf,.otf,.woff,.woff2,font/*', multiple: false });
  if (!f) return null;
  const name = f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim().slice(0, 40) || 'My font';
  try { await registerFont(name, f); }
  catch { toast(`"${f.name}" isn't a font this browser can use`, { type: 'error', fix: 'Use a .ttf or .otf file' }); return null; }
  const [it] = await ed.storeGenerated([f]);
  if (it) { const list = (await storage.getKV('fonts').catch(() => null)) || []; list.push({ name, media: it.id }); await storage.setKV('fonts', list).catch(() => {}); }
  toast(`Font "${name}" added`, { type: 'ok' });
  return name;
}
function animChips(list, value, on) { return h('div', { class: 'grid-chips' }, list.map(a => h('button', { type: 'button', class: 'chip', 'aria-pressed': String((value || 'none') === a.id), text: a.name, onClick: () => on(a.id) }))); }
function animSection(cx) {
  const o = cx.item, an = o.anim || {}, id = o.id;
  const set = (fn, k) => { cx.set(x => { x.anim = { ...(x.anim || {}) }; fn(x.anim); }, { key: k ? k + id : null, tl: false }); };
  return [
    h('h3', { class: 'panel-h', text: 'In' }), animChips(TEXT_ANIMS, an.in, v => { set(a => { a.in = v; }); cx.ed.panels.refresh(); cx.ed.seek(o.start); }),
    an.in && an.in !== 'none' ? slider('In duration', Math.round((an.inDur || 0.35) * 10), { min: 1, max: 30, def: 4, fmt: v => (v / 10).toFixed(1) + ' s', onInput: v => set(a => { a.inDur = v / 10; }, 'aid:') }) : null,
    h('h3', { class: 'panel-h', text: 'Out' }), animChips(TEXT_ANIMS, an.out, v => { set(a => { a.out = v; }); cx.ed.panels.refresh(); }),
    an.out && an.out !== 'none' ? slider('Out duration', Math.round((an.outDur || 0.3) * 10), { min: 1, max: 30, def: 3, fmt: v => (v / 10).toFixed(1) + ' s', onInput: v => set(a => { a.outDur = v / 10; }, 'aod:') }) : null,
    h('h3', { class: 'panel-h', text: 'Loop' }), animChips(TEXT_LOOPS, an.loop, v => { set(a => { a.loop = v === 'none' ? null : v; }); cx.ed.panels.refresh(); }),
  ];
}
let textTab = 'text';
PANELS.text = { title: () => 'Text', render(cx) {
  const o = cx.item, id = o.id;
  const set = (fn, key, opts = {}) => cx.set(fn, { key: key ? key + id : null, tl: false, ...opts });
  const tabs = segmented([{ id: 'text', name: 'Text' }, { id: 'style', name: 'Style' }, { id: 'anim', name: 'Animation' }], textTab, v => { textTab = v; cx.ed.panels.refresh(); }, { label: 'Text settings' });
  const body = [];
  if (textTab === 'text') {
    const ta = textarea(o.text, { id: 't-text', rows: 3, onInput: v => set(x => { x.text = v; }, 'txt:', { tl: true }) });
    const fs = select(fontOptions(), o.font, v => { set(x => { x.font = v; }, null); }, { id: 't-font', label: 'Font' });
    body.push(field('Words', ta), field('Font', h('div', { class: 'row tight' }, fs, btn('Import font', { small: true, icon: 'plus', onClick: async () => { const n = await importFont(cx.ed); if (n) { set(x => { x.font = n; }); cx.ed.panels.refresh(); } } }))),
      slider('Size', o.size || 72, { min: 16, max: 300, def: 72, onInput: v => set(x => { x.size = v; }, 'ts:') }),
      h('div', { class: 'row wrap' }, colorField('Colour', o.color || '#ffffff', v => set(x => { x.color = v; x.gradient = null; }, 'tc:')), colorField('Highlight', o.hl || '#ffd400', v => set(x => { x.hl = v; }, 'th:'))),
      field('Alignment', segmented([{ id: 'left', name: 'Left' }, { id: 'center', name: 'Centre' }, { id: 'right', name: 'Right' }], o.align || 'center', v => set(x => { x.align = v; }), { label: 'Alignment' })),
      toggle('Bold', (o.weight || 800) >= 700, v => set(x => { x.weight = v ? 800 : 400; })),
      toggle('CAPITALS', !!o.upper, v => set(x => { x.upper = v; })));
    setTimeout(() => { if (o.text === 'Your text' && document.activeElement !== ta) { ta.focus({ preventScroll: true }); ta.select(); } }, 60);
  } else if (textTab === 'style') {
    body.push(h('div', { class: 'grid-chips' }, TEXT_PRESETS.map(pr => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(o.preset === pr.id), text: pr.name, onClick: () => { set(x => { const { anim, ...props } = pr.props; Object.assign(x, props, { preset: pr.id }); if (anim) x.anim = { ...x.anim, ...anim }; }); cx.ed.panels.refresh(); } }))),
      slider('Outline', o.stroke || 0, { min: 0, max: 30, def: 0, onInput: v => set(x => { x.stroke = v; }, 'tso:') }), colorField('Outline colour', o.strokeColor || '#000000', v => set(x => { x.strokeColor = v; }, 'tsc:')),
      slider('Shadow', Math.round((o.shadow || 0) * 100), { min: 0, max: 100, def: 35, fmt: pct, onInput: v => set(x => { x.shadow = v / 100; }, 'tsh:') }),
      toggle('Background box', !!o.box, v => { set(x => { x.box = v; }); cx.ed.panels.refresh(); }),
      o.box ? h('div', {}, colorField('Box colour', o.boxColor || '#000000', v => set(x => { x.boxColor = v; }, 'tbc:')),
        slider('Box opacity', Math.round((o.boxOpacity ?? 0.55) * 100), { min: 0, max: 100, def: 55, fmt: pct, onInput: v => set(x => { x.boxOpacity = v / 100; }, 'tbo:') }),
        slider('Box corners', o.radius ?? 18, { min: 0, max: 80, def: 18, onInput: v => set(x => { x.radius = v; }, 'tbr:') })) : null,
      slider('Letter spacing', o.spacing || 0, { min: -5, max: 30, def: 0, onInput: v => set(x => { x.spacing = v; }, 'tls:') }),
      slider('Line height', Math.round((o.lh || 1.15) * 100), { min: 80, max: 200, def: 115, fmt: pct, onInput: v => set(x => { x.lh = v / 100; }, 'tlh:') }),
      slider('Text box width', Math.round((o.w || 0.86) * 100), { min: 20, max: 100, def: 86, fmt: pct, onInput: v => set(x => { x.w = v / 100; }, 'tw:') }));
  } else body.push(...animSection(cx));
  return [tabs, ...body];
} };
PANELS.anim = { title: () => 'Animation', render: cx => animSection(cx) };
PANELS.sticker = { title: cx => ({ emoji: 'Emoji', sticker: 'Sticker', frame: 'Frame', effect: 'Effect' }[cx.item.type] || 'Edit'), render(cx) {
  const o = cx.item, id = o.id, set = (fn, key) => cx.set(fn, { key: key ? key + id : null, tl: false });
  if (o.type === 'emoji') return [h('div', { class: 'emoji-grid' }, EMOJI.map(e => h('button', { type: 'button', class: 'emoji', 'aria-label': `Use ${e}`, 'aria-pressed': String(o.char === e), text: e, onClick: () => { set(x => { x.char = e; }); cx.ed.panels.refresh(); } })))];
  if (o.type === 'effect') return [h('div', { class: 'grid-chips' }, EFFECTS.map(e => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(o.kind === e.id), text: e.name, onClick: () => { set(x => { x.kind = e.id; }); cx.ed.panels.refresh(); } }))),
    slider('Strength', Math.round((o.amt ?? 0.8) * 100), { min: 0, max: 100, def: 80, fmt: pct, onInput: v => set(x => { x.amt = v / 100; }, 'ea:') })];
  const list = o.type === 'frame' ? FRAMES : STICKERS, def = list.find(x => x.id === o.kind);
  return [h('div', { class: 'grid-chips' }, list.map(s => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(o.kind === s.id), text: s.name, onClick: () => { set(x => { x.kind = s.id; }); cx.ed.panels.refresh(); } }))),
    def?.text ? field('Text on it', input(o.text || '', { ph: 'Optional', onInput: v => set(x => { x.text = v; }, 'stx:') })) : null,
    h('div', { class: 'row wrap' }, colorField('Colour', o.color || '#ffd400', v => set(x => { x.color = v; }, 'sc1:')), colorField('Second colour', o.color2 || '#ffffff', v => set(x => { x.color2 = v; }, 'sc2:')))];
} };
PANELS.media = { title: cx => (cx.item.type === 'gif' ? 'GIF' : cx.item.type === 'video' ? 'Picture in picture' : 'Picture'), render(cx) {
  const o = cx.item, id = o.id, set = (fn, key) => cx.set(fn, { key: key ? key + id : null, tl: false });
  return [slider('Corners', o.radius || 0, { min: 0, max: 120, def: 0, onInput: v => set(x => { x.radius = v; }, 'mr:') }),
    slider('Border', o.border || 0, { min: 0, max: 40, def: 0, onInput: v => set(x => { x.border = v; }, 'mb:') }), colorField('Border colour', o.borderColor || '#ffffff', v => set(x => { x.borderColor = v; }, 'mbc:')),
    h('div', { class: 'row wrap' }, btn('Colour', { icon: 'color', onClick: () => cx.ed.openPanel('colour') }), btn('Cut-out', { icon: 'chroma', onClick: () => cx.ed.openPanel('cutout') }), o.type === 'video' ? btn('Volume', { icon: 'volume', onClick: () => cx.ed.openPanel('volume') }) : null)];
} };

// ---------------- stickers (nothing selected) ----------------
let stickerTab = 'emoji';
function addOverlay(cx, type, props) {
  const t = cx.ed.time, end = Math.min(Math.max(t + 3, t + 0.5), Math.max(M.duration(store.project), t + 3));
  let newId = null;
  edit(p => { const o = M.newOverlay(type, { start: t, end, ...props }); p.overlays.push(o); newId = o.id; });
  return newId;
}
PANELS.stickers = { title: () => 'Stickers', render(cx) {
  const tabs = segmented([{ id: 'emoji', name: 'Emoji' }, { id: 'stickers', name: 'Stickers' }, { id: 'gif', name: 'GIF & photos' }, { id: 'frames', name: 'Frames' }, { id: 'layouts', name: 'Layouts' }], stickerTab, v => { stickerTab = v; cx.ed.panels.refresh(); }, { label: 'Kind of sticker' });
  const after = id => { if (id) { cx.ed.select({ kind: 'overlay', id }, { keepPanel: true }); } };
  let body;
  if (stickerTab === 'emoji') body = h('div', { class: 'emoji-grid' }, EMOJI.map(e => h('button', { type: 'button', class: 'emoji', 'aria-label': `Add ${e}`, text: e, onClick: () => after(addOverlay(cx, 'emoji', { char: e, y: 0.4, w: 0.22, anim: { in: 'pop', out: 'fade' } })) })));
  else if (stickerTab === 'stickers') body = h('div', { class: 'grid-chips' }, STICKERS.map(s => h('button', { type: 'button', class: 'chip', text: s.name, onClick: () => after(addOverlay(cx, 'sticker', { kind: s.id, y: 0.4, w: 0.34, text: s.id === 'follow' ? '+ Follow' : '', anim: { in: 'pop', out: 'fade' } })) })));
  else if (stickerTab === 'gif') body = h('div', { class: 'dialog' }, h('p', { class: 'mute small', text: 'Add your own GIFs, PNG cut-outs, logos or photos on top of the video.' }),
    btn('Add a GIF or photo', { icon: 'gif', kind: 'primary', onClick: async () => {
      const files = await pickFiles({ accept: 'image/*,.gif', multiple: true }); if (!files.length) return;
      const items = (await importMedia(files)).filter(i => i.type === 'gif' || i.type === 'image');
      let last = null; for (const it of items) last = addOverlay(cx, it.type === 'gif' ? 'gif' : 'image', { media: it.id, y: 0.4, w: 0.45, anim: { in: 'pop', out: 'fade' } });
      after(last);
    } }));
  else if (stickerTab === 'frames') body = h('div', { class: 'dialog' }, h('div', { class: 'grid-chips' }, FRAMES.map(f => h('button', { type: 'button', class: 'chip', text: f.name, onClick: () => after(addOverlay(cx, 'frame', { kind: f.id, start: 0, end: Math.max(M.duration(store.project), 1), w: 1, anim: { in: 'none', out: 'none' }, z: 900 })) }))),
    btn('Use my own PNG frame', { icon: 'frame', onClick: async () => { const files = await pickFiles({ accept: 'image/png,image/webp', multiple: false }); if (!files.length) return; const [it] = await importMedia(files); if (it) after(addOverlay(cx, 'image', { media: it.id, start: 0, end: Math.max(M.duration(store.project), 1), x: 0.5, y: 0.5, w: 1, h: 1, anim: { in: 'none', out: 'none' }, z: 900 })); } }));
  else body = h('div', { class: 'dialog' }, h('p', { class: 'mute small', text: 'Pick a layout, then choose the videos or photos for the other boxes. The clip under the playhead fills the first box.' }),
    h('div', { class: 'layouts' }, LAYOUTS.filter(l => l.slots.length > 1).map(l => h('button', { type: 'button', class: 'layout', 'aria-label': l.name, onClick: () => applyLayout(cx, l).catch(showError) },
      h('span', { class: 'lay-mini' }, l.slots.map(s => h('i', { style: { left: (s.x - s.w / 2) * 100 + '%', top: (s.y - s.h / 2) * 100 + '%', width: s.w * 100 + '%', height: s.h * 100 + '%' } }))), h('span', { text: l.name })))));
  return [tabs, body];
} };
async function applyLayout(cx, l) {
  const p = store.project, act = M.activeMain(p, cx.ed.time)[0];
  if (!act) { toast('Add a clip first', { type: 'warn', fix: 'Layouts place more clips next to the one under the playhead' }); return; }
  const files = await pickFiles({ accept: 'video/*,image/*,.mov', multiple: true });
  if (!files.length) return;
  const items = (await importMedia(files)).filter(i => ['video', 'image', 'gif'].includes(i.type));
  if (!items.length) return;
  const L = M.layout(p).find(x => x.clip.id === act.clip.id), s0 = l.slots[0];
  edit(pr => {
    const c = pr.clips.find(x => x.id === act.clip.id);
    c.tf = { ...c.tf, x: s0.x - 0.5, y: s0.y - 0.5 };
    l.slots.slice(1).forEach((s, i) => {
      const it = items[i % items.length], type = it.type === 'video' ? 'video' : it.type === 'gif' ? 'gif' : 'image';
      pr.overlays.push(M.newOverlay(type, { media: it.id, start: L.start, end: L.end, x: s.x, y: s.y, w: s.w, h: s.h, anim: { in: 'none', out: 'none' }, srcDur: it.duration || 0, volume: 0, mute: true, border: l.id === 'pip' ? 6 : 0, radius: l.id === 'pip' ? 24 : 0 }));
    });
  }, { audio: true });
  toast(`${l.name} layout added`, { type: 'ok', fix: 'Select a box to move it or change its clip' });
}
PANELS.addEffect = { title: () => 'Effects', render(cx) {
  return [h('p', { class: 'mute small', text: 'Adds an effect on its own row from the playhead, over any clips under it. Drag its ends on the timeline to change when it runs.' }),
    h('div', { class: 'grid-chips' }, EFFECTS.map(e => h('button', { type: 'button', class: 'chip', text: e.name, onClick: () => { const id = addOverlay(cx, 'effect', { kind: e.id, amt: 0.8, end: cx.ed.time + 1.5, anim: { in: 'none', out: 'none' } }); cx.ed.select({ kind: 'overlay', id }); cx.ed.openPanel('sticker'); } })))];
} };

// ---------------- captions ----------------
let tapState = null;
PANELS.captions = { title: () => 'Captions', render(cx) {
  const p = store.project, capsData = p.captions, lines = capsData.lines || [];
  const ta = textarea(lines.map(l => l.text).join('\n'), { id: 'cap-lines', rows: 5, ph: 'Type or paste your lines, one caption per line' });
  const textLines = () => ta.value.split('\n').map(s => s.trim()).filter(Boolean);
  const setC = (fn, key) => edit(pr => { pr.captions = { ...pr.captions }; fn(pr.captions); }, { key, tl: !key });
  const dur = M.duration(p);
  const spread = () => { const ls = textLines(); if (!ls.length) { toast('Type some lines first', { type: 'warn', fix: 'One caption per line' }); return; } setC(c => { c.lines = spreadLines(ls, 0, Math.max(0.5, dur)); }); cx.ed.select({ kind: 'captions', id: 'captions' }, { keepPanel: true }); toast(`${ls.length} captions spread over the reel`, { type: 'ok' }); };
  const startTap = () => {
    const ls = textLines(); if (!ls.length) { toast('Type some lines first', { type: 'warn' }); return; }
    tapState = { lines: ls, taps: [] };
    cx.ed.seek(0); cx.ed.play();
    cx.ed.panels.refresh();
  };
  const out = [];
  if (tapState) {
    const n = tapState.taps.length, next = tapState.lines[n];
    out.push(h('div', { class: 'tap-box' }, h('p', { class: 'mute small', text: `Line ${Math.min(n + 1, tapState.lines.length)} of ${tapState.lines.length}` }), h('p', { class: 'tap-next', text: next || 'All lines timed' }),
      next ? btn('Tap when this line starts', { kind: 'primary big', id: 'tap-btn', onClick: () => { tapState.taps.push(cx.ed.time); if (tapState.taps.length >= tapState.lines.length) finishTap(cx); else cx.ed.panels.refresh(); } }) : null,
      btn('Stop', { kind: 'ghost', onClick: () => finishTap(cx) })));
    return out;
  }
  out.push(field('Lines', ta), h('div', { class: 'row wrap' },
    btn('Spread evenly', { icon: 'captions', kind: 'primary', onClick: spread }),
    btn('Tap to time', { icon: 'time', onClick: startTap }),
    lines.length ? btn('Update words', { onClick: () => { const ls = textLines(); setC(c => { c.lines = ls.length === c.lines.length ? c.lines.map((l, i) => ({ ...l, text: ls[i], words: undefined })) : spreadLines(ls, 0, Math.max(0.5, dur)); }); } }) : null));
  const ai = h('div', { class: 'row wrap' },
    btn('Write lines with AI', { icon: 'magic', small: true, onClick: () => writeLinesAI(cx, ta).catch(showError) }),
    canTranscribe() ? btn('Auto captions from speech', { icon: 'mic', small: true, onClick: () => autoCaptions(cx).catch(showError) }) : null,
    lines.length ? btn('Translate', { icon: 'convert', small: true, onClick: () => translateFlow(cx).catch(showError) }) : null,
    dictateButton(ta));
  out.push(ai);
  if (!canTranscribe()) out.push(h('p', { class: 'hint', text: 'Auto captions from speech need an OpenAI or Gemini key in Settings.' }));
  if (lines.length) {
    out.push(h('h3', { class: 'panel-h', text: 'Look' }),
      h('div', { class: 'grid-chips' }, CAPTION_STYLES.map(s => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(capsData.style === s.id), text: s.name, onClick: () => { setC(c => { c.style = s.id; }); cx.ed.panels.refresh(); } }))),
      field('Font', select(fontOptions(), capsData.font || 'Poppins', v => setC(c => { c.font = v; }), { id: 'cap-font', label: 'Caption font' })),
      slider('Size', capsData.size || 64, { min: 24, max: 140, def: 64, onInput: v => setC(c => { c.size = v; }, 'capsz') }),
      slider('Height on screen', Math.round((capsData.y ?? 0.7) * 100), { min: 10, max: 90, def: 70, fmt: pct, onInput: v => setC(c => { c.y = v / 100; }, 'capy') }),
      h('div', { class: 'row wrap' }, colorField('Text', capsData.color || '#ffffff', v => setC(c => { c.color = v; }, 'capc')), colorField('Highlight', capsData.hi || '#ffd400', v => setC(c => { c.hi = v; }, 'caph')), colorField('Box', capsData.box || '#000000', v => setC(c => { c.box = v; }, 'capb'))),
      h('h3', { class: 'panel-h', text: 'Each line' }),
      h('div', { class: 'cap-list' }, lines.map((l, i) => h('div', { class: 'cap-row' },
        input(l.text, { onChange: v => setC(c => { c.lines = c.lines.map((x, k) => (k === i ? { ...x, text: v, words: undefined } : x)); }) }),
        h('div', { class: 'row tight' },
          numField('From', l.start, { time: true, min: 0, step: 0.1, nudges: [[-0.1, '−'], [0.1, '+']], onChange: v => setC(c => { c.lines = c.lines.map((x, k) => (k === i ? { ...x, start: v, end: Math.max(v + 0.2, x.end) } : x)); }) }),
          numField('To', l.end, { time: true, min: 0.2, step: 0.1, nudges: [[-0.1, '−'], [0.1, '+']], onChange: v => setC(c => { c.lines = c.lines.map((x, k) => (k === i ? { ...x, end: Math.max(x.start + 0.2, v) } : x)); }) })),
        h('button', { type: 'button', class: 'linkish', text: 'Delete', 'aria-label': `Delete caption ${i + 1}`, onClick: () => { setC(c => { c.lines = c.lines.filter((_, k) => k !== i); }); cx.ed.panels.refresh(); } })))),
      btn('Delete all captions', { icon: 'trash', kind: 'danger', small: true, onClick: () => { setC(c => { c.lines = []; }); cx.ed.select(null); } }));
  }
  return out;
} };
function finishTap(cx) {
  const st = tapState; tapState = null; cx.ed.pause();
  if (st && st.taps.length) { edit(pr => { pr.captions = { ...pr.captions, lines: tapTimes(st.lines, st.taps, M.duration(pr)) }; }); toast(`${st.taps.length} captions timed`, { type: 'ok' }); }
  cx.ed.panels.refresh();
}
async function writeLinesAI(cx, ta) {
  const m = store.project.meta || {};
  const subj = m.subject || store.project.name;
  const n = Math.max(3, Math.round(M.duration(store.project) / 2.5));
  const ans = await runAI(`Write ${n} short on-screen caption lines (max 6 words each) for an Instagram reel about "${subj}". Natural, warm, no hashtags. Use the same language and script as the subject. Return ONLY a JSON array of strings.`, { json: true, what: 'writing caption lines' });
  if (!ans) return;
  const arr = Array.isArray(ans) ? ans.map(String).filter(Boolean) : [];
  if (!arr.length) { toast('The AI answer had no lines', { type: 'warn', fix: 'Try again' }); return; }
  ta.value = arr.join('\n');
  toast('Lines written', { type: 'ok', fix: 'Edit them, then tap Spread evenly or Tap to time' });
}
async function autoCaptions(cx) {
  const p = store.project, d = M.duration(p);
  const pb = progressBox('Making captions from speech', { note: 'Preparing the sound…' });
  try {
    const buf = await mixdown({ ...p, audio: p.audio.filter(a => a.kind === 'voice') }, { sampleRate: 16000 });
    pb.set(0.4, 'Sending the sound to the speech service…');
    const segs = await transcribe(encodeWav(buf, { mono: true, rate: 16000 }), { duration: d });
    pb.close();
    if (!segs.length) { toast('No speech was found', { type: 'warn', fix: 'Check that the clips have voices and are not muted' }); return; }
    edit(pr => { pr.captions = { ...pr.captions, lines: segs.map(s => ({ text: s.text, start: s.start, end: s.end, words: s.words })), style: pr.captions.style === 'clean' ? 'highlight' : pr.captions.style }; });
    cx.ed.select({ kind: 'captions', id: 'captions' }, { keepPanel: true });
    toast(`${segs.length} captions made`, { type: 'ok', fix: 'Check the words, they can be edited in the list' });
  } catch (e) { pb.close(); throw e; }
}
async function translateFlow(cx) {
  const lang = await new Promise(res => { let sh = null; sh = sheet('Translate the captions into', h('div', { class: 'row wrap' }, ['Hindi', 'Gujarati', 'English'].map(l => btn(l, { onClick: () => { res(l); sh.close(); } }))), { onClose: () => res(null) }); });
  if (!lang) return;
  const lines = store.project.captions.lines.map(l => l.text);
  const prompt = `Translate these short video caption lines into ${lang}. Keep each line short and natural for a reel. Use the native script. Return ONLY a JSON array of ${lines.length} strings in the same order.\n\n${JSON.stringify(lines)}`;
  let out;
  try { out = await translateLines(lines, lang); }
  catch (e) { if (e.code !== 'paste') throw e; const ans = await runAI(prompt, { json: true, what: 'translating' }); if (!ans) return; out = ans; }
  if (!Array.isArray(out) || out.length !== lines.length) { toast('The translation came back with a different number of lines', { type: 'warn', fix: 'Try again' }); return; }
  edit(pr => { pr.captions = { ...pr.captions, lines: pr.captions.lines.map((l, i) => ({ ...l, text: String(out[i]), words: undefined })), font: lang === 'Gujarati' ? 'Noto Sans Gujarati' : lang === 'Hindi' ? 'Noto Sans Devanagari' : pr.captions.font }; });
  cx.ed.panels.refresh();
  toast(`Captions translated into ${lang}`, { type: 'ok' });
}
let dictTarget = null, dictSubs = null;
function dictateButton(ta) {
  const d = caps.dictation; if (!d) return null;
  dictTarget = ta;
  const b = btn(d.active && d.active() ? 'Stop dictating' : 'Dictate', { icon: 'mic', small: true });
  b.addEventListener('click', () => {
    if (d.active && d.active()) { d.stop().catch(() => {}); return; }
    if (!dictSubs) dictSubs = [
      d.onFinal(({ text }) => { const t = String(text || '').trim(); if (t && dictTarget) dictTarget.value = (dictTarget.value.trim() ? dictTarget.value.replace(/\s*$/, '\n') : '') + t; }),
      d.onState(({ state, reason }) => { const lab = document.querySelector('#dictate-btn span'); if (lab) lab.textContent = state === 'idle' ? 'Dictate' : 'Stop dictating'; if (state === 'idle' && reason && ['not_granted', 'unavailable', 'upstream_error', 'rate_limited'].includes(reason)) toast('Dictation stopped', { type: 'warn', fix: reason === 'not_granted' ? 'Allow the microphone for this page, or type the lines' : 'Try again in a moment, or type the lines' }); }),
    ];
    d.start().catch(e => { if (e && e.code === 'not_granted') toast('The microphone isn\'t allowed here', { type: 'warn', fix: 'Type the lines instead' }); else if (e && !['stopped', 'dismissed'].includes(e.code)) toast('Dictation isn\'t available right now', { type: 'warn', fix: 'Type the lines instead' }); });
  });
  b.id = 'dictate-btn';
  return b;
}

// ---------------- audio ----------------
PANELS.audio = { title: () => 'Audio', render(cx) {
  const p = store.project;
  const addFiles = async (accept, kind) => {
    const files = await pickFiles({ accept, multiple: true }); if (!files.length) return;
    const items = (await importMedia(files)).filter(i => i.type === 'audio' || (i.type === 'video' && i.hasAudio !== false));
    if (!items.length) { toast('No sound found in those files', { type: 'warn', fix: 'Pick MP3, M4A or WAV songs, or videos with sound' }); return; }
    let ids = [];
    edit(pr => { ids = appendMedia(pr, items.map(it => (it.type === 'video' ? { ...it, type: 'audio' } : it)), { at: cx.ed.time }); for (const a of pr.audio) if (ids.includes(a.id)) { a.kind = kind; if (kind === 'voice') a.duck = false; } }, { audio: true });
    toast(`${items.length} sound file${items.length > 1 ? 's' : ''} added at ${fmtTime(cx.ed.time, 1)}`, { type: 'ok', fix: 'Drag them on the timeline, or select one to change its volume' });
  };
  let style = 'pop';
  return [
    btn('Add music from this device', { icon: 'music', kind: 'primary', onClick: () => addFiles('audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac', 'music').catch(showError) }),
    h('div', { class: 'row wrap' }, btn('Sound from a video', { icon: 'video', onClick: () => addFiles('video/*,.mov,.MOV', 'music').catch(showError) }), btn('Add a voice note', { icon: 'mic', onClick: () => addFiles('audio/*,.m4a,.mp3,.wav,.ogg,.opus,.amr', 'voice').catch(showError) })),
    h('h3', { class: 'panel-h', text: 'Built-in beats' }), h('p', { class: 'hint', text: 'Original music made here, safe to post. It lasts as long as the reel.' }),
    select(BEAT_STYLES.map(s => ({ id: s.id, name: `${s.name} (${s.bpm} BPM)` })), style, v => { style = v; }, { label: 'Beat style' }),
    btn('Add this beat', { icon: 'beat', onClick: async () => {
      const st = BEAT_STYLES.find(s => s.id === style), len = Math.max(3, M.duration(store.project));
      const t = toast('Making the beat…', { ms: 30000 });
      try { const it = bufferToItem(await makeBeat(style, st.bpm, len + 0.5), `${st.name} beat`); await cx.ed.storeItem(it); edit(pr => { const a = M.newAudioClip(it, { start: 0, kind: 'beat', volume: 0.9, fadeOut: 1.2 }); a.beats = Array.from({ length: Math.floor(len * st.bpm / 60) + 1 }, (_, k) => +(k * 60 / st.bpm).toFixed(3)); pr.audio.push(a); }, { audio: true }); t.remove(); toast(`${st.name} beat added`, { type: 'ok' }); }
      catch (e) { t.remove(); showError(e, 'Couldn\'t make the beat'); }
    } }),
    h('h3', { class: 'panel-h', text: 'Sound effects' }),
    h('div', { class: 'grid-chips' }, SFX.map(s => h('button', { type: 'button', class: 'chip', text: s.name, onClick: async () => { try { const it = bufferToItem(await makeSfx(s.id), s.name); await cx.ed.storeItem(it); edit(pr => { pr.audio.push(M.newAudioClip(it, { start: cx.ed.time, kind: 'sfx', volume: 0.9, duck: false })); }, { audio: true }); } catch (e) { showError(e); } } }))),
    h('h3', { class: 'panel-h', text: 'Music under speech' }),
    toggle('Lower the music when clips have speech (ducking)', p.ducking?.on !== false, v => edit(pr => { pr.ducking = { ...pr.ducking, on: v }; }, { audio: true, tl: false })),
    slider('Music level under speech', Math.round((p.ducking?.level ?? 0.3) * 100), { min: 5, max: 90, def: 30, fmt: pct, onInput: v => edit(pr => { pr.ducking = { ...pr.ducking, level: v / 100 }; }, { key: 'duck', audio: true, tl: false }) }),
    canSpeak() ? h('div', {}, h('h3', { class: 'panel-h', text: 'AI voice-over' }), voiceOver(cx)) : null,
  ];
} };
function voiceOver(cx) {
  const ta = textarea('', { rows: 3, ph: 'Words for the voice-over' });
  return h('div', { class: 'dialog' }, ta, btn('Make the voice-over', { icon: 'mic', onClick: async () => {
    if (!ta.value.trim()) return;
    const t = toast('Making the voice…', { ms: 60000 });
    try { const blob = await speak(ta.value.trim()); const [it] = await cx.ed.storeGenerated([new File([blob], 'voice-over.mp3', { type: 'audio/mpeg' })]); t.remove(); if (it) edit(pr => { pr.audio.push(M.newAudioClip(it, { start: cx.ed.time, kind: 'voice', duck: false })); }, { audio: true }); }
    catch (e) { t.remove(); showError(e); }
  } }));
}
PANELS.beats = { title: () => 'Beats', render(cx) {
  const a = cx.item, it = media.getItem(a.media);
  return [h('p', { class: 'hint', text: 'Find the beats of this song, then move every cut onto a beat.' }),
    a.beats?.length ? h('p', { class: 'mute small', text: `${a.beats.length} beats found${a.bpm ? ` (${Math.round(a.bpm)} BPM)` : ''}. They show as marks on the song and cuts snap to them.` }) : null,
    h('div', { class: 'row wrap' },
      btn(a.beats?.length ? 'Find the beats again' : 'Detect beats', { icon: 'beat', kind: a.beats?.length ? '' : 'primary', onClick: async () => {
        if (!it) return;
        const t = toast('Listening for the beat…', { ms: 60000 });
        try {
          const buf = await decodeRange(it, a.in, Math.min(a.out, a.in + 120));
          const mono = new Float32Array(buf.length); for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / buf.numberOfChannels; }
          const r = detectBeats(mono, buf.sampleRate);
          let period = r.period || 0.5; while (60 / period < 70) period /= 2; while (60 / period > 180) period *= 2;
          const beats = []; for (let tt = (r.offset || 0) % period; tt < a.out - a.in; tt += period) beats.push(+(a.in + tt).toFixed(3));
          cx.set(x => { x.beats = beats; x.bpm = 60 / period; });
          t.remove(); cx.ed.panels.refresh();
          toast(`${beats.length} beats found (${Math.round(60 / period)} BPM)`, { type: 'ok' });
        } catch (e) { t.remove(); showError(e, 'Couldn\'t find the beat'); }
      } }),
      a.beats?.length ? btn('Cut to beat', { icon: 'split', onClick: () => {
        let n = 0; const times = a.beats.map(b => a.start + b - a.in);
        edit(pr => { n = cutToBeats(pr, times); }, { audio: true });
        toast(n ? `${n} cuts moved onto the beat` : 'The cuts are already on the beat', { type: 'ok' });
      } }) : null)];
} };
PANELS.voice = { title: () => 'Voice', render(cx) {
  const a = cx.item, id = a.id;
  return [toggle('Reduce background noise', !!a.denoise, v => cx.set(x => { x.denoise = v; }, { audio: true, tl: false })),
    slider('Pitch', a.pitch || 0, { min: -12, max: 12, def: 0, fmt: v => (v > 0 ? '+' : '') + v + ' semitones', onInput: v => cx.set(x => { x.pitch = v; }, { key: 'pitch:' + id, audio: true, tl: false }) }),
    h('p', { class: 'hint', text: 'Pitch makes a voice higher or lower without changing its speed.' })];
} };

// ---------------- format ----------------
PANELS.format = { title: () => 'Format', render(cx) {
  const p = store.project;
  const setAspect = v => { edit(pr => { const [w, hh] = M.ASPECTS[v]; pr.aspect = v; pr.w = w; pr.h = hh; }); cx.ed.resize(); };
  return [
    field('Shape', segmented([{ id: '9:16', name: '9:16 Reel' }, { id: '4:5', name: '4:5 Post' }, { id: '1:1', name: '1:1 Square' }, { id: '16:9', name: '16:9 YouTube' }], p.aspect, setAspect, { label: 'Shape' })),
    field('Background (where the video doesn\'t fill the frame)', segmented([{ id: 'blur', name: 'Blurred video' }, { id: 'color', name: 'Colour' }, { id: 'brand', name: 'Brand colour' }], p.bg?.type || 'blur', v => { edit(pr => { pr.bg = { ...pr.bg, type: v }; }, { tl: false }); cx.ed.panels.refresh(); }, { label: 'Background' })),
    p.bg?.type === 'color' ? colorField('Background colour', p.bg.color || '#000000', v => edit(pr => { pr.bg = { ...pr.bg, color: v }; }, { key: 'bgc', tl: false })) : null,
    toggle('Use my brand kit on this reel (watermark, brand frame colours)', p.meta?.useBrand !== false, v => edit(pr => { pr.meta = { ...pr.meta, useBrand: v }; }, { tl: false })),
    p.meta?.formatId ? btn('Try another format', { icon: 'film', onClick: openTryAnother }) : null,
  ];
} };
export { addOverlay, clamp, timeNudges, numField };
