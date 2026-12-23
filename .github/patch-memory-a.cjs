'use strict';
const fs = require('node:fs');
function edit(file, pairs) {
  let text = fs.readFileSync(file, 'utf8');
  for (const [from, to] of pairs) {
    if (!text.includes(from)) throw new Error('Missing anchor in ' + file + ': ' + from.slice(0, 70));
    text = text.split(from).join(to);
  }
  fs.writeFileSync(file, text);
}
edit('index.html', [
  ['      <div class="toolbar-actions">\n        <button class="tool-button" id="assistantButton"', '      <div class="toolbar-actions">\n        <button class="tool-button" id="memoryButton" type="button" data-action="show-view" data-view="memory" aria-label="Memory" title="Memory">▤</button>\n        <button class="tool-button" id="assistantButton"'],
  ['  <script src="lib/core.js"></script>\n  <script src="ui.js"></script>\n  <script src="bridge.js"></script>\n  <script src="lib/assistant-ui.js"></script>\n  <script src="app.js"></script>', '  <script src="lib/core.js"></script>\n  <script src="lib/memory-core.js"></script>\n  <script src="ui.js"></script>\n  <script src="bridge.js"></script>\n  <script src="lib/assistant-ui.js"></script>\n  <script src="lib/memory-ui.js"></script>\n  <script src="app.js"></script>'],
]);
edit('app.js', [
  ["  if (!['newtab', 'history', 'bookmarks', 'settings'].includes(name)) return;", "  if (!['newtab', 'history', 'bookmarks', 'settings', 'memory'].includes(name)) return;"],
  ['initAssistant();\nselectTab(app.activeTabId);', 'initAssistant();\ninitMemory();\nselectTab(app.activeTabId);'],
]);
edit('ui.js', [
  ["  else if (app.view === 'bookmarks') { main.className = 'page view'; main.innerHTML = bookmarksMarkup(); }", "  else if (app.view === 'bookmarks') { main.className = 'page view'; main.innerHTML = bookmarksMarkup(); }\n  else if (app.view === 'memory') { main.className = 'page view'; main.innerHTML = renderMemoryView(); memoryAfterRender(); }"],
  ['    <button class="menu-item" type="button" data-action="show-view" data-view="bookmarks"><span>★</span>Bookmarks</button>', '    <button class="menu-item" type="button" data-action="show-view" data-view="bookmarks"><span>★</span>Bookmarks</button>\n    <button class="menu-item" type="button" data-action="show-view" data-view="memory"><span>▤</span>Memory</button>'],
]);
console.log('memory ui patch ok');
