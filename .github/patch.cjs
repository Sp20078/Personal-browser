'use strict';

/* One-time patch used by the apply-ui workflow. Deleted right after its commit. */
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

function patch(file, edits) {
  const full = path.join(root, file);
  let src = fs.readFileSync(full, 'utf8');
  if (edits.every(([, replace]) => src.includes(replace))) {
    console.log(file + ': already patched');
    return;
  }
  for (const [find, replace] of edits) {
    if (!src.includes(find)) throw new Error(file + ': anchor not found: ' + find.slice(0, 60));
    src = src.replace(find, replace);
  }
  fs.writeFileSync(full, src);
  console.log(file + ': patched');
}

const appEdits = [
  [
    "const FAV_COLORS = ['#8b7cf6', '#2dd4bf', '#fb923c', '#f472b6', '#60a5fa', '#facc15'];",
    "const FAV_COLORS = ['#8b7cf6', '#2dd4bf', '#fb923c', '#f472b6', '#60a5fa', '#facc15'];\nconst WALLPAPERS = [\n  { id: 'aurora', name: 'Aurora' },\n  { id: 'midnight', name: 'Midnight' },\n  { id: 'sunset', name: 'Sunset' },\n  { id: 'ocean', name: 'Ocean' },\n  { id: 'forest', name: 'Forest' },\n  { id: 'ember', name: 'Ember' },\n  { id: 'violet', name: 'Violet haze' },\n  { id: 'slate', name: 'Slate' },\n  { id: 'none', name: 'None' },\n];"
  ],
  [
    "    settings: { engine: 'duckduckgo', accent: 'violet', shields: true, httpsOnly: true },",
    "    settings: { engine: 'duckduckgo', accent: 'violet', shields: true, httpsOnly: true, wallpaper: 'aurora' },"
  ],
  [
    "  if (!ACCENTS.some(a => a.id === s.settings.accent)) s.settings.accent = 'violet';",
    "  if (!ACCENTS.some(a => a.id === s.settings.accent)) s.settings.accent = 'violet';\n  if (!WALLPAPERS.some(w => w.id === s.settings.wallpaper)) s.settings.wallpaper = 'aurora';"
  ],
  [
    "  'set-accent': d => { const a = ACCENTS.find(x => x.id === d.id); if (!a) return; app.settings.accent = a.id; applyAccent(); render(); toast(`${a.name} theme`); },",
    "  'set-accent': d => { const a = ACCENTS.find(x => x.id === d.id); if (!a) return; app.settings.accent = a.id; applyAccent(); render(); toast(`${a.name} theme`); },\n  'set-wallpaper': d => { const w = WALLPAPERS.find(x => x.id === d.id); if (!w) return; app.settings.wallpaper = w.id; render(); toast(`Wallpaper: ${w.name}`); },"
  ]
];

const wpBlock = '      <div class="wp-block">\n        <span class="wp-label">Start page wallpaper</span>\n        <div class="wp-grid">${WALLPAPERS.map(w => `<button class="wp-swatch${w.id === (set.wallpaper || \'none\') ? \' active\' : \'\'}" type="button" data-action="set-wallpaper" data-id="${esc(w.id)}" aria-pressed="${w.id === (set.wallpaper || \'none\')}" title="${esc(w.name)}"><span class="wp-preview wp-${esc(w.id)}" aria-hidden="true"></span><span>${esc(w.name)}</span></button>`).join(\'\')}</div>\n      </div>\n    </section>\n    <section class="section"><h2>Privacy &amp; shields</h2>';

const uiEdits = [
  [
    '    </section>\n    <section class="section"><h2>Privacy &amp; shields</h2>',
    wpBlock
  ],
  [
    "  else { main.className = 'page newtab'; main.innerHTML = newTabMarkup(); }",
    "  else { main.className = 'page newtab wp-' + (app.settings.wallpaper || 'none'); main.innerHTML = newTabMarkup(); }"
  ]
];

const htmlEdits = [
  [
    '  <link rel="stylesheet" href="styles.css">',
    '  <link rel="stylesheet" href="styles.css">\n  <link rel="stylesheet" href="extras.css">'
  ],
  [
    '        <button id="homeButton" type="button" aria-label="New tab" title="New tab">⌂</button>',
    '        <button id="homeButton" type="button" aria-label="Home page" title="Home page">⌂</button>\n        <button id="newTabButton" type="button" data-action="new-tab" aria-label="New tab" title="New tab (Ctrl+T)">＋</button>'
  ]
];

const readmeEdits = [
  [
    '- **Auto-update** — the Windows installer and the Linux AppImage update from GitHub Releases.',
    '- **Auto-update** — the Windows installer and the Linux AppImage update from GitHub Releases.\n- **New tab and home buttons** — the plus button in the tab strip or the toolbar opens a new tab. The home button returns to the Orbit start page in the current tab.\n- **Wallpapers** — the start page has nine built-in wallpapers (Aurora, Midnight, Sunset, Ocean, Forest, Ember, Violet haze, Slate and None). Pick one in Settings → Appearance. They are pure CSS, so they work offline.'
  ],
  [
    '- `styles.css` — compact Brave-style dark layout',
    '- `styles.css` — compact Brave-style dark layout\n- `extras.css` — start page wallpapers and the plus / home button styles'
  ]
];

const pkgEdits = [
  [
    '      "index.html",\n      "styles.css",\n      "app.js",',
    '      "index.html",\n      "styles.css",\n      "extras.css",\n      "app.js",'
  ]
];

patch('app.js', appEdits);
patch('ui.js', uiEdits);
patch('index.html', htmlEdits);
patch('README.md', readmeEdits);
patch('package.json', pkgEdits);
