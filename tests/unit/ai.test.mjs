import test from 'node:test';
import assert from 'node:assert/strict';
import { extractJson, parseIdeas, ideasPrompt, routeFor, segmentsFromText } from '../../src/ai.js';
import { suggestFormats } from '../../src/builder.js';

test('extractJson reads fenced json and json wrapped in prose', () => {
  assert.deepEqual(extractJson('Sure!\n```json\n{"a": 1, "b": [2]}\n```\nHope it helps'), { a: 1, b: [2] });
  assert.deepEqual(extractJson('Here you go: {"order": ["x"], "caption": "hi {there}"} thanks'), { order: ['x'], caption: 'hi {there}' });
  assert.deepEqual(extractJson('["one", "two"]'), ['one', 'two']);
  assert.throws(() => extractJson('no json here'), e => e.code === 'parse');
});

test('parseIdeas keeps valid ids, fills to six, and keeps only known fields', () => {
  const fs = suggestFormats('trip');
  const txt = JSON.stringify({ order: ['trip_dump', 'bogus', 'trip_sign'], fields: { trip_sign: { place: 'Manali', evil: 'x' }, bogus: { a: 1 } }, caption: 'Hello', hashtags: ['travel', '#Manali'] });
  const r = parseIdeas(txt, fs);
  assert.equal(r.order.length, 6);
  assert.deepEqual(r.order.slice(0, 2), ['trip_dump', 'trip_sign']);
  assert.deepEqual(r.fields.trip_sign, { place: 'Manali' });
  assert.equal(r.fields.bogus, undefined);
  assert.deepEqual(r.hashtags, ['#travel', '#Manali']);
});

test('ideasPrompt names the subject, the format ids and asks for JSON', () => {
  const p = ideasPrompt('Annual sports day', 'sports', suggestFormats('sports'));
  assert.match(p, /Annual sports day/); assert.match(p, /sp_score/); assert.match(p, /JSON/);
});

test('routeFor picks Claude in Claude, then keys, then copy-paste', () => {
  assert.equal(routeFor({ provider: 'auto', keys: {} }, { sample: {} }), 'claude');
  assert.equal(routeFor({ provider: 'auto', keys: { gemini: 'k' } }, {}), 'gemini');
  assert.equal(routeFor({ provider: 'auto', keys: {} }, {}), 'paste');
  assert.equal(routeFor({ provider: 'openai', keys: { openai: '' } }, {}), 'paste');
});

test('segmentsFromText spreads plain text over the duration in short lines', () => {
  const s = segmentsFromText('We reached the top. The view was unreal and the sunrise was perfect.', 10);
  assert.ok(s.length >= 3);
  assert.equal(s[0].start, 0); assert.ok(Math.abs(s[s.length - 1].end - 10) < 1e-9);
  assert.ok(s.every(x => x.text.split(' ').length <= 6));
});
