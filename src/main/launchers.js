'use strict';

// Installed games of the launchers other than Steam, Riot and Epic (see installed.js).
// Each finder returns null when its launcher is not there.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');
const { GAMES: BLIZZARD } = require('./sources/blizzard');
const { idFromUrl } = require('./sources/itch');

const UNINSTALL = 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall';

const hash = (text) => crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);
const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || hash(name);
const game = (source, key, name, version = '') => ({ id: `${source}:${key}`, source, name, version, updatedAt: '' });

function regQuery(key) {
  return execFileSync('reg', ['query', key, '/s'], { encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
}

/** `reg query /s` output as keys with their values. */
function regEntries(text) {
  const entries = [];
  for (const line of String(text).split(/\r?\n/)) {
    if (/^\S/.test(line)) entries.push({ key: line.trim(), values: {} });
    const m = line.match(/^\s+(.+?)\s+REG_\w+\s+(.*)$/);
    if (m && entries.length) entries[entries.length - 1].values[m[1]] = m[2].trim();
  }
  return entries;
}

function registry(reg, key) {
  try {
    return regEntries(reg(key));
  } catch (err) {
    return null;
  }
}

function gog(reg = regQuery) {
  const entries = registry(reg, 'HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games');
  if (!entries) return null;
  return entries.flatMap(({ key, values }) => {
    const id = key.split('\\').pop();
    return /^\d+$/.test(id) && values.gameName ? [game('gog', id, values.gameName, values.ver || '')] : [];
  });
}

function ubisoft(reg = regQuery) {
  const entries = registry(reg, 'HKLM\\SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs');
  if (!entries) return null;
  return entries.flatMap(({ values }) => {
    const name = String(values.InstallDir || '').split(/[\\/]+/).filter(Boolean).pop();
    return name ? [game('ubisoft', slug(name), name)] : [];
  });
}

function battlenet(reg = regQuery) {
  const entries = registry(reg, UNINSTALL);
  if (!entries) return null;
  const byName = new Map(Object.entries(BLIZZARD).map(([key, g]) => [g.name.toLowerCase(), key]));
  const found = entries.flatMap(({ values }) => {
    const key = byName.get(String(values.DisplayName || '').toLowerCase());
    return key ? [game('blizzard', key, BLIZZARD[key].name)] : [];
  });
  return found.length ? found : null;
}

function folders(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch (err) {
    return null;
  }
}

/** @param {string} programFiles */
function ea(programFiles) {
  const dir = path.join(programFiles, 'EA Games');
  const names = folders(dir);
  if (!names) return null;
  return names.filter((n) => fs.existsSync(path.join(dir, n, '__Installer'))).map((n) => game('ea', slug(n), n));
}

/** @param {string} programFiles */
function rockstar(programFiles) {
  const names = folders(path.join(programFiles, 'Rockstar Games'));
  if (!names) return null;
  return names.filter((n) => !/^(launcher|social club)$/i.test(n)).map((n) => game('rockstar', slug(n), n));
}

const unescape = (text) => text.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/** @param {string[]} drives drive roots to look for an XboxGames folder in */
function xbox(drives) {
  const found = [];
  let seen = false;
  for (const drive of drives) {
    const dir = path.join(drive, 'XboxGames');
    const names = folders(dir);
    if (!names) continue;
    seen = true;
    for (const name of names) {
      try {
        const config = fs.readFileSync(path.join(dir, name, 'Content', 'MicrosoftGame.config'), 'utf8');
        const identity = (config.match(/<Identity\b[^>]*>/) || [''])[0];
        const id = (identity.match(/\bName="([\w.-]+)"/) || [])[1];
        const version = (identity.match(/\bVersion="([\d.]+)"/) || [])[1] || '';
        const shown = (config.match(/\bDefaultDisplayName="([^"]+)"/) || [])[1];
        const title = shown && !shown.startsWith('ms-resource') ? unescape(shown) : name;
        if (id) found.push(game('xbox', id, title, version));
      } catch (err) {
        // not a game folder
      }
    }
  }
  return seen ? found : null;
}

/** @param {string} appData */
function minecraft(appData) {
  const dir = path.join(appData, '.minecraft');
  if (!['versions', 'launcher_profiles.json'].some((f) => fs.existsSync(path.join(dir, f)))) return null;
  return [game('minecraft', 'java', 'Minecraft: Java Edition')];
}

// Only the app's default install folder; other folders are listed in its database alone.
/** @param {string} appData */
function itch(appData) {
  const dir = path.join(appData, 'itch', 'apps');
  const names = folders(dir);
  if (!names) return null;
  return names.flatMap((name) => {
    try {
      const receipt = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, name, '.itch', 'receipt.json.gz'))));
      const id = idFromUrl(receipt.game && receipt.game.url);
      if (!id) return [];
      const build = receipt.build || {};
      return [{
        id, source: 'itch', name: String(receipt.game.title || name),
        version: String(build.userVersion || build.version || ''),
        updatedAt: String(build.updatedAt || (receipt.upload || {}).updatedAt || ''),
      }];
    } catch (err) {
      return []; // not installed by the itch app
    }
  });
}

module.exports = { slug, regEntries, gog, ubisoft, battlenet, ea, rockstar, xbox, minecraft, itch };
