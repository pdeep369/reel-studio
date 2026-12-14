// The compositor: draws one frame of a project. Shared by preview and export.
import { activeMain, sourceTime, speedAt, clipLen } from './model.js';
import { kfValue } from './keyframes.js';
import { combineGrades, isNeutral, FILTERS } from './looks.js';
import { createGrader } from './gl.js';
import { drawTransition, motionFx, glFx, hasGlFx, postFx, effectKind, TRANSITIONS, EFFECTS } from './fx.js';
import { drawText, drawCaptions, overlayState, roundRect, TEXT_ANIMS, TEXT_LOOPS, TEXT_PRESETS, CAPTION_STYLES, FONTS } from './text.js';
import { drawSticker, drawFrame, drawEmoji, STICKERS, FRAMES, EMOJI, LAYOUTS } from './stickers.js';
import { applyRegions } from './removal.js';
import { getItem, imageNow, gifCanvasAt } from './media.js';
import { clamp, ease } from './util.js';

export { TRANSITIONS, EFFECTS, TEXT_ANIMS, TEXT_LOOPS, TEXT_PRESETS, CAPTION_STYLES, FONTS, STICKERS, FRAMES, EMOJI, LAYOUTS, FILTERS };

/** Frame source for images/GIFs only (video frames come from the preview pool or the exporter). */
export function simpleSource(brand = null) {
  return { video: () => null, image: id => imageNow(id), gif: (id, t) => gifCanvasAt(id, t), item: id => getItem(id), brand };
}
const mk = () => document.createElement('canvas');
const dims = img => [img.videoWidth || img.naturalWidth || img.width || 0, img.videoHeight || img.naturalHeight || img.height || 0];
const BLEND = { normal: 'source-over', screen: 'screen', multiply: 'multiply', overlay: 'overlay', lighten: 'lighten', darken: 'darken', add: 'lighter' };
const size = (c, w, h) => { if (c.width !== w) c.width = w; if (c.height !== h) c.height = h; return c; };
const cssApprox = g => `brightness(${(1 + (g.exposure || 0) / 120 + (g.brightness || 0) / 250).toFixed(3)}) contrast(${(1 + (g.contrast || 0) / 100).toFixed(3)}) saturate(${Math.max(0, 1 + (g.sat || 0) / 100).toFixed(3)}) sepia(${Math.max(0, (g.temp || 0) / 250).toFixed(3)})`;

function shapePath(ctx, shape, w, h) {
  ctx.beginPath();
  if (shape === 'circle') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (shape === 'heart') { const s = Math.min(w, h); ctx.moveTo(0, s * 0.42); ctx.bezierCurveTo(-s * 0.95, -s * 0.1, -s * 0.45, -s * 0.85, 0, -s * 0.3); ctx.bezierCurveTo(s * 0.45, -s * 0.85, s * 0.95, -s * 0.1, 0, s * 0.42); }
  else if (shape === 'star') { const r = Math.min(w, h) / 2; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); }
  else roundRect(ctx, -w / 2, -h / 2, w, h, Math.min(w, h) * 0.06);
}

export function createRenderer(canvas) {
  const grader = createGrader();
  const layerA = mk(), layerB = mk(), work = mk(), tmp = mk(), bg1 = mk(), bg2 = mk(), blurA = mk(), blurB = mk(), mask = mk();
  const hist = new Map();
  const canCssFilter = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

  /** Draws img fitted into a box centred at (cx,cy) with grading/effects/mask. */
  function paintMedia(ctx, img, o) {
    let [iw, ih] = dims(img); if (!iw || !ih) return;
    if (o.regions && o.regions.length) {
      const cap = Math.min(1, 1280 / Math.max(iw, ih)), ww = Math.max(2, Math.round(iw * cap)), wh = Math.max(2, Math.round(ih * cap));
      size(work, ww, wh); const w = work.getContext('2d'); w.clearRect(0, 0, ww, wh); w.drawImage(img, 0, 0, ww, wh);
      applyRegions(w, ww, wh, o.regions, o.srcT, id => o.src.image(id));
      img = work; iw = ww; ih = wh;
    }
    const base = o.fit === 'contain' ? Math.min(o.bw / iw, o.bh / ih) : Math.max(o.bw / iw, o.bh / ih);
    const k = base * (o.inner || 1), dw = iw * k, dh = ih * k;
    let drawable = img, css = null;
    if (!isNeutral(o.g) || hasGlFx(o.gfx) || o.chroma) {
      if (grader.ok) { const q = Math.min(1, k, 2048 / Math.max(iw, ih)); const out = grader.apply(img, iw * q, ih * q, o.g || {}, o.gfx || {}, o.chroma, o.seed || 0); if (out) drawable = out; }
      else if (canCssFilter && !isNeutral(o.g)) css = cssApprox(o.g);
    }
    ctx.save();
    ctx.globalAlpha = clamp(o.alpha ?? 1, 0, 1);
    if (o.blend && o.blend !== 'normal') ctx.globalCompositeOperation = BLEND[o.blend] || 'source-over';
    ctx.translate(o.cx, o.cy); if (o.r) ctx.rotate(o.r);
    const s = o.s || 1;
    if (!o.mask && !o.radius && !o.border && !o.clip) {
      ctx.scale(s * (o.fh ? -1 : 1), s * (o.fv ? -1 : 1));
      if (css) ctx.filter = css;
      ctx.drawImage(drawable, -dw / 2, -dh / 2, dw, dh);
    } else {
      const bw = Math.max(2, Math.round(o.bw)), bh = Math.max(2, Math.round(o.bh));
      size(tmp, bw, bh); const t = tmp.getContext('2d');
      t.save(); t.clearRect(0, 0, bw, bh); t.translate(bw / 2, bh / 2); t.scale(o.fh ? -1 : 1, o.fv ? -1 : 1); if (css) t.filter = css; t.drawImage(drawable, -dw / 2, -dh / 2, dw, dh); t.restore();
      if (o.mask) {
        const m = o.mask, mw = (m.w ?? 1) * bw, mh = (m.h ?? 1) * bh;
        t.save(); t.globalCompositeOperation = m.invert ? 'destination-out' : 'destination-in';
        if (m.shape === 'linear') { const g = t.createLinearGradient(0, bh * (1 - (m.feather ?? 0.3)) * 0.5, 0, bh); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); t.fillStyle = g; t.fillRect(0, 0, bw, bh); }
        else {
          const f = (m.feather ?? 0) * Math.min(mw, mh) * 0.5, off = 100000;
          size(mask, bw, bh); const mc = mask.getContext('2d'); mc.setTransform(1, 0, 0, 1, 0, 0); mc.clearRect(0, 0, bw, bh);
          mc.save(); mc.translate(bw / 2 + (m.x ?? 0) * bw - (f > 0.5 ? off : 0), bh / 2 + (m.y ?? 0) * bh);
          if (f > 0.5) { mc.shadowColor = '#000'; mc.shadowBlur = f; mc.shadowOffsetX = off; }
          mc.fillStyle = '#000'; shapePath(mc, m.shape, Math.max(2, mw - f), Math.max(2, mh - f)); mc.fill(); mc.restore();
          t.drawImage(mask, 0, 0);
        }
        t.restore();
      }
      if (o.radius) { t.save(); t.globalCompositeOperation = 'destination-in'; t.fillStyle = '#000'; roundRect(t, 0, 0, bw, bh, o.radius); t.fill(); t.restore(); }
      ctx.scale(s, s);
      ctx.drawImage(tmp, -bw / 2, -bh / 2);
      if (o.border) { ctx.lineWidth = o.border; ctx.strokeStyle = o.borderColor || '#fff'; roundRect(ctx, -bw / 2, -bh / 2, bw, bh, o.radius || 0); ctx.stroke(); }
    }
    ctx.restore();
  }

  function drawBackground(ctx, img, project, src, W, H) {
    const bg = project.bg || {};
    if (bg.type === 'color' || bg.type === 'brand') { ctx.fillStyle = bg.type === 'brand' ? (src.brand?.colors?.[0] || bg.color || '#000') : (bg.color || '#000'); ctx.fillRect(0, 0, W, H); return; }
    const [iw, ih] = dims(img); if (!iw) return;
    const w1 = Math.max(2, Math.round(W / 24)), h1 = Math.max(2, Math.round(H / 24));
    size(bg1, w1, h1); const a = bg1.getContext('2d'); const k = Math.max(w1 / iw, h1 / ih); a.drawImage(img, (w1 - iw * k) / 2, (h1 - ih * k) / 2, iw * k, ih * k);
    size(bg2, w1 * 4, h1 * 4); const b = bg2.getContext('2d'); b.imageSmoothingEnabled = true; b.drawImage(bg1, 0, 0, w1 * 4, h1 * 4);
    ctx.save(); ctx.imageSmoothingEnabled = true; ctx.drawImage(bg2, 0, 0, W, H); ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(0, 0, W, H); ctx.restore();
  }

  function drawClip(ctx, a, t, project, src, W, H, res) {
    const clip = a.clip, local = a.local;
    if (clip.kind === 'card') {
      if (clip.color2) { const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, clip.color || '#000'); g.addColorStop(1, clip.color2); ctx.fillStyle = g; } else ctx.fillStyle = clip.color || '#000';
      ctx.fillRect(0, 0, W, H); postFx(ctx, clip.fx, local, W, H); return;
    }
    const it = src.item(clip.media);
    let img = null, srcT = local;
    if (clip.kind === 'video') { srcT = sourceTime(clip, local); img = it ? src.video(clip.id, it, srcT, clip) : null; if (!img) res.missing = true; }
    else if (it && it.type === 'gif') img = src.gif(clip.media, local);
    else img = src.image(clip.media);
    if (!img) { if (!it) res.missingMedia = true; return; }
    const kf = clip.kf || {}, tf = clip.tf || {};
    let s = kfValue(kf.s, local, tf.s ?? 1), x = kfValue(kf.x, local, tf.x || 0), y = kfValue(kf.y, local, tf.y || 0), r = kfValue(kf.r, local, tf.r || 0);
    const alpha = kfValue(kf.o, local, 1);
    if (clip.ken) { const L = clipLen(clip), p = ease('inOut', clamp(local / L, 0, 1)), f = clip.ken.from, e = clip.ken.to; s *= f.s + (e.s - f.s) * p; x += f.x + (e.x - f.x) * p; y += f.y + (e.y - f.y) * p; }
    const m = motionFx(clip.fx, local, W, H); s *= m.s;
    const fit = clip.fit === 'fit' ? 'contain' : 'cover';
    if (fit === 'contain' || s < 1 || x || y || r || alpha < 1) drawBackground(ctx, img, project, src, W, H);
    paintMedia(ctx, img, { cx: W / 2 + x * W + m.dx, cy: H / 2 + y * H + m.dy, bw: W, bh: H, fit, s, r: r * Math.PI / 180 + m.r, fh: tf.fh, fv: tf.fv, alpha,
      g: combineGrades({ grade: clip.grade, filter: clip.filter, amt: clip.amt }, project.look), gfx: glFx(clip.fx, local), chroma: clip.chroma, regions: clip.regions, srcT, src, mask: clip.mask, blend: clip.blend, seed: Math.floor(t * 30) });
    postFx(ctx, clip.fx, local, W, H);
  }

  function drawLayer(layer, a, t, project, src, W, H, res) {
    size(layer, W, H);
    const c = layer.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    drawClip(c, a, t, project, src, W, H, res);
    const clip = a.clip;
    if (clip.smooth && clip.kind === 'video' && speedAt(clip, a.local) < 0.99) {
      let h = hist.get(clip.id);
      if (h && h.c.width === W && Math.abs(h.t - t) < 0.2 && h.t < t) { c.save(); c.globalAlpha = 0.45; c.drawImage(h.c, 0, 0); c.restore(); }
      if (!h) { h = { c: mk(), t: 0 }; hist.set(clip.id, h); }
      size(h.c, W, H); h.c.getContext('2d').drawImage(layer, 0, 0); h.t = t;
    }
  }

  function drawMediaOverlay(ctx, o, lt, t, src, W, H, u, res) {
    const st = overlayState(o, lt), it = src.item(o.media);
    if (!it) { res.missingMedia = true; return null; }
    let img = null;
    if (o.type === 'video') { img = src.video(o.id, it, (o.in || 0) + lt * (o.speed || 1), o); if (!img) res.missing = true; }
    else if (o.type === 'gif') img = src.gif(o.media, lt);
    else img = src.image(o.media);
    const [iw, ih] = img ? dims(img) : [it.w || 1, it.h || 1];
    const bw = (o.w || 0.5) * W * st.scale, bh = o.h ? o.h * H * st.scale : bw * (ih / Math.max(1, iw));
    const cx = st.x * W + st.dx * bw * 0.2, cy = st.y * H + st.dy * bw * 0.2, rot = (st.rot || 0) * Math.PI / 180 + st.r;
    if (img && st.a * st.op > 0.001) paintMedia(ctx, img, { cx, cy, bw, bh, fit: 'cover', s: st.s, r: rot, alpha: st.a * st.op, clip: true, fh: o.fh, fv: o.fv,
      g: combineGrades({ grade: o.grade, filter: o.filter, amt: o.amt }, null), chroma: o.chroma, mask: o.mask, radius: (o.radius || 0) * u, border: (o.border || 0) * u, borderColor: o.borderColor, blend: o.blend, seed: Math.floor(t * 30) });
    return { id: o.id, cx, cy, w: bw * st.s, h: bh * st.s, rot };
  }

  function effectOverlay(ctx, o, lt, W, H) {
    const kind = effectKind(o.kind), list = [{ type: o.kind, amt: o.amt ?? 0.8, start: 0 }];
    if (kind === 'post') { postFx(ctx, list, lt, W, H); return; }
    size(work, W, H); const w = work.getContext('2d'); w.drawImage(ctx.canvas, 0, 0);
    if (kind === 'gl') { const out = grader.apply(work, W, H, {}, glFx(list, lt), null, Math.floor(lt * 30)); if (out) { ctx.save(); ctx.globalAlpha = 1; ctx.drawImage(out, 0, 0, W, H); ctx.restore(); } }
    else { const m = motionFx(list, lt, W, H); ctx.save(); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.translate(W / 2 + m.dx, H / 2 + m.dy); ctx.rotate(m.r); ctx.scale(m.s, m.s); ctx.drawImage(work, -W / 2, -H / 2); ctx.restore(); }
  }

  function blurHelper(W, H) {
    let flip = false;
    return (cv, amt) => {
      if (!grader.ok || amt < 0.02) return cv;
      const out = grader.apply(cv, W / 2, H / 2, {}, { blurAmt: amt }, null);
      if (!out) return cv;
      const dst = (flip = !flip) ? blurA : blurB; size(dst, Math.round(W / 2), Math.round(H / 2)); dst.getContext('2d').drawImage(out, 0, 0, dst.width, dst.height);
      return dst;
    };
  }

  function render(project, t, src, opts = {}) {
    const scale = opts.scale ?? 1;
    const W = Math.max(2, Math.round(project.w * scale)), H = Math.max(2, Math.round(project.h * scale));
    size(canvas, W, H);
    const ctx = canvas.getContext('2d');
    const u = Math.min(W, H) / 1080;
    const res = { boxes: [], missing: false, missingMedia: false, W, H };
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = project.clips.length ? '#000' : (project.bg?.color || '#000'); ctx.fillRect(0, 0, W, H);
    const act = activeMain(project, t);
    if (act.length === 2) {
      drawLayer(layerA, act[0], t, project, src, W, H, res); drawLayer(layerB, act[1], t, project, src, W, H, res);
      drawTransition(ctx, act[1].tr.type, act[1].p, layerA, layerB, W, H, act[1].tr.ease, { blur: blurHelper(W, H) });
    } else if (act.length === 1) { drawLayer(layerA, act[0], t, project, src, W, H, res); ctx.drawImage(layerA, 0, 0); }
    const ovs = project.overlays.filter(o => t >= o.start && t < o.end).sort((a, b) => (a.z || 0) - (b.z || 0));
    for (const o0 of ovs) {
      const lt = t - o0.start; let box = null;
      if (opts.skip && opts.skip.has(o0.id)) continue;
      // while paused, what you are editing is shown fully, not half-way through its entrance
      const o = opts.rest && opts.rest.has(o0.id) ? { ...o0, anim: { ...(o0.anim || {}), in: 'none', out: 'none' } } : o0;
      if (o.type === 'text') box = drawText(ctx, o, lt, W, H, u);
      else if (o.type === 'emoji') box = drawEmoji(ctx, o, lt, W, H, u);
      else if (o.type === 'sticker') box = drawSticker(ctx, o, lt, W, H, u, src.brand);
      else if (o.type === 'frame') box = drawFrame(ctx, o, lt, W, H, u, src.brand);
      else if (o.type === 'effect') effectOverlay(ctx, o, lt, W, H);
      else box = drawMediaOverlay(ctx, o, lt, t, src, W, H, u, res);
      if (box) res.boxes.push(box);
    }
    const cb = drawCaptions(ctx, project.captions, t, W, H, u);
    if (cb) res.boxes.push(cb);
    const b = src.brand;
    const onEndCard = act.some(a => a.clip && (a.clip.endCard || (a.clip.kind === 'card' && a.clip.label === 'End card')));
    if (b && project.meta?.useBrand !== false && b.watermark?.on && b.logo && !onEndCard) {
      const img = src.image(b.logo);
      if (img) {
        const [iw, ih] = dims(img), w = (b.watermark.size || 0.16) * Math.min(W, H) * (W < H ? 1.2 : 0.8), h = w * ih / Math.max(1, iw);
        const c = b.watermark.corner || 'tr', mx = W * 0.05, top = H * (W < H ? 0.125 : 0.06), bot = H * (W < H ? 0.80 : 0.92);
        const x = c.includes('l') ? mx : W - mx - w, y = c.includes('t') ? top : bot - h;
        ctx.save(); ctx.globalAlpha = b.watermark.opacity ?? 0.85; ctx.drawImage(img, x, y, w, h); ctx.restore();
      }
    }
    return res;
  }
  return { render, grader, canvas };
}
