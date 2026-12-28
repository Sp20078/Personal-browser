'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStore } = require('../electron/store.cjs');
const { createKeyVault, createAssistant } = require('../electron/ai.cjs');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-test-'));
}

function fakeFetch() {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'Short answer.' } }] }) };
  };
  return { calls, fetchImpl };
}

test('assistant keeps the key out of the store and summarizes pages', async () => {
  const dir = tempDir();
  try {
    const store = createStore(path.join(dir, 'orbit-store.json'));
    const vault = createKeyVault({ filePath: path.join(dir, 'orbit-ai-key.json'), safeStorage: null });
    const { calls, fetchImpl } = fakeFetch();
    const assistant = createAssistant({ store, vault, fetchImpl });
    assert.equal(assistant.status().provider, 'none');
    assert.equal(assistant.status().configured, false);
    assert.ok(assistant.status().providers.length >= 4);

    assert.equal(assistant.configure({ provider: 'nope' }).ok, false);
    assert.equal(assistant.configure({ provider: 'custom', model: 'x', baseUrl: 'http://remote.example.com/v1' }).ok, false);
    const off = await assistant.summarize({ mode: 'summary', pages: [{ title: 'A', url: 'https://a.test', text: 'Some text' }] });
    assert.equal(off.error, 'AI is off. Choose a provider in the assistant settings.');

    const saved = assistant.configure({ provider: 'openai', model: 'gpt-test', apiKey: 'sk-secret-value' });
    assert.equal(saved.ok, true);
    assert.equal(saved.status.configured, true);
    assert.equal(saved.status.hasKey, true);
    assert.equal(JSON.stringify(saved).includes('sk-secret-value'), false);
    assert.equal(fs.readFileSync(store.filePath, 'utf8').includes('sk-secret-value'), false);

    const res = await assistant.summarize({
      mode: 'keypoints',
      pages: [{ title: 'Page', url: 'https://page.test', text: 'Alpha beta gamma.' }],
      history: [{ role: 'system', content: 'drop me' }],
    });
    assert.equal(res.ok, true);
    assert.equal(res.text, 'Short answer.');
    assert.deepEqual(res.source, { title: 'Page', url: 'https://page.test' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.openai.com/v1/chat/completions');
    assert.equal(calls[0].options.headers.Authorization, 'Bearer sk-secret-value');
    const body = JSON.parse(calls[0].options.body);
    assert.equal(body.model, 'gpt-test');
    assert.equal(body.messages.length, 2);
    assert.match(body.messages[1].content, /Alpha beta gamma\./);
    assert.match(body.messages[1].content, /https:\/\/page\.test/);

    const many = await assistant.summarize({ mode: 'tabs', pages: [{ title: 'A', url: 'https://a.test', text: 'one' }, { title: 'B', url: 'https://b.test', text: 'two' }] });
    assert.equal(many.source.length, 2);

    const ask = await assistant.summarize({ mode: 'ask', pages: [{ title: 'A', url: 'https://a.test', text: 'text' }], question: '' });
    assert.equal(ask.ok, false);

    const cleared = assistant.clearKey();
    assert.equal(cleared.status.hasKey, false);
    const noKey = await assistant.summarize({ mode: 'summary', pages: [{ title: 'A', url: 'https://a.test', text: 'text' }] });
    assert.equal(noKey.error, 'Add an API key in the assistant settings.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('assistant supports local Ollama without a key and hides keys in errors', async () => {
  const dir = tempDir();
  try {
    const store = createStore(path.join(dir, 'orbit-store.json'));
    const vault = createKeyVault({ filePath: path.join(dir, 'orbit-ai-key.json'), safeStorage: null });
    const { calls, fetchImpl } = fakeFetch();
    const assistant = createAssistant({ store, vault, fetchImpl });
    const saved = assistant.configure({ provider: 'ollama' });
    assert.equal(saved.ok, true);
    assert.equal(saved.status.configured, true);
    assert.equal(saved.status.model, 'llama3.1');
    const res = await assistant.summarize({ mode: 'summary', pages: [{ title: 'Local', url: 'https://local.test', text: 'Local page text.' }] });
    assert.equal(res.ok, true);
    assert.equal(calls[0].url, 'http://127.0.0.1:11434/v1/chat/completions');
    assert.equal(calls[0].options.headers.Authorization, undefined);

    assistant.configure({ provider: 'openai', model: 'gpt-test', apiKey: 'sk-secret-value' });
    const failing = createAssistant({
      store,
      vault,
      fetchImpl: async () => ({ ok: false, status: 500, text: async () => JSON.stringify({ error: { message: 'bad key sk-secret-value' } }) }),
    });
    const bad = await failing.summarize({ mode: 'summary', pages: [{ title: 'X', url: 'https://x.test', text: 'Text here.' }] });
    assert.equal(bad.ok, false);
    assert.match(bad.error, /HTTP 500/);
    assert.equal(bad.error.includes('sk-secret-value'), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('assistant answers from saved Memory items and cites them', async () => {
  const dir = tempDir();
  try {
    const store = createStore(path.join(dir, 'orbit-store.json'));
    const vault = createKeyVault({ filePath: path.join(dir, 'orbit-ai-key.json'), safeStorage: null });
    const { calls, fetchImpl } = fakeFetch();
    const assistant = createAssistant({ store, vault, fetchImpl });
    assistant.configure({ provider: 'openai', model: 'gpt-test', apiKey: 'sk-secret-value' });

    const noItems = await assistant.summarize({ mode: 'memory', memoryItems: [] });
    assert.equal(noItems.ok, false);
    assert.match(noItems.error, /Save something to Memory/);
    const noQuestion = await assistant.summarize({ mode: 'memory-ask', memoryItems: [{ title: 'A', text: 'Body' }], question: '' });
    assert.equal(noQuestion.ok, false);
    assert.match(noQuestion.error, /question/);

    const res = await assistant.summarize({
      mode: 'memory-ask',
      question: 'What is the price?',
      memoryItems: [
        { title: 'Shop page', url: 'https://shop.test/item', text: 'The price is five dollars.', note: 'check later', tags: ['shop'] },
        { title: 'My note', url: '', text: 'Call Sam.', note: '', tags: [] },
      ],
    });
    assert.equal(res.ok, true);
    assert.equal(res.text, 'Short answer.');
    assert.deepEqual(res.source, [
      { title: 'Shop page', url: 'https://shop.test/item' },
      { title: 'My note', url: '' },
    ]);
    const body = JSON.parse(calls[calls.length - 1].options.body);
    const prompt = body.messages[body.messages.length - 1].content;
    assert.match(prompt, /What is the price\?/);
    assert.match(prompt, /Shop page/);
    assert.match(prompt, /The price is five dollars\./);
    assert.match(prompt, /Call Sam\./);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
