'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  classifyUrl,
  isNavigationAction,
  isPermissionAllowed,
  isTrustedToolbarUrl,
} = require('../src/main/security-policy');

test('keeps HTTPS Substack application URLs inside the app', () => {
  const cases = [
    'https://substack.com',
    'https://substack.com/',
    'https://substack.com:443/sign-in',
    'https://reader.substack.com/library',
    'https://writer.substack.com/p/post-1?source=share#comments',
    'https://team.news.substack.com/notes',
  ];

  for (const value of cases) {
    assert.equal(classifyUrl(value), 'app', value);
  }
});

test('opens only ordinary external HTTPS URLs in the system browser', () => {
  const cases = [
    'https://example.com/article',
    'https://example.com:443/article',
    'https://substack.com.evil.example/phishing',
    'https://evil.example/?next=https://substack.com',
    'https://substack.com./',
  ];

  for (const value of cases) {
    assert.equal(classifyUrl(value), 'external', value);
  }
});

test('blocks insecure, credentialed, non-default-port, and malformed URLs', () => {
  const cases = [
    'http://substack.com',
    'http://example.com',
    'https://user:pass@example.com/',
    'https://user@substack.com/',
    'https://substack.com:444/',
    'https://example.com:444/',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'data:text/html,hello',
    'ssh://example.com',
    'not a URL',
    '',
    null,
    undefined,
    42,
  ];

  for (const value of cases) {
    assert.equal(classifyUrl(value), 'blocked', String(value));
  }
});

test('allows notifications only for the Substack application', () => {
  assert.equal(isPermissionAllowed('notifications', 'https://substack.com/inbox'), true);
  assert.equal(isPermissionAllowed('notifications', 'https://reader.substack.com/'), true);
  assert.equal(isPermissionAllowed('notifications', 'https://example.com/'), false);
  assert.equal(isPermissionAllowed('notifications', 'not a URL'), false);
});

test('denies privileged browser permissions even for Substack', () => {
  const permissions = [
    'media',
    'geolocation',
    'clipboard-read',
    'clipboard-sanitized-write',
    'midiSysex',
    'pointerLock',
    'fullscreen',
    'openExternal',
    'unknown',
  ];

  for (const permission of permissions) {
    assert.equal(isPermissionAllowed(permission, 'https://substack.com/'), false, permission);
  }
});

test('accepts only the six toolbar navigation actions', () => {
  for (const action of ['back', 'forward', 'reload', 'home', 'dashboard', 'open-external']) {
    assert.equal(isNavigationAction(action), true, action);
  }

  for (const action of ['quit', 'execute', '__proto__', '', null, undefined, 1]) {
    assert.equal(isNavigationAction(action), false, String(action));
  }
});

test('trusts IPC only from the exact local toolbar URL', () => {
  const expected = 'file:///opt/stackline/resources/app/src/renderer/index.html';

  assert.equal(isTrustedToolbarUrl(expected, expected), true);
  assert.equal(isTrustedToolbarUrl(`${expected}#remote`, expected), false);
  assert.equal(isTrustedToolbarUrl('https://substack.com/', expected), false);
  assert.equal(isTrustedToolbarUrl('file:///etc/passwd', expected), false);
  assert.equal(isTrustedToolbarUrl(expected, undefined), false);
});
