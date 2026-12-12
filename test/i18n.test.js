'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { t, locales } = require('../src/shared/i18n');
const { CHOICES, SWITCHES } = require('../src/main/store');

const src = (file) => fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8');

test('English and Turkish have the same keys, none empty', () => {
  assert.deepStrictEqual(Object.keys(locales.tr).sort(), Object.keys(locales.en).sort());
  for (const table of [locales.en, locales.tr]) for (const [key, value] of Object.entries(table)) assert.ok(value, key);
});

test('placeholders are filled', () => {
  assert.strictEqual(t('en', 'toast.imported', { count: 3 }), 'Games added: 3');
});

test('every key the page and the code name exists', () => {
  const code = src('renderer/renderer.js') + src('main/main.js');
  const named = [
    ...[...src('renderer/index.html').matchAll(/data-i18n(?:-\w+)?="([\w.]+)"/g)].map((m) => m[1]),
    ...[...code.matchAll(/'((?:app|source|chart|palette|stats|help|layout|welcome|notes|notify|view|search|action|filter|sort|summary|card|details|empty|status|toast|error|settings|theme|tray|notify)\.\w+)'/g)].map((m) => m[1]),
  ];
  for (const [key, values] of Object.entries(CHOICES)) {
    if (key === 'checkHours') continue;
    named.push(`settings.${key}`);
    if (key !== 'language') named.push(...values.map((v) => `${key}.${v}`));
  }
  named.push(...Object.keys(SWITCHES).map((key) => `settings.${key}`), 'settings.checkHours', 'error.NO_LAUNCHERS', 'error.BAD_FILE');
  for (const key of named) assert.ok(key in locales.en, key);
});

test('the browser scripts load together without name clashes', () => {
  const context = vm.createContext({ Intl });
  for (const file of ['shared/locales/en.js', 'shared/locales/tr.js', 'shared/i18n.js', 'shared/relativeTime.js', 'shared/insights.js']) {
    vm.runInContext(src(file), context, { filename: file });
  }
  assert.strictEqual(context.GameTrackerI18n.t('tr', 'filter.all'), 'Tümü');
});
