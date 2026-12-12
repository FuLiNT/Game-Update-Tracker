'use strict';

// Sandboxed preload: may only require 'electron', so channel names are literals.
// test/ipc-contract.test.js keeps them in sync with ipcChannels.js.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getState: () => ipcRenderer.invoke('tracker:getState'),
  search: (query) => ipcRenderer.invoke('tracker:search', query),
  addGame: (game) => ipcRenderer.invoke('tracker:addGame', game),
  removeGame: (appId) => ipcRenderer.invoke('tracker:removeGame', appId),
  importInstalled: () => ipcRenderer.invoke('tracker:importInstalled'),
  refreshAll: () => ipcRenderer.invoke('tracker:refreshAll'),
  markSeen: (appId) => ipcRenderer.invoke('tracker:markSeen', appId),
  togglePin: (appId) => ipcRenderer.invoke('tracker:togglePin', appId),
  toggleMute: (id) => ipcRenderer.invoke('tracker:toggleMute', id),
  toggleMajorOnly: (id) => ipcRenderer.invoke('tracker:toggleMajorOnly', id),
  setNoteSource: (id, value) => ipcRenderer.invoke('tracker:setNoteSource', id, value),
  importWishlist: () => ipcRenderer.invoke('tracker:importWishlist'),
  foundInstalled: () => ipcRenderer.invoke('tracker:foundInstalled'),
  play: (id) => ipcRenderer.invoke('tracker:play', id),
  restoreGame: (record, index) => ipcRenderer.invoke('tracker:restoreGame', record, index),
  setOrder: (ids) => ipcRenderer.invoke('tracker:setOrder', ids),
  saveSettings: (patch) => ipcRenderer.invoke('tracker:saveSettings', patch),
  openUrl: (url) => ipcRenderer.invoke('tracker:openUrl', url),
  exportBackup: () => ipcRenderer.invoke('tracker:exportBackup'),
  importBackup: () => ipcRenderer.invoke('tracker:importBackup'),
  onChanged: (callback) => ipcRenderer.on('tracker:changed', () => callback()),
});
