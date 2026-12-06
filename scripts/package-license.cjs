'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');

function addLicenseToDeb(context) {
  if (context.target === null || context.target.name !== 'deb') return;

  const version = require('../package.json').version;
  const expected = path.join(root, 'dist', `stackline_${version}_amd64.deb`);
  const deb = path.resolve(context.file);
  if (deb !== expected) throw new Error('Refusing to modify an unexpected Debian artifact.');

  const workDirectory = fs.mkdtempSync(path.join(root, 'dist', '.deb-license-'));
  try {
    execFileSync('dpkg-deb', ['-R', deb, workDirectory], { stdio: 'pipe' });

    const documentationDirectory = path.join(workDirectory, 'usr', 'share', 'doc', 'stackline');
    fs.mkdirSync(documentationDirectory, { recursive: true });
    const copyright = `${fs.readFileSync(path.join(root, 'LICENSE'), 'utf8')}\n\n${fs.readFileSync(path.join(root, 'NOTICE'), 'utf8')}`;
    const copyrightPath = path.join(documentationDirectory, 'copyright');
    fs.writeFileSync(copyrightPath, copyright, { mode: 0o644 });

    execFileSync('dpkg-deb', ['--root-owner-group', '--build', workDirectory, deb], { stdio: 'pipe' });
  } finally {
    const resolved = fs.realpathSync(workDirectory);
    if (path.dirname(resolved) !== path.join(root, 'dist') || !path.basename(resolved).startsWith('.deb-license-')) {
      throw new Error('Refusing to remove an unexpected package work directory.');
    }
    fs.rmSync(resolved, { recursive: true, force: false });
  }
}

exports.default = addLicenseToDeb;
