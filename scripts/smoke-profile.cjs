'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PROFILE_PREFIX = 'stackline-smoke-';

function createIsolatedSmokeEnvironment(baseEnvironment = process.env) {
  const profileDirectory = fs.mkdtempSync(path.join(os.tmpdir(), PROFILE_PREFIX));
  const env = {
    ...baseEnvironment,
    HOME: profileDirectory,
    XDG_CONFIG_HOME: path.join(profileDirectory, '.config'),
    XDG_CACHE_HOME: path.join(profileDirectory, '.cache'),
    XDG_DATA_HOME: path.join(profileDirectory, '.local', 'share'),
  };
  delete env.ELECTRON_ENABLE_LOGGING;
  return { env, profileDirectory };
}

function cleanupSmokeProfile(profileDirectory) {
  if (typeof profileDirectory !== 'string') throw new Error('Refusing to remove an invalid smoke profile path.');

  const candidate = path.resolve(profileDirectory);
  if (path.dirname(candidate) !== path.resolve(os.tmpdir()) || !path.basename(candidate).startsWith(PROFILE_PREFIX)) {
    throw new Error('Refusing to remove a path outside the generated smoke profile directory.');
  }
  if (!fs.existsSync(candidate)) return;

  const resolved = fs.realpathSync(candidate);
  if (path.dirname(resolved) !== path.resolve(os.tmpdir()) || !path.basename(resolved).startsWith(PROFILE_PREFIX)) {
    throw new Error('Refusing to remove a resolved path outside the generated smoke profile directory.');
  }
  fs.rmSync(resolved, { recursive: true, force: false });
}

module.exports = { cleanupSmokeProfile, createIsolatedSmokeEnvironment };
