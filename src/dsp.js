// Pure audio DSP: FFT, WSOLA time-stretch, resampling, pitch shift, spectral noise reduction, beat tracking.
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}
export function ifft(re, im) { for (let i = 0; i < re.length; i++) im[i] = -im[i]; fft(re, im); const n = re.length; for (let i = 0; i < n; i++) { re[i] /= n; im[i] = -im[i] / n; } }
const hann = n => Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));

/** Linear-interpolation resample: factor 2 → half as many samples (and an octave up when played at the same rate). */
export function resample(ch, factor) {
  const n = Math.max(1, Math.floor(ch.length / factor)), out = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = i * factor, k = Math.floor(p), f = p - k; out[i] = (ch[k] || 0) * (1 - f) + (ch[k + 1] ?? ch[k] ?? 0) * f; }
  return out;
}
/** WSOLA time-stretch. rate 2 → twice as fast (half the length), pitch kept. */
export function wsola(channels, rate) {
  if (Math.abs(rate - 1) < 1e-4) return channels.map(c => c.slice());
  const N = 1024, Hs = N / 2, Ha = Hs * rate, tol = 256, D = 4;
  const len = channels[0].length, outLen = Math.max(1, Math.round(len / rate));
  const mono = new Float32Array(len);
  for (const c of channels) for (let i = 0; i < len; i++) mono[i] += c[i] / channels.length;
  const dec = new Float32Array(Math.ceil(len / D)); for (let i = 0; i < dec.length; i++) dec[i] = mono[i * D];
  const win = hann(N), outs = channels.map(() => new Float32Array(outLen + N)), norm = new Float32Array(outLen + N);
  let prev = 0;
  for (let m = 0; m * Hs < outLen; m++) {
    const nominal = Math.round(m * Ha);
    let pos = nominal;
    if (m > 0) {
      const tpl = prev + Hs;
      let best = -Infinity, bk = 0;
      const tl = N / D;
      for (let k = -tol; k <= tol; k += D) {
        const c = nominal + k; if (c < 0 || c + N >= len) continue;
        let s = 0; const a = (tpl / D) | 0, b = (c / D) | 0;
        for (let i = 0; i < tl; i++) s += (dec[a + i] || 0) * (dec[b + i] || 0);
        if (s > best) { best = s; bk = k; }
      }
      let fine = nominal + bk, fb = -Infinity;
      for (let k = -D; k <= D; k++) {
        const c = nominal + bk + k; if (c < 0 || c + N >= len) continue;
        let s = 0; for (let i = 0; i < N; i += 2) s += mono[tpl + i] * mono[c + i];
        if (s > fb) { fb = s; fine = c; }
      }
      pos = Math.max(0, Math.min(len - 1, fine));
    }
    const o = m * Hs;
    for (let ci = 0; ci < channels.length; ci++) { const src = channels[ci], dst = outs[ci]; for (let i = 0; i < N; i++) dst[o + i] += (src[pos + i] || 0) * win[i]; }
    for (let i = 0; i < N; i++) norm[o + i] += win[i];
    prev = pos;
  }
  return outs.map(d => { const r = new Float32Array(outLen); for (let i = 0; i < outLen; i++) r[i] = norm[i] > 1e-3 ? d[i] / norm[i] : 0; return r; });
}
export function pitchShift(channels, semis) {
  if (!semis) return channels.map(c => c.slice());
  const f = Math.pow(2, semis / 12);
  const len = channels[0].length;
  const out = wsola(channels.map(c => resample(c, f)), 1 / f);
  return out.map(c => { if (c.length === len) return c; const r = new Float32Array(len); r.set(c.subarray(0, Math.min(len, c.length))); return r; });
}

/** Spectral-gating noise reduction; noise profile from the quietest 10% of frames. amount 0..1. */
export function denoise(channels, sr, amount = 0.8) {
  const N = 2048, H = N / 4, win = hann(N), len = channels[0].length;
  const frames = Math.max(1, Math.ceil(len / H));
  return channels.map(x => {
    const spec = []; const energy = new Float32Array(frames);
    const re = new Float32Array(N), im = new Float32Array(N);
    for (let f = 0; f < frames; f++) {
      const o = f * H - N / 2;
      for (let i = 0; i < N; i++) { const k = o + i; re[i] = (k >= 0 && k < len ? x[k] : 0) * win[i]; im[i] = 0; }
      fft(re, im);
      const mag = new Float32Array(N / 2 + 1); let e = 0;
      for (let k = 0; k <= N / 2; k++) { mag[k] = Math.hypot(re[k], im[k]); e += mag[k] * mag[k]; }
      energy[f] = e; spec.push({ re: re.slice(), im: im.slice(), mag });
    }
    const order = Array.from(energy.keys()).sort((a, b) => energy[a] - energy[b]);
    const q = Math.max(1, Math.floor(frames * 0.1)), noise = new Float32Array(N / 2 + 1);
    for (let i = 0; i < q; i++) { const m = spec[order[i]].mag; for (let k = 0; k <= N / 2; k++) noise[k] += m[k] / q; }
    const floor = 1 - 0.9 * amount, over = 1.6 + 1.4 * amount, gPrev = new Float32Array(N / 2 + 1).fill(1);
    const out = new Float32Array(len + N), wsum = new Float32Array(len + N);
    for (let f = 0; f < frames; f++) {
      const s = spec[f];
      for (let k = 0; k <= N / 2; k++) {
        let g = s.mag[k] > 1e-9 ? Math.max(floor, 1 - over * noise[k] / s.mag[k]) : floor;
        g = g > gPrev[k] ? 0.6 * g + 0.4 * gPrev[k] : 0.35 * g + 0.65 * gPrev[k];
        gPrev[k] = g;
        s.re[k] *= g; s.im[k] *= g;
        if (k > 0 && k < N / 2) { s.re[N - k] = s.re[k]; s.im[N - k] = -s.im[k]; }
      }
      ifft(s.re, s.im);
      const o = f * H - N / 2;
      for (let i = 0; i < N; i++) { const k = o + i; if (k < 0 || k >= len) continue; out[k] += s.re[i] * win[i]; wsum[k] += win[i] * win[i]; }
    }
    const y = new Float32Array(len);
    for (let i = 0; i < len; i++) y[i] = wsum[i] > 1e-6 ? out[i] / wsum[i] : 0;
    return y;
  });
}

export function rmsEnvelope(mono, sr, hop = Math.round(sr / 50)) {
  const n = Math.ceil(mono.length / hop), e = new Float32Array(n);
  for (let k = 0; k < n; k++) { let s = 0; const a = k * hop, b = Math.min(mono.length, a + hop); for (let i = a; i < b; i++) s += mono[i] * mono[i]; e[k] = Math.sqrt(s / Math.max(1, b - a)); }
  return e;
}

/** Onset-autocorrelation tempo + phase, refined by regression on onset peaks. */
export function detectBeats(mono, sr) {
  const N = 1024, H = 512, fps = sr / H, win = hann(N);
  const frames = Math.max(2, Math.floor((mono.length - N) / H) + 1);
  const re = new Float32Array(N), im = new Float32Array(N);
  let prev = new Float32Array(N / 2);
  const onset = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const o = f * H;
    for (let i = 0; i < N; i++) { re[i] = (mono[o + i] || 0) * win[i]; im[i] = 0; }
    fft(re, im);
    const cur = new Float32Array(N / 2); let flux = 0;
    for (let k = 1; k < N / 2; k++) { cur[k] = Math.log1p(10 * Math.hypot(re[k], im[k])); const d = cur[k] - prev[k]; if (d > 0) flux += d; }
    onset[f] = flux; prev = cur;
  }
  const w = Math.max(1, Math.round(fps * 0.25));
  const env = new Float32Array(frames);
  for (let f = 0; f < frames; f++) { let s = 0, c = 0; for (let k = Math.max(0, f - w); k <= Math.min(frames - 1, f + w); k++) { s += onset[k]; c++; } env[f] = Math.max(0, onset[f] - s / c); }
  const minLag = Math.max(2, Math.floor(fps * 60 / 200)), maxLag = Math.min(frames - 2, Math.ceil(fps * 60 / 60));
  const ac = new Float32Array(maxLag + 2);
  for (let lag = minLag; lag <= maxLag + 1; lag++) { let s = 0; for (let f = 0; f + lag < frames; f++) s += env[f] * env[f + lag]; ac[lag] = s / (frames - lag); }
  let bestLag = minLag, best = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = 60 * fps / lag, prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.9, 2));
    const v = ac[lag] * prior; if (v > best) { best = v; bestLag = lag; }
  }
  let lag = bestLag;
  const a = ac[bestLag - 1] || 0, b = ac[bestLag], c = ac[bestLag + 1] || 0, den = a - 2 * b + c;
  if (den < 0) lag = bestLag + Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den));
  let bestPh = 0, phv = -Infinity;
  for (let ph = 0; ph < lag; ph += 0.25) { let s = 0; for (let t = ph; t < frames; t += lag) s += env[Math.round(t)] || 0; if (s > phv) { phv = s; bestPh = ph; } }
  const idx = [], times = [], rad = Math.max(1, Math.round(fps * 0.07));
  for (let k = 0, t = bestPh; t < frames; k++, t += lag) {
    const c0 = Math.round(t); let m = c0, mv = -1;
    for (let f = Math.max(0, c0 - rad); f <= Math.min(frames - 1, c0 + rad); f++) if (env[f] > mv) { mv = env[f]; m = f; }
    if (mv > 0) {
      const y0 = env[m - 1] || 0, y1 = env[m], y2 = env[m + 1] || 0, d = y0 - 2 * y1 + y2;
      const off = d < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (y0 - y2) / d)) : 0;
      idx.push(k); times.push((m + off) * H / sr + N / (2 * sr));
    }
  }
  let period = lag / fps, offset = bestPh / fps + N / (2 * sr);
  if (idx.length >= 4) {
    const n = idx.length, mx = idx.reduce((s, v) => s + v, 0) / n, my = times.reduce((s, v) => s + v, 0) / n;
    let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (idx[i] - mx) * (times[i] - my); sxx += (idx[i] - mx) ** 2; }
    if (sxx > 0) { period = sxy / sxx; offset = my - period * mx; }
  }
  const dur = mono.length / sr, beats = [];
  while (offset - period >= 0) offset -= period;
  for (let t = offset; t < dur; t += period) if (t >= 0) beats.push(t);
  return { bpm: 60 / period, beats, offset, period };
}
