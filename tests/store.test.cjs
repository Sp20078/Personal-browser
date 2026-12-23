'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { STORE_VERSION, migrate } = require('../lib/store-core.js');
const { createStore } = require('../electron/store.cjs');
const { createKeyVault } = require('../electron/ai.cjs');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-test-'));
}

test('migrate resets bad data and upgrades old files', () => {
  const empty = migrate(null);
  assert.equal(empty.reset, true);
  assert.equal(empty.data.version, STORE_VERSION);
  assert.equal(empty.data.ai.provider, 'none');
  assert.equal(migrate([]).reset, true);

  const old = migrate({ version: 0, ai: { provider: 'openai', model: 'gpt-x' }, extra: true });
  assert.equal(old.migrated, true);
  assert.equal(old.data.version, 1);
  assert.equal(old.data.ai.provider, 'openai');
  assert.equal(old.data.ai.model, 'gpt-x');
  assert.equal(old.data.ai.baseUrl, '');
  assert.equal(old.data.extra, true);
  assert.ok(Array.isArray(old.data.memory.items));

  const future = migrate({ version: 99, ai: { provider: 'openai', model: 'new' } });
  assert.equal(future.future, true);
  assert.equal(future.data.version, 99);
  assert.equal(future.data.ai.model, 'new');

  const bad = migrate({ version: 0, ai: { provider: 'evil', model: 5, baseUrl: {} } });
  assert.equal(bad.data.ai.provider, 'none');
  assert.equal(bad.data.ai.model, '');
  assert.equal(bad.data.ai.baseUrl, '');
});

test('migrate runs each version step in order and is idempotent', () => {
  const migrations = {
    1: d => ({ ...d, a: 1 }),
    2: d => ({ ...d, b: d.a + 1 }),
    3: d => ({ ...d, c: d.b * 10 }),
  };
  const out = migrate({ version: 0 }, { migrations, target: 3 });
  assert.equal(out.migrated, true);
  assert.equal(out.data.version, 3);
  assert.equal(out.data.a, 1);
  assert.equal(out.data.b, 2);
  assert.equal(out.data.c, 20);
  const again = migrate(out.data, { migrations, target: 3 });
  assert.equal(again.migrated, false);
  assert.equal(again.data.a, 1);
  assert.equal(again.data.c, 20);
});

test('createStore creates, updates and reloads the JSON file', () => {
  const dir = tempDir();
  const file = path.join(dir, 'orbit-store.json');
  try {
    const store = createStore(file);
    assert.equal(store.read().version, STORE_VERSION);
    assert.equal(fs.existsSync(file), false);
    store.update(d => {
      d.ai = { provider: 'ollama', model: 'llama3.1', baseUrl: '' };
      d.memory.items.push({ id: 'm1' });
    });
    assert.equal(fs.existsSync(file), true);
    const copy = store.read();
    copy.memory.items.push({ id: 'outside' });
    assert.equal(store.read().memory.items.length, 1);
    const again = createStore(file);
    assert.equal(again.read().ai.provider, 'ollama');
    assert.equal(again.read().memory.items.length, 1);
    assert.equal(again.lastError, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('createStore backs up a corrupt file and starts fresh', () => {
  const dir = tempDir();
  const file = path.join(dir, 'orbit-store.json');
  try {
    fs.writeFileSync(file, '{ not json');
    const store = createStore(file);
    assert.equal(store.read().version, STORE_VERSION);
    assert.match(store.lastError, /orbit-store\.json\.broken/);
    assert.equal(fs.readFileSync(file + '.broken', 'utf8'), '{ not json');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('createStore upgrades an old file on disk', () => {
  const dir = tempDir();
  const file = path.join(dir, 'orbit-store.json');
  try {
    fs.writeFileSync(file, JSON.stringify({ ai: { provider: 'openai', model: 'gpt-x' } }));
    const store = createStore(file);
    assert.equal(store.read().version, 1);
    assert.equal(store.read().ai.provider, 'openai');
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(saved.version, 1);
    assert.equal(saved.ai.model, 'gpt-x');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('key vault encrypts when possible and reads back plain files', () => {
  const dir = tempDir();
  const file = path.join(dir, 'orbit-ai-key.json');
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: v => Buffer.from(v.split('').reverse().join('')),
    decryptString: buf => buf.toString().split('').reverse().join(''),
  };
  try {
    const vault = createKeyVault({ filePath: file, safeStorage });
    assert.equal(vault.hasKey(), false);
    vault.saveKey('sk-secret-value');
    assert.equal(vault.getKey(), 'sk-secret-value');
    assert.equal(vault.hasKey(), true);
    const raw = fs.readFileSync(file, 'utf8');
    assert.equal(raw.includes('sk-secret-value'), false);
    assert.equal(JSON.parse(raw).protected, true);
    vault.clearKey();
    assert.equal(vault.getKey(), '');

    const plain = createKeyVault({ filePath: file, safeStorage: null });
    plain.saveKey('sk-plain');
    assert.equal(plain.getKey(), 'sk-plain');
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).protected, false);
    fs.writeFileSync(file, 'broken');
    assert.equal(vault.getKey(), '');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
