'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

function makeElement(selector) {
  return {
    selector,
    textContent: '',
    innerHTML: '',
    value: '',
    hidden: false,
    className: '',
    dataset: {},
    style: { setProperty() {}, removeProperty() {}, display: '' },
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {},
    removeEventListener() {},
    appendChild(child) { this.lastChild = child; },
    focus() {},
    select() {},
    click() {},
    setAttribute() {},
    getAttribute() { return null; },
    querySelector() { return makeElement('child'); },
  };
}

function harness() {
  const elements = new Map();
  const elementFor = (selector) => {
    if (!elements.has(selector)) elements.set(selector, makeElement(selector));
    return elements.get(selector);
  };
  const store = {};
  const document = {
    documentElement: makeElement('html'),
    activeElement: null,
    querySelector: elementFor,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    createElement: makeElement,
    getElementById: (id) => elementFor('#' + id),
  };
  const sandbox = {
    console,
    document,
    navigator: { platform: 'Linux' },
    localStorage: {
      getItem: (key) => (Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null),
      setItem: (key, value) => { store[key] = String(value); },
      removeItem: (key) => { delete store[key]; },
      key: (index) => Object.keys(store)[index] || null,
      get length() { return Object.keys(store).length; },
    },
    setTimeout: () => 0,
    clearTimeout: () => {},
    OrbitCore: {
      hostOf: (url) => { try { return new URL(url).hostname; } catch { return ''; } },
      clamp: (value, min, max) => Math.max(min, Math.min(max, value)),
      timeAgo: () => 'now',
      formatBytes: () => '0 B',
      resolveInput: (text) => ({ url: 'https://duckduckgo.com/?q=' + encodeURIComponent(text), title: text, query: text, isUrl: false }),
    },
    render: () => {},
    save: () => {},
    syncBounds: () => {},
    closePopover: () => {},
    closeSuggestions: () => {},
    runFind: () => {},
    closeFind: () => {},
    initAssistant: () => {},
    initMemory: () => {},
    initDesktop: () => {},
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);
  const exportsLine = '\n;globalThis.__orbitTest = { app, ACTIONS, duplicateTab, reopenClosedTab, closeTab, openUrl, addTab };\n';
  vm.runInContext(appSource + exportsLine, context, { filename: 'app.js' });
  const run = (code) => vm.runInContext(code, context);
  const snapshot = () => JSON.parse(run("JSON.stringify({ tabs: __orbitTest.app.tabs, activeTabId: __orbitTest.app.activeTabId, closedTabs: __orbitTest.app.closedTabs, toast: document.querySelector('#toast').textContent, view: __orbitTest.app.view })"));
  return { run, snapshot };
}

test('Duplicate tab copies the current page right after it', () => {
  const h = harness();
  h.run("__orbitTest.openUrl('https://example.com/a', 'Example A')");
  h.run("__orbitTest.ACTIONS['duplicate-tab']()");
  const state = h.snapshot();
  assert.equal(state.tabs.length, 2);
  assert.equal(state.tabs[0].url, 'https://example.com/a');
  assert.equal(state.tabs[1].url, 'https://example.com/a');
  assert.equal(state.tabs[1].title, 'Example A');
  assert.equal(state.tabs[1].isPrivate, false);
  assert.equal(state.tabs[1].zoom, 1);
  assert.notEqual(state.tabs[1].id, state.tabs[0].id);
  assert.equal(state.activeTabId, state.tabs[1].id);
  assert.equal(state.toast, 'Tab duplicated');
});

test('Duplicate tab keeps a private tab private', () => {
  const h = harness();
  h.run("__orbitTest.addTab({ isPrivate: true, url: 'https://private.example/', title: 'Private page', silent: true })");
  h.run('__orbitTest.duplicateTab()');
  const state = h.snapshot();
  assert.equal(state.tabs.length, 3);
  const copy = state.tabs.find(tab => tab.id === state.activeTabId);
  assert.ok(copy, 'the copy is the active tab');
  assert.notEqual(copy.id, state.tabs[0].id);
  assert.notEqual(copy.id, state.tabs[1].id);
  assert.equal(copy.isPrivate, true);
  assert.equal(copy.url, 'https://private.example/');
  assert.equal(copy.title, 'Private page');
  assert.equal(state.tabs[1].isPrivate, true);
  assert.equal(state.toast, 'Private tab duplicated');
});

test('Duplicate tab explains when the active tab has no page', () => {
  const h = harness();
  const before = h.snapshot();
  h.run("__orbitTest.ACTIONS['duplicate-tab']()");
  const state = h.snapshot();
  assert.equal(state.tabs.length, before.tabs.length);
  assert.equal(state.activeTabId, before.activeTabId);
  assert.equal(state.toast, 'Open a page first to duplicate the tab');
});

test('Reopen closed tab restores the last closed page in a new tab', () => {
  const h = harness();
  h.run("__orbitTest.openUrl('https://example.com/closed', 'Closed page')");
  h.run("__orbitTest.addTab({ url: 'https://example.com/other', title: 'Other page', silent: true })");
  const closedId = h.snapshot().tabs[0].id;
  h.run('__orbitTest.closeTab(' + closedId + ')');
  const afterClose = h.snapshot();
  assert.equal(afterClose.tabs.length, 1);
  assert.equal(afterClose.closedTabs.length, 1);
  h.run("__orbitTest.ACTIONS['reopen-closed']()");
  const state = h.snapshot();
  assert.equal(state.tabs.length, 2);
  assert.equal(state.closedTabs.length, 0);
  const reopened = state.tabs.find(tab => tab.id === state.activeTabId);
  assert.ok(reopened, 'the reopened tab is active');
  assert.equal(reopened.url, 'https://example.com/closed');
  assert.equal(reopened.title, 'Closed page');
  assert.equal(state.toast, 'Reopened closed tab');
});

test('Reopen closed tab explains when no tab is closed', () => {
  const h = harness();
  const before = h.snapshot();
  h.run("__orbitTest.ACTIONS['reopen-closed']()");
  const state = h.snapshot();
  assert.equal(state.tabs.length, before.tabs.length);
  assert.equal(state.activeTabId, before.activeTabId);
  assert.equal(state.closedTabs.length, 0);
  assert.equal(state.toast, 'No closed tab to reopen');
});


test('Reopen closed tab keeps the zoom level of the closed page', () => {
  const h = harness();
  h.run("__orbitTest.openUrl('https://example.com/zoom', 'Zoom page')");
  h.run('__orbitTest.app.tabs[0].zoom = 1.4');
  const closedId = h.snapshot().tabs[0].id;
  h.run("__orbitTest.addTab({ url: 'https://example.com/other', title: 'Other page', silent: true })");
  h.run('__orbitTest.closeTab(' + closedId + ')');
  h.run("__orbitTest.ACTIONS['reopen-closed']()");
  const state = h.snapshot();
  const reopened = state.tabs.find(tab => tab.id === state.activeTabId);
  assert.ok(reopened, 'the reopened tab is active');
  assert.equal(reopened.url, 'https://example.com/zoom');
  assert.equal(reopened.zoom, 1.4);
});
