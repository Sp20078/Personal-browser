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

function createMemory({ store, imagesDir, fetchImpl, logger }) {
  const log = typeof logger === 'function' ? logger : () => {};

  function readMemory() {
    const data = store.read();
    return memoryCore.sanitizeMemory(data.memory);
  }

  function writeMemory(memory) {
    store.update(data => { data.memory = memory; });
  }

  function list() {
    return readMemory();
  }

  function findItem(id) {
    return readMemory().items.find(item => item.id === id) || null;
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
          if (it.kind !== 'image' || !it.image || !it.image.file || it.image.mime !== item.image.mime) continue;
          const file = path.basename(it.image.file);
          if (!/^[a-z0-9._-]+$/i.test(file)) continue;
          try {
            const stored = fs.readFileSync(path.join(imagesDir, file));
            if (stored.equals(upload.buffer)) return it;
          } catch { /* skip unreadable file */ }
        }
      }
    }
    return null;
  }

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
      }
      log('memory duplicate', { kind, id: item.id });
      return { ok: true, item, duplicate: true };
    }
    if (memory.items.length >= memoryCore.LIMITS.items) return { ok: false, error: 'Memory is full. Remove some items first.' };
    if (upload) {
      const file = created.item.id + '.' + IMAGE_TYPES[upload.mime];
      try {
        fs.mkdirSync(imagesDir, { recursive: true });
        fs.writeFileSync(path.join(imagesDir, file), upload.buffer, { mode: 0o600 });
      } catch {
        return { ok: false, error: 'Could not save the image file.' };
      }
      created.item.image = { ...image, file };
    }
    memory.items.unshift(created.item);
    writeMemory(memory);
    log('memory save', { kind, id: created.item.id });
    return { ok: true, item: created.item };
  }

  function imageData(id) {
    const item = findItem(id);
    if (!item || item.kind !== 'image' || !item.image || !item.image.file) return '';
    const file = path.basename(item.image.file);
    if (!/^[a-z0-9._-]+$/i.test(file)) return '';
    try {
      const buffer = fs.readFileSync(path.join(imagesDir, file));
      if (buffer.length > MAX_IMAGE_BYTES) return '';
      const mime = IMAGE_TYPES[item.image.mime] ? item.image.mime : 'image/png';
      return 'data:' + mime + ';base64,' + buffer.toString('base64');
    } catch {
      return '';
    }
  }

  function update(id, patch = {}) {
    const memory = readMemory();
    const index = memory.items.findIndex(item => item.id === id);
    if (index < 0) return { ok: false, error: 'That memory item is gone.' };
    const input = patch && typeof patch === 'object' ? patch : {};
    let collectionId = typeof input.collectionId === 'string' ? input.collectionId : '';
    if (collectionId && !memory.collections.some(c => c.id === collectionId)) collectionId = '';
    const next = memoryCore.updateItem(memory.items[index], {
      title: input.title,
      note: input.note,
      tags: input.tags,
      collectionId,
      updatedAt: Date.now(),
    });
    memory.items[index] = next;
    writeMemory(memory);
    return { ok: true, item: next };
  }

  function remove(id) {
    const memory = readMemory();
    const item = memory.items.find(it => it.id === id);
    if (!item) return { ok: false, error: 'That memory item is gone.' };
    if (item.image && item.image.file) {
      const file = path.basename(item.image.file);
      if (/^[a-z0-9._-]+$/i.test(file)) {
        try { fs.rmSync(path.join(imagesDir, file), { force: true }); } catch { /* keep going */ }
      }
    }
    memory.items = memory.items.filter(it => it.id !== id);
    writeMemory(memory);
    return { ok: true };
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
    return { ok: true, collection };
  }

  function removeCollection(id) {
    const memory = readMemory();
    const before = memory.collections.length;
    memory.collections = memory.collections.filter(c => c.id !== id);
    if (memory.collections.length === before) return { ok: false, error: 'Collection not found.' };
    memory.items = memory.items.map(item => (item.collectionId === id ? { ...item, collectionId: '' } : item));
    writeMemory(memory);
    return { ok: true };
  }

  function exportData() {
    const memory = readMemory();
    const items = memory.items.map(item => {
      if (item.kind !== 'image' || !item.image) return item;
      return { ...item, image: { ...item.image, dataUrl: imageData(item.id) } };
    });
    return memoryCore.exportMemory({ items, collections: memory.collections });
  }

  function exportToFile(filePath) {
    fs.writeFileSync(filePath, JSON.stringify(exportData(), null, 2), { mode: 0o600 });
    return true;
  }

  return { list, save, imageData, update, remove, addCollection, removeCollection, exportData, exportToFile };
}

module.exports = { createMemory, MAX_IMAGE_BYTES, IMAGE_TYPES };
