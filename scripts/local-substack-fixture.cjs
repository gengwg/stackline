'use strict';

const http = require('node:http');

function createSubstackFixtureServer() {
  return http.createServer((request, response) => {
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    response.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Substack</title></head><body><main><h1>Local startup fixture</h1><p>Stackline startup test content.</p></main></body></html>');
  });
}

if (require.main === module) {
  const port = Number(process.env.STACKLINE_FIXTURE_PORT || 8080);
  const server = createSubstackFixtureServer();
  server.listen(port, '127.0.0.1', () => {
    console.log('stackline:fixture-ready');
  });
}

module.exports = { createSubstackFixtureServer };
