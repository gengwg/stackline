'use strict';

const { spawnSync } = require('node:child_process');

const STABLE_TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function releaseVersionFromTag(tag) {
  const match = STABLE_TAG.exec(tag || '');
  if (match === null) {
    throw new Error('release tag must be v<major>.<minor>.<patch> (for example v0.1.3).');
  }
  return match.slice(1).join('.');
}

if (require.main === module) {
  const version = releaseVersionFromTag(process.argv[2]);
  const result = spawnSync('npm', ['version', version, '--no-git-tag-version', '--allow-same-version'], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status || 1;
  else console.log(`Applied release version ${version} from ${process.argv[2]}.`);
}

module.exports = { releaseVersionFromTag };
