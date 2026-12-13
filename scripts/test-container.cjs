'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const shortcuts = process.argv.includes('--shortcuts');
const packaged = !shortcuts && process.argv.includes('--packaged');
const home = packaged ? '/home/ubuntu/pkg' : '/home/ubuntu/dev';
const smokeArguments = packaged ? '/src/dist/linux-unpacked/stackline' : '';
const smokeCommand = shortcuts ? 'node /src/scripts/smoke-shortcuts.cjs' : `node /src/scripts/smoke.cjs ${smokeArguments}`;
const fixtureSetup = shortcuts ? '' : `
  node /src/scripts/local-substack-fixture.cjs > /tmp/stackline-fixture.log 2>&1 &
  fixture_pid=$!
  trap 'kill $fixture_pid 2>/dev/null || true' EXIT
  fixture_ready=0
  for attempt in $(seq 1 20); do
    if node -e "require('node:http').get('http://127.0.0.1:8080/', r => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"; then
      fixture_ready=1
      break
    fi
    sleep 0.25
  done
  if [ "$fixture_ready" -ne 1 ]; then exit 1; fi
`;

const containerScript = `
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq \
    libgtk-3-0t64 libnotify4 libnss3 libxss1 libxtst6 xdg-utils \
    libatspi2.0-0t64 libuuid1 libsecret-1-0 libasound2t64 libgbm1 libdrm2 \
  xvfb xauth nodejs >/dev/null
  install -d -o ubuntu -g ubuntu ${home}
  ${fixtureSetup}

  set +e
  su ubuntu -c 'HOME=${home} ELECTRON_DISABLE_GPU=1 STACKLINE_SMOKE_URL=http://127.0.0.1:8080/ timeout 40 ${smokeCommand}'
  status=$?
  set -e
  printf 'container smoke status=%s mode=${shortcuts ? 'shortcuts' : (packaged ? 'packaged' : 'development')}\n' "$status"
  if [ "$status" -ne 0 ]; then exit "$status"; fi
`;

const result = spawnSync('docker', [
  'run',
  '--rm',
  '--cap-add', 'SYS_ADMIN',
  '--security-opt', 'seccomp=unconfined',
  '--shm-size', '1g',
  '-v', `${root}:/src:ro`,
  'ubuntu:24.04',
  'sh', '-euc', containerScript,
], {
  encoding: 'utf8',
  stdio: 'inherit',
  timeout: 360000,
});

if (result.error) throw result.error;
assert.equal(result.status, 0, `Container ${shortcuts ? 'shortcut' : (packaged ? 'packaged' : 'development')} smoke failed.`);
console.log(`Container ${shortcuts ? 'shortcut' : (packaged ? 'packaged' : 'development')} smoke passed with Chromium sandboxing enabled.`);
