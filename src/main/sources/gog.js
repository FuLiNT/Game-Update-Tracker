'use strict';

// GOG's catalogue search and each game's own changelog.
const { request, https } = require('./http');
const { plainText } = require('./steam');

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';

/** The date written in a changelog heading, or null. */
function headingDate(text) {
  let parts = null;
  let m = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) parts = [m[1], m[2] - 1, m[3]];
  m = !parts && text.match(/\b(\d{1,2})[./](\d{1,2})[./](\d{4})\b/);
  if (m) parts = [m[3], m[2] - 1, m[1]];
  m = !parts && text.match(new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})`, 'i'));
  if (m) parts = [m[3], MONTHS.indexOf(m[1].toLowerCase()), m[2]];
  m = !parts && text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH},?\\s+(\\d{4})`, 'i'));
  if (m) parts = [m[3], MONTHS.indexOf(m[2].toLowerCase()), m[1]];
  if (!parts || parts[1] < 0 || parts[1] > 11) return null;
  return new Date(Date.UTC(Number(parts[0]), Number(parts[1]), Number(parts[2]), 12)).toISOString();
}

/** The dated entries of a changelog; an entry without a date cannot be placed, so it is left out. */
function parseChangelog(html) {
  return String(html || '').split(/(?=<h[1-4][^>]*>)/i).map((block) => {
    const head = block.match(/^<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i);
    const title = head ? plainText(head[1]) : '';
    const date = head ? headingDate(title) : null;
    if (!date) return null;
    return { id: title.slice(0, 100), title, date, url: '', text: plainText(block.slice(head[0].length)).slice(0, 6000) };
  }).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date));
}

async function search(query, deps = {}) {
  const url = new URL('https://catalog.gog.com/v1/catalog');
  url.search = new URLSearchParams({ limit: 6, query: `like:${query}`, order: 'desc:score', productType: 'in:game,pack' });
  const body = await (await request(url, deps)).json();
  return ((body && body.products) || [])
    .filter((p) => /^\d+$/.test(String(p.id)))
    .map((p) => ({ id: `gog:${p.id}`, source: 'gog', name: String(p.title), image: https(p.coverHorizontal) }));
}

const pageUrl = () => '';

async function changelog(id, deps) {
  const body = await (await request(`https://api.gog.com/products/${id}?expand=changelog`, deps)).json();
  return parseChangelog(body && body.changelog);
}

// The store lists many games as a pack, whose changelog lives on the games inside it.
async function fetchNews(key, deps = {}) {
  const id = Number(key);
  let patches = await changelog(id, deps);
  if (!patches.length) {
    const pack = await (await request(`https://api.gog.com/v2/games/${id}`, deps)).json();
    const inside = ((pack && pack._links && pack._links.includesGames) || [])
      .map((link) => Number((String(link.href).match(/\/games\/(\d+)/) || [])[1]))
      .filter(Boolean)
      .slice(0, 3);
    for (const game of inside) patches.push(...await changelog(game, deps));
    patches.sort((a, b) => b.date.localeCompare(a.date));
  }
  return { patches: patches.slice(0, 10), news: [] };
}

module.exports = { search, pageUrl, fetchNews, parseChangelog };
