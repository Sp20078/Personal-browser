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
