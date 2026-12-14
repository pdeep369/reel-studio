import test from 'node:test';
import assert from 'node:assert/strict';
import { fft, wsola, resample, pitchShift, denoise, detectBeats, rmsEnvelope } from '../../src/dsp.js';

const SR = 48000;
const sine = (f, sec, amp = 0.5, sr = SR) => Float32Array.from({ length: Math.round(sec * sr) }, (_, i) => amp * Math.sin(2 * Math.PI * f * i / sr));
const zcFreq = (x, sr = SR) => { let z = 0; const a = Math.floor(x.length * 0.1), b = Math.floor(x.length * 0.9); for (let i = a + 1; i < b; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) z++; return z / 2 / ((b - a) / sr); };
const rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };

test('fft of a pure tone peaks at its bin', () => {
  const n = 1024, re = new Float32Array(n), im = new Float32Array(n);
  for (let i = 0; i < n; i++) re[i] = Math.cos(2 * Math.PI * 64 * i / n);
  fft(re, im);
  let best = 0; for (let k = 1; k < n / 2; k++) if (Math.hypot(re[k], im[k]) > Math.hypot(re[best], im[best])) best = k;
  assert.equal(best, 64);
});

test('wsola at rate 2 halves length and keeps pitch', () => {
  const [out] = wsola([sine(440, 1)], 2);
  assert.ok(Math.abs(out.length - 24000) <= 480, `len ${out.length}`);
  assert.ok(Math.abs(zcFreq(out) - 440) <= 10, `freq ${zcFreq(out)}`);
});

test('wsola at rate 0.5 doubles length and keeps pitch', () => {
  const [out] = wsola([sine(300, 1)], 0.5);
  assert.ok(Math.abs(out.length - 96000) <= 1920, `len ${out.length}`);
  assert.ok(Math.abs(zcFreq(out) - 300) <= 8, `freq ${zcFreq(out)}`);
});

test('pitchShift +12 doubles frequency and keeps length', () => {
  const [out] = pitchShift([sine(300, 1)], 12);
  assert.ok(Math.abs(out.length - 48000) <= 960, `len ${out.length}`);
  assert.ok(Math.abs(zcFreq(out) - 600) <= 18, `freq ${zcFreq(out)}`);
  assert.equal(resample(new Float32Array(100), 2).length, 50);
});

test('denoise cuts noise in gaps by half or more and keeps tone bursts within 3 dB', () => {
  const sec = 4, x = new Float32Array(sec * SR);
  for (let i = 0; i < x.length; i++) { const t = i / SR, on = (t % 0.5) < 0.3; x[i] = (on ? 0.4 * Math.sin(2 * Math.PI * 330 * t) : 0) + (rnd() - 0.5) * 0.06; }
  const [y] = denoise([x], SR, 0.9);
  assert.equal(y.length, x.length);
  let gapIn = 0, gapOut = 0, onIn = 0, onOut = 0;
  for (let k = 1; k < 7; k++) {
    const g0 = Math.round((k * 0.5 + 0.34) * SR), g1 = Math.round((k * 0.5 + 0.46) * SR), o0 = Math.round((k * 0.5 + 0.06) * SR), o1 = Math.round((k * 0.5 + 0.24) * SR);
    gapIn += rms(x, g0, g1); gapOut += rms(y, g0, g1); onIn += rms(x, o0, o1); onOut += rms(y, o0, o1);
  }
  assert.ok(gapOut <= gapIn * 0.5, `gap ${gapOut / gapIn}`);
  const db = 20 * Math.log10(onOut / onIn);
  assert.ok(Math.abs(db) <= 3, `tone change ${db} dB`);
});

test('detectBeats finds 120 BPM on a click track', () => {
  const sr = 44100, sec = 12, x = new Float32Array(sec * sr);
  for (let b = 0.25; b < sec; b += 0.5) { const s = Math.round(b * sr); for (let i = 0; i < 2000 && s + i < x.length; i++) x[s + i] += Math.exp(-i / 300) * Math.sin(2 * Math.PI * 1000 * i / sr); }
  for (let i = 0; i < x.length; i++) x[i] += 0.1 * Math.sin(2 * Math.PI * 110 * i / sr);
  const r = detectBeats(x, sr);
  assert.ok(Math.abs(r.bpm - 120) <= 1, `bpm ${r.bpm}`);
  const gaps = r.beats.slice(1).map((b, i) => b - r.beats[i]);
  assert.ok(gaps.length > 15 && gaps.every(g => Math.abs(g - 0.5) <= 0.02), `gaps ${gaps.slice(0, 5)}`);
  assert.ok(Math.abs(((r.beats[0] - 0.25) % 0.5 + 0.5) % 0.5) < 0.03 || Math.abs(((r.beats[0] - 0.25) % 0.5 + 0.5) % 0.5 - 0.5) < 0.03, `phase ${r.beats[0]}`);
});

test('rmsEnvelope reports louder windows higher', () => {
  const x = new Float32Array(SR); for (let i = SR / 2; i < SR; i++) x[i] = 0.5;
  const e = rmsEnvelope(x, SR, 480);
  assert.ok(e[e.length - 2] > 0.4 && e[2] < 0.01);
});
