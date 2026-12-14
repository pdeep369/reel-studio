// One shared compositor for small live previews (home hero, brand kit, format cards): one WebGL context for all of them.
import { createRenderer, simpleSource } from '../render.js';

let R = null;
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Sizes a canvas for its CSS box at device pixel ratio (max 2). */
export function fitCanvas(cv, cssW, cssH) {
  const d = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(2, Math.round(cssW * d)), h = Math.max(2, Math.round(cssH * d));
  if (cv.width !== w) cv.width = w;
  if (cv.height !== h) cv.height = h;
  return cv;
}
/** Draws project at time t into a visible 2D canvas. */
export function drawMini(project, t, target, brand = null) {
  if (!R) R = createRenderer(document.createElement('canvas'));
  R.render(project, t, simpleSource(brand), { scale: target.width / project.w });
  const ctx = target.getContext('2d');
  ctx.drawImage(R.canvas, 0, 0, target.width, target.height);
}
/** Draws project at time t into a rectangle of a 2D context (for strips of frames). */
export function drawInto(project, t, ctx, x, y, w, h, brand = null, src = null) {
  if (!R) R = createRenderer(document.createElement('canvas'));
  R.render(project, t, src || simpleSource(brand), { scale: w / project.w });
  ctx.drawImage(R.canvas, x, y, w, h);
}
/** A source that shows still frames grabbed from your clips: stills maps item id → [{ t, cv }]. */
export function stillsSource(brand, stills) {
  const base = simpleSource(brand);
  return { ...base, video: (id, it, t) => {
    const list = it && stills.get(it.id); if (!list || !list.length) return null;
    let best = list[0]; for (const f of list) if (Math.abs(f.t - t) < Math.abs(best.t - t)) best = f;
    return best.cv;
  } };
}
/** Plays fn(t) in a loop of `len` seconds while the canvas is on screen. Returns stop(). Reduced motion: one still frame. */
export function playLoop(target, len, frame, { still = 0.9 } = {}) {
  if (reduced()) { frame(still); return () => {}; }
  let raf = 0, t0 = performance.now(), last = 0, stopped = false, visible = true;
  const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(es => { visible = es.some(e => e.isIntersecting); }) : null;
  io && io.observe(target);
  const tick = now => {
    if (stopped) return;
    raf = requestAnimationFrame(tick);
    if (!visible || document.hidden || !target.isConnected) return;
    if (now - last < 1000 / 30) return;
    last = now;
    try { frame(((now - t0) / 1000) % len); } catch (e) { stopped = true; throw e; }
  };
  raf = requestAnimationFrame(tick);
  return () => { stopped = true; cancelAnimationFrame(raf); io && io.disconnect(); };
}
