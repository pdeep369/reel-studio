import test from 'node:test';
import assert from 'node:assert/strict';
import { newProject, newClip, newOverlay, newAudioClip, clipLen, curveMean, sourceTime, speedAt, layout, duration,
  activeMain, findItem, splitAt, removeItem, duplicateItem, moveClip, setClipLen, CURVES, ASPECTS } from '../../src/model.js';

const vid = (id, d = 4) => ({ id, type: 'video', duration: d, w: 1080, h: 1920, hasAudio: true });
const img = (id) => ({ id, type: 'image', w: 1600, h: 1200 });
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} !~ ${b}`);

test('aspects and new project defaults', () => {
  assert.deepEqual(ASPECTS['9:16'], [1080, 1920]);
  const p = newProject({ name: 'X', aspect: '4:5' });
  assert.equal(p.w, 1080); assert.equal(p.h, 1350); assert.equal(p.fps, 30);
  assert.deepEqual(p.clips, []); assert.equal(p.captions.hi, '#ffd400');
});

test('clipLen: video uses (out-in)/speed, image uses dur', () => {
  const c = newClip(vid('m', 10), { in: 2, out: 8, speed: 2 });
  assert.equal(clipLen(c), 3);
  const i = newClip(img('p'), { dur: 2.5 });
  assert.equal(i.kind, 'image'); assert.equal(clipLen(i), 2.5);
});

test('curveMean of flat curve is 1', () => {
  near(curveMean([{ x: 0, y: 1 }, { x: 1, y: 1 }]), 1);
  near(curveMean([{ x: 0, y: 1 }, { x: 1, y: 3 }]), 2);
});

test('layout with 0.5 s transitions: starts 0, 3.5, 7 and duration 11', () => {
  const p = newProject({});
  for (let i = 0; i < 3; i++) p.clips.push(newClip(vid('m' + i), { tr: { type: 'fade', dur: 0.5, ease: 'inOut' } }));
  const L = layout(p);
  assert.deepEqual(L.map(x => x.start), [0, 3.5, 7]);
  near(duration(p), 11);
  assert.equal(L[1].trIn.type, 'fade'); assert.equal(L[0].trOut.dur, 0.5);
});

test('transition clamped to half of the shorter clip', () => {
  const p = newProject({});
  p.clips.push(newClip(vid('a', 4), { tr: { type: 'fade', dur: 1, ease: 'linear' } }));
  p.clips.push(newClip(vid('b', 0.6)));
  const L = layout(p);
  near(L[1].start, 4 - 0.3);
  near(L[1].trIn.dur, 0.3);
});

test('sourceTime with speed 2 at local 1 is in+2', () => {
  const c = newClip(vid('m', 10), { in: 1, out: 9, speed: 2 });
  near(sourceTime(c, 1), 3);
  assert.equal(speedAt(c, 1), 2);
});

test('hero curve: sourceTime reaches out at end and is monotonic', () => {
  const c = newClip(vid('m', 10), { in: 1, out: 9, curve: CURVES.hero });
  const L = clipLen(c);
  near(sourceTime(c, L), 9, 1e-6);
  near(sourceTime(c, 0), 1, 1e-9);
  let prev = -1;
  for (let k = 0; k <= 200; k++) { const s = sourceTime(c, (L * k) / 200); assert.ok(s >= prev - 1e-9); prev = s; }
  assert.ok(speedAt(c, L * 0.55) < speedAt(c, L * 0.1));
});

test('activeMain inside a transition returns a/b with p=0.5', () => {
  const p = newProject({});
  for (let i = 0; i < 3; i++) p.clips.push(newClip(vid('m' + i), { tr: { type: 'fade', dur: 0.5, ease: 'inOut' } }));
  const a = activeMain(p, 3.75);
  assert.equal(a.length, 2);
  assert.equal(a[0].role, 'a'); assert.equal(a[1].role, 'b');
  near(a[1].p, 0.5); near(a[0].local, 3.75); near(a[1].local, 0.25);
  const s = activeMain(p, 1);
  assert.equal(s.length, 1); assert.equal(s[0].role, 'solo');
  assert.equal(activeMain(p, 99).length, 0);
});

test('splitAt makes two clips whose lengths sum to the original', () => {
  const p = newProject({});
  const c = newClip(vid('m', 10), { in: 0, out: 10, speed: 1, curve: CURVES.montage });
  p.clips.push(c);
  const before = clipLen(c);
  const id = splitAt(p, c.id, 4);
  assert.ok(id);
  assert.equal(p.clips.length, 2);
  near(clipLen(p.clips[0]) + clipLen(p.clips[1]), before, 1e-6);
  near(p.clips[0].out, p.clips[1].in, 1e-9);
  near(clipLen(p.clips[0]), 4, 1e-6);
  assert.equal(splitAt(p, p.clips[0].id, 0.01), null);
});

test('split overlay and audio; find/remove/duplicate/move', () => {
  const p = newProject({});
  p.clips.push(newClip(vid('a')), newClip(vid('b')));
  const o = newOverlay('text', { start: 1, end: 5, text: 'Hi' });
  const au = newAudioClip({ id: 's', type: 'audio', duration: 20 }, { start: 0 });
  p.overlays.push(o); p.audio.push(au);
  assert.equal(findItem(p, o.id).kind, 'overlay');
  const o2 = splitAt(p, o.id, 3);
  assert.equal(p.overlays.length, 2); assert.equal(findItem(p, o2).item.start, 3);
  const a2 = splitAt(p, au.id, 6);
  const A = findItem(p, a2).item; assert.equal(A.in, 6); assert.equal(A.start, 6);
  const d = duplicateItem(p, p.clips[0].id);
  assert.equal(p.clips.length, 3); assert.equal(p.clips[1].id, d);
  moveClip(p, 0, 2); assert.equal(p.clips[2].media, 'a');
  removeItem(p, d); assert.equal(p.clips.length, 2);
});

test('setClipLen trims source and is clamped by source duration', () => {
  const p = newProject({});
  const c = newClip(vid('m', 5), { in: 1, out: 3 });
  p.clips.push(c);
  near(setClipLen(p, c.id, 3), 3); near(c.out, 4);
  near(setClipLen(p, c.id, 10), 4); near(c.out, 5);
  const i = newClip(img('p'), { dur: 2 }); p.clips.push(i);
  near(setClipLen(p, i.id, 7.25), 7.25);
});
