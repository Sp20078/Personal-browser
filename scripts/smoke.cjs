'use strict';

/* Starts Electron and runs the GUI smoke checks from electron/smoke.cjs. On Linux, run it under xvfb-run. */
const { spawn } = require('node:child_process');
const path = require('node:path');
const electron = require('electron');

const root = path.join(__dirname, '..');
const args = [root, '--no-sandbox', '--disable-gpu'];
if (process.platform === 'linux') args.push('--disable-dev-shm-usage');

const child = spawn(electron, args, {
  cwd: root,
  env: { ...process.env, ORBIT_SMOKE: '1' },
  stdio: ['ignore', 'pipe', 'pipe']
});
let out = '';
let err = '';
let done = false;

const finish = (code, message) => {
  if (done) return;
  done = true;
  clearTimeout(timer);
  if (message) console.error(message);
  if (code !== 0 && err.trim()) console.error('--- Electron stderr ---\n' + err.trim());
  try { child.kill('SIGKILL'); } catch { /* already gone */ }
  process.exit(code);
};
const timer = setTimeout(() => finish(1, 'Smoke check timed out after 90 s'), 90000);

child.stdout.on('data', (chunk) => {
  const text = String(chunk);
  out += text;
  process.stdout.write(text);
  if (out.includes('SMOKE_OK')) finish(0);
  else if (out.includes('SMOKE_FAIL')) finish(1, text.trim());
});
child.stderr.on('data', (chunk) => { err += String(chunk); });
child.on('exit', (code) => {
  if (out.includes('SMOKE_OK')) finish(0);
  else finish(code === 0 ? 1 : code, 'Smoke check failed');
});
