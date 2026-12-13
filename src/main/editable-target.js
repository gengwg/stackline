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
  // Only these targets cannot conceal an editor in a closed shadow root.
  if (element === document.body || element === document.documentElement) return false;
  return element.tagName !== 'A' && element.tagName !== 'BUTTON';
})()`;

async function isEditableTarget(webContents) {
  try {
    const result = await webContents.executeJavaScript(EDITABLE_FOCUS_EXPRESSION);
    return typeof result === 'boolean' ? result : true;
  } catch {
    return true;
  }
}

module.exports = { isEditableTarget };
