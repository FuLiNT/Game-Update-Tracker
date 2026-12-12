'use strict';

// Everything the app remembers, in one JSON file. `sanitize` rebuilds it from a whitelist,
// so a damaged file or an imported backup cannot bring in anything unexpected.
const fs = require('node:fs');

const CHOICES = {
  language: ['en', 'tr'],
  theme: ['system', 'dark', 'light', 'black', 'midnight', 'sepia'],
  accent: ['green', 'blue', 'purple', 'orange', 'pink'],
  density: ['comfortable', 'compact'],
  textSize: ['normal', 'small', 'large'],
  corners: ['normal', 'square', 'round'],
  checkHours: [6, 1, 3, 12, 24],
};
const SWITCHES = {
  background: false, startWithWindows: false, autoRefresh: true, toasts: true,
  animations: true, stagger: true, countUp: true, topButton: true,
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
  id: text(i.id, 40), title: text(i.title, 300), url: web(i.url), date: i.date, text: text(i.text, 6000),
}));

function cleanGame(raw) {
  const installed = isObject(raw.installed)
    ? { buildId: text(raw.installed.buildId, 20), updatedAt: date(raw.installed.updatedAt) }
    : null;
  return {
    appId: raw.appId,
    name: text(raw.name, 200) || String(raw.appId),
    image: web(raw.image),
    addedAt: date(raw.addedAt),
    seenAt: date(raw.seenAt),
    checkedAt: date(raw.checkedAt),
    error: text(raw.error, 200),
    pinned: raw.pinned === true,
    patches: cleanItems(raw.patches),
    news: cleanItems(raw.news),
    installed,
  };
}

function sanitize(raw) {
  const games = new Map();
  for (const game of (isObject(raw) && Array.isArray(raw.games) ? raw.games : [])) {
    if (!isObject(game) || !Number.isInteger(game.appId) || game.appId <= 0 || games.has(game.appId)) continue;
    games.set(game.appId, cleanGame(game));
  }
  return { settings: cleanSettings(isObject(raw) ? raw.settings : null), games: Array.from(games.values()) };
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
