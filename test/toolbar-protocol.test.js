'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { TOOLBAR_URL, resolveToolbarAsset } = require('../src/main/toolbar-protocol');

const renderer = path.resolve(__dirname, '..', 'src', 'renderer');

test('resolves only the three toolbar assets with explicit MIME types', () => {
  assert.equal(TOOLBAR_URL, 'stackline://toolbar/index.html');
  assert.deepEqual(resolveToolbarAsset(TOOLBAR_URL), {
    filePath: path.join(renderer, 'index.html'),
    mimeType: 'text/html; charset=utf-8',
  });
  assert.deepEqual(resolveToolbarAsset('stackline://toolbar/toolbar.js'), {
    filePath: path.join(renderer, 'toolbar.js'),
    mimeType: 'text/javascript; charset=utf-8',
  });
  assert.deepEqual(resolveToolbarAsset('stackline://toolbar/style.css'), {
    filePath: path.join(renderer, 'style.css'),
    mimeType: 'text/css; charset=utf-8',
  });
});

test('rejects other hosts, schemes, files, and traversal attempts', () => {
  const cases = [
    'stackline://other/index.html',
    'stackline://toolbar/main.js',
    'stackline://toolbar/../main/main.js',
    'stackline://toolbar/%2e%2e/main/main.js',
    'stackline://toolbar/%2Fetc%2Fpasswd',
    'https://toolbar/index.html',
    'file:///src/renderer/index.html',
    'not a URL',
    '',
    null,
  ];

  for (const value of cases) {
    assert.equal(resolveToolbarAsset(value), null, String(value));
  }
});
