'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { publicSmokeDiagnostics } = require('../scripts/smoke-diagnostics.cjs');

test('retains sandbox fatal diagnostics while redacting URLs', () => {
  const stderr = '[1:0100/000000.000000:FATAL:sandbox/linux/suid/client/setuid_sandbox_host.cc:172] The SUID sandbox helper binary was found, but is not configured correctly. See https://example.com/setup?token=secret\n';

  const output = publicSmokeDiagnostics(stderr);
  assert.match(output, /SUID sandbox helper binary/);
  assert.match(output, /\[redacted-url\]/);
  assert.doesNotMatch(output, /token=secret/);
});

test('drops remote renderer logs and credential-like text', () => {
  const stderr = '[1] INFO:CONSOLE:1 "https://substack.com/sign-in?token=secret"\n[1] connect.sid=secret password=hunter2\n[1] No usable sandbox\n';

  const output = publicSmokeDiagnostics(stderr);
  assert.equal(output, 'No usable sandbox');
});

test('returns an empty string without actionable sandbox failures', () => {
  assert.equal(publicSmokeDiagnostics('[1] ordinary renderer warning\n'), '');
  assert.equal(publicSmokeDiagnostics(''), '');
});

test('bounds diagnostic output', () => {
  const stderr = `${'No usable sandbox\n'.repeat(500)}`;
  assert.equal(publicSmokeDiagnostics(stderr).length <= 4000, true);
});
