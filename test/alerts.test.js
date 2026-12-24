// -----------------------------------------------------------------------------
// The Watcher alone: overlapping operations asked through Gladys.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Watcher } from '../src/alerts.js';

const snapshot = (state) => ({
  stacks: [{ id: 'a', name: 'a', state }],
  alerts: [],
  recent: [],
});

test('a second operation failing fast keeps the first one expected', () => {
  const watcher = new Watcher();
  watcher.apply(snapshot('running'), 0);
  watcher.expect('a', 1000);
  watcher.expect('a', 1100);
  watcher.done('a', 1100); // the second one, refused at once
  assert.deepEqual(watcher.apply(snapshot('stopped'), 2000).failed, []);
  watcher.done('a', 2500);
  assert.deepEqual(watcher.apply(snapshot('running'), 3000).failed, []);
  assert.equal(watcher.apply(snapshot('stopped'), 4000).failed.length, 1);
});

test('an expectation never read back expires', () => {
  const watcher = new Watcher({}, { expectedForMs: 100 });
  watcher.apply(snapshot('running'), 0);
  watcher.expect('a', 0);
  assert.equal(watcher.apply(snapshot('dead'), 200).failed.length, 1);
});
