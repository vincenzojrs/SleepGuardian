// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const {demo} = require('../../tools/demo.js');
const {demoCard} = require('../synthetic/demo.js');
const {startServer, tempDir} = require('../server-helpers.js');

test('un comando riempie un archivio con notti, note, esclusioni, Polar e sensore', async t => {
  const dir = tempDir(), options = {nights: 20, seconds: 600};
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  await demo(dir, options);
  await assert.rejects(demo(dir, options), /non è vuota/);

  const server = await startServer({dir: path.join(dir, 'archivio')});
  t.after(() => server.stop());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(server.origin + '/app/style.css');
  const {keys, excluded, notes} = demoCard(options), last = keys.at(-1);
  const found = await page.evaluate(async ({nights}) => {
    const archive = await (await import('/archive/open.js')).openArchive();
    const night = await archive.getNight(nights.at(-1));
    const saved = (await Promise.all(nights.map(k => archive.getAnnotations(k)))).flat();
    return {listed: (await archive.listNights()).map(n => n.key), excluded: await archive.getExcluded(),
      polar: night.polar.length, sensors: night.sensors.length, notes: saved.length, media: saved.flatMap(n => n.media).length};
  }, {nights: keys});
  assert.deepEqual(found.listed.sort(), keys.filter(k => !excluded.includes(k)));
  assert.deepEqual(found.excluded, excluded);
  assert.equal(found.polar, 1, last);
  assert.equal(found.sensors, 1, last);
  assert.equal(found.notes, notes.length);
  assert.equal(found.media, 1);
});
