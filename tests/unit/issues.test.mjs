import test from 'node:test';
import assert from 'node:assert/strict';
import { checkProject } from '../../src/issues.js';
import { newProject, newClip, newOverlay, newAudioClip } from '../../src/model.js';

const items = new Map([['v', { id: 'v', type: 'video', duration: 30, w: 1080, h: 1920, name: 'a.mp4' }], ['s', { id: 's', type: 'audio', duration: 5, name: 'song.mp3' }], ['low', { id: 'low', type: 'video', duration: 30, w: 480, h: 640, name: 'old.mp4' }]]);
const codes = p => checkProject(p, { items }).map(i => i.code);

test('empty reel is an error', () => { assert.ok(codes(newProject({})).includes('empty')); });
test('text near the bottom is flagged as unsafe', () => {
  const p = newProject({}); p.clips.push(newClip(items.get('v'), { in: 0, out: 10 }));
  p.overlays.push(newOverlay('text', { text: 'Follow us', start: 0, end: 3, y: 0.9 }));
  const i = checkProject(p, { items }).find(x => x.code === 'unsafe_text');
  assert.ok(i && i.level === 'warn' && i.id && /Follow us/.test(i.msg));
  p.overlays[0].y = 0.5; assert.ok(!codes(p).includes('unsafe_text'));
});
test('too long, too short, missing media, music short, low resolution', () => {
  const long = newProject({}); long.clips.push(newClip(items.get('v'), { in: 0, out: 30, speed: 0.15 }));
  assert.ok(codes(long).includes('too_long'));
  const short = newProject({}); short.clips.push(newClip(items.get('v'), { in: 0, out: 2 }));
  assert.ok(codes(short).includes('too_short'));
  const miss = newProject({}); miss.clips.push(newClip({ id: 'gone', type: 'video', duration: 5 }, {}));
  const m = checkProject(miss, { items }).find(x => x.code === 'missing_media'); assert.ok(m && m.level === 'error');
  const mus = newProject({}); mus.clips.push(newClip(items.get('v'), { in: 0, out: 12 })); mus.audio.push(newAudioClip(items.get('s'), {}));
  assert.ok(codes(mus).includes('music_short'));
  const low = newProject({}); low.clips.push(newClip(items.get('low'), { in: 0, out: 8 }));
  assert.ok(codes(low).includes('low_res'));
});
test('a clean 15 s reel has no errors or warnings', () => {
  const p = newProject({}); p.clips.push(newClip(items.get('v'), { in: 0, out: 15 }));
  assert.deepEqual(checkProject(p, { items }).filter(i => i.level !== 'info'), []);
});
