// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const load = () => import('../archive/removal.js');

const NIGHT = '2026-12-20', NEXT = '2026-12-21';
let n = 0;
const file = (path, keys, extra = {}) => ({operation: 'op' + (++n), path, name: path.split('/').at(-1), size: 10, sha256: String(n), keys, ...extra});
const state = (extra = {}) => ({sources: [], polar: [], annotations: [], removed: [], ...extra});
const paths = list => list.map(s => s.path ?? s).sort();

test('il file della sola notte si elimina', async () => {
  const {plan} = await load();
  const found = plan(NIGHT, state({sources: [file('DATALOG/A_BRP.EDF', [NIGHT]), file('DATALOG/B_BRP.EDF', [NEXT])]}));
  assert.deepEqual(paths(found.sources), ['DATALOG/A_BRP.EDF']);
  assert.deepEqual(found.kept, []);
  assert.equal(found.bytes, 10);
});

test('un file che serve a due notti resta, finché l\'altra non è già eliminata', async () => {
  const {plan} = await load();
  const sources = [file('P0/000001.005', [NIGHT, NEXT])];
  assert.deepEqual(plan(NIGHT, state({sources})), {sources: [], kept: ['P0/000001.005'], polar: [], notes: [], media: 0, bytes: 0, migrated: false});
  assert.deepEqual(paths(plan(NIGHT, state({sources, removed: [NEXT]})).sources), ['P0/000001.005']);
});

test('se una versione vecchia serve a un\'altra notte, restano tutte', async () => {
  const {plan} = await load();
  const sources = [file('DATALOG/A_BRP.EDF', [NIGHT, NEXT]), file('DATALOG/A_BRP.EDF', [NIGHT])];
  assert.deepEqual(plan(NIGHT, state({sources})).sources, []);
});

test('STR e PROP non si eliminano mai', async () => {
  const {plan} = await load();
  const found = plan(NIGHT, state({sources: [file('STR.EDF', [NIGHT]), file('P0/PROP.TXT', [])]}));
  assert.deepEqual(found.sources, []);
  assert.deepEqual(found.kept, ['STR.EDF']);
});

test('spariscono le registrazioni Polar e i sensori della notte, anche nascosti, con i loro originali', async () => {
  const {plan} = await load();
  const found = plan(NIGHT, state({
    polar: [{id: 'a', night: NIGHT, hidden: true}, {id: 'b', type: 'sensor', night: NIGHT}, {id: 'c', night: NEXT}],
    sources: [file('POLAR/a/x_hr.csv', []), file('SENSOR/b/emg.csv', []), file('POLAR/c/x_hr.csv', [])],
  }));
  assert.deepEqual(found.polar, ['a', 'b']);
  assert.deepEqual(paths(found.sources), ['POLAR/a/x_hr.csv', 'SENSOR/b/emg.csv']);
});

test('spariscono le note della notte e gli allegati che nessun\'altra nota usa', async () => {
  const {plan} = await load();
  const media = (sha256, size) => ({sha256, size});
  const found = plan(NIGHT, state({annotations: [
    {id: '1', night: NIGHT, media: [media('solo', 7), media('comune', 100)]},
    {id: '2', night: NEXT, media: [media('comune', 100)]},
  ]}));
  assert.deepEqual(found.notes, ['1']);
  assert.equal(found.media, 1);
  assert.equal(found.bytes, 7);
});

test('i file conservati dalla migrazione, senza notti, non si toccano', async () => {
  const {plan} = await load();
  assert.deepEqual(plan(NIGHT, state({sources: [file('markers.json', []), file('files/blobs/x', [])]})).sources, []);
});

// L'import con le notti eliminate, sulla logica vera e con l'archivio in memoria.
const {memoryBackend} = require('./memory-backend.js');
const {therapyFile, summaryFile, stamp} = require('./synthetic/sample-night.js');
const START = Date.UTC(2026, 11, 20, 22);
// Tre giorni di STR: la notte del 19 ha solo il riepilogo.
const str = (minutes = [240, 180, 100]) => ['STR.edf', summaryFile(Date.UTC(2026, 11, 19, 12), minutes)];
const pld = day => {
  const start = START + (day - 20) * 86400000;
  return [`DATALOG/202612${day}/${stamp(start)}_PLD.edf`, therapyFile('PLD', 0, start, 60)];
};
const card = minutes => [str(minutes), pld(20), pld(21)].map(([path, data]) => ({path, file: new File([data], path.split('/').at(-1))}));

async function removedNight(key) {
  const {createArchive} = await import('../archive/archive.js');
  const archive = createArchive(memoryBackend());
  await archive.importSources(card());
  await archive.excludeNight(key);
  await archive.removeNight(key, await archive.previewRemoval(key));
  return archive;
}
const nights = async archive => (await archive.listNights()).map(x => x.key);
const stored = async archive => (await archive.backend.sources()).map(s => s.path.split('/').at(-1)).sort();

test('rileggendo la stessa scheda la notte eliminata non torna, né i suoi file', async () => {
  const archive = await removedNight('2026-12-20');
  const before = await stored(archive);
  const result = await archive.importSources(card());
  assert.deepEqual([result.added, result.updated, result.saved, result.removed], [0, 0, 0, 1]);
  assert.deepEqual(await nights(archive), ['2026-12-19', '2026-12-21']);
  assert.deepEqual(await stored(archive), before);
});

test('consentendo di reimportarla torna al prossimo import', async () => {
  const archive = await removedNight('2026-12-20');
  await archive.allowNight('2026-12-20');
  assert.deepEqual(await archive.getRemoved(), []);
  assert.deepEqual(await archive.getExcluded(), []);
  assert.deepEqual(await nights(archive), ['2026-12-19', '2026-12-21']);
  assert.equal((await archive.importSources(card())).added, 1);
  assert.deepEqual(await nights(archive), ['2026-12-19', '2026-12-20', '2026-12-21']);
});

test('una notte di solo riepilogo torna anche se lo STR non è cambiato', async () => {
  const archive = await removedNight('2026-12-19');
  await archive.importSources(card());
  assert.deepEqual(await nights(archive), ['2026-12-20', '2026-12-21']);
  await archive.allowNight('2026-12-19');
  assert.equal((await archive.importSources(card())).added, 1);
  assert.deepEqual(await nights(archive), ['2026-12-19', '2026-12-20', '2026-12-21']);
});

test('uno STR cambiato proprio nel giorno eliminato non ricostruisce la notte', async () => {
  const archive = await removedNight('2026-12-20');
  const result = await archive.importSources(card([240, 200, 100]));
  assert.deepEqual([result.added, result.updated], [0, 0]);
  // Nascosta lo sarebbe comunque, perché resta tra le escluse: non deve proprio tornare nel catalogo.
  assert.deepEqual((await archive.backend.catalog()).map(n => n.key), ['2026-12-19', '2026-12-21']);
});

test('dice se ci sono file conservati dalla migrazione, che restano', async () => {
  const {plan} = await load();
  assert.equal(plan(NIGHT, state({sources: [file('V1/markers.json', [])]})).migrated, true);
});

test('un originale perso di una notte che non si ricostruisce non ferma l\'import', async () => {
  const {createArchive} = await import('../archive/archive.js');
  const backend = memoryBackend(), archive = createArchive(backend);
  await archive.importSources(card());
  // Lo STR nomina un giorno che il catalogo non ha, e il suo originale non si legge più.
  const rows = await backend.sources();
  rows.find(s => s.path === 'STR.EDF').keys.push('2026-12-25');
  const read = backend.load;
  backend.load = async (op, path, ...rest) => { if (path === 'STR.EDF') throw Error('perso'); return read(op, path, ...rest); };
  const revision = await archive.getRevision();
  const result = await archive.importSources(card());
  assert.deepEqual([result.added, result.updated], [0, 0]);
  assert.equal(await archive.getRevision(), revision);
});

test('una notte fatta solo di file condivisi, riconsentita, torna reimportando', async () => {
  const {createArchive} = await import('../archive/archive.js');
  const archive = createArchive(memoryBackend());
  // Un PLD a cavallo di mezzogiorno, senza STR: serve a due notti.
  const start = Date.UTC(2026, 11, 20, 11, 30);
  const straddling = () => [{path: 'DATALOG/20261219/20261220_113000_PLD.edf', file: new File([therapyFile('PLD', 0, start, 3600, {'Press.2s': 9})], '20261220_113000_PLD.edf')}];
  await archive.importSources(straddling());
  const before = await nights(archive);
  assert.equal(before.length, 2);
  await archive.excludeNight(before[0]);
  await archive.removeNight(before[0], await archive.previewRemoval(before[0]));
  await archive.allowNight(before[0]);
  const result = await archive.importSources(straddling());
  assert.equal(result.added, 1);
  assert.deepEqual(await nights(archive), before);
});
