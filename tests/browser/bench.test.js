// SPDX-License-Identifier: GPL-3.0-or-later
// Lo strumento di misura gira fino in fondo, e non scambia un grafico vuoto per un tempo buono (SG-44).
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require('playwright');
const {generate} = require('../../tools/generate.js');
const {bench, drawn} = require('../../tools/bench.js');

test('un grafico con la sola griglia non risulta disegnato', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent('<style>:root{--curve:rgb(10,20,30)}</style><div><canvas width="100" height="50"></canvas></div>');
    const target = ['canvas', ['--curve']], paint = color => page.evaluate(color => {
      const ctx = document.querySelector('canvas').getContext('2d');
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 100, 5);
    }, color);
    assert.equal(await page.evaluate(drawn, target), false);
    await paint('rgb(200,200,200)');
    assert.equal(await page.evaluate(drawn, target), false);
    await paint('rgb(10,20,30)');
    assert.equal(await page.evaluate(drawn, target), true);
  } finally { await browser.close(); }
});

test('due notti, una ripetizione: tutti gli scenari nelle due modalità', {timeout: 600000}, async () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sg-bench-test-')), 'dati');
  try {
    generate(dir, 2, {seconds: 1800});
    const report = await bench({data: dir, reps: 1});
    assert.deepEqual(report.limiti, []);
    assert.deepEqual(report.scenari.filter(row => row.n !== 1 || row.limite), []);
    assert.equal(report.scenari.length, 2 * 11);
    assert.equal(report.import.length, 2 * 5);
    assert.deepEqual(report.import.filter(row => row.cosa === 'Glasgow').map(row => row.risultati), [2, 2]);
  } finally { fs.rmSync(path.dirname(dir), {recursive: true, force: true}); }
});
