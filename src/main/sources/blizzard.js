'use strict';

// Blizzard's news site answers with JSON per game. Overwatch keeps its patch notes on a
// page of their own.
const { request, https } = require('./http');
const { plainText } = require('./steam');

const GAMES = {
  'world-of-warcraft': { name: 'World of Warcraft', short: 'wow' },
  overwatch: { name: 'Overwatch', short: 'ow' },
  'diablo-4': { name: 'Diablo IV', short: 'd4' },
  hearthstone: { name: 'Hearthstone', short: 'hs' },
  'starcraft-2': { name: 'StarCraft II', short: 'sc2' },
};
const PATCH = /patch notes|hotfix/i;
const TEST_SERVER = /\bPTR\b|early look/i;
const OVERWATCH_NOTES = 'https://overwatch.blizzard.com/en-us/news/patch-notes/';

const pageUrl = (key) => (key === 'overwatch' ? OVERWATCH_NOTES : `https://news.blizzard.com/en-us/${key}`);

function search(query) {
  const needle = query.toLowerCase();
  return Object.entries(GAMES)
    .filter(([, g]) => ['blizzard', 'battle.net', g.short].includes(needle) || (needle.length >= 3 && g.name.toLowerCase().includes(needle)))
    .map(([key, g]) => ({ id: `blizzard:${key}`, source: 'blizzard', name: g.name, image: '' }));
}

const byDate = (a, b) => b.date.localeCompare(a.date);

function overwatchPatches(html) {
  const titles = [...html.matchAll(/PatchNotes-patchTitle[^>]*>([^<]+)</g)].map((m) => plainText(m[1]));
  return titles.map((title) => {
    const when = new Date(`${title.split(/[–-]/).pop().trim()} 12:00 UTC`);
    if (Number.isNaN(when.getTime())) return null;
    return { id: `ow-${when.toISOString().slice(0, 10)}`, title, date: when.toISOString(), url: OVERWATCH_NOTES, text: '' };
  }).filter(Boolean);
}

async function fetchNews(key, deps = {}) {
  if (!GAMES[key]) throw new Error('Unknown Blizzard game');
  const body = await (await request(`https://news.blizzard.com/en-us/api/news/${key}`, deps)).json();
  const articles = ((body.feed && body.feed.contentItems) || [])
    .map((entry) => ({ id: String(entry.contentId || ''), ...entry.properties }))
    .filter((a) => !Number.isNaN(Date.parse(a.lastUpdated)));
  const items = articles.map((a) => ({
    id: a.id.slice(0, 100),
    title: String(a.title || ''),
    date: new Date(a.lastUpdated).toISOString(),
    url: https(a.newsUrl),
    text: plainText(a.summary).slice(0, 6000),
  })).sort(byDate);
  const art = articles.map((a) => String((a.staticAsset && a.staticAsset.imageUrl) || '')).find(Boolean) || '';
  const isPatch = (i) => PATCH.test(i.title) && !TEST_SERVER.test(i.title);
  let patches = items.filter(isPatch);
  if (key === 'overwatch') patches = overwatchPatches(await (await request(OVERWATCH_NOTES, deps)).text()).sort(byDate);
  return {
    patches: patches.slice(0, 10),
    news: items.filter((i) => !isPatch(i)).slice(0, 10),
    image: https(art.startsWith('//') ? `https:${art}` : art),
  };
}

module.exports = { GAMES, search, pageUrl, fetchNews };
