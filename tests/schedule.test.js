// SPDX-License-Identifier: GPL-3.0-or-later
// Scadenze e copie da conservare (ADR 0012).
const {test, before} = require('node:test');
const assert = require('node:assert/strict');

let due, retained;
before(async () => ({due, retained} = await import('../archive/schedule.js')));

const at = (...parts) => new Date(...parts).toISOString();
const now = (...parts) => new Date(...parts).getTime();

test('il backup scade dopo un mese di calendario', () => {
  const last = at(2026, 2, 15, 10);
  assert.equal(due(undefined, now(2026, 2, 15), 1), true);
  assert.equal(due(last, now(2026, 3, 14, 10), 1), false);
  assert.equal(due(last, now(2026, 3, 15, 10), 1), true);
  assert.equal(due(last, now(2026, 8, 1), 1), true);
  // Fine mese: il 31 gennaio scade il 28 febbraio.
  assert.equal(due(at(2026, 0, 31), now(2026, 1, 27), 1), false);
  assert.equal(due(at(2026, 0, 31), now(2026, 1, 28), 1), true);
  // Un orologio sbagliato non rimanda la scadenza.
  assert.equal(due(at(2027, 0, 1), now(2026, 2, 1), 1), true);
  assert.equal(due(last, now(2026, 5, 14), 3), false);
  assert.equal(due(last, now(2026, 5, 15, 10), 3), true);
});

const version = (name, date, whole = true) => ({name, created: date, whole});

test('resta una copia integra per ognuno degli ultimi 12 mesi con un backup', () => {
  // 13 mesi con un backup, saltando aprile 2026.
  const months = [0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
  const list = months.map(m => version('m' + m, at(2026, m, 10)));
  list.push(version('vecchia di dicembre', at(2026, 11, 1)), version('nuova di dicembre', at(2026, 11, 20)));
  assert.deepEqual([...retained(list, 'm13')].sort(), ['m1', 'm10', 'm12', 'm13', 'm2', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9', 'nuova di dicembre'].sort());
});

test('una copia incompleta non prende il posto di una integra e non si tocca', () => {
  const list = [version('integra', at(2026, 0, 1)), version('rotta', at(2026, 0, 20), false)];
  assert.deepEqual([...retained(list)].sort(), ['integra', 'rotta']);
});

test('la versione indicata come ultima resta sempre', () => {
  const list = [version('a', at(2026, 0, 2)), version('b', at(2026, 0, 1))];
  assert.deepEqual([...retained(list, 'b')].sort(), ['a', 'b']);
});
