import test from 'node:test';
import assert from 'node:assert/strict';
import { lanes, snapTime, cutToBeats, spreadLines, appendMedia, tapTimes } from '../../src/edits.js';
import { newProject, newClip, layout, clipLen } from '../../src/model.js';

test('lanes stacks overlapping items and reuses free lanes', () => {
  assert.deepEqual(lanes([{ s: 0, e: 2 }, { s: 1, e: 3 }, { s: 2.5, e: 4 }, { s: 0.5, e: 1 }], x => x.s, x => x.e), [0, 1, 0, 1]);
});

test('snapTime pulls to the nearest target inside the tolerance only', () => {
  assert.deepEqual(snapTime(1.02, [1, 2], 0.05), { t: 1, hit: 1 });
  assert.deepEqual(snapTime(1.2, [1, 2], 0.05), { t: 1.2, hit: null });
});

test('cutToBeats moves every cut onto a beat', () => {
  const p = newProject();
  p.clips = [newClip(null, { dur: 1.1 }), newClip(null, { dur: 1.1 }), newClip(null, { dur: 1.1 })];
  const moved = cutToBeats(p, [0, 1, 2, 3]);
  const L = layout(p);
  assert.equal(moved, 2);
  assert.ok(Math.abs(L[1].start - 1) < 1e-9 && Math.abs(L[2].start - 2) < 1e-9);
});

test('cutToBeats never asks a video for more footage than it has', () => {
  const p = newProject();
  const v = { id: 'v', type: 'video', duration: 1.2 };
  p.clips = [newClip(v, { in: 0, out: 1.0 }), newClip(null, { dur: 2 })];
  cutToBeats(p, [0, 1.5, 3]);
  assert.ok(p.clips[0].out <= 1.2 + 1e-9);
  assert.ok(Math.abs(clipLen(p.clips[0]) - 1.0) < 1e-9, 'kept: the only beat needs 1.5 s of a 1.2 s video');
});

test('spreadLines shares the time by line length', () => {
  const out = spreadLines(['hello world', 'hi there everyone again'], 2, 6);
  assert.equal(out.length, 2);
  assert.equal(out[0].start, 2); assert.equal(out[1].end, 6);
  assert.ok(Math.abs(out[0].end - (2 + 4 * 11 / 34)) < 1e-9);
  assert.equal(out[1].start, out[0].end);
});

test('tapTimes turns taps into back-to-back lines ending at the next tap', () => {
  const out = tapTimes(['a', 'b', 'c'], [1, 2.5, 4], 6);
  assert.deepEqual(out.map(l => [l.start, l.end]), [[1, 2.5], [2.5, 4], [4, 6]]);
});

test('appendMedia adds visual clips in order and audio on a free lane', () => {
  const p = newProject();
  const ids = appendMedia(p, [{ id: 'v', type: 'video', duration: 5 }, { id: 'i', type: 'image' }, { id: 'a', type: 'audio', duration: 30 }], { at: 0 });
  assert.equal(p.clips.length, 2); assert.equal(p.audio.length, 1);
  assert.equal(clipLen(p.clips[0]), 5); assert.equal(clipLen(p.clips[1]), 3);
  assert.equal(p.audio[0].start, 0); assert.equal(ids.length, 3);
  appendMedia(p, [{ id: 'a2', type: 'audio', duration: 10 }], { at: 1 });
  assert.equal(p.audio[1].start, 1); assert.notEqual(p.audio[1].lane, p.audio[0].lane);
});
