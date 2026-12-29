// SPDX-License-Identifier: GPL-3.0-or-later
// Le note provate dalla pagina, sui due archivi.
'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const {encode, settle, BACKENDS} = require('./helpers.js');
const {sampleNight, therapyFile, stamp} = require('../synthetic/sample-night.js');
const {writePolar} = require('../synthetic/polar.js');
const {markers} = require('../synthetic/media.js');

const NIGHT = '2026-12-20', T0 = Date.UTC(2026, 11, 20, 22);
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const sample = () => sampleNight().filter(f => f.path.endsWith('.edf'));
const band = () => writePolar({night: 0, start: T0 - 3600000, fragments: 9, fragmentSeconds: 60, timeZone: 'Europe/Rome'});

// Importa la notte campione e la fascia, poi apre la pagina sulla notte del 20.
async function withNight(name, run) {
  const env = Object.assign(await BACKENDS[name](browser), {name});
  try {
    const page = await env.context.newPage(), errors = [], asked = [];
    await page.setViewportSize({width: 1200, height: 900});
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (request.url().includes('/api/media/')) asked.push(`${request.method()} ${new URL(request.url()).pathname}`); });
    await page.goto(env.origin + env.blank);
    await page.evaluate(async ([module, files, polar]) => {
      const archive = await (await import(module)).openArchive();
      const read = list => list.map(({path, data}) => ({path, file: new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], path.split('/').at(-1))}));
      await archive.importSources(read(files));
      await archive.importPolar(read(polar).map(f => f.file), {zone: 'Europe/Rome', night: '2026-12-20'});
      archive.close();
    }, [env.module, encode(sample()), encode(band())]);
    await open(page, env);
    await run(page, env, asked);
    assert.deepEqual(errors, []);
  } finally { await env.close(); }
}
const both = (title, run) => { for (const name of Object.keys(BACKENDS)) test(`${name}: ${title}`, () => withNight(name, run)); };

async function open(page, env) {
  await page.goto(env.origin + '/app/');
  await page.locator('#folder:enabled').waitFor({state: 'attached'});
  await page.locator('#chart').press('End');
  await page.locator('#open-night').click();
  await page.locator('#night-tabs button[value="note"]').click();
  await page.locator('.signal .plot').first().waitFor();
  await page.locator('#note-status, #note-list li').first().waitFor({state: 'attached'});
  await settle(page);
}
const range = page => page.locator('#range').textContent();
const titles = page => page.locator('#note-list strong').allTextContents();
const dialog = page => page.locator('#note-form');
const fields = page => page.evaluate(() => ['note-title', 'note-start', 'note-end', 'note-text'].map(id => document.getElementById(id).value));
async function fill(page, {title, text, start, end, files}) {
  if (title !== undefined) await page.locator('#note-title').fill(title);
  if (text !== undefined) await page.locator('#note-text').fill(text);
  if (start) await page.locator('#note-start').fill(start);
  if (end) await page.locator('#note-end').fill(end);
  if (files) await page.locator('#note-files').setInputFiles(files);
}
async function save(page) {
  await page.locator('#note-save').click();
  await dialog(page).waitFor({state: 'hidden'});
  await settle(page);
}
// Posizione e larghezza dei segni, come frazioni della parte disegnata.
const marks = page => page.locator('.signal .plot:visible').evaluateAll(plots => plots.map(plot => [...plot.querySelectorAll('.note-mark')]
  .map(m => [parseFloat(m.style.left) - 60, parseFloat(m.style.width)].map(v => Math.round(v / (plot.clientWidth - 72) * 1000) / 1000))));
const at = async (page, fraction) => {
  const plot = page.locator('.signal[data-signal="Flow.40ms"] .plot');
  await plot.scrollIntoViewIfNeeded();
  const box = await plot.boundingBox();
  // Coordinata intera: il doppio clic la tronca, e più di un pixel sono molti secondi.
  return {x: Math.round(box.x + 60 + fraction * (box.width - 72)), y: box.y + 80};
};

both('doppio clic su un grafico annota l\'istante, il pulsante l\'intervallo visibile; i segni sono su tutti i grafici', async (page, env) => {
  const {x, y} = await at(page, 0.25);
  await page.mouse.dblclick(x, y);
  // La notte va dalle 22:00 all'1:30: un quarto sono le 22:52:30, a meno di un pixel.
  let [title, start, end] = await fields(page);
  assert.equal(start, end);
  assert.ok(Math.abs(Date.parse(start + 'Z') - (T0 + 3150000)) < 15000, start);
  await fill(page, {title: 'Istante'});
  await save(page);

  await page.locator('#span button[value="600"]').click();
  await page.locator('#note-add').click();
  assert.deepEqual((await fields(page)).slice(1, 3), ['2026-12-20T22:00', '2026-12-20T22:10']);
  await fill(page, {title: 'Intervallo'});
  await save(page);
  await page.locator('#span button[value="all"]').click();
  await settle(page);

  // Nella striscia ogni nota è un pulsante che porta ai suoi grafici.
  const pins = page.locator('#strip .strip-note');
  assert.deepEqual(await pins.evaluateAll(list => list.map(b => [b.ariaLabel, b.dataset.icon])),
    [['Vai alla nota delle 22:00:00: Intervallo', 'text'], [await pins.nth(1).getAttribute('aria-label'), 'text']]);
  assert.match(await pins.nth(1).getAttribute('aria-label'), /^Vai alla nota delle 22:5\d:\d\d: Istante$/);
  await pins.first().press('Enter');
  await settle(page);
  assert.equal(await range(page), 'Dalle 22:00:00 alle 22:10:00');
  await page.locator('#span button[value="all"]').click();
  await settle(page);

  // L'ECG oltre dieci minuti è un riquadro, senza grafico.
  const shown = await marks(page), count = await page.locator('.signal .plot:visible').count();
  assert.ok(count > 4 && await page.locator('.signal[data-signal^="polar:"]').count() > 0);
  assert.equal(shown.length, count);
  for (const plot of shown) {
    assert.equal(plot.length, 2);
    // Dieci minuti su tre ore e mezza.
    assert.deepEqual(plot[0], [0, Math.round(600 / 12600 * 1000) / 1000]);
    assert.ok(Math.abs(plot[1][0] - 0.25) < 0.002 && plot[1][1] === 0);
  }
  assert.deepEqual((await titles(page)).map(t => t.split(' · ')[1]), ['Intervallo', 'Istante']);
  await open(page, env);
  assert.equal((await titles(page)).length, 2);
});

both('una nota si modifica, si raggiunge e si rimuove solo dopo la conferma', async page => {
  await page.locator('#note-add').click();
  await fill(page, {title: '<b>Titolo</b>', text: '<img src=x onerror=alert(1)>\nseconda riga', start: '2026-12-20T23:00:00', end: '2026-12-20T23:00:00'});
  await save(page);
  assert.deepEqual(await titles(page), ['23:00:00 · <b>Titolo</b>']);
  assert.equal(await page.locator('.note-text').textContent(), '<img src=x onerror=alert(1)>\nseconda riga');
  assert.equal(await page.locator('#note-list b, #note-list img').count(), 0);
  await page.locator('#note-list').getByRole('button', {name: /^Vedi la nota/}).click();
  await settle(page);
  assert.equal(await range(page), 'Dalle 22:59:00 alle 23:01:00');

  await page.getByRole('button', {name: /^Modifica la nota/}).click();
  assert.deepEqual((await fields(page)).slice(0, 2), ['<b>Titolo</b>', '2026-12-20T23:00']);
  await fill(page, {title: 'Cambiato'});
  await save(page);
  assert.deepEqual(await titles(page), ['23:00:00 · Cambiato']);

  const remove = page.getByRole('button', {name: /^Rimuovi la nota/});
  page.once('dialog', d => d.dismiss());
  await remove.click();
  assert.equal((await titles(page)).length, 1);
  page.once('dialog', d => d.accept());
  await remove.click();
  await page.waitForFunction(() => !document.querySelector('#note-list li'));
  await settle(page);
  assert.ok((await marks(page)).every(plot => !plot.length));
});

both('una nota rimasta fuori dalla notte è segnalata e si può ancora modificare', async (page, env) => {
  await page.locator('#note-add').click();
  // Nel vuoto tra il secondo e il terzo tratto.
  await fill(page, {title: 'Nel vuoto', start: '2026-12-21T00:50:00', end: '2026-12-21T00:55:00'});
  await save(page);
  assert.equal(await page.locator('#note-list .warning').count(), 1);
  // Un file nuovo riempie il vuoto.
  const start = T0 + 9900000;
  await page.locator('#night-close').click();
  await page.evaluate(async ([module, files]) => {
    const archive = await (await import(module)).openArchive();
    await archive.importSources(files.map(({path, data}) => ({path, file: new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], path.split('/').at(-1))})));
    archive.close();
  }, [env.module, encode(['BRP', 'PLD'].map(kind => ({path: `DATALOG/20261220/${stamp(start)}_${kind}.edf`, data: therapyFile(kind, 0, start, 600)})))]);
  await open(page, env);
  assert.equal(await page.locator('#note-list .warning').count(), 0);
  await page.getByRole('button', {name: /^Modifica la nota/}).click();
  await fill(page, {title: 'Dopo il nuovo file'});
  await save(page);
  assert.equal((await titles(page)).length, 1);
});

both('nel modulo il testo resta se il salvataggio non riesce, e i tasti non muovono i grafici', async page => {
  await page.locator('#span button[value="600"]').click();
  await page.locator('#note-add').click();
  await fill(page, {text: 'Testo da non perdere', start: '2026-12-22T00:00:00', end: '2026-12-22T00:00:00'});
  await page.locator('#note-save').click();
  await page.waitForFunction(() => /nella notte/.test(document.getElementById('note-error').textContent));
  await page.locator('#note-text').press('ArrowLeft');
  await page.locator('#note-cancel').press('ArrowRight');
  assert.equal(await range(page), 'Dalle 22:00:00 alle 22:10:00');
  // Chiudere con modifiche non salvate chiede conferma, anche con Esc.
  page.once('dialog', d => d.dismiss());
  await page.locator('#note-cancel').click();
  assert.ok(await dialog(page).isVisible());
  assert.equal((await fields(page))[3], 'Testo da non perdere');
  page.once('dialog', d => d.accept());
  await page.locator('#note-cancel').press('Escape');
  await dialog(page).waitFor({state: 'hidden'});
  assert.equal(await range(page), 'Dalle 22:00:00 alle 22:10:00');
  assert.deepEqual(await titles(page), []);
});

both('gli allegati si leggono solo aprendo la nota, si vedono e si ascoltano', async (page, env, asked) => {
  const [first, second] = markers();
  const files = [...first.media, second.media[1]].map(m => ({name: m.name, mimeType: m.type, buffer: m.data}));
  await page.locator('#note-add').click();
  await fill(page, {title: 'Allegati', files});
  await save(page);
  assert.equal(asked.filter(r => r.startsWith('PUT')).length, env.name === 'portatile' ? 3 : 0);
  asked.length = 0;
  await open(page, env);
  assert.deepEqual(asked, []);
  await page.locator('#note-list summary').click();
  await page.waitForFunction(() => {
    const found = [...document.querySelectorAll('#note-list audio, #note-list video')];
    return found.length === 2 && found.every(m => m.readyState >= 1) && document.querySelector('#note-list img')?.naturalWidth === 16;
  });
  assert.equal(await page.locator('#note-list figure').count(), 3);
  assert.equal(await page.locator('#strip .strip-note').getAttribute('data-icon'), 'audio');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', {name: 'Scarica synthetic-0.jpg'}).click()]);
  assert.equal(download.suggestedFilename(), 'synthetic-0.jpg');
  assert.deepEqual(fs.readFileSync(await download.path()), first.media[0].data);
  // Si toglie un allegato solo.
  await page.getByRole('button', {name: /^Modifica la nota/}).click();
  await page.getByRole('button', {name: 'Togli synthetic.wav'}).click();
  await save(page);
  await page.locator('#note-list summary').click();
  await page.waitForFunction(() => document.querySelectorAll('#note-list figure').length === 2);
});

both('un allegato perso o di un formato non riproducibile si dice nella nota, e i grafici restano', async (page, env) => {
  await page.locator('#note-add').click();
  await fill(page, {title: 'Guasti', files: [{name: 'foto.jpg', mimeType: 'image/jpeg', buffer: markers()[0].media[0].data},
    {name: 'strano.heic', mimeType: 'image/heic', buffer: Buffer.from('non una foto')}]});
  await save(page);
  if (env.name === 'portatile') {
    const folder = path.join(env.server.dir, 'media');
    for (const file of fs.readdirSync(folder)) if (fs.statSync(path.join(folder, file)).size > 100) fs.rmSync(path.join(folder, file));
  } else await page.evaluate(() => new Promise(resolve => {
    const request = indexedDB.open('sleep-guardian');
    request.onsuccess = () => {
      const tx = request.result.transaction('media', 'readwrite'), store = tx.objectStore('media');
      store.openCursor().onsuccess = e => { const c = e.target.result; if (!c) return; if (c.value.blob.size > 100) c.delete(); c.continue(); };
      tx.oncomplete = () => { request.result.close(); resolve(); };
    };
  }));
  await open(page, env);
  await page.locator('#note-list summary').click();
  await page.waitForFunction(() => {
    const [lost, odd] = [...document.querySelectorAll('#note-list figcaption')].map(c => c.textContent);
    return /non è più disponibile/.test(lost) && /non sa mostrare/.test(odd);
  });
  assert.ok((await page.locator('.signal .plot').count()) > 4);
  assert.equal(await page.locator('#night-status').textContent(), '');
});

const PHOTO = () => ({name: 'foto.jpg', mimeType: 'image/jpeg', buffer: markers()[0].media[0].data});

test('cambiando notte le note e gli allegati di prima non compaiono, anche se arrivano in ritardo', () => withNight('portatile', async page => {
  await page.locator('#note-add').click();
  await fill(page, {title: 'Del 20', files: [PHOTO()]});
  await save(page);
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route('**/api/media/*', async route => { await held; await route.continue().catch(() => {}); });
  await page.locator('#note-list summary').click();
  await page.locator('#night-previous').click();
  await page.waitForFunction(() => /Nessuna nota/.test(document.getElementById('note-status').textContent));
  release();
  await settle(page);
  assert.equal(await page.locator('#note-list li, #note-list img').count(), 0);
}));

test('mentre si salva il modulo è fermo: non si scrive e non si chiude', () => withNight('portatile', async page => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route('**/api/annotations', async route => {
    if (route.request().method() === 'POST') await held;
    await route.continue();
  });
  await page.locator('#note-add').click();
  await fill(page, {title: 'Lenta', text: 'prima'});
  await page.locator('#note-save').click();
  await page.waitForFunction(() => document.getElementById('note-save').matches(':disabled'));
  assert.ok(await page.locator('#note-text').isDisabled() && await page.locator('#note-cancel').isDisabled());
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  assert.ok(await dialog(page).isVisible());
  release();
  await dialog(page).waitFor({state: 'hidden'});
  await page.locator('#note-list li').waitFor();
  assert.equal(await page.locator('.note-text').textContent(), 'prima');
}));

both('rifiutando la conferma Esc non chiude il modulo, nemmeno ripetuto', async page => {
  await page.locator('#note-add').click();
  await fill(page, {text: 'Da non perdere'});
  let asked = 0;
  page.on('dialog', d => { asked++; return d.dismiss(); });
  for (let i = 0; i < 4; i++) await page.keyboard.press('Escape');
  await settle(page);
  assert.ok(await dialog(page).isVisible());
  assert.equal(asked, 4);
});

both('tolto un allegato i tasti restano nel modulo, e un import concluso non lo tocca', async (page, env) => {
  await page.locator('#span button[value="600"]').click();
  await page.locator('#note-add').click();
  await fill(page, {title: 'Con foto', files: [PHOTO()]});
  await save(page);
  await page.getByRole('button', {name: /^Modifica la nota/}).click();
  await page.getByRole('button', {name: 'Togli foto.jpg'}).click();
  await page.keyboard.press('ArrowRight');
  assert.equal(await range(page), 'Dalle 22:00:00 alle 22:10:00');
  await fill(page, {text: 'Scritto durante'});
  await page.evaluate(async ([module, files]) => {
    const archive = await (await import(module)).openArchive();
    await archive.importSources(files.map(({path, data}) => ({path, file: new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], path.split('/').at(-1))})));
    archive.close();
  }, [env.module, encode(sample())]);
  assert.equal((await fields(page))[3], 'Scritto durante');
  await save(page);
});

both('i tasti su audio e video non muovono i grafici', async page => {
  const [first, second] = markers();
  await page.locator('#span button[value="600"]').click();
  await page.locator('#note-add').click();
  await fill(page, {title: 'Suoni', files: [first.media[1], second.media[1]].map(m => ({name: m.name, mimeType: m.type, buffer: m.data}))});
  await save(page);
  await page.locator('#note-list summary').click();
  await page.locator('#note-list video').waitFor();
  for (const kind of ['audio', 'video']) await page.locator('#note-list ' + kind).press('ArrowRight');
  await page.locator('#note-list audio').press('Escape');
  assert.equal(await range(page), 'Dalle 22:00:00 alle 22:10:00');
});

both('un conflitto con un\'altra scheda lascia il testo nel modulo, e il fuoco non si perde', async (page, env) => {
  await page.locator('#note-add').click();
  await fill(page, {title: 'Prima'});
  await save(page);
  // L'elenco si ridisegna: il fuoco non resta nel vuoto.
  await page.getByRole('button', {name: /^Modifica la nota/}).click();
  await save(page);
  assert.notEqual(await page.evaluate(() => document.activeElement.tagName), 'BODY');
  await page.getByRole('button', {name: /^Modifica la nota/}).click();
  await fill(page, {text: 'Scritto qui'});
  await page.evaluate(async module => {
    const archive = await (await import(module)).openArchive(), [note] = await archive.getAnnotations('2026-12-20');
    await archive.saveAnnotation({...note, title: 'Altrove'}, note.revision);
    archive.close();
  }, env.module);
  await page.locator('#note-save').click();
  await page.waitForFunction(() => /altra scheda/.test(document.getElementById('note-error').textContent));
  assert.equal((await fields(page))[3], 'Scritto qui');
  await page.waitForFunction(() => /Altrove/.test(document.querySelector('#note-list strong').textContent));
  assert.deepEqual(await titles(page), ['22:00:00 - 01:30:00 · Altrove']);
  page.once('dialog', d => d.accept());
  await page.locator('#note-cancel').click();
});

both('annullare la scelta di un file non chiude la nota', async page => {
  await page.locator('#note-add').click();
  await fill(page, {text: 'Da non perdere'});
  let asked = 0;
  page.on('dialog', d => { asked++; return d.accept(); });
  // Il campo file annuncia la rinuncia con un evento cancel che risale fino al modulo.
  await page.evaluate(() => document.getElementById('note-files').dispatchEvent(new Event('cancel', {bubbles: true})));
  await settle(page);
  assert.ok(await dialog(page).isVisible());
  assert.equal(asked, 0);
});

both('a 390 px una nota a fine notte resta nella pagina, e rimuoverla non riporta in cima', async page => {
  await page.setViewportSize({width: 390, height: 800});
  await page.locator('#note-add').click();
  await fill(page, {title: 'Fine', start: '2026-12-21T01:30:00', end: '2026-12-21T01:30:00'});
  await save(page);
  assert.equal(await page.locator('#strip .strip-note').count(), 1);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  const remove = page.locator('#note-list').getByRole('button', {name: /^Rimuovi/});
  await remove.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  page.once('dialog', dialog => dialog.accept());
  await remove.click();
  await page.waitForFunction(() => !document.querySelector('#note-list li') && document.activeElement.id === 'note-add');
  assert.ok(Math.abs(await page.evaluate(() => scrollY) - before) < 200, `${await page.evaluate(() => scrollY)} invece di ${before}`);
});

both('il modulo sta nella scheda Note, e Esc o le frecce nel testo non muovono i grafici', async page => {
  await page.locator('#span button[value="600"]').click();
  await page.locator('#night-tabs button[value="eventi"]').click();
  await page.locator('#note-add').click();
  assert.equal(await page.locator('#panel-note #note-form').isVisible(), true);
  assert.equal(await page.locator('#night-tabs button[value="note"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'note-title');
  await page.locator('#note-text').press('ArrowRight');
  await page.locator('#note-cancel').press('ArrowRight');
  assert.equal(await range(page), 'Dalle 22:00:00 alle 22:10:00');
  await page.locator('#note-text').press('Escape');
  await dialog(page).waitFor({state: 'hidden'});
  assert.equal(await range(page), 'Dalle 22:00:00 alle 22:10:00');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'note-add');
});

both('il testo non salvato si lascia solo dopo una conferma: altra notte, chiusura, esclusione, altra nota', async page => {
  await page.locator('#note-add').click();
  await fill(page, {title: 'Salvata'});
  await save(page);
  await page.locator('#note-add').click();
  await fill(page, {text: 'Da non perdere'});
  const asked = [];
  let answer = false;
  page.on('dialog', d => { asked.push(d.message()); return /esclud/i.test(d.message()) || answer ? d.accept() : d.dismiss(); });
  for (const selector of ['#night-previous', '#night-close', '#night-exclude', '#note-add']) await page.locator(selector).click();
  await page.getByRole('button', {name: /^Modifica la nota/}).click();
  await settle(page);
  assert.equal((await fields(page))[3], 'Da non perdere');
  assert.equal(asked.filter(m => m === 'Chiudere senza salvare la nota?').length, 5);
  assert.equal(await page.locator('#night-title').textContent(), 'Domenica 20 dicembre 2026');
  // La scheda e la vista si cambiano senza domande, e il testo resta.
  await page.locator('#night-tabs button[value="numeri"]').click();
  await page.locator('nav a[href="#note"]').click();
  await page.locator('nav a[href="#notti"]').click();
  await page.locator('#night-tabs button[value="note"]').click();
  assert.equal((await fields(page))[3], 'Da non perdere');
  assert.equal(asked.length, 5);
  answer = true;
  await page.locator('#night-previous').click();
  await page.waitForFunction(() => /Nessuna nota/.test(document.getElementById('note-status').textContent));
  assert.equal(await dialog(page).isVisible(), false);
});

both('un istante ha un solo orario e si salva con inizio e fine uguali; tornando a intervallo la fine si ritrova', async page => {
  await page.locator('#span button[value="600"]').click();
  await page.locator('#note-add').click();
  const kind = value => page.locator(`#note-kind button[value="${value}"]`);
  assert.equal(await kind('range').getAttribute('aria-pressed'), 'true');
  await kind('point').click();
  assert.equal(await page.locator('#note-end').isVisible(), false);
  await kind('range').click();
  assert.equal(await page.locator('#note-end').inputValue(), '2026-12-20T22:10');
  await kind('point').click();
  await fill(page, {title: 'Qui', start: '2026-12-20T23:00:00'});
  await save(page);
  assert.deepEqual(await titles(page), ['23:00:00 · Qui']);
  await page.getByRole('button', {name: /^Modifica la nota/}).click();
  assert.equal(await kind('point').getAttribute('aria-pressed'), 'true');
});

both('Foto, Audio e Video aggiungono file diversi, che si tolgono anche prima di salvare', async (page, env, asked) => {
  const [first, second] = markers();
  const [photo, audio, video] = [...first.media, second.media[1]].map(m => ({name: m.name, mimeType: m.type, buffer: m.data}));
  await page.locator('#note-add').click();
  for (const [kind, accept, file] of [['Foto', 'image/*', photo], ['Audio', 'audio/*', audio], ['Video', 'video/*', video]]) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#note-form').getByRole('button', {name: kind, exact: true}).click()]);
    assert.equal(await chooser.element().getAttribute('accept'), accept);
    await chooser.setFiles(file);
  }
  const names = () => page.locator('#note-attached li span').allTextContents();
  assert.deepEqual(await names(), [photo.name, audio.name, video.name]);
  await page.getByRole('button', {name: `Togli ${photo.name}`}).click();
  assert.deepEqual(await names(), [audio.name, video.name]);
  await fill(page, {title: 'Due allegati'});
  await save(page);
  assert.equal(await page.locator('#note-list summary').textContent(), 'Apri audio, video');
  asked.length = 0;
  await open(page, env);
  assert.deepEqual(asked, []);
  await page.locator('#note-list summary').click();
  await page.waitForFunction(() => document.querySelectorAll('#note-list figure').length === 2);
});

both('ogni nota in elenco è una scheda con il testo in vista e Vedi, Modifica, Rimuovi', async page => {
  await page.locator('#note-add').click();
  await fill(page, {text: 'Soffio dalla maschera', start: '2026-12-20T23:00:00', end: '2026-12-20T23:00:00'});
  await save(page);
  const card = page.locator('#note-list li.note-card');
  assert.equal(await card.locator('.note-text').isVisible(), true);
  assert.equal(await card.locator('.note-head svg').count(), 1);
  assert.deepEqual(await titles(page), ['23:00:00']);
  assert.deepEqual(await card.getByRole('button').allTextContents(), ['Vedi', 'Modifica', 'Rimuovi']);
  assert.equal(await card.locator('details').count(), 0);
});

// Un punto del grafico: la frazione dice dove, sulla parte disegnata.
const spot = async (page, fraction, signal = 'Flow.40ms') => {
  const plot = page.locator(`.signal[data-signal="${signal}"] .plot`);
  await plot.scrollIntoViewIfNeeded();
  const box = await plot.boundingBox();
  return [box.x + 60 + fraction * (box.width - 72), box.y + 60];
};
async function drag(page, from, to, signal) {
  const a = await spot(page, from, signal), b = await spot(page, to, signal);
  await page.mouse.move(...a);
  await page.mouse.down();
  await page.mouse.move(...b, {steps: 4});
  await page.mouse.up();
  await settle(page);
}
const click = async (page, fraction, signal) => { await page.mouse.click(...await spot(page, fraction, signal)); await settle(page); };
const seconds = value => (Date.parse(value + 'Z') - T0) / 1000;
const near = (value, expected) => assert.ok(Math.abs(seconds(value) - expected) < 20, `${value} invece di ${expected} s`);
const times = page => page.locator('.signal .plot:visible .cursor-time').allTextContents();

both('un clic fissa il punto: ora e valori restano, anche dopo lo zoom, finché non si preme Esc', async page => {
  const pin = page.locator('#pin-note');
  assert.equal(await pin.isVisible(), false);
  await click(page, 0.25);
  const label = await pin.textContent();
  assert.match(label, /^Annota alle 22:5\d:\d\d$/);
  const fixed = await times(page);
  assert.ok(fixed.length > 3 && fixed.every(t => label.endsWith(t)), fixed.join());
  // Il puntatore altrove non sposta nulla.
  await page.mouse.move(...await spot(page, 0.75));
  await page.mouse.move(2, 2);
  await settle(page);
  assert.deepEqual(await times(page), fixed);
  await page.locator('#span button[value="3600"]').click();
  await settle(page);
  assert.equal(await pin.textContent(), label);
  await page.keyboard.press('Escape');
  await settle(page);
  assert.equal(await pin.isVisible(), false);
  assert.match(await range(page), /^Dalle 22:/);
  assert.notEqual(await range(page), 'Dalle 22:00:00 alle 01:30:00');
  await page.keyboard.press('Escape');
  await settle(page);
  assert.equal(await range(page), 'Dalle 22:00:00 alle 01:30:00');
  // Cambiando notte il punto sparisce.
  await click(page, 0.25);
  await page.locator('#night-previous').click();
  await page.waitForFunction(() => document.getElementById('night-title').textContent.startsWith('Sabato'));
  await settle(page);
  assert.equal(await pin.isVisible(), false);
});

both('"Annota alle" apre la nota su quell\'istante', async page => {
  await click(page, 0.25);
  await page.locator('#pin-note').click();
  const [, start, end] = await fields(page);
  near(start, 3150);
  assert.equal(start, end);
  assert.equal(await page.locator('#note-kind button[value="point"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#pin-note').isVisible(), false);
});

both('con il modulo aperto trascinare sceglie l\'intervallo e un clic l\'istante; chiuso torna a ingrandire', async page => {
  await page.locator('#note-add').click();
  const view = await range(page), bands = () => page.locator('.signal .plot:visible .draft').count();
  const plots = await page.locator('.signal .plot:visible').count();
  // Da destra a sinistra, sul grafico Glasgow.
  await drag(page, 0.5, 0.25, 'glasgow');
  assert.equal(await range(page), view);
  let [, start, end] = await fields(page);
  near(start, 3150);
  near(end, 6300);
  assert.equal(await page.locator('#note-kind button[value="range"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await bands(), plots);
  assert.match(await page.locator('#draft-note').textContent(), /^Nota in corso: 22:5\d:\d\d - 23:4\d:\d\d$/);
  await click(page, 0.75);
  [, start, end] = await fields(page);
  near(start, 9450);
  assert.equal(start, end);
  assert.equal(await page.locator('#pin-note').isVisible(), false);
  await page.mouse.dblclick(...await spot(page, 0.1));
  near((await fields(page))[1], 1260);
  assert.equal(await range(page), view);
  // La fascia segue anche i campi orari.
  const left = () => page.locator('.signal .plot:visible .draft').first().evaluate(d => parseFloat(d.style.left));
  const before = await left();
  await page.locator('#note-start').fill('2026-12-20T23:00:00');
  assert.notEqual(await left(), before);
  await page.locator('#note-start').fill('');
  assert.equal(await bands(), 0);
  await drag(page, 0.25, 0.5);
  [, start, end] = await fields(page);
  await fill(page, {title: 'Dal grafico'});
  await save(page);
  assert.equal(await bands(), 0);
  assert.equal(await page.locator('#pin-bar').isVisible(), false);
  // Gli stessi orari scritti a tastiera danno la stessa nota.
  await page.locator('#note-add').click();
  await fill(page, {title: 'Da tastiera', start: start.slice(0, 19), end: end.slice(0, 19)});
  await save(page);
  const [mouse, keys] = await titles(page);
  assert.equal(mouse.split(' · ')[0], keys.split(' · ')[0]);
  await drag(page, 0.25, 0.5);
  assert.notEqual(await range(page), view);
});

both('con il modulo aperto Maiusc e trascinare sposta la vista senza toccare gli orari', async page => {
  await page.locator('#span button[value="3600"]').click();
  await page.locator('#note-add').click();
  const orari = (await fields(page)).slice(1, 3), view = await range(page);
  await page.keyboard.down('Shift');
  await drag(page, 0.75, 0.25);
  await page.keyboard.up('Shift');
  assert.notEqual(await range(page), view);
  assert.deepEqual((await fields(page)).slice(1, 3), orari);
});

const tip = (page, root) => page.locator(`${root} .tip:visible`);
const over = async (page, fraction) => { await page.mouse.move(...await spot(page, fraction)); await settle(page); };
const FLOW = '.signal[data-signal="Flow.40ms"] .plot';

both('passando su un evento o una nota si leggono ora e natura, sulle curve e nella striscia', async page => {
  const [first] = markers();
  await page.locator('#note-add').click();
  await fill(page, {title: '<b>Tosse</b>', start: '2026-12-20T23:00:00', end: '2026-12-20T23:00:00',
    files: [...first.media].map(m => ({name: m.name, mimeType: m.type, buffer: m.data}))});
  await save(page);
  await over(page, 600 / 12600);
  assert.equal(await tip(page, FLOW).textContent(), '22:10:00 · Apnea ostruttiva · 12 s');
  await over(page, 3600 / 12600);
  const note = await tip(page, FLOW).textContent();
  assert.match(note, /^23:00:00 · .*audio.* · <b>Tosse<\/b>$/);
  assert.equal(await page.locator('.tip b').count(), 0);
  // Il testo sta sotto il valore del cursore, e dentro il grafico.
  const [box, chip, host] = await Promise.all([tip(page, FLOW), page.locator(`${FLOW} .cursor span:not(.cursor-time)`), page.locator(FLOW)].map(l => l.boundingBox()));
  assert.ok(box.y >= chip.y + chip.height && box.x >= host.x && box.x + box.width <= host.x + host.width);
  await over(page, 0.6);
  assert.equal(await tip(page, FLOW).count(), 0);
  await page.locator('#strip .strip-note').focus();
  assert.equal(await tip(page, '#strip').textContent(), note);
  await page.locator('#note-add').focus();
  assert.equal(await tip(page, '#strip').count(), 0);
  await page.locator('#strip .strip-mark').first().hover();
  assert.match(await tip(page, '#strip').textContent(), /^22:10:00 · Apnea ostruttiva · 12 s$/);
  await page.mouse.move(2, 2);
  assert.equal(await tip(page, '#strip').count(), 0);
});

both('a 390 px il testo di una nota lunga non allarga la pagina', async page => {
  await page.setViewportSize({width: 390, height: 800});
  await page.locator('#note-add').click();
  await fill(page, {title: 'Un titolo molto lungo '.repeat(8), start: '2026-12-21T01:30:00', end: '2026-12-21T01:30:00'});
  await save(page);
  await page.locator('#strip .strip-note').focus();
  assert.equal(await tip(page, '#strip').count(), 1);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
});

both('se la notte aperta esce dall\'archivio, il testo non salvato si lascia solo dopo una conferma', async (page, env) => {
  await page.locator('#note-add').click();
  await fill(page, {text: 'Da non perdere'});
  let asked = 0;
  page.on('dialog', d => { asked++; return d.dismiss(); });
  await page.evaluate(async module => {
    const archive = await (await import(module)).openArchive();
    await archive.excludeNight('2026-12-20');
    archive.close();
  }, env.module);
  // Un import in questa scheda rilegge l'archivio.
  await page.locator('#folder').evaluate((input, files) => {
    const data = new DataTransfer();
    for (const {path, data: text} of files) data.items.add(new File([Uint8Array.from(atob(text), c => c.charCodeAt(0))], path.split('/').at(-1)));
    input.webkitdirectory = false;
    input.files = data.files;
    input.dispatchEvent(new Event('change'));
  }, encode(sample()));
  await page.waitForFunction(() => /Importate/.test(document.getElementById('status').textContent));
  await settle(page);
  assert.equal(asked, 1);
  assert.equal((await fields(page))[3], 'Da non perdere');
  // La notte non è più nell'elenco: le frecce porterebbero a una notte che non esiste.
  assert.ok(await page.locator('#night-previous').isDisabled() && await page.locator('#night-next').isDisabled());
});

both('il testo al passaggio del mouse sparisce quando la curva si ridisegna', async page => {
  await page.locator('#span button[value="3600"]').click();
  await settle(page);
  await over(page, 600 / 3600);
  assert.equal(await tip(page, FLOW).count(), 1);
  await page.keyboard.press('ArrowRight');
  await settle(page);
  assert.equal(await tip(page, FLOW).count(), 0);
});

both('trascinare in verticale non è un clic: l\'intervallo scelto resta', async page => {
  await page.locator('#note-add').click();
  await drag(page, 0.25, 0.5);
  const chosen = (await fields(page)).slice(1, 3), [x, y] = await spot(page, 0.75);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 60, {steps: 3});
  await page.mouse.up();
  assert.deepEqual((await fields(page)).slice(1, 3), chosen);
});

test('rifiutando di lasciare la nota dal Recap, il fuoco va sul titolo della notte', () => withNight('portatile', async page => {
  await page.locator('#note-add').click();
  await fill(page, {text: 'Da non perdere'});
  page.on('dialog', d => d.dismiss());
  await page.locator('nav a[href="#recap"]').click();
  await page.locator('#chart').press('Home');
  await page.locator('#open-night').click();
  await settle(page);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'night-title');
  assert.equal((await fields(page))[3], 'Da non perdere');
}));

both('il grafico del Recap segna le notti con note, senza il mouse e anche dopo una modifica', async page => {
  const toRecap = async () => {
    await page.locator('nav a[href="#recap"]').click();
    await page.locator('#chart').evaluate(chart => chart.scrollIntoView({block: 'center'}));
    await page.locator('#chart').press('End');
    await settle(page);
  };
  const shown = () => page.locator('.chart-note').evaluateAll(list => list.map(m => `${m.dataset.night} ${m.title}`));
  await toRecap();
  assert.deepEqual(await shown(), []);
  assert.doesNotMatch(await page.locator('#readout').textContent(), /nota|note/);

  await page.locator('#open-night').click();
  await page.locator('#note-add').click();
  await fill(page, {text: 'Prima'});
  await save(page);
  await toRecap();
  await page.waitForFunction(() => document.querySelector('.chart-note'));
  assert.deepEqual(await shown(), ['2026-12-20 20 dic 2026: 1 nota']);
  assert.match(await page.locator('#readout').textContent(), / · 1 nota$/);
});

both('la riga delle note non va e viene scorrendo, e se non si leggono il grafico resta', async (page, env) => {
  await page.locator('#note-add').click();
  await fill(page, {text: 'Prima'});
  await save(page);
  await page.locator('nav a[href="#recap"]').click();
  await page.locator('#chart').evaluate(chart => chart.scrollIntoView({block: 'center'}));
  await page.waitForFunction(() => document.querySelector('.chart-note'));
  // Quaranta giorni prima: una notte senza note, fuori dal periodo dell'altra.
  await page.evaluate(async ([module, files]) => {
    const archive = await (await import(module)).openArchive();
    await archive.importSources(files.map(({path, data}) => ({path, file: new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], path.split('/').at(-1))})));
    archive.close();
  }, [env.module, encode([older()])]);
  await page.reload();
  await page.locator('#chart').evaluate(chart => chart.scrollIntoView({block: 'center'}));
  await page.getByRole('button', {name: '30 notti'}).click();
  await page.waitForFunction(() => document.querySelector('.chart-note'));
  const below = () => page.locator('#overview').evaluate(e => e.offsetTop);
  const top = await below();
  await page.locator('#first-night').click();
  await settle(page);
  assert.equal(await page.locator('.chart-note').count(), 0);
  assert.equal(await below(), top);
  if (env.name !== 'portatile') return;
  await page.route('**/api/annotations*', route => route.abort());
  await page.reload();
  await page.waitForFunction(() => /Note non lette/.test(document.getElementById('notes-status').textContent));
  assert.ok(await page.locator('.metric-chart').count() > 0);
});

// Una notte di quaranta giorni prima di quella campione.
function older() {
  const start = Date.UTC(2026, 10, 10, 22);
  return {path: `DATALOG/20261110/${stamp(start)}_PLD.edf`, data: therapyFile('PLD', 0, start, 600)};
}
