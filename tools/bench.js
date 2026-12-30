// SPDX-License-Identifier: GPL-3.0-or-later
// Misure della 2.0, nelle due modalità: node tools/bench.js <cartella dati> <risultati.json> [ripetizioni] [modalità]
// Solo in locale: i dati vengono da tools/generate.js, serve npm install.
'use strict';
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require('playwright');
const {startServer} = require('../tests/server-helpers.js');
const {markers} = require('../tests/synthetic/media.js');
const {percentile, memory} = require('./measure.js');

const ROOT = path.resolve(__dirname, '..');
const PORT = 18912; // fissa: l'origine dell'archivio del browser resta la stessa tra un avvio e l'altro
const IMPORT_LIMIT = 6 * 3600000, SCENARIO_LIMIT = 15 * 60000, STEP_LIMIT = 120000;
// Soglie P95 del metodo di lavoro, in ms.
const LIMITS = {'avvio fino ai trend': 2000, 'cambio notte': 500, 'due minuti di ECG': 500, 'due minuti di EMG': 500,
  'aggiornamento del trend': 200, 'movimento del cursore': 16, 'salvataggio di un testo': 100};

// Importato per primo nei worker e nella pagina: conta le letture da IndexedDB e i byte letti dai file.
const COUNT = `const channel = new BroadcastChannel('sg-bench');
const report = (reads, bytes) => channel.postMessage({reads, bytes});
for (const [type, names] of [[IDBObjectStore, ['get', 'getAll', 'openCursor']], [IDBIndex, ['get', 'getAll', 'openCursor']]])
  for (const name of names) { const original = type.prototype[name]; type.prototype[name] = function (...args) { report(1, 0); return original.apply(this, args); }; }
for (const name of ['arrayBuffer', 'text', 'stream']) {
  const original = Blob.prototype[name];
  Blob.prototype[name] = function (...args) { report(0, this.size); return original.apply(this, args); };
}
`;

// Disegnato davvero: nel canvas ci sono punti del colore dei dati, non solo griglia e scritte.
function drawn([selector, colors]) {
  const canvases = [...document.querySelectorAll(selector)];
  return canvases.length > 0 && canvases.every(canvas => {
    if (!canvas.width || !canvas.height) return false;
    const probe = canvas.parentElement.appendChild(document.createElement('i'));
    const wanted = colors.map(name => { probe.style.color = `var(${name})`; return getComputedStyle(probe).color.match(/\d+/g).map(Number); });
    probe.remove();
    const {data} = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    let found = 0;
    for (let i = 0; i < data.length; i += 4)
      if (data[i + 3] && wanted.some(([r, g, b]) => Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) < 12) && ++found > 20) return true;
    return false;
  });
}
const RECAP = ['#chart .metric-chart canvas', ['--accento', '--dato-passato']];
const plot = signal => [`.signal[data-signal="${signal}"] .plot canvas`, ['--curve']];

// Cancella il grafico, agisce e aspetta che sia ridisegnato: un disegno di prima non vale.
const redraw = (page, target, action) => page.evaluate(`(async () => {
  const drawn = ${drawn}, target = ${JSON.stringify(target)};
  for (const canvas of document.querySelectorAll(target[0])) canvas.width = canvas.width;
  const started = performance.now();
  (${action})();
  while (!drawn(target)) {
    if (performance.now() - started > ${STEP_LIMIT}) throw Error('Grafico vuoto: ' + target[0]);
    await new Promise(requestAnimationFrame);
  }
  return performance.now() - started;
})()`);
const click = selector => `() => document.querySelector('${selector}').click()`;

function serve() {
  const types = {'.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.woff2': 'font/woff2'};
  const server = http.createServer((request, response) => {
    let {pathname} = new URL(request.url, 'http://x');
    if (pathname === '/__count.js') return response.writeHead(200, {'content-type': 'text/javascript'}).end(COUNT);
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = path.join(ROOT, pathname);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return response.writeHead(404).end();
    const body = fs.readFileSync(file);
    response.writeHead(200, {'content-type': types[path.extname(file)] ?? 'application/octet-stream'})
      .end(pathname.endsWith('-worker.js') ? `import '/__count.js';\n${body}` : body);
  });
  return new Promise(resolve => server.listen(PORT, '127.0.0.1', () => resolve(server)));
}

async function bench({data, reps = 30, modes = ['browser', 'portatile'], save = () => {}, log = () => {}}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-bench-'));
  const nights = fs.readdirSync(path.join(data, 'pap/DATALOG')).length;
  const report = {notti: nights, ripetizioni: reps, chromium: '', scenari: [], import: [], limiti: []};
  let peak = {server: 0, browser: 0};
  const sample = () => { const now = memory(); for (const key of Object.keys(peak)) peak[key] = Math.max(peak[key], now[key]); };
  const sampler = setInterval(sample, 500);
  const statics = await serve();

  for (const mode of modes) {
    let context, server, traffic = {richieste: 0, byte: 0};
    const profile = path.join(tmp, mode, 'profilo'), dir = path.join(tmp, mode, 'archivio');
    fs.mkdirSync(dir, {recursive: true});
    const stop = async () => { await context?.close(); await server?.stop(); context = server = undefined; };
    // Browser e server nuovi: nessuna cache in memoria. I dati restano sul disco.
    const launch = async () => {
      await stop();
      if (mode === 'portatile') server = await startServer({dir});
      context = await chromium.launchPersistentContext(profile, {channel: 'chromium', viewport: {width: 1500, height: 1000}, deviceScaleFactor: 2});
      report.chromium = context.browser()?.version() ?? report.chromium;
      await context.addInitScript(`window.sgReads = {richieste: 0, byte: 0};
        new BroadcastChannel('sg-bench').onmessage = ({data}) => { window.sgReads.richieste += data.reads; window.sgReads.byte += data.bytes; };`);
      if (mode === 'browser') await context.addInitScript(COUNT);
      else context.on('requestfinished', request => request.sizes().then(size => {
        traffic.richieste++; traffic.byte += size.responseBodySize + size.requestBodySize;
      }, () => {}));
      const page = context.pages()[0] ?? await context.newPage();
      page.setDefaultTimeout(IMPORT_LIMIT);
      page.on('dialog', dialog => dialog.accept());
      page.on('pageerror', error => report.limiti.push(`${mode}, errore nella pagina: ${error.message.slice(0, 200)}`));
      return page;
    };
    const url = () => (server?.origin ?? `http://localhost:${PORT}`) + '/app/';
    const open = async (page, path_ = '') => {
      await page.goto(url() + path_);
      await page.locator('#folder:enabled').waitFor({state: 'attached'});
      await page.waitForFunction(drawn, RECAP, {polling: 'raf', timeout: STEP_LIMIT});
      return page;
    };
    const openNight = async page => {
      await page.locator('#open-night').click();
      await page.waitForFunction(drawn, plot('Flow.40ms'), {polling: 'raf', timeout: STEP_LIMIT});
    };
    const reads = async page => {
      // I messaggi del canale arrivano dopo il lavoro.
      await page.waitForTimeout(100);
      if (mode === 'browser') return page.evaluate(() => { const found = {...window.sgReads}; window.sgReads = {richieste: 0, byte: 0}; return found; });
      const found = traffic; traffic = {richieste: 0, byte: 0}; return found;
    };
    // before prepara, e non è misurato; step restituisce i millisecondi.
    const scenario = async (name, cache, before, step) => {
      const times = [], net = {richieste: [], byte: []}, started = Date.now();
      let error, page;
      peak = {server: 0, browser: 0};
      try {
        while (times.length < reps && Date.now() - started < SCENARIO_LIMIT) {
          page = await before(times.length, page);
          await reads(page);
          times.push(await step(page, times.length));
          sample();
          const found = await reads(page);
          for (const key of Object.keys(net)) net[key].push(found[key]);
        }
      } catch (e) {
        error = e.message.split('\n')[0];
      }
      const row = {modalita: mode, scenario: name, cache, n: times.length, soglia: LIMITS[name], memoriaPicco: {...peak}};
      if (times.length) Object.assign(row, {mediana: percentile(times, 0.5), p95: percentile(times, 0.95),
        richieste: percentile(net.richieste, 0.5), byte: percentile(net.byte, 0.5)});
      if (error) row.limite = error;
      report.scenari.push(row);
      save(report);
      log(`${mode} | ${name} | ${cache} | n=${row.n} | ${row.mediana?.toFixed(1)} / ${row.p95?.toFixed(1)} ms ${error ?? ''}`);
    };

    try {
      let page = await launch();
      await page.goto(url());
      // Un import dalla pagina: il tempo, il picco di memoria e ciò che la pagina dice.
      const imported = async (what, run) => {
        peak = {server: 0, browser: 0};
        const started = Date.now();
        await run();
        report.import.push({modalita: mode, cosa: what, secondi: (Date.now() - started) / 1000, memoriaPicco: {...peak}});
        save(report);
        log(`${mode} | import ${what} | ${report.import.at(-1).secondi.toFixed(0)} s`);
      };
      const status = pattern => page.waitForFunction(source => {
        const text = document.getElementById('status').textContent;
        if (!document.getElementById('import-failed').hidden) throw Error(text);
        return new RegExp(source).test(text);
      }, pattern.source, {polling: 500});
      const card = () => page.locator('#folder:enabled').setInputFiles(path.join(data, 'pap'));
      await imported('PAP', async () => { await card(); await status(/Importate \d/); });
      await imported('Glasgow', () => page.waitForFunction(() => !document.getElementById('glasgow-status').textContent, null, {polling: 500}));
      // Quante notti hanno davvero il loro risultato: un'attesa finita prima non passa per un calcolo veloce.
      report.import.at(-1).risultati = await page.evaluate(async () => {
        const archive = await (await import('/archive/open.js')).openArchive(), found = (await archive.getGlasgow()).length;
        archive.close();
        return found;
      });
      await imported('PAP invariato', async () => { await page.evaluate(() => { document.getElementById('status').textContent = ''; }); await card(); await status(/Importate 0/); });
      const linked = async (input, files, kind) => {
        await page.locator(input).setInputFiles(files);
        await page.locator(`#${kind}-confirm:enabled`).click();
        await page.locator(`#${kind}-preview`).waitFor({state: 'hidden'});
      };
      await imported('Polar', () => linked('#polar-folder', path.join(data, 'polar'), 'polar'));
      const [emg] = fs.readdirSync(path.join(data, 'emg'));
      await imported('EMG', () => linked('#sensor-files', ['manifest.json', 'emg.i16'].map(f => path.join(data, 'emg', emg, f)), 'sensor'));
      // Note con allegati sull'ultima notte: il salvataggio di un testo parte da qui.
      await page.evaluate(async list => {
        const archive = await (await import('/archive/open.js')).openArchive(), {key} = (await archive.listNights()).at(-1);
        const {origin} = await archive.getNight(key);
        for (const [i, m] of list.entries()) await archive.saveAnnotation({id: crypto.randomUUID(), night: key, start: origin + i * 60000, end: origin + i * 60000,
          title: m.title, text: m.note, media: m.media.map(a => new File([Uint8Array.from(atob(a.data), c => c.charCodeAt(0))], a.name, {type: a.type}))}, 0);
        archive.close();
      }, markers().map(m => ({...m, media: m.media.map(a => ({name: a.name, type: a.type, data: a.data.toString('base64')}))})));

      // Avvio: dalla navigazione ai grafici del Recap disegnati.
      const started = async page => {
        await page.goto(url());
        await page.waitForFunction(drawn, RECAP, {polling: 'raf', timeout: STEP_LIMIT});
        return page.evaluate(() => performance.now());
      };
      await scenario('avvio fino ai trend', 'vuota', () => launch(), started);
      await scenario('avvio fino ai trend', 'calda', async (i, page) => page ?? await open(await launch()), started);

      // Cambio notte: la prima apertura nella sessione, poi la stessa riaperta.
      const inNight = async (i, page) => { if (page) return page; page = await open(await launch()); await openNight(page); return page; };
      const to = (page, direction) => redraw(page, plot('Flow.40ms'), click(`#night-${direction}`));
      await scenario('cambio notte', 'vuota', inNight, page => to(page, 'previous'));
      await scenario('cambio notte', 'calda', inNight, (page, i) => to(page, i % 2 ? 'next' : 'previous'));

      await scenario('movimento del cursore', 'calda', inNight, (page, i) => page.evaluate(i => new Promise((resolve, reject) => {
        const host = document.querySelector('.signal[data-signal="Flow.40ms"] .plot'), label = host.querySelector('.cursor-time');
        const box = host.getBoundingClientRect(), x = box.left + 70 + (i * 97) % (box.width - 90);
        const timer = setTimeout(() => reject(Error('Il cursore non risponde')), 30000);
        const started = performance.now();
        new MutationObserver((_, observer) => { observer.disconnect(); clearTimeout(timer); resolve(performance.now() - started); })
          .observe(label, {childList: true, characterData: true, subtree: true});
        host.dispatchEvent(new PointerEvent('pointermove', {clientX: x, clientY: box.top + 50, bubbles: true}));
      }), i));

      // Due minuti: dalla notte intera alla finestra. Vuota: pagina nuova; calda: la stessa richiesta ripetuta.
      for (const [name, signal] of [['due minuti di ECG', 'polar:ecg'], ['due minuti di EMG', 'sensor:µV:EMG']]) {
        const target = plot(signal);
        const two = page => redraw(page, target, click('#span button[value="120"]'));
        const whole = async page => { await redraw(page, plot('Flow.40ms'), click('#span button[value="all"]')); return page; };
        await scenario(name, 'vuota', async () => { const page = await open(await launch()); await openNight(page); return page; }, two);
        await scenario(name, 'calda', async (i, page) => { if (!page) { page = await inNight(0); await two(page); } return whole(page); }, two);
      }

      await scenario('aggiornamento del trend', 'calda', async (i, page) => page ?? await open(await launch()),
        // Il periodo più lungo e quello iniziale, a turno.
        (page, i) => redraw(page, RECAP, click(`#period-span button[value="${i % 2 ? 90 : 365}"]`)));

      await scenario('salvataggio di un testo', 'calda', async (i, page) => {
        page ??= await inNight(0);
        await page.locator('#note-list button', {hasText: 'Modifica'}).first().evaluate(b => b.click());
        await page.locator('#note-title').fill('Sintetico: modifica ' + i);
        return page;
      }, page => page.evaluate(() => new Promise((resolve, reject) => {
        const form = document.getElementById('note-form'), started = performance.now();
        const timer = setTimeout(() => reject(Error('Testo non salvato')), 30000);
        new MutationObserver((_, observer) => { if (form.hidden) { observer.disconnect(); clearTimeout(timer); resolve(performance.now() - started); } })
          .observe(form, {attributes: true});
        document.getElementById('note-save').click();
      })));
    } catch (error) {
      report.limiti.push(`${mode}: ${error.message.split('\n')[0]}`);
    } finally {
      await stop();
      save(report);
    }
  }
  clearInterval(sampler);
  statics.close();
  fs.rmSync(tmp, {recursive: true, force: true});
  return report;
}

module.exports = {bench, drawn};

if (require.main === module) {
  const [data, out, reps, mode] = process.argv.slice(2);
  if (!data || !out) throw Error('Uso: node tools/bench.js <cartella dati> <risultati.json> [ripetizioni] [browser|portatile]');
  // Senza questo il Mac va in stop durante le prove lunghe e falsa i tempi.
  spawn('caffeinate', ['-dis', '-w', String(process.pid)], {stdio: 'ignore'}).unref();
  bench({data: path.resolve(data), reps: Number(reps || 30), ...(mode && {modes: [mode]}), log: console.log,
    save: report => fs.writeFileSync(out, JSON.stringify(report, null, 1) + '\n')})
    .then(report => { if (report.limiti.length || report.scenari.some(row => row.limite)) process.exitCode = 1; });
}
