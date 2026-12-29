// SPDX-License-Identifier: GPL-3.0-or-later
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {movingAverage} = require('../engine/average.js');
const {signalWindow} = require('../engine/window.js');

const T = Date.UTC(2026, 11, 20, 22);
// Un tratto di FC: un campione al secondo dal secondo "from".
const hr = (from, values, quality = values.map(() => 1)) => ({start: T + from * 1000, dt: 1,
  times: Float64Array.from(values, (_, i) => T + (from + i) * 1000), values: Float64Array.from(values), quality: Uint8Array.from(quality)});
// Finestre RMSSD di 5 minuti, dalla finestra "from".
const hrv = (from, values, quality = values.map(() => 1)) => ({start: T + from * 300000, dt: 300, step: true,
  times: Float64Array.from(values, (_, i) => T + (from + i) * 300000), ends: Float64Array.from(values, (_, i) => T + (from + i + 1) * 300000),
  values: Float64Array.from(values), quality: Uint8Array.from(quality)});
const of = (polarType, segments, ms) => movingAverage({unit: 'x', polarType, segments}, ms).segments.map(s => [...s.values]);

test('media centrata, con almeno metà finestra di campioni', () => {
  // Finestra di 4 s: due secondi per lato, servono 2 campioni.
  assert.deepEqual(of('hr', [hr(0, [10, 20, 30, 40, 50, 90])], 4000), [[20, 25, 30, 46, 52.5, 60]]);
  // Finestra di 12 s: servono 6 campioni, ai bordi ce ne sono 6 o più; con 5 in tutto non c'è linea.
  assert.deepEqual(of('hr', [hr(0, [1, 2, 3, 4, 5])], 12000), [[NaN, NaN, NaN, NaN, NaN]]);
  assert.deepEqual(of('hr', [hr(0, [1, 2, 3, 4, 5, 6])], 12000), [[3.5, 3.5, 3.5, 3.5, 3.5, 3.5]]);
});

test('un\'interruzione oltre 5 secondi non si attraversa, una più corta sì', () => {
  assert.deepEqual(of('hr', [hr(0, [10, 10]), hr(7, [40, 40])], 20000 / 2), [[NaN, NaN], [NaN, NaN]]);
  assert.deepEqual(of('hr', [hr(0, [10, 10]), hr(7, [40, 40])], 4000), [[10, 10], [40, 40]]);
  // Due frammenti contigui, o a 5 secondi, valgono come uno.
  assert.deepEqual(of('hr', [hr(0, [10, 20]), hr(2, [30, 40])], 4000), [[20, 25], [25, 30]]);
  // Ferma da 3 a 8 s: la finestra di 10 s vede di là. Da 3 a 9 non più.
  assert.deepEqual(of('hr', [hr(0, [10, 10, 10, 10]), hr(8, [40, 40, 40, 40])], 10000), [[NaN, NaN, NaN, 16], [34, NaN, NaN, NaN]]);
  assert.deepEqual(of('hr', [hr(0, [10, 10, 10, 10]), hr(9, [40, 40, 40, 40])], 10000), [[NaN, NaN, NaN, NaN], [NaN, NaN, NaN, NaN]]);
});

test('i campioni esclusi non entrano; se ne restano pochi la linea si interrompe', () => {
  assert.deepEqual(of('hr', [hr(0, [10, 999, 30], [1, 0, 1])], 4000), [[20, 20, 20]]);
  assert.deepEqual(of('hr', [hr(0, [10, 999, 999, 999, 999], [1, 0, 0, 0, 0])], 4000), [[NaN, NaN, NaN, NaN, NaN]]);
});

test('RMSSD: 3 finestre in 15 minuti, 5 in 25, e ne servono 2 o 3', () => {
  assert.deepEqual(of('hrv', [hrv(0, [10, 20, 30, 40, 50])], 900000), [[15, 20, 30, 40, 45]]);
  assert.deepEqual(of('hrv', [hrv(0, [10, 20, 30, 40, 50])], 1500000), [[20, 25, 30, 35, 40]]);
  // La finestra vuota o non utilizzabile non entra: restano 2 su 3, poi 1 su 3.
  assert.deepEqual(of('hrv', [hrv(0, [10, NaN, 30], [1, 0, 1])], 900000), [[NaN, 20, NaN]]);
  assert.deepEqual(of('hrv', [hrv(0, [10, 20, 30], [1, 0, 0])], 900000), [[NaN, NaN, NaN]]);
  // Tra due registrazioni staccate non si passa.
  assert.deepEqual(of('hrv', [hrv(0, [10, 10]), hrv(3, [40, 40])], 900000), [[10, 10], [40, 40]]);
});

test('due registrazioni negli stessi istanti non coprono il doppio', () => {
  // Finestra di 12 s, servono 6 secondi: ce ne sono 4, anche se i campioni sono 8.
  assert.deepEqual(of('hr', [hr(0, [1, 2, 3, 4]), hr(0, [1, 2, 3, 4])], 12000).flat().filter(Number.isFinite), []);
  // Una sola finestra RMSSD valida su 3, registrata due volte.
  assert.deepEqual(of('hrv', [hrv(0, [10, 20, 30], [0, 1, 0]), hrv(0, [10, 20, 30], [0, 1, 0])], 900000).flat().filter(Number.isFinite), []);
});

test('battiti non esattamente a un secondo non tolgono la linea ai bordi', () => {
  // Intervalli alternati di 1,2 e 0,8 s: in media uno al secondo.
  const beats = hr(0, Array(200).fill(60));
  beats.times = beats.times.map((t, i) => t + (i % 2 ? 100 : -100));
  assert.ok(of('hr', [beats], 60000)[0].every(Number.isFinite));
});

test('gli originali restano intatti e la media è tutta valida', () => {
  const original = hr(0, [10, 20], [1, 0]), channel = {unit: 'bpm', polarType: 'hr', segments: [original]};
  const found = movingAverage(channel, 2000);
  assert.deepEqual([[...original.values], [...original.quality]], [[10, 20], [1, 0]]);
  assert.deepEqual([found.unit, found.polarType, found.segments[0].times, [...found.segments[0].quality]], ['bpm', 'hr', original.times, [1, 1]]);
  // Chiesta di nuovo sugli stessi tratti non si ricalcola.
  assert.equal(movingAverage({...channel, segments: [original]}, 2000).segments, found.segments);
});

test('R-R: battito escluso e interruzione, e la media è una linea', () => {
  const beats = (from, values, quality) => hr(from, values, quality);
  assert.deepEqual(of('rr', [beats(0, [800, 900, 999, 1000], [1, 1, 0, 1]), beats(20, [700, 700])], 4000), [[850, 900, 900, 950], [700, 700]]);
  const channel = movingAverage({unit: 'ms', polarType: 'rr', segments: [beats(0, [800, 900])]}, 4000);
  assert.equal(signalWindow(channel, T, T + 2000, 800).segments[0].points, false);
});
