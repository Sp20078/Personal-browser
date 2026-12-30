/* Orbit memory view. Loaded after ui.js and bridge.js, before app.js; uses app globals at call time. */
const memoryState = {
  loaded: false,
  loading: false,
  data: { items: [], collections: [] },
  images: {},
  query: '',
  kind: '',
  collectionId: '',
  tag: '',
  error: '',
  openEdit: {},
  limit: 40,
  focusList: false,
  syncFolder: '',
  lastSyncAt: 0,
  syncConflicts: [],
};

const MEMORY_PAGE_SIZE = 40;

function memoryDesktop() {
  return Boolean(window.orbit) && typeof window.orbit.memoryList === 'function';
}

function memoryKindLabel(kind) {
  return kind === 'page' ? 'Page' : kind === 'selection' ? 'Selection' : kind === 'image' ? 'Image' : 'Note';
}

function memoryShowError(message) {
  memoryState.error = message || '';
  const err = $('#memoryError');
  if (!err) return;
  err.hidden = !memoryState.error;
  err.textContent = memoryState.error;
}

function memoryRefreshSyncStatus() {
  if (!memoryDesktop() || typeof window.orbit.memorySyncStatus !== 'function') return;
  window.orbit.memorySyncStatus().then(st => {
    if (!st) return;
    memoryState.syncFolder = typeof st.folder === 'string' ? st.folder : '';
    memoryState.lastSyncAt = Number.isFinite(st.lastSyncAt) ? st.lastSyncAt : 0;
    memoryState.syncConflicts = Array.isArray(st.conflicts) ? st.conflicts : [];
    const el = $('#memorySyncStatus');
    if (el) {
      el.textContent = memoryState.syncFolder
        ? 'Sync folder: ' + memoryState.syncFolder + (memoryState.lastSyncAt ? ' · last sync ' + Core.timeAgo(memoryState.lastSyncAt) : '')
        : 'No sync folder chosen.';
    }
    memoryRenderSyncReport();
  }).catch(() => {});
}

function memoryRenderSyncReport() {
  const box = $('#memorySyncReport');
  if (!box) return;
  const conflicts = Array.isArray(memoryState.syncConflicts) ? memoryState.syncConflicts : [];
  if (!conflicts.length) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  box.hidden = false;
  const rows = conflicts.map(entry => {
    const title = entry.title || memoryKindLabel(entry.kind);
    const reason = entry.reason === 'deleted'
      ? 'Removed by a newer sync from another device.'
      : (entry.reason === 'clock'
        ? 'Saved times are far apart between computers. Orbit kept the local copy instead of picking one.'
        : 'Replaced by a newer copy from another device.');
    return `<div class="mem-conflict" data-conflict-id="${esc(entry.id)}">
      <div class="mem-conflict-info"><strong>${esc(title)}</strong><span class="ai-hint">${reason}</span></div>
      <button class="btn" type="button" data-memory="restore-sync" data-id="${esc(entry.id)}" aria-label="Restore ${esc(title)} from backup">Restore old copy</button>
    </div>`;
  }).join('');
  box.innerHTML = `<div class="mem-conflict-head">
      <div><strong>${conflicts.length} ${conflicts.length === 1 ? 'item was' : 'items were'} overwritten by sync</strong>
      <span class="ai-hint">A backup was saved before this sync.</span></div>
      <button class="btn" type="button" data-memory="dismiss-sync-conflicts">Dismiss</button>
    </div>${rows}`;
}

function memoryLoad(force) {
  if (!memoryDesktop()) {
    memoryState.loaded = true;
    return;
  }
  if (memoryState.loading || (memoryState.loaded && !force)) return;
  memoryState.loading = true;
  window.orbit.memoryList().then(data => {
    memoryState.data = {
      items: Array.isArray(data && data.items) ? data.items : [],
      collections: Array.isArray(data && data.collections) ? data.collections : [],
    };
    memoryState.loaded = true;
    memoryState.loading = false;
    if (memoryState.error === 'Could not load memory.') memoryShowError('');
    if (app.view === 'memory') {
      render();
      memoryRefreshSyncStatus();
    }
  }).catch(() => {
    memoryState.loaded = true;
    memoryState.loading = false;
    memoryShowError('Could not load memory.');
    if (app.view === 'memory') render();
  });
}

function memoryLoadImages(items) {
  if (!memoryDesktop()) return;
  const list = Array.isArray(items) ? items : (memoryState.data.items || []);
  const pending = list.filter(it => it.kind === 'image' && it.image && !memoryState.images[it.id]);
  for (const item of pending) {
    memoryState.images[item.id] = 'loading';
    window.orbit.memoryImage(item.id).then(src => {
      memoryState.images[item.id] = src || '';
      const img = document.querySelector('[data-mem-img="' + item.id + '"]');
      if (!img) return;
      if (src) { img.src = src; img.hidden = false; }
      else img.hidden = true;
    }).catch(() => { memoryState.images[item.id] = ''; });
  }
}

function renderMemoryView() {
  const desktop = memoryDesktop();
  if (desktop && !memoryState.loaded) memoryLoad(false);
  const state = memoryState;
  const kinds = [['', 'All kinds'], ['page', 'Pages'], ['selection', 'Selections'], ['image', 'Images'], ['note', 'Notes']];
  const off = desktop ? '' : ' disabled';
  const syncLine = state.syncFolder
    ? 'Sync folder: ' + esc(state.syncFolder) + (state.lastSyncAt ? ' · last sync ' + esc(Core.timeAgo(state.lastSyncAt)) : '')
    : 'No sync folder chosen.';
  return `<div class="view-head"><div><h1>Memory</h1><p class="view-sub">${desktop ? 'Saved pages, selections, images and notes on this device.' : 'Memory works in the desktop app (npm start).'}</p></div>
      <div class="mem-head-actions">
        <button class="btn" type="button" data-memory="import"${off}>Import JSON</button>
        <button class="btn" type="button" data-memory="export"${off}>Export JSON</button>
      </div></div>
    <div class="mem-bar">
      <button class="btn primary" type="button" data-memory="save-page"${off}>Save current tab page</button>
      <button class="btn" type="button" data-memory="save-selection"${off}>Save selection</button>
      <span class="ai-hint">Right-click a page, a selection or an image in any tab to save it.</span>
    </div>
    ${desktop ? '' : '<div class="empty"><b>Open Orbit on the desktop</b>Run <code>npm start</code> to save pages, selections and images here.</div>'}
    <p class="ai-error" id="memoryError" role="alert"${state.error ? '' : ' hidden'}>${esc(state.error)}</p>
    <div class="mem-note-row">
      <input id="memoryNoteInput" placeholder="Write a quick note" aria-label="New note" autocomplete="off"${off}>
      <button class="btn" type="button" data-memory="add-note"${off}>Add note</button>
    </div>
    <div class="mem-search-row">
      <input id="memorySearch" type="search" placeholder="Search memory" aria-label="Search memory" autocomplete="off" value="${esc(state.query)}"${off}>
      <select id="memoryKind" aria-label="Filter by kind"${off}>${kinds.map(([id, name]) => `<option value="${id}"${id === state.kind ? ' selected' : ''}>${name}</option>`).join('')}</select>
    </div>
    ${desktop ? `<div class="mem-col-row">
      <input id="memoryCollectionInput" placeholder="New collection" aria-label="New collection name" autocomplete="off">
      <button class="btn" type="button" data-memory="add-collection">Add collection</button>
    </div>
    <div class="mem-collections" id="memoryCollections" role="group" aria-label="Memory filters"></div>
    <div class="mem-sync-row">
      <button class="btn" type="button" data-memory="choose-sync-folder">Choose sync folder</button>
      <button class="btn" type="button" data-memory="sync-now">Sync now</button>
      <span class="mem-sync-status" id="memorySyncStatus" role="status" aria-live="polite">${syncLine}</span>
    </div>
    <div class="mem-sync-report" id="memorySyncReport" role="region" aria-label="Items overwritten by sync" hidden></div>
    <p class="ai-hint" id="memoryCount" role="status" aria-live="polite"></p>
    <div class="mem-list" id="memoryList" tabindex="-1" aria-label="Saved memory items"></div>` : ''}`;
}

function memoryAfterRender() {
  if (!memoryDesktop()) return;
  memoryRenderCollections();
  memoryRenderList();
  memoryRenderSyncReport();
  memoryRefreshSyncStatus();
}

function memoryRenderCollections() {
  const box = $('#memoryCollections');
  if (!box) return;
  const cols = memoryState.data.collections || [];
  const allPressed = memoryState.collectionId === '';
  const chips = [`<button type="button" class="mem-chip${allPressed ? ' active' : ''}" data-memory="filter-collection" data-id="" aria-pressed="${allPressed}">All</button>`];
  for (const col of cols) {
    const active = memoryState.collectionId === col.id;
    chips.push(`<span class="mem-chip-wrap"><button type="button" class="mem-chip${active ? ' active' : ''}" data-memory="filter-collection" data-id="${esc(col.id)}" aria-pressed="${active}">▤ ${esc(col.name)}</button><button type="button" class="mem-chip-x" data-memory="remove-collection" data-id="${esc(col.id)}" aria-label="Remove collection ${esc(col.name)}" title="Remove collection">×</button></span>`);
  }
  const tags = OrbitMemory.collectTags(memoryState.data.items);
  if (tags.length) {
    chips.push('<span class="mem-sep" aria-hidden="true"></span>');
    const noneTag = memoryState.tag === '';
    chips.push(`<button type="button" class="mem-chip${noneTag ? ' active' : ''}" data-memory="filter-tag" data-tag="" aria-pressed="${noneTag}">All tags</button>`);
    for (const entry of tags.slice(0, 12)) {
      const active = memoryState.tag === entry.tag.toLowerCase();
      chips.push(`<button type="button" class="mem-chip${active ? ' active' : ''}" data-memory="filter-tag" data-tag="${esc(entry.tag)}" aria-pressed="${active}">#${esc(entry.tag)}</button>`);
    }
  }
  box.innerHTML = chips.join('');
}

function memoryItemHTML(item) {
  const cols = memoryState.data.collections || [];
  const colOptions = ['<option value="">No collection</option>']
    .concat(cols.map(c => `<option value="${esc(c.id)}"${c.id === item.collectionId ? ' selected' : ''}>${esc(c.name)}</option>`))
    .join('');
  const cachedImage = memoryState.images[item.id] && memoryState.images[item.id] !== 'loading' ? memoryState.images[item.id] : '';
  const image = item.kind === 'image' && item.image
    ? `<img class="mem-image" data-mem-img="${esc(item.id)}" alt="${esc(item.title)}"${cachedImage ? ` src="${esc(cachedImage)}"` : ' hidden'}>`
    : '';
  const bodyText = item.text ? (item.kind === 'note' ? OrbitMemory.noteBody(item.text, item.title) : OrbitMemory.snippet(item.text, 320)) : '';
  const source = item.url
    ? `<button type="button" class="ai-link" data-action="open-url" data-url="${esc(item.url)}" data-title="${esc(item.title)}" title="Open page">${esc(Core.hostOf(item.url) || item.url)}</button>`
    : '';
  const colName = cols.find(c => c.id === item.collectionId);
  const colChip = colName ? `<span class="mem-col-name">▤ ${esc(colName.name)}</span>` : '';
  const tags = (item.tags || []).map(tag => `<span class="mem-tag">#${esc(tag)}</span>`).join('');
  return `<article class="mem-item" data-mem-item="${esc(item.id)}">
    <div class="mem-item-head">
      <span class="mem-kind mem-kind-${esc(item.kind)}">${esc(memoryKindLabel(item.kind))}</span>
      <strong class="mem-title">${esc(item.title)}</strong>
      <span class="mem-time">${esc(item.createdAt ? Core.timeAgo(item.createdAt) : '')}</span>
      <button class="row-x" type="button" data-memory="delete" data-id="${esc(item.id)}" aria-label="Remove ${esc(item.title)}" title="Remove">×</button>
    </div>
    ${image}
    ${bodyText ? `<p class="mem-text">${esc(bodyText)}</p>` : ''}
    ${item.note ? `<p class="mem-note"><b>Note:</b> ${esc(item.note)}</p>` : ''}
    <div class="mem-meta">${source}${colChip}${tags}</div>
    <details class="mem-edit" data-edit-id="${esc(item.id)}"${memoryState.openEdit[item.id] ? ' open' : ''}>
      <summary>Edit note, tags and collection</summary>
      <form data-memory-form="item" data-id="${esc(item.id)}" class="mem-form">
        <label class="field"><span>Note</span><textarea name="note" rows="2" placeholder="Add a note">${esc(item.note || '')}</textarea></label>
        <label class="field"><span>Tags (comma separated)</span><input name="tags" value="${esc((item.tags || []).join(', '))}" placeholder="work, ideas" autocomplete="off"></label>
        <label class="field"><span>Collection</span><select name="collectionId">${colOptions}</select></label>
        <div class="ai-row"><button class="btn primary" type="submit">Save</button></div>
      </form>
    </details>
  </article>`;
}

function memoryRenderList() {
  const box = $('#memoryList');
  if (!box) return;
  const all = memoryState.data.items || [];
  const results = OrbitMemory.searchItems(all, memoryState.query, {
    kind: memoryState.kind,
    collectionId: memoryState.collectionId,
    tag: memoryState.tag,
  });
  const count = $('#memoryCount');
  if (count) count.textContent = results.length === all.length ? `${all.length} saved ${all.length === 1 ? 'item' : 'items'}` : `${results.length} of ${all.length} items`;
  if (!results.length) {
    box.innerHTML = all.length
      ? '<div class="empty"><b>No matches</b>Try another word, or clear the filters.</div>'
      : '<div class="empty"><b>Nothing saved yet</b>Use “Save current tab page”, or right-click a page, a selection or an image in any tab.</div>';
    if (memoryState.focusList) { box.focus(); memoryState.focusList = false; }
    return;
  }
  const shown = results.slice(0, memoryState.limit);
  const remaining = results.length - shown.length;
  const more = remaining > 0
    ? `<div class="mem-more"><button class="btn" type="button" data-memory="show-more">Show more</button><span class="ai-hint">${remaining} more saved ${remaining === 1 ? 'item' : 'items'}</span></div>`
    : '';
  box.innerHTML = shown.map(memoryItemHTML).join('') + more;
  memoryLoadImages(shown);
  if (memoryState.focusList) {
    box.focus();
    memoryState.focusList = false;
  }
}

function memoryFail(message) {
  memoryShowError(message || 'The memory change failed.');
}

async function memoryCall(promise, okMessage, duplicateMessage) {
  try {
    const res = await promise;
    if (!res || !res.ok) {
      memoryFail((res && res.error) || 'The memory change failed.');
      return null;
    }
    memoryShowError('');
    toast(res.duplicate ? (duplicateMessage || 'Already in memory') : (okMessage || 'Memory updated'));
    memoryState.loaded = false;
    memoryLoad(true);
    return res;
  } catch {
    memoryFail('The memory change failed.');
    return null;
  }
}

async function memoryUndo(token) {
  if (!memoryDesktop() || !token) return;
  try {
    const res = await window.orbit.memoryRestore(token);
    if (!res || !res.ok) {
      memoryFail((res && res.error) || 'That undo is no longer available.');
      return;
    }
    memoryShowError('');
    toast('Restored');
    memoryState.focusList = true;
    memoryState.loaded = false;
    memoryLoad(true);
  } catch {
    memoryFail('Could not undo that change.');
  }
}

async function memoryAction(act, el) {
  if (!memoryDesktop()) return;
  if (memoryState.error) memoryShowError('');
  if (act === 'save-page') {
    await memoryCall(window.orbit.memorySavePage(), 'Page saved to memory', 'Page already in memory');
  } else if (act === 'save-selection') {
    await memoryCall(window.orbit.memorySaveSelection(), 'Selection saved to memory', 'Selection already in memory');
  } else if (act === 'add-note') {
    const input = $('#memoryNoteInput');
    const text = input ? input.value.trim() : '';
    if (!text) { memoryShowError('Write something first.'); return; }
    const res = await memoryCall(window.orbit.memoryAddNote({ text }), 'Note saved', 'Note already in memory');
    if (res && input) input.value = '';
  } else if (act === 'add-collection') {
    const input = $('#memoryCollectionInput');
    const name = input ? input.value.trim() : '';
    const res = await memoryCall(window.orbit.memoryAddCollection(name), 'Collection added');
    if (res && input) input.value = '';
  } else if (act === 'filter-collection') {
    memoryState.collectionId = el.dataset.id || '';
    memoryState.limit = MEMORY_PAGE_SIZE;
    memoryRenderCollections();
    memoryRenderList();
  } else if (act === 'filter-tag') {
    memoryState.tag = String(el.dataset.tag || '').toLowerCase();
    memoryState.limit = MEMORY_PAGE_SIZE;
    memoryRenderCollections();
    memoryRenderList();
  } else if (act === 'show-more') {
    memoryState.limit += MEMORY_PAGE_SIZE;
    memoryRenderList();
  } else if (act === 'remove-collection') {
    const id = el.dataset.id || '';
    try {
      const res = await window.orbit.memoryRemoveCollection(id);
      if (!res || !res.ok) { memoryFail((res && res.error) || 'The memory change failed.'); return; }
      memoryShowError('');
      if (memoryState.collectionId === id) memoryState.collectionId = '';
      const undoToken = res.undoToken;
      const undo = undoToken ? () => memoryUndo(undoToken) : null;
      toast('Collection removed', undo ? { label: 'Undo', onClick: undo, duration: res.undoMs || 6000 } : null);
      memoryState.loaded = false;
      memoryLoad(true);
    } catch { memoryFail('The memory change failed.'); }
  } else if (act === 'delete') {
    const id = el.dataset.id || '';
    try {
      const res = await window.orbit.memoryRemove(id);
      if (!res || !res.ok) { memoryFail((res && res.error) || 'The memory change failed.'); return; }
      delete memoryState.openEdit[id];
      memoryShowError('');
      const undoToken = res.undoToken;
      const undo = undoToken ? () => memoryUndo(undoToken) : null;
      toast('Item removed', undo ? { label: 'Undo', onClick: undo, duration: res.undoMs || 6000 } : null);
      memoryState.focusList = true;
      memoryState.loaded = false;
      memoryLoad(true);
    } catch { memoryFail('The memory change failed.'); }
  } else if (act === 'import') {
    try {
      const res = await window.orbit.memoryImport();
      if (!res || res.cancelled) return;
      if (!res.ok) { memoryFail(res.error || 'Could not import memory.'); return; }
      memoryShowError('');
      const cols = res.collectionsAdded ? ` and ${res.collectionsAdded} ${res.collectionsAdded === 1 ? 'collection' : 'collections'}` : '';
      toast(`Imported ${res.added} ${res.added === 1 ? 'item' : 'items'}${cols} (${res.skipped} skipped)`);
      memoryState.loaded = false;
      memoryLoad(true);
    } catch { memoryFail('Could not import memory.'); }
  } else if (act === 'export') {
    try {
      const res = await window.orbit.memoryExport();
      if (!res || res.cancelled) return;
      if (res.ok) toast('Memory exported to ' + res.path);
      else memoryFail(res.error || 'Could not export memory.');
    } catch {
      memoryFail('Could not export memory.');
    }
  } else if (act === 'choose-sync-folder') {
    try {
      const res = await window.orbit.memoryPickSyncFolder();
      if (!res || res.cancelled) return;
      if (!res.ok) { memoryFail(res.error || 'Could not use that sync folder.'); return; }
      memoryShowError('');
      memoryState.syncFolder = res.folder || '';
      memoryState.lastSyncAt = res.lastSyncAt || Date.now();
      memoryState.syncConflicts = Array.isArray(res.conflicts) ? res.conflicts : [];
      const overwrittenCount = Array.isArray(res.overwritten) ? res.overwritten.length : 0;
      toast(overwrittenCount ? `Sync folder set · ${overwrittenCount} overwritten` : (res.skipped ? `Sync folder set (${res.skipped} duplicates skipped)` : 'Sync folder set'));
      memoryState.loaded = false;
      memoryLoad(true);
    } catch { memoryFail('Could not use that sync folder.'); }
  } else if (act === 'sync-now') {
    try {
      const res = await window.orbit.memorySyncNow();
      if (!res || !res.ok) { memoryFail((res && res.error) || 'Could not sync memory.'); return; }
      memoryShowError('');
      memoryState.lastSyncAt = res.lastSyncAt || Date.now();
      memoryState.syncConflicts = Array.isArray(res.conflicts) ? res.conflicts : memoryState.syncConflicts;
      const overwrittenCount = Array.isArray(res.overwritten) ? res.overwritten.length : 0;
      toast(overwrittenCount ? `Memory synced · ${overwrittenCount} overwritten` : 'Memory synced');
      memoryState.loaded = false;
      memoryLoad(true);
    } catch { memoryFail('Could not sync memory.'); }
  } else if (act === 'restore-sync') {
    const id = el.dataset.id || '';
    try {
      const res = await window.orbit.memorySyncRestore(id);
      if (!res || !res.ok) { memoryFail((res && res.error) || 'Could not restore that item.'); return; }
      memoryShowError('');
      toast('Restored the copy from before sync');
      memoryState.loaded = false;
      memoryLoad(true);
      memoryRefreshSyncStatus();
    } catch { memoryFail('Could not restore that item.'); }
  } else if (act === 'dismiss-sync-conflicts') {
    try {
      const res = await window.orbit.memorySyncDismiss();
      if (!res || !res.ok) { memoryFail((res && res.error) || 'Could not clear the sync list.'); return; }
      memoryShowError('');
      memoryState.syncConflicts = [];
      memoryRenderSyncReport();
      memoryRefreshSyncStatus();
    } catch { memoryFail('Could not clear the sync list.'); }
  }
}

async function memorySaveItem(form) {
  if (!memoryDesktop() || !form) return;
  const id = form.dataset.id || '';
  if (id) memoryState.openEdit[id] = true;
  const note = form.querySelector('[name="note"]') ? form.querySelector('[name="note"]').value : '';
  const tags = form.querySelector('[name="tags"]') ? form.querySelector('[name="tags"]').value : '';
  const collectionEl = form.querySelector('[name="collectionId"]');
  const collectionId = collectionEl ? collectionEl.value : '';
  await memoryCall(window.orbit.memoryUpdate({ id, note, tags, collectionId }), 'Memory item updated');
}

function initMemory() {
  if (window.orbit && typeof window.orbit.onMemoryChanged === 'function') {
    // Saves from the page right-click menu come through here, so duplicates need their own message.
    const kindLabels = { page: 'Page', selection: 'Selection', note: 'Note', image: 'Image' };
    window.orbit.onMemoryChanged(payload => {
      if (payload && payload.error) {
        memoryShowError(payload.error);
        toast(payload.error);
      } else {
        if (memoryState.error) memoryShowError('');
        const label = kindLabels[payload && payload.kind] || 'Item';
        if (app.view !== 'memory') {
          if (payload && payload.duplicate) toast(`${label} already in memory`);
          else toast(`${label} saved to memory`);
        }
      }
      memoryState.loaded = false;
      memoryLoad(true);
    });
  }
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-memory]');
    if (!el) return;
    e.preventDefault();
    memoryAction(el.dataset.memory, el).catch(() => {});
  });
  document.addEventListener('input', e => {
    if (!e.target) return;
    if (e.target.id === 'memorySearch') {
      memoryState.query = e.target.value;
      memoryState.limit = MEMORY_PAGE_SIZE;
      memoryRenderList();
    } else if (e.target.id === 'memoryNoteInput' || e.target.id === 'memoryCollectionInput' || (e.target.closest && e.target.closest('.mem-form'))) {
      if (memoryState.error) memoryShowError('');
    }
  });
  document.addEventListener('change', e => {
    if (e.target && e.target.id === 'memoryKind') {
      memoryState.kind = e.target.value;
      memoryState.limit = MEMORY_PAGE_SIZE;
      memoryRenderList();
    }
    if (memoryState.error) memoryShowError('');
  });
  document.addEventListener('toggle', e => {
    const details = e.target && e.target.closest ? e.target.closest('details.mem-edit') : null;
    if (!details) return;
    const id = details.dataset.editId || '';
    if (!id) return;
    if (details.open) memoryState.openEdit[id] = true;
    else delete memoryState.openEdit[id];
  }, true);
  document.addEventListener('submit', e => {
    const form = e.target && e.target.closest ? e.target.closest('form[data-memory-form="item"]') : null;
    if (!form) return;
    e.preventDefault();
    memorySaveItem(form).catch(() => {});
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target) return;
    if (e.target.id === 'memoryNoteInput') {
      e.preventDefault();
      memoryAction('add-note').catch(() => {});
    } else if (e.target.id === 'memoryCollectionInput') {
      e.preventDefault();
      memoryAction('add-collection').catch(() => {});
    }
  });
}
