/* Orbit view markup, popovers and chrome updates. Loaded before app.js; uses its globals at call time. */
/* ---------- render: tabs + views ---------- */
function render() {
  renderTabs();
  renderMain();
  updateChrome();
  if (openPopoverName) renderPopover();
  save();
  syncBounds();
}

function tabHTML(tab) {
  const active = tab.id === app.activeTabId;
  const host = tab.url ? Core.hostOf(tab.url) : '';
  const color = tab.isPrivate ? '#8b90a3' : (host ? favColor(host) : 'var(--accent)');
  const icon = tab.isPrivate ? '◐' : (host ? firstLetter(host) : '✦');
  return `<button type="button" class="tab${active ? ' active' : ''}${tab.isPrivate ? ' private' : ''}" role="tab" aria-selected="${active}" data-action="select-tab" data-id="${tab.id}" title="${esc(tab.title || 'New tab')}">
    <span class="tab-fav" style="--c:${color}">${esc(icon)}</span>
    <span class="tab-title">${esc(tab.title || 'New tab')}</span>
    ${tab.loading ? '<i class="tab-spinner" aria-hidden="true"></i>' : ''}
    <span class="tab-close" role="button" aria-label="Close tab" title="Close tab" data-action="close-tab" data-id="${tab.id}">×</span>
  </button>`;
}

function renderTabs() {
  $('#tabs').innerHTML = app.tabs.map(tabHTML).join('');
}

function quickTile(l) {
  const host = Core.hostOf(l.url);
  return `<div class="ntp-tile">
    <button type="button" class="ntp-open" data-action="open-url" data-url="${esc(l.url)}" data-title="${esc(l.title)}">
      <span class="ntp-fav" style="--c:${favColor(host)}">${esc(firstLetter(host))}</span>
      <span class="ntp-name">${esc(l.title)}</span>
    </button>
    <button type="button" class="ntp-remove" data-action="remove-quick" data-id="${esc(l.id)}" aria-label="Remove ${esc(l.title)}" title="Remove">×</button>
  </div>`;
}

function newTabMarkup() {
  const tab = activeTab();
  return `<div class="ntp-logo"><i aria-hidden="true">✦</i>Orbit</div>
  <form class="ntp-search" id="ntpForm" role="search">
    <span aria-hidden="true">⌕</span>
    <input id="ntpInput" autocomplete="off" spellcheck="false" placeholder="Search with ${esc(engine().name)} or type a URL" aria-label="Search or type a URL">
  </form>
  <div class="ntp-grid">${app.quickLinks.map(quickTile).join('')}
    <button type="button" class="ntp-tile add" data-action="add-quick" title="Add a site"><span class="ntp-fav" aria-hidden="true">＋</span><span class="ntp-name">Add site</span></button>
  </div>
  ${tab.isPrivate ? '<p class="ntp-note">Private tab · pages you open here are not saved to history.</p>' : ''}`;
}

function pageMarkup(tab) {
  if (tab.isSearch && tab.query) {
    return `<div class="page-state">
      <span class="page-icon" aria-hidden="true">⌕</span>
      <h1>Results for “${esc(tab.query)}”</h1>
      <p>${desktopRuntime ? 'Results are loading in this tab.' : `Orbit sent this search to ${esc(engine().name)}. The web preview shows this state; use the button below or the desktop app for live results.`}</p>
      <p class="page-url">${esc(tab.url)}</p>
      <div class="page-actions">
        <a class="btn primary" href="${esc(tab.url)}" target="_blank" rel="noopener">Open results ↗</a>
        <button class="btn" type="button" data-action="new-tab">New tab</button>
      </div>
    </div>`;
  }
  return `<div class="page-state">
    <span class="page-icon" aria-hidden="true">↗</span>
    <h1>${esc(tab.title || Core.hostOf(tab.url) || 'Page')}</h1>
    <p class="page-url">${esc(tab.url)}</p>
    <p>${desktopRuntime ? 'The live site is loading in this tab, inside an isolated view.' : 'This is the web preview. Start the desktop app with <code>npm start</code> to load live pages in an isolated view.'}</p>
    <div class="page-actions"><button class="btn" type="button" data-action="go-newtab">← New tab</button></div>
  </div>`;
}

function historyMarkup() {
  const rows = app.history;
  const head = `<div class="view-head"><div><h1>History</h1><p class="view-sub">${rows.length} ${rows.length === 1 ? 'page' : 'pages'} on this device. Private tabs are never saved here.</p></div>
    <button class="btn" type="button" data-action="clear-history"${rows.length ? '' : ' disabled'}>Clear history</button></div>`;
  if (!rows.length) return head + '<div class="empty"><b>No history yet</b>Pages you open in normal tabs will show up here.</div>';
  return head + `<div class="rows">${rows.map(h => {
    const host = h.host || Core.hostOf(h.url);
    return `<div class="row">
      <button class="row-main" type="button" data-action="open-url" data-url="${esc(h.url)}" data-title="${esc(h.title || '')}">
        <span class="row-fav" style="--c:${favColor(host)}">${esc(firstLetter(host))}</span>
        <span class="row-text"><strong>${esc(h.title || host)}</strong><small>${esc(h.url)}</small></span>
      </button>
      <span class="row-time">${esc(Core.timeAgo(h.ts))}</span>
      <button class="row-x" type="button" data-action="delete-history" data-id="${esc(h.id)}" aria-label="Remove from history" title="Remove">×</button>
    </div>`;
  }).join('')}</div>`;
}

function bookmarksMarkup() {
  const rows = app.bookmarks;
  const head = `<div class="view-head"><div><h1>Bookmarks</h1><p class="view-sub">${rows.length} ${rows.length === 1 ? 'page' : 'pages'} saved. Press ${MOD}+D on a page to add or remove it.</p></div></div>`;
  if (!rows.length) return head + `<div class="empty"><b>No bookmarks yet</b>Open a page and press ${MOD}+D, or use the star in the toolbar.</div>`;
  return head + `<div class="rows">${rows.map(b => {
    const host = Core.hostOf(b.url);
    return `<div class="row">
      <button class="row-main" type="button" data-action="open-url" data-url="${esc(b.url)}" data-title="${esc(b.title || '')}">
        <span class="row-fav" style="--c:${favColor(host)}">${esc(firstLetter(host))}</span>
        <span class="row-text"><strong>${esc(b.title || host)}</strong><small>${esc(b.url)}</small></span>
      </button>
      <button class="row-x" type="button" data-action="delete-bookmark" data-id="${esc(b.id)}" aria-label="Remove bookmark" title="Remove">×</button>
    </div>`;
  }).join('')}</div>`;
}

function switchRow(action, checked, title, desc) {
  return `<button class="switch-row" type="button" role="switch" aria-checked="${checked}" data-action="${action}"><span><strong>${esc(title)}</strong><small>${esc(desc)}</small></span><i class="switch" aria-hidden="true"></i></button>`;
}

function engineOptions() {
  const opts = Object.entries(BUILTIN_ENGINES).map(([id, e]) => `<option value="${esc(id)}"${id === app.settings.engine ? ' selected' : ''}>${esc(e.name)}</option>`);
  for (const e of app.customEngines) opts.push(`<option value="${esc(e.id)}"${e.id === app.settings.engine ? ' selected' : ''}>${esc(e.name)} (imported)</option>`);
  return opts.join('');
}

function settingsMarkup() {
  const set = app.settings;
  const customRows = app.customEngines.map(e =>
    `<div class="row"><span class="row-fav" style="--c:${favColor(Core.hostOf(e.template))}">${esc(firstLetter(e.name))}</span>
      <span class="row-text"><strong>${esc(e.name)}</strong><small>${esc(e.template)}</small></span>
      <button class="row-x" type="button" data-action="remove-engine" data-id="${esc(e.id)}" aria-label="Remove ${esc(e.name)}" title="Remove engine">×</button></div>`
  ).join('');
  return `<div class="settings-wrap">
    <div class="view-head"><div><h1>Settings</h1><p class="view-sub">Everything here stays on this device.</p></div></div>
    <section class="section"><h2>Search engine</h2>
      <label class="field"><span>Default search engine</span><select id="engineSelect">${engineOptions()}</select></label>
      ${customRows ? `<div class="rows" style="margin-bottom:8px">${customRows}</div>` : ''}
      <button class="btn" type="button" data-action="import-engine">＋ Import search engine</button>
      <p class="hint">Import from an OpenSearch XML address, or enter a search address that contains <code>%s</code>. Example: <code>https://example.com/search?q=%s</code></p>
    </section>
    <section class="section"><h2>Appearance</h2>
      <div class="theme-row">${ACCENTS.map(a => `<button class="theme-chip${a.id === set.accent ? ' active' : ''}" type="button" data-action="set-accent" data-id="${a.id}" aria-pressed="${a.id === set.accent}"><i style="--c:${a.accent}"></i>${esc(a.name)}</button>`).join('')}</div>
      <div class="wp-block">
        <span class="wp-label">Start page wallpaper</span>
        <div class="wp-grid">${WALLPAPERS.map(w => `<button class="wp-swatch${w.id === (set.wallpaper || 'none') ? ' active' : ''}" type="button" data-action="set-wallpaper" data-id="${esc(w.id)}" aria-pressed="${w.id === (set.wallpaper || 'none')}" title="${esc(w.name)}"><span class="wp-preview wp-${esc(w.id)}" aria-hidden="true"></span><span>${esc(w.name)}</span></button>`).join('')}</div>
      </div>
    </section>
    <section class="section"><h2>Privacy &amp; shields</h2>
      ${switchRow('toggle-shields', set.shields, 'Block trackers & ads', 'Cancel requests to known ad and analytics hosts (desktop app).')}
      ${switchRow('toggle-https', set.httpsOnly, 'HTTPS only', 'Typed http:// addresses upgrade to https:// before loading.')}
      <div class="stack" style="margin-top:8px">
        <button class="btn" type="button" data-action="new-private"><span aria-hidden="true">◐</span> Open a private tab</button>
        <button class="btn" type="button" data-action="clear-data">Clear browsing data</button>
      </div>
      <p class="hint">Camera, microphone, location and notification requests are denied by default in the desktop app. Private tabs are not written to history and are not restored.</p>
    </section>
    <section class="section"><h2>Extensions</h2>
      <div class="stack">
        <button class="btn" type="button" data-action="open-extensions">Manage extensions</button>
        <button class="btn" type="button" data-action="open-store">Open Chrome Web Store</button>
      </div>
      <p class="hint">Orbit loads unpacked Chrome extensions in the desktop app. Chrome Web Store does not allow direct installs from other browsers: download the extension folder (or unzip it), then load it as unpacked.</p>
    </section>
    <section class="section"><h2>About</h2>
      <p class="hint">Orbit is a small personal browser by <a href="https://github.com/Sp20078" target="_blank" rel="noopener">Sp20078</a>. <a href="https://github.com/Sp20078/Personal-browser" target="_blank" rel="noopener">Source on GitHub ↗</a></p>
      <p class="meta-line">Local data ${esc(Core.formatBytes(storageBytes()))} · ${app.history.length} history · ${app.bookmarks.length} saved · ${app.tabs.length} ${app.tabs.length === 1 ? 'tab' : 'tabs'}</p>
    </section>
  </div>`;
}

function renderMain() {
  const main = $('#mainContent');
  main.style.zoom = app.view === 'page' && !desktopRuntime ? String(activeTab().zoom || 1) : '';
  if (app.view === 'page') { main.className = 'page page-view'; main.innerHTML = pageMarkup(activeTab()); }
  else if (app.view === 'history') { main.className = 'page view'; main.innerHTML = historyMarkup(); }
  else if (app.view === 'bookmarks') { main.className = 'page view'; main.innerHTML = bookmarksMarkup(); }
  else if (app.view === 'memory') { main.className = 'page view'; main.innerHTML = renderMemoryView(); memoryAfterRender(); }
  else if (app.view === 'settings') { main.className = 'page view'; main.innerHTML = settingsMarkup(); }
  else { main.className = 'page newtab wp-' + (app.settings.wallpaper || 'none'); main.innerHTML = newTabMarkup(); }
}

function updateChrome() {
  const tab = activeTab();
  const onPage = app.view === 'page' && Boolean(tab.url);
  const icon = $('#siteIcon');
  const host = onPage ? Core.hostOf(tab.url) : '';
  if (onPage) {
    icon.className = 'site-icon has-site';
    icon.textContent = tab.isPrivate ? '◐' : firstLetter(host);
    icon.style.setProperty('--c', tab.isPrivate ? '#8b90a3' : favColor(host));
  } else {
    icon.className = 'site-icon';
    icon.textContent = '⌕';
    icon.style.removeProperty('--c');
  }
  omnibox.placeholder = `Search with ${engine().name} or type a URL`;
  const star = $('#bookmarkButton');
  const marked = Boolean(tab.url) && isBookmarked(tab.url);
  star.textContent = marked ? '★' : '☆';
  star.classList.toggle('on', marked);
  star.setAttribute('aria-pressed', String(marked));
  const total = app.shieldStats.total || 0;
  const badge = $('#shieldBadge');
  badge.hidden = total === 0;
  badge.textContent = total > 99 ? '99+' : String(total);
  $('#shieldsButton').classList.toggle('on', app.settings.shields);
  $('#shieldsButton').setAttribute('aria-expanded', String(openPopoverName === 'shields'));
  $('#extensionsButton').setAttribute('aria-expanded', String(openPopoverName === 'extensions'));
  $('#menuButton').setAttribute('aria-expanded', String(openPopoverName === 'menu'));
  const back = $('#backButton'), fwd = $('#forwardButton');
  back.disabled = desktopRuntime ? !(tab.url && tab.canGoBack) : !(tab.back && tab.back.length);
  fwd.disabled = desktopRuntime ? !(tab.url && tab.canGoForward) : !(tab.forward && tab.forward.length);
  $('#clearInput').style.display = omnibox.value ? 'grid' : 'none';
  $('#loadBar').classList.toggle('active', Boolean(tab.loading));
}

/* ---------- popovers ---------- */
function openPopover(name) {
  if (openPopoverName === name) { closePopover(); return; }
  openPopoverName = name;
  closeSuggestions();
  renderPopover();
  updateChrome();
  if (name === 'extensions' && desktopRuntime) {
    window.orbit.listExtensions().then(list => {
      app.extensions = Array.isArray(list) ? list : [];
      if (openPopoverName === 'extensions') renderExtensionsPanel();
    }).catch(() => {});
  }
}

function closePopover() {
  if (!openPopoverName) return;
  openPopoverName = '';
  for (const id of ['shieldsPanel', 'extensionsPanel', 'menuPanel']) $('#' + id).hidden = true;
  updateChrome();
}

function renderPopover() {
  $('#shieldsPanel').hidden = openPopoverName !== 'shields';
  $('#extensionsPanel').hidden = openPopoverName !== 'extensions';
  $('#menuPanel').hidden = openPopoverName !== 'menu';
  if (openPopoverName === 'shields') renderShieldsPanel();
  else if (openPopoverName === 'extensions') renderExtensionsPanel();
  else if (openPopoverName === 'menu') renderMenuPanel();
}

function renderShieldsPanel() {
  const tab = activeTab();
  const host = tab.url ? Core.hostOf(tab.url) : '';
  const siteCount = host ? (app.shieldStats.bySite[host] || 0) : 0;
  $('#shieldsPanel').innerHTML = `<div class="pop-head">
      <span class="pop-mark" aria-hidden="true">⬡</span>
      <div><strong>Orbit Shields</strong><small>${host ? esc(host) : 'No site open'}</small></div>
      <button class="icon-close" type="button" data-action="close-popover" aria-label="Close shields">×</button>
    </div>
    <div class="stat"><b>${siteCount}</b><span>trackers &amp; ads blocked on this site</span><small>${app.shieldStats.total || 0} blocked this session</small></div>
    ${switchRow('toggle-shields', app.settings.shields, 'Block trackers & ads', 'Stop requests to known ad and analytics hosts.')}
    ${switchRow('toggle-https', app.settings.httpsOnly, 'HTTPS only', 'Upgrade typed http:// links to https://.')}
    ${host && tab.url ? `<button class="btn" type="button" data-action="forget-site" data-host="${esc(host)}">Forget this site</button>` : ''}
    <p class="pop-note">${desktopRuntime ? 'Camera, mic and location are denied by default.' : 'Tracker blocking runs in the desktop app. Here the switches save your choice; no requests are blocked.'}</p>`;
}

function renderExtensionsPanel() {
  const list = app.extensions || [];
  const rows = list.map(e => `<div class="ext-row">
      <span class="ext-mark" aria-hidden="true">${esc(firstLetter(e.name))}</span>
      <div><strong>${esc(e.name || 'Extension')}</strong><small>v${esc(e.version || '?')} · ${esc(e.description || e.id || '')}</small></div>
      <button class="row-x" type="button" data-action="reload-extension" data-id="${esc(e.id || '')}" aria-label="Reload ${esc(e.name || 'extension')}" title="Reload">↻</button>
      <button class="row-x" type="button" data-action="remove-extension" data-id="${esc(e.id || '')}" aria-label="Remove ${esc(e.name || 'extension')}" title="Remove">×</button>
    </div>`).join('');
  $('#extensionsPanel').innerHTML = `<div class="pop-title"><span>Extensions</span><button class="icon-close" type="button" data-action="close-popover" aria-label="Close extensions">×</button></div>
    ${rows || '<p class="pop-note">No extensions loaded.</p>'}
    <button class="btn block" type="button" data-action="load-extension"${desktopRuntime ? '' : ' disabled'}>Load unpacked extension</button>
    <button class="btn block" type="button" data-action="open-store">Open Chrome Web Store</button>
    <p class="pop-note">${desktopRuntime ? 'Chrome Web Store blocks direct installs outside Chrome. Download the extension folder (or unzip it) and load it here.' : 'Loading extensions works in the desktop app (npm start). The Chrome Web Store link opens in a new tab.'}</p>`;
}

function renderMenuPanel() {
  const zoom = Math.round((activeTab().zoom || 1) * 100);
  $('#menuPanel').innerHTML = `<button class="menu-item" type="button" data-action="new-tab"><span>＋</span>New tab<kbd>${MOD}+T</kbd></button>
    <button class="menu-item" type="button" data-action="duplicate-tab"><span>⧉</span>Duplicate tab</button>
    <button class="menu-item" type="button" data-action="new-private"><span>◐</span>New private tab<kbd>${MOD}+⇧+P</kbd></button>
    <button class="menu-item" type="button" data-action="reopen-closed"><span>↺</span>Reopen closed tab<kbd>${MOD}+⇧+T</kbd></button>
    <div class="menu-sep"></div>
    <button class="menu-item" type="button" data-action="show-view" data-view="history"><span>◷</span>History</button>
    <button class="menu-item" type="button" data-action="show-view" data-view="bookmarks"><span>★</span>Bookmarks</button>
    <button class="menu-item" type="button" data-action="show-view" data-view="memory"><span>▤</span>Memory</button>
    <button class="menu-item" type="button" data-action="find"><span>⌕</span>Find in page<kbd>${MOD}+F</kbd></button>
    <div class="menu-sep"></div>
    <div class="zoom-row"><span>Zoom</span><button class="mini" type="button" data-action="zoom-out" aria-label="Zoom out">−</button><button class="btn" type="button" data-action="zoom-reset" id="zoomLabel" title="Reset zoom" style="padding:3px 8px;min-width:52px">${zoom}%</button><button class="mini" type="button" data-action="zoom-in" aria-label="Zoom in">+</button></div>
    <div class="menu-sep"></div>
    <button class="menu-item" type="button" data-action="show-view" data-view="settings"><span>⚙</span>Settings</button>`;
}
