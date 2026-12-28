/* Orbit memory helpers. Shared by the UI (as window.OrbitMemory), Electron main and tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OrbitMemory = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KINDS = ['page', 'selection', 'image', 'note'];
  const LIMITS = {
    title: 200,
    text: 20000,
    selection: 8000,
    note: 4000,
    tags: 12,
    tagLength: 24,
    collections: 60,
    collectionName: 40,
    items: 2000,
    snippet: 220,
  };

  function oneLine(value, max) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
  }

  function cleanText(value, max) {
    return String(value == null ? '' : value)
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/ +\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, max);
  }

  function safeUrl(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    try {
      const url = new URL(text);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : '';
    } catch {
      return '';
    }
  }

  function normalizeTags(input) {
    const list = Array.isArray(input) ? input : String(input == null ? '' : input).split(',');
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      const tag = oneLine(String(raw || '').trim().replace(/^#+/, ''), LIMITS.tagLength);
      if (!tag) continue;
      const key = tag.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(tag);
      if (out.length >= LIMITS.tags) break;
    }
    return out;
  }

  function normalizeName(value, max) {
    return oneLine(value, max || LIMITS.collectionName);
  }

  function snippet(text, max) {
    const limit = max || LIMITS.snippet;
    const clean = oneLine(text, limit + 20);
    if (clean.length <= limit) return clean;
    const cut = clean.slice(0, limit);
    const at = cut.lastIndexOf(' ');
    return (at > limit * 0.6 ? cut.slice(0, at) : cut).trimEnd() + '…';
  }

  function noteBody(text, title) {
    const clean = oneLine(text, LIMITS.note);
    const head = oneLine(title, LIMITS.title);
    const rest = head && clean.startsWith(head) ? clean.slice(head.length).trim() : clean;
    return snippet(rest, 320);
  }

  function newId(prefix, now, random) {
    const roll = typeof random === 'function' ? random() : Math.random();
    const part = Math.floor(roll * 36 ** 4).toString(36).padStart(4, '0');
    return prefix + (Number.isFinite(now) ? now : Date.now()).toString(36) + part;
  }

  function createItem(fields, options) {
    const input = fields && typeof fields === 'object' ? fields : {};
    const opts = options && typeof options === 'object' ? options : {};
    const now = Number.isFinite(opts.now) ? opts.now : Date.now();
    const kind = KINDS.includes(input.kind) ? input.kind : 'note';
    const url = safeUrl(input.url);
    const maxText = kind === 'page' ? LIMITS.text : (kind === 'note' ? LIMITS.note : LIMITS.selection);
    const text = cleanText(input.text, maxText);
    if (!text && kind !== 'image') {
      return { ok: false, error: kind === 'note' ? 'Write something first.' : 'There is no text to save.' };
    }
    if (kind === 'image' && !input.image) return { ok: false, error: 'There is no image to save.' };
    const title = oneLine(input.title, LIMITS.title) || oneLine(text, 80) || (kind === 'image' ? 'Saved image' : '') || url || 'Untitled';
    const item = {
      id: typeof input.id === 'string' && input.id ? input.id.slice(0, 64) : newId('mem', now, opts.random),
      kind,
      title,
      url,
      text,
      note: cleanText(input.note, LIMITS.note),
      tags: normalizeTags(input.tags),
      collectionId: typeof input.collectionId === 'string' ? input.collectionId.slice(0, 64) : '',
      image: kind === 'image' ? input.image : null,
      createdAt: Number.isFinite(input.createdAt) ? input.createdAt : now,
      updatedAt: now,
    };
    return { ok: true, item };
  }

  function updateItem(item, patch) {
    const input = patch && typeof patch === 'object' ? patch : {};
    const now = Number.isFinite(input.updatedAt) ? input.updatedAt : Date.now();
    const next = { ...item };
    if (input.title !== undefined) next.title = oneLine(input.title, LIMITS.title) || item.title;
    if (input.note !== undefined) next.note = cleanText(input.note, LIMITS.note);
    if (input.tags !== undefined) next.tags = normalizeTags(input.tags);
    if (input.collectionId !== undefined) next.collectionId = typeof input.collectionId === 'string' ? input.collectionId.slice(0, 64) : '';
    next.updatedAt = now;
    return next;
  }

  function tokenize(query) {
    return String(query || '')
      .toLowerCase()
      .split(/[^a-z0-9\u00c0-\uffff_-]+/)
      .filter(Boolean)
      .slice(0, 8);
  }

  function scoreItem(item, tokens) {
    const title = String(item.title || '').toLowerCase();
    const tags = (Array.isArray(item.tags) ? item.tags : []).map(t => String(t).toLowerCase());
    const note = String(item.note || '').toLowerCase();
    const text = String(item.text || '').toLowerCase();
    const url = String(item.url || '').toLowerCase();
    let score = 0;
    for (const token of tokens) {
      const inTitle = title.includes(token);
      const inTag = tags.some(t => t === token || t.includes(token));
      const inNote = note.includes(token);
      const inUrl = url.includes(token);
      const textHits = text ? text.split(token).length - 1 : 0;
      if (!inTitle && !inTag && !inNote && !inUrl && textHits === 0) return 0;
      if (inTitle) score += 6;
      if (inTag) score += 5;
      if (inNote) score += 3;
      if (inUrl) score += 2;
      if (textHits > 0) score += Math.min(textHits, 4);
    }
    return score;
  }

  function searchItems(items, query, filters) {
    const options = filters && typeof filters === 'object' ? filters : {};
    const list = Array.isArray(items) ? items : [];
    const tokens = tokenize(query);
    const kind = options.kind && KINDS.includes(options.kind) ? options.kind : '';
    const collectionId = typeof options.collectionId === 'string' ? options.collectionId : '';
    const tag = typeof options.tag === 'string' ? options.tag.trim().toLowerCase() : '';
    const result = [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      if (kind && item.kind !== kind) continue;
      if (collectionId && item.collectionId !== collectionId) continue;
      if (tag && !(Array.isArray(item.tags) && item.tags.some(t => String(t).toLowerCase() === tag))) continue;
      const score = tokens.length ? scoreItem(item, tokens) : 0;
      if (tokens.length && score === 0) continue;
      result.push({ item, score });
    }
    result.sort((a, b) => (b.score - a.score) || ((b.item.updatedAt || 0) - (a.item.updatedAt || 0)));
    return result.map(entry => entry.item);
  }

  function collectTags(items) {
    const counts = new Map();
    for (const item of Array.isArray(items) ? items : []) {
      for (const tag of Array.isArray(item && item.tags) ? item.tags : []) {
        const key = String(tag).toLowerCase();
        if (!key) continue;
        const entry = counts.get(key);
        if (entry) entry.count += 1;
        else counts.set(key, { tag: String(tag), count: 1 });
      }
    }
    return [...counts.values()].sort((a, b) => (b.count - a.count) || a.tag.localeCompare(b.tag));
  }

  function sanitizeMemory(raw) {
    const data = raw && typeof raw === 'object' ? raw : {};
    const items = (Array.isArray(data.items) ? data.items : [])
      .filter(it => it && typeof it === 'object' && typeof it.id === 'string' && KINDS.includes(it.kind))
      .map(it => ({
        id: it.id.slice(0, 64),
        kind: it.kind,
        title: oneLine(it.title, LIMITS.title) || 'Untitled',
        url: safeUrl(it.url),
        text: cleanText(it.text, it.kind === 'page' ? LIMITS.text : (it.kind === 'note' ? LIMITS.note : LIMITS.selection)),
        note: cleanText(it.note, LIMITS.note),
        tags: normalizeTags(it.tags),
        collectionId: typeof it.collectionId === 'string' ? it.collectionId.slice(0, 64) : '',
        image: it.kind === 'image' && it.image && typeof it.image === 'object'
          ? {
              file: String(it.image.file || '').slice(0, 120),
              mime: String(it.image.mime || '').slice(0, 60),
              size: Number(it.image.size) || 0,
              src: String(it.image.src || '').slice(0, 500),
            }
          : null,
        createdAt: Number.isFinite(it.createdAt) ? it.createdAt : 0,
        updatedAt: Number.isFinite(it.updatedAt) ? it.updatedAt : 0,
      }))
      .slice(0, LIMITS.items);
    const collections = (Array.isArray(data.collections) ? data.collections : [])
      .filter(c => c && typeof c === 'object' && typeof c.id === 'string' && typeof c.name === 'string')
      .map(c => ({
        id: c.id.slice(0, 64),
        name: normalizeName(c.name) || 'Collection',
        createdAt: Number.isFinite(c.createdAt) ? c.createdAt : 0,
      }))
      .slice(0, LIMITS.collections);
    return { items, collections };
  }

  function itemContentKey(item) {
    if (!item || typeof item !== 'object') return '';
    if (item.kind === 'page' && item.url) return 'page:' + item.url;
    if (item.kind === 'selection' && item.text) return 'selection:' + (item.url || '') + '\n' + item.text;
    if (item.kind === 'note' && item.text) return 'note:' + item.text;
    if (item.kind === 'image' && item.image) return 'image:' + (item.image.src || item.image.dataUrl || item.image.file || '');
    return '';
  }

  function pickMemoryForAi(items, query, limit) {
    const max = Number.isFinite(limit) ? Math.max(1, Math.min(20, limit)) : 8;
    const list = Array.isArray(items) ? items.filter(item => item && typeof item === 'object') : [];
    const text = String(query || '').trim();
    const matched = text ? searchItems(list, text, {}) : [];
    const chosen = matched.length ? matched : list.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return chosen.slice(0, max);
  }

  function exportMemory(data, options) {
    const input = data && typeof data === 'object' ? data : {};
    const opts = options && typeof options === 'object' ? options : {};
    const now = Number.isFinite(opts.now) ? opts.now : Date.now();
    return {
      app: 'Orbit',
      format: 'orbit-memory',
      version: 1,
      exportedAt: new Date(now).toISOString(),
      collections: Array.isArray(input.collections) ? input.collections : [],
      items: Array.isArray(input.items) ? input.items : [],
    };
  }

  return {
    KINDS,
    LIMITS,
    normalizeTags,
    normalizeName,
    snippet,
    noteBody,
    newId,
    createItem,
    updateItem,
    searchItems,
    collectTags,
    sanitizeMemory,
    itemContentKey,
    pickMemoryForAi,
    exportMemory,
  };
});
