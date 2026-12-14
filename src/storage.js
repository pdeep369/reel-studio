// IndexedDB persistence: projects (JSON), media blobs, key/value settings. Everything stays on this device.
import { referencedMedia } from './projectfile.js';
import { templateMedia } from './myformats.js';

const DB = 'reel-studio', VER = 1;
let _db = null;
const err = (e, msg) => {
  const quota = e && (e.name === 'QuotaExceededError' || /quota/i.test(e.message || ''));
  return Object.assign(new Error(quota ? 'This device is out of browser storage space' : (msg || e?.message || 'Storage failed')), { code: quota ? 'quota' : 'storage', cause: e });
};
export function openDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((res, rej) => {
    let req;
    try { req = indexedDB.open(DB, VER); } catch (e) { rej(err(e, 'Browser storage is not available (private mode?)')); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('media')) db.createObjectStore('media', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => { _db = req.result; _db.onversionchange = () => { _db.close(); _db = null; }; res(_db); };
    req.onerror = () => rej(err(req.error, 'Could not open browser storage'));
    req.onblocked = () => rej(err(null, 'Storage is busy in another tab — close other Reel Studio tabs'));
  });
}
async function tx(store, mode, fn) {
  const db = await openDB();
  return new Promise((res, rej) => {
    let out;
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    try { const r = fn(s); if (r) r.onsuccess = () => { out = r.result; }; } catch (e) { rej(err(e)); return; }
    t.oncomplete = () => res(out);
    t.onerror = () => rej(err(t.error));
    t.onabort = () => rej(err(t.error || new Error('Storage write was cancelled')));
  });
}
export const putProject = p => tx('projects', 'readwrite', s => s.put(JSON.parse(JSON.stringify(p))));
export const getProject = async id => (await tx('projects', 'readonly', s => s.get(id))) || null;
export async function listProjects() {
  const all = (await tx('projects', 'readonly', s => s.getAll())) || [];
  return all.map(p => ({ id: p.id, name: p.name, updated: p.updated, created: p.created, thumb: p.meta?.thumb || null, dur: p.meta?.dur || 0, aspect: p.aspect }))
    .sort((a, b) => b.updated - a.updated);
}
export async function deleteProject(id) { await tx('projects', 'readwrite', s => s.delete(id)); await gcMedia(); }
export const putMedia = (meta, blob) => tx('media', 'readwrite', s => s.put({ id: meta.id, meta, blob }));
export const getMedia = async id => { const r = await tx('media', 'readonly', s => s.get(id)); return r ? { meta: r.meta, blob: r.blob } : null; };
export const hasMedia = async id => !!(await tx('media', 'readonly', s => s.getKey(id)));
export const deleteMedia = id => tx('media', 'readwrite', s => s.delete(id));
export const getKV = async k => { const v = await tx('kv', 'readonly', s => s.get(k)); return v === undefined ? null : v; };
export const setKV = (k, v) => tx('kv', 'readwrite', s => s.put(v, k));
/** Deletes media no saved project (and not the brand kit / fonts) refers to. */
export async function gcMedia() {
  const projects = (await tx('projects', 'readonly', s => s.getAll())) || [];
  const brand = await getKV('brand');
  const fonts = (await getKV('fonts')) || [];
  const keep = new Set(fonts.map(f => f.media));
  for (const p of projects) for (const id of referencedMedia(p, brand)) keep.add(id);
  if (brand?.logo) keep.add(brand.logo);
  for (const f of (await getKV('myFormats')) || []) for (const id of templateMedia(f.tpl)) keep.add(id);
  const keys = (await tx('media', 'readonly', s => s.getAllKeys())) || [];
  for (const k of keys) if (!keep.has(k)) await deleteMedia(k);
}
export async function estimate() {
  try { const e = await navigator.storage.estimate(); return { usage: e.usage || 0, quota: e.quota || 0 }; } catch { return { usage: 0, quota: 0 }; }
}
export async function persist() { try { return await navigator.storage?.persist?.(); } catch { return false; } }
