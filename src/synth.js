// Original built-in music beds and sound effects, synthesised offline (royalty-free, safe to post).
export const BEAT_STYLES = [
  { id: 'pop', name: 'Upbeat pop', bpm: 118, mood: 'Happy, bright' },
  { id: 'cinematic', name: 'Cinematic', bpm: 90, mood: 'Epic, emotional' },
  { id: 'lofi', name: 'Lo-fi chill', bpm: 80, mood: 'Calm, cosy' },
  { id: 'dhol', name: 'Festive dhol', bpm: 100, mood: 'Celebration, wedding, garba' },
  { id: 'piano', name: 'Romantic piano', bpm: 72, mood: 'Soft, romantic' },
  { id: 'sports', name: 'Sports energy', bpm: 128, mood: 'Hype, fast' },
];
export const SFX = [
  { id: 'whoosh', name: 'Whoosh' }, { id: 'swoosh', name: 'Swoosh' }, { id: 'pop', name: 'Pop' }, { id: 'riser', name: 'Riser' },
  { id: 'impact', name: 'Impact' }, { id: 'click', name: 'Click' }, { id: 'shutter', name: 'Camera shutter' }, { id: 'ding', name: 'Ding' },
];
const SR = 44100;
function normalize(buf, target = 0.95) {
  let m = 0; for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > m) m = v; } }
  if (m > target) { const k = target / m; for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= k; } }
  return buf;
}
const midi = n => 440 * Math.pow(2, (n - 69) / 12);
let noiseBuf = null;
function noise(ctx) {
  if (!noiseBuf || noiseBuf.sampleRate !== ctx.sampleRate) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); let s = 12345;
    for (let i = 0; i < d.length; i++) { s = (s * 1103515245 + 12345) >>> 0; d[i] = s / 2147483648 - 1; }
  }
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true; return src;
}
function env(ctx, t, a, d, peak = 1, sustain = 0, hold = 0) {
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a);
  if (hold) g.gain.setValueAtTime(peak, t + a + hold);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain || 0.0001), t + a + hold + d); return g;
}
function osc(ctx, type, f, t, dur, out, vol, a = 0.005, d = dur, detune = 0) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
  const g = env(ctx, t, a, d, vol); o.connect(g).connect(out); o.start(t); o.stop(t + a + d + 0.05); return o;
}
const I = {
  kick(ctx, t, out, v = 1) { const o = ctx.createOscillator(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13); const g = env(ctx, t, 0.002, 0.35, 0.95 * v); o.connect(g).connect(out); o.start(t); o.stop(t + 0.4); },
  snare(ctx, t, out, v = 1) { const n = noise(ctx), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200; const g = env(ctx, t, 0.001, 0.18, 0.5 * v); n.connect(hp).connect(g).connect(out); n.start(t, Math.random()); n.stop(t + 0.25); osc(ctx, 'triangle', 190, t, 0.1, out, 0.3 * v); },
  clap(ctx, t, out, v = 1) { for (let k = 0; k < 3; k++) { const n = noise(ctx), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 0.8; const g = env(ctx, t + k * 0.011, 0.001, k === 2 ? 0.16 : 0.03, 0.45 * v); n.connect(bp).connect(g).connect(out); n.start(t + k * 0.011, 0.3 * k); n.stop(t + 0.3); } },
  hat(ctx, t, out, v = 1, open = false) { const n = noise(ctx), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7500; const g = env(ctx, t, 0.001, open ? 0.25 : 0.045, 0.22 * v); n.connect(hp).connect(g).connect(out); n.start(t, 0.7); n.stop(t + 0.3); },
  bass(ctx, t, out, f, dur, v = 1) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; const g = env(ctx, t, 0.01, dur, 0.38 * v, 0.0001); o.connect(lp).connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05); },
  pad(ctx, t, out, notes, dur, v = 1, bright = 1200) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = bright; const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.12 * v, t + Math.min(0.8, dur * 0.3)); g.gain.setValueAtTime(0.12 * v, t + dur * 0.75); g.gain.linearRampToValueAtTime(0.0001, t + dur); lp.connect(g).connect(out); for (const n of notes) for (const dt of [-7, 7]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midi(n); o.detune.value = dt; o.connect(lp); o.start(t); o.stop(t + dur + 0.05); } },
  pluck(ctx, t, out, n, v = 1) { osc(ctx, 'triangle', midi(n), t, 0.35, out, 0.22 * v, 0.003); osc(ctx, 'sine', midi(n + 12), t, 0.2, out, 0.06 * v, 0.003); },
  piano(ctx, t, out, n, v = 1, dur = 1.6) { const f = midi(n); osc(ctx, 'sine', f, t, dur, out, 0.25 * v, 0.004); osc(ctx, 'sine', f * 2, t, dur * 0.6, out, 0.08 * v, 0.004); osc(ctx, 'triangle', f * 3, t, dur * 0.3, out, 0.03 * v, 0.004); },
  dagga(ctx, t, out, v = 1) { const o = ctx.createOscillator(); o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(68, t + 0.18); const g = env(ctx, t, 0.002, 0.45, 0.9 * v); o.connect(g).connect(out); o.start(t); o.stop(t + 0.5); const n = noise(ctx), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; const g2 = env(ctx, t, 0.001, 0.06, 0.35 * v); n.connect(lp).connect(g2).connect(out); n.start(t, 0.2); n.stop(t + 0.1); },
  tilli(ctx, t, out, v = 1) { const n = noise(ctx), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 2.5; const g = env(ctx, t, 0.001, 0.11, 0.55 * v); n.connect(bp).connect(g).connect(out); n.start(t, 0.9); n.stop(t + 0.15); osc(ctx, 'sine', 420, t, 0.09, out, 0.18 * v, 0.001); },
  taiko(ctx, t, out, v = 1) { const o = ctx.createOscillator(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.4); const g = env(ctx, t, 0.003, 1.1, 0.9 * v); o.connect(g).connect(out); o.start(t); o.stop(t + 1.2); const n = noise(ctx), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; const g2 = env(ctx, t, 0.002, 0.3, 0.6 * v); n.connect(lp).connect(g2).connect(out); n.start(t, 0.4); n.stop(t + 0.35); },
};
const PROG = {
  pop: [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]],
  lofi: [[62, 65, 69, 72], [55, 59, 62, 65], [60, 64, 67, 71], [57, 60, 64, 67]],
  cinematic: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]],
  piano: [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]],
  sports: [[52, 59, 64], [48, 55, 60], [50, 57, 62], [50, 57, 62]],
  dhol: [[50, 57, 62], [50, 57, 62], [48, 55, 60], [50, 57, 62]],
};

/** Renders a seamless music bed: style, tempo, seconds. Beat 1 starts at t=0. */
export async function makeBeat(style, bpm, seconds) {
  const sec = Math.max(1, seconds), len = Math.ceil(sec * SR);
  const ctx = new OfflineAudioContext(2, len, SR);
  const master = ctx.createGain(); master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.15;
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -1.5; lim.ratio.value = 20; lim.knee.value = 0; lim.attack.value = 0.001; lim.release.value = 0.08;
  master.connect(comp).connect(lim).connect(ctx.destination);
  const fade = ctx.createGain(); fade.connect(master);
  fade.gain.setValueAtTime(1, 0); fade.gain.setValueAtTime(1, Math.max(0, sec - 1.2)); fade.gain.linearRampToValueAtTime(0.0001, sec);
  const out = fade, beat = 60 / bpm, bars = Math.ceil(sec / (beat * 4)) + 1, prog = PROG[style] || PROG.pop;
  for (let bar = 0; bar < bars; bar++) {
    const t0 = bar * beat * 4; if (t0 >= sec) break;
    const chord = prog[bar % prog.length], intro = bar === 0;
    if (style === 'pop') {
      for (let b = 0; b < 4; b++) { const t = t0 + b * beat; if (!intro || b >= 2) I.kick(ctx, t, out); if (b % 2) I.clap(ctx, t, out, 0.9); for (const h of [0, 0.5]) I.hat(ctx, t + h * beat, out, h ? 0.9 : 0.5); I.bass(ctx, t, out, midi(chord[0] - 24), beat * 0.9); }
      for (let s = 0; s < 8; s++) I.pluck(ctx, t0 + s * beat / 2, out, chord[s % chord.length] + 12, 0.8);
      I.pad(ctx, t0, out, chord, beat * 4, 0.7);
    } else if (style === 'lofi') {
      const sw = beat * 0.08;
      for (let b = 0; b < 4; b++) { const t = t0 + b * beat; if (b === 0 || b === 2.5) I.kick(ctx, t, out, 0.8); if (b === 2) I.kick(ctx, t + beat / 2, out, 0.6); if (b % 2) I.snare(ctx, t, out, 0.55); I.hat(ctx, t, out, 0.35); I.hat(ctx, t + beat / 2 + sw, out, 0.25); }
      I.pad(ctx, t0, out, chord, beat * 4, 0.9, 900); I.bass(ctx, t0, out, midi(chord[0] - 24), beat * 2); I.bass(ctx, t0 + beat * 2, out, midi(chord[0] - 24), beat * 1.8);
      for (let s = 0; s < 4; s++) if ((bar + s) % 3) I.piano(ctx, t0 + s * beat + sw, out, chord[(s + bar) % chord.length] + 12, 0.45, 1.2);
    } else if (style === 'cinematic') {
      I.pad(ctx, t0, out, [...chord, chord[0] - 12], beat * 4, 1.1, 1600); I.bass(ctx, t0, out, midi(chord[0] - 24), beat * 4, 0.8);
      if (!intro) { I.taiko(ctx, t0, out); I.taiko(ctx, t0 + beat * 2.5, out, 0.7); I.taiko(ctx, t0 + beat * 3, out, 0.8); }
      for (let s = 0; s < 4; s++) I.piano(ctx, t0 + s * beat, out, chord[s % 3] + 12, 0.35, 1.4);
    } else if (style === 'piano') {
      for (let s = 0; s < 8; s++) I.piano(ctx, t0 + s * beat / 2, out, (s === 0 ? chord[0] - 12 : chord[s % 3] + (s > 3 ? 12 : 0)), s === 0 ? 0.8 : 0.5, 1.8);
      I.pad(ctx, t0, out, chord, beat * 4, 0.35, 800);
    } else if (style === 'sports') {
      for (let b = 0; b < 4; b++) { const t = t0 + b * beat; I.kick(ctx, t, out); if (b % 2) { I.snare(ctx, t, out); I.clap(ctx, t, out, 0.7); } for (let q = 0; q < 4; q++) I.hat(ctx, t + q * beat / 4, out, q % 2 ? 0.4 : 0.7); for (const e of [0, 0.5]) I.bass(ctx, t + e * beat, out, midi(chord[0] - 24), beat * 0.42, 0.9); }
      I.pad(ctx, t0, out, chord, beat * 4, 0.8, 2200);
      if (bar % 4 === 3) { const n = noise(ctx), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(400, t0); bp.frequency.exponentialRampToValueAtTime(6000, t0 + beat * 4); const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + beat * 4); n.connect(bp).connect(g).connect(out); n.start(t0); n.stop(t0 + beat * 4); }
    } else if (style === 'dhol') {
      const step = beat / 2, pat = ['D', '', 't', 'D', '', 't', 'D', 't'];
      for (let s = 0; s < 8; s++) { const t = t0 + s * step; if (pat[s] === 'D') I.dagga(ctx, t, out, intro && s < 4 ? 0.6 : 1); if (pat[s] === 't') I.tilli(ctx, t, out); I.hat(ctx, t + step / 2, out, 0.35); }
      if (!intro) { I.clap(ctx, t0 + beat, out, 0.5); I.clap(ctx, t0 + beat * 3, out, 0.5); }
      I.pad(ctx, t0, out, [chord[0], chord[1]], beat * 4, 0.45, 900);
      for (let s = 0; s < 4; s++) I.pluck(ctx, t0 + s * beat + (s % 2 ? beat / 2 : 0), out, [74, 76, 74, 69][s], 0.7);
    }
  }
  return normalize(await ctx.startRendering());
}
export async function makeSfx(kind) {
  const d = { whoosh: 0.8, swoosh: 0.5, pop: 0.18, riser: 2.2, impact: 1.4, click: 0.06, shutter: 0.25, ding: 1.4 }[kind] || 0.5;
  const ctx = new OfflineAudioContext(2, Math.ceil(d * SR), SR);
  const out = ctx.createGain(); out.connect(ctx.destination);
  if (kind === 'whoosh' || kind === 'swoosh') {
    const n = noise(ctx), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
    const [a, b] = kind === 'whoosh' ? [300, 3500] : [4000, 600];
    bp.frequency.setValueAtTime(a, 0); bp.frequency.exponentialRampToValueAtTime(b, d * 0.8);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 0); g.gain.exponentialRampToValueAtTime(0.9, d * 0.45); g.gain.exponentialRampToValueAtTime(0.0001, d);
    n.connect(bp).connect(g).connect(out); n.start(0); n.stop(d);
  } else if (kind === 'pop') { const o = ctx.createOscillator(); o.frequency.setValueAtTime(500, 0); o.frequency.exponentialRampToValueAtTime(1100, 0.06); const g = env(ctx, 0, 0.002, 0.14, 0.8); o.connect(g).connect(out); o.start(0); o.stop(d); }
  else if (kind === 'riser') { const n = noise(ctx), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(300, 0); bp.frequency.exponentialRampToValueAtTime(7000, d); const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 0); g.gain.exponentialRampToValueAtTime(0.6, d * 0.95); g.gain.linearRampToValueAtTime(0, d); n.connect(bp).connect(g).connect(out); n.start(0); n.stop(d); const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(110, 0); o.frequency.exponentialRampToValueAtTime(880, d); const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.0001, 0); g2.gain.exponentialRampToValueAtTime(0.18, d * 0.95); g2.gain.linearRampToValueAtTime(0, d); o.connect(g2).connect(out); o.start(0); o.stop(d); }
  else if (kind === 'impact') { I.taiko(ctx, 0, out, 1); I.kick(ctx, 0, out, 0.8); }
  else if (kind === 'click') { const n = noise(ctx), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2000; const g = env(ctx, 0, 0.0005, 0.03, 0.9); n.connect(hp).connect(g).connect(out); n.start(0); n.stop(d); }
  else if (kind === 'shutter') { for (const t of [0, 0.09]) { const n = noise(ctx), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 0.7; const g = env(ctx, t, 0.0008, 0.05, 0.9); n.connect(bp).connect(g).connect(out); n.start(t, t * 3); n.stop(t + 0.08); } }
  else if (kind === 'ding') { osc(ctx, 'sine', 1318.5, 0, 1.3, out, 0.5, 0.002); osc(ctx, 'sine', 2637, 0, 0.7, out, 0.15, 0.002); osc(ctx, 'sine', 3951, 0, 0.35, out, 0.05, 0.002); }
  return normalize(await ctx.startRendering(), 0.9);
}
