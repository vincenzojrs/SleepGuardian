// SPDX-License-Identifier: GPL-3.0-or-later
// Backup e ripristino nei due archivi e dalla pagina, con dati sintetici.
'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const {startServer, tempDir, PICKER} = require('../server-helpers.js');
const {newContext, encode, ORIGIN, BACKENDS} = require('./helpers.js');
const {sampleNight} = require('../synthetic/sample-night.js');
const {writePolar} = require('../synthetic/polar.js');
const {writeRegular} = require('../synthetic/sensor.js');
const {markers} = require('../synthetic/media.js');

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const T0 = Date.UTC(2026, 11, 20, 22), NIGHT = '2026-12-20', OLDER = '2026-12-19';
const synthetic = () => {
  const photo = markers()[0].media[0];
  return {
    sd: encode(sampleNight().filter(f => f.path.endsWith('.edf'))),
    band: encode(writePolar({night: 0, start: T0 - 3600000, fragments: 2, fragmentSeconds: 60, timeZone: 'Europe/Rome'})),
    emg: encode(writeRegular({start: T0 - 3600000, seconds: 30})),
    photo: {name: photo.name, type: photo.type, data: photo.data.toString('base64')},
  };
};

// Importa la notte campione con fascia, sensore, nota con allegato e una notte esclusa.
const seed = page => page.evaluate(async ([data, NIGHT, OLDER, T0]) => {
  const a = window.archive;
  const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
  const file = f => new File([bytes(f.data)], f.path.split('/').at(-1));
  await a.importSources(data.sd.map(f => ({path: f.path, file: file(f)})));
  await a.importPolar(data.band.map(file), {zone: 'Europe/Rome', night: NIGHT});
  await a.importSensor(data.emg.map(file), {night: NIGHT});
  await a.analyzeGlasgow(() => {});
  await a.saveAnnotation({id: crypto.randomUUID(), night: NIGHT, start: T0 + 60000, end: T0 + 90000, title: 'Sintetico', text: 'Nota.',
    media: [new File([bytes(data.photo.data)], data.photo.name, {type: data.photo.type})]}, 0);
  await a.excludeNight(OLDER);
}, [synthetic(), NIGHT, OLDER, T0]);

// Ciò che si vede dell'archivio in window.archive.
const look = page => page.evaluate(async ([T0, N]) => {
  const a = window.archive, [note] = await a.getAnnotations(N);
  const window_ = label => a.getSignalWindow(N, label, T0, T0 + 20000, 100000);
  return JSON.stringify({
    nights: await a.listNights(), trend: await a.getTrend({}, ['usage', 'apnea', 'mean:Press.2s', 'polar:hr']),
    night: {...await a.getNight(N), revision: 0}, settings: await a.getSettings(N), glasgow: await a.getGlasgow(),
    flow: await window_('Flow.40ms'), ecg: await window_('polar:ecg'), emg: await window_('sensor:mV:EMG massetere'),
    excluded: await a.getExcluded(), note,
    media: Array.from(new Uint8Array(await (await a.loadMedia(note.media[0])).arrayBuffer())),
  });
}, [T0, NIGHT]);

async function open(env) {
  const page = await env.context.newPage();
  await page.goto(env.origin + env.blank);
  await page.evaluate(async module => {
    window.M = {...await import('/archive/seal.js'), ...await import('/archive/backup.js')};
    window.archive = await (await import(module)).openArchive();
  }, env.module);
  return page;
}

// Il backup dell'archivio aperto, come ZIP in base64, con la sua chiave.
const pack = page => page.evaluate(async () => {
  const keys = await M.createKeys(), parts = [];
  await window.archive.backup.create(keys, bytes => { parts.push(new Uint8Array(bytes).slice()); }, {});
  const all = new Uint8Array(await new Blob(parts).arrayBuffer());
  return {recovery: keys.recovery, zip: btoa(Array.from(all, c => String.fromCharCode(c)).join(''))};
});

// Prepara in pagina il ripristino: window.restore(opzioni) torna il codice di errore oppure 'fatto'.
const prepare = (page, {zip, recovery}) => page.evaluate(async ([zip, recovery]) => {
  const file = new File([Uint8Array.from(atob(zip), c => c.charCodeAt(0))], 'b.zip');
  const source = await M.openSource([{path: 'b.zip', file}]);
  const header = JSON.parse(new TextDecoder().decode(await source.read('archive.json')));
  window.header = header;
  window.source = source;
  window.recovery = recovery;
  window.restore = async ({key = recovery, damage, abort, meanwhile} = {}) => {
    try {
      const master = await M.unlock(header, key), [version] = await window.archive.backup.versions(master, source);
      const stop = new AbortController();
      let from = source;
      // Il primo blocco di un originale: le tabelle si leggono, il file no.
      if (damage) {
        const published = await (await import('/archive/published.js')).publishedBackend(source, master, version.name);
        const [chunk] = (await published.table('sources'))[0].chunks, path = `blocks/${chunk.slice(0, 2)}/${chunk}`;
        from = {
          names: source.names,
          has: found => !(damage === 'missing' && found === path) && source.has(found),
          async read(found) {
            const bytes = await source.read(found);
            if (damage === 'altered' && found === path) bytes[bytes.length - 1] ^= 1;
            return bytes;
          },
        };
      }
      await window.archive.backup.restore(header, master, from, version.name, {signal: stop.signal, async onProgress() {
        if (abort) stop.abort();
        // Dati comparsi dopo il primo controllo: solo la transazione finale può accorgersene.
        if (meanwhile) await new Promise(resolve => {
          const request = indexedDB.open('sleep-guardian');
          request.onsuccess = () => {
            const tx = request.result.transaction('meta', 'readwrite');
            tx.objectStore('meta').put({id: 'archive', revision: 1, serial: '', device: ''});
            tx.oncomplete = () => { request.result.close(); resolve(); };
          };
        });
      }});
      return 'fatto';
    } catch (e) { return typeof e.code === 'string' ? e.code : `${e.name}: ${e.message}`; }
  };
}, [zip, recovery]);
const restore = (page, options) => page.evaluate(options => window.restore(options), options);
const empty = async page => assert.deepEqual(await page.evaluate(async () => [await window.archive.getRevision(), (await window.archive.listNights()).length]), [0, 0]);
const stored = page => page.evaluate(async () => {
  if (!(await indexedDB.databases()).some(d => d.name === 'sleep-guardian')) return 0;
  const db = await new Promise(resolve => { const r = indexedDB.open('sleep-guardian'); r.onsuccess = () => resolve(r.result); });
  const count = store => new Promise(resolve => { const r = db.transaction(store).objectStore(store).count(); r.onsuccess = () => resolve(r.result); });
  const found = await count('media') + await count('sources');
  db.close();
  return found;
});

for (const name of Object.keys(BACKENDS)) {
  test(`${name}: il ripristino ritrova ciò che c'era, e non tocca un archivio con dati`, async () => {
    const from = await BACKENDS[name](browser), to = await BACKENDS[name](browser);
    try {
      const first = await open(from);
      await seed(first);
      const seen = await look(first), backup = await pack(first);
      await prepare(first, backup);
      assert.equal(await restore(first), 'NOT_EMPTY');
      assert.equal(await look(first), seen);
      const second = await open(to);
      await prepare(second, backup);
      assert.equal(await restore(second), 'fatto');
      assert.deepEqual(JSON.parse(await look(second)), JSON.parse(seen));
      // La chiave dell'archivio resta: il backup dopo usa la stessa.
      assert.deepEqual(await second.evaluate(async () => [await window.archive.backup.header(), window.header].map(h => h && h.id + h.key)),
        await second.evaluate(() => [window.header, window.header].map(h => h.id + h.key)));
    } finally { await from.close(); await to.close(); }
  });

  test(`${name}: file mancante o alterato, chiave errata o annullamento lasciano l'archivio vuoto`, async () => {
    const from = await BACKENDS[name](browser), to = await BACKENDS[name](browser);
    try {
      const first = await open(from);
      await seed(first);
      const second = await open(to);
      await prepare(second, await pack(first));
      for (const [options, code] of [[{damage: 'missing'}, 'MISSING'], [{damage: 'altered'}, 'DAMAGED'],
        [{key: 'non è una chiave'}, 'BAD_KEY'], [{abort: true}, 'AbortError']]) {
        assert.equal((await restore(second, options)).split(':')[0], code);
        await empty(second);
      }
      if (name === 'browser') assert.equal(await stored(second), 0);
      else assert.deepEqual(fs.readdirSync(path.join(to.server.dir, 'media')), []);
      assert.equal(await restore(second), 'fatto');
    } finally { await from.close(); await to.close(); }
  });
}

test('dati comparsi durante il ripristino: la transazione finale rifiuta', async () => {
  const from = await BACKENDS.browser(browser), to = await BACKENDS.browser(browser);
  try {
    const first = await open(from);
    await seed(first);
    const second = await open(to);
    await prepare(second, await pack(first));
    assert.equal(await restore(second, {meanwhile: true}), 'NOT_EMPTY');
    assert.deepEqual([await second.evaluate(async () => (await window.archive.listNights()).length), await stored(second)], [0, 0]);
  } finally { await from.close(); await to.close(); }
});

test('quota esaurita durante la copia o nella transazione finale: archivio vuoto', async () => {
  const from = await BACKENDS.browser(browser), to = await BACKENDS.browser(browser);
  try {
    const first = await open(from);
    await seed(first);
    const second = await open(to);
    await prepare(second, await pack(first));
    await second.evaluate(() => { window.estimate = navigator.storage.estimate.bind(navigator.storage); navigator.storage.estimate = async () => ({quota: 1000, usage: 0}); });
    assert.equal(await restore(second), 'NO_SPACE');
    await second.evaluate(() => { navigator.storage.estimate = window.estimate; window.put = IDBObjectStore.prototype.put; });
    for (const full of ['media', 'sources', 'catalog']) {
      await second.evaluate(full => {
        IDBObjectStore.prototype.put = function (...args) {
          if (this.name === full) throw new DOMException('pieno', 'QuotaExceededError');
          return window.put.apply(this, args);
        };
      }, full);
      assert.equal(await restore(second), 'NO_SPACE', full);
      await second.evaluate(() => { IDBObjectStore.prototype.put = window.put; });
      await empty(second);
      assert.equal(await stored(second), 0, full);
    }
    assert.equal(await restore(second), 'fatto');
  } finally { await from.close(); await to.close(); }
});

// ---- Dalla pagina ----

async function mac({wrapper = PICKER} = {}) {
  const pick = path.join(tempDir(), 'scelta');
  fs.writeFileSync(pick, '');
  const server = await startServer({wrapper, env: {SG_PICK: pick}});
  const context = await browser.newContext(), page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const reload = async () => {
    await page.goto(server.origin + '/app/');
    await page.locator('#folder:enabled').waitFor({state: 'attached'});
    await page.evaluate(async () => { window.archive = await (await import('/archive/open.js')).openArchive(); });
  };
  await reload();
  const choose = () => { const folder = fs.realpathSync(tempDir()); fs.writeFileSync(pick, folder); return folder; };
  return {pick, choose, server, page, errors, reload, close: async () => { await context.close(); await server.stop(); }};
}
// Il solo archivio del browser: nessun server.
async function web() {
  const context = await newContext(browser), page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(ORIGIN + '/app/');
  await page.locator('#folder:enabled').waitFor({state: 'attached'});
  await page.evaluate(async () => { window.archive = await (await import('/archive/open.js')).openArchive(); });
  return {page, errors, close: () => context.close()};
}

// L'avviso sta nel Recap, i riquadri in Impostazioni.
const go = (m, view) => m.page.locator(`nav a[href="#${view}"]`).click();
const press = async (m, name) => { await go(m, name === 'Fai il backup ora' ? 'recap' : 'impostazioni'); await m.page.getByRole('button', {name, exact: true}).click(); };
const says = async (m, id, text) => { await go(m, id === '#backup-reminder' ? 'recap' : 'impostazioni'); await m.page.locator(id).filter({hasText: text}).waitFor({timeout: 60000}); };
const files = folder => fs.readdirSync(folder, {recursive: true}).filter(name => fs.statSync(path.join(folder, name)).isFile()).sort();

// Crea la chiave mostrata nel riquadro e la riscrive.
async function confirmKey(m) {
  const key = await m.page.locator('#backup-recovery').textContent();
  await m.page.locator('#backup-key').fill(key);
  await press(m, 'Conferma');
  return key;
}
// Sceglie cosa ripristinare, scrive la chiave e ripristina la versione in posizione at.
async function bring(m, selector, what, key, at = 0) {
  await go(m, 'impostazioni');
  await m.page.locator(selector).setInputFiles(what);
  await m.page.locator('#backup-key').fill(key);
  await press(m, 'Apri');
  await says(m, '#backup-status', 'Scegli la versione');
  const items = m.page.locator('#backup-versions li');
  assert.match(await items.nth(at).textContent(), /Spazio richiesto.*Libero/);
  const count = await items.count();
  await items.nth(at).getByRole('button').click();
  await says(m, '#status', 'Archivio ripristinato.');
  return count;
}

test('dal Mac in una cartella e nella cartella sincronizzata con la stessa chiave, poi su un Mac vuoto', async () => {
  const a = await mac(), b = await mac(), c = await mac();
  try {
    await seed(a.page);
    await a.reload();
    const seen = await look(a.page), target = a.choose();
    await press(a, 'Crea backup');
    await says(a, '#backup-status', /Spazio richiesto: al massimo .* Libero:/);
    await press(a, 'Avvia il backup');
    const key = await confirmKey(a);
    await says(a, '#backup-status', 'Backup completato: 1 notte');
    for (const name of files(target)) {
      assert.match(name, /^(archive\.json|latest|revisions\/[0-9a-f]{64}|blocks\/[0-9a-f]{2}\/[0-9a-f]{64})$/);
      const bytes = fs.readFileSync(path.join(target, name));
      for (const leak of ['SQLite', '2026-12', 'Sintetico', 'Nota.', 'DATALOG', 'STR.EDF', markers()[0].media[0].name])
        assert.ok(!bytes.includes(leak), `${name}: ${leak}`);
    }

    // La cartella sincronizzata collegata dopo usa la stessa chiave: non ne mostra una nuova.
    const synced = a.choose();
    await press(a, 'Scegli la cartella');
    await says(a, '#sync-status', 'Pubblicato nella cartella');
    assert.equal(await a.page.locator('#sync-recovery').count(), 0);

    await bring(b, '#backup-folder', target, key);
    assert.deepEqual(JSON.parse(await look(b.page)), JSON.parse(seen));
    await says(b, '#sync-status', 'Nessuna cartella collegata');

    // Ricollegata la cartella sincronizzata: le due versioni restano, nessuna sovrascrive l'altra.
    fs.writeFileSync(b.pick, synced);
    await press(b, 'Scegli la cartella');
    await says(b, '#sync-status', 'modificate in parallelo');
    assert.equal(await b.page.locator('#sync-versions li').count(), 2);

    // Dalla cartella sincronizzata si recupera anche la versione che non è l'ultima.
    assert.equal(await bring(c, '#backup-folder', synced, key, 1), 2);
    assert.deepEqual(JSON.parse(await look(c.page)).nights, JSON.parse(seen).nights);
    assert.deepEqual([...a.errors, ...b.errors, ...c.errors], []);
  } finally { await a.close(); await b.close(); await c.close(); }
});

test('dal browser in un file ZIP, che si ripristina nel browser e sul Mac; una cartella anche nel browser', async () => {
  const first = await web(), second = await web(), third = await web(), onMac = await mac();
  try {
    await seed(first.page);
    await first.page.reload();
    await first.page.locator('#folder:enabled').waitFor({state: 'attached'});
    await first.page.evaluate(async () => { window.archive = await (await import('/archive/open.js')).openArchive(); });
    const seen = await look(first.page);
    await press(first, 'Crea backup');
    await says(first, '#backup-status', /Spazio richiesto: al massimo .* Libero:/);
    await press(first, 'Avvia il backup');
    const download = first.page.waitForEvent('download');
    const key = await confirmKey(first);
    const file = path.join(tempDir(), 'backup.zip');
    await (await download).saveAs(file);
    await says(first, '#backup-status', 'Backup completato');

    await bring(second, '#backup-zip', file, key);
    assert.deepEqual(JSON.parse(await look(second.page)), JSON.parse(seen));
    await bring(onMac, '#backup-zip', file, key);
    assert.deepEqual(JSON.parse(await look(onMac.page)), JSON.parse(seen));

    // La cartella scritta dal Mac si ripristina nel solo browser.
    const target = onMac.choose();
    await press(onMac, 'Crea backup');
    await press(onMac, 'Avvia il backup');
    await says(onMac, '#backup-status', 'Backup completato');
    await bring(third, '#backup-folder', target, key);
    assert.deepEqual(JSON.parse(await look(third.page)), JSON.parse(seen));
    assert.deepEqual([...first.errors, ...second.errors, ...third.errors, ...onMac.errors], []);
  } finally { await first.close(); await second.close(); await third.close(); await onMac.close(); }
});

test('"Annulla" ferma il backup e il ripristino senza lasciare niente a metà', async () => {
  // Ogni file scritto dal server costa un po', così c'è il tempo di annullare.
  const slow = PICKER + '\nimport os,time\n_sync=os.fsync\nos.fsync=lambda fd:(time.sleep(0.4),_sync(fd))[1]';
  const a = await mac({wrapper: slow}), b = await mac({wrapper: slow});
  try {
    await seed(a.page);
    await a.reload();
    const target = a.choose();
    await press(a, 'Crea backup');
    await press(a, 'Avvia il backup');
    const key = await confirmKey(a);
    await says(a, '#backup-status', 'File');
    await press(a, 'Annulla');
    await says(a, '#backup-status', 'Annullato');
    assert.ok(!files(target).includes('latest'));
    await press(a, 'Chiudi');
    await press(a, 'Crea backup');
    await press(a, 'Avvia il backup');
    await says(a, '#backup-status', 'Backup completato');

    await go(b, 'impostazioni');
    await b.page.locator('#backup-folder').setInputFiles(target);
    await b.page.locator('#backup-key').fill(key);
    await press(b, 'Apri');
    await b.page.getByRole('button', {name: 'Ripristina questa versione'}).click();
    await says(b, '#backup-status', 'File');
    await press(b, 'Annulla');
    await says(b, '#backup-status', 'Annullato');
    await empty(b.page);
    assert.deepEqual([...a.errors, ...b.errors], []);
  } finally { await a.close(); await b.close(); }
});

test('se il browser nega il file privato la pagina parte lo stesso', async () => {
  const context = await newContext(browser);
  const deny = "navigator.storage.getDirectory = () => Promise.reject(new DOMException('negato', 'UnknownError'));\n";
  await context.addInitScript(deny);
  await context.route(ORIGIN + '/app/backup-worker.js', route => route.fulfill({contentType: 'text/javascript',
    body: "import './deny.js';\n" + fs.readFileSync(path.join(__dirname, '../../app/backup-worker.js'), 'utf8')}));
  await context.route(ORIGIN + '/app/deny.js', route => route.fulfill({contentType: 'text/javascript', body: deny}));
  try {
    const page = await context.newPage();
    await page.goto(ORIGIN + '/app/');
    await page.locator('#folder:enabled').waitFor({state: 'attached', timeout: 10000});
    await go({page}, 'impostazioni');
    await page.locator('#backup-zip').waitFor({timeout: 10000});
    await page.evaluate(async () => { window.archive = await (await import('/archive/open.js')).openArchive(); });
    await seed(page);
    await page.reload();
    await page.getByRole('button', {name: 'Crea backup'}).click();
    await page.getByRole('button', {name: 'Avvia il backup'}).click();
    const key = await page.locator('#backup-recovery').textContent();
    await page.locator('#backup-key').fill(key);
    await page.getByRole('button', {name: 'Conferma'}).click();
    await page.locator('#backup-status').filter({hasText: 'finestra privata'}).waitFor({timeout: 20000});
  } finally { await context.close(); }
});

test('una cartella scelta da un\'altra scheda non prende il posto di quella mostrata', async () => {
  const a = await mac();
  try {
    await seed(a.page);
    await a.reload();
    const first = a.choose();
    await press(a, 'Crea backup');
    await says(a, '#backup-status', 'Spazio richiesto');
    const second = a.choose();
    await a.page.evaluate(async () => { await window.archive.backup.choose(); });
    await press(a, 'Avvia il backup');
    await confirmKey(a);
    await says(a, '#backup-status', 'cambiata');
    assert.deepEqual([files(first), files(second)], [[], []]);
  } finally { await a.close(); }
});

test('per lo ZIP conta lo spazio del browser, non quello del server', async () => {
  const a = await mac({wrapper: 'import shutil\nshutil.which=lambda *a,**k:None'});
  try {
    await seed(a.page);
    await a.page.addInitScript(() => { navigator.storage.estimate = async () => ({quota: 1000, usage: 0}); });
    await a.reload();
    await press(a, 'Crea backup');
    await says(a, '#backup-status', 'Libero: 1 MB');
  } finally { await a.close(); }
});

test('nel browser il ripristino conta due volte gli originali e si ferma prima di copiare', async () => {
  const from = await BACKENDS.browser(browser), to = await BACKENDS.browser(browser);
  try {
    const first = await open(from);
    await seed(first);
    const originals = await first.evaluate(async () => { const found = await (await import('/archive/browser.js')).openArchive(); return (await found.backup.estimate()); });
    const second = await open(to);
    await prepare(second, await pack(first));
    await second.evaluate(async () => {
      const [version] = await window.archive.backup.versions(await M.unlock(window.header, window.recovery), window.source);
      navigator.storage.estimate = async () => ({quota: version.size + version.originals / 2, usage: 0});
      window.puts = 0;
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) { if (this.name !== 'meta') window.puts++; return put.apply(this, args); };
    });
    assert.ok(originals);
    assert.equal(await restore(second), 'NO_SPACE');
    assert.equal(await second.evaluate(() => window.puts), 0);
  } finally { await from.close(); await to.close(); }
});

test('una seconda scheda non cancella lo ZIP pronto da scaricare', async () => {
  const a = await web();
  try {
    await seed(a.page);
    await a.page.reload();
    await a.page.locator('#folder:enabled').waitFor({state: 'attached'});
    await press(a, 'Crea backup');
    await press(a, 'Avvia il backup');
    await confirmKey(a);
    await says(a, '#backup-status', 'Backup completato');
    const other = await a.page.context().newPage();
    await other.goto(ORIGIN + '/app/');
    await other.locator('#folder:enabled').waitFor({state: 'attached'});
    const size = () => a.page.evaluate(async () => (await (await fetch(document.querySelector('#backup-actions a').href)).blob()).size);
    assert.ok(await size() > 0);
    // Né lo riscrive: lo dice, e il primo resta scaricabile. Chiuso quello, si può.
    const b = {page: other};
    await press(b, 'Crea backup');
    await press(b, 'Avvia il backup');
    await says(b, '#backup-status', 'un\'altra scheda');
    assert.ok(await size() > 0);
    await press(a, 'Chiudi');
    await press(b, 'Chiudi');
    await press(b, 'Crea backup');
    await press(b, 'Avvia il backup');
    await says(b, '#backup-status', 'Backup completato');
  } finally { await a.close(); }
});

test('una cartella cambiata mentre si copia: il backup non risulta riuscito', async () => {
  const env = await BACKENDS.portatile(browser);
  try {
    const pick = path.join(tempDir(), 'scelta'), first = fs.realpathSync(tempDir()), second = fs.realpathSync(tempDir());
    await env.server.stop();
    env.server = await startServer({dir: env.server.dir, wrapper: PICKER, env: {SG_PICK: pick}});
    env.origin = env.server.origin;
    const page = await open(env);
    await seed(page);
    fs.writeFileSync(pick, first);
    await page.evaluate(() => window.archive.backup.choose());
    await page.exposeFunction('other', () => fs.writeFileSync(pick, second));
    // Una finestra rimasta aperta da una pagina ricaricata: risponde senza il lucchetto.
    const code = await page.evaluate(async folder => {
      let changed = false;
      try {
        await window.archive.backup.create(await M.createKeys(), null, {folder, async onProgress() {
          if (changed) return;
          changed = true;
          await window.other();
          await fetch('/api/backup/choose', {method: 'POST', headers: {'X-Sleep-Guardian': '1'}, body: '{}'});
        }});
        return 'fatto';
      } catch (e) { return e.code; }
    }, first);
    assert.equal(code, 'CONFLICT');
    // Nella cartella arrivata a metà non finisce niente, e non è quella che si ricorda.
    assert.deepEqual([fs.readdirSync(second), await page.evaluate(async () => (await window.archive.backup.state()).folder)], [[], null]);
  } finally { await env.close(); }
});

// ---- Scadenze, pulizia e prova (ADR 0012) ----

// Riporta indietro di mesi le date dello stato, come se il tempo fosse passato.
const age = (page, months) => page.evaluate(async months => {
  const found = await (await (window.portable ? import('/archive/open.js') : import('/archive/browser.js'))).openArchive();
  const state = await found.backend.backupState(), back = iso => { const d = new Date(iso); d.setDate(d.getDate() - 32 * months); return d.toISOString(); };
  for (const name of ['valid', 'since', 'tested']) if (state[name]) state[name] = back(state[name]);
  await found.backend.saveBackupState(state);
}, months);
// Nel Recap: a vista nascosta "non si vede" passerebbe sempre.
const gone = async m => { await go(m, 'recap'); await m.page.locator('#backup-reminder').waitFor({state: 'hidden'}); };
const remind = async m => { await go(m, 'recap'); return m.page.locator('#backup-reminder button'); };
const ready = async m => {
  await m.page.reload();
  await m.page.locator('#folder:enabled').waitFor({state: 'attached'});
  await go(m, 'impostazioni');
  await m.page.evaluate(async () => { window.archive = await (await import('/archive/open.js')).openArchive(); });
};

test('sul Mac: avviso dopo un mese, un clic sulla cartella ricordata, disco staccato', async () => {
  const a = await mac();
  try {
    await a.page.evaluate(() => { window.portable = true; });
    await seed(a.page);
    await a.page.addInitScript(() => { window.portable = true; });
    await ready(a);
    await says(a, '#backup-reminder', 'Non c\'è ancora un backup valido');
    const target = a.choose();
    await press(a, 'Fai il backup ora');
    await press(a, 'Avvia il backup');
    const key = await confirmKey(a);
    await says(a, '#backup-status', 'Backup completato');
    await gone(a);

    // Scelta un'altra cartella e annullato: il clic unico torna su quella buona.
    await press(a, 'Chiudi');
    const other = a.choose();
    await press(a, 'Crea backup');
    await says(a, '#backup-status', 'Spazio richiesto');
    await press(a, 'Annulla');
    await age(a.page, 1);
    await ready(a);
    await says(a, '#backup-reminder', 'Ultimo backup valido');
    await (await remind(a)).dblclick();
    await says(a, '#backup-status', 'Backup completato');
    assert.deepEqual([files(other), fs.readdirSync(path.join(target, 'revisions')).length], [[], 2]);
    await age(a.page, 1);
    await ready(a);
    // Staccato il disco, al suo posto resta una cartella vuota: non ci si scrive.
    fs.renameSync(target, target + '-via');
    await press(a, 'Fai il backup ora');
    await says(a, '#backup-status', 'Collega il disco del backup');
    fs.mkdirSync(target);
    await press(a, 'Riprova');
    await says(a, '#backup-status', 'non c\'è il backup di questo archivio');
    // Un'altra scheda sta scrivendo: il clic lo dice invece di restare muto.
    await a.page.evaluate(() => { navigator.locks.request('sleep-guardian:portable:import', () => new Promise(done => { window.release = done; })); });
    await press(a, 'Chiudi');
    await (await remind(a)).click();
    await says(a, '#backup-status', 'Attendo');
    await a.page.evaluate(() => window.release());
    await says(a, '#backup-status', 'non c\'è il backup di questo archivio');
    assert.deepEqual(files(target), []);
    await says(a, '#backup-reminder', 'non riuscito');
    fs.rmSync(target, {recursive: true});
    await press(a, 'Chiudi');
    await (await remind(a)).click();
    await says(a, '#backup-status', 'Collega il disco del backup');
    fs.renameSync(target + '-via', target);
    // Doppio clic su "Riprova", col disco tornato: un backup solo.
    const versions = () => fs.readdirSync(path.join(target, 'revisions')).length, before = versions();
    await a.page.getByRole('button', {name: 'Riprova'}).dblclick();
    await says(a, '#backup-status', 'Backup completato');
    await gone(a);
    await a.page.waitForTimeout(500);
    assert.equal(versions(), before + 1);

    // La pulizia: anteprima, poi conferma. Le versioni sono dello stesso mese.
    await press(a, 'Chiudi');
    // Una finestra di scelta rimasta aperta cambia cartella dopo l'anteprima: non si toglie niente.
    const copy = fs.realpathSync(tempDir());
    fs.cpSync(target, copy, {recursive: true});
    fs.writeFileSync(a.pick, copy);
    const swapped = await a.page.evaluate(async () => {
      const {loadKey} = await import('/archive/keys.js'), header = await window.archive.backup.header();
      const keys = {header, master: await loadKey(header.id)}, shown = await window.archive.backup.cleanupPreview(keys);
      await fetch('/api/backup/choose', {method: 'POST', headers: {'X-Sleep-Guardian': '1'}, body: '{}'});
      try { await window.archive.backup.cleanup(keys, {...shown, folder: '/altrove'}); return 'fatto'; } catch (e) { return e.code; }
    });
    assert.deepEqual([swapped, fs.readdirSync(path.join(copy, 'revisions')).length], ['CONFLICT', 3]);
    await press(a, 'Pulisci il backup');
    await says(a, '#backup-status', 'toglie 2 versioni');
    assert.equal(fs.readdirSync(path.join(target, 'revisions')).length, 3);
    await press(a, 'Togli');
    await says(a, '#backup-status', 'Pulizia completata');
    assert.equal(fs.readdirSync(path.join(target, 'revisions')).length, 1);

    // La prova di recupero vuole la chiave riscritta.
    await press(a, 'Chiudi');
    await press(a, 'Prova il recupero');
    await a.page.locator('#backup-key').fill('non è una chiave');
    await press(a, 'Apri');
    await says(a, '#backup-status', /chiave/i);
    await a.page.locator('#backup-key').fill(key);
    await press(a, 'Apri');
    await says(a, '#backup-status', 'Prova di recupero riuscita');
    await press(a, 'Chiudi');
    await says(a, '#backup-status', 'Ultima prova di recupero');

    const b = await mac();
    try { await bring(b, '#backup-folder', target, key); } finally { await b.close(); }
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('nel browser lo ZIP vale solo dopo che è stato riletto', async () => {
  const a = await web();
  try {
    await seed(a.page);
    await ready(a);
    const revision = () => a.page.evaluate(() => window.archive.getRevision());
    const before = await revision();
    await press(a, 'Fai il backup ora');
    const download = a.page.waitForEvent('download');
    const key = await confirmKey(a);
    const file = path.join(tempDir(), 'backup.zip'), broken = path.join(tempDir(), 'rotto.zip');
    await (await download).saveAs(file);
    await says(a, '#backup-status', 'Backup completato');
    await says(a, '#backup-reminder', 'non conta ancora');
    await press(a, 'Chiudi');
    fs.writeFileSync(broken, fs.readFileSync(file).subarray(0, -1000));
    await a.page.locator('#backup-check').setInputFiles(broken);
    await says(a, '#backup-status', /ZIP|file|backup/);
    await says(a, '#backup-reminder', 'non conta ancora');
    await press(a, 'Chiudi');
    await a.page.locator('#backup-check').setInputFiles(file);
    await says(a, '#status', 'Backup controllato');
    await gone(a);

    // Tre mesi dopo: la prova con lo ZIP scelto a mano.
    await age(a.page, 4);
    await ready(a);
    await says(a, '#backup-reminder', 'provare il recupero');
    await press(a, 'Prova il recupero');
    await a.page.locator('#backup-key').fill(key);
    await press(a, 'Apri');
    await a.page.locator('#backup-test').setInputFiles(file);
    await says(a, '#backup-status', 'Prova di recupero riuscita');
    assert.equal(await revision(), before);
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('un tentativo interrotto si dice, lo stato di un altro archivio no, un backup vecchio non fa arretrare la data', async () => {
  const a = await web();
  try {
    await seed(a.page);
    await ready(a);
    const save = patch => a.page.evaluate(async patch => {
      const found = await (await import('/archive/browser.js')).openArchive();
      await found.backend.saveBackupState({...await found.backend.backupState(), ...patch});
    }, patch);
    const state = () => a.page.evaluate(() => window.archive.backup.state());
    const zip = await a.page.evaluate(async () => {
      const {createKeys} = await import('/archive/seal.js'), keys = await createKeys(), parts = [];
      await window.archive.backup.connect(keys.header);
      await window.archive.backup.create(keys, bytes => { parts.push(new Uint8Array(bytes).slice()); }, {});
      window.master = keys.master;
      window.zip = new File(parts, 'b.zip');
      return (await window.archive.backup.state()).last.outcome;
    });
    assert.equal(zip, 'unverified');
    await save({last: {at: '2026-01-01T00:00:00.000Z', outcome: 'running'}});
    assert.equal((await state()).last.outcome, 'interrupted');
    // Una data nel futuro (orologio sbagliato) non resta; una passata più recente dello ZIP sì.
    await save({valid: '2099-01-01T00:00:00.000Z'});
    const newer = new Date().toISOString();
    await save({valid: newer, last: {at: '2026-01-01T00:00:00.000Z', outcome: 'unverified'}});
    const verify = () => a.page.evaluate(async () => {
      const {openSource} = await import('/archive/backup.js');
      try { await window.archive.backup.verify(window.master, await openSource([{path: 'b.zip', file: window.zip}])); return 'fatto'; }
      catch (e) { return e.code; }
    });
    assert.equal(await verify(), 'fatto');
    assert.deepEqual([(await state()).valid, (await state()).last.outcome], [newer, 'ok']);
    await save({valid: '2099-01-01T00:00:00.000Z'});
    assert.equal(await verify(), 'fatto');
    assert.ok((await state()).valid < newer);
    // Un archivio con un'altra chiave: il file non è suo, e lo stato di prima non si mostra.
    await a.page.evaluate(async () => window.archive.backup.connect((await (await import('/archive/seal.js')).createKeys()).header));
    assert.equal(await verify(), 'OTHER_ARCHIVE');
    assert.deepEqual(await state(), {folder: undefined});
    // Il controllo di uno ZIP resta disponibile anche dopo un altro tentativo.
    await save({last: {at: newer, outcome: 'stopped'}});
    await ready(a);
    await a.page.locator('#backup-check').waitFor();
  } finally { await a.close(); }
});

test('se il server non risponde subito dopo il clic restano i comandi per riprovare', async () => {
  const a = await mac();
  try {
    await seed(a.page);
    await a.reload();
    a.choose();
    await press(a, 'Crea backup');
    await says(a, '#backup-status', 'Spazio richiesto');
    await a.page.route('**/api/folder', route => route.abort());
    await press(a, 'Avvia il backup');
    await says(a, '#backup-status', 'non risponde');
    await a.page.unroute('**/api/folder');
    await press(a, 'Chiudi');
    await press(a, 'Crea backup');
    await says(a, '#backup-status', 'Spazio richiesto');
  } finally { await a.close(); }
});
