'use strict';

const NAVIGATION_ACTIONS = new Set(['back', 'forward', 'reload', 'home', 'dashboard', 'open-external']);

function isSubstackHostname(hostname) {
  return hostname === 'substack.com' || hostname.endsWith('.substack.com');
}

function parseHttpsUrl(value) {
  if (typeof value !== 'string') return null;

  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.username !== '' ||
      url.password !== '' ||
      (url.port !== '' && url.port !== '443')
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

function classifyUrl(value) {
  const url = parseHttpsUrl(value);
  if (url === null) return 'blocked';
  return isSubstackHostname(url.hostname) ? 'app' : 'external';
}

function isPermissionAllowed(permission, requestingUrl) {
  return permission === 'notifications' && classifyUrl(requestingUrl) === 'app';
}

function isNavigationAction(value) {
  return typeof value === 'string' && NAVIGATION_ACTIONS.has(value);
}

function isTrustedToolbarUrl(value, expectedUrl) {
  return typeof value === 'string' && typeof expectedUrl === 'string' && value === expectedUrl;
}

module.exports = {
  classifyUrl,
  isNavigationAction,
  parseHttpsUrl,
  isPermissionAllowed,
  isSubstackHostname,
  isTrustedToolbarUrl,
};
