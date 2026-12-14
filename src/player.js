// Preview playback: clock (audio-driven when the mix is ready), video sync, rendering, live re-mix after edits.
import { createRenderer } from './render.js';
import { createPreviewSource } from './frames.js';
import { duration } from './model.js';
import { mixdown, audioCtx, unlockAudio } from './audio.js';
import { debounce, clamp } from './util.js';

export function createPlayer({ canvas, getProject, getBrand = () => null, getRest = null, scale = 0.5, onTime, onState, onMix, onError }) {
  const back = document.createElement('canvas');
  const renderer = createRenderer(back);
  const out = canvas.getContext('2d');
  let raf = 0, playing = false, t = 0, startT = 0, startClock = 0, clockAudio = false, mix = null, mixVer = 0, node = null, gain = null, lastGood = 0, boxes = [], sc = scale, dead = false, lastRes = null, mixPromise = null, loop = false;
  const source = createPreviewSource({ onFrame: () => request() });

  const ac = () => { try { return audioCtx(); } catch { return null; } };
  function now() {
    const a = ac();
    if (clockAudio && a && a.state === 'running') return startT + (a.currentTime - startClock);
    return startT + (performance.now() - startClock) / 1000;
  }
  function stopAudio() { if (node) { try { node.stop(); } catch { /* already stopped */ } node.disconnect(); node = null; } }
  function startClockAt(at) {
    stopAudio();
    const a = ac();
    if (mix && a && a.state === 'running' && at < mix.duration) {
      if (!gain) { gain = a.createGain(); gain.connect(a.destination); }
      node = a.createBufferSource(); node.buffer = mix; node.connect(gain);
      startClock = a.currentTime + 0.025; startT = at; clockAudio = true;
      node.start(startClock, at);
    } else { clockAudio = false; startT = at; startClock = performance.now(); }
  }
  function draw() {
    const p = getProject();
    source.playing = playing; source.brand = getBrand();
    source.sync(p, t, playing);
    const res = renderer.render(p, t, source, { scale: sc, rest: !playing && getRest ? getRest() : null });
    lastRes = res; boxes = res.boxes;
    const ms = performance.now();
    if (!res.missing || ms - lastGood > 450) {
      if (canvas.width !== back.width || canvas.height !== back.height) { canvas.width = back.width; canvas.height = back.height; }
      out.drawImage(back, 0, 0);
      if (!res.missing) lastGood = ms;
    }
    return res;
  }
  function frame() {
    raf = 0; if (dead) return;
    const d = duration(getProject());
    if (playing) {
      t = now();
      if (t >= d) { if (loop && d > 0.2) { t = 0; startClockAt(0); } else { t = d; pauseInternal(); } }
    }
    try { draw(); } catch (e) { console.error(e); onError && onError(e); }
    onTime && onTime(t);
    if (playing) raf = requestAnimationFrame(frame);
  }
  function request() { if (!raf && !dead) raf = requestAnimationFrame(frame); }
  function pauseInternal() {
    if (!playing) return;
    playing = false; stopAudio(); source.pauseAll(); onState && onState({ playing });
  }
  function remix() {
    const ver = ++mixVer;
    const p = getProject();
    mixPromise = mixdown(p).then(buf => {
      if (ver !== mixVer || dead) return;
      mix = buf; onMix && onMix(buf);
      if (playing) { const cur = now(); startClockAt(cur); }
    }).catch(e => { if (ver === mixVer) onError && onError(Object.assign(e, { msg: e.msg || 'The sound could not be prepared: ' + (e.message || e), fix: e.fix || 'Check that your music files play on this device' })); });
    return mixPromise;
  }
  const dirtyAudio = debounce(remix, 350);
  remix();

  return {
    get time() { return t; },
    get playing() { return playing; },
    get boxes() { return boxes; },
    get lastResult() { return lastRes; },
    get mixBuffer() { return mix; },
    get renderer() { return renderer; },
    set loop(v) { loop = !!v; },
    ready: () => mixPromise || Promise.resolve(),
    play() {
      if (playing || dead) return;
      unlockAudio();
      const d = duration(getProject());
      if (t >= d - 0.05) t = 0;
      playing = true;
      const a = ac();
      if (a && a.state !== 'running') a.resume().then(() => { if (playing) startClockAt(now()); }).catch(() => {});
      startClockAt(t);
      onState && onState({ playing });
      request();
    },
    pause() { if (playing) { t = now(); pauseInternal(); request(); } },
    toggle() { playing ? this.pause() : this.play(); },
    seek(nt) {
      const d = duration(getProject());
      t = clamp(nt, 0, Math.max(0, d));
      if (playing) startClockAt(t);
      request();
    },
    step(frames = 1) { const fps = getProject().fps || 30; this.pause(); this.seek(Math.round(t * fps + frames) / fps); },
    setScale(s) { sc = s; request(); },
    renderNow: request,
    drawSync() { return draw(); },
    audioDirty() { dirtyAudio(); },
    remixNow() { dirtyAudio.cancel(); return remix(); },
    destroy() { dead = true; if (raf) cancelAnimationFrame(raf); stopAudio(); source.releaseAll(); },
  };
}
