// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test, before} = require('node:test');
const assert = require('node:assert/strict');
const {recap} = require('../engine/recap.js');

const DAY = 86400000;
// 0 è l'ultima notte, 1 il giorno prima.
const key = ago => new Date(Date.UTC(2026, 11, 20) - ago * DAY).toISOString().slice(0, 10);
const night = (ago, values = {}) => ({key: key(ago), usage: 6, apnea: null, hypopnea: null, leak: null, pressure: null, flow: null, glasgow: null, ...values});
// Le notti da from a to (giorni fa, compresi), in ordine di data.
const span = (from, to, values) => Array.from({length: to - from + 1}, (_, i) => night(to - i, typeof values === 'function' ? values(to - i) : values));

test('tre periodi: ultime 14, le 14 prima e il solito nei 90 giorni prima, a calendario', () => {
  const rows = [
    ...span(104, 104, {leak: 999}), ...span(28, 103, {leak: 10}), ...span(14, 27, {leak: 20}),
    ...span(0, 13, {leak: 30})];
  const {from, to, nights, metrics: {leak}} = recap(rows);
  assert.deepEqual([from, to, nights], [key(13), key(0), 14]);
  assert.equal(leak.value, 30);
  assert.equal(leak.nights, 14);
  assert.equal(leak.prev, 20);
  // 76 notti a 10 e 14 a 20: il 90° percentile è già 20, il 10° è 10; la notte di 104 giorni fa non conta.
  assert.deepEqual(leak.usual, [10, 20]);
  assert.equal(leak.verdict, 'more');
});

test('percentili interpolati e estremi compresi nel solito', () => {
  // 31 notti da 0 a 30: 10° percentile 3, 90° percentile 27.
  const usual = span(14, 44, ago => ({pressure: ago - 14}));
  const at = value => recap([...usual, ...span(0, 6, {pressure: value})]).metrics.pressure;
  assert.deepEqual(at(3).usual, [3, 27]);
  assert.equal(at(3).verdict, 'same');
  assert.equal(at(27).verdict, 'same');
  assert.equal(at(27.5).verdict, 'more');
  assert.equal(at(2.5).verdict, 'less');
});

test('una media uguale al solito non diventa "meno" per gli arrotondamenti', () => {
  const rows = [...span(14, 50, {leak: 5.8}), ...span(0, 13, {leak: 5.8})];
  assert.equal(recap(rows).metrics.leak.verdict, 'same');
});

test('con poche notti: 7 per il confronto con prima, 30 per il solito', () => {
  const rows = (now, older) => [...span(14, 13 + older, {leak: 5}), ...span(0, now - 1, {leak: 9})];
  const six = recap(rows(6, 30)).metrics.leak;
  assert.deepEqual([six.value, six.nights, six.prev, six.verdict], [9, 6, null, null]);
  const seven = recap(rows(7, 30)).metrics.leak;
  assert.deepEqual([seven.prev, seven.usual, seven.verdict], [5, [5, 5], 'more']);
  assert.equal(recap(rows(7, 29)).metrics.leak.usual, null);
  assert.equal(recap(rows(7, 29)).metrics.leak.verdict, null);
  // Sei notti nel periodo prima: la media di prima non si mostra, il solito sì.
  const thin = recap([...span(28, 60, {leak: 5}), ...span(14, 19, {leak: 5}), ...span(0, 6, {leak: 9})]).metrics.leak;
  assert.deepEqual([thin.prev, thin.verdict], [null, 'more']);
});

test('eventi per ora: totale su totale; assente non è zero e l\'uso zero non conta', () => {
  const rows = [night(3, {usage: 2, apnea: 6, hypopnea: 0}), night(2, {usage: 8, apnea: 0, hypopnea: 2}),
    night(1, {usage: 0, apnea: 5, hypopnea: 5}), night(0, {usage: 4, apnea: null, hypopnea: null})];
  const {metrics: {events, usage, pressure}} = recap(rows);
  assert.deepEqual([events.value, events.nights], [0.8, 2]);
  assert.deepEqual([usage.value, usage.nights], [3.5, 4]);
  assert.deepEqual([pressure.value, pressure.nights, pressure.usual, pressure.verdict], [null, 0, null, null]);
});

test('il solito degli eventi viene dai valori delle singole notti', () => {
  const rows = [...span(14, 43, {usage: 5, apnea: 5, hypopnea: 0}), ...span(0, 13, {usage: 5, apnea: 15, hypopnea: 0})];
  const {events} = recap(rows).metrics;
  assert.deepEqual([events.value, events.usual, events.verdict, events.prev], [3, [1, 1], 'more', 1]);
});

test('Glasgow in calcolo: la media delle notti pronte, senza confronti', () => {
  const rows = [...span(14, 60, {glasgow: 1}), ...span(1, 13, {glasgow: 3}), night(0, {glasgow: undefined})];
  const g = recap(rows).metrics.glasgow;
  assert.deepEqual([g.value, g.nights, g.waiting, g.prev, g.verdict], [3, 13, 1, null, null]);
  // Una notte fuori dai periodi usati non fa aspettare.
  assert.equal(recap([night(200, {glasgow: undefined}), night(0, {glasgow: 2})]).metrics.glasgow.waiting, 0);
});

test('archivio vuoto', () => {
  const {from, to, nights, metrics} = recap([]);
  assert.deepEqual([from, to, nights], [null, null, 0]);
  assert.deepEqual(Object.keys(metrics), ['events', 'leak', 'usage', 'pressure', 'flow', 'glasgow']);
  assert.ok(Object.values(metrics).every(m => m.value === null && m.nights === 0 && m.verdict === null));
});

let page;
before(async () => { page = await import('../app/latest.js'); });

// Una metrica come la dà recap(); le altre restano senza dati.
const found = (value, verdict = null, prev = null, nights = 14) => ({value, nights, prev, usual: verdict && [0, 0], verdict, waiting: 0});
const all = (values = {}) => ({events: found(null), leak: found(null), usage: found(null), pressure: found(null), flow: found(null), glasgow: found(null), ...values});
const usual = {events: found(2, 'same', 2), leak: found(5.8, 'same', 5.8), usage: found(6.9, 'same', 6.9), pressure: found(9.8, 'same', 9.8)};
const headline = values => page.headline(all(values));

test('la frase apre con la prima metrica fuori dal solito, in ordine', () => {
  assert.deepEqual(headline({...usual, events: found(3.7, 'more', 2), leak: found(9.3, 'more', 5.8)}), {
    title: "Nelle ultime 14 notti gli eventi sono passati da 2,0 a 3,7 l'ora",
    note: 'Anche le perdite sono più alte del solito. Uso e pressione restano nel loro intervallo abituale.'});
  assert.deepEqual(headline({...usual, usage: found(4 + 1 / 6, 'less', 6), pressure: found(11, 'more', 9.8)}), {
    title: "Nelle ultime 14 notti l'uso è passato da 6 h 00 a 4 h 10",
    note: 'La pressione è più alta del solito. Eventi e perdite restano nel loro intervallo abituale.'});
  assert.equal(headline({...usual, leak: found(9.3, 'more', 5.8)}).title, 'Nelle ultime 14 notti le perdite sono passate da 5,8 a 9,3 L/min');
  assert.equal(headline({...usual, pressure: found(11, 'more', 9.8)}).title, 'Nelle ultime 14 notti la pressione è passata da 9,8 a 11,0 cmH2O');
});

test('senza un "prima" diverso la frase dice il valore e il giudizio', () => {
  assert.equal(headline({...usual, events: found(3.7, 'more')}).title, "Nelle ultime 14 notti gli eventi sono 3,7 l'ora, più del solito");
  assert.equal(headline({...usual, usage: found(4, 'less', 4.001)}).title, "Nelle ultime 14 notti l'uso è 4 h 00, meno del solito");
});

test('tutto nel solito', () => {
  assert.deepEqual(headline(usual), {title: 'Nelle ultime 14 notti è tutto come al solito', note: 'Eventi, perdite, uso e pressione restano nel loro intervallo abituale.'});
  assert.deepEqual(headline({...usual, pressure: found(null), usage: found(6, null, null, 3)}), {title: 'Nelle ultime 14 notti eventi e perdite sono come al solito',
    note: 'Eventi e perdite restano nel loro intervallo abituale. Per uso non ci sono abbastanza notti per il confronto. Non ci sono dati su pressione nelle ultime 14 notti.'});
  // "Tutto" solo se tutte e quattro sono giudicate.
  assert.equal(headline({events: usual.events}).title, 'Nelle ultime 14 notti gli eventi sono come al solito');
  assert.equal(headline({usage: usual.usage}).title, "Nelle ultime 14 notti l'uso è come al solito");
  assert.equal(headline({...usual, events: found(20)}).title, 'Nelle ultime 14 notti perdite, uso e pressione sono come al solito');
  assert.equal(headline({events: usual.events}).note, 'Gli eventi restano nel loro intervallo abituale. Non ci sono dati su perdite, uso e pressione nelle ultime 14 notti.');
});

test('senza il solito la frase dice quante notti servono', () => {
  assert.deepEqual(headline({events: found(3.7), leak: found(9)}), {title: "Nelle ultime 14 notti gli eventi sono 3,7 l'ora",
    note: 'Per dire cosa è solito servono almeno 30 notti nei 90 giorni precedenti e 7 nelle ultime 14. Non ci sono dati su uso e pressione nelle ultime 14 notti.'});
  assert.equal(headline({usage: found(5)}).title, "Nelle ultime 14 notti l'uso è 5 h 00");
  assert.deepEqual(headline({flow: found(1, 'more')}), {title: 'Medie delle ultime 14 notti', note: ''});
});

test('le schede: valore, unità, confronto e notti contate', () => {
  const card = (key, value, philips) => page.card(key, value, philips);
  assert.deepEqual(card('events', found(3.7, 'more', 2)), {name: 'Eventi per ora', value: '3,7', unit: '', compare: 'prima 2,0, più del solito', note: '14 notti con dati su 14. Non è un AHI clinico.'});
  assert.deepEqual(card('leak', found(9, 'same', null, 1), true), {name: 'Perdite totali', value: '9,0', unit: 'L/min', compare: 'come al solito', note: '1 notte con dati su 14'});
  assert.equal(card('usage', found(6.9, null, 6.9 + 1 / 60)).compare, 'prima 6 h 55, poche notti per il solito');
  assert.equal(card('pressure', found(9.8)).compare, 'poche notti per il confronto');
  assert.deepEqual(card('flow', found(0.02, 'less', 0.1)), {name: 'Limitazione di flusso', value: '0,02', unit: '', compare: 'prima 0,1, meno del solito', note: '14 notti con dati su 14'});
  assert.equal(card('glasgow', {...found(1.5), waiting: 2}).compare, 'in calcolo');
  assert.equal(card('glasgow', {...found(1.5), waiting: 2}).note, '14 notti con dati su 14. Indice sperimentale.');
  assert.deepEqual([card('pressure', found(null, null, null, 0)).value, card('pressure', found(null, null, null, 0)).unit, card('pressure', found(null, null, null, 0)).compare], ['-', '', 'nessun dato']);
});

test('"passati da a" solo se il verso è quello del giudizio', () => {
  assert.equal(headline({...usual, events: found(4, 'more', 7.6)}).title, "Nelle ultime 14 notti gli eventi sono 4,0 l'ora, più del solito");
  assert.equal(headline({...usual, leak: found(4, 'less', 2.9)}).title, 'Nelle ultime 14 notti le perdite sono 4,0 L/min, meno del solito');
});

test('un dato che non c\'è non si confonde con poche notti', () => {
  const none = found(null, null, null, 0);
  assert.equal(headline({...usual, pressure: none}).note, 'Eventi, perdite e uso restano nel loro intervallo abituale. Non ci sono dati su pressione nelle ultime 14 notti.');
  assert.equal(headline({events: found(3.7), leak: none}).note.endsWith('Non ci sono dati su perdite, uso e pressione nelle ultime 14 notti.'), true);
});
