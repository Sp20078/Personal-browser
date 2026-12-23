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
edit('electron/smoke.cjs', [
  ["    check('home button returns to the start page', nav.homeView, JSON.stringify(nav));\n", "    check('home button returns to the start page', nav.homeView, JSON.stringify(nav));\n\n    const ai = await js(`(async () => {\n      const status = await window.orbit.aiStatus();\n      const off = await window.orbit.aiSummarize({ mode: 'summary' });\n      document.getElementById('assistantButton').click();\n      const panel = document.getElementById('aiPanel');\n      const open = !panel.hidden && Boolean(panel.querySelector('#aiProvider')) && Boolean(panel.querySelector('[data-ai=\"summary\"]'));\n      const expanded = document.getElementById('assistantButton').getAttribute('aria-expanded');\n      panel.querySelector('[data-ai=\"close\"]').click();\n      const closed = panel.hidden;\n      return { provider: status && status.provider, configured: status && status.configured, providers: status && status.providers ? status.providers.length : 0, offOk: off && off.ok, offError: off && off.error, open, expanded, closed };\n    })()`);\n    check('AI status starts off without a key', ai.provider === 'none' && ai.configured === false && ai.providers >= 4, JSON.stringify(ai));\n    check('AI summarize refuses while off', ai.offOk === false && /AI is off/.test(ai.offError || ''), JSON.stringify(ai));\n    check('assistant panel opens and closes', ai.open && ai.expanded === 'true' && ai.closed, JSON.stringify(ai));\n"],
]);
console.log('smoke ok');
