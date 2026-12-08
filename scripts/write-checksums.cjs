'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const version = require('../package.json').version;
const artifacts = [
  `stackline-${version}-x86_64.AppImage`,
  `stackline_${version}_amd64.deb`,
];

const manifest = artifacts.map((artifact) => {
  const file = path.join(root, 'dist', artifact);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  return `${hash}  ${artifact}`;
}).join('\n');

fs.writeFileSync(path.join(root, 'dist', 'SHA256SUMS'), `${manifest}\n`);
console.log(`Wrote SHA256SUMS for Stackline ${version}.`);
