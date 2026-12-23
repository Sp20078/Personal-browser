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
  for (const fn of ['initMemory', 'renderMemoryView', 'memoryAfterRender', 'memoryAction', 'memorySaveItem', 'memoryRenderList', 'memoryRenderCollections']) {
    assert.match(view, new RegExp(`function ${fn}\\(`), fn);
  }
  for (const act of ['save-page', 'save-selection', 'add-note', 'add-collection', 'filter-collection', 'filter-tag', 'delete', 'export']) {
    assert.ok(view.includes(`'${act}'`), act);
  }
  assert.equal(view.includes('localStorage'), false, 'memory view must not use localStorage');
  assert.match(view, /window\.orbit\.memoryList/);
  assert.match(view, /OrbitMemory\.searchItems/);
});

test('memory bridge uses main-process IPC and a dedicated image folder', () => {
  const main = read('electron/main.cjs');
  const preload = read('electron/preload.cjs');
  const memory = read('electron/memory.cjs');
  const channels = ['orbit:memory-list', 'orbit:memory-save-page', 'orbit:memory-save-selection', 'orbit:memory-save-image', 'orbit:memory-add-note', 'orbit:memory-update', 'orbit:memory-remove', 'orbit:memory-collection-add', 'orbit:memory-collection-remove', 'orbit:memory-image', 'orbit:memory-export', 'orbit:memory-export-data'];
  for (const channel of channels) {
    assert.ok(main.includes(`'${channel}'`), channel);
    assert.ok(preload.includes(`invoke('${channel}'`), channel);
  }
  for (const fn of ['memoryList:', 'memorySavePage:', 'memorySaveSelection:', 'memorySaveImage:', 'memoryAddNote:', 'memoryUpdate:', 'memoryRemove:', 'memoryAddCollection:', 'memoryRemoveCollection:', 'memoryImage:', 'memoryExport:', 'memoryExportData:', 'onMemoryChanged:']) {
    assert.ok(preload.includes(fn), fn);
  }
  assert.match(main, /createMemory/);
  assert.match(main, /orbit-memory/);
  assert.match(main, /orbit:memory-changed/);
  assert.match(main, /context-menu/);
  assert.match(main, /Save image to memory/);
  assert.match(main, /Menu\.buildFromTemplate/);
  assert.match(memory, /3 \* 1024 \* 1024/);
  assert.match(memory, /image\/svg\+xml/);
  assert.match(memory, /exportMemory/);
});
