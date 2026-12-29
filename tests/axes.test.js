// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test, before} = require('node:test');
const assert = require('node:assert/strict');

let axes;
before(async () => { axes = await import('../app/axes.js'); });

test('niceScale copre l\'intervallo con tacche tonde', () => {
  for (const [lo, hi, ticks] of [
    [-30, 30, [-40, -20, 0, 20, 40]],
    [4, 10, [4, 6, 8, 10]],
    [0.05, 0.27, [0, 0.1, 0.2, 0.3]],
    [0, 1825, [0, 500, 1000, 1500, 2000]],
    [5, 5, [4, 4.5, 5, 5.5, 6]],
    [0, 0, [0, 0.25, 0.5, 0.75, 1]],
  ]) {
    const scale = axes.niceScale(lo, hi);
    assert.deepEqual(scale.ticks, ticks, `${lo}..${hi}`);
    assert.equal(scale.min, ticks[0]);
    assert.equal(scale.max, ticks.at(-1));
  }
});

test('niceTimeTicks usa multipli esatti del passo', () => {
  const at = (h, m = 0, s = 0, day = 20) => Date.UTC(2026, 11, day, h, m, s);
  const night = axes.niceTimeTicks(at(23, 12), at(6, 29, 0, 21));
  assert.equal(night.step, 7200000);
  assert.deepEqual(night.ticks, [at(0, 0, 0, 21), at(2, 0, 0, 21), at(4, 0, 0, 21), at(6, 0, 0, 21)]);
  const short = axes.niceTimeTicks(at(0, 7, 40), at(0, 9, 40));
  assert.equal(short.step, 30000);
  assert.deepEqual(short.ticks, [at(0, 8), at(0, 8, 30), at(0, 9), at(0, 9, 30)]);
  // Un intervallo più corto del passo più piccolo mostra i due estremi.
  assert.deepEqual(axes.niceTimeTicks(1010, 1040).ticks, [1010, 1040]);
});

test('timeAxis mette meno orari quando le etichette sono lunghe e lo spazio poco', () => {
  const start = Date.UTC(2026, 11, 20, 22, 59, 7);
  assert.ok(axes.timeAxis(start, start + 1250, 628).ticks.length <= 5);
  assert.ok(axes.timeAxis(start, start + 600, 488).ticks.length <= 4);
  assert.deepEqual(axes.timeAxis(start, start + 3600000, 1100), axes.niceTimeTicks(start, start + 3600000, 6));
  assert.deepEqual(axes.timeAxis(start, start + 3600000, 320), axes.niceTimeTicks(start, start + 3600000, 3));
});
