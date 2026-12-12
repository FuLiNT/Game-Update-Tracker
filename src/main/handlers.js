'use strict';

// Everything the window can ask for. No Electron in here, so it runs under node:test.
const steam = require('./sources/steam');
const tracker = require('./tracker');
const { sanitize } = require('./store');

const HOSTS = new Set(['store.steampowered.com', 'steamcommunity.com', 'steamstore-a.akamaihd.net']);
const PARALLEL = 4;

/**
 * @param {object} deps
 * @param {{load: Function, save: Function}} deps.store
 * @param {Function} deps.fetchFn
 * @param {() => Date} deps.now
 * @param {(url: string) => Promise<any>} deps.openExternal
 * @param {() => object[]|null} deps.findInstalled installed games, or null without Steam
 */
function createHandlers({ store, fetchFn, now, openExternal, findInstalled }) {
  const net = { fetch: fetchFn };

  const view = (data) => ({ ...data, games: data.games.map((g) => ({ ...g, isNew: tracker.isNew(g) })) });

  // Load, change, save with no await between, so two requests cannot undo each other.
  function change(edit) {
    const data = store.load();
    edit(data);
    const clean = sanitize(data);
    store.save(clean);
    return view(clean);
  }

  const replace = (data, appId, edit) => {
    data.games = data.games.map((g) => (g.appId === appId ? edit(g) : g));
  };

  /** Fetch news for these games; returns the names of those with a fresh patch. */
  async function check(appIds) {
    const queue = [...appIds];
    const fresh = [];
    const worker = async () => {
      while (queue.length) {
        const appId = queue.shift();
        let news = null;
        let error = '';
        try {
          news = await steam.fetchNews(appId, net);
        } catch (err) {
          error = String(err.message || err);
        }
        change((data) => replace(data, appId, (before) => {
          if (!news) return { ...before, error };
          const after = tracker.applyNews(before, news, now());
          if (tracker.freshPatches(before, after).length) fresh.push(after.name);
          return after;
        }));
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    return fresh;
  }

  // What Steam says is on disk now; games no longer installed lose the note.
  function readInstalled() {
    const found = findInstalled();
    if (!found) return null;
    const byId = new Map(found.map((g) => [g.appId, g]));
    change((data) => {
      data.games = data.games.map((g) => {
        const here = byId.get(g.appId);
        return { ...g, installed: here ? { buildId: here.buildId, updatedAt: here.updatedAt } : null };
      });
    });
    return found;
  }

  return {
    async getState() {
      return view(store.load());
    },

    async search(query) {
      const value = String(query || '').trim().slice(0, 200);
      if (!value) return [];
      const appId = steam.appIdFromInput(value);
      const results = appId ? [await steam.appInfo(appId, net)].filter(Boolean) : await steam.searchGames(value, net);
      const tracked = new Set(store.load().games.map((g) => g.appId));
      return results.map((r) => ({ ...r, tracked: tracked.has(r.appId) }));
    },

    async addGame(game) {
      const appId = game && game.appId;
      if (!Number.isInteger(appId) || appId <= 0) return view(store.load());
      if (store.load().games.some((g) => g.appId === appId)) return view(store.load());
      change((data) => data.games.push(tracker.newGame({ appId, name: game.name, image: game.image }, now())));
      readInstalled();
      await check([appId]);
      return view(store.load());
    },

    async removeGame(appId) {
      return change((data) => { data.games = data.games.filter((g) => g.appId !== appId); });
    },

    async importInstalled() {
      const found = findInstalled();
      if (!found) return { error: 'NO_STEAM' };
      const have = new Set(store.load().games.map((g) => g.appId));
      const missing = found.filter((g) => !have.has(g.appId));
      // Newer games keep their picture at an address only the store knows.
      const images = new Map();
      for (const g of missing) {
        const info = await steam.appInfo(g.appId, net).catch(() => null);
        images.set(g.appId, (info && info.image) || `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${g.appId}/header.jpg`);
      }
      change((data) => {
        for (const g of missing) {
          if (data.games.some((known) => known.appId === g.appId)) continue;
          const image = images.get(g.appId);
          data.games.push(tracker.newGame({ appId: g.appId, name: g.name, image }, now()));
        }
      });
      readInstalled();
      await check(missing.map((g) => g.appId));
      return { added: missing.length, data: view(store.load()) };
    },

    async refreshAll() {
      readInstalled();
      const fresh = await check(store.load().games.map((g) => g.appId));
      return { fresh, data: view(store.load()) };
    },

    /** One game, or every game when no id is given. */
    async markSeen(appId) {
      return change((data) => {
        data.games = data.games.map((g) => (appId === undefined || appId === null || g.appId === appId ? tracker.markSeen(g, now()) : g));
      });
    },

    async togglePin(appId) {
      return change((data) => replace(data, appId, (g) => ({ ...g, pinned: !g.pinned })));
    },

    async saveSettings(patch) {
      return change((data) => { data.settings = { ...data.settings, ...patch }; });
    },

    async openUrl(raw) {
      let url;
      try {
        url = new URL(String(raw));
      } catch (err) {
        return;
      }
      if (url.protocol === 'https:' && HOSTS.has(url.hostname)) await openExternal(url.href);
    },

    async exportBackup() {
      return JSON.stringify({ app: 'game-update-tracker', ...store.load() }, null, 2);
    },

    async importBackup(content) {
      let raw;
      try {
        raw = JSON.parse(content);
      } catch (err) {
        return { error: 'BAD_FILE' };
      }
      if (!raw || raw.app !== 'game-update-tracker') return { error: 'BAD_FILE' };
      const data = sanitize(raw);
      store.save(data);
      return { data: view(data) };
    },
  };
}

module.exports = { createHandlers };
