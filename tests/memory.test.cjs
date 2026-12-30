'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStore } = require('../electron/store.cjs');
const { createMemory, MAX_IMAGE_BYTES } = require('../electron/memory.cjs');

const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

function setup(fetchImpl, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-memory-test-'));
  const storePath = path.join(dir, 'orbit-store.json');
  const imagesDir = path.join(dir, 'orbit-memory');
  const store = createStore(storePath);
  const memory = createMemory({ store, imagesDir, fetchImpl, undoMs: options.undoMs });
  return { dir, storePath, imagesDir, store, memory };
}

test('memory saves pages and notes and keeps them after a reload', async () => {
  const ctx = setup();
  const page = await ctx.memory.save({ kind: 'page', title: 'Docs', url: 'https://example.com/docs', text: 'Some page body text' });
  assert.equal(page.ok, true);
  assert.equal(page.item.kind, 'page');
  const note = await ctx.memory.save({ kind: 'note', text: 'Remember the docs page' });
  assert.equal(note.ok, true);
  assert.equal(note.item.kind, 'note');
  const empty = await ctx.memory.save({ kind: 'note', text: '   ' });
  assert.equal(empty.ok, false);
  assert.match(empty.error, /Write/i);

  const again = createMemory({ store: createStore(ctx.storePath), imagesDir: ctx.imagesDir });
  const list = again.list();
  assert.equal(list.items.length, 2);
  assert.equal(list.items[0].id, note.item.id);
  assert.equal(list.items[1].title, 'Docs');
  fs.rmSync(ctx.dir, { recursive: true, force: true });
});

test('memory stores saved images as files and removes them with the item', async () => {
  const ctx = setup();
  const saved = await ctx.memory.save({ kind: 'image', title: 'Dot', url: 'https://example.com/page', imageSrc: GIF });
  assert.equal(saved.ok, true);
  assert.equal(saved.item.image.mime, 'image/gif');
  assert.equal(saved.item.image.src, '');
  assert.match(saved.item.image.file, /\.gif$/);
  const file = path.join(ctx.imagesDir, saved.item.image.file);
  assert.equal(fs.existsSync(file), true);
  assert.match(ctx.memory.imageData(saved.item.id), /^data:image\/gif;base64,/);
  assert.equal(ctx.memory.update(saved.item.id, { tags: 'pic', note: 'a dot' }).ok, true);
  assert.equal(ctx.memory.imageData('missing'), '');
  assert.equal(ctx.memory.remove(saved.item.id).ok, true);
  assert.equal(fs.existsSync(file), false);
  assert.equal(ctx.memory.list().items.length, 0);
  fs.rmSync(ctx.dir, { recursive: true, force: true });
});

test('memory loads remote images through the fetch function and checks type and size', async () => {
  const big = Buffer.alloc(MAX_IMAGE_BYTES + 1, 1);
  const fetchImpl = async (url) => {
    if (url.includes('big')) return { ok: true, headers: { get: () => 'image/png' }, arrayBuffer: async () => big };
    if (url.includes('html')) return { ok: true, headers: { get: () => 'text/html' }, arrayBuffer: async () => PNG_BYTES };
    if (url.includes('404')) return { ok: false, status: 404, headers: { get: () => 'image/png' }, arrayBuffer: async () => PNG_BYTES };
    return { ok: true, headers: { get: () => 'image/png' }, arrayBuffer: async () => PNG_BYTES };
  };
  const ctx = setup(fetchImpl);
  const ok = await ctx.memory.save({ kind: 'image', title: 'Remote PNG', imageSrc: 'https://example.com/pic.png' });
  assert.equal(ok.ok, true);
  assert.equal(ok.item.image.mime, 'image/png');
  assert.equal(ok.item.image.size, PNG_BYTES.length);
  assert.equal(ok.item.image.src, 'https://example.com/pic.png');
  assert.equal(ok.item.image.file, ok.item.id + '.png');
  assert.match(ctx.memory.imageData(ok.item.id), /^data:image\/png;base64,/);

  const tooBig = await ctx.memory.save({ kind: 'image', imageSrc: 'https://example.com/big.png' });
  assert.equal(tooBig.ok, false);
  assert.match(tooBig.error, /3 MB/);
  const html = await ctx.memory.save({ kind: 'image', imageSrc: 'https://example.com/html.png' });
  assert.equal(html.ok, false);
  assert.match(html.error, /supported image/);
  const notFound = await ctx.memory.save({ kind: 'image', imageSrc: 'https://example.com/404.png' });
  assert.equal(notFound.ok, false);
  const bad = await ctx.memory.save({ kind: 'image', imageSrc: 'file:///etc/passwd' });
  assert.equal(bad.ok, false);
  const badData = await ctx.memory.save({ kind: 'image', imageSrc: 'data:text/html;base64,PGgxPg==' });
  assert.equal(badData.ok, false);
  assert.equal(ctx.memory.list().items.length, 1);
  fs.rmSync(ctx.dir, { recursive: true, force: true });
});

test('memory edits notes, tags and collections', async () => {
  const ctx = setup();
  const item = (await ctx.memory.save({ kind: 'page', title: 'Page', text: 'Page text' })).item;
  const col = ctx.memory.addCollection('Work');
  assert.equal(col.ok, true);
  assert.equal(col.collection.name, 'Work');
  assert.equal(ctx.memory.addCollection('work').existed, true);
  assert.equal(ctx.memory.addCollection('   ').ok, false);
  const updated = ctx.memory.update(item.id, { note: 'Read later', tags: '#work, docs', collectionId: col.collection.id });
  assert.equal(updated.ok, true);
  assert.equal(updated.item.note, 'Read later');
  assert.deepEqual(updated.item.tags, ['work', 'docs']);
  assert.equal(updated.item.collectionId, col.collection.id);
  const missingCol = ctx.memory.update(item.id, { collectionId: 'nope' });
  assert.equal(missingCol.item.collectionId, '');
  assert.equal(ctx.memory.update('nope', { note: 'x' }).ok, false);
  assert.equal(ctx.memory.removeCollection(col.collection.id).ok, true);
  assert.equal(ctx.memory.removeCollection(col.collection.id).ok, false);
  assert.equal(ctx.memory.update(item.id, { collectionId: col.collection.id }).item.collectionId, '');
  fs.rmSync(ctx.dir, { recursive: true, force: true });
});

test('memory stops duplicate saves and refreshes a saved page', async () => {
  const ctx = setup();
  const first = await ctx.memory.save({ kind: 'page', title: 'Duplicate page', url: 'https://example.com/dup', text: 'First copy of the page text' });
  assert.equal(first.ok, true);
  assert.equal(Boolean(first.duplicate), false);
  ctx.memory.update(first.item.id, { note: 'Keep this note', tags: 'keep' });
  const second = await ctx.memory.save({ kind: 'page', title: 'Duplicate page', url: 'https://example.com/dup', text: 'Second copy of the page text' });
  assert.equal(second.ok, true);
  assert.equal(second.duplicate, true);
  assert.equal(second.item.id, first.item.id);
  assert.equal(second.item.text, 'Second copy of the page text');
  assert.equal(second.item.note, 'Keep this note');
  assert.deepEqual(second.item.tags, ['keep']);

  const selectionText = 'A selection saved twice';
  const s1 = await ctx.memory.save({ kind: 'selection', title: 'Duplicate page', url: 'https://example.com/dup', text: selectionText });
  const s2 = await ctx.memory.save({ kind: 'selection', title: 'Duplicate page', url: 'https://example.com/dup', text: selectionText });
  assert.equal(s2.duplicate, true);
  assert.equal(s2.item.id, s1.item.id);

  const n1 = await ctx.memory.save({ kind: 'note', text: 'A note saved twice' });
  const n2 = await ctx.memory.save({ kind: 'note', text: 'A note saved twice' });
  assert.equal(n2.duplicate, true);
  assert.equal(n2.item.id, n1.item.id);

  const i1 = await ctx.memory.save({ kind: 'image', title: 'Dot', imageSrc: GIF });
  const i2 = await ctx.memory.save({ kind: 'image', title: 'Dot again', imageSrc: GIF });
  assert.equal(i2.duplicate, true);
  assert.equal(i2.item.id, i1.item.id);
  assert.equal(ctx.memory.list().items.length, 4);
  assert.equal(fs.readdirSync(ctx.imagesDir).length, 1);
  fs.rmSync(ctx.dir, { recursive: true, force: true });
});

test('memory stops duplicate saves for remote images with the same address', async () => {
  const PNG_BYTES_LOCAL = PNG_BYTES;
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return { ok: true, headers: { get: () => 'image/png' }, arrayBuffer: async () => PNG_BYTES_LOCAL }; };
  const ctx = setup(fetchImpl);
  const a = await ctx.memory.save({ kind: 'image', title: 'Remote', imageSrc: 'https://example.com/same.png' });
  const b = await ctx.memory.save({ kind: 'image', title: 'Remote', imageSrc: 'https://example.com/same.png' });
  assert.equal(b.duplicate, true);
  assert.equal(b.item.id, a.item.id);
  assert.equal(ctx.memory.list().items.length, 1);
  assert.equal(fs.readdirSync(ctx.imagesDir).length, 1);
  assert.ok(calls >= 1);
  fs.rmSync(ctx.dir, { recursive: true, force: true });
});

test('memory exports JSON with embedded images', async () => {
  const ctx = setup();
  await ctx.memory.save({ kind: 'page', title: 'Export page', text: 'Page body' });
  const image = (await ctx.memory.save({ kind: 'image', title: 'Dot', imageSrc: GIF })).item;
  ctx.memory.addCollection('Reading');
  const data = ctx.memory.exportData();
  assert.equal(data.format, 'orbit-memory');
  assert.equal(data.version, 1);
  assert.equal(data.items.length, 2);
  assert.equal(data.collections.length, 1);
  const exportedImage = data.items.find(it => it.id === image.id);
  assert.match(exportedImage.image.dataUrl, /^data:image\/gif;base64,/);
  const file = path.join(ctx.dir, 'export.json');
  ctx.memory.exportToFile(file);
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(parsed.items.length, 2);
  assert.match(parsed.items.find(it => it.kind === 'image').image.dataUrl, /^data:image\/gif;base64,/);
  fs.rmSync(ctx.dir, { recursive: true, force: true });
});

test('memory can undo item and collection deletes and keeps an image until the undo window ends', async () => {
  const ctx = setup(null, { undoMs: 30 });
  const saved = await ctx.memory.save({ kind: 'image', title: 'Dot', imageSrc: GIF });
  const file = path.join(ctx.imagesDir, saved.item.image.file);
  const removed = ctx.memory.remove(saved.item.id, { undo: true });
  assert.equal(removed.ok, true);
  assert.ok(removed.undoToken);
  assert.equal(removed.undoMs, 30);
  assert.equal(ctx.memory.list().items.length, 0);
  assert.equal(fs.existsSync(file), true, 'image stays during the undo window');
  const restored = ctx.memory.restore(removed.undoToken);
  assert.equal(restored.ok, true);
  assert.equal(ctx.memory.list().items.length, 1);
  assert.equal(ctx.memory.restore(removed.undoToken).ok, false, 'undo token works once');

  const col = ctx.memory.addCollection('Work').collection;
  ctx.memory.update(saved.item.id, { collectionId: col.id });
  const colRemoved = ctx.memory.removeCollection(col.id, { undo: true });
  assert.equal(colRemoved.ok, true);
  assert.equal(ctx.memory.list().collections.length, 0);
  assert.equal(ctx.memory.list().items[0].collectionId, '');
  const colRestored = ctx.memory.restore(colRemoved.undoToken);
  assert.equal(colRestored.ok, true);
  assert.equal(colRestored.collection.name, 'Work');
  assert.equal(ctx.memory.list().collections.length, 1);
  assert.equal(ctx.memory.list().items[0].collectionId, col.id);

  const gone = ctx.memory.remove(saved.item.id, { undo: true });
  assert.ok(gone.undoToken);
  await new Promise(resolve => setTimeout(resolve, 70));
  assert.equal(fs.existsSync(file), false, 'image file is removed after the undo window');
  assert.equal(ctx.memory.restore(gone.undoToken).ok, false);
  fs.rmSync(ctx.dir, { recursive: true, force: true });
});

test('memory imports an export file, keeps images and skips duplicates', async () => {
  const source = setup();
  await source.memory.save({ kind: 'page', title: 'Import page', url: 'https://example.com/import', text: 'Saved page text for import' });
  const image = (await source.memory.save({ kind: 'image', title: 'Dot', imageSrc: GIF })).item;
  source.memory.addCollection('Reading');
  const exported = source.memory.exportData();
  const file = path.join(source.dir, 'memory-export.json');
  source.memory.exportToFile(file);

  const target = setup();
  const imported = target.memory.importFile(file);
  assert.equal(imported.ok, true);
  assert.equal(imported.added, 2);
  assert.equal(imported.collectionsAdded, 1);
  assert.equal(imported.skipped, 0);
  const list = target.memory.list();
  assert.equal(list.items.length, 2);
  assert.equal(list.collections.length, 1);
  assert.equal(list.collections[0].name, 'Reading');
  const copiedImage = list.items.find(it => it.kind === 'image');
  assert.equal(copiedImage.id, image.id);
  assert.match(target.memory.imageData(copiedImage.id), /^data:image\/gif;base64,/);
  assert.equal(fs.existsSync(path.join(target.imagesDir, copiedImage.image.file)), true);

  const again = target.memory.importData(exported);
  assert.equal(again.ok, true);
  assert.equal(again.added, 0);
  assert.equal(again.skipped, 2);
  assert.equal(again.collectionsAdded, 0);
  assert.equal(target.memory.list().items.length, 2);

  assert.equal(target.memory.importData('not json').ok, false);
  assert.equal(target.memory.importData({ format: 'other', items: [] }).ok, false);
  assert.equal(target.memory.importFile(path.join(target.dir, 'missing.json')).ok, false);
  fs.rmSync(source.dir, { recursive: true, force: true });
  fs.rmSync(target.dir, { recursive: true, force: true });
});

test('memory sync folder merges two devices, newer edits and deletes', async () => {
  const a = setup(null, { undoMs: 20 });
  const b = setup(null, { undoMs: 20 });
  const syncDir = path.join(a.dir, 'synced');
  fs.mkdirSync(syncDir, { recursive: true });
  try {
    const col = a.memory.addCollection('Work').collection;
    const page = (await a.memory.save({ kind: 'page', title: 'Shared page', url: 'https://example.com/shared', text: 'Shared page body', collectionId: col.id })).item;
    const image = (await a.memory.save({ kind: 'image', title: 'Dot', imageSrc: GIF })).item;
    const first = a.memory.setSyncFolder(syncDir);
    assert.equal(first.ok, true);
    assert.equal(fs.existsSync(path.join(syncDir, 'orbit-memory-sync.json')), true);
    assert.equal(a.memory.syncStatus().folder, syncDir);

    const pull = b.memory.setSyncFolder(syncDir);
    assert.equal(pull.ok, true);
    let listB = b.memory.list();
    assert.equal(listB.items.length, 2);
    assert.equal(listB.collections.length, 1);
    assert.equal(listB.collections[0].name, 'Work');
    assert.equal(listB.items.find(it => it.id === page.id).collectionId, col.id);
    assert.match(b.memory.imageData(image.id), /^data:image\/gif;base64,/);
    assert.equal(b.memory.syncStatus().folder, syncDir);

    b.memory.update(page.id, { note: 'from B' });
    await b.memory.save({ kind: 'note', text: 'Note from B' });
    assert.equal(a.memory.syncNow().ok, true);
    let listA = a.memory.list();
    assert.equal(listA.items.find(it => it.id === page.id).note, 'from B');
    const noteB = listA.items.find(it => it.kind === 'note');
    assert.ok(noteB);

    a.memory.remove(noteB.id);
    assert.equal(b.memory.syncNow().ok, true);
    assert.equal(b.memory.list().items.some(it => it.kind === 'note'), false, 'delete reaches the other device');

    await new Promise(resolve => setTimeout(resolve, 5));
    b.memory.update(page.id, { note: 'older from B' });
    await new Promise(resolve => setTimeout(resolve, 5));
    a.memory.update(page.id, { note: 'newer from A' });
    assert.equal(b.memory.syncNow().ok, true);
    assert.equal(a.memory.list().items.find(it => it.id === page.id).note, 'newer from A');
    assert.equal(b.memory.list().items.find(it => it.id === page.id).note, 'newer from A');

    a.memory.removeCollection(col.id);
    assert.equal(b.memory.syncNow().ok, true);
    assert.equal(b.memory.list().collections.length, 0);
    assert.equal(b.memory.list().items.find(it => it.id === page.id).collectionId, '');

    const badDir = path.join(a.dir, 'bad-sync');
    fs.mkdirSync(badDir, { recursive: true });
    fs.writeFileSync(path.join(badDir, 'orbit-memory-sync.json'), 'not json');
    const bad = b.memory.setSyncFolder(badDir);
    assert.equal(bad.ok, false);
    assert.match(bad.error, /sync file/i);
    assert.equal(b.memory.syncStatus().folder, badDir);
    assert.equal(b.memory.setSyncFolder(path.join(a.dir, 'missing')).ok, false);
  } finally {
    fs.rmSync(a.dir, { recursive: true, force: true });
    fs.rmSync(b.dir, { recursive: true, force: true });
  }
});

test('memory sync saves a backup and lists an item overwritten by a newer remote copy', async () => {
  const a = setup(null, { undoMs: 20 });
  const b = setup(null, { undoMs: 20 });
  const syncDir = path.join(a.dir, 'synced');
  fs.mkdirSync(syncDir, { recursive: true });
  try {
    const page = (await a.memory.save({ kind: 'page', title: 'Conflict page', url: 'https://example.com/conflict', text: 'Shared page body' })).item;
    assert.equal(a.memory.setSyncFolder(syncDir).ok, true);
    assert.equal(b.memory.setSyncFolder(syncDir).ok, true);

    const localStamp = Date.now();
    b.store.update(data => {
      const item = data.memory.items.find(it => it.id === page.id);
      item.note = 'old copy on B';
      item.updatedAt = localStamp;
    });
    await new Promise(resolve => setTimeout(resolve, 8));
    a.memory.update(page.id, { note: 'new copy on A' });

    const synced = b.memory.syncNow();
    assert.equal(synced.ok, true);
    assert.equal(synced.overwritten.length, 1);
    assert.equal(synced.overwritten[0].id, page.id);
    assert.equal(synced.overwritten[0].reason, 'newer');
    assert.equal(synced.overwritten[0].title, 'Conflict page');
    assert.match(synced.backupFile, /^orbit-memory-sync-backup-.*\.json$/);
    assert.equal(b.memory.list().items.find(it => it.id === page.id).note, 'new copy on A');

    const conflicts = b.memory.syncStatus().conflicts;
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].id, page.id);
    assert.equal(conflicts[0].backupFile, synced.backupFile);
    const backupDir = path.join(syncDir, 'orbit-memory-backups');
    const backupPath = path.join(backupDir, synced.backupFile);
    assert.equal(fs.existsSync(backupPath), true);
    const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert.equal(backup.format, 'orbit-memory-sync-backup');
    assert.equal(backup.local.items.find(it => it.id === page.id).note, 'old copy on B');
    assert.equal(backup.remote.items.find(it => it.id === page.id).note, 'new copy on A');

    const beforeCount = fs.readdirSync(backupDir).filter(name => name.endsWith('.json')).length;
    const again = b.memory.syncNow();
    assert.equal(again.ok, true);
    assert.equal(again.overwritten.length, 0);
    assert.equal(b.memory.syncStatus().conflicts.length, 1, 'an unresolved conflict stays listed');
    const afterCount = fs.readdirSync(backupDir).filter(name => name.endsWith('.json')).length;
    assert.equal(afterCount, beforeCount + 1, 'each sync writes a backup first');

    assert.equal(b.memory.dismissSyncConflicts().ok, true);
    assert.equal(b.memory.syncStatus().conflicts.length, 0);
  } finally {
    fs.rmSync(a.dir, { recursive: true, force: true });
    fs.rmSync(b.dir, { recursive: true, force: true });
  }
});

test('memory sync restore brings back an overwritten local copy and syncs it to the other device', async () => {
  const a = setup(null, { undoMs: 20 });
  const b = setup(null, { undoMs: 20 });
  const syncDir = path.join(a.dir, 'synced');
  fs.mkdirSync(syncDir, { recursive: true });
  try {
    const page = (await a.memory.save({ kind: 'page', title: 'Restore page', url: 'https://example.com/restore', text: 'Shared page body' })).item;
    assert.equal(a.memory.setSyncFolder(syncDir).ok, true);
    assert.equal(b.memory.setSyncFolder(syncDir).ok, true);
    const localStamp = Date.now();
    b.store.update(data => {
      const item = data.memory.items.find(it => it.id === page.id);
      item.note = 'B version to restore';
      item.updatedAt = localStamp;
    });
    await new Promise(resolve => setTimeout(resolve, 8));
    a.memory.update(page.id, { note: 'A newer version' });
    assert.equal(b.memory.syncNow().ok, true);
    assert.equal(b.memory.list().items.find(it => it.id === page.id).note, 'A newer version');

    const restored = b.memory.restoreSyncConflict(page.id);
    assert.equal(restored.ok, true);
    assert.equal(restored.item.note, 'B version to restore');
    assert.equal(b.memory.list().items.find(it => it.id === page.id).note, 'B version to restore');
    assert.equal(b.memory.syncStatus().conflicts.length, 0);

    assert.equal(a.memory.syncNow().ok, true);
    assert.equal(a.memory.list().items.find(it => it.id === page.id).note, 'B version to restore');
    assert.equal(b.memory.restoreSyncConflict(page.id).ok, false, 'restored item leaves the conflict list');
  } finally {
    fs.rmSync(a.dir, { recursive: true, force: true });
    fs.rmSync(b.dir, { recursive: true, force: true });
  }
});

test('memory sync lists an item as a conflict when the two saved times are far apart', async () => {
  const a = setup(null, { undoMs: 20 });
  const b = setup(null, { undoMs: 20 });
  const syncDir = path.join(a.dir, 'synced');
  fs.mkdirSync(syncDir, { recursive: true });
  const syncPath = path.join(syncDir, 'orbit-memory-sync.json');
  try {
    const page = (await a.memory.save({ kind: 'page', title: 'Clock page', url: 'https://example.com/clock', text: 'Shared page body' })).item;
    assert.equal(a.memory.setSyncFolder(syncDir).ok, true);
    assert.equal(b.memory.setSyncFolder(syncDir).ok, true);

    const base = Date.now();
    const fastStamp = base + 2 * 60 * 60 * 1000;
    /* Computer A has a clock that is two hours fast. */
    const remote = JSON.parse(fs.readFileSync(syncPath, 'utf8'));
    const remoteItem = remote.items.find(it => it.id === page.id);
    remoteItem.note = 'copy from the fast clock';
    remoteItem.updatedAt = fastStamp;
    fs.writeFileSync(syncPath, JSON.stringify(remote, null, 2), { mode: 0o600 });
    b.store.update(data => {
      const item = data.memory.items.find(it => it.id === page.id);
      item.note = 'copy from B';
      item.updatedAt = base;
    });

    const synced = b.memory.syncNow();
    assert.equal(synced.ok, true);
    assert.equal(synced.overwritten.length, 1, 'the item is listed as a conflict');
    assert.equal(synced.overwritten[0].id, page.id);
    assert.equal(synced.overwritten[0].reason, 'clock');
    assert.equal(synced.overwritten[0].localUpdatedAt, base);
    assert.equal(synced.overwritten[0].incomingUpdatedAt, fastStamp);
    assert.equal(b.memory.list().items.find(it => it.id === page.id).note, 'copy from B', 'Orbit keeps the local copy and does not pick one');

    const conflict = b.memory.syncStatus().conflicts[0];
    assert.equal(conflict.reason, 'clock');
    const backup = JSON.parse(fs.readFileSync(path.join(syncDir, 'orbit-memory-backups', conflict.backupFile), 'utf8'));
    assert.equal(backup.local.items.find(it => it.id === page.id).note, 'copy from B');
    assert.equal(backup.remote.items.find(it => it.id === page.id).note, 'copy from the fast clock');

    const written = JSON.parse(fs.readFileSync(syncPath, 'utf8'));
    assert.equal(written.items.find(it => it.id === page.id).note, 'copy from B', 'the sync file keeps the local copy');
  } finally {
    fs.rmSync(a.dir, { recursive: true, force: true });
    fs.rmSync(b.dir, { recursive: true, force: true });
  }
});

test('memory sync lists a conflict for a slow remote clock and restore brings back the other copy', async () => {
  const a = setup(null, { undoMs: 20 });
  const b = setup(null, { undoMs: 20 });
  const syncDir = path.join(a.dir, 'synced');
  fs.mkdirSync(syncDir, { recursive: true });
  const syncPath = path.join(syncDir, 'orbit-memory-sync.json');
  try {
    const page = (await a.memory.save({ kind: 'page', title: 'Slow clock page', url: 'https://example.com/slow', text: 'Shared page body' })).item;
    assert.equal(a.memory.setSyncFolder(syncDir).ok, true);
    assert.equal(b.memory.setSyncFolder(syncDir).ok, true);

    const base = Date.now();
    const fastStamp = base + 3 * 60 * 60 * 1000;
    /* Computer A has a clock that is three hours behind B. */
    const remote = JSON.parse(fs.readFileSync(syncPath, 'utf8'));
    const remoteItem = remote.items.find(it => it.id === page.id);
    remoteItem.note = 'copy from the slow clock';
    remoteItem.updatedAt = base - 1000;
    fs.writeFileSync(syncPath, JSON.stringify(remote, null, 2), { mode: 0o600 });
    a.store.update(data => {
      const item = data.memory.items.find(it => it.id === page.id);
      item.note = 'copy from the slow clock';
      item.updatedAt = base - 1000;
    });
    b.store.update(data => {
      const item = data.memory.items.find(it => it.id === page.id);
      item.note = 'copy from B';
      item.updatedAt = fastStamp;
    });

    const synced = b.memory.syncNow();
    assert.equal(synced.ok, true);
    assert.equal(synced.overwritten.length, 1, 'the item is listed as a conflict instead of picking the newer time');
    assert.equal(synced.overwritten[0].reason, 'clock');
    assert.equal(b.memory.list().items.find(it => it.id === page.id).note, 'copy from B');

    const restored = b.memory.restoreSyncConflict(page.id);
    assert.equal(restored.ok, true);
    assert.equal(restored.item.note, 'copy from the slow clock', 'restore brings back the other computer copy');
    assert.equal(a.memory.syncNow().ok, true);
    assert.equal(a.memory.list().items.find(it => it.id === page.id).note, 'copy from the slow clock');
  } finally {
    fs.rmSync(a.dir, { recursive: true, force: true });
    fs.rmSync(b.dir, { recursive: true, force: true });
  }
});

test('memory sync merges again when the sync file changes before Orbit writes it', async () => {
  const a = setup(null, { undoMs: 20 });
  const b = setup(null, { undoMs: 20 });
  const syncDir = path.join(a.dir, 'synced');
  fs.mkdirSync(syncDir, { recursive: true });
  const syncPath = path.join(syncDir, 'orbit-memory-sync.json');
  try {
    const page = (await a.memory.save({ kind: 'page', title: 'Shared page', url: 'https://example.com/shared', text: 'Shared page body' })).item;
    assert.equal(a.memory.setSyncFolder(syncDir).ok, true);
    assert.equal(b.memory.setSyncFolder(syncDir).ok, true);

    const now = Date.now();
    const localNote = { id: 'note-from-b', kind: 'note', title: 'Note from B', url: '', text: 'Saved on B before sync', note: '', tags: [], collectionId: '', image: null, createdAt: now, updatedAt: now };
    b.store.update(data => { data.memory.items.push(localNote); });

    const remoteText = fs.readFileSync(syncPath, 'utf8');
    const changedRemote = JSON.parse(remoteText);
    changedRemote.items.push({ id: 'note-from-a', kind: 'note', title: 'Note from A', url: '', text: 'Saved on A at the same time', note: '', tags: [], collectionId: '', image: null, createdAt: now, updatedAt: now });
    const changedText = JSON.stringify(changedRemote, null, 2);

    /* Another computer writes the sync file right after Orbit reads the old copy. */
    const realReadFileSync = fs.readFileSync;
    let injected = false;
    fs.readFileSync = function (file, ...rest) {
      const result = realReadFileSync.call(fs, file, ...rest);
      if (!injected && String(file) === syncPath) {
        injected = true;
        fs.writeFileSync(syncPath, changedText, { mode: 0o600 });
      }
      return result;
    };
    let synced;
    try {
      synced = b.memory.syncNow();
    } finally {
      fs.readFileSync = realReadFileSync;
    }

    assert.equal(injected, true);
    assert.equal(synced.ok, true);
    assert.equal(synced.overwritten.length, 0);
    const itemsB = b.memory.list().items;
    assert.equal(itemsB.length, 3);
    assert.ok(itemsB.some(it => it.id === page.id));
    assert.ok(itemsB.some(it => it.id === 'note-from-b'));
    assert.ok(itemsB.some(it => it.id === 'note-from-a'), 'the other computer change is kept');

    const finalSync = JSON.parse(fs.readFileSync(syncPath, 'utf8'));
    const ids = finalSync.items.map(it => it.id);
    assert.ok(ids.includes(page.id));
    assert.ok(ids.includes('note-from-b'));
    assert.ok(ids.includes('note-from-a'));

    const backupDir = path.join(syncDir, 'orbit-memory-backups');
    const backups = fs.readdirSync(backupDir)
      .filter(name => name.startsWith('orbit-memory-sync-backup-'))
      .map(name => JSON.parse(fs.readFileSync(path.join(backupDir, name), 'utf8')));
    assert.ok(backups.some(backup => backup.remote && backup.remote.items.some(it => it.id === 'note-from-a')), 'the backup keeps the fresh remote copy');
  } finally {
    fs.rmSync(a.dir, { recursive: true, force: true });
    fs.rmSync(b.dir, { recursive: true, force: true });
  }
});

test('memory sync stops without a local change when the sync file keeps changing', async () => {
  const a = setup(null, { undoMs: 20 });
  const b = setup(null, { undoMs: 20 });
  const syncDir = path.join(a.dir, 'synced');
  fs.mkdirSync(syncDir, { recursive: true });
  const syncPath = path.join(syncDir, 'orbit-memory-sync.json');
  try {
    await a.memory.save({ kind: 'note', text: 'Shared note' });
    assert.equal(a.memory.setSyncFolder(syncDir).ok, true);
    assert.equal(b.memory.setSyncFolder(syncDir).ok, true);
    const before = b.memory.list().items.length;
    const backupDir = path.join(syncDir, 'orbit-memory-backups');
    const backupsBefore = fs.readdirSync(backupDir).filter(name => name.endsWith('.json')).length;

    const now = Date.now();
    const localNote = { id: 'note-from-b', kind: 'note', title: 'Note from B', url: '', text: 'Saved on B before sync', note: '', tags: [], collectionId: '', image: null, createdAt: now, updatedAt: now };
    b.store.update(data => { data.memory.items.push(localNote); });

    /* The sync file changes on every read, so the check before the write always fails. */
    const realReadFileSync = fs.readFileSync;
    let churn = 0;
    fs.readFileSync = function (file, ...rest) {
      const result = realReadFileSync.call(fs, file, ...rest);
      if (String(file) === syncPath) {
        churn += 1;
        const data = JSON.parse(result);
        data.items.push({ id: 'churn-' + churn, kind: 'note', title: 'Churn ' + churn, url: '', text: 'Change ' + churn, note: '', tags: [], collectionId: '', image: null, createdAt: now, updatedAt: now });
        fs.writeFileSync(syncPath, JSON.stringify(data, null, 2), { mode: 0o600 });
      }
      return result;
    };
    let synced;
    try {
      synced = b.memory.syncNow();
    } finally {
      fs.readFileSync = realReadFileSync;
    }

    assert.equal(synced.ok, false);
    assert.match(synced.error, /kept changing/i);
    assert.ok(churn >= 4);
    const itemsB = b.memory.list().items;
    assert.equal(itemsB.length, before + 1);
    assert.ok(itemsB.some(it => it.id === 'note-from-b'));
    assert.equal(itemsB.some(it => it.id.startsWith('churn-')), false, 'no remote item is half-applied');
    const backupsAfter = fs.readdirSync(backupDir).filter(name => name.endsWith('.json')).length;
    assert.equal(backupsAfter, backupsBefore, 'no backup is written for an uncommitted sync');
  } finally {
    fs.rmSync(a.dir, { recursive: true, force: true });
    fs.rmSync(b.dir, { recursive: true, force: true });
  }
});

test('memory sync lists an item removed by a remote delete and restore keeps it after the delete mark', async () => {
  const a = setup(null, { undoMs: 20 });
  const b = setup(null, { undoMs: 20 });
  const syncDir = path.join(a.dir, 'synced');
  fs.mkdirSync(syncDir, { recursive: true });
  try {
    const page = (await a.memory.save({ kind: 'page', title: 'Deleted page', url: 'https://example.com/deleted', text: 'Shared page body' })).item;
    assert.equal(a.memory.setSyncFolder(syncDir).ok, true);
    assert.equal(b.memory.setSyncFolder(syncDir).ok, true);
    a.memory.remove(page.id);

    const synced = b.memory.syncNow();
    assert.equal(synced.ok, true);
    assert.equal(b.memory.list().items.some(it => it.id === page.id), false);
    assert.equal(synced.overwritten.length, 1);
    assert.equal(synced.overwritten[0].reason, 'deleted');
    const conflict = b.memory.syncStatus().conflicts[0];
    const backup = JSON.parse(fs.readFileSync(path.join(syncDir, 'orbit-memory-backups', conflict.backupFile), 'utf8'));
    assert.equal(backup.local.items.find(it => it.id === page.id).title, 'Deleted page');

    const restored = b.memory.restoreSyncConflict(page.id);
    assert.equal(restored.ok, true);
    assert.equal(b.memory.list().items.find(it => it.id === page.id).title, 'Deleted page');
    assert.equal(b.memory.syncStatus().conflicts.length, 0);

    assert.equal(a.memory.syncNow().ok, true);
    assert.equal(a.memory.list().items.some(it => it.id === page.id), true, 'restored item returns to the other device');
  } finally {
    fs.rmSync(a.dir, { recursive: true, force: true });
    fs.rmSync(b.dir, { recursive: true, force: true });
  }
});
