'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  evaluateSmokeClose,
  shouldForceKillAfterTimeout,
} = require('../scripts/smoke-lifecycle.cjs');

const markers = {
  sawWindow: true,
  sawContent: true,
  sawToolbar: true,
};

test('accepts a clean close or expected SIGTERM after all startup markers', () => {
  for (const close of [
    { code: 0, signal: null },
    { code: null, signal: 'SIGTERM' },
  ]) {
    const result = evaluateSmokeClose({
      ...close,
      ...markers,
      harnessRequestedTermination: true,
      harnessDeliveredTermination: true,
    });
    assert.equal(result.ok, true);
    assert.equal(result.reason, '');
  }
});

test('accepts SIGKILL when the harness escalated a stalled shutdown', () => {
  const result = evaluateSmokeClose({
    code: null,
    signal: 'SIGKILL',
    ...markers,
    harnessRequestedTermination: true,
    harnessForcedKill: true,
  });

  assert.equal(result.ok, true);
});

test('rejects abnormal exits even when all startup markers arrived', () => {
  for (const close of [
    { code: 1, signal: null },
    { code: null, signal: 'SIGTRAP' },
    { code: null, signal: 'SIGKILL' },
  ]) {
    const result = evaluateSmokeClose({
      ...close,
      ...markers,
      harnessRequestedTermination: true,
      harnessDeliveredTermination: true,
    });
    assert.equal(result.ok, false);
    assert.notEqual(result.reason, '');
  }
});

test('rejects an early clean exit after all markers when no termination was delivered', () => {
  const result = evaluateSmokeClose({
    code: 0,
    signal: null,
    ...markers,
    harnessRequestedTermination: true,
    harnessDeliveredTermination: false,
  });

  assert.equal(result.ok, false);
});

test('rejects an early clean exit before markers as a failed startup', () => {
  const result = evaluateSmokeClose({
    code: 0,
    signal: null,
    sawWindow: true,
    sawContent: true,
    sawToolbar: false,
    harnessRequestedTermination: false,
  });

  assert.equal(result.ok, false);
  assert.match(result.reason, /before startup completed/);
});

test('rejects a missing-content startup even if a termination was requested', () => {
  const result = evaluateSmokeClose({
    code: null,
    signal: 'SIGTERM',
    sawWindow: true,
    sawContent: false,
    sawToolbar: true,
    harnessRequestedTermination: true,
  });

  assert.equal(result.ok, false);
});

test('escalates to SIGKILL only when shutdown exceeds its deadline', () => {
  assert.equal(shouldForceKillAfterTimeout({ closed: false, elapsedMs: 4999, timeoutMs: 5000 }), false);
  assert.equal(shouldForceKillAfterTimeout({ closed: false, elapsedMs: 5000, timeoutMs: 5000 }), true);
  assert.equal(shouldForceKillAfterTimeout({ closed: false, elapsedMs: 9000, timeoutMs: 5000 }), true);
  assert.equal(shouldForceKillAfterTimeout({ closed: true, elapsedMs: 9000, timeoutMs: 5000 }), false);
});
