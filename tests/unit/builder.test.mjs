import test from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, FORMATS } from '../../src/formats.js';
import { detectCategory, suggestFormats, fillText, buildFromFormat, planLength, defaultMeta } from '../../src/builder.js';
import { bestStart } from '../../src/analyze.js';
import { layout, duration } from '../../src/model.js';

const vid = (i, d = 12) => ({ id: 'v' + i, type: 'video', duration: d, w: 1080, h: 1920, hasAudio: true, name: `clip${i}.mp4` });
const photo = i => ({ id: 'p' + i, type: 'image', w: 1600, h: 1200, name: `p${i}.jpg` });
const fmt = id => FORMATS.find(f => f.id === id);

test('detectCategory maps subjects to categories', () => {
  assert.equal(detectCategory('Annual sports day 2026'), 'sports');
  assert.equal(detectCategory('Riya weds Arjun'), 'wedding');
  assert.equal(detectCategory('Manali trip with college friends'), 'trip');
  assert.equal(detectCategory('Workshop on drones'), 'session');
  assert.equal(detectCategory('college fest night'), 'event');
  assert.equal(detectCategory('my cat'), 'other');
  assert.equal(detectCategory('Haldi ceremony'), 'wedding');
});

test('six unique formats per category and at least 30 formats overall', () => {
  assert.deepEqual(CATEGORIES.map(c => c.id), ['trip', 'event', 'wedding', 'festival', 'sports', 'session', 'other']);
  for (const c of CATEGORIES) { const s = suggestFormats(c.id, ''); assert.equal(s.length, 6, c.id); assert.equal(new Set(s.map(f => f.id)).size, 6); }
  assert.ok(FORMATS.length >= 30, `${FORMATS.length} formats`);
  for (const f of FORMATS) { assert.ok(f.name && f.why && f.segs?.length && f.music?.bpm && f.fields, f.id); }
});

test('fillText substitutes fields and returns empty when a field is blank', () => {
  assert.equal(fillText('{title} — {place}', { title: 'Trip', place: 'Manali' }), 'Trip — Manali');
  assert.equal(fillText('Day {n} at {place}', { n: '2', place: ' ' }), '');
  assert.equal(fillText('Plain', {}), 'Plain');
});

test('one photo at 15 s still makes a full reel by reusing it', () => {
  const p = buildFromFormat(fmt('trip_beat'), { items: [photo(1)], fields: { title: 'Manali 2027' }, length: 15, music: { type: 'original' } });
  assert.ok(Math.abs(duration(p) - 15) <= 0.5, `dur ${duration(p)}`);
  assert.ok(p.clips.length >= 4);
  assert.ok(p.clips.every(c => c.kind === 'image' && c.ken));
});

test('eight videos on auto lands within two beats of the format length, cuts on the beat', () => {
  const f = fmt('trip_beat'), items = Array.from({ length: 8 }, (_, i) => vid(i));
  const p = buildFromFormat(f, { items, fields: { title: 'Goa' }, length: 'auto', music: { type: 'original' } });
  const beat = 60 / f.music.bpm;
  assert.ok(Math.abs(duration(p) - f.len) <= 2 * beat + 1e-6, `dur ${duration(p)} vs ${f.len}`);
  for (const it of layout(p)) { const k = it.start / beat; assert.ok(Math.abs(k - Math.round(k)) * beat <= 0.02, `cut at ${it.start}`); }
  for (const c of p.clips) if (c.kind === 'video') { assert.ok(c.in >= 0 && c.out <= 12 + 1e-9 && c.out > c.in); }
  assert.equal(new Set(p.clips.map(c => c.media)).size, 8);
});

test('blank text field drops that overlay; filled one appears with its words', () => {
  const f = fmt('trip_beat');
  const a = buildFromFormat(f, { items: [vid(1), vid(2)], fields: { title: 'Manali', sub: '' }, length: 15, music: { type: 'original' } });
  const texts = a.overlays.filter(o => o.type === 'text').map(o => o.text);
  assert.ok(texts.includes('Manali'));
  assert.ok(!texts.some(t => t === '' || /\{/.test(t)));
});

test('brand kit adds an end card with the call to action', () => {
  const brand = { name: 'Enjoy Trips', handle: '@enjoytrips', cta: 'Follow for more', colors: ['#ff5a36', '#111111', '#ffffff'], logo: null };
  const p = buildFromFormat(fmt('ev_recap'), { items: [vid(1), vid(2), vid(3)], fields: { title: 'Fest' }, length: 15, brand, music: { type: 'original' } });
  const last = p.clips[p.clips.length - 1], L = layout(p), endStart = L[L.length - 1].start;
  assert.equal(last.kind, 'card'); assert.equal(last.label, 'End card');
  assert.ok(p.overlays.some(o => o.type === 'text' && o.text === 'Follow for more' && o.start >= endStart - 1e-6));
  assert.equal(p.meta.useBrand, true);
});

test('music item is placed from its first beat and loops when shorter than the reel', () => {
  const song = { id: 's1', type: 'audio', duration: 9, name: 'song.mp3' };
  const p = buildFromFormat(fmt('wd_journey'), { items: [vid(1), vid(2), vid(3), vid(4)], fields: { names: 'Riya & Arjun' }, length: 30, music: { type: 'file', item: song, bpm: 100, offset: 0.4 } });
  const a = p.audio[0];
  assert.equal(a.media, 's1'); assert.equal(a.in, 0.4); assert.equal(a.loop, true); assert.ok(Math.abs(a.len - duration(p)) < 1e-6);
  assert.ok(p.clips.filter(c => c.kind === 'video').every(c => c.volume === 0));
});

test('every format builds for every category with 3 clips at 15 and 30 s', () => {
  for (const f of FORMATS) for (const length of [15, 30]) {
    const p = buildFromFormat(f, { items: [vid(1, 8), photo(2), vid(3, 2)], fields: Object.fromEntries(f.fields.map(x => [x.key, x.ph || 'X'])), length, music: { type: 'original' } });
    assert.ok(Math.abs(duration(p) - length) <= 60 / f.music.bpm + 1e-6, `${f.id} ${length}: ${duration(p)}`);
    assert.ok(p.clips.length >= 2, f.id);
  }
});

test('planLength agrees with the built duration', () => {
  const f = fmt('sp_score'); const pl = planLength(f, { count: 5, length: 30 });
  const p = buildFromFormat(f, { items: [vid(1), vid(2), vid(3), vid(4), vid(5)], fields: {}, length: 30, music: { type: 'original' } });
  assert.ok(Math.abs(pl.total - duration(p)) < 1e-6);
  assert.ok(defaultMeta(f, 'Annual sports day', { title: 'Sports Day' }).hashtags.length >= 5);
});

test('bestStart picks the high-scoring part of a scan and avoids used ranges', () => {
  const t = Float32Array.from({ length: 21 }, (_, i) => i * 0.5), score = Float32Array.from(t, x => Math.exp(-((x - 6) ** 2)));
  const s = bestStart({ t, score }, 2, 0, 10);
  assert.ok(s >= 4.5 && s <= 5.5, `start ${s}`);
  const s2 = bestStart({ t, score }, 2, 0, 10, [[4.5, 7.5]]);
  assert.ok(s2 + 2 <= 4.6 || s2 >= 7.4, `avoid ${s2}`);
});

test('brand end card follows the brand kit background style', () => {
  const base = { name: 'Enjoy Trips', handle: '@enjoytrips', cta: 'Follow', colors: ['#f6a623', '#1e1c24', '#ffffff'], logo: null };
  const grad = buildFromFormat(fmt('ev_recap'), { items: [vid(1), vid(2)], fields: { title: 'Fest' }, length: 15, brand: base, music: { type: 'original' } });
  const solid = buildFromFormat(fmt('ev_recap'), { items: [vid(1), vid(2)], fields: { title: 'Fest' }, length: 15, brand: { ...base, endStyle: 'solid' }, music: { type: 'original' } });
  const endOf = p => p.clips.find(c => c.label === 'End card');
  assert.equal(endOf(grad).color2, '#f6a623');
  assert.equal(endOf(solid).color2, null);
  assert.equal(endOf(solid).color, '#1e1c24');
});
