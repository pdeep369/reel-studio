// Small GIF decoder: returns fully composited RGBA frames with delays (seconds).
export function decodeGif(u8) {
  const sig = String.fromCharCode(...u8.slice(0, 6));
  if (sig !== 'GIF87a' && sig !== 'GIF89a') throw new Error('Not a GIF file');
  let p = 6;
  const w = u8[p] | (u8[p + 1] << 8), h = u8[p + 2] | (u8[p + 3] << 8), packed = u8[p + 4]; p += 7;
  let gct = null;
  if (packed & 0x80) { const n = 3 * (1 << ((packed & 7) + 1)); gct = u8.subarray(p, p + n); p += n; }
  const frames = [];
  const canvas = new Uint8ClampedArray(w * h * 4);
  let gce = { disposal: 0, transparent: -1, delay: 0 };
  const readSub = () => { const parts = []; let len = 0; while (p < u8.length) { const n = u8[p++]; if (!n) break; parts.push(u8.subarray(p, p + n)); len += n; p += n; } const out = new Uint8Array(len); let o = 0; for (const s of parts) { out.set(s, o); o += s.length; } return out; };
  while (p < u8.length) {
    const b = u8[p++];
    if (b === 0x3b) break;
    if (b === 0x21) {
      const label = u8[p++];
      if (label === 0xf9) { const sz = u8[p]; const pk = u8[p + 1]; gce = { disposal: (pk >> 2) & 7, transparent: pk & 1 ? u8[p + 4] : -1, delay: (u8[p + 2] | (u8[p + 3] << 8)) / 100 }; p += sz + 1; readSub(); }
      else readSub();
      continue;
    }
    if (b !== 0x2c) break;
    const fx = u8[p] | (u8[p + 1] << 8), fy = u8[p + 2] | (u8[p + 3] << 8), fw = u8[p + 4] | (u8[p + 5] << 8), fh = u8[p + 6] | (u8[p + 7] << 8), fp = u8[p + 8]; p += 9;
    let ct = gct;
    if (fp & 0x80) { const n = 3 * (1 << ((fp & 7) + 1)); ct = u8.subarray(p, p + n); p += n; }
    const interlaced = !!(fp & 0x40);
    const minCode = u8[p++];
    const idx = lzw(readSub(), minCode, fw * fh);
    const before = gce.disposal === 3 ? canvas.slice() : null;
    const rows = interlaced ? deinterlaceRows(fh) : null;
    for (let y = 0; y < fh; y++) {
      const sy = rows ? rows[y] : y, ty = fy + sy; if (ty >= h) continue;
      for (let x = 0; x < fw; x++) {
        const tx = fx + x; if (tx >= w) continue;
        const ci = idx[y * fw + x];
        if (ci === gce.transparent || !ct || ci * 3 + 2 >= ct.length) continue;
        const o = (ty * w + tx) * 4; canvas[o] = ct[ci * 3]; canvas[o + 1] = ct[ci * 3 + 1]; canvas[o + 2] = ct[ci * 3 + 2]; canvas[o + 3] = 255;
      }
    }
    frames.push({ rgba: canvas.slice(), delay: gce.delay > 0.011 ? gce.delay : 0.1 });
    if (gce.disposal === 2) { for (let y = fy; y < Math.min(h, fy + fh); y++) canvas.fill(0, (y * w + fx) * 4, (y * w + Math.min(w, fx + fw)) * 4); }
    else if (gce.disposal === 3 && before) canvas.set(before);
    gce = { disposal: 0, transparent: -1, delay: 0 };
  }
  if (!frames.length) throw new Error('GIF has no frames');
  return { w, h, frames, dur: frames.reduce((s, f) => s + f.delay, 0) };
}
function deinterlaceRows(h) {
  const order = []; for (const [s, st] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = s; y < h; y += st) order.push(y);
  return order;
}
function lzw(data, minCode, n) {
  const out = new Uint8Array(n);
  const clear = 1 << minCode, eoi = clear + 1;
  let size = minCode + 1, mask = (1 << size) - 1, next = eoi + 1;
  const prefix = new Int32Array(4096), suffix = new Uint8Array(4096), first = new Uint8Array(4096), len = new Int32Array(4096);
  for (let i = 0; i < clear; i++) { prefix[i] = -1; suffix[i] = i; first[i] = i; len[i] = 1; }
  let bits = 0, acc = 0, pos = 0, op = 0, prev = -1;
  const stack = new Uint8Array(4097);
  while (op < n) {
    while (bits < size) { if (pos >= data.length) return out; acc |= data[pos++] << bits; bits += 8; }
    const code = acc & mask; acc >>>= size; bits -= size;
    if (code === clear) { size = minCode + 1; mask = (1 << size) - 1; next = eoi + 1; prev = -1; continue; }
    if (code === eoi) break;
    let c = code;
    if (prev === -1) { out[op++] = suffix[c]; prev = c; continue; }
    let k;
    if (c < next) k = first[c];
    else { k = first[prev]; }
    if (next < 4096) { prefix[next] = prev; suffix[next] = k; first[next] = first[prev]; len[next] = len[prev] + 1; next++; if (next > mask && size < 12) { size++; mask = (1 << size) - 1; } }
    if (code >= next) c = next - 1;
    let sp = 0, t = c; while (t >= 0 && sp < 4097) { stack[sp++] = suffix[t]; t = prefix[t]; }
    while (sp && op < n) out[op++] = stack[--sp];
    prev = code < next ? code : c;
  }
  return out;
}
export function frameIndexAt(g, t) {
  if (!g.frames.length) return 0;
  let tt = ((t % g.dur) + g.dur) % g.dur;
  for (let i = 0; i < g.frames.length; i++) { if (tt < g.frames[i].delay) return i; tt -= g.frames[i].delay; }
  return g.frames.length - 1;
}
