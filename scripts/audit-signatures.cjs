'use strict';

const { spawnSync } = require('node:child_process');
const { runSignatureAudit } = require('./signature-retry.cjs');
const { shouldAttemptAttestationFallback, verifyAttestationFallback } = require('./attestation-fallback.cjs');

const lockfile = require('../package-lock.json');

const EXPIRED_KEY_CODE = 'npm ERR! code EEXPIREDSIGNATUREKEY';
const EXPIRED_KEY_ID = 'SHA256:jl3bwswu80PjjokCgh0o2w5c2U4LhQAE57gj9cz1kzA';
const EXPIRED_KEY_DATE = '2025-01-29T00:00:00.000Z';
const EXPIRED_KEY_LINE = /^npm ERR! (.+) has a registry signature with keyid: (SHA256:[^ ]+) but the corresponding public key has expired (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)$/;
const LOG_HEADER = 'npm ERR! A complete log of this run can be found in:';
const LOG_PATH = /^npm ERR!\s+\S.*_logs\/.*-debug-\d+\.log$/;

function isAllowedExpiredKey(line) {
  const match = EXPIRED_KEY_LINE.exec(line);
  if (match === null || match[2] !== EXPIRED_KEY_ID || match[3] !== EXPIRED_KEY_DATE) return false;

  const separator = match[1].lastIndexOf('@');
  if (separator <= 0) return false;
  const name = match[1].slice(0, separator);
  const version = match[1].slice(separator + 1);

  return Object.entries(lockfile.packages).some(([packagePath, metadata]) => (
    packagePath.endsWith(`node_modules/${name}`) && metadata.version === version
  ));
}

function evaluateSignatureAudit(status, output, signal = null) {
  if (status === null || signal !== null) return { ok: false, usedKnownException: false };
  if (status === 0) return { ok: true, usedKnownException: false };

  const lines = output.split('\n').filter((line) => line.trim() !== '');
  const expiredKeyLines = lines.filter((line) => line.includes(' has a registry signature with keyid: '));
  const hasKnownException = lines.includes(EXPIRED_KEY_CODE) && expiredKeyLines.length > 0 && expiredKeyLines.every(isAllowedExpiredKey);
  const unexpected = lines.filter((line) => (
    line !== EXPIRED_KEY_CODE &&
    !isAllowedExpiredKey(line) &&
    line !== LOG_HEADER &&
    !LOG_PATH.test(line)
  ));

  return { ok: hasKnownException && unexpected.length === 0, usedKnownException: hasKnownException };
}

function main() {
  const result = runSignatureAudit(() => spawnSync('npm', ['audit', 'signatures'], { encoding: 'utf8' }), {
    onRetry: (attempt) => console.log(`Retrying registry signature audit (attempt ${attempt} of 3).`),
  });
  if (result.error) throw result.error;

  const output = `${result.stdout || ''}${result.stderr || ''}`;
  const evaluation = evaluateSignatureAudit(result.status, output, result.signal);

  if (!evaluation.ok && shouldAttemptAttestationFallback(result, output)) {
    console.log('Verifying attestation document directly after a malformed registry response.');
    if (verifyAttestationFallback(output)) {
      console.log('Registry signature audit passed after direct attestation verification.');
      return;
    }
    console.error('Direct attestation verification failed.');
  }

  if (!evaluation.ok) {
    process.stdout.write(output);
    process.exitCode = result.status || 1;
    return;
  }

  if (evaluation.usedKnownException) {
    console.log('Registry signatures passed with the documented expired npm registry-key exception for locked packages.');
  } else {
    console.log('Registry signature audit passed.');
  }
}

if (require.main === module) main();

module.exports = { evaluateSignatureAudit };
