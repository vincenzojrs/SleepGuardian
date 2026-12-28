// SPDX-License-Identifier: GPL-3.0-or-later
// Verifica del generatore sintetico v1 grande (Issue #104).
'use strict';
const {test, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const {createHash} = require('node:crypto');
const {tempDir} = require('./server-helpers.js');
const {memoryBackend} = require('./memory-backend.js');

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const created = [];
after(() => { for (const dir of created) fs.rmSync(dir, {recursive: true, force: true}); });

function makeTemp() {
  const dir = tempDir();
  created.push(dir);
  return dir;
}

function folderFiles(root) {
  return fs.readdirSync(root, {recursive: true, withFileTypes: true}).filter(e => e.isFile())
    .map(e => path.join(e.parentPath, e.name)).sort()
    .map(file => ({path: 'v1/' + path.relative(root, file).split(path.sep).join('/'), file: new Blob([fs.readFileSync(file)])}));
}

test('writeLargeV1 crea una pubblicazione schema 3 valida con parsed, blob e orfani', async () => {
  const {writeLargeV1} = await import('./synthetic/v1-large.js');
  const dir = makeTemp();
  const res = await writeLargeV1(dir, {
    nights: 3, seconds: 600, polarNights: 1, polarSeconds: 120,
    mediaCount: 1, mediaBytes: 64 * 1024, withParsed: true, orphans: 5,
  });
  assert.equal(res.dir, path.resolve(dir));
  assert.equal(res.nights, 3);
  assert.equal(res.expectedNights, 3);
  assert.equal(res.orphans, 5);
  assert.ok(res.files > 0);
  assert.ok(res.bytes > 64 * 1024);

  const latest = JSON.parse(fs.readFileSync(path.join(dir, 'latest.json'), 'utf8'));
  const rawManifest = fs.readFileSync(path.join(dir, `versions/${latest.id}.json`));
  assert.equal(sha(rawManifest), latest.manifest);
  const manifest = JSON.parse(rawManifest.toString('utf8'));
  assert.equal(manifest.schema, 3);
  assert.equal(manifest.format, 'bpg-portable');

  const fileObjHashes = Object.values(manifest.records.files);
  assert.ok(fileObjHashes.length > 0);
  let hasParsed = false;
  for (const h of fileObjHashes) {
    const obj = JSON.parse(zlib.inflateSync(fs.readFileSync(path.join(dir, 'objects', h))).toString('utf8'));
    if (obj.parsed && Array.isArray(obj.parsed.signals)) hasParsed = true;
  }
  assert.equal(hasParsed, true, 'i record files devono includere parsed quando withParsed: true');

  for (const key of manifest.blobs) {
    const blobBytes = fs.readFileSync(path.join(dir, 'blobs', key));
    assert.equal(sha(blobBytes), key);
  }

  const versionFiles = fs.readdirSync(path.join(dir, 'versions')).filter(f => f !== `${latest.id}.json`);
  const blobSet = new Set(manifest.blobs);
  const orphanBlobs = fs.readdirSync(path.join(dir, 'blobs')).filter(f => !blobSet.has(f));
  assert.equal(versionFiles.length + orphanBlobs.length, 5);
});

test('readPublication e convert migrano l archivio sintetico senza errori ne differenze', async () => {
  const {writeLargeV1} = await import('./synthetic/v1-large.js');
  const {readPublication} = await import('../archive/v1.js');
  const {convert} = await import('../archive/migrate.js');
  const {createArchive} = await import('../archive/archive.js');

  const dir = makeTemp();
  await writeLargeV1(dir, {
    nights: 3, seconds: 600, polarNights: 1, polarSeconds: 120,
    mediaCount: 1, mediaBytes: 64 * 1024, withParsed: true, orphans: 5,
  });

  const pub = await readPublication(folderFiles(dir));
  assert.equal(pub.schema, 3);
  assert.ok(pub.records.files.every(f => !('parsed' in f)));

  const scratch = createArchive(memoryBackend());
  const {report} = await convert(scratch, pub);
  assert.deepEqual(report.unconverted, []);
  assert.deepEqual(report.differences, []);
  assert.equal(report.nights.length, 3);
  assert.equal(report.polar, 1);
  assert.equal(report.notes, 1);
  assert.equal(report.attachments, 1);
});

test('writeLargeV1 rifiuta cartelle non vuote o dentro la repository', async () => {
  const {writeLargeV1} = await import('./synthetic/v1-large.js');
  const nonEmpty = makeTemp();
  fs.writeFileSync(path.join(nonEmpty, 'esistente.txt'), 'x');
  await assert.rejects(writeLargeV1(nonEmpty, {nights: 1, seconds: 600, polarNights: 0, mediaCount: 0, orphans: 0}));
  await assert.rejects(writeLargeV1(path.join(__dirname, 'cartella-vietata'), {nights: 1, seconds: 600, polarNights: 0, mediaCount: 0, orphans: 0}));
});
