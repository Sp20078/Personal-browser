'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../lib/memory-core.js');

test('createItem checks and cleans each kind of memory item', () => {
  const page = M.createItem({ kind: 'page', title: '  A  page\t title ', url: 'https://example.com/a?b=1#c', text: '  first line\n\n\n\nsecond   line  ', tags: '#Work, work, Ideas , , ', collectionId: 'col1' }, { now: 1000, random: () => 0 });
  assert.equal(page.ok, true);
  assert.equal(page.item.kind, 'page');
  assert.equal(page.item.title, 'A page title');
  assert.equal(page.item.url, 'https://example.com/a?b=1#c');
  assert.equal(page.item.text, 'first line\n\nsecond line');
  assert.deepEqual(page.item.tags, ['Work', 'Ideas']);
  assert.equal(page.item.collectionId, 'col1');
  assert.equal(page.item.createdAt, 1000);
  assert.equal(page.item.updatedAt, 1000);
  assert.match(page.item.id, /^mem/);

  const note = M.createItem({ kind: 'note', text: 'Call Sam about the orbit notes' });
  assert.equal(note.ok, true);
  assert.equal(note.item.kind, 'note');
  assert.equal(note.item.title, 'Call Sam about the orbit notes');

  const image = M.createItem({ kind: 'image', image: { file: 'a.png', mime: 'image/png', size: 12, src: 'https://example.com/a.png' } });
  assert.equal(image.ok, true);
  assert.equal(image.item.title, 'Saved image');
  assert.deepEqual(image.item.image, { file: 'a.png', mime: 'image/png', size: 12, src: 'https://example.com/a.png' });
});

test('createItem rejects empty notes, empty selections and images without data', () => {
  assert.equal(M.createItem({ kind: 'note', text: '   ' }).ok, false);
  assert.equal(M.createItem({ kind: 'selection', text: '' }).ok, false);
  assert.equal(M.createItem({ kind: 'image' }).ok, false);
  assert.equal(M.createItem({ kind: 'page', text: '   ' }).ok, false);
  assert.equal(M.createItem({ kind: 'unknown', text: 'hello' }).item.kind, 'note');
  assert.equal(M.createItem({ kind: 'page', text: 'text', url: 'javascript:alert(1)' }).item.url, '');
  assert.equal(M.createItem({ kind: 'page', text: 'x'.repeat(30000) }).item.text.length, M.LIMITS.text);
});

test('normalizeTags trims, drops duplicates and caps the list', () => {
  assert.deepEqual(M.normalizeTags(['  #One', 'one', '#TWO', '', 'two']), ['One', 'TWO']);
  assert.deepEqual(M.normalizeTags('alpha, beta,alpha , #gamma'), ['alpha', 'beta', 'gamma']);
  assert.equal(M.normalizeTags(Array.from({ length: 20 }, (_, i) => 'tag' + i)).length, M.LIMITS.tags);
  assert.equal(M.normalizeTags(['x'.repeat(80)])[0].length, M.LIMITS.tagLength);
});

test('updateItem changes only the fields given and keeps the title', () => {
  const item = M.createItem({ kind: 'page', title: 'Keep me', text: 'body' }, { now: 10, random: () => 0 }).item;
  const next = M.updateItem(item, { note: '  my note ', tags: 'a, b', updatedAt: 50 });
  assert.equal(next.title, 'Keep me');
  assert.equal(next.note, 'my note');
  assert.deepEqual(next.tags, ['a', 'b']);
  assert.equal(next.updatedAt, 50);
  assert.equal(M.updateItem(item, { title: '   ' }).title, 'Keep me');
  assert.equal(M.updateItem(item, { collectionId: 42 }).collectionId, '');
});

test('searchItems requires all words and ranks title before tag, note and text', () => {
  const items = [
    { id: 'text', kind: 'page', title: 'Finished', tags: [], note: '', url: '', text: 'the orbit memory engine', updatedAt: 4 },
    { id: 'note', kind: 'note', title: 'Reminder', tags: [], note: 'orbit memory note', url: '', text: '', updatedAt: 3 },
    { id: 'tag', kind: 'page', title: 'Tagged', tags: ['orbit', 'memory'], note: '', url: '', text: '', updatedAt: 2 },
    { id: 'title', kind: 'page', title: 'Orbit memory title', tags: [], note: '', url: '', text: '', updatedAt: 1 },
  ];
  const ranked = M.searchItems(items, 'orbit memory').map(item => item.id);
  assert.deepEqual(ranked, ['title', 'tag', 'note', 'text']);
  assert.deepEqual(M.searchItems(items, '').map(item => item.id), ['text', 'note', 'tag', 'title']);
  assert.deepEqual(M.searchItems(items, 'orbit missing'), []);
  assert.deepEqual(M.searchItems(items, 'orbit', { kind: 'note' }).map(item => item.id), ['note']);
  assert.deepEqual(M.searchItems(items, 'orbit', { tag: 'ORBIT' }).map(item => item.id), ['tag']);
});

test('collectTags counts tags and sorts by count then name', () => {
  const tags = M.collectTags([
    { tags: ['b', 'a'] },
    { tags: ['A', 'c'] },
    { tags: ['a'] },
  ]);
  assert.deepEqual(tags, [{ tag: 'a', count: 3 }, { tag: 'b', count: 1 }, { tag: 'c', count: 1 }]);
  assert.deepEqual(M.collectTags(null), []);
});

test('snippet cuts long text at a word boundary', () => {
  const text = 'word '.repeat(60).trim();
  const out = M.snippet(text, 20);
  assert.ok(out.length <= 21);
  assert.ok(out.endsWith('…'));
  assert.equal(M.snippet('short text', 20), 'short text');
  assert.equal(M.snippet('abcdefghij', 20), 'abcdefghij');
});

test('noteBody hides the part of a note already shown as the title', () => {
  assert.equal(M.noteBody('Call Sam about the orbit notes', 'Call Sam about the orbit notes'), '');
  const long = Array.from({ length: 60 }, (_, i) => 'item' + i).join(' ');
  const title = long.slice(0, 80);
  assert.equal(M.createItem({ kind: 'note', text: long }).item.title, title);
  const rest = M.noteBody(long, title);
  assert.ok(rest.length > 0);
  assert.equal(rest.includes('item0'), false);
  assert.equal(rest.includes('item10'), false);
  assert.equal(M.noteBody('short text', 'Different title'), 'short text');
});

test('sanitizeMemory drops bad entries and keeps good ones', () => {
  const clean = M.sanitizeMemory({
    items: [
      { id: 'a', kind: 'page', title: 'A', url: 'https://x.test/', text: 'hello', tags: ['x', 'X'], createdAt: 1, updatedAt: 2 },
      { id: 'b', kind: 'nope', text: 'drop' },
      { kind: 'note', text: 'no id' },
      { id: 'c', kind: 'image', title: 'Pic', image: { file: 'c.png', mime: 'image/png', size: 5, src: 'https://x.test/c.png', dataUrl: 'data:x' } },
    ],
    collections: [{ id: 'col1', name: '  Work  ' }, { id: 5, name: 'bad' }],
  });
  assert.equal(clean.items.length, 2);
  assert.deepEqual(clean.items[0].tags, ['x']);
  assert.equal(clean.items[1].image.dataUrl, undefined);
  assert.equal(clean.items[1].image.file, 'c.png');
  assert.deepEqual(clean.collections, [{ id: 'col1', name: 'Work', createdAt: 0 }]);
  assert.deepEqual(M.sanitizeMemory(null), { items: [], collections: [] });
});

test('exportMemory returns the export shape', () => {
  const data = { items: [{ id: 'a' }], collections: [{ id: 'c', name: 'Work' }] };
  const out = M.exportMemory(data, { now: 0 });
  assert.equal(out.app, 'Orbit');
  assert.equal(out.format, 'orbit-memory');
  assert.equal(out.version, 1);
  assert.equal(out.exportedAt, new Date(0).toISOString());
  assert.deepEqual(out.items, data.items);
  assert.deepEqual(out.collections, data.collections);
  assert.deepEqual(M.exportMemory(null).items, []);
});

test('pickMemoryForAi ranks matching items and falls back to recent items', () => {
  const items = [
    { id: 'old', kind: 'note', title: 'Old note', text: 'orbit old', note: '', tags: [], url: '', updatedAt: 1 },
    { id: 'new', kind: 'note', title: 'New note', text: 'other new', note: '', tags: [], url: '', updatedAt: 9 },
    { id: 'match', kind: 'page', title: 'Orbit guide', text: 'orbit guide text', note: '', tags: [], url: 'https://orbit.test', updatedAt: 2 },
  ];
  assert.deepEqual(M.pickMemoryForAi(items, 'orbit', 8).map(it => it.id), ['match', 'old']);
  assert.deepEqual(M.pickMemoryForAi(items, 'no-such-word', 2).map(it => it.id), ['new', 'match']);
  assert.equal(M.itemContentKey({ kind: 'page', url: 'https://a.test' }), 'page:https://a.test');
  assert.equal(M.itemContentKey({ kind: 'note', text: 'hello' }), 'note:hello');
});
