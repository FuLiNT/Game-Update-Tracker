'use strict';

// Everything the window can ask for. No Electron in here, so it runs under node:test.
const steam = require('./sources/steam');
const SOURCES = require('./sources');
const feeds = require('./sources/feed');
const itch = require('./sources/itch');
const tracker = require('./tracker');
const { isMinor } = require('../shared/insights');
const { sanitize } = require('./store');

const HOSTS = new Set([
  'store.steampowered.com', 'steamcommunity.com', 'steamstore-a.akamaihd.net',
  ...SOURCES.HOSTS,
]);
const header = (appId) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`;
const plainName = (name) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const PARALLEL = 4;
// One import asks the store about each game, so a long wishlist comes in over several.
const WISHLIST_STEP = 50;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * @param {object} deps
 * @param {{load: Function, save: Function}} deps.store
 * @param {Function} deps.fetchFn
 * @param {() => Date} deps.now
 * @param {(url: string) => Promise<any>} deps.openExternal
 * @param {() => object[]|null} deps.findInstalled installed games, or null without Steam
 */
function createHandlers({ store, fetchFn, now, openExternal, findInstalled, findSteamUser = () => null }) {
  const net = { fetch: fetchFn };

  // Where a game's full notes live, for the button that opens them in the browser.
  function pageOf(game, lang) {
    // Notes chosen by hand: their page is that source's, not the launcher's.
    if (game.noteSource) return game.noteSource.startsWith('steam:') ? `https://store.steampowered.com/app/${game.noteSource.slice(6)}/` : '';
    const own = SOURCES.of(game.source);
    if (own && own.page) return own.page(game, lang);
    return game.appId ? `https://store.steampowered.com/app/${game.appId}/` : '';
  }

  // The address that starts an installed game, built only from the checked id; or ''.
  function playUrl(game) {
    if (!game.installed) return '';
    if (game.source === 'steam') return `steam://rungameid/${game.appId}`;
    if (game.source === 'epic') return `com.epicgames.launcher://apps/${game.id.slice(5)}?action=launch&silent=true`;
    return '';
  }

  const view = (data) => ({
    ...data,
    games: data.games.map((g) => ({ ...g, isNew: tracker.isNew(g), page: pageOf(g, data.settings.language), canPlay: playUrl(g) !== '' })),
  });

  // Load, change, save with no await between, so two requests cannot undo each other.
  function change(edit) {
    const data = store.load();
    edit(data);
    const clean = sanitize(data);
    store.save(clean);
    return view(clean);
  }

  const replace = (data, id, edit) => {
    data.games = data.games.map((g) => (g.id === id ? edit(g) : g));
  };

  /** This game's news from wherever it is published, or null when nowhere is. */
  async function newsOf(game, settings) {
    const chosen = game.noteSource;
    if (chosen && !chosen.startsWith('steam:')) return feeds.fetchNews(chosen, net);
    const own = SOURCES.of(game.source);
    if (!chosen && own && own.news) return own.news(game, settings.language, net);
    const appId = chosen ? Number(chosen.slice(6)) : game.appId;
    if (appId) {
      const news = await steam.fetchNews(appId, net);
      return settings.titleFallback ? tracker.guessPatches(news) : news;
    }
    return game.source === 'xbox' ? feeds.xboxNews(game.name, net) : null;
  }

  /** Fetch news for these games; returns the names of those with a fresh patch. */
  async function check(ids) {
    const queue = [...ids];
    const fresh = [];
    const worker = async () => {
      while (queue.length) {
        const id = queue.shift();
        const { games, settings } = store.load();
        const game = games.find((g) => g.id === id);
        if (!game) continue;
        let news = null;
        let error = '';
        try {
          news = (await newsOf(game, settings)) || { patches: [], news: [] };
        } catch (err) {
          error = String(err.message || err);
        }
        change((data) => replace(data, id, (before) => {
          if (!news) return { ...before, error };
          const after = tracker.applyNews(before, news, now());
          const patched = tracker.freshPatches(before, after).filter((p) => !after.majorOnly || !isMinor(p.title));
          if (!after.muted && patched.length) fresh.push(after.name);
          return after;
        }));
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    return fresh;
  }

  // What the launchers say is on disk now. Returns the names of Epic games whose version
  // changed; for those without notes that is the only sign of an update.
  function readInstalled() {
    const found = findInstalled();
    if (!found) return [];
    const byId = new Map(found.map((g) => [g.id, g]));
    const updated = [];
    change((data) => {
      data.games = data.games.map((g) => {
        const here = byId.get(g.id);
        if (!here) return { ...g, installed: null };
        const next = { ...g, installed: { buildId: here.version, updatedAt: here.updatedAt } };
        if (SOURCES.VERSIONED.has(g.source) && here.version && here.version !== g.version) {
          if (g.version) {
            next.versionAt = now().toISOString();
            if (!g.muted) updated.push(g.name);
          }
          next.version = here.version;
        }
        return next;
      });
    });
    return updated;
  }

  /** The Steam app with exactly this name, for patch notes of a game bought elsewhere. */
  async function steamTwin(name) {
    const results = await steam.searchGames(name, net).catch(() => []);
    return results.find((r) => plainName(r.name) === plainName(name)) || null;
  }

  /** What a new record needs, for a search result or an installed game. */
  async function describe({ id, source, name, image, feed }) {
    if (source === 'steam') {
      const appId = Number(id.slice(6));
      // Newer games keep their picture at an address only the store knows.
      const known = image || ((await steam.appInfo(appId, net).catch(() => null)) || {}).image;
      return { id, source, appId, name, image: known || header(appId) };
    }
    if (SOURCES.TWINNED.has(source)) {
      const twin = await steamTwin(name);
      return { id, source, appId: twin ? twin.appId : 0, name, image: twin ? header(twin.appId) : '' };
    }
    if (source === 'itch' && !image) {
      const info = await itch.gameInfo(id.slice(5), net).catch(() => null);
      return { id, source, name, image: info ? info.image : '' };
    }
    return { id, source, name, image: image || '', feed };
  }

  return {
    async getState() {
      return view(store.load());
    },

    async search(query) {
      const value = String(query || '').trim().slice(0, 500);
      if (!value) return [];
      const tracked = new Set(store.load().games.map((g) => g.id));
      const mark = (list) => list.map((r) => ({ ...r, tracked: tracked.has(r.id) }));
      const asSteam = (r) => ({ id: `steam:${r.appId}`, source: 'steam', name: r.name, image: r.image });
      const appId = steam.appIdFromInput(value);
      if (appId) return mark([await steam.appInfo(appId, net)].filter(Boolean).map(asSteam));
      const itchId = itch.idFromUrl(value);
      if (itchId) {
        const info = await itch.gameInfo(itchId.slice(5), net);
        return mark([{ id: itchId, source: 'itch', ...info }]);
      }
      // Any other web address is taken to be a feed to follow.
      if (/^https:\/\//i.test(value)) {
        const { title } = await feeds.read(value, net);
        return mark([{ id: SOURCES.feedId(value), source: 'rss', name: title || new URL(value).hostname, image: '', feed: value }]);
      }
      const local = SOURCES.search(value);
      const [steamHits, ...storeHits] = await Promise.allSettled([
        steam.searchGames(value, net), SOURCES.of('gog').search(value, net), itch.search(value, net),
      ]);
      if (steamHits.status === 'rejected' && !local.length) throw steamHits.reason;
      return mark([
        ...local,
        ...(steamHits.status === 'fulfilled' ? steamHits.value.map(asSteam) : []),
        ...storeHits.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])),
      ]);
    },

    /** Track one search result. Games of the other launchers come in through import. */
    async addGame(found) {
      const id = String((found && found.id) || '');
      const source = id.split(':')[0];
      const key = id.slice(source.length + 1);
      const own = SOURCES.of(source);
      let record = null;
      if (source === 'steam' && /^[1-9]\d{0,8}$/.test(key)) record = { id, source, name: found.name, image: found.image };
      else if (own && own.games && Object.prototype.hasOwnProperty.call(own.games, key)) record = { id, source, name: own.games[key].name };
      else if (source === 'gog' && /^\d{1,12}$/.test(key)) record = { id, source, name: found.name, image: found.image };
      else if (source === 'itch' && itch.idFromUrl(itch.pageUrl(key)) === id) record = { id, source, name: found.name, image: found.image };
      else if (source === 'rss' && /^https:\/\//i.test(found.feed || '') && id === SOURCES.feedId(found.feed)) record = { id, source, name: found.name, feed: found.feed };
      if (!record || store.load().games.some((g) => g.id === id)) return view(store.load());
      const described = await describe(record);
      change((data) => data.games.push(tracker.newGame(described, now())));
      readInstalled();
      await check([id]);
      return view(store.load());
    },

    async removeGame(id) {
      return change((data) => { data.games = data.games.filter((g) => g.id !== id); });
    },

    async importInstalled() {
      const found = findInstalled();
      if (!found) return { error: 'NO_LAUNCHERS' };
      const have = new Set(store.load().games.map((g) => g.id));
      const records = [];
      for (const g of found.filter((f) => !have.has(f.id))) records.push(await describe(g));
      change((data) => {
        for (const record of records) {
          if (!data.games.some((g) => g.id === record.id)) data.games.push(tracker.newGame(record, now()));
        }
      });
      readInstalled();
      await check(records.map((r) => r.id));
      return { added: records.length, data: view(store.load()) };
    },

    async refreshAll() {
      const updated = readInstalled();
      const patched = await check(store.load().games.map((g) => g.id));
      return { fresh: [...new Set([...updated, ...patched])], data: view(store.load()) };
    },

    /** One game, or every game when no id is given. */
    async markSeen(id) {
      return change((data) => {
        data.games = data.games.map((g) => (id === undefined || id === null || g.id === id ? tracker.markSeen(g, now()) : g));
      });
    },

    /** The order the cards were dragged into. */
    async setOrder(ids) {
      const wanted = Array.isArray(ids) ? ids : [];
      const rank = (g) => (wanted.includes(g.id) ? wanted.indexOf(g.id) : wanted.length);
      return change((data) => { data.games.sort((a, b) => rank(a) - rank(b)); });
    },

    async toggleMute(id) {
      return change((data) => replace(data, id, (g) => ({ ...g, muted: !g.muted })));
    },

    async togglePin(id) {
      return change((data) => replace(data, id, (g) => ({ ...g, pinned: !g.pinned })));
    },

    async play(id) {
      const game = store.load().games.find((g) => g.id === id);
      const url = game ? playUrl(game) : '';
      if (url) await openExternal(url);
    },

    /** Undo a removal. The record goes back through the same whitelist as a backup. */
    async restoreGame(record, index) {
      return change((data) => {
        if (!record || data.games.some((g) => g.id === record.id)) return;
        data.games.splice(Number.isInteger(index) && index >= 0 ? index : data.games.length, 0, record);
      });
    },

    async toggleMajorOnly(id) {
      return change((data) => replace(data, id, (g) => ({ ...g, majorOnly: !g.majorOnly })));
    },

    /** A Steam game (link or number) or a feed address to read this game's notes from; '' undoes it. */
    async setNoteSource(id, value) {
      const wanted = String(value || '').trim().slice(0, 500);
      let noteSource = '';
      if (wanted) {
        const appId = steam.appIdFromInput(wanted);
        if (appId) noteSource = `steam:${appId}`;
        else if (/^https:\/\//i.test(wanted) && await feeds.read(wanted, net).then(() => true, () => false)) noteSource = wanted;
        else return { error: 'BAD_SOURCE' };
      }
      // Starting over, so the other source's old notes are neither shown nor announced.
      change((data) => replace(data, id, (g) => ({
        ...g, noteSource, patches: [], news: [], guessed: false, checkedAt: '', error: '', seenAt: now().toISOString(),
        image: g.image || (noteSource.startsWith('steam:') ? header(noteSource.slice(6)) : ''),
      })));
      await check([id]);
      return { data: view(store.load()) };
    },

    async importWishlist() {
      const user = findSteamUser();
      if (!user) return { error: 'NO_STEAM_USER' };
      const res = await fetchFn(`https://api.steampowered.com/IWishlistService/GetWishlist/v1/?steamid=${user}`);
      if (!res.ok) throw new Error(`Steam answered ${res.status}`);
      const body = await res.json();
      const items = (body && body.response && body.response.items) || [];
      // A private wishlist answers just like an empty one.
      if (!items.length) return { error: 'EMPTY_WISHLIST' };
      const have = new Set(store.load().games.map((g) => g.id));
      const rank = (i) => i.priority || Number.MAX_SAFE_INTEGER;
      const wanted = [...items].sort((a, b) => rank(a) - rank(b))
        .filter((i) => Number.isInteger(i.appid) && i.appid > 0 && !have.has(`steam:${i.appid}`));
      const records = [];
      for (const { appid } of wanted.slice(0, WISHLIST_STEP)) {
        const info = await steam.appInfo(appid, net).catch(() => null);
        if (info) records.push({ id: `steam:${appid}`, source: 'steam', appId: appid, name: info.name, image: info.image || header(appid) });
      }
      change((data) => {
        for (const record of records) {
          if (!data.games.some((g) => g.id === record.id)) data.games.push(tracker.newGame(record, now()));
        }
      });
      await check(records.map((r) => r.id));
      return { added: records.length, left: Math.max(0, wanted.length - WISHLIST_STEP), data: view(store.load()) };
    },

    /** How many installed games each launcher has, for the first screen. */
    async foundInstalled() {
      const counts = {};
      for (const { source } of findInstalled() || []) counts[source] = (counts[source] || 0) + 1;
      return counts;
    },

    /** Once a week: the names of the games patched in it. Otherwise nothing. */
    async digest() {
      const data = store.load();
      const since = Date.parse(data.digestAt);
      if (since && now().getTime() - since < WEEK_MS) return [];
      change((d) => { d.digestAt = now().toISOString(); });
      if (!since) return [];
      const recent = (p, g) => Date.parse(p.date) > since && (!g.majorOnly || !isMinor(p.title));
      return data.games.filter((g) => !g.muted && g.patches.some((p) => recent(p, g))).map((g) => g.name);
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
      if (url.protocol !== 'https:') return;
      // Feeds live anywhere, so an address the app itself stored is fine too.
      const stored = () => store.load().games.some((g) => [...g.patches, ...g.news].some((i) => i.url === String(raw)));
      if (HOSTS.has(url.hostname) || url.hostname.endsWith('.itch.io') || stored()) await openExternal(url.href);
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
