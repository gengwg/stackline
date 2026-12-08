'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const svgPath = path.join(root, 'assets', 'icon.svg');
const pngPath = path.join(root, 'assets', 'icon.png');
const size = 512;
const background = '#e95520';
const foreground = '#f4f1ed';
const bars = [
  { x1: 120, x2: 392, y: 156 },
  { x1: 120, x2: 322, y: 256 },
  { x1: 120, x2: 392, y: 356 },
];

const paths = bars.map(({ x1, x2, y }) => `    <path d="M${x1} ${y}h${x2 - x1}" stroke="${foreground}"/>`).join('\n');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-labelledby="title">
  <title id="title">Stackline</title>
  <rect width="${size}" height="${size}" rx="112" fill="${background}"/>
  <g fill="none" stroke-linecap="round" stroke-width="42">
${paths}
  </g>
</svg>
`;
fs.writeFileSync(svgPath, svg);

const drawBars = `stroke-linecap round ${bars.map(({ x1, x2, y }) => `line ${x1},${y} ${x2},${y}`).join(' ')}`;
const result = spawnSync('convert', [
  '-size', `${size}x${size}`,
  'xc:none',
  '-fill', background,
  '-draw', 'roundrectangle 0,0 511,511 112,112',
  '-fill', 'none',
  '-stroke', foreground,
  '-strokewidth', '42',
  '-draw', drawBars,
  '-strip',
  '-define', 'png:compression-filter=0',
  `PNG32:${pngPath}`,
], { stdio: 'inherit' });

if (result.error) throw result.error;
if (result.status !== 0) throw new Error('ImageMagick convert failed to generate the icon.');
console.log('Generated assets/icon.svg and assets/icon.png.');
