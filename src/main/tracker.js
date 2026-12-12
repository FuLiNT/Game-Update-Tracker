'use strict';

// What counts as "new": a patch note, or for Epic a changed version, after the last time
// the person looked.

const { isMinor } = require('../shared/insights');

function newGame({ id, source, appId, name, image, feed }, now) {
  const stamp = now.toISOString();
  const game = {
    id, source, appId: appId || 0, name, image: image || '', version: '', versionAt: '', addedAt: stamp, seenAt: stamp, checkedAt: '', error: '',
    pinned: false, muted: false, majorOnly: false, noteSource: '', guessed: false, feed: '', patches: [], news: [], installed: null,
  };
  if (feed) game.feed = feed;
  return game;
}

const applyNews = (game, { patches, news, image, guessed }, now) => ({
  ...game, image: image || game.image, patches, news, guessed: guessed === true, checkedAt: now.toISOString(), error: '',
});

const isNew = (game) => game.versionAt > game.seenAt || game.patches.some((p) => p.date > game.seenAt);

const markSeen = (game, now) => ({ ...game, seenAt: now.toISOString() });

/** Patches worth a notification: unseen, and not there at the previous check. */
function freshPatches(before, after) {
  if (!before.checkedAt) return [];
  const known = new Set(before.patches.map((p) => p.id));
  return after.patches.filter((p) => !known.has(p.id) && p.date > before.seenAt);
}

const UPDATE_TITLE = /\b(update|patch|hotfix|version\s*\d)/i;
const NOT_AN_UPDATE = /special program|preview|livestream|teaser|trailer|roadmap/i;

/** For a game whose developer tags no patch notes: announcements whose title says update. */
function guessPatches(news) {
  if (news.patches.length) return news;
  const says = (item) => UPDATE_TITLE.test(item.title) && !NOT_AN_UPDATE.test(item.title);
  const patches = news.news.filter(says);
  return patches.length ? { patches, news: news.news.filter((i) => !says(i)), guessed: true } : news;
}

module.exports = { newGame, applyNews, isNew, markSeen, freshPatches, guessPatches };
