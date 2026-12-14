// Frame sources for the compositor. Preview: pooled <video> elements kept in sync with the clock.
import { layout, sourceTime, speedAt } from './model.js';
import { imageNow, imageBitmap, gifFrames, gifCanvasAt, getItem } from './media.js';
import { clamp } from './util.js';

export function createPreviewSource({ onFrame } = {}) {
  const pool = new Map();
  let host = null;
  const hostEl = () => {
    if (!host) { host = document.createElement('div'); host.setAttribute('aria-hidden', 'true'); host.style.cssText = 'position:fixed;left:0;top:0;width:4px;height:4px;overflow:hidden;opacity:0.01;pointer-events:none;z-index:-1'; document.body.appendChild(host); }
    return host;
  };
  const ping = () => onFrame && onFrame();
  function get(key, item) {
    let e = pool.get(key);
    if (e && e.media !== item.id) { e.el.src = item.url; e.media = item.id; }
    if (!e) {
      const el = document.createElement('video');
      el.muted = true; el.defaultMuted = true; el.playsInline = true; el.preload = 'auto'; el.setAttribute('playsinline', ''); el.setAttribute('muted', '');
      el.preservesPitch = false;
      el.addEventListener('seeked', ping); el.addEventListener('loadeddata', ping);
      el.src = item.url; hostEl().appendChild(el);
      e = { el, media: item.id, last: 0 }; pool.set(key, e);
    }
    e.last = performance.now();
    return e;
  }
  function seekTo(el, s) { if (Math.abs(el.currentTime - s) > 0.02 && !el.seeking) { try { el.currentTime = s; } catch { /* not ready */ } } }
  const loading = new Set();
  function warm(id) {
    const it = getItem(id); if (!it || loading.has(id)) return;
    if (it.type === 'image' && !imageNow(id)) { loading.add(id); imageBitmap(id).then(ping).finally(() => loading.delete(id)); }
    if (it.type === 'gif' && !gifCanvasAt(id, 0)) { loading.add(id); gifFrames(id).then(ping).finally(() => loading.delete(id)); }
  }
  const src = {
    playing: false, brand: null,
    video(key, item, srcT) {
      const e = get(key, item), el = e.el;
      if (!src.playing) { if (!el.paused) el.pause(); seekTo(el, srcT); }
      return el.readyState >= 2 ? el : null;
    },
    image: id => { const b = imageNow(id); if (!b) warm(id); return b; },
    gif: (id, t) => { const c = gifCanvasAt(id, t); if (!c) warm(id); return c; },
    item: id => getItem(id),
    /** Keeps active and upcoming video layers playing in step with time t. */
    sync(project, t, playing) {
      const want = new Set();
      const drive = (key, item, start, end, local, srcT, rate) => {
        want.add(key);
        const e = get(key, item), el = e.el;
        if (t < start) { if (!el.paused) el.pause(); seekTo(el, srcT); return; }
        if (!playing) return;
        const r = clamp(rate, 0.0625, 16);
        if (rate < 0.0625) { if (!el.paused) el.pause(); seekTo(el, srcT); return; }
        if (Math.abs(el.playbackRate - r) > 0.01) el.playbackRate = r;
        if (el.paused) { seekTo(el, srcT); const p = el.play(); if (p && p.catch) p.catch(() => {}); }
        else if (Math.abs(el.currentTime - srcT) > 0.18 && !el.seeking) el.currentTime = srcT + 0.04 * r;
      };
      for (const it of layout(project)) {
        const c = it.clip; if (c.kind !== 'video') { if (c.media && t >= it.start - 1 && t <= it.end) warm(c.media); continue; }
        if (t < it.start - 1.2 || t > it.end + 0.05) continue;
        const item = getItem(c.media); if (!item) continue;
        const local = clamp(t - it.start, 0, it.len);
        drive(c.id, item, it.start, it.end, local, sourceTime(c, local), speedAt(c, local));
      }
      for (const o of project.overlays) {
        if (!o.media || t < o.start - 1.2 || t > o.end + 0.05) continue;
        const item = getItem(o.media); if (!item) continue;
        if (o.type !== 'video') { warm(o.media); continue; }
        const local = clamp(t - o.start, 0, o.end - o.start);
        drive(o.id, item, o.start, o.end, local, (o.in || 0) + local * (o.speed || 1), o.speed || 1);
      }
      const now = performance.now();
      for (const [k, e] of pool) {
        if (want.has(k)) continue;
        if (!e.el.paused) e.el.pause();
        if (now - e.last > 4000 && pool.size > 3) { e.el.removeAttribute('src'); e.el.load(); e.el.remove(); pool.delete(k); }
      }
    },
    pauseAll() { for (const e of pool.values()) if (!e.el.paused) e.el.pause(); },
    releaseAll() { for (const e of pool.values()) { e.el.pause(); e.el.removeAttribute('src'); e.el.load(); e.el.remove(); } pool.clear(); host?.remove(); host = null; },
  };
  return src;
}
