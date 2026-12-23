'use strict';

/* Pure helpers for Orbit's local JSON store. Shared by Electron main and tests. */
const STORE_VERSION = 1;
const AI_IDS = ['none', 'openai', 'openrouter', 'ollama', 'custom'];

function defaultStore() {
  return {
    version: STORE_VERSION,
    ai: { provider: 'none', model: '', baseUrl: '' },
    memory: { items: [], collections: [] },
    sessions: { saved: [] },
    prefs: { aiDisabledSites: [] },
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function mergeDefaults(data, base) {
  const out = isObject(data) ? data : {};
  for (const [key, value] of Object.entries(base)) {
    if (Array.isArray(value)) {
      if (!Array.isArray(out[key])) out[key] = clone(value);
    } else if (isObject(value)) {
      out[key] = mergeDefaults(out[key], value);
    } else if (out[key] === undefined) {
      out[key] = value;
    }
  }
  return out;
}

function sanitizeStore(data) {
  const out = mergeDefaults(isObject(data) ? data : {}, defaultStore());
  const ai = out.ai;
  if (!AI_IDS.includes(ai.provider)) ai.provider = 'none';
  ai.model = typeof ai.model === 'string' ? ai.model.slice(0, 80) : '';
  ai.baseUrl = typeof ai.baseUrl === 'string' ? ai.baseUrl.slice(0, 300) : '';
  out.prefs.aiDisabledSites = out.prefs.aiDisabledSites
    .filter(site => typeof site === 'string' && site)
    .slice(0, 500);
  return out;
}

/*
 * Migrations are keyed by the version they produce. Add a new function and
 * raise STORE_VERSION when the shape changes; old files step through each one.
 */
const MIGRATIONS = {
  1: (data) => {
    // Version 0 was an unversioned plain object. Version 1 adds the schema version.
    return { ...data };
  },
};

function migrate(raw, options = {}) {
  const migrations = options.migrations || MIGRATIONS;
  const target = Number.isInteger(options.target) ? options.target : STORE_VERSION;
  if (!isObject(raw)) return { data: defaultStore(), migrated: false, reset: true };
  const start = Number.isInteger(raw.version) && raw.version >= 0 ? raw.version : 0;
  if (start > target) return { data: sanitizeStore(raw), migrated: false, future: true };
  let data = clone(raw);
  let migrated = false;
  for (let v = start + 1; v <= target; v++) {
    const step = migrations[v];
    if (typeof step === 'function') {
      const next = step(data);
      data = isObject(next) ? next : data;
    }
    data.version = v;
    migrated = true;
  }
  const out = sanitizeStore(data);
  out.version = target;
  return { data: out, migrated, reset: false };
}

module.exports = { STORE_VERSION, defaultStore, migrate, sanitizeStore, clone };
