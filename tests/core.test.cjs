'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../lib/core.js');

const root = path.join(__dirname, '..');

test('resolveInput turns addresses into URLs and words into searches', () => {
  const ddg = 'https://duckduckgo.com/?q=';
  assert.equal(core.resolveInput('example.com', ddg).url, 'https://example.com');
  assert.equal(core.resolveInput('www.example.com/a?b=1', ddg).url, 'https://www.example.com/a?b=1');
  assert.equal(core.resolveInput('how to focus', ddg).url, ddg + 'how%20to%20focus');
  const search = core.resolveInput('how to focus', ddg);
  assert.equal(search.isUrl, false);
  assert.equal(search.query, 'how to focus');
  assert.equal(core.resolveInput('   ', ddg), null);
});

test('resolveInput upgrades http to https only when httpsOnly is on', () => {
  const ddg = 'https://duckduckgo.com/?q=';
  assert.equal(core.resolveInput('http://example.com', ddg, { httpsOnly: true }).url, 'https://example.com');
  assert.equal(core.resolveInput('http://example.com', ddg, { httpsOnly: false }).url, 'http://example.com');
});

test('resolveInput supports imported engine templates with %s', () => {
  const template = 'https://search.example.com/find?q=%s&lang=en';
  const res = core.resolveInput('orbit browser', template);
  assert.equal(res.isUrl, false);
  assert.equal(res.url, 'https://search.example.com/find?q=orbit%20browser&lang=en');
  assert.equal(res.query, 'orbit browser');
  assert.equal(core.resolveInput('localhost:8080', template).url, 'https://localhost:8080');
});

test('parseOpenSearch reads an OpenSearch XML description', () => {
  const xml = `<?xml version="1.0"?>
    <OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">
      <ShortName>Example &amp; Co</ShortName>
      <Url type="application/x-suggestions+json" template="https://example.com/suggest?q={searchTerms}"/>
      <Url type="text/html" template="https://example.com/search?q={searchTerms}&amp;lang=en"/>
    </OpenSearchDescription>`;
  const found = core.parseOpenSearch(xml, 'https://example.com/');
  assert.equal(found.name, 'Example & Co');
  assert.equal(found.url, 'https://example.com/search?q=%s&lang=en');
  assert.equal(core.parseOpenSearch('<OpenSearchDescription></OpenSearchDescription>', 'https://example.com/'), null);
  assert.equal(core.parseOpenSearch('', 'https://example.com/'), null);
  const relative = core.parseOpenSearch('<OpenSearchDescription><ShortName>Rel</ShortName><Url type="text/html" template="/find?q={searchTerms}"/></OpenSearchDescription>', 'https://search.example.org/');
  assert.equal(relative.url, 'https://search.example.org/find?q=%s');
  assert.equal(relative.name, 'Rel');
});

test('tracker host matching blocks known hosts and subdomains only', () => {
  assert.equal(core.isTrackerHost('google-analytics.com'), true);
  assert.equal(core.isTrackerHost('region1.google-analytics.com'), true);
  assert.equal(core.isTrackerHost('github.com'), false);
  assert.equal(core.isTrackerHost('notgoogle-analytics.com'), false);
  assert.equal(core.isTrackerHost(''), false);
});

test('hostOf strips www and handles bad input', () => {
  assert.equal(core.hostOf('https://www.example.com/path'), 'example.com');
  assert.equal(core.hostOf('https://docs.github.com/en'), 'docs.github.com');
  assert.equal(core.hostOf('not a url'), '');
});

test('time labels, byte labels and clamp behave', () => {
  const now = Date.UTC(2026, 11, 21, 12, 0, 0);
  assert.equal(core.timeAgo(now - 20000, now), 'just now');
  assert.equal(core.timeAgo(now - 5 * 60000, now), '5 min ago');
  assert.equal(core.dayLabel(now, now), 'Today');
  assert.equal(core.dayLabel(now - 86400000, now), 'Yesterday');
  assert.equal(core.formatBytes(2048), '2.0 KB');
  assert.equal(core.clamp(12, 0, 10), 10);
});

test('lean browser shell exposes tabs, toolbar, popovers and dialogs', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = ['ui.js', 'bridge.js', 'app.js'].map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  for (const id of ['tabs', 'newTab', 'omnibox', 'backButton', 'bookmarkButton', 'shieldsButton', 'shieldsPanel', 'extensionsButton', 'extensionsPanel', 'menuButton', 'menuPanel', 'findBar', 'mainContent', 'dialog']) {
    assert.match(html, new RegExp(`id="${id}"`), `index.html should have id="${id}"`);
  }
  for (const src of ['lib/core.js', 'ui.js', 'bridge.js', 'app.js']) assert.match(html, new RegExp(`src="${src.replace('.', '\\.')}"`));
  for (const removed of ['views.js', 'panels.js', 'paletteInput', 'essentials', 'spaces']) assert.doesNotMatch(html, new RegExp(removed));
  assert.match(app, /orbit:v3/);
  assert.match(app, /parseOpenSearch/);
  assert.match(app, /importSearch/);
  assert.match(app, /loadExtension/);
  assert.match(app, /setZoom/);
  assert.match(app, /findInPage/);
  assert.match(app, /CHROME_STORE/);
  assert.equal(fs.existsSync(path.join(root, 'views.js')), false);
  assert.equal(fs.existsSync(path.join(root, 'panels.js')), false);
});

test('desktop runtime handles search import, extensions, shields, find and zoom', () => {
  const main = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'electron', 'preload.cjs'), 'utf8');
  for (const token of ['parseOpenSearch', 'orbit:import-search', 'loadExtension', 'removeExtension', 'getAllExtensions', 'orbit-extensions.json', 'onBeforeRequest', 'isTrackerHost', 'Menu.setApplicationMenu(null)', 'findInPage', 'setZoomFactor', 'clearStorageData', "sendToUI('orbit:open-url'"]) {
    assert.ok(main.includes(token), `main.cjs should include ${token}`);
  }
  for (const token of ['initAutoUpdate', 'orbit:extensions-reload', 'reloadExtensionById']) {
    assert.ok(main.includes(token), `main.cjs should include ${token}`);
  }
  for (const fn of ['importSearch', 'listExtensions', 'loadExtension', 'removeExtension', 'reloadExtension', 'findInPage', 'stopFind', 'setZoom', 'forgetSite', 'clearData', 'setShields', 'getShields', 'onFindResult', 'onShield', 'onOpenUrl']) {
    assert.match(preload, new RegExp(`${fn}:`), `preload should expose ${fn}`);
  }
});

test('auto-update and smoke check stay wired into the build', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.match(pkg.dependencies['electron-updater'], /^\^?\d+\./);
  assert.deepEqual(pkg.build.publish, [{ provider: 'github', owner: 'Sp20078', repo: 'Personal-browser' }]);
  assert.equal(pkg.scripts.smoke, 'node scripts/smoke.cjs');
  const updater = fs.readFileSync(path.join(root, 'electron', 'updater.cjs'), 'utf8');
  assert.match(updater, /app\.isPackaged/);
  assert.match(updater, /PORTABLE_EXECUTABLE_DIR/);
  assert.match(updater, /quitAndInstall/);
  assert.ok(fs.existsSync(path.join(root, 'scripts', 'smoke.cjs')));
  assert.ok(fs.existsSync(path.join(root, 'electron', 'smoke.cjs')));
});
