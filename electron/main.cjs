'use strict';

const { app, BrowserWindow, WebContentsView, ipcMain, session, Menu, dialog, safeStorage, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { hostOf, isTrackerHost, clamp, parseOpenSearch } = require('../lib/core.js');
const aiCore = require('../lib/ai-core.js');
const memoryCore = require('../lib/memory-core.js');
const { createStore } = require('./store.cjs');
const { createAssistant, createKeyVault } = require('./ai.cjs');
const { createMemory } = require('./memory.cjs');
const { initAutoUpdate } = require('./updater.cjs');

const SMOKE = process.env.ORBIT_SMOKE === '1';
if (SMOKE) app.setPath('userData', path.join(require('node:os').tmpdir(), 'orbit-smoke-profile'));
const HOME_URL = `file://${path.join(__dirname, '..', 'index.html')}`;
const PAGE_MENU_SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'lib', 'page-menu.js'), 'utf8');
const tabs = new Map();
const pageMenus = new Map();
let mainWindow;
let assistant = null;
let memory = null;
let store = null;
let activeId = null;
let shieldsOn = true;
let blockedTotal = 0;
const blockedBySite = Object.create(null);

function validId(id) {
  return Number.isInteger(id) && id > 0;
}

function validRemoteUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function sendToUI(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}

function stateFor(tab, extra = {}) {
  const contents = tab.view.webContents;
  return {
    id: tab.id,
    url: tab.home ? '' : (contents.getURL() || tab.url || ''),
    title: tab.home ? 'New tab' : (contents.getTitle() || tab.title || 'New tab'),
    loading: contents.isLoading(),
    canGoBack: contents.canGoBack(),
    canGoForward: contents.canGoForward(),
    ...extra
  };
}

function sendState(tab, extra) {
  sendToUI('orbit:state', stateFor(tab, extra));
}

function setTabVisible(tab, visible) {
  if (mainWindow && !mainWindow.isDestroyed()) tab.view.setVisible(Boolean(visible));
}

function wireTab(tab) {
  const contents = tab.view.webContents;
  contents.on('did-start-loading', () => { pageMenus.delete(contents.id); sendState(tab); });
  contents.on('did-stop-loading', () => sendState(tab));
  contents.on('did-navigate', (_event, url) => { tab.url = url; tab.home = false; sendState(tab); });
  contents.on('did-navigate-in-page', (_event, url) => { tab.url = url; sendState(tab); });
  contents.on('page-title-updated', (_event, title) => { tab.title = title; sendState(tab); });
  contents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (isMainFrame && errorCode !== -3) sendState(tab, { error: { code: errorCode, description: errorDescription, url: validatedURL } });
  });
  contents.on('will-navigate', (event, url) => {
    if (!validRemoteUrl(url)) event.preventDefault();
  });
  contents.on('will-redirect', (event, url) => {
    if (!validRemoteUrl(url)) event.preventDefault();
  });
  contents.on('found-in-page', (_event, result) => {
    sendToUI('orbit:find-result', { id: tab.id, matches: result.matches || 0, active: result.activeMatchOrdinal || 0 });
  });
  // Links that ask for a new window open in a new Orbit tab instead.
  contents.setWindowOpenHandler(({ url }) => {
    const safeUrl = validRemoteUrl(url);
    if (safeUrl) sendToUI('orbit:open-url', { url: safeUrl, fromTab: tab.id });
    return { action: 'deny' };
  });
  // Right-click menu: save a page, a selection or an image to memory, or open a link in a new tab.
  // The menu is drawn inside the page as a dark HTML menu. Native Linux menus can show white text on a
  // see-through popup on some dark themes, and Wayland does not let a separate window open at the cursor.
  contents.on('context-menu', (_event, params) => {
    const labels = [];
    const actions = [];
    if (params.linkURL) {
      const safe = validRemoteUrl(params.linkURL);
      if (safe) {
        labels.push('Open link in new tab');
        actions.push(() => sendToUI('orbit:open-url', { url: safe, fromTab: tab.id }));
      }
    }
    if (params.srcURL) {
      labels.push('Save image to memory');
      actions.push(() => { saveImageFromPage(tab, params.srcURL).catch(() => {}); });
    }
    if (params.selectionText && params.selectionText.trim()) {
      labels.push('Save selection to memory');
      actions.push(() => { saveSelectionFromTab(tab, params.selectionText).catch(() => {}); });
    }
    labels.push('Save page to memory');
    actions.push(() => { savePageFromTab(tab).catch(() => {}); });
    showTabMenu(tab, labels, actions, params.x, params.y);
  });
}

function showTabMenu(tab, labels, actions, x, y) {
  const contents = tab.view.webContents;
  if (!contents || contents.isDestroyed()) return;
  pageMenus.set(contents.id, { actions });
  const px = Math.max(0, Math.round(Number(x) || 0));
  const py = Math.max(0, Math.round(Number(y) || 0));
  const code = `(() => { ${PAGE_MENU_SCRIPT} window.__orbitPageMenu && window.__orbitPageMenu.open(${JSON.stringify(labels)}, ${px}, ${py}); })()`;
  contents.executeJavaScript(code, true).catch(() => { pageMenus.delete(contents.id); });
}

function createTab(id) {
  const view = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      preload: path.join(__dirname, 'tab-preload.cjs')
    }
  });
  const tab = { id, view, url: '', title: 'New tab', home: true };
  tabs.set(id, tab);
  wireTab(tab);
  view.setVisible(false);
  if (mainWindow) mainWindow.contentView.addChildView(view);
  return tab;
}

function tabFor(id) {
  return validId(id) ? tabs.get(id) : undefined;
}

function navigateTab(id, url) {
  const tab = tabFor(id);
  const safeUrl = validRemoteUrl(url);
  if (!tab || !safeUrl) return false;
  tab.url = safeUrl;
  tab.home = false;
  tab.view.webContents.loadURL(safeUrl).catch(() => {});
  return true;
}

function installShields(ses) {
  ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
    if (!shieldsOn || details.resourceType === 'mainFrame') return callback({});
    let hostname = '';
    try { hostname = new URL(details.url).hostname; } catch { return callback({}); }
    if (!isTrackerHost(hostname)) return callback({});
    blockedTotal += 1;
    let site = '';
    for (const tab of tabs.values()) {
      if (tab.view.webContents.id === details.webContentsId) { site = hostOf(tab.url); break; }
    }
    const key = site || 'other';
    blockedBySite[key] = (blockedBySite[key] || 0) + 1;
    sendToUI('orbit:shield', { host: hostname, site: key, siteCount: blockedBySite[key], total: blockedTotal });
    callback({ cancel: true });
  });
}

/* ---------- extensions ---------- */
function extensionsFile() {
  return path.join(app.getPath('userData'), 'orbit-extensions.json');
}

function readExtensionPaths() {
  try {
    const list = JSON.parse(fs.readFileSync(extensionsFile(), 'utf8'));
    return Array.isArray(list) ? list.filter(p => typeof p === 'string' && p) : [];
  } catch {
    return [];
  }
}

function writeExtensionPaths(list) {
  try {
    fs.mkdirSync(path.dirname(extensionsFile()), { recursive: true });
    fs.writeFileSync(extensionsFile(), JSON.stringify([...new Set(list)], null, 2));
  } catch { /* keep the running extensions even if the file cannot be written */ }
}

function listExtensions() {
  try {
    return session.defaultSession.getAllExtensions().map(ext => ({
      id: ext.id,
      name: ext.name || 'Extension',
      version: ext.version || '',
      description: (ext.manifest && ext.manifest.description) || '',
      path: ext.path || ''
    }));
  } catch {
    return [];
  }
}

async function loadStoredExtensions() {
  for (const dir of readExtensionPaths()) {
    try { await session.defaultSession.loadExtension(dir, { allowFileAccess: true }); } catch { /* skip broken or removed folders */ }
  }
}

async function loadUnpackedExtension() {
  const picked = await dialog.showOpenDialog(mainWindow, {
    title: 'Load unpacked extension',
    buttonLabel: 'Load extension',
    properties: ['openDirectory']
  });
  if (picked.canceled || !picked.filePaths.length) return { cancelled: true, list: listExtensions() };
  const dir = picked.filePaths[0];
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    if (!manifest || !manifest.name || !manifest.version || !manifest.manifest_version) {
      return { ok: false, error: 'manifest.json needs name, version and manifest_version', list: listExtensions() };
    }
    const ext = await session.defaultSession.loadExtension(dir, { allowFileAccess: true });
    const paths = readExtensionPaths();
    const others = paths.filter(p => p !== dir);
    writeExtensionPaths([...others, dir]);
    return { ok: true, extension: { id: ext.id, name: ext.name, version: ext.version }, list: listExtensions() };
  } catch (err) {
    return { ok: false, error: (err && err.message) ? err.message : 'Could not load this folder', list: listExtensions() };
  }
}

async function removeExtensionById(id) {
  if (typeof id !== 'string' || !id) return { list: listExtensions() };
  const found = session.defaultSession.getAllExtensions().find(ext => ext.id === id);
  try { if (found) await session.defaultSession.removeExtension(id); } catch { /* already gone */ }
  if (found && found.path) writeExtensionPaths(readExtensionPaths().filter(p => p !== found.path));
  return { list: listExtensions() };
}

async function reloadExtensionById(id) {
  if (typeof id !== 'string' || !id) return { list: listExtensions() };
  const found = session.defaultSession.getAllExtensions().find(ext => ext.id === id);
  if (!found || !found.path) return { ok: false, error: 'Extension folder not found', list: listExtensions() };
  try {
    await session.defaultSession.removeExtension(id);
    const ext = await session.defaultSession.loadExtension(found.path, { allowFileAccess: true });
    return { ok: true, extension: { id: ext.id, name: ext.name, version: ext.version }, list: listExtensions() };
  } catch (err) {
    return { ok: false, error: (err && err.message) ? err.message : 'Could not reload this extension', list: listExtensions() };
  }
}

async function importSearchEngine(xmlUrl) {
  const url = validRemoteUrl(xmlUrl);
  if (!url) return { ok: false, error: 'Use an http:// or https:// address' };
  try {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { ok: false, error: 'Server returned HTTP ' + res.status };
    const text = await res.text();
    if (text.length > 200000) return { ok: false, error: 'File is too large' };
    const found = parseOpenSearch(text, res.url || url);
    if (!found) return { ok: false, error: 'No OpenSearch search address found' };
    return { ok: true, name: found.name, url: found.url };
  } catch (err) {
    return { ok: false, error: (err && err.name === 'TimeoutError') ? 'The server took too long to answer' : 'Could not fetch that address' };
  }
}

/* ---------- AI assistant ---------- */
async function readTabForAi(id, { selectionOnly = false } = {}) {
  const tab = tabFor(id);
  if (!tab || tab.home || !tab.url) return null;
  try {
    const data = await tab.view.webContents.executeJavaScript(`({
      title: document.title || '',
      url: location.href || '',
      selection: String(window.getSelection ? window.getSelection().toString() : ''),
      text: document.body ? String(document.body.innerText || '') : ''
    })`, true);
    const selection = String((data && data.selection) || '');
    const text = selectionOnly ? selection : String((data && data.text) || '');
    return {
      title: String((data && data.title) || tab.title || 'Untitled').slice(0, 200),
      url: String((data && data.url) || tab.url || ''),
      selection,
      text: aiCore.truncateText(text, selectionOnly ? 4000 : 12000)
    };
  } catch {
    return null;
  }
}

async function summarizeForUI(input = {}) {
  if (!assistant) return { ok: false, error: 'The AI assistant is not ready yet.' };
  const mode = aiCore.MODES.includes(input.mode) ? input.mode : 'summary';
  if (mode === 'memory' || mode === 'memory-ask') {
    if (!memory) return { ok: false, error: 'Memory is not ready yet.' };
    const question = typeof input.question === 'string' ? input.question.trim().slice(0, 1000) : '';
    if (mode === 'memory-ask' && !question) return { ok: false, error: 'Type a question first.' };
    const items = memoryCore.pickMemoryForAi(memory.list().items, question, 8);
    if (!items.length) return { ok: false, error: 'Save something to Memory first.' };
    return assistant.summarize({
      mode,
      memoryItems: items.map(item => ({ title: item.title, url: item.url, text: item.text, note: item.note, tags: item.tags })),
      question,
      history: input.history
    });
  }
  const selectionOnly = mode === 'selection';
  let ids;
  if (mode === 'tabs') {
    ids = [...tabs.values()].filter(tab => !tab.home && tab.url).map(tab => tab.id);
  } else if (Array.isArray(input.tabIds) && input.tabIds.length) {
    ids = input.tabIds.filter(validId);
  } else {
    ids = activeId === null ? [] : [activeId];
  }
  const pages = [];
  for (const id of ids.slice(0, 6)) {
    const page = await readTabForAi(id, { selectionOnly });
    if (!page) continue;
    if (selectionOnly) {
      if (!page.selection.trim()) continue;
    } else if (page.text.trim().length < 40) {
      continue;
    }
    pages.push(page);
  }
  if (!pages.length) {
    return { ok: false, error: selectionOnly ? 'Select some text in the page first.' : 'Open a page with text first.' };
  }
  return assistant.summarize({
    mode,
    pages,
    question: typeof input.question === 'string' ? input.question.slice(0, 1000) : '',
    history: input.history
  });
}

/* ---------- Personal memory ---------- */
function activeTabForMemory() {
  return activeId === null ? undefined : tabs.get(activeId);
}

function notifyMemory(result) {
  if (result && result.ok) sendToUI('orbit:memory-changed', { duplicate: Boolean(result.duplicate), kind: result.item && result.item.kind });
  else sendToUI('orbit:memory-changed', { error: (result && result.error) || 'Could not save to memory.' });
  return result;
}

async function savePageFromTab(tab) {
  if (!memory) return { ok: false, error: 'Memory is not ready yet.' };
  if (!tab) return { ok: false, error: 'Open a page first.' };
  const page = await readTabForAi(tab.id, {});
  if (!page) return { ok: false, error: 'Open a page first.' };
  if (page.text.trim().length < 40) return { ok: false, error: 'This page has no readable text to save.' };
  return notifyMemory(await memory.save({ kind: 'page', title: page.title, url: page.url, text: page.text }));
}

async function saveSelectionFromTab(tab, selectedText) {
  if (!memory) return { ok: false, error: 'Memory is not ready yet.' };
  if (!tab) return { ok: false, error: 'Open a page first.' };
  const page = await readTabForAi(tab.id, { selectionOnly: true });
  const text = String(selectedText !== undefined ? selectedText : ((page && page.selection) || ''));
  if (!text.trim()) return { ok: false, error: 'Select some text in the page first.' };
  return notifyMemory(await memory.save({ kind: 'selection', title: (page && page.title) || tab.title || 'Selection', url: (page && page.url) || tab.url || '', text }));
}

async function saveImageFromPage(tab, src) {
  if (!memory) return { ok: false, error: 'Memory is not ready yet.' };
  if (typeof src !== 'string' || !src.trim()) return { ok: false, error: 'There is no image to save.' };
  const title = tab && tab.title ? 'Image from ' + tab.title : 'Saved image';
  return notifyMemory(await memory.save({ kind: 'image', title: title.slice(0, 200), url: (tab && tab.url) || '', imageSrc: src }));
}

function registerIpc() {
  ipcMain.handle('orbit:navigate', (_event, { id, url } = {}) => navigateTab(id, url));
  ipcMain.handle('orbit:activate', (_event, { id } = {}) => {
    const tab = tabFor(id) || (validId(id) ? createTab(id) : undefined);
    if (!tab) return false;
    if (activeId !== null && tabs.has(activeId)) setTabVisible(tabs.get(activeId), false);
    activeId = id;
    setTabVisible(tab, !tab.home);
    sendState(tab);
    return true;
  });
  ipcMain.on('orbit:tab-menu-choose', (event, index) => {
    const menu = pageMenus.get(event.sender.id);
    pageMenus.delete(event.sender.id);
    if (!menu) return;
    const action = menu.actions[Number(index)];
    if (typeof action === 'function') action();
  });
  ipcMain.on('orbit:tab-menu-close', (event) => { pageMenus.delete(event.sender.id); });
  ipcMain.handle('orbit:close', (_event, { id } = {}) => {
    const tab = tabFor(id);
    if (!tab) return false;
    pageMenus.delete(tab.view.webContents.id);
    mainWindow.contentView.removeChildView(tab.view);
    tab.view.webContents.close();
    tabs.delete(id);
    if (activeId === id) activeId = null;
    return true;
  });
  ipcMain.handle('orbit:home', (_event, { id } = {}) => {
    const tab = tabFor(id);
    if (!tab) return false;
    tab.url = '';
    tab.title = 'New tab';
    tab.home = true;
    setTabVisible(tab, false);
    sendState(tab);
    return true;
  });
  ipcMain.handle('orbit:back', (_event, { id } = {}) => { const tab = tabFor(id); if (!tab || !tab.view.webContents.canGoBack()) return false; tab.view.webContents.goBack(); return true; });
  ipcMain.handle('orbit:forward', (_event, { id } = {}) => { const tab = tabFor(id); if (!tab || !tab.view.webContents.canGoForward()) return false; tab.view.webContents.goForward(); return true; });
  ipcMain.handle('orbit:reload', (_event, { id } = {}) => { const tab = tabFor(id); if (!tab) return false; tab.view.webContents.reload(); return true; });
  ipcMain.handle('orbit:set-bounds', (_event, bounds = {}) => {
    const tab = activeId === null ? undefined : tabs.get(activeId);
    if (!tab) return false;
    const numbers = ['x', 'y', 'width', 'height'].map((key) => Number(bounds[key]));
    if (numbers.some((value) => !Number.isFinite(value)) || numbers[2] < 0 || numbers[3] < 0) return false;
    tab.view.setBounds({ x: numbers[0], y: numbers[1], width: numbers[2], height: numbers[3] });
    return true;
  });
  ipcMain.handle('orbit:set-visible', (_event, visible) => {
    const tab = activeId === null ? undefined : tabs.get(activeId);
    if (!tab) return false;
    setTabVisible(tab, visible);
    return true;
  });
  ipcMain.handle('orbit:find', (_event, { id, text, forward, findNext } = {}) => {
    const tab = tabFor(id);
    if (!tab || typeof text !== 'string' || !text) return false;
    tab.view.webContents.findInPage(text, { forward: forward !== false, findNext: Boolean(findNext) });
    return true;
  });
  ipcMain.handle('orbit:stop-find', (_event, { id } = {}) => {
    const tab = tabFor(id);
    if (!tab) return false;
    tab.view.webContents.stopFindInPage('clearSelection');
    return true;
  });
  ipcMain.handle('orbit:zoom', (_event, { id, factor } = {}) => {
    const tab = tabFor(id);
    if (!tab || !Number.isFinite(Number(factor))) return false;
    const zoom = clamp(Number(factor), 0.5, 2.5);
    tab.view.webContents.setZoomFactor(zoom);
    return zoom;
  });
  ipcMain.handle('orbit:forget-site', async (_event, { origin } = {}) => {
    try {
      const safe = new URL(origin).origin;
      await session.defaultSession.clearStorageData({ origin: safe });
      return safe;
    } catch {
      return false;
    }
  });
  ipcMain.handle('orbit:clear-data', async () => {
    await session.defaultSession.clearStorageData();
    return true;
  });
  ipcMain.handle('orbit:set-shields', (_event, on) => {
    shieldsOn = Boolean(on);
    return { shields: shieldsOn, total: blockedTotal };
  });
  ipcMain.handle('orbit:get-shields', () => ({ shields: shieldsOn, total: blockedTotal }));
  ipcMain.handle('orbit:import-search', (_event, { url } = {}) => importSearchEngine(url));
  ipcMain.handle('orbit:extensions-list', () => listExtensions());
  ipcMain.handle('orbit:extensions-load', () => loadUnpackedExtension());
  ipcMain.handle('orbit:extensions-remove', (_event, { id } = {}) => removeExtensionById(id));
  ipcMain.handle('orbit:extensions-reload', (_event, { id } = {}) => reloadExtensionById(id));
  ipcMain.handle('orbit:ai-status', () => (assistant ? assistant.status() : null));
  ipcMain.handle('orbit:ai-configure', (_event, input = {}) => (assistant ? assistant.configure(input || {}) : { ok: false, error: 'The AI assistant is not ready yet.' }));
  ipcMain.handle('orbit:ai-clear-key', () => (assistant ? assistant.clearKey() : { ok: false, error: 'The AI assistant is not ready yet.' }));
  ipcMain.handle('orbit:ai-summarize', (_event, input = {}) => summarizeForUI(input || {}));
  ipcMain.handle('orbit:memory-list', () => {
    if (!memory) return { items: [], collections: [] };
    const st = memory.syncStatus();
    if (st && st.folder) memory.syncNow();
    return memory.list();
  });
  ipcMain.handle('orbit:memory-save-page', async (_event, { id } = {}) => savePageFromTab(tabFor(id) || activeTabForMemory()));
  ipcMain.handle('orbit:memory-save-selection', async (_event, { id } = {}) => saveSelectionFromTab(tabFor(id) || activeTabForMemory()));
  ipcMain.handle('orbit:memory-save-image', async (_event, input = {}) => {
    if (!memory) return { ok: false, error: 'Memory is not ready yet.' };
    const tab = activeTabForMemory();
    const pageUrl = validRemoteUrl(input && input.url) || (tab && tab.url) || '';
    const title = String((input && input.title) || 'Saved image').slice(0, 200);
    return notifyMemory(await memory.save({ kind: 'image', title, url: pageUrl, imageSrc: input && input.src }));
  });
  ipcMain.handle('orbit:memory-add-note', async (_event, { text } = {}) => {
    if (!memory) return { ok: false, error: 'Memory is not ready yet.' };
    return notifyMemory(await memory.save({ kind: 'note', title: '', text: typeof text === 'string' ? text : '' }));
  });
  ipcMain.handle('orbit:memory-update', (_event, input = {}) => (memory ? memory.update(String((input && input.id) || ''), input || {}) : { ok: false, error: 'Memory is not ready yet.' }));
  ipcMain.handle('orbit:memory-remove', (_event, { id } = {}) => (memory ? memory.remove(String(id || ''), { undo: true }) : { ok: false, error: 'Memory is not ready yet.' }));
  ipcMain.handle('orbit:memory-restore', (_event, { token } = {}) => (memory ? memory.restore(String(token || '')) : { ok: false, error: 'Memory is not ready yet.' }));
  ipcMain.handle('orbit:memory-collection-add', (_event, { name } = {}) => (memory ? memory.addCollection(name) : { ok: false, error: 'Memory is not ready yet.' }));
  ipcMain.handle('orbit:memory-collection-remove', (_event, { id } = {}) => (memory ? memory.removeCollection(String(id || ''), { undo: true }) : { ok: false, error: 'Memory is not ready yet.' }));
  ipcMain.handle('orbit:memory-image', (_event, { id } = {}) => (memory ? memory.imageData(String(id || '')) : ''));
  ipcMain.handle('orbit:memory-import', async () => {
    if (!memory) return { ok: false, error: 'Memory is not ready yet.' };
    try {
      const picked = await dialog.showOpenDialog(mainWindow, {
        title: 'Import Orbit memory',
        buttonLabel: 'Import',
        properties: ['openFile'],
        filters: [{ name: 'JSON', extensions: ['json'] }]
      });
      if (picked.canceled || !picked.filePaths.length) return { cancelled: true };
      return memory.importFile(picked.filePaths[0]);
    } catch {
      return { ok: false, error: 'Could not read the import file.' };
    }
  });
  ipcMain.handle('orbit:memory-sync-folder', async () => {
    if (!memory) return { ok: false, error: 'Memory is not ready yet.' };
    try {
      const picked = await dialog.showOpenDialog(mainWindow, {
        title: 'Choose a Memory sync folder',
        buttonLabel: 'Use this folder',
        properties: ['openDirectory', 'createDirectory']
      });
      if (picked.canceled || !picked.filePaths.length) return { cancelled: true };
      return memory.setSyncFolder(picked.filePaths[0]);
    } catch {
      return { ok: false, error: 'Could not set the sync folder.' };
    }
  });
  ipcMain.handle('orbit:memory-sync-now', () => (memory ? memory.syncNow() : { ok: false, error: 'Memory is not ready yet.' }));
  ipcMain.handle('orbit:memory-sync-status', () => (memory ? memory.syncStatus() : { ok: false, folder: '', lastSyncAt: 0, conflicts: [] }));
  ipcMain.handle('orbit:memory-sync-restore', (_event, { id } = {}) => (memory ? memory.restoreSyncConflict(String(id || '')) : { ok: false, error: 'Memory is not ready yet.' }));
  ipcMain.handle('orbit:memory-sync-dismiss', () => (memory ? memory.dismissSyncConflicts() : { ok: false, error: 'Memory is not ready yet.' }));
  ipcMain.handle('orbit:memory-export-data', () => (memory ? { ok: true, json: JSON.stringify(memory.exportData(), null, 2) } : { ok: false, error: 'Memory is not ready yet.' }));
  ipcMain.handle('orbit:memory-export', async () => {
    if (!memory) return { ok: false, error: 'Memory is not ready yet.' };
    try {
      const picked = await dialog.showSaveDialog(mainWindow, {
        title: 'Export Orbit memory',
        defaultPath: path.join(app.getPath('documents') || app.getPath('userData'), 'orbit-memory.json'),
        filters: [{ name: 'JSON', extensions: ['json'] }]
      });
      if (picked.canceled || !picked.filePath) return { cancelled: true };
      memory.exportToFile(picked.filePath);
      return { ok: true, path: picked.filePath };
    } catch {
      return { ok: false, error: 'Could not write the export file.' };
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 760,
    minHeight: 520,
    backgroundColor: '#0f1117',
    autoHideMenuBar: true,
    title: 'Orbit — Personal browser',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== HOME_URL) event.preventDefault();
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  if (SMOKE) {
    mainWindow.webContents.once('did-finish-load', () => {
      require('./smoke.cjs').run({ app, win: mainWindow, session, memory, store }).catch(() => {});
    });
  }
  mainWindow.loadURL(HOME_URL);
  createTab(1);
  activeId = 1;
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  nativeTheme.themeSource = 'dark';
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => callback());
  installShields(session.defaultSession);
  await loadStoredExtensions();
  store = createStore(path.join(app.getPath('userData'), 'orbit-store.json'));
  assistant = createAssistant({
    store,
    vault: createKeyVault({ filePath: path.join(app.getPath('userData'), 'orbit-ai-key.json'), safeStorage }),
    logger: (...args) => { if (!SMOKE) console.log('[orbit]', ...args); }
  });
  memory = createMemory({
    store,
    imagesDir: path.join(app.getPath('userData'), 'orbit-memory'),
    logger: (...args) => { if (!SMOKE) console.log('[orbit]', ...args); }
  });

  app.on('web-contents-created', (_event, contents) => contents.on('will-attach-webview', (event) => event.preventDefault()));
  registerIpc();
  createWindow();
  if (!SMOKE) initAutoUpdate({ app, dialog, getWindow: () => mainWindow });
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
