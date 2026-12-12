'use strict';

// Riot has no news API. Its own news pages carry the article list as JSON, which is read
// here; if Riot rebuilds the sites this is the part that breaks.
const { createFetchWithTimeout } = require('../fetchWithTimeout');
const { plainText } = require('./steam');

const GAMES = {
  lol: { name: 'League of Legends', short: 'lol', site: 'https://www.leagueoflegends.com' },
  valorant: { name: 'VALORANT', short: 'val', site: 'https://playvalorant.com' },
  tft: { name: 'Teamfight Tactics', short: 'tft', site: 'https://teamfighttactics.leagueoflegends.com' },
};
const LOCALES = { en: 'en-us', tr: 'tr-tr' };
// Read from the address, so it works in every language.
const PATCH = /patch-(notes|\d)/i;

const defaultFetch = createFetchWithTimeout();

const pageUrl = (key, lang) => (GAMES[key] ? `${GAMES[key].site}/${LOCALES[lang] || LOCALES.en}/news/game-updates/` : '');

function search(query) {
  const needle = query.toLowerCase();
  return Object.entries(GAMES)
    .filter(([, g]) => needle === 'riot' || g.short === needle || (needle.length >= 3 && g.name.toLowerCase().includes(needle)))
    .map(([key, g]) => ({ id: `riot:${key}`, source: 'riot', name: g.name, image: '' }));
}

function articles(html) {
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  let blades = null;
  try {
    blades = JSON.parse(match[1]).props.pageProps.page.blades;
  } catch (err) {
    // handled below
  }
  const grid = Array.isArray(blades) && blades.find((b) => Array.isArray(b.items) && b.items.length);
  if (!grid) throw new Error('Riot page has changed');
  return grid.items;
}

/** A Riot game's patch notes, other articles, and the newest article's picture. */
async function fetchNews(key, lang, deps = {}) {
  const game = GAMES[key];
  if (!game) throw new Error('Unknown Riot game');
  const res = await (deps.fetch || defaultFetch)(pageUrl(key, lang));
  if (!res.ok) throw new Error(`Riot answered ${res.status}`);
  const items = articles(await res.text())
    .map((a) => {
      const path = String((a.action && a.action.payload && a.action.payload.url) || '');
      // Videos and other sites are not articles about the game's state.
      if (!path.startsWith('/') || path.startsWith('//') || Number.isNaN(Date.parse(a.publishedAt))) return null;
      return {
        id: path.replace(/\/+$/, '').split('/').pop().slice(0, 100),
        title: String(a.title || ''),
        date: new Date(a.publishedAt).toISOString(),
        url: game.site + path,
        text: plainText(a.description && a.description.body).slice(0, 6000),
        image: String((a.media && a.media.url) || ''),
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.date.localeCompare(a.date));
  const strip = ({ image, ...item }) => item;
  return {
    patches: items.filter((i) => PATCH.test(i.id)).slice(0, 10).map(strip),
    news: items.filter((i) => !PATCH.test(i.id)).slice(0, 10).map(strip),
    image: items.length && items[0].image.startsWith('https://') ? items[0].image : '',
  };
}

module.exports = { GAMES, search, pageUrl, fetchNews };
