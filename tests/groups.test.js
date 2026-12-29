// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');

test('ogni segnale ha il suo gruppo', async () => {
  const {groupOf} = await import('../app/groups.js');
  for (const label of ['Flow.40ms', 'PRS1.Flow', 'glasgow', 'constructor']) assert.equal(groupOf(label), 'respiro', label);
  assert.equal(groupOf('polar:hr'), 'cuore');
  assert.equal(groupOf('sensor:mV:EMG'), 'sensori');
});

test('la riga del gruppo dice da dove vengono le curve e quante sono accese', async () => {
  const {groupNote} = await import('../app/groups.js');
  assert.equal(groupNote('scheda SD', 4, 9), 'scheda SD, 4 curve di 9');
  assert.equal(groupNote('fascia Polar', 1, 4), 'fascia Polar, 1 curva di 4');
  assert.equal(groupNote('logger EMG', 0, 1), 'logger EMG, 0 curve di 1');
  assert.equal(groupNote('', 0, 0), 'nessun dato in questa notte');
});
