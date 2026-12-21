/* Orbit dialogs, find-in-page, zoom and the Electron bridge. Loaded before app.js; uses its globals at call time. */
/* ---------- dialogs ---------- */
function openDialog({ title, body, saveLabel = 'Save', onSave }) {
  const dlg = $('#dialog');
  dlg.innerHTML = `<div class="dialog-box" role="document">
    <h3>${esc(title)}</h3>
    <form id="dialogForm">${body}
      <div class="dialog-actions">
        <button type="button" class="btn" data-action="close-dialog">Cancel</button>
        <button type="submit" class="btn primary">${esc(saveLabel)}</button>
      </div>
    </form>
  </div>`;
  dlg.hidden = false;
  const form = $('#dialogForm');
  form.addEventListener('submit', e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    if (onSave(data) === false) return;
    closeDialog();
  });
  const first = form.querySelector('input, select');
  if (first) first.focus();
}

function closeDialog() {
  const dlg = $('#dialog');
  dlg.hidden = true;
  dlg.innerHTML = '';
}

function openQuickDialog() {
  openDialog({
    title: 'Add site', saveLabel: 'Add',
    body: `<label class="field"><span>Name</span><input name="title" maxlength="28" required placeholder="e.g. GitHub" autocomplete="off"></label>
      <label class="field"><span>Address</span><input name="url" required placeholder="github.com/Sp20078" autocomplete="off"></label>`,
    onSave: data => {
      const title = String(data.title || '').trim();
      const raw = String(data.url || '').trim();
      const res = Core.resolveInput(raw, 'https://duckduckgo.com/?q=', { httpsOnly: true });
      if (!title || !res || !res.isUrl) { toast('Enter a name and a web address, like github.com'); return false; }
      app.quickLinks.push({ id: uid(), title: title.slice(0, 28), url: res.url });
      render();
      toast('Site added');
      return true;
    },
  });
}

function openEngineDialog() {
  openDialog({
    title: 'Import search engine', saveLabel: 'Add engine',
    body: `<div class="field"><span>OpenSearch XML address (optional)</span><input name="opensearchUrl" placeholder="https://example.com/opensearch.xml" autocomplete="off"></div>
      <button type="button" class="btn" id="fetchOpensearch" style="margin-bottom:12px">Fetch engine from XML</button>
      <label class="field"><span>Name</span><input name="name" maxlength="32" required placeholder="e.g. Kagi" autocomplete="off"></label>
      <label class="field"><span>Search address with %s</span><input name="template" required placeholder="https://example.com/search?q=%s" autocomplete="off"></label>
      <p class="hint">Orbit reads the OpenSearch file and fills both fields for you. You can also type them by hand.</p>`,
    onSave: data => {
      const name = String(data.name || '').trim();
      let template = String(data.template || '').trim();
      if (!name || !template) { toast('Enter a name and a search address'); return false; }
      if (!/^https?:\/\//i.test(template)) { toast('Search address must start with http:// or https://'); return false; }
      if (!template.includes('%s')) { toast('Search address must contain %s where the words go'); return false; }
      const id = 'engine-' + uid();
      app.customEngines.push({ id, name: name.slice(0, 32), template });
      app.settings.engine = id;
      render();
      toast(`Search engine “${name}” added`);
      return true;
    },
  });
  const btn = $('#fetchOpensearch');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    const form = $('#dialogForm');
    const xmlUrl = String(form.querySelector('[name="opensearchUrl"]').value || '').trim();
    if (!/^https?:\/\//i.test(xmlUrl)) { toast('Enter an http:// or https:// OpenSearch XML address'); return; }
    btn.disabled = true;
    btn.textContent = 'Fetching…';
    try {
      let found;
      if (desktopRuntime && window.orbit.importSearch) {
        const res = await window.orbit.importSearch(xmlUrl);
        if (!res || !res.ok) throw new Error((res && res.error) || 'Import failed');
        found = res;
      } else {
        const res = await fetch(xmlUrl);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        found = Core.parseOpenSearch(await res.text(), res.url || xmlUrl);
      }
      if (!found || !found.url) throw new Error('No search template found');
      form.querySelector('[name="name"]').value = found.name || '';
      form.querySelector('[name="template"]').value = found.url;
      toast(`Found ${found.name}`);
    } catch (err) {
      toast('Could not import: ' + (err && err.message ? err.message : 'unknown error'));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Fetch engine from XML';
    }
  });
}

function confirmClearData() {
  openDialog({
    title: 'Clear browsing data', saveLabel: 'Clear data',
    body: '<p class="dialog-text">This removes your history and, in the desktop app, cookies and site storage. Bookmarks, top sites and search engines stay.</p>',
    onSave: () => {
      app.history = [];
      if (desktopRuntime) window.orbit.clearData().catch(() => {});
      render();
      toast('Browsing data cleared');
      return true;
    },
  });
}

/* ---------- find in page ---------- */
function openFind() {
  closePopover();
  $('#findBar').hidden = false;
  app.findOpen = true;
  findLastText = '';
  const inp = $('#findInput');
  inp.focus();
  inp.select();
}

function closeFind() {
  $('#findBar').hidden = true;
  app.findOpen = false;
  findLastText = '';
  $('#findCount').textContent = '';
  const tab = activeTab();
  if (desktopRuntime && app.view === 'page' && tab.url && tab.live) window.orbit.stopFind(tab.id).catch(() => {});
  else if (window.getSelection) { try { window.getSelection().removeAllRanges(); } catch { /* ignore */ } }
}

function runFind(opts = {}) {
  const q = $('#findInput').value;
  const count = $('#findCount');
  if (!q) { count.textContent = ''; findLastText = ''; return; }
  const next = Boolean(opts.next) && findLastText === q;
  findLastText = q;
  const back = Boolean(opts.backwards);
  const tab = activeTab();
  if (desktopRuntime && app.view === 'page' && tab.url && tab.live) {
    window.orbit.findInPage({ id: tab.id, text: q, forward: !back, findNext: next }).catch(() => {});
    return;
  }
  if (typeof window.find === 'function') count.textContent = window.find(q, false, back, true) ? 'Found' : 'No matches';
}

/* ---------- zoom ---------- */
function changeZoom(delta) {
  const tab = activeTab();
  if (app.view !== 'page' || !tab.url) { toast('Open a page to zoom'); return; }
  const z0 = Math.round((tab.zoom || 1) * 10) / 10;
  const z = delta === 0 ? 1 : Math.min(2.5, Math.max(0.5, z0 + delta));
  tab.zoom = z;
  if (desktopRuntime && tab.live) window.orbit.setZoom({ id: tab.id, factor: z }).catch(() => {});
  if (!desktopRuntime) $('#mainContent').style.zoom = app.view === 'page' ? String(z) : '';
  const label = $('#zoomLabel');
  if (label) label.textContent = Math.round(z * 100) + '%';
  save();
  toast(`Zoom ${Math.round(z * 100)}%`);
}

/* ---------- desktop bridge ---------- */
function syncBounds() {
  if (!desktopRuntime) return;
  const tab = activeTab();
  const showingPage = app.view === 'page' && Boolean(tab.url);
  window.orbit.setVisible(showingPage).catch(() => {});
  if (!showingPage) return;
  const rect = $('#mainContent').getBoundingClientRect();
  window.orbit.setBounds({ x: Math.round(rect.left), y: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) }).catch(() => {});
}

function initDesktop() {
  window.orbit.setShields(Boolean(app.settings.shields)).catch(() => {});
  window.orbit.getShields().then(s => {
    if (!s) return;
    app.shieldStats.total = s.total || 0;
    updateChrome();
    if (openPopoverName === 'shields') renderShieldsPanel();
  }).catch(() => {});
  window.orbit.listExtensions().then(list => { app.extensions = Array.isArray(list) ? list : []; }).catch(() => {});
  window.orbit.onState(state => {
    if (!state) return;
    const tab = app.tabs.find(t => t.id === state.id);
    if (!tab) return;
    const hadUrl = Boolean(tab.url);
    if (state.url) {
      tab.url = state.url;
      tab.live = true;
      if (state.title && state.title !== 'New tab') tab.title = state.title;
    }
    tab.loading = Boolean(state.loading);
    tab.canGoBack = Boolean(state.canGoBack);
    tab.canGoForward = Boolean(state.canGoForward);
    if (tab.url && !tab.isPrivate) {
      if (!hadUrl) recordHistory(tab); else updateHistoryTitle(tab);
    }
    if (state.error && tab.id === app.activeTabId) {
      tab.loading = false;
      toast(`Could not load ${state.url || 'that page'}`);
    }
    if (tab.id === app.activeTabId) {
      if (app.view === 'page') {
        omnibox.value = tab.url || omnibox.value;
        if (!tab.isSearch) $('#mainContent').innerHTML = pageMarkup(tab);
      }
      renderTabs(); updateChrome();
      if (app.view === 'page') syncBounds();
    } else renderTabs();
    if (openPopoverName === 'shields') renderShieldsPanel();
    save();
  });
  window.orbit.onFindResult(res => {
    if (res && res.id === app.activeTabId && app.findOpen) $('#findCount').textContent = res.matches ? `${res.active}/${res.matches}` : 'No matches';
  });
  window.orbit.onShield(ev => {
    if (!ev) return;
    if (typeof ev.total === 'number') app.shieldStats.total = ev.total;
    if (ev.site) app.shieldStats.bySite[ev.site] = ev.siteCount || 0;
    updateChrome();
    if (openPopoverName === 'shields') renderShieldsPanel();
  });
  window.orbit.onOpenUrl(payload => {
    const url = typeof payload === 'string' ? payload : payload && payload.url;
    if (url) openInNewTab(url);
  });
  addEventListener('resize', syncBounds);
}
