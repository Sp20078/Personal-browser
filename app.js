/* Orbit — personal browser shell. UI logic for the plain web preview and the Electron runtime. */
const Core = window.OrbitCore;
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const desktopRuntime = Boolean(window.orbit);
const STORE_KEY = 'orbit:v2';
const MOD = /mac/i.test(navigator.platform || '') ? '⌘' : 'Ctrl';

const SEARCH_ENGINES = {
  duckduckgo: { name: 'DuckDuckGo', base: 'https://duckduckgo.com/?q=' },
  brave: { name: 'Brave Search', base: 'https://search.brave.com/search?q=' },
  startpage: { name: 'Startpage', base: 'https://www.startpage.com/sp/search?query=' },
  google: { name: 'Google', base: 'https://www.google.com/search?q=' },
  bing: { name: 'Bing', base: 'https://www.bing.com/search?q=' },
};
const ACCENTS = [
  { id: 'nebula', name: 'Nebula', accent: '#9276ff', accent2: '#cd8dff', glow: 'rgba(127,92,255,.28)' },
  { id: 'aurora', name: 'Aurora', accent: '#38c9ad', accent2: '#9be5cf', glow: 'rgba(40,196,166,.24)' },
  { id: 'solar', name: 'Solar', accent: '#f08e69', accent2: '#ffd0a2', glow: 'rgba(240,142,105,.24)' },
  { id: 'rose', name: 'Rose', accent: '#f0649a', accent2: '#ffb3cf', glow: 'rgba(240,100,154,.24)' },
  { id: 'tide', name: 'Tide', accent: '#5b9dff', accent2: '#a8cbff', glow: 'rgba(91,157,255,.24)' },
];
const SPACE_COLORS = ['#9276ff', '#38c9ad', '#f08e69', '#f0649a', '#5b9dff', '#e3c67c'];
const QUICK_COLORS = ['violet', 'orange', 'blue', 'green'];
const QUICK_COLOR_HEX = { violet: '#9276ff', orange: '#ef8d5a', blue: '#6f9bff', green: '#67cfa0' };
const QUICK_ICONS = ['◈', '◒', '◉', '✣', '✦', '⬡', '◆', '⌁'];
const FAV_COLORS = ['#9276ff', '#38c9ad', '#f08e69', '#f0649a', '#5b9dff', '#e3c67c'];
const DEFAULT_QUICK = [
  { id: 'q1', title: 'Linear', sub: 'Projects', url: 'https://linear.app', icon: '◈', color: 'violet' },
  { id: 'q2', title: 'Readwise', sub: 'Library', url: 'https://readwise.io', icon: '◒', color: 'orange' },
  { id: 'q3', title: 'GitHub', sub: 'Code', url: 'https://github.com', icon: '◉', color: 'blue' },
  { id: 'q4', title: 'Figma', sub: 'Design', url: 'https://figma.com', icon: '✣', color: 'green' },
];

let idSeq = 0;
const uid = () => 'id' + Date.now().toString(36) + (++idSeq).toString(36);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- state + storage ---------- */
function freshState() {
  return {
    settings: { accent: 'nebula', engine: 'duckduckgo', httpsOnly: true, shields: true, collapsed: false, focus: false },
    quickLinks: DEFAULT_QUICK.map(l => ({ ...l })),
    history: [], bookmarks: [],
    spaces: [{ id: 's1', name: 'Personal', color: '#9276ff' }, { id: 's2', name: 'Work', color: '#38c9ad' }],
    activeSpace: 's1',
    tabs: [{ id: 1, title: 'New tab', url: '', spaceId: 's1', pinned: false, isPrivate: false, zoom: 1, query: null, isSearch: false }],
    activeTabId: 1, nextTab: 2,
  };
}

function loadSaved() {
  const base = freshState();
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch { raw = null; }
  if (!raw || typeof raw !== 'object') return base;
  const s = {
    ...base, ...raw,
    settings: { ...base.settings, ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {}) },
  };
  if (!SEARCH_ENGINES[s.settings.engine]) s.settings.engine = 'duckduckgo';
  if (!ACCENTS.some(a => a.id === s.settings.accent)) s.settings.accent = 'nebula';
  if (!Array.isArray(s.spaces) || !s.spaces.length || !s.spaces.every(sp => sp && sp.id && sp.name)) s.spaces = base.spaces;
  if (!s.spaces.some(sp => sp.id === s.activeSpace)) s.activeSpace = s.spaces[0].id;
  if (!Array.isArray(s.quickLinks) || !s.quickLinks.length) s.quickLinks = base.quickLinks;
  s.history = Array.isArray(raw.history) ? raw.history.filter(e => e && typeof e.url === 'string' && e.url).slice(0, 200) : [];
  s.bookmarks = Array.isArray(raw.bookmarks) ? raw.bookmarks.filter(e => e && typeof e.url === 'string' && e.url) : [];
  const tabs = [];
  let maxTab = 1;
  for (const t of Array.isArray(raw.tabs) ? raw.tabs : []) {
    if (!t || !Number.isInteger(t.id) || t.id < 1 || typeof t.title !== 'string') continue;
    const pinned = Boolean(t.pinned);
    let spaceId = s.spaces.some(sp => sp.id === t.spaceId) ? t.spaceId : null;
    if (!pinned && !spaceId) spaceId = s.activeSpace;
    tabs.push({
      id: t.id, title: t.title, url: typeof t.url === 'string' ? t.url : '',
      spaceId: pinned ? null : spaceId, pinned, isPrivate: false,
      zoom: Number.isFinite(t.zoom) ? t.zoom : 1,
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
app.view = 'home';
app.shieldStats = { total: 0, bySite: {} };
app.findOpen = false;
app.historyQuery = '';
let sugItems = [];
let sugIndex = -1;
let paletteState = { items: [], index: 0 };
let findState = { lastText: '' };
for (const t of app.tabs) { t.live = false; t.loading = false; t.canGoBack = false; t.canGoForward = false; t.back = []; t.forward = []; }

function save() {
  const data = {
    settings: app.settings, quickLinks: app.quickLinks, history: app.history.slice(0, 200), bookmarks: app.bookmarks,
    spaces: app.spaces, activeSpace: app.activeSpace,
    tabs: app.tabs.filter(t => !t.isPrivate).map(t => ({ id: t.id, title: t.title, url: t.url, spaceId: t.spaceId, pinned: t.pinned, zoom: t.zoom, query: t.query, isSearch: t.isSearch })),
    activeTabId: app.activeTabId, nextTab: app.nextTab,
  };
  try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch { /* storage is full or blocked */ }
}

/* ---------- small helpers ---------- */
const activeTab = () => app.tabs.find(t => t.id === app.activeTabId) || app.tabs[0];
const spaceById = id => app.spaces.find(s => s.id === id);
const engine = () => SEARCH_ENGINES[app.settings.engine] || SEARCH_ENGINES.duckduckgo;
const isBookmarked = url => Boolean(url) && app.bookmarks.some(b => b.url === url);
const quickColor = c => QUICK_COLOR_HEX[c] || '#9276ff';
const favColor = host => {
  let n = 0;
  for (const ch of String(host || '')) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return FAV_COLORS[n % FAV_COLORS.length];
};
const tabColor = tab => tab.isPrivate ? '#8b90a3' : ((spaceById(tab.spaceId) || {}).color || 'var(--accent)');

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

function toast(message) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => el.classList.remove('show'), 2300);
}

function applyAccent() {
  const a = ACCENTS.find(x => x.id === app.settings.accent) || ACCENTS[0];
  const root = document.documentElement.style;
  root.setProperty('--accent', a.accent);
  root.setProperty('--accent-2', a.accent2);
  root.setProperty('--glow', a.glow);
  const label = $('#accentLabel');
  if (label) label.textContent = a.name + ' theme';
}

function applyChromeClasses() {
  document.body.classList.toggle('focus-mode', Boolean(app.settings.focus));
  document.body.classList.toggle('collapsed', Boolean(app.settings.collapsed));
}

/* ---------- tabs + spaces ---------- */
function makeTab(partial = {}) {
  const id = app.nextTab++;
  return {
    id, title: 'New tab', url: '', spaceId: app.activeSpace, pinned: false, isPrivate: false, zoom: 1,
    query: null, isSearch: false, live: false, loading: false, canGoBack: false, canGoForward: false,
    back: [], forward: [], ...partial,
  };
}

function selectTab(id) {
  const tab = app.tabs.find(t => t.id === id);
  if (!tab) return;
  app.activeTabId = id;
  app.view = tab.url ? 'page' : 'home';
  if (desktopRuntime) {
    window.orbit.activate(id).catch(() => {});
    if (tab.url && !tab.live) {
      tab.live = true;
      window.orbit.navigate({ id, url: tab.url });
      if (!tab.isPrivate) recordHistory(tab);
    }
  }
  closeSuggestions(); closeShields();
  render();
}

function addTab(opts = {}) {
  const tab = makeTab(opts);
  app.tabs.push(tab);
  selectTab(tab.id);
  if (tab.isPrivate) toast('Private tab opened — history is not saved');
  else if (!opts.silent) { toast('New tab opened'); omnibox.focus(); }
  return tab;
}

function openInNewTab(url, title) {
  const tab = makeTab({ spaceId: app.activeSpace, url, title: title || Core.hostOf(url) || url });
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
    app.closedTabs.push({ title: tab.title, url: tab.url, query: tab.query, isSearch: tab.isSearch, spaceId: tab.spaceId, pinned: tab.pinned });
    if (app.closedTabs.length > 10) app.closedTabs.shift();
  }
  if (app.activeTabId === id) {
    const next = app.tabs[Math.min(index, app.tabs.length - 1)];
    selectTab(next.id);
  } else render();
}

function reopenClosedTab() {
  const entry = app.closedTabs.pop();
  if (!entry) { toast('No closed tab to reopen'); return; }
  const pinned = Boolean(entry.pinned);
  const spaceId = pinned ? null : (spaceById(entry.spaceId) ? entry.spaceId : app.activeSpace);
  const tab = makeTab({ title: entry.title || 'New tab', url: entry.url || '', query: entry.query || null, isSearch: Boolean(entry.isSearch), spaceId, pinned });
  app.tabs.push(tab);
  selectTab(tab.id);
  toast('Reopened closed tab');
}

function togglePin(id) {
  const tab = app.tabs.find(t => t.id === id);
  if (!tab) return;
  if (tab.pinned) {
    tab.pinned = false;
    tab.spaceId = spaceById(tab.spaceId) ? tab.spaceId : app.activeSpace;
    toast('Removed from Essentials');
  } else {
    tab.pinned = true;
    tab.spaceId = null;
    toast('Pinned to Essentials');
  }
  render();
}

function switchSpace(id) {
  if (!spaceById(id)) return;
  app.activeSpace = id;
  const tab = activeTab();
  if (!tab || !(tab.pinned || tab.spaceId === id)) {
    const first = app.tabs.find(t => !t.pinned && t.spaceId === id);
    if (first) { selectTab(first.id); return; }
    const fresh = makeTab({ spaceId: id });
    app.tabs.push(fresh);
    selectTab(fresh.id);
    return;
  }
  closeShields();
  render();
}

function deleteSpace(id) {
  if (app.spaces.length < 2) { toast('Keep at least one space'); return; }
  const sp = spaceById(id);
  if (!sp) return;
  const fallback = app.spaces.find(s => s.id !== id).id;
  app.spaces = app.spaces.filter(s => s.id !== id);
  app.tabs.forEach(t => { if (!t.pinned && t.spaceId === id) t.spaceId = fallback; });
  if (app.activeSpace === id) { app.activeSpace = fallback; selectTab(activeTab().id); return; }
  render();
  toast(`Space “${sp.name}” removed`);
}

function cycleTab(dir) {
  const order = [...app.tabs.filter(t => t.pinned), ...app.tabs.filter(t => !t.pinned && t.spaceId === app.activeSpace)];
  if (order.length < 2) return;
  const i = order.findIndex(t => t.id === app.activeTabId);
  selectTab(order[(i + dir + order.length) % order.length].id);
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

function snapshot(tab) { return { url: tab.url, title: tab.title, query: tab.query, isSearch: tab.isSearch }; }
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
  closeSuggestions(); closeShields();
  render();
  if (desktopRuntime) {
    window.orbit.activate(tab.id).catch(() => {});
    window.orbit.navigate({ id: tab.id, url });
  }
}

function navigate(rawValue) {
  const clean = String(rawValue || '').trim();
  if (!clean) return;
  const res = Core.resolveInput(clean, engine().base, { httpsOnly: app.settings.httpsOnly });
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
  closeSuggestions(); closeShields();
  render();
  if (desktopRuntime) {
    window.orbit.activate(tab.id).catch(() => {});
    window.orbit.navigate({ id: tab.id, url: res.url });
  }
  if (upgraded) toast('Upgraded to HTTPS');
}

function applySnapshot(tab, snap) {
  Object.assign(tab, snap);
  tab.live = Boolean(tab.url);
  app.view = tab.url ? 'page' : 'home';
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
  if (desktopRuntime && app.view === 'page' && tab.url && tab.live) { window.orbit.back(tab.id).catch(() => {}); return; }
  if (tab.back && tab.back.length) {
    tab.forward = tab.forward || [];
    tab.forward.push(snapshot(tab));
    applySnapshot(tab, tab.back.pop());
    toast('Went back');
  } else toast('No previous page in this tab');
}

function goForward() {
  const tab = activeTab();
  if (desktopRuntime && app.view === 'page' && tab.url && tab.live) { window.orbit.forward(tab.id).catch(() => {}); return; }
  if (tab.forward && tab.forward.length) {
    tab.back = tab.back || [];
    tab.back.push(snapshot(tab));
    applySnapshot(tab, tab.forward.pop());
    toast('Went forward');
  } else toast('No next page in this tab');
}

function reloadPage() {
  const tab = activeTab();
  if (app.view !== 'page' || !tab.url) { toast('Reload works on a page'); return; }
  if (desktopRuntime && tab.live) window.orbit.reload(tab.id).catch(() => {});
  toast('Page refreshed');
}

function goHome() {
  const tab = activeTab();
  pushBack(tab);
  tab.url = ''; tab.title = 'New tab'; tab.query = null; tab.isSearch = false; tab.live = false; tab.loading = false;
  app.view = 'home';
  omnibox.value = '';
  closeSuggestions(); closeShields();
  if (desktopRuntime) window.orbit.home(tab.id).catch(() => {});
  render();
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

/* ---------- views, focus, sidebar, accents ---------- */
function showView(name) {
  if (!['home', 'history', 'bookmarks', 'settings'].includes(name)) return;
  app.view = name;
  closeSuggestions(); closeShields();
  document.body.classList.remove('sidebar-open');
  render();
}

function toggleFocus() {
  app.settings.focus = !app.settings.focus;
  applyChromeClasses();
  render();
  toast(app.settings.focus ? 'Focus mode on' : 'Focus mode off');
}

function toggleSidebar() {
  if (matchMedia('(max-width: 980px)').matches) {
    document.body.classList.toggle('sidebar-open');
    return;
  }
  app.settings.collapsed = !app.settings.collapsed;
  applyChromeClasses();
  render();
  toast(app.settings.collapsed ? 'Sidebar hidden' : 'Sidebar shown');
}

function setAccent(id) {
  const a = ACCENTS.find(x => x.id === id);
  if (!a) return;
  app.settings.accent = a.id;
  applyAccent();
  render();
  toast(`${a.name} theme`);
}

function cycleAccent() {
  const i = ACCENTS.findIndex(a => a.id === app.settings.accent);
  const next = ACCENTS[(i + 1) % ACCENTS.length];
  setAccent(next.id);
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
    app.history.slice(0, 6).forEach(h => add({ icon: '◷', label: h.title || Core.hostOf(h.url), hint: Core.hostOf(h.url), url: h.url, title: h.title }));
    app.quickLinks.slice(0, 4).forEach(l => add({ icon: l.icon || '✦', label: l.title, hint: Core.hostOf(l.url), url: l.url, title: l.title }));
  } else {
    const res = Core.resolveInput(q, engine().base, { httpsOnly: app.settings.httpsOnly });
    if (res) {
      items.push(res.isUrl
        ? { icon: '↗', label: `Open ${res.title}`, hint: res.url, primary: true, url: res.url, title: res.title }
        : { icon: '⌕', label: `Search ${engine().name} for “${q}”`, hint: 'Search the web', primary: true, search: q });
    }
    const ql = q.toLowerCase();
    [...app.bookmarks.map(b => ({ ...b, icon: '★' })), ...app.quickLinks.map(l => ({ ...l, icon: l.icon || '✦' })), ...app.history.map(h => ({ ...h, icon: '◷' }))]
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

/* ---------- command palette ---------- */
function paletteCommands() {
  const tab = activeTab();
  return [
    { group: 'Tabs', icon: '＋', label: 'New tab', key: `${MOD}T`, run: () => addTab() },
    { group: 'Tabs', icon: '◐', label: 'New private tab', key: `${MOD}⇧P`, run: () => addTab({ isPrivate: true, title: 'New private tab', silent: true }) },
    { group: 'Tabs', icon: '↺', label: 'Reopen closed tab', key: `${MOD}⇧T`, disabled: !app.closedTabs.length, run: reopenClosedTab },
    { group: 'Tabs', icon: '⌕', label: 'Find in page', key: `${MOD}F`, run: openFind },
    { group: 'Tabs', icon: '⌂', label: 'Go to Orbit home', run: goHome },
    { group: 'View', icon: '◌', label: app.settings.focus ? 'Turn focus mode off' : 'Turn focus mode on', key: `${MOD}⇧F`, run: toggleFocus },
    { group: 'View', icon: '☰', label: app.settings.collapsed ? 'Show sidebar' : 'Hide sidebar', key: `${MOD}B`, run: toggleSidebar },
    { group: 'View', icon: '◐', label: 'Change accent theme', run: cycleAccent },
    { group: 'Shields', icon: '⬡', label: app.settings.shields ? 'Turn shields off' : 'Turn shields on', run: toggleShields },
    { group: 'Shields', icon: '★', label: isBookmarked(tab.url) ? 'Remove bookmark' : 'Bookmark this page', key: `${MOD}D`, disabled: !tab.url, run: toggleBookmark },
    { group: 'Places', icon: '◷', label: 'Open history', run: () => showView('history') },
    { group: 'Places', icon: '★', label: 'Open bookmarks', run: () => showView('bookmarks') },
    { group: 'Places', icon: '⚙', label: 'Open settings', run: () => showView('settings') },
    { group: 'Places', icon: '＋', label: 'New space', run: openSpaceDialog },
  ];
}

function buildPalette(query) {
  const q = String(query || '').trim();
  const ql = q.toLowerCase();
  const items = [];
  paletteCommands().forEach(c => { if (!c.disabled && (!ql || c.label.toLowerCase().includes(ql))) items.push({ ...c, key: c.key, sub: '' }); });
  app.tabs
    .filter(t => !ql || ((t.title || '') + ' ' + (t.url || '')).toLowerCase().includes(ql))
    .slice(0, 5)
    .forEach(t => items.push({ group: 'Open tabs', icon: t.isPrivate ? '◐' : '▸', label: t.title || 'New tab', sub: t.url ? Core.hostOf(t.url) : 'New tab', run: () => selectTab(t.id) }));
  if (ql) {
    const seen = new Set();
    [...app.bookmarks.map(b => ({ ...b, icon: '★' })), ...app.history.map(h => ({ ...h, icon: '◷' }))].forEach(e => {
      if (items.length >= 18 || seen.has(e.url)) return;
      if (((e.title || '') + ' ' + e.url).toLowerCase().includes(ql)) {
        seen.add(e.url);
        items.push({ group: 'Bookmarks & history', icon: e.icon, label: e.title || Core.hostOf(e.url), sub: Core.hostOf(e.url), run: () => openUrl(e.url, e.title || Core.hostOf(e.url)) });
      }
    });
    const res = Core.resolveInput(q, engine().base, { httpsOnly: app.settings.httpsOnly });
    if (res) {
      items.push({
        group: 'Web', icon: res.isUrl ? '↗' : '⌕',
        label: res.isUrl ? `Open ${res.title}` : `Search ${engine().name} for “${q}”`,
        sub: res.url, run: () => navigate(q),
      });
    }
  }
  return items;
}

function renderPalette() {
  const list = $('#paletteList');
  const items = paletteState.items;
  if (!items.length) { list.innerHTML = '<p class="palette-empty">No matches. Try another word.</p>'; return; }
  let html = '', group = '';
  items.forEach((it, i) => {
    if (it.group !== group) { group = it.group; html += `<div class="cmd-group">${esc(group)}</div>`; }
    html += `<button type="button" class="cmd${i === paletteState.index ? ' active' : ''}" role="option" aria-selected="${i === paletteState.index}" data-cmd="${i}">
      <span class="cmd-icon" aria-hidden="true">${esc(it.icon || '✦')}</span>
      <span class="cmd-text"><strong>${esc(it.label)}</strong>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>
      ${it.key ? `<kbd>${esc(it.key)}</kbd>` : ''}
    </button>`;
  });
  list.innerHTML = html;
  const act = list.querySelector('.cmd.active');
  if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest' });
}

function openPalette() {
  closeShields(); closeSuggestions();
  const p = $('#palette');
  p.hidden = false;
  const input = $('#paletteInput');
  input.value = '';
  paletteState = { items: buildPalette(''), index: 0 };
  renderPalette();
  input.focus();
}

function closePalette() {
  const p = $('#palette');
  if (p) p.hidden = true;
}

function runPaletteItem(i) {
  const it = paletteState.items[i];
  if (!it) return;
  closePalette();
  it.run();
}

/* ---------- find in page ---------- */
function openFind() {
  $('#findBar').hidden = false;
  app.findOpen = true;
  findState.lastText = '';
  const inp = $('#findInput');
  inp.focus();
  inp.select();
}

function closeFind() {
  $('#findBar').hidden = true;
  app.findOpen = false;
  findState.lastText = '';
  $('#findCount').textContent = '';
  const tab = activeTab();
  if (desktopRuntime && app.view === 'page' && tab.url && tab.live) window.orbit.stopFind(tab.id).catch(() => {});
  else if (window.getSelection) { try { window.getSelection().removeAllRanges(); } catch { /* ignore */ } }
}

function runFind(opts = {}) {
  const q = $('#findInput').value;
  const count = $('#findCount');
  if (!q) { count.textContent = ''; findState.lastText = ''; return; }
  const next = Boolean(opts.next) && findState.lastText === q;
  findState.lastText = q;
  const back = Boolean(opts.backwards);
  const tab = activeTab();
  if (desktopRuntime && app.view === 'page' && tab.url && tab.live) {
    window.orbit.findInPage({ id: tab.id, text: q, forward: !back, findNext: next }).catch(() => {});
    return;
  }
  if (typeof window.find === 'function') {
    const ok = window.find(q, false, back, true);
    count.textContent = ok ? 'Found' : 'No matches';
  }
}

/* ---------- zoom ---------- */
function changeZoom(delta) {
  const tab = activeTab();
  if (app.view !== 'page' || !tab.url) { toast('Open a page to zoom'); return; }
  let z = Math.round((tab.zoom || 1) * 10) / 10;
  z = delta === 0 ? 1 : Math.min(2.5, Math.max(0.5, z + delta));
  tab.zoom = z;
  if (desktopRuntime && tab.live) window.orbit.setZoom({ id: tab.id, factor: z }).catch(() => {});
  if (!desktopRuntime) $('#mainContent').style.zoom = String(z);
  updateStatus();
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
    updateChrome(); updateStatus();
    if (!$('#shieldsPanel').hidden) renderShields();
  }).catch(() => {});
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
      renderTabs(); updateChrome(); updateStatus();
      if (app.view === 'home') renderActivity();
      if (app.view === 'page') syncBounds();
    } else renderTabs();
    if (!$('#shieldsPanel').hidden) renderShields();
    save();
  });
  window.orbit.onFindResult(res => {
    if (res && res.id === app.activeTabId && app.findOpen) {
      $('#findCount').textContent = res.matches ? `${res.active}/${res.matches}` : 'No matches';
    }
  });
  window.orbit.onShield(ev => {
    if (!ev) return;
    if (typeof ev.total === 'number') app.shieldStats.total = ev.total;
    if (ev.site) app.shieldStats.bySite[ev.site] = ev.siteCount || 0;
    updateChrome(); updateStatus();
    if (!$('#shieldsPanel').hidden) renderShields();
  });
  window.orbit.onOpenUrl(payload => {
    const url = typeof payload === 'string' ? payload : payload && payload.url;
    if (url) openInNewTab(url);
  });
  addEventListener('resize', syncBounds);
}

/* ---------- actions ---------- */
const ACTIONS = {
  'new-tab': () => addTab(),
  'select-tab': d => selectTab(Number(d.id)),
  'pin-tab': d => togglePin(Number(d.id)),
  'close-tab': d => closeTab(Number(d.id)),
  'switch-space': d => switchSpace(d.id),
  'add-space': () => openSpaceDialog(),
  'show-view': d => showView(d.view),
  'new-private': () => addTab({ isPrivate: true, title: 'New private tab', silent: true }),
  'open-url': d => openUrl(d.url, d.title),
  'open-entry': d => openUrl(d.url, d.title),
  'go-home': () => goHome(),
  'toggle-focus': () => toggleFocus(),
  'toggle-sidebar': () => toggleSidebar(),
  'set-accent': d => setAccent(d.id),
  'toggle-shields': () => toggleShields(),
  'toggle-shields-panel': () => toggleShieldsPanel(),
  'close-shields': () => closeShields(),
  'toggle-https': () => toggleHttps(),
  'forget-site': d => forgetSite(d.host),
  'clear-data': () => confirmClearData(),
  'delete-history': d => { app.history = app.history.filter(h => h.id !== d.id); render(); toast('History entry removed'); },
  'clear-history': () => { if (!app.history.length) return; app.history = []; render(); toast('History cleared'); },
  'delete-bookmark': d => { app.bookmarks = app.bookmarks.filter(b => b.id !== d.id); render(); toast('Bookmark removed'); },
  'delete-space': d => deleteSpace(d.id),
  'remove-quick': d => { app.quickLinks = app.quickLinks.filter(l => l.id !== d.id); render(); toast('Quick link removed'); },
  'add-quick': () => openQuickDialog(),
  'close-dialog': () => closeDialog(),
};

function onDocumentClick(e) {
  if (e.target === $('#dialog')) { closeDialog(); return; }
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const fn = ACTIONS[el.dataset.action];
  if (!fn) return;
  e.preventDefault();
  fn(el.dataset, el);
}

function onKeydown(e) {
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (key === 'escape') {
    if (!$('#palette').hidden) { closePalette(); return; }
    if (!$('#dialog').hidden) { closeDialog(); return; }
    if (!$('#shieldsPanel').hidden) { closeShields(); return; }
    if (app.findOpen) { closeFind(); return; }
    if (!$('#suggestions').hidden) closeSuggestions();
    return;
  }
  if (mod && key === 'k') { e.preventDefault(); if ($('#palette').hidden) openPalette(); else closePalette(); return; }
  if (mod && key === 'l') { e.preventDefault(); omnibox.focus(); omnibox.select(); return; }
  if (mod && e.shiftKey && key === 'f') { e.preventDefault(); toggleFocus(); return; }
  if (mod && key === 'f') { e.preventDefault(); openFind(); return; }
  if (!$('#palette').hidden || !$('#dialog').hidden) return;
  if (mod && key === 't') { e.preventDefault(); if (e.shiftKey) reopenClosedTab(); else addTab(); return; }
  if (mod && key === 'w') { e.preventDefault(); closeTab(app.activeTabId); return; }
  if (mod && key === 'd') { e.preventDefault(); toggleBookmark(); return; }
  if (mod && key === 'b') { e.preventDefault(); toggleSidebar(); return; }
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
    $('#clearInput').style.display = omnibox.value ? 'block' : 'none';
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
  $('#homeButton').addEventListener('click', goHome);
  $('#bookmarkButton').addEventListener('click', toggleBookmark);
  $('#themeToggle').addEventListener('click', cycleAccent);
  $('#paletteButton').addEventListener('click', openPalette);
  $('#zoomLabel').addEventListener('click', () => changeZoom(0));
  $('#accentLabel').addEventListener('click', cycleAccent);
  $('#findInput').addEventListener('input', () => runFind());
  $('#findInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); runFind({ next: true, backwards: e.shiftKey }); }
  });
  $('#findPrev').addEventListener('click', () => runFind({ next: true, backwards: true }));
  $('#findNext').addEventListener('click', () => runFind({ next: true }));
  $('#findClose').addEventListener('click', closeFind);
  $('#paletteInput').addEventListener('input', e => {
    paletteState = { items: buildPalette(e.target.value), index: 0 };
    renderPalette();
  });
  $('#paletteInput').addEventListener('keydown', e => {
    const n = paletteState.items.length;
    if (e.key === 'ArrowDown' && n) { e.preventDefault(); paletteState.index = (paletteState.index + 1) % n; renderPalette(); }
    else if (e.key === 'ArrowUp' && n) { e.preventDefault(); paletteState.index = (paletteState.index - 1 + n) % n; renderPalette(); }
    else if (e.key === 'Enter') { e.preventDefault(); runPaletteItem(paletteState.index); }
    else if (e.key === 'Tab') e.preventDefault();
  });
  $('#paletteList').addEventListener('mousedown', e => {
    const b = e.target.closest('[data-cmd]');
    if (!b) return;
    e.preventDefault();
    runPaletteItem(Number(b.dataset.cmd));
  });
  $('#palette').addEventListener('mousedown', e => { if (e.target === e.currentTarget) closePalette(); });
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('change', e => {
    if (e.target && e.target.id === 'engineSelect') {
      const id = SEARCH_ENGINES[e.target.value] ? e.target.value : 'duckduckgo';
      app.settings.engine = id;
      render();
      toast(`Search engine: ${engine().name}`);
    }
  });
  document.addEventListener('input', e => { if (e.target && e.target.id === 'historySearch') filterHistory(e.target.value); });
  document.addEventListener('keydown', onKeydown);
}

applyAccent();
applyChromeClasses();
initEvents();
if (desktopRuntime) initDesktop();
selectTab(app.activeTabId);
