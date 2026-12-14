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

function rootFocus(nodes) {
  return {
    executeJavaScript: async () => 'root',
    debugger: {
      attach() {},
      detach() {},
      async sendCommand(method) {
        if (method === 'Accessibility.getFullAXTree') return { nodes };
        return {};
      },
    },
  };
}

function focused(role) {
  return {
    role: { value: role },
    properties: [{ name: 'focused', value: { value: true } }],
  };
}

test('detects a closed-shadow editor from accessibility focus', async () => {
  const contents = rootFocus([focused('RootWebArea'), focused('textbox')]);
  assert.equal(await isEditableTarget(contents), true);
});

test('allows shortcuts for ordinary root focus', async () => {
  const contents = rootFocus([focused('RootWebArea')]);
  assert.equal(await isEditableTarget(contents), false);
});

test('allows shortcuts when a valid accessibility tree has no focused node', async () => {
  const contents = rootFocus([{ role: { value: 'RootWebArea' }, properties: [] }]);
  assert.equal(await isEditableTarget(contents), false);
});

test('fails closed when accessibility focus is unavailable', async () => {
  const contents = rootFocus([]);
  assert.equal(await isEditableTarget(contents), true);
});
