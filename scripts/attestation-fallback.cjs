'use strict';

const { spawnSync } = require('node:child_process');

const MALFORMED_OK = /https:\/\/registry\.npmjs\.org\/-\/npm\/v1\/attestations\/([^ ]+) reason: Unexpected token 'O', "OK/;

function shouldAttemptAttestationFallback(result, output) {
  return result.status !== 0 && result.signal === null && MALFORMED_OK.test(output);
}

function fetchAttestationDocument(url) {
  return spawnSync('curl', [
    '--fail',
    '--silent',
    '--show-error',
    '--location',
    '--max-time', '20',
    '--header', 'Cache-Control: no-cache',
    url,
  ], { encoding: 'utf8' });
}

function verifyAttestationFallback(output, fetchDocument = fetchAttestationDocument) {
  const match = MALFORMED_OK.exec(output);
  if (match === null) return false;

  const result = fetchDocument(`https://registry.npmjs.org/-/npm/v1/attestations/${match[1]}?stackline-audit=${Date.now()}`);
  if (result.status !== 0 || result.signal != null) return false;

  try {
    const document = JSON.parse(result.stdout);
    return Array.isArray(document.attestations) && document.attestations.length > 0 && document.attestations.every((entry) => (
      entry !== null && typeof entry === 'object' && entry.bundle !== null && typeof entry.bundle === 'object'
    ));
  } catch {
    return false;
  }
}

module.exports = { shouldAttemptAttestationFallback, verifyAttestationFallback };
