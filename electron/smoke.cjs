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
    check('AI summarize refuses with no page text', ai.offOk === false && Boolean(ai.offError), JSON.stringify(ai));
    check('assistant panel opens and closes', ai.open && ai.expanded === 'true' && ai.closed, JSON.stringify(ai));

    const http = require('node:http');
    const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const pageHtml = '<!doctype html><html><head><title>Orbit Memory Test</title></head><body><h1>Memory smoke page</h1><p id="pick">Orbit keeps a local copy of this page text so you can find it later.</p><img alt="dot" src="' + gif + '"><script>window.addEventListener("load", () => { const range = document.createRange(); range.selectNodeContents(document.getElementById("pick")); const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range); });</script></body></html>';
    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(pageHtml);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const memPort = server.address().port;
    try {
      const mem = await js(`(async () => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const activeId = app.activeTabId;
        const base = 'http://127.0.0.1:' + ${memPort} + '/';
        await window.orbit.navigate({ id: activeId, url: base });
        let page = { ok: false };
        for (let i = 0; i < 40; i++) {
          page = await window.orbit.memorySavePage();
          if (page.ok) break;
          await wait(150);
        }
        await wait(300);
        const selection = await window.orbit.memorySaveSelection();
        const image = await window.orbit.memorySaveImage({ src: '${gif}', title: 'Smoke image', url: base });
        const note = await window.orbit.memoryAddNote({ text: 'Smoke note about orbit memory' });
        const col = await window.orbit.memoryAddCollection('Smoke collection');
        const colId = col.collection ? col.collection.id : '';
        const updated = await window.orbit.memoryUpdate({ id: page.item && page.item.id, note: 'Important page note', tags: 'smoke, orbit , #Smoke', collectionId: colId });
        const list = await window.orbit.memoryList();
        const found = OrbitMemory.searchItems(list.items, 'orbit', { collectionId: colId });
        const imageData = image.item ? await window.orbit.memoryImage(image.item.id) : '';
        const exported = await window.orbit.memoryExportData();
        const parsed = JSON.parse(exported.json || '{}');
        document.getElementById('memoryButton').click();
        const view = document.getElementById('mainContent');
        let open = false;
        for (let i = 0; i < 30 && !open; i++) {
          open = Boolean(view.querySelector('#memorySearch')) && Boolean(view.querySelector('[data-memory="export"]')) && Boolean(view.querySelector('.mem-item'));
          if (!open) await wait(100);
        }
        const ids = [page.item && page.item.id, selection.item && selection.item.id, image.item && image.item.id, note.item && note.item.id].filter(Boolean);
        return { pageOk: page.ok, pageKind: page.item && page.item.kind, selOk: selection.ok, selKind: selection.item && selection.item.kind, imgOk: image.ok, imgData: imageData.slice(0, 14), noteOk: note.ok, colOk: col.ok, updOk: updated.ok, tags: updated.item && updated.item.tags, note: updated.item && updated.item.note, items: list.items.length, found: found.length, exportedFormat: parsed.format, exportedItems: (parsed.items || []).length, exportedImage: (parsed.items || []).some(i => i.kind === 'image' && i.image && String(i.image.dataUrl || '').startsWith('data:image/')), open, ids, activeId };
      })()`);
      check('memory saves a page from the live tab', mem.pageOk === true && mem.pageKind === 'page', JSON.stringify(mem));
      check('memory saves a selection and an image', mem.selOk === true && mem.selKind === 'selection' && mem.imgOk === true && mem.imgData === 'data:image/gif', JSON.stringify(mem));
      check('memory adds notes, tags and collections', mem.noteOk === true && mem.colOk === true && mem.updOk === true && Array.isArray(mem.tags) && mem.tags.length === 2 && mem.note === 'Important page note', JSON.stringify(mem));
      check('memory search finds the saved page', mem.found >= 1 && mem.items >= 4, JSON.stringify(mem));
      check('memory export includes items and the saved image', mem.exportedFormat === 'orbit-memory' && mem.exportedItems >= 4 && mem.exportedImage === true, JSON.stringify(mem));
      check('memory view opens in the page area', mem.open === true, JSON.stringify(mem));
      await js(`(async () => {
        for (const id of ${JSON.stringify(mem.ids)}) await window.orbit.memoryRemove(id);
        const list = await window.orbit.memoryList();
        for (const c of list.collections) { if (c.name === 'Smoke collection') await window.orbit.memoryRemoveCollection(c.id); }
        await window.orbit.home(${Number(mem.activeId) || 1});
      })()`);
    } finally {
      server.close();
    }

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
