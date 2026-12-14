// Export: frame-accurate WebCodecs encode via Mediabunny (fast), or real-time MediaRecorder capture (fallback).
import * as Mediabunny from 'mediabunny';
import { Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, Input, BlobSource, ALL_FORMATS, CanvasSink, canEncodeVideo, canEncodeAudio } from 'mediabunny';
import { activeMain, layout, sourceTime, duration } from './model.js';
import { createRenderer } from './render.js';
import { createPreviewSource } from './frames.js';
import { getItem, imageBitmap, imageNow, gifFrames, gifCanvasAt } from './media.js';
import { mixdown, audioCtx } from './audio.js';
import { ensureFonts } from './text.js';

const fail = (code, msg, fix) => Object.assign(new Error(msg), { code, msg, fix });
const cancelled = () => fail('cancelled', 'Export cancelled', 'Start the export again when you are ready');

let aacReady = null;
/** Registers the bundled AAC encoder when this browser can't encode AAC itself (Linux, some Safari). */
export function ensureAac() {
  if (!aacReady) aacReady = (async () => {
    if (await canEncodeAudio('aac').catch(() => false)) return true;
    try {
      if (!globalThis.MediabunnyAacEncoder) {
        globalThis.Mediabunny = Mediabunny;
        const code = document.getElementById('aac-src')?.textContent;
        if (!code) return false;
        const s = document.createElement('script'); s.textContent = code; document.head.appendChild(s); s.remove();
      }
      globalThis.MediabunnyAacEncoder?.registerAacEncoder();
      return await canEncodeAudio('aac').catch(() => false);
    } catch { return false; }
  })();
  return aacReady;
}
const bitrateFor = (w, h, fps) => Math.round((w * h >= 1920 * 1080 * 0.9 ? 10e6 : w * h >= 1280 * 720 * 0.9 ? 6e6 : 3.5e6) * (fps > 40 ? 1.5 : 1));

export async function pickEngine({ width = 1080, height = 1920, fps = 30 } = {}) {
  if (typeof VideoEncoder === 'undefined') return 'recorder';
  for (const c of ['avc', 'hevc', 'vp9']) if (await canEncodeVideo(c, { width, height, bitrate: bitrateFor(width, height, fps) }).catch(() => false)) return 'webcodecs';
  return 'recorder';
}

async function preload(project, brand) {
  const ids = new Set();
  for (const c of project.clips) if (c.media && c.kind !== 'video') ids.add(c.media);
  for (const o of project.overlays) if (o.media && o.type !== 'video') ids.add(o.media);
  if (brand?.logo) ids.add(brand.logo);
  for (const r of project.clips.flatMap(c => c.regions || [])) if (r.plate) ids.add(r.plate);
  for (const id of ids) { const it = getItem(id); if (!it) continue; if (it.type === 'gif') await gifFrames(id); else await imageBitmap(id); }
  const fonts = project.overlays.filter(o => o.type === 'text').map(o => o.font);
  fonts.push(project.captions?.font || 'Poppins', brand?.fontHead, brand?.fontBody, 'Poppins');
  await ensureFonts(fonts, 4000);
}
function videoLayersAt(project, t, L) {
  const out = [];
  for (const a of activeMain(project, t, L)) if (a.clip.kind === 'video' && a.clip.media) out.push({ key: a.clip.id, media: a.clip.media, srcT: Math.max(0, sourceTime(a.clip, a.local)) });
  for (const o of project.overlays) if (o.type === 'video' && o.media && t >= o.start && t < o.end) out.push({ key: o.id, media: o.media, srcT: Math.max(0, (o.in || 0) + (t - o.start) * (o.speed || 1)) });
  return out;
}
async function webcodecsProvider(item, times, maxDim) {
  const input = new Input({ source: new BlobSource(item.blob), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track || !(await track.canDecode())) { input.dispose(); throw new Error('cannot decode'); }
  const k = Math.min(1, maxDim / Math.max(item.w || maxDim, item.h || maxDim));
  const sink = new CanvasSink(track, { width: Math.max(2, Math.round((item.w || 1080) * k)), height: Math.max(2, Math.round((item.h || 1920) * k)), fit: 'fill', poolSize: 3 });
  const it = sink.canvasesAtTimestamps(times)[Symbol.asyncIterator]();
  let last = null;
  return { async next() { const r = await it.next(); if (!r.done && r.value) last = r.value.canvas; return last; }, close() { try { it.return?.(); } catch { /* ignore */ } input.dispose(); } };
}
async function elementProvider(item, times) {
  const el = document.createElement('video'); el.muted = true; el.playsInline = true; el.preload = 'auto'; el.src = item.url;
  await new Promise((res, rej) => { el.onloadeddata = res; el.onerror = () => rej(new Error('video failed')); setTimeout(() => rej(new Error('timeout')), 15000); });
  let i = 0;
  return {
    async next() {
      const t = times[i++] ?? 0;
      if (Math.abs(el.currentTime - t) > 0.001) await new Promise(res => { const done = () => { el.removeEventListener('seeked', done); res(); }; el.addEventListener('seeked', done); el.currentTime = t; setTimeout(done, 3000); });
      return el;
    },
    close() { el.removeAttribute('src'); el.load(); },
  };
}

/** Renders the whole reel to a video file. */
export async function exportReel(project, { width, height, fps = 30, engine = 'auto', signal, onProgress = () => {}, brand = null } = {}) {
  width = width || project.w; height = height || project.h;
  width -= width % 2; height -= height % 2;
  const dur = duration(project);
  if (dur < 0.1) throw fail('empty', 'This reel is empty', 'Add at least one clip, photo or text first');
  if (engine === 'auto') engine = await pickEngine({ width, height, fps });
  await preload(project, brand);
  if (signal?.aborted) throw cancelled();
  onProgress(0.01);
  let mix;
  try { mix = await mixdown(project, { sampleRate: 48000, signal, onProgress: p => onProgress(0.01 + p * 0.07) }); }
  catch (e) { if (e.code === 'cancelled' || signal?.aborted) throw cancelled(); throw fail('audio', 'The soundtrack could not be prepared: ' + (e.message || e), e.fix || 'Remove or replace the song that will not play, then try again'); }
  if (signal?.aborted) throw cancelled();
  return engine === 'recorder' ? recordRealtime(project, { width, height, fps, signal, onProgress, brand, mix, dur }) : encodeFrames(project, { width, height, fps, signal, onProgress, brand, mix, dur });
}

async function encodeFrames(project, { width, height, fps, signal, onProgress, brand, mix, dur }) {
  const warnings = [];
  const bitrate = bitrateFor(width, height, fps);
  let vcodec = null;
  for (const c of ['avc', 'hevc', 'vp9']) if (await canEncodeVideo(c, { width, height, bitrate }).catch(() => false)) { vcodec = c; break; }
  if (!vcodec) throw fail('encode', 'This browser cannot encode video quickly', 'Choose "Record while playing" in export options, or use Chrome');
  if (vcodec !== 'avc') warnings.push(`Video uses ${vcodec.toUpperCase()} (H.264 not available here); if Instagram rejects it, export from Chrome on a laptop or Android phone.`);
  let acodec = (await ensureAac()) ? 'aac' : (await canEncodeAudio('opus').catch(() => false)) ? 'opus' : null;
  if (acodec !== 'aac') warnings.push(acodec ? 'Audio uses Opus because AAC is not available in this browser.' : 'This browser cannot encode audio; the video will be silent.');
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const renderer = createRenderer(canvas);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const vsrc = new CanvasSource(canvas, { codec: vcodec, bitrate, keyFrameInterval: 2, sizeChangeBehavior: 'contain' });
  output.addVideoTrack(vsrc, { frameRate: fps });
  let asrc = null;
  if (acodec) { asrc = new AudioBufferSource({ codec: acodec, bitrate: 192000 }); output.addAudioTrack(asrc); }
  const providers = new Map();
  const frames = Math.max(1, Math.round(dur * fps));
  const L = layout(project);
  const perFrame = [], perKey = new Map();
  for (let i = 0; i < frames; i++) {
    const ls = videoLayersAt(project, i / fps, L); perFrame.push(ls);
    for (const l of ls) { if (!perKey.has(l.key)) perKey.set(l.key, { media: l.media, times: [], last: i }); const k = perKey.get(l.key); k.times.push(l.srcT); k.last = i; }
  }
  const cur = new Map();
  const src = { video: key => cur.get(key) || null, image: id => imageNow(id), gif: (id, t) => gifCanvasAt(id, t), item: id => getItem(id), brand };
  const scale = width / project.w;
  const maxDim = Math.max(width, height);
  try {
    await output.start();
    if (asrc && mix) await asrc.add(mix);
    for (let i = 0; i < frames; i++) {
      if (signal?.aborted) throw cancelled();
      for (const l of perFrame[i]) {
        let p = providers.get(l.key);
        if (!p) {
          const item = getItem(l.media), meta = perKey.get(l.key);
          if (!item) throw fail('missing', 'A clip\'s video file is missing', 'Re-add the clip, or open the project file that contains it');
          try { p = item.decodeOk === false ? await elementProvider(item, meta.times) : await webcodecsProvider(item, meta.times, maxDim); }
          catch { try { p = await elementProvider(item, meta.times); warnings.push(`"${item.name}" was read slowly (no fast decoder).`); } catch { throw fail('decode', `Couldn't read the video "${item.name}" for export`, 'Convert it with MOV → MP4 and replace the clip, then export again'); } }
          providers.set(l.key, p);
        }
        cur.set(l.key, await p.next());
      }
      renderer.render(project, i / fps, src, { scale });
      await vsrc.add(i / fps, 1 / fps);
      for (const [k, meta] of perKey) if (meta.last === i && providers.has(k)) { providers.get(k).close(); providers.delete(k); cur.delete(k); }
      onProgress(0.08 + 0.9 * ((i + 1) / frames));
      if (i % 15 === 14) await new Promise(r => setTimeout(r, 0));
    }
    vsrc.close(); asrc?.close();
    await output.finalize();
  } catch (e) {
    for (const p of providers.values()) p.close();
    try { await output.cancel(); } catch { /* ignore */ }
    if (e.code) throw e;
    if (e instanceof RangeError || /memory|allocation/i.test(e.message || '')) throw fail('memory', 'Ran out of memory while exporting', 'Export at 720p, make the reel shorter, or close other apps and tabs');
    throw fail('encode', 'Export failed: ' + (e.message || e), 'Try 720p, or choose "Record while playing" in export options');
  }
  onProgress(1);
  return { blob: new Blob([output.target.buffer], { type: 'video/mp4' }), ext: 'mp4', mime: 'video/mp4', engine: 'webcodecs', warnings };
}

async function recordRealtime(project, { width, height, fps, signal, onProgress, brand, mix, dur }) {
  if (typeof MediaRecorder === 'undefined') throw fail('encode', 'This browser cannot record video', 'Use Chrome, Edge or Safari');
  const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mime = types.find(t => MediaRecorder.isTypeSupported(t)) || '';
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  canvas.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none'; document.body.appendChild(canvas);
  const renderer = createRenderer(canvas);
  const source = createPreviewSource({}); source.brand = brand;
  const ac = audioCtx(); if (ac.state !== 'running') await ac.resume().catch(() => {});
  const dest = ac.createMediaStreamDestination();
  const stream = new MediaStream([...canvas.captureStream(fps).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const chunks = [];
  const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: bitrateFor(width, height, fps), audioBitsPerSecond: 192000 });
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const scale = width / project.w;
  source.playing = false; source.sync(project, 0, false);
  const prime = renderer.render(project, 0, source, { scale });
  for (let k = 0; k < 40 && renderer.render(project, 0, source, { scale }).missing; k++) await new Promise(r => setTimeout(r, 100));
  const warnings = ['Recorded in real time — keep this screen open and awake until it finishes.'];
  return new Promise((resolve, reject) => {
    let node = null, startClock = 0, raf = 0, stopped = false;
    const finish = err => {
      if (stopped) return; stopped = true; cancelAnimationFrame(raf);
      try { node?.stop(); } catch { /* ignore */ }
      source.releaseAll();
      const done = () => { canvas.remove(); if (err) reject(err); else { const type = (rec.mimeType || mime || 'video/webm').split(';')[0]; resolve({ blob: new Blob(chunks, { type }), ext: type.includes('mp4') ? 'mp4' : 'webm', mime: type, engine: 'recorder', warnings: type.includes('mp4') ? warnings : [...warnings, 'This browser saves WebM; Instagram needs MP4 — use MOV → MP4 to convert it.'] }); } };
      if (rec.state !== 'inactive') { rec.onstop = done; rec.stop(); } else done();
    };
    rec.onerror = e => finish(fail('encode', 'Recording failed: ' + (e.error?.message || 'unknown error'), 'Try again with the screen kept on'));
    rec.start(250);
    if (mix) { node = ac.createBufferSource(); node.buffer = mix; node.connect(dest); }
    startClock = ac.currentTime + 0.05; node?.start(startClock);
    const t0 = performance.now() + 50;
    const tick = () => {
      if (signal?.aborted) { finish(cancelled()); return; }
      const t = node ? ac.currentTime - startClock : (performance.now() - t0) / 1000;
      if (t >= dur) { setTimeout(() => finish(), 150); return; }
      if (t >= 0) { source.playing = true; source.sync(project, t, true); renderer.render(project, t, source, { scale }); onProgress(0.08 + 0.9 * t / dur); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    void prime;
  });
}

/** JPEG of one frame (for the Instagram cover). */
export async function exportCover(project, t, w = 1080, brand = null) {
  const h = Math.round(w * project.h / project.w);
  const canvas = document.createElement('canvas');
  const renderer = createRenderer(canvas);
  await preload(project, brand);
  const cur = new Map(), L = layout(project), open = [];
  for (const l of videoLayersAt(project, t, L)) {
    const item = getItem(l.media); if (!item) continue;
    let p; try { p = await webcodecsProvider(item, [l.srcT], Math.max(w, h)); } catch { p = await elementProvider(item, [l.srcT]); }
    cur.set(l.key, await p.next()); open.push(p);
  }
  renderer.render(project, t, { video: k => cur.get(k) || null, image: id => imageNow(id), gif: (id, tt) => gifCanvasAt(id, tt), item: id => getItem(id), brand }, { scale: w / project.w });
  for (const p of open) p.close();
  return new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.92));
}
