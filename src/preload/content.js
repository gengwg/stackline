'use strict';

const { ipcRenderer } = require('electron');

const INPUT_CHANNEL = 'stackline:shortcut-input';
const SYNC_CHANNEL = 'stackline:focus-sync';
const ROOT_APPROVAL_CHANNEL = 'stackline:root-approval';
const ROOT_INSPECTION_TIMEOUT_MS = 2000;
const contextId = crypto.randomUUID();
let revision = 0;
let rootRequestSequence = 0;
let keyQueue = Promise.resolve();
const pendingRootRequests = new Map();

function wallTime() {
  return performance.timeOrigin + performance.now();
}

function reportFocus() {
  revision += 1;
  ipcRenderer.send(INPUT_CHANNEL, { type: 'focus', contextId, revision });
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

function requestRootApproval(message) {
  const deadline = message.receivedAt + ROOT_INSPECTION_TIMEOUT_MS;
  const remaining = deadline - wallTime();
  if (remaining <= 0) return Promise.resolve(null);

  return new Promise((resolve) => {
    const requestId = ++rootRequestSequence;
    const timeout = setTimeout(() => {
      if (pendingRootRequests.delete(requestId)) resolve(null);
    }, remaining);
    pendingRootRequests.set(requestId, (approved) => {
      clearTimeout(timeout);
      resolve(approved && wallTime() < deadline ? requestId : null);
    });
    try {
      ipcRenderer.send(INPUT_CHANNEL, {
        type: 'inspect-root',
        contextId,
        requestId,
        revision: message.revision,
        receivedAt: message.receivedAt,
      });
    } catch {
      clearTimeout(timeout);
      pendingRootRequests.delete(requestId);
      resolve(null);
    }
  });
}

function redactedMessage(message) {
  return {
    ...message,
    target: 'editable',
    input: { ...message.input, key: '' },
  };
}

ipcRenderer.on(ROOT_APPROVAL_CHANNEL, (event, message) => {
  if (
    message === null ||
    typeof message !== 'object' ||
    message.contextId !== contextId ||
    !Number.isSafeInteger(message.requestId)
  ) {
    return;
  }
  const resolve = pendingRootRequests.get(message.requestId);
  pendingRootRequests.delete(message.requestId);
  if (resolve) resolve(message.approved === true);
});

document.addEventListener('focusin', reportFocus, true);
document.addEventListener('focusout', reportFocus, true);
document.addEventListener('keydown', (event) => {
  if (!event.isTrusted) return;

  const target = targetKind(event.target);
  const message = {
    type: 'key',
    contextId,
    revision,
    target,
    receivedAt: wallTime(),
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
  };

  // Later keys wait behind ambiguous root focus so their order is preserved.
  keyQueue = keyQueue.then(async () => {
    if (message.target !== 'root') {
      ipcRenderer.send(INPUT_CHANNEL, message);
      return;
    }
    const approvalId = await requestRootApproval(message);
    if (approvalId === null) {
      ipcRenderer.send(INPUT_CHANNEL, redactedMessage(message));
    } else {
      ipcRenderer.send(INPUT_CHANNEL, { ...message, approvalId });
    }
  }).catch(() => {});
}, true);

ipcRenderer.on(SYNC_CHANNEL, (event, requestId) => {
  ipcRenderer.send(INPUT_CHANNEL, { type: 'sync', contextId, requestId, revision });
});

reportFocus();
