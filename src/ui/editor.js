// Editor: top bar, live preview with direct manipulation, transport, timeline, toolbar, panels, shortcuts and the Issues check.
import { h, mount } from './dom.js';
import { icon } from './icons.js';
import { btn, iconBtn, toast, showError, sheet, askText } from './widgets.js';
import { store, bus, edit, undo, redo, canUndo, canRedo, back, go, registerScreen, openProject, flushSave, importMedia, exportProjectFile, restoreMedia, saveMyFormat } from './app.js';
import { createTimeline } from './timeline.js';
import { PANELS, context, toolsFor, tfGet, tfSet, activeRegion, setActiveRegion, reverseClip } from './panels.js';
import './panels2.js';
import { openTryAnother } from './formats.js';
import { maybeShowTips, showTips } from './tips.js';
import { SHORTCUTS } from '../help.js';
import { createPlayer } from '../player.js';
import * as M from '../model.js';
import * as media from '../media.js';
import * as storage from '../storage.js';
import { checkProject } from '../issues.js';
import { regionAt } from '../removal.js';
import { kfValue } from '../keyframes.js';
import { pickFiles, env } from '../platform.js';
import { appendMedia } from '../edits.js';
import { fmtTime, clamp, debounce } from '../util.js';

const VALID = {
  timing: ['clip', 'overlay', 'audio'], speed: ['clip'], transition: ['clip'], colour: ['clip', 'overlay', null], card: ['clip'], effects: ['clip'], volume: ['clip', 'overlay', 'audio'],
  remove: ['clip'], cutout: ['clip', 'overlay'], transform: ['clip', 'overlay'], keyframe: ['clip', 'overlay'], text: ['overlay'], anim: ['overlay'], sticker: ['overlay'], media: ['overlay'],
  stickers: [null], captions: [null, 'captions'], audio: [null], addEffect: [null], format: [null], beats: ['audio'], voice: ['audio'],
};
const SAFE = { top: 220 / 1920, bottom: 320 / 1920, right: 120 / 1080 };
export let openExport = null;
export function setExportHandler(fn) { openExport = fn; }

registerScreen('editor', async params => {
  if (params.id && (!store.project || store.project.id !== params.id)) await openProject(params.id);
  if (!store.project) return null;
  return buildEditor();
});

function buildEditor() {
  const pv = h('canvas', { id: 'pv', class: 'pv' });
  const ui = h('div', { id: 'pv-ui', class: 'pv-ui' });
  const selBox = h('div', { class: 'sel-box', hidden: true }, h('span', { class: 'hd scale', 'data-h': 'scale', 'aria-hidden': 'true' }), h('span', { class: 'hd rot', 'data-h': 'rotate', 'aria-hidden': 'true' }));
  const clipBox = h('div', { class: 'clip-box', hidden: true });
  const regBox = h('div', { class: 'reg-box', hidden: true, 'data-h': 'region' }, h('span', { class: 'hd scale', 'data-h': 'region-scale', 'aria-hidden': 'true' }));
  const patchBox = h('div', { class: 'patch-box', hidden: true, 'data-h': 'patch' });
  const guideV = h('div', { class: 'guide v', hidden: true }), guideH = h('div', { class: 'guide hz', hidden: true });
  const safe = h('div', { class: 'safe', hidden: true }, h('i', { class: 's-top' }), h('i', { class: 's-bot' }), h('i', { class: 's-right' }), h('span', { text: 'Instagram covers the shaded parts' }));
  ui.append(clipBox, safe, regBox, patchBox, selBox, guideV, guideH);
  const pvWrap = h('div', { class: 'pv-wrap' }, pv, ui);
  const stage = h('section', { class: 'stage', 'aria-label': 'Preview' }, pvWrap);
  const empty = h('div', { class: 'stage-empty' }, h('p', { text: 'Add videos and photos to start.' }), btn('Add clips', { kind: 'primary', icon: 'plus', onClick: () => ed.addClips() }));
  stage.appendChild(empty);
  const playBtn = iconBtn('play', 'Play', () => ed.toggle(), { id: 'play' });
  const tc = h('span', { class: 'tc', id: 'tc' });
  const safeBtn = iconBtn('frame', 'Safe zones', () => { safe.hidden = !safe.hidden; safeBtn.setAttribute('aria-pressed', String(!safe.hidden)); }, { active: false });
  const undoBtn = iconBtn('undo', 'Undo', () => { if (undo()) toast('Undone', { ms: 1200 }); });
  const redoBtn = iconBtn('redo', 'Redo', () => { if (redo()) toast('Redone', { ms: 1200 }); });
  const zoomOut = iconBtn('zoomOut', 'Zoom timeline out', () => ed.timeline.zoom(1 / 1.4)), zoomIn = iconBtn('zoomIn', 'Zoom timeline in', () => ed.timeline.zoom(1.4));
  zoomOut.classList.add('zoom'); zoomIn.classList.add('zoom');
  const transport = h('div', { class: 'transport' }, h('div', { class: 't-left' }, tc), playBtn, h('div', { class: 't-right' }, undoBtn, redoBtn, h('span', { class: 'sep' }), safeBtn, zoomOut, zoomIn));
  const savedEl = h('span', { class: 'saved', 'aria-live': 'polite', text: 'Saved' });
  const issuesBtn = h('button', { type: 'button', class: 'icon-btn issues', id: 'issues-btn', 'aria-label': 'Issues: 0', title: 'Issues', 'data-count': '0', onClick: () => showIssues() }, icon('warn', 20), h('b', { text: '' }));
  const nameBtn = h('button', { type: 'button', class: 'ed-name', id: 'ed-name', title: 'Rename', onClick: async () => { const n = await askText('Rename reel', store.project.name); if (n && n.trim()) { edit(p => { p.name = n.trim(); }, { tl: false }); nameBtn.textContent = n.trim(); } } });
  nameBtn.textContent = store.project.name;
  const exportBtn = btn('Export', { kind: 'primary', icon: 'export', onClick: () => (openExport ? openExport(ed) : toast('Export is loading', { type: 'warn' })) });
  exportBtn.id = 'export-btn';
  const bar = h('header', { class: 'edbar' }, btn('', { icon: 'back', kind: 'ghost', title: 'Back', onClick: () => back() }), nameBtn, h('span', { class: 'grow' }), savedEl, issuesBtn, iconBtn('more', 'More', () => moreMenu()), exportBtn);

  const ed = { get time() { return player.time; }, get playing() { return player.playing; }, dockGroup: null };
  const player = createPlayer({
    canvas: pv, getProject: () => store.project, getBrand: () => store.brand, scale: 0.4,
    getRest: () => (store.sel && store.sel.kind === 'overlay' ? new Set([store.sel.id]) : null),
    onTime: () => { updateTC(); ed.timeline && (ed.playing ? ed.timeline.setTime(player.time) : null); drawUI(); },
    onState: ({ playing }) => { mount(playBtn, icon(playing ? 'pause' : 'play')); playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play'); if (!playing) ed.timeline.setTime(player.time); },
    onError: e => showError(e),
  });
  ed.player = player;
  const timeline = createTimeline(ed);
  ed.timeline = timeline;
  const panelTitle = h('h2', {});
  const panelBody = h('div', { class: 'panel-body' });
  const panelHint = h('div', { class: 'panel-hint' }, h('p', { text: 'Tap a clip, text or sound on the timeline or the preview to edit it.' }), h('p', { class: 'mute small', text: 'With nothing selected, the tools below add text, captions, stickers, music and effects.' }));
  const panel = h('aside', { id: 'panel', class: 'panel', 'aria-label': 'Tool settings' }, h('header', { class: 'panel-head' }, panelTitle, iconBtn('check', 'Done', () => ed.closePanel())), panelBody, panelHint);
  const toolbar = h('nav', { id: 'toolbar', class: 'toolbar', 'aria-label': 'Tools' });
  let current = null;
  const panels = {
    get current() { return current; },
    open(name) { current = name; panel.classList.add('open'); this.refresh(); },
    close() { current = null; panel.classList.remove('open'); mount(panelBody); },
    refresh() {
      if (!current) return;
      const def = PANELS[current]; if (!def) { this.close(); return; }
      const cx = context(ed);
      try { panelTitle.textContent = def.title(cx); mount(panelBody, ...def.render(cx)); }
      catch (e) { console.error(e); showError(e, 'This panel couldn\'t open'); this.close(); }
    },
    refreshSoon: debounce(() => panels.refresh(), 120),
  };
  ed.panels = panels;

  // ---------- API used by timeline and panels ----------
  Object.assign(ed, {
    seek(t, { fromTimeline = false } = {}) { player.seek(t); if (!fromTimeline) timeline.setTime(player.time, true); updateTC(); drawUI(); if (current && ['volume', 'keyframe', 'remove', 'transform'].includes(current)) panels.refreshSoon(); },
    play() { player.play(); }, pause() { player.pause(); }, toggle() { player.toggle(); },
    setDock(g) { ed.dockGroup = g; renderTools(); },
    editAtPlayhead() {
      const p = store.project, a = M.activeMain(p, player.time);
      const it = a.length ? a[a.length - 1].clip : p.clips[0];
      if (!it) { toast('Add clips first', { type: 'warn', fix: 'Tap Add, then Add clips' }); return; }
      ed.select({ kind: 'clip', id: it.id });
    },
    select(sel, { keepPanel = false } = {}) {
      store.sel = sel && sel.id ? sel : null;
      ed.dockGroup = null;
      renderTools(); timeline.refresh(); drawUI(); if (!player.playing) player.renderNow();
      if (current && !keepPanel) {
        const cx = context(ed), ok = VALID[current] ? VALID[current].includes(cx.kind) : true;
        const typeOk = !cx.item || cx.kind !== 'overlay' || (current === 'text' ? cx.item.type === 'text' : current === 'media' ? ['gif', 'image', 'video'].includes(cx.item.type) : current === 'sticker' ? ['emoji', 'sticker', 'frame', 'effect'].includes(cx.item.type) : true);
        if (ok && typeOk) panels.refresh(); else panels.close();
      }
    },
    openPanel(name) { if (!store.project) return; panels.open(name); },
    closePanel() { panels.close(); drawUI(); },
    tapEmpty() { if (store.sel) ed.select(null); },
    resize: () => sizeStage(),
    async addClips() {
      const files = await pickFiles({ accept: 'video/*,image/*,audio/*,.mov,.MOV,.heic', multiple: true });
      if (!files.length) return;
      const t = toast(`Adding ${files.length} file${files.length > 1 ? 's' : ''}…`, { ms: 60000 });
      let items = [];
      try { items = await importMedia(files); } finally { t.remove(); }
      if (!items.length) return;
      const sel = store.sel && store.sel.kind === 'clip' ? store.project.clips.findIndex(c => c.id === store.sel.id) : -1;
      let ids = [];
      edit(p => { ids = appendMedia(p, items, { at: player.time, after: sel >= 0 ? sel : p.clips.length - 1 }); }, { audio: true });
      sizeStage(); ed.dockGroup = null; renderTools();
      toast(`${items.length} added`, { type: 'ok', ms: 2000 });
      return ids;
    },
    addText() {
      const t = player.time, d = M.duration(store.project);
      let id = null;
      edit(p => { const o = M.newOverlay('text', { text: 'Your text', start: Math.min(t, Math.max(0, d - 0.5)), end: Math.min(t, Math.max(0, d - 0.5)) + 3, y: 0.42 }); p.overlays.push(o); id = o.id; });
      ed.select({ kind: 'overlay', id }); panels.open('text');
    },
    async addPip() {
      const files = await pickFiles({ accept: 'video/*,image/*,.mov,.gif', multiple: false });
      if (!files.length) return;
      const [it] = await importMedia(files); if (!it) return;
      const t = player.time, type = it.type === 'video' ? 'video' : it.type === 'gif' ? 'gif' : 'image';
      let id = null;
      edit(p => { const o = M.newOverlay(type, { media: it.id, start: t, end: t + (it.type === 'video' ? Math.min(it.duration || 3, 8) : 3), x: 0.72, y: 0.3, w: 0.42, srcDur: it.duration || 0, radius: 24, border: 6, anim: { in: 'pop', out: 'fade' } }); p.overlays.push(o); id = o.id; }, { audio: true });
      ed.select({ kind: 'overlay', id });
    },
    splitSelected() {
      const sel = store.sel, p = store.project;
      let id = sel && sel.kind !== 'captions' ? sel.id : null;
      if (!id) { const a = M.activeMain(p, player.time); id = a.length ? a[a.length - 1].clip.id : null; }
      if (!id) { toast('Nothing to split here', { type: 'warn', fix: 'Move the playhead over a clip' }); return; }
      let made = null;
      edit(pr => { made = M.splitAt(pr, id, player.time); }, { audio: true });
      if (!made) { undo(); toast('Move the playhead inside the item to split it', { type: 'warn', fix: 'It can\'t be split right at its start or end' }); return; }
      const f = M.findItem(store.project, id);
      ed.select({ kind: f.kind, id });
    },
    duplicateSelected() { const s = store.sel; if (!s || s.kind === 'captions') return; let nid = null; edit(p => { nid = M.duplicateItem(p, s.id); }, { audio: true }); if (nid) ed.select({ kind: s.kind, id: nid }); },
    deleteSelected() {
      const s = store.sel; if (!s) return;
      if (s.kind === 'captions') edit(p => { p.captions = { ...p.captions, lines: [] }; });
      else edit(p => { M.removeItem(p, s.id); }, { audio: true });
      ed.select(null); panels.close(); sizeStage();
      toast('Deleted', { ms: 2500, action: { label: 'Undo', fn: () => undo() } });
    },
    async replaceSelected() {
      const s = store.sel; if (!s) return;
      const f = M.findItem(store.project, s.id); if (!f) return;
      const accept = f.kind === 'audio' ? 'audio/*,video/*' : 'video/*,image/*,.mov,.gif';
      const files = await pickFiles({ accept, multiple: false }); if (!files.length) return;
      const [it] = await importMedia(files); if (!it) return;
      edit(p => {
        const x = M.findItem(p, s.id).item;
        if (f.kind === 'clip') { const len = M.clipLen(x); x.media = it.id; x.reverse = false; x.reverseMedia = null; x.regions = []; if (it.type === 'video') { x.kind = 'video'; x.in = 0; x.srcDur = it.duration || 0; x.out = Math.min(it.duration || len, len * (x.speed || 1) * M.curveMean(x.curve)); } else { x.kind = 'image'; x.dur = len; } }
        else if (f.kind === 'overlay') { x.media = it.id; x.type = it.type === 'video' ? 'video' : it.type === 'gif' ? 'gif' : 'image'; x.srcDur = it.duration || 0; x.in = 0; }
        else { const len = M.audioLen(x); x.media = it.id; x.in = 0; x.srcDur = it.duration || 0; x.out = Math.min(it.duration || len, len); x.label = it.name; x.beats = []; }
      }, { audio: true });
      toast('Replaced, edits kept', { type: 'ok' });
    },
    async freezeFrame() {
      const s = store.sel, p = store.project; if (!s || s.kind !== 'clip') return;
      const c = p.clips.find(x => x.id === s.id), it = media.getItem(c.media); if (!it || c.kind !== 'video') return;
      const local = clamp(player.time - M.clipStart(p, c.id), 0, M.clipLen(c));
      const cv = await media.frameAt(it, M.sourceTime(c, local), Math.min(1280, it.w || 1080));
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.92));
      const [img] = await ed.storeGenerated([new File([blob], `freeze-${Math.round(local * 10)}.jpg`, { type: 'image/jpeg' })]);
      if (!img) return;
      edit(pr => { const k = pr.clips.findIndex(x => x.id === c.id); const sid = M.splitAt(pr, c.id, player.time); const at = sid ? k + 1 : k + 1; const f = M.newClip(img, { dur: 2, grade: c.grade, filter: c.filter, amt: c.amt, label: 'Freeze frame' }); pr.clips.splice(at, 0, f); }, { audio: true });
      toast('Freeze frame added (2 s)', { type: 'ok', fix: 'Change its length with Timing' });
    },
    reverseSelected() { return reverseClip(ed, context(ed)); },
    async storeGenerated(files) { return importMedia(files); },
    async storeItem(it) { if (!store.ui.storageOk) return; try { await storage.putMedia(media.metaOf(it), it.blob); } catch { toast('Couldn\'t keep that sound for auto-save', { type: 'warn', fix: 'Save a project file before closing' }); } },
    previewTransition(i) { const L = M.layout(store.project); const nx = L[i + 1]; if (!nx) return; player.pause(); ed.seek(Math.max(0, nx.start - 0.6)); player.play(); setTimeout(() => { if (player.playing) player.pause(); }, 1600); },
    boxRect(id) { const r = boxCss(id); if (!r) return null; const b = pvWrap.getBoundingClientRect(); return { x: b.left + r.cx, y: b.top + r.cy, w: r.w, h: r.h }; },
  });

  function renderTools() { toolbar.classList.toggle('root', !store.sel && !ed.dockGroup); mount(toolbar, ...toolsFor(context(ed))); }

  // ---------- sizing ----------
  let cssW = 0, cssH = 0;
  function sizeStage() {
    const p = store.project; if (!p) return;
    empty.hidden = p.clips.length > 0 || p.overlays.length > 0;
    pvWrap.hidden = !empty.hidden;
    const r = stage.getBoundingClientRect(), pad = 12;
    const aw = Math.max(60, r.width - pad * 2), ah = Math.max(60, r.height - pad * 2), ar = p.w / p.h;
    cssW = Math.floor(Math.min(aw, ah * ar)); cssH = Math.floor(cssW / ar);
    pvWrap.style.width = cssW + 'px'; pvWrap.style.height = cssH + 'px';
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    player.setScale(Math.min(1, Math.min(cssW * dpr, 720) / p.w));
    drawUI();
  }
  const ro = new ResizeObserver(() => sizeStage()); ro.observe(stage);

  // ---------- time display ----------
  function updateTC() { const d = M.duration(store.project); tc.textContent = window.innerWidth < 420 ? `${fmtTime(player.time, 1)} / ${fmtTime(d, 0)}` : `${fmtTime(player.time, 1)} / ${fmtTime(d, 1)}`; }

  // ---------- preview handles ----------
  const kOf = () => (pv.width ? cssW / pv.width : 1);
  function boxCss(id) {
    const b = (player.boxes || []).find(x => x.id === id); if (!b) return null;
    const k = kOf(); return { cx: b.cx * k, cy: b.cy * k, w: b.w * k, h: b.h * k, rot: b.rot || 0 };
  }
  function clipFrame(c) {
    const it = media.getItem(c.media); if (!it) return null;
    const p = store.project, local = clamp(player.time - M.clipStart(p, c.id), 0, M.clipLen(c));
    const iw = it.w || 1080, ih = it.h || 1920, base = c.fit === 'fit' ? Math.min(cssW / iw, cssH / ih) : Math.max(cssW / iw, cssH / ih);
    const s = kfValue(c.kf?.s, local, c.tf?.s ?? 1), x = kfValue(c.kf?.x, local, c.tf?.x || 0), y = kfValue(c.kf?.y, local, c.tf?.y || 0);
    const dw = iw * base * s, dh = ih * base * s;
    return { x0: cssW / 2 + x * cssW - dw / 2, y0: cssH / 2 + y * cssH - dh / 2, dw, dh, srcT: M.sourceTime(c, local) };
  }
  function place(el, x, y, w, hh, rot = 0) { el.style.left = (x - w / 2) + 'px'; el.style.top = (y - hh / 2) + 'px'; el.style.width = w + 'px'; el.style.height = hh + 'px'; el.style.transform = rot ? `rotate(${rot}rad)` : ''; }
  function drawUI() {
    const sel = store.sel, p = store.project; if (!p) return;
    selBox.hidden = clipBox.hidden = regBox.hidden = patchBox.hidden = true;
    if (!sel) return;
    if (sel.kind === 'overlay' || sel.kind === 'captions') {
      const r = boxCss(sel.kind === 'captions' ? 'captions' : sel.id);
      if (r) { selBox.hidden = false; place(selBox, r.cx, r.cy, Math.max(24, r.w), Math.max(24, r.h), r.rot); selBox.classList.toggle('no-handles', sel.kind === 'captions'); }
    } else if (sel.kind === 'clip') {
      const c = p.clips.find(x => x.id === sel.id); if (!c) return;
      const L = M.layout(p).find(x => x.clip.id === c.id);
      if (L && player.time >= L.start - 1e-6 && player.time <= L.end + 1e-6) { clipBox.hidden = false; place(clipBox, cssW / 2, cssH / 2, cssW, cssH); }
      if (current === 'remove' && c.kind !== 'card') {
        const reg = (c.regions || []).find(r => r.id === activeRegion); const fr = clipFrame(c);
        if (reg && fr) {
          const at = regionAt({ ...reg, start: null, end: null }, fr.srcT) || reg;
          regBox.hidden = false; regBox.classList.toggle('oval', reg.shape === 'ellipse'); regBox.classList.toggle('off', (reg.start != null && fr.srcT < reg.start) || (reg.end != null && fr.srcT > reg.end));
          place(regBox, fr.x0 + at.x * fr.dw, fr.y0 + at.y * fr.dh, reg.w * fr.dw, reg.h * fr.dh);
          if (reg.mode === 'patch') { patchBox.hidden = false; place(patchBox, fr.x0 + (at.x + (reg.dx ?? 0.2)) * fr.dw, fr.y0 + (at.y + (reg.dy ?? 0)) * fr.dh, reg.w * fr.dw, reg.h * fr.dh); }
        }
      }
    }
  }

  // ---------- direct manipulation on the preview ----------
  const pts = new Map(); let drag = null;
  const local = (o, kind) => (kind === 'clip' ? clamp(player.time - M.clipStart(store.project, o.id), 0, M.clipLen(o)) : player.time - o.start);
  function hitTest(x, y) {
    const k = kOf(), all = player.boxes || [], cur = store.sel && all.find(b => b.id === (store.sel.kind === 'captions' ? 'captions' : store.sel.id));
    const boxes = [...(cur ? [cur] : []), ...[...all].reverse().filter(b => b !== cur)];
    for (const b of boxes) {
      const cx = b.cx * k, cy = b.cy * k, dx = x - cx, dy = y - cy, r = -(b.rot || 0);
      const lx = dx * Math.cos(r) - dy * Math.sin(r), ly = dx * Math.sin(r) + dy * Math.cos(r);
      if (Math.abs(lx) <= Math.max(14, b.w * k / 2) + 6 && Math.abs(ly) <= Math.max(14, b.h * k / 2) + 6) {
        if (b.id === 'captions') return { kind: 'captions', id: 'captions' };
        const o = store.project.overlays.find(q => q.id === b.id);
        if (o && !(o.type === 'frame' && Math.abs(lx) < b.w * k * 0.38 && Math.abs(ly) < b.h * k * 0.38)) return { kind: 'overlay', id: b.id };
      }
    }
    return null;
  }
  function startDrag(e, mode) {
    const sel = store.sel, p = store.project;
    const f = sel && sel.kind !== 'captions' ? M.findItem(p, sel.id) : null, o = f ? f.item : null;
    const cx = context(ed);
    drag = { mode, x0: e.clientX, y0: e.clientY, moved: false, sel, orig: o ? JSON.parse(JSON.stringify(o)) : null, capY: p.captions?.y ?? 0.7, box: boxCss(sel?.kind === 'captions' ? 'captions' : sel?.id) };
    if (f && (f.kind === 'overlay' || f.kind === 'clip')) { drag.v = { x: tfGet(cx, 'x'), y: tfGet(cx, 'y'), s: tfGet(cx, 's'), r: tfGet(cx, 'r') }; drag.kind = f.kind; }
    if (mode.startsWith('region') || mode === 'patch') { const c = o; drag.reg = JSON.parse(JSON.stringify((c.regions || []).find(r => r.id === activeRegion) || null)); drag.fr = clipFrame(c); }
    try { ui.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  }
  ui.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const b = pvWrap.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && store.sel && store.sel.kind !== 'captions') { const [a, c] = [...pts.values()]; startDrag(e, 'pinch'); drag.d0 = Math.hypot(a.x - c.x, a.y - c.y) || 1; drag.a0 = Math.atan2(c.y - a.y, c.x - a.x); return; }
    const hd = e.target.closest('[data-h]')?.dataset.h;
    if (hd) { e.preventDefault(); startDrag(e, hd); return; }
    const hit = hitTest(x, y);
    if (hit) {
      if (!store.sel || store.sel.id !== hit.id) ed.select(hit);
      e.preventDefault(); startDrag(e, 'move'); return;
    }
    const act = M.activeMain(store.project, player.time), top = act.length ? act[act.length - 1].clip : null;
    if (top) {
      if (store.sel && store.sel.id === top.id) { e.preventDefault(); startDrag(e, 'move'); }
      else ed.select({ kind: 'clip', id: top.id });
    } else if (store.sel) ed.select(null);
  });
  ui.addEventListener('pointermove', e => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!drag) return;
    const dxp = e.clientX - drag.x0, dyp = e.clientY - drag.y0;
    if (!drag.moved && Math.hypot(dxp, dyp) < 3 && drag.mode !== 'pinch') return;
    drag.moved = true; e.preventDefault();
    const sel = drag.sel, key = `pv:${drag.mode}:${sel?.id}`;
    if (drag.mode === 'pinch' && pts.size === 2) {
      const [a, c] = [...pts.values()], f = (Math.hypot(a.x - c.x, a.y - c.y) || 1) / drag.d0, da = Math.atan2(c.y - a.y, c.x - a.x) - drag.a0;
      edit(p => { const x = M.findItem(p, sel.id)?.item; if (!x) return; Object.assign(x, JSON.parse(JSON.stringify(drag.orig))); scaleItem(x, drag, f); tfSet(x, drag.kind, 'r', drag.v.r + da * 180 / Math.PI, local(x, drag.kind)); }, { key, tl: false });
      return;
    }
    if (drag.mode === 'move') {
      if (sel.kind === 'captions') { edit(p => { p.captions = { ...p.captions, y: clamp(drag.capY + dyp / cssH, 0.05, 0.95) }; }, { key, tl: false }); return; }
      let nx = drag.v.x + dxp / cssW, ny = drag.v.y + dyp / cssH;
      const cxv = drag.kind === 'clip' ? 0 : 0.5, cyv = drag.kind === 'clip' ? 0 : 0.5;
      guideV.hidden = Math.abs(nx - cxv) > 0.012; guideH.hidden = Math.abs(ny - cyv) > 0.012;
      if (!guideV.hidden) nx = cxv; if (!guideH.hidden) ny = cyv;
      edit(p => { const x = M.findItem(p, sel.id)?.item; if (!x) return; const l = local(x, drag.kind); tfSet(x, drag.kind, 'x', nx, l); tfSet(x, drag.kind, 'y', ny, l); }, { key, tl: false });
    } else if (drag.mode === 'scale' && drag.box) {
      const b = pvWrap.getBoundingClientRect(), c0 = { x: b.left + drag.box.cx, y: b.top + drag.box.cy };
      const f = Math.max(0.05, Math.hypot(e.clientX - c0.x, e.clientY - c0.y) / Math.max(4, Math.hypot(drag.x0 - c0.x, drag.y0 - c0.y)));
      edit(p => { const x = M.findItem(p, sel.id)?.item; if (!x) return; Object.assign(x, JSON.parse(JSON.stringify(drag.orig))); scaleItem(x, drag, f); }, { key, tl: false });
    } else if (drag.mode === 'rotate' && drag.box) {
      const b = pvWrap.getBoundingClientRect(), c0 = { x: b.left + drag.box.cx, y: b.top + drag.box.cy };
      const a0 = Math.atan2(drag.y0 - c0.y, drag.x0 - c0.x), a1 = Math.atan2(e.clientY - c0.y, e.clientX - c0.x);
      let r = drag.v.r + (a1 - a0) * 180 / Math.PI; const sn = Math.round(r / 90) * 90; if (Math.abs(r - sn) < 4) r = sn;
      edit(p => { const x = M.findItem(p, sel.id)?.item; if (!x) return; tfSet(x, drag.kind, 'r', Math.round(r), local(x, drag.kind)); }, { key, tl: false });
    } else if ((drag.mode === 'region' || drag.mode === 'region-scale' || drag.mode === 'patch') && drag.reg && drag.fr) {
      const fr = drag.fr, dxn = dxp / fr.dw, dyn = dyp / fr.dh, r0 = drag.reg;
      edit(p => {
        const c = p.clips.find(q => q.id === sel.id), r = c && (c.regions || []).find(q => q.id === r0.id); if (!r) return;
        if (drag.mode === 'patch') { r.dx = (r0.dx ?? 0.2) + dxn; r.dy = (r0.dy ?? 0) + dyn; return; }
        if (drag.mode === 'region-scale') { r.w = clamp(r0.w + dxn * 2, 0.02, 1.2); r.h = clamp(r0.h + dyn * 2, 0.02, 1.2); return; }
        if (r0.track && r0.track.length) {
          const at = regionAt({ ...r0, start: null, end: null }, fr.srcT) || r0, pt = { t: +fr.srcT.toFixed(3), x: clamp(at.x + dxn, 0, 1), y: clamp(at.y + dyn, 0, 1) };
          r.track = [...r0.track.filter(q => Math.abs(q.t - pt.t) > 0.05), pt].sort((a, b) => a.t - b.t);
        } else { r.x = clamp(r0.x + dxn, 0, 1); r.y = clamp(r0.y + dyn, 0, 1); }
      }, { key, tl: false });
    }
  });
  const endDrag = e => {
    pts.delete(e.pointerId);
    if (!drag) return;
    const d = drag; drag = null; guideV.hidden = guideH.hidden = true;
    if (d.moved && current) panels.refreshSoon();
    drawUI();
  };
  ui.addEventListener('pointerup', endDrag); ui.addEventListener('pointercancel', endDrag);
  ui.addEventListener('wheel', e => {
    const s = store.sel; if (!s || s.kind === 'captions' || !(e.ctrlKey || e.metaKey || e.altKey)) return;
    e.preventDefault();
    const f = e.deltaY < 0 ? 1.05 : 1 / 1.05, cx = context(ed);
    const d = { kind: cx.kind, orig: JSON.parse(JSON.stringify(cx.item)), v: { s: tfGet(cx, 's') } };
    edit(p => { const x = M.findItem(p, s.id)?.item; if (x) scaleItem(x, d, f); }, { key: 'wheel:' + s.id, tl: false });
  }, { passive: false });
  function scaleItem(x, d, f) {
    const l = local(x, d.kind);
    if (d.kind === 'clip' || x.kf?.s?.length) { tfSet(x, d.kind, 's', clamp((d.v?.s ?? 1) * f, 0.05, 20), l); return; }
    x.w = clamp((d.orig.w || 0.3) * f, 0.02, 3);
    if (x.type === 'text') x.size = clamp((d.orig.size || 72) * f, 8, 800);
  }

  // ---------- issues ----------
  let est = null, issues = [];
  storage.estimate().then(e => { est = e; }).catch(() => {});
  const fontOk = f => { try { return !document.fonts || document.fonts.check(`16px "${f}"`); } catch { return true; } };
  const runIssues = debounce(() => {
    if (!store.project) return;
    issues = checkProject(store.project, { items: media.registry, storage: est, fontOk });
    const n = issues.filter(i => i.level !== 'info').length;
    issuesBtn.dataset.count = String(n);
    issuesBtn.querySelector('b').textContent = n ? String(n) : '';
    issuesBtn.setAttribute('aria-label', `Issues: ${n}`);
    issuesBtn.classList.toggle('has', n > 0);
  }, 500);
  function showIssues() {
    runIssues.flush();
    const LV = { error: 'Problem', warn: 'Check', info: 'Tip' };
    const list = issues.length ? h('ul', { class: 'issue-list' }, issues.map(i => h('li', { class: 'issue ' + i.level },
      icon(i.level === 'info' ? 'info' : 'warn', 18),
      h('div', {}, h('strong', { text: i.msg }), h('span', { class: 'mute', text: i.fix }), h('span', { class: 'lvl', text: LV[i.level] })),
      i.id || i.t != null ? btn('Show', { small: true, onClick: () => { s.close(); if (i.t != null) ed.seek(i.t + 0.4); if (i.id) { const f = M.findItem(store.project, i.id); if (f) ed.select({ kind: f.kind, id: i.id }); } } }) : null)))
      : h('p', { class: 'mute', text: 'No issues found. Your reel is ready to export.' });
    const s = sheet('Issues', h('div', { class: 'dialog' }, list), { id: 'issues-sheet' });
  }

  // ---------- more menu ----------
  function moreMenu() {
    let s;
    const act = (label, ic, fn) => btn(label, { icon: ic, kind: 'list', onClick: () => { s.close(); Promise.resolve(fn()).catch(showError); } });
    s = sheet('Reel', h('div', { class: 'menu' },
      act('Save now', 'save', async () => { if (await flushSave()) toast('Saved', { type: 'ok', ms: 1500 }); }),
      act('Save project file', 'folder', async () => { const how = await exportProjectFile(store.project); toast(how === 'shared' ? 'Project file shared' : 'Project file saved', { type: 'ok', fix: 'Open it on any device with Open project file' }); }),
      store.project.meta?.formatId ? act('Try another format', 'film', () => openTryAnother()) : null,
      act('Save as my format', 'save', async () => {
        if (!store.project.clips.length) { toast('Add clips first', { type: 'warn', fix: 'A style is made from a finished reel' }); return; }
        const n = await askText('Name this format', `${store.project.name} style`, { ok: 'Save', ph: 'Session promo style' });
        if (!n || !n.trim()) return;
        await flushSave();
        await saveMyFormat({ name: n.trim(), project: store.project, cover: store.thumb ? store.thumb() : null });
        toast('Saved to My formats', { type: 'ok', fix: 'Find it at the top of the formats list' });
      }),
      act('Rename', 'text', () => nameBtn.click()),
      act('Check for issues', 'warn', () => showIssues()),
      act('Show tips', 'info', () => showTips()),
      act('Keyboard shortcuts', 'info', () => sheet('Keyboard shortcuts', h('table', { class: 'keys' }, SHORTCUTS.map(([k, v]) => h('tr', {}, h('td', {}, h('kbd', { text: k })), h('td', { text: v })))))),
      act('Help', 'help', () => go('help'))));
  }

  // ---------- keyboard ----------
  const onKey = e => {
    if (!document.getElementById('screen-editor')) return;
    const tag = (e.target && e.target.tagName) || '', typing = /INPUT|TEXTAREA|SELECT/.test(tag) || e.target?.isContentEditable;
    if (document.querySelector('.layers .scrim:not(.closing)') && e.key !== 'Escape') return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') { if (typing) { e.target.blur(); return; } if (document.querySelector('.layers .scrim:not(.closing)')) return; e.preventDefault(); ed.closePanel(); ed.select(null); return; }
    if (typing) return;
    const k = e.key.toLowerCase();
    if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
    if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); return; }
    if (mod && k === 's') { e.preventDefault(); flushSave().then(ok => ok && toast('Saved', { type: 'ok', ms: 1200 })); return; }
    if (mod && k === 'e') { e.preventDefault(); openExport && openExport(ed); return; }
    if (mod && k === 'd') { e.preventDefault(); ed.duplicateSelected(); return; }
    if (mod && k === 'c') { copyStyle(); return; }
    if (mod && k === 'v') { pasteStyle(); return; }
    if (mod) return;
    if (e.key === ' ') { e.preventDefault(); if (document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur(); ed.toggle(); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); player.pause(); ed.seek(player.time + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / (store.project.fps || 30))); return; }
    if (e.key === 'Home') { ed.seek(0); return; }
    if (e.key === 'End') { ed.seek(M.duration(store.project)); return; }
    if (k === 's') { e.preventDefault(); ed.splitSelected(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); ed.deleteSelected(); return; }
    if (k === 'k' && store.sel && ['clip', 'overlay'].includes(store.sel.kind)) { ed.openPanel('keyframe'); return; }
    if (e.key === '+' || e.key === '=') { timeline.zoom(1.25); return; }
    if (e.key === '-') { timeline.zoom(0.8); }
  };
  document.addEventListener('keydown', onKey);

  // ---------- copy / paste style ----------
  let clipboard = null;
  function copyStyle() {
    const s = store.sel; if (!s || s.kind === 'captions') return;
    const x = M.findItem(store.project, s.id)?.item; if (!x) return;
    const keys = s.kind === 'clip' ? ['grade', 'filter', 'amt', 'fx', 'chroma', 'mask', 'blend', 'tr'] : x.type === 'text' ? ['font', 'size', 'weight', 'color', 'align', 'preset', 'stroke', 'strokeColor', 'shadow', 'box', 'boxColor', 'boxOpacity', 'radius', 'hl', 'spacing', 'lh', 'upper', 'anim', 'gradient', 'glow', 'retro'] : ['grade', 'filter', 'amt', 'anim', 'chroma', 'mask', 'blend', 'radius', 'border', 'borderColor'];
    clipboard = { kind: s.kind, text: x.type === 'text', data: JSON.parse(JSON.stringify(Object.fromEntries(keys.filter(k => k in x).map(k => [k, x[k]])))) };
    toast('Style copied', { ms: 1500, fix: 'Select another item and press Ctrl/⌘ + V' });
  }
  function pasteStyle() {
    const s = store.sel; if (!clipboard || !s || s.kind === 'captions') return;
    const x = M.findItem(store.project, s.id)?.item; if (!x || (clipboard.text !== (x.type === 'text'))) { toast('That style doesn\'t fit this item', { type: 'warn' }); return; }
    edit(p => Object.assign(M.findItem(p, s.id).item, JSON.parse(JSON.stringify(clipboard.data))), { audio: true });
    toast('Style pasted', { type: 'ok', ms: 1500 });
  }

  // ---------- wiring ----------
  const offChange = bus.on('change', o => {
    if (!store.project) return;
    nameBtn.textContent = store.project.name;
    if (o.replaced) { if (store.sel && store.sel.kind !== 'captions' && !M.findItem(store.project, store.sel.id)) store.sel = null; renderTools(); panels.refresh(); sizeStage(); }
    player.renderNow();
    if (o.audio || o.replaced) player.audioDirty();
    if (o.tl !== false || o.replaced) timeline.refresh();
    undoBtn.disabled = !canUndo(); redoBtn.disabled = !canRedo();
    updateTC(); runIssues();
    if (!o.key && !o.replaced && current && o.tl !== false && !timeline.dragging) panels.refreshSoon();
  });
  const offSaved = bus.on('saved', ok => { savedEl.textContent = ok === 'off' ? 'Not saved' : ok ? 'Saved' : 'Saving…'; savedEl.classList.toggle('dirty', ok !== true); savedEl.title = ok === 'off' ? 'This browser is blocking storage. Use Save project file to keep your work.' : ''; });
  const offProject = bus.on('project', () => { player.audioDirty(); timeline.refresh(); renderTools(); sizeStage(); });
  store.thumb = () => { if (!pv.width) return null; const t = document.createElement('canvas'); t.width = 180; t.height = Math.round(180 * pv.height / pv.width); t.getContext('2d').drawImage(pv, 0, 0, t.width, t.height); return t.toDataURL('image/jpeg', 0.7); };
  window.__rs.editor = ed;

  const el = h('main', { class: 'screen editor', id: 'screen-editor' }, bar, panel, stage, transport, timeline.el, toolbar);
  return {
    el,
    shown() {
      undoBtn.disabled = !canUndo(); redoBtn.disabled = !canRedo();
      sizeStage(); renderTools(); timeline.refresh(); updateTC(); runIssues(); player.renderNow();
      if (!store.ui.storageOk) bus.emit('saved', 'off');
      const p = store.project;
      restoreMedia([...new Set(p.clips.flatMap(c => (c.regions || []).map(r => r.plate)).filter(Boolean))]).then(() => player.renderNow());
      setTimeout(() => { if (document.getElementById('screen-editor')) maybeShowTips(); }, 400);
    },
    async leave() {
      document.removeEventListener('keydown', onKey);
      offChange(); offSaved(); offProject(); ro.disconnect();
      player.destroy(); store.thumb = null; store.sel = null;
      if (window.__rs.editor === ed) delete window.__rs.editor;
      await flushSave();
    },
  };
}
void env; void setActiveRegion;
