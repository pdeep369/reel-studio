// App state, edit()/undo, auto-save, media import, brand kit, project files, router and global error handling.
import { emitter, debounce, uid, clone } from '../util.js';
import { createHistory } from '../history.js';
import * as storage from '../storage.js';
import * as media from '../media.js';
import { newProject, duration } from '../model.js';
import { referencedMedia, saveProjectFile, openProjectFile } from '../projectfile.js';
import { env, saveBlob, initPlatform, registerServiceWorker } from '../platform.js';
import { setAiSettings } from '../ai.js';
import { loadFontCss, registerFont } from '../text.js';
import { toast, showError, confirmBox } from './widgets.js';
import { templateFromProject } from '../myformats.js';
import { h, mount } from './dom.js';

export const DEFAULT_BRAND = () => ({ name: '', handle: '', contact: '', cta: 'Follow for more', colors: ['#F6A623', '#1E1C24', '#FFFFFF'], fontHead: 'Baloo Bhai 2', fontBody: 'Mukta', logo: null, watermark: { on: false, corner: 'tr', opacity: 0.85, size: 0.16 }, endCard: true, endStyle: 'gradient' });
export const store = { project: null, items: media.registry, sel: null, brand: DEFAULT_BRAND(), ui: { screen: null, saved: true, subject: '', cat: null, storageOk: true }, thumb: null };
export const bus = emitter();
const hist = createHistory(150);

// ---------- editing ----------
/** Applies a change to the open project with undo, auto-save (≤1 s) and a 'change' event. */
export function edit(mutator, opts = {}) {
  const p = store.project; if (!p) return;
  if (opts.history !== false) hist.push(JSON.stringify(p), opts.key || null);
  mutator(p);
  p.updated = Date.now();
  markDirty();
  bus.emit('change', { audio: false, render: true, tl: true, ...opts });
}
function markDirty() { store.ui.saved = false; if (!store.ui.storageOk) { bus.emit('saved', 'off'); return; } bus.emit('saved', false); autosave(); }
export function undo() { const s = hist.undo(JSON.stringify(store.project)); if (s) replaceProject(JSON.parse(s)); return !!s; }
export function redo() { const s = hist.redo(JSON.stringify(store.project)); if (s) replaceProject(JSON.parse(s)); return !!s; }
export const canUndo = () => hist.canUndo();
export const canRedo = () => hist.canRedo();
function replaceProject(p) { store.project = p; p.updated = Date.now(); markDirty(); bus.emit('change', { audio: true, render: true, replaced: true }); }

// ---------- saving ----------
let saving = null;
export async function saveNow() {
  const p = store.project; if (!p) return true;
  if (!store.ui.storageOk) { bus.emit('saved', 'off'); return false; }
  try {
    p.meta = p.meta || {};
    p.meta.dur = duration(p);
    if (store.thumb) { try { const t = store.thumb(); if (t) p.meta.thumb = t; } catch { /* preview not ready */ } }
    saving = storage.putProject(p);
    await saving;
    store.ui.saved = true; bus.emit('saved', true);
    try { await storage.setKV('last', p.id); } catch { /* not important */ }
    return true;
  } catch (e) {
    store.ui.saved = false; bus.emit('saved', false);
    if (e.code === 'quota') toast('Storage is full, so the last change isn\'t saved', { type: 'error', fix: 'Use Save project file now, then delete old reels in My projects' });
    else showError(e, 'Auto-save failed');
    return false;
  } finally { saving = null; }
}
const autosave = debounce(() => { saveNow(); }, 700);
export function flushSave() { autosave.cancel(); return saveNow(); }

// ---------- projects ----------
export async function openProject(id) {
  const p = await storage.getProject(id);
  if (!p) { toast('That reel isn\'t in this browser any more', { type: 'warn', fix: 'Open its project file, or start a new reel' }); return null; }
  const missing = await restoreMedia(referencedMedia(p, store.brand));
  setProject(p);
  if (missing.length) toast(`${missing.length} media file${missing.length > 1 ? 's are' : ' is'} missing from this reel`, { type: 'warn', fix: 'Open the reel\'s project file on this device, or use Replace on the red clips' });
  return p;
}
export function setProject(p) { store.project = p; store.sel = null; hist.clear(); store.ui.saved = true; bus.emit('project', p); }
export async function restoreMedia(ids) {
  const missing = [];
  for (const id of ids) {
    if (media.getItem(id)) continue;
    try { const m = await storage.getMedia(id); if (m) media.restoreItem(m.meta, m.blob); else missing.push(id); }
    catch { missing.push(id); }
  }
  return missing;
}
export async function createProject(opts = {}) {
  const p = newProject({ name: opts.name || 'Untitled reel', aspect: opts.aspect || '9:16' });
  Object.assign(p, opts.project || {});
  setProject(p);
  await saveNow();
  return p;
}
export async function duplicateProject(id) {
  const p = await storage.getProject(id); if (!p) return null;
  const c = clone(p); c.id = uid('p'); c.name = p.name + ' copy'; c.created = c.updated = Date.now();
  await storage.putProject(c); return c;
}
export async function renameProject(id, name) {
  if (store.project && store.project.id === id) { edit(p => { p.name = name; }, { render: false }); await flushSave(); return; }
  const p = await storage.getProject(id); if (!p) return; p.name = name; p.updated = Date.now(); await storage.putProject(p);
}
export async function deleteProject(id) {
  if (store.project && store.project.id === id) { autosave.cancel(); store.project = null; }
  await storage.deleteProject(id);
}
const safeName = s => (String(s || 'reel').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'reel');
export const fileBase = safeName;
/** Builds the .reelproj (a .zip inside Claude, where only common extensions can be saved) and saves it. */
export async function exportProjectFile(project, { onProgress } = {}) {
  if (store.project && project.id === store.project.id) await flushSave();
  const list = [];
  for (const id of referencedMedia(project, store.brand)) { const m = await storage.getMedia(id).catch(() => null); if (m) list.push(m); }
  const blob = await saveProjectFile(project, { media: list, brand: store.brand, onProgress });
  const name = safeName(project.name) + (env.inClaude ? '.reelproj.zip' : '.reelproj');
  return saveBlob(blob, name, { preferShare: false });
}
/** Opens a .reelproj / .zip project file: stores its media and project, then returns the project. */
export async function importProjectFile(file) {
  const { project, media: list, brand } = await openProjectFile(file);
  if (!project || !Array.isArray(project.clips)) throw Object.assign(new Error('This file is not a Reel Studio project'), { fix: 'Pick a file saved with "Save project file"' });
  for (const m of list) { await storage.putMedia(m.meta, m.blob); media.restoreItem(m.meta, m.blob); }
  if (await storage.getProject(project.id)) {
    const replace = await confirmBox('This reel is already in My projects', { ok: 'Replace it', cancel: 'Keep both', detail: `"${project.name}" is already saved in this browser.` });
    if (!replace) { project.id = uid('p'); project.name += ' (copy)'; }
  }
  project.updated = Date.now();
  await storage.putProject(project);
  if (brand && !store.brand.name && !store.brand.logo) { await saveBrand({ ...DEFAULT_BRAND(), ...brand }); toast('Brand kit loaded from the project file', { type: 'ok' }); }
  return project;
}

// ---------- media ----------
/** Imports files, stores them for auto-save and reports problems. Returns the usable MediaItems. */
export async function importMedia(files, { onProgress } = {}) {
  const { items, errors, warnings } = await media.importFiles(files, { onProgress });
  let stored = 0;
  for (const it of store.ui.storageOk ? items : []) {
    try { await storage.putMedia(media.metaOf(it), it.blob); stored++; }
    catch (e) {
      toast(e.code === 'quota' ? 'Storage is full, so new files can\'t be kept' : `Couldn't store "${it.name}" for auto-save`, { type: 'warn', fix: e.code === 'quota' ? 'Delete old reels in My projects, then add the files again' : 'The file works now, but save a project file before closing' });
      break;
    }
  }
  for (const e of errors.slice(0, 3)) toast(e.msg, { type: 'error', fix: e.fix });
  if (errors.length > 3) toast(`${errors.length - 3} more files couldn't be opened`, { type: 'error', fix: 'Check they are videos, photos or audio' });
  for (const w of warnings.slice(0, 3)) toast(w.msg, { type: 'warn', fix: w.fix });
  return items;
}

// ---------- brand kit ----------
export async function saveBrand(b) {
  store.brand = { ...DEFAULT_BRAND(), ...b };
  await storage.setKV('brand', store.brand);
  bus.emit('brand', store.brand);
}

// ---------- router ----------
const screens = new Map();
let current = null, canPop = false, navSeq = 0;
export function registerScreen(name, fn) { screens.set(name, fn); }
function parseHash() {
  const raw = decodeURIComponent((location.hash || '').replace(/^#\/?/, ''));
  const [name, id] = raw.split('/');
  return { name: name || 'home', params: id ? { id } : {} };
}
/** Shows a screen: home | formats | editor | converter | brand | options | help. ("settings" is reserved by claude.ai.) */
export async function go(name, params = {}, { push = true } = {}) {
  if (!screens.has(name)) name = 'home';
  const seq = ++navSeq;
  if (current && current.leave) { try { if ((await current.leave(name)) === false) return; } catch (e) { showError(e); } }
  if (seq !== navSeq) return;
  const root = document.getElementById('app');
  let view;
  try { view = await screens.get(name)(params); }
  catch (e) { showError(e, 'Couldn\'t open that screen'); if (name !== 'home' && seq === navSeq) return go('home', {}, { push: false }); return; }
  if (!view || seq !== navSeq) return;
  const from = store.ui.screen;
  current = view.el ? view : { el: view };
  current.id = params.id || null;
  mount(root, current.el);
  store.ui.screen = name;
  const hash = '#' + name + (params.id ? '/' + params.id : '');
  try {
    if (location.hash !== hash) {
      if (push && name !== 'home' && from === 'home') { history.pushState({ rs: 1 }, '', hash); canPop = true; }
      else history.replaceState({ rs: 1 }, '', hash);
    }
  } catch { /* sandboxed frames may refuse history changes */ }
  root.scrollTop = 0;
  current.shown && current.shown();
  bus.emit('screen', name);
}
/** In-app Back: returns to Home (using the browser history when we came from Home). */
export function back() {
  if (canPop) { canPop = false; try { history.back(); return; } catch { /* fall through */ } }
  go('home', {}, { push: false });
}
async function fromHash() {
  const r = parseHash();
  if (r.name === store.ui.screen && (r.params.id || null) === (current?.id || null)) return;
  if (r.name === 'editor') {
    if (!r.params.id) return go('home', {}, { push: false });
    if (!store.project || store.project.id !== r.params.id) { if (!(await openProject(r.params.id))) return go('home', {}, { push: false }); }
  }
  return go(r.name, r.params, { push: false });
}
window.addEventListener('popstate', () => { canPop = false; fromHash(); });
window.addEventListener('hashchange', () => { fromHash(); });

// ---------- errors ----------
function installErrorHandlers() {
  window.addEventListener('error', e => {
    const msg = String(e.message || '');
    if (!e.error && (/^Script error/.test(msg) || /ResizeObserver loop/.test(msg))) return;
    if (/ResizeObserver loop/.test(msg)) return;
    showError(e.error || { message: msg });
  });
  window.addEventListener('unhandledrejection', e => { const r = e.reason; if (r && (r.code === 'cancelled' || r.name === 'AbortError')) return; showError(r || { message: 'Something went wrong' }); });
}

// ---------- boot ----------
export async function boot() {
  installErrorHandlers();
  initPlatform();
  loadFontCss();
  registerServiceWorker();
  try { await storage.openDB(); }
  catch {
    store.ui.storageOk = false;
    toast('This browser is blocking storage, so auto-save is off', { type: 'warn', fix: 'Use a normal (not private) window, or save a project file before closing', ms: 15000 });
  }
  if (store.ui.storageOk) {
    try { setAiSettings(await storage.getKV('ai')); } catch { /* defaults */ }
    try { const b = await storage.getKV('brand'); if (b) store.brand = { ...DEFAULT_BRAND(), ...b }; if (store.brand.logo) await restoreMedia([store.brand.logo]); } catch { /* defaults */ }
    try { store.ui.subject = (await storage.getKV('subject')) || ''; } catch { /* empty */ }
    try {
      for (const f of (await storage.getKV('fonts')) || []) { const m = await storage.getMedia(f.media); if (m) await registerFont(f.name, m.blob).catch(() => null); }
    } catch { /* fonts are optional */ }
    storage.persist();
  }
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); store.ui.installPrompt = e; bus.emit('installable', true); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && !store.ui.saved) flushSave(); });
  window.addEventListener('pagehide', () => { if (!store.ui.saved) flushSave(); });
  const r = parseHash();
  if (r.name === 'editor' && r.params.id) { if (await openProject(r.params.id)) return go('editor', r.params, { push: false }); return go('home', {}, { push: false }); }
  return go(['formats', 'editor'].includes(r.name) ? 'home' : r.name, r.params, { push: false });
}

export function fatal(e) {
  const root = document.getElementById('app');
  mount(root, h('div', { class: 'boot' }, h('p', { text: 'Reel Studio could not start: ' + (e && (e.message || e)) }), h('p', { class: 'mute', text: 'Reload the page. If it keeps failing, try Chrome, Edge or Safari.' })));
}

// ---------- My formats (saved styles) ----------
let memFormats = [];
export async function listMyFormats() {
  if (!store.ui.storageOk) return memFormats;
  try { return (await storage.getKV('myFormats')) || []; } catch { return memFormats; }
}
async function putMyFormats(list) {
  memFormats = list;
  if (!store.ui.storageOk) { toast('Saved for this visit only', { type: 'warn', fix: 'This browser is blocking storage, so My formats are lost when the page closes' }); return; }
  try { await storage.setKV('myFormats', list); } catch (e) { showError({ msg: 'Couldn\'t save My formats', fix: e.code === 'quota' ? 'Storage is full: delete old reels from Home' : 'Try again' }); }
}
export async function saveMyFormat({ name, project, cover = null }) {
  const mf = { id: uid('mf'), name, created: Date.now(), cover: cover || project.meta?.thumb || null, tpl: templateFromProject(project, { brand: store.brand }) };
  await putMyFormats([mf, ...(await listMyFormats())]);
  return mf;
}
export async function deleteMyFormat(id) { await putMyFormats((await listMyFormats()).filter(f => f.id !== id)); }
export async function renameMyFormat(id, name) { const list = await listMyFormats(); const f = list.find(x => x.id === id); if (f) { f.name = name; await putMyFormats(list); } }
