'use strict';

function publicSmokeDiagnostics(stderr) {
  if (typeof stderr !== 'string' || stderr === '') return '';

  return stderr
    .split(/\r?\n/)
    .map((line) => line.replace(/https?:\/\/[^\s"']+/gi, '[redacted-url]'))
    .filter((line) => !/(?:connect\.sid|password=|authorization:)/i.test(line))
    .filter((line) => /(?:FATAL:|No usable sandbox|Operation not permitted|chrome-sandbox)/i.test(line))
    .map((line) => line.replace(/^\[[^\]]+\]\s*/, ''))
    .join('\n')
    .slice(0, 4000);
}

module.exports = { publicSmokeDiagnostics };
