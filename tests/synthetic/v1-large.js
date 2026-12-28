// SPDX-License-Identifier: GPL-3.0-or-later
// Generatore sintetico di un archivio v1 grande (schema 3, bpg-portable) per prove di carico (Issue #104).
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const {writeEDF, writeEVE} = require('./edf.js');
const {writePolar} = require('./polar.js');
const {therapyFile, summaryFile, stamp, EVENTS} = require('./sample-night.js');
const {emptyOutside} = require('../../tools/generate.js');

const DAY = 86400000;
const LAST = Date.UTC(2026, 11, 25);
const CHUNK = 1048576;
const VERSION_ID = 'b'.repeat(32);

const sha = bytes => createHash('sha256').update(bytes).digest('hex');

function edfStamp(ms) {
  const d = new Date(ms), two = n => String(n).padStart(2, '0');
  return `${two(d.getUTCDate())}.${two(d.getUTCMonth() + 1)}.${two(d.getUTCFullYear() % 100)}`
    + `${two(d.getUTCHours())}.${two(d.getUTCMinutes())}.${two(d.getUTCSeconds())}`;
}

function makeTemplate(kind, start, seconds) {
  if (seconds % 60 === 0) return therapyFile(kind, 0, start, seconds);
  const recordSeconds = 2;
  const specs = kind === 'BRP'
    ? [['Flow.40ms', 'L/s', 25, i => (i % 100 < 50 ? 0.5 : -0.5)], ['Press.40ms', 'cmH2O', 25, () => 6]]
    : [['MaskPress.2s', 'cmH2O', 0.5, () => 6], ['Press.2s', 'cmH2O', 0.5, () => 6],
      ['EprPress.2s', 'cmH2O', 0.5, () => 4], ['Leak.2s', 'L/s', 0.5, () => 0.1],
      ['RespRate.2s', 'bpm', 0.5, () => 15], ['TidVol.2s', 'L', 0.5, () => 0.5],
      ['MinVent.2s', 'L/min', 0.5, () => 7.5], ['Snore.2s', '', 0.5, () => 0], ['FlowLim.2s', '', 0.5, () => 0]];
  return writeEDF({start, recordSeconds, signals: specs.map(([label, unit, rate, fn]) => ({
    label, unit, samples: rate * recordSeconds,
    values: Float64Array.from({length: seconds * rate}, (_, i) => fn(i)),
  }))});
}

// Campioni parsed realistici costruiti una sola volta come frammento JSON per mantenere veloce il generatore.
function parsedSnippet(start, seconds) {
  const n = seconds * 25;
  const flow = Array.from({length: n}, (_, i) =>
    Math.round((Math.sin(i / 25) * 0.5 + ((Math.imul(i + 1, 2654435761) >>> 0) % 5000) / 100000) * 100000) / 100000);
  const press = Array.from({length: n}, (_, i) =>
    Math.round((8 + 0.8 * Math.sign(Math.sin(i / 25)) + ((Math.imul(i + 1, 1597334677) >>> 0) % 2000) / 100000) * 100000) / 100000);
  return JSON.stringify({
    name: 'BRP.edf', start, duration: seconds, recordDuration: 60, records: seconds / 60, summary: false,
    signals: [
      {label: 'Flow.40ms', unit: 'L/s', dt: 0.04, start, samplesPerRecord: 1500, values: {__float: flow}},
      {label: 'Press.40ms', unit: 'cmH2O', dt: 0.04, start, samplesPerRecord: 1500, values: {__float: press}},
    ],
    events: [],
  });
}

export async function writeLargeV1(dir, options = {}) {
  if (!dir) throw Error('Cartella di destinazione mancante');
  const {
    nights = 360,
    seconds = 28800,
    polarNights = 4,
    polarSeconds = 28800,
    mediaCount = 4,
    mediaBytes = 64 * 1024 * 1024,
    withParsed = true,
    orphans = 20,
  } = options;

  const out = emptyOutside(dir);
  for (const sub of ['versions', 'objects', 'blobs']) fs.mkdirSync(path.join(out, sub), {recursive: true});

  let fileCount = 0, totalBytes = 0;
  const usedBlobs = new Set(), writtenFiles = new Set();
  const writeUnique = (rel, buf) => {
    const full = path.join(out, rel);
    if (!writtenFiles.has(rel)) {
      fs.writeFileSync(full, buf);
      writtenFiles.add(rel);
      fileCount++;
      totalBytes += buf.length;
    }
  };
  const writeBlob = buf => {
    const key = sha(buf);
    usedBlobs.add(key);
    writeUnique('blobs/' + key, buf);
    return key;
  };
  const writeObj = raw => {
    const packed = zlib.deflateSync(raw, {level: 1});
    const key = sha(packed);
    writeUnique('objects/' + key, packed);
    return key;
  };

  const records = {files: {}, markers: {}, external: {}, tombstones: {}, analysis: {}, preferences: {}};
  const brpTemplate = makeTemplate('BRP', LAST, seconds);
  const pldTemplate = makeTemplate('PLD', LAST, seconds);
  const parsedJson = withParsed ? parsedSnippet(LAST, seconds) : null;
  const keys = [];

  for (let i = 0; i < nights; i++) {
    const dayMs = LAST - (nights - 1 - i) * DAY;
    const key = new Date(dayMs).toISOString().slice(0, 10);
    keys.push(key);
    const start = dayMs + 22 * 3600000;
    const folder = `DATALOG/${key.replaceAll('-', '')}`;
    const tag = stamp(start);
    const dateBytes = Buffer.from(edfStamp(start), 'latin1');

    for (const [kind, template, includeParsed] of [['BRP', brpTemplate, withParsed], ['PLD', pldTemplate, false]]) {
      const edf = Buffer.from(template);
      dateBytes.copy(edf, 168);
      const blobSha = writeBlob(edf);
      const name = `${tag}_${kind}.edf`;
      const id = `${blobSha}:${name}`;
      const logical = `${folder}/${name}`;
      const head = JSON.stringify({id, name, path: logical, logicalPath: logical, imported: start + 3600000,
        blob: {__ref: blobSha, type: 'application/octet-stream'}});
      const json = includeParsed ? `${head.slice(0, -1)},"parsed":${parsedJson}}` : head;
      records.files[id] = writeObj(Buffer.from(json));
    }

    const eve = writeEVE({start, events: EVENTS.filter(e => e.onset < seconds)});
    const eveSha = writeBlob(eve);
    const eveName = `${tag}_EVE.edf`;
    const eveId = `${eveSha}:${eveName}`;
    const evePath = `${folder}/${eveName}`;
    records.files[eveId] = writeObj(Buffer.from(JSON.stringify({
      id: eveId, name: eveName, path: evePath, logicalPath: evePath, imported: start + 3600000,
      blob: {__ref: eveSha, type: 'application/octet-stream'},
    })));
  }

  const str = summaryFile(LAST - (nights - 1) * DAY + 12 * 3600000, Array.from({length: nights}, () => seconds / 60));
  const strSha = writeBlob(str);
  const strId = `${strSha}:STR.edf`;
  records.files[strId] = writeObj(Buffer.from(JSON.stringify({
    id: strId, name: 'STR.edf', path: 'STR.edf', logicalPath: 'STR.edf', imported: LAST + 3600000,
    blob: {__ref: strSha, type: 'application/octet-stream'},
  })));

  const polarCount = Math.min(polarNights, nights);
  for (let p = 0; p < polarCount; p++) {
    const idx = nights - 1 - p;
    const key = keys[idx];
    const start = Date.parse(key + 'T22:00:00Z');
    const fragmentSeconds = polarSeconds >= 3600 && polarSeconds % 3600 === 0 ? 3600 : polarSeconds;
    const fragments = Math.max(1, Math.round(polarSeconds / fragmentSeconds));
    const polarFiles = writePolar({night: p, start, fragments, fragmentSeconds, timeZone: 'UTC'});
    const session = JSON.parse(polarFiles.find(f => f.path === 'session.json').data.toString('utf8'));
    const blobs = {};
    for (const file of polarFiles) {
      if (file.path === 'session.json') continue;
      if (file.path.endsWith('_ecg.csv')) {
        const chunks = [];
        for (let at = 0; at < file.data.length; at += CHUNK) {
          const slice = file.data.subarray(at, at + CHUNK);
          const encoded = zlib.deflateSync(slice, {level: 1});
          chunks.push({__ref: writeBlob(encoded), size: slice.length, sha256: sha(slice)});
        }
        blobs[file.path] = {__deflateChunks: chunks, type: 'text/csv', source_sha256: sha(file.data)};
      } else {
        blobs[file.path] = {__ref: writeBlob(file.data), type: 'text/csv'};
      }
    }
    const id = 'polar:' + sha(JSON.stringify([session.device_id, session.start_unix_ns, key]));
    records.external[id] = writeObj(Buffer.from(JSON.stringify({
      id, night: key, polar: true, session, zone: 'UTC', start, end: start + polarSeconds * 1000,
      shift: {applied: false, originalStartNs: session.start_unix_ns, offsetNs: '0'}, blobs,
    })));
  }

  for (let m = 0; m < mediaCount; m++) {
    const buf = Buffer.alloc(mediaBytes);
    if (mediaBytes >= 4) buf.set([0xff, 0xd8, 0xff, 0xe0], 0);
    if (mediaBytes >= 8) buf.writeUInt32LE(m + 1, 4);
    else if (mediaBytes > 0) buf[0] = (m + 1) & 0xff;
    const mediaSha = writeBlob(buf);
    const key = keys[nights - 1 - (m % nights)];
    const id = `00000000-0000-4000-8000-${String(m + 1).padStart(12, '0')}`;
    const time = Date.parse(key + 'T22:30:00Z') + m * 60000;
    records.markers[id] = writeObj(Buffer.from(JSON.stringify({
      id, night: key, time, title: `Nota sintetica ${m + 1}`, note: 'Allegato sintetico.',
      media: [{name: `allegato-${m + 1}.jpg`, blob: {__ref: mediaSha, type: 'image/jpeg'}}],
    })));
  }

  const versionOrphans = Math.floor(orphans / 2);
  for (let i = 0; i < versionOrphans; i++) {
    const id = sha('orphan-version-' + i).slice(0, 32);
    writeUnique(`versions/${id}.json`, Buffer.from(JSON.stringify({id, schema: 3, format: 'bpg-portable', blobs: [], records: {}})));
  }
  for (let i = 0; i < orphans - versionOrphans; i++) {
    const key = sha('orphan-blob-' + i);
    writeUnique(`blobs/${key}`, Buffer.from(`orfano-${i}`));
  }

  const manifestRaw = Buffer.from(JSON.stringify({
    format: 'bpg-portable', schema: 3, id: VERSION_ID, archive: 'synthetic-large',
    created: LAST, blobs: [...usedBlobs].sort(), records,
  }));
  writeUnique(`versions/${VERSION_ID}.json`, manifestRaw);
  writeUnique('latest.json', Buffer.from(JSON.stringify({id: VERSION_ID, schema: 3, manifest: sha(manifestRaw)})));

  return {dir: out, nights, files: fileCount, bytes: totalBytes, expectedNights: nights, orphans};
}
