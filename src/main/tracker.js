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

// The last part is a version number of up to three digits, so a date such as 26.11.2026 is not one.
const UPDATE_TITLE = /\b(update|patch|hotfix|version\s*\d|\d{1,2}\.\d{1,3}\.\d{1,3}\b)/i;
const NOT_AN_UPDATE = /special program|preview|livestream|teaser|trailer|roadmap/i;

// Some developers stopped tagging long ago (Terraria's last tag is from 2016).
const STALE_TAG_MS = 180 * 24 * 60 * 60 * 1000;

/** When a developer tags no patch notes, or stopped: announcements whose title says update. */
function guessPatches(news) {
  const says = (item) => UPDATE_TITLE.test(item.title) && !NOT_AN_UPDATE.test(item.title);
  const newest = Math.max(0, ...news.patches.map((p) => Date.parse(p.date)));
  const guessed = news.news.filter((i) => says(i) && (!newest || Date.parse(i.date) - newest > STALE_TAG_MS));
  if (!guessed.length) return news;
  const taken = new Set(guessed.map((i) => i.id));
  const patches = [...guessed, ...news.patches].sort((a, b) => b.date.localeCompare(a.date));
  return { patches, news: news.news.filter((i) => !taken.has(i.id)), guessed: true };
}

module.exports = { newGame, applyNews, isNew, markSeen, freshPatches, guessPatches };
