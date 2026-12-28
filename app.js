/* Orbit — a small personal browser. UI logic for the web preview and the Electron runtime. */
const Core = window.OrbitCore;
const $ = (s, c = document) => c.querySelector(s);
const desktopRuntime = Boolean(window.orbit);
const STORE_KEY = 'orbit:v3';
const MOD = /mac/i.test(navigator.platform || '') ? '⌘' : 'Ctrl';
const CHROME_STORE = 'https://chromewebstore.google.com/';

const BUILTIN_ENGINES = {
  duckduckgo: { name: 'DuckDuckGo', base: 'https://duckduckgo.com/?q=' },
  brave: { name: 'Brave Search', base: 'https://search.brave.com/search?q=' },
  startpage: { name: 'Startpage', base: 'https://www.startpage.com/sp/search?query=' },
  google: { name: 'Google', base: 'https://www.google.com/search?q=' },
  bing: { name: 'Bing', base: 'https://www.bing.com/search?q=' },
};
const ACCENTS = [
  { id: 'violet', name: 'Violet', accent: '#8b7cf6', soft: 'rgba(139,124,246,.16)', glow: 'rgba(139,124,246,.35)' },
  { id: 'orange', name: 'Orange', accent: '#fb7d3a', soft: 'rgba(251,125,58,.16)', glow: 'rgba(251,125,58,.35)' },
  { id: 'teal', name: 'Teal', accent: '#2dd4bf', soft: 'rgba(45,212,191,.15)', glow: 'rgba(45,212,191,.32)' },
  { id: 'blue', name: 'Blue', accent: '#60a5fa', soft: 'rgba(96,165,250,.16)', glow: 'rgba(96,165,250,.34)' },
];
const FAV_COLORS = ['#8b7cf6', '#2dd4bf', '#fb923c', '#f472b6', '#60a5fa', '#facc15'];
const WALLPAPERS = [
  { id: 'aurora', name: 'Aurora' },
  { id: 'midnight', name: 'Midnight' },
  { id: 'sunset', name: 'Sunset' },
  { id: 'ocean', name: 'Ocean' },
  { id: 'forest', name: 'Forest' },
  { id: 'ember', name: 'Ember' },
  { id: 'violet', name: 'Violet haze' },
  { id: 'slate', name: 'Slate' },
  { id: 'none', name: 'None' },
];
const DEFAULT_QUICK = [
  { id: 'q1', title: 'GitHub', url: 'https://github.com' },
  { id: 'q2', title: 'YouTube', url: 'https://www.youtube.com' },
  { id: 'q3', title: 'Wikipedia', url: 'https://www.wikipedia.org' },
  { id: 'q4', title: 'Reddit', url: 'https://www.reddit.com' },
];

let idSeq = 0;
const uid = () => 'id' + Date.now().toString(36) + (++idSeq).toString(36);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- state ---------- */
function freshState() {
  return {
    settings: { engine: 'duckduckgo', accent: 'violet', shields: true, httpsOnly: true, wallpaper: 'aurora' },
    customEngines: [],
    quickLinks: DEFAULT_QUICK.map(l => ({ ...l })),
    history: [], bookmarks: [],
    tabs: [{ id: 1, title: 'New tab', url: '', query: null, isSearch: false, zoom: 1, isPrivate: false, pinned: false }],
    activeTabId: 1, nextTab: 2,
  };
}

function loadSaved() {
  const base = freshState();
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch { raw = null; }
  if (!raw || typeof raw !== 'object') return base;
  const s = { ...base, ...raw, settings: { ...base.settings, ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {}) } };
  s.customEngines = (Array.isArray(raw.customEngines) ? raw.customEngines : [])
    .filter(e => e && typeof e.id === 'string' && typeof e.name === 'string' && typeof e.template === 'string' && /^https?:\/\//i.test(e.template) && e.template.includes('%s'))
    .map(e => ({ id: e.id, name: e.name.slice(0, 32), template: e.template }));
  if (!BUILTIN_ENGINES[s.settings.engine] && !s.customEngines.some(e => e.id === s.settings.engine)) s.settings.engine = 'duckduckgo';
  if (!ACCENTS.some(a => a.id === s.settings.accent)) s.settings.accent = 'violet';
  if (!WALLPAPERS.some(w => w.id === s.settings.wallpaper)) s.settings.wallpaper = 'aurora';
  s.settings.shields = s.settings.shields !== false;
  s.settings.httpsOnly = s.settings.httpsOnly !== false;
  s.quickLinks = Array.isArray(raw.quickLinks) && raw.quickLinks.length
    ? raw.quickLinks.filter(l => l && typeof l.url === 'string' && /^https?:\/\//i.test(l.url)).map(l => ({ id: typeof l.id === 'string' ? l.id : uid(), title: String(l.title || Core.hostOf(l.url) || l.url).slice(0, 28), url: l.url }))
    : base.quickLinks;
  s.history = Array.isArray(raw.history) ? raw.history.filter(h => h && typeof h.url === 'string' && h.url).slice(0, 200) : [];
  s.bookmarks = Array.isArray(raw.bookmarks) ? raw.bookmarks.filter(b => b && typeof b.url === 'string' && b.url) : [];
  const tabs = [];
  let maxTab = 1;
  for (const t of Array.isArray(raw.tabs) ? raw.tabs : []) {
    if (!t || !Number.isInteger(t.id) || t.id < 1 || typeof t.title !== 'string') continue;
    tabs.push({
      id: t.id, title: t.title, url: typeof t.url === 'string' ? t.url : '', isPrivate: false, pinned: false,
      zoom: Number.isFinite(t.zoom) ? Core.clamp(t.zoom, 0.5, 2.5) : 1,
      query: typeof t.query === 'string' ? t.query : null, isSearch: Boolean(t.isSearch),
    });
    maxTab = Math.max(maxTab, t.id);
  }
  s.tabs = tabs.length ? tabs : base.tabs;
  s.activeTabId = s.tabs.some(t => t.id === raw.activeTabId) ? raw.activeTabId : s.tabs[0].id;
  s.nextTab = Math.max(maxTab + 1, Number.isInteger(raw.nextTab) ? raw.nextTab : 2);
  return s;
}

const app = loadSaved();
app.closedTabs = [];
app.view = 'newtab';
app.shieldStats = { total: 0, bySite: {} };
app.extensions = [];
app.findOpen = false;
app.historyQuery = '';
let openPopoverName = '';
let sugItems = [];
let sugIndex = -1;
let findLastText = '';
for (const t of app.tabs) { t.live = false; t.loading = false; t.canGoBack = false; t.canGoForward = false; t.back = []; t.forward = []; }

function save() {
  const data = {
    settings: app.settings, customEngines: app.customEngines, quickLinks: app.quickLinks,
    history: app.history.slice(0, 200), bookmarks: app.bookmarks,
    tabs: app.tabs.filter(t => !t.isPrivate).map(t => ({ id: t.id, title: t.title, url: t.url, query: t.query, isSearch: t.isSearch, zoom: t.zoom })),
    activeTabId: app.activeTabId, nextTab: app.nextTab,
  };
  try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch { /* storage is full or blocked */ }
}

/* ---------- helpers ---------- */
const activeTab = () => app.tabs.find(t => t.id === app.activeTabId) || app.tabs[0];
const engine = () => BUILTIN_ENGINES[app.settings.engine] || app.customEngines.find(e => e.id === app.settings.engine) || BUILTIN_ENGINES.duckduckgo;
const engineBase = e => e.base || e.template;
const isBookmarked = url => Boolean(url) && app.bookmarks.some(b => b.url === url);
const favColor = host => {
  let n = 0;
  for (const ch of String(host || '')) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return FAV_COLORS[n % FAV_COLORS.length];
};
const firstLetter = text => String(text || '?').trim().charAt(0).toUpperCase() || '?';

function storageBytes() {
  try {
    let bytes = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      bytes += (k.length + (localStorage.getItem(k) || '').length) * 2;
    }
    return bytes;
  } catch { return 0; }
}

function toast(message, action) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  if (action && action.label && typeof action.onClick === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = action.label;
    btn.addEventListener('click', ev => {
      if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
      clearTimeout(window.toastTimer);
      el.classList.remove('show');
      action.onClick();
    });
    el.appendChild(btn);
  }
  el.classList.add('show');
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => el.classList.remove('show'), action && Number.isFinite(action.duration) ? action.duration : 2300);
}

function applyAccent() {
  const a = ACCENTS.find(x => x.id === app.settings.accent) || ACCENTS[0];
  const root = document.documentElement.style;
  root.setProperty('--accent', a.accent);
  root.setProperty('--accent-soft', a.soft);
  root.setProperty('--glow', a.glow);
}

/* ---------- tabs ---------- */
function makeTab(partial = {}) {
  const id = app.nextTab++;
  return {
    id, title: 'New tab', url: '', isPrivate: false, zoom: 1, query: null, isSearch: false,
    live: false, loading: false, canGoBack: false, canGoForward: false, back: [], forward: [], ...partial,
  };
}

function selectTab(id) {
  const tab = app.tabs.find(t => t.id === id);
  if (!tab) return;
  app.activeTabId = id;
  app.view = tab.url ? 'page' : 'newtab';
  if (desktopRuntime) {
    window.orbit.activate(id).catch(() => {});
    if (tab.url && !tab.live) {
      tab.live = true;
      window.orbit.navigate({ id, url: tab.url });
      if (!tab.isPrivate) recordHistory(tab);
    }
  }
  closePopover(); closeSuggestions();
  render();
}

function addTab(opts = {}) {
  const tab = makeTab(opts);
  app.tabs.push(tab);
  selectTab(tab.id);
  if (tab.isPrivate) toast('Private tab opened — history is off for this tab');
  else if (!opts.silent) { toast('New tab'); omnibox.focus(); }
  return tab;
}

function openInNewTab(url, title) {
  const tab = makeTab({ url, title: title || Core.hostOf(url) || url });
  app.tabs.push(tab);
  selectTab(tab.id);
  return tab;
}

function closeTab(id) {
  const index = app.tabs.findIndex(t => t.id === id);
  if (index < 0) return;
  const tab = app.tabs[index];
  if (app.tabs.length === 1) {
    if (desktopRuntime) window.orbit.home(tab.id).catch(() => {});
    Object.assign(tab, { title: 'New tab', url: '', query: null, isSearch: false, live: false, back: [], forward: [], loading: false });
    selectTab(tab.id);
    return;
  }
  app.tabs.splice(index, 1);
  if (desktopRuntime) window.orbit.close(tab.id).catch(() => {});
  if (!tab.isPrivate) {
    app.closedTabs.push({ title: tab.title, url: tab.url, query: tab.query, isSearch: tab.isSearch, zoom: tab.zoom || 1 });
    if (app.closedTabs.length > 10) app.closedTabs.shift();
  }
  if (app.activeTabId === id) selectTab(app.tabs[Math.min(index, app.tabs.length - 1)].id);
  else render();
}

function reopenClosedTab() {
  const entry = app.closedTabs.pop();
  if (!entry) { toast('No closed tab to reopen'); return; }
  const tab = makeTab({ title: entry.title || 'New tab', url: entry.url || '', query: entry.query || null, isSearch: Boolean(entry.isSearch), zoom: Number.isFinite(entry.zoom) ? entry.zoom : 1 });
  app.tabs.push(tab);
  selectTab(tab.id);
  toast('Reopened closed tab');
}

function duplicateTab() {
  const tab = activeTab();
  if (!tab || !tab.url) { toast('Open a page first to duplicate the tab'); return; }
  const index = app.tabs.findIndex(t => t.id === tab.id);
  const copy = makeTab({
    title: tab.title || Core.hostOf(tab.url) || tab.url,
    url: tab.url,
    query: tab.query || null,
    isSearch: Boolean(tab.isSearch),
    isPrivate: Boolean(tab.isPrivate),
    zoom: tab.zoom || 1,
  });
  app.tabs.splice(index + 1, 0, copy);
  selectTab(copy.id);
  toast(tab.isPrivate ? 'Private tab duplicated' : 'Tab duplicated');
}

function cycleTab(dir) {
  if (app.tabs.length < 2) return;
  const i = app.tabs.findIndex(t => t.id === app.activeTabId);
  selectTab(app.tabs[(i + dir + app.tabs.length) % app.tabs.length].id);
}

/* ---------- navigation + history ---------- */
function recordHistory(tab) {
  if (!tab.url || tab.isPrivate) return;
  const title = tab.title || Core.hostOf(tab.url) || tab.url;
  const last = app.history[0];
  if (last && last.url === tab.url) { last.title = title; last.ts = Date.now(); return; }
  app.history.unshift({ id: uid(), title, url: tab.url, host: Core.hostOf(tab.url), ts: Date.now() });
  if (app.history.length > 200) app.history.length = 200;
}

function updateHistoryTitle(tab) {
  if (tab.isPrivate || !tab.url || !tab.title) return;
  const i = app.history.findIndex(h => h.url === tab.url);
  if (i >= 0) app.history[i].title = tab.title;
}

const snapshot = tab => ({ url: tab.url, title: tab.title, query: tab.query, isSearch: tab.isSearch });
function pushBack(tab) {
  if (tab.url) {
    tab.back = tab.back || [];
    tab.back.push(snapshot(tab));
    if (tab.back.length > 50) tab.back.shift();
  }
  tab.forward = [];
}

function openUrl(url, title) {
  if (!/^https?:\/\//i.test(url || '')) return;
  const tab = activeTab();
  pushBack(tab);
  tab.url = url;
  tab.title = title || Core.hostOf(url) || url;
  tab.query = null;
  tab.isSearch = false;
  tab.live = true;
  tab.loading = desktopRuntime;
  app.view = 'page';
  omnibox.value = url;
  if (!tab.isPrivate) recordHistory(tab);
  closePopover(); closeSuggestions();
  render();
  if (desktopRuntime) {
    window.orbit.activate(tab.id).catch(() => {});
    window.orbit.navigate({ id: tab.id, url });
  }
}

function navigate(rawValue) {
  const clean = String(rawValue || '').trim();
  if (!clean) return;
  const res = Core.resolveInput(clean, engineBase(engine()), { httpsOnly: app.settings.httpsOnly });
  if (!res) { toast('That address does not look right'); return; }
  const tab = activeTab();
  const upgraded = app.settings.httpsOnly && /^http:\/\//i.test(clean);
  pushBack(tab);
  tab.url = res.url;
  tab.title = res.title;
  tab.query = res.isUrl ? null : res.query;
  tab.isSearch = !res.isUrl;
  tab.live = true;
  tab.loading = desktopRuntime;
  app.view = 'page';
  omnibox.value = res.url;
  if (!tab.isPrivate) recordHistory(tab);
  closePopover(); closeSuggestions();
  render();
  if (desktopRuntime) {
    window.orbit.activate(tab.id).catch(() => {});
    window.orbit.navigate({ id: tab.id, url: res.url });
  }
  if (upgraded) toast('Upgraded to HTTPS');
}

function applySnapshot(tab, snap) {
  Object.assign(tab, snap);
  tab.live = false;
  app.view = tab.url ? 'page' : 'newtab';
  omnibox.value = tab.url || '';
  if (desktopRuntime && tab.url) {
    tab.live = true;
    window.orbit.activate(tab.id).catch(() => {});
    window.orbit.navigate({ id: tab.id, url: tab.url });
  }
  render();
}

function goBack() {
  const tab = activeTab();
  if (desktopRuntime && tab.url && tab.live) { window.orbit.back(tab.id).catch(() => {}); return; }
  if (tab.back && tab.back.length) {
    tab.forward = tab.forward || [];
    tab.forward.push(snapshot(tab));
    applySnapshot(tab, tab.back.pop());
  } else toast('No previous page in this tab');
}

function goForward() {
  const tab = activeTab();
  if (desktopRuntime && tab.url && tab.live) { window.orbit.forward(tab.id).catch(() => {}); return; }
  if (tab.forward && tab.forward.length) {
    tab.back = tab.back || [];
    tab.back.push(snapshot(tab));
    applySnapshot(tab, tab.forward.pop());
  } else toast('No next page in this tab');
}

function reloadPage() {
  const tab = activeTab();
  if (app.view !== 'page' || !tab.url) { toast('Reload works on a page'); return; }
  if (desktopRuntime && tab.live) window.orbit.reload(tab.id).catch(() => {});
  toast('Page refreshed');
}

function goNewTab() {
  const tab = activeTab();
  pushBack(tab);
  Object.assign(tab, { url: '', title: 'New tab', query: null, isSearch: false, live: false, loading: false });
  app.view = 'newtab';
  omnibox.value = '';
  closePopover(); closeSuggestions();
  if (desktopRuntime) window.orbit.home(tab.id).catch(() => {});
  render();
  omnibox.focus();
}

function toggleBookmark() {
  const tab = activeTab();
  if (!tab.url) { toast('Open a page first to bookmark it'); return; }
  const i = app.bookmarks.findIndex(b => b.url === tab.url);
  if (i >= 0) { app.bookmarks.splice(i, 1); toast('Bookmark removed'); }
  else {
    app.bookmarks.unshift({ id: uid(), title: tab.title || Core.hostOf(tab.url) || tab.url, url: tab.url, ts: Date.now() });
    toast('Bookmarked');
  }
  render();
}

function showView(name) {
  if (!['newtab', 'history', 'bookmarks', 'settings', 'memory'].includes(name)) return;
  app.view = name;
  closePopover(); closeSuggestions();
  render();
}

/* ---------- omnibox suggestions ---------- */
function showSuggestions() {
  const q = omnibox.value.trim();
  const items = [];
  const seen = new Set();
  const add = item => {
    if (items.length >= 8 || !item.url || seen.has(item.url)) return;
    seen.add(item.url);
    items.push(item);
  };
  if (!q) {
    app.bookmarks.slice(0, 3).forEach(b => add({ icon: '★', label: b.title || Core.hostOf(b.url), hint: Core.hostOf(b.url), url: b.url, title: b.title }));
    app.history.slice(0, 6).forEach(h => add({ icon: '◷', label: h.title || Core.hostOf(h.url), hint: h.host || Core.hostOf(h.url), url: h.url, title: h.title }));
    app.quickLinks.slice(0, 4).forEach(l => add({ icon: '▸', label: l.title, hint: Core.hostOf(l.url), url: l.url, title: l.title }));
  } else {
    const res = Core.resolveInput(q, engineBase(engine()), { httpsOnly: app.settings.httpsOnly });
    if (res) {
      items.push(res.isUrl
        ? { icon: '↗', label: `Open ${res.title}`, hint: res.url, primary: true, url: res.url, title: res.title }
        : { icon: '⌕', label: `Search ${engine().name} for “${q}”`, hint: 'Search the web', primary: true, search: q });
    }
    const ql = q.toLowerCase();
    [...app.bookmarks.map(b => ({ ...b, icon: '★' })), ...app.quickLinks.map(l => ({ ...l, icon: '▸' })), ...app.history.map(h => ({ ...h, icon: '◷' }))]
      .forEach(e => {
        if (((e.title || '') + ' ' + e.url).toLowerCase().includes(ql)) add({ icon: e.icon, label: e.title || Core.hostOf(e.url), hint: Core.hostOf(e.url), url: e.url, title: e.title || Core.hostOf(e.url) });
      });
  }
  sugItems = items;
  sugIndex = -1;
  renderSuggestions();
  $('#suggestions').hidden = !items.length;
  omnibox.setAttribute('aria-expanded', String(Boolean(items.length)));
}

function renderSuggestions() {
  $('#suggestions').innerHTML = sugItems.map((it, i) =>
    `<button type="button" class="sug${i === sugIndex ? ' active' : ''}" role="option" aria-selected="${i === sugIndex}" data-sug="${i}">
      <span class="sug-icon" aria-hidden="true">${esc(it.icon || '✦')}</span>
      <span class="sug-text"><strong>${esc(it.label)}</strong><small>${esc(it.hint || '')}</small></span>${it.primary ? '<kbd>↵</kbd>' : ''}
    </button>`
  ).join('');
}

function closeSuggestions() {
  const box = $('#suggestions');
  if (!box || box.hidden) { sugItems = []; sugIndex = -1; return; }
  box.hidden = true;
  sugItems = [];
  sugIndex = -1;
  omnibox.setAttribute('aria-expanded', 'false');
}

function chooseSuggestion(i) {
  const it = sugItems[i];
  if (!it) { if (omnibox.value.trim()) navigate(omnibox.value); return; }
  if (it.search) { navigate(it.search); return; }
  if (it.url) { closeSuggestions(); openUrl(it.url, it.title); }
}

/* ---------- actions ---------- */
const ACTIONS = {
  'new-tab': () => { closePopover(); addTab(); },
  'duplicate-tab': () => { closePopover(); duplicateTab(); },
  'reopen-closed': () => { closePopover(); reopenClosedTab(); },
  'toggle-assistant': () => toggleAssistant(),
  'select-tab': d => selectTab(Number(d.id)),
  'close-tab': d => closeTab(Number(d.id)),
  'open-url': d => { closePopover(); openUrl(d.url, d.title); },
  'remove-quick': d => { app.quickLinks = app.quickLinks.filter(l => l.id !== d.id); render(); toast('Site removed'); },
  'add-quick': () => openQuickDialog(),
  'go-newtab': () => goNewTab(),
  'show-view': d => { closePopover(); showView(d.view); },
  'new-private': () => { closePopover(); addTab({ isPrivate: true, title: 'New private tab', silent: true }); },
  'set-accent': d => { const a = ACCENTS.find(x => x.id === d.id); if (!a) return; app.settings.accent = a.id; applyAccent(); render(); toast(`${a.name} theme`); },
  'set-wallpaper': d => { const w = WALLPAPERS.find(x => x.id === d.id); if (!w) return; app.settings.wallpaper = w.id; render(); toast(`Wallpaper: ${w.name}`); },
  'toggle-shields': () => { app.settings.shields = !app.settings.shields; if (desktopRuntime) window.orbit.setShields(app.settings.shields).catch(() => {}); render(); toast(app.settings.shields ? 'Shields are up' : 'Shields are off'); },
  'toggle-https': () => { app.settings.httpsOnly = !app.settings.httpsOnly; render(); toast(app.settings.httpsOnly ? 'HTTPS only is on' : 'HTTPS only is off'); },
  'forget-site': d => {
    if (!d.host) return;
    app.history = app.history.filter(h => h.host !== d.host);
    const tab = activeTab();
    if (desktopRuntime && tab.url) { try { window.orbit.forgetSite(new URL(tab.url).origin).catch(() => {}); } catch { /* ignore */ } }
    render();
    toast(`Forgot ${d.host}`);
  },
  'clear-data': () => confirmClearData(),
  'delete-history': d => { app.history = app.history.filter(h => h.id !== d.id); render(); toast('History entry removed'); },
  'clear-history': () => { if (!app.history.length) return; app.history = []; render(); toast('History cleared'); },
  'delete-bookmark': d => { app.bookmarks = app.bookmarks.filter(b => b.id !== d.id); render(); toast('Bookmark removed'); },
  'import-engine': () => openEngineDialog(),
  'remove-engine': d => {
    app.customEngines = app.customEngines.filter(e => e.id !== d.id);
    if (app.settings.engine === d.id) app.settings.engine = 'duckduckgo';
    render();
    toast('Search engine removed');
  },
  'open-store': () => { closePopover(); openInNewTab(CHROME_STORE, 'Chrome Web Store'); },
  'open-extensions': () => { closePopover(); showView('newtab'); openPopover('extensions'); },
  'load-extension': async () => {
    if (!desktopRuntime) { toast('Loading extensions works in the desktop app'); return; }
    try {
      const res = await window.orbit.loadExtension();
      if (res && res.cancelled) return;
      app.extensions = (res && Array.isArray(res.list)) ? res.list : app.extensions;
      if (res && res.error) toast('Could not load extension: ' + res.error);
      else toast('Extension loaded');
      renderExtensionsPanel();
    } catch { toast('Could not load extension'); }
  },
  'remove-extension': async d => {
    if (!desktopRuntime) return;
    try {
      const res = await window.orbit.removeExtension(d.id);
      app.extensions = (res && Array.isArray(res.list)) ? res.list : app.extensions.filter(e => e.id !== d.id);
      renderExtensionsPanel();
      toast('Extension removed');
    } catch { toast('Could not remove extension'); }
  },
  'reload-extension': async d => {
    if (!desktopRuntime) return;
    try {
      const res = await window.orbit.reloadExtension(d.id);
      app.extensions = (res && Array.isArray(res.list)) ? res.list : app.extensions;
      renderExtensionsPanel();
      if (res && res.error) toast('Could not reload extension: ' + res.error);
      else toast('Extension reloaded');
    } catch { toast('Could not reload extension'); }
  },
  'find': () => openFind(),
  'zoom-in': () => changeZoom(0.1),
  'zoom-out': () => changeZoom(-0.1),
  'zoom-reset': () => changeZoom(0),
  'close-popover': () => closePopover(),
  'close-dialog': () => closeDialog(),
};

function onDocumentClick(e) {
  if (e.target === $('#dialog')) { closeDialog(); return; }
  const inPopover = e.target.closest('.popover');
  const el = e.target.closest('[data-action]');
  if (!el) {
    if (openPopoverName && !inPopover && !e.target.closest('#shieldsButton, #extensionsButton, #menuButton')) closePopover();
    return;
  }
  const action = el.dataset.action;
  if (action === 'select-tab' && e.target.closest('.tab-close')) return;
  const fn = ACTIONS[action];
  if (!fn) return;
  e.preventDefault();
  fn(el.dataset, el);
}

function onKeydown(e) {
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (key === 'escape') {
    if (!$('#dialog').hidden) { closeDialog(); return; }
    if (openPopoverName) { closePopover(); return; }
    if (app.findOpen) { closeFind(); return; }
    if (!$('#suggestions').hidden) closeSuggestions();
    return;
  }
  if (mod && key === 'l') { e.preventDefault(); omnibox.focus(); omnibox.select(); return; }
  if (mod && key === 'f') { e.preventDefault(); openFind(); return; }
  if (!$('#dialog').hidden) return;
  if (mod && key === 't') { e.preventDefault(); if (e.shiftKey) reopenClosedTab(); else addTab(); return; }
  if (mod && key === 'w') { e.preventDefault(); closeTab(app.activeTabId); return; }
  if (mod && key === 'd') { e.preventDefault(); toggleBookmark(); return; }
  if ((mod && key === 'r') || e.key === 'F5') { e.preventDefault(); reloadPage(); return; }
  if (mod && e.shiftKey && key === 'p') { e.preventDefault(); ACTIONS['new-private'](); return; }
  if (mod && key === 'tab') { e.preventDefault(); cycleTab(e.shiftKey ? -1 : 1); return; }
  if (e.altKey && key === 'arrowleft') { e.preventDefault(); goBack(); return; }
  if (e.altKey && key === 'arrowright') { e.preventDefault(); goForward(); return; }
  if (mod && ['+', '=', '-', '_', '0'].includes(key)) {
    e.preventDefault();
    changeZoom(key === '0' ? 0 : (key === '-' || key === '_' ? -0.1 : 0.1));
    return;
  }
  const t = e.target;
  const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  if (!typing && key === '/') { e.preventDefault(); omnibox.focus(); omnibox.select(); }
}

/* ---------- wiring + start ---------- */
const omnibox = $('#omnibox');

function initEvents() {
  $('#searchForm').addEventListener('submit', e => {
    e.preventDefault();
    if (sugIndex >= 0 && sugItems[sugIndex]) { chooseSuggestion(sugIndex); return; }
    navigate(omnibox.value);
  });
  omnibox.addEventListener('focus', showSuggestions);
  omnibox.addEventListener('input', () => {
    $('#clearInput').style.display = omnibox.value ? 'grid' : 'none';
    showSuggestions();
  });
  omnibox.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!sugItems.length) return;
      e.preventDefault();
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      if (sugIndex === -1) sugIndex = dir === 1 ? 0 : sugItems.length - 1;
      else sugIndex = (sugIndex + dir + sugItems.length) % sugItems.length;
      renderSuggestions();
    } else if (e.key === 'Escape' && !$('#suggestions').hidden) {
      e.stopPropagation();
      closeSuggestions();
    }
  });
  omnibox.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== omnibox) closeSuggestions(); }, 130));
  $('#suggestions').addEventListener('mousedown', e => {
    const b = e.target.closest('[data-sug]');
    if (!b) return;
    e.preventDefault();
    chooseSuggestion(Number(b.dataset.sug));
  });
  $('#clearInput').addEventListener('click', () => {
    omnibox.value = '';
    $('#clearInput').style.display = 'none';
    omnibox.focus();
    showSuggestions();
  });
  $('#backButton').addEventListener('click', goBack);
  $('#forwardButton').addEventListener('click', goForward);
  $('#reloadButton').addEventListener('click', reloadPage);
  $('#homeButton').addEventListener('click', goNewTab);
  $('#bookmarkButton').addEventListener('click', toggleBookmark);
  $('#shieldsButton').addEventListener('click', () => openPopover('shields'));
  $('#extensionsButton').addEventListener('click', () => openPopover('extensions'));
  $('#menuButton').addEventListener('click', () => openPopover('menu'));
  $('#findInput').addEventListener('input', () => runFind());
  $('#findInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); runFind({ next: true, backwards: e.shiftKey }); }
  });
  $('#findPrev').addEventListener('click', () => runFind({ next: true, backwards: true }));
  $('#findNext').addEventListener('click', () => runFind({ next: true }));
  $('#findClose').addEventListener('click', closeFind);
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('submit', e => {
    if (e.target && e.target.id === 'ntpForm') {
      e.preventDefault();
      navigate($('#ntpInput').value);
    }
  });
  document.addEventListener('change', e => {
    if (e.target && e.target.id === 'engineSelect') {
      const id = e.target.value;
      if (!BUILTIN_ENGINES[id] && !app.customEngines.some(x => x.id === id)) return;
      app.settings.engine = id;
      render();
      toast(`Search engine: ${engine().name}`);
    }
  });
  document.addEventListener('keydown', onKeydown);
}

applyAccent();
initEvents();
if (desktopRuntime) initDesktop();
initAssistant();
initMemory();
selectTab(app.activeTabId);
