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
  assert.deepEqual(plan(NIGHT, state({sources})), {sources: [], kept: ['P0/000001.005'], polar: [], notes: [], media: 0, bytes: 0});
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
