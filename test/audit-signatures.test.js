'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateSignatureAudit } = require('../scripts/audit-signatures.cjs');

const knownExpiredSignature = `npm ERR! code EEXPIREDSIGNATUREKEY
npm ERR! require-from-string@2.0.2 has a registry signature with keyid: SHA256:jl3bwswu80PjjokCgh0o2w5c2U4LhQAE57gj9cz1kzA but the corresponding public key has expired 2025-01-29T00:00:00.000Z

npm ERR! A complete log of this run can be found in:
npm ERR!     /home/user/.npm/_logs/2026-12-06T21_40_15_120Z-debug-0.log
`;

test('accepts a clean registry signature audit', () => {
  assert.deepEqual(evaluateSignatureAudit(0, ''), { ok: true, usedKnownException: false });
});

test('allows only the documented require-from-string expired-key exception', () => {
  assert.deepEqual(evaluateSignatureAudit(1, knownExpiredSignature), {
    ok: true,
    usedKnownException: true,
  });
});

test('allows the same expired registry key for another locked package version', () => {
  const output = knownExpiredSignature.replace('require-from-string@2.0.2', 'fs-extra@9.1.0');
  assert.equal(evaluateSignatureAudit(1, output).ok, true);
});

test('rejects an expired-key error for an unlocked package version', () => {
  const output = knownExpiredSignature.replace('require-from-string@2.0.2', 'fs-extra@9.0.0');
  assert.equal(evaluateSignatureAudit(1, output).ok, false);
});

test('rejects an expired-key error for any other package', () => {
  const output = knownExpiredSignature.replace('require-from-string@2.0.2', 'other-package@1.0.0');
  assert.equal(evaluateSignatureAudit(1, output).ok, false);
});

test('rejects a different key or expiry for the known package', () => {
  const output = knownExpiredSignature.replace('2025-01-29', '2025-01-30');
  assert.equal(evaluateSignatureAudit(1, output).ok, false);
});

test('rejects a null process status even when output matches the allowed exception', () => {
  assert.equal(evaluateSignatureAudit(null, knownExpiredSignature).ok, false);
});

test('rejects explicit signal termination before evaluating output', () => {
  assert.equal(evaluateSignatureAudit(1, knownExpiredSignature, 'SIGTERM').ok, false);
  assert.equal(evaluateSignatureAudit(0, '', 'SIGKILL').ok, false);
});

test('rejects an incomplete signal-terminated audit', () => {
  const output = 'npm ERR! code EEXPIREDSIGNATUREKEY\n';
  assert.equal(evaluateSignatureAudit(null, output, 'SIGTERM').ok, false);
});

test('rejects the known exception when any other audit error is present', () => {
  const output = `${knownExpiredSignature}npm ERR! code EINVALIDSIGNATURE\n`;
  assert.equal(evaluateSignatureAudit(1, output).ok, false);
});
