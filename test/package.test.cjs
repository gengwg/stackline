'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const {
  FuseState,
  FuseV1Options,
  getCurrentFuseWire,
} = require('@electron/fuses');

const root = path.resolve(__dirname, '..');
const version = require('../package.json').version;
const appImage = path.join(root, 'dist', `stackline-${version}-x86_64.AppImage`);
const deb = path.join(root, 'dist', `stackline_${version}_amd64.deb`);
const unpacked = path.join(root, 'dist', 'linux-unpacked');

function assertNonEmptyFile(file) {
  assert.equal(fs.existsSync(file), true, `Missing artifact: ${file}`);
  assert.equal(fs.statSync(file).size > 1_000_000, true, `Artifact is unexpectedly small: ${file}`);
}

test('builds non-empty AppImage and Debian artifacts', () => {
  assertNonEmptyFile(appImage);
  assertNonEmptyFile(deb);
  fs.accessSync(appImage, fs.constants.X_OK);
});

test('the AppImage desktop entry does not turn the sandbox off', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'stackline-appimage-'));
  try {
    execFileSync(appImage, ['--appimage-extract', 'stackline.desktop'], { cwd: directory, stdio: 'ignore' });
    const entry = fs.readFileSync(path.join(directory, 'squashfs-root', 'stackline.desktop'), 'utf8');
    assert.match(entry, /^Exec=AppRun/m);
    assert.doesNotMatch(entry, /--no-sandbox/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('packages the application archive, AppArmor profile, and namespace-aware sandbox helper', () => {
  assert.equal(fs.existsSync(path.join(unpacked, 'resources', 'app.asar')), true);
  assert.equal(fs.existsSync(path.join(unpacked, 'resources', 'apparmor-profile')), true);
  assert.equal(fs.readFileSync(path.join(unpacked, 'resources', 'LICENSE'), 'utf8'), fs.readFileSync(path.join(root, 'LICENSE'), 'utf8'));
  assert.equal(fs.readFileSync(path.join(unpacked, 'resources', 'NOTICE'), 'utf8'), fs.readFileSync(path.join(root, 'NOTICE'), 'utf8'));

  const sandbox = path.join(unpacked, 'chrome-sandbox');
  assert.equal(fs.existsSync(sandbox), true);
  assert.equal(fs.statSync(sandbox).mode & 0o777, 0o755, 'default sandbox mode should use user namespaces');

  const postinst = execFileSync('dpkg-deb', ['--info', deb, 'postinst'], { encoding: 'utf8' });
  assert.match(postinst, /chmod 4755 '\/opt\/stackline\/chrome-sandbox'/, 'missing non-namespace SUID fallback');
  assert.match(postinst, /chmod 0755 '\/opt\/stackline\/chrome-sandbox'/, 'missing user-namespace mode');
});

test('ships the expected security fuse states in the packaged Electron binary', async () => {
  const binary = path.join(unpacked, 'stackline');
  const fuses = await getCurrentFuseWire(binary);

  assert.equal(fuses[FuseV1Options.RunAsNode], FuseState.DISABLE);
  assert.equal(fuses[FuseV1Options.EnableCookieEncryption], FuseState.ENABLE);
  assert.equal(fuses[FuseV1Options.EnableNodeOptionsEnvironmentVariable], FuseState.DISABLE);
  assert.equal(fuses[FuseV1Options.EnableNodeCliInspectArguments], FuseState.DISABLE);
  assert.equal(fuses[FuseV1Options.EnableEmbeddedAsarIntegrityValidation], FuseState.ENABLE);
  assert.equal(fuses[FuseV1Options.OnlyLoadAppFromAsar], FuseState.ENABLE);
  assert.equal(fuses[FuseV1Options.GrantFileProtocolExtraPrivileges], FuseState.DISABLE);
});

test('Debian package contains the app, desktop launcher, sandbox, and AppArmor resource', () => {
  const contents = execFileSync('dpkg-deb', ['--contents', deb], { encoding: 'utf8' });
  const requiredPaths = [
    'opt/stackline/resources/app.asar',
    'opt/stackline/resources/apparmor-profile',
    'opt/stackline/resources/LICENSE',
    'opt/stackline/resources/NOTICE',
    'opt/stackline/chrome-sandbox',
    'usr/share/applications/stackline.desktop',
    'usr/share/doc/stackline/copyright',
  ];

  for (const requiredPath of requiredPaths) {
    assert.equal(contents.includes(requiredPath), true, `Debian package lacks ${requiredPath}`);
  }

  const info = execFileSync('dpkg-deb', ['--info', deb], { encoding: 'utf8' });
  assert.match(info, /Package: stackline/);
  assert.match(info, new RegExp(`Version: ${version.replaceAll('.', '\\.')}`));
});

test('ships SHA-256 checksums matching both release artifacts', () => {
  const crypto = require('node:crypto');
  const checksumsPath = path.join(root, 'dist', 'SHA256SUMS');
  assert.equal(fs.existsSync(checksumsPath), true, 'Missing dist/SHA256SUMS');
  const checksums = fs.readFileSync(checksumsPath, 'utf8');

  const expectedNames = [path.basename(appImage), path.basename(deb)].sort();
  const actualNames = checksums.trim().split('\n').filter(Boolean).map((line) => line.split(/\s+/).pop()).sort();
  assert.deepEqual(actualNames, expectedNames, 'SHA256SUMS must contain only the current version artifacts.');

  for (const artifact of [appImage, deb]) {
    const hash = crypto.createHash('sha256').update(fs.readFileSync(artifact)).digest('hex');
    assert.equal(checksums.includes(`${hash}  ${path.basename(artifact)}`), true, `Checksum mismatch for ${artifact}`);
  }
});
