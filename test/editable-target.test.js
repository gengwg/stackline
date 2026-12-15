'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { isEditableTarget } = require('../src/main/editable-target');

test('fails closed when native focus evidence is unavailable', async () => {
  const contents = {
    debugger: {
      attach() { throw new Error('destroyed'); },
    },
  };
  assert.equal(await isEditableTarget(contents), true);
});

function rootFocus(nodes, describedNode) {
  return {
    executeJavaScript: async () => { throw new Error('page JavaScript must not be called'); },
    debugger: {
      attach() {},
      detach() {},
      async sendCommand(method) {
        if (method === 'Accessibility.getFullAXTree') return { nodes };
        if (method === 'DOM.describeNode') return { node: describedNode };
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

function editable(role, value = 'richtext') {
  const node = focused(role);
  node.properties.push({ name: 'editable', value: { value } });
  return node;
}

test('fails closed when a native focus command stalls', { timeout: 1000 }, async () => {
  let detached = false;
  const contents = {
    debugger: {
      attach() {},
      detach() { detached = true; },
      async sendCommand(method) {
        if (method === 'DOM.enable') return new Promise(() => {});
        return {};
      },
    },
  };
  assert.equal(await isEditableTarget(contents), true);
  assert.equal(detached, true);
});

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

test('treats a contenteditable link as editable from native attributes', async () => {
  const contents = rootFocus(
    [{ ...focused('generic'), backendDOMNodeId: 1 }],
    { nodeName: 'A', attributes: ['contenteditable', 'true'] },
  );
  assert.equal(await isEditableTarget(contents), true);
});

test('treats an editable document role as editable from accessibility metadata', async () => {
  const contents = rootFocus([editable('document')]);
  assert.equal(await isEditableTarget(contents), true);
});

test('accepts plaintext and boolean accessibility editability', async () => {
  for (const value of ['plaintext', true]) {
    const contents = rootFocus([editable('document', value)]);
    assert.equal(await isEditableTarget(contents), true);
  }
});

test('treats inherited link editability as editable from accessibility metadata', async () => {
  const contents = rootFocus(
    [{ ...editable('link'), backendDOMNodeId: 1 }],
    { nodeName: 'A', attributes: ['href', '#'] },
  );
  assert.equal(await isEditableTarget(contents), true);
});

test('allows shortcuts for a plain link', async () => {
  const contents = rootFocus(
    [{ ...focused('link'), backendDOMNodeId: 1 }],
    { nodeName: 'A', attributes: ['href', '#'] },
  );
  assert.equal(await isEditableTarget(contents), false);
});
