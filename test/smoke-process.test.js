'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const fixture = path.join(root, 'test', 'fixtures', 'fake-electron.cjs');
const harness = path.join(root, 'scripts', 'smoke.cjs');

function runSmoke(mode) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [harness, fixture], {
      cwd: root,
      env: { ...process.env, DISPLAY: ':99', FAKE_ELECTRON_MODE: mode },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        reject(new Error(`Fake Electron smoke mode ${mode} timed out:\n${output}`));
      }
    }, 15000);

    child.stdout.on('data', (chunk) => { output += chunk.toString(); });
    child.stderr.on('data', (chunk) => { output += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve({ code, signal, output });
    });
  });
}

test('passes a fake Electron that closes normally after startup', async () => {
  const result = await runSmoke('success');
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /Smoke test passed/);
});

test('fails a fake Electron that exits cleanly before all startup markers', async () => {
  const result = await runSmoke('early-clean');
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /before startup completed/);
  assert.doesNotMatch(result.output, /Smoke test passed/);
});

test('fails a fake Electron that exits cleanly after all startup markers without a delivered termination', async () => {
  const result = await runSmoke('early-clean-after-markers');
  assert.equal(result.code, 1, result.output);
  assert.doesNotMatch(result.output, /Smoke test passed/);
});

test('fails a fake Electron that crashes after all startup markers', async () => {
  const result = await runSmoke('abnormal-after-markers');
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /abnormally after startup/);
  assert.doesNotMatch(result.output, /Smoke test passed/);
});

test('prints native diagnostics for an early fatal exit', async () => {
  const result = await runSmoke('native-fatal');
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /SUID sandbox helper binary is not configured correctly/);
});

test('forces a stalled shutdown and reports the forced kill correctly', async () => {
  const result = await runSmoke('stall-shutdown');
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /shutdown timed out/);
  assert.match(result.output, /Smoke test passed/);
});
