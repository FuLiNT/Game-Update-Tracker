'use strict';

const CHANNELS = Object.freeze(Object.fromEntries([
  'getState', 'search', 'addGame', 'removeGame', 'importInstalled', 'refreshAll', 'markSeen',
  'togglePin', 'toggleMute', 'play', 'restoreGame', 'toggleMajorOnly', 'setNoteSource', 'importWishlist', 'foundInstalled', 'setOrder', 'saveSettings', 'openUrl', 'exportBackup', 'importBackup',
].map((name) => [name, `tracker:${name}`])));

const CHANGED_EVENT = 'tracker:changed';

module.exports = { CHANNELS, CHANGED_EVENT };
