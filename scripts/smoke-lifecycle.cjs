'use strict';

function evaluateSmokeClose({ code, signal, sawWindow, sawContent, sawToolbar, harnessRequestedTermination, harnessForcedKill, harnessDeliveredTermination }) {
  const sawMarkers = sawWindow && sawContent && sawToolbar;
  const closeDescription = `code=${code}, signal=${signal}`;

  if (!sawMarkers) {
    return { ok: false, reason: `Electron exited before startup completed (${closeDescription}).` };
  }

  const expectedTermination = harnessRequestedTermination && (
    (code === 0 && signal === null && harnessDeliveredTermination) ||
    (code === null && (
      signal === 'SIGTERM' || (harnessForcedKill && signal === 'SIGKILL')
    ))
  );

  if (expectedTermination) return { ok: true, reason: '' };
  return { ok: false, reason: `Electron exited abnormally after startup (${closeDescription}).` };
}

function shouldForceKillAfterTimeout({ closed, elapsedMs, timeoutMs }) {
  return !closed && elapsedMs >= timeoutMs;
}

module.exports = { evaluateSmokeClose, shouldForceKillAfterTimeout };
