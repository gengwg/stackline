'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const version = require('../package.json').version;
const deb = path.join(root, 'dist', `stackline_${version}_amd64.deb`);
const appImage = path.join(root, 'dist', `stackline-${version}-x86_64.AppImage`);
assert.equal(fs.existsSync(deb), true, `Build ${deb} first.`);
assert.equal(fs.existsSync(appImage), true, `Build ${appImage} first.`);

const containerScript = `
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq /pkg/stackline.deb xvfb xauth libfuse2 >/dev/null
  useradd -m tester
  install -d -o tester -g tester /home/tester/deb-home /home/tester/appimage-home

  printf 'stackline:test-deb-start\n'
  set +e
  su tester -c 'HOME=/home/tester/deb-home timeout 20 xvfb-run -a stackline --ozone-platform=x11'
  deb_status=$?

  printf 'stackline:test-appimage-start\n'
  su tester -c 'HOME=/home/tester/appimage-home timeout 20 xvfb-run -a /pkg/stackline.AppImage --appimage-extract-and-run --ozone-platform=x11'
  appimage_status=$?
  set -e

  if [ "$deb_status" -ne 124 ] || [ "$appimage_status" -ne 124 ]; then
    printf 'Unexpected startup status: deb=%s appimage=%s\n' "$deb_status" "$appimage_status"
    exit 1
  fi
`;

const result = spawnSync('docker', [
  'run',
  '--rm',
  '--cap-add', 'SYS_ADMIN',
  '--security-opt', 'seccomp=unconfined',
  '-v', `${deb}:/pkg/stackline.deb:ro`,
  '-v', `${appImage}:/pkg/stackline.AppImage:ro`,
  'ubuntu:24.04',
  'sh', '-euc', containerScript,
], {
  encoding: 'utf8',
  maxBuffer: 16 * 1024 * 1024,
  timeout: 360000,
});

if (result.stdout) process.stdout.write(result.stdout.slice(-12000));
if (result.stderr) process.stderr.write(result.stderr.slice(-12000));
if (result.error) throw result.error;
assert.equal(result.status, 0, 'Clean-package container test failed.');

const output = `${result.stdout}\n${result.stderr}`;
const marker = 'stackline:test-appimage-start';
const markerIndex = output.indexOf(marker);
assert.notEqual(markerIndex, -1, 'AppImage test did not start.');
const debOutput = output.slice(0, markerIndex);
const appImageOutput = output.slice(markerIndex);

function assertStartup(output, artifact) {
  assert.match(output, /stackline:window-ready/, `${artifact} window did not start.`);
  assert.match(output, /stackline:toolbar-loaded/, `${artifact} toolbar did not load.`);
  assert.match(output, /stackline:content-loaded:substack\.com/, `${artifact} did not load Substack.`);
}

assertStartup(debOutput, 'Installed Debian package');
assertStartup(appImageOutput, 'AppImage');
console.log('Installed Debian and AppImage tests passed on Ubuntu 24.04 with the Chromium sandbox enabled.');
