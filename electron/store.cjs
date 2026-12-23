'use strict';

/* Local JSON store for Orbit. Lives in Electron user data and survives restarts. */
const fs = require('node:fs');
const path = require('node:path');
const { STORE_VERSION, defaultStore, migrate } = require('../lib/store-core.js');

function createStore(filePath) {
  let data = defaultStore();
  let lastError = null;

  function save() {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = filePath + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, filePath);
  }

  function load() {
    let text;
    try {
      text = fs.readFileSync(filePath, 'utf8');
    } catch {
      data = defaultStore();
      lastError = null;
      return;
    }
    let raw = null;
    try { raw = JSON.parse(text); } catch { raw = null; }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      try { fs.copyFileSync(filePath, filePath + '.broken'); } catch { /* keep going with a fresh store */ }
      lastError = 'The local store file could not be read. A copy was kept as orbit-store.json.broken.';
      data = defaultStore();
      return;
    }
    const result = migrate(raw);
    data = result.data;
    if (result.migrated || result.reset || JSON.stringify(raw) !== JSON.stringify(data)) {
      try { save(); } catch { lastError = 'Could not save the upgraded local store.'; }
    }
  }

  load();

  return {
    filePath,
    get lastError() { return lastError; },
    read() {
      return JSON.parse(JSON.stringify(data));
    },
    update(mutator) {
      const draft = JSON.parse(JSON.stringify(data));
      const result = typeof mutator === 'function' ? mutator(draft) : null;
      data = (result && typeof result === 'object' && !Array.isArray(result)) ? result : draft;
      data.version = STORE_VERSION;
      save();
      return this.read();
    },
  };
}

module.exports = { createStore };
