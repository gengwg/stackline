'use strict';

const fs = require('node:fs');
const { parseHttpsUrl } = require('./security-policy');

const RESERVED_HOSTS = new Set(['reader', 'writer', 'www']);

function normalizePublicationOrigin(value) {
  const url = parseHttpsUrl(value);
  if (url === null) return null;

  const labels = url.hostname.split('.');
  if (
    labels.length !== 3 ||
    labels[1] !== 'substack' ||
    labels[2] !== 'com' ||
    RESERVED_HOSTS.has(labels[0])
  ) {
    return null;
  }
  return url.origin;
}

function createPublicationStore(filePath) {
  let writeSequence = 0;

  function get() {
    try {
      const settings = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return settings === null ? null : normalizePublicationOrigin(settings.publicationOrigin);
    } catch {
      return null;
    }
  }

  function set(value) {
    const publicationOrigin = normalizePublicationOrigin(value);
    if (publicationOrigin === null) throw new TypeError('A valid Substack publication URL is required.');
    const temporaryPath = `${filePath}.${process.pid}.${++writeSequence}.tmp`;
    try {
      fs.writeFileSync(temporaryPath, `${JSON.stringify({ publicationOrigin })}\n`, { mode: 0o600 });
      fs.renameSync(temporaryPath, filePath);
    } catch (error) {
      try { fs.unlinkSync(temporaryPath); } catch { /* The temporary file was not created. */ }
      throw error;
    }
    return publicationOrigin;
  }

  return { get, set };
}

module.exports = { createPublicationStore, normalizePublicationOrigin };
