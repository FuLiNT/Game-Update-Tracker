'use strict';

// The patch notes file Mojang's own launcher reads.
const { request } = require('./http');
const { plainText } = require('./steam');

const HOST = 'https://launchercontent.mojang.com';
const GAMES = { java: { name: 'Minecraft: Java Edition' } };

const pageUrl = () => '';

function search(query) {
  const needle = query.toLowerCase();
  if (needle.length < 4 || !'minecraft: java edition'.includes(needle)) return [];
  return [{ id: 'minecraft:java', source: 'minecraft', name: GAMES.java.name, image: '' }];
}

async function fetchNews(key, deps = {}) {
  const body = await (await request(`${HOST}/v2/javaPatchNotes.json`, deps)).json();
  const entries = (body.entries || [])
    .filter((e) => !Number.isNaN(Date.parse(e.date)))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const item = (e) => ({
    id: String(e.id || e.version).slice(0, 100),
    title: String(e.title || e.version),
    date: new Date(e.date).toISOString(),
    url: '',
    text: plainText(e.shortText).slice(0, 6000),
  });
  const art = entries.find((e) => e.image && String(e.image.url).startsWith('/'));
  return {
    patches: entries.filter((e) => e.type === 'release').slice(0, 10).map(item),
    news: entries.filter((e) => e.type !== 'release').slice(0, 10).map(item),
    image: art ? HOST + art.image.url : '',
  };
}

module.exports = { GAMES, search, pageUrl, fetchNews };
