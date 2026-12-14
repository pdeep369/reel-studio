// MOV / WebM / any → MP4 (with sound), and reversed clip proxies.
import { Input, Output, Conversion, BlobSource, BufferTarget, ALL_FORMATS, Mp4OutputFormat, CanvasSink, CanvasSource, AudioBufferSource, canEncodeVideo } from 'mediabunny';
import { ensureAac } from './exporter.js';
import { decodeRange, makeBuffer } from './audio.js';

const fail = (code, msg, fix) => Object.assign(new Error(msg), { code, msg, fix });
const mp4Name = n => String(n || 'video').replace(/\.[^.]+$/, '') + '.mp4';

/**
 * mode 'fast': keep the original video (H.264/HEVC) and just re-wrap as MP4 — no decoding needed.
 * mode 'compatible': H.264 + AAC for every phone and Instagram (re-encodes when needed).
 */
export async function convertToMp4(file, { mode = 'compatible', signal, onProgress = () => {} } = {}) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  let vcodec = null, acodec = null, hasAudio = false, vDecode = false;
  try {
    await input.getFormat();
    const vt = await input.getPrimaryVideoTrack(), at = await input.getPrimaryAudioTrack();
    if (!vt) throw fail('no_video', `"${file.name}" has no video picture`, 'Pick a video file');
    vcodec = await vt.getCodec(); vDecode = await vt.canDecode();
    hasAudio = !!at; acodec = at ? await at.getCodec() : null;
  } catch (e) { input.dispose(); if (e.code) throw e; throw fail('bad_file', `Couldn't read "${file.name}"`, 'Make sure it is a video file from your phone or camera'); }
  const copyVideo = vcodec === 'avc' || (mode === 'fast' && vcodec === 'hevc');
  if (!copyVideo) {
    if (!vDecode) { input.dispose(); throw fail('decode', vcodec === 'hevc' ? `This browser can't decode the HEVC video in "${file.name}"` : `This browser can't decode "${file.name}" (${vcodec || 'unknown'})`, vcodec === 'hevc' ? 'Use "Fast" mode (keeps HEVC inside MP4), or convert in Safari on the iPhone, which can decode HEVC' : 'Try Chrome or Safari'); }
    if (!(await canEncodeVideo('avc').catch(() => false))) { input.dispose(); throw fail('encode', 'This browser cannot create H.264 video', 'Use "Fast" mode, or convert in Chrome or Safari'); }
  }
  const aacOk = hasAudio ? (acodec === 'aac' || await ensureAac()) : true;
  if (!aacOk) { input.dispose(); throw fail('audio', 'This browser cannot encode AAC sound for the MP4', 'Use Chrome or Safari for the conversion'); }
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const conv = await Conversion.init({ input, output, showWarnings: false,
    video: copyVideo ? {} : { codec: 'avc', forceTranscode: true },
    audio: hasAudio ? (acodec === 'aac' ? {} : { codec: 'aac', bitrate: 192000 }) : { discard: true } });
  if (!conv.isValid) { input.dispose(); throw fail('invalid', `"${file.name}" can't be converted here (${conv.discardedTracks.map(d => d.reason).join(', ') || 'unsupported'})`, 'Try "Fast" mode, or another browser'); }
  if (hasAudio && conv.discardedTracks.some(d => d.track.type === 'audio')) { input.dispose(); throw fail('audio', 'The sound track would be lost in this conversion', 'Try the other mode, or Chrome/Safari'); }
  conv.onProgress = p => onProgress(p);
  const abort = () => conv.cancel();
  signal?.addEventListener('abort', abort);
  try { await conv.execute(); }
  catch (e) { if (signal?.aborted) throw fail('cancelled', 'Conversion cancelled', 'Start it again when ready'); throw fail('convert', 'Conversion failed: ' + (e.message || e), 'Try the other mode'); }
  finally { signal?.removeEventListener('abort', abort); input.dispose(); }
  onProgress(1);
  return { blob: new Blob([output.target.buffer], { type: 'video/mp4' }), name: mp4Name(file.name), copied: copyVideo && (!hasAudio || acodec === 'aac'), warning: copyVideo && vcodec === 'hevc' ? 'Video kept as HEVC inside MP4 — plays on phones and Instagram; older Windows PCs may need "Compatible" mode.' : '' };
}

/** Makes a reversed copy (picture and sound) of item between start and end seconds. Max 30 s. */
export async function reverseRange(item, start, end, { onProgress = () => {}, signal } = {}) {
  if (end - start > 30.01) throw fail('too_long', 'Reverse works on up to 30 seconds', 'Split the clip and reverse a shorter part');
  const input = new Input({ source: new BlobSource(item.blob), formats: ALL_FORMATS });
  const fps = 30, maxDim = end - start > 12 ? 720 : 1080;
  const k = Math.min(1, maxDim / Math.max(item.w || 1080, item.h || 1920));
  const W = Math.max(2, Math.round((item.w || 1080) * k / 2) * 2), H = Math.max(2, Math.round((item.h || 1920) * k / 2) * 2);
  const jpegs = [];
  try {
    const vt = await input.getPrimaryVideoTrack();
    const sink = new CanvasSink(vt, { width: W, height: H, fit: 'fill', poolSize: 2 });
    const n = Math.max(1, Math.round((end - start) * fps));
    const times = Array.from({ length: n }, (_, i) => start + i / fps);
    let i = 0;
    for await (const wc of sink.canvasesAtTimestamps(times)) {
      if (signal?.aborted) throw fail('cancelled', 'Reverse cancelled', '');
      const c = wc ? wc.canvas : null;
      jpegs.push(c ? await new Promise(res => (c.convertToBlob ? c.convertToBlob({ type: 'image/jpeg', quality: 0.88 }).then(res) : c.toBlob(res, 'image/jpeg', 0.88))) : jpegs[jpegs.length - 1]);
      onProgress(0.5 * (++i) / n);
    }
  } finally { input.dispose(); }
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const vs = new CanvasSource(canvas, { codec: 'avc', bitrate: 8e6, keyFrameInterval: 1 });
  output.addVideoTrack(vs, { frameRate: fps });
  let as = null, rev = null;
  if (item.hasAudio && await ensureAac()) {
    const buf = await decodeRange(item, start, end);
    if (buf) { const ch = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c).slice().reverse()); rev = makeBuffer(ch, buf.sampleRate); as = new AudioBufferSource({ codec: 'aac', bitrate: 160000 }); output.addAudioTrack(as); }
  }
  await output.start();
  if (as && rev) await as.add(rev);
  for (let i = 0; i < jpegs.length; i++) {
    const b = jpegs[jpegs.length - 1 - i];
    if (b) { const bmp = await createImageBitmap(b); ctx.drawImage(bmp, 0, 0, W, H); bmp.close?.(); }
    await vs.add(i / fps, 1 / fps);
    onProgress(0.5 + 0.5 * (i + 1) / jpegs.length);
  }
  vs.close(); as?.close();
  await output.finalize();
  return new Blob([output.target.buffer], { type: 'video/mp4' });
}
