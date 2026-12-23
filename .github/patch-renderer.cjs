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
  ['      <div class="toolbar-actions">\n        <button class="tool-button shield" id="shieldsButton"', '      <div class="toolbar-actions">\n        <button class="tool-button" id="assistantButton" type="button" data-action="toggle-assistant" aria-label="AI assistant" aria-expanded="false" aria-controls="aiPanel" title="AI assistant">✦</button>\n        <button class="tool-button shield" id="shieldsButton"'],
  ['    <main class="content" id="content">\n      <section class="page" id="mainContent" aria-live="polite"></section>\n    </main>', '    <main class="content" id="content">\n      <section class="page" id="mainContent" aria-live="polite"></section>\n      <aside class="ai-panel" id="aiPanel" aria-label="AI assistant" hidden></aside>\n    </main>'],
  ['  <script src="bridge.js"></script>\n  <script src="app.js"></script>', '  <script src="bridge.js"></script>\n  <script src="lib/assistant-ui.js"></script>\n  <script src="app.js"></script>'],
]);
edit('app.js', [
  ["const ACTIONS = {\n  'new-tab': () => { closePopover(); addTab(); },", "const ACTIONS = {\n  'new-tab': () => { closePopover(); addTab(); },\n  'toggle-assistant': () => toggleAssistant(),"],
  ['applyAccent();\ninitEvents();\nif (desktopRuntime) initDesktop();\nselectTab(app.activeTabId);', 'applyAccent();\ninitEvents();\nif (desktopRuntime) initDesktop();\ninitAssistant();\nselectTab(app.activeTabId);'],
]);
edit('tests/renderer-order.test.cjs', [
  ["assert.equal(tags.length, 4, 'index.html should have exactly four script tags');", "assert.equal(tags.length, 5, 'index.html should have exactly five script tags');"],
  ["assert.deepEqual(sources, ['lib/core.js', 'ui.js', 'bridge.js', 'app.js']);", "assert.deepEqual(sources, ['lib/core.js', 'ui.js', 'bridge.js', 'lib/assistant-ui.js', 'app.js']);"],
]);
fs.appendFileSync('extras.css', '\n' + fs.readFileSync('.github/parts/extras-ai.txt', 'utf8'));
console.log('renderer patch ok');
