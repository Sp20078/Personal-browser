'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..');

function patch(file, pairs) {
  const full = path.join(root, file);
  let text = fs.readFileSync(full, 'utf8');
  for (const [from, to] of pairs) {
    if (!text.includes(from)) throw new Error('Missing text in ' + file + ': ' + from.slice(0, 70));
    text = text.replace(from, to);
  }
  fs.writeFileSync(full, text);
  console.log('patched', file);
}

function append(file, text) {
  fs.appendFileSync(path.join(root, file), text);
  console.log('appended', file);
}

patch('app.js', [
  ["  'new-tab': () => { closePopover(); addTab(); },\n  'toggle-assistant': () => toggleAssistant(),", "  'new-tab': () => { closePopover(); addTab(); },\n  'duplicate-tab': () => { closePopover(); duplicateTab(); },\n  'reopen-closed': () => { closePopover(); reopenClosedTab(); },\n  'toggle-assistant': () => toggleAssistant(),"],
  ["function reopenClosedTab() {\n  const entry = app.closedTabs.pop();\n  if (!entry) { toast('No closed tab to reopen'); return; }\n  const tab = makeTab({ title: entry.title || 'New tab', url: entry.url || '', query: entry.query || null, isSearch: Boolean(entry.isSearch) });\n  app.tabs.push(tab);\n  selectTab(tab.id);\n  toast('Reopened closed tab');\n}\n\nfunction cycleTab(dir) {", "function reopenClosedTab() {\n  const entry = app.closedTabs.pop();\n  if (!entry) { toast('No closed tab to reopen'); return; }\n  const tab = makeTab({ title: entry.title || 'New tab', url: entry.url || '', query: entry.query || null, isSearch: Boolean(entry.isSearch) });\n  app.tabs.push(tab);\n  selectTab(tab.id);\n  toast('Reopened closed tab');\n}\n\nfunction duplicateTab() {\n  const tab = activeTab();\n  if (!tab || !tab.url) { toast('Open a page first to duplicate the tab'); return; }\n  const index = app.tabs.findIndex(t => t.id === tab.id);\n  const copy = makeTab({\n    title: tab.title || Core.hostOf(tab.url) || tab.url,\n    url: tab.url,\n    query: tab.query || null,\n    isSearch: Boolean(tab.isSearch),\n    isPrivate: Boolean(tab.isPrivate),\n    zoom: tab.zoom || 1,\n  });\n  app.tabs.splice(index + 1, 0, copy);\n  selectTab(copy.id);\n  toast(tab.isPrivate ? 'Private tab duplicated' : 'Tab duplicated');\n}\n\nfunction cycleTab(dir) {"]
]);

patch('ui.js', [
  ['    <button class="menu-item" type="button" data-action="new-private"><span>◐</span>New private tab<kbd>${MOD}+⇧+P</kbd></button>\n    <div class="menu-sep"></div>', '    <button class="menu-item" type="button" data-action="duplicate-tab"><span>⧉</span>Duplicate tab</button>\n    <button class="menu-item" type="button" data-action="new-private"><span>◐</span>New private tab<kbd>${MOD}+⇧+P</kbd></button>\n    <button class="menu-item" type="button" data-action="reopen-closed"><span>↺</span>Reopen closed tab<kbd>${MOD}+⇧+T</kbd></button>\n    <div class="menu-sep"></div>']
]);

patch('README.md', [
  ['- **Tabs** — horizontal tab strip with favicons, close buttons, a loading spinner, reopen closed tab and a private tab that is not saved to history.', '- **Tabs** — horizontal tab strip with favicons, close buttons, a loading spinner, reopen closed tab and a private tab that is not saved to history. The browser menu also has **Duplicate tab** and **Reopen closed tab**.']
]);

append('tests/ui-extras.test.cjs', "\ntest('menu offers Duplicate tab and Reopen closed tab', () => {\n  const app = read('app.js');\n  const ui = read('ui.js');\n  const readme = read('README.md');\n  assert.match(ui, /data-action=\"duplicate-tab\"/);\n  assert.match(ui, /Duplicate tab/);\n  assert.match(ui, /data-action=\"reopen-closed\"/);\n  assert.match(ui, /Reopen closed tab/);\n  assert.match(app, /'duplicate-tab': \\(\\) => \\{ closePopover\\(\\); duplicateTab\\(\\); \\}/);\n  assert.match(app, /'reopen-closed': \\(\\) => \\{ closePopover\\(\\); reopenClosedTab\\(\\); \\}/);\n  assert.match(app, /function duplicateTab\\(\\)/);\n  assert.match(app, /Open a page first to duplicate the tab/);\n  assert.match(readme, /The browser menu also has \\*\\*Duplicate tab\\*\\* and \\*\\*Reopen closed tab\\*\\*/);\n});\n");
