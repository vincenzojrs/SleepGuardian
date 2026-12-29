// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test, before} = require('node:test');
const assert = require('node:assert/strict');

let events;
before(async () => { events = await import('../app/events.js'); });
const of = (...types) => types.map((text, i) => ({time: i * 1000, text}));

test('eventGroups conta per tipo, nell\'ordine dei simboli e poi gli altri', () => {
  const groups = events.eventGroups(of('RERA', 'Hypopnea', 'constructor', 'Central apnea', 'Obstructive apnea', 'Hypopnea'));
  assert.deepEqual(groups.map(g => [g.type, g.label, g.count]), [['Obstructive apnea', 'Ostruttive', 1], ['Central apnea', 'Centrali', 1],
    ['Hypopnea', 'Ipopnee', 2], ['RERA', 'RERA', 1], ['constructor', 'constructor', 1]]);
  assert.deepEqual(events.eventGroups([]), []);
});

test('neighbour va dal selezionato, o dal centro della vista, e si ferma agli estremi', () => {
  const list = [{time: 10}, {time: 20}, {time: 30}], at = (state, by) => events.neighbour(list, state, by);
  assert.equal(at({picked: 1}, 1), 2);
  assert.equal(at({picked: 1}, -1), 0);
  assert.equal(at({picked: 0}, -1), null);
  assert.equal(at({picked: 2}, 1), null);
  assert.equal(at({picked: null, center: 20}, 1), 2);
  assert.equal(at({picked: null, center: 20}, -1), 0);
  // Sulla notte intera non c'è un centro: avanti va al primo.
  assert.equal(at({picked: null, center: -Infinity}, 1), 0);
  assert.equal(at({picked: null, center: -Infinity}, -1), null);
  assert.equal(events.neighbour([], {picked: null, center: 0}, 1), null);
});
