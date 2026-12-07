'use strict';

const NATIVE_FATAL_LOCATION = /^\[[^\]]*FATAL:([a-z0-9_./-]+):(\d+)\]/;

const NATIVE_DIAGNOSTICS = [
  {
    pattern: /^\[[^\]]*FATAL:sandbox\/linux\/suid\/client\/setuid_sandbox_host\.cc:\d+\] The SUID sandbox helper binary was found, but is not configured correctly\. Rather than run without sandboxing I'm aborting now\. You need to make sure that \S+ is owned by root and has mode 4755\.$/,
    message: 'The SUID sandbox helper binary is not configured correctly; it must be owned by root and have mode 4755.',
  },
  {
    pattern: /^\[[^\]]*FATAL:content\/browser\/zygote_host\/zygote_host_impl_linux\.cc:\d+\] Zygote process exited prematurely with exit code \d+$/,
    message: 'Chromium zygote exited prematurely during sandbox startup.',
  },
  {
    pattern: /^(?:\[[^\]]+\]\s*)?Failed to move to new namespace: [A-Za-z ]+, [A-Za-z ]+, but failed: errno = Operation not permitted$/,
    message: 'Chromium could not create a sandbox namespace: Operation not permitted.',
  },
  {
    pattern: /^(?:\[[^\]]+\]\s*)?No usable sandbox$/,
    message: 'No usable sandbox',
  },
];

function publicSmokeDiagnostics(stderr) {
  if (typeof stderr !== 'string' || stderr === '') return '';

  const messages = [];
  for (const line of stderr.split(/\r?\n/)) {
    const diagnostic = NATIVE_DIAGNOSTICS.find(({ pattern }) => pattern.test(line));
    if (diagnostic !== undefined) {
      messages.push(diagnostic.message);
    } else {
      const fatalLocation = NATIVE_FATAL_LOCATION.exec(line);
      if (fatalLocation !== null) {
        messages.push(`Chromium native fatal error at ${fatalLocation[1]}:${fatalLocation[2]}.`);
      }
    }
  }
  return messages.join('\n').slice(0, 4000);
}

module.exports = { publicSmokeDiagnostics };
