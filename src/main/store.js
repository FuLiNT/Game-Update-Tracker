'use strict';

// Everything the app remembers, in one JSON file. `sanitize` rebuilds it from a whitelist,
// so a damaged file or an imported backup cannot bring in anything unexpected.
const fs = require('node:fs');
const SOURCES = require('./sources');

const CHOICES = {
  language: ['en', 'tr'],
  theme: ['system', 'dark', 'light', 'black', 'midnight', 'sepia'],
  accent: ['green', 'blue', 'purple', 'orange', 'pink'],
  density: ['comfortable', 'compact'],
  textSize: ['normal', 'small', 'large'],
  corners: ['normal', 'square', 'round'],
  checkHours: [6, 1, 3, 12, 24],
  sort: ['updated', 'name', 'custom'],
  layout: ['grid', 'list', 'large'],
};
const SWITCHES = {
  background: false, startWithWindows: false, autoRefresh: true, toasts: true,
  animations: true, stagger: true, countUp: true, topButton: true, chart: true, titleFallback: true, weeklyDigest: false,
  tilt: true, spotlight: true, aurora: true, particles: true, glass: true, zoom: true, shimmer: true, glow: true, confetti: true, ripple: true, hero: true, progress: true, freshness: true, richNotes: true, stats: true, transitions: true, pauseIdle: true,
};
// The first choice of each list is its default.
const DEFAULT_SETTINGS = Object.freeze({
  ...Object.fromEntries(Object.entries(CHOICES).map(([key, values]) => [key, values[0]])),
  ...SWITCHES,
});

const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');
const web = (value) => (typeof value === 'string' && value.startsWith('https://') ? value.slice(0, 500) : '');
const date = (value) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : '');
const isObject = (value) => value !== null && typeof value === 'object';

function cleanSettings(raw) {
  const out = { ...DEFAULT_SETTINGS };
  if (!isObject(raw)) return out;
  for (const [key, values] of Object.entries(CHOICES)) if (values.includes(raw[key])) out[key] = raw[key];
  for (const key of Object.keys(SWITCHES)) if (typeof raw[key] === 'boolean') out[key] = raw[key];
  return out;
}

const cleanItems = (raw) => (Array.isArray(raw) ? raw : []).slice(0, 20).filter((i) => isObject(i) && date(i.date)).map((i) => ({
  id: text(i.id, 100), title: text(i.title, 300), url: web(i.url), date: i.date, text: text(i.text, 6000),
}));

function cleanGame(raw) {
  const installed = isObject(raw.installed)
    ? { buildId: text(raw.installed.buildId, 20), updatedAt: date(raw.installed.updatedAt) }
    : null;
  return {
    id: raw.id,
    source: raw.source,
    appId: raw.appId,
    version: text(raw.version, 100),
    versionAt: date(raw.versionAt),
    name: text(raw.name, 200) || raw.id,
    image: web(raw.image),
    addedAt: date(raw.addedAt),
    seenAt: date(raw.seenAt),
    checkedAt: date(raw.checkedAt),
    error: text(raw.error, 200),
    pinned: raw.pinned === true,
    muted: raw.muted === true,
    guessed: raw.guessed === true,
    majorOnly: raw.majorOnly === true,
    noteSource: /^steam:[1-9]\d{0,8}$/.test(raw.noteSource) ? raw.noteSource : web(raw.noteSource),
    feed: web(raw.feed),
    patches: cleanItems(raw.patches),
    news: cleanItems(raw.news),
    installed,
  };
}

// The game's identity, or null. Data saved before there were other launchers has only an
// app id, and is a Steam game.
function identify(raw) {
  const appId = Number.isInteger(raw.appId) && raw.appId > 0 ? raw.appId : 0;
  const id = typeof raw.id === 'string' ? raw.id : `steam:${appId}`;
  const match = id.match(/^([a-z]+):(\w[\w.-]{0,99})$/);
  if (!match || !SOURCES.isSource(match[1])) return null;
  const [, source, key] = match;
  if (source === 'steam') return Number(key) > 0 ? { id, source, appId: Number(key) } : null;
  const { games } = SOURCES.of(source);
  if (games && !Object.prototype.hasOwnProperty.call(games, key)) return null;
  if (source === 'rss' && !web(raw.feed)) return null;
  // A game of another launcher may carry the Steam app its patch notes are read from.
  return { id, source, appId: games || source === 'gog' || source === 'itch' || source === 'rss' ? 0 : appId };
}

function sanitize(raw) {
  const games = new Map();
  for (const game of (isObject(raw) && Array.isArray(raw.games) ? raw.games : [])) {
    const identity = isObject(game) ? identify(game) : null;
    if (!identity || games.has(identity.id)) continue;
    games.set(identity.id, cleanGame({ ...game, ...identity }));
  }
  return {
    settings: cleanSettings(isObject(raw) ? raw.settings : null),
    digestAt: date(isObject(raw) ? raw.digestAt : ''),
    games: Array.from(games.values()),
  };
}

function createStore(file) {
  return {
    load() {
      let raw;
      try {
        raw = fs.readFileSync(file, 'utf8');
      } catch (err) {
        if (err.code !== 'ENOENT') throw err;
        return sanitize(null);
      }
      try {
        return sanitize(JSON.parse(raw));
      } catch (err) {
        fs.writeFileSync(`${file}.bad`, raw);
        return sanitize(null);
      }
    },
    save(data) {
      // Written beside, then renamed, so a crash cannot leave half a file.
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(data));
      fs.renameSync(`${file}.tmp`, file);
    },
  };
}

module.exports = { createStore, sanitize, DEFAULT_SETTINGS, CHOICES, SWITCHES };
