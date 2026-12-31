// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test, before} = require('node:test');
const assert = require('node:assert/strict');

let symbols;
before(async () => { symbols = await import('../app/symbols.js'); });

const APPROVED = {
  'Obstructive apnea': ['triangle-up', true, '--testo'],
  'Central apnea': ['triangle-up', false, '--testo'],
  'Hypopnea': ['square', true, '--accento-medio'],
  'RERA': ['diamond', true, '--dato-azzurro'],
  'Apnea': ['triangle-down', false, '--testo'],
  'Clear airway apnea': ['circle', false, '--testo'],
  'Flow limitation': ['square', false, '--accento-medio'],
  'Vibratory snore': ['diamond', false, '--dato-azzurro'],
};

test('ogni tipo ha la forma approvata, distinguibile anche senza colore', () => {
  const seen = new Set();
  for (const [type, [shape, filled, token]] of Object.entries(APPROVED)) {
    assert.deepEqual(symbols.eventStyle(type), {shape, filled, token}, type);
    seen.add(`${shape} ${filled}`);
  }
  assert.equal(seen.size, 8);
  for (const other of ['Large leak', 'sconosciuto', 'toString', undefined])
    assert.deepEqual(symbols.eventStyle(other), {shape: 'circle', filled: true, token: '--dato-ardesia'}, String(other));
});

test('contrazione, difetto e nota hanno una forma propria, nel colore dei sensori', () => {
  for (const [type, shape] of [['contrazione', 'triangle-down'], ['difetto', 'cross'], ['nota', 'bar']])
    assert.deepEqual(symbols.eventStyle(type), {shape, filled: true, token: '--dato-verde'}, type);
  // Non entrano nell'elenco degli eventi del ventilatore.
  assert.ok(!symbols.EVENT_TYPES.includes('nota'));
});

test('una forma vuota si riempie col fondo prima del bordo', () => {
  const calls = [];
  const ctx = new Proxy({}, {
    get: (_, name) => (...args) => calls.push([name, ...args]),
    set: (_, name, value) => { calls.push([name, value]); return true; },
  });
  const css = {getPropertyValue: name => name};
  symbols.drawEventSymbol(ctx, 'Central apnea', 10, 10, css);
  const order = calls.map(c => c.join(' '));
  assert.ok(order.indexOf('fillStyle --paper') < order.indexOf('fill'));
  assert.ok(order.indexOf('fill') < order.indexOf('stroke'));
  assert.ok(order.includes('strokeStyle --testo'));
  calls.length = 0;
  symbols.drawEventSymbol(ctx, 'Hypopnea', 10, 10, css);
  assert.ok(calls.some(c => c.join(' ') === 'fillStyle --accento-medio'));
  assert.ok(!calls.some(c => c[0] === 'stroke'));
});
