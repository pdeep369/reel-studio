import test from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, FORMATS } from '../../src/formats.js';
import { detectCategory, suggestFormats, buildFromFormat } from '../../src/builder.js';
import { duration } from '../../src/model.js';

const vid = (i, d = 12) => ({ id: 'v' + i, type: 'video', duration: d, w: 1080, h: 1920, hasAudio: true, name: `clip${i}.mp4` });
const FEST = ['fe_garba', 'fe_uttarayan', 'fe_diwali', 'fe_holi'];

test('festival subjects are recognised in English, Gujarati and Hindi', () => {
  for (const s of ['Navratri garba night', 'Uttarayan 2027', 'Diwali party', 'Holi with friends', 'નવરાત્રી', 'दिवाली', 'Makar Sankranti kites']) assert.equal(detectCategory(s), 'festival', s);
  assert.equal(detectCategory('Riya weds Arjun'), 'wedding');
  assert.equal(detectCategory('Annual sports day 2026'), 'sports');
});

test('the Festival category sits after Wedding and offers six formats including the four festivals', () => {
  const ids = CATEGORIES.map(c => c.id);
  assert.equal(ids.indexOf('festival'), ids.indexOf('wedding') + 1);
  assert.equal(CATEGORIES.find(c => c.id === 'festival').name, 'Festival');
  const s = suggestFormats('festival', '');
  assert.equal(s.length, 6);
  assert.equal(new Set(s.map(f => f.id)).size, 6);
  for (const id of FEST) assert.ok(s.some(f => f.id === id), id);
});

test('every festival format builds at 15 and 30 s with its title on screen', () => {
  for (const id of [...FEST, 'fe_wishes']) {
    const f = FORMATS.find(x => x.id === id);
    assert.ok(f && f.name && f.why && f.fields.length, id);
    const ph = Object.fromEntries(f.fields.map(x => [x.key, x.ph]));
    for (const length of [15, 30]) {
      const p = buildFromFormat(f, { items: [vid(1), vid(2), vid(3)], fields: ph, length, music: { type: 'original' } });
      assert.ok(Math.abs(duration(p) - length) <= 2 * 60 / f.music.bpm + 1e-6, `${id} ${length}: ${duration(p)}`);
      const texts = p.overlays.filter(o => o.type === 'text').map(o => o.text).join(' | ');
      assert.ok(texts.length > 0, `${id} has text`);
    }
  }
});

test('Uttarayan flies a kite and Diwali lights a diya', () => {
  const build = id => { const f = FORMATS.find(x => x.id === id); return buildFromFormat(f, { items: [vid(1)], fields: Object.fromEntries(f.fields.map(x => [x.key, x.ph])), length: 15, music: { type: 'original' } }); };
  assert.ok(build('fe_uttarayan').overlays.some(o => o.type === 'emoji' && o.char === '🪁'), 'kite emoji');
  assert.ok(build('fe_diwali').overlays.some(o => o.type === 'emoji' && o.char === '🪔'), 'diya emoji');
});
