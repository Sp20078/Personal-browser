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
  assert.equal(core.resolveInput('https://example.com/x y', ddg).isUrl, false);
  const search = core.resolveInput('how to focus', ddg);
  assert.equal(search.isUrl, false);
  assert.equal(search.url, ddg + 'how%20to%20focus');
  assert.equal(search.query, 'how to focus');
  assert.equal(core.resolveInput('   ', ddg), null);
});

test('resolveInput upgrades http to https only when httpsOnly is on', () => {
  const ddg = 'https://duckduckgo.com/?q=';
  assert.equal(core.resolveInput('http://example.com', ddg, { httpsOnly: true }).url, 'https://example.com');
  assert.equal(core.resolveInput('http://example.com', ddg, { httpsOnly: false }).url, 'http://example.com');
});

test('resolveInput uses the chosen search engine and handles localhost', () => {
  const brave = 'https://search.brave.com/search?q=';
  assert.equal(core.resolveInput('orbit browser', brave).url, brave + 'orbit%20browser');
  assert.equal(core.resolveInput('localhost:8080', brave).url, 'https://localhost:8080');
});

test('tracker host matching blocks known hosts and subdomains only', () => {
  assert.equal(core.isTrackerHost('google-analytics.com'), true);
  assert.equal(core.isTrackerHost('www.google-analytics.com'), true);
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
  assert.equal(core.timeAgo(now - 3 * 3600000, now), '3 hrs ago');
  assert.equal(core.dayLabel(now, now), 'Today');
  assert.equal(core.dayLabel(now - 86400000, now), 'Yesterday');
  assert.equal(core.formatBytes(512), '512 B');
  assert.equal(core.formatBytes(2048), '2.0 KB');
  assert.equal(core.clamp(12, 0, 10), 10);
  assert.equal(core.clamp(-3, 0, 10), 0);
});

test('UI shell has the new Orbit controls and views', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const views = fs.readFileSync(path.join(root, 'views.js'), 'utf8');
  const panels = fs.readFileSync(path.join(root, 'panels.js'), 'utf8');
  for (const id of ['omnibox', 'tabs', 'essentials', 'spaces', 'shieldsButton', 'shieldsPanel', 'paletteInput', 'findBar', 'dialog', 'mainContent']) {
    assert.match(html, new RegExp(`id="${id}"`) , `index.html should have id="${id}"`);
  }
  assert.match(views, /id="historyList"/);
  assert.match(views, /Bookmarks<\/h1>/);
  assert.match(panels, /renderShields/);
  for (const src of ['lib/core.js', 'views.js', 'panels.js', 'app.js']) {
    assert.match(html, new RegExp(`src="${src.replace('.', '\\.')}"`));
  }
  assert.match(app, /orbit:v2/);
  assert.match(panels, /toggle-shields/);
  assert.match(app, /setZoom/);
  assert.match(app, /findInPage/);
});

test('desktop runtime wires shields, find, zoom, popups and site data', () => {
  const main = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'electron', 'preload.cjs'), 'utf8');
  assert.match(main, /require\('\.\.\/lib\/core\.js'\)/);
  assert.match(main, /onBeforeRequest/);
  assert.match(main, /isTrackerHost/);
  assert.match(main, /Menu\.setApplicationMenu\(null\)/);
  assert.match(main, /findInPage/);
  assert.match(main, /setZoomFactor/);
  assert.match(main, /clearStorageData/);
  assert.match(main, /sendToUI\('orbit:open-url'/);
  for (const fn of ['findInPage', 'stopFind', 'setZoom', 'forgetSite', 'clearData', 'setShields', 'getShields', 'onFindResult', 'onShield', 'onOpenUrl']) {
    assert.match(preload, new RegExp(`${fn}:`), `preload should expose ${fn}`);
  }
});
