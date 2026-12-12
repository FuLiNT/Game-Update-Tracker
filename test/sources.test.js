'use strict';

const test = require('node:test');
const assert = require('node:assert');
const blizzard = require('../src/main/sources/blizzard');
const minecraft = require('../src/main/sources/minecraft');
const gog = require('../src/main/sources/gog');
const feed = require('../src/main/sources/feed');

const reply = (body) => ({
  fetch: async (url) => {
    const value = typeof body === 'function' ? body(String(url)) : body;
    return { ok: true, status: 200, json: async () => value, text: async () => (typeof value === 'string' ? value : JSON.stringify(value)) };
  },
});

const article = (title, day) => ({
  contentId: `id-${day}`,
  properties: {
    title, lastUpdated: `2026-01-${day}T00:00:00.000Z`, newsUrl: `https://news.blizzard.com/en-us/article/${day}`,
    summary: '<p>Short</p>', staticAsset: { imageUrl: '//bnetcmsus-a.akamaihd.net/a.png' },
  },
});

test('blizzard: patch notes and hotfixes are patches, test servers and news are not', async () => {
  const out = await blizzard.fetchNews('diablo-4', reply({ feed: { contentItems: [
    article('Diablo IV Patch Notes', '02'), article('PTR Patch Notes', '03'), article('Hotfixes: today', '04'), article('A trailer', '05'),
  ] } }));
  assert.deepStrictEqual(out.patches.map((p) => p.title), ['Hotfixes: today', 'Diablo IV Patch Notes']);
  assert.deepStrictEqual(out.news.map((p) => p.title), ['A trailer', 'PTR Patch Notes']);
  assert.strictEqual(out.image, 'https://bnetcmsus-a.akamaihd.net/a.png');
  assert.strictEqual(out.patches[1].text, 'Short');
});

test('blizzard: Overwatch patch notes come from their own page', async () => {
  const html = '<div class="PatchNotes-date">January 8, 2026</div><h3 class="PatchNotes-patchTitle">Retail Patch Notes – January 8, 2026</h3>';
  const out = await blizzard.fetchNews('overwatch', reply((url) => (url.includes('patch-notes') ? html : { feed: { contentItems: [article('Story', '02')] } })));
  assert.strictEqual(out.patches.length, 1);
  assert.strictEqual(out.patches[0].date.slice(0, 7), '2026-01');
  assert.deepStrictEqual(out.news.map((n) => n.title), ['Story']);
});

test('minecraft: releases are patches, snapshots are announcements', async () => {
  const entry = (version, type, day) => ({ id: version, version, type, title: `MC ${version}`, date: `2026-01-${day}T00:00:00.000Z`, shortText: 'x', image: { url: '/v2/images/a.jpg' } });
  const out = await minecraft.fetchNews('java', reply({ entries: [entry('1.0', 'release', '01'), entry('1.1-rc', 'snapshot', '02')] }));
  assert.deepStrictEqual([out.patches.map((p) => p.title), out.news.map((p) => p.title)], [['MC 1.0'], ['MC 1.1-rc']]);
  assert.strictEqual(out.image, 'https://launchercontent.mojang.com/v2/images/a.jpg');
});

test('gog: changelog headings become dated patches in every common date style', () => {
  const html = '<h4>Patch 2.51 Dec 8th 2026</h4><ul><li>One</li></ul><h4>5.02 PATCH 26.11.2026</h4><p>Two</p><h4>Hotfix (2 March 2026)</h4><p>Three</p><h4>Old notes</h4><p>no date</p>';
  const out = gog.parseChangelog(html);
  assert.deepStrictEqual(out.map((p) => p.date.slice(0, 10)), ['2026-12-08', '2026-11-26', '2026-03-02']);
  assert.strictEqual(out[0].text, '• One');
});

test('gog: a game without a changelog has no patches', async () => {
  assert.deepStrictEqual((await gog.fetchNews('1', reply({ changelog: null }))).patches, []);
});

const RSS = `<?xml version="1.0"?><rss><channel><title>My &amp; Game</title><link>https://example.com/</link>
<item><title><![CDATA[Version 2]]></title><link>https://example.com/2</link><pubDate>Fri, 02 Jan 2026 00:00:00 +0000</pubDate><description><![CDATA[<p>Fixes</p>]]></description></item>
<item><title>Version 1</title><link>http://example.com/1</link><pubDate>Thu, 01 Jan 2026 00:00:00 +0000</pubDate></item></channel></rss>`;

test('feed: RSS and Atom are read, only https links kept', () => {
  const rss = feed.parse(RSS);
  assert.strictEqual(rss.title, 'My & Game');
  assert.deepStrictEqual(rss.items.map((i) => [i.title, i.url, i.text]), [['Version 2', 'https://example.com/2', 'Fixes'], ['Version 1', '', '']]);
  const atom = feed.parse('<feed><title>A</title><entry><title>E</title><link rel="alternate" href="https://x.test/e"/><updated>2026-01-01T00:00:00Z</updated></entry></feed>');
  assert.deepStrictEqual([atom.items[0].url, atom.items[0].date], ['https://x.test/e', '2026-01-01T00:00:00.000Z']);
  assert.throws(() => feed.parse('<html></html>'), /feed/);
});

test('feed: only https addresses are read, and huge answers refused', async () => {
  await assert.rejects(feed.read('http://example.com/rss', reply(RSS)));
  await assert.rejects(feed.read('https://example.com/rss', reply(`<rss>${'x'.repeat(3e6)}</rss>`)), /large/);
});

test('feed: Xbox Wire articles must name the game', async () => {
  const xml = RSS.replace('Version 2', 'Forza Horizon gets cars').replace('Version 1', 'Other news');
  const out = await feed.xboxNews('Forza Horizon', reply(xml));
  assert.deepStrictEqual([out.patches, out.news.map((n) => n.title)], [[], ['Forza Horizon gets cars']]);
});

test('gog: a pack takes the changelog of the games inside it', async () => {
  const net = reply((url) => {
    if (url.includes('/v2/games/')) return { _links: { includesGames: [{ href: 'https://api.gog.com/v2/games/2?locale=en-US' }] } };
    return { changelog: url.includes('/products/2?') ? '<h4>1.1 (2026-01-05)</h4><p>Fix</p>' : null };
  });
  assert.deepStrictEqual((await gog.fetchNews('1', net)).patches.map((p) => p.title), ['1.1 (2026-01-05)']);
});

test('feed: a broken feed of unclosed entries is read in a moment', () => {
  const started = Date.now();
  assert.deepStrictEqual(feed.parse(`<rss>${'<item> '.repeat(100000)}`).items, []);
  assert.ok(Date.now() - started < 1000);
});
