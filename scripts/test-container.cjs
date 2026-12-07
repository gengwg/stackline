'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const packaged = process.argv.includes('--packaged');
const home = packaged ? '/home/ubuntu/pkg' : '/home/ubuntu/dev';
const smokeArguments = packaged ? '/src/dist/linux-unpacked/stackline' : '';

const containerScript = `
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq \
    libgtk-3-0t64 libnotify4 libnss3 libxss1 libxtst6 xdg-utils \
    libatspi2.0-0t64 libuuid1 libsecret-1-0 libasound2t64 libgbm1 libdrm2 \
    xvfb xauth nodejs >/dev/null
  install -d -o ubuntu -g ubuntu ${home}
  set +e
  su ubuntu -c 'HOME=${home} timeout 40 node /src/scripts/smoke.cjs ${smokeArguments}'
  status=$?
  set -e
  printf 'container smoke status=%s mode=${packaged ? 'packaged' : 'development'}\n' "$status"
  if [ "$status" -ne 0 ]; then exit "$status"; fi
`;

const result = spawnSync('docker', [
  'run',
  '--rm',
  '--cap-add', 'SYS_ADMIN',
  '--security-opt', 'seccomp=unconfined',
  '-v', `${root}:/src:ro`,
  'ubuntu:24.04',
  'sh', '-euc', containerScript,
], {
  encoding: 'utf8',
  stdio: 'inherit',
  timeout: 360000,
});

if (result.error) throw result.error;
assert.equal(result.status, 0, `Container ${packaged ? 'packaged' : 'development'} smoke failed.`);
console.log(`Container ${packaged ? 'packaged' : 'development'} smoke passed with Chromium sandboxing enabled.`);
