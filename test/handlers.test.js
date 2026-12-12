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
    if (url.hostname === 'itch.io') return { ok: true, status: 200, text: async () => '' };
    if (url.hostname === 'a.itch.io') {
      const rss = '<rss><channel><item><title>Update</title><link>https://a.itch.io/one/devlog/1</link><pubDate>Fri, 02 Jan 2026 00:00:00 +0000</pubDate></item></channel></rss>';
      return { ok: true, status: 200, text: async () => rss, json: async () => ({ title: 'One', cover_image: 'https://img.itch.zone/x.png' }) };
    }
    if (url.hostname === 'example.com') {
      const xml = '<rss><channel><title>My Feed</title><item><title>Version 2</title><link>https://example.com/2</link><pubDate>Fri, 02 Jan 2026 00:00:00 +0000</pubDate></item></channel></rss>';
      return { ok: true, status: 200, text: async () => xml };
    }
    if (url.hostname === 'news.blizzard.com') return { ok: true, status: 200, json: async () => ({ feed: { contentItems: [] } }) };
    if (url.hostname === 'catalog.gog.com') return { ok: true, status: 200, json: async () => ({ products: [] }) };
    if (url.pathname.includes('game-updates')) {
      const items = (world.riot || []).map((day) => ({
        title: `Patch ${day}`, publishedAt: new Date(Date.UTC(2026, 0, day)).toISOString(),
        action: { payload: { url: `/en-us/news/game-updates/patch-${day}-notes` } },
      }));
      const page = JSON.stringify({ props: { pageProps: { page: { blades: [{ items }] } } } });
      return { ok: true, status: 200, text: async () => `<script id="__NEXT_DATA__">${page}</script>` };
    }
    if (url.pathname.includes('storesearch')) {
      return { ok: true, status: 200, json: async () => ({ items: [{ type: 'app', id: 7, name: 'Seven', tiny_image: '' }] }) };
    }
    if (url.pathname.includes('appdetails')) {
      const id = url.searchParams.get('appids');
      return { ok: true, status: 200, json: async () => ({ [id]: { success: true, data: { name: `Game ${id}` } } }) };
    }
    const id = Number(url.searchParams.get('appid'));
    if (world.down.has(id)) return { ok: false, status: 500, json: async () => ({}) };
    if (!url.searchParams.get('tags') && world.titles && world.titles[id]) {
      const titled = world.titles[id].map((title, i) => ({ gid: `n${i}`, title, url: '', contents: '', date: Date.UTC(2026, 0, 3) / 1000 }));
      return { ok: true, status: 200, json: async () => ({ appnews: { newsitems: titled } }) };
    }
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
  await handlers.addGame({ id: 'steam:7', name: 'Seven' });
  assert.deepStrictEqual((await handlers.search('sev')).map((r) => [r.id, r.tracked]), [['steam:7', true]]);
  const byLink = await handlers.search('https://store.steampowered.com/app/99/x/');
  assert.deepStrictEqual(byLink, [{ id: 'steam:99', source: 'steam', name: 'Game 99', image: '', tracked: false }]);
  assert.deepStrictEqual(await handlers.search('  '), []);
});

test('addGame fetches patches once and ignores duplicates and junk', async () => {
  const { handlers } = setup({ patches: { 7: [5] } });
  await handlers.addGame({ id: 'steam:7', name: 'Seven' });
  await handlers.addGame({ id: 'steam:7', name: 'Seven' });
  await handlers.addGame({ id: 'riot:nope', name: 'Junk' });
  const data = await handlers.getState();
  assert.strictEqual(data.games.length, 1);
  assert.strictEqual(data.games[0].patches.length, 1);
  assert.strictEqual(data.games[0].isNew, false);
});

test('a later patch is flagged, reported once, and cleared by markSeen', async () => {
  const { handlers, world } = setup({ patches: { 7: [5] } });
  await handlers.addGame({ id: 'steam:7', name: 'Seven' });
  world.day = 20;
  world.patches[7] = [15, 5];
  const first = await handlers.refreshAll();
  assert.deepStrictEqual(first.fresh, ['Seven']);
  assert.strictEqual(first.data.games[0].isNew, true);
  assert.deepStrictEqual((await handlers.refreshAll()).fresh, []);
  assert.strictEqual((await handlers.markSeen('steam:7')).games[0].isNew, false);
});

test('one failing game keeps its old data and does not stop the others', async () => {
  const { handlers, world } = setup({ patches: { 1: [5], 2: [5] } });
  await handlers.addGame({ id: 'steam:1', name: 'A' });
  await handlers.addGame({ id: 'steam:2', name: 'B' });
  world.down.add(1);
  world.patches[2] = [9, 5];
  const { data } = await handlers.refreshAll();
  assert.strictEqual(data.games[0].patches.length, 1);
  assert.match(data.games[0].error, /500/);
  assert.strictEqual(data.games[1].patches.length, 2);
});

test('a game removed during a refresh stays removed', async () => {
  const { handlers, world } = setup({ patches: { 1: [5] } });
  await handlers.addGame({ id: 'steam:1', name: 'A' });
  let release;
  world.hold = new Promise((resolve) => { release = resolve; });
  const refreshing = handlers.refreshAll();
  await handlers.removeGame('steam:1');
  release();
  assert.deepStrictEqual((await refreshing).data.games, []);
});

test('importInstalled adds missing games and records the installed build', async () => {
  const installed = [{ id: 'steam:3', source: 'steam', name: 'Three', version: '9', updatedAt: '2026-01-02T00:00:00.000Z' }];
  const { handlers } = setup({ installed });
  const first = await handlers.importInstalled();
  assert.strictEqual(first.added, 1);
  assert.deepStrictEqual(first.data.games[0].installed, { buildId: '9', updatedAt: '2026-01-02T00:00:00.000Z' });
  assert.strictEqual((await handlers.importInstalled()).added, 0);
});

test('importInstalled says when no launcher is there', async () => {
  const { handlers, world } = setup();
  world.installed = null;
  assert.deepStrictEqual(await handlers.importInstalled(), { error: 'NO_LAUNCHERS' });
});

test('openUrl only opens Steam pages over https', async () => {
  const { handlers, opened } = setup();
  for (const url of ['https://store.steampowered.com/app/1', 'https://steamstore-a.akamaihd.net/news/x']) await handlers.openUrl(url);
  for (const url of ['https://evil.example/', 'http://store.steampowered.com/', 'https://store.steampowered.com.evil.example/', 'file:///c:/x', 'junk', 5]) await handlers.openUrl(url);
  assert.strictEqual(opened.length, 2);
});

test('a backup restores games and refuses other files', async () => {
  const { handlers } = setup();
  await handlers.addGame({ id: 'steam:7', name: 'Seven' });
  const backup = await handlers.exportBackup();
  await handlers.removeGame('steam:7');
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
  const { handlers } = setup({ installed: [{ id: 'steam:3', source: 'steam', name: 'Three', version: '9', updatedAt: '' }] });
  const { data } = await handlers.importInstalled();
  assert.match(data.games[0].image, /apps\/3\/header\.jpg$/);
});

test('a Riot game is found by name, added and checked', async () => {
  const { handlers, world } = setup();
  world.riot = [5];
  const [found] = await handlers.search('valorant');
  assert.strictEqual(found.id, 'riot:valorant');
  const data = await handlers.addGame(found);
  assert.strictEqual(data.games[0].patches.length, 1);
  assert.strictEqual(data.games[0].page, 'https://playvalorant.com/en-us/news/game-updates/');
  world.day = 20;
  world.riot = [15, 5];
  assert.deepStrictEqual((await handlers.refreshAll()).fresh, ['VALORANT']);
});

test('an Epic game counts a changed version as an update', async () => {
  const epic = { id: 'epic:abc', source: 'epic', name: 'Only On Epic', version: '1.0', updatedAt: '2026-01-02T00:00:00.000Z' };
  const { handlers, world } = setup({ installed: [epic] });
  const { data } = await handlers.importInstalled();
  assert.deepStrictEqual([data.games[0].appId, data.games[0].isNew, data.games[0].page], [0, false, '']);
  world.day = 20;
  world.installed = [{ ...epic, version: '1.1' }];
  const result = await handlers.refreshAll();
  assert.deepStrictEqual(result.fresh, ['Only On Epic']);
  assert.strictEqual(result.data.games[0].isNew, true);
  assert.deepStrictEqual((await handlers.refreshAll()).fresh, []);
});

test('an Epic game that is also on Steam takes its patch notes from there', async () => {
  const epic = { id: 'epic:x', source: 'epic', name: 'Seven', version: '1', updatedAt: '' };
  const { handlers } = setup({ installed: [epic], patches: { 7: [5] } });
  const { data } = await handlers.importInstalled();
  assert.deepStrictEqual([data.games[0].appId, data.games[0].patches.length], [7, 1]);
});

test('setOrder keeps the dragged order; games it does not name stay at the end', async () => {
  const { handlers } = setup();
  for (const id of [1, 2, 3]) await handlers.addGame({ id: `steam:${id}`, name: `G${id}` });
  const data = await handlers.setOrder(['steam:3', 'nope', 'steam:1']);
  assert.deepStrictEqual(data.games.map((g) => g.id), ['steam:3', 'steam:1', 'steam:2']);
  assert.deepStrictEqual((await handlers.setOrder('junk')).games.map((g) => g.id), ['steam:3', 'steam:1', 'steam:2']);
});

test('the chosen sort is remembered', async () => {
  const { handlers } = setup();
  assert.strictEqual((await handlers.getState()).settings.sort, 'updated');
  assert.strictEqual((await handlers.saveSettings({ sort: 'custom' })).settings.sort, 'custom');
});

test('a muted game is not reported', async () => {
  const { handlers, world } = setup({ patches: { 7: [5] } });
  await handlers.addGame({ id: 'steam:7', name: 'Seven' });
  assert.strictEqual((await handlers.toggleMute('steam:7')).games[0].muted, true);
  world.day = 20;
  world.patches[7] = [15, 5];
  const result = await handlers.refreshAll();
  assert.deepStrictEqual(result.fresh, []);
  assert.strictEqual(result.data.games[0].isNew, true);
});

test('a title-guessed update can be switched off', async () => {
  const { handlers, world } = setup();
  world.titles = { 7: ['Version 2.0 Update'] };
  await handlers.addGame({ id: 'steam:7', name: 'Seven' });
  let [game] = (await handlers.getState()).games;
  assert.deepStrictEqual([game.patches.length, game.guessed], [1, true]);
  await handlers.saveSettings({ titleFallback: false });
  [game] = (await handlers.refreshAll()).data.games;
  assert.deepStrictEqual([game.patches.length, game.guessed], [0, false]);
});

test('an https feed address can be searched, added and opened', async () => {
  const { handlers, opened } = setup();
  const [found] = await handlers.search('https://example.com/feed.xml');
  assert.match(found.id, /^rss:[0-9a-f]{12}$/);
  assert.strictEqual(found.name, 'My Feed');
  const data = await handlers.addGame(found);
  assert.deepStrictEqual(data.games[0].patches.map((p) => p.title), ['Version 2']);
  await handlers.openUrl('https://example.com/2');
  await handlers.openUrl('https://example.com/elsewhere');
  assert.deepStrictEqual(opened, ['https://example.com/2']);
});

test('the catalogued launchers can be searched and added', async () => {
  const { handlers } = setup();
  assert.strictEqual((await handlers.search('diablo'))[0].id, 'blizzard:diablo-4');
  assert.strictEqual((await handlers.search('minecraft'))[0].id, 'minecraft:java');
  const data = await handlers.addGame({ id: 'blizzard:diablo-4' });
  assert.deepStrictEqual([data.games[0].name, data.games[0].error], ['Diablo IV', '']);
});

test('installed games of other launchers take Steam notes by name', async () => {
  const ea = { id: 'ea:seven', source: 'ea', name: 'Seven', version: '', updatedAt: '' };
  const { handlers } = setup({ installed: [ea], patches: { 7: [5] } });
  const { data } = await handlers.importInstalled();
  assert.deepStrictEqual([data.games[0].appId, data.games[0].patches.length], [7, 1]);
});

test('an itch.io link is added as a game whose pages can be opened', async () => {
  const { handlers, opened } = setup();
  const [found] = await handlers.search('https://a.itch.io/one');
  assert.deepStrictEqual([found.id, found.name], ['itch:a.one', 'One']);
  const [game] = (await handlers.addGame(found)).games;
  assert.deepStrictEqual([game.page, game.error, game.patches.length], ['https://a.itch.io/one', '', 1]);
  await handlers.openUrl(game.page);
  await handlers.openUrl('https://itch.io.evil.com/x');
  assert.deepStrictEqual(opened, ['https://a.itch.io/one']);
});
