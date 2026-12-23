'use strict';

/* One-time patch used by the update-lockfile workflow. Deleted right after its commit. */
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

function patch(file, edits) {
  const full = path.join(root, file);
  let src = fs.readFileSync(full, 'utf8');
  if (edits.every(([, replace]) => src.includes(replace))) {
    console.log(file + ': already patched');
    return;
  }
  for (const [find, replace] of edits) {
    if (!src.includes(find)) throw new Error(file + ': anchor not found: ' + find.slice(0, 60));
    src = src.replace(find, replace);
  }
  fs.writeFileSync(full, src);
  console.log(file + ': patched');
}

const mainEdits = [
  [
    "const { hostOf, isTrackerHost, clamp, parseOpenSearch } = require('../lib/core.js');\n\nconst HOME_URL",
    "const { hostOf, isTrackerHost, clamp, parseOpenSearch } = require('../lib/core.js');\nconst { initAutoUpdate } = require('./updater.cjs');\n\nconst SMOKE = process.env.ORBIT_SMOKE === '1';\nif (SMOKE) app.setPath('userData', path.join(require('node:os').tmpdir(), 'orbit-smoke-profile'));\nconst HOME_URL"
  ],
  [
    'async function importSearchEngine(xmlUrl) {',
    "async function reloadExtensionById(id) {\n  if (typeof id !== 'string' || !id) return { list: listExtensions() };\n  const found = session.defaultSession.getAllExtensions().find(ext => ext.id === id);\n  if (!found || !found.path) return { ok: false, error: 'Extension folder not found', list: listExtensions() };\n  try {\n    await session.defaultSession.removeExtension(id);\n    const ext = await session.defaultSession.loadExtension(found.path, { allowFileAccess: true });\n    return { ok: true, extension: { id: ext.id, name: ext.name, version: ext.version }, list: listExtensions() };\n  } catch (err) {\n    return { ok: false, error: (err && err.message) ? err.message : 'Could not reload this extension', list: listExtensions() };\n  }\n}\n\nasync function importSearchEngine(xmlUrl) {"
  ],
  [
    "  ipcMain.handle('orbit:extensions-remove', (_event, { id } = {}) => removeExtensionById(id));\n}",
    "  ipcMain.handle('orbit:extensions-remove', (_event, { id } = {}) => removeExtensionById(id));\n  ipcMain.handle('orbit:extensions-reload', (_event, { id } = {}) => reloadExtensionById(id));\n}"
  ],
  [
    "  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));\n  mainWindow.loadURL(HOME_URL);\n  createTab(1);\n  activeId = 1;\n}",
    "  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));\n  if (SMOKE) {\n    mainWindow.webContents.once('did-finish-load', () => {\n      require('./smoke.cjs').run({ app, win: mainWindow, session }).catch(() => {});\n    });\n  }\n  mainWindow.loadURL(HOME_URL);\n  createTab(1);\n  activeId = 1;\n}"
  ],
  [
    "  registerIpc();\n  createWindow();\n  app.on('activate',",
    "  registerIpc();\n  createWindow();\n  if (!SMOKE) initAutoUpdate({ app, dialog, getWindow: () => mainWindow });\n  app.on('activate',"
  ]
];

const preloadEdits = [
  [
    "  removeExtension: (id) => invoke('orbit:extensions-remove', { id }),",
    "  removeExtension: (id) => invoke('orbit:extensions-remove', { id }),\n  reloadExtension: (id) => invoke('orbit:extensions-reload', { id }),"
  ]
];

const uiAnchor = '      <button class="row-x" type="button" data-action="remove-extension" data-id="${esc(e.id || \'\')}" aria-label="Remove ${esc(e.name || \'extension\')}" title="Remove">×</button>';
const uiEdits = [
  [
    uiAnchor,
    '      <button class="row-x" type="button" data-action="reload-extension" data-id="${esc(e.id || \'\')}" aria-label="Reload ${esc(e.name || \'extension\')}" title="Reload">↻</button>\n' + uiAnchor
  ]
];

const appEdits = [
  [
    "  'find': () => openFind(),",
    "  'reload-extension': async d => {\n    if (!desktopRuntime) return;\n    try {\n      const res = await window.orbit.reloadExtension(d.id);\n      app.extensions = (res && Array.isArray(res.list)) ? res.list : app.extensions;\n      renderExtensionsPanel();\n      if (res && res.error) toast('Could not reload extension: ' + res.error);\n      else toast('Extension reloaded');\n    } catch { toast('Could not reload extension'); }\n  },\n  'find': () => openFind(),"
  ]
];

patch('electron/main.cjs', mainEdits);
patch('electron/preload.cjs', preloadEdits);
patch('ui.js', uiEdits);
patch('app.js', appEdits);
