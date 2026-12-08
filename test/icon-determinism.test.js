'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('repeated icon generation is byte-identical', () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'stackline-icon-test-'));
  const scripts = path.join(work, 'scripts');
  fs.mkdirSync(scripts, { recursive: true });
  fs.mkdirSync(path.join(work, 'assets'), { recursive: true });
  const script = path.join(scripts, 'generate-icon.cjs');
  fs.copyFileSync(path.join(__dirname, '..', 'scripts', 'generate-icon.cjs'), script);
  const png = path.join(work, 'assets', 'icon.png');

  try {
    const firstRun = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    assert.equal(firstRun.status, 0, firstRun.stderr);
    const first = fs.readFileSync(png);

    spawnSync('sleep', ['2']);
    const secondRun = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    assert.equal(secondRun.status, 0, secondRun.stderr);
    const second = fs.readFileSync(png);

    assert.equal(first.equals(second), true, 'Repeated icon generation must be byte-identical.');
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});
