// Project schema, factories and timeline maths. Pure: no DOM, no media access.
import { uid, clamp, clone } from './util.js';
import { kfValue } from './keyframes.js';

export const ASPECTS = { '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080], '16:9': [1920, 1080] };
export const MIN_LEN = 0.1;

export const CURVES = {
  montage: [{ x: 0, y: 1 }, { x: 0.2, y: 2.5 }, { x: 0.4, y: 0.6 }, { x: 0.6, y: 2.5 }, { x: 0.8, y: 0.6 }, { x: 1, y: 1.2 }],
  hero: [{ x: 0, y: 1.6 }, { x: 0.35, y: 1.6 }, { x: 0.45, y: 0.3 }, { x: 0.65, y: 0.3 }, { x: 0.75, y: 1.6 }, { x: 1, y: 1.6 }],
  bullet: [{ x: 0, y: 2 }, { x: 0.4, y: 2 }, { x: 0.5, y: 0.2 }, { x: 0.6, y: 0.2 }, { x: 0.7, y: 2 }, { x: 1, y: 2 }],
  flashIn: [{ x: 0, y: 4 }, { x: 0.5, y: 1 }, { x: 1, y: 1 }],
  flashOut: [{ x: 0, y: 1 }, { x: 0.5, y: 1 }, { x: 1, y: 4 }],
};

export function newProject({ name = 'Untitled reel', aspect = '9:16' } = {}) {
  const [w, h] = ASPECTS[aspect] || ASPECTS['9:16'];
  const now = Date.now();
  return {
    v: 1, id: uid('p'), name, created: now, updated: now, aspect, w, h, fps: 30,
    bg: { type: 'blur', color: '#000000' },
    clips: [], overlays: [], audio: [],
    captions: { lines: [], style: 'clean', y: 0.7, font: 'Poppins', size: 64, color: '#ffffff', hi: '#ffd400', box: '#000000', anim: 'pop' },
    look: { grade: {}, filter: null, amt: 1 },
    ducking: { on: true, level: 0.3 },
    meta: {},
  };
}

const CLIP_DEFAULTS = () => ({
  speed: 1, curve: null, smooth: false, keepPitch: true, volume: 1, mute: false, volKf: [], fadeIn: 0, fadeOut: 0,
  fit: 'fill', tf: { x: 0, y: 0, s: 1, r: 0, fh: false, fv: false }, kf: {}, ken: null, grade: {}, filter: null, amt: 1,
  fx: [], regions: [], chroma: null, mask: null, blend: 'normal', reverse: false, color: '#000000', label: '',
  tr: { type: 'none', dur: 0.4, ease: 'inOut' },
});

export function newClip(media, opts = {}) {
  const base = { id: uid('c'), media: media ? media.id : null, ...CLIP_DEFAULTS() };
  if (!media) Object.assign(base, { kind: 'card', in: 0, out: 0, dur: 3, srcDur: 0 });
  else if (media.type === 'video') Object.assign(base, { kind: 'video', in: 0, out: media.duration || 0, dur: 0, srcDur: media.duration || 0 });
  else Object.assign(base, { kind: 'image', in: 0, out: 0, dur: 3, srcDur: 0 });
  const { tf, tr, ...rest } = opts;
  Object.assign(base, rest);
  if (tf) base.tf = { ...base.tf, ...tf };
  if (tr) base.tr = { ...base.tr, ...tr };
  return base;
}

const OVERLAY_TYPES = {
  text: () => ({ text: 'Your text', font: 'Poppins', size: 72, weight: 800, color: '#ffffff', align: 'center', preset: 'clean', stroke: 0, strokeColor: '#000000', shadow: 0.35, box: false, boxColor: '#000000', boxOpacity: 0.55, radius: 18, hl: '#ffd400', spacing: 0, lh: 1.15, upper: false, w: 0.86 }),
  emoji: () => ({ char: '🔥', w: 0.2 }),
  sticker: () => ({ kind: 'sparkle', color: '#ffd400', color2: '#ffffff', text: '', w: 0.3 }),
  gif: () => ({ media: null, w: 0.4 }),
  image: () => ({ media: null, w: 0.5, grade: {}, filter: null, amt: 1, chroma: null, mask: null, blend: 'normal', radius: 0, border: 0, borderColor: '#ffffff' }),
  video: () => ({ media: null, in: 0, speed: 1, volume: 0, mute: true, w: 0.45, grade: {}, filter: null, amt: 1, chroma: null, mask: null, blend: 'normal', radius: 0, border: 0, borderColor: '#ffffff', srcDur: 0 }),
  frame: () => ({ kind: 'polaroid', color: '#ffffff', color2: '#ff5a36', text: '', w: 1 }),
  effect: () => ({ kind: 'flash', amt: 1 }),
};
export const OVERLAY_KINDS = Object.keys(OVERLAY_TYPES);
let _z = 1;
export function newOverlay(type, opts = {}) {
  const base = { id: uid('o'), type, start: 0, end: 3, x: 0.5, y: 0.5, w: 0.6, r: 0, o: 1, z: _z++, kf: {},
    anim: { in: 'fade', out: 'fade', loop: null, inDur: 0.35, outDur: 0.3 }, ...(OVERLAY_TYPES[type] || (() => ({})))() };
  const { anim, ...rest } = opts;
  Object.assign(base, rest);
  if (anim) base.anim = { ...base.anim, ...anim };
  return base;
}

export function newAudioClip(media, opts = {}) {
  const d = media ? media.duration || 0 : 0;
  return { id: uid('a'), media: media ? media.id : null, kind: 'music', lane: 0, start: 0, in: 0, out: d, srcDur: d,
    volume: 1, volKf: [], fadeIn: 0, fadeOut: 0, loop: false, pitch: 0, denoise: false, duck: true, label: media?.name || '', ...opts };
}

// ---------- speed curves ----------
const sortPts = c => [...c].sort((a, b) => a.x - b.x);
export function curveMean(curve) {
  if (!curve || curve.length < 2) return 1;
  const c = sortPts(curve); let a = 0;
  for (let k = 0; k < c.length - 1; k++) a += (c[k + 1].x - c[k].x) * (c[k].y + c[k + 1].y) / 2;
  return a > 1e-9 ? a : 1;
}
export function curveY(curve, u) {
  if (!curve || curve.length < 2) return 1;
  const c = sortPts(curve);
  if (u <= c[0].x) return c[0].y;
  for (let k = 0; k < c.length - 1; k++) {
    const a = c[k], b = c[k + 1];
    if (u <= b.x) return b.x - a.x < 1e-12 ? b.y : a.y + (b.y - a.y) * (u - a.x) / (b.x - a.x);
  }
  return c[c.length - 1].y;
}
/** ∫₀ᵘ y(x) dx for the piecewise-linear curve. */
export function curveIntegral(curve, u) {
  const c = sortPts(curve); let a = 0;
  for (let k = 0; k < c.length - 1; k++) {
    const p = c[k], q = c[k + 1];
    if (u <= p.x) break;
    const x1 = Math.min(u, q.x), dx = x1 - p.x;
    const y1 = q.x - p.x < 1e-12 ? q.y : p.y + (q.y - p.y) * (x1 - p.x) / (q.x - p.x);
    a += dx * (p.y + y1) / 2;
  }
  return a;
}
function splitCurve(curve, u) {
  const c = sortPts(curve), yu = curveY(c, u);
  const A = [...c.filter(p => p.x < u).map(p => ({ x: p.x / u, y: p.y })), { x: 1, y: yu }];
  const B = [{ x: 0, y: yu }, ...c.filter(p => p.x > u).map(p => ({ x: (p.x - u) / (1 - u), y: p.y }))];
  if (A[0].x > 0) A.unshift({ x: 0, y: A[0].y });
  if (B[B.length - 1].x < 1) B.push({ x: 1, y: B[B.length - 1].y });
  return [A, B];
}

// ---------- clip timing ----------
export function clipLen(clip) {
  if (clip.kind === 'video') {
    const span = Math.max(0, clip.out - clip.in);
    return span / (Math.max(0.01, clip.speed || 1) * curveMean(clip.curve));
  }
  return Math.max(MIN_LEN, clip.dur || 0);
}
export function sourceTime(clip, local) {
  if (clip.kind !== 'video') return local;
  const L = clipLen(clip);
  if (L <= 0) return clip.in;
  const l = clamp(local, 0, L);
  if (!clip.curve) return Math.min(clip.out, clip.in + (clip.speed || 1) * l);
  return clip.in + (clip.out - clip.in) * curveIntegral(clip.curve, l / L) / curveMean(clip.curve);
}
export function speedAt(clip, local) {
  if (clip.kind !== 'video') return 1;
  const s = clip.speed || 1;
  if (!clip.curve) return s;
  const L = clipLen(clip);
  return s * curveY(clip.curve, L > 0 ? clamp(local / L, 0, 1) : 0);
}

export function layout(project) {
  const out = []; let end = 0;
  project.clips.forEach((clip, i) => {
    const len = clipLen(clip);
    let trIn = null;
    if (i > 0) {
      const prev = out[i - 1], tr = prev.clip.tr || {};
      if (tr.type && tr.type !== 'none') {
        const d = Math.max(0, Math.min(tr.dur || 0, prev.len / 2, len / 2));
        if (d > 0.001) trIn = { type: tr.type, dur: d, ease: tr.ease || 'inOut' };
      }
    }
    const start = i === 0 ? 0 : end - (trIn ? trIn.dur : 0);
    end = start + len;
    out.push({ clip, i, start, end, len, trIn, trOut: null });
  });
  for (let i = 0; i < out.length - 1; i++) out[i].trOut = out[i + 1].trIn;
  return out;
}
export function mainEnd(project) { const L = layout(project); return L.length ? L[L.length - 1].end : 0; }
export function duration(project) {
  let d = mainEnd(project);
  for (const o of project.overlays) d = Math.max(d, o.end);
  return d;
}

export function activeMain(project, t, L = layout(project)) {
  const res = [];
  L.forEach((it, k) => {
    const last = k === L.length - 1;
    if (t >= it.start && (t < it.end || (last && t <= it.end + 1e-9))) res.push(it);
  });
  if (res.length === 2) {
    const [a, b] = res, tr = b.trIn;
    const p = tr ? clamp((t - b.start) / tr.dur, 0, 1) : 1;
    return [{ clip: a.clip, local: t - a.start, role: 'a', p, tr, item: a }, { clip: b.clip, local: t - b.start, role: 'b', p, tr, item: b }];
  }
  return res.map(it => ({ clip: it.clip, local: t - it.start, role: 'solo', p: 0, tr: null, item: it }));
}

export function findItem(project, id) {
  for (const [kind, list] of [['clip', project.clips], ['overlay', project.overlays], ['audio', project.audio]]) {
    const index = list.findIndex(x => x.id === id);
    if (index >= 0) return { kind, item: list[index], list, index };
  }
  return null;
}
export function clipStart(project, id) { const it = layout(project).find(x => x.clip.id === id); return it ? it.start : 0; }

// ---------- keyframe list splitting ----------
function splitKfList(list, at) {
  if (!list || !list.length) return [[], []];
  const v = kfValue(list, at, 0);
  const A = list.filter(k => k.t < at - 1e-6); const B = list.filter(k => k.t > at + 1e-6).map(k => ({ ...k, t: k.t - at }));
  if (A.length || B.length) { A.push({ t: at, v }); B.unshift({ t: 0, v }); }
  return [A, B];
}
function splitKfMap(map, at) {
  const A = {}, B = {};
  for (const k of Object.keys(map || {})) { const [a, b] = splitKfList(map[k], at); A[k] = a; B[k] = b; }
  return [A, B];
}

// ---------- edit operations (mutate project) ----------
export function splitAt(project, id, t) {
  const f = findItem(project, id); if (!f) return null;
  const { kind, item, list, index } = f;
  const B = clone(item); B.id = uid(kind === 'clip' ? 'c' : kind === 'overlay' ? 'o' : 'a');
  if (kind === 'clip') {
    const start = clipStart(project, id), L = clipLen(item), local = t - start;
    if (local < 0.05 || local > L - 0.05) return null;
    if (item.kind === 'video') {
      const s = sourceTime(item, local);
      if (item.curve) { const [ca, cb] = splitCurve(item.curve, local / L); item.curve = ca; B.curve = cb; }
      item.out = s; B.in = s;
    } else { item.dur = local; B.dur = L - local; }
    [item.volKf, B.volKf] = splitKfList(item.volKf, local);
    [item.kf, B.kf] = splitKfMap(item.kf, local);
    if (item.ken) { B.ken = clone(item.ken); }
    B.fadeIn = 0; item.fadeOut = 0;
    item.tr = { type: 'none', dur: item.tr?.dur ?? 0.4, ease: item.tr?.ease || 'inOut' };
  } else if (kind === 'overlay') {
    if (t <= item.start + 0.05 || t >= item.end - 0.05) return null;
    const local = t - item.start;
    [item.kf, B.kf] = splitKfMap(item.kf, local);
    if (item.type === 'video') B.in = (item.in || 0) + local * (item.speed || 1);
    item.end = t; B.start = t;
  } else {
    const L = audioLen(item), local = t - item.start;
    if (local < 0.05 || local > L - 0.05) return null;
    [item.volKf, B.volKf] = splitKfList(item.volKf, local);
    if (item.loop) { item.len = local; B.len = L - local; B.loopOffset = (item.loopOffset || 0) + local; }
    else { item.out = item.in + local; B.in = item.out; }
    B.start = t; item.fadeOut = 0; B.fadeIn = 0;
  }
  list.splice(index + 1, 0, B);
  return B.id;
}
export function removeItem(project, id) {
  const f = findItem(project, id); if (!f) return false;
  f.list.splice(f.index, 1); return true;
}
export function duplicateItem(project, id) {
  const f = findItem(project, id); if (!f) return null;
  const c = clone(f.item); c.id = uid(f.kind === 'clip' ? 'c' : f.kind === 'overlay' ? 'o' : 'a');
  if (f.kind === 'overlay') { const d = c.end - c.start; c.start = f.item.end; c.end = c.start + d; c.z = _z++; }
  if (f.kind === 'audio') { c.start = f.item.start + audioLen(f.item); }
  f.list.splice(f.index + 1, 0, c);
  return c.id;
}
export function moveClip(project, from, to) {
  const n = project.clips.length; if (from < 0 || from >= n) return;
  const [c] = project.clips.splice(from, 1);
  project.clips.splice(clamp(to, 0, n - 1), 0, c);
}
export function audioLen(a) { return a.loop ? (a.len ?? Math.max(0, a.out - a.in)) : Math.max(0, a.out - a.in); }
export function setClipLen(project, id, len) {
  const f = findItem(project, id); if (!f) return 0;
  const it = f.item; len = Math.max(MIN_LEN, len);
  if (f.kind === 'clip') {
    if (it.kind === 'video') {
      const maxOut = it.srcDur || it.out;
      it.out = Math.min(maxOut, it.in + len * (it.speed || 1) * curveMean(it.curve));
      return clipLen(it);
    }
    it.dur = len; return len;
  }
  if (f.kind === 'overlay') { it.end = it.start + len; return len; }
  if (it.loop) { it.len = len; return len; }
  it.out = Math.min(it.srcDur || it.out, it.in + len); return it.out - it.in;
}
