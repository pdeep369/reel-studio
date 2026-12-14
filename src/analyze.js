// Clip scan: finds bright, sharp, lively moments so auto-made reels cut to the good parts.
import { clamp } from './util.js';

/** Average score of the scan over [s, s+span] (linear interpolation of samples). */
function windowScore(scan, s, span) {
  const n = 7; let acc = 0;
  for (let k = 0; k < n; k++) acc += scoreAt(scan, s + (span * k) / (n - 1));
  return acc / n;
}
function scoreAt(scan, x) {
  const t = scan.t, sc = scan.score, m = t.length;
  if (!m) return 0;
  if (x <= t[0]) return sc[0];
  if (x >= t[m - 1]) return sc[m - 1];
  let lo = 0, hi = m - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t[mid] <= x) lo = mid; else hi = mid; }
  const f = (x - t[lo]) / Math.max(1e-9, t[hi] - t[lo]);
  return sc[lo] * (1 - f) + sc[hi] * f;
}
/** Best start time for a window of length span inside [from, to], avoiding already-used ranges. */
export function bestStart(scan, span, from, to, avoid = []) {
  const last = to - span;
  if (last <= from) return clamp(from, 0, Math.max(0, to - span));
  const steps = Math.min(200, Math.max(10, Math.round((last - from) / 0.1)));
  let best = from, bv = -Infinity;
  for (let k = 0; k <= steps; k++) {
    const s = from + ((last - from) * k) / steps;
    let v = scan && scan.t && scan.t.length ? windowScore(scan, s, span) : 0;
    for (const [a, b] of avoid) { const ov = Math.max(0, Math.min(b, s + span) - Math.max(a, s)); v -= 2 * ov / span; }
    if (v > bv + 1e-9) { bv = v; best = s; }
  }
  return best;
}
/** Samples up to maxSamples small frames; returns per-sample times and 0..1 scores. */
export async function scanVideo(item, { maxSamples = 40, grab } = {}) {
  const dur = item.duration || 0;
  const n = Math.max(2, Math.min(maxSamples, Math.ceil(dur * 2)));
  const t = new Float32Array(n), bright = new Float32Array(n), sharp = new Float32Array(n), motion = new Float32Array(n);
  let prev = null;
  const W = 48, H = Math.max(8, Math.round(48 * (item.h || 16) / (item.w || 9)));
  const frames = await grab(item, Array.from({ length: n }, (_, k) => Math.min(dur - 0.05, ((k + 0.5) / n) * dur)), W, H);
  for (let k = 0; k < n; k++) {
    t[k] = ((k + 0.5) / n) * dur;
    const d = frames[k]; if (!d) continue;
    const g = new Float32Array(W * H); let sum = 0;
    for (let i = 0; i < W * H; i++) { g[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255; sum += g[i]; }
    bright[k] = sum / (W * H);
    let lap = 0; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; lap += Math.abs(4 * g[i] - g[i - 1] - g[i + 1] - g[i - W] - g[i + W]); }
    sharp[k] = lap / ((W - 2) * (H - 2));
    if (prev) { let m = 0; for (let i = 0; i < g.length; i++) m += Math.abs(g[i] - prev[i]); motion[k] = m / g.length; }
    prev = g;
  }
  if (n > 1) motion[0] = motion[1];
  const maxS = Math.max(1e-6, ...sharp), score = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const b = bright[k], m = motion[k];
    const lightOk = b < 0.08 ? 0 : 1 - Math.min(1, Math.abs(b - 0.5) * 1.6);
    const moveOk = m < 0.005 ? 0.4 : m > 0.25 ? 0.3 : 1 - Math.abs(m - 0.06) * 4;
    score[k] = clamp(0.45 * (sharp[k] / maxS) + 0.3 * clamp(moveOk, 0, 1) + 0.25 * lightOk, 0, 1);
  }
  return { t, score, bright, sharp, motion };
}
