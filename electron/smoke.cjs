'use strict';

/* GUI smoke check. Used by `npm run smoke` (CI runs it under xvfb-run). */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

async function run({ app, win, session }) {
  const steps = [];
  const check = (name, ok, detail) => {
    steps.push({ name, ok: Boolean(ok) });
    if (!ok) throw new Error(name + (detail ? ': ' + detail : ''));
  };
  const js = (code) => win.webContents.executeJavaScript(code, true);

  try {
    const page = await js(`({
      ready: document.readyState,
      ids: ['tabs', 'omnibox', 'mainContent', 'extensionsPanel', 'dialog'].every(id => Boolean(document.getElementById(id))),
      bridge: typeof window.orbit === 'object' && typeof window.orbit.getShields === 'function',
      scripts: typeof OrbitCore === 'object' && typeof Core === 'object' && typeof render === 'function' && typeof openDialog === 'function' && typeof ACTIONS === 'object'
    })`);
    check('window loads index.html', page.ready === 'complete' && page.ids, JSON.stringify(page));
    check('renderer scripts load in order', page.scripts, 'a global is missing');
    check('preload bridge is exposed', page.bridge);

    const shieldsOff = await js('window.orbit.setShields(false).then(() => window.orbit.getShields())');
    check('shields IPC round-trip', Boolean(shieldsOff && shieldsOff.shields === false), JSON.stringify(shieldsOff));
    await js('window.orbit.setShields(true)');
    check('tab 1 activates', (await js('window.orbit.activate(1)')) === true);

    const look = await js(`(() => {
      const before = document.getElementById('mainContent').className;
      ACTIONS['set-wallpaper']({ id: 'ocean' });
      const after = document.getElementById('mainContent').className;
      const saved = JSON.parse(localStorage.getItem('orbit:v3') || '{}');
      const picked = document.querySelector('.wp-swatch[data-id="ocean"]');
      ACTIONS['set-wallpaper']({ id: 'aurora' });
      return { before, after, saved: saved.settings && saved.settings.wallpaper, picked: Boolean(picked) };
    })()`);
    check('wallpaper applies to the start page', look.before.includes('wp-') && look.after.includes('wp-ocean') && look.saved === 'ocean', JSON.stringify(look));

    const nav = await js(`(() => {
      document.getElementById('menuButton').click();
      document.querySelector('[data-action="show-view"][data-view="settings"]').click();
      const swatches = document.querySelectorAll('.wp-swatch').length;
      const start = app.tabs.length;
      document.getElementById('newTabButton').click();
      const afterPlus = app.tabs.length;
      const plusTab = app.activeTabId;
      const home = document.getElementById('mainContent').classList.contains('newtab');
      document.getElementById('homeButton').click();
      const homeView = app.view === 'newtab' && document.getElementById('mainContent').className.includes('wp-');
      return { swatches, start, afterPlus, plusTab, home, homeView };
    })()`);
    check('settings shows the wallpaper picker', nav.swatches >= 6, JSON.stringify(nav));
    check('plus button opens a new tab', nav.afterPlus === nav.start + 1 && nav.plusTab !== 1, JSON.stringify(nav));
    check('home button returns to the start page', nav.homeView, JSON.stringify(nav));

    const ai = await js(`(async () => {
      const status = await window.orbit.aiStatus();
      const off = await window.orbit.aiSummarize({ mode: 'summary' });
      document.getElementById('assistantButton').click();
      const panel = document.getElementById('aiPanel');
      const open = !panel.hidden && Boolean(panel.querySelector('#aiProvider')) && Boolean(panel.querySelector('[data-ai="summary"]'));
      const expanded = document.getElementById('assistantButton').getAttribute('aria-expanded');
      panel.querySelector('[data-ai="close"]').click();
      const closed = panel.hidden;
      return { provider: status && status.provider, configured: status && status.configured, providers: status && status.providers ? status.providers.length : 0, offOk: off && off.ok, offError: off && off.error, open, expanded, closed };
    })()`);
    check('AI status starts off without a key', ai.provider === 'none' && ai.configured === false && ai.providers >= 4, JSON.stringify(ai));
    check('AI summarize refuses while off', ai.offOk === false && /AI is off/.test(ai.offError || ''), JSON.stringify(ai));
    check('assistant panel opens and closes', ai.open && ai.expanded === 'true' && ai.closed, JSON.stringify(ai));

    const extDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-smoke-ext-'));
    fs.writeFileSync(path.join(extDir, 'manifest.json'), JSON.stringify({
      manifest_version: 3,
      name: 'Orbit Smoke Test',
      version: '1.0.0',
      description: 'Temporary extension for the GUI smoke check',
      action: { default_title: 'Orbit Smoke Test' }
    }));
    try {
      const loaded = await session.defaultSession.loadExtension(extDir, { allowFileAccess: true });
      check('unpacked extension loads', Boolean(loaded && loaded.id));
      const listed = await js('window.orbit.listExtensions()');
      check('extension shows in the list', Array.isArray(listed) && listed.some(e => e.id === loaded.id), JSON.stringify(listed));
      const reloaded = await js(`window.orbit.reloadExtension(${JSON.stringify(loaded.id)})`);
      check('extension reloads', Boolean(reloaded && reloaded.ok === true && (reloaded.list || []).some(e => e.id === loaded.id)), JSON.stringify(reloaded));
      const removed = await js(`window.orbit.removeExtension(${JSON.stringify(loaded.id)})`);
      check('extension removes', Boolean(removed && Array.isArray(removed.list) && !removed.list.some(e => e.id === loaded.id)), JSON.stringify(removed));
    } finally {
      fs.rmSync(extDir, { recursive: true, force: true });
    }

    console.log('SMOKE_OK ' + JSON.stringify(steps.map(s => s.name)));
    app.exit(0);
  } catch (err) {
    console.error('SMOKE_FAIL ' + (err && err.message ? err.message : String(err)));
    app.exit(1);
  }
}

module.exports = { run };
