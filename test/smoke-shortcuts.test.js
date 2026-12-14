'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');

test('closes the fixture server when smoke setup fails', async () => {
  const root = path.resolve(__dirname, '..');
  const child = spawn(process.execPath, [
    '--require', path.join(root, 'test', 'fixtures', 'throw-smoke-environment.cjs'),
    path.join(root, 'scripts', 'smoke-shortcuts.cjs'),
  ], {
    cwd: root,
    stdio: 'ignore',
    timeout: 1500,
  });

  const { code, signal } = await new Promise((resolve) => {
    child.on('close', (codeValue, signalValue) => resolve({ code: codeValue, signal: signalValue }));
  });
  assert.equal(signal, null, 'the smoke process was killed instead of cleaning up and exiting');
  assert.equal(code, 1);
});
