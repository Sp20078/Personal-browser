'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('toolbar has a plus button for new tabs and a home button for the start page', () => {
  const html = read('index.html');
  assert.match(html, /<button class="new-tab" id="newTab"[^>]*data-action="new-tab"/);
  assert.match(html, /<button id="newTabButton"[^>]*data-action="new-tab"/);
  assert.match(html, /<button id="homeButton"[^>]*aria-label="Home page"/);
  assert.match(html, /<link rel="stylesheet" href="extras\.css">/);
  assert.ok(html.indexOf('styles.css') < html.indexOf('extras.css'), 'extras.css loads after styles.css');
  const app = read('app.js');
  assert.match(app, /\$\('#homeButton'\)\.addEventListener\('click', goNewTab\)/);
  assert.match(app, /'new-tab':\s*\(\) => \{ closePopover\(\); addTab\(\); \}/);
});

test('every built-in wallpaper has a style and the picker lists it', () => {
  const app = read('app.js');
  const css = read('extras.css');
  const ui = read('ui.js');
  const block = /const WALLPAPERS = \[([\s\S]*?)\];/.exec(app);
  assert.ok(block, 'app.js should define WALLPAPERS');
  const ids = [...block[1].matchAll(/id:\s*'([a-z0-9-]+)'/g)].map(m => m[1]);
  assert.ok(ids.length >= 6, `expected at least 6 wallpapers, got ${ids.length}`);
  assert.ok(ids.includes('aurora'), 'aurora should be the default wallpaper');
  for (const id of ids) assert.ok(css.includes(`.wp-${id}{`), `extras.css should style .wp-${id}`);
  assert.match(app, /wallpaper:\s*'aurora'/);
  assert.match(app, /if \(!WALLPAPERS\.some\(w => w\.id === s\.settings\.wallpaper\)\) s\.settings\.wallpaper = 'aurora';/);
  assert.match(app, /'set-wallpaper':/);
  assert.match(ui, /data-action="set-wallpaper"/);
  assert.match(ui, /wp-\$\{esc\(w\.id\)\}|wp-\$\{w\.id\}/);
  assert.match(ui, /main\.className = 'page newtab wp-' \+ \(app\.settings\.wallpaper \|\| 'none'\)/);
});

test('the packaged app includes extras.css', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.build.files.includes('extras.css'), 'electron-builder files should include extras.css');
});

test('menu offers Duplicate tab and Reopen closed tab', () => {
  const app = read('app.js');
  const ui = read('ui.js');
  const readme = read('README.md');
  assert.match(ui, /data-action="duplicate-tab"/);
  assert.match(ui, /Duplicate tab/);
  assert.match(ui, /data-action="reopen-closed"/);
  assert.match(ui, /Reopen closed tab/);
  assert.match(app, /'duplicate-tab': \(\) => \{ closePopover\(\); duplicateTab\(\); \}/);
  assert.match(app, /'reopen-closed': \(\) => \{ closePopover\(\); reopenClosedTab\(\); \}/);
  assert.match(app, /function duplicateTab\(\)/);
  assert.match(app, /Open a page first to duplicate the tab/);
  assert.match(readme, /The browser menu also has \*\*Duplicate tab\*\* and \*\*Reopen closed tab\*\*/);
});
