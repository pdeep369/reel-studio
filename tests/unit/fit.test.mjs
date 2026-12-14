// Auto length fits the clips you add; chapter titles are not repeated; the end card is marked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMATS } from '../../src/formats.js';
import * as B from '../../src/builder.js';
import { duration } from '../../src/model.js';

const vid = (i, d = 12) => ({ id: 'v' + i, type: 'video', duration: d, w: 1080, h: 1920, hasAudio: true, name: `clip${i}.mp4` });
const photo = i => ({ id: 'p' + i, type: 'image', w: 1600, h: 1200, name: `p${i}.jpg` });
const fmt = id => FORMATS.find(f => f.id === id);
const CHAPTERS = ['Roka', 'Engagement', 'Haldi', 'Mehendi', 'Sangeet', 'Wedding', 'Reception'];

test('chapter titles are shown once each, in order, when a chapter spans several clips', () => {
  const items = Array.from({ length: 14 }, (_, i) => vid(i, 30));
  const p = B.buildFromFormat(fmt('wd_journey'), { items, fields: { names: 'Riya & Arjun', date: '12.02.2027' }, length: 'auto', music: { type: 'original' } });
  const shown = p.overlays.filter(o => o.type === 'text' && CHAPTERS.includes(o.text)).sort((a, b) => a.start - b.start).map(o => o.text);
  assert.deepEqual(shown, CHAPTERS);
});

test('a chapter title stays up for all the clips of its chapter', () => {
  const items = Array.from({ length: 14 }, (_, i) => vid(i, 30));
  const p = B.buildFromFormat(fmt('wd_journey'), { items, fields: { names: 'A & B' }, length: 'auto', music: { type: 'original' } });
  const roka = p.overlays.find(o => o.type === 'text' && o.text === 'Roka');
  const rokaClips = p.clips.filter(c => c.label === 'Roka').length;
  assert.ok(rokaClips >= 2, `Roka has ${rokaClips} clips`);
  assert.ok(roka.end - roka.start > 3, `Roka title lasts ${roka.end - roka.start} s`);
});

test('auto length fits a handful of clips instead of repeating photos', () => {
  const f = fmt('wd_journey'), items = [vid(1, 6), vid(2, 5), vid(3, 7), photo(1), photo(2)];
  const p = B.buildFromFormat(f, { items, fields: { names: 'Riya & Arjun' }, length: 'auto', music: { type: 'original' } });
  const uses = id => p.clips.filter(c => c.media === id).length;
  assert.equal(uses('p1'), 1, 'photo 1 used once');
  assert.equal(uses('p2'), 1, 'photo 2 used once');
  for (const v of ['v1', 'v2', 'v3']) {
    const w = p.clips.filter(c => c.media === v).map(c => [c.in, c.out]).sort((a, b) => a[0] - b[0]);
    for (let k = 1; k < w.length; k++) assert.ok(w[k][0] >= w[k - 1][1] - 1e-6, `${v} repeats the same moment ${JSON.stringify(w)}`);
  }
  assert.ok(duration(p) < f.len - 3 && duration(p) >= f.len * 0.4, `dur ${duration(p)}`);
  assert.equal(typeof B.planFor, 'function', 'planFor is exported for the setup sheet');
  assert.ok(Math.abs(B.planFor(f, { items, length: 'auto' }).total - duration(p)) < 1e-6, 'setup sheet and builder agree on the length');
});

test('a long video fills the gaps so photos are used once each', () => {
  const f = fmt('trip_beat'), items = [vid(1, 60), photo(1), photo(2), photo(3)];
  const p = B.buildFromFormat(f, { items, fields: { title: 'Goa' }, length: 'auto', music: { type: 'original' } });
  for (const id of ['p1', 'p2', 'p3']) assert.equal(p.clips.filter(c => c.media === id).length, 1, id + ' used once');
  assert.ok(Math.abs(duration(p) - f.len) <= 2 * 60 / f.music.bpm + 1e-6, `dur ${duration(p)}`);
});

test('a chosen length is kept even with few clips (guard)', () => {
  const f = fmt('wd_journey');
  const p = B.buildFromFormat(f, { items: [vid(1, 6), photo(1)], fields: {}, length: 30, music: { type: 'original' } });
  assert.ok(Math.abs(duration(p) - 30) <= 2 * 60 / f.music.bpm, `dur ${duration(p)}`);
});

test('the brand end card is marked so the watermark can stay off it', () => {
  const brand = { name: 'Sunrise Events', colors: ['#f6a623', '#1e1c24'], watermark: { on: true } };
  const p = B.buildFromFormat(fmt('trip_beat'), { items: [vid(1)], fields: {}, length: 15, music: { type: 'original' }, brand });
  assert.equal(p.clips[p.clips.length - 1].endCard, true);
});
