// SPDX-License-Identifier: GPL-3.0-or-later
// Verifica del generatore sintetico v1 grande (Issue #104).
'use strict';
const {test, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const {createHash, randomUUID} = require('node:crypto');
const {tempDir} = require('./server-helpers.js');

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const created = [];
after(() => { for (const dir of created) fs.rmSync(dir, {recursive: true, force: true}); });

function makeTemp() {
  const dir = tempDir();
  created.push(dir);
  return dir;
}

function memoryArchive(createArchive) {
  if (!globalThis.navigator?.locks)
    Object.defineProperty(globalThis, 'navigator', {value: {...globalThis.navigator, locks: {request: (_name, run) => run()}}, configurable: true});
  const data = {revision: 0, device: '', serial: '', sources: [], pending: new Map(), blobs: new Map(),
    catalog: new Map(), glasgow: new Map(), polar: new Map(), notes: new Map(), media: new Map()};
  return createArchive({
    lock: 'test:v1-large:' + randomUUID(),
    state: async () => ({revision: data.revision, device: data.device, serial: data.serial}),
    catalog: async (filter = {}) => [...data.catalog.values()].filter(n => (!filter.from || n.key >= filter.from) && (!filter.to || n.key <= filter.to)),
    sources: async () => data.sources,
    begin: async () => { const op = randomUUID(); data.pending.set(op, []); return op; },
    save: async (op, source, bytes) => {
      data.blobs.set(source.sha256, Buffer.from(bytes));
      data.pending.get(op).push({...source, operation: op});
    },
    load: async (op, filePath, _signal, range) => {
      const row = [...data.sources, ...(data.pending.get(op) ?? [])].find(s => s.operation === op && s.path === filePath);
      const buf = data.blobs.get(row.sha256);
      return (range ? buf.subarray(range.at, range.at + range.length) : buf).buffer.slice(
        range ? buf.byteOffset + range.at : buf.byteOffset,
        (range ? buf.byteOffset + range.at + range.length : buf.byteOffset + buf.byteLength));
    },
    commit: async (op, {expected, device, serial, stale = [], polar}, nights) => {
      if (data.revision !== expected) throw Error('CONFLICT');
      for (const s of data.pending.get(op) ?? []) data.sources.push(s);
      data.pending.delete(op);
      for (const key of stale) data.glasgow.delete(key);
      for (const n of nights) data.catalog.set(n.key, n);
      if (polar) data.polar.set(polar.id, polar);
      Object.assign(data, {revision: expected + 1, device, serial});
    },
    discard: async op => { data.pending.delete(op); },
    glasgow: async () => [...data.glasgow.values()],
    saveGlasgow: async (expected, row) => {
      if (data.revision !== expected) throw Error('CONFLICT');
      data.glasgow.set(row.key, row);
    },
    excluded: async () => [],
    annotations: async night => {
      const all = [...data.notes.values()];
      return night === undefined ? all : all.filter(n => n.night === night);
    },
    saveAnnotation: async (_expected, row, files) => {
      for (const {sha256, blob} of files) data.media.set(sha256, Buffer.from(await blob.arrayBuffer()));
      data.notes.set(row.id, {...row, revision: 1});
    },
    media: async sha256 => new Blob([data.media.get(sha256)]),
    polar: async () => [...data.polar.values()],
  });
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

  const scratch = memoryArchive(createArchive);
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
