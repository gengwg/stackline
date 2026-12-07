'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { publicSmokeDiagnostics } = require('../scripts/smoke-diagnostics.cjs');

test('returns a canonical SUID diagnostic without paths or URLs', () => {
  const stderr = '[1:0100/000000.000000:FATAL:sandbox/linux/suid/client/setuid_sandbox_host.cc:172] The SUID sandbox helper binary was found, but is not configured correctly. Rather than run without sandboxing I\'m aborting now. You need to make sure that /tmp/chrome-sandbox is owned by root and has mode 4755.\n';

  assert.equal(
    publicSmokeDiagnostics(stderr),
    'The SUID sandbox helper binary is not configured correctly; it must be owned by root and have mode 4755.',
  );
});

test('drops forged renderer text containing sandbox keywords and secrets', () => {
  const stderr = '[1] INFO:CONSOLE:1 "FATAL: chrome-sandbox session-secret-123"\n[1] INFO:CONSOLE:1 "No usable sandbox session-secret-123"\n';

  assert.equal(publicSmokeDiagnostics(stderr), '');
});

test('canonicalizes the native zygote namespace failure', () => {
  const stderr = '[1:0100/000000.000000:FATAL:content/browser/zygote_host/zygote_host_impl_linux.cc:228] Zygote process exited prematurely with exit code 1\n';

  assert.equal(publicSmokeDiagnostics(stderr), 'Chromium zygote exited prematurely during sandbox startup.');
});

test('canonicalizes the namespace permission failure', () => {
  const stderr = 'Failed to move to new namespace: PID namespaces supported, Network namespace supported, but failed: errno = Operation not permitted\n';

  assert.equal(publicSmokeDiagnostics(stderr), 'Chromium could not create a sandbox namespace: Operation not permitted.');
});

test('drops remote renderer logs and credential-like text', () => {
  const stderr = '[1] INFO:CONSOLE:1 "https://substack.com/sign-in?token=secret"\n[1] connect.sid=secret password=hunter2\n[1] No usable sandbox\n';

  const output = publicSmokeDiagnostics(stderr);
  assert.equal(output, 'No usable sandbox');
});

test('reports only the source location for an unrecognized native fatal error', () => {
  const stderr = '[9:1207/032700.000000:FATAL:ui/ozone/platform/example.cc:42] renderer controlled text and session-secret-123\n';

  assert.equal(publicSmokeDiagnostics(stderr), 'Chromium native fatal error at ui/ozone/platform/example.cc:42.');
});

test('accepts a log prefix on the namespace permission failure', () => {
  const stderr = '[9] Failed to move to new namespace: PID namespaces supported, Network namespace supported, but failed: errno = Operation not permitted\n';

  assert.equal(publicSmokeDiagnostics(stderr), 'Chromium could not create a sandbox namespace: Operation not permitted.');
});

test('returns an empty string without actionable sandbox failures', () => {
  assert.equal(publicSmokeDiagnostics('[1] ordinary renderer warning\n'), '');
  assert.equal(publicSmokeDiagnostics(''), '');
});

test('bounds diagnostic output', () => {
  const stderr = `${'No usable sandbox\n'.repeat(500)}`;
  assert.equal(publicSmokeDiagnostics(stderr).length <= 4000, true);
});
