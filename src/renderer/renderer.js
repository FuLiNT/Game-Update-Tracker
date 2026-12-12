'use strict';

(() => {
  const { t } = globalThis.GameTrackerI18n;
  const { relativeTime } = globalThis.GameTrackerRelativeTime;
  const { fuzzy, weekCounts, searchNotes, isMinor, parseNotes, freshness, stats } = globalThis.GameTrackerInsights;
  const effects = globalThis.GameTrackerEffects;
  const $ = (id) => document.getElementById(id);
  const all = (selector) => Array.from(document.querySelectorAll(selector));
  const api = window.api;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const LONG_BUTTONS = '#import-button, #refresh-button, #wishlist-button, #welcome-import, #welcome-wishlist';

  const CHOICES = {
    language: ['en', 'tr'],
    theme: ['system', 'dark', 'light', 'black', 'midnight', 'sepia'],
    accent: ['green', 'blue', 'purple', 'orange', 'pink'],
    density: ['comfortable', 'compact'],
    textSize: ['small', 'normal', 'large'],
    corners: ['square', 'normal', 'round'],
    layout: ['grid', 'list', 'large'],
  };
  const EFFECTS = ['animations', 'stagger', 'countUp', 'topButton', 'toasts', 'chart',
    'tilt', 'spotlight', 'aurora', 'particles', 'glass', 'zoom', 'shimmer', 'glow', 'confetti', 'ripple', 'hero', 'progress', 'freshness', 'richNotes', 'stats',
    'transitions', 'pauseIdle'];
  const CHECKS = ['autoRefresh', 'titleFallback', 'background', 'startWithWindows', 'weeklyDigest'];
  const SOURCE_NAMES = {
    steam: 'Steam', riot: 'Riot', epic: 'Epic', blizzard: 'Battle.net', gog: 'GOG', xbox: 'Xbox', ea: 'EA',
    ubisoft: 'Ubisoft', rockstar: 'Rockstar', minecraft: 'Minecraft', itch: 'itch.io', rss: 'RSS',
  };
  const LANGUAGE_NAMES = { en: 'English', tr: 'Türkçe' };
  const lightQuery = window.matchMedia('(prefers-color-scheme: light)');

  const state = { data: null, view: 'games', filter: 'all', source: 'all', text: '', results: null, open: null, busy: false, entered: false, query: '', found: null };
  const lang = () => state.data.settings.language;
  const tr = (key, params) => t(lang(), key, params);
  const ago = (date) => relativeTime(date, new Date(), lang());
  const day = (date) => new Intl.DateTimeFormat(lang(), { dateStyle: 'long' }).format(new Date(date));

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(label, onClick, className) {
    const node = el('button', className, label);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }

  // Cards are rebuilt on every change; a picture seen before must not flash in again.
  const loaded = new Set();

  function picture(src, className) {
    const img = el('img', className);
    img.alt = '';
    img.draggable = false;
    img.loading = loaded.has(src) ? 'eager' : 'lazy';
    img.addEventListener('load', () => loaded.add(src));
    img.addEventListener('error', () => img.classList.add('broken'));
    if (src) img.src = src;
    else img.classList.add('broken');
    return img;
  }

  // An undo has to be offered even when ordinary messages are switched off.
  function toast(message, actionLabel, action) {
    if (!state.data.settings.toasts && !action) return;
    const node = el('div', 'toast', message);
    if (action) node.append(button(actionLabel, () => { node.remove(); action(); }));
    $('toasts').append(node);
    setTimeout(() => node.remove(), action ? 8000 : 4000);
  }

  // One long request at a time, with a line saying what is going on.
  async function run(statusKey, work) {
    if (state.busy) return;
    state.busy = true;
    effects.busy(true);
    $('status').textContent = tr(statusKey);
    all(LONG_BUTTONS).forEach((b) => { b.disabled = true; });
    try {
      $('status').textContent = (await work()) || '';
    } catch (err) {
      $('status').textContent = tr('status.failed');
    } finally {
      state.busy = false;
      effects.busy(false);
      all(LONG_BUTTONS).forEach((b) => { b.disabled = false; });
    }
  }

  function setData(data) {
    state.data = data;
    render();
  }

  const latest = (game) => {
    const patch = game.patches[0] ? game.patches[0].date : '';
    return game.versionAt > patch ? game.versionAt : patch;
  };

  // Pinned games stay on top; "my order" is the order the games are stored in.
  function sortGames(games) {
    const { sort } = state.data.settings;
    return [...games].sort((a, b) => (b.pinned - a.pinned)
      || (sort === 'custom' ? 0 : (sort === 'updated' ? latest(b).localeCompare(latest(a)) : 0) || a.name.localeCompare(b.name, lang())));
  }

  function shownGames() {
    const needle = state.text.trim().toLocaleLowerCase(lang());
    return sortGames(state.data.games
      .filter((g) => (state.filter !== 'new' || g.isNew) && (state.filter !== 'installed' || g.installed))
      .filter((g) => state.source === 'all' || g.source === state.source)
      .filter((g) => !needle || g.name.toLocaleLowerCase(lang()).includes(needle)));
  }

  // Holding a card and dragging it onto another moves it there, starting from what is on screen.
  let dragged = null;

  async function moveGame(from, to) {
    const ids = sortGames(state.data.games).map((g) => g.id);
    const at = ids.indexOf(to);
    if (from === to || at < 0 || !ids.includes(from)) return;
    ids.splice(ids.indexOf(from), 1);
    ids.splice(at, 0, from);
    await api.setOrder(ids);
    setData(await api.saveSettings({ sort: 'custom' }));
  }

  function draggable(item, game) {
    item.draggable = true;
    item.title = tr('card.dragHint');
    const accepts = () => dragged && dragged.id !== game.id && dragged.pinned === game.pinned;
    item.addEventListener('dragstart', (event) => {
      dragged = game;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', game.id);
      item.classList.add('dragging');
    });
    item.addEventListener('dragend', () => {
      dragged = null;
      item.classList.remove('dragging');
    });
    item.addEventListener('dragover', (event) => {
      if (!accepts()) return;
      event.preventDefault();
      item.classList.add('drop-target');
    });
    item.addEventListener('dragleave', (event) => {
      if (!item.contains(event.relatedTarget)) item.classList.remove('drop-target');
    });
    item.addEventListener('drop', (event) => {
      event.preventDefault();
      item.classList.remove('drop-target');
      if (accepts()) moveGame(dragged.id, game.id);
    });
  }

  function count(node, value) {
    const from = Number(node.textContent) || 0;
    const { countUp, animations } = state.data.settings;
    if (!countUp || !animations || from === value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      node.textContent = String(value);
      return;
    }
    const start = performance.now();
    const step = (time) => {
      const part = Math.min(1, Math.max(0, (time - start) / 500));
      node.textContent = String(Math.round(from + (value - from) * part));
      if (part < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  async function remove(game) {
    const index = state.data.games.findIndex((g) => g.id === game.id);
    setData(await api.removeGame(game.id));
    toast(tr('toast.removed', { name: game.name }), tr('toast.undo'), async () => setData(await api.restoreGame(game, index)));
  }

  // The frame shines until its picture has loaded or failed.
  function artwork(game) {
    const art = el('div', game.image && !loaded.has(game.image) ? 'art loading' : 'art');
    const img = picture(game.image, 'cover');
    for (const event of ['load', 'error']) img.addEventListener(event, () => art.classList.remove('loading'));
    art.append(img);
    return art;
  }

  const playButton = (game) => button(tr('card.play'), () => api.play(game.id));

  // The most recently patched game, shown large.
  function renderHero() {
    const game = state.data.games.filter((g) => g.patches.length && !g.muted).sort((a, b) => latest(b).localeCompare(latest(a)))[0];
    const show = state.data.settings.hero && Boolean(game);
    $('hero').hidden = !show;
    if (!show) return;
    const words = el('div', 'hero-words');
    words.append(el('h2', '', game.name), el('p', '', game.patches[0].title), el('p', '', tr('card.lastPatch', { when: ago(game.patches[0].date) })));
    const row = el('div', 'row');
    row.append(button(tr('card.details'), () => openDetails(game.id), 'primary'));
    if (game.canPlay) row.append(playButton(game));
    words.append(row);
    $('hero').replaceChildren(picture(game.image), words);
  }

  function card(game) {
    const item = el('li', game.isNew ? 'card is-new' : 'card');
    const art = artwork(game);
    if (game.isNew) art.append(el('span', 'badge', tr('card.new')));
    const body = el('div', 'card-body');
    body.append(el('span', 'source', SOURCE_NAMES[game.source]), el('h3', '', game.name));
    let line = tr(game.checkedAt ? 'card.noPatch' : 'card.checking');
    if (game.checkedAt && ['epic', 'ea', 'ubisoft', 'rockstar'].includes(game.source) && !game.appId && !game.noteSource) line = tr('card.noSource');
    if (game.patches[0]) line = tr('card.lastPatch', { when: ago(game.patches[0].date) });
    body.append(el('p', 'when', line));
    if (game.versionAt) body.append(el('p', 'patch-title', tr('card.newVersion', { version: game.version, when: ago(game.versionAt) })));
    if (game.patches[0]) body.append(el('p', 'patch-title', game.patches[0].title));
    if (game.installed && game.installed.updatedAt) body.append(el('p', 'help', tr('card.installed', { when: ago(game.installed.updatedAt) })));
    if (game.error) body.append(el('p', 'error-text', tr('card.failed', { error: game.error })));
    const actions = el('div', 'card-actions');
    actions.append(button(tr('card.details'), () => openDetails(game.id), 'primary'));
    if (game.canPlay) actions.append(playButton(game));
    if (game.isNew) actions.append(button(tr('card.seen'), async () => setData(await api.markSeen(game.id))));
    actions.append(
      button(tr(game.pinned ? 'card.unpin' : 'card.pin'), async () => setData(await api.togglePin(game.id)), game.pinned ? 'active' : ''),
      button(tr(game.muted ? 'card.unmute' : 'card.mute'), async () => setData(await api.toggleMute(game.id)), game.muted ? 'active' : ''),
      button(tr('card.remove'), () => remove(game)),
    );
    body.append(actions);
    const bar = el('div', 'freshness');
    const fill = el('span');
    fill.style.width = `${freshness(latest(game), Date.now()) * 100}%`;
    bar.append(fill);
    item.append(art, bar, body);
    draggable(item, game);
    return item;
  }

  function renderGames() {
    const games = state.data.games;
    const week = Date.now() - 7 * DAY_MS;
    count($('sum-games'), games.length);
    count($('sum-new'), games.filter((g) => g.isNew).length);
    count($('sum-week'), games.reduce((sum, g) => sum + g.patches.filter((p) => Date.parse(p.date) >= week).length, 0));
    const shown = shownGames();
    renderHero();
    $('empty-games').hidden = shown.length > 0 || !games.length;
    $('empty-games').textContent = tr('empty.filter');
    renderWelcome(!games.length);
    // The entrance plays for the first cards only, not on every redraw.
    $('cards').classList.toggle('enter', !state.entered);
    $('cards').replaceChildren(...shown.map(card));
    if (shown.length) state.entered = true;
  }

  // Shown until there is a first game: what was found here and how to add it.
  function renderWelcome(empty) {
    $('welcome').hidden = !empty;
    if (!empty) return;
    const found = Object.entries(state.found || {});
    $('welcome-found').textContent = found.length
      ? tr('welcome.found', { list: found.map(([source, n]) => `${SOURCE_NAMES[source]} ${n}`).join(', ') })
      : (state.found ? tr('welcome.nothing') : '');
    if (state.found || state.counting) return;
    state.counting = true;
    api.foundInstalled().then((counts) => { state.found = counts; renderGames(); });
  }

  // Patches per week for the last twelve weeks, as an SVG so no inline styles are needed.
  function chart() {
    const counts = weekCounts(state.data.games.flatMap((g) => g.patches.map((p) => p.date)), Date.now());
    const most = Math.max(1, ...counts);
    const svg = (tag, attributes) => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
      return node;
    };
    const picture = svg('svg', { viewBox: '0 0 480 100', class: 'chart', role: 'img' });
    picture.setAttribute('aria-label', tr('chart.title'));
    counts.forEach((value, i) => {
      const height = Math.round((value / most) * 70);
      const bar = svg('rect', { x: i * 40 + 6, y: 80 - height, width: 28, height: Math.max(height, 1), rx: 3 });
      const hint = svg('title', {});
      hint.textContent = tr('chart.week', { count: value, ago: counts.length - 1 - i });
      bar.append(hint);
      const label = svg('text', { x: i * 40 + 20, y: 95 });
      label.textContent = String(value);
      picture.append(bar, label);
    });
    const box = el('section', 'panel');
    box.append(el('h2', '', tr('chart.title')), picture);
    return box;
  }

  function statsPanels() {
    const found = stats(state.data.games, Date.now());
    const box = el('div', 'stats');
    const panel = (title, rows, label) => {
      if (!rows.length) return;
      const most = Math.max(1, ...rows.map((r) => r[1]));
      const list = el('ul');
      for (const [name, value] of rows) {
        const item = el('li');
        const meter = el('span', 'meter');
        const fill = el('span');
        fill.style.width = `${(value / most) * 100}%`;
        meter.append(fill);
        item.append(el('span', '', SOURCE_NAMES[name] || name), meter, el('span', 'help', label(value)));
        list.append(item);
      }
      const section = el('section', 'panel');
      section.append(el('h2', '', tr(title)), list);
      box.append(section);
    };
    panel('stats.busiest', found.busiest, String);
    panel('stats.quiet', found.quiet, (days) => tr('stats.days', { count: days }));
    panel('stats.bySource', found.bySource, String);
    return box;
  }

  // Ctrl+K: jump to a game or run an action by typing part of its name.
  let paletteHits = [];
  let paletteAt = 0;

  function paletteItems() {
    const go = (view) => () => { state.view = view; render(); };
    return [
      ...state.data.games.map((g) => ({ label: g.name, kind: SOURCE_NAMES[g.source], run: () => openDetails(g.id) })),
      { label: tr('action.refresh'), run: refresh },
      { label: tr('action.import'), run: () => run('status.importing', importGames) },
      { label: tr('action.wishlist'), run: () => run('status.importing', importWishlist) },
      { label: tr('action.seenAll'), run: async () => setData(await api.markSeen()) },
      ...['games', 'activity', 'settings'].map((v) => ({ label: tr(`view.${v}`), run: go(v) })),
      ...['theme', 'layout', 'accent'].flatMap((key) => CHOICES[key].map((v) => ({ label: `${tr(`settings.${key}`)}: ${tr(`${key}.${v}`)}`, run: () => save({ [key]: v }) }))),
    ];
  }

  function choose(item) {
    $('palette').close();
    if (item) item.run();
  }

  function renderPalette() {
    const query = $('palette-input').value.trim();
    paletteHits = paletteItems()
      .map((item) => ({ ...item, score: fuzzy(query, item.label) }))
      .filter((item) => item.score !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, 9);
    paletteAt = Math.min(paletteAt, Math.max(0, paletteHits.length - 1));
    $('palette-list').replaceChildren(...paletteHits.map((item, i) => {
      const row = el('li');
      const pick = button('', () => choose(item), i === paletteAt ? 'active' : '');
      pick.append(el('span', '', item.label), el('span', 'help', item.kind || ''));
      row.append(pick);
      return row;
    }));
  }

  function openPalette() {
    if ($('palette').open || $('details').open) return;
    $('palette-input').value = '';
    paletteAt = 0;
    renderPalette();
    $('palette').showModal();
  }

  function wirePalette() {
    window.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openPalette();
      }
    });
    $('palette-input').addEventListener('input', () => { paletteAt = 0; renderPalette(); });
    $('palette-input').addEventListener('keydown', (event) => {
      const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (move && paletteHits.length) {
        event.preventDefault();
        paletteAt = (paletteAt + move + paletteHits.length) % paletteHits.length;
        renderPalette();
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        choose(paletteHits[paletteAt]);
      }
    });
    $('palette').addEventListener('click', (event) => { if (event.target === $('palette')) $('palette').close(); });
  }

  // Offers only the launchers that have a game in the list.
  function renderSources() {
    const present = [...new Set(state.data.games.map((g) => g.source))];
    if (!present.includes(state.source)) state.source = 'all';
    const options = [['all', tr('source.all')], ...present.map((s) => [s, SOURCE_NAMES[s]])];
    $('source-select').replaceChildren(...options.map(([value, label]) => {
      const option = el('option', '', label);
      option.value = value;
      return option;
    }));
    $('source-select').value = state.source;
  }

  function renderActivity() {
    const since = Date.now() - 90 * DAY_MS;
    const items = state.data.games
      .flatMap((g) => g.patches.filter((p) => Date.parse(p.date) >= since).map((p) => ({ game: g, patch: p })))
      .sort((a, b) => b.patch.date.localeCompare(a.patch.date));
    const view = $('activity-list');
    view.replaceChildren();
    if (state.query.trim().length > 1) {
      renderMatches(view);
      return;
    }
    if (state.data.settings.chart && state.data.games.length) view.append(chart());
    if (state.data.settings.stats && state.data.games.length) view.append(statsPanels());
    if (!items.length) view.append(el('p', 'help', tr('empty.activity')));
    let group = '';
    let list = null;
    for (const { game, patch } of items) {
      const label = day(patch.date);
      if (label !== group) {
        group = label;
        list = el('ul', 'feed panel');
        view.append(el('h2', '', label), list);
      }
      const row = el('li');
      const open = button('', () => openDetails(game.id), 'feed-row');
      const words = el('span', 'feed-text');
      words.append(el('strong', '', game.name), el('span', '', patch.title));
      open.append(picture(game.image, 'thumb'), words);
      if (patch.date > game.seenAt) open.append(el('span', 'badge', tr('card.new')));
      row.append(open);
      list.append(row);
    }
  }

  function renderMatches(view) {
    const matches = searchNotes(state.data.games, state.query);
    if (!matches.length) view.append(el('p', 'help', tr('search.none')));
    const list = el('ul', 'feed panel');
    for (const { game, item, snippet } of matches) {
      const row = el('li');
      const open = button('', () => openDetails(game.id), 'feed-row');
      const words = el('span', 'feed-text');
      words.append(el('strong', '', `${game.name} · ${day(item.date)}`), el('span', '', item.title), el('span', 'help', snippet));
      open.append(picture(game.image, 'thumb'), words);
      row.append(open);
      list.append(row);
    }
    if (matches.length) view.append(list);
  }

  // Where this game's notes come from, and whether small fixes are announced.
  function gameOptions(game) {
    const box = el('div', 'game-options');
    const major = el('label', 'switch');
    const check = el('input');
    check.type = 'checkbox';
    check.checked = game.majorOnly;
    check.addEventListener('change', async () => setData(await api.toggleMajorOnly(game.id)));
    major.append(check, el('span', '', tr('details.majorOnly')));
    const chooser = el('details', 'note');
    const input = el('input');
    input.type = 'search';
    input.maxLength = 500;
    input.placeholder = tr('details.sourcePlaceholder');
    input.value = game.noteSource.startsWith('steam:') ? game.noteSource.slice(6) : game.noteSource;
    input.dataset.shown = input.value;
    const problem = el('p', 'error-text');
    const apply = async (value) => {
      const result = await api.setNoteSource(game.id, value);
      if (result.error) problem.textContent = tr(`error.${result.error}`);
      else setData(result.data);
    };
    const row = el('div', 'row');
    row.append(button(tr('details.sourceSave'), () => apply(input.value), 'primary'));
    if (game.noteSource) row.append(button(tr('details.sourceReset'), () => apply('')));
    chooser.append(el('summary', '', tr('details.source')), el('p', 'help', tr('details.sourceHelp')), input, row, problem);
    box.append(major, chooser);
    return box;
  }

  function noteBody(text) {
    if (!state.data.settings.richNotes) return el('p', 'note-text', text);
    const box = el('div', 'rich');
    let list = null;
    for (const block of parseNotes(text)) {
      if (block.type === 'li') {
        if (!list) box.append(list = el('ul'));
        list.append(el('li', '', block.text));
      } else {
        list = null;
        box.append(el(block.type === 'h' ? 'h4' : 'p', '', block.text));
      }
    }
    return box;
  }

  function noteList(items) {
    if (!items.length) return [el('p', 'help', tr('details.none'))];
    return items.map((item, index) => {
      const box = el('details', 'note');
      box.open = index === 0;
      const summary = el('summary', '', `${day(item.date)} · ${item.title}`);
      if (isMinor(item.title)) summary.append(el('span', 'source', tr('details.minor')));
      box.append(summary, noteBody(item.text));
      if (item.url) box.append(button(tr('details.open'), () => api.openUrl(item.url)));
      return box;
    });
  }

  // A background check redraws the dialog; open notes and a half-typed address must survive.
  const sectionKey = (box) => box.querySelector('summary').textContent;

  function keepDetails() {
    const boxes = [...$('details-body').querySelectorAll('details')];
    const input = $('details-body').querySelector('input[type="search"]');
    return {
      open: new Map(boxes.map((box) => [sectionKey(box), box.open])),
      // Only what the person changed; otherwise the redrawn value stands.
      typed: input && input.value !== input.dataset.shown ? input.value : null,
      scroll: $('details').scrollTop,
    };
  }

  function restoreDetails({ open, typed, scroll }) {
    for (const box of $('details-body').querySelectorAll('details')) {
      if (open.has(sectionKey(box))) box.open = open.get(sectionKey(box));
    }
    const input = $('details-body').querySelector('input[type="search"]');
    if (input && typed !== null) input.value = typed;
    $('details').scrollTop = scroll;
  }

  function fillDetails() {
    const game = state.data.games.find((g) => g.id === state.open);
    if (!game) {
      $('details').close();
      return;
    }
    const before = $('details-body').dataset.game === game.id ? keepDetails() : null;
    $('details-body').dataset.game = game.id;
    $('details-title').textContent = game.name;
    $('details-body').replaceChildren(
      ...(game.page ? [button(tr('card.store'), () => api.openUrl(game.page))] : []),
      ...(game.canPlay ? [playButton(game)] : []),
      gameOptions(game),
      el('h3', '', tr('details.patches')),
      ...(game.guessed ? [el('p', 'help', tr('details.guessed'))] : []),
      ...noteList(game.patches),
      el('h3', '', tr('details.news')), ...noteList(game.news),
    );
    if (before) restoreDetails(before);
  }

  async function importWishlist() {
    const result = await api.importWishlist();
    if (result.error) return tr(`error.${result.error}`);
    setData(result.data);
    toast(tr('toast.imported', { count: result.added }));
    return result.left ? tr('status.wishlistLeft', { count: result.left }) : '';
  }

  async function openDetails(id) {
    state.open = id;
    delete $('details-body').dataset.game;
    fillDetails();
    $('details').showModal();
    const game = state.data.games.find((g) => g.id === id);
    if (game && game.isNew) setData(await api.markSeen(id));
  }

  function renderResults() {
    $('results-panel').hidden = state.results === null;
    if (state.results === null) return;
    const rows = state.results.map((found) => {
      const row = el('li', 'result');
      const tracked = state.data.games.some((g) => g.id === found.id);
      const add = button(tr(tracked ? 'search.tracked' : 'search.add'), async () => {
        add.disabled = true;
        await run('status.checking', async () => setData(await api.addGame(found)));
      }, tracked ? '' : 'primary');
      add.disabled = tracked;
      row.append(picture(found.image, 'thumb'), el('span', 'result-name', found.name), el('span', 'source', SOURCE_NAMES[found.source]), add);
      return row;
    });
    $('results').replaceChildren(...(rows.length ? rows : [el('li', 'help', tr('search.none'))]));
  }

  function field(key) {
    const label = el('label', 'field');
    const select = el('select');
    select.id = `set-${key}`;
    for (const value of CHOICES[key]) {
      const option = el('option', '', key === 'language' ? LANGUAGE_NAMES[value] : tr(`${key}.${value}`));
      option.value = value;
      select.append(option);
    }
    select.value = state.data.settings[key];
    select.addEventListener('change', () => save({ [key]: select.value }));
    label.append(el('span', '', tr(`settings.${key}`)), select);
    return label;
  }

  function toggle(key) {
    const label = el('label', 'switch');
    const box = el('input');
    box.type = 'checkbox';
    box.id = `set-${key}`;
    box.checked = state.data.settings[key] === true;
    box.addEventListener('change', () => save({ [key]: box.checked }));
    label.append(box, el('span', '', tr(`settings.${key}`)));
    return label;
  }

  function hoursField() {
    const label = el('label', 'field');
    const select = el('select');
    select.id = 'set-checkHours';
    for (const hours of [1, 3, 6, 12, 24]) {
      const option = el('option', '', String(hours));
      option.value = String(hours);
      select.append(option);
    }
    select.value = String(state.data.settings.checkHours);
    select.disabled = !state.data.settings.background;
    select.addEventListener('change', () => save({ checkHours: Number(select.value) }));
    label.append(el('span', '', tr('settings.checkHours')), select);
    return label;
  }

  function renderSettings() {
    const focused = document.activeElement && document.activeElement.id;
    $('choices').replaceChildren(...Object.keys(CHOICES).map(field));
    $('effects').replaceChildren(...EFFECTS.map(toggle));
    $('checks').replaceChildren(...CHECKS.map(toggle), hoursField());
    if (focused && focused.startsWith('set-')) $(focused).focus();
  }

  function applyLooks() {
    const s = state.data.settings;
    const palette = s.theme === 'system' ? (lightQuery.matches ? 'light' : 'dark') : s.theme;
    const root = document.documentElement.dataset;
    root.palette = palette;
    root.theme = palette === 'light' || palette === 'sepia' ? 'light' : 'dark';
    for (const key of ['accent', 'density', 'corners']) root[key] = s[key];
    root.text = s.textSize;
    root.layout = s.layout;
    effects.apply(s);
    root.effects = s.animations ? 'on' : 'off';
    root.stagger = s.stagger ? 'on' : 'off';
    document.documentElement.lang = s.language;
  }

  function showTopButton() {
    $('top-button').hidden = !(state.data && state.data.settings.topButton && window.scrollY > 400);
  }

  function render() {
    applyLooks();
    for (const node of all('[data-i18n]')) node.textContent = tr(node.dataset.i18n);
    for (const node of all('[data-i18n-placeholder]')) node.placeholder = tr(node.dataset.i18nPlaceholder);
    for (const node of all('[data-i18n-title]')) node.title = tr(node.dataset.i18nTitle);
    document.title = tr('app.title');
    for (const node of all('[data-view]')) node.classList.toggle('active', node.dataset.view === state.view);
    for (const node of all('[data-filter]')) node.classList.toggle('active', node.dataset.filter === state.filter);
    for (const name of ['games', 'activity', 'settings']) $(`view-${name}`).hidden = name !== state.view;
    $('sort-select').value = state.data.settings.sort;
    renderSources();
    renderGames();
    renderActivity();
    renderSettings();
    renderResults();
    if ($('details').open) fillDetails();
    showTopButton();
  }

  const save = async (patch) => {
    setData(await api.saveSettings(patch));
    // Riot writes its notes in the app's language.
    if (patch.language && state.data.games.some((g) => g.source === 'riot')) refresh();
  };

  const refresh = () => run('status.checking', async () => {
    const { fresh, data } = await api.refreshAll();
    setData(data);
    toast(fresh.length ? tr('toast.fresh', { names: fresh.slice(0, 4).join(', ') }) : tr('toast.checked'));
    if (fresh.length) effects.confetti();
  });

  // Returns the problem to leave on the status line, if any.
  async function importGames() {
    const result = await api.importInstalled();
    if (result.error) return tr(`error.${result.error}`);
    setData(result.data);
    toast(tr('toast.imported', { count: result.added }));
    return '';
  }

  function wireKeys() {
    window.addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName) || document.querySelector('dialog[open]')) return;
      const view = { 1: 'games', 2: 'activity', 3: 'settings' }[event.key];
      if (view) {
        state.view = view;
        render();
      } else if (event.key === '/') {
        event.preventDefault();
        $('search-input').focus();
      } else if (event.key === '?') {
        $('help-dialog').showModal();
      } else if (event.key.toLowerCase() === 'r') {
        refresh();
      }
    });
    $('help-dialog').addEventListener('click', (event) => { if (event.target === $('help-dialog')) $('help-dialog').close(); });
  }

  function wire() {
    $('search-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const query = $('search-input').value.trim();
      if (!query) return;
      run('status.searching', async () => {
        state.results = await api.search(query);
        renderResults();
      });
    });
    $('results-close').addEventListener('click', () => { state.results = null; renderResults(); });
    $('import-button').addEventListener('click', () => run('status.importing', importGames));
    $('welcome-import').addEventListener('click', () => run('status.importing', importGames));
    for (const id of ['wishlist-button', 'welcome-wishlist']) $(id).addEventListener('click', () => run('status.importing', importWishlist));
    $('welcome-search').addEventListener('click', () => $('search-input').focus());
    $('note-search').addEventListener('input', () => { state.query = $('note-search').value; renderActivity(); });
    $('refresh-button').addEventListener('click', refresh);
    for (const node of all('[data-view]')) node.addEventListener('click', () => { state.view = node.dataset.view; render(); });
    for (const node of all('[data-filter]')) node.addEventListener('click', () => { state.filter = node.dataset.filter; render(); });
    $('source-select').addEventListener('change', () => { state.source = $('source-select').value; renderGames(); });
    $('filter-input').addEventListener('input', () => { state.text = $('filter-input').value; renderGames(); });
    $('sort-select').addEventListener('change', () => save({ sort: $('sort-select').value }));
    $('seen-all').addEventListener('click', async () => setData(await api.markSeen()));
    $('export-button').addEventListener('click', async () => {
      const result = await api.exportBackup();
      if (!result.canceled) toast(tr('toast.saved'));
    });
    $('restore-button').addEventListener('click', async () => {
      const result = await api.importBackup();
      if (result.error) $('status').textContent = tr(`error.${result.error}`);
      if (result.data) {
        setData(result.data);
        toast(tr('toast.restored'));
      }
    });
    $('details-close').addEventListener('click', () => $('details').close());
    $('top-button').addEventListener('click', () => window.scrollTo({ top: 0, behavior: state.data.settings.animations ? 'smooth' : 'auto' }));
    window.addEventListener('scroll', showTopButton, { passive: true });
    lightQuery.addEventListener('change', applyLooks);
    api.onChanged(async () => setData(await api.getState()));
    wirePalette();
    wireKeys();
  }

  api.getState().then((data) => {
    wire();
    setData(data);
    if (data.settings.autoRefresh && data.games.length) refresh();
  });
})();
