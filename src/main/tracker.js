'use strict';

// What counts as "new": a patch note, or for Epic a changed version, after the last time
// the person looked.

function newGame({ id, source, appId, name, image }, now) {
  const stamp = now.toISOString();
  return {
    id, source, appId: appId || 0, name, image: image || '', version: '', versionAt: '', addedAt: stamp, seenAt: stamp, checkedAt: '', error: '',
    pinned: false, patches: [], news: [], installed: null,
  };
}

const applyNews = (game, { patches, news, image }, now) => ({
  ...game, image: image || game.image, patches, news, checkedAt: now.toISOString(), error: '',
});

const isNew = (game) => game.versionAt > game.seenAt || game.patches.some((p) => p.date > game.seenAt);

const markSeen = (game, now) => ({ ...game, seenAt: now.toISOString() });

/** Patches worth a notification: unseen, and not there at the previous check. */
function freshPatches(before, after) {
  if (!before.checkedAt) return [];
  const known = new Set(before.patches.map((p) => p.id));
  return after.patches.filter((p) => !known.has(p.id) && p.date > before.seenAt);
}

module.exports = { newGame, applyNews, isNew, markSeen, freshPatches };
