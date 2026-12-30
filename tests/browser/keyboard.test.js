// SPDX-License-Identifier: GPL-3.0-or-later
// Tutta l'app, dall'inizio alla fine, con la sola tastiera (SG-44).
'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const {ORIGIN, newContext, settle, trackNight} = require('./helpers.js');
const {startServer, tempDir, PICKER} = require('../server-helpers.js');
const {sampleNight} = require('../synthetic/sample-night.js');
const {writePolar} = require('../synthetic/polar.js');
const {writeRegular} = require('../synthetic/sensor.js');

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const T0 = Date.UTC(2026, 11, 20, 22);
const folder = files => {
  const dir = fs.realpathSync(tempDir());
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(dir, f.path)), {recursive: true});
    fs.writeFileSync(path.join(dir, f.path), f.data);
  }
  return dir;
};
const listed = (files) => { const dir = folder(files); return files.map(f => path.join(dir, f.path)); };

const ENVS = {
  browser: async () => {
    const context = await newContext(browser, {acceptDownloads: true});
    return {context, origin: ORIGIN, choose() {}, close: () => context.close()};
  },
  portatile: async () => {
    const pick = path.join(tempDir(), 'scelta');
    fs.writeFileSync(pick, '');
    const server = await startServer({wrapper: PICKER, env: {SG_PICK: pick}});
    const context = await browser.newContext({acceptDownloads: true});
    return {context, origin: server.origin, choose: () => fs.writeFileSync(pick, fs.realpathSync(tempDir())),
      close: async () => { await context.close(); await server.stop(); }};
  },
};

for (const name of Object.keys(ENVS)) test(`${name}: import, lettura, note, collegamenti, esclusione, eliminazione e backup senza mouse`, {timeout: 180000}, async () => {
  const env = await ENVS[name]();
  try {
    await env.context.addInitScript(trackNight);
    // "Salva con nome" non si può pilotare: si scarica dal browser.
    await env.context.addInitScript(() => { delete window.showSaveFilePicker; });
    const page = await env.context.newPage(), errors = [];
    page.setDefaultTimeout(20000);
    await page.setViewportSize({width: 1200, height: 900});
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    // Ascoltata da subito: chiesta insieme al primo Invio, la finestra dei file poteva non arrivare (visto in CI).
    page.on('filechooser', () => {});
    await page.goto(env.origin + '/app/');
    await page.locator('#folder:enabled').waitFor({state: 'attached'});

    // Il comando si raggiunge con Tab. Chi ci arriva ha il fuoco, e si vede.
    const tabTo = async (selector, options) => {
      const target = page.locator(selector, options).first();
      await target.waitFor();
      for (let i = 0; i < 250; i++) {
        if (await target.evaluate(e => e === document.activeElement)) return target;
        await page.keyboard.press('Tab');
      }
      assert.fail('Con Tab non si raggiunge ' + selector + (options ? ' ' + options.hasText : ''));
    };
    // Dopo ogni azione il fuoco resta su qualcosa.
    const kept = async what => {
      await settle(page);
      await page.waitForFunction(() => document.activeElement !== document.body, null, {timeout: 3000})
        .catch(() => assert.fail('Fuoco perso dopo: ' + what));
    };
    const press = async (selector, key = 'Enter', options) => {
      await tabTo(selector, options);
      await page.keyboard.press(key);
      await kept(selector + (options ? ' ' + options.hasText : ''));
    };
    const key = async (k, times = 1) => { for (let i = 0; i < times; i++) await page.keyboard.press(k); await settle(page); };
    const text = id => page.locator('#' + id).textContent();
    const says = (selector, pattern) => page.locator(selector, {hasText: pattern}).first().waitFor();
    const choose = async (selector, files, options) => {
      await tabTo(selector, options);
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')]);
      await chooser.setFiles(files);
    };

    const named = async view => assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('canvas, button, input, select, textarea, [tabindex="0"]')]
      .filter(e => e.getClientRects().length && !e.closest('[aria-hidden="true"], [role="slider"] > *'))
      .filter(e => !(e.ariaLabel || e.textContent.trim() || e.labels?.length || e.closest('[role="img"][aria-label]') || e.getAttribute('aria-labelledby') || e.title))
      .map(e => `${e.tagName} ${e.id} ${e.className} in ${e.parentElement.id || e.parentElement.className}`)), [], `senza nome in ${view}`);

    // Import dalla schermata di partenza.
    await choose('#welcome-import', folder(sampleNight().filter(f => f.path.endsWith('.edf'))));
    await says('#status', /Importate 2 notti nuove/);
    await kept('import');

    // Recap: le frecce sul grafico, il calendario.
    await tabTo('#chart');
    await key('ArrowLeft', 2);
    assert.match(await text('readout'), /19 dic/);
    await key('ArrowRight');
    await press('#trend button', 'Enter', {hasText: 'Calendario'});
    await tabTo('#calendar button[data-night][tabindex="0"]');
    await key('ArrowLeft');
    await key('ArrowRight');
    await kept('calendario');
    await press('#trend button', 'Enter', {hasText: 'Grafic'});

    // La notte.
    await press('#open-night');
    await says('#night-summary', /Dalle/);
    await press('#event-next');
    await press('#span button[value="30"]');
    await press('#later');
    await press('#earlier');
    await press('#undo-zoom');
    await tabTo('#goto-time');
    // Chromium senza finestra mostra le ore su 12: le 23 sono 11 PM.
    await page.keyboard.type('110000p');
    await key('Enter');
    await says('#range', /22:5/);
    const flow = '.signal[data-signal="Flow.40ms"] .plot';
    await tabTo(flow);
    await key('ArrowRight', 3);
    assert.match(await page.locator(flow).getAttribute('aria-valuetext'), /, Flusso -?\d/);
    await key('Escape');

    // Una nota su un intervallo scelto dal grafico, poi rimossa.
    await press('#note-add');
    await tabTo(flow);
    await key('Home');
    await key('Enter');
    await key('Shift+ArrowRight', 5);
    await key('Enter');
    assert.match(await text('draft-note'), / - /);
    await tabTo('#note-title');
    await page.keyboard.type('Sintetico');
    await press('#note-save');
    await says('#note-list', /Sintetico/);
    await press('#note-list button', 'Enter', {hasText: 'Rimuovi'});
    await page.waitForFunction(() => !document.querySelector('#note-list li'));
    await kept('rimozione della nota');

    // Il menu di una curva.
    const curve = '.signal[data-signal="Press.2s"]';
    await press(curve + ' .handle button');
    await press(curve + ' .curve-menu button', 'Enter', {hasText: 'Sposta giù'});
    await press(curve + ' .handle button');
    await tabTo(curve + ' .curve-menu button', {hasText: 'CSV della finestra'});
    await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
    await kept('CSV');
    await press(curve + ' .handle button');
    await press(curve + ' .curve-menu button', 'Enter', {hasText: 'Togli'});
    await press('#curve-add');
    await press('#curve-menu button[value="Press.2s"]');

    // Glasgow: curve invece della mappa, e una curva in più.
    await press('.signal[data-signal="glasgow"] .choice button', 'Enter', {hasText: 'Curve'});
    await press('.signal[data-signal="glasgow"] .series input[value="skew"]:enabled, .signal[data-signal="glasgow"] .series input:checked', 'Space');

    // Fascia Polar e sensore.
    await press('#add');
    await choose('#add-menu [data-file="polar-files"]', listed(writePolar({night: 0, start: T0 - 3600000, fragments: 2, fragmentSeconds: 60, timeZone: 'Europe/Rome'})));
    await press('#polar-confirm:enabled');
    await page.locator('#polar-preview').waitFor({state: 'hidden'});
    // L'anteprima si chiude prima che i comandi si riaccendano.
    await says('#status', /Registrazione Polar collegata/);
    await kept('collegamento Polar');
    await press('#add');
    await choose('#add-menu [data-file="sensor-files"]', listed(writeRegular({start: T0 - 3600000, seconds: 30})));
    await press('#sensor-confirm:enabled');
    await page.locator('#sensor-preview').waitFor({state: 'hidden'});
    await says('#status', /Dati del sensore collegati/);
    await kept('collegamento del sensore');
    await named('notte con tutti i segnali');

    // Le altre viste.
    await press('nav a[href="#notti"]');
    await press('#nights button, #nights a');
    await says('#night-summary', /Dalle/);
    await press('nav a[href="#note"]');
    await press('nav a[href="#notti"]');

    // Esclusione, ripristino, eliminazione definitiva.
    await press('#night-exclude');
    await press('nav a[href="#impostazioni"]');
    await press('#excluded button', 'Enter', {hasText: 'Ripristina'});
    await page.locator('#excluded li').waitFor({state: 'detached'});
    await press('nav a[href="#recap"]');
    await press('#open-night');
    await press('#night-exclude');
    await press('nav a[href="#impostazioni"]');
    await press('#excluded button', 'Enter', {hasText: 'Elimina per sempre'});
    await press('#removal button', 'Enter', {hasText: /^Elimina$/});
    await says('#removed', /20/);
    await kept('eliminazione');

    // Backup con chiave nuova.
    env.choose();
    await press('#backup-actions button', 'Enter', {hasText: 'Crea backup'});
    await press('#backup-actions button', 'Enter', {hasText: 'Avvia il backup'});
    const recovery = await text('backup-recovery');
    await tabTo('#backup-key');
    await page.keyboard.type(recovery);
    await press('#backup-actions button', 'Enter', {hasText: 'Conferma'});
    await says('#backup-status', /Backup completato|Scaricato|Controlla/);
    await kept('backup');

    // La cartella sincronizzata, dove c'è il server.
    if (name === 'portatile') {
      env.choose();
      await press('#sync-actions button', 'Enter', {hasText: 'Scegli la cartella'});
      await says('#sync-status', /Pubblicato/);
      await kept('cartella sincronizzata');
    }

    // Ogni canvas e ogni comando visibile ha un nome, o è nascosto a chi legge lo schermo.
    for (const view of ['recap', 'notti', 'note', 'impostazioni']) {
      await press(`nav a[href="#${view}"]`);
      if (view === 'recap') { await press('#open-night'); await page.waitForFunction(() => document.getElementById('night-title').textContent); }
      await named(view);
    }
    assert.deepEqual(errors, []);
  } finally { await env.close(); }
});
