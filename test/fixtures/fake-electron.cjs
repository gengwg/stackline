#!/usr/bin/env node
'use strict';

const mode = process.env.FAKE_ELECTRON_MODE || 'success';

if (mode === 'early-clean' || mode === 'early-clean-after-markers') process.exit(0);

// Before the markers: the harness may send SIGTERM as soon as it reads them.
process.on('SIGTERM', () => {
  if (mode !== 'stall-shutdown' && mode !== 'abnormal-after-markers') process.exit(0);
});

console.log('stackline:window-ready');
console.log('stackline:toolbar-loaded');
console.log('stackline:content-loaded:substack.com');

if (mode === 'abnormal-after-markers') {
  setTimeout(() => process.exit(1), 25);
}
if (mode === 'native-fatal') {
  console.error("[9:1206/182856.753800:FATAL:sandbox/linux/suid/client/setuid_sandbox_host.cc:172] The SUID sandbox helper binary was found, but is not configured correctly. Rather than run without sandboxing I'm aborting now. You need to make sure that /tmp/chrome-sandbox is owned by root and has mode 4755.");
  process.kill(process.pid, 'SIGTRAP');
}

setInterval(() => {}, 1000);
