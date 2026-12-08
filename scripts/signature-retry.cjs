'use strict';

const TRANSIENT_ERRORS = /FETCH_ERROR|EAI_AGAIN|ETIMEDOUT|ECONNRESET|ECONNREFUSED/;

function shouldRetrySignatureAudit(result) {
  if (result.status === 0 || result.signal !== null) return false;
  return TRANSIENT_ERRORS.test(`${result.stdout || ''}${result.stderr || ''}`);
}

function runSignatureAudit(runAudit, options = {}) {
  const maxAttempts = options.maxAttempts || 3;
  const sleep = options.sleep || ((milliseconds) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, milliseconds));
  const onRetry = options.onRetry || (() => {});

  let result;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    result = runAudit();
    if (!shouldRetrySignatureAudit(result) || attempt === maxAttempts) break;
    onRetry(attempt + 1, result);
    sleep(1000 * attempt);
  }
  return result;
}

module.exports = { runSignatureAudit, shouldRetrySignatureAudit };
