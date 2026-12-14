import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistory } from '../../src/history.js';

test('undo then redo round trip', () => {
  const h = createHistory(10);
  assert.equal(h.canUndo(), false);
  h.push('A');
  assert.equal(h.canUndo(), true);
  assert.equal(h.undo('B'), 'A');
  assert.equal(h.canRedo(), true);
  assert.equal(h.redo('A'), 'B');
  assert.equal(h.undo('B'), 'A');
  assert.equal(h.undo('A'), null);
});

test('same key within 800 ms coalesces into one undo step', () => {
  let now = 1000;
  const h = createHistory(10, () => now);
  h.push('A', 'slider');
  now += 300; h.push('A2', 'slider');
  now += 300; h.push('A3', 'slider');
  assert.equal(h.undo('B'), 'A');
  assert.equal(h.canUndo(), false);
  now += 5000; h.push('C', 'slider'); now += 900; h.push('D', 'slider');
  assert.equal(h.undo('E'), 'D');
});

test('push clears redo and limit drops oldest', () => {
  const h = createHistory(2);
  h.push('1'); h.push('2'); h.push('3');
  assert.equal(h.undo('4'), '3'); assert.equal(h.undo('3'), '2'); assert.equal(h.undo('2'), null);
  h.push('x'); assert.equal(h.canRedo(), false);
});
