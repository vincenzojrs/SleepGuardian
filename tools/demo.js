// SPDX-License-Identifier: GPL-3.0-or-later
// Archivio dimostrativo con dati inventati: node tools/demo.js <cartella>
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {demoCard, demoBand, demoSensor} = require('../tests/synthetic/demo.js');
const {startServer} = require('../tests/server-helpers.js');
const {emptyOutside} = require('./generate.js');

// La pagina riceve i nomi e legge i byte da un indirizzo intercettato: in memoria sta una notte per volta.
const LOAD = `window.load = async names => Promise.all(names.map(async name => ({path: name.slice(name.indexOf('/') + 1),
  file: new File([await (await fetch('/__demo/' + name)).blob()], name.split('/').at(-1))})));`;

async function demo(dir, options) {
  const out = emptyOutside(dir), {keys, excluded, notes, files} = demoCard(options), last = keys.at(-1);
  const {chromium} = require('playwright');
  const browser = await chromium.launch();
  let server;
  try {
    const write = (folder, list) => list.map(({path: name, data}) => {
      const relative = `${folder}/${name}`, target = path.join(out, relative);
      fs.mkdirSync(path.dirname(target), {recursive: true});
      fs.writeFileSync(target, data);
      return relative;
    });
    server = await startServer({dir: path.join(out, 'archivio')});
    const page = await browser.newPage();
    await page.route('**/__demo/**', route => route.fulfill({path: path.join(out, decodeURIComponent(new URL(route.request().url()).pathname.slice('/__demo/'.length)))}));
    await page.goto(server.origin + '/app/style.css');
    await page.evaluate(LOAD);
    await page.evaluate(async () => { window.archive = await (await import('/archive/open.js')).openArchive(); });

    for (const [i, key] of keys.entries()) {
      await page.evaluate(async names => {
        const {errors} = await window.archive.importSources(await window.load(names));
        if (errors.length) throw Error(errors.map(e => `${e.path}: ${e.message}`).join('; '));
      }, write('scheda', files(key)));
      process.stdout.write(`\rNotti importate: ${i + 1} di ${keys.length}`);
    }
    process.stdout.write('\nPolar, sensore e note...\n');
    const seconds = options?.seconds;
    await page.evaluate(async ({band, sensor, notes, night}) => {
      const read = async names => (await window.load(names)).map(f => f.file);
      await window.archive.importPolar(await read(band), {zone: 'Europe/Rome', night});
      await window.archive.importSensor(await read(sensor), {night});
      for (const {image, ...note} of notes) {
        const media = image ? [new File([Uint8Array.from(atob(image.data), c => c.charCodeAt(0))], image.name, {type: image.type})] : [];
        await window.archive.saveAnnotation({...note, id: crypto.randomUUID(), media}, 0);
      }
    }, {night: last, band: write('polar', demoBand(last, seconds)), sensor: write('sensore', demoSensor(last, seconds)),
      notes: notes.map(n => n.image ? {...n, image: {...n.image, data: n.image.data.toString('base64')}} : n)});
    await page.evaluate(async list => { for (const key of list) await window.archive.excludeNight(key); }, excluded);
  } finally {
    await browser.close();
    await server?.stop();
  }
}

module.exports = {demo};

if (require.main === module) {
  const [dir] = process.argv.slice(2);
  Promise.resolve().then(() => {
    if (!dir) throw Error('Uso: node tools/demo.js <cartella>');
    return demo(dir);
  }).then(() => console.log(`Fatto. Apri con: python3 local/server.py --data-dir ${path.resolve(dir, 'archivio')}`))
    .catch(error => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
