'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { installedGames } = require('../src/main/installed');

const manifest = (appid, name, extra = '') => `"AppState"\n{\n\t"appid"\t\t"${appid}"\n\t"name"\t\t"${name}"\n\t"buildid"\t\t"42"\n\t"LastUpdated"\t\t"1000"\n${extra}}\n`;

function library(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gut-'));
  fs.mkdirSync(path.join(root, 'steamapps'));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, 'steamapps', name), text);
  return root;
}

test('installedGames reads manifests from every library, sorted by name', () => {
  const a = library({ 'appmanifest_20.acf': manifest(20, 'Beta'), 'other.txt': 'x' });
  const b = library({ 'appmanifest_10.acf': manifest(10, 'Alpha') });
  assert.deepStrictEqual(installedGames([a, b]), [
    { appId: 10, name: 'Alpha', buildId: '42', updatedAt: '1970-01-01T00:16:40.000Z' },
    { appId: 20, name: 'Beta', buildId: '42', updatedAt: '1970-01-01T00:16:40.000Z' },
  ]);
});

test('installedGames leaves out Steam runtimes and redistributables', () => {
  const a = library({
    'appmanifest_228980.acf': manifest(228980, 'Steamworks Common Redistributables'),
    'appmanifest_1.acf': manifest(1, 'Proton 9.0'),
    'appmanifest_2.acf': manifest(2, 'Steam Linux Runtime 3.0'),
  });
  assert.deepStrictEqual(installedGames([a]), []);
});

test('installedGames skips broken manifests and missing libraries', () => {
  const a = library({ 'appmanifest_3.acf': 'garbage', 'appmanifest_4.acf': manifest(4, 'Ok') });
  assert.deepStrictEqual(installedGames([path.join(a, 'gone'), a]).map((g) => g.appId), [4]);
});
