'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateSignatureAudit } = require('../scripts/audit-signatures.cjs');
const { runSignatureAudit, shouldRetrySignatureAudit } = require('../scripts/signature-retry.cjs');

test('classifies only explicit transient fetch failures as retryable', () => {
  assert.equal(shouldRetrySignatureAudit({ status: 1, signal: null, stdout: '', stderr: 'npm error code FETCH_ERROR' }), true);
  assert.equal(shouldRetrySignatureAudit({ status: 1, signal: null, stdout: '', stderr: 'npm error code EAI_AGAIN' }), true);
  assert.equal(shouldRetrySignatureAudit({ status: 1, signal: null, stdout: '', stderr: 'npm ERR! code EEXPIREDSIGNATUREKEY' }), false);
  assert.equal(shouldRetrySignatureAudit({ status: 0, signal: null, stdout: '', stderr: '' }), false);
  assert.equal(shouldRetrySignatureAudit({ status: null, signal: 'SIGTERM', stdout: '', stderr: 'FETCH_ERROR' }), false);
});

test('retries a transient registry failure and returns the successful audit', () => {
  let attempts = 0;
  const result = runSignatureAudit(() => {
    attempts += 1;
    return attempts < 3
      ? { status: 1, signal: null, stdout: '', stderr: 'npm error code FETCH_ERROR' }
      : { status: 0, signal: null, stdout: '', stderr: '' };
  }, { sleep: () => {} });

  assert.equal(attempts, 3);
  assert.equal(evaluateSignatureAudit(result.status, `${result.stdout}${result.stderr}`, result.signal).ok, true);
});

test('stops after the bounded attempts for persistent fetch failures', () => {
  let attempts = 0;
  const result = runSignatureAudit(() => {
    attempts += 1;
    return { status: 1, signal: null, stdout: '', stderr: 'npm error code FETCH_ERROR' };
  }, { maxAttempts: 3, sleep: () => {} });

  assert.equal(attempts, 3);
  assert.equal(evaluateSignatureAudit(result.status, `${result.stdout}${result.stderr}`, result.signal).ok, false);
});

test('does not retry a known signature exception or signal termination', () => {
  for (const result of [
    { status: 1, signal: null, stdout: '', stderr: 'npm ERR! code EEXPIREDSIGNATUREKEY' },
    { status: null, signal: 'SIGTERM', stdout: '', stderr: 'npm error code FETCH_ERROR' },
  ]) {
    let attempts = 0;
    runSignatureAudit(() => {
      attempts += 1;
      return result;
    }, { sleep: () => {} });
    assert.equal(attempts, 1);
  }
});
