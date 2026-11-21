import test from 'node:test';
import assert from 'node:assert/strict';
import { createAutomaticSearch } from '../src/utils/automaticSearch.js';

function setup(initial = '') {
  let time = 0, nextId = 0;
  const timers = new Map(), queries = [];
  const search = createAutomaticSearch(value => queries.push(value), initial, {
    setTimer(callback, delay) { const id = nextId++; timers.set(id, { callback, time: time + delay }); return id; },
    clearTimer(id) { timers.delete(id); },
  });
  const tick = duration => { time += duration; for (const [id, timer] of timers) if (timer.time <= time) { timers.delete(id); timer.callback(); } };
  return { search, queries, tick };
}

test('rapid typing applies only the final trimmed query after the pause', () => {
  const { search, queries, tick } = setup();
  search.schedule('a'); tick(200); search.schedule('ad'); tick(200); search.schedule('  advisor  ');
  tick(299); assert.deepEqual(queries, []);
  tick(1); assert.deepEqual(queries, ['advisor']);
});

test('mounting with a URL query and callback rerenders do not resubmit it', () => {
  const { search, queries, tick } = setup('student');
  search.schedule('student'); tick(1000); search.schedule(' student '); tick(1000);
  assert.deepEqual(queries, []);
});

test('clearing a field automatically removes the search without waiting 300ms', () => {
  const { search, queries, tick } = setup('student');
  search.schedule(''); tick(0);
  assert.deepEqual(queries, ['']);
});

test('Enter flushes the query once and cancels its queued request', () => {
  const { search, queries, tick } = setup();
  search.schedule('course'); tick(100); search.flush('course'); tick(1000);
  assert.deepEqual(queries, ['course']);
});

test('Clear search invalidates pending typing and never reapplies it', () => {
  const { search, queries, tick } = setup('student');
  search.schedule('older pending query'); search.reset(); search.schedule(''); tick(1000);
  assert.deepEqual(queries, []);
});

test('unmount/composition cancellation prevents a delayed query from firing', () => {
  const { search, queries, tick } = setup();
  search.schedule('incomplete'); search.cancel(); tick(1000);
  assert.deepEqual(queries, []);
  search.schedule('completed text'); tick(300);
  assert.deepEqual(queries, ['completed text']);
});
