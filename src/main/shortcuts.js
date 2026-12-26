'use strict';

const GO_ACTIONS = new Map([
  ['h', 'home'],
  ['e', 'explore'],
  ['b', 'saved'],
  ['a', 'activity'],
  ['d', 'dashboard'],
  ['p', 'new-post'],
]);
const SHORTCUT_CANDIDATES = new Set(['n', 'g', '?', ...GO_ACTIONS.keys()]);
const GO_TIMEOUT_MS = 1000;

function isPlainKeyDown(input) {
  return input.type === 'keyDown' &&
    !input.control &&
    !input.alt &&
    !input.meta &&
    (!input.shift || input.key === '?') &&
    !input.isAutoRepeat &&
    !input.isComposing;
}

function requiresEditableCheck(input) {
  return isPlainKeyDown(input) && SHORTCUT_CANDIDATES.has(input.key);
}

function createShortcutMatcher() {
  let goStartedAt = null;

  function reset() {
    goStartedAt = null;
  }

  function match(input, now) {
    if (input.type !== 'keyDown') return null;
    if (!isPlainKeyDown(input)) {
      reset();
      return null;
    }

    if (goStartedAt !== null) {
      const elapsed = now - goStartedAt;
      if (elapsed <= GO_TIMEOUT_MS) {
        reset();
        return GO_ACTIONS.get(input.key) || null;
      }
      reset();
    }

    if (input.key === 'g') {
      goStartedAt = now;
      return null;
    }
    if (input.key === 'n') return 'new-note';
    if (input.key === '?') return 'shortcuts';
    return null;
  }

  return { match, reset };
}

module.exports = { createShortcutMatcher, requiresEditableCheck };
