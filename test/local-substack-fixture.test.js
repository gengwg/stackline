'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createSubstackFixtureServer } = require('../scripts/local-substack-fixture.cjs');

function get(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (response) => {
      let body = '';
      response.on('data', (chunk) => { body += chunk.toString(); });
      response.on('end', () => resolve({ statusCode: response.statusCode, body }));
    }).on('error', reject);
  });
}

test('serves a self-contained successful startup page', async () => {
  const server = createSubstackFixtureServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();

  try {
    const response = await get(`http://127.0.0.1:${address.port}/`);
    assert.equal(response.statusCode, 200);
    assert.match(response.body, /Local startup fixture/);
    assert.doesNotMatch(response.body, /https?:\/\//);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
