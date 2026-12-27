// SPDX-License-Identifier: GPL-3.0-or-later
// Una copia cifrata sintetica sul server di prova: node tools/cloud-seed.js [opzioni di wrangler, di norma --local]
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {wranglerAsync} = require('./wrangler.js');

const DATES = ['2026-12-19', '2026-12-20'], TITLE = 'Titolo sintetico riservato';

// Un archivio finto con due notti e una nota, cifrato con chiavi nuove. put(percorso, byte) lo scrive.
async function seed(put) {
  const {createKeys} = await import('../archive/seal.js'), {publish} = await import('../archive/published.js');
  const backend = {
    state: async () => ({revision: 1, device: 'Dispositivo sintetico', serial: 'SG000000'}),
    catalog: async () => DATES.map(key => ({key, usage: 7, intervals: [], channels: {}, events: {}})),
    sources: async () => [], glasgow: async () => [], polar: async () => [], excluded: async () => [],
    annotations: async () => [{id: 'n1', night: DATES[0], start: 0, end: 1, title: TITLE, text: '', revision: 1, media: []}]
  };
  const keys = await createKeys(), files = new Map();
  await publish(backend, keys, {read: async name => files.get(name) ?? null, write: async (name, bytes) => { files.set(name, bytes); }});
  for (const [name, bytes] of files) await put(name, bytes);
  return {recovery: keys.recovery};
}

if (require.main === module) {
  const options = process.argv.length > 2 ? process.argv.slice(2) : ['--local'];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-seed-'));
  seed(async (name, bytes) => {
    const file = path.join(dir, 'upload');
    fs.writeFileSync(file, bytes);
    await wranglerAsync(['r2', 'object', 'put', 'sleep-guardian/' + name, '--file', file, ...options]);
  }).then(({recovery}) => console.log('Chiave di recupero dei dati sintetici: ' + recovery))
    .catch(error => { console.error(error.message); process.exitCode = 1; })
    .finally(() => fs.rmSync(dir, {recursive: true, force: true}));
}
module.exports = {seed, DATES, TITLE};
