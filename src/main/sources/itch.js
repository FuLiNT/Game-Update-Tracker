'use strict';

// itch.io: a game is its page address. Updates are the posts of its devlog.
const { request, https } = require('./http');
const feed = require('./feed');

const PAGE = /^https:\/\/([a-z0-9_-]+)\.itch\.io\/([a-z0-9_-]+)(?:[/?#]|$)/i;

/** The game a page or devlog address belongs to, or ''. */
function idFromUrl(address) {
  const m = String(address || '').match(PAGE);
  const id = m ? `${m[1]}.${m[2]}`.toLowerCase() : '';
  return /^\w[\w.-]{0,99}$/.test(id) ? `itch:${id}` : '';
}

function pageUrl(key) {
  const [author, slug] = key.split('.');
  return `https://${author}.itch.io/${slug}`;
}

// itch has no search without an account key, so this reads the search page.
async function search(query, deps = {}) {
  const url = new URL('https://itch.io/search');
  url.search = new URLSearchParams({ q: query });
  const html = await (await request(url, deps)).text();
  const exact = (r) => r.name.toLowerCase() === query.toLowerCase();
  const found = html.split(/(?=<div [^>]*data-game_id=)/).map((cell) => {
    const link = cell.match(/<a[^>]*class="title game_link"[^>]*href="([^"]+)"[^>]*>([^<]+)</);
    const id = link ? idFromUrl(link[1]) : '';
    const art = (cell.match(/data-lazy_src="([^"]+)"/) || [])[1];
    return id ? { id, source: 'itch', name: feed.words(link[2]), image: https(art) } : null;
  }).filter(Boolean).sort((a, b) => exact(b) - exact(a)).slice(0, 4);
  const twice = (name) => found.filter((r) => r.name === name).length > 1;
  return found.map((r) => (twice(r.name) ? { ...r, name: `${r.name} (${r.id.slice(5).split('.')[0]})` } : r));
}

async function gameInfo(key, deps = {}) {
  const data = await (await request(`${pageUrl(key)}/data.json`, deps)).json();
  return { name: String(data.title || ''), image: https(data.cover_image) };
}

async function fetchNews(key, deps = {}) {
  try {
    return await feed.fetchNews(`${pageUrl(key)}/devlog.rss`, deps);
  } catch (err) {
    if (err.status === 404) return { patches: [], news: [] }; // no devlog
    throw err;
  }
}

module.exports = { idFromUrl, pageUrl, search, gameInfo, fetchNews };
