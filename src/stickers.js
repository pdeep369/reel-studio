// Emoji, built-in animated stickers, decorative frames and split-screen layouts. All drawn with Canvas 2D.
import { clamp, hash01, rgba } from './util.js';
import { overlayState, fontStack, roundRect } from './text.js';

export const EMOJI = ['🔥', '❤️', '😍', '😂', '🥳', '🎉', '✨', '💯', '👏', '🙌', '😎', '🤩', '🥹', '😇', '🤗', '👀', '💥', '⚡', '🌟', '⭐', '💫', '🎊', '🎈', '🎁',
  '💍', '💐', '🌹', '🌸', '🌺', '💒', '👰', '🤵', '💑', '💖', '💕', '🪔', '🕉️', '🛕', '🙏', '🌼', '🥁', '🎶', '🎵', '🎤', '📢', '🎓', '📚', '✏️', '🧠', '💡',
  '✈️', '🚗', '🚌', '🏔️', '🌄', '🌅', '🏕️', '🌊', '🏖️', '🗺️', '📍', '🧳', '📸', '🌲', '❄️', '☀️', '🌈', '☕', '🍕', '🍔', '🍦', '🥘',
  '🏏', '⚽', '🏀', '🏐', '🏸', '🏃', '🏆', '🥇', '🥈', '🥉', '🎯', '💪', '🏁', '⏱️', '✅', '❌', '➡️', '⬆️', '👇', '👉', '🆕', '🔔'];

export const STICKERS = [
  { id: 'sparkle', name: 'Sparkles' }, { id: 'hearts', name: 'Floating hearts' }, { id: 'confetti', name: 'Confetti' }, { id: 'arrow', name: 'Bouncing arrow' },
  { id: 'circle', name: 'Circle it' }, { id: 'underline', name: 'Scribble underline' }, { id: 'pin', name: 'Location pin', text: true }, { id: 'date', name: 'Date stamp', text: true },
  { id: 'follow', name: 'Follow button', text: true }, { id: 'subscribe', name: 'Subscribe button', text: true }, { id: 'starburst', name: 'Starburst', text: true }, { id: 'live', name: 'LIVE badge' },
  { id: 'bubble', name: 'Speech bubble', text: true }, { id: 'notes', name: 'Music notes' }, { id: 'check', name: 'Tick' }, { id: 'tag', name: 'Label tag', text: true }, { id: 'progress', name: 'Progress bar' },
];
export const FRAMES = [
  { id: 'polaroid', name: 'Polaroid', text: true }, { id: 'film', name: 'Film strip' }, { id: 'floral', name: 'Floral corners' }, { id: 'gold', name: 'Gold border' },
  { id: 'neon', name: 'Neon glow' }, { id: 'scoreboard', name: 'Scoreboard', text: true }, { id: 'ticket', name: 'Event ticket', text: true }, { id: 'passport', name: 'Passport stamp', text: true },
  { id: 'brand', name: 'Brand frame' }, { id: 'rounded', name: 'Rounded corners' }, { id: 'camera', name: 'Camera REC' }, { id: 'letterbox', name: 'Cinema bars', text: true },
];
export const LAYOUTS = [
  { id: 'single', name: 'Full screen', slots: [{ x: 0.5, y: 0.5, w: 1, h: 1 }] },
  { id: 'split-v', name: 'Top / bottom', slots: [{ x: 0.5, y: 0.25, w: 1, h: 0.5 }, { x: 0.5, y: 0.75, w: 1, h: 0.5 }] },
  { id: 'split-h', name: 'Side by side', slots: [{ x: 0.25, y: 0.5, w: 0.5, h: 1 }, { x: 0.75, y: 0.5, w: 0.5, h: 1 }] },
  { id: 'pip', name: 'Picture in picture', slots: [{ x: 0.5, y: 0.5, w: 1, h: 1 }, { x: 0.74, y: 0.2, w: 0.4, h: 0.24 }] },
  { id: 'grid3', name: '1 + 2 grid', slots: [{ x: 0.5, y: 0.25, w: 1, h: 0.5 }, { x: 0.25, y: 0.75, w: 0.5, h: 0.5 }, { x: 0.75, y: 0.75, w: 0.5, h: 0.5 }] },
  { id: 'grid4', name: '2 × 2 grid', slots: [{ x: 0.25, y: 0.25, w: 0.5, h: 0.5 }, { x: 0.75, y: 0.25, w: 0.5, h: 0.5 }, { x: 0.25, y: 0.75, w: 0.5, h: 0.5 }, { x: 0.75, y: 0.75, w: 0.5, h: 0.5 }] },
];
const PALETTE = ['#ff5a36', '#ffd400', '#2dd4bf', '#ff2d92', '#60a5fa', '#a3e635', '#ffffff'];

function star4(ctx, x, y, r) { ctx.beginPath(); ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill(); }
function heart(ctx, x, y, s) { ctx.beginPath(); ctx.moveTo(x, y + s * 0.35); ctx.bezierCurveTo(x - s * 0.9, y - s * 0.2, x - s * 0.45, y - s * 0.85, x, y - s * 0.35); ctx.bezierCurveTo(x + s * 0.45, y - s * 0.85, x + s * 0.9, y - s * 0.2, x, y + s * 0.35); ctx.fill(); }
function label(ctx, text, x, y, fs, fg, bg, pad = 0.5) {
  ctx.font = `800 ${fs}px ${fontStack('Poppins')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + fs * pad * 2, h = fs * 1.6;
  ctx.fillStyle = bg; roundRect(ctx, x - w / 2, y - h / 2, w, h, h / 2); ctx.fill(); ctx.fillStyle = fg; ctx.fillText(text, x, y);
  return w;
}
export function drawEmoji(ctx, o, lt, W, H, u) {
  const st = overlayState(o, lt); if (st.a * st.op <= 0.001) return null;
  const size = (o.w || 0.2) * W * st.scale * st.s;
  ctx.save(); ctx.globalAlpha = clamp(st.a * st.op, 0, 1);
  const cx = st.x * W + st.dx * size * 0.3, cy = st.y * H + st.dy * size * 0.3;
  ctx.translate(cx, cy); ctx.rotate((st.rot || 0) * Math.PI / 180 + st.r);
  ctx.font = `${size * 0.82}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(o.char || '🔥', 0, size * 0.04); ctx.restore();
  return { id: o.id, cx, cy, w: size, h: size, rot: (st.rot || 0) * Math.PI / 180 };
}
export function drawSticker(ctx, o, lt, W, H, u, brand) {
  const st = overlayState(o, lt); if (st.a * st.op <= 0.001) return null;
  const S = (o.w || 0.3) * W * st.scale * st.s, c1 = o.color || '#ffd400', c2 = o.color2 || '#ffffff';
  const cx = st.x * W + st.dx * S * 0.2, cy = st.y * H + st.dy * S * 0.2;
  ctx.save(); ctx.globalAlpha = clamp(st.a * st.op, 0, 1); ctx.translate(cx, cy); ctx.rotate((st.rot || 0) * Math.PI / 180 + st.r);
  let bw = S, bh = S;
  const k = o.kind, txt = o.text || '';
  if (k === 'sparkle') { ctx.fillStyle = c1; for (let i = 0; i < 6; i++) { const a = hash01(i * 3) * 2 - 1, b = hash01(i * 7) * 2 - 1, tw = 0.5 + 0.5 * Math.sin(lt * (3 + i) + i * 2); star4(ctx, a * S * 0.42, b * S * 0.42, S * (0.06 + 0.1 * hash01(i * 11)) * (0.3 + 0.7 * tw)); } }
  else if (k === 'hearts') { for (let i = 0; i < 7; i++) { const ph = (hash01(i * 5) + lt * (0.25 + 0.1 * hash01(i))) % 1, x = (hash01(i * 9) - 0.5) * S * 0.8 + Math.sin((lt + i) * 3) * S * 0.04, y = S * 0.5 - ph * S; ctx.globalAlpha = clamp(st.a * st.op * (1 - ph) * 1.4, 0, 1); ctx.fillStyle = [c1, '#ff2d55', '#ff7aa2'][i % 3]; heart(ctx, x, y, S * (0.09 + 0.06 * hash01(i * 13))); } }
  else if (k === 'confetti') { for (let i = 0; i < 46; i++) { const fall = (hash01(i * 3) + lt * (0.35 + 0.3 * hash01(i * 17))) % 1, x = (hash01(i * 7) - 0.5) * S + Math.sin(lt * 2 + i) * S * 0.04, y = -S / 2 + fall * S; ctx.save(); ctx.translate(x, y); ctx.rotate(lt * 4 * (hash01(i) - 0.5) * 3 + i); ctx.fillStyle = PALETTE[i % PALETTE.length]; ctx.fillRect(-S * 0.012, -S * 0.025, S * 0.024, S * 0.05); ctx.restore(); } }
  else if (k === 'arrow') { const b = Math.abs(Math.sin(lt * Math.PI * 2)) * S * 0.12; ctx.translate(0, b - S * 0.06); ctx.fillStyle = c1; ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = S * 0.02; ctx.beginPath(); ctx.moveTo(-S * 0.12, -S * 0.42); ctx.lineTo(S * 0.12, -S * 0.42); ctx.lineTo(S * 0.12, 0); ctx.lineTo(S * 0.3, 0); ctx.lineTo(0, S * 0.38); ctx.lineTo(-S * 0.3, 0); ctx.lineTo(-S * 0.12, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  else if (k === 'circle' || k === 'underline') {
    const p = clamp(lt / 0.6, 0, 1); ctx.strokeStyle = c1; ctx.lineCap = 'round'; ctx.lineWidth = S * 0.045; ctx.beginPath();
    if (k === 'circle') { bh = S * 0.62; for (let i = 0; i <= 60 * p; i++) { const a = -Math.PI * 0.6 + (i / 60) * Math.PI * 2.15, r = 1 + 0.05 * Math.sin(i * 0.7); const x = Math.cos(a) * S * 0.46 * r, y = Math.sin(a) * S * 0.28 * r; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } }
    else { bh = S * 0.25; for (let i = 0; i <= 40 * p; i++) { const x = -S * 0.45 + (i / 40) * S * 0.9, y = Math.sin(i * 0.9) * S * 0.035 + (i / 40) * S * 0.04; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } }
    ctx.stroke();
  }
  else if (k === 'pin') { const b = -Math.abs(Math.sin(lt * 3)) * S * 0.04; ctx.fillStyle = c1 === '#ffd400' ? '#ff3b30' : c1; ctx.beginPath(); ctx.arc(0, -S * 0.2 + b, S * 0.16, Math.PI, 0); ctx.quadraticCurveTo(S * 0.16, -S * 0.02 + b, 0, S * 0.12 + b); ctx.quadraticCurveTo(-S * 0.16, -S * 0.02 + b, -S * 0.16, -S * 0.2 + b); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, -S * 0.2 + b, S * 0.06, 0, Math.PI * 2); ctx.fill(); if (txt) bw = Math.max(S, label(ctx, txt, 0, S * 0.3, S * 0.11, '#111', '#fff')); }
  else if (k === 'date') { const d = txt || new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: '2-digit' }).replace(/\//g, ' '); ctx.font = `700 ${S * 0.16}px ${fontStack('Space Mono')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.shadowColor = '#ff7a00'; ctx.shadowBlur = S * 0.05; ctx.fillStyle = '#ffb347'; ctx.fillText(d, 0, 0); bh = S * 0.25; bw = ctx.measureText(d).width; }
  else if (k === 'follow' || k === 'subscribe') { const pulse = 1 + 0.06 * Math.sin(lt * 6); ctx.scale(pulse, pulse); const t = txt || (k === 'follow' ? '+ Follow' : 'SUBSCRIBE'); bw = label(ctx, t, 0, 0, S * 0.13, '#fff', k === 'follow' ? (brand?.colors?.[0] || '#ff5a36') : '#e62117', 0.7); bh = S * 0.22; const tap = (lt % 1.6) / 1.6; if (tap < 0.4) { ctx.globalAlpha *= 1 - tap / 0.4; ctx.strokeStyle = '#fff'; ctx.lineWidth = S * 0.01; ctx.beginPath(); ctx.arc(bw * 0.3, S * 0.02, S * 0.03 + tap * S * 0.2, 0, Math.PI * 2); ctx.stroke(); } }
  else if (k === 'starburst') { ctx.rotate(lt * 0.8); ctx.fillStyle = c1; ctx.beginPath(); for (let i = 0; i < 24; i++) { const r = i % 2 ? S * 0.32 : S * 0.46, a = (i / 24) * Math.PI * 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.rotate(-lt * 0.8); ctx.fillStyle = '#111'; ctx.font = `900 ${S * 0.13}px ${fontStack('Montserrat')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt || 'NEW', 0, 0); }
  else if (k === 'live') { bw = label(ctx, '   LIVE', 0, 0, S * 0.12, '#fff', '#e5243b', 0.6); bh = S * 0.2; ctx.fillStyle = '#fff'; ctx.globalAlpha *= 0.5 + 0.5 * Math.abs(Math.sin(lt * 3)); ctx.beginPath(); ctx.arc(-bw / 2 + S * 0.1, 0, S * 0.03, 0, Math.PI * 2); ctx.fill(); }
  else if (k === 'bubble') { const t = txt || 'Wow!'; ctx.font = `800 ${S * 0.12}px ${fontStack('Poppins')}`; const w = Math.max(S * 0.5, ctx.measureText(t).width + S * 0.16), h = S * 0.3; bw = w; bh = h * 1.3; ctx.fillStyle = '#fff'; roundRect(ctx, -w / 2, -h / 2, w, h, h * 0.4); ctx.fill(); ctx.beginPath(); ctx.moveTo(-w * 0.15, h / 2 - 2); ctx.lineTo(-w * 0.28, h * 0.85); ctx.lineTo(0, h / 2 - 2); ctx.fill(); ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, 0, 0); }
  else if (k === 'notes') { ctx.fillStyle = c1; ctx.strokeStyle = c1; ctx.lineWidth = S * 0.025; for (let i = 0; i < 4; i++) { const ph = (hash01(i * 3) + lt * 0.4) % 1, x = (i - 1.5) * S * 0.22 + Math.sin((lt + i) * 4) * S * 0.04, y = S * 0.35 - ph * S * 0.8; ctx.globalAlpha = clamp(st.a * st.op * (1 - ph) * 1.5, 0, 1); ctx.beginPath(); ctx.ellipse(x, y, S * 0.05, S * 0.035, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.moveTo(x + S * 0.045, y); ctx.lineTo(x + S * 0.045, y - S * 0.17); ctx.lineTo(x + S * 0.11, y - S * 0.13); ctx.stroke(); } }
  else if (k === 'check') { const p = clamp(lt / 0.5, 0, 1); ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.arc(0, 0, S * 0.4 * Math.min(1, p * 2), 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = S * 0.07; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(-S * 0.18, 0); if (p > 0.4) ctx.lineTo(-S * 0.04, S * 0.14 * Math.min(1, (p - 0.4) / 0.2)); if (p > 0.6) ctx.lineTo(-S * 0.04 + S * 0.24 * ((p - 0.6) / 0.4), S * 0.14 - S * 0.28 * ((p - 0.6) / 0.4)); ctx.stroke(); }
  else if (k === 'tag') { const t = txt || 'Day 1'; ctx.font = `800 ${S * 0.13}px ${fontStack('Poppins')}`; const w = ctx.measureText(t).width + S * 0.3, h = S * 0.22; bw = w; bh = h; ctx.fillStyle = c1; ctx.beginPath(); ctx.moveTo(-w / 2 + h / 2, -h / 2); ctx.lineTo(w / 2, -h / 2); ctx.lineTo(w / 2, h / 2); ctx.lineTo(-w / 2 + h / 2, h / 2); ctx.lineTo(-w / 2, 0); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, h * 0.2, 0); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-w / 2 + h * 0.5, 0, h * 0.09, 0, Math.PI * 2); ctx.fill(); }
  else if (k === 'progress') { const dur = Math.max(0.1, o.end - o.start), p = clamp(lt / dur, 0, 1); bw = S; bh = S * 0.035; ctx.fillStyle = 'rgba(255,255,255,.3)'; roundRect(ctx, -S / 2, -bh / 2, S, bh, bh / 2); ctx.fill(); ctx.fillStyle = c1; roundRect(ctx, -S / 2, -bh / 2, S * p, bh, bh / 2); ctx.fill(); }
  ctx.restore();
  return { id: o.id, cx, cy, w: bw, h: bh, rot: (st.rot || 0) * Math.PI / 180 };
}

function leaf(ctx, x, y, a, s) { ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(s * 0.5, -s * 0.35, s, 0); ctx.quadraticCurveTo(s * 0.5, s * 0.35, 0, 0); ctx.fill(); ctx.restore(); }
function flower(ctx, x, y, s, col) { ctx.save(); ctx.translate(x, y); ctx.fillStyle = col; for (let i = 0; i < 5; i++) { ctx.rotate((Math.PI * 2) / 5); ctx.beginPath(); ctx.ellipse(0, -s * 0.5, s * 0.32, s * 0.5, 0, 0, Math.PI * 2); ctx.fill(); } ctx.fillStyle = '#ffd36b'; ctx.beginPath(); ctx.arc(0, 0, s * 0.25, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
export function drawFrame(ctx, o, lt, W, H, u, brand) {
  const st = overlayState(o, lt); if (st.a * st.op <= 0.001) return null;
  const c1 = o.color || '#ffffff', c2 = o.color2 || '#ff5a36', m = Math.min(W, H), txt = o.text || '';
  ctx.save(); ctx.globalAlpha = clamp(st.a * st.op, 0, 1);
  switch (o.kind) {
    case 'polaroid': { const s = m * 0.045, b = H * 0.13; ctx.fillStyle = c1; ctx.fillRect(0, 0, W, s); ctx.fillRect(0, 0, s, H); ctx.fillRect(W - s, 0, s, H); ctx.fillRect(0, H - b, W, b); if (txt) { ctx.fillStyle = '#222'; ctx.font = `${m * 0.07}px ${fontStack('Kalam')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, W / 2, H - b / 2); } break; }
    case 'film': { const s = W * 0.08, hole = s * 0.42, gap = hole * 1.7, off = (lt * H * 0.12) % gap; ctx.fillStyle = '#0b0b0b'; ctx.fillRect(0, 0, s, H); ctx.fillRect(W - s, 0, s, H); ctx.fillStyle = 'rgba(255,255,255,.85)'; for (let y = -gap + off; y < H; y += gap) { roundRect(ctx, (s - hole) / 2, y, hole, hole * 0.7, hole * 0.15); ctx.fill(); roundRect(ctx, W - s + (s - hole) / 2, y, hole, hole * 0.7, hole * 0.15); ctx.fill(); } break; }
    case 'floral': {
      const col = o.color && o.color !== '#ffffff' ? o.color : '#f9a8d4', sway = Math.sin(lt * 1.5) * 0.05, s = m * 0.11;
      for (const [x, y, a] of [[0, 0, 0], [W, 0, Math.PI / 2], [W, H, Math.PI], [0, H, -Math.PI / 2]]) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(a + sway); ctx.strokeStyle = '#4d7c0f'; ctx.lineWidth = m * 0.008; ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(s * 1.2, s * 0.2, s * 1.6, s * 0.9, s * 2.4, s * 0.6); ctx.moveTo(0, 0); ctx.bezierCurveTo(s * 0.2, s * 1.2, s * 0.9, s * 1.6, s * 0.6, s * 2.4); ctx.stroke();
        ctx.fillStyle = '#65a30d'; for (let i = 1; i < 5; i++) { leaf(ctx, s * 0.55 * i, s * 0.18 * i * 0.6, 0.5, s * 0.45); leaf(ctx, s * 0.18 * i * 0.6, s * 0.55 * i, 1.1, s * 0.45); }
        flower(ctx, s * 0.6, s * 0.6, s * 0.55, col); flower(ctx, s * 1.7, s * 0.55, s * 0.35, '#fff1f2'); flower(ctx, s * 0.55, s * 1.7, s * 0.35, col); ctx.restore();
      }
      break;
    }
    case 'gold': { const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#b8860b'); g.addColorStop(0.5, '#ffe08a'); g.addColorStop(1, '#b8860b'); ctx.strokeStyle = g; const i1 = m * 0.035, i2 = m * 0.055; ctx.lineWidth = m * 0.008; ctx.strokeRect(i1, i1, W - 2 * i1, H - 2 * i1); ctx.lineWidth = m * 0.003; ctx.strokeRect(i2, i2, W - 2 * i2, H - 2 * i2); ctx.fillStyle = g; for (const [x, y] of [[i1, i1], [W - i1, i1], [i1, H - i1], [W - i1, H - i1]]) { ctx.beginPath(); ctx.arc(x, y, m * 0.018, 0, Math.PI * 2); ctx.fill(); } break; }
    case 'neon': { const col = o.color && o.color !== '#ffffff' ? o.color : '#2dd4bf', i = m * 0.04; ctx.strokeStyle = col; ctx.shadowColor = col; ctx.lineWidth = m * 0.01; for (const b of [m * 0.06, m * 0.03, m * 0.01]) { ctx.shadowBlur = b * (0.8 + 0.2 * Math.sin(lt * 5)); roundRect(ctx, i, i, W - 2 * i, H - 2 * i, m * 0.06); ctx.stroke(); } break; }
    case 'scoreboard': { const h = m * 0.12, y = m * 0.06; ctx.fillStyle = 'rgba(10,10,14,.88)'; roundRect(ctx, W * 0.06, y, W * 0.88, h, h * 0.25); ctx.fill(); ctx.fillStyle = brand?.colors?.[0] || c2; roundRect(ctx, W * 0.06, y, h * 0.22, h, h * 0.1); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = `800 ${h * 0.36}px ${fontStack('Oswald')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText((txt || 'SPORTS DAY  •  LIVE').toUpperCase(), W / 2, y + h / 2); break; }
    case 'ticket': { const h = H * 0.12, y = H - h - m * 0.05, x = W * 0.08, w = W * 0.84; ctx.fillStyle = c1 === '#ffffff' ? '#fff7e6' : c1; roundRect(ctx, x, y, w, h, h * 0.15); ctx.fill(); ctx.fillStyle = 'rgba(0,0,0,.25)'; for (let yy = y + h * 0.1; yy < y + h * 0.9; yy += h * 0.12) ctx.fillRect(x + w * 0.72, yy, 2, h * 0.06); ctx.fillStyle = '#111'; ctx.font = `800 ${h * 0.26}px ${fontStack('Poppins')}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt || 'ADMIT ONE', x + w * 0.05, y + h / 2); ctx.textAlign = 'center'; ctx.font = `700 ${h * 0.2}px ${fontStack('Space Mono')}`; ctx.fillText('No. ' + (100 + Math.floor(hash01(7) * 800)), x + w * 0.86, y + h / 2); break; }
    case 'passport': { const r = m * 0.17, x = W - r * 1.25, y = r * 1.5; ctx.translate(x, y); ctx.rotate(-0.25 + Math.sin(lt) * 0.02); ctx.strokeStyle = rgba(c2, 0.9); ctx.fillStyle = rgba(c2, 0.9); ctx.lineWidth = m * 0.008; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2); ctx.stroke(); ctx.font = `800 ${r * 0.22}px ${fontStack('Oswald')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText((txt || 'VISITED').toUpperCase().slice(0, 14), 0, 0); ctx.font = `700 ${r * 0.14}px ${fontStack('Space Mono')}`; ctx.fillText(new Date().getFullYear() + '', 0, r * 0.35); ctx.fillText('★ ★ ★', 0, -r * 0.4); break; }
    case 'brand': { const cs = brand?.colors?.length ? brand.colors : ['#ff5a36', '#ffd400', '#ffffff']; const s = m * 0.025; ctx.fillStyle = cs[0]; ctx.fillRect(0, 0, W, s); ctx.fillRect(0, H - s, W, s); ctx.fillStyle = cs[1] || cs[0]; ctx.fillRect(0, 0, s, H); ctx.fillRect(W - s, 0, s, H); if (brand?.handle) { ctx.font = `700 ${m * 0.04}px ${fontStack(brand.fontBody || 'Poppins')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const w = ctx.measureText(brand.handle).width + m * 0.06; ctx.fillStyle = cs[0]; roundRect(ctx, W / 2 - w / 2, H - s - m * 0.075, w, m * 0.06, m * 0.03); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(brand.handle, W / 2, H - s - m * 0.045); } break; }
    case 'rounded': { const r = m * 0.08; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.rect(0, 0, W, H); roundRect(ctx, m * 0.02, m * 0.02, W - m * 0.04, H - m * 0.04, r); ctx.fill('evenodd'); ctx.strokeStyle = c1; ctx.lineWidth = m * 0.004; roundRect(ctx, m * 0.02, m * 0.02, W - m * 0.04, H - m * 0.04, r); ctx.stroke(); break; }
    case 'camera': { const l = m * 0.09, i = m * 0.06; ctx.strokeStyle = '#fff'; ctx.lineWidth = m * 0.007; for (const [x, y, sx, sy] of [[i, i, 1, 1], [W - i, i, -1, 1], [i, H - i, 1, -1], [W - i, H - i, -1, -1]]) { ctx.beginPath(); ctx.moveTo(x, y + sy * l); ctx.lineTo(x, y); ctx.lineTo(x + sx * l, y); ctx.stroke(); } if (Math.floor(lt * 2) % 2 === 0) { ctx.fillStyle = '#ff3b30'; ctx.beginPath(); ctx.arc(i + l * 0.5, i + l * 0.9, m * 0.016, 0, Math.PI * 2); ctx.fill(); } ctx.fillStyle = '#fff'; ctx.font = `700 ${m * 0.035}px ${fontStack('Space Mono')}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText('REC', i + l * 0.85, i + l * 0.9); ctx.textAlign = 'right'; const s = Math.floor(lt); ctx.fillText(`00:${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`, W - i - l * 0.3, i + l * 0.9); break; }
    case 'letterbox': { const bar = Math.max(0, (H - W / 2.39) / 2) * Math.min(1, st.a * 1.2); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, bar * 0.55); ctx.fillRect(0, H - bar * 0.55, W, bar * 0.55); if (txt) { ctx.fillStyle = '#fff'; ctx.font = `600 ${m * 0.05}px ${fontStack('Playfair Display')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, W / 2, H - bar * 0.275); } break; }
  }
  ctx.restore();
  return { id: o.id, cx: W / 2, cy: H / 2, w: W, h: H, rot: 0, frame: true };
}
