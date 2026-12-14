import test from 'node:test';
import assert from 'node:assert/strict';
import { kfValue, kfSet, kfRemove } from '../../src/keyframes.js';

test('kfValue: default, clamping and linear midpoint', () => {
  assert.equal(kfValue([], 1, 7), 7);
  assert.equal(kfValue(null, 1, 7), 7);
  const k = [{ t: 0, v: 1 }, { t: 2, v: 0 }];
  assert.equal(kfValue(k, -1, 5), 1);
  assert.equal(kfValue(k, 9, 5), 0);
  assert.equal(kfValue(k, 1, 5), 0.5);
});

test('kfSet inserts sorted and replaces near-equal times; kfRemove deletes nearest', () => {
  let k = kfSet([], 2, 0.2);
  k = kfSet(k, 1, 0.1);
  k = kfSet(k, 3, 0.3);
  assert.deepEqual(k.map(x => x.t), [1, 2, 3]);
  k = kfSet(k, 2.01, 0.9);
  assert.equal(k.length, 3); assert.equal(k[1].v, 0.9);
  k = kfRemove(k, 2.03);
  assert.deepEqual(k.map(x => x.t), [1, 3]);
  assert.equal(kfRemove(k, 2).length, 2);
});

test('hold easing keeps the earlier value', () => {
  const k = [{ t: 0, v: 1, e: 'hold' }, { t: 2, v: 0 }];
  assert.equal(kfValue(k, 1.9, 5), 1);
});
