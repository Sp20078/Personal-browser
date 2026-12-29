'use strict';

/* GUI smoke check. Used by `npm run smoke` (CI runs it under xvfb-run). */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { webContents } = require('electron');

async function run({ app, win, session, memory, store }) {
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

      const ui = await js(`(async () => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const view = document.getElementById('mainContent');
        const longText = Array.from({ length: 60 }, (_, i) => 'long' + i + ' memory note words here').join(' ');
        const longRes = await window.orbit.memoryAddNote({ text: longText });
        await wait(200);
        const longId = longRes.item ? longRes.item.id : '';
        for (let i = 0; i < 30; i++) { if (view.querySelector('[data-mem-item="' + longId + '"]')) break; await wait(100); }
        const longArticle = view.querySelector('[data-mem-item="' + longId + '"]');
        const title = longArticle ? longArticle.querySelector('.mem-title').textContent : '';
        const body = longArticle ? ((longArticle.querySelector('.mem-text') || {}).textContent || '') : '';
        const longOk = Boolean(longArticle) && title.length > 0 && body.length > 0 && !body.startsWith(title) && longText.includes(body.slice(0, 20));
        const items = [...view.querySelectorAll('.mem-item')];
        const oneDelete = items.length >= 4 && items.every(it => it.querySelectorAll('[data-memory="delete"]').length === 1);
        const noOpen = !view.querySelector('.mem-open') && !view.textContent.includes('Open page');
        const noteInput = view.querySelector('#memoryNoteInput');
        noteInput.value = '';
        view.querySelector('[data-memory="add-note"]').click();
        await wait(80);
        const err = view.querySelector('#memoryError');
        const errShown = !err.hidden && err.textContent.includes('Write something first.');
        noteInput.value = 'x';
        noteInput.dispatchEvent(new Event('input', { bubbles: true }));
        const errCleared = err.hidden;
        const pageId = ${JSON.stringify((mem.ids || [])[0] || '')};
        const details = view.querySelector('details[data-edit-id="' + pageId + '"]');
        let editOk = false;
        if (details) {
          details.open = true;
          const form = details.querySelector('form');
          form.querySelector('[name="note"]').value = 'Smoke edited note';
          form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
          await wait(400);
          const after = view.querySelector('details[data-edit-id="' + pageId + '"]');
          const item = after && after.closest('.mem-item');
          editOk = Boolean(after && after.open && item && item.querySelector('.mem-note') && item.querySelector('.mem-note').textContent.includes('Smoke edited note'));
        }
        const delBtn = view.querySelector('[data-mem-item="' + longId + '"] [data-memory="delete"]');
        let undoShown = false, undoText = '', restored = false;
        if (delBtn) {
          delBtn.click();
          await wait(250);
          const toastEl = document.getElementById('toast');
          const undo = toastEl.querySelector('.toast-action');
          undoShown = toastEl.classList.contains('show') && Boolean(undo) && undo.textContent === 'Undo';
          undoText = toastEl.textContent;
          if (undo) {
            undo.click();
            await wait(500);
            restored = Boolean(view.querySelector('[data-mem-item="' + longId + '"]'));
          }
        }
        const controls = Boolean(view.querySelector('[data-memory="import"]')) && Boolean(view.querySelector('[data-memory="choose-sync-folder"]')) && Boolean(view.querySelector('[data-memory="sync-now"]')) && view.textContent.includes('Import JSON') && view.textContent.includes('Choose sync folder') && view.textContent.includes('Sync now');
        return { longId, longOk, title, oneDelete, noOpen, errShown, errCleared, editOk, undoShown, undoText, restored, controls };
      })()`);
      check('memory view has one delete control and no Open page button', ui.oneDelete === true && ui.noOpen === true, JSON.stringify(ui));
      check('memory error clears when the input changes', ui.errShown === true && ui.errCleared === true, JSON.stringify(ui));
      check('memory delete shows Undo and restores the item', ui.undoShown === true && ui.restored === true, JSON.stringify(ui));
      check('long memory notes show the title once and the rest below', ui.longOk === true, JSON.stringify(ui));
      check('memory edit form stays open after Save', ui.editOk === true, JSON.stringify(ui));
      check('memory view shows import and sync controls', ui.controls === true, JSON.stringify(ui));

      const syncDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-smoke-sync-'));
      try {
        store.update(data => {
          data.memoryMeta = { ...(data.memoryMeta || {}), syncFolder: '', syncConflicts: [] };
        });
        await js(`(async () => {
          const list = await window.orbit.memoryList();
          for (const it of list.items) {
            if (it.text === 'Smoke sync old copy' || it.text === 'Smoke sync newer copy') await window.orbit.memoryRemove(it.id);
          }
          return true;
        })()`);
        const setSync = memory.setSyncFolder(syncDir);
        check('memory sync folder is set for the overwrite check', setSync.ok === true, JSON.stringify(setSync));
        const createdSync = await js(`window.orbit.memoryAddNote({ text: 'Smoke sync old copy' })`);
        const noteId = createdSync && createdSync.item ? createdSync.item.id : '';
        check('memory sync note is created', Boolean(noteId), JSON.stringify(createdSync));
        const syncFile = path.join(syncDir, 'orbit-memory-sync.json');
        const remoteSync = JSON.parse(fs.readFileSync(syncFile, 'utf8'));
        const remoteNote = remoteSync.items.find(it => it.id === noteId);
        check('memory sync file holds the new note', Boolean(remoteNote), JSON.stringify(remoteSync.items.map(it => it.id)));
        remoteNote.text = 'Smoke sync newer copy';
        remoteNote.title = 'Smoke sync newer copy';
        remoteNote.updatedAt = Math.max(Date.now(), (remoteNote.updatedAt || 0) + 1000);
        fs.writeFileSync(syncFile, JSON.stringify(remoteSync, null, 2));
        const overwrite = await js(`(async () => {
          const wait = (ms) => new Promise(r => setTimeout(r, ms));
          const view = document.getElementById('mainContent');
          const syncBtn = view.querySelector('[data-memory="sync-now"]');
          if (!syncBtn) return { clicked: false };
          syncBtn.click();
          let conflict = null;
          for (let i = 0; i < 60; i++) {
            conflict = view.querySelector('.mem-conflict[data-conflict-id="${noteId}"]');
            if (conflict) break;
            await wait(100);
          }
          if (!conflict) return { clicked: true, listed: false, text: view.textContent.slice(0, 300) };
          const title = conflict.querySelector('strong') ? conflict.querySelector('strong').textContent : '';
          const btn = conflict.querySelector('[data-memory="restore-sync"]');
          const label = btn ? btn.textContent : '';
          const listed = Boolean(btn) && label === 'Restore old copy' && title.includes('Smoke sync old copy');
          if (!btn) return { clicked: true, listed, label, title, restored: false };
          const before = await window.orbit.memoryList();
          const beforeItem = before.items.find(it => it.id === '${noteId}');
          btn.click();
          let back = null;
          let conflictGone = false;
          for (let i = 0; i < 60; i++) {
            back = view.querySelector('[data-mem-item="${noteId}"]');
            conflictGone = !view.querySelector('.mem-conflict[data-conflict-id="${noteId}"]');
            const text = back ? back.textContent : '';
            if (back && text.includes('Smoke sync old copy') && conflictGone) break;
            await wait(100);
          }
          const after = await window.orbit.memoryList();
          const afterItem = after.items.find(it => it.id === '${noteId}');
          return { clicked: true, listed, label, title, beforeText: beforeItem ? beforeItem.text : '', restored: Boolean(back) && Boolean(afterItem) && afterItem.text === 'Smoke sync old copy', viewText: back ? back.textContent : '', conflictGone };
        })()`);
        check('memory view lists an item overwritten by sync', overwrite.clicked === true && overwrite.listed === true && overwrite.beforeText === 'Smoke sync newer copy', JSON.stringify(overwrite));
        check('Restore old copy brings back the old memory copy', overwrite.restored === true && overwrite.conflictGone === true && String(overwrite.viewText).includes('Smoke sync old copy'), JSON.stringify(overwrite));
        await js(`window.orbit.memoryRemove(${JSON.stringify(noteId)})`);
      } finally {
        try { memory.dismissSyncConflicts(); } catch { /* ignore */ }
        try {
          store.update(data => {
            data.memoryMeta = { ...(data.memoryMeta || {}), syncFolder: '', syncConflicts: [] };
          });
        } catch { /* ignore */ }
        fs.rmSync(syncDir, { recursive: true, force: true });
      }

      let aiRequest = '';
      const aiServer = http.createServer((req, res) => {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
          aiRequest = body;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ choices: [{ message: { content: 'Answer from Memory.' } }] }));
        });
      });
      await new Promise(resolve => aiServer.listen(0, '127.0.0.1', resolve));
      const aiPort = aiServer.address().port;
      try {
        const aiMem = await js(`(async () => {
          const wait = (ms) => new Promise(r => setTimeout(r, ms));
          const conf = await window.orbit.aiConfigure({ provider: 'custom', model: 'smoke-model', baseUrl: 'http://127.0.0.1:' + ${aiPort} + '/v1' });
          if (!conf || !conf.ok) return { configured: false, error: conf && conf.error };
          document.getElementById('assistantButton').click();
          await wait(250);
          const panel = document.getElementById('aiPanel');
          const use = panel.querySelector('[data-ai="use-memory"]');
          const usePresent = Boolean(use);
          if (use && use.getAttribute('aria-pressed') !== 'true') use.click();
          await wait(60);
          const input = panel.querySelector('#aiQuestion');
          input.value = 'Orbit memory';
          panel.querySelector('#aiForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
          let answer = '';
          for (let i = 0; i < 50; i++) {
            const msgs = [...panel.querySelectorAll('.ai-msg.assistant')];
            if (msgs.length) { answer = msgs[msgs.length - 1].textContent; break; }
            await wait(120);
          }
          const pressed = panel.querySelector('[data-ai="use-memory"]').getAttribute('aria-pressed');
          const src = panel.querySelector('.ai-source');
          const source = src ? src.textContent : '';
          panel.querySelector('[data-ai="close"]').click();
          const reset = await window.orbit.aiConfigure({ provider: 'none', model: '', baseUrl: '' });
          return { configured: Boolean(conf && conf.ok), usePresent, pressed, answer, source, reset: Boolean(reset && reset.ok) };
        })()`);
        check('AI Memory mode asks for a question and answers from saved items', aiMem.configured === true && aiMem.usePresent === true && aiMem.pressed === 'true' && aiMem.answer.includes('Answer from Memory.') && aiMem.source.includes('Orbit Memory Test') && aiRequest.includes('Orbit Memory Test') && aiRequest.includes('Saved Memory items'), JSON.stringify({ aiMem, request: aiRequest.slice(0, 200) }));
      } finally {
        await new Promise(resolve => aiServer.close(resolve));
      }

      const rightUrl = 'http://127.0.0.1:' + memPort + '/right-click';
      await js(`(async () => { selectTab(app.activeTabId); await window.orbit.navigate({ id: app.activeTabId, url: ${JSON.stringify(rightUrl)} }); return true; })()`);
      await new Promise(resolve => setTimeout(resolve, 500));
      const tabPage = webContents.getAllWebContents().find(wc => wc !== win.webContents && String(wc.getURL()).startsWith(rightUrl));
      check('test page loads for the right-click menu check', Boolean(tabPage), 'page view not found');
      const openMenu = async () => {
        tabPage.emit('context-menu', {}, { x: 30, y: 30, pageURL: rightUrl, linkURL: '', srcURL: '', selectionText: '' });
        await new Promise(resolve => setTimeout(resolve, 200));
        return tabPage.executeJavaScript(`(() => { const host = document.getElementById('__orbit_context_menu__'); const shadow = host && host.shadowRoot; const btns = shadow ? [...shadow.querySelectorAll('button')] : []; const menu = shadow ? shadow.querySelector('[role="menu"]') : null; return { open: Boolean(host), labels: btns.map(b => b.textContent), color: menu ? getComputedStyle(menu).color : '' }; })()`, true);
      };
      const menu1 = await openMenu();
      check('right-click opens the dark in-page menu', menu1.open === true && menu1.labels.includes('Save page to memory') && menu1.color === 'rgb(233, 235, 244)', JSON.stringify(menu1));
      const clickSave = () => tabPage.executeJavaScript(`(() => { const host = document.getElementById('__orbit_context_menu__'); const btn = host && host.shadowRoot && host.shadowRoot.querySelector('button'); if (!btn) return false; btn.click(); return true; })()`, true);
      check('right-click save is clicked', (await clickSave()) === true);
      const rightSaved = await js(`(async () => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        let saved = null;
        for (let i = 0; i < 40; i++) {
          const list = await window.orbit.memoryList();
          saved = list.items.find(it => it.url === ${JSON.stringify(rightUrl)});
          if (saved) break;
          await wait(150);
        }
        await wait(250);
        const t = document.getElementById('toast');
        return { id: saved ? saved.id : '', text: t.textContent };
      })()`);
      check('right-click save shows a success message', Boolean(rightSaved.id) && rightSaved.text.includes('Page saved to memory'), JSON.stringify(rightSaved));
      const menu2 = await openMenu();
      check('right-click menu opens again on the saved page', menu2.open === true && menu2.labels.includes('Save page to memory'), JSON.stringify(menu2));
      await clickSave();
      await new Promise(resolve => setTimeout(resolve, 450));
      const dupToast = await js(`document.getElementById('toast').textContent`);
      check('right-click duplicate save shows the duplicate message', String(dupToast).includes('Page already in memory'), String(dupToast));
      await openMenu();
      await tabPage.executeJavaScript(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`, true);
      await new Promise(resolve => setTimeout(resolve, 150));
      const menuClosed = await tabPage.executeJavaScript(`!document.getElementById('__orbit_context_menu__')`, true);
      check('right-click menu closes on Escape', menuClosed === true);

      await js(`(async () => {
        const ids = ${JSON.stringify((mem.ids || []).concat([ui.longId, rightSaved.id]).filter(Boolean))};
        for (const id of ids) await window.orbit.memoryRemove(id);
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
