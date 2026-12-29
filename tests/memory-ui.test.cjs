'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('memory view is wired into the existing layout', () => {
  const html = read('index.html');
  const css = read('extras.css');
  const app = read('app.js');
  const ui = read('ui.js');
  const view = read('lib/memory-ui.js');
  assert.match(html, /<button class="tool-button" id="memoryButton" type="button" data-action="show-view" data-view="memory"/);
  assert.match(app, /'memory'/);
  assert.match(app, /initMemory\(\);/);
  assert.match(ui, /app\.view === 'memory'[\s\S]*renderMemoryView\(\)[\s\S]*memoryAfterRender\(\)/);
  assert.match(ui, /data-action="show-view" data-view="memory"/);
  assert.match(css, /\.mem-item\{/);
  assert.match(css, /\.mem-chip\{/);
  for (const fn of ['initMemory', 'renderMemoryView', 'memoryAfterRender', 'memoryAction', 'memorySaveItem', 'memoryRenderList', 'memoryRenderCollections', 'memoryUndo']) {
    assert.match(view, new RegExp(`function ${fn}\\(`), fn);
  }
  for (const act of ['save-page', 'save-selection', 'add-note', 'add-collection', 'filter-collection', 'filter-tag', 'delete', 'export', 'import', 'choose-sync-folder', 'sync-now', 'show-more']) {
    assert.ok(view.includes(`'${act}'`), act);
  }
  assert.equal(view.includes('localStorage'), false, 'memory view must not use localStorage');
  assert.match(view, /window\.orbit\.memoryList/);
  assert.match(view, /OrbitMemory\.searchItems/);
  assert.match(view, /img\.hidden = false/);
  assert.match(view, /cachedImage/);
  assert.match(view, /OrbitMemory\.noteBody/);
  assert.match(view, /Page already in memory/);
  assert.match(view, /Selection already in memory/);
  assert.match(view, /Note already in memory/);
  assert.match(view, /image: 'Image'/);
  assert.match(view, /already in memory`/);
  assert.equal((view.match(/data-memory="delete"/g) || []).length, 1, 'one delete control per item');
  assert.equal(view.includes('mem-open'), false, 'no separate Open page button');
  assert.equal(css.includes('.mem-open'), false);
  assert.match(view, /memoryState\.openEdit/);
  assert.match(view, /data-edit-id=/);
  assert.match(view, /details\.open/);
  assert.match(view, /function memoryShowError\(/);
  assert.match(view, /memoryShowError\(''\)/);
  assert.match(view, /Write something first\./);
});

test('memory bridge uses main-process IPC and a dedicated image folder', () => {
  const main = read('electron/main.cjs');
  const preload = read('electron/preload.cjs');
  const memory = read('electron/memory.cjs');
  const channels = ['orbit:memory-list', 'orbit:memory-save-page', 'orbit:memory-save-selection', 'orbit:memory-save-image', 'orbit:memory-add-note', 'orbit:memory-update', 'orbit:memory-remove', 'orbit:memory-restore', 'orbit:memory-collection-add', 'orbit:memory-collection-remove', 'orbit:memory-image', 'orbit:memory-export', 'orbit:memory-export-data', 'orbit:memory-import', 'orbit:memory-sync-folder', 'orbit:memory-sync-now', 'orbit:memory-sync-status', 'orbit:memory-sync-restore', 'orbit:memory-sync-dismiss'];
  for (const channel of channels) {
    assert.ok(main.includes(`'${channel}'`), channel);
    assert.ok(preload.includes(`invoke('${channel}'`), channel);
  }
  for (const fn of ['memoryList:', 'memorySavePage:', 'memorySaveSelection:', 'memorySaveImage:', 'memoryAddNote:', 'memoryUpdate:', 'memoryRemove:', 'memoryRestore:', 'memoryAddCollection:', 'memoryRemoveCollection:', 'memoryImage:', 'memoryExport:', 'memoryExportData:', 'memoryImport:', 'memoryPickSyncFolder:', 'memorySyncNow:', 'memorySyncStatus:', 'memorySyncRestore:', 'memorySyncDismiss:', 'onMemoryChanged:']) {
    assert.ok(preload.includes(fn), fn);
  }
  assert.match(main, /createMemory/);
  assert.match(main, /orbit-memory/);
  assert.match(main, /orbit:memory-changed/);
  assert.match(main, /context-menu/);
  assert.match(main, /Save image to memory/);
  assert.match(main, /showTabMenu/);
  assert.match(main, /tab-preload\.cjs/);
  assert.match(main, /orbit:tab-menu-choose/);
  assert.match(main, /page-menu\.js/);
  assert.doesNotMatch(main, /Menu\.buildFromTemplate/);
  assert.match(main, /nativeTheme\.themeSource = 'dark'/);
  const pageMenu = read('lib/page-menu.js');
  assert.match(pageMenu, /#1c2030/);
  assert.match(pageMenu, /#e9ebf4/);
  assert.match(pageMenu, /orbitTabMenu\.choose/);
  assert.match(pageMenu, /Escape/);
  const tabPreload = read('electron/tab-preload.cjs');
  assert.match(tabPreload, /exposeInMainWorld\('orbitTabMenu'/);
  assert.match(memory, /3 \* 1024 \* 1024/);
  assert.match(memory, /image\/svg\+xml/);
  assert.match(memory, /exportMemory/);
});

test('memory view offers undo, import, folder sync, paging and labelled controls', () => {
  const app = read('app.js');
  const css = read('extras.css');
  const view = read('lib/memory-ui.js');
  assert.match(app, /function toast\(message, action\)/);
  assert.match(app, /toast-action/);
  assert.match(view, /Import JSON/);
  assert.match(view, /Choose sync folder/);
  assert.match(view, /Sync now/);
  assert.match(view, /Show more/);
  assert.match(view, /MEMORY_PAGE_SIZE = 40/);
  assert.match(view, /results\.slice\(0, memoryState\.limit\)/);
  assert.match(view, /memoryLoadImages\(shown\)/);
  assert.match(view, /aria-pressed="\$\{allPressed\}"/);
  assert.match(view, /aria-pressed="\$\{active\}"/);
  assert.match(view, /tabindex="-1" aria-label="Saved memory items"/);
  assert.match(view, /id="memoryCount" role="status" aria-live="polite"/);
  assert.match(view, /label: 'Undo'/);
  assert.match(view, /mem-sync-report/);
  assert.match(view, /Restore old copy/);
  assert.match(view, /overwritten by sync/);
  assert.match(view, /'restore-sync'/);
  assert.match(view, /'dismiss-sync-conflicts'/);
  assert.match(view, /Page saved to memory/);
  assert.match(view, /saved to memory`/);
  assert.match(css, /\.toast-action\{/);
  assert.match(css, /:focus-visible/);
});
