/* Orbit view markup and rendering helpers. Loaded before app.js; uses its globals at call time. */
/* ---------- rendering ---------- */
function render() {
  applyChromeClasses();
  renderSpaces();
  renderTabs();
  renderNav();
  renderMain();
  renderActivity();
  updateChrome();
  updateStatus();
  if (!$('#shieldsPanel').hidden) renderShields();
  save();
  syncBounds();
}

function renderSpaces() {
  $('#spaces').innerHTML = app.spaces.map(sp =>
    `<button type="button" class="space-pill${sp.id === app.activeSpace ? ' active' : ''}" data-action="switch-space" data-id="${esc(sp.id)}" aria-pressed="${sp.id === app.activeSpace}" title="Switch to ${esc(sp.name)}"><i style="--c:${sp.color}"></i><span>${esc(sp.name)}</span></button>`
  ).join('') + '<button type="button" class="space-add" data-action="add-space" aria-label="New space" title="New space">＋</button>';
}

function faviconFor(tab) {
  if (tab.isPrivate) return '◐';
  if (tab.url) return ((Core.hostOf(tab.url) || '•')[0] || '•').toUpperCase();
  return '✦';
}

function tabHTML(tab) {
  const active = tab.id === app.activeTabId;
  const title = tab.title || 'New tab';
  return `<div class="tab${active ? ' active' : ''}${tab.isPrivate ? ' private' : ''}${tab.pinned ? ' pinned' : ''}" role="tab" tabindex="${active ? 0 : -1}" aria-selected="${active}" data-action="select-tab" data-id="${tab.id}">
    <span class="tab-fav" style="--c:${tabColor(tab)}">${esc(faviconFor(tab))}${tab.loading ? '<i class="tab-loading"></i>' : ''}</span>
    <span class="tab-title">${esc(title)}${tab.isPrivate ? ' <em>private</em>' : ''}</span>
    <span class="tab-actions">
      <button type="button" class="tab-pin" data-action="pin-tab" data-id="${tab.id}" aria-label="${tab.pinned ? 'Unpin tab' : 'Pin to Essentials'}" title="${tab.pinned ? 'Unpin from Essentials' : 'Pin to Essentials'}">${tab.pinned ? '◆' : '◇'}</button>
      <button type="button" class="tab-close" data-action="close-tab" data-id="${tab.id}" aria-label="Close tab" title="Close tab">×</button>
    </span>
  </div>`;
}

function renderTabs() {
  const essentials = app.tabs.filter(t => t.pinned);
  const regular = app.tabs.filter(t => !t.pinned && t.spaceId === app.activeSpace);
  const essEl = $('#essentials');
  essEl.innerHTML = essentials.map(tabHTML).join('');
  essEl.hidden = !essentials.length;
  $('#essentialsLabel').hidden = !essentials.length;
  $('#tabs').innerHTML = regular.length ? regular.map(tabHTML).join('') : '<p class="side-empty">No tabs in this space yet. Press ＋ to open one.</p>';
  $('#spaceTitle').textContent = (spaceById(app.activeSpace) || {}).name || 'Tabs';
}

function renderNav() {
  $$('.side-link').forEach(b => b.classList.toggle('active', b.dataset.view === app.view));
}

function quickCard(l) {
  return `<button class="quick-card ${esc(l.color || 'violet')}" type="button" data-action="open-url" data-url="${esc(l.url)}" data-title="${esc(l.title)}">
    <span class="quick-icon" aria-hidden="true">${esc(l.icon || '✦')}</span>
    <span class="quick-text"><strong>${esc(l.title)}</strong><small>${esc(l.sub || Core.hostOf(l.url))}</small></span>
    <b aria-hidden="true">↗</b>
  </button>`;
}

function homeMarkup() {
  const tab = activeTab();
  const focus = app.settings.focus;
  return `<div class="hero-copy">
    <div class="eyebrow"><span class="status-dot"></span> ${tab.isPrivate ? 'Private tab · nothing is saved to history' : 'Your calm corner of the internet'}</div>
    <h1>Make space for<br><em>what matters.</em></h1>
    <p class="hero-subtitle">A focused browser for curious minds. Vertical tabs, spaces, shields, bookmarks and a command palette — all in one calm window.</p>
  </div>
  <div class="quick-launch-heading"><span>Quick launch</span><button type="button" data-action="show-view" data-view="settings">Customize <b>↗</b></button></div>
  <div class="quick-links" id="quickLinks">${app.quickLinks.map(quickCard).join('')}</div>
  <div class="focus-card">
    <div class="focus-icon">☼</div>
    <div><strong>Deep work mode</strong><p>Hide the sidebar and side panel, and keep only the page.</p></div>
    <button class="focus-toggle${focus ? ' on' : ''}" type="button" id="focusToggle" data-action="toggle-focus" aria-pressed="${focus}"><span></span> ${focus ? 'On' : 'Off'}</button>
  </div>
  <p class="tip"><span>✦</span> Tip: press <kbd>${MOD}</kbd><kbd>K</kbd> for commands, <kbd>${MOD}</kbd><kbd>L</kbd> for the address bar, <kbd>${MOD}</kbd><kbd>T</kbd> for a new tab</p>`;
}

function pageMarkup(tab) {
  if (tab.isSearch && tab.query) {
    return `<div class="page-state">
      <span class="page-icon">⌕</span>
      <div class="eyebrow">ORBIT SEARCH · ${esc(engine().name)}</div>
      <h1>Results for<br><em>“${esc(tab.query)}”</em></h1>
      <p>${desktopRuntime ? 'Results are loading in this Orbit tab.' : 'This preview shows the search state. Open the desktop app or use the link below to see live results.'}</p>
      <div class="result-card"><span>✦</span><div><strong>Private route</strong><p>Orbit sends your query to ${esc(engine().name)} with no extra app layer.</p></div></div>
      <div class="page-actions">
        <a class="back-home" href="${esc(tab.url)}" target="_blank" rel="noopener">Open results ↗</a>
        <button class="back-home" type="button" data-action="go-home">← Back to Orbit home</button>
      </div>
    </div>`;
  }
  return `<div class="page-state">
    <span class="page-icon">↗</span>
    <div class="eyebrow">LIVE PAGE</div>
    <h1>${esc(tab.title || Core.hostOf(tab.url) || 'Page')}</h1>
    <p class="page-url">${esc(tab.url)}</p>
    <p>${desktopRuntime ? 'The live site is loading in your Orbit tab, inside an isolated view.' : 'This is the UI preview. Start the desktop app with <code>npm start</code> to load live pages in an isolated view.'}</p>
    <button class="back-home" type="button" data-action="go-home">← Back to Orbit home</button>
  </div>`;
}

function historyRow(h) {
  const hay = ((h.title || '') + ' ' + h.url).toLowerCase();
  return `<div class="row" data-search="${esc(hay)}">
    <button class="row-main" type="button" data-action="open-entry" data-url="${esc(h.url)}" data-title="${esc(h.title || '')}">
      <span class="row-fav" style="--c:${favColor(h.host)}">${esc(((h.host || '•')[0] || '•').toUpperCase())}</span>
      <span class="row-text"><strong>${esc(h.title || h.host)}</strong><small>${esc(h.url)}</small></span>
    </button>
    <span class="row-time">${esc(Core.timeAgo(h.ts))}</span>
    <button class="row-x" type="button" data-action="delete-history" data-id="${esc(h.id)}" aria-label="Remove from history" title="Remove">×</button>
  </div>`;
}

function historyMarkup() {
  const rows = app.history;
  const head = `<div class="view-head">
    <div><span class="eyebrow">Memory lane</span><h1>History</h1><p class="view-sub">${rows.length} ${rows.length === 1 ? 'page' : 'pages'} saved on this device. Private tabs never show up here.</p></div>
    <div class="view-actions"><button class="btn-subtle" type="button" data-action="clear-history"${rows.length ? '' : ' disabled'}>Clear history</button></div>
  </div>
  <div class="view-tools"><label class="search"><span aria-hidden="true">⌕</span><input id="historySearch" type="search" placeholder="Search history" value="${esc(app.historyQuery || '')}" autocomplete="off" aria-label="Search history"></label></div>`;
  if (!rows.length) return head + '<div class="empty-state"><b>No history yet.</b><span>Pages you open in normal tabs will show up here.</span></div>';
  let html = '', lastDay = '';
  for (const h of rows) {
    const day = Core.dayLabel(h.ts);
    if (day !== lastDay) {
      html += `${lastDay ? '</div>' : ''}<h3 class="group-title">${esc(day)}</h3><div class="rows">`;
      lastDay = day;
    }
    html += historyRow(h);
  }
  html += '</div>';
  return head + `<div class="history-list" id="historyList">${html}</div>`;
}

function bookmarksMarkup() {
  const rows = app.bookmarks;
  const head = `<div class="view-head">
    <div><span class="eyebrow">Saved</span><h1>Bookmarks</h1><p class="view-sub">${rows.length} ${rows.length === 1 ? 'page' : 'pages'} saved. Press ${MOD}+D on a page to add or remove it.</p></div>
  </div>`;
  if (!rows.length) return head + `<div class="empty-state"><b>No bookmarks yet.</b><span>Open a page and press ${MOD}+D, or use the star in the toolbar.</span></div>`;
  return head + `<div class="rows">${rows.map(b => {
    const host = Core.hostOf(b.url);
    return `<div class="row">
      <button class="row-main" type="button" data-action="open-entry" data-url="${esc(b.url)}" data-title="${esc(b.title || '')}">
        <span class="row-fav" style="--c:${favColor(host)}">${esc(((host || '•')[0] || '•').toUpperCase())}</span>
        <span class="row-text"><strong>${esc(b.title || host)}</strong><small>${esc(b.url)}</small></span>
      </button>
      <button class="row-x" type="button" data-action="delete-bookmark" data-id="${esc(b.id)}" aria-label="Remove bookmark" title="Remove">×</button>
    </div>`;
  }).join('')}</div>`;
}

function switchRow(action, checked, title, desc) {
  return `<button class="switch-row" type="button" role="switch" aria-checked="${checked}" data-action="${action}"><span><strong>${esc(title)}</strong><small>${esc(desc)}</small></span><i class="switch" aria-hidden="true"></i></button>`;
}

function shortcuts() {
  return [
    [`${MOD}+T`, 'New tab'], [`${MOD}+W`, 'Close tab'], [`${MOD}+Shift+T`, 'Reopen closed tab'], [`${MOD}+Shift+P`, 'New private tab'],
    [`${MOD}+L`, 'Focus the address bar'], [`${MOD}+K`, 'Open the command palette'], [`${MOD}+D`, 'Bookmark or unbookmark the page'], [`${MOD}+F`, 'Find in page'],
    [`${MOD}+B`, 'Show or hide the sidebar'], [`${MOD}+Shift+F`, 'Toggle focus mode'], [`${MOD}+Tab`, 'Next tab'], ['Ctrl+Shift+Tab', 'Previous tab'],
    ['Alt+← / →', 'Back and forward'], [`${MOD}+R`, 'Reload'], [`${MOD} + / − / 0`, 'Zoom in, out and reset'], ['Esc', 'Close menus and bars'],
  ];
}

function settingsMarkup() {
  const set = app.settings;
  const bytes = storageBytes();
  const spacesRows = app.spaces.map(sp => {
    const count = app.tabs.filter(t => !t.pinned && t.spaceId === sp.id).length;
    return `<div class="manage-row"><span class="space-name"><i style="--c:${sp.color}"></i>${esc(sp.name)}</span><small>${count} ${count === 1 ? 'tab' : 'tabs'}</small><button class="row-x" type="button" data-action="delete-space" data-id="${esc(sp.id)}" aria-label="Delete space ${esc(sp.name)}" title="Delete space"${app.spaces.length < 2 ? ' disabled' : ''}>×</button></div>`;
  }).join('');
  const quickRows = app.quickLinks.map(l =>
    `<div class="manage-row"><span class="space-name"><i style="--c:${quickColor(l.color)}"></i>${esc(l.title)}</span><small>${esc(Core.hostOf(l.url))}</small><button class="row-x" type="button" data-action="remove-quick" data-id="${esc(l.id)}" aria-label="Remove ${esc(l.title)}" title="Remove">×</button></div>`
  ).join('');
  return `<div class="view-head"><div><span class="eyebrow">Setup</span><h1>Settings</h1><p class="view-sub">Make Orbit yours. Everything here stays on this device.</p></div></div>
  <section class="setting-section"><h3>Appearance</h3>
    <div class="theme-grid">${ACCENTS.map(a => `<button class="theme-swatch${a.id === set.accent ? ' active' : ''}" type="button" data-action="set-accent" data-id="${a.id}" aria-pressed="${a.id === set.accent}" title="${a.name} theme"><i style="--c:${a.accent};--c2:${a.accent2}"></i><span>${a.name}</span></button>`).join('')}</div>
    ${switchRow('toggle-focus', set.focus, 'Focus mode', 'Hide the sidebar and side panel for deep work.')}
    ${switchRow('toggle-sidebar', !set.collapsed, 'Show sidebar', 'Keep tabs and spaces visible on the left.')}
  </section>
  <section class="setting-section"><h3>Search</h3>
    <label class="field"><span>Search engine</span><select id="engineSelect">${Object.entries(SEARCH_ENGINES).map(([id, en]) => `<option value="${id}"${id === set.engine ? ' selected' : ''}>${esc(en.name)}</option>`).join('')}</select></label>
    <p class="hint">Typed searches go to this engine. DuckDuckGo is the default because it does not build a profile of you.</p>
  </section>
  <section class="setting-section"><h3>Privacy &amp; shields</h3>
    ${switchRow('toggle-shields', set.shields, 'Block trackers & ads', 'Cancel requests to known ad and analytics hosts (desktop app).')}
    ${switchRow('toggle-https', set.httpsOnly, 'HTTPS only', 'Typed http:// addresses upgrade to https:// before loading.')}
    <div class="button-row"><button class="btn-subtle" type="button" data-action="new-private"><span>◐</span> Open a private tab</button><button class="btn-subtle" type="button" data-action="clear-data">Clear browsing data</button></div>
    <p class="hint">Camera, microphone, location and notification requests are denied by default in the desktop app. Private tabs are not written to history and are not restored after a restart.</p>
  </section>
  <section class="setting-section"><h3>Quick links</h3>
    <div class="manage-list">${quickRows || '<p class="panel-empty" style="padding:10px 12px">No quick links yet.</p>'}</div>
    <button class="btn-subtle" type="button" data-action="add-quick">＋ Add quick link</button>
  </section>
  <section class="setting-section"><h3>Spaces</h3>
    <div class="manage-list">${spacesRows}</div>
    <button class="btn-subtle" type="button" data-action="add-space">＋ New space</button>
  </section>
  <section class="setting-section"><h3>Local data</h3>
    <div class="storage-card"><div class="storage-top"><span>Saved on this device</span><strong>${esc(Core.formatBytes(bytes))}</strong></div><div class="progress"><i style="width:${Core.clamp(bytes / (5 * 1024 * 1024) * 100, 0.5, 100).toFixed(1)}%"></i></div><p>${app.bookmarks.length} saved · ${app.history.length} history entries · ${app.spaces.length} spaces · ${app.quickLinks.length} quick links</p></div>
  </section>
  <section class="setting-section"><h3>Keyboard shortcuts</h3>
    <dl class="shortcut-list">${shortcuts().map(([keys, what]) => `<div><dt><kbd>${esc(keys)}</kbd></dt><dd>${esc(what)}</dd></div>`).join('')}</dl>
  </section>
  <section class="setting-section"><h3>About</h3>
    <p class="hint">Orbit is a personal browser shell by <a href="https://github.com/Sp20078" target="_blank" rel="noopener">Sp20078</a>, built with plain HTML, CSS and JavaScript plus an optional Electron desktop runtime. <a href="https://github.com/Sp20078/Personal-browser" target="_blank" rel="noopener">View source ↗</a></p>
  </section>`;
}

function renderMain() {
  const main = $('#mainContent');
  const tab = activeTab();
  let html;
  if (app.view === 'page') html = pageMarkup(tab);
  else if (app.view === 'history') html = historyMarkup();
  else if (app.view === 'bookmarks') html = bookmarksMarkup();
  else if (app.view === 'settings') html = settingsMarkup();
  else html = homeMarkup();
  main.classList.toggle('page-view', app.view === 'page');
  if (app.view === 'page' && !desktopRuntime && tab.url) main.style.zoom = String(tab.zoom || 1);
  else main.style.zoom = '';
  main.innerHTML = html;
  if (app.view === 'history' && app.historyQuery) filterHistory(app.historyQuery);
}

function renderActivity() {
  const panel = $('#activityPanel');
  const showPanel = app.view === 'home';
  panel.hidden = !showPanel;
  $('#contentGrid').classList.toggle('no-panel', !showPanel);
  if (!showPanel) return;
  const recent = app.history.slice(0, 5);
  const items = recent.length ? recent.map(h =>
    `<button class="activity-item" type="button" data-action="open-entry" data-url="${esc(h.url)}" data-title="${esc(h.title || '')}">
      <span class="activity-favicon" style="--c:${favColor(h.host)}">${esc(((h.host || '•')[0] || '•').toUpperCase())}</span>
      <span class="activity-text"><strong>${esc(h.title || h.host)}</strong><p>${esc(h.host)} · ${esc(Core.timeAgo(h.ts))}</p></span>
    </button>`
  ).join('') : '<p class="panel-empty">Pages you open in normal tabs will show up here.</p>';
  const bytes = storageBytes();
  const pct = Core.clamp(bytes / (5 * 1024 * 1024) * 100, 0.5, 100);
  panel.innerHTML = `<div class="panel-heading"><div><span class="eyebrow">YOUR ORBIT</span><h2>Recent activity</h2></div></div>
    <div class="activity-list" id="activityList">${items}</div>
    <button class="view-all" type="button" data-action="show-view" data-view="history">View all history <span>→</span></button>
    <div class="storage-card">
      <div class="storage-top"><span>Local data</span><strong>${esc(Core.formatBytes(bytes))}</strong></div>
      <div class="progress"><i style="width:${pct.toFixed(1)}%"></i></div>
      <p>${app.bookmarks.length} saved · ${app.history.length} history · ${app.tabs.length} ${app.tabs.length === 1 ? 'tab' : 'tabs'} · stored on this device only.</p>
    </div>`;
}

function updateChrome() {
  const tab = activeTab();
  const onPage = app.view === 'page' && Boolean(tab.url);
  $('#omniboxIcon').textContent = onPage ? (tab.isPrivate ? '◐' : '↗') : '⌕';
  const chip = $('#secureChip');
  if (tab.isPrivate) { chip.textContent = '◐ private'; chip.classList.remove('warn'); }
  else if (onPage) { const https = /^https:\/\//i.test(tab.url); chip.textContent = https ? 'HTTPS' : 'HTTP'; chip.classList.toggle('warn', !https); }
  else { chip.textContent = engine().name; chip.classList.remove('warn'); }
  const star = $('#bookmarkButton');
  const marked = Boolean(tab.url) && isBookmarked(tab.url);
  star.textContent = marked ? '★' : '☆';
  star.classList.toggle('on', marked);
  star.setAttribute('aria-pressed', String(marked));
  const badge = $('#shieldBadge');
  const total = app.shieldStats.total || 0;
  badge.hidden = total === 0;
  badge.textContent = total > 99 ? '99+' : String(total);
  $('#shieldsButton').classList.toggle('on', app.settings.shields);
  const back = $('#backButton'), fwd = $('#forwardButton');
  back.disabled = desktopRuntime && onPage ? !tab.canGoBack : !(tab.back && tab.back.length);
  fwd.disabled = desktopRuntime && onPage ? !tab.canGoForward : !(tab.forward && tab.forward.length);
  $('#clearInput').style.display = omnibox.value ? 'block' : 'none';
}

function updateStatus() {
  const tab = activeTab();
  let text = 'Orbit is ready', busy = false;
  if (tab.loading) { text = 'Loading…'; busy = true; }
  else if (app.view === 'page' && tab.url) text = (tab.isPrivate ? 'Private tab · ' : '') + Core.hostOf(tab.url);
  else if (app.view === 'history') text = 'History';
  else if (app.view === 'bookmarks') text = 'Saved pages';
  else if (app.view === 'settings') text = 'Settings';
  $('#statusText').textContent = text;
  $('#statusDot').classList.toggle('busy', busy);
  $('#statusShields').textContent = String(app.shieldStats.total || 0);
  $('#zoomLabel').textContent = Math.round((tab.zoom || 1) * 100) + '%';
  $('#loadBar').classList.toggle('active', Boolean(tab.loading));
}

function filterHistory(q) {
  app.historyQuery = q;
  const wrap = $('#historyList');
  if (!wrap) return;
  const needle = String(q || '').trim().toLowerCase();
  wrap.querySelectorAll('.row').forEach(r => { r.hidden = Boolean(needle) && !r.dataset.search.includes(needle); });
  wrap.querySelectorAll('.rows').forEach(g => { g.hidden = ![...g.children].some(r => !r.hidden); });
  wrap.querySelectorAll('.group-title').forEach(t => { const g = t.nextElementSibling; t.hidden = g ? g.hidden : false; });
}
