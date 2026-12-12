'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStore, sanitize, DEFAULT_SETTINGS } = require('../src/main/store');

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gut-')), 'data.json');

test('a missing file gives defaults in English', () => {
  const data = createStore(tmp()).load();
  assert.strictEqual(data.settings.language, 'en');
  assert.deepStrictEqual(data.games, []);
});

test('saved data comes back', () => {
  const store = createStore(tmp());
  const data = store.load();
  data.settings.language = 'tr';
  data.games.push({ appId: 730, name: 'CS' });
  store.save(data);
  assert.strictEqual(store.load().settings.language, 'tr');
  assert.strictEqual(store.load().games[0].name, 'CS');
});

test('a damaged file is kept aside, not overwritten silently', () => {
  const file = tmp();
  fs.writeFileSync(file, '{nope');
  assert.deepStrictEqual(createStore(file).load().games, []);
  assert.strictEqual(fs.readFileSync(`${file}.bad`, 'utf8'), '{nope');
});

test('sanitize keeps only known fields and valid values', () => {
  const out = sanitize({
    evil: 1,
    settings: { language: 'xx', theme: 'midnight', checkHours: -3, extra: true, stagger: 'no' },
    games: [
      { appId: 5, name: 'Five', junk: 1, image: 'javascript:alert(1)', patches: [{ id: '1', title: 't', url: 'http://x', date: '2026-01-01T00:00:00.000Z', text: 'x', html: '<b>' }] },
      { appId: 5, name: 'Twice' },
      { appId: -1, name: 'Bad' },
      { name: 'No id' },
      null,
    ],
  });
  assert.deepStrictEqual(Object.keys(out), ['settings', 'digestAt', 'games']);
  assert.strictEqual(out.settings.language, 'en');
  assert.strictEqual(out.settings.theme, 'midnight');
  assert.strictEqual(out.settings.checkHours, DEFAULT_SETTINGS.checkHours);
  assert.strictEqual(out.settings.stagger, true);
  assert.ok(!('extra' in out.settings));
  assert.strictEqual(out.games.length, 1);
  assert.strictEqual(out.games[0].image, '');
  assert.deepStrictEqual(out.games[0].patches[0], { id: '1', title: 't', url: '', date: '2026-01-01T00:00:00.000Z', text: 'x' });
});

test('games saved before other launchers existed become Steam games', () => {
  const [game] = sanitize({ games: [{ appId: 730, name: 'CS' }] }).games;
  assert.deepStrictEqual([game.id, game.source, game.appId], ['steam:730', 'steam', 730]);
});

test('ids of other launchers are checked', () => {
  const games = ['riot:lol', 'riot:nope', 'riot:constructor', 'epic:Ab_1', 'psn:1', 'epic:../x', 'rss:abc'].map((id) => ({ id }));
  assert.deepStrictEqual(sanitize({ games }).games.map((g) => g.id), ['riot:lol', 'epic:Ab_1']);
});
