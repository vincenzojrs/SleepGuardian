// SPDX-License-Identifier: GPL-3.0-or-later
// La migrazione dalla v1 nei due archivi: pubblicazioni fatte dalla v1 vera, con dati sintetici.
'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const {createHash} = require('node:crypto');
const {DatabaseSync} = require('node:sqlite');
const {chromium} = require('playwright');
const {BACKENDS} = require('./helpers.js');
const {tempDir} = require('../server-helpers.js');
const {therapyFile, stamp} = require('../synthetic/sample-night.js');
const {chunk, summary, start: PHILIPS_START} = require('../synthetic/philips.js');
const {philipsCard, events, flow, DEVICE} = require('../synthetic/philips-card.js');
const {publishV1, backupBrowserV1, folderFiles, NIGHT, DELETED, AFTER, SUMMARY_ONLY} = require('../v1-publication.js');

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
let browser, published, old, philips, browserBackup;

// Due notti negli stessi file: cancellata la prima, della seconda restano solo i derivati.
const next = {start: PHILIPS_START + 86400, id: 43};
const twoNights = () => {
  const card = philipsCard(), second = {'001': summary({on: 0, use: 120, ...next}), '002': events(next), '005': flow(120, next)};
  return card.map(f => {
    const more = second[f.path.split('.').at(-1)];
    return more ? {path: f.path, data: Buffer.concat([Buffer.from(f.data), Buffer.from(more)])} : f;
  });
};
before(async () => {
  browser = await chromium.launch();
  published = await publishV1(browser);
  old = schema1(published.plain);
  browserBackup = await backupBrowserV1(browser);
  philips = (await publishV1(browser, {card: twoNights(), remove: '2024-01-01'})).plain;
}, {timeout: 300000});
after(async () => { await browser?.close(); });

// Lo schema 1 della v1 (database intero) dagli stessi dati, con in più un canale esterno con scarto e deriva.
const CHANNEL = {id: 'emg-1', night: NIGHT, offset: 2, ppm: 500, channel: {label: 'EMG sintetico', unit: 'mV',
  segments: [{start: Date.UTC(2026, 11, 20, 22), dt: 1, values: {__float: [1, 2, null, 4]}}]}};
function schema1(source, {records = [], blobs = []} = {}) {
  const root = path.join(tempDir(), 'schema1'), latest = JSON.parse(fs.readFileSync(path.join(source, 'latest.json')));
  const manifest = JSON.parse(fs.readFileSync(path.join(source, 'versions', latest.id + '.json')));
  fs.cpSync(path.join(source, 'blobs'), path.join(root, 'blobs'), {recursive: true});
  fs.mkdirSync(path.join(root, 'versions'));
  const file = path.join(root, 'versions', latest.id + '.sqlite'), db = new DatabaseSync(file);
  db.exec('CREATE TABLE records (store TEXT NOT NULL, id TEXT NOT NULL, payload BLOB NOT NULL, PRIMARY KEY(store,id))');
  const insert = db.prepare('INSERT INTO records VALUES (?,?,?)');
  for (const [store, rows] of Object.entries(manifest.records))
    for (const [id, content] of Object.entries(rows)) {
      const record = JSON.parse(zlib.inflateSync(fs.readFileSync(path.join(source, 'objects', content))));
      // Valori salvati alterati: il confronto li deve segnalare.
      if (id === NIGHT && store === 'analysis') record.result.overall += 1;
      if (id === 'trend:' + AFTER) Object.values(record.values)[0].all.mean += 1;
      insert.run(store, id, zlib.deflateSync(JSON.stringify(record)));
    }
  insert.run('external', CHANNEL.id, zlib.deflateSync(JSON.stringify(CHANNEL)));
  for (const [store, record] of records) insert.run(store, record.id, zlib.deflateSync(JSON.stringify(record)));
  for (const data of blobs) fs.writeFileSync(path.join(root, 'blobs', sha(data)), data);
  db.close();
  const written = JSON.stringify({id: latest.id, database: sha(fs.readFileSync(file)), blobs: [...manifest.blobs, ...blobs.map(sha)]});
  fs.writeFileSync(path.join(root, 'versions', latest.id + '.json'), written);
  fs.writeFileSync(path.join(root, 'latest.json'), JSON.stringify({id: latest.id}));
  return root;
}
const snapshot = root => folderFiles(root).map(f => f.path + ' ' + sha(f.data));

async function open(env) {
  const page = await env.context.newPage();
  await page.goto(env.origin + env.blank);
  await page.evaluate(async module => {
    window.M = {...await import('/archive/browser.js'), ...await import('/archive/v1.js'), ...await import('/archive/v1-backup.js'), ...await import('/archive/migrate.js')};
    window.archive = await (await import(module)).openArchive();
    const input = document.createElement('input');
    input.type = 'file'; input.id = 'v1'; input.webkitdirectory = true;
    document.body.append(input);
  }, env.module);
  return page;
}
// Come convert, da un file di backup.
async function convertBackup(page, file) {
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.type = 'file'; input.id = 'v1-file';
    document.body.append(input);
  });
  await page.locator('#v1-file').setInputFiles(file);
  return page.evaluate(async () => {
    window.scratch = await M.openArchive('sg-prova-' + crypto.randomUUID());
    window.converted = await M.convert(scratch, await M.readBackup(document.getElementById('v1-file').files[0]));
    return converted.report;
  });
}
// Legge la cartella e la converte nell'archivio di prova: resta in window.converted.
async function convert(page, folder) {
  await page.locator('#v1').setInputFiles(folder);
  return page.evaluate(async () => {
    const files = [...document.getElementById('v1').files].map(file => ({path: file.webkitRelativePath, file}));
    window.scratch = await M.openArchive('sg-prova-' + crypto.randomUUID());
    window.converted = await M.convert(scratch, await M.readPublication(files));
    return converted.report;
  });
}
const migrate = page => page.evaluate(() => archive.migrate(scratch, converted).then(() => 'fatto', e => e.code ?? e.message));

// Ciò che si vede dell'archivio finale.
const look = page => page.evaluate(async NIGHT => {
  const nights = await archive.listNights(), notes = await archive.getAnnotations(NIGHT), media = [];
  for (const note of notes) for (const item of note.media) media.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
    await (await archive.loadMedia(item)).arrayBuffer())), x => x.toString(16).padStart(2, '0')).join(''));
  const start = Date.UTC(2026, 11, 20, 20), end = start + 6 * 3600000;
  const night = await archive.getNight(NIGHT);
  return {nights: nights.map(n => n.key), excluded: await archive.getExcluded(), notes: notes.map(n => [n.title, n.text, n.start]), media: media.sort(),
    usage: nights.map(n => n.usage), missing: night.missing, events: night.events.length, polar: night.polar.length,
    hr: (await archive.getSignalWindow(NIGHT, 'polar:hr', start, end, 1000)).segments.length,
    glasgow: (await archive.getGlasgow()).map(r => [r.key, r.overall]).sort(),
    sensors: night.sensors.map(s => [s.start, s.end])};
}, NIGHT);

for (const [name, backend] of Object.entries(BACKENDS)) {
  test(`${name}: notti, note, esclusioni e Polar come nella v1`, {timeout: 120000}, async () => {
    const before = snapshot(published.compressed);
    let env = await backend(browser);
    try {
      const page = await open(env), report = await convert(page, published.compressed);
      assert.deepEqual(report.unconverted, []);
      assert.deepEqual(report.differences, []);
      assert.deepEqual(report.nights, [NIGHT, AFTER]);
      assert.deepEqual(report.excluded, [SUMMARY_ONLY, DELETED]);
      assert.deepEqual([report.notes, report.attachments, report.polar, report.sensors], [3, 5, 1, 0]);
      assert.equal((await env.dump(page)).sources.length, 0, 'prima della conferma non c\'è niente');
      // Annullato durante la copia: tutto come prima.
      assert.equal(await page.evaluate(async () => {
        const stop = new AbortController();
        return archive.migrate(scratch, converted, {signal: stop.signal, onProgress: () => stop.abort()}).then(() => 'fatto', e => e.name);
      }), 'AbortError');
      assert.deepEqual((await env.dump(page)).sources, []);
      assert.equal(await page.evaluate(() => archive.getRevision()), 0);

      assert.equal(await migrate(page), 'fatto');
      const found = await look(page);
      assert.deepEqual(found.nights, [NIGHT, AFTER]);
      assert.deepEqual(found.excluded, [SUMMARY_ONLY, DELETED]);
      assert.equal(found.notes.length, 3);
      assert.equal(found.media.length, 5);
      assert.deepEqual(found.missing, []);
      assert.equal(found.polar, 1);
      assert.ok(found.hr > 0 && found.events > 0);
      assert.deepEqual(found.glasgow.map(g => g[0]), [NIGHT, AFTER]);
      const {sources} = await env.dump(page);
      for (const source of sources) assert.equal(source.actual, source.sha256, source.path);
      for (const kept of ['V1/analysis.json', 'V1/tombstones.json', 'V1/markers.json', 'V1/external.json'])
        assert.ok(sources.some(s => s.path === kept), kept);
      assert.deepEqual(snapshot(published.compressed), before, 'la cartella della v1 non cambia');
      assert.equal(await migrate(page), 'NOT_EMPTY');
      assert.deepEqual((await env.dump(page)).sources.length, sources.length);
    } finally {
      await env.close();
    }
  });

  test(`${name}: scheda Philips con una notte cancellata`, {timeout: 120000}, async () => {
    const env = await backend(browser);
    try {
      const page = await open(env), report = await convert(page, philips);
      assert.deepEqual([report.unconverted, report.differences, report.nights, report.excluded], [[], [], ['2024-01-02'], ['2024-01-01']]);
      assert.equal(await migrate(page), 'fatto');
      const found = await page.evaluate(async () => {
        const night = await archive.getNight('2024-01-02');
        return {usage: night.usage, events: night.events.length, missing: night.missing, channels: night.channels.map(c => c.label),
          settings: (await archive.getSettings('2024-01-02')).vendor};
      });
      assert.deepEqual([found.missing, found.settings], [[], 'Philips']);
      assert.ok(Math.abs(found.usage - 120 / 3600) < 1e-9 && found.events > 0 && found.channels.includes('PRS1.Flow'), JSON.stringify(found));
    } finally {
      await env.close();
    }
  });

  test(`${name}: schema 1, stessi numeri e canale esterno con scarto e deriva`, {timeout: 120000}, async () => {
    const env = await backend(browser);
    try {
      const page = await open(env), report = await convert(page, old);
      assert.deepEqual([report.unconverted, report.sensors], [[], 1]);
      assert.deepEqual(report.differences.map(d => [d.night, d.what.split(' ')[0]]), [[NIGHT, 'Glasgow'], [AFTER, 'Media']]);
      assert.equal(await migrate(page), 'fatto');
      const {sensors, nights} = await look(page);
      assert.deepEqual(nights, [NIGHT, AFTER]);
      // v1: inizio + scarto, passo 1 s allungato di 500 ppm, quattro campioni.
      const start = Date.UTC(2026, 11, 20, 22) + 2000;
      assert.equal(sensors.length, 1);
      assert.equal(sensors[0][0], start);
      assert.ok(Math.abs(sensors[0][1] - (start + 3 * 1000.5)) < 0.01, String(sensors[0][1] - start));
    } finally {
      await env.close();
    }
  });
}

// Il file si prepara nella prova: il JSON v3 di vecchie v1 ha gli stessi dati di quello del browser, più l'impronta.
const jsonV3 = () => {
  const {format, ...data} = JSON.parse(fs.readFileSync(browserBackup)), file = path.join(tempDir(), 'bpg-backup-v3.json');
  fs.writeFileSync(file, JSON.stringify({format: 'bpg-backup-v3', schema: 3, archiveSchema: 2, data, sha256: sha(JSON.stringify(data))}));
  return file;
};
// La v1 nel browser non tiene l'elenco delle notti cancellate: il riepilogo STR di quelle non torna comunque.
for (const [name, backend] of Object.entries(BACKENDS))
  for (const [format, source, excluded, unverified] of [
    ['ZIP v4', () => published.zip, [SUMMARY_ONLY, DELETED], false],
    ['browser', () => browserBackup, [], true],
    ['JSON v3', jsonV3, [], false],
  ]) {
    test(`${name}: backup ${format}, stessi dati della v1`, {timeout: 120000}, async () => {
      const file = source(), bytes = sha(fs.readFileSync(file)), env = await backend(browser);
      try {
        const page = await open(env), report = await convertBackup(page, file);
        assert.deepEqual([report.unconverted, report.differences, report.nights, report.excluded], [[], [], [NIGHT, AFTER], excluded]);
        assert.deepEqual([report.notes, report.attachments, report.polar, report.unverified], [3, 5, 1, unverified]);
        assert.equal(await migrate(page), 'fatto');
        const found = await look(page);
        assert.deepEqual([found.nights, found.notes.length, found.media.length, found.missing, found.polar], [[NIGHT, AFTER], 3, 5, [], 1]);
        assert.ok(found.hr > 0 && found.events > 0);
        assert.equal(sha(fs.readFileSync(file)), bytes, 'il backup non cambia');
      } finally {
        await env.close();
      }
    });
  }

test('da un backup, il canale esterno con scarto e deriva resta allineato come nella v1', {timeout: 120000}, async () => {
  const data = JSON.parse(fs.readFileSync(browserBackup)), file = path.join(tempDir(), 'canale.json');
  data.external.push(CHANNEL);
  fs.writeFileSync(file, JSON.stringify(data));
  const env = await BACKENDS.browser(browser);
  try {
    const page = await open(env), report = await convertBackup(page, file);
    assert.deepEqual([report.unconverted, report.sensors], [[], 1]);
    assert.equal(await migrate(page), 'fatto');
    const {sensors} = await look(page), start = CHANNEL.channel.segments[0].start + 2000;
    assert.equal(sensors[0][0], start);
    assert.ok(Math.abs(sensors[0][1] - (start + 3 * 1000.5)) < 0.01, String(sensors[0][1] - start));
  } finally {
    await env.close();
  }
});

test('dalla pagina: un file di backup dà l\'anteprima, uno troncato si spiega', {timeout: 120000}, async () => {
  const env = await BACKENDS.browser(browser);
  try {
    const page = await env.context.newPage(), folder = tempDir(), cut = path.join(folder, 'troncato.json');
    fs.writeFileSync(cut, fs.readFileSync(browserBackup).subarray(0, 5000));
    await page.goto(env.origin + '/app/index.html#impostazioni');
    await page.locator('#migrate').waitFor();
    await page.locator('#migrate-backup').setInputFiles(cut);
    await page.locator('#migrate-status', {hasText: 'alterati o incompleti'}).waitFor();
    assert.equal((await env.dump(page)).sources.length, 0);

    await page.locator('#migrate-backup').setInputFiles(browserBackup);
    await page.getByRole('button', {name: 'Conferma la migrazione'}).click();
    await page.getByText('Migrazione completata.').waitFor();
    assert.equal(await page.locator('#nights tbody tr').count(), 2);
  } finally {
    await env.close();
  }
});

for (const [name, backend] of Object.entries(BACKENDS)) {
  test(`${name}: dalla pagina, anteprima, annulla e conferma`, {timeout: 120000}, async () => {
    const env = await backend(browser);
    try {
      const page = await env.context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(env.origin + '/app/index.html#impostazioni');
      const panel = page.locator('#migrate'), confirm = page.getByRole('button', {name: 'Conferma la migrazione'});
      const scratch = () => page.evaluate(async () => (await indexedDB.databases()).filter(d => d.name === 'sleep-guardian-migrazione').length);
      await panel.waitFor();
      await page.locator('#migrate-folder').setInputFiles(published.compressed);
      await confirm.waitFor();
      assert.match(await page.locator('#migrate-report').innerText(), /Notti: 2, dal 20 dicembre 2026 al 22 dicembre 2026\.[\s\S]*Note: 3, con 5 allegati\./);
      await panel.getByRole('button', {name: 'Annulla'}).click();
      await page.getByText('Annullato: niente è cambiato.').first().waitFor();
      assert.equal((await env.dump(page)).sources.length, 0);
      assert.equal(await scratch(), 0);

      await page.locator('#migrate-folder').setInputFiles(published.compressed);
      await confirm.click();
      await page.getByText('Migrazione completata.').waitFor();
      await panel.waitFor({state: 'hidden'});
      assert.equal(await page.locator('#nights tbody tr').count(), 2);
      assert.equal(await scratch(), 0, 'l\'archivio di prova non resta');

      await page.reload();
      await page.locator('nav a[href="#notti"]').click();
      await page.locator('#nights tbody tr').first().waitFor();
      // Il riquadro si guarda nella sua vista: da un'altra sarebbe nascosto comunque.
      await page.locator('nav a[href="#impostazioni"]').click();
      assert.equal(await panel.isHidden(), true);
      assert.deepEqual(errors, []);
    } finally {
      await env.close();
    }
  });
}

test('dalla pagina: una cartella che non è della v1 si spiega e non cambia niente', {timeout: 60000}, async () => {
  const env = await BACKENDS.browser(browser);
  try {
    const page = await env.context.newPage(), folder = tempDir();
    fs.writeFileSync(path.join(folder, 'altro.txt'), 'sintetico');
    await page.goto(env.origin + '/app/index.html#impostazioni');
    // Il riquadro si vede quando ascolta la scelta della cartella.
    await page.locator('#migrate').waitFor();
    await page.locator('#migrate-folder').setInputFiles(folder);
    await page.locator('#migrate-status', {hasText: 'latest.json'}).waitFor();
    assert.equal(await page.locator('#migrate-folder').isEnabled(), true);
    assert.equal((await env.dump(page)).sources.length, 0);
  } finally {
    await env.close();
  }
});

test('ciò che non entra si vede nell\'anteprima e resta conservato', {timeout: 120000}, async () => {
  const broken = Buffer.from('EDF troncato'), attached = Buffer.from('allegato di un canale');
  const channel = (id, night) => ['external', {...CHANNEL, id, night}];
  const folder = schema1(published.plain, {blobs: [broken, attached], records: [
    // Senza logicalPath, come i record più vecchi.
    ['files', {id: sha(broken) + ':rotto.edf', name: 'rotto.edf', path: 'SD/DATALOG/20261220/rotto.edf', imported: 1, blob: {__ref: sha(broken), type: ''}}],
    ['analysis', {id: 'trend:2026-12-25', night: '2026-12-25', values: {}}],
    channel('emg-2', AFTER),
    ['external', {id: 'guasto', night: NIGHT, channel: {label: 'x', segments: []}, note: {__ref: sha(attached), type: ''}}],
    ['markers', {id: 'nota-1', night: NIGHT, time: Date.UTC(2026, 11, 20, 23), title: 'Sintetico', note: '', media: []}],
  ]});
  const env = await BACKENDS.portatile(browser);
  try {
    const page = await open(env), report = await convert(page, folder);
    assert.deepEqual(report.unconverted.map(u => u.what).sort(),
      [`Canale esterno del ${AFTER}`, `Canale esterno del ${NIGHT}`, 'SD/DATALOG/20261220/rotto.edf'].sort());
    assert.equal(report.sensors, 1);
    assert.equal(report.notes, 4);
    assert.ok(report.differences.some(d => d.night === '2026-12-25'), 'la notte persa si vede');
    assert.ok(report.compared > 0);
    assert.equal(await migrate(page), 'fatto');
    const {sources} = await env.dump(page);
    assert.ok(sources.some(s => s.path === 'V1/blobs/' + sha(attached)));
    assert.ok(sources.some(s => s.path === 'V1/files/SD/DATALOG/20261220/rotto.edf'));
  } finally {
    await env.close();
  }
});

test('scheda Philips importata nella v1 da due cartelle diverse', {timeout: 200000}, async () => {
  const changed = philipsCard().map(f => f.path.endsWith('.005') ? {path: f.path, data: flow(180)} : f);
  const {plain} = await publishV1(browser, {card: philipsCard(), folder: DEVICE, again: changed});
  const env = await BACKENDS.browser(browser);
  try {
    const page = await open(env), report = await convert(page, plain);
    assert.deepEqual([report.unconverted, report.differences, report.nights, report.originals], [[], [], ['2024-01-01'], 5]);
    assert.equal(await migrate(page), 'fatto');
  } finally {
    await env.close();
  }
});

// La scheda intera, poi solo la cartella della notte con lo stesso file cresciuto: per la v1 sono due percorsi.
const START = Date.UTC(2026, 11, 20, 22), NAME = `${stamp(START)}_BRP.edf`;
const loose = [
  ['ResMed', 'Flow.40ms', '2026-12-20', 900 * 25,
    [{path: `DATALOG/20261220/${NAME}`, data: therapyFile('BRP', 1, START, 600)}], [{path: NAME, data: therapyFile('BRP', 1, START, 900)}]],
  ['Philips', 'PRS1.Flow', '2024-01-01', 180 * 5,
    philipsCard(), philipsCard().map(f => ({path: f.path.slice(DEVICE.length), data: f.path.endsWith('.005') ? flow(180) : f.data}))],
];
for (const [device, label, night, samples, card, again] of loose) {
  test(`${device}: tra due versioni da cartelle diverse vale l'ultima, come nella v1`, {timeout: 200000}, async () => {
    const {plain} = await publishV1(browser, {card, again});
    const env = await BACKENDS.browser(browser);
    try {
      const page = await open(env), report = await convert(page, plain);
      assert.deepEqual([report.unconverted, report.differences], [[], []]);
      assert.equal(await migrate(page), 'fatto');
      assert.equal(await page.evaluate(async ([night, label]) => (await archive.getNight(night)).stats[label].all.count, [night, label]), samples);
    } finally {
      await env.close();
    }
  });
}

test('un EDF di sola intestazione: l\'anteprima dice che non ha campioni, e il file resta conservato (#105)', async () => {
  const env = await BACKENDS.browser(browser);
  try {
    const page = await open(env);
    const full = therapyFile('PLD', 0, Date.UTC(2026, 11, 20, 23), 600, {'Press.2s': 9});
    const header = Buffer.from(full.subarray(0, Number(Buffer.from(full.subarray(184, 192)).toString())));
    header.write('0       ', 236);
    await page.locator('#v1').setInputFiles(published.folder ?? published.plain);
    const report = await page.evaluate(async data => {
      const files = [...document.getElementById('v1').files].map(file => ({path: file.webkitRelativePath, file}));
      const publication = await M.readPublication(files), read = publication.blob;
      const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
      publication.records.files.push({id: 'vuoto', name: '20261220_230000_PLD.edf', logicalPath: 'DATALOG/20261220/20261220_230000_PLD.edf', imported: Date.now(), blob: {empty: true}});
      publication.blob = ref => ref?.empty ? new Blob([bytes]) : read(ref);
      window.scratch = await M.openArchive('sg-prova-' + crypto.randomUUID());
      return (await M.convert(scratch, publication)).report;
    }, header.toString('base64'));
    const found = report.unconverted.filter(u => u.what.endsWith('20261220_230000_PLD.edf'));
    assert.deepEqual(found.map(u => u.message), ['Il file non ha campioni: contiene solo l\'intestazione.']);
  } finally { await env.close(); }
});
