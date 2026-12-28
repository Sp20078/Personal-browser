'use strict';

/* Orbit personal memory. Items live in the local JSON store; saved images live in a folder next to it. */
const fs = require('node:fs');
const path = require('node:path');
const memoryCore = require('../lib/memory-core.js');

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const IMAGE_TYPES = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
};
const SYNC_FILE = 'orbit-memory-sync.json';
const DEFAULT_UNDO_MS = 6000;

function parseDataUrl(src) {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i.exec(String(src || '').trim());
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  return { mime, buffer };
}

function newCollectionId() {
  return 'col' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
}

function sanitizeTombMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, ts] of Object.entries(raw)) {
    if (typeof id !== 'string' || !id) continue;
    const value = Number(ts);
    if (!Number.isFinite(value) || value <= 0) continue;
    out[id.slice(0, 64)] = value;
  }
  return out;
}

function mergeTombMaps(a, b) {
  const out = { ...sanitizeTombMap(a) };
  for (const [id, ts] of Object.entries(sanitizeTombMap(b))) {
    if (!out[id] || ts > out[id]) out[id] = ts;
  }
  return out;
}

function createMemory({ store, imagesDir, fetchImpl, logger, undoMs }) {
  const log = typeof logger === 'function' ? logger : () => {};
  const undoWindow = Number.isFinite(undoMs) ? Math.max(1, undoMs) : DEFAULT_UNDO_MS;
  const pendingUndo = new Map();
  let syncing = false;

  function readMemory() {
    const data = store.read();
    return memoryCore.sanitizeMemory(data.memory);
  }

  function writeMemory(memory) {
    store.update(data => { data.memory = memory; });
  }

  function readMeta() {
    const data = store.read();
    const meta = data && data.memoryMeta && typeof data.memoryMeta === 'object' ? data.memoryMeta : {};
    return {
      deletedItems: sanitizeTombMap(meta.deletedItems),
      deletedCollections: sanitizeTombMap(meta.deletedCollections),
      syncFolder: typeof meta.syncFolder === 'string' ? meta.syncFolder : '',
      lastSyncAt: Number.isFinite(meta.lastSyncAt) ? meta.lastSyncAt : 0,
    };
  }

  function writeMeta(meta) {
    store.update(data => { data.memoryMeta = meta; });
  }

  function markDeleted(mapName, id, ts) {
    const meta = readMeta();
    const map = meta[mapName];
    if (!map[id] || ts > map[id]) map[id] = ts;
    writeMeta(meta);
  }

  function clearDeleted(mapName, id) {
    const meta = readMeta();
    if (meta[mapName][id] !== undefined) {
      delete meta[mapName][id];
      writeMeta(meta);
    }
  }

  function list() {
    return readMemory();
  }

  function findItem(id) {
    return readMemory().items.find(item => item.id === id) || null;
  }

  function imageFilePath(file) {
    const name = path.basename(String(file || ''));
    return /^[a-z0-9._-]+$/i.test(name) ? path.join(imagesDir, name) : '';
  }

  function removeImageFile(file) {
    const full = imageFilePath(file);
    if (!full) return;
    try { fs.rmSync(full, { force: true }); } catch { /* keep going */ }
  }

  function writeImageFile(file, buffer) {
    fs.mkdirSync(imagesDir, { recursive: true });
    fs.writeFileSync(path.join(imagesDir, file), buffer, { mode: 0o600 });
  }

  async function loadImage(src) {
    const text = String(src || '').trim();
    if (!text) return { error: 'There is no image to save.' };
    if (text.startsWith('data:')) {
      const parsed = parseDataUrl(text);
      if (!parsed || !IMAGE_TYPES[parsed.mime]) return { error: 'That data is not a supported image.' };
      if (!parsed.buffer.length || parsed.buffer.length > MAX_IMAGE_BYTES) return { error: 'Images must be 3 MB or smaller.' };
      return { mime: parsed.mime, buffer: parsed.buffer };
    }
    let url;
    try { url = new URL(text); } catch { return { error: 'That image address is not valid.' }; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return { error: 'That image address is not valid.' };
    const doFetch = fetchImpl || globalThis.fetch;
    try {
      const res = await doFetch(url.toString(), { redirect: 'follow', signal: AbortSignal.timeout(10000) });
      if (!res.ok) return { error: 'Could not load that image (HTTP ' + res.status + ').' };
      const header = res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-type') || '' : '';
      const mime = String(header).split(';')[0].trim().toLowerCase();
      if (!IMAGE_TYPES[mime]) return { error: 'That address is not a supported image.' };
      const buffer = Buffer.from(await res.arrayBuffer());
      if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) return { error: 'Images must be 3 MB or smaller.' };
      return { mime, buffer };
    } catch (err) {
      return { error: err && err.name === 'TimeoutError' ? 'The image took too long to load.' : 'Could not load that image.' };
    }
  }

  function findDuplicate(memory, item, upload) {
    if (item.kind === 'page' && item.url) {
      return memory.items.find(it => it.kind === 'page' && it.url === item.url) || null;
    }
    if (item.kind === 'selection' && item.text) {
      return memory.items.find(it => it.kind === 'selection' && it.url === item.url && it.text === item.text) || null;
    }
    if (item.kind === 'note' && item.text) {
      return memory.items.find(it => it.kind === 'note' && it.text === item.text) || null;
    }
    if (item.kind === 'image') {
      if (item.image && item.image.src) {
        const bySrc = memory.items.find(it => it.kind === 'image' && it.image && it.image.src === item.image.src);
        if (bySrc) return bySrc;
      }
      if (upload && upload.buffer) {
        for (const it of memory.items) {
          if (it.kind !== 'image' || !it.image || !it.image.file || it.image.mime !== upload.mime) continue;
          const full = imageFilePath(it.image.file);
          if (!full) continue;
          try {
            const stored = fs.readFileSync(full);
            if (stored.equals(upload.buffer)) return it;
          } catch { /* skip unreadable file */ }
        }
      }
    }
    return null;
  }

  function prepareItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (!memoryCore.KINDS.includes(raw.kind)) return null;
    if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
    const id = raw.id.trim().slice(0, 64);
    const image = raw.kind === 'image' && raw.image && typeof raw.image === 'object'
      ? {
          file: typeof raw.image.file === 'string' ? path.basename(raw.image.file).slice(0, 120) : '',
          mime: typeof raw.image.mime === 'string' ? raw.image.mime.slice(0, 60) : '',
          size: Number(raw.image.size) || 0,
          src: typeof raw.image.src === 'string' ? raw.image.src.slice(0, 500) : '',
          dataUrl: typeof raw.image.dataUrl === 'string' ? raw.image.dataUrl : '',
        }
      : null;
    if (raw.kind === 'image' && !image) return null;
    const created = memoryCore.createItem(
      { ...raw, id, image: image ? { file: image.file, mime: image.mime, size: image.size, src: image.src } : null },
      { now: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(), random: () => 0 }
    );
    if (!created.ok) return null;
    const item = created.item;
    item.id = id;
    item.createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : item.createdAt;
    item.updatedAt = Number.isFinite(raw.updatedAt) ? raw.updatedAt : item.updatedAt;
    let upload = null;
    if (item.kind === 'image') {
      if (image.dataUrl) {
        const parsed = parseDataUrl(image.dataUrl);
        if (parsed && IMAGE_TYPES[parsed.mime] && parsed.buffer.length && parsed.buffer.length <= MAX_IMAGE_BYTES) {
          upload = parsed;
          item.image.mime = parsed.mime;
          item.image.size = parsed.buffer.length;
        }
      }
      if (!upload && !image.file && !image.src) return null;
    }
    return { item, upload };
  }

  /* ---------- sync (folder based) ---------- */
  function syncPayload(memory, meta) {
    const items = memory.items.map(item => {
      if (item.kind !== 'image' || !item.image) return item;
      return { ...item, image: { ...item.image, dataUrl: imageDataFrom(memory, item) } };
    });
    return {
      app: 'Orbit',
      format: 'orbit-memory-sync',
      version: 1,
      updatedAt: Date.now(),
      collections: memory.collections,
      items,
      deleted: { items: meta.deletedItems, collections: meta.deletedCollections },
    };
  }

  function imageDataFrom(memory, item) {
    if (!item || item.kind !== 'image' || !item.image || !item.image.file) return '';
    const full = imageFilePath(item.image.file);
    if (!full) return '';
    try {
      const buffer = fs.readFileSync(full);
      if (buffer.length > MAX_IMAGE_BYTES) return '';
      const mime = IMAGE_TYPES[item.image.mime] ? item.image.mime : 'image/png';
      return 'data:' + mime + ';base64,' + buffer.toString('base64');
    } catch {
      return '';
    }
  }

  function mergeSync(local, meta, remote) {
    const remoteColsRaw = Array.isArray(remote.collections) ? remote.collections : [];
    const remoteItemsRaw = Array.isArray(remote.items) ? remote.items : [];
    const deletedItems = mergeTombMaps(meta.deletedItems, remote.deleted && remote.deleted.items);
    const deletedCollections = mergeTombMaps(meta.deletedCollections, remote.deleted && remote.deleted.collections);
    const collections = local.collections.map(c => ({ ...c }));
    const colMap = new Map();
    for (const col of collections) colMap.set(col.id, col.id);

    for (const raw of remoteColsRaw) {
      if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.name !== 'string') continue;
      const id = raw.id.slice(0, 64);
      const name = memoryCore.normalizeName(raw.name);
      if (!id || !name) continue;
      const created = Number.isFinite(raw.createdAt) ? raw.createdAt : 0;
      const tomb = deletedCollections[id];
      if (tomb && tomb >= created) { colMap.set(id, ''); continue; }
      const existing = collections.find(c => c.id === id) || collections.find(c => c.name.toLowerCase() === name.toLowerCase());
      if (existing) { colMap.set(id, existing.id); continue; }
      if (collections.length >= memoryCore.LIMITS.collections) continue;
      const col = { id, name, createdAt: created };
      collections.push(col);
      colMap.set(id, col.id);
      delete deletedCollections[col.id];
    }

    const finalCollections = collections.filter(col => {
      const tomb = deletedCollections[col.id];
      return !(tomb && tomb >= (col.createdAt || 0));
    });
    const keptCollectionIds = new Set(finalCollections.map(c => c.id));

    const itemsById = new Map();
    const removedLocal = [];
    for (const item of local.items) itemsById.set(item.id, { ...item, image: item.image ? { ...item.image } : null });

    for (const raw of remoteItemsRaw) {
      const prepared = prepareItem(raw);
      if (!prepared) continue;
      const item = prepared.item;
      if (item.collectionId) {
        const mapped = colMap.get(item.collectionId);
        item.collectionId = mapped !== undefined ? mapped : (keptCollectionIds.has(item.collectionId) ? item.collectionId : '');
      }
      if (item.collectionId && !keptCollectionIds.has(item.collectionId)) item.collectionId = '';
      const existing = itemsById.get(item.id);
      if (!existing || (item.updatedAt || 0) > (existing.updatedAt || 0)) {
        if (item.kind === 'image' && prepared.upload) item._upload = prepared.upload;
        const dataUrl = raw.image && typeof raw.image.dataUrl === 'string' ? raw.image.dataUrl : '';
        if (dataUrl) item._dataUrl = dataUrl;
        itemsById.set(item.id, item);
      }
    }

    for (const [id, item] of [...itemsById]) {
      const tomb = deletedItems[id];
      if (tomb && (item.updatedAt || 0) <= tomb) {
        if (local.items.some(it => it.id === id)) removedLocal.push(item);
        itemsById.delete(id);
        continue;
      }
      if (tomb) delete deletedItems[id];
    }

    const sorted = [...itemsById.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const seen = new Set();
    const finalItems = [];
    for (const item of sorted) {
      let key = memoryCore.itemContentKey(item);
      if (item.kind === 'image') {
        const src = item.image && item.image.src;
        key = src ? 'image-src:' + src : '';
      }
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      finalItems.push(item);
    }

    for (const item of finalItems) {
      if (item.kind !== 'image' || !item.image) continue;
      if (item._upload) {
        const file = item.id + '.' + IMAGE_TYPES[item._upload.mime];
        try { writeImageFile(file, item._upload.buffer); } catch { /* keep metadata */ }
        item.image = { file, mime: item._upload.mime, size: item._upload.buffer.length, src: item.image.src || '' };
      }
      delete item._upload;
      delete item._dataUrl;
    }
    for (const item of finalItems) {
      if (item.collectionId && !keptCollectionIds.has(item.collectionId)) item.collectionId = '';
    }
    for (const removed of removedLocal) {
      if (removed.image && removed.image.file) removeImageFile(removed.image.file);
    }

    return {
      memory: { items: finalItems, collections: finalCollections },
      deletedItems,
      deletedCollections,
      removed: removedLocal.length,
    };
  }

  function syncNow() {
    if (syncing) return { ok: true, busy: true };
    const meta = readMeta();
    if (!meta.syncFolder) return { ok: false, error: 'Choose a sync folder first.' };
    let stat;
    try { stat = fs.statSync(meta.syncFolder); } catch { return { ok: false, error: 'The sync folder cannot be found.' }; }
    if (!stat.isDirectory()) return { ok: false, error: 'The sync folder cannot be found.' };
    const syncPath = path.join(meta.syncFolder, SYNC_FILE);
    let remote = { items: [], collections: [], deleted: { items: {}, collections: {} } };
    if (fs.existsSync(syncPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(syncPath, 'utf8'));
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) throw new Error('bad sync file');
        remote = parsed;
      } catch {
        return { ok: false, error: 'Could not read the sync file in that folder.' };
      }
    }
    syncing = true;
    try {
      const local = readMemory();
      const merged = mergeSync(local, meta, remote);
      const nextMeta = {
        ...meta,
        deletedItems: merged.deletedItems,
        deletedCollections: merged.deletedCollections,
        lastSyncAt: Date.now(),
      };
      writeMemory(merged.memory);
      writeMeta(nextMeta);
      fs.mkdirSync(meta.syncFolder, { recursive: true });
      fs.writeFileSync(syncPath, JSON.stringify(syncPayload(merged.memory, nextMeta), null, 2), { mode: 0o600 });
      log('memory sync', { items: merged.memory.items.length, folder: meta.syncFolder });
      return { ok: true, folder: meta.syncFolder, items: merged.memory.items.length, removed: merged.removed, lastSyncAt: nextMeta.lastSyncAt };
    } catch {
      return { ok: false, error: 'Could not write the sync file in that folder.' };
    } finally {
      syncing = false;
    }
  }

  function maybeSync() {
    if (syncing) return;
    const meta = readMeta();
    if (!meta.syncFolder) return;
    const res = syncNow();
    if (!res.ok) log('memory sync failed', { error: res.error });
  }

  function setSyncFolder(folder) {
    const dir = String(folder || '').trim();
    if (!dir) return { ok: false, error: 'Choose a sync folder first.' };
    let stat;
    try { stat = fs.statSync(dir); } catch { return { ok: false, error: 'That sync folder cannot be found.' }; }
    if (!stat.isDirectory()) return { ok: false, error: 'That sync folder cannot be found.' };
    const meta = readMeta();
    meta.syncFolder = dir;
    writeMeta(meta);
    return syncNow();
  }

  function syncStatus() {
    const meta = readMeta();
    return { ok: true, folder: meta.syncFolder, lastSyncAt: meta.lastSyncAt };
  }

  /* ---------- items ---------- */
  async function save(input = {}) {
    const source = input && typeof input === 'object' ? input : {};
    const kind = memoryCore.KINDS.includes(source.kind) ? source.kind : 'note';
    let image = null;
    let upload = null;
    const imageSrc = String(source.imageSrc || '');
    if (kind === 'image') {
      const loaded = await loadImage(imageSrc);
      if (loaded.error) return { ok: false, error: loaded.error };
      upload = loaded;
      image = { file: '', mime: loaded.mime, size: loaded.buffer.length, src: imageSrc.startsWith('data:') ? '' : imageSrc.slice(0, 500) };
    }
    const now = Date.now();
    const created = memoryCore.createItem({ ...source, kind, image }, { now });
    if (!created.ok) return created;
    const memory = readMemory();
    const duplicate = findDuplicate(memory, created.item, upload);
    if (duplicate) {
      let item = duplicate;
      if (kind === 'page' && created.item.text && created.item.text !== duplicate.text) {
        item = { ...duplicate, title: created.item.title || duplicate.title, url: created.item.url || duplicate.url, text: created.item.text, updatedAt: now };
        const index = memory.items.findIndex(it => it.id === duplicate.id);
        if (index >= 0) memory.items[index] = item;
        writeMemory(memory);
        maybeSync();
      }
      log('memory duplicate', { kind, id: item.id });
      return { ok: true, item, duplicate: true };
    }
    if (memory.items.length >= memoryCore.LIMITS.items) return { ok: false, error: 'Memory is full. Remove some items first.' };
    if (upload) {
      const file = created.item.id + '.' + IMAGE_TYPES[upload.mime];
      try {
        writeImageFile(file, upload.buffer);
      } catch {
        return { ok: false, error: 'Could not save the image file.' };
      }
      created.item.image = { ...image, file };
    }
    memory.items.unshift(created.item);
    writeMemory(memory);
    clearDeleted('deletedItems', created.item.id);
    log('memory save', { kind, id: created.item.id });
    maybeSync();
    return { ok: true, item: created.item };
  }

  function imageData(id) {
    const item = findItem(id);
    return imageDataFrom({ items: [item] }, item);
  }

  function update(id, patch = {}) {
    const memory = readMemory();
    const index = memory.items.findIndex(item => item.id === id);
    if (index < 0) return { ok: false, error: 'That memory item is gone.' };
    const input = patch && typeof patch === 'object' ? patch : {};
    let collectionId = typeof input.collectionId === 'string' ? input.collectionId : '';
    if (collectionId && !memory.collections.some(c => c.id === collectionId)) collectionId = '';
    const now = Date.now();
    const next = memoryCore.updateItem(memory.items[index], {
      title: input.title,
      note: input.note,
      tags: input.tags,
      collectionId,
      updatedAt: now,
    });
    memory.items[index] = next;
    writeMemory(memory);
    const meta = readMeta();
    if (meta.deletedItems[id]) {
      delete meta.deletedItems[id];
      writeMeta(meta);
    }
    maybeSync();
    return { ok: true, item: next };
  }

  function remove(id, options = {}) {
    const memory = readMemory();
    const item = memory.items.find(it => it.id === id);
    if (!item) return { ok: false, error: 'That memory item is gone.' };
    memory.items = memory.items.filter(it => it.id !== id);
    writeMemory(memory);
    markDeleted('deletedItems', id, Date.now());
    const file = item.image && item.image.file ? path.basename(item.image.file) : '';
    if (options && options.undo) {
      const token = 'undo-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      const entry = { type: 'item', item, file, timer: null };
      entry.timer = setTimeout(() => {
        pendingUndo.delete(token);
        if (file) removeImageFile(file);
      }, undoWindow);
      if (entry.timer.unref) entry.timer.unref();
      pendingUndo.set(token, entry);
      maybeSync();
      return { ok: true, undoToken: token, undoMs: undoWindow };
    }
    if (file) removeImageFile(file);
    maybeSync();
    return { ok: true };
  }

  function restore(token) {
    const entry = pendingUndo.get(token);
    if (!entry) return { ok: false, error: 'That undo is no longer available.' };
    clearTimeout(entry.timer);
    pendingUndo.delete(token);
    const memory = readMemory();
    const now = Date.now();
    if (entry.type === 'item') {
      const item = { ...entry.item, updatedAt: Math.max(entry.item.updatedAt || 0, now) };
      if (!memory.items.some(it => it.id === item.id)) memory.items.unshift(item);
      writeMemory(memory);
      clearDeleted('deletedItems', item.id);
      maybeSync();
      return { ok: true, item };
    }
    if (entry.collection) {
      if (!memory.collections.some(c => c.id === entry.collection.id)) memory.collections.push(entry.collection);
      const affected = new Set(entry.itemIds || []);
      memory.items = memory.items.map(item => (affected.has(item.id) && !item.collectionId ? { ...item, collectionId: entry.collection.id } : item));
      writeMemory(memory);
      clearDeleted('deletedCollections', entry.collection.id);
      maybeSync();
      return { ok: true, collection: entry.collection };
    }
    return { ok: false, error: 'That undo is no longer available.' };
  }

  function addCollection(name) {
    const label = memoryCore.normalizeName(name);
    if (!label) return { ok: false, error: 'Type a collection name first.' };
    const memory = readMemory();
    const existing = memory.collections.find(c => c.name.toLowerCase() === label.toLowerCase());
    if (existing) return { ok: true, collection: existing, existed: true };
    if (memory.collections.length >= memoryCore.LIMITS.collections) return { ok: false, error: 'Too many collections.' };
    const collection = { id: newCollectionId(), name: label, createdAt: Date.now() };
    memory.collections.push(collection);
    writeMemory(memory);
    clearDeleted('deletedCollections', collection.id);
    maybeSync();
    return { ok: true, collection };
  }

  function removeCollection(id, options = {}) {
    const memory = readMemory();
    const collection = memory.collections.find(c => c.id === id);
    if (!collection) return { ok: false, error: 'Collection not found.' };
    const affectedIds = memory.items.filter(item => item.collectionId === id).map(item => item.id);
    memory.collections = memory.collections.filter(c => c.id !== id);
    memory.items = memory.items.map(item => (item.collectionId === id ? { ...item, collectionId: '' } : item));
    writeMemory(memory);
    markDeleted('deletedCollections', id, Date.now());
    if (options && options.undo) {
      const token = 'undo-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      const entry = { type: 'collection', collection, itemIds: affectedIds, timer: null };
      entry.timer = setTimeout(() => { pendingUndo.delete(token); }, undoWindow);
      if (entry.timer.unref) entry.timer.unref();
      pendingUndo.set(token, entry);
      maybeSync();
      return { ok: true, undoToken: token, undoMs: undoWindow };
    }
    maybeSync();
    return { ok: true };
  }

  /* ---------- import / export ---------- */
  function importData(raw) {
    let data = raw;
    if (typeof raw === 'string') {
      try { data = JSON.parse(raw); } catch { return { ok: false, error: 'That file is not valid JSON.' }; }
    }
    if (!data || typeof data !== 'object' || data.format !== 'orbit-memory' || !Array.isArray(data.items)) {
      return { ok: false, error: 'That file is not an Orbit memory export.' };
    }
    const memory = readMemory();
    const meta = readMeta();
    const colMap = new Map();
    let collectionsAdded = 0;
    for (const rawCol of Array.isArray(data.collections) ? data.collections : []) {
      if (!rawCol || typeof rawCol !== 'object' || typeof rawCol.id !== 'string' || typeof rawCol.name !== 'string') continue;
      const id = rawCol.id.slice(0, 64);
      const name = memoryCore.normalizeName(rawCol.name);
      if (!id || !name) continue;
      const existing = memory.collections.find(c => c.id === id) || memory.collections.find(c => c.name.toLowerCase() === name.toLowerCase());
      if (existing) { colMap.set(id, existing.id); continue; }
      if (memory.collections.length >= memoryCore.LIMITS.collections) continue;
      const col = { id, name, createdAt: Number.isFinite(rawCol.createdAt) ? rawCol.createdAt : Date.now() };
      memory.collections.push(col);
      colMap.set(id, col.id);
      delete meta.deletedCollections[col.id];
      collectionsAdded += 1;
    }

    let added = 0;
    let skipped = 0;
    for (const rawItem of data.items) {
      const prepared = prepareItem(rawItem);
      if (!prepared) { skipped += 1; continue; }
      const item = prepared.item;
      if (item.collectionId) {
        const mapped = colMap.get(item.collectionId);
        item.collectionId = mapped !== undefined ? mapped : (memory.collections.some(c => c.id === item.collectionId) ? item.collectionId : '');
      }
      if (memory.items.some(it => it.id === item.id)) { skipped += 1; continue; }
      if (item.kind === 'image' && !prepared.upload) { skipped += 1; continue; }
      if (findDuplicate(memory, item, prepared.upload)) { skipped += 1; continue; }
      if (memory.items.length >= memoryCore.LIMITS.items) { skipped += 1; continue; }
      if (prepared.upload) {
        const file = item.id + '.' + IMAGE_TYPES[prepared.upload.mime];
        try {
          writeImageFile(file, prepared.upload.buffer);
        } catch { skipped += 1; continue; }
        item.image = { ...item.image, file, mime: prepared.upload.mime, size: prepared.upload.buffer.length };
      }
      memory.items.unshift(item);
      delete meta.deletedItems[item.id];
      added += 1;
    }

    writeMemory(memory);
    writeMeta(meta);
    log('memory import', { added, skipped, collectionsAdded });
    if (added || collectionsAdded) maybeSync();
    return { ok: true, added, skipped, collectionsAdded, items: memory.items.length };
  }

  function importFile(filePath) {
    try {
      const text = fs.readFileSync(filePath, 'utf8');
      return importData(text);
    } catch {
      return { ok: false, error: 'Could not read the import file.' };
    }
  }

  function exportData() {
    const memory = readMemory();
    const items = memory.items.map(item => {
      if (item.kind !== 'image' || !item.image) return item;
      return { ...item, image: { ...item.image, dataUrl: imageDataFrom(memory, item) } };
    });
    return memoryCore.exportMemory({ items, collections: memory.collections });
  }

  function exportToFile(filePath) {
    fs.writeFileSync(filePath, JSON.stringify(exportData(), null, 2), { mode: 0o600 });
    return true;
  }

  return {
    list,
    save,
    imageData,
    update,
    remove,
    restore,
    addCollection,
    removeCollection,
    importData,
    importFile,
    exportData,
    exportToFile,
    setSyncFolder,
    syncNow,
    syncStatus,
  };
}

module.exports = { createMemory, MAX_IMAGE_BYTES, IMAGE_TYPES };
