'use strict';

const http = require('node:http');

function createSubstackFixtureServer() {
  return http.createServer((request, response) => {
    if (request.url === '/slow-in-page') {
      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      response.write(`<!doctype html><html><body><button id="plain-button" type="button">Plain</button><script>
        document.getElementById('plain-button').focus();
        history.pushState({}, '', '/slow-in-page');
      </script>`);
      setTimeout(() => response.end('</body></html>'), 1000);
      return;
    }
    if (request.url === '/popup') {
      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      response.write("<!doctype html><html><body><script>setTimeout(() => window.open('javascript:alert(1)'), 0)</script></body></html>");
      setTimeout(() => response.end(), 3000);
      return;
    }

    const respond = () => {
      response.writeHead(request.url === '/publish/denied' ? 403 : 200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      response.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Substack</title></head><body><main>
      <h1>Local startup fixture</h1><p>Stackline startup test content.</p>
      <input id="plain-input" aria-label="Draft" type="text">
      <button id="plain-button" type="button">Plain</button>
      <div id="plain-editor" contenteditable="true"></div>
      <div id="open-host"></div>
      <closed-editor id="closed-host"></closed-editor>
      <div id="closed-plain"></div>
      <iframe id="child-frame" srcdoc="<input id='frame-input'>"></iframe>
      <script>
        for (const [id, mode] of [['open-host', 'open'], ['closed-host', 'closed'], ['closed-plain', 'closed']]) {
          const input = document.createElement('input');
          document.getElementById(id).attachShadow({ mode }).appendChild(input);
          if (id === 'closed-host') window.closedInput = input;
          if (id === 'closed-plain') window.closedPlainInput = input;
        }
      </script>
    </main></body></html>`);
    };
    if (request.url === '/slow') setTimeout(respond, 3000);
    else respond();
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
