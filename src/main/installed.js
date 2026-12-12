'use strict';

// The games installed on this computer, read from the files each launcher keeps.
const fs = require('node:fs');
const path = require('node:path');
const { GAMES: RIOT } = require('./sources/riot');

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

// TFT is part of the League install, but has its own entry when the client lists it.
const RIOT_PRODUCTS = [['lol', 'league_of_legends'], ['tft', 'teamfighttactics'], ['valorant', 'valorant']];

const modified = (file) => fs.statSync(file).mtime.toISOString();

/**
 * @param {string} programData
 * @returns {object[]|null} null without the Riot client
 */
function riotInstalled(programData) {
  const dir = path.join(programData, 'Riot Games', 'Metadata');
  if (!fs.existsSync(dir)) return null;
  const found = [];
  for (const [key, product] of RIOT_PRODUCTS) {
    const base = path.join(dir, `${product}.live`, `${product}.live`);
    try {
      // The settings file exists only for an installed product; the manifest changes with each patch.
      const settings = `${base}.product_settings.yaml`;
      if (!fs.existsSync(settings)) continue;
      const manifestFile = `${base}.manifest`;
      const updatedAt = modified(fs.existsSync(manifestFile) ? manifestFile : settings);
      found.push({ id: `riot:${key}`, source: 'riot', name: RIOT[key].name, version: '', updatedAt });
    } catch (err) {
      // the client may be rewriting it
    }
  }
  return found;
}

/**
 * @param {string} programData
 * @returns {object[]|null} null without the Epic launcher
 */
function epicInstalled(programData) {
  const dir = path.join(programData, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  let files;
  try {
    files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.item'));
  } catch (err) {
    return null;
  }
  const found = new Map();
  for (const file of files) {
    try {
      const full = path.join(dir, file);
      const item = JSON.parse(fs.readFileSync(full, 'utf8'));
      const { AppName: app, DisplayName: name, AppCategories: categories = [] } = item;
      const addOn = item.MainGameAppName && item.MainGameAppName !== app;
      if (!app || !name || addOn || !categories.includes('games')) continue;
      found.set(app, { id: `epic:${app}`, source: 'epic', name: String(name), version: String(item.AppVersionString || ''), updatedAt: modified(full) });
    } catch (err) {
      // a damaged manifest
    }
  }
  return Array.from(found.values()).sort((a, b) => a.name.localeCompare(b.name));
}

module.exports = { installedGames, riotInstalled, epicInstalled };
