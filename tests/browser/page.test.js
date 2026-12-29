// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require('playwright');
const {BACKENDS, ORIGIN, newContext} = require('./helpers.js');
const {sampleNight, therapyFile} = require('../synthetic/sample-night.js');
const {philipsCard} = require('../synthetic/philips-card.js');

// La cartella della SD, scritta su disco perché la si sceglie dal campo della pagina.
const card = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-sd-'));
const write = (name, data) => {
  fs.mkdirSync(path.dirname(path.join(card, name)), {recursive: true});
  fs.writeFileSync(path.join(card, name), data);
};
for (const f of sampleNight()) if (f.path.endsWith('.edf')) write(f.path, f.data);
write('DATALOG/20261220/<img src=x>.edf', 'rotto');

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); fs.rmSync(card, {recursive: true, force: true}); });

// Registra cosa legge la pagina: archivi di IndexedDB, byte dei Blob, worker avviati.
const spy = () => {
  window.reads = {stores: [], blobs: 0, workers: 0};
  const transaction = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (stores, ...rest) {
    window.reads.stores.push(...[].concat(stores));
    return transaction.call(this, stores, ...rest);
  };
  for (const method of ['arrayBuffer', 'stream', 'text', 'slice']) {
    const original = Blob.prototype[method];
    Blob.prototype[method] = function (...args) { window.reads.blobs++; return original.apply(this, args); };
  }
  const Original = window.Worker;
  window.Worker = class extends Original { constructor(...args) { super(...args); window.reads.workers++; } };
};

const latest = page => page.locator('#latest-period').textContent();
const go = (page, view) => page.locator(`nav a[href="#${view}"]`).click();
const rows = page => page.locator('#nights tbody tr').evaluateAll(list => list.map(tr => [...tr.cells].map(c => c.textContent)));

for (const name of Object.keys(BACKENDS)) test(`${name}: import dalla cartella, poi riapertura dal solo catalogo`, async () => {
  const env = await BACKENDS[name](browser);
  const {context} = env;
  try {
    let page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(env.origin + '/app/');
    await page.locator('#folder:enabled').setInputFiles(card);
    await go(page, 'notti');
    await page.locator('#nights tbody tr').first().waitFor();
    const first = await rows(page);
    assert.deepEqual(first.map(r => r[0]), ['20 dicembre 2026', '19 dicembre 2026']);
    assert.deepEqual([first[0][1], first[0][3], first[0][4], first[0][5], first[0][6]], ['3 h 00', '4', '6', '7,67', '6']);
    assert.match(first[0][2], /^\d+ segnali$/);
    assert.deepEqual(first[1].slice(1), ['4 h 00', 'solo riepilogo', '-', '-', '-', '-', '-']);
    assert.match(await page.locator('#status').textContent(), /Importate 2 notti nuove/);
    // Il nome del file escluso si vede come testo.
    assert.match(await page.locator('#errors').textContent(), /<IMG SRC=X>\.EDF/);
    assert.equal(await page.locator('#errors img').count(), 0);

    await page.locator('#folder:enabled').setInputFiles(card);
    await page.waitForFunction(() => /Importate 0 notti nuove/.test(document.getElementById('status').textContent));
    assert.deepEqual(await rows(page), first);
    // La scheda con una notte in più.
    const later = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-sd2-'));
    fs.cpSync(card, later, {recursive: true});
    fs.writeFileSync(path.join(later, 'DATALOG/20261220/20261221_220000_PLD.edf'), therapyFile('PLD', 0, Date.UTC(2026, 11, 21, 22), 60));
    await page.locator('#folder:enabled').setInputFiles(later);
    await page.waitForFunction(() => /Importate 1 notti nuove/.test(document.getElementById('status').textContent));
    fs.rmSync(later, {recursive: true, force: true});
    const grown = await rows(page);
    assert.deepEqual(grown.slice(1), first);
    assert.equal(grown[0][0], '21 dicembre 2026');
    // Glasgow finisce di calcolarsi: alla riapertura è già salvato.
    await page.waitForFunction(() => document.getElementById('glasgow-status').textContent === '');
    await page.close();

    // Alla riapertura il server portatile è stato riavviato: i dati vengono dal disco.
    await env.restart?.();
    await context.addInitScript(spy);
    page = await context.newPage();
    const requests = [];
    page.on('request', request => requests.push(request.method() + ' ' + new URL(request.url()).pathname));
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(env.origin + '/app/');
    await go(page, 'notti');
    await page.locator('#nights tbody tr').first().waitFor();
    assert.deepEqual(await rows(page), grown);
    // I riquadri si leggono dopo la tabella: si guarda a pagina pronta.
    await page.locator('#folder:enabled').waitFor({state: 'attached'});
    const reads = await page.evaluate(() => window.reads);
    assert.equal(reads.blobs, 0);
    assert.equal(reads.workers, 0);
    // Oltre ai file dell'app, solo stato, catalogo e risultati salvati: nessun originale.
    assert.deepEqual([...new Set(requests.filter(r => r.includes('/api/')))].sort(),
      name === 'browser' ? ['GET /api/status'] : ['GET /api/annotations', 'GET /api/backup/state', 'GET /api/catalog', 'GET /api/excluded', 'GET /api/folder', 'GET /api/glasgow', 'GET /api/polar', 'GET /api/removed', 'GET /api/status']);
    assert.ok(requests.every(r => r.startsWith('GET ')));
    if (name === 'browser') {
      assert.ok(reads.stores.includes('catalog'));
      assert.deepEqual(reads.stores.filter(s => !['catalog', 'excluded', 'removed', 'meta', 'glasgow', 'polar', 'annotations'].includes(s)), []);
      assert.match(await page.locator('#where').textContent(), /in questo browser/);
    } else {
      assert.deepEqual(reads.stores, []);
      assert.ok((await page.locator('#where').textContent()).includes(fs.realpathSync(env.server.dir)));
    }
    assert.deepEqual(errors, []);
  } finally { await env.close(); }
});

for (const name of Object.keys(BACKENDS)) test(`${name}: escludere una notte dalla sua vista, reimportare la scheda e ripristinarla`, async () => {
  const env = await BACKENDS[name](browser);
  try {
    const page = await env.context.newPage();
    const errors = [], questions = [];
    let answer = false;
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => { questions.push(dialog.message()); return answer ? dialog.accept() : dialog.dismiss(); });
    const status = pattern => page.waitForFunction(source => new RegExp(source).test(document.getElementById('status').textContent), pattern.source);
    const pick = async () => { await page.locator('#folder:enabled').setInputFiles(card); await status(/Importate/); };
    const openLast = async () => {
      await go(page, 'recap');
      await page.locator('#chart').focus();
      await page.keyboard.press('End');
      await page.locator('#open-night').click();
      await page.locator('#night-exclude:enabled').waitFor();
    };
    await page.goto(env.origin + '/app/');
    await pick();
    const first = await rows(page), both = 'Dal 7 dicembre 2026 al 20 dicembre 2026. 2 notti in archivio, escluse quelle tolte.';
    assert.equal(await latest(page), both);
    await go(page, 'impostazioni');
    assert.equal(await page.locator('#excluded').isVisible(), false);

    await openLast();
    await page.locator('#night-exclude').click();
    assert.match(questions[0], /^Escludere la notte del 20 dicembre 2026\?.*reimportando la scheda SD.*restano nell'archivio/);
    // Annullata la conferma non cambia nulla.
    assert.equal(await page.locator('#night').isVisible(), true);

    answer = true;
    await page.locator('#night-exclude').click();
    await status(/Notte del 20 dicembre 2026 esclusa/);
    assert.equal(await page.locator('#night').isVisible(), false);
    assert.deepEqual(await rows(page), first.slice(1));
    assert.equal(await latest(page), 'Dal 6 dicembre 2026 al 19 dicembre 2026. 1 notte in archivio, escluse quelle tolte.');
    assert.equal(await page.locator('#excluded legend').textContent(), 'Notti escluse (1)');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Ripristina');
    // La notte si è chiusa anche nella sua vista.
    await go(page, 'notti');
    assert.equal(await page.locator('#night').isVisible(), false);
    assert.equal(await page.locator('#nights').isVisible(), true);

    await page.reload();
    await go(page, 'impostazioni');
    await page.locator('#excluded:visible').waitFor();
    await pick();
    assert.deepEqual(await rows(page), first.slice(1));
    // Tutte escluse: l'elenco resta raggiungibile.
    await openLast();
    await page.locator('#night-exclude').click();
    await status(/Notte del 19 dicembre 2026 esclusa/);
    await go(page, 'notti');
    assert.equal(await page.locator('#nights').isVisible(), false);
    await go(page, 'recap');
    assert.equal(await page.locator('#latest').isVisible(), false);
    await go(page, 'impostazioni');
    assert.equal(await page.locator('#excluded legend').textContent(), 'Notti escluse (2)');

    await page.getByRole('button', {name: 'Ripristina la notte del 20 dicembre 2026'}).click();
    await status(/Notte del 20 dicembre 2026 ripristinata/);
    assert.deepEqual(await rows(page), first.slice(0, 1));
    await page.getByRole('button', {name: 'Ripristina la notte del 19 dicembre 2026'}).click();
    await status(/Notte del 19 dicembre 2026 ripristinata/);
    assert.deepEqual(await rows(page), first);
    assert.equal(await latest(page), both);
    assert.equal(await page.locator('#excluded').isVisible(), false);

    // La scheda cambia una notte esclusa: l'import lo dice.
    await openLast();
    await page.locator('#night-exclude').click();
    await status(/Notte del 20 dicembre 2026 esclusa/);
    const more = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-sd3-'));
    fs.cpSync(card, more, {recursive: true});
    fs.writeFileSync(path.join(more, 'DATALOG/20261220/20261221_030000_PLD.edf'), therapyFile('PLD', 0, Date.UTC(2026, 11, 21, 3), 60));
    await page.locator('#folder:enabled').setInputFiles(more);
    await status(/aggiornate 0.*1 resta esclusa\./);
    fs.rmSync(more, {recursive: true, force: true});

    // Finché la pagina si avvia i comandi sono spenti.
    if (name === 'portatile') {
      let release;
      const held = new Promise(resolve => { release = resolve; });
      await page.route('**/api/glasgow', async route => { await held; await route.continue(); });
      await page.reload();
      await page.locator('#excluded:visible').waitFor();
      assert.equal(await page.getByRole('button', {name: /Ripristina/}).isDisabled(), true);
      release();
    }
    await page.getByRole('button', {name: 'Ripristina la notte del 20 dicembre 2026'}).click();
    await status(/Notte del 20 dicembre 2026 ripristinata/);

    // Un errore si dice e la notte resta.
    await openLast();
    await page.evaluate(() => { IDBDatabase.prototype.transaction = () => { throw Error('guasto'); }; });
    await env.server?.stop();
    await page.locator('#night-exclude').click();
    await status(/guasto|non risponde/);
    assert.equal(await page.locator('#night').isVisible(), true);
    assert.equal(await page.locator('#night-exclude').isEnabled(), true);
    assert.deepEqual(errors, []);
  } finally { await env.close(); }
});

const VIEWS = ['recap', 'notti', 'note', 'impostazioni'];
const current = page => page.locator('nav [aria-current="page"]').evaluateAll(list => list.map(a => a.getAttribute('href').slice(1)));
const shown = page => page.locator('.view').evaluateAll(list => list.filter(e => !e.hidden).map(e => e.id));
const at = async (page, view) => {
  assert.deepEqual(await current(page), [view]);
  assert.deepEqual(await shown(page), ['view-' + view]);
};
const choose = async (page, button, files) => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator(button).click()]);
  await chooser.setFiles(files);
};
for (const name of Object.keys(BACKENDS)) test(`${name}: eliminare per sempre una notte dalle Impostazioni, da tastiera, e consentire di reimportarla`, async () => {
  const env = await BACKENDS[name](browser);
  try {
    const page = await env.context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(env.origin + '/app/');
    const status = text => page.waitForFunction(t => new RegExp(t).test(document.getElementById('status').textContent), text);
    const focused = () => page.evaluate(() => document.activeElement.textContent);
    await page.locator('#folder:enabled').setInputFiles(card);
    await status('Importate 2 notti nuove');
    await page.evaluate(async () => { const a = await (await import('/archive/open.js')).openArchive(); await a.excludeNight('2026-12-20'); });
    await page.reload();
    await go(page, 'impostazioni');
    const remove = page.getByRole('button', {name: 'Elimina per sempre la notte del 20 dicembre 2026'});

    // Annullare non cambia niente e il fuoco torna dov'era. Il fuoco va sul pulsante solo ad avvio finito.
    await page.locator('#excluded:enabled').waitFor();
    await remove.focus();
    await page.keyboard.press('Enter');
    const panel = page.locator('#removal');
    await panel.waitFor();
    assert.equal(await focused(), 'Annulla');
    const shown = await panel.textContent();
    for (const part of ['20 dicembre 2026', 'file della scheda', 'STR.EDF', 'scheda SD']) assert.ok(shown.includes(part), part + ': ' + shown);
    for (const part of ['cartella sincronizzata', 'backup', 'ZIP']) assert.ok(shown.includes(part), part + ': ' + shown);
    await page.keyboard.press('Enter');
    await panel.waitFor({state: 'hidden'});
    assert.equal(await page.locator('#excluded legend').textContent(), 'Notti escluse (1)');
    assert.equal(await focused(), 'Elimina per sempre');

    await remove.click();
    await panel.getByRole('button', {name: 'Elimina', exact: true}).click();
    await status('Notte del 20 dicembre 2026 eliminata per sempre');
    assert.equal(await page.locator('#excluded').isVisible(), false);
    assert.equal(await page.locator('#removed legend').textContent(), 'Notti eliminate (1)');
    assert.equal(await focused(), 'Consenti di reimportarla');

    await page.locator('#folder:enabled').setInputFiles(card);
    await status('1 eliminata, non reimportata\\.');

    await go(page, 'impostazioni');
    await page.getByRole('button', {name: 'Consenti di reimportare la notte del 20 dicembre 2026'}).click();
    await status('si potrà reimportare');
    assert.equal(await page.locator('#removed').isVisible(), false);
    await page.locator('#folder:enabled').setInputFiles(card);
    await status('Importate 1 notti nuove');

    // Un errore si dice e la notte resta esclusa.
    await page.evaluate(async () => { const a = await (await import('/archive/open.js')).openArchive(); await a.excludeNight('2026-12-20'); });
    await page.reload();
    await go(page, 'impostazioni');
    await remove.click();
    await panel.waitFor();
    await page.evaluate(() => { IDBDatabase.prototype.transaction = () => { throw Error('guasto'); }; });
    await env.server?.stop();
    await panel.getByRole('button', {name: 'Elimina', exact: true}).click();
    await status('guasto|non risponde');
    assert.equal(await page.locator('#excluded legend').textContent(), 'Notti escluse (1)');
    assert.deepEqual(errors, []);
  } finally { await env.close(); }
});

const onApp = async run => {
  const env = await BACKENDS.browser(browser);
  try {
    const page = await env.context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(env.origin + '/app/');
    await page.locator('#welcome:visible').waitFor();
    await run(page, env);
    assert.deepEqual(errors, []);
  } finally { await env.close(); }
};
const imported = async page => {
  await choose(page, '#welcome-import', card);
  await page.waitForFunction(() => /Importate 2 notti nuove/.test(document.getElementById('status').textContent));
  await page.locator('#import:enabled').waitFor();
};

test('le quattro viste si raggiungono da tastiera e la attiva ha aria-current', () => onApp(async page => {
  await imported(page);
  await at(page, 'recap');
  await page.locator('nav a[href="#recap"]').focus();
  for (const view of VIEWS.slice(1)) {
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await at(page, view);
    if (view === 'note') await page.locator('#notes-empty').waitFor();
    if (view === 'note') assert.equal((await page.locator('#view-note').innerText()).trim(), 'Note\n\nNessuna nota. Si scrivono aprendo una notte.');
  }

  // Il menu "Aggiungi altri dati": da tastiera, Esc lo chiude e il fuoco torna al pulsante.
  await page.locator('#add').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#add-menu button:visible').count(), 4);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#add-menu').isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'add');
  for (const input of ['polar-files', 'polar-folder', 'sensor-files', 'sensor-folder']) {
    await page.locator('#add').click();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator(`#add-menu [data-file="${input}"]`).click()]);
    assert.equal(await chooser.element().getAttribute('id'), input);
    assert.equal(await page.locator('#add-menu').isVisible(), false);
  }
}));

test('il tasto indietro e la ricarica tengono la vista e il grafico; la notte aperta resta in Notti', () => onApp(async page => {
  await imported(page);
  // Il grafico ricompare disegnato e sulla stessa notte.
  const picture = () => page.evaluate(async () => {
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
    const canvas = document.querySelector('#chart canvas');
    return [canvas.width, canvas.toDataURL()];
  });
  await page.waitForFunction(() => document.getElementById('glasgow-status').textContent === '');
  await page.locator('#chart').focus();
  await page.keyboard.press('End');
  const before = await picture();
  await page.locator('nav a[href="#notti"]').click();
  await page.emulateMedia({colorScheme: 'dark'});
  await page.emulateMedia({colorScheme: 'light'});
  await page.setViewportSize({width: 1000, height: 700});
  await page.setViewportSize({width: 1280, height: 720});
  await page.locator('nav a[href="#note"]').click();
  await page.goBack();
  await at(page, 'notti');
  await page.goBack();
  await at(page, 'recap');
  assert.deepEqual(await picture(), before);

  // La notte aperta sta in Notti, al posto della tabella; altrove frecce ed Esc non la muovono.
  await page.locator('#open-night').click();
  await at(page, 'notti');
  await page.locator('#night .signal .plot').first().waitFor();
  assert.equal(await page.locator('#nights-list').isVisible(), false);
  await page.locator('#span button[value="600"]').click();
  await page.locator('#later').click();
  const range = await page.locator('#range').textContent();
  await page.locator('nav a[href="#note"]').click();
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowLeft', 'Escape']) await page.keyboard.press(key);
  await page.locator('nav a[href="#notti"]').click();
  assert.equal(await page.locator('#night').isVisible(), true);
  assert.equal(await page.locator('#range').textContent(), range);
  assert.equal(await page.locator('#night-close').textContent(), 'Torna al recap');
  await page.locator('#night-close').click();
  await at(page, 'recap');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'open-night');
  await page.locator('nav a[href="#notti"]').click();
  assert.equal(await page.locator('#nights-list').isVisible(), true);

  await page.locator('nav a[href="#impostazioni"]').click();
  await page.reload();
  await page.locator('#import:enabled').waitFor();
  await at(page, 'impostazioni');
  await page.locator('nav a[href="#recap"]').click();
  await page.locator('#chart canvas').first().waitFor();
  assert.notEqual((await picture())[0], 0);
}));

test('archivio vuoto: la schermata di partenza, poi il Recap', () => onApp(async page => {
  for (const view of ['recap', 'notti', 'note']) {
    await page.locator(`nav a[href="#${view}"]`).click();
    assert.equal(await page.locator('#welcome h2').textContent(), 'Comincia dai dati del ventilatore');
    assert.deepEqual(await shown(page), []);
    assert.equal(await page.locator('#import').isVisible(), false);
    assert.equal(await page.locator('#add').isDisabled(), true);
  }
  await imported(page);
  await at(page, 'recap');
  assert.equal(await page.locator('#welcome').isVisible(), false);
  assert.equal(await page.locator('#import').isVisible(), true);
  assert.equal(await page.locator('#add').isEnabled(), true);
  assert.equal(await page.locator('#latest').isVisible(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'import');
}));

test('backup, sincronizzazione, migrazione e notti escluse stanno in Impostazioni', () => onApp(async page => {
  await page.locator('nav a[href="#impostazioni"]').click();
  await at(page, 'impostazioni');
  assert.equal(await page.locator('#welcome').isVisible(), false);
  for (const id of ['sync', 'migrate', 'backup-zip']) assert.equal(await page.locator('#' + id).isVisible(), true, id);
  await page.locator('nav a[href="#recap"]').click();
  await imported(page);
  await page.locator('nav a[href="#impostazioni"]').click();
  assert.equal(await page.getByRole('button', {name: 'Crea backup'}).isVisible(), true);

  // L'avviso sta nel Recap, il backup che avvia si vede in Impostazioni.
  await page.locator('nav a[href="#recap"]').click();
  await page.locator('#backup-reminder button').click();
  await at(page, 'impostazioni');
  await page.locator('#backup-recovery:visible').waitFor();

  // Tutte le notti escluse: non è un archivio vuoto, e si dice dove ripristinarle.
  page.on('dialog', dialog => dialog.accept());
  for (const left of [1, 0]) {
    await page.locator('nav a[href="#recap"]').click();
    await page.locator('#chart').focus();
    await page.keyboard.press('End');
    await page.locator('#open-night').click();
    await page.locator('#night-exclude:enabled').click();
    await page.waitForFunction(n => document.querySelectorAll('#nights tbody tr').length === n && !document.getElementById('excluded').disabled, left);
    await at(page, 'impostazioni');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Ripristina');
  }
  await page.locator('nav a[href="#recap"]').click();
  assert.equal(await page.locator('#welcome').isVisible(), false);
  assert.equal(await page.locator('#all-excluded').isVisible(), true);
  await page.locator('nav a[href="#impostazioni"]').click();
  for (const key of ['20 dicembre 2026', '19 dicembre 2026']) {
    await page.getByRole('button', {name: 'Ripristina la notte del ' + key}).click();
    await page.waitForFunction(k => new RegExp(`Notte del ${k} ripristinata`).test(document.getElementById('status').textContent), key);
  }
  await at(page, 'impostazioni');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'import');
}));

test('l\'esito di un import si legge anche lanciandolo da un\'altra vista', () => onApp(async page => {
  await imported(page);
  await page.locator('nav a[href="#note"]').click();
  await choose(page, '#import', card);
  await page.locator('#status:visible').filter({hasText: 'Importate 0 notti nuove'}).waitFor();
  assert.equal(await page.locator('#errors').isVisible(), true);
  await at(page, 'note');
}));

test('le anteprime Polar e sensore hanno l\'aspetto delle altre schede', () => onApp(async page => {
  const look = id => page.locator('#' + id).evaluate(e => {
    const {backgroundColor, borderRadius, boxShadow, paddingLeft} = getComputedStyle(e);
    return {backgroundColor, borderRadius, boxShadow, paddingLeft};
  });
  const card = await look('backup');
  for (const id of ['polar-preview', 'sensor-preview']) assert.deepEqual(await look(id), card, id);
}));

test('il doppio clic su "Fai il backup ora" non preme nulla in Impostazioni, e il fuoco va al riquadro Backup', async () => {
  // Il server sul Mac: in Impostazioni c'è "Scegli la cartella", che il secondo clic potrebbe premere.
  const env = await BACKENDS.portatile(browser);
  try {
    const page = await env.context.newPage();
    await page.goto(env.origin + '/app/');
    await choose(page, '#welcome-import', card);
    await page.locator('#import:enabled').waitFor();
    // Un tentativo fallito con un messaggio lungo: l'avviso va su più righe e il pulsante scende.
    await page.evaluate(async () => {
      const found = await (await import('/archive/open.js')).openArchive();
      await found.backend.saveBackupState({last: {at: new Date().toISOString(), outcome: 'error', message: 'Il disco non risponde. '.repeat(12)}});
    });
    await page.reload();
    await page.locator('#backup-reminder:visible').filter({hasText: 'non riuscito'}).waitFor();
    await page.evaluate(() => {
      window.clicks = [];
      document.addEventListener('click', e => window.clicks.push(e.detail));
    });
    await page.locator('#backup-reminder button').dblclick();
    await at(page, 'impostazioni');
    assert.deepEqual(await page.evaluate(() => window.clicks), [1]);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'backup');
    assert.ok(await page.locator('#backup').evaluate(e => { const {top} = e.getBoundingClientRect(); return top >= 0 && top < innerHeight; }));
    // Un clic dopo vale di nuovo.
    await page.locator('nav a[href="#recap"]').click();
    assert.deepEqual(await page.evaluate(() => window.clicks), [1, 1]);
  } finally { await env.close(); }
});

test('un primo import non riuscito lascia il fuoco sul pulsante della schermata di partenza', () => onApp(async page => {
  const junk = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-no-'));
  try {
    fs.writeFileSync(path.join(junk, 'appunti.txt'), 'niente');
    await choose(page, '#welcome-import', junk);
    await page.waitForFunction(() => { const s = document.getElementById('status').textContent; return s && !s.startsWith('Import in corso'); });
    // La schermata di errore prende il posto di quella di partenza; chiudendola il fuoco torna al suo pulsante.
    await page.getByRole('button', {name: 'Torna al recap'}).click();
    assert.equal(await page.locator('#welcome').isVisible(), true);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'welcome-import');
  } finally { fs.rmSync(junk, {recursive: true, force: true}); }
}));

test('escludendo una notte, chi intanto ha cambiato vista ci resta', () => onApp(async page => {
  await imported(page);
  page.on('dialog', dialog => dialog.accept());
  await page.locator('#chart').focus();
  await page.keyboard.press('End');
  await page.locator('#open-night').click();
  await page.locator('#night-exclude:enabled').waitFor();
  // Il cambio di vista arriva mentre l'esclusione è ancora in corso.
  await page.evaluate(() => {
    document.getElementById('night-exclude').click();
    document.querySelector('nav a[href="#note"]').click();
  });
  await page.waitForFunction(() => /esclusa/.test(document.getElementById('status').textContent));
  await page.locator('#import:enabled').waitFor();
  await at(page, 'note');
}));

test('componenti comuni: selettore da tastiera, pulsanti a icona, schede mai annidate, niente scorrimento a 390 px', async () => {
  const env = await BACKENDS.browser(browser);
  try {
    const page = await env.context.newPage();
    await page.goto(env.origin + '/app/');
    await page.locator('#welcome-import:enabled').waitFor();
    assert.equal(await page.locator('.ap-scheda .ap-scheda').count(), 0);
    assert.equal(await page.locator('button:not(.ap-btn):not(.ap-selettore button):not(.ap-menu button)').count(), 0);
    // Il selettore si usa da tastiera e dice la scelta.
    const span = page.locator('#period-span');
    assert.equal(await span.getAttribute('aria-label'), 'Periodo');
    await span.evaluate(e => { for (let at = e; at; at = at.parentElement) at.hidden = false; });
    await span.getByRole('button', {name: '1 anno'}).focus();
    await page.keyboard.press('Enter');
    assert.deepEqual(await span.locator('button').evaluateAll(list => list.map(b => b.ariaPressed)), ['false', 'false', 'true']);
    for (const id of ['event-previous', 'event-next', 'night-previous', 'night-next']) {
      assert.ok(await page.locator('#' + id).getAttribute('aria-label'), id);
      assert.equal(await page.locator('#' + id).evaluate(b => getComputedStyle(b).width + ' ' + getComputedStyle(b).minHeight), '36px 36px', id);
    }
    await page.setViewportSize({width: 390, height: 800});
    // Su schermo stretto restano alti 44px.
    assert.equal(await page.locator('#event-next').evaluate(b => getComputedStyle(b).width + ' ' + getComputedStyle(b).minHeight), '44px 44px');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390));
    // Un campo file disattivato si distingue.
    const look = () => page.locator('#migrate-folder').evaluate(e => { const s = getComputedStyle(e, '::file-selector-button'); e.disabled = !e.disabled; return s.backgroundColor + s.cursor; });
    assert.notEqual(await look(), await look());
  } finally { await env.close(); }
});

test('un import non riuscito dice perché, che cosa è rimasto intatto e che cosa fare (SG-65)', async () => {
  const env = await BACKENDS.browser(browser), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-errore-'));
  try {
    const page = await env.context.newPage();
    await page.goto(env.origin + '/app/');
    await page.locator('#folder:enabled').waitFor({state: 'attached'});
    const choose = async (name, files) => {
      for (const f of files) {
        fs.mkdirSync(path.dirname(path.join(dir, name, f.path)), {recursive: true});
        fs.writeFileSync(path.join(dir, name, f.path), f.data);
      }
      await page.locator('#folder').setInputFiles(path.join(dir, name));
    };
    const screen = page.locator('#import-failed');
    await choose('vuota', [{path: 'note.txt', data: 'niente'}]);
    await screen.waitFor();
    assert.equal(await screen.locator('h2').textContent(), 'Import non riuscito: nessuna notte leggibile');
    assert.equal(await screen.locator('.intact').textContent(), 'L\'archivio era vuoto: di questo import non è rimasto niente a metà.');
    assert.ok(await screen.locator('li').count() > 0);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'import-failed-title');
    await screen.getByRole('button', {name: 'Torna al recap'}).click();
    assert.ok(await screen.isHidden());

    await choose('resmed', sampleNight());
    await page.locator('#nights tbody tr').first().waitFor({state: 'attached'});
    await page.locator('#folder:enabled').waitFor({state: 'attached'});
    await choose('philips', philipsCard());
    await screen.waitFor();
    assert.equal(await screen.locator('h2').textContent(), 'Import non riuscito: la cartella è di un altro apparecchio');
    assert.match(await screen.locator('.intact').textContent(), /^Le 2 notti che avevi già sono intatte\./);
    assert.ok(await page.locator('#view-recap').isHidden());
    assert.ok(await page.locator('#progress').isHidden());
    await screen.getByRole('button', {name: 'Torna al recap'}).click();
    assert.ok(await page.locator('#view-recap').isVisible());
  } finally { fs.rmSync(dir, {recursive: true, force: true}); await env.close(); }
});

test('Notti, Note e Impostazioni: la tabella apre una notte e dice note ed escluse, le note stanno tutte insieme', () => onApp(async page => {
  await imported(page);
  await page.locator('#folder:enabled').waitFor({state: 'attached'});
  let answer = true;
  page.on('dialog', dialog => answer ? dialog.accept() : dialog.dismiss());
  const nights = page.locator('#nights tbody tr');
  await go(page, 'note');
  await page.locator('#notes-empty').waitFor();
  assert.equal(await page.locator('#notes-empty').textContent(), 'Nessuna nota. Si scrivono aprendo una notte.');

  // Dalla tabella si apre la notte, e lì si scrive una nota.
  await go(page, 'notti');
  await nights.first().getByRole('button').click();
  await page.locator('#note-add').click();
  await page.locator('#note-title').fill('Soffio dalla maschera');
  await page.locator('#note-text').fill('Ho sentito un soffio. '.repeat(20));
  await page.locator('#note-save').click();
  await page.locator('#note-list li').waitFor();
  // Si torna da dove si è venuti: la tabella, con il fuoco sulla notte aperta.
  const close = page.locator('#night-close');
  assert.equal(await close.textContent(), 'Torna alle notti');
  await close.click();
  await at(page, 'notti');
  assert.equal(await page.locator('#nights-list').isVisible(), true);
  assert.equal(await page.evaluate(() => document.activeElement.closest('#nights tr')?.rowIndex), 1);
  // Anche la voce Notti riporta alla tabella, senza perdere una nota non salvata.
  await nights.first().getByRole('button').click();
  await page.locator('#note-add').click();
  await page.locator('#note-title').fill('Da non perdere');
  answer = false;
  await go(page, 'notti');
  assert.equal(await page.locator('#night').isVisible(), true);
  assert.equal(await close.textContent(), 'Torna alle notti');
  answer = true;
  await page.locator('#note-cancel').click();
  // Cmd o Ctrl+clic apre una scheda, il doppio clic da un'altra vista non chiude la notte.
  const link = page.locator('nav a[href="#notti"]');
  await link.click({modifiers: ['ControlOrMeta']});
  assert.equal(await page.locator('#night').isVisible(), true);
  await go(page, 'note');
  await link.dblclick();
  assert.equal(await page.locator('#night').isVisible(), true);
  // Sotto la pagina di un sensore la voce chiude quella, non la notte.
  await page.locator('#sensor-files').setInputFiles({name: 'sensore.csv', mimeType: 'text/csv', buffer: Buffer.from('timestamp_unix_ns,value\n1,1\n')});
  await page.locator('#sensor-preview').waitFor();
  assert.equal(await page.locator('#night').isVisible(), false);
  await go(page, 'notti');
  assert.equal(await page.locator('#night').isVisible(), true);
  await page.locator('#sensor-cancel').click();
  await go(page, 'notti');
  assert.equal(await page.locator('#nights-list').isVisible(), true);
  assert.equal(await page.locator('#night').isVisible(), false);
  await go(page, 'note');
  const note = page.locator('#all-notes li');
  await note.waitFor();
  assert.match(await note.textContent(), /2026.*Soffio dalla maschera.*Ho sentito un soffio.*…/);
  await note.getByRole('button', {name: 'Apri la notte'}).click();
  await page.locator('#night-title').waitFor();
  assert.ok(await page.locator('#view-notti').isVisible());

  assert.equal(await close.textContent(), 'Torna alle note');
  await close.click();
  await at(page, 'note');
  await go(page, 'notti');
  await page.locator('#nights tbody tr', {hasText: '1 nota'}).waitFor();
  const count = await nights.count();
  await nights.first().getByRole('button').click();
  await page.locator('#night-exclude').click();
  await page.locator('#excluded button').first().waitFor();
  await go(page, 'notti');
  assert.equal(await nights.count(), count - 1);
  assert.match(await page.locator('#nights-excluded').textContent(), /^Notti escluse: .+2026\. Si ripristinano da Impostazioni\.$/);
  // Impostazioni: i pannelli in quest'ordine.
  assert.deepEqual(await page.locator('#view-impostazioni > fieldset').evaluateAll(list => list.map(f => f.id)), ['backup', 'sync', 'migrate', 'excluded', 'removed']);
}));

test('import non riuscito: il collegamento caduto dopo il salvataggio non dice che è fallito, e le escluse contano', async () => {
  const env = await BACKENDS.portatile(browser), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-caduto-'));
  try {
    const page = await env.context.newPage();
    page.on('dialog', dialog => dialog.accept());
    await page.goto(env.origin + '/app/');
    await page.locator('#folder:enabled').waitFor({state: 'attached'});
    const choose = async (name, files) => {
      for (const f of files) {
        fs.mkdirSync(path.dirname(path.join(dir, name, f.path)), {recursive: true});
        fs.writeFileSync(path.join(dir, name, f.path), f.data);
      }
      await page.locator('#folder').setInputFiles(path.join(dir, name));
      await page.locator('#import-failed, #nights tbody tr').first().waitFor({state: 'attached'});
    };
    const screen = page.locator('#import-failed');
    await env.context.route('**/api/import/**/commit', async route => { await route.fetch(); await route.abort(); });
    await choose('resmed', sampleNight());
    await screen.waitFor();
    assert.equal(await screen.locator('h2').textContent(), 'Import interrotto: il server non risponde');
    assert.match(await screen.locator('.intact').textContent(), /^Non si sa se l'import è passato/);
    await env.context.unroute('**/api/import/**/commit');

    await page.reload();
    await page.locator('#folder:enabled').waitFor({state: 'attached'});
    await page.evaluate(async () => {
      const archive = await (await import('/archive/open.js')).openArchive();
      for (const {key} of await archive.listNights()) await archive.excludeNight(key);
    });
    await page.reload();
    await page.locator('#folder:enabled').waitFor({state: 'attached'});
    await choose('philips', philipsCard());
    await screen.waitFor();
    assert.match(await screen.locator('.intact').textContent(), /^Le 2 notti che avevi già sono intatte/);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); await env.close(); }
});

test('la pagina Note legge tutte le note con una richiesta sola', async () => {
  const env = await BACKENDS.portatile(browser);
  try {
    const page = await env.context.newPage();
    await page.goto(env.origin + env.blank);
    await page.evaluate(async files => {
      const archive = await (await import('/archive/open.js')).openArchive();
      await archive.importSources(files.map(({path, data}) => ({path, file: new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], path.split('/').at(-1))})));
      for (const {key} of await archive.listNights()) {
        const at = Date.parse(key + 'T23:00:00Z');
        await archive.saveAnnotation({id: crypto.randomUUID(), night: key, start: at, end: at, title: key, text: '', media: []}, 0);
      }
    }, sampleNight().map(f => ({path: f.path, data: Buffer.from(f.data).toString('base64')})));
    await page.goto(env.origin + '/app/');
    await page.locator('#folder:enabled').waitFor({state: 'attached'});
    await page.waitForTimeout(500);
    const requests = [];
    page.on('request', request => { if (request.url().includes('/api/annotations')) requests.push(request.url()); });
    await go(page, 'note');
    await page.locator('#all-notes li').nth(1).waitFor();
    assert.equal(requests.length, 1, requests.join(' '));
  } finally { await env.close(); }
});

test('su uno schermo largo al tocco il menu "Aggiungi altri dati" non copre il suo pulsante', async () => {
  const context = await newContext(browser, {viewport: {width: 1024, height: 768}, hasTouch: true, isMobile: true});
  try {
    const page = await context.newPage();
    await page.goto(ORIGIN + '/app/');
    await page.locator('#folder:enabled').setInputFiles(card);
    await page.locator('#add:enabled').tap();
    await page.locator('#add-menu button').first().waitFor();
    // La posizione arriva con l'evento toggle, al fotogramma dopo.
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const button = await page.locator('#add').boundingBox(), menu = await page.locator('#add-menu').boundingBox();
    assert.equal(button.height, 44);
    assert.ok(menu.y >= button.y + button.height || menu.y + menu.height <= button.y, JSON.stringify({button, menu}));
  } finally { await context.close(); }
});
