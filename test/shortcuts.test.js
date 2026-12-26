'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createShortcutMatcher, requiresEditableCheck } = require('../src/main/shortcuts');

function keyDown(key, overrides = {}) {
  return {
    type: 'keyDown',
    key,
    control: false,
    alt: false,
    meta: false,
    shift: key === '?',
    isAutoRepeat: false,
    isComposing: false,
    ...overrides,
  };
}

test('matches direct compose and help shortcuts', () => {
  const matcher = createShortcutMatcher();
  assert.equal(matcher.match(keyDown('n'), 100), 'new-note');
  assert.equal(matcher.match(keyDown('?'), 100), 'shortcuts');
});

test('matches X-style go sequences within one second', () => {
  const actions = new Map([
    ['h', 'home'],
    ['e', 'explore'],
    ['b', 'saved'],
    ['a', 'activity'],
    ['d', 'dashboard'],
    ['p', 'new-post'],
  ]);

  for (const [key, action] of actions) {
    const matcher = createShortcutMatcher();
    assert.equal(matcher.match(keyDown('g'), 100), null);
    assert.equal(matcher.match(keyDown(key), 1100), action, key);
  }
});

test('expires and resets a go prefix instead of dispatching a stale navigation', () => {
  const expired = createShortcutMatcher();
  expired.match(keyDown('g'), 100);
  assert.equal(expired.match(keyDown('h'), 1101), null);

  const unrelated = createShortcutMatcher();
  unrelated.match(keyDown('g'), 100);
  unrelated.match(keyDown('x'), 200);
  assert.equal(unrelated.match(keyDown('h'), 300), null);
});

test('ignores modified, repeated, composing, and key-up input', () => {
  const inputs = [
    keyDown('n', { control: true }),
    keyDown('n', { alt: true }),
    keyDown('n', { meta: true }),
    keyDown('n', { shift: true }),
    keyDown('n', { isAutoRepeat: true }),
    keyDown('n', { isComposing: true }),
    keyDown('n', { type: 'keyUp' }),
  ];

  for (const input of inputs) {
    const matcher = createShortcutMatcher();
    assert.equal(matcher.match(input, 100), null);
    assert.equal(matcher.match(keyDown('h'), 200), null);
  }
});

test('checks focus only for unmodified key-down shortcut candidates', () => {
  for (const key of ['n', 'g', '?', 'h', 'e', 'b', 'a', 'd', 'p']) {
    assert.equal(requiresEditableCheck(keyDown(key)), true, key);
  }

  for (const input of [
    keyDown('x'),
    keyDown('n', { control: true }),
    keyDown('n', { alt: true }),
    keyDown('n', { meta: true }),
    keyDown('n', { shift: true }),
    keyDown('n', { isAutoRepeat: true }),
    keyDown('n', { isComposing: true }),
    keyDown('n', { type: 'keyUp' }),
  ]) {
    assert.equal(requiresEditableCheck(input), false);
  }
});
