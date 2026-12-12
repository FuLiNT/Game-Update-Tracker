'use strict';

// One table of where games come from. Steam is the default the others lean on, so it is
// handled directly where it is used.
const crypto = require('node:crypto');
const riot = require('./riot');
const blizzard = require('./blizzard');
const minecraft = require('./minecraft');
const gog = require('./gog');
const feed = require('./feed');
const itch = require('./itch');

// A catalogued source has `games`; its ids are only those.
const catalogued = (source) => ({
  games: source.GAMES,
  page: (game, lang) => source.pageUrl(game.id.slice(game.source.length + 1), lang),
});

const TABLE = {
  steam: {},
  riot: { ...catalogued(riot), news: (game, lang, net) => riot.fetchNews(game.id.slice(5), lang, net) },
  blizzard: { ...catalogued(blizzard), news: (game, lang, net) => blizzard.fetchNews(game.id.slice(9), net) },
  minecraft: { ...catalogued(minecraft), news: (game, lang, net) => minecraft.fetchNews('java', net) },
  gog: { search: gog.search, news: (game, lang, net) => gog.fetchNews(game.id.slice(4), net) },
  itch: {
    search: itch.search,
    news: (game, lang, net) => itch.fetchNews(game.id.slice(5), net),
    page: (game) => itch.pageUrl(game.id.slice(5)),
  },
  rss: { news: (game, lang, net) => feed.fetchNews(game.feed, net), page: () => '' },
  // Installed-game launchers with no notes of their own.
  epic: {},
  ea: {},
  ubisoft: {},
  rockstar: {},
  xbox: {},
};

/** Launchers whose games borrow the notes of the Steam game with the same name. */
const TWINNED = new Set(['epic', 'ea', 'ubisoft', 'rockstar', 'xbox']);
/** Launchers where a changed installed version counts as an update. */
const VERSIONED = new Set(['epic', 'xbox', 'itch']);

const HOSTS = [
  ...Object.values(riot.GAMES).map((g) => new URL(g.site).hostname),
  'news.blizzard.com', 'overwatch.blizzard.com', 'news.xbox.com',
];

const isSource = (name) => Object.prototype.hasOwnProperty.call(TABLE, name);
const of = (name) => (isSource(name) ? TABLE[name] : null);
const search = (query) => [...riot.search(query), ...blizzard.search(query), ...minecraft.search(query)];
const feedId = (address) => `rss:${crypto.createHash('sha1').update(String(address)).digest('hex').slice(0, 12)}`;

module.exports = { isSource, of, search, feedId, TWINNED, VERSIONED, HOSTS };
