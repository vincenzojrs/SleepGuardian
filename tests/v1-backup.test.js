// SPDX-License-Identifier: GPL-3.0-or-later
// Lettura dei backup della v1, con file sintetici minimi. Quelli fatti dalla v1 vera stanno in tests/browser.
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const {createHash} = require('node:crypto');
const {zip} = require('./synthetic/zip.js');

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const PHOTO = Buffer.from('foto sintetica');
const read = async bytes => (await import('../archive/v1-backup.js')).readBackup(new Blob([bytes]));
const inline = (data, type) => ({__blob: data.toString('base64'), type});

const stores = () => ({
  files: [{id: 'f1', name: 'a.edf', blob: inline(PHOTO, ''), parsed: {signals: []}}],
  markers: [{id: 'm1', night: '2026-12-20', time: 1, title: 'Sintetico', note: '', media: [{name: 'a.jpg', blob: inline(PHOTO, 'image/jpeg')}]}],
  external: [],
});
const browserBackup = (data = stores()) => Buffer.from(JSON.stringify({format: 'pap-local-v2', ...data}));
const jsonBackup = (data = stores(), extra = {}) =>
  Buffer.from(JSON.stringify({format: 'bpg-backup-v3', schema: 3, archiveSchema: 2, created: 'x', data, sha256: sha(JSON.stringify(data)), ...extra}));

// Come portable_backup.py della v1: voci memorizzate, record compressi per impronta, blob, indice e sua impronta.
function zipBackup({manifest: change = {}, spoil = () => {}} = {}) {
  const marker = {...stores().markers[0], media: [{name: 'a.jpg', blob: {__ref: sha(PHOTO), type: 'image/jpeg'}}]};
  const record = zlib.deflateSync(JSON.stringify(marker));
  const manifest = {format: 'bpg-backup-v4', schema: 4, archiveSchema: 3, created: 1, blobs: {[sha(PHOTO)]: PHOTO.length},
    records: {files: {}, markers: {m1: sha(record)}, external: {}, tombstones: {}, analysis: {}, preferences: {}}, ...change};
  const raw = Buffer.from(JSON.stringify(manifest));
  const held = new Map([['records/' + sha(record), record], ['blobs/' + sha(PHOTO), PHOTO], ['manifest.json', raw], ['manifest.sha256', Buffer.from(sha(raw))]]);
  spoil(held);
  return zip([...held].map(([path, data]) => ({path, data})), 0);
}

const photoOf = async found => {
  const blob = await found.blob(found.records.markers[0].media[0].blob);
  return [blob.type, Buffer.from(await blob.arrayBuffer()).toString()];
};

test('ZIP v4, JSON v3 e backup del browser: stessi record e allegati', async () => {
  for (const [name, bytes, unverified] of [['zip', zipBackup(), false], ['json', jsonBackup(), false], ['browser', browserBackup(), true]]) {
    const found = await read(bytes);
    assert.equal(Boolean(found.unverified), unverified, name);
    assert.deepEqual(found.records.markers.map(m => [m.id, m.title]), [['m1', 'Sintetico']], name);
    assert.deepEqual(await photoOf(found), ['image/jpeg', 'foto sintetica'], name);
    assert.deepEqual(found.records.tombstones, [], name);
    for (const file of found.records.files) {
      assert.equal('parsed' in file, false, name);
      assert.equal(await (await found.blob(file.blob)).text(), 'foto sintetica', name);
    }
  }
});

test('backup incompleto, alterato o sconosciuto: si ferma tutto', async () => {
  const blob = 'blobs/' + sha(PHOTO);
  const cases = [
    ['zip: blob mancante', zipBackup({spoil: held => held.delete(blob)}), 'DAMAGED'],
    ['zip: blob alterato', zipBackup({spoil: held => held.set(blob, Buffer.from('foto alterata!'))}), 'DAMAGED'],
    ['zip: record alterato', zipBackup({spoil: held => held.set([...held.keys()][0], Buffer.from('x'))}), 'DAMAGED'],
    ['zip: voce in più', zipBackup({spoil: held => held.set('altro.txt', Buffer.from('x'))}), 'DAMAGED'],
    ['zip: indice alterato', zipBackup({spoil: held => held.set('manifest.sha256', Buffer.from(sha('x')))}), 'DAMAGED'],
    ['zip: allegato non elencato', zipBackup({manifest: {blobs: {}}, spoil: held => held.delete(blob)}), 'DAMAGED'],
    ['zip: troncato', zipBackup().subarray(0, -30), 'DAMAGED'],
    ['zip: versione ignota', zipBackup({manifest: {schema: 5}}), 'UNKNOWN_FORMAT'],
    ['zip senza indice', zip([{path: 'altro', data: 'x'}], 0), 'UNKNOWN_FORMAT'],
    ['json: impronta diversa', jsonBackup(stores(), {sha256: sha('x')}), 'DAMAGED'],
    ['json: versione ignota', jsonBackup(stores(), {schema: 4}), 'UNKNOWN_FORMAT'],
    ['json: troncato', jsonBackup().subarray(0, -10), 'DAMAGED'],
    ['browser: senza note', browserBackup({files: [], external: []}), 'DAMAGED'],
    ['browser: record ripetuto', browserBackup({...stores(), markers: [{id: 'a'}, {id: 'a'}]}), 'DAMAGED'],
    ['browser: allegato non base64', browserBackup({...stores(), markers: [{id: 'a', media: [{blob: {__blob: '***'}}]}]}), 'DAMAGED'],
    ['file qualsiasi', Buffer.from('{"format":"altro"}'), 'UNKNOWN_FORMAT'],
    ['non JSON', Buffer.from('ciao'), 'UNKNOWN_FORMAT'],
  ];
  cases.push(
    ['zip: archivio assente dall\'indice', zipBackup({manifest: {records: {}}}), 'DAMAGED'],
    ['browser: file senza allegato', browserBackup({...stores(), files: [{id: 'f'}]}), 'DAMAGED'],
    ['browser: allegato della nota assente', browserBackup({...stores(), markers: [{id: 'a', media: [{name: 'a.jpg'}]}]}), 'DAMAGED'],
    ['browser: Polar senza file', browserBackup({...stores(), external: [{id: 'p', polar: true}]}), 'DAMAGED'],
  );
  for (const [what, bytes, code] of cases) await assert.rejects(read(bytes), {code}, what);
});

// Oltre il limite di stringa del browser text() fallisce o torna vuoto: non è un file sconosciuto. Il limite fisso no:
// Firefox e Safari scrivono e leggono anche oltre 512 MiB.
test('JSON troppo grande per il browser: lo si dice, senza un limite fisso', async () => {
  const {readBackup} = await import('../archive/v1-backup.js');
  const whole = browserBackup();
  const huge = text => ({size: 600 * 1024 ** 2, slice: (a, b) => new Blob([whole.subarray(a, b)]), text});
  assert.equal((await readBackup(huge(async () => whole.toString()))).records.markers.length, 1);
  for (const text of [async () => '', async () => { throw new RangeError('Invalid string length'); }])
    await assert.rejects(readBackup(huge(text)), {code: 'TOO_LARGE', message: /Firefox/});
});
