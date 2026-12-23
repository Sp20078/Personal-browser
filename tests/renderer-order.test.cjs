'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('index.html loads the renderer scripts in dependency order', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const tags = [...html.matchAll(/<script\b([^>]*)><\/script>/g)];
  assert.equal(tags.length, 7, 'index.html should have exactly seven script tags');
  for (const tag of tags) assert.doesNotMatch(tag[1], /\b(defer|async|type=)\b/, 'scripts must run in plain document order');
  const sources = tags.map(tag => /src="([^"]+)"/.exec(tag[1])?.[1]);
  assert.deepEqual(sources, ['lib/core.js', 'lib/memory-core.js', 'ui.js', 'bridge.js', 'lib/assistant-ui.js', 'lib/memory-ui.js', 'app.js']);
  for (const src of sources) assert.equal(fs.existsSync(path.join(root, src)), true, `${src} should exist`);
});
