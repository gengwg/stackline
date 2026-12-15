'use strict';

const NON_EDITING_ROOT_ROLES = new Set(['RootWebArea', 'document', 'body']);
const EDITING_NODE_NAMES = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'IFRAME', 'FRAME']);
const NON_EDITING_NODE_NAMES = new Set(['A', 'BUTTON']);

function isFocused(node) {
  return node.ignored !== true && node.properties?.some((property) => {
    return property.name === 'focused' && property.value?.value === true;
  });
}

function isEditableAXNode(node) {
  return node.properties?.some((property) => {
    const value = property.value?.value;
    return property.name === 'editable' && (value === true || value === 'richtext' || value === 'plaintext');
  });
}

function isEditableDomNode(node) {
  if (!node || typeof node.nodeName !== 'string') return true;
  if (EDITING_NODE_NAMES.has(node.nodeName) || node.isContentEditable === true) return true;
  const attributes = Array.isArray(node.attributes) ? node.attributes : [];
  for (let index = 0; index < attributes.length; index += 2) {
    if (attributes[index] === 'contenteditable' && attributes[index + 1] !== 'false') return true;
  }
  return !NON_EDITING_NODE_NAMES.has(node.nodeName);
}

async function isEditableTarget(webContents, timeoutMs = 500) {
  if (webContents.focusedFrame && webContents.focusedFrame !== webContents.mainFrame) return true;

  const { debugger: chromiumDebugger } = webContents;
  const deadline = performance.now() + timeoutMs;
  async function sendCommand(method, params) {
    let timeout;
    try {
      return await Promise.race([
        chromiumDebugger.sendCommand(method, params),
        new Promise((resolve, reject) => {
          timeout = setTimeout(() => reject(new Error('Native focus command timed out.')), Math.max(0, deadline - performance.now()));
        }),
      ]);
    } finally {
      clearTimeout(timeout);
    }
  }

  try {
    chromiumDebugger.attach('1.3');
    await sendCommand('DOM.enable');
    await sendCommand('Accessibility.enable');
    const { nodes } = await sendCommand('Accessibility.getFullAXTree');
    if (!Array.isArray(nodes) || nodes.length === 0) return true;

    for (const node of nodes) {
      if (!isFocused(node)) continue;
      if (isEditableAXNode(node)) return true;
      if (NON_EDITING_ROOT_ROLES.has(node.role?.value)) continue;
      if (!Number.isInteger(node.backendDOMNodeId)) return true;
      const described = await sendCommand('DOM.describeNode', {
        backendNodeId: node.backendDOMNodeId,
      });
      if (isEditableDomNode(described.node)) return true;
    }
    return false;
  } catch {
    return true;
  } finally {
    try {
      await sendCommand('Accessibility.disable');
      await sendCommand('DOM.disable');
    } catch {
      // A destroyed contents or debugger already counts as editable above.
    }
    try {
      chromiumDebugger.detach();
    } catch {
      // A destroyed debugger needs no further cleanup.
    }
  }
}

module.exports = { isEditableTarget };
