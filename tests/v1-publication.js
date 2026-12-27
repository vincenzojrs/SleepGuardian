// SPDX-License-Identifier: GPL-3.0-or-later
// Pubblicazioni autentiche della v1: la sua app vera (tag v1-portable), guidata da Chromium, con dati sintetici.
'use strict';
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {extractV1} = require('../tools/v1.js');
const {tempDir} = require('./server-helpers.js');
const {sampleNight, therapyFile, stamp} = require('./synthetic/sample-night.js');
const {writePolar} = require('./synthetic/polar.js');
const {markers} = require('./synthetic/media.js');

const T0 = Date.UTC(2026, 11, 20, 22), NIGHT = '2026-12-20', SUMMARY_ONLY = '2026-12-19';
// Un'ora a cavallo del mezzogiorno: la notte del 21 e quella del 22 condividono il file.
const NOON = Date.UTC(2026, 11, 22, 11, 30), DELETED = '2026-12-21', AFTER = '2026-12-22';

const sdFiles = () => [
  ...sampleNight().filter(f => f.path.endsWith('.edf')),
  {path: `DATALOG/20261222/${stamp(NOON)}_BRP.edf`, data: therapyFile('BRP', 1, NOON, 3600)},
];
const bandFiles = () => writePolar({night: 0, start: T0 - 3600000, fragments: 2, fragmentSeconds: 60, timeZone: 'Europe/Rome'});

const freePort = () => new Promise(resolve => {
  const server = net.createServer().listen(0, '127.0.0.1', () => { const {port} = server.address(); server.close(() => resolve(port)); });
});
const write = (folder, files) => {
  for (const file of files) {
    const target = path.join(folder, file.path);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.writeFileSync(target, file.data);
  }
  return folder;
};

// -> {plain, compressed}: la cartella condivisa prima (schema 2) e dopo la compressione dell'ECG (schema 3).
// Con card: quella scheda soltanto, scegliendo la sua cartella folder; poi la scheda again, se c'è, dalla radice,
// e cancella la notte remove, se c'è; -> {plain}.
async function publishV1(browser, {card, folder = '', again, remove} = {}) {
  const app = extractV1(), work = tempDir(), shared = path.join(work, 'shared'), port = await freePort(), url = `http://127.0.0.1:${port}`;
  const server = spawn(process.env.SG_PYTHON || 'python3', ['server.py', '--port', String(port), '--data-dir', path.join(work, 'local'),
    '--shared-dir', shared], {cwd: app, stdio: ['ignore', 'ignore', 'inherit']});
  const context = await browser.newContext();
  try {
    for (let i = 0; ; i++) {
      if (await fetch(url + '/api/mode').then(r => r.ok, () => false)) break;
      if (i > 100) throw Error('Il server della v1 non parte');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const page = await context.newPage(), errors = [];
    page.on('dialog', dialog => dialog.accept());
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    await page.waitForFunction(() => /Ready|No saved data/.test(document.getElementById('status').textContent));
    await page.click('#confirmSync');
    await page.waitForFunction(() => Portable.writable);
    // Fermo quando import, analisi e pubblicazione sono conclusi.
    const idle = async () => {
      await page.waitForTimeout(1000);
      await page.waitForFunction(() => !busy && !Portable.analysisBusy && !Portable.summaryBusy && !Portable.saving
        && !Portable.writing && !Portable.state.dirty && !Portable.state.pending && !Portable.state.operation, null, {polling: 250, timeout: 60000});
    };

    const read = async chosen => {
      await page.evaluate(() => { document.getElementById('status').textContent = ''; });
      await page.locator('#folder').setInputFiles(chosen);
      await page.waitForFunction(() => !busy && /visible nights|paused/.test(document.getElementById('status').textContent));
      await idle();
    };
    await read(path.join(write(path.join(work, 'sd'), card ?? sdFiles()), folder));
    const erase = async key => {
      await page.evaluate(key => askDeleteNight(key), key);
      await page.click('#deleteNightConfirm');
      await page.locator('#deleteNightDialog').waitFor({state: 'hidden'});
      await idle();
    };
    if (card) {
      if (again) await read(write(path.join(work, 'sd2'), again));
      if (remove) await erase(remove);
      if (errors.length) throw Error(errors.join('\n'));
      return {plain: shared};
    }

    await page.evaluate(key => openNight(key), NIGHT);
    await page.locator('#polarFolder').setInputFiles(write(path.join(work, 'band'), bandFiles()));
    await page.waitForFunction(() => !busy && /imported|failed|loaded/.test(document.getElementById('polarStatus').textContent));
    await idle();

    for (const marker of markers().slice(0, 3)) {
      await page.evaluate(time => editMarker(time), marker.time);
      await page.fill('#markerTitle', marker.title);
      await page.fill('#markerNote', marker.note);
      await page.locator('#markerMedia').setInputFiles(marker.media.map(a => ({name: a.name, mimeType: a.type, buffer: a.data})));
      await page.click('#markerForm button[type=submit]');
      await page.locator('#markerDialog').waitFor({state: 'hidden'});
    }
    await idle();

    for (const key of [DELETED, SUMMARY_ONLY]) await erase(key);
    const plain = path.join(work, 'plain');
    fs.cpSync(shared, plain, {recursive: true});

    await page.click('#archiveBtn');
    await page.evaluate(() => document.getElementById('compressPolar').click());
    await page.waitForFunction(() => /Compressed and verified|failed/.test(document.getElementById('archiveMessage').textContent), null, {timeout: 60000});
    await idle();
    const zip = await exported(page, path.join(work, 'backup.bpg.zip'));
    if (errors.length) throw Error(errors.join('\n'));
    return {plain, compressed: shared, zip};
  } finally {
    await context.close();
    server.kill();
    fs.rmSync(app, {recursive: true, force: true});
  }
}

// Il file che la v1 offre nella finestra di esportazione.
async function exported(page, target) {
  await page.click('#archiveBtn');
  await page.click('#backup');
  await page.locator('#exportDialog').waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#exportSave')]);
  await download.saveAs(target);
  return target;
}

// La v1 nel browser (tag v1-browser), aperta da file. -> il suo backup "pap-local-v2": stessi dati di publishV1, senza compressione.
const BROWSER_REF = 'd525b2f3a24c237bdbd5ac496a96a7a44322451c';
async function backupBrowserV1(browser) {
  const app = extractV1([], BROWSER_REF), work = tempDir();
  const context = await browser.newContext();
  try {
    const page = await context.newPage(), errors = [];
    page.on('dialog', dialog => dialog.accept());
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(pathToFileURL(path.join(app, 'web/index.html')).href);
    const ready = () => page.waitForFunction(() => !busy && /Ready|No saved data|visible nights|imported|loaded|deleted|added|saved/i.test(document.getElementById('status').textContent));
    await ready();
    await page.locator('#folder').setInputFiles(write(path.join(work, 'sd'), sdFiles()));
    await page.waitForFunction(() => !busy && /visible nights|paused/.test(document.getElementById('status').textContent));
    await page.evaluate(key => openNight(key), NIGHT);
    await page.locator('#polarFolder').setInputFiles(write(path.join(work, 'band'), bandFiles()));
    await page.waitForFunction(() => !busy && /imported|failed|loaded/.test(document.getElementById('polarStatus').textContent));
    for (const marker of markers().slice(0, 3)) {
      await page.evaluate(time => editMarker(time), marker.time);
      await page.fill('#markerTitle', marker.title);
      await page.fill('#markerNote', marker.note);
      await page.locator('#markerMedia').setInputFiles(marker.media.map(a => ({name: a.name, mimeType: a.type, buffer: a.data})));
      await page.click('#markerForm button[type=submit]');
      await page.locator('#markerDialog').waitFor({state: 'hidden'});
    }
    for (const key of [DELETED, SUMMARY_ONLY]) {
      await page.evaluate(key => askDeleteNight(key), key);
      await page.click('#deleteNightConfirm');
      await page.locator('#deleteNightDialog').waitFor({state: 'hidden'});
    }
    const file = await exported(page, path.join(work, 'pap-backup.json'));
    if (errors.length) throw Error(errors.join('\n'));
    return file;
  } finally {
    await context.close();
    fs.rmSync(app, {recursive: true, force: true});
  }
}

// I file di una cartella come li vede la scelta del browser: [{path, data}].
function folderFiles(root) {
  return fs.readdirSync(root, {recursive: true, withFileTypes: true}).filter(e => e.isFile())
    .map(e => path.join(e.parentPath, e.name)).sort()
    .map(file => ({path: 'shared/' + path.relative(root, file).split(path.sep).join('/'), data: fs.readFileSync(file)}));
}

module.exports = {publishV1, backupBrowserV1, folderFiles, sdFiles, bandFiles, T0, NOON, NIGHT, SUMMARY_ONLY, DELETED, AFTER};
