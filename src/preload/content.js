'use strict';

const { ipcRenderer } = require('electron');

const INPUT_CHANNEL = 'stackline:shortcut-input';
const SYNC_CHANNEL = 'stackline:focus-sync';
let revision = 0;

function reportFocus() {
  revision += 1;
  ipcRenderer.send(INPUT_CHANNEL, { type: 'focus', revision });
}

function targetKind(target) {
  if (!target || typeof target.tagName !== 'string') return 'editable';
  if (target.tagName === 'IFRAME' || target.tagName === 'FRAME') return 'editable';
  if (target.isContentEditable) return 'editable';
  if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return 'editable';
  if (target.closest('[contenteditable]:not([contenteditable="false"])') !== null) return 'editable';
  if (target === document.body || target === document.documentElement) return 'root';
  return target.tagName === 'A' || target.tagName === 'BUTTON' ? 'native' : 'editable';
}

document.addEventListener('focusin', reportFocus, true);
document.addEventListener('focusout', reportFocus, true);
document.addEventListener('keydown', (event) => {
  if (!event.isTrusted) return;

  const target = targetKind(event.target);
  ipcRenderer.send(INPUT_CHANNEL, {
    type: 'key',
    revision,
    target,
    receivedAt: Date.now(),
    input: {
      type: 'keyDown',
      key: target === 'editable' ? '' : event.key,
      control: event.ctrlKey,
      alt: event.altKey,
      meta: event.metaKey,
      shift: event.shiftKey,
      isAutoRepeat: event.repeat,
      isComposing: event.isComposing,
    },
  });
}, true);

ipcRenderer.on(SYNC_CHANNEL, (event, requestId) => {
  ipcRenderer.send(INPUT_CHANNEL, { type: 'sync', requestId, revision });
});

reportFocus();
