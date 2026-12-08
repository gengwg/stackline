'use strict';

const DEFAULT_HOME_URL = 'https://substack.com/';

function getHomeUrl(environment = process.env) {
  const value = environment.STACKLINE_SMOKE_URL;
  if (value === undefined) return DEFAULT_HOME_URL;

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('STACKLINE_SMOKE_URL must be an HTTP URL on 127.0.0.1.');
  }

  if (
    url.protocol !== 'http:' ||
    url.hostname !== '127.0.0.1' ||
    url.username !== '' ||
    url.password !== '' ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== ''
  ) {
    throw new Error('STACKLINE_SMOKE_URL must be an HTTP root URL on 127.0.0.1.');
  }

  return url.href;
}

function getExpectedContentHostname(environment = process.env) {
  return new URL(getHomeUrl(environment)).hostname;
}

module.exports = { getExpectedContentHostname, getHomeUrl };
