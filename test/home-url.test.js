'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getExpectedContentHostname, getHomeUrl } = require('../src/main/home-url');

test('uses the official Substack application by default', () => {
  assert.equal(getHomeUrl({}), 'https://substack.com/');
  assert.equal(getExpectedContentHostname({}), 'substack.com');
});

test('accepts an explicit loopback-only smoke fixture URL', () => {
  const env = { STACKLINE_SMOKE_URL: 'http://127.0.0.1:8080/' };
  assert.equal(getHomeUrl(env), 'http://127.0.0.1:8080/');
  assert.equal(getExpectedContentHostname(env), '127.0.0.1');
});

test('rejects non-loopback, insecure-credentialed, and non-root smoke URLs', () => {
  for (const value of [
    'https://substack.com/',
    'http://example.com/',
    'http://localhost:8080/',
    'http://user:pass@127.0.0.1:8080/',
    'http://127.0.0.1:8080/private',
    'http://127.0.0.1:8080/?query=1',
    'not a URL',
    '',
  ]) {
    assert.throws(() => getHomeUrl({ STACKLINE_SMOKE_URL: value }), /STACKLINE_SMOKE_URL/, value);
  }
});
