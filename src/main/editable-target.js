'use strict';

const NON_EDITING_ROOT_ROLES = new Set(['RootWebArea', 'document', 'body']);
const EDITING_NODE_NAMES = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'IFRAME', 'FRAME']);
const NON_EDITING_NODE_NAMES = new Set(['A', 'BUTTON']);

function isFocused(node) {
  return node.ignored !== true && node.properties?.some((property) => {
    return property.name === 'focused' && property.value?.value === true;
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

async function isEditableTarget(webContents) {
  if (webContents.focusedFrame && webContents.focusedFrame !== webContents.mainFrame) return true;

  const { debugger: chromiumDebugger } = webContents;
  try {
    chromiumDebugger.attach('1.3');
    await chromiumDebugger.sendCommand('DOM.enable');
    await chromiumDebugger.sendCommand('Accessibility.enable');
    const { nodes } = await chromiumDebugger.sendCommand('Accessibility.getFullAXTree');
    if (!Array.isArray(nodes) || nodes.length === 0) return true;

    for (const node of nodes) {
      if (!isFocused(node) || NON_EDITING_ROOT_ROLES.has(node.role?.value)) continue;
      if (!Number.isInteger(node.backendDOMNodeId)) return true;
      const described = await chromiumDebugger.sendCommand('DOM.describeNode', {
        backendNodeId: node.backendDOMNodeId,
      });
      if (isEditableDomNode(described.node)) return true;
    }
    return false;
  } catch {
    return true;
  } finally {
    try {
      await chromiumDebugger.sendCommand('Accessibility.disable');
      await chromiumDebugger.sendCommand('DOM.disable');
      chromiumDebugger.detach();
    } catch {
      // A destroyed contents or debugger already counts as editable above.
    }
  }
}

module.exports = { isEditableTarget };
