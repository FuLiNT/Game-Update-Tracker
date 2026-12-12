'use strict';

// The games Steam has installed on this computer, read from its app manifests.
const fs = require('node:fs');
const path = require('node:path');

const TOOLS = /^(steamworks |proton |steam linux runtime)/i;

const field = (text, name) => {
  const match = text.match(new RegExp(`"${name}"\\s+"((?:[^"\\\\]|\\\\.)*)"`, 'i'));
  return match ? match[1].replace(/\\(["\\])/g, '$1') : '';
};

function readManifest(file) {
  const text = fs.readFileSync(file, 'utf8');
  const appId = Number(field(text, 'appid'));
  const name = field(text, 'name');
  if (!Number.isInteger(appId) || appId <= 0 || !name || TOOLS.test(name)) return null;
  const seconds = Number(field(text, 'LastUpdated'));
  return { appId, name, buildId: field(text, 'buildid'), updatedAt: seconds > 0 ? new Date(seconds * 1000).toISOString() : '' };
}

/**
 * @param {string[]} libraries Steam library folders
 * @returns {{appId: number, name: string, buildId: string, updatedAt: string}[]}
 */
function installedGames(libraries) {
  const games = new Map();
  for (const library of libraries) {
    const dir = path.join(library, 'steamapps');
    let files = [];
    try {
      files = fs.readdirSync(dir).filter((f) => /^appmanifest_\d+\.acf$/i.test(f));
    } catch (err) {
      // this library is gone
    }
    for (const file of files) {
      try {
        const game = readManifest(path.join(dir, file));
        if (game) games.set(game.appId, game);
      } catch (err) {
        // Steam may be rewriting this one
      }
    }
  }
  return Array.from(games.values()).sort((a, b) => a.name.localeCompare(b.name));
}

module.exports = { installedGames };
