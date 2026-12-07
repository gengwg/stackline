'use strict';

const { classifyUrl } = require('./security-policy');

const MULTIPART_BOUNDARY = /^[A-Za-z0-9'()+_,\-./:=?]{1,70}$/;

function isValidPostBody(postBody) {
  if (postBody.contentType === 'application/x-www-form-urlencoded') return true;
  return postBody.contentType === 'multipart/form-data' && MULTIPART_BOUNDARY.test(postBody.boundary || '');
}

function shouldHandleExternalNavigation(isMainFrame) {
  return isMainFrame === true;
}

function popupNavigationOptions(details) {
  const hasPostBody = details.postBody != null && Array.isArray(details.postBody.data);
  const validPostBody = hasPostBody && isValidPostBody(details.postBody);
  const options = {};

  if (validPostBody) {
    options.postData = details.postBody.data;
    if (details.referrer !== undefined) options.httpReferrer = details.referrer;
    options.extraHeaders = `Content-Type: ${details.postBody.contentType}`;
    if (details.postBody.contentType === 'multipart/form-data') {
      options.extraHeaders += `; boundary=${details.postBody.boundary}`;
    }
  }

  return {
    url: details.url,
    options,
    externalPostBlocked: hasPostBody && classifyUrl(details.url) === 'external',
    invalidPostBody: hasPostBody && !validPostBody,
  };
}

function isSuccessfulMainFrameResponse(statusCode) {
  return Number.isInteger(statusCode) && statusCode >= 200 && statusCode < 400;
}

module.exports = {
  isSuccessfulMainFrameResponse,
  popupNavigationOptions,
  shouldHandleExternalNavigation,
};
