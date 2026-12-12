'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  app, BrowserWindow, dialog, ipcMain, Menu, screen, shell, Tray,
} = require('electron');
const { CHANNELS, CHANGED_EVENT } = require('./ipcChannels');
const { createStore } = require('./store');
const { createHandlers } = require('./handlers');
const { createFetchWithTimeout } = require('./fetchWithTimeout');
const { createRateLimitedFetch } = require('./rateLimit');
const { steamRoot, libraryFolders, steamUserId } = require('./steamLocal');
const { installedGames, riotInstalled, epicInstalled } = require('./installed');
const launchers = require('./launchers');
const { loadWindowState, saveWindowState } = require('./windowState');
const { t } = require('../shared/i18n');

const APP_ID = 'com.gameupdatetracker.app';
const ICON = path.join(__dirname, '..', 'assets', 'icon.png');
const MAX_BACKUP_BYTES = 20 * 1024 * 1024;
// Passed by the Windows login item, so a start at sign-in stays in the tray.
const HIDDEN_ARG = '--hidden';

let win = null;
let tray = null;
let timer = null;
let quitting = false;
let background = false;

function createWindow(show = true) {
  const stateFile = path.join(app.getPath('userData'), 'window.json');
  const saved = loadWindowState(stateFile, screen.getAllDisplays().map((d) => d.workArea));
  win = new BrowserWindow({
    show,
    width: saved ? saved.width : 1100,
    height: saved ? saved.height : 750,
    ...(saved && saved.x !== undefined ? { x: saved.x, y: saved.y } : {}),
    title: 'Game Update Tracker',
    autoHideMenuBar: true,
    icon: ICON,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });
  if (saved && saved.maximized) win.maximize();
  let saveTimer = null;
  const remember = () => {
    if (!win || win.isMinimized()) return;
    const { x, y, width, height } = win.getNormalBounds();
    saveWindowState(stateFile, { x, y, width, height, maximized: win.isMaximized() });
  };
  const rememberSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(remember, 500); };
  for (const event of ['resize', 'move', 'maximize', 'unmaximize']) win.on(event, rememberSoon);
  // Keep the renderer on the local page.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  // With background checks on, closing the window only hides it to the tray.
  win.on('close', (event) => {
    if (background && !quitting) {
      event.preventDefault();
      win.hide();
    }
  });
  win.on('closed', () => { win = null; });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

function showWindow() {
  if (!win) createWindow();
  else {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
}

// A second copy would overwrite the same data file, so it only brings up the first one.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(start);
}

function start() {
  app.setAppUserModelId(APP_ID);
  const handlers = createHandlers({
    store: createStore(path.join(app.getPath('userData'), 'tracker-data.json')),
    // Retries sit outside the timeout, so each attempt gets its own.
    fetchFn: createRateLimitedFetch(createFetchWithTimeout()),
    now: () => new Date(),
    openExternal: (url) => shell.openExternal(url),
    findSteamUser: () => {
      const root = steamRoot();
      return root ? steamUserId(root) : null;
    },
    findInstalled: () => {
      const root = steamRoot();
      const programData = process.env.ProgramData || 'C:\\ProgramData';
      const lists = [
        root && installedGames(libraryFolders(root)).map((g) => ({
          id: `steam:${g.appId}`, source: 'steam', name: g.name, version: g.buildId, updatedAt: g.updatedAt,
        })),
        riotInstalled(programData),
        epicInstalled(programData),
        launchers.gog(),
        launchers.ubisoft(),
        launchers.battlenet(),
        launchers.ea(process.env.ProgramFiles || 'C:\\Program Files'),
        launchers.rockstar(process.env.ProgramFiles || 'C:\\Program Files'),
        launchers.xbox('CDEFGH'.split('').map((letter) => `${letter}:\\`)),
        launchers.minecraft(app.getPath('appData')),
        launchers.itch(app.getPath('appData')),
      ].filter(Boolean);
      return lists.length ? lists.flat() : null;
    },
  });

  async function backgroundCheck() {
    const { fresh, data } = await handlers.refreshAll();
    if (win) win.webContents.send(CHANGED_EVENT);
    // With the weekly summary on, single alerts are held back.
    const weekly = data.settings.weeklyDigest;
    const names = weekly ? await handlers.digest() : fresh;
    if (names.length && tray) {
      const more = names.length > 4 ? ` +${names.length - 4}` : '';
      tray.displayBalloon({
        title: t(data.settings.language, weekly ? 'notify.weekly' : 'notify.title', { count: names.length }),
        content: names.slice(0, 4).join(', ') + more,
        iconType: 'info',
      });
    }
  }

  function applyBackground(settings) {
    background = settings.background === true;
    clearInterval(timer);
    timer = null;
    if (!background) {
      if (tray) tray.destroy();
      tray = null;
      return;
    }
    if (!tray) {
      tray = new Tray(ICON);
      tray.on('click', showWindow);
      tray.on('balloon-click', showWindow);
    }
    const label = (key) => t(settings.language, key);
    tray.setToolTip(label('app.title'));
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: label('tray.open'), click: showWindow },
      { label: label('tray.check'), click: () => backgroundCheck().catch(() => {}) },
      { type: 'separator' },
      { label: label('tray.quit'), click: () => app.quit() },
    ]));
    timer = setInterval(() => backgroundCheck().catch(() => {}), settings.checkHours * 3600 * 1000);
  }

  // The portable build unpacks to a temporary folder, so the login item must point at
  // the .exe the user actually has. Running from source registers nothing.
  function applyLoginItem(settings) {
    if (!app.isPackaged) return;
    app.setLoginItemSettings({
      openAtLogin: settings.startWithWindows === true,
      path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath,
      args: [HIDDEN_ARG],
    });
  }

  const applySettings = (settings) => { applyBackground(settings); applyLoginItem(settings); };
  const handle = (name, fn) => ipcMain.handle(CHANNELS[name], (_event, ...args) => fn(...args));

  for (const name of ['getState', 'search', 'addGame', 'removeGame', 'importInstalled', 'refreshAll', 'markSeen', 'togglePin', 'toggleMute', 'play', 'restoreGame', 'toggleMajorOnly', 'setNoteSource', 'importWishlist', 'foundInstalled', 'setOrder', 'openUrl']) {
    handle(name, (...args) => handlers[name](...args));
  }
  handle('saveSettings', async (patch) => {
    const data = await handlers.saveSettings(patch);
    applySettings(data.settings);
    return data;
  });
  // Paths always come from a dialog here, never from the renderer.
  handle('exportBackup', async () => {
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      defaultPath: 'game-tracker-backup.json', filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { canceled: true };
    fs.writeFileSync(filePath, await handlers.exportBackup(), 'utf8');
    return { canceled: false };
  });
  handle('importBackup', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePaths[0]) return { canceled: true };
    if (fs.statSync(filePaths[0]).size > MAX_BACKUP_BYTES) return { error: 'BAD_FILE' };
    const result = await handlers.importBackup(fs.readFileSync(filePaths[0], 'utf8'));
    if (result.data) applySettings(result.data.settings);
    return result;
  });

  handlers.getState().then((data) => {
    applySettings(data.settings);
    // Without a tray to live in, a hidden window could not be reached.
    createWindow(!(process.argv.includes(HIDDEN_ARG) && data.settings.background === true));
  });
}
