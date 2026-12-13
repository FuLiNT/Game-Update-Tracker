'use strict';

// Steam's public news and store search. Neither needs a key.
const { createFetchWithTimeout } = require('../fetchWithTimeout');
const { createRateLimitedFetch } = require('../rateLimit');

const NEWS = 'https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/';
const SEARCH = 'https://store.steampowered.com/api/storesearch/';
const DETAILS = 'https://store.steampowered.com/api/appdetails';
const EXTRAS = /\b(soundtrack|demo|playtest|dedicated server|artbook|sdk)\b/i;
const TAGS = /\[\/?(?:p|b|i|u|s|h[1-6]|list|olist|url|quote|code|table|tr|td|th|hr|strike|spoiler|noparse|previewyoutube|expand|c)(?:[= ][^\]]*)?\]/gi;

const defaultFetch = createRateLimitedFetch(createFetchWithTimeout());

/** BBCode or HTML news text as plain lines, so nothing remote is ever rendered as markup. */
function plainText(raw) {
  return String(raw || '')
    .replace(/\[img[^\]]*\][\s\S]*?\[\/img\]|\[img[^\]]*\]|\{STEAM_CLAN_IMAGE\}\S*/gi, '')
    .replace(/\[previewyoutube[^\]]*\][\s\S]*?\[\/previewyoutube\]/gi, '')
    .replace(/\[\*\]/g, '\n• ')
    .replace(/\[\/\*\]/g, '')
    .replace(/\[\/(p|h[1-6]|list|olist|tr)\]|<br\s*\/?>|<\/(p|li|h[1-6])>/gi, '\n')
    .replace(/\[(h[1-6]|list|olist)\]/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(TAGS, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\\\[/g, '[')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line && line !== '•')
    .join('\n');
}

/** The app id in a Steam link or a bare number, else null. */
function appIdFromInput(text) {
  const value = String(text || '').trim();
  const match = value.match(/^(\d{1,9})$/)
    || value.match(/^(?:https?:\/\/)?(?:store\.steampowered\.com|steamcommunity\.com)\/app\/(\d{1,9})(?:[/?#]|$)/i);
  const id = match ? Number(match[1]) : 0;
  return id > 0 ? id : null;
}

async function getJson(url, deps) {
  const res = await (deps.fetch || defaultFetch)(String(url));
  if (!res.ok) throw new Error(`Steam answered ${res.status}`);
  return res.json();
}

const https = (url) => (/^https:\/\//i.test(String(url || '')) ? String(url) : '');

async function searchGames(query, deps = {}) {
  const url = new URL(SEARCH);
  url.search = new URLSearchParams({ term: query, l: 'english', cc: 'us' });
  const body = await getJson(url, deps);
  return (body.items || [])
    .filter((i) => i.type === 'app' && Number.isInteger(i.id) && !EXTRAS.test(i.name || ''))
    .map((i) => ({ appId: i.id, name: String(i.name), image: https(i.tiny_image) }));
}

/** The name and picture of one app, or null when the store has no such app. */
async function appInfo(appId, deps = {}) {
  const url = new URL(DETAILS);
  url.search = new URLSearchParams({ appids: appId, filters: 'basic', l: 'english' });
  const body = await getJson(url, deps);
  const entry = body && body[appId];
  if (!entry || !entry.success || !entry.data) return null;
  return { appId: Number(appId), name: String(entry.data.name), image: https(entry.data.header_image) };
}

async function newsFeed(appId, extra, deps) {
  const url = new URL(NEWS);
  url.search = new URLSearchParams({ appid: appId, maxlength: 0, feeds: 'steam_community_announcements', ...extra });
  const body = await getJson(url, deps);
  return ((body.appnews && body.appnews.newsitems) || []).map((n) => ({
    id: String(n.gid),
    title: String(n.title || ''),
    url: https(n.url),
    date: new Date(Number(n.date) * 1000).toISOString(),
    text: plainText(n.contents).slice(0, 6000),
  })).sort((a, b) => b.date.localeCompare(a.date));
}

/** A game's patch notes, and its other official announcements. */
async function fetchNews(appId, deps = {}) {
  const [patches, all] = await Promise.all([
    newsFeed(appId, { count: 10, tags: 'patchnotes' }, deps),
    newsFeed(appId, { count: 20 }, deps),
  ]);
  const patchIds = new Set(patches.map((p) => p.id));
  return { patches, news: all.filter((n) => !patchIds.has(n.id)) };
}

module.exports = { plainText, appIdFromInput, searchGames, appInfo, fetchNews };
