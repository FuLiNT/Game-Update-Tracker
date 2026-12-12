'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStore, sanitize } = require('../src/main/store');
const { createHandlers } = require('../src/main/handlers');
const { steamUserId } = require('../src/main/steamLocal');
const { searchNotes, isMinor } = require('../src/shared/insights');

const at = (day) => new Date(Date.UTC(2026, 0, day));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gut-'));

function setup({ user = '76561190000000000', installed = null } = {}) {
  const world = { day: 10, news: { 7: [['Big Update', 5]] }, wishlist: [{ appid: 8, priority: 2 }, { appid: 7, priority: 1 }] };
  const fetchFn = async (address) => {
    const url = new URL(address);
    const ok = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => body });
    if (url.hostname === 'example.com') return ok('<rss><channel><title>F</title><item><title>Feed note</title><pubDate>Fri, 02 Jan 2026 00:00:00 +0000</pubDate></item></channel></rss>');
    if (url.pathname.includes('GetWishlist')) return ok({ response: { items: world.wishlist } });
    if (url.pathname.includes('appdetails')) {
      const id = url.searchParams.get('appids');
      return ok({ [id]: { success: true, data: { type: 'game', name: `Game ${id}`, steam_appid: Number(id) } } });
    }
    if (url.pathname.includes('storesearch')) return ok({ items: [] });
    const items = url.searchParams.get('tags') ? (world.news[url.searchParams.get('appid')] || []) : [];
    return ok({ appnews: { newsitems: items.map(([title, day]) => ({ gid: title, title, url: '', contents: '', date: at(day) / 1000 })) } });
  };
  const store = createStore(path.join(tmp(), 'data.json'));
  const handlers = createHandlers({ store, fetchFn, now: () => at(world.day), openExternal: async () => {}, findInstalled: () => installed, findSteamUser: () => user });
  return { handlers, world };
}

test('small fixes are told apart from real updates by their title', () => {
  for (const title of ['Hotfix 3', 'Hotfixes: December 11', 'Version 1.8.14', '37.2.2 Patch Notes', 'Minor patch', 'Bug fixes']) assert.ok(isMinor(title), title);
  for (const title of ['The Island Update', 'Version 2.0', 'Patch 14.2', '5.02 PATCH 26.11.2026', 'Season 3']) assert.ok(!isMinor(title), title);
});

test('a game can report only real updates', async () => {
  const { handlers, world } = setup();
  await handlers.addGame({ id: 'steam:7', name: 'Seven' });
  assert.strictEqual((await handlers.toggleMajorOnly('steam:7')).games[0].majorOnly, true);
  world.day = 20;
  world.news[7] = [['Hotfix', 15], ['Big Update', 5]];
  assert.deepStrictEqual((await handlers.refreshAll()).fresh, []);
  world.day = 30;
  world.news[7] = [['Season Two', 25], ['Hotfix', 15]];
  assert.deepStrictEqual((await handlers.refreshAll()).fresh, ['Seven']);
});

test('the note source can be chosen by hand and put back', async () => {
  const { handlers } = setup({ installed: [{ id: 'ea:x', source: 'ea', name: 'X', version: '', updatedAt: '' }] });
  await handlers.importInstalled();
  let { data } = await handlers.setNoteSource('ea:x', 'https://store.steampowered.com/app/7/Seven/');
  assert.deepStrictEqual([data.games[0].noteSource, data.games[0].patches[0].title, data.games[0].page], ['steam:7', 'Big Update', 'https://store.steampowered.com/app/7/']);
  assert.strictEqual(data.games[0].isNew, false);
  assert.ok(data.games[0].image);
  ({ data } = await handlers.setNoteSource('ea:x', 'https://example.com/feed'));
  assert.deepStrictEqual(data.games[0].patches.map((p) => p.title), ['Feed note']);
  assert.strictEqual((await handlers.setNoteSource('ea:x', 'nonsense')).error, 'BAD_SOURCE');
  ({ data } = await handlers.setNoteSource('ea:x', ''));
  assert.deepStrictEqual([data.games[0].noteSource, data.games[0].patches], ['', []]);
});

test('the Steam wishlist is added in its own order', async () => {
  const { handlers } = setup();
  const result = await handlers.importWishlist();
  assert.deepStrictEqual([result.added, result.left, result.data.games.map((g) => g.name)], [2, 0, ['Game 7', 'Game 8']]);
  assert.strictEqual((await handlers.importWishlist()).added, 0);
});

test('a missing account or a private wishlist says so', async () => {
  assert.strictEqual((await setup({ user: null }).handlers.importWishlist()).error, 'NO_STEAM_USER');
  const { handlers, world } = setup();
  world.wishlist = [];
  assert.strictEqual((await handlers.importWishlist()).error, 'EMPTY_WISHLIST');
});

test('the weekly digest waits a week and names what was patched', async () => {
  const { handlers, world } = setup();
  await handlers.addGame({ id: 'steam:7', name: 'Seven' });
  assert.deepStrictEqual(await handlers.digest(), []);
  world.day = 12;
  assert.deepStrictEqual(await handlers.digest(), []);
  world.news[7] = [['Another', 16]];
  world.day = 18;
  await handlers.refreshAll();
  assert.deepStrictEqual(await handlers.digest(), ['Seven']);
  assert.deepStrictEqual(await handlers.digest(), []);
});

test('installed games are counted per launcher for the first screen', async () => {
  const { handlers } = setup({ installed: [{ id: 'ea:a', source: 'ea' }, { id: 'ea:b', source: 'ea' }, { id: 'steam:7', source: 'steam' }] });
  assert.deepStrictEqual(await handlers.foundInstalled(), { ea: 2, steam: 1 });
  assert.deepStrictEqual(await setup().handlers.foundInstalled(), {});
});

test('new fields survive the store and bad ones do not', () => {
  const clean = sanitize({ digestAt: 'x', games: [{ id: 'ea:a', noteSource: 'javascript:1', majorOnly: 'yes' }, { id: 'ea:b', noteSource: 'steam:7', majorOnly: true }] });
  assert.deepStrictEqual(clean.games.map((g) => [g.noteSource, g.majorOnly]), [['', false], ['steam:7', true]]);
  assert.strictEqual(clean.digestAt, '');
});

test('notes are searched by their words, newest first', () => {
  const item = (title, text, day) => ({ title, text, date: at(day).toISOString() });
  const games = [{ id: 'a', patches: [item('P1', 'the sword was nerfed', 1)], news: [item('Sword news', '', 3)] }];
  const found = searchNotes(games, 'SWORD');
  assert.deepStrictEqual(found.map((f) => f.item.title), ['Sword news', 'P1']);
  assert.match(found[1].snippet, /sword was nerfed/);
  assert.deepStrictEqual(searchNotes(games, 'a'), []);
});

test('the signed-in Steam account is read from its own file', () => {
  const root = tmp();
  assert.strictEqual(steamUserId(root), null);
  fs.mkdirSync(path.join(root, 'config'));
  fs.writeFileSync(path.join(root, 'config', 'loginusers.vdf'), '"users"\n{\n "76561190000000001"\n {\n  "MostRecent" "0"\n }\n "76561190000000002"\n {\n  "MostRecent" "1"\n }\n}\n');
  assert.strictEqual(steamUserId(root), '76561190000000002');
});
