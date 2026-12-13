'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { isEditableTarget } = require('../src/main/editable-target');

test('returns the page focus classification', async () => {
  const editable = { executeJavaScript: async () => true };
  const nonEditable = { executeJavaScript: async () => false };

  assert.equal(await isEditableTarget(editable), true);
  assert.equal(await isEditableTarget(nonEditable), false);
});

test('fails closed when the focus check cannot return a boolean', async () => {
  const rejected = { executeJavaScript: async () => { throw new Error('destroyed'); } };
  const nonBoolean = { executeJavaScript: async () => undefined };

  assert.equal(await isEditableTarget(rejected), true);
  assert.equal(await isEditableTarget(nonBoolean), true);
});
