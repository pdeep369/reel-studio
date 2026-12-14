import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { decodeGif } from '../../src/gif.js';

test('decodes the 3-frame test GIF with its delays and colours', () => {
  const g = decodeGif(new Uint8Array(fs.readFileSync('tests/media/out/anim.gif')));
  assert.equal(g.w, 64); assert.equal(g.h, 64);
  assert.equal(g.frames.length, 3);
  assert.deepEqual(g.frames.map(f => Math.round(f.delay * 1000)), [200, 300, 400]);
  assert.ok(Math.abs(g.dur - 0.9) < 1e-9);
  const px = (f, x, y) => Array.from(g.frames[f].rgba.slice((y * 64 + x) * 4, (y * 64 + x) * 4 + 4));
  assert.deepEqual(px(0, 10, 10), [255, 0, 0, 255]);
  assert.deepEqual(px(1, 30, 30), [0, 255, 0, 255]);
  assert.deepEqual(px(2, 63, 63), [0, 0, 255, 255]);
});

test('frameIndexAt loops over the GIF duration', async () => {
  const { frameIndexAt } = await import('../../src/gif.js');
  const g = { frames: [{ delay: 0.2 }, { delay: 0.3 }, { delay: 0.4 }], dur: 0.9 };
  assert.equal(frameIndexAt(g, 0.1), 0);
  assert.equal(frameIndexAt(g, 0.25), 1);
  assert.equal(frameIndexAt(g, 0.85), 2);
  assert.equal(frameIndexAt(g, 1.0), 0);
});

test('rejects non-GIF data', () => {
  assert.throws(() => decodeGif(new Uint8Array([1, 2, 3, 4, 5, 6, 7])), /GIF/);
});
