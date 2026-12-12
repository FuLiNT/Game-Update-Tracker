'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { installedGames, riotInstalled, epicInstalled } = require('../src/main/installed');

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

function write(root, file, text) {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
}
const emptyDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gut-'));

test('riotInstalled lists installed live games only', () => {
  const root = emptyDir();
  const meta = 'Riot Games/Metadata';
  for (const product of ['league_of_legends.live', 'league_of_legends.pbe']) write(root, `${meta}/${product}/${product}.product_settings.yaml`, 'x');
  write(root, `${meta}/valorant.live/valorant.live.lockfile`, '');
  const found = riotInstalled(root);
  assert.deepStrictEqual(found.map((g) => [g.id, g.name]), [['riot:lol', 'League of Legends']]);
  assert.ok(Date.parse(found[0].updatedAt));
});

test('epicInstalled reads launcher manifests and leaves out add-ons and broken files', () => {
  const root = emptyDir();
  const dir = 'Epic/EpicGamesLauncher/Data/Manifests';
  const item = (extra) => JSON.stringify({ DisplayName: 'Game', AppName: 'abc', AppVersionString: '1.2', AppCategories: ['games'], MainGameAppName: 'abc', ...extra });
  write(root, `${dir}/a.item`, item({}));
  write(root, `${dir}/b.item`, item({ AppName: 'dlc', AppCategories: ['addons'] }));
  write(root, `${dir}/c.item`, item({ AppName: 'engine', AppCategories: ['engines'] }));
  write(root, `${dir}/d.item`, '{broken');
  assert.deepStrictEqual(epicInstalled(root).map((g) => [g.id, g.source, g.name, g.version]), [['epic:abc', 'epic', 'Game', '1.2']]);
});

test('launchers that are not there give null', () => {
  const root = emptyDir();
  assert.strictEqual(riotInstalled(root), null);
  assert.strictEqual(epicInstalled(root), null);
});
