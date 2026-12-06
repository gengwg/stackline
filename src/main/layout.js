'use strict';

function calculateViewBounds(width, height, toolbarHeight) {
  const actualToolbarHeight = Math.min(toolbarHeight, height);

  return {
    toolbar: { x: 0, y: 0, width, height: actualToolbarHeight },
    content: {
      x: 0,
      y: actualToolbarHeight,
      width,
      height: height - actualToolbarHeight,
    },
  };
}

module.exports = { calculateViewBounds };
