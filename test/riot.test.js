'use strict';

const test = require('node:test');
const assert = require('node:assert');
const riot = require('../src/main/sources/riot');

const article = (day, title, url) => ({
  title, publishedAt: `2026-01-${day}T00:00:00.000Z`, action: { payload: { url } },
  description: { body: `<p>About ${title}</p>` }, media: { url: `https://cmsassets.rgpub.io/${day}.jpg` },
});

function page(items) {
  const data = { props: { pageProps: { page: { blades: [{ type: 'riotbar' }, { type: 'articleCardGrid', items }] } } } };
  const urls = [];
  const fetch = async (url) => {
    urls.push(String(url));
    return { ok: true, status: 200, text: async () => `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></html>` };
  };
  return { fetch, urls };
}

test('fetchNews splits patch notes from other articles and skips outside links', async () => {
  const { fetch, urls } = page([
    article('03', 'Trailer', 'https://www.youtube.com/watch?v=1'),
    article('02', 'Dev update', '/en-us/news/game-updates/dev-update/'),
    article('01', 'Patch 1.1 Notes', '/en-us/news/game-updates/league-of-legends-patch-1-1-notes'),
    article('04', 'TFT patch 19.1', '/en-us/news/game-updates/teamfight-tactics-patch-19-1'),
  ]);
  const out = await riot.fetchNews('lol', 'en', { fetch });
  assert.strictEqual(urls[0], 'https://www.leagueoflegends.com/en-us/news/game-updates/');
  assert.deepStrictEqual(out.patches.map((p) => p.title), ['TFT patch 19.1', 'Patch 1.1 Notes']);
  assert.deepStrictEqual(out.news.map((p) => p.title), ['Dev update']);
  assert.deepStrictEqual(out.patches[1], {
    id: 'league-of-legends-patch-1-1-notes', title: 'Patch 1.1 Notes', date: '2026-01-01T00:00:00.000Z',
    url: 'https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-1-1-notes', text: 'About Patch 1.1 Notes',
  });
  assert.strictEqual(out.image, 'https://cmsassets.rgpub.io/04.jpg');
});

test('Turkish pages are asked for, with the same ids', async () => {
  const { fetch, urls } = page([article('01', 'VALORANT 1.0 Yama Notları', '/tr-tr/news/game-updates/valorant-patch-notes-1-0')]);
  const out = await riot.fetchNews('valorant', 'tr', { fetch });
  assert.strictEqual(urls[0], 'https://playvalorant.com/tr-tr/news/game-updates/');
  assert.strictEqual(out.patches[0].id, 'valorant-patch-notes-1-0');
});

test('fetchNews rejects an unknown game, an HTTP error and a changed page', async () => {
  await assert.rejects(riot.fetchNews('nope', 'en', {}));
  await assert.rejects(riot.fetchNews('lol', 'en', { fetch: async () => ({ ok: false, status: 503 }) }), /503/);
  await assert.rejects(riot.fetchNews('lol', 'en', { fetch: async () => ({ ok: true, text: async () => '<html></html>' }) }), /page/);
});

test('search matches Riot games by name or short name', () => {
  assert.deepStrictEqual(riot.search('valo').map((g) => g.id), ['riot:valorant']);
  assert.deepStrictEqual(riot.search('LoL').map((g) => g.id), ['riot:lol']);
  assert.deepStrictEqual(riot.search('tft').map((g) => g.id), ['riot:tft']);
  assert.deepStrictEqual(riot.search('stardew'), []);
});
