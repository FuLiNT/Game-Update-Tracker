'use strict';

// RSS and Atom: feeds a person adds by address, and Xbox Wire's search feed.
const { request, https } = require('./http');
const { plainText } = require('./steam');

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ENTRY = 100 * 1024;

const decode = (raw) => String(raw || '')
  .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')
  .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(Math.min(parseInt(n, 16), 0x10ffff)))
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)));

const inside = (xml, tag) => {
  const m = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? m[1] : '';
};

// Escaped markup has to be unescaped before it can be stripped.
const words = (raw) => {
  const text = decode(raw);
  return plainText(/&lt;/.test(text) ? text.replace(/&lt;/g, '<').replace(/&gt;/g, '>') : text);
};

// The entries, found in one pass: a single pattern over the whole feed would take minutes on
// a large one whose entries are never closed.
function entries(xml, tag) {
  const open = new RegExp(`<${tag}[\\s>]`, 'i');
  return xml.split(new RegExp(`</${tag}>`, 'i')).slice(0, -1).map((chunk) => {
    const at = chunk.search(open);
    return at < 0 ? '' : chunk.slice(at, at + MAX_ENTRY);
  }).filter(Boolean);
}

function parse(xml) {
  const atom = /<feed[\s>]/i.test(xml);
  if (!atom && !/<(rss|rdf:RDF)[\s>]/i.test(xml)) throw new Error('Not an RSS or Atom feed');
  const tag = atom ? 'entry' : 'item';
  const blocks = entries(xml, tag);
  const head = blocks.length ? xml.slice(0, xml.indexOf(blocks[0])) : xml;
  const linkOf = (block) => {
    if (!atom) return decode(inside(block, 'link')).trim();
    const links = block.match(/<link\b[^>]*>/gi) || [];
    const link = links.find((l) => !/rel="(?!alternate)/.test(l)) || '';
    return decode((link.match(/href="([^"]*)"/) || [])[1]);
  };
  const items = blocks.map((block) => {
    const when = new Date(decode(inside(block, 'pubDate') || inside(block, 'updated') || inside(block, 'published') || inside(block, 'dc:date')));
    if (Number.isNaN(when.getTime())) return null;
    const url = https(linkOf(block));
    const title = words(inside(block, 'title'));
    return {
      id: (decode(inside(block, atom ? 'id' : 'guid')) || url || title).slice(0, 100),
      title,
      date: when.toISOString(),
      url,
      text: words(inside(block, 'description') || inside(block, 'summary') || inside(block, 'content')).slice(0, 6000),
    };
  }).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date));
  return { title: words(inside(head, 'title')), link: https(linkOf(head)), items };
}

async function read(address, deps = {}) {
  if (!https(address)) throw new Error('Only https addresses are read');
  const xml = await (await request(address, deps)).text();
  if (xml.length > MAX_BYTES) throw new Error('Feed is too large');
  return parse(xml);
}

/** A feed the person added: every entry counts as an update. */
async function fetchNews(address, deps = {}) {
  return { patches: (await read(address, deps)).items.slice(0, 10), news: [] };
}

/** Xbox Wire articles that name the game. They are announcements, never patch notes. */
async function xboxNews(name, deps = {}) {
  const { items } = await read(`https://news.xbox.com/en-us/feed/?s=${encodeURIComponent(name)}`, deps);
  const needle = name.toLowerCase();
  return { patches: [], news: items.filter((i) => i.title.toLowerCase().includes(needle)).slice(0, 10) };
}

module.exports = { words, parse, read, fetchNews, xboxNews };
