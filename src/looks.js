// Colour grading values (−100..100), 16 filter looks, auto-enhance.
export const GRADE_KEYS = ['exposure', 'brightness', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temp', 'tint', 'sat', 'vib', 'sharp', 'clarity', 'fade', 'vignette', 'grain'];
export const GRADE_LABELS = { exposure: 'Exposure', brightness: 'Brightness', contrast: 'Contrast', highlights: 'Highlights', shadows: 'Shadows', whites: 'Whites', blacks: 'Blacks', temp: 'Temperature (white balance)', tint: 'Tint', sat: 'Saturation', vib: 'Vibrance', sharp: 'Sharpness', clarity: 'Clarity', fade: 'Fade', vignette: 'Vignette', grain: 'Grain' };
export const GRADE_GROUPS = [
  ['Light', ['exposure', 'brightness', 'contrast', 'highlights', 'shadows', 'whites', 'blacks']],
  ['Colour', ['temp', 'tint', 'sat', 'vib']],
  ['Detail & effects', ['sharp', 'clarity', 'fade', 'vignette', 'grain']],
];
export const HSL_BANDS = [['Red', 0, '#ff3b30'], ['Orange', 30, '#ff9500'], ['Yellow', 60, '#ffd60a'], ['Green', 120, '#34c759'], ['Aqua', 180, '#30d5c8'], ['Blue', 225, '#0a84ff'], ['Purple', 275, '#bf5af2'], ['Magenta', 320, '#ff2d92']];
const hsl = (o) => { const a = Array.from({ length: 8 }, () => [0, 0, 0]); for (const [i, v] of Object.entries(o)) a[i] = v; return a; };

export const FILTERS = [
  { id: 'vivid', name: 'Vivid', grade: { sat: 25, vib: 20, contrast: 15 } },
  { id: 'warm', name: 'Warm', grade: { temp: 30, sat: 10, vignette: 15 } },
  { id: 'cool', name: 'Cool', grade: { temp: -30, tint: -5, contrast: 10 } },
  { id: 'golden', name: 'Golden hour', grade: { temp: 40, tint: 8, highlights: -15, shadows: 15, sat: 15 } },
  { id: 'cinema', name: 'Cinematic', grade: { contrast: 20, temp: 5, sat: -5, shadows: -10, hsl: hsl({ 1: [0, 25, 5], 5: [-25, 10, -10], 4: [-15, 0, 0] }) } },
  { id: 'film', name: 'Film', grade: { fade: 25, grain: 25, contrast: -10, sat: -10, temp: 8 } },
  { id: 'bw', name: 'B&W', grade: { sat: -100, contrast: 20 } },
  { id: 'noir', name: 'Noir', grade: { sat: -100, contrast: 40, vignette: 40, blacks: -20 } },
  { id: 'vintage', name: 'Vintage', grade: { fade: 30, temp: 20, sat: -20, grain: 20, vignette: 20 } },
  { id: 'pastel', name: 'Pastel', grade: { fade: 20, sat: -15, brightness: 10, contrast: -15 } },
  { id: 'moody', name: 'Moody', grade: { exposure: -10, contrast: 25, sat: -20, shadows: -15, vignette: 30 } },
  { id: 'fresh', name: 'Fresh green', grade: { vib: 20, brightness: 5, hsl: hsl({ 3: [0, 30, 5], 2: [0, 10, 0] }) } },
  { id: 'wedding', name: 'Wedding glow', grade: { brightness: 8, contrast: -10, temp: 10, highlights: -10, sat: -5, fade: 10 } },
  { id: 'sports', name: 'Sports punch', grade: { contrast: 35, sat: 30, sharp: 40, clarity: 30 } },
  { id: 'night', name: 'Night pop', grade: { exposure: 15, shadows: 30, sat: 20, tint: 5, grain: 10 } },
  { id: 'teal', name: 'Teal & orange', grade: { contrast: 15, sat: 10, hsl: hsl({ 1: [0, 30, 0], 0: [10, 10, 0], 5: [-30, 15, -10], 4: [-10, 10, 0] }) } },
];
export const filterById = id => FILTERS.find(f => f.id === id) || null;
const c100 = v => Math.max(-100, Math.min(100, v));

export function isNeutral(g) {
  if (!g) return true;
  for (const k of GRADE_KEYS) if (g[k]) return false;
  if (g.hsl) for (const b of g.hsl) if (b[0] || b[1] || b[2]) return false;
  return true;
}
export function addGrade(a, b, amt = 1) {
  const out = {};
  for (const k of GRADE_KEYS) { const v = (a?.[k] || 0) + (b?.[k] || 0) * amt; if (v) out[k] = c100(v); }
  if (a?.hsl || b?.hsl) out.hsl = Array.from({ length: 8 }, (_, i) => [0, 1, 2].map(j => c100((a?.hsl?.[i]?.[j] || 0) + (b?.hsl?.[i]?.[j] || 0) * amt)));
  return out;
}
export function mixGrade(base, filter, amt = 1) {
  const f = typeof filter === 'string' ? filterById(filter) : filter;
  return addGrade(base || {}, f ? f.grade : null, amt);
}
/** look = {grade, filter, amt}; clip look + project look. */
export function combineGrades(clipLook, projectLook) {
  const a = mixGrade(clipLook?.grade, clipLook?.filter, clipLook?.amt ?? 1);
  const b = mixGrade(projectLook?.grade, projectLook?.filter, projectLook?.amt ?? 1);
  return addGrade(a, b, 1);
}
/** Simple one-tap fix from an RGBA thumbnail: exposure, contrast, white balance, saturation. */
export function autoEnhance(rgba, w, h) {
  const n = w * h, hist = new Uint32Array(256);
  let sr = 0, sg = 0, sb = 0, ssat = 0;
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    sr += r; sg += g; sb += b;
    const l = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b); hist[l]++;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b); ssat += mx ? (mx - mn) / mx : 0;
  }
  const pct = q => { let acc = 0; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= q * n) return i / 255; } return 1; };
  const lo = pct(0.02), hi = pct(0.98), mid = pct(0.5);
  const g = {};
  const ev = Math.log2(0.48 / Math.max(0.04, mid));
  g.exposure = Math.round(Math.max(-60, Math.min(60, ev * 35)));
  const spread = hi - lo;
  if (spread < 0.7) g.contrast = Math.round(Math.min(40, (0.75 - spread) * 70));
  const ar = sr / n, ag = sg / n, ab = sb / n;
  g.temp = Math.round(Math.max(-35, Math.min(35, (ab - ar) * 0.6)));
  g.tint = Math.round(Math.max(-20, Math.min(20, (ag - (ar + ab) / 2) * 0.4)));
  const s = ssat / n;
  if (s < 0.35) g.vib = Math.round(Math.min(35, (0.35 - s) * 80));
  if (lo > 0.12) g.blacks = -Math.round(Math.min(30, lo * 100));
  for (const k of Object.keys(g)) if (!g[k]) delete g[k];
  return g;
}
