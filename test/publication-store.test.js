'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createPublicationStore, normalizePublicationOrigin } = require('../src/main/publication-store');

function temporaryStore(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'stackline-publication-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: false }));
  const filePath = path.join(directory, 'stackline-settings.json');
  return { filePath, store: createPublicationStore(filePath) };
}

test('normalizes publication URLs to their HTTPS origin', () => {
  assert.equal(
    normalizePublicationOrigin('https://Gengwg.substack.com/publish/post/123?draft=true'),
    'https://gengwg.substack.com',
  );
  assert.equal(normalizePublicationOrigin('https://name.substack.com:443/archive'), 'https://name.substack.com');
});

test('rejects unsafe or non-publication publication targets', () => {
  const values = [
    'http://name.substack.com/',
    'https://user@name.substack.com/',
    'https://name.substack.com:444/',
    'https://substack.com/',
    'https://reader.substack.com/',
    'https://writer.substack.com/',
    'https://www.substack.com/',
    'https://team.news.substack.com/',
    'https://name.substack.com./',
    'https://name.substack.com.evil.example/',
    'https://example.com/',
    'not a URL',
    '',
    null,
    undefined,
    42,
  ];

  for (const value of values) {
    assert.equal(normalizePublicationOrigin(value), null, String(value));
  }
});

test('persists only the validated publication origin', (t) => {
  const { filePath, store } = temporaryStore(t);

  assert.equal(store.get(), null);
  assert.equal(store.set('https://gengwg.substack.com/p/private-draft?secret=value'), 'https://gengwg.substack.com');
  assert.equal(store.get(), 'https://gengwg.substack.com');
  assert.deepEqual(JSON.parse(fs.readFileSync(filePath, 'utf8')), {
    publicationOrigin: 'https://gengwg.substack.com',
  });
});

test('treats malformed or unsafe stored settings as unset', (t) => {
  const { filePath, store } = temporaryStore(t);

  for (const contents of [
    '{',
    'null',
    '{}',
    '{"publicationOrigin":"https://example.com"}',
    '{"publicationOrigin":42}',
  ]) {
    fs.writeFileSync(filePath, contents);
    assert.equal(store.get(), null, contents);
  }
});

test('rejects an invalid update without replacing the saved publication', (t) => {
  const { store } = temporaryStore(t);
  store.set('https://gengwg.substack.com/');

  assert.throws(() => store.set('https://example.com/'), TypeError);
  assert.equal(store.get(), 'https://gengwg.substack.com');
});

test('preserves the previous publication when a replacement fails', (t) => {
  const { filePath, store } = temporaryStore(t);
  store.set('https://gengwg.substack.com/');
  const original = fs.readFileSync(filePath, 'utf8');
  t.mock.method(fs, 'renameSync', () => { throw new Error('simulated rename failure'); });

  assert.throws(() => store.set('https://other.substack.com/'), /simulated rename failure/);
  assert.equal(fs.readFileSync(filePath, 'utf8'), original);
  assert.deepEqual(fs.readdirSync(path.dirname(filePath)), [path.basename(filePath)]);
});
