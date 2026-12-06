'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { calculateViewBounds } = require('../src/main/layout');

test('places content below the fixed-height toolbar', () => {
  assert.deepEqual(calculateViewBounds(1200, 800, 48), {
    toolbar: { x: 0, y: 0, width: 1200, height: 48 },
    content: { x: 0, y: 48, width: 1200, height: 752 },
  });
});

test('recomputes both views when the window is resized', () => {
  assert.deepEqual(calculateViewBounds(800, 600, 48), {
    toolbar: { x: 0, y: 0, width: 800, height: 48 },
    content: { x: 0, y: 48, width: 800, height: 552 },
  });
});

test('never gives the content view a negative height', () => {
  assert.deepEqual(calculateViewBounds(800, 40, 48), {
    toolbar: { x: 0, y: 0, width: 800, height: 40 },
    content: { x: 0, y: 40, width: 800, height: 0 },
  });
});
