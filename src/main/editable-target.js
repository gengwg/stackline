'use strict';

const EDITABLE_FOCUS_EXPRESSION = `(() => {
  let element = document.activeElement;
  while (element && element.shadowRoot && element.shadowRoot.activeElement) {
    element = element.shadowRoot.activeElement;
  }
  if (!element) return true;
  if (element.tagName === 'IFRAME' || element.tagName === 'FRAME') return true;
  if (element.isContentEditable) return true;
  if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.tagName === 'SELECT') return true;
  if (element.closest('[contenteditable]:not([contenteditable="false"])') !== null) return true;
  if (element === document.body || element === document.documentElement) {
    return 'root';
  }
  // Native links and buttons cannot conceal an editor in a closed shadow root.
  return element.tagName !== 'A' && element.tagName !== 'BUTTON';
})()`;

const NON_EDITING_ROOT_ROLES = new Set(['RootWebArea', 'document', 'body']);

async function isFocusedRootEditable(webContents) {
  const { debugger: chromiumDebugger } = webContents;
  chromiumDebugger.attach('1.3');
  try {
    await chromiumDebugger.sendCommand('Accessibility.enable');
    const { nodes } = await chromiumDebugger.sendCommand('Accessibility.getFullAXTree');
    if (!Array.isArray(nodes) || nodes.length === 0) return true;

    for (const node of nodes) {
      if (node.ignored === true) continue;
      const focused = node.properties?.some((property) => {
        return property.name === 'focused' && property.value?.value === true;
      });
      if (!focused) continue;

      if (!NON_EDITING_ROOT_ROLES.has(node.role?.value)) return true;
    }
    return false;
  } finally {
    await chromiumDebugger.sendCommand('Accessibility.disable');
    chromiumDebugger.detach();
  }
}

async function isEditableTarget(webContents) {
  try {
    const result = await webContents.executeJavaScript(EDITABLE_FOCUS_EXPRESSION);
    if (result === 'root') return await isFocusedRootEditable(webContents);
    return typeof result === 'boolean' ? result : true;
  } catch {
    return true;
  }
}

module.exports = { isEditableTarget };
