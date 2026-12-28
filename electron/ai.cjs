'use strict';

/* Orbit AI provider layer. Keys stay in this (main) process, in a separate file. */
const fs = require('node:fs');
const path = require('node:path');
const ai = require('../lib/ai-core.js');

function createKeyVault({ filePath, safeStorage }) {
  function canEncrypt() {
    try { return Boolean(safeStorage && safeStorage.isEncryptionAvailable()); } catch { return false; }
  }
  function writeFile(obj) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(obj), { mode: 0o600 });
  }
  function saveKey(key) {
    const value = String(key || '').trim();
    if (!value) return clearKey();
    if (canEncrypt()) writeFile({ protected: true, value: safeStorage.encryptString(value).toString('base64') });
    else writeFile({ protected: false, value });
    return true;
  }
  function clearKey() {
    try { fs.rmSync(filePath, { force: true }); } catch { /* already gone */ }
    return true;
  }
  function getKey() {
    let raw;
    try { raw = JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch { return ''; }
    if (!raw || typeof raw.value !== 'string') return '';
    if (raw.protected) {
      try { return safeStorage.decryptString(Buffer.from(raw.value, 'base64')); } catch { return ''; }
    }
    return raw.value;
  }
  return { saveKey, clearKey, getKey, hasKey: () => Boolean(getKey()) };
}

function createAssistant({ store, vault, fetchImpl, logger }) {
  const log = typeof logger === 'function' ? logger : () => {};

  function readSettings() {
    const data = store.read();
    const s = data && data.ai && typeof data.ai === 'object' ? data.ai : {};
    return {
      provider: ai.PROVIDERS[s.provider] ? s.provider : 'none',
      model: typeof s.model === 'string' ? s.model : '',
      baseUrl: typeof s.baseUrl === 'string' ? s.baseUrl : '',
    };
  }

  function status() {
    const s = readSettings();
    const p = ai.PROVIDERS[s.provider];
    const model = s.model || p.defaultModel;
    const baseUrl = p.id === 'custom' ? s.baseUrl : p.baseUrl;
    const hasKey = vault.hasKey();
    const configured = p.id !== 'none' && Boolean(model) && Boolean(baseUrl) && (!p.needsKey || hasKey);
    return {
      provider: p.id,
      providerName: p.name,
      model,
      baseUrl: p.id === 'custom' ? s.baseUrl : '',
      hasKey,
      needsKey: p.needsKey,
      configured,
      providers: ai.providerList(),
    };
  }

  function configure(input = {}) {
    const p = ai.PROVIDERS[input.provider];
    if (!p) return { ok: false, error: 'Unknown AI provider' };
    const model = String(input.model || '').trim().slice(0, 80) || p.defaultModel;
    let baseUrl = '';
    if (p.id === 'custom') {
      baseUrl = ai.normalizeBaseUrl(input.baseUrl || '');
      if (!baseUrl) return { ok: false, error: 'Enter an https:// address, or http://localhost, for the custom provider' };
    }
    if (p.id !== 'none' && !model) return { ok: false, error: 'Enter a model name' };
    store.update(data => { data.ai = { provider: p.id, model, baseUrl }; });
    if (input.clearKey) vault.clearKey();
    else if (typeof input.apiKey === 'string' && input.apiKey.trim()) vault.saveKey(input.apiKey);
    return { ok: true, status: status() };
  }

  function clearKey() {
    vault.clearKey();
    return { ok: true, status: status() };
  }

  async function summarize(input = {}) {
    const mode = ai.MODES.includes(input.mode) ? input.mode : 'summary';
    const question = typeof input.question === 'string' ? input.question.trim().slice(0, 1000) : '';
    const isMemory = mode === 'memory' || mode === 'memory-ask';
    const pages = isMemory ? [] : (Array.isArray(input.pages)
      ? input.pages.filter(p => p && typeof p.text === 'string' && p.text.trim()).slice(0, 6)
      : []);
    const memoryItems = isMemory && Array.isArray(input.memoryItems)
      ? input.memoryItems.filter(it => it && typeof it === 'object' && (it.text || it.note || it.title)).slice(0, 8)
      : [];
    if (isMemory) {
      if (!memoryItems.length) return { ok: false, error: 'Save something to Memory first.' };
    } else if (!pages.length) {
      return { ok: false, error: 'There is no page text to send.' };
    }
    if ((mode === 'ask' || mode === 'memory-ask') && !question) return { ok: false, error: 'Type a question first.' };
    const s = readSettings();
    const p = ai.PROVIDERS[s.provider];
    if (p.id === 'none') return { ok: false, error: 'AI is off. Choose a provider in the assistant settings.' };
    const model = s.model || p.defaultModel;
    const baseUrl = p.id === 'custom' ? s.baseUrl : p.baseUrl;
    if (!model || !baseUrl) return { ok: false, error: 'Finish the AI setup first.' };
    const apiKey = vault.getKey();
    if (p.needsKey && !apiKey) return { ok: false, error: 'Add an API key in the assistant settings.' };
    const config = { provider: p.id, baseUrl, model, apiKey };
    const messages = isMemory
      ? ai.buildMemoryMessages({ mode, items: memoryItems, question, history: input.history })
      : ai.buildPageMessages({ mode, pages, question, history: input.history });
    log('ai request', { mode, provider: p.id, items: isMemory ? memoryItems.length : pages.length });
    try {
      const text = await ai.fetchChat(config, messages, { fetchImpl });
      const source = isMemory
        ? memoryItems.map(item => ({ title: item.title || 'Untitled', url: item.url || '' }))
        : (pages.length === 1
          ? { title: pages[0].title || 'Untitled', url: pages[0].url || '' }
          : pages.map(page => ({ title: page.title || 'Untitled', url: page.url || '' })));
      return { ok: true, text, source, provider: p.id, model };
    } catch (err) {
      log('ai error', { mode, provider: p.id });
      return { ok: false, error: ai.sanitizeError(err, apiKey) };
    }
  }

  return { status, configure, clearKey, summarize };
}

module.exports = { createKeyVault, createAssistant };
