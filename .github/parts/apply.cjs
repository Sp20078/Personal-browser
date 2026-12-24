'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const dir = path.join(__dirname, 'parts');
const names = fs.readdirSync(dir).filter(n => /^p\d+\.txt$/.test(n)).sort();
const b64 = names.map(n => fs.readFileSync(path.join(dir, n), 'utf8')).join('');
const bundle = JSON.parse(zlib.gunzipSync(Buffer.from(b64, 'base64')).toString('utf8'));
for (const [file, content] of Object.entries(bundle)) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  console.log('wrote', file, content.length);
}
