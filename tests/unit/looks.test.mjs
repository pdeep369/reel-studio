import test from 'node:test';
import assert from 'node:assert/strict';
import { FILTERS, GRADE_KEYS, mixGrade, isNeutral, autoEnhance, combineGrades } from '../../src/looks.js';

test('16 filters and the grade keys from the spec', () => {
  assert.equal(FILTERS.length, 16);
  for (const k of ['exposure', 'brightness', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temp', 'tint', 'sat', 'vib', 'sharp', 'clarity', 'fade', 'vignette', 'grain']) assert.ok(GRADE_KEYS.includes(k), k);
  assert.equal(new Set(FILTERS.map(f => f.id)).size, 16);
});

test('mixGrade with amount 0 stays neutral; amount 1 adds the filter', () => {
  const f = FILTERS.find(x => x.id === 'warm');
  assert.ok(isNeutral(mixGrade({}, f, 0)));
  assert.ok(mixGrade({}, f, 1).temp > 0);
  assert.equal(mixGrade({ temp: 90 }, f, 1).temp, 100);
});

test('combineGrades sums clip and project looks', () => {
  const g = combineGrades({ grade: { exposure: 10 }, filter: 'bw', amt: 1 }, { grade: { exposure: 5 }, filter: null, amt: 1 });
  assert.equal(g.exposure, 15); assert.equal(g.sat, -100);
});

test('autoEnhance brightens a dark image and warms a blue cast', () => {
  const w = 16, h = 16, px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set([20, 25, 60 + (i % 7), 255], i * 4);
  const g = autoEnhance(px, w, h);
  assert.ok(g.exposure > 10, 'exposure up ' + g.exposure);
  assert.ok(g.temp > 0, 'warmer ' + g.temp);
});
