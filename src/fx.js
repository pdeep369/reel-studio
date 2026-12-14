// Transitions between clips, and per-clip / per-moment effects.
import { ease, clamp, hash01 } from './util.js';

export const TRANSITIONS = [
  { id: 'none', name: 'None' }, { id: 'fade', name: 'Crossfade' }, { id: 'black', name: 'Dip to black' }, { id: 'white', name: 'Dip to white' },
  { id: 'flash', name: 'Flash' }, { id: 'zoomin', name: 'Zoom in' }, { id: 'zoomout', name: 'Zoom out' },
  { id: 'slideL', name: 'Slide left' }, { id: 'slideR', name: 'Slide right' }, { id: 'slideU', name: 'Slide up' }, { id: 'slideD', name: 'Slide down' },
  { id: 'push', name: 'Push' }, { id: 'pushUp', name: 'Push up' }, { id: 'whip', name: 'Whip pan' }, { id: 'spin', name: 'Spin' },
  { id: 'blur', name: 'Blur' }, { id: 'glitch', name: 'Glitch' }, { id: 'circle', name: 'Circle reveal' }, { id: 'wipe', name: 'Wipe' }, { id: 'shutter', name: 'Shutter' },
];
export const EFFECTS = [
  { id: 'shake', name: 'Shake', kind: 'motion' }, { id: 'pulse', name: 'Zoom pulse', kind: 'motion' }, { id: 'bounce', name: 'Bounce', kind: 'motion' },
  { id: 'rgb', name: 'RGB split', kind: 'gl' }, { id: 'glitch', name: 'Glitch', kind: 'gl' }, { id: 'vhs', name: 'VHS', kind: 'gl' }, { id: 'fisheye', name: 'Fisheye', kind: 'gl' },
  { id: 'mirror', name: 'Mirror', kind: 'gl' }, { id: 'bw', name: 'Black & white', kind: 'gl' }, { id: 'blur', name: 'Blur', kind: 'gl' },
  { id: 'leak', name: 'Light leak', kind: 'post' }, { id: 'flash', name: 'Flash', kind: 'post' }, { id: 'strobe', name: 'Strobe', kind: 'post' }, { id: 'blackout', name: 'Blackout', kind: 'post' },
];
const KIND = Object.fromEntries(EFFECTS.map(e => [e.id, e.kind]));
const active = (list, t) => (list || []).filter(f => (f.start == null || t >= f.start) && (f.end == null || t <= f.end));

export function motionFx(list, t, W, H) {
  const m = { dx: 0, dy: 0, s: 1, r: 0 };
  for (const f of active(list, t)) {
    const a = f.amt ?? 0.7, lt = t - (f.start || 0);
    if (f.type === 'shake') { const k = Math.floor(t * 24); m.dx += (hash01(k * 2) - 0.5) * a * W * 0.05; m.dy += (hash01(k * 2 + 1) - 0.5) * a * H * 0.03; m.r += (hash01(k * 3 + 7) - 0.5) * a * 0.04; m.s *= 1 + a * 0.06; }
    else if (f.type === 'pulse') { const per = f.period || 0.5; m.s *= 1 + a * 0.12 * Math.exp(-7 * ((lt % per) / per)); }
    else if (f.type === 'bounce') { m.dy -= Math.abs(Math.sin(lt * Math.PI * 2)) * a * H * 0.03; }
  }
  return m;
}
export function glFx(list, t) {
  const g = {};
  for (const f of active(list, t)) {
    const a = f.amt ?? 0.7;
    if (f.type === 'rgb') g.rgbSplit = (g.rgbSplit || 0) + a * (0.6 + 0.4 * Math.sin(t * 9));
    else if (f.type === 'glitch') g.glitch = a * (hash01(Math.floor(t * 9)) > 0.55 ? 1 : 0.15);
    else if (f.type === 'vhs') g.vhs = a;
    else if (f.type === 'fisheye') g.fisheye = a;
    else if (f.type === 'mirror') g.mirror = 1;
    else if (f.type === 'bw') g.bw = a;
    else if (f.type === 'blur') g.blurAmt = a;
  }
  return g;
}
export const hasGlFx = g => !!(g && (g.rgbSplit || g.glitch || g.vhs || g.fisheye || g.mirror || g.bw || g.blurAmt));
export function postFx(ctx, list, t, W, H) {
  for (const f of active(list, t)) {
    const a = f.amt ?? 0.7, lt = t - (f.start || 0);
    ctx.save();
    if (f.type === 'flash') { ctx.globalAlpha = clamp(a * (1 - lt / 0.35), 0, 1); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); }
    else if (f.type === 'strobe') { if (Math.floor(t * 12) % 2) { ctx.globalAlpha = a * 0.85; ctx.fillStyle = Math.floor(t * 6) % 2 ? '#fff' : '#000'; ctx.fillRect(0, 0, W, H); } }
    else if (f.type === 'blackout') { ctx.globalAlpha = a; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); }
    else if (f.type === 'leak') {
      ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = a * (0.55 + 0.25 * Math.sin(t * 1.7));
      const x = W * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(t * 0.9))), y = H * (0.15 + 0.3 * (0.5 + 0.5 * Math.cos(t * 0.7)));
      const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(W, H) * 0.7);
      g.addColorStop(0, 'rgba(255,170,60,0.95)'); g.addColorStop(0.35, 'rgba(255,80,90,0.55)'); g.addColorStop(1, 'rgba(255,60,120,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }
}
export const effectKind = id => KIND[id] || 'post';

function put(ctx, img, W, H, { s = 1, a = 1, r = 0, dx = 0, dy = 0 } = {}) {
  ctx.save(); ctx.globalAlpha = clamp(a, 0, 1); ctx.translate(W / 2 + dx, H / 2 + dy); if (r) ctx.rotate(r); if (s !== 1) ctx.scale(s, s);
  ctx.drawImage(img, -W / 2, -H / 2, W, H); ctx.restore();
}
function cover(ctx, col, a, W, H) { ctx.save(); ctx.globalAlpha = clamp(a, 0, 1); ctx.fillStyle = col; ctx.fillRect(0, 0, W, H); ctx.restore(); }

/** Draws the transition between layer canvases A and B at progress p (0..1). helpers.blur(canvas, amt) → canvas. */
export function drawTransition(ctx, type, p, A, B, W, H, easeName = 'inOut', helpers = {}) {
  const e = ease(easeName, p);
  switch (type) {
    case 'black': case 'white': { const c = type === 'black' ? '#000' : '#fff'; if (e < 0.5) { put(ctx, A, W, H); cover(ctx, c, e * 2, W, H); } else { put(ctx, B, W, H); cover(ctx, c, (1 - e) * 2, W, H); } break; }
    case 'flash': put(ctx, e < 0.5 ? A : B, W, H); cover(ctx, '#fff', Math.pow(1 - Math.abs(e * 2 - 1), 1.5) * 0.95, W, H); break;
    case 'zoomin': put(ctx, A, W, H, { s: 1 + e * 0.9, a: 1 - e }); put(ctx, B, W, H, { s: 1.3 - 0.3 * e, a: e }); break;
    case 'zoomout': put(ctx, A, W, H, { s: 1 - 0.35 * e, a: 1 - e }); put(ctx, B, W, H, { s: 1.6 - 0.6 * e, a: e }); break;
    case 'slideL': put(ctx, A, W, H); put(ctx, B, W, H, { dx: W * (1 - e) }); break;
    case 'slideR': put(ctx, A, W, H); put(ctx, B, W, H, { dx: -W * (1 - e) }); break;
    case 'slideU': put(ctx, A, W, H); put(ctx, B, W, H, { dy: H * (1 - e) }); break;
    case 'slideD': put(ctx, A, W, H); put(ctx, B, W, H, { dy: -H * (1 - e) }); break;
    case 'push': put(ctx, A, W, H, { dx: -W * e }); put(ctx, B, W, H, { dx: W * (1 - e) }); break;
    case 'pushUp': put(ctx, A, W, H, { dy: -H * e }); put(ctx, B, W, H, { dy: H * (1 - e) }); break;
    case 'whip': {
      const spread = Math.sin(Math.PI * e) * W * 0.12;
      for (let k = -3; k <= 3; k++) { const o = k * spread / 3; put(ctx, A, W, H, { dx: -W * e + o, a: 0.25 }); put(ctx, B, W, H, { dx: W * (1 - e) + o, a: 0.25 }); }
      ctx.save(); ctx.globalAlpha = 0.45 * (1 - Math.sin(Math.PI * e)); ctx.drawImage(e < 0.5 ? A : B, 0, 0, W, H); ctx.restore();
      break;
    }
    case 'spin': put(ctx, A, W, H, { r: e * Math.PI, s: 1 - 0.6 * e, a: 1 - e }); put(ctx, B, W, H, { r: -(1 - e) * Math.PI, s: 0.4 + 0.6 * e, a: e }); break;
    case 'blur': {
      const amt = Math.sin(Math.PI * e);
      const a = helpers.blur ? helpers.blur(A, amt) : A; put(ctx, a, W, H, { a: 1 });
      const b = helpers.blur ? helpers.blur(B, amt) : B; put(ctx, b, W, H, { a: e });
      break;
    }
    case 'glitch': {
      put(ctx, e < 0.5 ? A : B, W, H);
      const amt = Math.sin(Math.PI * e), n = 14, seed = Math.floor(p * 30);
      for (let k = 0; k < n; k++) {
        if (hash01(seed * 31 + k) > amt) continue;
        const y = Math.floor(hash01(seed * 7 + k * 3) * H), h = Math.max(2, Math.floor(hash01(k * 11 + seed) * H * 0.08));
        const dx = (hash01(seed + k * 13) - 0.5) * W * 0.2 * amt, src = hash01(k + seed * 5) > 0.5 ? A : B;
        ctx.drawImage(src, 0, y, W, h, dx, y, W, h);
      }
      break;
    }
    case 'circle': { put(ctx, A, W, H); ctx.save(); ctx.beginPath(); ctx.arc(W / 2, H / 2, Math.max(0.01, e * Math.hypot(W, H) / 2), 0, Math.PI * 2); ctx.clip(); put(ctx, B, W, H); ctx.restore(); break; }
    case 'wipe': { put(ctx, A, W, H); ctx.save(); ctx.beginPath(); ctx.rect(0, 0, Math.max(0.01, e * W), H); ctx.clip(); put(ctx, B, W, H); ctx.restore(); break; }
    case 'shutter': {
      const n = 6, bh = H / n, cov = e < 0.5 ? e * 2 : (1 - e) * 2;
      put(ctx, e < 0.5 ? A : B, W, H);
      ctx.save(); ctx.fillStyle = '#000'; for (let k = 0; k < n; k++) ctx.fillRect(0, k * bh, W, bh * cov); ctx.restore();
      break;
    }
    case 'fade': default: put(ctx, A, W, H); put(ctx, B, W, H, { a: e });
  }
}
