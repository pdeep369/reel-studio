// Object removal regions: blur, pixelate, patch (copy from another spot), smart fill (inpaint), clean plate.
// Region coords are normalised to the source frame: centre x,y and size w,h. Optional track [{t,x,y}] in source seconds.
import { clamp } from './util.js';

export const REMOVAL_MODES = [
  { id: 'blur', name: 'Blur', hint: 'Faces, number plates' },
  { id: 'pixelate', name: 'Pixelate', hint: 'Hide details' },
  { id: 'patch', name: 'Patch', hint: 'Copy from a nearby spot' },
  { id: 'fill', name: 'Smart fill', hint: 'Small things on plain backgrounds' },
  { id: 'plate', name: 'Clean plate', hint: 'People passing behind (steady shot)' },
];

export function regionAt(reg, t) {
  if (reg.start != null && t < reg.start - 1e-6) return null;
  if (reg.end != null && t > reg.end + 1e-6) return null;
  let x = reg.x, y = reg.y;
  const tr = reg.track;
  if (tr && tr.length) {
    if (t <= tr[0].t) { x = tr[0].x; y = tr[0].y; }
    else if (t >= tr[tr.length - 1].t) { x = tr[tr.length - 1].x; y = tr[tr.length - 1].y; }
    else for (let i = 0; i < tr.length - 1; i++) {
      const a = tr[i], b = tr[i + 1];
      if (t <= b.t) { const p = (t - a.t) / Math.max(1e-9, b.t - a.t); x = a.x + (b.x - a.x) * p; y = a.y + (b.y - a.y) * p; break; }
    }
  }
  return { x, y, w: reg.w, h: reg.h };
}

/** Push-pull inpainting. rgba: Uint8ClampedArray, mask: 1 = hole. Returns a new array. */
export function inpaint(rgba, w, h, mask) {
  const levels = [];
  let lw = w, lh = h;
  let col = new Float32Array(w * h * 3), wt = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (!mask[i]) { wt[i] = 1; col[i * 3] = rgba[i * 4]; col[i * 3 + 1] = rgba[i * 4 + 1]; col[i * 3 + 2] = rgba[i * 4 + 2]; }
  }
  levels.push({ w: lw, h: lh, col, wt });
  while (lw > 1 || lh > 1) {
    const nw = Math.ceil(lw / 2), nh = Math.ceil(lh / 2);
    const nc = new Float32Array(nw * nh * 3), nwt = new Float32Array(nw * nh);
    const p = levels[levels.length - 1];
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let sw = 0, r = 0, g = 0, b = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const fx = x * 2 + dx, fy = y * 2 + dy; if (fx >= lw || fy >= lh) continue;
        const i = fy * lw + fx, ww = p.wt[i]; if (!ww) continue;
        sw += ww; r += p.col[i * 3] * ww; g += p.col[i * 3 + 1] * ww; b += p.col[i * 3 + 2] * ww;
      }
      const o = y * nw + x;
      if (sw > 0) { nc[o * 3] = r / sw; nc[o * 3 + 1] = g / sw; nc[o * 3 + 2] = b / sw; nwt[o] = Math.min(1, sw); }
    }
    lw = nw; lh = nh; levels.push({ w: lw, h: lh, col: nc, wt: nwt });
    if (lw === 1 && lh === 1) break;
  }
  for (let k = levels.length - 2; k >= 0; k--) {
    const f = levels[k], c = levels[k + 1];
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      const i = y * f.w + x, a = f.wt[i]; if (a >= 1) continue;
      const sx = clamp((x + 0.5) / 2 - 0.5, 0, c.w - 1), sy = clamp((y + 0.5) / 2 - 0.5, 0, c.h - 1);
      const x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = Math.min(c.w - 1, x0 + 1), y1 = Math.min(c.h - 1, y0 + 1), fx = sx - x0, fy = sy - y0;
      for (let ch = 0; ch < 3; ch++) {
        const v = (c.col[(y0 * c.w + x0) * 3 + ch] * (1 - fx) + c.col[(y0 * c.w + x1) * 3 + ch] * fx) * (1 - fy) + (c.col[(y1 * c.w + x0) * 3 + ch] * (1 - fx) + c.col[(y1 * c.w + x1) * 3 + ch] * fx) * fy;
        f.col[i * 3 + ch] = a * f.col[i * 3 + ch] + (1 - a) * v;
      }
      f.wt[i] = 1;
    }
  }
  const out = new Uint8ClampedArray(rgba);
  const L0 = levels[0];
  for (let i = 0; i < w * h; i++) if (mask[i]) { out[i * 4] = L0.col[i * 3]; out[i * 4 + 1] = L0.col[i * 3 + 1]; out[i * 4 + 2] = L0.col[i * 3 + 2]; out[i * 4 + 3] = 255; }
  return out;
}

/** Sum of absolute differences search. Returns best top-left {x,y,score}. */
export function matchTemplate(gray, w, h, tpl, tw, th, x0, y0, radius) {
  let best = { x: x0, y: y0, score: Infinity };
  const xa = Math.max(0, x0 - radius), xb = Math.min(w - tw, x0 + radius), ya = Math.max(0, y0 - radius), yb = Math.min(h - th, y0 + radius);
  const step = tw * th > 900 ? 2 : 1;
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    let s = 0, full = true;
    for (let j = 0; j < th; j += step) {
      const ro = (y + j) * w + x, to = j * tw;
      for (let i = 0; i < tw; i += step) s += Math.abs(gray[ro + i] - tpl[to + i]);
      if (s > best.score) { full = false; break; }
    }
    if (!full) continue;
    if (s < best.score || Math.abs(x - x0) + Math.abs(y - y0) < Math.abs(best.x - x0) + Math.abs(best.y - y0)) best = { x, y, score: s };
  }
  return best;
}
/** frames: [{t, data: grey Uint8Array, w, h}], init: normalised {cx,cy,w,h}. Returns [{t,x,y}] normalised centres. */
export function trackSequence(frames, init) {
  if (!frames.length) return [];
  const { w, h } = frames[0];
  const tw = Math.max(6, Math.min(w - 1, Math.round(init.w * w))), th = Math.max(6, Math.min(h - 1, Math.round(init.h * h)));
  let x = clamp(Math.round(init.cx * w - tw / 2), 0, w - tw), y = clamp(Math.round(init.cy * h - th / 2), 0, h - th);
  const grab = (g, gx, gy) => { const t = new Float32Array(tw * th); for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) t[j * tw + i] = g[(gy + j) * w + gx + i]; return t; };
  let tpl = grab(frames[0].data, x, y);
  const out = [{ t: frames[0].t, x: (x + tw / 2) / w, y: (y + th / 2) / h }];
  const radius = Math.max(8, Math.round(Math.max(tw, th) * 0.75));
  for (let k = 1; k < frames.length; k++) {
    const r = matchTemplate(frames[k].data, w, h, tpl, tw, th, x, y, radius);
    x = r.x; y = r.y;
    const fresh = grab(frames[k].data, x, y);
    for (let i = 0; i < tpl.length; i++) tpl[i] = tpl[i] * 0.7 + fresh[i] * 0.3;
    out.push({ t: frames[k].t, x: (x + tw / 2) / w, y: (y + th / 2) / h });
  }
  return out;
}

// ---------- canvas side ----------
let scratchA = null, scratchB = null;
const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
function sized(c, w, h) { if (!c) c = mkCanvas(w, h); if (c.width !== w) c.width = w; if (c.height !== h) c.height = h; return c; }
let maskC = null;
/** Feathered alpha mask built on its own canvas (shape drawn as a blurred shadow), then applied with destination-in. */
export function softMask(w, h, shape, feather) {
  maskC = sized(maskC, w, h);
  const m = maskC.getContext('2d');
  m.setTransform(1, 0, 0, 1, 0, 0); m.globalCompositeOperation = 'source-over'; m.clearRect(0, 0, w, h);
  const f = Math.max(0, feather), ix = f * 0.6, iy = f * 0.6, off = 100000;
  m.save();
  if (f > 0.5) { m.shadowColor = '#fff'; m.shadowBlur = f; m.shadowOffsetX = off; } else m.translate(off, 0);
  m.fillStyle = '#fff'; m.beginPath();
  if (shape === 'ellipse') m.ellipse(w / 2 - off, h / 2, Math.max(1, w / 2 - ix), Math.max(1, h / 2 - iy), 0, 0, Math.PI * 2);
  else m.rect(ix - off, iy, Math.max(1, w - 2 * ix), Math.max(1, h - 2 * iy));
  m.fill(); m.restore();
  return maskC;
}
function maskInto(ctx, w, h, shape, feather) {
  const mc = softMask(w, h, shape, feather);
  ctx.save(); ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(mc, 0, 0); ctx.restore();
}
/**
 * ctx holds the source frame drawn at (0,0,sw,sh). Applies each active region in place.
 * getImage(id) returns a drawable for clean plates.
 */
export function applyRegions(ctx, sw, sh, regions, srcT, getImage) {
  for (const reg of regions || []) {
    const r = regionAt(reg, srcT); if (!r) continue;
    const rw = Math.max(2, Math.round(r.w * sw)), rh = Math.max(2, Math.round(r.h * sh));
    const rx = Math.round(r.x * sw - rw / 2), ry = Math.round(r.y * sh - rh / 2);
    const feather = (reg.feather ?? 0.15) * Math.min(rw, rh);
    scratchA = sized(scratchA, rw, rh);
    const a = scratchA.getContext('2d');
    a.clearRect(0, 0, rw, rh); a.imageSmoothingEnabled = true;
    const amt = reg.amount ?? 0.7;
    if (reg.mode === 'blur' || reg.mode === 'pixelate') {
      const k = reg.mode === 'blur' ? 4 + amt * 22 : 3 + amt * 30;
      const dw = Math.max(1, Math.round(rw / k)), dh = Math.max(1, Math.round(rh / k));
      scratchB = sized(scratchB, dw, dh);
      const b = scratchB.getContext('2d'); b.imageSmoothingEnabled = true; b.clearRect(0, 0, dw, dh);
      b.drawImage(ctx.canvas, rx, ry, rw, rh, 0, 0, dw, dh);
      a.imageSmoothingEnabled = reg.mode === 'blur';
      a.drawImage(scratchB, 0, 0, dw, dh, 0, 0, rw, rh);
      if (reg.mode === 'blur') { a.globalAlpha = 0.5; a.drawImage(scratchB, 0.5, 0.5, dw - 1, dh - 1, 0, 0, rw, rh); a.globalAlpha = 1; }
    } else if (reg.mode === 'patch') {
      const dx = Math.round((reg.dx ?? 0.2) * sw), dy = Math.round((reg.dy ?? 0) * sh);
      a.drawImage(ctx.canvas, rx + dx, ry + dy, rw, rh, 0, 0, rw, rh);
    } else if (reg.mode === 'plate') {
      const img = getImage && reg.plate ? getImage(reg.plate) : null;
      if (!img) continue;
      const iw = img.width || img.videoWidth, ih = img.height || img.videoHeight;
      a.drawImage(img, (rx / sw) * iw, (ry / sh) * ih, (rw / sw) * iw, (rh / sh) * ih, 0, 0, rw, rh);
    } else if (reg.mode === 'fill') {
      const m = Math.round(Math.max(rw, rh) * 0.35);
      const ex = Math.max(0, rx - m), ey = Math.max(0, ry - m), ew = Math.min(sw - ex, rw + 2 * m), eh = Math.min(sh - ey, rh + 2 * m);
      const sc = Math.min(1, 96 / Math.max(ew, eh));
      const qw = Math.max(2, Math.round(ew * sc)), qh = Math.max(2, Math.round(eh * sc));
      scratchB = sized(scratchB, qw, qh);
      const b = scratchB.getContext('2d', { willReadFrequently: true });
      b.drawImage(ctx.canvas, ex, ey, ew, eh, 0, 0, qw, qh);
      const id = b.getImageData(0, 0, qw, qh), mask = new Uint8Array(qw * qh);
      const hx0 = (rx - ex) * sc, hy0 = (ry - ey) * sc, hx1 = hx0 + rw * sc, hy1 = hy0 + rh * sc;
      for (let y = 0; y < qh; y++) for (let x = 0; x < qw; x++) {
        if (reg.shape === 'ellipse') { const nx = (x + 0.5 - (hx0 + hx1) / 2) / ((hx1 - hx0) / 2 + 1), ny = (y + 0.5 - (hy0 + hy1) / 2) / ((hy1 - hy0) / 2 + 1); mask[y * qw + x] = nx * nx + ny * ny <= 1 ? 1 : 0; }
        else mask[y * qw + x] = x >= hx0 - 1 && x <= hx1 + 1 && y >= hy0 - 1 && y <= hy1 + 1 ? 1 : 0;
      }
      id.data.set(inpaint(id.data, qw, qh, mask)); b.putImageData(id, 0, 0);
      a.drawImage(scratchB, (rx - ex) * sc, (ry - ey) * sc, rw * sc, rh * sc, 0, 0, rw, rh);
      if (amt > 0) { a.globalAlpha = 0.06 * amt; for (let k = 0; k < 3; k++) a.drawImage(ctx.canvas, rx + (k - 1) * 3, ry - rh, rw, rh, 0, 0, rw, rh); a.globalAlpha = 1; }
    }
    maskInto(a, rw, rh, reg.shape || 'rect', feather);
    ctx.drawImage(scratchA, rx, ry);
  }
}
/** Samples grey frames for tracking. frameGrab(t) → canvas. */
export async function trackRegion(reg, frameGrab, t0, t1, fps = 10, onProgress) {
  const frames = [];
  const n = Math.max(2, Math.ceil((t1 - t0) * fps) + 1);
  for (let k = 0; k < n; k++) {
    const t = Math.min(t1, t0 + k / fps);
    const cv = await frameGrab(t);
    const c = cv.getContext('2d', { willReadFrequently: true });
    const d = c.getImageData(0, 0, cv.width, cv.height).data, g = new Uint8Array(cv.width * cv.height);
    for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8;
    frames.push({ t, data: g, w: cv.width, h: cv.height });
    onProgress && onProgress((k + 1) / n);
  }
  const start = regionAt({ ...reg, start: null, end: null }, t0) || reg;
  return trackSequence(frames, { cx: start.x, cy: start.y, w: reg.w, h: reg.h });
}
