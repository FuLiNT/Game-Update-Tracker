'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { createHandlers } = require('../src/main/handlers');
const { sanitize } = require('../src/main/store');

function memoryStore() {
  let saved = JSON.stringify(sanitize(null));
  return { load: () => sanitize(JSON.parse(saved)), save: (data) => { saved = JSON.stringify(data); } };
}

// A pretend Steam: `patches[appId]` is a list of days, `down` is the ids that answer 500.
function setup({ installed = [], patches = {}, down = new Set() } = {}) {
  const opened = [];
  const world = { day: 10, patches, down, installed, hold: null };
  const fetchFn = async (raw) => {
    const url = new URL(raw);
    if (world.hold) await world.hold;
    if (url.pathname.includes('storesearch')) {
      return { ok: true, status: 200, json: async () => ({ items: [{ type: 'app', id: 7, name: 'Seven', tiny_image: '' }] }) };
    }
    if (url.pathname.includes('appdetails')) {
      const id = url.searchParams.get('appids');
      return { ok: true, status: 200, json: async () => ({ [id]: { success: true, data: { name: `Game ${id}` } } }) };
    }
    const id = Number(url.searchParams.get('appid'));
    if (world.down.has(id)) return { ok: false, status: 500, json: async () => ({}) };
    const newsitems = url.searchParams.get('tags') ? (world.patches[id] || []).map((day) => ({
      gid: `${id}-${day}`, title: 't', url: 'https://store.steampowered.com/news/1', contents: '', date: Date.UTC(2026, 0, day) / 1000,
    })) : [];
    return { ok: true, status: 200, json: async () => ({ appnews: { newsitems } }) };
  };
  const handlers = createHandlers({
    store: memoryStore(),
    fetchFn,
    now: () => new Date(Date.UTC(2026, 0, world.day)),
    openExternal: async (url) => opened.push(url),
    findInstalled: () => world.installed,
  });
  return { handlers, world, opened };
}

test('search marks tracked games and reads store links', async () => {
  const { handlers } = setup();
  await handlers.addGame({ appId: 7, name: 'Seven' });
  assert.deepStrictEqual((await handlers.search('sev')).map((r) => [r.appId, r.tracked]), [[7, true]]);
  const byLink = await handlers.search('https://store.steampowered.com/app/99/x/');
  assert.deepStrictEqual(byLink, [{ appId: 99, name: 'Game 99', image: '', tracked: false }]);
  assert.deepStrictEqual(await handlers.search('  '), []);
});

test('addGame fetches patches once and ignores duplicates and junk', async () => {
  const { handlers } = setup({ patches: { 7: [5] } });
  await handlers.addGame({ appId: 7, name: 'Seven' });
  await handlers.addGame({ appId: 7, name: 'Seven' });
  await handlers.addGame({ appId: 'x', name: 'Junk' });
  const data = await handlers.getState();
  assert.strictEqual(data.games.length, 1);
  assert.strictEqual(data.games[0].patches.length, 1);
  assert.strictEqual(data.games[0].isNew, false);
});

test('a later patch is flagged, reported once, and cleared by markSeen', async () => {
  const { handlers, world } = setup({ patches: { 7: [5] } });
  await handlers.addGame({ appId: 7, name: 'Seven' });
  world.day = 20;
  world.patches[7] = [15, 5];
  const first = await handlers.refreshAll();
  assert.deepStrictEqual(first.fresh, ['Seven']);
  assert.strictEqual(first.data.games[0].isNew, true);
  assert.deepStrictEqual((await handlers.refreshAll()).fresh, []);
  assert.strictEqual((await handlers.markSeen(7)).games[0].isNew, false);
});

test('one failing game keeps its old data and does not stop the others', async () => {
  const { handlers, world } = setup({ patches: { 1: [5], 2: [5] } });
  await handlers.addGame({ appId: 1, name: 'A' });
  await handlers.addGame({ appId: 2, name: 'B' });
  world.down.add(1);
  world.patches[2] = [9, 5];
  const { data } = await handlers.refreshAll();
  assert.strictEqual(data.games[0].patches.length, 1);
  assert.match(data.games[0].error, /500/);
  assert.strictEqual(data.games[1].patches.length, 2);
});

test('a game removed during a refresh stays removed', async () => {
  const { handlers, world } = setup({ patches: { 1: [5] } });
  await handlers.addGame({ appId: 1, name: 'A' });
  let release;
  world.hold = new Promise((resolve) => { release = resolve; });
  const refreshing = handlers.refreshAll();
  await handlers.removeGame(1);
  release();
  assert.deepStrictEqual((await refreshing).data.games, []);
});

test('importInstalled adds missing games and records the installed build', async () => {
  const installed = [{ appId: 3, name: 'Three', buildId: '9', updatedAt: '2026-01-02T00:00:00.000Z' }];
  const { handlers } = setup({ installed });
  const first = await handlers.importInstalled();
  assert.strictEqual(first.added, 1);
  assert.deepStrictEqual(first.data.games[0].installed, { buildId: '9', updatedAt: '2026-01-02T00:00:00.000Z' });
  assert.strictEqual((await handlers.importInstalled()).added, 0);
});

test('importInstalled says when Steam is not there', async () => {
  const { handlers, world } = setup();
  world.installed = null;
  assert.deepStrictEqual(await handlers.importInstalled(), { error: 'NO_STEAM' });
});

test('openUrl only opens Steam pages over https', async () => {
  const { handlers, opened } = setup();
  for (const url of ['https://store.steampowered.com/app/1', 'https://steamstore-a.akamaihd.net/news/x']) await handlers.openUrl(url);
  for (const url of ['https://evil.example/', 'http://store.steampowered.com/', 'https://store.steampowered.com.evil.example/', 'file:///c:/x', 'junk', 5]) await handlers.openUrl(url);
  assert.strictEqual(opened.length, 2);
});

test('a backup restores games and refuses other files', async () => {
  const { handlers } = setup();
  await handlers.addGame({ appId: 7, name: 'Seven' });
  const backup = await handlers.exportBackup();
  await handlers.removeGame(7);
  assert.deepStrictEqual(await handlers.importBackup('{"a":1}'), { error: 'BAD_FILE' });
  assert.deepStrictEqual(await handlers.importBackup('nope'), { error: 'BAD_FILE' });
  assert.strictEqual((await handlers.importBackup(backup)).data.games[0].name, 'Seven');
});

test('saveSettings changes only valid settings', async () => {
  const { handlers } = setup();
  const data = await handlers.saveSettings({ language: 'tr', theme: 'nope' });
  assert.strictEqual(data.settings.language, 'tr');
  assert.strictEqual(data.settings.theme, 'system');
});

test('an imported game without a store picture falls back to the usual address', async () => {
  const { handlers } = setup({ installed: [{ appId: 3, name: 'Three', buildId: '9', updatedAt: '' }] });
  const { data } = await handlers.importInstalled();
  assert.match(data.games[0].image, /apps\/3\/header\.jpg$/);
});
