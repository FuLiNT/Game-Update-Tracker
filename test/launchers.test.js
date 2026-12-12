'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const launchers = require('../src/main/launchers');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gut-'));
const write = (root, file, text = '') => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
};
const ids = (list) => list.map((g) => [g.id, g.name]);

test('regEntries reads keys and values from reg query output', () => {
  const out = 'HKEY_LOCAL_MACHINE\\SOFTWARE\\A\\1\r\n    gameName    REG_SZ    The Game\r\n    ver    REG_SZ    1.0\r\n\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\A\\2\r\n';
  assert.deepStrictEqual(launchers.regEntries(out), [
    { key: 'HKEY_LOCAL_MACHINE\\SOFTWARE\\A\\1', values: { gameName: 'The Game', ver: '1.0' } },
    { key: 'HKEY_LOCAL_MACHINE\\SOFTWARE\\A\\2', values: {} },
  ]);
});

test('GOG, Ubisoft and Battle.net games come from the registry', () => {
  const reg = (key) => {
    if (key.includes('GOG')) return 'X\\GOG.com\\Games\\42\r\n    gameName    REG_SZ    Old Game\r\n    ver    REG_SZ    2.0\r\n';
    if (key.includes('Ubisoft')) return 'X\\Installs\\9\r\n    InstallDir    REG_SZ    D:/Games/Far Cry 6/\r\n';
    return 'X\\Uninstall\\Overwatch\r\n    DisplayName    REG_SZ    Overwatch\r\n\r\nX\\Uninstall\\Battle.net\r\n    DisplayName    REG_SZ    Battle.net\r\n';
  };
  assert.deepStrictEqual(ids(launchers.gog(reg)), [['gog:42', 'Old Game']]);
  assert.strictEqual(launchers.gog(reg)[0].version, '2.0');
  assert.deepStrictEqual(ids(launchers.ubisoft(reg)), [['ubisoft:far-cry-6', 'Far Cry 6']]);
  assert.deepStrictEqual(ids(launchers.battlenet(reg)), [['blizzard:overwatch', 'Overwatch']]);
});

test('a launcher with no registry key gives null', () => {
  const none = () => { throw new Error('no key'); };
  for (const name of ['gog', 'ubisoft', 'battlenet']) assert.strictEqual(launchers[name](none), null);
});

test('EA and Rockstar games come from their folders, without the launcher itself', () => {
  const root = tmp();
  write(root, 'EA Games/Battlefield 2042/__Installer/installerdata.xml');
  write(root, 'EA Games/Leftover/readme.txt');
  write(root, 'Rockstar Games/Red Dead Redemption 2/RDR2.exe');
  write(root, 'Rockstar Games/Launcher/x');
  write(root, 'Rockstar Games/Social Club/x');
  assert.deepStrictEqual(ids(launchers.ea(root)), [['ea:battlefield-2042', 'Battlefield 2042']]);
  assert.deepStrictEqual(ids(launchers.rockstar(root)), [['rockstar:red-dead-redemption-2', 'Red Dead Redemption 2']]);
  assert.strictEqual(launchers.ea(tmp()), null);
});

test('Xbox games are read from their config, with the version', () => {
  const root = tmp();
  write(root, 'XboxGames/Halo/Content/MicrosoftGame.config', '<Game><Identity Name="Microsoft.Halo" Version="1.2.0.0"/><ShellVisuals DefaultDisplayName="Halo &amp; Friends"/></Game>');
  write(root, 'XboxGames/GameSave/x');
  const [game] = launchers.xbox([root]);
  assert.deepStrictEqual([game.id, game.name, game.version], ['xbox:Microsoft.Halo', 'Halo & Friends', '1.2.0.0']);
  assert.strictEqual(launchers.xbox([tmp()]), null);
});

test('Minecraft counts as installed only with its launcher files', () => {
  const root = tmp();
  write(root, '.minecraft/mods/a.jar');
  assert.strictEqual(launchers.minecraft(root), null);
  write(root, '.minecraft/versions/26.4/26.4.json');
  assert.deepStrictEqual(ids(launchers.minecraft(root)), [['minecraft:java', 'Minecraft: Java Edition']]);
});

test('names without latin letters still get an id', () => {
  assert.match(launchers.slug('原神'), /^[0-9a-f]{12}$/);
  assert.strictEqual(launchers.slug('A Game: Part 2!'), 'a-game-part-2');
});
