// Media import, probing, runtime registry, thumbnails and single-frame grabs.
import { Input, BlobSource, ALL_FORMATS, CanvasSink } from 'mediabunny';
import { decodeGif, frameIndexAt } from './gif.js';
import { uid } from './util.js';

export const registry = new Map();
const EXT = {
  video: ['mp4', 'm4v', 'mov', 'qt', 'webm', 'mkv', '3gp', 'avi', 'ts', 'mts', 'm2ts'],
  image: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'avif', 'heic', 'heif', 'svg'],
  gif: ['gif'],
  audio: ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus', 'flac', 'weba', 'amr', 'caf'],
};
const ext = n => (String(n).split('.').pop() || '').toLowerCase();
export function kindOf(file) {
  const m = (file.type || '').toLowerCase(), e = ext(file.name);
  if (m === 'image/gif' || e === 'gif') return 'gif';
  if (m.startsWith('video/') || EXT.video.includes(e)) return 'video';
  if (m.startsWith('image/') || EXT.image.includes(e)) return 'image';
  if (m.startsWith('audio/') || EXT.audio.includes(e)) return 'audio';
  return null;
}
export const mediaError = (msg, fix, extra = {}) => Object.assign(new Error(msg), { msg, fix, ...extra });

export function restoreItem(meta, blob) {
  const old = registry.get(meta.id);
  if (old?.url) URL.revokeObjectURL(old.url);
  const it = { ...meta, blob, url: URL.createObjectURL(blob) };
  registry.set(meta.id, it);
  return it;
}
export const getItem = id => registry.get(id) || null;
export function metaOf(it) { const { blob, url, ...m } = it; return m; }

export async function importFiles(files, { onProgress } = {}) {
  const items = [], errors = [], warnings = [];
  const list = [...files];
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    try {
      const it = await importOne(f);
      items.push(it);
      if (it.size > 1.5e9) warnings.push({ name: f.name, msg: `"${f.name}" is very large (${(it.size / 1e9).toFixed(1)} GB)`, fix: 'Phones may run out of memory; trim it first or use a shorter clip' });
      if (it.type === 'video' && !it.decodeOk) warnings.push({ name: f.name, msg: `"${f.name}" plays here but fast export can't decode it`, fix: 'Export will use real-time recording, or convert it first with MOV → MP4' });
    } catch (e) {
      errors.push({ name: f.name, msg: e.msg || e.message || `Couldn't open "${f.name}"`, fix: e.fix || 'Try another file' });
    }
    onProgress && onProgress((i + 1) / list.length);
  }
  return { items, errors, warnings };
}

async function importOne(file) {
  const type = kindOf(file);
  if (!type) throw mediaError(`"${file.name}" isn't a video, photo or audio file`, 'Pick MP4/MOV videos, JPG/PNG/WEBP photos, GIFs, or MP3/M4A/WAV audio');
  const meta = { id: uid('m'), name: file.name, type, mime: file.type || '', size: file.size, created: Date.now() };
  if (type === 'video') Object.assign(meta, await probeVideo(file));
  else if (type === 'image') Object.assign(meta, await probeImage(file));
  else if (type === 'gif') Object.assign(meta, await probeGif(file, meta.id));
  else Object.assign(meta, await probeAudio(file));
  return restoreItem(meta, file);
}

const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error(msg || 'timeout')), ms))]);
export function loadVideoMeta(url, ms = 12000) {
  return withTimeout(new Promise((res, rej) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'metadata';
    v.onloadedmetadata = () => { res({ w: v.videoWidth, h: v.videoHeight, duration: v.duration }); v.removeAttribute('src'); v.load(); };
    v.onerror = () => rej(new Error('video element error ' + (v.error?.code || '')));
    v.src = url;
  }), ms, 'Video took too long to open');
}

async function mbProbe(file) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    await input.getFormat();
    const vt = await input.getPrimaryVideoTrack();
    const at = await input.getPrimaryAudioTrack();
    const r = { duration: await input.computeDuration(), hasAudio: !!at };
    if (vt) Object.assign(r, { codec: await vt.getCodec(), w: await vt.getDisplayWidth(), h: await vt.getDisplayHeight(), decodeOk: await vt.canDecode() });
    if (at) Object.assign(r, { audioCodec: await at.getCodec(), audioDecodeOk: await at.canDecode() });
    r.hasVideo = !!vt;
    return r;
  } finally { try { input.dispose(); } catch { /* ignore */ } }
}

async function probeVideo(file) {
  let mb = null, el = null;
  try { mb = await mbProbe(file); } catch { mb = null; }
  const url = URL.createObjectURL(file);
  try { el = await loadVideoMeta(url); } catch { el = null; } finally { URL.revokeObjectURL(url); }
  const playable = !!(el && el.w > 0);
  if (mb && mb.hasVideo === false && mb.hasAudio) throw mediaError(`"${file.name}" has sound but no picture`, 'Add it from Music → "Sound from a video" instead');
  if (!playable) {
    if (mb && mb.codec === 'hevc') throw mediaError(`"${file.name}" is an iPhone HEVC video, which this browser can't decode`, 'Open Reel Studio in Safari (iPhone or Mac) and convert it with MOV → MP4, or set iPhone Settings → Camera → Formats → Most Compatible');
    if (mb && mb.hasVideo) throw mediaError(`This browser can't play "${file.name}" (${mb.codec || 'unknown'} video)`, mb.decodeOk ? 'Convert it with MOV → MP4 first' : 'Try Chrome or Safari, or re-save the video from your phone gallery');
    throw mediaError(`Couldn't read "${file.name}" — it may be damaged or not a real video`, 'Export or share it again from your phone gallery, then import the new copy');
  }
  return {
    duration: (mb && mb.duration > 0 ? mb.duration : el.duration) || 0,
    w: el.w || mb?.w || 0, h: el.h || mb?.h || 0,
    hasAudio: mb ? mb.hasAudio : true, codec: mb?.codec || null,
    decodeOk: !!(mb && mb.decodeOk), audioDecodeOk: mb ? !!mb.audioDecodeOk : false,
  };
}
async function probeImage(file) {
  try {
    const b = await createImageBitmap(file);
    const r = { w: b.width, h: b.height, duration: 0 }; b.close?.(); return r;
  } catch {
    if (['heic', 'heif'].includes(ext(file.name))) throw mediaError(`HEIC photo "${file.name}" can't be opened in this browser`, 'On iPhone set Settings → Camera → Formats → Most Compatible, or share the photo as JPG');
    throw mediaError(`Couldn't open photo "${file.name}"`, 'Use JPG, PNG or WEBP photos');
  }
}
const gifCache = new Map();
async function probeGif(file, id) {
  try {
    const g = decodeGif(new Uint8Array(await file.arrayBuffer()));
    gifCache.set(id, { g, canvases: null });
    return { w: g.w, h: g.h, duration: g.dur, frames: g.frames.length };
  } catch { throw mediaError(`Couldn't read GIF "${file.name}"`, 'Try another GIF (animated GIF files only)'); }
}
export async function gifFrames(id) {
  let c = gifCache.get(id);
  if (!c) { const it = getItem(id); if (!it) return null; const g = decodeGif(new Uint8Array(await it.blob.arrayBuffer())); c = { g, canvases: null }; gifCache.set(id, c); }
  if (!c.canvases) c.canvases = c.g.frames.map(f => { const cv = document.createElement('canvas'); cv.width = c.g.w; cv.height = c.g.h; cv.getContext('2d').putImageData(new ImageData(f.rgba, c.g.w, c.g.h), 0, 0); return cv; });
  return c;
}
export function gifCanvasAt(id, t) { const c = gifCache.get(id); return c && c.canvases ? c.canvases[frameIndexAt(c.g, t)] : null; }
async function probeAudio(file) {
  try {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    try {
      const at = await input.getPrimaryAudioTrack();
      if (at) return { duration: await input.computeDuration(), hasAudio: true, codec: await at.getCodec() };
    } finally { input.dispose(); }
  } catch { /* fall back */ }
  const url = URL.createObjectURL(file);
  try {
    const d = await withTimeout(new Promise((res, rej) => { const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => res(a.duration); a.onerror = () => rej(new Error('audio')); a.src = url; }), 10000);
    return { duration: isFinite(d) ? d : 0, hasAudio: true };
  } catch { throw mediaError(`Couldn't read audio "${file.name}"`, 'Use MP3, M4A or WAV files (songs inside Spotify or Apple Music are locked)'); }
  finally { URL.revokeObjectURL(url); }
}

// ---------- frames & thumbnails ----------
const imgCache = new Map();
export async function imageBitmap(id) {
  if (imgCache.has(id)) return imgCache.get(id);
  const it = getItem(id); if (!it) return null;
  const p = createImageBitmap(it.blob).catch(() => null);
  imgCache.set(id, p);
  const b = await p; imgCache.set(id, b); return b;
}
export const imageNow = id => { const b = imgCache.get(id); return b && !(b instanceof Promise) ? b : null; };

function seekElement(url, t, ms = 8000) {
  return withTimeout(new Promise((res, rej) => {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.onloadeddata = () => { v.currentTime = Math.max(0, Math.min(t, (v.duration || t) - 0.04)); };
    v.onseeked = () => res(v);
    v.onerror = () => rej(new Error('seek failed'));
    v.src = url;
  }), ms, 'Frame grab timed out');
}
/** Returns a canvas of width w with the frame at time t. */
export async function frameAt(it, t, w = 320) {
  const W = Math.max(2, Math.round(w)), H = Math.max(2, Math.round(w * (it.h || 9) / (it.w || 16)));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  if (it.type === 'image') { const b = await imageBitmap(it.id); if (b) ctx.drawImage(b, 0, 0, W, H); return cv; }
  if (it.type === 'gif') { const g = await gifFrames(it.id); if (g) ctx.drawImage(g.canvases[frameIndexAt(g.g, t)], 0, 0, W, H); return cv; }
  if (it.type !== 'video') return cv;
  if (it.decodeOk) {
    try {
      const input = new Input({ source: new BlobSource(it.blob), formats: ALL_FORMATS });
      try {
        const sink = new CanvasSink(await input.getPrimaryVideoTrack(), { width: W, height: H, fit: 'cover' });
        const wc = await sink.getCanvas(Math.max(0, t));
        if (wc) { ctx.drawImage(wc.canvas, 0, 0, W, H); return cv; }
      } finally { input.dispose(); }
    } catch { /* element fallback */ }
  }
  const v = await seekElement(it.url, t);
  ctx.drawImage(v, 0, 0, W, H); v.removeAttribute('src'); v.load();
  return cv;
}
const stripCache = new Map();
export async function filmstrip(it, { h = 48, n = 8 } = {}) {
  const key = `${it.id}:${h}:${n}`;
  if (stripCache.has(key)) return stripCache.get(key);
  const tw = Math.max(8, Math.round(h * (it.w || 9) / (it.h || 16)));
  const cv = document.createElement('canvas'); cv.width = tw * n; cv.height = h;
  const ctx = cv.getContext('2d'); ctx.fillStyle = '#222'; ctx.fillRect(0, 0, cv.width, h);
  if (it.type === 'video') {
    const times = Array.from({ length: n }, (_, k) => ((k + 0.5) / n) * Math.max(0.01, it.duration - 0.05));
    let done = false;
    if (it.decodeOk) {
      try {
        const input = new Input({ source: new BlobSource(it.blob), formats: ALL_FORMATS });
        try {
          const sink = new CanvasSink(await input.getPrimaryVideoTrack(), { width: tw, height: h, fit: 'cover' });
          let k = 0;
          for await (const wc of sink.canvasesAtTimestamps(times)) { if (wc) ctx.drawImage(wc.canvas, k * tw, 0, tw, h); k++; }
          done = true;
        } finally { input.dispose(); }
      } catch { done = false; }
    }
    if (!done) for (let k = 0; k < n; k++) { try { const f = await frameAt(it, times[k], tw); ctx.drawImage(f, k * tw, 0, tw, h); } catch { /* leave blank */ } }
  } else if (it.type === 'image' || it.type === 'gif') {
    const f = await frameAt(it, 0, tw);
    for (let k = 0; k < n; k++) ctx.drawImage(f, k * tw, 0, tw, h);
  }
  const url = cv.toDataURL('image/jpeg', 0.6);
  stripCache.set(key, url);
  return url;
}

/** Small RGBA frames at the given times (for clip scanning / tracking). */
export async function grabFrames(it, times, w, h) {
  const out = [];
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (it.type === 'video' && it.decodeOk) {
    try {
      const input = new Input({ source: new BlobSource(it.blob), formats: ALL_FORMATS });
      try {
        const sink = new CanvasSink(await input.getPrimaryVideoTrack(), { width: w, height: h, fit: 'fill', poolSize: 2 });
        for await (const wc of sink.canvasesAtTimestamps(times)) { if (wc) { ctx.drawImage(wc.canvas, 0, 0, w, h); out.push(ctx.getImageData(0, 0, w, h).data); } else out.push(null); }
        return out;
      } finally { input.dispose(); }
    } catch { out.length = 0; }
  }
  for (const t of times) { try { const f = await frameAt(it, t, w); ctx.drawImage(f, 0, 0, w, h); out.push(ctx.getImageData(0, 0, w, h).data); } catch { out.push(null); } }
  return out;
}
