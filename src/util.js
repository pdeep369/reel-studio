// Small shared helpers (no DOM).
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
let _n = 0;
export const uid = (p = 'id') => `${p}_${Date.now().toString(36)}${(++_n).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const EASE = {
  linear: t => t,
  in: t => t * t * t,
  out: t => 1 - (1 - t) ** 3,
  inOut: t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  back: t => { const c = 1.70158; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; },
  elastic: t => (t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  bounce: t => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; },
};
export const ease = (name, t) => (EASE[name] || EASE.linear)(clamp(t, 0, 1));

export function fmtTime(s, dec = 1) {
  if (!isFinite(s)) s = 0;
  const neg = s < 0; s = Math.abs(s);
  const m = Math.floor(s / 60), r = s - m * 60;
  const sec = r.toFixed(dec).padStart(dec ? dec + 3 : 2, '0');
  return `${neg ? '-' : ''}${m}:${sec}`;
}
export function parseTime(str) {
  if (typeof str === 'number') return str;
  const t = String(str).trim().replace(',', '.');
  if (!t) return NaN;
  const parts = t.split(':').map(Number);
  if (parts.some(isNaN)) return NaN;
  return parts.reduce((acc, v) => acc * 60 + v, 0);
}
export function debounce(fn, ms) {
  let h; const d = (...a) => { clearTimeout(h); h = setTimeout(() => fn(...a), ms); };
  d.flush = (...a) => { clearTimeout(h); fn(...a); };
  d.cancel = () => clearTimeout(h);
  return d;
}
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clone = o => (o === undefined ? o : JSON.parse(JSON.stringify(o)));
export function emitter() {
  const m = new Map();
  return {
    on(ev, fn) { if (!m.has(ev)) m.set(ev, new Set()); m.get(ev).add(fn); return () => m.get(ev)?.delete(fn); },
    emit(ev, ...a) { for (const fn of m.get(ev) || []) { try { fn(...a); } catch (e) { console.error(e); } } },
  };
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const fmtBytes = b => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : b < 1073741824 ? `${(b / 1048576).toFixed(1)} MB` : `${(b / 1073741824).toFixed(2)} GB`);
export const hexToRgb = h => { const n = parseInt(String(h || '#000').replace('#', '').padEnd(6, '0').slice(0, 6), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const rgba = (h, a = 1) => { const [r, g, b] = hexToRgb(h); return `rgba(${r},${g},${b},${a})`; };
/** Deterministic pseudo-random in [0,1) from an integer seed. */
export const hash01 = n => { let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };
