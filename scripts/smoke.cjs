'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { cleanupSmokeProfile, createIsolatedSmokeEnvironment } = require('./smoke-profile.cjs');
const { publicSmokeDiagnostics } = require('./smoke-diagnostics.cjs');

const root = path.resolve(__dirname, '..');
const isPackaged = process.argv[2] !== undefined;
const electronPath = isPackaged ? path.resolve(process.argv[2]) : require('electron');
const { env, profileDirectory } = createIsolatedSmokeEnvironment();
const hasDisplay = Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
const appArguments = isPackaged ? [] : [root];
const command = hasDisplay ? electronPath : 'xvfb-run';
const args = hasDisplay ? appArguments : ['-a', electronPath, ...appArguments];

assert.equal(typeof electronPath, 'string');

let stderr = '';
let stdoutBuffer = '';
let settled = false;
let succeeded = false;
let failure = null;
let sawWindow = false;
let sawContent = false;
let sawToolbar = false;

const child = spawn(command, args, {
  cwd: root,
  detached: true,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
});

function stop(signal) {
  if (Number.isInteger(child.pid) && child.exitCode === null && child.signalCode === null) {
    process.kill(-child.pid, signal);
  }
}

function finish(error) {
  if (settled) return;
  settled = true;
  clearTimeout(timeout);

  failure = error;
  if (failure === null && stderr.includes('UnhandledPromiseRejection')) {
    failure = new Error('Electron reported an unhandled promise rejection during startup.');
  }

  if (failure !== null) {
    stop('SIGKILL');
    return;
  }

  succeeded = true;
  stop('SIGTERM');
}

const timeout = setTimeout(() => {
  finish(new Error('Timed out waiting for Electron startup markers.'));
}, 45000);

function inspectMainStdout(chunk) {
  stdoutBuffer += chunk.toString();
  const lines = stdoutBuffer.split(/\r?\n/);
  stdoutBuffer = lines.pop();

  for (const line of lines) {
    if (line === 'stackline:window-ready') sawWindow = true;
    if (line === 'stackline:content-loaded:substack.com') sawContent = true;
    if (line === 'stackline:toolbar-loaded') sawToolbar = true;
  }

  if (sawWindow && sawContent && sawToolbar) finish(null);
}

child.stdout.on('data', inspectMainStdout);
child.stderr.on('data', (chunk) => {
  stderr = `${stderr}${chunk.toString()}`.slice(-65536);
});
child.on('error', (error) => finish(error));
child.on('close', (code, signal) => {
  try {
    cleanupSmokeProfile(profileDirectory);
  } catch {
    succeeded = false;
    failure = new Error('Could not remove the isolated smoke profile.');
  }

  if (failure !== null) {
    const diagnostics = publicSmokeDiagnostics(stderr);
    if (diagnostics !== '') console.error(diagnostics);
    console.error(failure.message);
    process.exitCode = 1;
  } else if (succeeded) {
    console.log('Smoke test passed: toolbar, window, and Substack content started with an isolated profile.');
  } else {
    console.error(`Electron exited before startup completed (code=${code}, signal=${signal}).`);
    process.exitCode = 1;
  }
});

process.on('exit', () => {
  if (!settled) stop('SIGKILL');
});
