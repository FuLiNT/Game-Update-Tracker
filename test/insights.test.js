'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { fuzzy, weekCounts } = require('../src/shared/insights');

test('fuzzy ranks a plain match over scattered letters and rejects missing ones', () => {
  assert.ok(fuzzy('ring', 'Elden Ring') > fuzzy('ring', 'Rimworld: Ingots'));
  assert.ok(fuzzy('er', 'Elden Ring') !== null);
  assert.strictEqual(fuzzy('xyz', 'Elden Ring'), null);
  assert.strictEqual(fuzzy('', 'anything'), 0);
});

test('weekCounts buckets the last twelve weeks, oldest first', () => {
  const now = Date.UTC(2026, 5, 1);
  const ago = (days) => new Date(now - days * 86400000).toISOString();
  const counts = weekCounts([ago(1), ago(2), ago(8), ago(83), ago(85), ago(-1)], now);
  assert.strictEqual(counts.length, 12);
  assert.deepStrictEqual([counts[11], counts[10], counts[0]], [2, 1, 1]);
  assert.strictEqual(counts.reduce((a, b) => a + b), 4);
});
