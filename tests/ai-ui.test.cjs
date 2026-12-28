'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('assistant panel is wired into the existing layout', () => {
  const html = read('index.html');
  const css = read('extras.css');
  const app = read('app.js');
  const ui = read('lib/assistant-ui.js');
  assert.match(html, /id="assistantButton"[^>]*data-action="toggle-assistant"/);
  assert.match(html, /<aside class="ai-panel" id="aiPanel"[^>]*hidden><\/aside>/);
  const content = /<main class="content" id="content">([\s\S]*?)<\/main>/.exec(html);
  assert.ok(content, 'content shell should exist');
  assert.match(content[1], /id="mainContent"[\s\S]*id="aiPanel"/);
  assert.match(css, /\.content\{display:flex\}/);
  assert.match(css, /\.ai-panel\{/);
  assert.match(app, /'toggle-assistant': \(\) => toggleAssistant\(\)/);
  assert.match(app, /initAssistant\(\);/);
  for (const fn of ['initAssistant', 'toggleAssistant', 'runAssistant', 'renderAssistantPanel', 'saveAssistantSettings', 'clearAssistantKey']) {
    assert.match(ui, new RegExp(`function ${fn}\\(`), fn);
  }
  for (const mode of ['summary', 'keypoints', 'explain', 'selection', 'tabs', 'ask']) {
    assert.ok(ui.includes(`'${mode}'`), mode);
  }
  assert.equal(ui.includes('localStorage'), false, 'assistant must not store chat or keys in localStorage');
  assert.match(ui, /window\.orbit\.aiSummarize/);
});

test('AI bridge uses main-process IPC and never exposes the key', () => {
  const main = read('electron/main.cjs');
  const preload = read('electron/preload.cjs');
  const assistant = read('electron/ai.cjs');
  const store = read('electron/store.cjs');
  for (const channel of ['orbit:ai-status', 'orbit:ai-configure', 'orbit:ai-clear-key', 'orbit:ai-summarize']) {
    assert.ok(main.includes(`'${channel}'`), channel);
    assert.ok(preload.includes(`invoke('${channel}'`), channel);
  }
  assert.match(preload, /aiStatus:/);
  assert.match(preload, /aiSummarize:/);
  assert.match(main, /orbit-ai-key\.json/);
  assert.match(main, /orbit-store\.json/);
  assert.match(main, /createKeyVault/);
  assert.match(main, /executeJavaScript/);
  assert.match(store, /orbit-store\.json\.broken/);
  assert.match(assistant, /safeStorage\.encryptString/);
  assert.match(assistant, /safeStorage\.decryptString/);
  assert.doesNotMatch(preload, /getKey/);
});

test('assistant panel offers the Memory mode', () => {
  const ui = read('lib/assistant-ui.js');
  const main = read('electron/main.cjs');
  assert.match(ui, /Summarize Memory/);
  assert.match(ui, /Use Memory/);
  assert.match(ui, /data-ai="use-memory"/);
  assert.match(ui, /aria-pressed="\$\{assistantState\.useMemory\}"/);
  assert.match(ui, /memory-ask/);
  assert.match(ui, /ai-source-name/);
  assert.match(main, /mode === 'memory'/);
  assert.match(main, /pickMemoryForAi/);
});
