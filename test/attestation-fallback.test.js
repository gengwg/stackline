'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  shouldAttemptAttestationFallback,
  verifyAttestationFallback,
} = require('../scripts/attestation-fallback.cjs');

const errorOutput = 'npm error invalid json response body at https://registry.npmjs.org/-/npm/v1/attestations/electron-publish@26.18.0 reason: Unexpected token \'O\', "OK\nnpm error " is not valid JSON';

test('offers fallback only for the exact registry malformed-OK response', () => {
  assert.equal(shouldAttemptAttestationFallback({ status: 1, signal: null }, errorOutput), true);
  assert.equal(shouldAttemptAttestationFallback({ status: 0, signal: null }, errorOutput), false);
  assert.equal(shouldAttemptAttestationFallback({ status: 1, signal: 'SIGTERM' }, errorOutput), false);
  assert.equal(shouldAttemptAttestationFallback({ status: 1, signal: null }, errorOutput.replace('electron-publish@26.18.0', 'other-package@1.0.0')), true);
  assert.equal(shouldAttemptAttestationFallback({ status: 1, signal: null }, errorOutput.replace('Unexpected token', 'Unexpected token \'X\'')), false);
});

test('accepts only valid attestation JSON with non-empty bundles', () => {
  const result = verifyAttestationFallback(errorOutput, () => ({
    status: 0,
    stdout: JSON.stringify({ attestations: [{ bundle: { mediaType: 'application/vnd.dev.sigstore.bundle+json' } }] }),
  }));
  assert.equal(result, true);
});

test('adds a unique cache-busting query to bypass stale registry edges', () => {
  let requestedUrl;
  const result = verifyAttestationFallback(errorOutput, (url) => {
    requestedUrl = url;
    return {
      status: 0,
      stdout: JSON.stringify({ attestations: [{ bundle: { mediaType: 'application/vnd.dev.sigstore.bundle+json' } }] }),
    };
  });

  assert.equal(result, true);
  assert.match(requestedUrl, /electron-publish@26\.18\.0\?stackline-audit=\d+$/);
});

test('rejects malformed, empty, or failed fallback responses', () => {
  for (const response of [
    { status: 0, stdout: 'OK' },
    { status: 0, stdout: JSON.stringify({ attestations: [] }) },
    { status: 0, stdout: JSON.stringify({ attestations: [{}] }) },
    { status: 22, stdout: '' },
  ]) {
    assert.equal(verifyAttestationFallback(errorOutput, () => response), false);
  }
});
