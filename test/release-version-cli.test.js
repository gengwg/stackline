'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('CLI applies the tag version to both manifests without creating git metadata', () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'stackline-release-version-'));
  const root = path.resolve(__dirname, '..');
  const script = path.join(root, 'scripts', 'release-version.cjs');

  try {
    for (const file of ['package.json', 'package-lock.json']) {
      fs.copyFileSync(path.join(root, file), path.join(work, file));
    }
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const result = spawnSync(process.execPath, [script, 'v0.1.3'], { cwd: work, encoding: 'utf8' });
      assert.equal(result.status, 0, `Attempt ${attempt} failed: ${result.stderr}`);
    }
    assert.equal(require(path.join(work, 'package.json')).version, '0.1.3');
    const lock = require(path.join(work, 'package-lock.json'));
    assert.equal(lock.version, '0.1.3');
    assert.equal(lock.packages[''].version, '0.1.3');
    assert.equal(fs.existsSync(path.join(work, '.git')), false);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});
