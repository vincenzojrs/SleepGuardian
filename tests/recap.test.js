// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test} = require('node:test');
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
