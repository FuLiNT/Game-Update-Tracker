'use strict';

const test = require('node:test');
const assert = require('node:assert');
const steam = require('../src/main/sources/steam');

const reply = (body, ok = true, status = 200) => async () => ({ ok, status, json: async () => body });
const deps = (fetch) => ({ fetch });

const item = (gid, date, extra = {}) => ({
  gid, date, title: `T${gid}`, url: `https://steamstore-a.akamaihd.net/news/${gid}`,
  contents: '[p]Fixed [b]a bug[/b].[/p]', ...extra,
});

test('plainText turns BBCode and HTML into readable lines', () => {
  const out = steam.plainText('[h1]Title[/h1][list][*]one[*]two[/list][url=https://x]link[/url] <b>b</b> {STEAM_CLAN_IMAGE}/1/a.png [img]x.png[/img]&amp;');
  assert.strictEqual(out, 'Title\n• one\n• two\nlink b &');
});

test('plainText keeps bracketed text that is not a tag', () => {
  assert.strictEqual(steam.plainText('\\[Maps] and [1] stay'), '[Maps] and [1] stay');
});

test('appIdFromInput reads store and community links and plain ids', () => {
  assert.strictEqual(steam.appIdFromInput('https://store.steampowered.com/app/413150/Stardew_Valley/'), 413150);
  assert.strictEqual(steam.appIdFromInput('steamcommunity.com/app/730'), 730);
  assert.strictEqual(steam.appIdFromInput('1245620'), 1245620);
  assert.strictEqual(steam.appIdFromInput('stardew'), null);
  assert.strictEqual(steam.appIdFromInput('https://evil.example/app/730'), null);
});

test('searchGames drops soundtracks, demos and non-apps', async () => {
  const items = [
    { type: 'app', name: 'Stardew Valley', id: 413150, tiny_image: 'https://shared.akamai.steamstatic.com/a.jpg' },
    { type: 'app', name: 'Stardew Valley Soundtrack', id: 440820, tiny_image: '' },
    { type: 'app', name: 'Game Demo', id: 2, tiny_image: '' },
    { type: 'sub', name: 'Bundle', id: 3 },
  ];
  const out = await steam.searchGames('stardew', deps(reply({ items })));
  assert.deepStrictEqual(out, [{ appId: 413150, name: 'Stardew Valley', image: 'https://shared.akamai.steamstatic.com/a.jpg' }]);
});

test('fetchNews separates patch notes from other announcements, newest first', async () => {
  const urls = [];
  const fetch = async (url) => {
    urls.push(String(url));
    const patches = String(url).includes('tags=patchnotes');
    const newsitems = patches ? [item('1', 100), item('2', 200)] : [item('3', 300), item('2', 200)];
    return { ok: true, status: 200, json: async () => ({ appnews: { newsitems } }) };
  };
  const out = await steam.fetchNews(730, deps(fetch));
  assert.deepStrictEqual(out.patches.map((p) => p.id), ['2', '1']);
  assert.deepStrictEqual(out.news.map((p) => p.id), ['3']);
  assert.strictEqual(out.patches[0].date, new Date(200000).toISOString());
  assert.strictEqual(out.patches[0].text, 'Fixed a bug.');
  assert.ok(urls.every((u) => u.includes('feeds=steam_community_announcements') && u.includes('appid=730')));
});

test('fetchNews drops links that are not https', async () => {
  const out = await steam.fetchNews(1, deps(reply({ appnews: { newsitems: [item('1', 1, { url: 'file:///c:/x' })] } })));
  assert.strictEqual(out.patches[0].url, '');
});

test('fetchNews rejects on HTTP errors', async () => {
  await assert.rejects(steam.fetchNews(1, deps(reply({}, false, 500))), /500/);
});

test('appInfo reads one app and gives null for an unknown id', async () => {
  const found = await steam.appInfo(5, deps(reply({ 5: { success: true, data: { name: 'Five', header_image: 'https://x.test/h.jpg' } } })));
  assert.deepStrictEqual(found, { appId: 5, name: 'Five', image: 'https://x.test/h.jpg' });
  assert.strictEqual(await steam.appInfo(6, deps(reply({ 6: { success: false } }))), null);
});
