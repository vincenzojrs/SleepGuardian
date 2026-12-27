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
