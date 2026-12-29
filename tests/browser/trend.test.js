// SPDX-License-Identifier: GPL-3.0-or-later
// Il grafico dei trend provato dalla pagina. I disegni si contano spiando il canvas.
'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const {createHash} = require('node:crypto');
const path = require('node:path');
const {chromium} = require('playwright');
const {ORIGIN, newContext, encode, BACKENDS} = require('./helpers.js');
const {therapyFile, stamp, sampleNight} = require('../synthetic/sample-night.js');
const {brp, expected} = require('../synthetic/flow.js');
const {philipsCard} = require('../synthetic/philips-card.js');

const DAY = 86400000;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

// clearRect apre ogni disegno completo.
const spy = () => {
  window.draws = 0;
  const clear = CanvasRenderingContext2D.prototype.clearRect;
  CanvasRenderingContext2D.prototype.clearRect = function (...args) { if (this.canvas.className === 'chart-axis') window.draws++; return clear.apply(this, args); };
};
const channel = (mean, unit, withoutZeros) => ({unit, all: {mean}, ...(withoutZeros !== undefined && {withoutZeros: withoutZeros && {mean: withoutZeros}})});
const night = (key, usage, {events = null, channels = {}} = {}) => ({key, usage, intervals: [], events, channels});
const keyOf = i => new Date(Date.UTC(2026, 11, 20) - i * DAY).toISOString().slice(0, 10);
const dateLong = key => new Intl.DateTimeFormat('it-IT', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}).format(Date.parse(key + 'T00:00:00Z'));

// Un archivio del browser con il solo catalogo dato.
async function withCatalog(nights, run, options = {}) {
  const context = await newContext(browser, options);
  try {
    await context.addInitScript(spy);
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(ORIGIN + '/blank');
    await page.evaluate(async nights => {
      const {openArchive} = await import('/archive/browser.js');
      (await openArchive()).close();
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('sleep-guardian');
        request.onsuccess = () => {
          const tx = request.result.transaction(['meta', 'catalog'], 'readwrite');
          tx.objectStore('meta').put({id: 'archive', revision: 1, operation: 'prova', device: 'PAP', serial: '', imported: 0});
          for (const n of nights) tx.objectStore('catalog').put(n);
          tx.oncomplete = () => { request.result.close(); resolve(); };
          tx.onerror = () => reject(tx.error);
        };
      });
    }, nights);
    await openApp(page, ORIGIN);
    await run(page, context);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}
async function openApp(page, origin) {
  await page.goto(origin + '/app/');
  await page.locator('#folder:enabled').waitFor({state: 'attached'});
  // Il grafico intero nella vista: fuori non si disegna e il mouse non lo raggiunge.
  await page.locator('#chart').evaluate(chart => chart.scrollIntoView({block: 'center'}));
  await settle(page);
}
// Il tempo di ogni disegno già chiesto.
const settle = page => page.evaluate(async () => { for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame); });
const draws = page => page.evaluate(() => window.draws);
// La riga dei valori senza le medie mobili, che hanno le loro prove.
const plain = text => text.replace(/, media [^·]+?(?= ·|$)/g, '');
const readout = async page => plain(await page.locator('#readout').textContent());
// Le caselle stanno nel menu dell'ingranaggio: un clic vale anche a menu chiuso.
const tick = (page, selector, on = true) => page.locator(selector).evaluate((input, on) => { if (input.checked !== on) input.click(); }, on);
const pick = (page, metric, on = true) => tick(page, `#metrics input[value="${metric}"]`, on);
// Accese solo queste, in quest'ordine.
const only = async (page, ...metrics) => {
  for (const value of await chosen(page)) await pick(page, value, false);
  for (const metric of metrics) await pick(page, metric);
};
const titles = page => page.locator('.metric-chart h3').allTextContents();
const period = page => page.locator('#period').textContent();
const slide = (page, from) => page.locator('#overview input').evaluate((input, from) => { input.value = from; input.dispatchEvent(new Event('input')); }, from);
const away = async page => { await page.evaluate(() => { location.hash = 'note'; }); await settle(page); };
const back = async page => {
  await page.evaluate(() => { location.hash = 'recap'; });
  await page.locator('#chart').evaluate(chart => chart.scrollIntoView({block: 'center'}));
  await settle(page);
};
async function press(page, key) { await page.locator('#chart').press(key); await settle(page); return readout(page); }
// Le notti nel grafico, dalla prima, scorse con la tastiera.
async function shown(page) {
  const list = [await press(page, 'Home')];
  for (;;) {
    const next = await press(page, 'ArrowRight');
    if (next === list.at(-1)) return list;
    list.push(next);
  }
}

// In cima al Recap: frase, riga sotto, periodo e una riga di testi per scheda.
const latest = page => page.locator('#latest').evaluate(box => ({title: box.querySelector('h2').textContent,
  note: box.querySelector('#latest-note').textContent, period: box.querySelector('#latest-period').textContent,
  cards: [...box.querySelectorAll('#cards > div')].map(div => [...div.children].map(e => e.textContent))}));
// Accende schede spente.
const showCards = async (page, ...names) => {
  await page.locator('#cards-choose').click();
  for (const name of names) await page.locator('#cards-menu').getByLabel(name).check();
  await page.keyboard.press('Escape');
};
const cardOf = async (page, name) => (await latest(page)).cards.find(card => card[0] === name);

const YEARS = Array.from({length: 1825}, (_, i) => night(keyOf(1824 - i), 4 + i % 5,
  {events: {apnea: i % 3, hypopnea: 1}, channels: {'Press.2s': channel(6 + i % 4, 'cmH2O'), 'Leak.2s': channel(i % 7, 'L/min')}}));

for (const deviceScaleFactor of [1, 2]) test(`cinque anni a densità ${deviceScaleFactor}×: un canvas per metrica, prima e ultima notte selezionabili`, async () => {
  await withCatalog(YEARS, async page => {
    // pointer: con un anno a 390 px una notte è meno di un pixel, e il clic va sulla più vicina.
    const check = async (metrics, pointer = true) => {
      assert.equal((await titles(page)).length, metrics);
      for (const size of await page.locator('#chart canvas').evaluateAll(list => list.map(c => {
        const host = document.getElementById('chart');
        return {css: c.getBoundingClientRect().width, view: host.clientWidth, pixels: c.width, expected: Math.round(host.clientWidth * devicePixelRatio)};
      }))) { assert.equal(size.css, size.view); assert.equal(size.pixels, size.expected); }
      for (const [key, i, side] of [['Home', 0, 'left'], ['End', 1824, 'right']]) {
        assert.ok((await press(page, key)).startsWith(dateLong(YEARS[i].key)), key);
        if (!pointer) continue;
        // Con il puntatore: si sceglie una notte vicina, poi quella sul bordo.
        await press(page, side === 'left' ? 'ArrowRight' : 'ArrowLeft');
        const box = await page.locator('#chart canvas').first().boundingBox();
        await page.mouse.click(side === 'left' ? box.x + 48.2 : box.x + box.width - 1, box.y + 80);
        await page.mouse.move(0, 0);
        assert.equal((await readout(page)).split(' · ')[0], dateLong(YEARS[i].key), side + ' ' + JSON.stringify(box));
      }
    };
    // Si apre sulle 90 notti più recenti.
    assert.equal(await period(page), `Dal ${dateLong(keyOf(89))} al ${dateLong(keyOf(0))}, una barra per notte`);
    await check(3);
    await pick(page, 'mean:Press.2s');
    await page.setViewportSize({width: 390, height: 900});
    await page.getByRole('button', {name: '1 anno'}).click();
    await settle(page);
    await check(4, false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    // Il cursore cambia solo il testo.
    const box = await page.locator('#chart canvas').first().boundingBox(), before_ = await draws(page);
    const text = new Set();
    for (let x = 50; x < box.width; x += 40) { await page.mouse.move(box.x + x, box.y + 50); text.add(await readout(page)); }
    await settle(page);
    assert.ok(text.size > 3);
    assert.equal(await draws(page), before_);

    // Cambiare periodo e scorrere: ben sotto il tempo massimo.
    const time = await page.evaluate(async () => {
      const frame = () => new Promise(requestAnimationFrame);
      await frame();
      const start = performance.now();
      document.querySelector('#period-span button[value="30"]').click();
      const range = document.querySelector('#overview input');
      range.value = 0;
      range.dispatchEvent(new Event('input'));
      await frame();
      return performance.now() - start;
    });
    assert.ok(time < 200, time + ' ms');
  }, {deviceScaleFactor, viewport: {width: 1200, height: 900}});
});

test('periodo e barra di scorrimento: si scorre, si ritrova il periodo e un disegno per fotogramma', async () => {
  await withCatalog(YEARS, async page => {
    assert.equal(await page.locator('#overview-count').textContent(), 'Scorri 1.825 notti');
    assert.ok(await page.locator('#last-night').isDisabled());
    await slide(page, 100);
    await settle(page);
    const at = `Dal ${dateLong(keyOf(1724))} al ${dateLong(keyOf(1635))}, una barra per notte`;
    assert.equal(await period(page), at);
    // Tre scelte nello stesso istante: un disegno solo, e il periodo resta.
    const count = await draws(page);
    await page.evaluate(() => { for (const m of ['hypopnea', 'mean:Press.2s', 'apnea']) document.querySelector(`#metrics input[value="${m}"]`).click(); });
    await settle(page);
    assert.equal(await draws(page) - count, 1);
    assert.equal(await period(page), at);
    // Cambiando durata resta fermo il bordo destro.
    await page.getByRole('button', {name: '30 notti'}).click();
    assert.equal(await period(page), `Dal ${dateLong(keyOf(1664))} al ${dateLong(keyOf(1635))}, una barra per notte`);
    await page.locator('#first-night').click();
    assert.ok((await period(page)).startsWith(`Dal ${dateLong(keyOf(1824))}`));
    assert.ok(await page.locator('#first-night').isDisabled());
    await page.locator('#last-night').click();
    await openApp(page, ORIGIN);
    assert.equal(await page.locator('#period-span button[aria-pressed="true"]').textContent(), '30 notti');
    assert.ok((await period(page)).includes(`al ${dateLong(keyOf(0))}`));
  });
  // Un archivio più corto del periodo non scorre.
  await withCatalog(YEARS.slice(-1), async page => {
    assert.ok(await page.locator('#overview input').isDisabled());
    assert.equal(await page.locator('#overview-count').textContent(), '1 notte');
    assert.ok((await press(page, 'ArrowLeft')).startsWith(dateLong(keyOf(0))));
  });
});

test('nel grafico: giorni di calendario, media di 14 giorni, sotto 4 ore e zeri', async () => {
  const resp = (mean, without) => ({channels: {'RespRate.2s': channel(mean, 'bpm', without)}});
  await withCatalog([night('2026-12-10', 6, resp(10, 12)), night('2026-12-11', 3, resp(0, null)), night('2026-12-13', 9),
    night('2026-12-20', 5, resp(20, 20))], async page => {
    await only(page, 'usage', 'mean:RespRate.2s');
    const rate = v => 'Frequenza del respiro: ' + (v ? v + ' bpm' : 'non disponibile');
    assert.deepEqual(await shown(page), [`10 dicembre 2026 · Uso: 6 h 00 · ${rate(10)}`, `11 dicembre 2026 · Uso: 3 h 00 · ${rate('0')}`,
      `13 dicembre 2026 · Uso: 9 h 00 · ${rate()}`, `20 dicembre 2026 · Uso: 5 h 00 · ${rate(20)}`]);
    assert.equal(await page.locator('#readout').textContent(), `20 dicembre 2026 · Uso: 5 h 00, media 5 h 45 · ${rate(20)}, media 10 bpm`);

    await press(page, 'Home');
    await tick(page, '#exclude-zeros');
    await page.waitForFunction(() => /12 bpm/.test(document.getElementById('readout').textContent));
    assert.deepEqual((await shown(page)).map(t => t.split(' · ')[2]), [rate(12), rate(), rate(), rate(20)]);
    await tick(page, '#exclude-zeros', false);

    await tick(page, '#hide-short');
    assert.deepEqual((await shown(page)).map(t => t.split(' · ')[0]), ['10 dicembre 2026', '13 dicembre 2026', '20 dicembre 2026']);
    assert.equal(await page.locator('#gap-legend').textContent(), 'Spazio vuoto: nessun dato o notte sotto 4 ore');
    // La media non conta la notte nascosta.
    assert.match(await page.locator('#readout').textContent(), /Uso: 5 h 00, media 6 h 40/);
    // La tabella non segue i filtri.
    assert.equal(await page.locator('#nights tbody tr').count(), 4);

    await only(page);
    assert.equal(await page.locator('#empty').textContent(), 'Scegli almeno una metrica.');
    assert.equal(await page.locator('#chart').isVisible(), false);
    assert.equal(await readout(page), '');
  });
});

// 14 notti recenti con più eventi e perdite, precedute da 40 notti tranquille.
const CHANGED = Array.from({length: 54}, (_, i) => {
  const recent = i < 14;
  return night(keyOf(i), 6, {events: {apnea: recent ? 12 : 6, hypopnea: 6},
    channels: {'Press.2s': channel(9, 'cmH2O'), 'Leak.2s': channel(recent ? 9 : 5, 'L/min')}});
});

test('in cima al Recap: la frase, il periodo e le medie con il confronto, qualunque siano i filtri', async () => {
  await withCatalog(CHANGED, async page => {
    const expected = {title: "Nelle ultime 14 notti gli eventi sono passati da 2,0 a 3,0 l'ora",
      note: 'Anche le perdite sono più alte del solito. Uso e pressione restano nel loro intervallo abituale.',
      period: 'Dal 7 dicembre 2026 al 20 dicembre 2026. 54 notti in archivio, escluse quelle tolte.',
      cards: [['Eventi per ora', '3,0', 'prima 2,0, più del solito', '14 notti con dati su 14. Non è un AHI clinico.'],
        ['Perdite', '9,0 L/min', 'prima 5,0, più del solito', '14 notti con dati su 14'],
        ['Uso', '6 h 00', 'prima 6 h 00, come al solito', '14 notti con dati su 14'],
        ['Pressione', '9,0 cmH2O', 'prima 9,0, come al solito', '14 notti con dati su 14']]};
    assert.deepEqual(await latest(page), expected);
    await tick(page, '#hide-short');
    await settle(page);
    assert.deepEqual(await latest(page), expected);
    await page.setViewportSize({width: 390, height: 844});
    assert.ok(await page.locator('#latest').evaluate(box => [box, ...box.querySelectorAll('h2, p, dl *, button:not([popover] *)')].every(e => e.getBoundingClientRect().right <= 390)));
  });
  await withCatalog([], async page => assert.equal(await page.locator('#latest').isVisible(), false));
});

test('dall\'ingranaggio si scelgono le medie, anche da tastiera, e la scelta resta', async () => {
  await withCatalog(CHANGED, async (page, context) => {
    const names = async () => (await latest(page)).cards.map(card => card[0]);
    const gear = page.getByRole('button', {name: 'Scegli le medie da mostrare'});
    await gear.focus();
    await page.keyboard.press('Enter');
    const menu = page.locator('#cards-menu');
    await menu.waitFor();
    await menu.getByLabel('Glasgow').check();
    await menu.getByLabel('Pressione').uncheck();
    assert.deepEqual(await names(), ['Eventi per ora', 'Perdite', 'Uso', 'Glasgow']);
    await page.keyboard.press('Escape');
    assert.equal(await menu.isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'cards-choose');
    // La frase non dipende dalle schede.
    assert.match((await latest(page)).title, /gli eventi sono passati/);
    await openApp(page, ORIGIN);
    assert.deepEqual(await names(), ['Eventi per ora', 'Perdite', 'Uso', 'Glasgow']);
    // Almeno una resta.
    await gear.click();
    for (const name of ['Eventi per ora', 'Perdite', 'Uso']) await menu.getByLabel(name).uncheck();
    assert.equal(await menu.getByLabel('Glasgow').isDisabled(), true);
    await menu.getByRole('button', {name: 'Fatto'}).click();
    assert.equal(await menu.isVisible(), false);
    // Un valore salvato sconosciuto si ignora.
    await page.evaluate(() => localStorage.setItem('sleep-guardian:recap', '{"cards":["altro"]}'));
    await openApp(page, ORIGIN);
    assert.deepEqual(await names(), ['Eventi per ora', 'Perdite', 'Uso', 'Pressione']);
  });
});

test('ingranaggio: al massimo 5 metriche, in ordine, ritrovate alla riapertura', async () => {
  await withCatalog(YEARS.slice(-3), async page => {
    assert.deepEqual(await titles(page), ['Eventi per ora', 'Perdite L/min', 'Uso']);
    for (const metric of ['mean:Press.2s', 'apnea']) await pick(page, metric);
    await page.setViewportSize({width: 1280, height: 1600});
    assert.equal(await page.locator('#metrics-count').textContent(), "5 di 5. Per aggiungerne una, togline un'altra.");
    assert.ok(await page.locator('#metrics input[value="hypopnea"]').isDisabled());
    const order = ['Eventi per ora', 'Perdite L/min', 'Uso', 'Pressione cmH2O', 'Apnee eventi'];
    assert.deepEqual(await titles(page), order);

    // Da tastiera: la maniglia apre il menu, lo spostamento lascia il fuoco sulla maniglia.
    await page.getByRole('button', {name: 'Sposta o togli: Uso'}).press('Enter');
    await page.getByRole('button', {name: 'Sposta su'}).press('Enter');
    assert.deepEqual(await titles(page), ['Eventi per ora', 'Uso', 'Perdite L/min', 'Pressione cmH2O', 'Apnee eventi']);
    assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Sposta o togli: Uso');
    // Trascinando.
    await page.locator('.metric-chart[data-metric="apnea"] .handle').dragTo(page.locator('.metric-chart[data-metric="events"]'));
    assert.deepEqual(await titles(page), ['Apnee eventi', 'Eventi per ora', 'Uso', 'Perdite L/min', 'Pressione cmH2O']);
    await page.getByRole('button', {name: 'Sposta o togli: Apnee'}).click();
    await page.getByRole('button', {name: 'Togli', exact: true}).click();
    await openApp(page, ORIGIN);
    assert.deepEqual(await titles(page), ['Eventi per ora', 'Uso', 'Perdite L/min', 'Pressione cmH2O']);

    // Il menu si apre e si chiude da tastiera.
    await page.locator('#metrics-choose').press('Enter');
    assert.ok(await page.locator('#metrics-menu').isVisible());
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#metrics-menu').isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'metrics-choose');

    // Una scelta salvata prima del limite: restano le prime 5.
    await page.evaluate(() => localStorage.setItem('sleep-guardian:trend', JSON.stringify({metrics: ['usage', 'glasgow', 'apnea', 'hypopnea', 'events', 'mean:Press.2s', 'mean:Leak.2s']})));
    await openApp(page, ORIGIN);
    assert.deepEqual(await titles(page), ['Uso', 'Apnee eventi', 'Ipopnee eventi', 'Eventi per ora', 'Pressione cmH2O']);
    for (const broken of ['{', 'null', '{"metrics":3,"span":7}']) {
      await page.evaluate(value => localStorage.setItem('sleep-guardian:trend', value), broken);
      await openApp(page, ORIGIN);
      assert.deepEqual(await titles(page), ['Eventi per ora', 'Perdite L/min', 'Uso'], broken);
      assert.equal(await page.locator('#period-span button[aria-pressed="true"]').textContent(), '90 notti');
    }
  });
});

// 90 notti da un minuto: la limitazione di flusso sta a 0,2 per i primi 20 s, cioè un episodio.
const pld = i => {
  const start = Date.UTC(2026, 11, 20, 22) - i * DAY;
  return {path: `DATALOG/${keyOf(i).replaceAll('-', '')}/${stamp(start)}_PLD.edf`, data: therapyFile('PLD', 0, start, 60)};
};
async function withNights(name, run, files = Array.from({length: 90}, (_, i) => pld(i))) {
  const env = await BACKENDS[name](browser);
  try {
    await env.context.addInitScript(spy);
    const page = await env.context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(env.origin + env.blank);
    await page.evaluate(async ([module, files]) => {
      const archive = await (await import(module)).openArchive();
      await archive.importSources(files.map(({path, data}) => ({path, file: new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], path.split('/').at(-1))})));
      archive.close();
    }, [env.module, encode(files)]);
    await openApp(page, env.origin);
    await run(page, env);
    assert.deepEqual(errors, []);
  } finally { await env.close(); }
}
const threshold = (page, value) => page.locator('#flow-threshold').evaluate((input, value) => {
  input.value = value;
  input.dispatchEvent(new Event('change'));
  return document.getElementById('readout').textContent;
}, value).then(plain);
const counted = page => page.waitForFunction(() => document.getElementById('episodes').textContent === '');
const EPISODES = 'Episodi di limitazione di flusso: ';

for (const name of Object.keys(BACKENDS)) test(`${name}: gli episodi arrivano a gruppi, senza disegni a vista chiusa né valori di un'altra soglia`, async () => {
  await withNights(name, async page => {
    await threshold(page, '0.1');
    await only(page);
    await settle(page);
    let start = await draws(page), time = Date.now();
    await pick(page, 'flowLim');
    await counted(page);
    await settle(page);
    // Uno alla scelta, uno ogni 250 ms e uno alla fine: mai uno per notte.
    assert.ok(await draws(page) - start <= 2 + (Date.now() - time) / 250, 'disegni ' + (await draws(page) - start));
    assert.equal(await press(page, 'Home'), `${dateLong(keyOf(89))} · ${EPISODES}1 episodi`);
    assert.equal(await press(page, 'End'), `${dateLong(keyOf(0))} · ${EPISODES}1 episodi`);

    // Con 90 risultati già pronti basta un disegno.
    await pick(page, 'flowLim', false);
    await settle(page);
    start = await draws(page);
    await pick(page, 'flowLim');
    await settle(page);
    assert.equal(await draws(page) - start, 1);

    // Cambiando soglia il valore di prima sparisce subito.
    await press(page, 'End');
    assert.equal(await threshold(page, '0.3'), `${dateLong(keyOf(0))} · ${EPISODES}in calcolo`);
    await counted(page);
    assert.equal(await readout(page), `${dateLong(keyOf(0))} · ${EPISODES}0 episodi`);

    // Cambi ravvicinati: i calcoli superati si fermano e alla fine non ne resta nessuno.
    for (const value of ['0.11', '0.12', '0.13']) await threshold(page, value);
    await counted(page);
    await settle(page);
    assert.equal(page.workers().length, 0);

    // A vista chiusa i risultati arrivano senza disegnare; riaprendo si vedono.
    await away(page);
    start = await draws(page);
    await threshold(page, '0.15');
    await counted(page);
    await settle(page);
    assert.equal(await draws(page) - start, 0);
    await back(page);
    assert.equal(await draws(page) - start, 1);
    assert.equal(await readout(page), `${dateLong(keyOf(0))} · ${EPISODES}1 episodi`);
  });
});

test('un import azzera i risultati, anche a calcolo in corso', async () => {
  const card = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-sd-'));
  const {path: name} = pld(0);
  const file = path.join(card, name);
  // La notte più recente si allunga: un episodio ogni 200 s.
  const longer = seconds => {
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, therapyFile('PLD', 0, Date.UTC(2026, 11, 20, 22), seconds));
  };
  try {
    await withNights('portatile', async page => {
      const reimport = async seconds => {
        longer(seconds);
        await page.locator('#folder').setInputFiles(card);
        await page.waitForFunction(() => /aggiornate 1/.test(document.getElementById('status').textContent));
        await page.locator('#folder:enabled').waitFor({state: 'attached'});
        await counted(page);
      };
      await threshold(page, '0.1');
      await only(page);
      await pick(page, 'flowLim');
      await counted(page);
      await page.getByRole('button', {name: '30 notti'}).click();
      await slide(page, 10);
      const at = await period(page);
      await reimport(420);
      // Il periodo passato che si guardava resta.
      assert.equal(await period(page), at);
      assert.equal(await press(page, 'End'), `${dateLong(keyOf(0))} · ${EPISODES}3 episodi`);
      await page.evaluate(() => { document.getElementById('status').textContent = ''; });
      await threshold(page, '0.12');
      assert.notEqual(await page.locator('#episodes').textContent(), '');
      await reimport(660);
      assert.equal(await press(page, 'End'), `${dateLong(keyOf(0))} · ${EPISODES}4 episodi`);
      assert.equal(await press(page, 'Home'), `${dateLong(keyOf(89))} · ${EPISODES}1 episodi`);
    });
  } finally { fs.rmSync(card, {recursive: true, force: true}); }
});

test('una notte con originale illeggibile è nominata, le altre hanno il valore', async () => {
  await withNights('browser', async page => {
    await page.evaluate(name => new Promise((resolve, reject) => {
      const request = indexedDB.open('sleep-guardian');
      request.onsuccess = () => {
        const tx = request.result.transaction('sources', 'readwrite'), store = tx.objectStore('sources');
        store.getAll().onsuccess = e => { for (const s of e.target.result) if (s.path === name) store.put({...s, blob: new Blob(['rotto'])}); };
        tx.oncomplete = () => { request.result.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    }), pld(0).path.toUpperCase());
    await threshold(page, '0.1');
    await only(page);
    await pick(page, 'flowLim');
    await page.waitForFunction(key => document.getElementById('episodes').textContent === `Episodi non calcolati, originale non letto, per 1 notti: ${key}.`, dateLong(keyOf(0)));
    assert.equal(await press(page, 'End'), `${dateLong(keyOf(0))} · ${EPISODES}non disponibile`);
    assert.equal(await press(page, 'ArrowLeft'), `${dateLong(keyOf(1))} · ${EPISODES}1 episodi`);
  });
});

// Il colore in un punto del primo grafico, in pixel CSS.
const pixel = (page, x, y) => page.evaluate(([x, y]) => {
  const canvas = document.querySelector('#chart canvas');
  return [...canvas.getContext('2d').getImageData(Math.round(x * devicePixelRatio), Math.round(y * devicePixelRatio), 1, 1).data].join();
}, [x, y]);

for (const deviceScaleFactor of [1, 2]) test(`colonne al posto giusto a densità ${deviceScaleFactor}×: metà altezza, assente e zero sono diversi`, async () => {
  const pressure = mean => ({channels: {'Press.2s': channel(mean, 'cmH2O')}});
  await withCatalog([night('2026-12-17', 1, pressure(10)), night('2026-12-18', 1, pressure(5)), night('2026-12-19', 1), night('2026-12-20', 1, pressure(0))], async page => {
    await only(page, 'mean:Press.2s');
    await page.getByRole('button', {name: '30 notti'}).click();
    // Fuori dalla vista non si disegna.
    await page.locator('#chart').evaluate(chart => chart.scrollIntoView({block: 'center'}));
    await settle(page);
    // Trenta posti dopo i 48 px dell'asse. L'area del grafico va da 8 a 108 px.
    const width = await page.locator('#chart').evaluate(e => e.clientWidth), centre = i => 48 + (width - 48) * (i + 0.5) / 30;
    const column = i => Promise.all([20, 45, 80, 100, 109].map(y => pixel(page, centre(i) - 4, y)));
    const bar = await pixel(page, centre(0) - 4, 80), empty = await pixel(page, centre(2), 80);
    assert.notEqual(bar, empty);
    assert.deepEqual(await column(0), [bar, bar, bar, bar, empty]);
    assert.deepEqual(await column(1), [empty, empty, bar, bar, empty]);
    assert.deepEqual(await column(2), [empty, empty, empty, empty, empty]);
    assert.deepEqual(await column(3), [empty, empty, empty, empty, bar]);
    // La notte scelta ha il riquadro, le altre no.
    await press(page, 'Home');
    assert.notEqual(await pixel(page, 48, 60), empty);
    assert.equal(await pixel(page, centre(5), 60), empty);
  }, {deviceScaleFactor});
});

test('le ultime 14 notti hanno un altro colore, la notte esclusa è un contorno e non si sceglie', async () => {
  await withCatalog([night(keyOf(20), 8), night(keyOf(2), 8), night(keyOf(1), 8), night(keyOf(0), 8)], async page => {
    await page.evaluate(async key => (await (await import('/archive/browser.js')).openArchive()).excludeNight(key), keyOf(1));
    await openApp(page, ORIGIN);
    await only(page, 'usage');
    await page.getByRole('button', {name: '30 notti'}).click();
    await page.locator('#chart').evaluate(chart => chart.scrollIntoView({block: 'center'}));
    await settle(page);
    const width = await page.locator('#chart').evaluate(e => e.clientWidth), step = (width - 48) / 30, centre = i => 48 + step * (i + 0.5);
    assert.notEqual(await pixel(page, centre(0) - 4, 80), await pixel(page, centre(18) - 4, 80));
    // Il posto dell'esclusa, il 19 di 21: vuoto dentro, con il contorno in cima.
    assert.equal(await pixel(page, centre(19), 60), await pixel(page, centre(1), 60));
    const top = await page.evaluate(([from, to]) => {
      const canvas = document.querySelector('#chart canvas'), dpr = devicePixelRatio;
      const {data} = canvas.getContext('2d').getImageData(Math.ceil(from * dpr), 7 * dpr, Math.floor((to - from) * dpr), 3 * dpr);
      return data.some((v, i) => i % 4 === 3 && v > 0);
    }, [48 + step * 19 + 4, 48 + step * 20 - 4]);
    assert.ok(top);
    assert.deepEqual((await shown(page)).map(t => t.split(' · ')[0]), [keyOf(20), keyOf(2), keyOf(0)].map(dateLong));
    const box = await page.locator('#chart canvas').first().boundingBox();
    await page.mouse.move(box.x + centre(19), box.y + 60);
    assert.equal(await readout(page), `${dateLong(keyOf(1))} · notte esclusa`);
  });
});

test('al cambio di tema a Recap aperto grafici e miniatura si ridisegnano', async () => {
  await withCatalog(YEARS.slice(-100), async page => {
    const picture = () => page.locator('#trend canvas').evaluateAll(list => list.map(c => c.toDataURL()));
    const before_ = await picture();
    await page.emulateMedia({colorScheme: 'dark'});
    await settle(page);
    (await picture()).forEach((now, i) => assert.notEqual(now, before_[i], 'canvas ' + i));
  });
});

test('il fuoco non si perde, il menu resta nella finestra, la barra dice la data e le metriche non scelte non si salvano', async () => {
  await withCatalog(YEARS.slice(-200), async page => {
    await page.getByRole('button', {name: '30 notti'}).click();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sleep-guardian:trend')).metrics), null);
    for (const id of ['first-night', 'last-night']) {
      await page.locator('#' + id).press('Enter');
      assert.equal(await page.evaluate(() => document.activeElement.type), 'range', id);
    }
    assert.match(await page.locator('#overview input').getAttribute('aria-valuetext'), /2026/);
    await page.getByRole('button', {name: 'Sposta o togli: Uso'}).press('Enter');
    await page.getByRole('button', {name: 'Togli', exact: true}).press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'metrics-choose');
    // Il menu si allunga mentre è aperto.
    await page.locator('#metrics-choose').press('Enter');
    await settle(page);
    await page.locator('#metrics-menu').evaluate(menu => { const more = document.createElement('div'); more.style.height = '400px'; menu.append(more); });
    await settle(page);
    const inside = () => page.locator('#metrics-menu').evaluate(menu => { const box = menu.getBoundingClientRect(); return box.top >= 0 && box.bottom <= innerHeight; });
    assert.ok(await inside());
    // Scorrendo a menu aperto il pulsante esce dalla finestra: il menu no.
    await page.evaluate(() => scrollBy(0, 500));
    await page.locator('#metrics-menu').evaluate(menu => { menu.lastElementChild.style.height = '10px'; });
    await settle(page);
    assert.ok(await inside());
  }, {viewport: {width: 1200, height: 700}});
});

test('i grafici hanno la loro altezza anche prima di essere disegnati', async () => {
  await withCatalog(YEARS.slice(-3), async page => {
    await page.evaluate(() => { // Come appena creati: 300 per 150.
      for (const c of document.querySelectorAll('#chart canvas')) { c.removeAttribute('style'); c.width = 300; c.height = 150; } });
    assert.deepEqual(await page.locator('#chart canvas').evaluateAll(list => list.map(c => c.getBoundingClientRect().height)), [120, 120, 120, 24]);
  });
});

test('dopo un\'esclusione il periodo passato che si guardava resta', async () => {
  await withCatalog(YEARS.slice(-200), async page => {
    await slide(page, 20);
    const at = await period(page);
    await page.locator('#first-night').evaluate(() => { location.hash = 'notti'; });
    await back(page);
    // Una notte del periodo, con il puntatore: le frecce senza scelta vanno alla fine.
    await page.locator('#chart canvas').first().click({position: {x: 300, y: 60}});
    await page.locator('#open-night').click();
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#night-exclude').click();
    await page.waitForFunction(() => /esclusa/.test(document.getElementById('status').textContent));
    await back(page);
    assert.equal(await period(page), at);
  });
});

test('il testo segue le frecce, e il mouse fermo su un giorno vuoto lo dice', async () => {
  await withCatalog(YEARS.filter(n => n.key !== keyOf(2)), async page => {
    const box = await page.locator('#chart canvas').first().boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + 80);
    assert.ok((await readout(page)).startsWith(dateLong(keyOf(0))));
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
    // Il giorno senza dati si salta.
    assert.ok((await readout(page)).startsWith(dateLong(keyOf(4))));
    // Alt con una freccia è del browser.
    assert.equal(await page.locator('#chart').evaluate(e => e.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowLeft', altKey: true, cancelable: true}))), true);
    await page.mouse.move(box.x + 48 + (box.width - 48) * 87.5 / 90, box.y + 80);
    assert.equal(await readout(page), `${dateLong(keyOf(2))} · nessun dato`);
  });
});

test('escludi zeri: vale l\'ultima scelta, anche se le risposte arrivano in disordine', async () => {
  await withNights('portatile', async page => {
    const held = [];
    await page.route('**/api/catalog*', route => { held.push(route); });
    await only(page, 'usage', 'mean:RespRate.2s');
    await tick(page, '#exclude-zeros');
    await tick(page, '#exclude-zeros', false);
    while (held.length < 2) await page.waitForTimeout(10);
    // Le due risposte si distinguono dalla media; la prima arriva per ultima.
    const answer = async (route, mean) => {
      const rows = await (await route.fetch()).json();
      for (const n of rows) n.channels['RespRate.2s'].all.mean = n.channels['RespRate.2s'].withoutZeros.mean = mean;
      // Un'altra scheda ha aggiunto una notte prima di tutte.
      await route.fulfill({json: [{...rows[0], key: '2020-01-01', usage: 1}, ...rows]});
    };
    await answer(held[1], 10);
    await page.waitForFunction(() => document.getElementById('nights').tBodies[0].rows.length === 90);
    await page.waitForTimeout(200);
    await press(page, 'End');
    await answer(held[0], 12);
    await page.waitForTimeout(200);
    assert.match(await readout(page), /Frequenza del respiro: 10 bpm/);
    // Se la lettura non riesce la casella torna com'era.
    // Anche con due scelte ravvicinate, torna all'ultima applicata.
    await page.locator('#exclude-zeros').evaluate(e => e.click());
    await page.locator('#exclude-zeros').evaluate(e => e.click());
    while (held.length < 4) await page.waitForTimeout(10);
    for (const route of held.slice(2)) await route.abort();
    await page.waitForFunction(() => /non risponde/.test(document.getElementById('episodes').textContent));
    assert.equal(await page.locator('#exclude-zeros').isChecked(), false);
  });
});

test('soglie separate per russamento e flusso, con i minuti', async () => {
  await withNights('browser', async page => {
    await page.locator('#snore-threshold').evaluate(input => { input.value = '0.5'; input.dispatchEvent(new Event('change')); });
    await threshold(page, '0.1');
    await only(page);
    for (const metric of ['snore', 'snoreMinutes', 'flowLim', 'flowLimMinutes']) await pick(page, metric);
    await counted(page);
    const values = flow => `${dateLong(keyOf(0))} · Episodi di russamento: 0 episodi · Russamento sopra soglia: 0 min · ${EPISODES}${flow[0]} episodi · Limitazione di flusso sopra soglia: ${flow[1]} min`;
    // Un episodio di 20 s: un terzo di minuto. La soglia del russamento non lo tocca.
    assert.equal(await press(page, 'End'), values(['1', '0,33']));
    await threshold(page, '0.3');
    await counted(page);
    assert.equal(await readout(page), values(['0', '0']));
  });
});

test('un errore del server si dice e i filtri fanno ripartire il calcolo', async () => {
  await withNights('portatile', async (page, env) => {
    let broken = route => route.abort();
    await env.context.route('**/api/import/**', route => broken ? broken(route) : route.continue());
    await threshold(page, '0.1');
    await only(page);
    const stopped = message => page.waitForFunction(text => document.getElementById('episodes').textContent === text, message);
    await pick(page, 'flowLim');
    await stopped('Il server di Sleep Guardian non risponde: controlla che sia avviato.');
    broken = route => route.fulfill({status: 500, body: ''});
    await tick(page, '#hide-short');
    await tick(page, '#hide-short', false);
    await stopped(`Episodi non calcolati, originale non letto, per 90 notti: ${[0, 1, 2, 3, 4].map(i => dateLong(keyOf(i))).join(', ')} e altre.`);
    broken = null;
    await tick(page, '#hide-short');
    await tick(page, '#hide-short', false);
    await counted(page);
    assert.equal(await press(page, 'End'), `${dateLong(keyOf(0))} · ${EPISODES}1 episodi`);
  });
});

test('una notte fallita si ritenta anche cambiando metrica a calcolo in corso', async () => {
  await withNights('portatile', async (page, env) => {
    let hold = true;
    const last = keyOf(0).replaceAll('-', '');
    await env.context.route('**/api/import/**', async route => {
      if (route.request().url().includes(last)) return route.fulfill({status: 500, body: ''});
      while (hold) await new Promise(r => setTimeout(r, 20));
      return route.continue().catch(() => {});
    });
    await threshold(page, '0.1');
    await only(page, 'usage', 'flowLim');
    await page.waitForFunction(() => /originale non letto/.test(document.getElementById('episodes').textContent));
    await pick(page, 'apnea');
    hold = false;
    await page.waitForFunction(text => document.getElementById('episodes').textContent === text, `Episodi non calcolati, originale non letto, per 1 notti: ${dateLong(keyOf(0))}.`, {timeout: 10000});
    await settle(page);
    assert.equal(page.workers().length, 0);
  });
});

test('un import non riuscito fa ripartire il calcolo fermato', async () => {
  const card = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-sd-'));
  fs.writeFileSync(path.join(card, 'PROP.TXT'), 'philips');
  try {
    await withNights('portatile', async (page, env) => {
      let hold = true;
      await env.context.route('**/api/import/**', async route => { while (hold) await new Promise(r => setTimeout(r, 20)); await route.continue().catch(() => {}); });
      await threshold(page, '0.1');
      await only(page);
      await pick(page, 'flowLim');
      await page.locator('#folder').setInputFiles(card);
      await page.waitForFunction(() => /Philips/.test(document.getElementById('status').textContent));
      // La schermata di errore copre il Recap.
      await page.getByRole('button', {name: 'Torna al recap'}).click();
      hold = false;
      await counted(page);
      assert.equal(await press(page, 'End'), `${dateLong(keyOf(0))} · ${EPISODES}1 episodi`);
    });
  } finally { fs.rmSync(card, {recursive: true, force: true}); }
});

// Trattiene le risposte del calcolo Glasgow finché la prova non le lascia andare.
const holdGlasgow = () => {
  const Original = window.Worker;
  window.held = [];
  window.Worker = class extends Original {
    constructor(url, options) { super(url, options); this.glasgow = String(url).includes('glasgow'); }
    set onmessage(handler) {
      this.addEventListener('message', e => { if (this.glasgow && window.hold) window.held.push(() => handler(e)); else handler(e); });
    }
  };
};
const analyzed = page => page.waitForFunction(() => document.getElementById('glasgow-status').textContent === '');
const chosen = page => page.locator('#metrics input:checked').evaluateAll(list => list.map(i => i.value));
const gi = file => expected(file).overall.toLocaleString('it-IT', {useGrouping: 'always', maximumFractionDigits: 2});
const day = (page, key) => press(page, key).then(t => t.split(' · '));

for (const name of Object.keys(BACKENDS)) test(`${name}: Glasgow è nel grafico dalla prima apertura e alla riapertura non rilegge il flusso`, async () => {
  await withNights(name, async (page, env) => {
    await analyzed(page);
    await only(page, 'usage', 'glasgow');
    await settle(page);
    assert.equal((await day(page, 'Home'))[2], `Glasgow: ${gi(brp(20))} su 9`);
    assert.equal((await day(page, 'ArrowRight'))[2], `Glasgow: ${gi(brp(21, 1))} su 9`);
    // Una notte senza flusso non ha barra: mai zero.
    assert.equal((await day(page, 'End'))[2], 'Glasgow: non disponibile');

    let originals = 0;
    page.on('request', request => { if (request.method() === 'GET' && request.url().includes('/source?')) originals++; });
    await openApp(page, env.origin);
    assert.equal((await day(page, 'Home'))[2], `Glasgow: ${gi(brp(20))} su 9`);
    assert.equal(page.workers().length, 0);
    assert.equal(originals, 0);
  }, [brp(20), brp(21, 1), pld(-2)]);
});

test('finché Glasgow si calcola lo dice, poi compare senza disegnare a vista chiusa', async () => {
  const card = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-sd-'));
  const write = f => { fs.mkdirSync(path.dirname(path.join(card, f.path)), {recursive: true}); fs.writeFileSync(path.join(card, f.path), f.data); };
  try {
    await withNights('portatile', async (page, env) => {
      await analyzed(page);
      await env.context.addInitScript(holdGlasgow);
      await env.context.addInitScript(() => { window.hold = true; });
      await openApp(page, env.origin);
      await showCards(page, 'Glasgow');
      await only(page, 'usage', 'glasgow');
      await page.locator('#chart').evaluate(chart => chart.scrollIntoView({block: 'center'}));
      // Un flusso nuovo per la notte più recente: il risultato di prima non vale più.
      write(brp(20, 2));
      await page.locator('#folder').setInputFiles(card);
      await page.waitForFunction(() => window.held.length > 0);
      await settle(page);
      await away(page);
      const before_ = await draws(page);
      assert.match(await page.locator('#glasgow-status').textContent(), /mancano 1 notti/);
      assert.deepEqual(await cardOf(page, 'Glasgow'), ['Glasgow', expected(brp(19)).overall.toLocaleString('it-IT', {useGrouping: 'always', minimumFractionDigits: 1, maximumFractionDigits: 2}), 'in calcolo', '1 notte con dati su 14. Indice sperimentale.']);
      await page.evaluate(() => window.held.splice(0).forEach(run => run()));
      await analyzed(page);
      await settle(page);
      assert.equal(await draws(page), before_);
      const mean = (expected(brp(19)).overall + expected(brp(20, 2)).overall) / 2;
      assert.deepEqual(await cardOf(page, 'Glasgow'), ['Glasgow', mean.toLocaleString('it-IT', {useGrouping: 'always', minimumFractionDigits: 1, maximumFractionDigits: 2}), 'poche notti per il confronto', '2 notti con dati su 14. Indice sperimentale.']);
      // Le colonne si disegnano quando si vedono.
      await back(page);
      assert.equal(await draws(page), before_ + 1);
      assert.equal((await day(page, 'End'))[2], `Glasgow: ${gi(brp(20, 2))} su 9`);
    }, [brp(19), brp(20)]);
  } finally { fs.rmSync(card, {recursive: true, force: true}); }
});

test('90 risultati Glasgow arrivano a gruppi', async () => {
  const nights = Array.from({length: 90}, (_, i) => brp(20 - i));
  await withNights('browser', async page => {
    const start = Date.now();
    await only(page, 'usage', 'glasgow');
    await analyzed(page);
    await settle(page);
    assert.ok(await draws(page) <= 3 + (Date.now() - start) / 250 + 5, 'disegni ' + (await draws(page)));
    assert.equal((await day(page, 'Home'))[2], `Glasgow: ${gi(brp(-69))} su 9`);
  }, nights);
});

test('con una scheda Philips la voce Glasgow non c\'è', async () => {
  await withNights('browser', async page => {
    assert.equal(await page.locator('#metrics input[value="glasgow"]').count(), 0);
    assert.equal(await page.locator('#glasgow-status').textContent(), '');
    assert.equal(page.workers().length, 0);
    await showCards(page, 'Limitazione di flusso', 'Glasgow');
    assert.equal((await latest(page)).title, "Nelle ultime 14 notti gli eventi sono " + (await cardOf(page, 'Eventi per ora'))[1] + " l'ora");
    assert.equal((await cardOf(page, 'Uso'))[1], '0 h 02');
    assert.deepEqual((await cardOf(page, 'Limitazione di flusso')).slice(1), ['-', 'nessun dato', '0 notti con dati su 14']);
    assert.deepEqual((await cardOf(page, 'Glasgow')).slice(1, 3), ['-', 'nessun dato']);
    assert.ok(await cardOf(page, 'Perdite totali'));
  }, philipsCard());
});

test('un originale del flusso perso si dice nella pagina e nella notte', async () => {
  const env = await BACKENDS.portatile(browser);
  try {
    const page = await env.context.newPage();
    await page.goto(env.origin + env.blank);
    await page.evaluate(async ([module, files]) => {
      const archive = await (await import(module)).openArchive();
      await archive.importSources(files.map(({path, data}) => ({path, file: new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], path.split('/').at(-1))})));
    }, [env.module, encode([brp(20)])]);
    fs.rmSync(path.join(env.server.dir, 'sources', createHash('sha256').update(brp(20).data).digest('hex')));
    await openApp(page, env.origin);
    await page.waitForFunction(() => /non calcolato/.test(document.getElementById('glasgow-status').textContent));
    assert.equal(await page.locator('#glasgow-status').textContent(), 'Glasgow non calcolato per 1 notti, originale non letto: 20 dicembre 2026.');
    await showCards(page, 'Glasgow');
    await only(page, 'usage', 'glasgow');
    assert.deepEqual(await cardOf(page, 'Glasgow'), ['Glasgow', '-', 'nessun dato', '0 notti con dati su 14. Indice sperimentale.']);
    assert.equal((await day(page, 'End'))[2], 'Glasgow: non disponibile');
    await page.locator('#open-night').click();
    await page.waitForFunction(() => document.getElementById('night-summary').textContent);
    assert.match(await page.locator('#glasgow-note').textContent(), /^Glasgow non calcolato\. /);
  } finally { await env.close(); }
});

test('FC e RMSSD Polar sono nel trend senza leggere originali', async () => {
  const env = await BACKENDS.portatile(browser);
  try {
    const page = await env.context.newPage();
    await page.goto(env.origin + env.blank);
    const files = encode(sampleNight().filter(f => f.path.endsWith('.edf')));
    const band = encode(sampleNight().filter(f => f.path.startsWith('polar/')));
    await page.evaluate(async ([module, files, band]) => {
      const archive = await (await import(module)).openArchive();
      const file = ({path, data}) => new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], path.split('/').at(-1));
      await archive.importSources(files.map(f => ({path: f.path, file: file(f)})));
      await archive.importPolar(band.map(file), {zone: 'Europe/Rome', night: '2026-12-20'});
    }, [env.module, files, band]);
    let originals = 0;
    env.context.on('request', request => { // Glasgow rilegge il flusso: qui contano solo quelli della fascia.
      if (/source\?path=POLAR/.test(request.url())) originals++; });
    await openApp(page, env.origin);
    await only(page, 'usage', 'polar:hr');
    await pick(page, 'polar:rmssd');
    assert.deepEqual((await press(page, 'End')).split(' · ').slice(-2), ['Frequenza cardiaca: 60 bpm', 'HRV: 32 ms']);
    assert.deepEqual((await press(page, 'Home')).split(' · ').slice(-2), ['Frequenza cardiaca: non disponibile', 'HRV: non disponibile']);
    assert.equal(originals, 0);
  } finally { await env.close(); }
});

// Quattro settimane dal lunedì 23 novembre al 20 dicembre 2026, con un giorno senza dati.
const MONTH = Array.from({length: 28}, (_, i) => 27 - i).filter(i => i !== 10).map(i => night(keyOf(i), 5 + i % 3, {events: {apnea: 2, hypopnea: 3}, channels: {'Leak.2s': channel(4, 'L/min')}}));

test('calendario: settimane da lunedì a domenica con la media, stesse metriche del grafico e scelta da tastiera', async () => {
  await withCatalog(MONTH, async page => {
    await page.getByRole('button', {name: 'Calendario'}).click();
    assert.ok(await page.locator('#chart').isHidden());
    assert.deepEqual(await page.locator('#calendar thead th').allTextContents(), ['Metrica', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom', 'Media']);
    assert.equal(await page.locator('#calendar tbody tr').count(), 4);
    const last = page.locator(`#calendar [data-night="${keyOf(0)}"]`);
    assert.equal(await last.getAttribute('aria-label'), `${dateLong(keyOf(0))}: Eventi per ora 1, Perdite 4 L/min, Uso 5 h 00`);
    assert.match(await page.locator(`#calendar [data-day="${keyOf(10)}"]`).textContent(), /Nessun dato/);
    // La media della settimana: totale degli eventi su totale delle ore.
    const usage = [6, 5, 4, 3, 2, 1, 0].map(i => 5 + i % 3), events = (35 / usage.reduce((a, b) => a + b)).toLocaleString('it-IT', {minimumFractionDigits: 1, maximumFractionDigits: 1});
    assert.equal(await page.locator('#calendar tbody tr').last().locator('.week-mean span').first().textContent(), events);
    // Una tabulazione porta nel calendario, le frecce si muovono tra le notti, Invio sceglie.
    await last.focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.night), keyOf(8));
    assert.equal(await page.locator('#calendar [aria-pressed="true"]').getAttribute('data-night'), keyOf(8));
    assert.ok((await readout(page)).startsWith(dateLong(keyOf(8))));
    await pick(page, 'mean:Leak.2s', false);
    assert.doesNotMatch(await last.getAttribute('aria-label'), /Perdite/);
    await page.setViewportSize({width: 390, height: 800});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });
});

test('calendario: senza una scelta è evidenziata l\'ultima notte, quella della colonna', async () => {
  await withCatalog(MONTH, async page => {
    await page.getByRole('button', {name: 'Calendario'}).click();
    const marked = () => page.locator('#calendar [aria-pressed="true"]').evaluateAll(list => list.map(b => b.dataset.night));
    assert.deepEqual(await marked(), [keyOf(0)]);
    await page.getByRole('button', {name: 'Grafico', exact: true}).click();
    await page.getByRole('button', {name: 'Calendario'}).click();
    assert.deepEqual(await marked(), [keyOf(0)]);
  });
});

test('calendario: con le notti sotto 4 ore nascoste è evidenziata la stessa della colonna', async () => {
  await withCatalog([night(keyOf(0), 3), night(keyOf(1), 6), night(keyOf(2), 6)], async page => {
    await tick(page, '#hide-short');
    await page.getByRole('button', {name: 'Calendario'}).click();
    assert.equal(await page.locator('#calendar [aria-pressed="true"]').getAttribute('data-night'), keyOf(1));
  });
});

test('calendario: sei settimane per volta, avanti, indietro, prima e ultima notte', async () => {
  await withCatalog(YEARS, async page => {
    await page.getByRole('button', {name: 'Calendario'}).click();
    const shown = () => page.locator('#calendar [data-day]').evaluateAll(list => [list[0].dataset.day, list.at(-1).dataset.day]);
    assert.equal(await page.locator('#calendar tbody tr').count(), 6);
    assert.equal((await shown())[1], keyOf(0));
    assert.ok(await page.getByRole('button', {name: 'Settimane successive'}).isDisabled());
    await page.getByRole('button', {name: 'Settimane precedenti'}).click();
    assert.ok((await shown())[1] < keyOf(35));
    await page.locator('#calendar-first').click();
    assert.equal((await shown())[0], keyOf(1824));
    assert.ok(await page.getByRole('button', {name: 'Settimane precedenti'}).isDisabled());
    await page.locator('#calendar-last').click();
    assert.equal((await shown())[1], keyOf(0));
  });
});

test('calendario: si distinguono notte esclusa, note e sorgenti', async () => {
  await withCatalog(MONTH, async page => {
    await page.evaluate(async ({noted, linked, out}) => {
      const {openArchive} = await import('/archive/browser.js');
      const archive = await openArchive();
      const noon = Date.parse(noted + 'T23:00:00Z');
      await archive.saveAnnotation({id: crypto.randomUUID(), night: noted, start: noon, end: noon, title: 'prova', text: '', media: []}, 0);
      await archive.excludeNight(out);
      archive.close();
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('sleep-guardian');
        request.onsuccess = () => {
          const tx = request.result.transaction('polar', 'readwrite');
          tx.objectStore('polar').put({id: 's', type: 'sensor', night: linked, start: 0, hidden: false, channels: [{name: 'EMG', unit: 'mV'}]});
          tx.objectStore('polar').put({id: 'p', night: linked, start: 1, hidden: false, summary: {}, files: []});
          tx.oncomplete = () => { request.result.close(); resolve(); };
          tx.onerror = () => reject(tx.error);
        };
      });
    }, {noted: keyOf(1), linked: keyOf(2), out: keyOf(3)});
    await openApp(page, ORIGIN);
    await page.getByRole('button', {name: 'Calendario'}).click();
    const day = i => page.locator(`#calendar [data-day="${keyOf(i)}"]`);
    await day(1).locator('svg').waitFor();
    assert.match(await day(1).getAttribute('aria-label'), /, 1 nota$/);
    assert.match(await day(2).textContent(), /EMG \+ Polar|Polar \+ EMG/);
    assert.equal(await day(3).locator('.day-state').textContent(), 'Esclusa');
  });
});
