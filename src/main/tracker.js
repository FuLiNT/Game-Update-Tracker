'use strict';

// What counts as "new": a patch note dated after the last time the person looked.

function newGame({ appId, name, image }, now) {
  const stamp = now.toISOString();
  return {
    appId, name, image: image || '', addedAt: stamp, seenAt: stamp, checkedAt: '', error: '',
    pinned: false, patches: [], news: [], installed: null,
  };
}

const applyNews = (game, { patches, news }, now) => ({ ...game, patches, news, checkedAt: now.toISOString(), error: '' });

const isNew = (game) => game.patches.some((p) => p.date > game.seenAt);

const markSeen = (game, now) => ({ ...game, seenAt: now.toISOString() });

/** Patches worth a notification: unseen, and not there at the previous check. */
function freshPatches(before, after) {
  if (!before.checkedAt) return [];
  const known = new Set(before.patches.map((p) => p.id));
  return after.patches.filter((p) => !known.has(p.id) && p.date > before.seenAt);
}

module.exports = { newGame, applyNews, isNew, markSeen, freshPatches };
