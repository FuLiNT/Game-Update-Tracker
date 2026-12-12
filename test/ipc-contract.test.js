'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { CHANNELS, CHANGED_EVENT } = require('../src/main/ipcChannels');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8');

test('preload uses exactly the channels the main process declares', () => {
  const used = [...new Set(read('main/preload.js').match(/tracker:\w+/g))].sort();
  assert.deepStrictEqual(used, [...Object.values(CHANNELS), CHANGED_EVENT].sort());
});

test('every api the renderer calls exists in preload', () => {
  const offered = new Set([...read('main/preload.js').matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]));
  for (const [, name] of read('renderer/renderer.js').matchAll(/\bapi\.(\w+)\(/g)) assert.ok(offered.has(name), name);
});

test('main handles every channel', () => {
  const main = read('main/main.js');
  for (const name of Object.keys(CHANNELS)) assert.ok(main.includes(`'${name}'`), name);
});
