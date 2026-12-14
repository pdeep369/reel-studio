import test from 'node:test';
import assert from 'node:assert/strict';
import { inpaint, matchTemplate, regionAt, trackSequence } from '../../src/removal.js';

test('inpaint fills a hole in a flat image with that colour', () => {
  const w = 40, h = 30, rgba = new Uint8ClampedArray(w * h * 4), mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { rgba.set([30, 140, 220, 255], i * 4); }
  for (let y = 10; y < 20; y++) for (let x = 12; x < 28; x++) { mask[y * w + x] = 1; rgba.set([255, 0, 0, 255], (y * w + x) * 4); }
  const out = inpaint(rgba, w, h, mask);
  const o = (15 * w + 20) * 4;
  assert.ok(Math.abs(out[o] - 30) <= 2 && Math.abs(out[o + 1] - 140) <= 2 && Math.abs(out[o + 2] - 220) <= 2, `got ${out.slice(o, o + 3)}`);
  assert.equal(out[0], 30);
});

test('inpaint blends a left/right split smoothly across the hole', () => {
  const w = 20, h = 4, rgba = new Uint8ClampedArray(w * h * 4), mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = x < 10 ? 0 : 200; rgba.set([v, v, v, 255], (y * w + x) * 4); if (x >= 6 && x < 14) mask[y * w + x] = 1; }
  const out = inpaint(rgba, w, h, mask);
  const at = x => out[(2 * w + x) * 4];
  assert.ok(at(7) < at(12), 'gradient goes from dark to light');
});

test('matchTemplate finds a moved square within 1 px', () => {
  const w = 80, h = 60;
  const frame = (sx, sy) => { const g = new Uint8Array(w * h).fill(20); for (let y = sy; y < sy + 10; y++) for (let x = sx; x < sx + 10; x++) g[y * w + x] = 230; return g; };
  const a = frame(20, 15), b = frame(27, 19);
  const tw = 14, th = 14, tpl = new Uint8Array(tw * th);
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) tpl[y * tw + x] = a[(13 + y) * w + 18 + x];
  const r = matchTemplate(b, w, h, tpl, tw, th, 18, 13, 12);
  assert.ok(Math.abs(r.x - 25) <= 1 && Math.abs(r.y - 17) <= 1, JSON.stringify(r));
});

test('trackSequence follows a square moving right', () => {
  const w = 100, h = 60, frames = [];
  for (let k = 0; k < 6; k++) { const g = new Uint8Array(w * h).fill(10); const sx = 10 + k * 6; for (let y = 25; y < 35; y++) for (let x = sx; x < sx + 10; x++) g[y * w + x] = 240; frames.push({ t: k * 0.1, data: g, w, h }); }
  const track = trackSequence(frames, { cx: 15 / w, cy: 30 / h, w: 16 / w, h: 16 / h });
  assert.equal(track.length, 6);
  assert.ok(Math.abs(track[5].x * w - 45) <= 1.5, `x=${track[5].x * w}`);
  assert.ok(Math.abs(track[5].y * h - 30) <= 1.5);
});

test('regionAt interpolates tracked centre and is null outside its time range', () => {
  const r = { x: 0.5, y: 0.5, w: 0.2, h: 0.1, start: 1, end: 3, track: [{ t: 1, x: 0.2, y: 0.5 }, { t: 2, x: 0.4, y: 0.5 }] };
  assert.equal(regionAt(r, 0.5), null);
  const m = regionAt(r, 1.5);
  assert.ok(Math.abs(m.x - 0.3) < 1e-9 && m.w === 0.2);
  assert.ok(Math.abs(regionAt(r, 2.5).x - 0.4) < 1e-9);
  const s = { x: 0.5, y: 0.5, w: 0.2, h: 0.1 };
  assert.equal(regionAt(s, 99).x, 0.5);
});
