'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseNotes, freshness, stats } = require('../src/shared/insights');
const { createStore } = require('../src/main/store');
const { createHandlers } = require('../src/main/handlers');

const NOW = Date.UTC(2026, 5, 1);
const ago = (days) => new Date(NOW - days * 86400000).toISOString();

test('notes are split into headings, bullets and paragraphs', () => {
  assert.deepStrictEqual(parseNotes('## Balance\n- One\n• Two\nBug fixes:\nText here'), [
    { type: 'h', text: 'Balance' }, { type: 'li', text: 'One' }, { type: 'li', text: 'Two' },
    { type: 'h', text: 'Bug fixes' }, { type: 'p', text: 'Text here' },
  ]);
  assert.deepStrictEqual(parseNotes(''), []);
});

test('freshness runs from 1 today to 0 after two months', () => {
  assert.strictEqual(freshness(ago(0), NOW), 1);
  assert.strictEqual(freshness(ago(30), NOW), 0.5);
  assert.strictEqual(freshness(ago(90), NOW), 0);
  assert.strictEqual(freshness('', NOW), 0);
});

test('stats rank launchers, busy games and quiet games', () => {
  const game = (name, source, ...days) => ({ name, source, patches: days.map((d) => ({ date: ago(d) })) });
  const out = stats([game('A', 'steam', 1, 2, 200), game('B', 'gog', 100), game('C', 'steam', 40), game('D', 'riot')], NOW);
  assert.deepStrictEqual(out.bySource, [['steam', 3]]);
  assert.deepStrictEqual(out.busiest, [['A', 2], ['C', 1]]);
  assert.deepStrictEqual(out.quiet, [['B', 100], ['C', 40], ['A', 1]]);
});

function setup(installed) {
  const opened = [];
  const store = createStore(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gut-')), 'data.json'));
  const fetchFn = async () => ({ ok: true, status: 200, json: async () => ({ appnews: { newsitems: [] } }), text: async () => '' });
  const handlers = createHandlers({ store, fetchFn, now: () => new Date(NOW), openExternal: async (u) => opened.push(u), findInstalled: () => installed });
  return { handlers, opened, store };
}

test('only an installed Steam or Epic game can be started, by an address built here', async () => {
  const installed = [
    { id: 'steam:7', source: 'steam', name: 'Seven', version: '1', updatedAt: '' },
    { id: 'epic:Ab_1', source: 'epic', name: 'Ep', version: '1', updatedAt: '' },
  ];
  const { handlers, opened } = setup(installed);
  const { data } = await handlers.importInstalled();
  assert.deepStrictEqual(data.games.map((g) => g.canPlay), [true, true]);
  for (const id of ['steam:7', 'epic:Ab_1', 'steam:999', 'file:///x']) await handlers.play(id);
  assert.deepStrictEqual(opened, ['steam://rungameid/7', 'com.epicgames.launcher://apps/Ab_1?action=launch&silent=true']);
});

test('a removed game can be put back where it was', async () => {
  const { handlers } = setup(null);
  await handlers.addGame({ id: 'steam:1', name: 'One', image: 'https://x/1' });
  let data = await handlers.addGame({ id: 'steam:2', name: 'Two', image: 'https://x/2' });
  const removed = data.games[0];
  await handlers.removeGame(removed.id);
  data = await handlers.restoreGame(removed, 0);
  assert.deepStrictEqual(data.games.map((g) => g.name), ['One', 'Two']);
  data = await handlers.restoreGame(removed, 0);
  assert.strictEqual(data.games.length, 2);
  data = await handlers.restoreGame({ id: 'bad:1' }, 0);
  assert.strictEqual(data.games.length, 2);
});
