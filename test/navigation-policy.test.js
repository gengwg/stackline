'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  isSuccessfulMainFrameResponse,
  popupNavigationOptions,
  shouldHandleExternalNavigation,
} = require('../src/main/navigation-policy');

test('handles external navigation only for the main frame', () => {
  assert.equal(shouldHandleExternalNavigation(true), true);
  assert.equal(shouldHandleExternalNavigation(false), false);
  assert.equal(shouldHandleExternalNavigation(undefined), false);
  assert.equal(shouldHandleExternalNavigation(null), false);
});

test('preserves POST data and referrer for an allowed in-app popup', () => {
  const postBody = {
    contentType: 'application/x-www-form-urlencoded',
    data: [{ type: 'rawData', bytes: Buffer.from('a=1') }],
  };
  const referrer = { url: 'https://substack.com/form', policy: 'always' };

  const result = popupNavigationOptions({
    url: 'https://substack.com/submit',
    postBody,
    referrer,
  });

  assert.equal(result.url, 'https://substack.com/submit');
  assert.deepEqual(result.options, {
    postData: postBody.data,
    httpReferrer: referrer,
    extraHeaders: 'Content-Type: application/x-www-form-urlencoded',
  });
  assert.equal(result.externalPostBlocked, false);
  assert.equal(result.invalidPostBody, false);
});

test('preserves multipart content type and boundary for an in-app popup', () => {
  const result = popupNavigationOptions({
    url: 'https://substack.com/submit',
    postBody: {
      contentType: 'multipart/form-data',
      boundary: '----stackline-boundary',
      data: [{ type: 'rawData', bytes: Buffer.from('a=1') }],
    },
    referrer: { url: 'https://substack.com/form', policy: 'always' },
  });

  assert.equal(result.options.extraHeaders, 'Content-Type: multipart/form-data; boundary=----stackline-boundary');
  assert.equal(result.invalidPostBody, false);
});

test('rejects unsafe POST content types and multipart boundaries', () => {
  for (const postBody of [
    { contentType: 'text/plain', data: [] },
    { contentType: 'multipart/form-data', boundary: 'bad\r\nX-Injected: true', data: [] },
    { contentType: 'multipart/form-data', data: [] },
  ]) {
    const result = popupNavigationOptions({
      url: 'https://substack.com/submit',
      postBody,
      referrer: { url: 'https://substack.com/form', policy: 'always' },
    });
    assert.equal(result.invalidPostBody, true);
    assert.deepEqual(result.options, {});
  }
});

test('blocks an external popup POST instead of converting it to GET', () => {
  const result = popupNavigationOptions({
    url: 'https://example.com/submit',
    postBody: {
      contentType: 'application/x-www-form-urlencoded',
      data: [{ type: 'rawData', bytes: Buffer.from('a=1') }],
    },
    referrer: { url: 'https://substack.com/form', policy: 'always' },
  });

  assert.equal(result.externalPostBlocked, true);
});

test('uses an ordinary navigation for popups without POST bodies', () => {
  for (const url of ['https://substack.com/post/1', 'https://example.com/article']) {
    const result = popupNavigationOptions({ url, postBody: undefined, referrer: undefined });
    assert.deepEqual(result.options, {});
    assert.equal(result.externalPostBlocked, false);
  }
});

test('accepts only successful main-frame HTTP responses', () => {
  for (const statusCode of [200, 201, 204, 301, 302, 304, 399]) {
    assert.equal(isSuccessfulMainFrameResponse(statusCode), true, String(statusCode));
  }

  for (const statusCode of [-1, 0, 100, 199, 400, 401, 403, 404, 429, 500, 503, null, undefined, '200']) {
    assert.equal(isSuccessfulMainFrameResponse(statusCode), false, String(statusCode));
  }
});
