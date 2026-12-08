'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { releaseVersionFromTag } = require('../scripts/release-version.cjs');

test('accepts stable semantic version tags', () => {
  assert.equal(releaseVersionFromTag('v0.1.3'), '0.1.3');
  assert.equal(releaseVersionFromTag('v12.34.56'), '12.34.56');
});

test('rejects malformed, leading-zero, and prerelease tags', () => {
  for (const tag of [
    '0.1.3',
    'v1.2',
    'v1.2.3.4',
    'v01.2.3',
    'v1.02.3',
    'v1.2.03',
    'v1.2.3-rc.1',
    'main',
    'v1.2.3;echo-unsafe',
    '',
    undefined,
  ]) {
    assert.throws(() => releaseVersionFromTag(tag), /release tag must be v<major>\.<minor>\.<patch>/, String(tag));
  }
});
