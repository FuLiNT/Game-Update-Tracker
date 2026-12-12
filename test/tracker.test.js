'use strict';

const test = require('node:test');
const assert = require('node:assert');
const tracker = require('../src/main/tracker');

const at = (day) => new Date(Date.UTC(2026, 0, day));
const patch = (id, day) => ({ id, title: id, url: '', date: at(day).toISOString(), text: '' });
const added = () => tracker.newGame({ id: 'steam:1', source: 'steam', appId: 1, name: 'One', image: '' }, at(10));

test('patches that existed when a game was added are not new', () => {
  const game = tracker.applyNews(added(), { patches: [patch('a', 5)], news: [] }, at(10));
  assert.strictEqual(tracker.isNew(game), false);
});

test('a later patch is new until the game is marked seen', () => {
  const game = tracker.applyNews(added(), { patches: [patch('b', 12)], news: [] }, at(13));
  assert.strictEqual(tracker.isNew(game), true);
  assert.strictEqual(tracker.isNew(tracker.markSeen(game, at(14))), false);
});

test('announcements alone are never an update', () => {
  const game = tracker.applyNews(added(), { patches: [], news: [patch('n', 20)] }, at(21));
  assert.strictEqual(tracker.isNew(game), false);
});

test('freshPatches lists only patches that appeared since the last check', () => {
  const first = tracker.applyNews(added(), { patches: [patch('b', 12)], news: [] }, at(13));
  const second = tracker.applyNews(first, { patches: [patch('c', 15), patch('b', 12)], news: [] }, at(16));
  assert.deepStrictEqual(tracker.freshPatches(added(), first), []);
  assert.deepStrictEqual(tracker.freshPatches(first, second).map((p) => p.id), ['c']);
  assert.deepStrictEqual(tracker.freshPatches(second, second), []);
});

test('a successful check clears the old error', () => {
  const game = tracker.applyNews({ ...added(), error: 'x' }, { patches: [], news: [] }, at(11));
  assert.strictEqual(game.error, '');
  assert.strictEqual(game.checkedAt, at(11).toISOString());
});

test('a changed version is new until seen', () => {
  const game = { ...added(), versionAt: at(12).toISOString() };
  assert.strictEqual(tracker.isNew(game), true);
  assert.strictEqual(tracker.isNew(tracker.markSeen(game, at(13))), false);
});

test('version announcements stand in for patch notes only when a title says so', () => {
  const news = ['Version 3.4 Update Announcement', 'New Content in Version 3.8', 'Version 3.4 Special Program', 'Merch sale', 'Client Update on Steam'].map((title, i) => ({ ...patch(String(i), 5), title }));
  const guessed = tracker.guessPatches({ patches: [], news });
  assert.deepStrictEqual(guessed.patches.map((p) => p.title), ['Version 3.4 Update Announcement', 'New Content in Version 3.8', 'Client Update on Steam']);
  assert.deepStrictEqual(guessed.news.map((p) => p.title), ['Version 3.4 Special Program', 'Merch sale']);
  assert.strictEqual(guessed.guessed, true);
  const tagged = { patches: [patch('p', 1)], news };
  assert.strictEqual(tracker.guessPatches(tagged), tagged);
});
