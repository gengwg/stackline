'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { protocol } = require('electron');

const TOOLBAR_URL = 'stackline://toolbar/index.html';
const CONTENT_SECURITY_POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const ASSETS = new Map([
  ['/index.html', { filePath: path.join(__dirname, '..', 'renderer', 'index.html'), mimeType: 'text/html; charset=utf-8' }],
  ['/toolbar.js', { filePath: path.join(__dirname, '..', 'renderer', 'toolbar.js'), mimeType: 'text/javascript; charset=utf-8' }],
  ['/style.css', { filePath: path.join(__dirname, '..', 'renderer', 'style.css'), mimeType: 'text/css; charset=utf-8' }],
]);

function resolveToolbarAsset(value) {
  if (typeof value !== 'string') return null;

  try {
    const url = new URL(value);
    if (url.protocol !== 'stackline:' || url.host !== 'toolbar') return null;
    return ASSETS.get(url.pathname) || null;
  } catch {
    return null;
  }
}

function registerToolbarSchemePrivileges() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'stackline',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: false,
        corsEnabled: false,
        bypassCSP: false,
        stream: true,
      },
    },
  ]);
}

function registerToolbarProtocol() {
  protocol.handle('stackline', async (request) => {
    const asset = resolveToolbarAsset(request.url);
    if (asset === null) return new Response('Not found', { status: 404 });

    try {
      const body = await fs.promises.readFile(asset.filePath);
      return new Response(body, {
        headers: {
          'Content-Type': asset.mimeType,
          'Content-Security-Policy': CONTENT_SECURITY_POLICY,
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

module.exports = {
  TOOLBAR_URL,
  registerToolbarProtocol,
  registerToolbarSchemePrivileges,
  resolveToolbarAsset,
};
