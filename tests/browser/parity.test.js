// SPDX-License-Identifier: GPL-3.0-or-later
// La stessa storia di azioni nei due archivi: dopo ogni passo, ciò che la pagina può leggere è uguale (SG-44).
'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {encode, BACKENDS} = require('./helpers.js');
const {sampleNight, therapyFile, stamp} = require('../synthetic/sample-night.js');
const {writePolar} = require('../synthetic/polar.js');
const {writeRegular} = require('../synthetic/sensor.js');
const {markers} = require('../synthetic/media.js');

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const T0 = Date.UTC(2026, 11, 20, 22), NIGHT = '2026-12-20';
const sd = sampleNight().filter(f => f.path.endsWith('.edf'));
const pld = (day, pressure) => {
  const start = T0 + day * 86400000;
  return {path: `DATALOG/202612${20 + day}/${stamp(start)}_PLD.edf`, data: therapyFile('PLD', 0, start, 600, {'Press.2s': pressure})};
};
const photo = markers()[0].media[0];
const DATA = {
  sd: encode(sd),
  later: encode([...sd, pld(1, 9)]),
  updated: encode([...sd, pld(1, 11)]),
  more: encode([...sd, pld(1, 11), pld(2, 7)]),
  band: encode(writePolar({night: 0, start: T0 - 3600000, fragments: 2, fragmentSeconds: 60, timeZone: 'Europe/Rome'})),
  emg: encode(writeRegular({start: T0 - 3600000, seconds: 30})),
  photo: {name: photo.name, type: photo.type, data: photo.data.toString('base64')},
};

// In pagina: le azioni e la lettura di tutto ciò che l'archivio dà alla pagina.
const prepare = async ([module, data, T0, NIGHT]) => {
  window.M = {...await import('/archive/seal.js'), ...await import('/archive/backup.js')};
  const a = window.archive = await (await import(module)).openArchive();
  const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
  const file = f => new File([bytes(f.data)], f.path.split('/').at(-1));
  const card = name => data[name].map(f => ({path: f.path, file: file(f)}));
  const outcome = async run => { try { return await run() ?? null; } catch (e) { return {errore: e.code ?? e.message}; } };
  const note = (id, text, media, revision) => a.saveAnnotation({id, night: NIGHT, start: T0 + 60000, end: T0 + 90000, title: 'Sintetico', text, media}, revision);

  window.steps = {
    'import': () => a.importSources(card('later')),
    'stessa scheda': () => a.importSources(card('later')),
    'file aggiornato': () => a.importSources(card('updated')),
    'import interrotto': () => outcome(() => a.importSources(card('more'), {onProgress: p => { if (p.phase === 'nights') throw Error('interrotto'); }})),
    'ripresa': () => a.importSources(card('more')),
    'Polar': () => a.importPolar(data.band.map(file), {zone: 'Europe/Rome', night: NIGHT}),
    'sensore': () => a.importSensor(data.emg.map(file), {night: NIGHT}),
    'scarto': async () => outcome(async () => { const [first] = await a.getPolar(); await a.alignRecording(first.id, {offset: 2000, night: NIGHT}); }),
    'Glasgow': async () => { await a.analyzeGlasgow(() => {}); },
    'nota': () => note('00000000-0000-4000-8000-000000000001', 'Nota.', [new File([bytes(data.photo.data)], data.photo.name, {type: data.photo.type})], 0),
    'nota modificata': async () => { const [found] = await a.getAnnotations(NIGHT); await note(found.id, 'Cambiata.', found.media, found.revision); },
    'seconda nota': () => note('00000000-0000-4000-8000-000000000002', 'Altra.', [], 0),
    'nota rimossa': async () => { const found = (await a.getAnnotations(NIGHT)).find(n => n.text === 'Altra.'); await a.removeAnnotation(found.id, found.revision); },
    'esclusione': () => a.excludeNight('2026-12-21'),
    'ripristino': () => a.restoreNight('2026-12-21'),
    'eliminazione': async () => {
      await a.excludeNight('2026-12-22');
      await a.removeNight('2026-12-22', await a.previewRemoval('2026-12-22'));
    },
    'scheda dopo l\'eliminazione': () => a.importSources(card('more')),
  };

  window.snapshot = async () => {
    const nights = (await a.listNights()).map(n => n.key);
    const out = {
      list: await a.listNights(), excluded: await a.getExcluded(), removed: await a.getRemoved(), noteNights: await a.getNoteNights(),
      sources: await a.getSourceNights(), polar: await a.getPolar(), glasgow: await a.getGlasgow(), notes: await a.getAnnotations(),
      trend: await a.getTrend({}, ['usage', 'apnea', 'hypopnea', 'mean:Press.2s', 'mean:Leak.2s', 'mean:RespRate.2s', 'polar:hr', 'polar:rmssd'], {excludeZeros: true}),
      media: [], nights: {},
    };
    for (const n of out.notes) for (const item of n.media) out.media.push(Array.from(new Uint8Array(await (await a.loadMedia(item)).arrayBuffer())));
    for (const key of nights) {
      const night = await outcome(() => a.getNight(key)), found = out.nights[key] = {night, settings: await outcome(() => a.getSettings(key)), channels: {}};
      if (night.origin == null) continue;
      const labels = [...night.channels.map(c => c.label), 'polar:hr', 'polar:rr', 'polar:rmssd', 'polar:ecg', 'sensor:mV:EMG massetere'];
      const middle = night.origin + 30000;
      found.samples = await outcome(() => a.getSamples(key, labels, middle));
      for (const label of labels) found.channels[label] = await outcome(() => a.getSignalWindow(key, label, night.origin, night.end, 200));
      found.zoom = await outcome(() => a.getSignalWindow(key, 'Flow.40ms', night.origin, night.origin + 10000, 1000));
      found.bins = await outcome(() => a.getGlasgowBins(key, night.origin, night.end, 100));
    }
    // I numeri che JSON non sa scrivere restano distinguibili.
    return JSON.parse(JSON.stringify(out, (_, v) => ArrayBuffer.isView(v) ? Array.from(v, x => Number.isNaN(x) ? 'NaN' : x) : typeof v === 'bigint' ? String(v) : v));
  };
};

// operation è un identificativo casuale di ogni import: è la sola cosa che si ignora.
const stable = seen => JSON.parse(JSON.stringify(seen, (k, v) => k === 'operation' ? undefined : v));

async function story(name) {
  const env = await BACKENDS[name](browser), empty = await BACKENDS[name](browser);
  try {
    const open = async from => {
      const page = await from.context.newPage();
      await page.goto(from.origin + from.blank);
      await page.evaluate(prepare, [from.module, DATA, T0, NIGHT]);
      return page;
    };
    let page = await open(env);
    const found = [], look = async (step, result) => found.push([step, stable({result, ...await page.evaluate(() => window.snapshot())})]);
    for (const step of await page.evaluate(() => Object.keys(window.steps))) await look(step, await page.evaluate(step => window.steps[step](), step));

    await page.close();
    page = await open(env);
    await look('riapertura', null);

    const {zip, recovery} = await page.evaluate(async () => {
      const keys = await M.createKeys(), parts = [];
      await window.archive.backup.create(keys, bytes => { parts.push(new Uint8Array(bytes).slice()); }, {});
      const all = new Uint8Array(await new Blob(parts).arrayBuffer());
      return {recovery: keys.recovery, zip: btoa(Array.from(all, c => String.fromCharCode(c)).join(''))};
    });
    page = await open(empty);
    await page.evaluate(async ([zip, recovery]) => {
      const source = await M.openSource([{path: 'b.zip', file: new File([Uint8Array.from(atob(zip), c => c.charCodeAt(0))], 'b.zip')}]);
      const header = JSON.parse(new TextDecoder().decode(await source.read('archive.json')));
      const master = await M.unlock(header, recovery), [version] = await window.archive.backup.versions(master, source);
      await window.archive.backup.restore(header, master, source, version.name, {});
    }, [zip, recovery]);
    await look('backup e ripristino', null);
    return found;
  } finally { await env.close(); await empty.close(); }
}

test('stessi dati, azioni e recuperi danno risultati equivalenti nei due archivi', {timeout: 180000}, async () => {
  const [web, mac] = [await story('browser'), await story('portatile')];
  assert.deepEqual(web.map(([step]) => step), mac.map(([step]) => step));
  for (const [i, [step, seen]] of web.entries()) assert.deepStrictEqual(mac[i][1], seen, 'diverso dopo: ' + step);
  // La storia ha davvero fatto ciò che dice: non si confrontano due archivi vuoti.
  const after = Object.fromEntries(web);
  assert.equal(after.import.list.length, 3);
  assert.ok(after['import interrotto'].result.errore);
  assert.equal(after.ripresa.list.length, 4);
  assert.equal(after['nota modificata'].notes[0].text, 'Cambiata.');
  assert.deepEqual(after['eliminazione'].removed, ['2026-12-22']);
  assert.equal(after['backup e ripristino'].list.length, after.riapertura.list.length);
});
