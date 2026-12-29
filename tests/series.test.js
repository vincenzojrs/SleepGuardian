// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
let calendar, rolling, weeks, mean;
test.before(async () => ({calendar, rolling, weeks, mean} = await import('../engine/series.js')));

const day = n => new Date(Date.UTC(2026, 11, n)).toISOString().slice(0, 10);
const row = (n, usage = 6, extra = {}) => ({key: day(n), usage, ...extra});

test('un giorno per spazio, dalla prima all\'ultima notte o esclusione', () => {
  const days = calendar([row(10), row(13)], [day(11)]);
  assert.deepEqual(days.map(d => [d.key, d.row?.usage ?? null, d.excluded]),
    [[day(10), 6, false], [day(11), null, true], [day(12), null, false], [day(13), 6, false]]);
  assert.deepEqual(calendar([row(13)], [day(14)]).map(d => d.key), [day(13), day(14)]);
  assert.deepEqual(calendar([], []), []);
});

test('sotto 4 ore: nascosta solo se richiesto, 4 ore restano', () => {
  const rows = [row(1, 3.9), row(2, 4)];
  assert.deepEqual(calendar(rows, [], true).map(d => [d.row && d.row.usage, d.short]), [[null, true], [4, false]]);
  assert.deepEqual(calendar(rows, []).map(d => d.short), [false, false]);
});

test('media di 14 giorni di calendario, solo dove il giorno ha il valore', () => {
  const days = calendar([row(1, 15), row(2, 0), row(14, 3), row(15, 3)], []);
  const mean = rolling(days, r => r.usage);
  assert.equal(mean[1], 7.5);
  assert.equal(mean[2], null);
  assert.equal(mean[13], 6);
  // Il 15 non vede più l'1: restano 0, 3 e 3.
  assert.equal(mean[14], 2);
});

test('il rapporto è totale su totale', () => {
  const days = calendar([row(1, 1, {events: 1}), row(2, 9, {events: 1})], []);
  assert.equal(rolling(days, r => r.events / r.usage, r => [r.events, r.usage])[1], 0.2);
});

test('settimane da lunedì a domenica: i giorni fuori dall\'archivio restano vuoti', () => {
  // Il 1 dicembre 2026 è un martedì.
  const found = weeks(calendar([row(1), row(8)], []));
  assert.deepEqual(found.map(w => w.map(d => d?.key.slice(8) ?? null)),
    [[null, '01', '02', '03', '04', '05', '06'], ['07', '08', null, null, null, null, null]]);
  assert.deepEqual(weeks([]), []);
});

test('media dei giorni con un valore, o totale su totale', () => {
  const days = calendar([row(1, 1, {n: 1}), row(3, 9, {n: 1})], []);
  assert.equal(mean(days, r => r.usage), 5);
  assert.equal(mean(days, r => r.n / r.usage, r => [r.n, r.usage]), 0.2);
  assert.equal(mean(days, () => null), null);
  assert.equal(mean([null, null], r => r.usage), null);
});
