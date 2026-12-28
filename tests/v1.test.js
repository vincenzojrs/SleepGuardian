// SPDX-License-Identifier: GPL-3.0-or-later
// Lettura delle pubblicazioni della v1, con cartelle sintetiche minime. Quelle fatte dalla v1 vera stanno in tests/browser.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const {createHash} = require('node:crypto');
const {DatabaseSync} = require('node:sqlite');
const {tempDir} = require('./server-helpers.js');
const {memoryBackend} = require('./memory-backend.js');
const {extractV1} = require('../tools/v1.js');
const {sdFiles, NIGHT, SUMMARY_ONLY, DELETED} = require('./v1-publication.js');

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const modules = async () => ({...await import('../archive/v1.js'), ...await import('../engine/sqlite.js')});
const ID = 'a'.repeat(32);
const PHOTO = Buffer.from('foto sintetica');
const RECORDS = {
  files: {},
  markers: {m1: {id: 'm1', night: '2026-12-20', time: 1, title: 'Sintetico', note: '', media: [{name: 'a.jpg', blob: {__ref: sha(PHOTO), type: 'image/jpeg'}}]}},
  external: {}, tombstones: {'2026-12-19': {id: '2026-12-19', deleted: 1}}, analysis: {}, preferences: {},
};
const packed = value => zlib.deflateSync(JSON.stringify(value));

// Cartella condivisa in memoria: Map percorso -> byte.
function publication(schema = 2, records = RECORDS) {
  const held = new Map([['blobs/' + sha(PHOTO), PHOTO]]);
  const manifest = {format: 'bpg-portable', schema, id: ID, archive: 'x', created: 1, blobs: [sha(PHOTO)], records: {}};
  for (const [store, rows] of Object.entries(records)) {
    manifest.records[store] = {};
    for (const [id, row] of Object.entries(rows)) {
      const payload = packed(row);
      held.set('objects/' + sha(payload), payload);
      manifest.records[store][id] = sha(payload);
    }
  }
  const raw = Buffer.from(JSON.stringify(manifest));
  held.set(`versions/${ID}.json`, raw);
  held.set('latest.json', Buffer.from(JSON.stringify({id: ID, schema, manifest: sha(raw)})));
  return held;
}
const chosen = held => [...held].map(([name, data]) => ({path: 'cartella/' + name, file: new Blob([data])}));
const open = async held => (await modules()).readPublication(chosen(held));
const first = (held, folder) => [...held.keys()].find(k => k.startsWith(folder));

test('schema 2 e 3: record, blob e versione', async () => {
  for (const schema of [2, 3]) {
    const found = await open(publication(schema));
    assert.equal(found.schema, schema);
    assert.deepEqual(found.records.markers, [RECORDS.markers.m1]);
    assert.deepEqual(found.records.tombstones.map(t => t.id), ['2026-12-19']);
    const photo = await found.blob(RECORDS.markers.m1.media[0].blob);
    assert.equal(photo.type, 'image/jpeg');
    assert.deepEqual(Buffer.from(await photo.arrayBuffer()), PHOTO);
  }
});

test('blob compresso e a pezzi: ricomposti e verificati', async () => {
  const found = await open(publication());
  const part = {__ref: sha(PHOTO), type: 'image/jpeg'};
  const twice = await found.blob({__blobChunks: [part, part], type: 'text/csv'});
  assert.equal(await twice.text(), 'foto sintetica'.repeat(2));
  await assert.rejects(found.blob({__deflateChunks: [{__ref: sha(PHOTO), size: 3, sha256: sha('x')}]}), {code: 'DAMAGED'});
});

test('cartella incompleta, alterata o sconosciuta: si ferma tutto', async () => {
  const manifest = `versions/${ID}.json`;
  const cases = [
    ['blob mancante', held => held.delete('blobs/' + sha(PHOTO)), 'MISSING'],
    ['blob alterato', held => held.set('blobs/' + sha(PHOTO), Buffer.from('altro')), 'DAMAGED'],
    ['oggetto mancante', held => held.delete(first(held, 'objects/')), 'MISSING'],
    ['oggetto alterato', held => held.set(first(held, 'objects/'), packed({id: 'x'})), 'DAMAGED'],
    ['manifesto diverso dal puntatore', held => held.set(manifest, Buffer.concat([held.get(manifest), Buffer.from(' ')])), 'DAMAGED'],
    ['senza latest.json', held => held.delete('latest.json'), 'MISSING'],
  ];
  for (const [what, spoil, code] of cases) {
    const held = publication();
    spoil(held);
    await assert.rejects(open(held), {code}, what);
  }
  await assert.rejects(open(publication(4)), {code: 'UNKNOWN_FORMAT'});
});

// Lo schema 1: il database intero.
function legacy(rows) {
  const file = path.join(tempDir(), 'v.sqlite'), db = new DatabaseSync(file);
  db.exec('CREATE TABLE records (store TEXT NOT NULL, id TEXT NOT NULL, payload BLOB NOT NULL, PRIMARY KEY(store,id))');
  db.exec('CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  const insert = db.prepare('INSERT INTO records VALUES (?,?,?)');
  for (const row of rows) insert.run(...row);
  db.close();
  return fs.readFileSync(file);
}

test('SQLite: molte righe su più livelli di pagine e record con pagine di overflow', async () => {
  const {readTable} = await modules();
  const rows = Array.from({length: 1500}, (_, i) => ['analysis', 'r' + String(i).padStart(5, '0'), Buffer.alloc(i % 7 * 40 + 1, i % 256)]);
  for (const size of [3000, 4100, 70000]) rows.push(['files', 'grande' + size, Buffer.from(Array.from({length: size}, (_, i) => i % 251))]);
  const found = readTable(new Uint8Array(legacy(rows)), 'records');
  assert.equal(found.length, rows.length);
  const byId = new Map(found.map(([store, id, payload]) => [id, [store, Buffer.from(payload)]]));
  for (const [store, id, payload] of rows) assert.deepEqual(byId.get(id), [store, payload], id);
  assert.throws(() => readTable(new Uint8Array(100), 'records'));
});

test('schema 1: record dal database, verificato con la sua impronta', async () => {
  const database = legacy([['markers', 'm1', packed(RECORDS.markers.m1)]]);
  const manifest = Buffer.from(JSON.stringify({id: ID, database: sha(database), blobs: [sha(PHOTO)]}));
  const held = new Map([['blobs/' + sha(PHOTO), PHOTO], [`versions/${ID}.sqlite`, database], [`versions/${ID}.json`, manifest],
    ['latest.json', Buffer.from(JSON.stringify({id: ID}))]]);
  const found = await open(held);
  assert.equal(found.schema, 1);
  assert.deepEqual(found.records.markers, [RECORDS.markers.m1]);
  // Un tipo di record sconosciuto ferma tutto, non si scarta.
  const unknown = legacy([['ignoto', 'a', packed({id: 'a'})]]);
  const extra = Buffer.from(JSON.stringify({id: ID, database: sha(unknown), blobs: []}));
  await assert.rejects(open(new Map([...held, [`versions/${ID}.sqlite`, unknown], [`versions/${ID}.json`, extra]])), {code: 'DAMAGED', message: /ignoto/});
  held.set(`versions/${ID}.sqlite`, legacy([]));
  await assert.rejects(open(held), {code: 'DAMAGED'});
});

// Come la v1 salva una parte dopo aver cancellato una notte: la sua funzione vera, i vettori come in web/app.js.
const retained = parts => Buffer.from(JSON.stringify({sleepGuardianV1: 1, parts}, (key, v) =>
  v instanceof Float64Array ? {__float: Array.from(v)} : v instanceof Int8Array ? {__int8: Array.from(v)} : v));

test('derivati _retained_: le altre notti restano identiche, STR compreso', async () => {
  const app = extractV1(['web']);
  const {removeNightFromParsed} = require(path.join(app, 'web/core.js'));
  const {interpret} = await import('../archive/reader.js');
  const {buildNights} = await import('../engine/nights.js');
  const originals = [];
  for (const f of sdFiles()) {
    const name = f.path.split('/').at(-1);
    originals.push({path: f.path, name, parsed: await interpret(name, new Uint8Array(f.data).buffer)});
  }
  const nights = files => buildNights(files.map((f, imported) => ({path: f.path, imported, parsed: f.parsed}))).nights;
  for (const key of [DELETED, SUMMARY_ONLY, NIGHT]) {
    const after = [];
    for (const f of originals) {
      const {affected, parts} = removeNightFromParsed(f.parsed, key);
      if (!affected) after.push(f);
      else if (parts.length) after.push({...f, parsed: await interpret(f.name, new Uint8Array(retained(parts)).buffer)});
    }
    assert.deepEqual(nights(after).map(n => n.key), nights(originals).map(n => n.key).filter(k => k !== key), key);
    assert.deepEqual(nights(after), nights(originals).filter(n => n.key !== key), key);
  }
});

test('i campioni già interpretati dalla v1 non restano in memoria', async () => {
  const held = publication(2, {...RECORDS, files: {f1: {id: 'f1', name: 'a.edf', parsed: {signals: []}}}});
  assert.equal('parsed' in (await open(held)).records.files[0], false);
});

test('derivati di più cancellazioni: un solo file per originale, con tutte le parti', async () => {
  const {originals} = await import('../archive/migrate.js');
  const record = (name, extra) => ({name, logicalPath: 'DATALOG/A/X_BRP.EDF', imported: 5, derived: true, blob: {text: name}, ...extra});
  const found = await originals({records: {files: [record('X_BRP_retained_0.json_retained_0.json'), record('X_BRP_retained_1.json')]},
    blob: async ref => new Blob([JSON.stringify(ref)])});
  assert.deepEqual(found.map(f => f.name), ['X_BRP.edf']);
});

// File stub conforme a File: conta arrayBuffer() e mantiene slice/stream reali.
function countedFile(data, type = '') {
  const real = new Blob([data], {type});
  const stub = {
    reads: 0,
    size: real.size,
    type: real.type,
    arrayBuffer() { stub.reads++; return real.arrayBuffer(); },
    slice(start, end, contentType) { return real.slice(start, end, contentType); },
    stream() { return real.stream(); },
  };
  return stub;
}

test('readPublication rilascia orfani, verifica ogni blob una sola volta e originals rifiuta SHA discordi', async () => {
  const {readPublication} = await modules();
  const {originals} = await import('../archive/migrate.js');
  const fileId = sha(PHOTO) + ':a.edf';
  const held = publication(3, {
    ...RECORDS,
    files: {[fileId]: {id: fileId, name: 'a.edf', logicalPath: 'DATALOG/20261220/a.edf', imported: 1, blob: {__ref: sha(PHOTO), type: 'image/jpeg'}}},
  });
  const orphans = ['versions/' + 'b'.repeat(32) + '.json', 'objects/' + 'c'.repeat(64), 'blobs/' + 'd'.repeat(64)];
  for (const name of orphans) held.set(name, Buffer.from('orfano'));
  const stubs = new Map();
  const files = [...held].map(([name, data]) => {
    const file = countedFile(data);
    stubs.set(name, file);
    return {path: 'cartella/' + name, file};
  });

  const found = await readPublication(files);
  assert.ok(found.verifiedBlobs instanceof Set && found.verifiedBlobs.has(sha(PHOTO)));
  for (const name of orphans) assert.equal(stubs.get(name).reads, 0, name);
  const photoStub = stubs.get('blobs/' + sha(PHOTO));
  assert.equal(photoStub.reads, 1, 'il blob deve essere letto una sola volta in verifica');

  const blob = await found.file({__ref: sha(PHOTO), type: 'image/jpeg'});
  assert.equal(blob.type, 'image/jpeg');
  assert.equal(photoStub.reads, 1, 'publication.file() non deve rileggere i byte');
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()), PHOTO);

  // originals() accetta il record coerente senza rileggere il blob verificato.
  const okEntries = await originals(found);
  assert.equal(okEntries.length, 1);
  assert.equal(photoStub.reads, 1);

  // Un record con impronta diversa da __ref deve fallire con DAMAGED anche senza rileggere.
  const mismatched = {...found, records: {...found.records, files: [
    {id: '0'.repeat(64) + ':a.edf', name: 'a.edf', logicalPath: 'DATALOG/20261220/a.edf', imported: 1, blob: {__ref: sha(PHOTO), type: ''}},
  ]}};
  await assert.rejects(originals(mismatched), {code: 'DAMAGED'});
  assert.equal(photoStub.reads, 1);

  // Con publication.unverified (backup browser SG-30) originals() rilegge e verifica comunque i byte.
  const unverifiedStub = countedFile(Buffer.from('alterato'));
  const unverified = {
    unverified: true,
    verifiedBlobs: new Set([sha(PHOTO)]),
    records: {files: [{id: sha(PHOTO) + ':a.edf', name: 'a.edf', logicalPath: 'a.edf', imported: 1, blob: {__ref: sha(PHOTO), type: ''}}]},
    blob: async () => unverifiedStub.slice(0, unverifiedStub.size, ''),
  };
  await assert.rejects(originals(unverified), {code: 'DAMAGED'});

  // Blob alterato su disco continua a fallire in readPublication.
  const bad = publication(3);
  bad.set('blobs/' + sha(PHOTO), Buffer.from('corrotto'));
  await assert.rejects(open(bad), {code: 'DAMAGED'});
});

test('__deflateChunks ricompone piu pezzi con source_sha256 e rifiuta quelli alterati', async () => {
  const {attachments} = await modules();
  const part1 = Buffer.from('prima parte ECG '), part2 = Buffer.from('seconda parte ECG');
  const z1 = zlib.deflateSync(part1), z2 = zlib.deflateSync(part2);
  const store = new Map([[sha(z1), new Blob([z1])], [sha(z2), new Blob([z2])]]);
  const get = attachments(async key => store.get(key));
  const ref = {
    type: 'text/csv',
    source_sha256: sha(Buffer.concat([part1, part2])),
    __deflateChunks: [
      {__ref: sha(z1), size: part1.length, sha256: sha(part1)},
      {__ref: sha(z2), size: part2.length, sha256: sha(part2)},
    ],
  };
  const out = await get(ref);
  assert.equal(out.type, 'text/csv');
  assert.equal(await out.text(), 'prima parte ECG seconda parte ECG');
  await assert.rejects(get({...ref, source_sha256: '0'.repeat(64)}), {code: 'DAMAGED'});
});

test('schema 1 legge via iterateTable e segnala onProgress durante i record', async () => {
  const {iterateTable, readTable, readPublication} = await modules();
  assert.equal(typeof iterateTable, 'function');
  const rows = Array.from({length: 40}, (_, i) => ['markers', 'm' + i, packed({id: 'm' + i, night: '2026-12-20', time: i, title: 'N' + i, note: '',
    media: i === 0 ? [{name: 'a.jpg', blob: {__ref: sha(PHOTO), type: 'image/jpeg'}}] : []})]);
  const database = legacy(rows);
  assert.deepEqual([...iterateTable(new Uint8Array(database), 'records')], readTable(new Uint8Array(database), 'records'));

  const manifest = Buffer.from(JSON.stringify({id: ID, database: sha(database), blobs: [sha(PHOTO)]}));
  const held = new Map([['blobs/' + sha(PHOTO), PHOTO], [`versions/${ID}.sqlite`, database], [`versions/${ID}.json`, manifest],
    ['latest.json', Buffer.from(JSON.stringify({id: ID}))]]);
  const progress = [];
  const found = await readPublication(chosen(held), {onProgress: p => progress.push(p)});
  assert.equal(found.records.markers.length, 40);
  const recordEvents = progress.filter(p => p.phase === 'records');
  assert.equal(recordEvents.length, 40);
  assert.ok(progress.findIndex(p => p.phase === 'blobs') > progress.findLastIndex(p => p.phase === 'records'));
});

test('convert su molti file Philips con PROP, doppia versione, file rotto e canali sensore duplicati', async () => {
  const {convert} = await import('../archive/migrate.js');
  const {createArchive} = await import('../archive/archive.js');
  const {summary, start: PHILIPS_START} = require('./synthetic/philips.js');
  const {philipsCard, flow, DEVICE} = require('./synthetic/philips-card.js');
  if (!globalThis.navigator?.locks)
    Object.defineProperty(globalThis, 'navigator', {value: {...globalThis.navigator, locks: {request: (_name, run) => run()}}, configurable: true});

  const rawArchive = createArchive(memoryBackend());
  const importCalls = [];
  const scratch = {...rawArchive, importSources: (list, opts) => { importCalls.push(list.map(x => x.path)); return rawArchive.importSources(list, opts); }};

  // 18 sessioni Philips, seconda versione di 0000002A.005 e un file non leggibile.
  const baseCard = philipsCard();
  const extraSessions = Array.from({length: 17}, (_, i) => {
    const opts = {start: PHILIPS_START + (i + 1) * 86400, id: 43 + i};
    const name = opts.id.toString(16).toUpperCase().padStart(8, '0');
    return [
      {path: `${DEVICE}P0/${name}.001`, data: summary({on: 0, use: 120, ...opts})},
      {path: `${DEVICE}P0/${name}.005`, data: flow(120, opts)},
    ];
  }).flat();
  const v1Files = [...baseCard, ...extraSessions,
    {path: `${DEVICE}P0/0000002A.005`, data: flow(180), imported: 100},
    {path: `${DEVICE}P0/ROTTO.005`, data: Buffer.from('non valido'), imported: 200},
  ];
  const blobs = new Map();
  const fileRecords = v1Files.map((f, i) => {
    const bytes = Buffer.from(f.data), key = sha(bytes);
    blobs.set(key, bytes);
    return {id: `${key}:${f.path}`, name: f.path.split('/').at(-1), logicalPath: f.path, imported: f.imported ?? i + 1, blob: {__ref: key, type: ''}};
  });
  const channel = {id: 's1', night: '2024-01-01', offset: 0, ppm: 0, channel: {label: 'Test', unit: 'mV',
    segments: [{start: PHILIPS_START * 1000, dt: 1, values: {__float: [1, 2, 3, 4]}}]}};
  const pub = {
    schema: 3,
    verifiedBlobs: new Set(blobs.keys()),
    records: {
      files: fileRecords,
      markers: [],
      external: [channel, {...channel, id: 's2', night: '2024-01-02'}],
      tombstones: [], analysis: [], preferences: [],
    },
    blob: async ref => new Blob([blobs.get(ref.__ref)], {type: ref.type ?? ''}),
  };

  const {report, extras} = await convert(scratch, pub);
  assert.equal(importCalls.length, 2, 'un import per ogni versione');
  for (const call of importCalls) assert.ok(call.some(p => p.endsWith('PROP.TXT')), 'PROP.TXT deve essere presente in ogni import');
  assert.equal(report.nights.length, 18);
  assert.equal(report.sensors, 1);
  assert.equal(report.unconverted.length, 2, 'file rotto e canale duplicato');
  assert.ok(extras.some(e => e.path === 'V1/files/' + DEVICE + 'P0/ROTTO.005'));
  // Vale la seconda versione (180 s = 900 campioni a 5 Hz), non la prima (120 s = 600).
  const firstNight = await scratch.getNight('2024-01-01');
  assert.equal(firstNight.stats['PRS1.Flow'].all.count, 900);
});

test('through gestisce Uint8Array, subarray, ArrayBuffer, Blob, input vuoto e dati corrotti', async () => {
  const {through} = await import('../engine/polar-blocks.js');
  const raw = Buffer.from('campione sintetico per compressione');
  const padded = Buffer.concat([Buffer.from('XXXX'), raw, Buffer.from('YYYY')]);
  const sub = new Uint8Array(padded.buffer, padded.byteOffset + 4, raw.length);
  const packed = await through(sub, new CompressionStream('deflate'));
  assert.ok(packed instanceof ArrayBuffer);
  for (const input of [packed, new Uint8Array(packed), new Blob([packed])]) {
    const out = await through(input, new DecompressionStream('deflate'));
    assert.deepEqual(Buffer.from(out), raw);
  }
  const emptyPacked = await through(new Uint8Array(0), new CompressionStream('deflate'));
  assert.equal((await through(emptyPacked, new DecompressionStream('deflate'))).byteLength, 0);
  await assert.rejects(through(new Uint8Array([1, 2, 3]), new DecompressionStream('deflate')));
});

test('un file che cambia dopo il controllo ferma la migrazione', async () => {
  const {readPublication} = await modules();
  const {convert} = await import('../archive/migrate.js');
  const {createArchive} = await import('../archive/archive.js');
  const {sampleNight} = require('./synthetic/sample-night.js');
  const card = Buffer.from('non valido');
  // Una notte leggibile e un file che l'import rifiuta.
  const sd = [...sampleNight().filter(f => /(BRP|PLD)\.edf$/.test(f.path)), {path: 'DATALOG/20261220/a.edf', data: card}];
  const records = Object.fromEntries(sd.map((f, i) => {
    const id = `${sha(f.data)}:${f.path}`;
    return [id, {id, name: f.path.split('/').at(-1), logicalPath: f.path, imported: i + 1, blob: {__ref: sha(f.data), type: ''}}];
  }));
  const held = publication(3, {...RECORDS, files: records});
  for (const f of sd) held.set('blobs/' + sha(f.data), Buffer.from(f.data));
  const manifest = JSON.parse(held.get(`versions/${ID}.json`));
  manifest.blobs.push(...new Set(sd.map(f => sha(f.data))));
  const raw = Buffer.from(JSON.stringify(manifest));
  held.set(`versions/${ID}.json`, raw);
  held.set('latest.json', Buffer.from(JSON.stringify({id: ID, schema: 3, manifest: sha(raw)})));
  // La cartella la sincronizza il cloud: il contenuto può cambiare mentre si guarda l'anteprima.
  const disk = new Map(held);
  const files = [...held.keys()].map(name => {
    const now = () => new Blob([disk.get(name)]);
    return {path: 'cartella/' + name, file: {get size() { return now().size; }, arrayBuffer: () => now().arrayBuffer(), slice: (a, b, type) => now().slice(a, b, type)}};
  });
  const found = await readPublication(files);
  const scratch = () => createArchive(memoryBackend());

  disk.set('blobs/' + sha(PHOTO), Buffer.from('foto alterata!'));
  await assert.rejects(convert(scratch(), found), {code: 'DAMAGED'});
  disk.set('blobs/' + sha(PHOTO), PHOTO);

  // Il file non importato entra tra gli extra con i byte di quel momento, non con un rimando al disco.
  const {extras} = await convert(scratch(), found);
  disk.delete('blobs/' + sha(card));
  const kept = extras.find(e => e.path === 'V1/files/DATALOG/20261220/a.edf');
  assert.deepEqual(Buffer.from(await kept.blob.arrayBuffer()), card);

  disk.set('blobs/' + sha(card), Buffer.from('cambiato!!'));
  await assert.rejects(convert(scratch(), found), {code: 'DAMAGED'});
});
