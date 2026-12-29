'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, value) => ipcRenderer.invoke(channel, value);
const on = (channel, callback) => {
  if (typeof callback !== 'function') return () => {};
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('orbit', {
  navigate: ({ id, url } = {}) => invoke('orbit:navigate', { id, url }),
  activate: (id) => invoke('orbit:activate', { id }),
  close: (id) => invoke('orbit:close', { id }),
  home: (id) => invoke('orbit:home', { id }),
  back: (id) => invoke('orbit:back', { id }),
  forward: (id) => invoke('orbit:forward', { id }),
  reload: (id) => invoke('orbit:reload', { id }),
  setBounds: ({ x, y, width, height } = {}) => invoke('orbit:set-bounds', { x, y, width, height }),
  setVisible: (visible) => invoke('orbit:set-visible', Boolean(visible)),
  findInPage: ({ id, text, forward, findNext } = {}) => invoke('orbit:find', { id, text, forward, findNext }),
  stopFind: (id) => invoke('orbit:stop-find', { id }),
  setZoom: ({ id, factor } = {}) => invoke('orbit:zoom', { id, factor }),
  forgetSite: (origin) => invoke('orbit:forget-site', { origin }),
  clearData: () => invoke('orbit:clear-data'),
  setShields: (on) => invoke('orbit:set-shields', Boolean(on)),
  getShields: () => invoke('orbit:get-shields'),
  importSearch: (url) => invoke('orbit:import-search', { url }),
  listExtensions: () => invoke('orbit:extensions-list'),
  loadExtension: () => invoke('orbit:extensions-load'),
  removeExtension: (id) => invoke('orbit:extensions-remove', { id }),
  reloadExtension: (id) => invoke('orbit:extensions-reload', { id }),
  aiStatus: () => invoke('orbit:ai-status'),
  aiConfigure: (settings) => invoke('orbit:ai-configure', settings || {}),
  aiClearKey: () => invoke('orbit:ai-clear-key'),
  aiSummarize: (input) => invoke('orbit:ai-summarize', input || {}),
  memoryList: () => invoke('orbit:memory-list'),
  memorySavePage: (input) => invoke('orbit:memory-save-page', input || {}),
  memorySaveSelection: (input) => invoke('orbit:memory-save-selection', input || {}),
  memorySaveImage: (input) => invoke('orbit:memory-save-image', input || {}),
  memoryAddNote: (input) => invoke('orbit:memory-add-note', input || {}),
  memoryUpdate: (input) => invoke('orbit:memory-update', input || {}),
  memoryRemove: (id) => invoke('orbit:memory-remove', { id }),
  memoryRestore: (token) => invoke('orbit:memory-restore', { token }),
  memoryAddCollection: (name) => invoke('orbit:memory-collection-add', { name }),
  memoryRemoveCollection: (id) => invoke('orbit:memory-collection-remove', { id }),
  memoryImage: (id) => invoke('orbit:memory-image', { id }),
  memoryExport: () => invoke('orbit:memory-export'),
  memoryExportData: () => invoke('orbit:memory-export-data'),
  memoryImport: () => invoke('orbit:memory-import'),
  memoryPickSyncFolder: () => invoke('orbit:memory-sync-folder'),
  memorySyncNow: () => invoke('orbit:memory-sync-now'),
  memorySyncStatus: () => invoke('orbit:memory-sync-status'),
  memorySyncRestore: (id) => invoke('orbit:memory-sync-restore', { id }),
  memorySyncDismiss: () => invoke('orbit:memory-sync-dismiss'),
  onMemoryChanged: (callback) => on('orbit:memory-changed', callback),
  onState: (callback) => on('orbit:state', callback),
  onFindResult: (callback) => on('orbit:find-result', callback),
  onShield: (callback) => on('orbit:shield', callback),
  onOpenUrl: (callback) => on('orbit:open-url', callback)
});
