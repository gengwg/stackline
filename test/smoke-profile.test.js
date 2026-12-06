'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  cleanupSmokeProfile,
  createIsolatedSmokeEnvironment,
} = require('../scripts/smoke-profile.cjs');

test('creates unique isolated profiles without renderer logging', () => {
  const first = createIsolatedSmokeEnvironment({ HOME: '/real/home', DISPLAY: ':0', ELECTRON_ENABLE_LOGGING: '1' });
  const second = createIsolatedSmokeEnvironment({ HOME: '/real/home', DISPLAY: ':0' });

  try {
    assert.notEqual(first.profileDirectory, second.profileDirectory);
    assert.notEqual(first.env.HOME, '/real/home');
    assert.equal(first.env.HOME, first.profileDirectory);
    assert.equal(first.env.DISPLAY, ':0');
    assert.equal(first.env.ELECTRON_ENABLE_LOGGING, undefined);
    assert.equal(first.env.XDG_CONFIG_HOME, path.join(first.profileDirectory, '.config'));
    assert.equal(first.env.XDG_CACHE_HOME, path.join(first.profileDirectory, '.cache'));
    assert.equal(first.env.XDG_DATA_HOME, path.join(first.profileDirectory, '.local', 'share'));
    assert.equal(fs.existsSync(first.profileDirectory), true);
    assert.equal(fs.existsSync(second.profileDirectory), true);
  } finally {
    cleanupSmokeProfile(first.profileDirectory);
    cleanupSmokeProfile(second.profileDirectory);
  }

  assert.equal(fs.existsSync(first.profileDirectory), false);
  assert.equal(fs.existsSync(second.profileDirectory), false);
});

test('refuses to clean a path that is not a generated smoke profile', () => {
  assert.throws(() => cleanupSmokeProfile(os.tmpdir()), /Refusing to remove/);
  assert.equal(fs.existsSync(os.tmpdir()), true);
});
