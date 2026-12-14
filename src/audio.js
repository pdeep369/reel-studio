// Audio decoding (range-only for videos), waveform peaks, the offline mixdown and WAV encoding.
import { Input, BlobSource, ALL_FORMATS, AudioBufferSink } from 'mediabunny';
import { layout, duration, audioLen } from './model.js';
import { kfValue } from './keyframes.js';
import { getItem, restoreItem } from './media.js';
import { wsola, resample, pitchShift, denoise, rmsEnvelope } from './dsp.js';
import { uid } from './util.js';

let _ctx = null;
export function audioCtx() {
  if (!_ctx) { const C = window.AudioContext || window.webkitAudioContext; _ctx = new C({ latencyHint: 'interactive' }); }
  return _ctx;
}
export function unlockAudio() { try { const c = audioCtx(); if (c.state !== 'running') c.resume(); } catch { /* ignore */ } }

const cache = new Map(); let cacheFloats = 0;
const MAX_FLOATS = (typeof navigator !== 'undefined' && /iPhone|iPad|Android/i.test(navigator.userAgent)) ? 30e6 : 80e6;
function remember(key, buf) {
  const f = buf.length * buf.numberOfChannels;
  cache.set(key, { buf, f }); cacheFloats += f;
  for (const [k, v] of cache) { if (cacheFloats <= MAX_FLOATS) break; if (k === key) continue; cache.delete(k); cacheFloats -= v.f; }
  return buf;
}
const hit = key => { const v = cache.get(key); if (v) { cache.delete(key); cache.set(key, v); return v.buf; } return null; };
export function makeBuffer(channels, sampleRate) {
  const n = Math.max(1, channels[0].length);
  const b = new AudioBuffer({ length: n, numberOfChannels: channels.length, sampleRate });
  channels.forEach((c, i) => b.copyToChannel(c.length === n ? c : Float32Array.from({ length: n }, (_, k) => c[k] || 0), i));
  return b;
}
const chans = b => Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, i) => b.getChannelData(i));

/** The last few ranges decoded (for troubleshooting memory use). */
export const recentDecodes = [];
/** Decodes only [start,end) seconds of a video/audio file's sound. */
export async function decodeRange(item, start, end) {
  start = Math.max(0, start); end = Math.max(start + 0.01, end);
  recentDecodes.push({ id: item.id, start, end }); if (recentDecodes.length > 50) recentDecodes.shift();
  const key = `${item.id}:${start.toFixed(3)}:${end.toFixed(3)}`;
  const h = hit(key); if (h) return h;
  let out = null;
  if (item.type === 'video' && item.audioDecodeOk !== false) {
    const input = new Input({ source: new BlobSource(item.blob), formats: ALL_FORMATS });
    try {
      const track = await input.getPrimaryAudioTrack();
      if (!track) return null;
      const sink = new AudioBufferSink(track);
      const parts = []; let sr = 48000, nch = 1;
      for await (const w of sink.buffers(start, end)) {
        const b = w.buffer; sr = b.sampleRate; nch = Math.min(2, Math.max(nch, b.numberOfChannels));
        const a = Math.max(0, Math.round((start - w.timestamp) * sr)), z = Math.min(b.length, Math.round((end - w.timestamp) * sr));
        if (z > a) parts.push({ b, a, z });
      }
      const total = Math.max(1, Math.round((end - start) * sr));
      const cs = Array.from({ length: nch }, () => new Float32Array(total));
      let o = 0;
      for (const { b, a, z } of parts) for (let c = 0; c < nch; c++) { const src = b.getChannelData(Math.min(c, b.numberOfChannels - 1)); cs[c].set(src.subarray(a, Math.min(z, a + total - o)), o); if (c === nch - 1) o += Math.min(z - a, total - o); }
      out = makeBuffer(cs, sr);
    } catch (e) { out = null; } finally { input.dispose(); }
  }
  if (!out) {
    const full = await decodeFile(item);
    if (!full) return null;
    const sr = full.sampleRate, a = Math.round(start * sr), z = Math.min(full.length, Math.round(end * sr));
    out = makeBuffer(chans(full).map(c => c.slice(a, Math.max(a + 1, z))), sr);
  }
  return remember(key, out);
}
/** Decodes a whole file (songs, voice notes). Videos over 300 MB are refused here to protect memory. */
export async function decodeFile(item) {
  const key = `${item.id}:full`;
  const h = hit(key); if (h) return h;
  if (item.type === 'video' && item.size > 300e6) return decodeRange(item, 0, item.duration);
  try {
    const ab = await item.blob.arrayBuffer();
    const buf = await new Promise((res, rej) => { const p = audioCtx().decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
    return remember(key, buf);
  } catch {
    if (item.type === 'audio' || item.type === 'video') {
      const input = new Input({ source: new BlobSource(item.blob), formats: ALL_FORMATS });
      try {
        const track = await input.getPrimaryAudioTrack(); if (!track) return null;
        const parts = []; let sr = 48000, nch = 1, n = 0;
        for await (const w of new AudioBufferSink(track).buffers()) { parts.push(w.buffer); sr = w.buffer.sampleRate; nch = Math.min(2, Math.max(nch, w.buffer.numberOfChannels)); n += w.buffer.length; }
        const cs = Array.from({ length: nch }, () => new Float32Array(n)); let o = 0;
        for (const b of parts) { for (let c = 0; c < nch; c++) cs[c].set(b.getChannelData(Math.min(c, b.numberOfChannels - 1)), o); o += b.length; }
        return remember(key, makeBuffer(cs, sr));
      } catch { return null; } finally { input.dispose(); }
    }
    return null;
  }
}
export async function peaks(item, n = 200) {
  if (item.type === 'video') {
    // Videos can run for an hour: read their sound 30 s at a time so memory stays small.
    const out = new Float32Array(n), dur = item.duration || 0, CH = 30;
    for (let s0 = 0; s0 < dur - 1e-6; s0 += CH) {
      const s1 = Math.min(dur, s0 + CH), buf = await decodeRange(item, s0, s1); if (!buf) continue;
      const d = buf.getChannelData(0), sr = buf.sampleRate;
      for (let k = Math.floor(s0 / dur * n); k < Math.min(n, Math.ceil(s1 / dur * n)); k++) {
        const a = Math.max(0, Math.floor((k / n * dur - s0) * sr)), b = Math.min(d.length, Math.floor(((k + 1) / n * dur - s0) * sr));
        let m = out[k]; for (let i = a; i < b; i += 4) { const v = Math.abs(d[i]); if (v > m) m = v; } out[k] = m;
      }
    }
    return out;
  }
  const buf = await decodeFile(item);
  const out = new Float32Array(n); if (!buf) return out;
  const d = buf.getChannelData(0), step = d.length / n;
  for (let k = 0; k < n; k++) { let m = 0; const a = Math.floor(k * step), b = Math.min(d.length, Math.floor((k + 1) * step)); for (let i = a; i < b; i += 4) { const v = Math.abs(d[i]); if (v > m) m = v; } out[k] = m; }
  return out;
}

const proc = new Map();
function processed(key, buf, fn) {
  if (proc.has(key)) return proc.get(key);
  const b = makeBuffer(fn(chans(buf)), buf.sampleRate);
  proc.set(key, b); if (proc.size > 40) proc.delete(proc.keys().next().value);
  return b;
}
const ENV_HZ = 50;
function envelope(len, fn) {
  const n = Math.max(2, Math.ceil(len * ENV_HZ) + 1), a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = Math.max(0, fn(Math.min(len, i / ENV_HZ)));
  return a;
}
const fades = (t, len, fi, fo) => Math.min(fi > 0 ? Math.min(1, t / fi) : 1, fo > 0 ? Math.min(1, (len - t) / fo) : 1);

/** Renders the whole soundtrack offline. What preview plays and export encodes. */
export async function mixdown(project, { sampleRate = 48000, onProgress, signal } = {}) {
  const dur = Math.max(0.05, duration(project));
  const len = Math.ceil(dur * sampleRate);
  const oac = new OfflineAudioContext(2, len, sampleRate);
  const limiter = oac.createDynamicsCompressor();
  limiter.threshold.value = -1.5; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.12;
  limiter.connect(oac.destination);
  const speechBus = oac.createGain(), musicBus = oac.createGain();
  speechBus.connect(limiter); musicBus.connect(limiter);
  const side = new Float32Array(Math.ceil(dur * ENV_HZ) + 2);
  const jobs = [];
  const L = layout(project);
  for (const it of L) {
    const c = it.clip; if (c.kind !== 'video' || c.mute || !(c.volume > 0) || c.curve) continue;
    const item = getItem(c.media); if (!item || !item.hasAudio) continue;
    jobs.push(async () => {
      let buf = await decodeRange(item, c.in, c.out); if (!buf) return;
      const sp = c.speed || 1;
      if (Math.abs(sp - 1) > 1e-3) buf = processed(`${item.id}:${c.in}:${c.out}:${sp}:${c.keepPitch}`, buf, ch => (c.keepPitch ? wsola(ch, sp) : ch.map(x => resample(x, sp))));
      if (c.reverse && !c.reverseMedia) buf = processed(`${item.id}:${c.in}:${c.out}:${sp}:rev`, buf, ch => ch.map(x => x.slice().reverse()));
      const plen = Math.min(it.len, buf.duration);
      const env = envelope(plen, t => {
        let g = c.volume * kfValue(c.volKf, t, 1) * fades(t, plen, c.fadeIn, c.fadeOut);
        if (it.trIn && t < it.trIn.dur) g *= t / it.trIn.dur;
        if (it.trOut && t > it.len - it.trOut.dur) g *= Math.max(0, (it.len - t) / it.trOut.dur);
        return g;
      });
      place(buf, it.start, 0, plen, env, speechBus, true);
    });
  }
  for (const o of project.overlays) {
    if (o.type !== 'video' || o.mute || !(o.volume > 0)) continue;
    const item = getItem(o.media); if (!item || !item.hasAudio) continue;
    jobs.push(async () => {
      const sp = o.speed || 1, d = o.end - o.start;
      let buf = await decodeRange(item, o.in || 0, Math.min(item.duration, (o.in || 0) + d * sp)); if (!buf) return;
      if (Math.abs(sp - 1) > 1e-3) buf = processed(`${o.id}:${sp}`, buf, ch => wsola(ch, sp));
      place(buf, o.start, 0, Math.min(d, buf.duration), envelope(d, t => o.volume * fades(t, d, 0.05, 0.05)), speechBus, true);
    });
  }
  for (const a of project.audio) {
    const item = getItem(a.media); if (!item) continue;
    jobs.push(async () => {
      let buf = item.type === 'video' ? await decodeRange(item, 0, item.duration) : await decodeFile(item);
      if (!buf) throw Object.assign(new Error(`Couldn't decode the sound in "${item.name}"`), { fix: 'Use an MP3, M4A or WAV file' });
      if (a.pitch || a.denoise) buf = processed(`${a.media}:${a.pitch}:${a.denoise}`, buf, ch => { let x = ch; if (a.denoise) x = denoise(x, buf.sampleRate, 0.8); if (a.pitch) x = pitchShift(x, a.pitch); return x; });
      const plen = audioLen(a);
      const env = envelope(plen, t => (a.volume ?? 1) * kfValue(a.volKf, t, 1) * fades(t, plen, a.fadeIn, a.fadeOut));
      const isMusic = a.kind === 'music' || a.kind === 'beat';
      place(buf, a.start, a.in, plen, env, isMusic && a.duck !== false ? musicBus : speechBus, !isMusic, a.loop ? { start: a.in, end: a.out, offset: a.loopOffset || 0 } : null);
    });
  }
  function place(buf, at, offset, plen, env, bus, sidechain, loop = null) {
    if (plen <= 0.001 || at >= dur) return;
    const src = oac.createBufferSource(); src.buffer = buf;
    const g = oac.createGain(); src.connect(g); g.connect(bus);
    try { g.gain.setValueCurveAtTime(env, at, Math.max(0.02, plen)); } catch { g.gain.value = env[0]; }
    if (loop) { src.loop = true; src.loopStart = loop.start; src.loopEnd = Math.min(buf.duration, loop.end); src.start(at, loop.start + (loop.offset % Math.max(0.01, loop.end - loop.start)), plen); }
    else src.start(at, offset, Math.min(plen, buf.duration - offset));
    if (sidechain) {
      const d = buf.getChannelData(0), sr = buf.sampleRate, e = rmsEnvelope(d.subarray(Math.round(offset * sr)), sr, Math.round(sr / ENV_HZ));
      for (let k = 0; k < e.length && k / ENV_HZ < plen; k++) { const idx = Math.round(at * ENV_HZ) + k; if (idx < side.length) side[idx] = Math.max(side[idx], e[k] * env[Math.min(env.length - 1, k)]); }
    }
  }
  let done = 0;
  for (const j of jobs) { if (signal?.aborted) throw Object.assign(new Error('Cancelled'), { code: 'cancelled' }); await j(); onProgress && onProgress(0.8 * (++done) / jobs.length); }
  if (project.ducking?.on !== false) {
    const lvl = project.ducking?.level ?? 0.3, thr = 0.018, curve = new Float32Array(side.length);
    let g = 1;
    for (let k = 0; k < side.length; k++) { const target = side[k] > thr ? lvl : 1; g += (target - g) * (target < g ? 0.35 : 0.08); curve[k] = g; }
    try { musicBus.gain.setValueCurveAtTime(curve, 0, Math.max(0.05, (side.length - 1) / ENV_HZ)); } catch { /* ignore */ }
  }
  const out = await oac.startRendering();
  for (let c = 0; c < out.numberOfChannels; c++) { const d = out.getChannelData(c); for (let i = 0; i < d.length; i++) { const v = d[i], a = Math.abs(v); if (a > 0.95) d[i] = Math.sign(v) * (0.95 + 0.05 * Math.tanh((a - 0.95) / 0.05)); } }
  onProgress && onProgress(1);
  return out;
}

export function encodeWav(buffer, { mono = false, rate = buffer.sampleRate } = {}) {
  let ch = chans(buffer);
  if (mono && ch.length > 1) { const m = new Float32Array(ch[0].length); for (let i = 0; i < m.length; i++) m[i] = (ch[0][i] + ch[1][i]) / 2; ch = [m]; }
  if (rate !== buffer.sampleRate) ch = ch.map(c => resample(c, buffer.sampleRate / rate));
  const n = ch[0].length, nc = ch.length, data = new DataView(new ArrayBuffer(44 + n * nc * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); data.setUint32(4, 36 + n * nc * 2, true); w(8, 'WAVE'); w(12, 'fmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true);
  data.setUint16(22, nc, true); data.setUint32(24, rate, true); data.setUint32(28, rate * nc * 2, true); data.setUint16(32, nc * 2, true); data.setUint16(34, 16, true);
  w(36, 'data'); data.setUint32(40, n * nc * 2, true);
  let o = 44; for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) { const v = Math.max(-1, Math.min(1, ch[c][i])); data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; }
  return new Blob([data.buffer], { type: 'audio/wav' });
}
/** Turns a generated buffer (beat / sound effect / AI voice) into a stored media item. */
export function bufferToItem(buffer, name) {
  const blob = encodeWav(buffer);
  const it = restoreItem({ id: uid('m'), name, type: 'audio', mime: 'audio/wav', size: blob.size, duration: buffer.duration, hasAudio: true, created: Date.now(), generated: true }, blob);
  remember(`${it.id}:full`, buffer);
  return it;
}
