// Pure timeline helpers used by the editor (no DOM).
import { layout, clipLen, setClipLen, newClip, newAudioClip, audioLen, curveMean, MIN_LEN } from './model.js';

/** Greedy lane assignment: returns a lane index per item so items in one lane never overlap. */
export function lanes(items, startOf, endOf) {
  const order = items.map((x, i) => i).sort((a, b) => startOf(items[a]) - startOf(items[b]) || a - b);
  const ends = [], out = new Array(items.length);
  for (const i of order) {
    const s = startOf(items[i]);
    let k = ends.findIndex(e => e <= s + 1e-6);
    if (k < 0) { k = ends.length; ends.push(0); }
    ends[k] = endOf(items[i]); out[i] = k;
  }
  return out;
}

/** Nearest target within tol seconds, else t unchanged. */
export function snapTime(t, targets, tol) {
  let best = null, bd = tol;
  for (const x of targets) { const d = Math.abs(x - t); if (d <= bd) { bd = d; best = x; } }
  return best == null ? { t, hit: null } : { t: best, hit: best };
}

const maxLen = c => (c.kind === 'video' ? Math.max(MIN_LEN, ((c.srcDur || c.out) - c.in) / ((c.speed || 1) * curveMean(c.curve))) : Infinity);
/** Moves each cut (the middle of each transition) onto the nearest beat it can reach. Returns how many cuts moved. */
export function cutToBeats(project, beats) {
  const B = [...beats].sort((a, b) => a - b);
  let moved = 0;
  for (let i = 0; i < project.clips.length - 1; i++) {
    const L = layout(project), cur = L[i], next = L[i + 1];
    const half = next.trIn ? next.trIn.dur / 2 : 0, cut = next.start + half;
    const lo = cur.start + 0.3 + half;
    const cands = B.filter(b => b > lo).sort((a, b) => Math.abs(a - cut) - Math.abs(b - cut));
    for (const b of cands) {
      if (Math.abs(b - cut) < 1e-6) break;
      const want = cur.len + (b - cut);
      if (want < 0.3 || want > maxLen(cur.clip) + 1e-9) continue;
      setClipLen(project, cur.clip.id, want);
      moved++;
      break;
    }
  }
  return moved;
}

/** Shares [start, end] between lines by their length (minimum weight 4 characters). */
export function spreadLines(lines, start, end) {
  const w = lines.map(l => Math.max(4, String(l).trim().length)), total = w.reduce((a, b) => a + b, 0) || 1;
  let t = start;
  return lines.map((text, i) => { const d = (end - start) * w[i] / total; const seg = { text: String(text).trim(), start: t, end: i === lines.length - 1 ? end : t + d }; t += d; return seg; });
}
/** Lines timed by taps: each line runs from its tap to the next one (the last one to `end`). */
export function tapTimes(lines, taps, end) {
  return lines.slice(0, taps.length).map((text, i) => ({ text: String(text).trim(), start: taps[i], end: i < taps.length - 1 ? taps[i + 1] : Math.max(taps[i] + 0.5, end) }));
}

/** Adds media: photos/videos/GIFs as main clips (after clip index `after`, default end), audio on the first free lane at `at`. */
export function appendMedia(project, items, { at = 0, after = project.clips.length - 1 } = {}) {
  const ids = [];
  let pos = after + 1;
  for (const it of items) {
    if (!it) continue;
    if (it.type === 'audio') {
      const a = newAudioClip(it, { start: at, kind: 'music' });
      const busy = new Set(project.audio.filter(x => x.start < at + audioLen(a) && x.start + audioLen(x) > at).map(x => x.lane || 0));
      let lane = 0; while (busy.has(lane)) lane++;
      a.lane = lane;
      project.audio.push(a); ids.push(a.id);
    } else {
      const c = newClip(it, it.type === 'video' ? {} : { dur: 3 });
      project.clips.splice(pos++, 0, c); ids.push(c.id);
    }
  }
  return ids;
}
export { clipLen };
