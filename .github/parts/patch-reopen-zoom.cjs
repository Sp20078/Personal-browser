'use strict';

const fs = require('node:fs');

let app = fs.readFileSync('app.js', 'utf8');
const closePattern = /app\.closedTabs\.push\(\{\s*title:\s*tab\.title,\s*url:\s*tab\.url,\s*query:\s*tab\.query,\s*isSearch:\s*tab\.isSearch\s*\}\);/;
if (!closePattern.test(app)) throw new Error('closeTab closedTabs pattern not found');
app = app.replace(closePattern, 'app.closedTabs.push({ title: tab.title, url: tab.url, query: tab.query, isSearch: tab.isSearch, zoom: tab.zoom || 1 });');

const reopenPattern = /const tab = makeTab\(\{\s*title:\s*entry\.title \|\| 'New tab',\s*url:\s*entry\.url \|\| '',\s*query:\s*entry\.query \|\| null,\s*isSearch:\s*Boolean\(entry\.isSearch\)\s*\}\);/;
if (!reopenPattern.test(app)) throw new Error('reopenClosedTab makeTab pattern not found');
app = app.replace(reopenPattern, "const tab = makeTab({ title: entry.title || 'New tab', url: entry.url || '', query: entry.query || null, isSearch: Boolean(entry.isSearch), zoom: Number.isFinite(entry.zoom) ? entry.zoom : 1 });");
fs.writeFileSync('app.js', app);

let tests = fs.readFileSync('tests/tab-actions.test.cjs', 'utf8');
if (!tests.includes('Reopen closed tab keeps the zoom level')) {
  tests += `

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
`;
}
fs.writeFileSync('tests/tab-actions.test.cjs', tests);
