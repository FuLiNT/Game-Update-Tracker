'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const itch = require('../src/main/sources/itch');
const launchers = require('../src/main/launchers');

const answer = (status, body) => ({
  fetch: async () => ({ ok: status === 200, status, text: async () => body, json: async () => JSON.parse(body) }),
});

test('a game page or devlog link names the game', () => {
  assert.strictEqual(itch.idFromUrl('https://sokpop.itch.io/stacklands'), 'itch:sokpop.stacklands');
  assert.strictEqual(itch.idFromUrl('https://Sokpop.itch.io/Stacklands/devlog/1/x'), 'itch:sokpop.stacklands');
  for (const bad of ['https://itch.io/search', 'https://sokpop.itch.io', 'https://itch.io.evil.com/a', 'http://a.itch.io/b', 'celeste']) {
    assert.strictEqual(itch.idFromUrl(bad), '', bad);
  }
  assert.strictEqual(itch.pageUrl('sokpop.stacklands'), 'https://sokpop.itch.io/stacklands');
});

test('search reads the game cells of the search page', async () => {
  const cell = (link, name, art) => `<div data-game_id="1" class="game_cell has_cover"><a class="thumb_link" href="${link}"><img data-lazy_src="${art}"/></a><div class="game_title"><a class="title game_link" href="${link}">${name}</a></div></div>`;
  // The live page puts the attributes of later cells in another order.
  const later = cell('https://a.itch.io/mod', 'One Mod', '').replace('<div data-game_id="1" class="game_cell has_cover">', '<div class="game_cell" data-game_id="2">');
  const html = later + cell('https://a.itch.io/one', 'One &amp; Two', 'https://img.itch.zone/x.png') + cell('https://elsewhere.test/x', 'Bad', '');
  assert.deepStrictEqual(await itch.search('one & two', answer(200, html)), [
    { id: 'itch:a.one', source: 'itch', name: 'One & Two', image: 'https://img.itch.zone/x.png' },
    { id: 'itch:a.mod', source: 'itch', name: 'One Mod', image: '' },
  ]);
});

test('devlog posts are the patches; a game without a devlog has none', async () => {
  const rss = '<rss><channel><item><title>Update</title><link>https://a.itch.io/one/devlog/1/update</link><pubDate>Mon, 05 Jan 2026 00:00:00 GMT</pubDate></item></channel></rss>';
  assert.deepStrictEqual((await itch.fetchNews('a.one', answer(200, rss))).patches.map((p) => p.title), ['Update']);
  assert.deepStrictEqual((await itch.fetchNews('a.one', answer(404, ''))).patches, []);
  await assert.rejects(itch.fetchNews('a.one', answer(500, '')), /500/);
});

test('the game page data gives name and picture', async () => {
  const data = JSON.stringify({ title: 'One', cover_image: 'https://img.itch.zone/x.png' });
  assert.deepStrictEqual(await itch.gameInfo('a.one', answer(200, data)), { name: 'One', image: 'https://img.itch.zone/x.png' });
});

test('installed itch games are read from their receipts', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gut-'));
  assert.strictEqual(launchers.itch(root), null);
  const dir = path.join(root, 'itch', 'apps', 'one', '.itch');
  fs.mkdirSync(dir, { recursive: true });
  const receipt = { game: { title: 'One', url: 'https://a.itch.io/one' }, build: { userVersion: '1.2', updatedAt: '2026-01-05T00:00:00Z' } };
  fs.writeFileSync(path.join(dir, 'receipt.json.gz'), zlib.gzipSync(JSON.stringify(receipt)));
  fs.mkdirSync(path.join(root, 'itch', 'apps', 'broken'));
  assert.deepStrictEqual(launchers.itch(root), [
    { id: 'itch:a.one', source: 'itch', name: 'One', version: '1.2', updatedAt: '2026-01-05T00:00:00Z' },
  ]);
});

test('games with the same name are told apart by their author', async () => {
  const cell = (link) => `<div data-game_id="1"><a class="title game_link" href="${link}">Hike</a></div>`;
  const found = await itch.search('hike', answer(200, cell('https://a.itch.io/hike') + cell('https://b.itch.io/hike')));
  assert.deepStrictEqual(found.map((r) => r.name), ['Hike (a)', 'Hike (b)']);
});
