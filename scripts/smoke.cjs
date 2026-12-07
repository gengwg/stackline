'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { cleanupSmokeProfile, createIsolatedSmokeEnvironment } = require('./smoke-profile.cjs');
const { getExpectedContentHostname } = require('../src/main/home-url');
const { publicSmokeDiagnostics } = require('./smoke-diagnostics.cjs');
const { evaluateSmokeClose, shouldForceKillAfterTimeout } = require('./smoke-lifecycle.cjs');

const root = path.resolve(__dirname, '..');
const isPackaged = process.argv[2] !== undefined;
const expectedContentHostname = getExpectedContentHostname(process.env);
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
let shutdownStartedAt = null;
let shutdownTimeout = null;
let harnessForcedKill = false;
const deliveredSignals = new Set();

const child = spawn(command, args, {
  cwd: root,
  detached: true,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
});

function stop(signal) {
  if (Number.isInteger(child.pid) && child.exitCode === null && child.signalCode === null) {
    try {
      process.kill(-child.pid, signal);
      deliveredSignals.add(signal);
    } catch {
      // The child can exit between the liveness check and signal delivery.
    }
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
  shutdownStartedAt = Date.now();
  stop('SIGTERM');
  shutdownTimeout = setTimeout(() => {
    const closed = child.exitCode !== null || child.signalCode !== null;
    if (shouldForceKillAfterTimeout({ closed, elapsedMs: Date.now() - shutdownStartedAt, timeoutMs: 5000 })) {
      console.error('Electron shutdown timed out; forcing termination.');
      harnessForcedKill = true;
      stop('SIGKILL');
    }
  }, 5000);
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
    if (line === `stackline:content-loaded:${expectedContentHostname}`) sawContent = true;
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
  settled = true;
  clearTimeout(timeout);
  clearTimeout(shutdownTimeout);
  try {
    cleanupSmokeProfile(profileDirectory);
  } catch {
    succeeded = false;
    failure = new Error('Could not remove the isolated smoke profile.');
  }

  const outcome = evaluateSmokeClose({
    code,
    signal,
    sawWindow,
    sawContent,
    sawToolbar,
    harnessRequestedTermination: succeeded,
    harnessForcedKill,
    harnessDeliveredTermination: deliveredSignals.size > 0,
  });

  if (!outcome.ok || failure !== null) {
    const diagnostics = publicSmokeDiagnostics(stderr);
    if (diagnostics !== '') console.error(diagnostics);
    console.error(failure === null ? outcome.reason : failure.message);
    process.exitCode = 1;
  } else {
    console.log('Smoke test passed: toolbar, window, and Substack content started with an isolated profile.');
  }
});

process.on('exit', () => {
  if (!settled) stop('SIGKILL');
});
