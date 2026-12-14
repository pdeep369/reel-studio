import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMATS } from '../../src/formats.js';
import { buildFromFormat } from '../../src/builder.js';
import { duration, newOverlay, newAudioClip, layout } from '../../src/model.js';
import * as MF from '../../src/myformats.js';

const vid = (i, d = 12) => ({ id: 'v' + i, type: 'video', duration: d, w: 1080, h: 1920, hasAudio: true, name: `clip${i}.mp4` });
const photo = i => ({ id: 'p' + i, type: 'image', w: 1600, h: 1200, name: `p${i}.jpg` });
const song = { id: 'song1', type: 'audio', duration: 60, name: 'song.mp3' };
const brand = { name: 'Sunrise Events', handle: '@sunrise', cta: 'Follow for more', logo: 'logo1', colors: ['#f6a623', '#1e1c24'], watermark: { on: true } };

function sample() {
  const f = FORMATS.find(x => x.id === 'ss_speaker');
  const fields = Object.fromEntries(f.fields.map(x => [x.key, x.ph]));
  const p = buildFromFormat(f, { items: [vid(1), vid(2), photo(1), vid(3)], fields, length: 15, music: { type: 'file', item: song, bpm: 120, offset: 0 }, brand });
  p.overlays.push(newOverlay('video', { media: 'pip1', start: 1, end: 3 }));
  p.audio.push(newAudioClip({ id: 'voice1', duration: 4 }, { kind: 'voice', start: 2 }));
  return p;
}

test('a template keeps the style and drops the footage', () => {
  const p = sample(), tpl = MF.templateFromProject(p, { brand });
  assert.equal(tpl.slots.length, p.clips.length);
  for (const s of tpl.slots) if (s.kind !== 'card') assert.ok(!('media' in s) && !('in' in s) && !('out' in s), 'slot has no footage');
  assert.ok(tpl.slots.some(s => s.kind === 'card'), 'end card kept');
  assert.ok(tpl.overlays.some(o => o.type === 'text'), 'texts kept');
  assert.ok(!tpl.overlays.some(o => o.type === 'video'), 'picture-in-picture dropped');
  assert.ok(tpl.audio.some(a => a.media === 'song1') && !tpl.audio.some(a => a.kind === 'voice'), 'music kept, voice dropped');
  assert.deepEqual(tpl.look, p.look);
  assert.ok(Math.abs(tpl.dur - duration(p)) < 1e-6);
  assert.ok(MF.templateMedia(tpl).includes('song1'));
  assert.ok(MF.templateMedia(tpl).includes('logo1'), 'brand logo on the end card is kept');
  assert.equal(MF.slotCount(tpl), p.clips.filter(c => c.kind !== 'card').length);
});

test('new clips fill the slots in order and the length stays the same', () => {
  const p = sample(), tpl = MF.templateFromProject(p, { brand });
  const n = MF.slotCount(tpl);
  const out = MF.projectFromTemplate(tpl, [vid(7), photo(8)], { name: 'Session 4' });
  const media = out.clips.filter(c => c.kind !== 'card').map(c => c.media);
  assert.equal(media.length, n);
  assert.deepEqual(media.slice(0, 4), ['v7', 'p8', 'v7', 'p8']);
  assert.ok(Math.abs(duration(out) - tpl.dur) < 0.01, `${duration(out)} vs ${tpl.dur}`);
  assert.equal(out.name, 'Session 4');
  assert.notEqual(out.id, p.id);
  const ids = new Set([...out.clips, ...out.overlays, ...out.audio].map(x => x.id));
  for (const x of [...p.clips, ...p.overlays, ...p.audio]) assert.ok(!ids.has(x.id), 'fresh ids');
  for (const c of out.clips) if (c.kind === 'video') assert.ok(c.in >= 0 && c.out <= 12 + 1e-9 && c.out > c.in, 'window inside the clip');
  const v = out.clips.filter(c => c.media === 'v7');
  assert.ok(v[1].in >= v[0].out - 1e-6, 'the second use of a video is a later moment');
});

test('edited words replace the saved ones; an emptied text is removed', () => {
  const tpl = MF.templateFromProject(sample(), { brand });
  const tx = MF.templateTexts(tpl);
  assert.ok(tx.length >= 2);
  const out = MF.projectFromTemplate(tpl, [vid(1)], { texts: { [tx[0].id]: 'Session 4: Recipe of Success', [tx[1].id]: '   ' } });
  const texts = out.overlays.filter(o => o.type === 'text').map(o => o.text);
  assert.ok(texts.includes('Session 4: Recipe of Success'));
  assert.ok(!texts.includes(tx[1].text), 'emptied text removed');
  assert.equal(texts.length, tx.length - 1);
});

test('more clips than slots: the extra ones are left out; no clips at all: cards hold the places', () => {
  const tpl = MF.templateFromProject(sample(), { brand }), n = MF.slotCount(tpl);
  const many = Array.from({ length: n + 3 }, (_, i) => vid(i));
  assert.equal(MF.projectFromTemplate(tpl, many).clips.filter(c => c.kind === 'video').length, n);
  const none = MF.projectFromTemplate(tpl, []);
  assert.ok(none.clips.every(c => c.kind === 'card'));
  assert.ok(Math.abs(duration(none) - tpl.dur) < 0.01);
});

test('a short video is slowed to fill its slot rather than leaving a gap', () => {
  const tpl = MF.templateFromProject(sample(), { brand });
  const out = MF.projectFromTemplate(tpl, [vid(1, 0.8)]);
  assert.ok(Math.abs(duration(out) - tpl.dur) < 0.05, `${duration(out)} vs ${tpl.dur}`);
  assert.equal(layout(out).length, tpl.slots.length);
});
