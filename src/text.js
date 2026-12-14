// Fonts (English / Hindi / Gujarati), text style presets, animations, text + caption drawing.
import { clamp, ease, hash01, rgba } from './util.js';
import { kfValue } from './keyframes.js';

export const FONTS = [
  { name: 'Poppins', g: 'Poppins:wght@400;600;800', tag: 'English' },
  { name: 'Montserrat', g: 'Montserrat:wght@500;700;900', tag: 'English' },
  { name: 'Bebas Neue', g: 'Bebas+Neue', tag: 'English' },
  { name: 'Anton', g: 'Anton', tag: 'English' },
  { name: 'Oswald', g: 'Oswald:wght@500;700', tag: 'English' },
  { name: 'Playfair Display', g: 'Playfair+Display:wght@600;800', tag: 'English' },
  { name: 'Dancing Script', g: 'Dancing+Script:wght@600;700', tag: 'English' },
  { name: 'Great Vibes', g: 'Great+Vibes', tag: 'English' },
  { name: 'Pacifico', g: 'Pacifico', tag: 'English' },
  { name: 'Permanent Marker', g: 'Permanent+Marker', tag: 'English' },
  { name: 'Space Mono', g: 'Space+Mono:wght@700', tag: 'English' },
  { name: 'Noto Sans Devanagari', g: 'Noto+Sans+Devanagari:wght@400;700;900', tag: 'Hindi' },
  { name: 'Baloo 2', g: 'Baloo+2:wght@500;800', tag: 'Hindi' },
  { name: 'Mukta', g: 'Mukta:wght@500;800', tag: 'Hindi' },
  { name: 'Kalam', g: 'Kalam:wght@700', tag: 'Hindi' },
  { name: 'Noto Sans Gujarati', g: 'Noto+Sans+Gujarati:wght@400;700;900', tag: 'Gujarati' },
  { name: 'Baloo Bhai 2', g: 'Baloo+Bhai+2:wght@500;800', tag: 'Gujarati' },
  { name: 'Hind Vadodara', g: 'Hind+Vadodara:wght@500;700', tag: 'Gujarati' },
  { name: 'Mogra', g: 'Mogra', tag: 'Gujarati' },
];
export const customFonts = [];
let cssAdded = false;
export function loadFontCss() {
  if (cssAdded || typeof document === 'undefined') return; cssAdded = true;
  const l = document.createElement('link'); l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?' + FONTS.map(f => 'family=' + f.g).join('&') + '&display=swap';
  l.onerror = () => {};
  document.head.appendChild(l);
}
export const fontStack = name => `"${name}", "Noto Sans Gujarati", "Noto Sans Devanagari", "Poppins", system-ui, -apple-system, "Segoe UI", sans-serif`;
/** Waits (max ms) until the given fonts are usable on canvas. */
export async function ensureFonts(names, ms = 2500) {
  if (typeof document === 'undefined' || !document.fonts) return;
  const uniq = [...new Set(names.filter(Boolean))];
  await Promise.race([Promise.all(uniq.flatMap(n => [document.fonts.load(`800 40px "${n}"`, 'Aa અ अ'), document.fonts.load(`400 40px "${n}"`, 'Aa')]).map(p => p.catch(() => null))), new Promise(r => setTimeout(r, ms))]);
}
export async function registerFont(name, blob) {
  const ff = new FontFace(name, await blob.arrayBuffer());
  await ff.load(); document.fonts.add(ff);
  if (!customFonts.find(f => f.name === name)) customFonts.push({ name, tag: 'Mine' });
  return name;
}

export const TEXT_PRESETS = [
  { id: 'clean', name: 'Clean', props: { font: 'Poppins', weight: 800, color: '#ffffff', stroke: 0, shadow: 0.45, box: false, glow: null, retro: null, gradient: null, upper: false, spacing: 0 } },
  { id: 'outline', name: 'Bold outline', props: { font: 'Montserrat', weight: 900, color: '#ffffff', stroke: 9, strokeColor: '#000000', shadow: 0, box: false, glow: null, retro: null, gradient: null } },
  { id: 'box', name: 'Box', props: { font: 'Poppins', weight: 700, color: '#ffffff', box: true, boxColor: '#000000', boxOpacity: 0.72, stroke: 0, shadow: 0, glow: null, retro: null, gradient: null } },
  { id: 'highlight', name: 'Highlight', props: { font: 'Poppins', weight: 800, color: '#111111', box: true, boxColor: '#ffd400', boxOpacity: 1, stroke: 0, shadow: 0, glow: null, retro: null, gradient: null } },
  { id: 'neon', name: 'Neon', props: { font: 'Montserrat', weight: 800, color: '#ffffff', glow: '#ff2d92', stroke: 0, shadow: 0, box: false, retro: null, gradient: null } },
  { id: 'typewriter', name: 'Typewriter', props: { font: 'Space Mono', weight: 700, color: '#ffffff', box: true, boxColor: '#000000', boxOpacity: 0.6, stroke: 0, shadow: 0, glow: null, retro: null, gradient: null, anim: { in: 'typewriter', out: 'fade', loop: null, inDur: 1.2, outDur: 0.3 } } },
  { id: 'title', name: 'Big title', props: { font: 'Bebas Neue', weight: 400, color: '#ffffff', upper: true, spacing: 6, size: 120, shadow: 0.4, stroke: 0, box: false, glow: null, retro: null, gradient: null } },
  { id: 'script', name: 'Elegant script', props: { font: 'Great Vibes', weight: 400, color: '#ffffff', size: 100, shadow: 0.5, stroke: 0, box: false, glow: null, retro: null, gradient: null, upper: false } },
  { id: 'retro', name: 'Retro', props: { font: 'Anton', weight: 400, color: '#ffd400', retro: '#ff2d55', stroke: 0, shadow: 0, box: false, glow: null, gradient: null, upper: true } },
  { id: 'pill', name: 'Pill', props: { font: 'Poppins', weight: 700, color: '#ffffff', box: true, boxColor: '#ff5a36', boxOpacity: 1, radius: 60, stroke: 0, shadow: 0, glow: null, retro: null, gradient: null } },
  { id: 'subtitle', name: 'Subtitle', props: { font: 'Poppins', weight: 600, size: 52, color: '#ffffff', box: true, boxColor: '#000000', boxOpacity: 0.5, stroke: 0, shadow: 0, glow: null, retro: null, gradient: null } },
  { id: 'gradient', name: 'Gradient', props: { font: 'Montserrat', weight: 900, gradient: ['#ff5a36', '#ffb020'], stroke: 0, shadow: 0.3, box: false, glow: null, retro: null } },
];
export const TEXT_ANIMS = [
  { id: 'none', name: 'None' }, { id: 'fade', name: 'Fade' }, { id: 'pop', name: 'Pop' }, { id: 'zoom', name: 'Zoom' },
  { id: 'slideUp', name: 'Slide up' }, { id: 'slideDown', name: 'Slide down' }, { id: 'slideLeft', name: 'Slide left' }, { id: 'slideRight', name: 'Slide right' },
  { id: 'typewriter', name: 'Typewriter' }, { id: 'words', name: 'Word by word' }, { id: 'bounce', name: 'Bounce' }, { id: 'blur', name: 'Soft focus' },
  { id: 'rise', name: 'Rise' }, { id: 'wipe', name: 'Wipe' }, { id: 'spin', name: 'Spin' },
];
export const TEXT_LOOPS = [{ id: 'none', name: 'None' }, { id: 'pulse', name: 'Pulse' }, { id: 'float', name: 'Float' }, { id: 'shake', name: 'Shake' }, { id: 'wiggle', name: 'Wiggle' }, { id: 'flicker', name: 'Flicker' }];
export const CAPTION_STYLES = [
  { id: 'clean', name: 'Clean' }, { id: 'bold', name: 'Bold outline' }, { id: 'box', name: 'Box' },
  { id: 'karaoke', name: 'Word highlight' }, { id: 'pop', name: 'Pop words' }, { id: 'yellow', name: 'Classic yellow' },
];

/** Animation state for progress e (0→1 = fully shown). Offsets in font-size units. */
export function animState(kind, p) {
  const s = { a: 1, dx: 0, dy: 0, s: 1, r: 0, chars: 1, words: 1, wipe: 1, blur: 0 };
  if (!kind || kind === 'none' || p >= 1) return s;
  const e = ease('out', p);
  switch (kind) {
    case 'fade': s.a = p; break;
    case 'pop': s.s = ease('back', p) * 0.9 + 0.1; s.a = Math.min(1, p * 3); break;
    case 'zoom': s.s = 2 - e; s.a = p; break;
    case 'slideUp': s.dy = (1 - e) * 1.2; s.a = p; break;
    case 'slideDown': s.dy = -(1 - e) * 1.2; s.a = p; break;
    case 'slideLeft': s.dx = (1 - e) * 3; s.a = p; break;
    case 'slideRight': s.dx = -(1 - e) * 3; s.a = p; break;
    case 'typewriter': s.chars = p; break;
    case 'words': s.words = p; break;
    case 'bounce': s.dy = -(1 - ease('bounce', p)) * 1.5; s.a = Math.min(1, p * 4); break;
    case 'blur': s.blur = 1 - e; s.a = p; s.s = 1.08 - 0.08 * e; break;
    case 'rise': s.dy = (1 - e) * 0.8; s.a = p; s.chars = Math.min(1, p * 1.3); break;
    case 'wipe': s.wipe = e; break;
    case 'spin': s.r = (1 - e) * Math.PI; s.s = e; s.a = p; break;
    default: s.a = p;
  }
  return s;
}
function loopState(kind, t, s) {
  if (!kind || kind === 'none') return;
  if (kind === 'pulse') s.s *= 1 + 0.06 * Math.sin(t * Math.PI * 3);
  else if (kind === 'float') s.dy += Math.sin(t * Math.PI * 1.6) * 0.15;
  else if (kind === 'shake') { const k = Math.floor(t * 20); s.dx += (hash01(k) - 0.5) * 0.12; s.dy += (hash01(k + 99) - 0.5) * 0.12; }
  else if (kind === 'wiggle') s.r += Math.sin(t * Math.PI * 6) * 0.06;
  else if (kind === 'flicker') s.a *= 0.7 + 0.3 * hash01(Math.floor(t * 18));
}
/** Combined in/out/loop + keyframes for any overlay at local time lt. */
export function overlayState(o, lt) {
  const dur = o.end - o.start, an = o.anim || {};
  const A = animState(an.in, an.in && an.in !== 'none' ? clamp(lt / (an.inDur || 0.35), 0, 1) : 1);
  const B = animState(an.out, an.out && an.out !== 'none' ? clamp((dur - lt) / (an.outDur || 0.3), 0, 1) : 1);
  const s = { a: A.a * B.a, dx: A.dx + B.dx, dy: A.dy + B.dy, s: A.s * B.s, r: A.r + B.r, chars: Math.min(A.chars, B.chars), words: Math.min(A.words, B.words), wipe: Math.min(A.wipe, B.wipe), blur: Math.max(A.blur, B.blur) };
  loopState(an.loop, lt, s);
  const k = o.kf || {};
  s.x = kfValue(k.x, lt, o.x); s.y = kfValue(k.y, lt, o.y); s.scale = kfValue(k.s, lt, 1); s.rot = kfValue(k.r, lt, o.r || 0); s.op = kfValue(k.o, lt, o.o ?? 1);
  return s;
}

function wrapLines(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    const words = para.split(/ +/); let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (!line || ctx.measureText(test).width <= maxW) { line = test; continue; }
      out.push(line); line = w;
    }
    while (line && ctx.measureText(line).width > maxW * 1.02 && line.length > 1) {
      let k = line.length - 1; while (k > 1 && ctx.measureText(line.slice(0, k)).width > maxW) k--;
      out.push(line.slice(0, k)); line = line.slice(k);
    }
    out.push(line);
  }
  return out;
}
function roundRect(ctx, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
export { roundRect };

/** Draws a text overlay at local time lt. Returns its hit box in canvas px. */
export function drawText(ctx, o, lt, W, H, u) {
  const st = overlayState(o, lt);
  if (st.a * st.op <= 0.001) return null;
  const fs = Math.max(4, (o.size || 72) * u * st.scale);
  const raw = o.upper ? String(o.text || '').toUpperCase() : String(o.text || '');
  ctx.save();
  ctx.font = `${o.weight || 700} ${fs}px ${fontStack(o.font || 'Poppins')}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(o.spacing || 0) * u}px`;
  ctx.textBaseline = 'middle';
  let lines = wrapLines(ctx, raw, Math.max(fs, (o.w || 0.86) * W));
  if (st.chars < 1) { let n = Math.floor(raw.replace(/\n/g, '').length * st.chars); lines = lines.map(l => { const s = l.slice(0, Math.max(0, n)); n -= l.length; return s; }); }
  if (st.words < 1) { const all = lines.join(' ').split(' ').length; let n = Math.ceil(all * st.words); lines = lines.map(l => { const ws = l.split(' '); const keep = ws.slice(0, Math.max(0, n)); n -= ws.length; return keep.join(' '); }); }
  const lh = fs * (o.lh || 1.15), pad = o.box ? fs * 0.32 : fs * 0.08;
  const widths = lines.map(l => ctx.measureText(l).width);
  const full = wrapLines(ctx, raw, Math.max(fs, (o.w || 0.86) * W)).map(l => ctx.measureText(l).width);
  const bw = Math.max(...full, 1) + pad * 2, bh = lines.length * lh + pad * (o.box ? 1.2 : 2);
  const cx = st.x * W + st.dx * fs, cy = st.y * H + st.dy * fs;
  ctx.translate(cx, cy); if (st.rot || st.r) ctx.rotate((st.rot || 0) * Math.PI / 180 + st.r); if (st.s !== 1) ctx.scale(st.s, st.s);
  ctx.globalAlpha = clamp(st.a * st.op, 0, 1);
  if (st.wipe < 1) { ctx.beginPath(); ctx.rect(-bw / 2, -bh / 2, bw * st.wipe, bh); ctx.clip(); }
  if (st.blur > 0 && 'filter' in ctx) ctx.filter = `blur(${(st.blur * fs * 0.15).toFixed(1)}px)`;
  const align = o.align || 'center';
  ctx.textAlign = align;
  const ax = align === 'left' ? -bw / 2 + pad : align === 'right' ? bw / 2 - pad : 0;
  lines.forEach((line, i) => {
    if (!line) return;
    const y = -((lines.length - 1) * lh) / 2 + i * lh;
    const lw = widths[i];
    if (o.box) {
      const bx = align === 'left' ? ax - pad : align === 'right' ? ax - lw - pad : -lw / 2 - pad;
      ctx.save(); ctx.globalAlpha *= o.boxOpacity ?? 0.7; ctx.fillStyle = o.boxColor || '#000';
      roundRect(ctx, bx, y - lh / 2 - pad * 0.15, lw + pad * 2, lh + pad * 0.3, (o.radius ?? 18) * u); ctx.fill(); ctx.restore();
    }
    if (o.retro) { ctx.fillStyle = o.retro; ctx.fillText(line, ax + fs * 0.06, y + fs * 0.06); }
    if (o.shadow > 0) { ctx.shadowColor = `rgba(0,0,0,${o.shadow})`; ctx.shadowBlur = fs * 0.22; ctx.shadowOffsetY = fs * 0.05; }
    if (o.stroke > 0) { ctx.lineJoin = 'round'; ctx.miterLimit = 2; ctx.lineWidth = o.stroke * u * 2 * st.scale; ctx.strokeStyle = o.strokeColor || '#000'; ctx.strokeText(line, ax, y); ctx.shadowColor = 'transparent'; }
    if (o.glow) { ctx.save(); ctx.shadowColor = o.glow; for (const b of [fs * 0.6, fs * 0.3, fs * 0.12]) { ctx.shadowBlur = b; ctx.fillStyle = o.glow; ctx.fillText(line, ax, y); } ctx.restore(); }
    if (o.gradient && o.gradient.length > 1) { const g = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0); o.gradient.forEach((c, k) => g.addColorStop(k / (o.gradient.length - 1), c)); ctx.fillStyle = g; }
    else ctx.fillStyle = o.color || '#fff';
    ctx.fillText(line, ax, y);
    ctx.shadowColor = 'transparent';
  });
  ctx.restore();
  return { id: o.id, cx, cy, w: bw * st.s, h: bh * st.s, rot: (st.rot || 0) * Math.PI / 180 };
}

function wordTimes(line) {
  if (line.words && line.words.length) return line.words.map(w => ({ w: w.w ?? w.text, s: w.s ?? w.start, e: w.e ?? w.end }));
  const ws = String(line.text).split(/\s+/).filter(Boolean), total = ws.reduce((a, w) => a + w.length + 1, 0), d = line.end - line.start;
  let t = line.start;
  return ws.map(w => { const len = (w.length + 1) / total * d; const r = { w, s: t, e: t + len }; t += len; return r; });
}
/** Burned-in captions with styles incl. word-by-word highlight. */
export function drawCaptions(ctx, caps, t, W, H, u) {
  if (!caps || !caps.lines || !caps.lines.length) return null;
  const line = caps.lines.find(l => t >= l.start && t < l.end);
  if (!line || !String(line.text).trim()) return null;
  const style = caps.style || 'clean';
  const fs = (caps.size || 64) * u;
  ctx.save();
  ctx.font = `${style === 'clean' ? 700 : 900} ${fs}px ${fontStack(caps.font || 'Poppins')}`;
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  const words = wordTimes(line).map(w => ({ ...w, w: style === 'bold' || style === 'pop' || style === 'karaoke' ? String(w.w).toUpperCase() : w.w }));
  const space = ctx.measureText(' ').width, maxW = W * 0.84;
  const rows = []; let row = [], rw = 0;
  for (const w of words) { const ww = ctx.measureText(w.w).width; if (row.length && rw + space + ww > maxW) { rows.push({ row, rw }); row = []; rw = 0; } rw += (row.length ? space : 0) + ww; row.push({ ...w, ww }); }
  if (row.length) rows.push({ row, rw });
  const lh = fs * 1.22, cy = (caps.y ?? 0.7) * H, top = cy - ((rows.length - 1) * lh) / 2;
  let bw = 0;
  rows.forEach((r, i) => {
    let x = W / 2 - r.rw / 2; const y = top + i * lh; bw = Math.max(bw, r.rw);
    if (style === 'box') { ctx.save(); ctx.fillStyle = rgba(caps.box || '#000', 0.62); roundRect(ctx, x - fs * 0.3, y - lh / 2, r.rw + fs * 0.6, lh, fs * 0.25); ctx.fill(); ctx.restore(); }
    for (const w of r.row) {
      const on = t >= w.s, cur = t >= w.s && t < w.e;
      if (style === 'pop' && !on) { x += w.ww + space; continue; }
      ctx.save();
      let s = 1;
      if (style === 'pop' && cur) s = 1 + 0.18 * Math.max(0, 1 - (t - w.s) / 0.18);
      if (style === 'karaoke' && cur) s = 1.08;
      ctx.translate(x + w.ww / 2, y); ctx.scale(s, s); ctx.translate(-w.ww / 2, 0);
      const fill = style === 'yellow' ? '#ffd400' : (style === 'karaoke' || style === 'pop') && cur ? (caps.hi || '#ffd400') : (caps.color || '#fff');
      if (style === 'bold' || style === 'yellow' || style === 'karaoke' || style === 'pop') { ctx.lineJoin = 'round'; ctx.lineWidth = fs * 0.16; ctx.strokeStyle = '#000'; ctx.strokeText(w.w, 0, 0); }
      else if (style === 'clean') { ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = fs * 0.25; ctx.shadowOffsetY = fs * 0.05; }
      ctx.fillStyle = fill; ctx.fillText(w.w, 0, 0);
      ctx.restore();
      x += w.ww + space;
    }
  });
  ctx.restore();
  return { id: 'captions', cx: W / 2, cy, w: bw + fs * 0.6, h: rows.length * lh, rot: 0 };
}
