// SPDX-License-Identifier: GPL-3.0-or-later
// La vista della notte provata dalla pagina, sui due archivi.
'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {chromium} = require('playwright');
const {encode, settle, BACKENDS} = require('./helpers.js');
const {sampleNight, dstSession, therapyFile, stamp} = require('../synthetic/sample-night.js');
const {writeEDF} = require('../synthetic/edf.js');
const {writePolar} = require('../synthetic/polar.js');
const {writeRegular} = require('../synthetic/sensor.js');
const {philipsCard, flow, events: philipsEvents, later, laterSummary} = require('../synthetic/philips-card.js');
const {brp, expected} = require('../synthetic/flow.js');

const START = Date.UTC(2026, 11, 20, 22);
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

// save apre ogni disegno di un grafico della notte. Le risposte del worker si possono trattenere.
const spy = () => {
  window.draws = 0;
  const save = CanvasRenderingContext2D.prototype.save;
  CanvasRenderingContext2D.prototype.save = function () { window.draws++; return save.call(this); };
  window.posted = [];
  window.held = [];
  const Original = window.Worker;
  window.Worker = class extends Original {
    postMessage(message, ...rest) { window.posted.push(message); super.postMessage(message, ...rest); }
    set onmessage(handler) {
      this.addEventListener('message', e => {
        const asked = window.posted.find(m => m.id && m.id === e.data.id);
        if (asked && window.broken?.(asked)) e.data.error = 'lettura fallita';
        if (asked && window.hold?.(asked)) window.held.push(() => handler(e)); else handler(e);
      });
    }
  };
};
const sample = () => sampleNight().filter(f => f.path.endsWith('.edf'));
// La sera del 21: solo un file PLD, pressione 9.
const other = () => {
  const start = START + 86400000;
  return {path: `DATALOG/20261221/${stamp(start)}_PLD.edf`, data: therapyFile('PLD', 0, start, 600, {'Press.2s': 9})};
};
const store = (page, module, files) => page.evaluate(async ([module, files]) => {
  const archive = await (await import(module)).openArchive();
  await archive.importSources(files.map(({path, data}) => ({path, file: new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], path.split('/').at(-1))})));
  archive.close();
}, [module, encode(files)]);

async function withNights(name, run, {files = [...sample(), other()], ...options} = {}) {
  const env = await BACKENDS[name](browser);
  try {
    await env.context.addInitScript(spy);
    const page = await env.context.newPage(), errors = [];
    await page.setViewportSize({width: 1200, height: 900});
    if (options.scale) await (await env.context.newCDPSession(page)).send('Emulation.setDeviceMetricsOverride', {width: 1200, height: 900, deviceScaleFactor: options.scale, mobile: false});
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(env.origin + env.blank);
    await store(page, env.module, files);
    await openApp(page, env);
    await run(page, env);
    assert.deepEqual(errors, []);
  } finally { await env.close(); }
}
const both = (title, run, options) => { for (const name of Object.keys(BACKENDS)) test(`${name}: ${title}`, () => withNights(name, run, options)); };
async function openApp(page, env) {
  await page.goto(env.origin + '/app/');
  await page.locator('#folder:enabled').waitFor({state: 'attached'});
}
const text = (page, id) => page.locator('#' + id).textContent();
async function openNight(page, key) {
  const steps = {'2026-12-21': 0, '2026-12-20': 1, '2026-12-19': 2}[key];
  await page.locator('#chart').press('End');
  for (let i = 0; i < steps; i++) await page.locator('#chart').press('ArrowLeft');
  await page.locator('#open-night').click();
  await page.waitForFunction(() => document.getElementById('night-summary').textContent);
  await settle(page);
}
// Il menu di una curva, e le sue voci. "Aggiungi una curva" elenca quelle spente.
const menu = (page, signal) => page.locator(`.signal[data-signal="${signal}"] .handle button`).click();
async function action(page, signal, name) {
  await menu(page, signal);
  await page.locator(`.signal[data-signal="${signal}"] .curve-menu button`, {hasText: name}).click();
}
async function add(page, signal) {
  await page.locator('#curve-add').click();
  await page.locator(`#curve-menu button[value="${signal}"]`).click();
}
const offered = async page => {
  if (await page.locator('#curve-add').isDisabled()) return [];
  return page.locator('#curve-menu button').evaluateAll(list => list.map(b => b.value));
};
const legend = page => page.locator('#curve-legend span').allTextContents();
const plot = (page, signal) => page.locator(`.signal[data-signal="${signal}"] .plot`);
const signals = page => page.locator('.signal').evaluateAll(list => list.map(e => e.dataset.signal));
// Il grafico va da 60 a larghezza-12 e da 10 a 150 px.
const xAt = async (page, signal, fraction) => { await plot(page, signal).scrollIntoViewIfNeeded(); const box = await plot(page, signal).boundingBox(); return {x: box.x + 60 + fraction * (box.width - 72), y: box.y + 80}; };
async function hover(page, signal, fraction) {
  const {x, y} = await xAt(page, signal, fraction);
  await page.mouse.move(x, y);
  await settle(page);
  return page.locator('.signal').evaluateAll(list => Object.fromEntries(list.map(e => {
    const line = e.querySelector('.cursor');
    return [e.dataset.signal, line.hidden ? null : [...line.children].map(c => c.textContent).join(' · ')];
  })));
}
async function drag(page, signal, from, to, shift) {
  const a = await xAt(page, signal, from), b = await xAt(page, signal, to);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, a.y);
  await page.mouse.move(b.x, b.y);
  await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
  await settle(page);
}
// Le altezze (px dall'alto) in cui c'è la curva, in una frazione dell'intervallo. from salta la parte alta: il bordo
// sfumato di una linea scura ha lo stesso grigio dell'EPAP.
const curve = (page, signal, fraction, color = '--curve', from = 0) => plot(page, signal).evaluate((host, [fraction, color, from]) => {
  const canvas = host.querySelector('canvas'), dpr = devicePixelRatio, x = Math.round((60 + fraction * (host.clientWidth - 72)) * dpr);
  const probe = document.createElement('i');
  probe.style.color = `var(${color})`;
  host.append(probe);
  const [r, g, b] = getComputedStyle(probe).color.match(/\d+/g).map(Number);
  probe.remove();
  const {data} = canvas.getContext('2d').getImageData(x, 0, 1, canvas.height), found = [];
  // Solo l'area del grafico: sotto ci sono gli orari, grigi come le curve.
  for (let y = from * dpr; y <= canvas.height - 30 * dpr; y++) if (Math.abs(data[4 * y] - r) + Math.abs(data[4 * y + 1] - g) + Math.abs(data[4 * y + 2] - b) < 60) found.push(y / dpr);
  return found.length ? [Math.round(found[0]), Math.round(found.at(-1))] : null;
}, [fraction, color, from]);
const near = (actual, expected, what) => assert.ok(actual && actual.every((v, i) => Math.abs(v - expected[i]) <= 2), `${what}: ${actual} invece di ${expected}`);
const DEFAULTS = ['Flow.40ms', 'Press.2s', 'Leak.2s', 'FlowLim.2s', 'glasgow'];

for (const scale of [1, 2]) both(`dalla barra al flusso, poi fino ai campioni, a densità ${scale}×`, async page => {
  await openNight(page, '2026-12-20');
  assert.equal(await page.locator('#view-recap').isVisible(), false);
  assert.equal(await page.locator('#nights-list').isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'night-title');
  assert.equal(await text(page, 'night-title'), 'Domenica 20 dicembre 2026');
  assert.equal(await text(page, 'night-summary'), 'Dalle 22:00 alle 01:30, 3 h 00 di uso in tre tratti. Dati: PAP.');
  assert.equal(await text(page, 'range'), 'Dalle 22:00:00 alle 01:30:00');
  assert.deepEqual(await signals(page), DEFAULTS);
  // Canvas largo quanto la vista, con i pixel dello schermo.
  assert.deepEqual(await plot(page, 'Flow.40ms').evaluate(e => { const c = e.querySelector('canvas'); return [c.getBoundingClientRect().width, c.width]; }),
    await plot(page, 'Flow.40ms').evaluate((e, scale) => [e.clientWidth, Math.round(e.clientWidth * scale)], scale));
  // Flusso da -30 a 30 sulla scala tonda da -40 a 40: da 27,5 a 132,5 px. Vuoto tra 1:00 e 1:15 di registrazione.
  near(await curve(page, 'Flow.40ms', 0.1), [28, 132], 'flusso intero');
  assert.equal(await curve(page, 'Flow.40ms', 4000 / 12600), null);
  // Una scala sola per EPAP 4 e IPAP 6, 8 e 10: da 3,52 a 10,48.
  // Da 20 px: sopra c'è il simbolo di un evento, scuro come l'IPAP.
  near(await curve(page, 'Press.2s', 0.1, '--curve', 20), [103, 103], 'pressione 6');
  near(await curve(page, 'Press.2s', 0.5), [57, 57], 'pressione 8');
  for (const fraction of [0.1, 0.5, 0.95]) near(await curve(page, 'Press.2s', fraction, '--epap', 80), [150, 150], 'EPAP 4');
  assert.equal(await curve(page, 'Press.2s', 4000 / 12600, '--epap'), null);
  assert.equal(await curve(page, 'Flow.40ms', 0.1, '--epap'), null);
  assert.deepEqual(await legend(page), ['Flusso: minimo e massimo', 'IPAP', 'EPAP', 'Nessun dato']);
  near(await curve(page, 'Press.2s', 0.95), [10, 10], 'pressione 10');

  // La linea dell'evento a 600 s sta sopra il flusso.
  assert.ok((await Promise.all([-1, 0, 1].map(px => curve(page, 'Flow.40ms', 600 / 12600 + px / 1100, '--event')))).some(Boolean));

  // Dieci secondi dall'inizio: onda quadra, 2 s su e 2 s giù.
  await page.locator('#span button[value="10"]').click();
  await settle(page);
  assert.equal(await text(page, 'range'), 'Dalle 22:00:00 alle 22:00:10');
  near(await curve(page, 'Flow.40ms', 0.1), [28, 28], 'flusso su');
  near(await curve(page, 'Flow.40ms', 0.3), [132, 132], 'flusso giù');
}, {scale});

test('zoom: trascinare, spostare, frecce, annulla, Esc ed eventi', async () => {
  await withNights('browser', async page => {
    await openNight(page, '2026-12-20');
    const range = () => text(page, 'range');
    const span = () => page.evaluate(() => document.querySelector('#span [aria-pressed="true"]')?.value ?? 'custom');
    // Un clic non cambia la vista: fissa il punto, che Esc toglie.
    await drag(page, 'Flow.40ms', 0.5, 0.501);
    assert.equal(await range(), 'Dalle 22:00:00 alle 01:30:00');
    assert.ok(await page.locator('#undo-zoom').isDisabled());
    assert.ok(await page.locator('#pin-note').isVisible());
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#pin-note').isVisible(), false);
    // Da destra a sinistra vale come da sinistra a destra: un quarto della notte.
    await drag(page, 'Press.2s', 0.5, 0.25);
    const seconds = async () => (await range()).replace('Dalle ', '').split(' alle ').map(t => { const [h, m, s] = t.replace(',', '.').split(':').map(Number); return (h < 12 ? h + 24 : h) * 3600 + m * 60 + s - 22 * 3600; });
    let [from, to] = await seconds();
    assert.ok(Math.abs(from - 3150) < 15 && Math.abs(to - 6300) < 15, await range());
    assert.equal(await span(), 'custom');
    // Maiusc e trascinare verso sinistra: si va avanti di mezzo intervallo.
    await drag(page, 'Flow.40ms', 0.75, 0.25, true);
    [from, to] = await seconds();
    assert.ok(Math.abs(from - 4725) < 25 && Math.abs(to - 7875) < 25, await range());
    await page.locator('#undo-zoom').click();
    assert.equal(await range(), 'Dalle 22:00:00 alle 01:30:00');
    assert.equal(await span(), 'all');

    await page.locator('#span button[value="600"]').click();
    await page.locator('#later').click();
    assert.equal(await range(), 'Dalle 22:08:00 alle 22:18:00');
    await page.locator('#night-title').press('ArrowRight');
    assert.equal(await range(), 'Dalle 22:16:00 alle 22:26:00');
    for (let i = 0; i < 3; i++) await page.locator('#night-title').press('ArrowLeft');
    assert.equal(await range(), 'Dalle 22:00:00 alle 22:10:00');
    assert.ok(await page.locator('#earlier').isDisabled());
    await page.locator('#night-title').press('Escape');
    assert.equal(await range(), 'Dalle 22:00:00 alle 01:30:00');

    // Dieci eventi. Quello alle 23:23:20 (5.000 s) si vede in due minuti, al centro.
    const events = await page.locator('#events button').allTextContents();
    assert.equal(events.length, 10);
    assert.deepEqual([events[0], events[1], events[5]], ['Apnea ostruttiva 22:10:00 12 s', 'Ipopnea 22:15:00 15 s', 'Apnea ostruttiva 23:23:20 12 s']);
    await page.locator('#events button').nth(5).click();
    await settle(page);
    assert.equal(await range(), 'Dalle 23:22:20 alle 23:24:20');
    assert.equal(await span(), '120');
    // Lo zoom massimo è 0,2 s.
    for (let i = 0; i < 6; i++) await drag(page, 'Flow.40ms', 0.5, 0.52);
    [from, to] = (await range()).split(' alle ').map(t => Number(t.slice(-6).replace(',', '.')));
    assert.ok(Math.abs(to - from - 0.2) < 0.0015, await range());
  });
});

both('con una notte aperta non si scorre di lato, anche a 390 px e al buio', async page => {
  await openNight(page, '2026-12-20');
  await page.emulateMedia({colorScheme: 'dark'});
  await page.setViewportSize({width: 390, height: 800});
  await settle(page);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
});

both('ogni evento ha il simbolo del suo tipo, nell\'elenco e sul grafico', async page => {
  await openNight(page, '2026-12-20');
  const shapes = await page.locator('#events button').evaluateAll(list => list.map(b => {
    const svg = b.querySelector('svg.event-symbol');
    return `${svg.dataset.shape} ${svg.dataset.filled}`;
  }));
  assert.deepEqual(shapes.slice(0, 2), ['triangle-up true', 'square true']);
  // Il primo evento, l'apnea ostruttiva alle 22:10 (600 s), ha il triangolo in cima al grafico.
  const {x} = await xAt(page, 'Flow.40ms', 600 / 12600), box = await plot(page, 'Flow.40ms').boundingBox();
  const [painted, expected] = await plot(page, 'Flow.40ms').evaluate((host, x) => {
    const canvas = host.querySelector('canvas'), dpr = devicePixelRatio;
    const probe = document.createElement('i');
    probe.style.color = 'var(--testo)';
    host.append(probe);
    const colour = getComputedStyle(probe).color.match(/\d+/g).slice(0, 3).map(Number);
    probe.remove();
    return [[...canvas.getContext('2d').getImageData(Math.round(x * dpr), Math.round(6 * dpr), 1, 1).data].slice(0, 3), colour];
  }, x - box.x);
  assert.ok(painted.every((v, i) => Math.abs(v - expected[i]) < 40), `${painted} invece di ${expected}`);
});

test('il cursore dice il campione, le curve non si ridisegnano, nelle lacune restano linea e ora', async () => {
  await withNights('browser', async page => {
    await openNight(page, '2026-12-20');
    // Notte intera, dove si disegnano gli estremi: il valore è un campione, +30 o -30 secondo l'istante.
    for (const fraction of [0.0501, 0.0713, 0.1007, 0.4999, 0.9203]) {
      const shown = await hover(page, 'Flow.40ms', fraction);
      const [clock, value] = shown['Flow.40ms'].split(' · ');
      const {x} = await xAt(page, 'Flow.40ms', fraction), box = await plot(page, 'Flow.40ms').boundingBox();
      // Il puntatore arriva alla pagina con la sua posizione, da cui si ricava l'istante.
      const seconds = (x - box.x - 60) / (box.width - 72) * 12600, tract = seconds < 3600 ? 0 : seconds < 9900 ? 4500 : 10800;
      const index = Math.round((seconds - tract) / 0.04);
      assert.equal(value, index % 100 < 50 ? 'Flusso 30' : 'Flusso -30', `${fraction} ${clock}`);
      assert.equal(shown['Press.2s'], `${clock} · IPAP / EPAP ${{0: 6, 4500: 8, 10800: 10}[tract]} / 4`);
      assert.match(shown['FlowLim.2s'], /· Limitazione di flusso 0(,2)?$/);
    }
    // Lacuna tra le 23:00 e le 23:15.
    const gap = await hover(page, 'Press.2s', 4050 / 12600);
    for (const signal of DEFAULTS) assert.match(gap[signal], signal === 'Press.2s' ? /^23:07:[23]\d · IPAP \/ EPAP nessun dato$/ : signal === 'glasgow' ? /^23:07:[23]\d · nessuna inspirazione$/ : /^23:07:[23]\d · .+ nessun dato$/);
    const lines = await page.locator('.cursor').evaluateAll(list => new Set(list.map(e => e.style.left)).size);
    assert.equal(lines, 1);

    const before_ = await page.evaluate(() => window.draws);
    const {x, y} = await xAt(page, 'Flow.40ms', 0), seen = new Set();
    for (let i = 0; i < 100; i++) { await page.mouse.move(x + i * 5, y); seen.add(await page.locator('.cursor').first().textContent()); }
    await settle(page);
    assert.equal(await page.evaluate(() => window.draws), before_);
    assert.ok(seen.size > 20);
    await page.mouse.move(5, 5);
    await settle(page);
    assert.equal(await page.locator('.cursor:visible').count(), 0);
  });
});

test('una risposta in ritardo del cursore non mette il valore di prima nel punto nuovo', async () => {
  await withNights('browser', async page => {
    await openNight(page, '2026-12-20');
    await hover(page, 'Press.2s', 0.1);
    await page.evaluate(() => { window.hold = m => m.method === 'getSamples'; });
    await hover(page, 'Press.2s', 0.5);
    for (const fraction of [0.6, 0.7, 0.95]) await hover(page, 'Press.2s', fraction);
    // Finché non risponde, linea e valore restano insieme dov'erano.
    const state = () => plot(page, 'Press.2s').locator('.cursor').evaluate(e => [parseFloat(e.style.left), e.lastElementChild.textContent]);
    const width = (await plot(page, 'Press.2s').boundingBox()).width - 72;
    let [left, value] = await state();
    assert.ok(Math.abs(left - 60 - 0.1 * width) < 1);
    assert.equal(value, 'IPAP / EPAP 6 / 4');
    // Una sola domanda in corso, poi solo l'ultima posizione.
    const asked = await page.evaluate(() => { window.hold = null; const n = window.held.length; window.held.splice(0).forEach(f => f()); return n; });
    assert.equal(asked, 1);
    await settle(page);
    [left, value] = await state();
    assert.ok(Math.abs(left - 60 - 0.95 * width) < 1);
    assert.equal(value, 'IPAP / EPAP 10 / 4');
  });
});

both('cambiando notte i grafici si svuotano e la risposta di prima non entra', async page => {
  await openNight(page, '2026-12-20');
  // La finestra della notte del 20 resta in viaggio mentre si apre quella del 21.
  await page.evaluate(() => { window.hold = m => m.args?.[0] === '2026-12-20'; });
  await page.locator('#span button[value="3600"]').click();
  await settle(page);
  await page.locator('#night-next').click();
  await page.waitForFunction(() => /0 h 10/.test(document.getElementById('night-summary').textContent));
  await settle(page);
  assert.equal(await text(page, 'night-title'), 'Lunedì 21 dicembre 2026');
  const cancelled = await page.evaluate(() => window.posted.filter(m => m.cancel).map(m => window.posted.find(p => p.id === m.cancel).method));
  assert.ok(cancelled.includes('getSignalWindow'));
  const drawn = await page.evaluate(() => window.draws);
  assert.ok(await page.evaluate(() => { const n = window.held.length; window.held.splice(0).forEach(f => f()); return n; }) > 0);
  await settle(page);
  assert.equal(await page.evaluate(() => window.draws), drawn);
  assert.equal(await text(page, 'range'), 'Dalle 22:00:00 alle 22:10:00');
  assert.match((await hover(page, 'Press.2s', 0.5))['Press.2s'], / · IPAP \/ EPAP 9 \/ 4$/);
  // Nella notte del 21 il flusso non c'è, quindi nemmeno Glasgow, e tornando indietro ricompare al suo posto.
  assert.deepEqual(await signals(page), DEFAULTS.slice(1, -1));
  assert.equal(await text(page, 'events-note'), 'Eventi non disponibili.');
  assert.ok(await page.locator('#night-next').isDisabled());

  // Anche l'apertura stessa: si passa oltre prima che la notte sia arrivata.
  await page.evaluate(() => { window.hold = m => m.method === 'getNight' && m.args[0] === '2026-12-20'; });
  await page.locator('#night-previous').click();
  await settle(page);
  assert.equal(await page.locator('#night-body').isVisible(), false);
  await page.locator('#night-previous').click();
  await page.waitForFunction(() => /4 h 00/.test(document.getElementById('night-summary').textContent));
  await page.evaluate(() => { window.held.splice(0).forEach(f => f()); });
  await settle(page);
  assert.equal(await text(page, 'night-title'), 'Sabato 19 dicembre 2026');
  assert.equal(await text(page, 'night-summary'), '4 h 00 di uso. Dati: PAP.');
  assert.match(await text(page, 'night-status'), /solo il riepilogo/);
  assert.equal(await page.locator('#night-body').isVisible(), false);
  await page.locator('#night-close').click();
  assert.equal(await page.locator('#view-recap').isVisible(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'open-night');
});

both('segnali scelti e riordinati si ritrovano alla riapertura', async (page, env) => {
  // Il trascinamento di prova vuole i due grafici nello schermo insieme.
  await page.setViewportSize({width: 1200, height: 1800});
  await openNight(page, '2026-12-20');
  // Trascinando la maniglia: la limitazione di flusso prende il posto del flusso.
  await page.locator('.signal[data-signal="Flow.40ms"]').evaluate(e => e.scrollIntoView());
  await page.locator('.signal[data-signal="FlowLim.2s"] .handle').dragTo(page.locator('.signal[data-signal="Flow.40ms"]'));
  assert.deepEqual(await signals(page), ['FlowLim.2s', 'Flow.40ms', 'Press.2s', 'Leak.2s', 'glasgow']);
  // Dal menu, senza perdere il fuoco.
  await action(page, 'Flow.40ms', 'Sposta giù');
  assert.deepEqual(await signals(page), ['FlowLim.2s', 'Press.2s', 'Flow.40ms', 'Leak.2s', 'glasgow']);
  assert.ok(await page.locator('.signal[data-signal="Flow.40ms"] .handle button').evaluate(e => e === document.activeElement));
  await action(page, 'Leak.2s', 'Togli');
  assert.ok(await page.locator('#curve-add').evaluate(e => e === document.activeElement));
  await add(page, 'RespRate.2s');
  assert.ok(await page.locator('.signal[data-signal="RespRate.2s"] .handle button').evaluate(e => e === document.activeElement));
  await settle(page);
  const chosen = ['FlowLim.2s', 'Press.2s', 'Flow.40ms', 'glasgow', 'RespRate.2s'];
  assert.deepEqual(await signals(page), chosen);
  assert.match((await hover(page, 'RespRate.2s', 0.1))['RespRate.2s'], / · Frequenza respiratoria 15$/);
  // Un segnale tolto e rimesso dopo uno zoom mostra l'intervallo di adesso.
  await action(page, 'Press.2s', 'Togli');
  await page.locator('#night-title').press('Escape');
  await drag(page, 'Flow.40ms', 0.9, 1);
  await add(page, 'Press.2s');
  await settle(page);
  near(await curve(page, 'Press.2s', 0.5), [10, 10], 'solo pressione 10');

  // Una notte senza flusso non ne perde il posto.
  await page.locator('#night-next').click();
  await settle(page);
  assert.deepEqual(await signals(page), ['FlowLim.2s', 'Press.2s', 'RespRate.2s']);
  await action(page, 'RespRate.2s', 'Sposta su');
  await openApp(page, env);
  await openNight(page, '2026-12-20');
  assert.deepEqual(await signals(page), ['FlowLim.2s', 'RespRate.2s', 'Press.2s', 'Flow.40ms', 'glasgow']);

  for (const broken of ['{', 'null', '{"shown":3}']) {
    await page.evaluate(value => localStorage.setItem('sleep-guardian:night', value), broken);
    await openApp(page, env);
    await openNight(page, '2026-12-20');
    assert.deepEqual(await signals(page), DEFAULTS, broken);
  }
  for (const signal of DEFAULTS) await action(page, signal, 'Togli');
  assert.deepEqual(await signals(page), []);
  assert.match(await page.locator('#group-respiro .group-note').textContent(), /^scheda SD, 0 curve di \d+$/);
});

test('un originale perso è nominato e il resto si vede', async () => {
  await withNights('portatile', async (page, env) => {
    const {DatabaseSync} = require('node:sqlite');
    const db = new DatabaseSync(path.join(env.server.dir, 'archive.sqlite'), {readOnly: true, timeout: 5000});
    for (const {sha256} of db.prepare("SELECT sha256 FROM sources WHERE path LIKE '%20261220_231500_BRP.EDF' OR path LIKE '%20261220%_EVE.EDF'").all())
      fs.rmSync(path.join(env.server.dir, 'sources', sha256));
    db.close();
    await openNight(page, '2026-12-20');
    const problems = await page.locator('#night-problems li').allTextContents();
    assert.equal(problems.length, 3);
    assert.match(problems[0], /^Originale non letto: DATALOG\/20261220\/20261220_220000_EVE\.EDF\./);
    assert.match(problems[1], /^Originale non letto: DATALOG\/20261220\/20261220_231500_BRP\.EDF\./);
    assert.equal(problems[2], 'Dati mancanti dalle 23:15:00 alle 00:45:00: all\'import c\'erano.');
    assert.equal(await text(page, 'events-note'), 'Eventi non disponibili.');
    // Nel vuoto, ma fuori dalla scritta "Nessun dato" che sta al centro: il suo bordo ha il grigio della curva.
    assert.equal(await curve(page, 'Flow.40ms', 0.4), null);
    near(await curve(page, 'Flow.40ms', 0.1), [28, 132], 'flusso rimasto');
    near(await curve(page, 'Press.2s', 0.5), [57, 57], 'pressione');
  });
});

test('se il server si ferma si dice, e quando torna la notte si apre', async () => {
  await withNights('portatile', async (page, env) => {
    await env.context.route('**/api/**', route => route.abort());
    await page.locator('#chart').press('End');
    await page.locator('#open-night').click();
    await page.waitForFunction(() => /non risponde/.test(document.getElementById('night-status').textContent));
    await env.context.unroute('**/api/**');
    await page.locator('#night-previous').click();
    await page.waitForFunction(() => /3 h 00/.test(document.getElementById('night-summary').textContent));
  });
});

both('dopo un import la notte aperta si rilegge', async page => {
  await openNight(page, '2026-12-21');
  await page.locator('#span button[value="120"]').click();
  assert.match((await hover(page, 'Press.2s', 0.5))['Press.2s'], / · IPAP \/ EPAP 9 \/ 4$/);
  const card = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-sd-')), file = path.join(card, other().path);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, therapyFile('PLD', 0, START + 86400000, 1200, {'Press.2s': 11}));
  try {
    await page.locator('#folder').setInputFiles(card);
    await page.waitForFunction(() => /aggiornate 1/.test(document.getElementById('status').textContent));
    await page.waitForFunction(() => /0 h 20/.test(document.getElementById('night-summary').textContent));
    await settle(page);
    assert.equal(await text(page, 'range'), 'Dalle 22:00:00 alle 22:20:00');
    assert.match((await hover(page, 'Press.2s', 0.5))['Press.2s'], / · IPAP \/ EPAP 11 \/ 4$/);
  } finally { fs.rmSync(card, {recursive: true, force: true}); }
});

test('uscito il puntatore, una risposta in ritardo non lascia la linea sul grafico', async () => {
  await withNights('browser', async page => {
    await openNight(page, '2026-12-20');
    await hover(page, 'Flow.40ms', 0.05);
    await page.evaluate(() => { window.hold = m => m.method === 'getSamples'; });
    await hover(page, 'Flow.40ms', 0.1);
    await page.mouse.move(5, 5);
    await page.locator('#span button[value="3600"]').click();
    await settle(page);
    assert.equal(await page.evaluate(() => { window.hold = null; const n = window.held.length; window.held.splice(0).forEach(f => f()); return n; }), 1);
    await settle(page);
    assert.equal(await page.locator('.cursor:visible').count(), 0);
  });
});

test('dopo uno zoom la linea resta sul suo istante anche prima della risposta', async () => {
  await withNights('browser', async page => {
    await openNight(page, '2026-12-20');
    await hover(page, 'Flow.40ms', 0.1);
    await page.evaluate(() => { window.hold = m => m.method === 'getSamples'; });
    // Senza scorrere la pagina: il puntatore resta sul grafico, e con lui la linea.
    await page.locator('#span button[value="3600"]').evaluate(b => b.click());
    await settle(page);
    // 1.260 s su 3.600.
    const width = (await plot(page, 'Flow.40ms').boundingBox()).width - 72;
    const left = await plot(page, 'Flow.40ms').locator('.cursor').evaluate(e => parseFloat(e.style.left));
    assert.ok(Math.abs(left - 60 - 0.35 * width) < 4, `${left}`);
  });
});

test('due zoom di fila: vale il secondo, e in vista a linee la lacuna resta vuota', async () => {
  await withNights('browser', async page => {
    await openNight(page, '2026-12-20');
    await page.evaluate(() => { window.hold = m => m.method === 'getSignalWindow'; });
    await page.locator('#span button[value="600"]').click();
    await settle(page);
    await page.evaluate(() => { window.hold = null; });
    await page.locator('#span button[value="3600"]').click();
    await settle(page);
    const drawn = await page.evaluate(() => window.draws);
    assert.equal(await page.evaluate(() => { const n = window.held.length; window.held.splice(0).forEach(f => f()); return n; }), 5);
    await settle(page);
    assert.equal(await page.evaluate(() => window.draws), drawn);

    await page.locator('#later').click();
    await settle(page);
    assert.equal(await text(page, 'range'), 'Dalle 22:48:00 alle 23:48:00');
    near(await curve(page, 'Press.2s', 0.1), [80, 80], 'pressione 6');
    near(await curve(page, 'Press.2s', 0.6), [10, 10], 'pressione 8');
    // Le 23:07:30, a metà della lacuna.
    assert.equal(await curve(page, 'Press.2s', 0.325), null);

    // Ridimensionando, il canvas segue la vista.
    await page.setViewportSize({width: 700, height: 900});
    await settle(page);
    const [css, pixels] = await plot(page, 'Press.2s').evaluate(e => [e.clientWidth, e.querySelector('canvas').width]);
    assert.ok(css < 700);
    assert.equal(pixels, css);
  });
});

test('un import senza novità non sposta il fuoco, Esc vale anche dai comandi', async () => {
  await withNights('browser', async page => {
    await openNight(page, '2026-12-21');
    await page.locator('#span button[value="120"]').click();
    await page.locator('#span button[aria-pressed="true"]').press('Escape');
    assert.equal(await text(page, 'range'), 'Dalle 22:00:00 alle 22:10:00');
    const card = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-sd-')), file = path.join(card, other().path);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, other().data);
    try {
      await page.locator('#span button[aria-pressed="true"]').focus();
      await page.locator('#folder').setInputFiles(card);
      await page.waitForFunction(() => /Importate 0/.test(document.getElementById('status').textContent));
      await settle(page);
      assert.equal(await page.evaluate(() => document.activeElement.closest('#span')?.id), 'span');
      // Il pulsante di una curva resta suo. "Avanti" sparisce sulla notte intera: va sulla durata.
      for (const control of ['.signal[data-signal="Press.2s"] .handle button', '#later']) {
        await page.locator('#span button[value="120"]').click();
        await page.locator(control).focus();
        await page.evaluate(() => { document.getElementById('status').textContent = ''; });
        await page.locator('#folder:enabled').setInputFiles(card);
        await page.waitForFunction(() => /Importate 0/.test(document.getElementById('status').textContent));
        await settle(page);
        assert.equal(await page.evaluate(() => document.activeElement.closest('#span')?.id ?? document.activeElement.ariaLabel), control === '#later' ? 'span' : 'Azioni: Pressione IPAP', control);
      }
    } finally { fs.rmSync(card, {recursive: true, force: true}); }
  });
});

test('con la notte riletta lentamente dopo un import il fuoco torna sul suo comando', async () => {
  await withNights('browser', async page => {
    await openNight(page, '2026-12-21');
    const card = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-sd-')), file = path.join(card, other().path);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, other().data);
    try {
      // Passano dei fotogrammi fra la notte svuotata e quella ridisegnata: il grafico del Recap non deve chiudere prima l'import.
      await page.evaluate(() => { const post = Worker.prototype.postMessage; Worker.prototype.postMessage = function (...a) { setTimeout(() => post.apply(this, a), 150); }; });
      await page.locator('.signal[data-signal="Press.2s"] .handle button').focus();
      await page.locator('#folder').setInputFiles(card);
      await page.waitForFunction(() => /Importate 0/.test(document.getElementById('status').textContent));
      await settle(page);
      assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Azioni: Pressione IPAP');
    } finally { fs.rmSync(card, {recursive: true, force: true}); }
  });
});

const rows = (page, id) => page.locator(`#${id} tbody tr`).evaluateAll(list => list.map(tr => [...tr.cells].map(c => c.textContent)));
const show = (page, id) => page.locator(`#${id}`).evaluate(e => { e.open = true; });
const tab = (page, name) => page.locator(`#night-tabs button[value="${name}"]`).click();
// Un blocco per segnale: "Nome (unità)" e sotto i cinque valori.
const statRows = page => page.locator('#stats table').evaluateAll(list => list.map(t => {
  const [, name, unit] = t.caption.textContent.match(/^(.*) \((.*)\)$/);
  return [name, unit, ...[...t.tBodies[0].rows].map(r => r.cells[1].textContent)];
}));

test('senza EPAP la pressione resta sola, e l\'EPAP ha anche il suo grafico', async () => {
  const start = START + 2 * 86400000;
  const alone = {path: `DATALOG/20261222/${stamp(start)}_PLD.edf`, data: writeEDF({start, recordSeconds: 60, signals: [{label: 'Press.2s', unit: 'cmH2O', samples: 30, values: new Float64Array(300).fill(9)}]})};
  await withNights('browser', async page => {
    await page.locator('#chart').press('End');
    await page.locator('#open-night').click();
    await page.waitForFunction(() => document.getElementById('night-summary').textContent);
    await settle(page);
    near(await curve(page, 'Press.2s', 0.5), [80, 80], 'solo IPAP');
    assert.equal((await legend(page)).includes('EPAP'), false);
    assert.match((await hover(page, 'Press.2s', 0.5))['Press.2s'], /^\S+ · Pressione IPAP 9$/);
    await page.locator('#night-previous').click();
    await page.waitForFunction(() => /21 dicembre 2026/.test(document.getElementById('night-title').textContent) && /EPAP/.test(document.getElementById('curve-legend').textContent));
    await add(page, 'EprPress.2s');
    await settle(page);
    near(await curve(page, 'EprPress.2s', 0.5), [80, 80], 'EPAP da sola');
    near(await curve(page, 'Press.2s', 0.5, '--epap'), [150, 150], 'EPAP sovrapposta');
    assert.match((await hover(page, 'Press.2s', 0.5))['EprPress.2s'], / · Pressione EPAP 4$/);
  }, {files: [...sample(), other(), alone]});
});

async function jump(page, time) {
  await page.locator('#goto-time').fill(time);
  await page.locator('#goto-time').press('Enter');
  await settle(page);
}
both('"Vai all\'ora" porta i grafici sull\'orario scritto', async page => {
  await openNight(page, '2026-12-20');
  await jump(page, '23:23:20');
  assert.equal(await text(page, 'range'), 'Dalle 23:18:20 alle 23:28:20');
  await page.locator('#undo-zoom').click();
  assert.equal(await text(page, 'range'), 'Dalle 22:00:00 alle 01:30:00');
  await page.locator('#span button[value="120"]').click();
  // Dopo mezzanotte, senza secondi.
  await jump(page, '00:30');
  assert.equal(await text(page, 'range'), 'Dalle 00:29:00 alle 00:31:00');
  await jump(page, '22:00:00');
  assert.equal(await text(page, 'range'), 'Dalle 22:00:00 alle 22:02:00');
  await jump(page, '01:30:00');
  assert.equal(await text(page, 'range'), 'Dalle 01:28:00 alle 01:30:00');
});

test('un orario fuori dalla notte non sposta la vista e lo dice', async () => {
  await withNights('browser', async page => {
    await openNight(page, '2026-12-20');
    await page.locator('#span button[value="120"]').click();
    // Il messaggio sta accanto al campo e un disegno in ritardo non lo toglie.
    await page.evaluate(() => { window.hold = ({method}) => method === 'getSignalWindow'; });
    await page.locator('#span button[value="300"]').click();
    await jump(page, '12:00');
    await page.evaluate(() => { window.hold = null; window.held.splice(0).forEach(run => run()); });
    await settle(page);
    assert.match(await text(page, 'goto-note'), /non rientra/);
    await page.locator('#undo-zoom').click();
    assert.equal(await text(page, 'goto-note'), '');
    for (const time of ['12:00', '01:30:01']) {
      await jump(page, time);
      assert.equal(await text(page, 'range'), 'Dalle 22:00:00 alle 22:02:00');
      assert.equal(await text(page, 'goto-note'), 'L\'orario non rientra in questa notte: va dalle 22:00:00 alle 01:30:00.');
    }
    await jump(page, '23:00');
    assert.equal(await text(page, 'range'), 'Dalle 22:59:00 alle 23:01:00');
    assert.equal(await text(page, 'goto-note'), '');
    // Nella pausa tra le 23:00 e le 23:15 ci si va lo stesso.
    await jump(page, '23:05');
    assert.equal(await text(page, 'range'), 'Dalle 23:04:00 alle 23:06:00');
    // Non al centro, dove c'è la scritta "Nessun dato": il suo grigio è vicino a quello della curva.
    assert.equal(await curve(page, 'Flow.40ms', 0.25), null);
    // Nel campo le frecce restano sue, Esc vale come dagli altri comandi.
    await page.locator('#goto-time').press('ArrowLeft');
    assert.equal(await text(page, 'range'), 'Dalle 23:04:00 alle 23:06:00');
    await page.locator('#goto-time').press('Escape');
    assert.equal(await text(page, 'range'), 'Dalle 22:00:00 alle 01:30:00');
  });
});

both('statistiche della notte intera, con gli zeri esclusi solo a richiesta', async page => {
  await openNight(page, '2026-12-20');
  await tab(page, 'numeri');
  const table = async () => Object.fromEntries((await statRows(page)).map(([name, ...rest]) => [name, rest]));
  const whole = await table();
  assert.deepEqual(whole['Pressione IPAP'], ['cmH2O', '6', '8', '10', '10', '7,67']);
  assert.deepEqual(whole['Pressione EPAP'], ['cmH2O', '4', '4', '4', '4', '4']);
  assert.deepEqual(whole['Flusso'], ['L/min', '-30', '0', '30', '30', '0']);
  assert.deepEqual(whole['Perdite'], ['L/min', '6', '6', '6', '6', '6']);
  assert.equal(whole['Volume corrente'][0], 'mL');
  assert.equal(whole['Limitazione di flusso'][0], 'indice');
  assert.equal(Object.keys(whole).length, 11);
  await page.locator('#span button[value="120"]').click();
  await settle(page);
  assert.deepEqual(await table(), whole);
  // Il solo riepilogo non ha statistiche.
  await page.locator('#night-previous').click();
  await page.waitForFunction(() => /4 h 00/.test(document.getElementById('night-summary').textContent));
  assert.equal(await page.locator('#night-stats').isVisible(), false);
});

test('gli zeri si escludono da frequenza respiratoria, volume e ventilazione', async () => {
  const start = START + 86400000, values = v => Float64Array.from({length: 300}, (_, i) => i < 150 ? 0 : v);
  const file = {path: `DATALOG/20261221/${stamp(start)}_PLD.edf`, data: writeEDF({start, recordSeconds: 60, signals: [
    {label: 'RespRate.2s', unit: 'bpm', samples: 30, values: values(16)}, {label: 'Snore.2s', unit: '', samples: 30, values: values(2)}]})};
  await withNights('browser', async page => {
    await openNight(page, '2026-12-21');
    await tab(page, 'numeri');
    const means = async () => (await statRows(page)).map(r => r.at(-1));
    assert.deepEqual(await means(), ['8', '1']);
    await page.locator('#stats-zeros').check();
    assert.deepEqual(await means(), ['16', '1']);
  }, {files: [file]});
});

both('impostazioni dell\'apparecchio, e mai quelle di un\'altra notte', async page => {
  await openNight(page, '2026-12-19');
  await tab(page, 'regolazioni');
  await show(page, 'night-settings');
  await page.waitForFunction(() => document.querySelector('#settings tr'));
  assert.deepEqual(await rows(page, 'settings'), [['Modalità', 'ASV'], ['EPAP', '6 cmH2O'], ['PS minima', '3 cmH2O'], ['PS massima', '12 cmH2O'], ['IPAP massima (calcolata)', '18 cmH2O']]);
  assert.deepEqual((await rows(page, 'raw-settings')).find(([field]) => field === 'Duration'), ['Duration', '240']);
  // La risposta della notte del 20 arriva quando si guarda già quella del 21, che non è nello STR.
  await page.evaluate(() => { window.hold = m => m.method === 'getSettings' && m.args[0] === '2026-12-20'; });
  await page.locator('#night-next').click();
  await page.waitForFunction(() => window.held.length);
  assert.deepEqual(await rows(page, 'settings'), []);
  await page.locator('#night-next').click();
  await page.waitForFunction(() => /non disponibili/.test(document.getElementById('settings-note').textContent));
  await page.evaluate(() => { window.held.splice(0).forEach(f => f()); });
  await settle(page);
  assert.deepEqual([await rows(page, 'settings'), await rows(page, 'raw-settings')], [[], []]);
  assert.equal(await page.locator('#raw-settings').isVisible(), false);
});

both('una notte Philips: intervalli, eventi, statistiche e impostazioni', async page => {
  await page.locator('#chart').press('End');
  await page.locator('#open-night').click();
  await page.waitForFunction(() => document.getElementById('night-summary').textContent);
  await settle(page);
  assert.equal(await text(page, 'night-summary'), 'Dalle 22:00 alle 23:02, 0 h 04 di uso in due tratti. Dati: PAP.');
  assert.deepEqual(await signals(page), ['PRS1.Flow', 'PRS1.Pressure', 'PRS1.TotalLeak']);
  assert.equal(await text(page, 'events-note'), 'Elenco incompleto: mancano gli eventi di una parte della notte.');
  assert.deepEqual(await page.locator('#events button').allTextContents(), ['Apnea ostruttiva 22:00:23 ', 'Ipopnea 22:01:27 ', 'Respiro periodico 22:01:40 8 s']);
  assert.equal(await page.locator('#night-problems li').count(), 0);

  // Larghezza dispari: il passaggio da 8 a 10 cade sul bordo di un pixel, non a metà.
  await page.setViewportSize({width: 1201, height: 720});
  await page.locator('#span button[value="120"]').click();
  await settle(page);
  // Pressione 8 per un minuto, poi 10: due tratti orizzontali, niente che li unisca.
  near(await curve(page, 'PRS1.Pressure', 0.25), [150, 150], 'pressione 8');
  near(await curve(page, 'PRS1.Pressure', 0.75), [10, 10], 'pressione 10');
  assert.ok((await Promise.all([-2, -1, 0, 1, 2].map(px => curve(page, 'PRS1.Pressure', 0.5 + px / 1100)))).every(c => !c || c[1] - c[0] < 5));
  // Dentro un solo intervallo si vede ancora.
  await page.locator('#span button[value="10"]').click();
  await page.locator('#later').click();
  await settle(page);
  near(await curve(page, 'PRS1.TotalLeak', 0.5), [80, 80], 'perdite 20');
  assert.match((await hover(page, 'PRS1.TotalLeak', 0.9))['PRS1.TotalLeak'], / · Perdite totali, sfiato compreso 20$/);

  await tab(page, 'numeri');
  assert.deepEqual((await statRows(page)).find(([name]) => /^Perdite totali/.test(name)).slice(1), ['L/min', '20', '20', '40', '40', '30']);
  await tab(page, 'regolazioni');
  await show(page, 'night-settings');
  assert.deepEqual(await rows(page, 'settings'), [['Modalità', 'AutoCPAP'], ['Pressione minima', '6 cmH2O'], ['Pressione massima', '14 cmH2O']]);
  assert.match(await text(page, 'settings-note'), /sfiato/);
  const raw = await rows(page, 'raw-settings');
  assert.deepEqual(raw[0], ['22:00:00 · sessione 42', 'Mode', 'CPAP']);
  assert.deepEqual(raw.at(-1), ['23:00:00 · sessione 43', '0x0d', '60, 140']);
}, {files: philipsCard({more: [['0000002B', '001', laterSummary]]})});

test('Philips: la sessione senza riepilogo è segnalata e i suoi eventi si raggiungono, anche con scelte fatte per ResMed', async () => {
  await withNights('browser', async (page, env) => {
    await page.evaluate(() => localStorage.setItem('sleep-guardian:night', '{"shown":["Flow.40ms"],"order":["Flow.40ms","Press.2s"]}'));
    await openApp(page, env);
    await page.locator('#chart').press('End');
    await page.locator('#open-night').click();
    await page.waitForFunction(() => document.getElementById('night-summary').textContent);
    await settle(page);
    assert.deepEqual(await signals(page), ['PRS1.Flow', 'PRS1.Pressure', 'PRS1.TotalLeak']);
    assert.deepEqual(await page.locator('#night-problems li').allTextContents(), ['Registrazione senza riepilogo dalle 23:00:00 alle 23:02:00: non conta nell\'uso.']);
    await page.locator('#events button').nth(3).click();
    await settle(page);
    assert.equal(await text(page, 'range'), 'Dalle 22:59:23 alle 23:01:23');
    near(await curve(page, 'PRS1.Pressure', 0.6), [150, 150], 'pressione 8');
    // Aperta prima una notte con il solo flusso, le altre mostrano comunque pressione e perdite.
    await page.evaluate(() => localStorage.setItem('sleep-guardian:night', '{"shown":["Flow.40ms"],"order":["Flow.40ms","Press.2s"]}'));
    await openApp(page, env);
    await page.locator('#chart').press('Home');
    await page.locator('#open-night').click();
    await page.waitForFunction(() => document.querySelector('.signal'));
    await page.locator('#night-next').click();
    await page.waitForFunction(() => document.querySelectorAll('.signal').length > 1);
    assert.deepEqual(await signals(page), ['PRS1.Flow', 'PRS1.Pressure', 'PRS1.TotalLeak']);
  }, {files: philipsCard({more: [['0000002B', '002', philipsEvents(later)], ['00000001', '005', flow(60, {start: later.start - 90000, id: 1})]]})});
});

const itNumber = v => v.toLocaleString('it-IT', {useGrouping: 'always', maximumFractionDigits: 2});
const glasgowDone = page => page.waitForFunction(() => document.getElementById('glasgow-status').textContent === '');

both('la notte mostra il totale, le nove componenti e quanto è stato analizzato', async page => {
  await glasgowDone(page);
  await openNight(page, '2026-12-21');
  const row = expected(brp(21, 1));
  assert.match(await text(page, 'glasgow-note'), new RegExp(`^Glasgow ${itNumber(row.overall)} su 9 · ${itNumber(row.inspirations)} inspirazioni · analizzate 0 h 05 di 0 h 05 di uso\\.`));
  assert.deepEqual(await rows(page, 'glasgow'), Object.values(row.components).map((v, i) => [
    ['Skew', 'Spike', 'Flat Top', 'Top Heavy', 'Multi Peak', 'No Pause', 'Inspir Rate', 'Multi Breath', 'Variable Amp'][i], itNumber(v)]));
  // Una notte di solo PLD non ha flusso.
  await page.locator('#night-close').click();
  await openNight(page, '2026-12-20');
  assert.equal(await text(page, 'glasgow-note'), 'Glasgow non disponibile: manca il flusso ad alta risoluzione (file BRP).');
  assert.deepEqual(await rows(page, 'glasgow'), []);
}, {files: [brp(21, 1), {path: `DATALOG/20261220/${stamp(START)}_PLD.edf`, data: therapyFile('PLD', 0, START, 600)}]});

// Trattiene le risposte del calcolo Glasgow finché la prova non le lascia andare.
const holdGlasgow = () => {
  const Original = window.Worker;
  window.held = [];
  window.hold = true;
  window.Worker = class extends Original {
    constructor(url, options) { super(url, options); this.glasgow = String(url).includes('glasgow'); }
    set onmessage(handler) {
      this.addEventListener('message', e => { if (this.glasgow && window.hold) window.held.push(() => handler(e)); else handler(e); });
    }
  };
};

test('i numeri di Glasgow compaiono nella notte aperta quando arrivano, mai quelli di un\'altra', async () => {
  const env = await BACKENDS.browser(browser);
  try {
    await env.context.addInitScript(holdGlasgow);
    const page = await env.context.newPage();
    await page.goto(env.origin + env.blank);
    await store(page, env.module, [brp(20), brp(21, 1)]);
    await openApp(page, env);
    await page.waitForFunction(() => window.held.length >= 3);
    await openNight(page, '2026-12-21');
    assert.equal(await text(page, 'glasgow-note'), 'Glasgow in calcolo.');
    await page.evaluate(() => { window.hold = false; window.held.splice(0).forEach(run => run()); });
    await glasgowDone(page);
    assert.ok((await text(page, 'glasgow-note')).startsWith(`Glasgow ${itNumber(expected(brp(21, 1)).overall)} su 9`));
    await page.locator('#night-previous').click();
    await page.waitForFunction(() => document.getElementById('night-title').textContent.endsWith('20 dicembre 2026') && document.getElementById('night-summary').textContent);
    assert.ok((await text(page, 'glasgow-note')).startsWith(`Glasgow ${itNumber(expected(brp(20)).overall)} su 9`));
  } finally { await env.close(); }
});

test('Philips: la notte dice perché non c\'è Glasgow', async () => {
  await withNights('browser', async page => {
    await openNight(page, '2024-01-01');
    assert.equal(await text(page, 'glasgow-note'), 'Glasgow non disponibile: richiede il flusso ResMed a 25 Hz, quello Philips è a 5 Hz.');
    assert.equal((await offered(page)).includes('glasgow'), false);
  }, {files: philipsCard()});
});

both('dopo un import in un\'altra scheda non mostra il Glasgow di prima', async (page, env) => {
  await glasgowDone(page);
  const other = await env.context.newPage();
  await other.goto(env.origin + env.blank);
  await store(other, env.module, [brp(20, 2)]);
  await openNight(page, '2026-12-20');
  assert.equal(await text(page, 'glasgow-note'), 'L\'archivio è cambiato in un\'altra scheda: ricarica la pagina per vedere Glasgow.');
  assert.deepEqual(await rows(page, 'glasgow'), []);
  await openApp(page, env);
  await glasgowDone(page);
  await openNight(page, '2026-12-20');
  assert.ok((await text(page, 'glasgow-note')).startsWith(`Glasgow ${itNumber(expected(brp(20, 2)).overall)} su 9`));
}, {files: [brp(20), brp(21, 1)]});

// Il colore al centro della striscia di una riga (0 il totale, poi le componenti), in una frazione dell'intervallo.
const cell = (page, row, fraction) => plot(page, 'glasgow').evaluate((host, [row, fraction]) => {
  const canvas = host.querySelector('canvas'), dpr = devicePixelRatio;
  return [...canvas.getContext('2d').getImageData(Math.round((60 + fraction * (host.clientWidth - 72)) * dpr), Math.round((10 + row * 26 + 19) * dpr), 1, 1).data].slice(0, 3);
}, [row, fraction]);
const EMPTY = [212, 212, 212];
const glasgowHint = page => page.locator('.signal[data-signal="glasgow"] [role=status]').textContent();
const mapped = page => page.waitForFunction(() => /^Più intenso/.test(document.querySelector('.signal[data-signal="glasgow"] [role=status]')?.textContent));

both('la mappa Glasgow: componenti colorate, pausa vuota, stesso intervallo e cursore dei segnali', async page => {
  await glasgowDone(page);
  await openNight(page, '2026-12-20');
  await mapped(page);
  // Prima ora: respiri a cima piatta. Poi una pausa, e un secondo tratto senza quel difetto. In ordine: totale, Skew, Spike, Flat Top.
  assert.equal(await text(page, 'range'), 'Dalle 22:00:00 alle 23:05:00');
  const [flat, spike] = [await cell(page, 3, 0.03), await cell(page, 2, 0.03)];
  assert.ok(flat[1] < 110, `Flat Top pieno: ${flat}`);
  assert.ok(spike[1] > 235 && spike[1] < 250, `Spike a zero: ${spike}`);
  assert.deepEqual(await cell(page, 3, 0.5), EMPTY);
  assert.ok((await cell(page, 3, 0.96))[1] > 235, 'nel secondo tratto Flat Top è a zero');

  // Stessa linea, senza ridisegni.
  const draws = await page.evaluate(() => window.draws);
  let labels = await hover(page, 'Flow.40ms', 0.03);
  assert.match(labels.glasgow, /^22:01:5\d · Glasgow medio (2,\d+|3)$/);
  labels = await hover(page, 'glasgow', 0.5);
  assert.match(labels.glasgow, /nessuna inspirazione$/);
  assert.match(labels['Flow.40ms'], /nessun dato$/);
  const x = signal => plot(page, signal).evaluate(e => e.querySelector('.cursor').style.left);
  assert.equal(await x('glasgow'), await x('Flow.40ms'));
  assert.equal(await page.evaluate(() => window.draws), draws);

  // Si ingrandisce dall'uno e dall'altro.
  await drag(page, 'glasgow', 0, 0.05);
  const range = await text(page, 'range');
  assert.match(range, /^Dalle 22:00:00 alle 22:03:1\d$/);
  assert.ok((await cell(page, 3, 0.5))[1] < 255 && await curve(page, 'Flow.40ms', 0.5));
  // Da vicino, tra un respiro e l'altro non compaiono pause che non ci sono.
  for (let i = 1; i < 20; i++) assert.notDeepEqual(await cell(page, 3, i / 20), EMPTY);
  await page.locator('#span button[value="10"]').click();
  await settle(page);
  // Pochi decimi di secondo: può non iniziare nessuna inspirazione, e la pagina continua a funzionare.
  for (let i = 0; i < 3; i++) await drag(page, 'Flow.40ms', 0.5, 0.55);
  assert.equal(await glasgowHint(page), 'Nessuna inspirazione inizia in questo intervallo.');
  await page.locator('#night-title').press('Escape');
  await mapped(page);
}, {files: [brp(20, 1), brp(20, 0, 1)]});

both('il grafico Glasgow si nasconde, si sposta e si ritrova; chi aveva già scelto lo vede una volta', async (page, env) => {
  await page.evaluate(() => localStorage.setItem('sleep-guardian:night', '{"shown":["Flow.40ms"],"order":["Flow.40ms","Press.2s","Leak.2s","FlowLim.2s"]}'));
  await openApp(page, env);
  await glasgowDone(page);
  await openNight(page, '2026-12-21');
  assert.deepEqual(await signals(page), ['Flow.40ms', 'glasgow']);
  assert.equal(await page.locator('.signal[data-signal="glasgow"] .export').count(), 0);
  await action(page, 'glasgow', 'Sposta su');
  assert.deepEqual(await signals(page), ['glasgow', 'Flow.40ms']);
  await openApp(page, env);
  await openNight(page, '2026-12-21');
  await mapped(page);
  assert.deepEqual(await signals(page), ['glasgow', 'Flow.40ms']);
  assert.ok(await curve(page, 'Flow.40ms', 0.5));
  // Da solo: il cursore si vede lo stesso.
  await action(page, 'Flow.40ms', 'Togli');
  await settle(page);
  assert.match((await hover(page, 'glasgow', 0.5)).glasgow, /Glasgow medio/);
  await add(page, 'Flow.40ms');
  await action(page, 'glasgow', 'Togli');
  await openApp(page, env);
  await openNight(page, '2026-12-21');
  assert.deepEqual(await signals(page), ['Flow.40ms']);
}, {files: [brp(21, 1)]});

both('le curve Glasgow si scelgono e si ritrovano, e si interrompono nella pausa', async (page, env) => {
  await glasgowDone(page);
  await openNight(page, '2026-12-20');
  await mapped(page);
  const kind = page.getByLabel('Tipo di grafico Glasgow'), series = () => page.locator('.signal[data-signal="glasgow"] input:checked').evaluateAll(list => list.map(e => e.value));
  await kind.getByRole('button', {name: 'Curve'}).click();
  await settle(page);
  assert.deepEqual(await series(), ['overall', 'flatTop', 'topHeavy']);
  // Totale a 3 su 9 e Top Heavy a 1, da 270 px (zero) a 10 px (massimo). Nella pausa niente.
  // covered: quante colonne di un tratto hanno la linea a quell'altezza.
  const covered = (y, from = 0.02, to = 0.2) => plot(page, 'glasgow').evaluate((host, [y, from, to]) => {
    const canvas = host.querySelector('canvas'), dpr = devicePixelRatio, x = f => Math.round((60 + f * (host.clientWidth - 72)) * dpr);
    const probe = document.createElement('i');
    probe.style.color = 'var(--testo)';
    host.append(probe);
    const [r, g, b] = getComputedStyle(probe).color.match(/\d+/g).map(Number);
    probe.remove();
    const width = x(to) - x(from), {data} = canvas.getContext('2d').getImageData(x(from), (y - 2) * dpr, width, 4 * dpr);
    const columns = new Set();
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 128 && Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) < 60) columns.add(i / 4 % width);
    return columns.size / width;
  }, [y, from, to]);
  const strokes = () => page.locator('.signal[data-signal="glasgow"] .series label').evaluateAll(list => Object.fromEntries(list.filter(l => l.querySelector('.stroke').dataset.stroke).map(l => [l.textContent, l.querySelector('.stroke').dataset.stroke])));
  assert.deepEqual(await strokes(), {Totale: 'solid', 'Flat Top': 'dashed', 'Top Heavy': 'dotted'});
  const solid = await covered(183, 0.01, 0.06);
  assert.ok(solid > 0.95, `totale continuo ${solid}`);
  for (const f of [0.2, 0.5, 0.8]) assert.equal(await covered(183, f, f + 0.005), 0, `pausa ${f}`);
  // Tre è il massimo: le altre si spengono e si dice perché.
  assert.ok(await page.getByLabel('No Pause').isDisabled());
  const full = page.locator('.signal[data-signal="glasgow"] .full');
  assert.match(await full.textContent(), /^Al massimo 3 curve insieme/);
  await page.getByLabel('Top Heavy').uncheck();
  await settle(page);
  assert.equal(await page.getByLabel('No Pause').isDisabled(), false);
  assert.equal(await full.isVisible(), false);
  const dashed = await covered(10, 0.01, 0.06);
  assert.ok(dashed > 0.4 && dashed < 0.85, `tratteggio ${dashed}`);
  await page.getByLabel('No Pause').check();
  await openApp(page, env);
  await openNight(page, '2026-12-20');
  await page.waitForFunction(() => /^Ogni punto/.test(document.querySelector('.signal[data-signal="glasgow"] [role=status]')?.textContent));
  assert.equal(await kind.locator('[aria-pressed=true]').textContent(), 'Curve');
  assert.deepEqual(await series(), ['overall', 'flatTop', 'noPause']);
  for (const name of ['Totale', 'Flat Top', 'No Pause']) await page.getByLabel(name).uncheck();
  await settle(page);
  assert.equal(await glasgowHint(page), 'Scegli almeno una curva.');
  // Scelte salvate rovinate: si torna alla mappa.
  await page.evaluate(() => localStorage.setItem('sleep-guardian:night', '{"shown":["glasgow"],"order":["glasgow"],"glasgow":{"mode":"x","series":["constructor"]}}'));
  await openApp(page, env);
  await openNight(page, '2026-12-20');
  await mapped(page);
}, {files: [brp(20, 1), brp(20, 0, 1)]});

both('le statistiche per respiro sono della notte intera, anche con il grafico nascosto', async page => {
  await glasgowDone(page);
  await openNight(page, '2026-12-21');
  const filled = () => page.waitForFunction(() => !document.getElementById('glasgow-breaths').hidden);
  await filled();
  // Onda a cima piatta: tre difetti in ogni inspirazione.
  assert.deepEqual(await rows(page, 'glasgow-breaths'), [['Difetti per inspirazione', '3', '3', '3', '3', '3']]);
  await page.locator('#span button[value="120"]').click();
  await action(page, 'glasgow', 'Togli');
  await settle(page);
  assert.deepEqual(await rows(page, 'glasgow-breaths'), [['Difetti per inspirazione', '3', '3', '3', '3', '3']]);
  // Una notte di solo PLD non le ha.
  await page.locator('#night-previous').click();
  await page.waitForFunction(() => /0 h 10/.test(document.getElementById('night-summary').textContent));
  await settle(page);
  assert.equal(await page.locator('#glasgow-breaths').isVisible(), false);
  assert.equal(await text(page, 'glasgow-breaths-note'), '');
}, {files: [brp(21, 1), {path: `DATALOG/20261220/${stamp(START)}_PLD.edf`, data: therapyFile('PLD', 0, START, 600)}]});

test('la mappa di uno zoom o di una notte di prima non entra in quella scelta dopo', async () => {
  await withNights('browser', async page => {
    await glasgowDone(page);
    await openNight(page, '2026-12-21');
    await mapped(page);
    await page.evaluate(() => { window.hold = ({method}) => method === 'getGlasgowBins'; });
    await page.locator('#night-previous').click();
    await page.waitForFunction(() => window.held.length === 1);
    // I segnali non aspettano Glasgow, che intanto è vuoto.
    assert.ok(await curve(page, 'Flow.40ms', 0.5));
    assert.deepEqual(await cell(page, 3, 0.5), [0, 0, 0]);
    await page.locator('#night-next').click();
    await page.waitForFunction(() => window.held.length === 2);
    const draws = await page.evaluate(() => window.draws);
    await page.evaluate(() => window.held.shift()());
    await settle(page);
    assert.equal(await page.evaluate(() => window.draws), draws);
    await page.evaluate(() => { window.hold = null; window.held.shift()(); });
    await mapped(page);
    assert.ok((await cell(page, 3, 0.5))[1] < 110);
  }, {files: [brp(20), brp(21, 1)]});
});

test('a densità 1,25 una notte uniforme ha una striscia di un colore solo', () => withNights('browser', async page => {
  await glasgowDone(page);
  await openNight(page, '2026-12-21');
  await mapped(page);
  const colors = await plot(page, 'glasgow').evaluate(host => {
    const canvas = host.querySelector('canvas'), d = devicePixelRatio, from = Math.ceil(62 * d), to = Math.floor((host.clientWidth - 14) * d);
    const {data} = canvas.getContext('2d').getImageData(from, Math.round((10 + 3 * 26 + 19) * d), to - from, 1);
    return [...new Set(Array.from({length: to - from}, (_, i) => data.slice(4 * i, 4 * i + 3).join()))];
  });
  assert.deepEqual(colors, ['71,105,138']);
}, {files: [brp(21, 1)], scale: 1.25}));

test('a 390 px la pagina della notte non scorre di lato', () => withNights('browser', async page => {
  await page.setViewportSize({width: 390, height: 844});
  await glasgowDone(page);
  await openNight(page, '2026-12-21');
  await page.waitForFunction(() => !document.getElementById('glasgow-breaths').hidden);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
}, {files: [brp(21, 1)]}));

test('cambiando tipo due volte di fila vale l\'ultima scelta, non l\'ultima risposta', () => withNights('browser', async page => {
  await glasgowDone(page);
  await openNight(page, '2026-12-21');
  await mapped(page);
  await page.evaluate(() => { window.hold = ({method}) => method === 'getGlasgowBins'; });
  const kind = page.getByLabel('Tipo di grafico Glasgow');
  await kind.getByRole('button', {name: 'Curve'}).click();
  await kind.getByRole('button', {name: 'Mappa'}).click();
  await page.waitForFunction(() => window.held.length === 2);
  const draws = await page.evaluate(() => { window.held.pop()(); return window.draws; });
  await settle(page);
  const after = await page.evaluate(() => { const n = window.draws; window.held.pop()(); return n; });
  await settle(page);
  assert.equal(after, draws + 1);
  assert.equal(await page.evaluate(() => window.draws), after);
}, {files: [brp(21, 1)]}));

both('dopo un import in un\'altra scheda, a notte aperta, uno zoom lo dice invece di mescolare i dati', async (page, env) => {
  await glasgowDone(page);
  await openNight(page, '2026-12-21');
  await mapped(page);
  const other = await env.context.newPage();
  await other.goto(env.origin + env.blank);
  await store(other, env.module, [brp(21, 0)]);
  await page.locator('#span button[value="120"]').click();
  await page.waitForFunction(() => /altra scheda/.test(document.querySelector('.signal[data-signal="glasgow"] [role=status]').textContent));
  assert.equal(await glasgowHint(page), 'L\'archivio è cambiato in un\'altra scheda: ricarica la pagina per vedere Glasgow.');
}, {files: [brp(21, 1)]});

test('la mappa si riempie da sola quando arriva il calcolo della notte', async () => {
  const env = await BACKENDS.browser(browser);
  try {
    await env.context.addInitScript(holdGlasgow);
    const page = await env.context.newPage();
    await page.goto(env.origin + env.blank);
    await store(page, env.module, [brp(21, 1)]);
    await openApp(page, env);
    await page.waitForFunction(() => window.held.length >= 2);
    await openNight(page, '2026-12-21');
    assert.equal(await glasgowHint(page), 'Glasgow in calcolo.');
    await page.evaluate(() => { window.hold = false; window.held.splice(0).forEach(run => run()); });
    await mapped(page);
    assert.ok((await cell(page, 3, 0.5))[1] < 110);
    await page.waitForFunction(() => !document.getElementById('glasgow-breaths').hidden);
  } finally { await env.close(); }
});

test('un flusso perso dopo il calcolo: il totale resta, la mappa dice perché manca', async () => {
  await withNights('portatile', async (page, env) => {
    await glasgowDone(page);
    const db = new DatabaseSync(path.join(env.server.dir, 'archive.sqlite'), {readOnly: true});
    const {sha256} = db.prepare('SELECT sha256 FROM sources WHERE path = ?').get(brp(20, 0, 1).path.toUpperCase());
    db.close();
    fs.rmSync(path.join(env.server.dir, 'sources', sha256));
    await openApp(page, env);
    await openNight(page, '2026-12-20');
    assert.match(await text(page, 'glasgow-note'), /^Glasgow \d/);
    await page.waitForFunction(() => /manca/.test(document.querySelector('.signal[data-signal="glasgow"] [role=status]').textContent));
    assert.equal(await glasgowHint(page), 'Glasgow non disponibile: manca una parte del flusso.');
    assert.ok(await curve(page, 'Flow.40ms', 0.03));
    assert.equal(await text(page, 'glasgow-breaths-note'), 'Statistiche per respiro non disponibili: manca una parte del flusso.');
    assert.equal(await page.locator('#glasgow-breaths').isVisible(), false);
  }, {files: [brp(20, 1), brp(20, 0, 1)]});
});

test('a calcolo in corso la media mobile di Glasgow è detta provvisoria', async () => {
  const env = await BACKENDS.browser(browser);
  try {
    await env.context.addInitScript(holdGlasgow);
    const page = await env.context.newPage();
    await page.goto(env.origin + env.blank);
    await store(page, env.module, [brp(20), brp(21, 1)]);
    await openApp(page, env);
    await page.waitForFunction(() => window.held.length >= 3);
    assert.equal(await text(page, 'glasgow-status'), 'Calcolo di Glasgow: mancano 2 notti. Le medie mobili sono provvisorie.');
  } finally { await env.close(); }
});

// Le righe dell'elenco Polar: cartella, orari, notte, tempo in comune, esito.
const polarRows = page => page.locator('#polar-rows tr').evaluateAll(rows => rows.map(tr => [...tr.cells].map(td => td.textContent)));
const polarChecks = page => page.locator('#polar-rows input[type=checkbox]').evaluateAll(list => list.map(e => [e.checked, e.disabled]));
// Nove minuti di fascia dalle 22 sulla notte del 20, importati dalla pagina.
const band = sampleNight().filter(f => f.path.startsWith('polar/'));
async function attachBand(page, env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-polar-'));
  for (const f of band) fs.writeFileSync(path.join(dir, path.basename(f.path)), f.data);
  await page.locator('#polar-files').setInputFiles(band.map(f => path.join(dir, path.basename(f.path))));
  await page.locator('#polar-confirm:enabled').waitFor();
  // I file restano finché la pagina li rilegge: per il fuso e per l'import.
  return () => fs.rmSync(dir, {recursive: true, force: true});
}
const linked = page => page.waitForFunction(() => /collegata/.test(document.getElementById('status').textContent));

both('la fascia si collega dalla pagina, si vede nella notte e si nasconde', async (page, env) => {
  const remove = await attachBand(page, env);
  assert.deepEqual(await polarRows(page), [['File scelti', '22:00 - 22:09', '20 dic', '0 h 09', 'Nuova']]);
  assert.equal(await page.locator('#polar-zone').inputValue(), 'Europe/Rome');
  assert.equal(await page.locator('#polar-night').inputValue(), '2026-12-20');
  await page.locator('#polar-zone').fill('Nessuno/Qui');
  await page.locator('#polar-zone').blur();
  await page.waitForFunction(() => /fuso non valido/.test(document.getElementById('polar-rows').textContent));
  assert.ok(await page.locator('#polar-confirm').isDisabled());
  await page.locator('#polar-zone').fill('Europe/Rome');
  await page.locator('#polar-zone').blur();
  await page.locator('#polar-confirm:enabled').click();
  await linked(page);
  remove();
  assert.equal(await page.locator('#polar-preview').isVisible(), false);

  await openNight(page, '2026-12-20');
  await tab(page, 'regolazioni');
  assert.deepEqual(await signals(page), [...DEFAULTS, 'polar:ecg', 'polar:hr', 'polar:rr', 'polar:hrv']);
  assert.match(await page.locator('#polar-list li').textContent(), /^22:00:00 - 22:09:00 · fuso Europe\/Rome · .*FC media 60 bpm · RMSSD media 32 ms · in comune con il ventilatore circa 0 h 09 Correggi l\'orario Nascondi$/);
  // Notte intera: l'ECG non si legge e lo dice, il battito c'è.
  // Il battito costante cade su una riga della griglia: si confronta con una colonna senza registrazione.
  const column = fraction => plot(page, 'polar:hr').evaluate((h, fraction) => {
    const c = h.querySelector('canvas'), x = Math.round((60 + fraction * (h.clientWidth - 72)) * devicePixelRatio);
    return Array.from(c.getContext('2d').getImageData(x, 0, 1, c.height - 30 * devicePixelRatio).data);
  }, fraction);
  assert.notDeepEqual(await column(0.02), await column(0.5));
  assert.ok(await box(page, 'polar:ecg').isVisible());
  assert.equal((await hover(page, 'polar:hr', 0.02))['polar:ecg'], null);
  await page.locator('#span button[value="120"]').click();
  await settle(page);
  assert.ok(await curve(page, 'polar:ecg', 0.5));
  const shown = await hover(page, 'polar:hr', 0.5);
  assert.match(shown['polar:hr'], /^22:01:00 · Frequenza cardiaca 60$/);
  assert.match(shown['polar:rr'], /· Intervalli R-R 1\.?000$/);
  assert.match(shown['polar:hrv'], /· HRV \(RMSSD, candidato\) 32$/);
  assert.match(shown['polar:ecg'], /· ECG -?[\d.]+$/);

  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', {name: /^Nascondi la registrazione/}).click();
  await page.waitForFunction(() => /nascosta/.test(document.getElementById('status').textContent));
  await settle(page);
  assert.deepEqual(await signals(page), DEFAULTS);
  assert.equal(await page.locator('#night-polar').isVisible(), false);
});

// La fascia messa direttamente nell'archivio, senza passare dalla pagina.
const storeBand = (page, module) => page.evaluate(async ([module, files]) => {
  const archive = await (await import(module)).openArchive();
  await archive.importPolar(files.map(({path, data}) => new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], path.split('/').at(-1))), {zone: 'Europe/Rome', night: '2026-12-20'});
  archive.close();
}, [module, encode(band)]);

test('un originale della fascia perso si dice nel suo grafico, gli altri restano', async () => {
  await withNights('portatile', async (page, env) => {
    await storeBand(page, env.module);
    const ecg = band.find(f => f.path.endsWith('000_ecg.csv'));
    const rows = await page.evaluate(() => fetch('/api/polar', {headers: {'X-Sleep-Guardian': '1'}}).then(r => r.json()));
    const file = rows[0].files.find(f => f.name === path.basename(ecg.path));
    const sources = await page.evaluate(() => fetch('/api/sources', {headers: {'X-Sleep-Guardian': '1'}}).then(r => r.json()));
    fs.rmSync(path.join(env.server.dir, 'sources', sources.find(s => s.operation === file.operation && s.path.endsWith('/000_ecg.csv')).sha256));
    await openApp(page, env);
    await openNight(page, '2026-12-20');
    await page.locator('#span button[value="120"]').click();
    await settle(page);
    assert.ok(await curve(page, 'Press.2s', 0.5));
    assert.match(await box(page, 'polar:ecg').innerText(), /^Il file originale di questa curva non si legge\. Il resto della notte è visibile\.\s+Dati Polar non letti\./);
    assert.equal(await plot(page, 'polar:ecg').isVisible(), false);
    // Il cursore degli altri segnali funziona ancora.
    const shown = await hover(page, 'Press.2s', 0.5);
    assert.match(shown['Press.2s'], /IPAP \/ EPAP 6 \/ /);
    assert.match(shown['polar:hr'], /Frequenza cardiaca 60$/);
    assert.equal(shown['polar:ecg'], null);
    assert.equal(await text(page, 'night-status'), '');
  });
});

// Una macchina carica legge l'originale in più tempo di quanto dura l'attesa dei disegni.
test('una lettura lenta dell\'ECG si aspetta, poi la curva c\'è', async () => {
  await withNights('portatile', async (page, env) => {
    await storeBand(page, env.module);
    await openApp(page, env);
    await openNight(page, '2026-12-20');
    let slow = 0;
    await env.context.route(/\/source\?/, async route => { slow++; await new Promise(r => setTimeout(r, 600)); await route.continue(); });
    await page.locator('#span button[value="120"]').click();
    await settle(page);
    assert.ok(await curve(page, 'polar:ecg', 0.5));
    assert.ok(slow);
  });
});

test('durante l\'import della fascia non si annulla e il fuso non cambia', async () => {
  await withNights('browser', async (page, env) => {
    const remove = await attachBand(page, env);
    const during = await page.evaluate(() => {
      document.getElementById('polar-confirm').click();
      return ['polar-confirm', 'polar-cancel', 'polar-zone', 'polar-night'].map(id => document.getElementById(id).disabled);
    });
    assert.deepEqual(during, [true, true, true, true]);
    await linked(page);
    remove();
    const again = await attachBand(page, env);
    for (const id of ['polar-cancel', 'polar-zone', 'polar-night']) assert.ok(await page.locator('#' + id).isEnabled(), id);
    again();
  });
});

test('una finestra ECG in ritardo non compare sulla notte scelta dopo', async () => {
  await withNights('browser', async (page, env) => {
    await storeBand(page, env.module);
    await openApp(page, env);
    await openNight(page, '2026-12-20');
    await page.evaluate(() => { window.hold = m => m.method === 'getSignalWindow' && m.args[1] === 'polar:ecg'; });
    await page.locator('#span button[value="120"]').click();
    await page.waitForFunction(() => window.held.length);
    await page.locator('#night-next').click();
    await page.waitForFunction(() => document.getElementById('night-title').textContent.endsWith('21 dicembre 2026') && document.getElementById('night-summary').textContent);
    await page.evaluate(() => { window.hold = null; window.held.splice(0).forEach(run => run()); });
    await settle(page);
    assert.deepEqual(await signals(page), ['Press.2s', 'Leak.2s', 'FlowLim.2s']);
    assert.equal(await page.locator('#night-polar').isVisible(), false);
  });
});

// Esportazione CSV (SG-25). La finestra "Salva con nome" non si può pilotare: al suo posto un file nello spazio privato del browser.
const fakePicker = page => page.evaluate(() => {
  window.showSaveFilePicker = async ({suggestedName}) => {
    window.suggested = suggestedName;
    const handle = await (await navigator.storage.getDirectory()).getFileHandle('uscita.csv', {create: true});
    await (await handle.createWritable()).close();
    return handle;
  };
});
const written = page => page.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getFileHandle('uscita.csv')).getFile()).text());
const card = page => page.locator('.signal[data-signal="Flow.40ms"]');
const exportNote = (page, pattern) => page.waitForFunction(source => new RegExp(source).test(document.querySelector('.signal[data-signal="Flow.40ms"] .export [role=status]').textContent), pattern.source);

both('da ogni grafico si scarica il CSV della finestra o del segnale intero', async page => {
  await openNight(page, '2026-12-20');
  await fakePicker(page);
  await page.locator('#span button[value="30"]').click();
  await action(page, 'Flow.40ms', 'CSV della finestra');
  await exportNote(page, /CSV salvato/);
  assert.equal((await written(page)).split('\n').length, 750 + 2);
  assert.equal(await page.evaluate(() => window.suggested), '2026-12-20_Flusso_finestra.csv');
  await action(page, 'Flow.40ms', 'CSV del segnale intero');
  await exportNote(page, /CSV salvato: [\d.]{6,} righe/);
  assert.ok((await written(page)).split('\n').length > 100000);
  assert.equal(await page.evaluate(() => window.suggested), '2026-12-20_Flusso_intero.csv');
});

both('senza "Salva con nome" il file si scarica dal browser', async page => {
  await openNight(page, '2026-12-20');
  await page.evaluate(() => { delete window.showSaveFilePicker; });
  await page.locator('#span button[value="30"]').click();
  const [download] = await Promise.all([page.waitForEvent('download'), action(page, 'Flow.40ms', 'CSV della finestra')]);
  assert.equal(download.suggestedFilename(), '2026-12-20_Flusso_finestra.csv');
  assert.equal(fs.readFileSync(await download.path(), 'utf8').split('\n').length, 750 + 2);
});

both('l\'esportazione si annulla e non resta un file vuoto', async page => {
  await openNight(page, '2026-12-20');
  await fakePicker(page);
  // La risposta del worker resta trattenuta: l'annullamento arriva a esportazione in corso.
  await page.evaluate(() => { window.hold = m => m.method === 'exportSignal'; });
  const cancel = card(page).getByRole('button', {name: 'Annulla l\'esportazione: Flusso'});
  assert.equal(await cancel.isVisible(), false);
  await action(page, 'Flow.40ms', 'CSV del segnale intero');
  await cancel.click();
  await exportNote(page, /Esportazione annullata/);
  assert.ok((await page.evaluate(() => window.posted)).some(m => m.cancel));
  assert.equal(await cancel.isVisible(), false);
  assert.ok(await card(page).locator('.curve-menu button', {hasText: 'CSV della finestra'}).isEnabled());
  // La risposta è trattenuta, il worker va avanti per conto suo: si aspetta che il file sparisca.
  const there = () => page.evaluate(async () => (await navigator.storage.getDirectory()).getFileHandle('uscita.csv').then(() => true, () => false));
  for (let i = 0; i < 100 && await there(); i++) await page.waitForTimeout(50);
  assert.equal(await there(), false);
});

test('senza "Salva con nome" oltre due milioni di righe non si scarica', () => withNights('portatile', async (page, env) => {
  await page.evaluate(async ([module, files]) => {
    const archive = await (await import(module)).openArchive();
    await archive.importSensor(files.map(({path, data}) => new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], path)), {night: '2026-12-20'});
    archive.close();
  }, [env.module, encode(writeRegular({start: START, seconds: 2100}))]);
  await openApp(page, env);
  await openNight(page, '2026-12-20');
  await page.evaluate(() => { delete window.showSaveFilePicker; });
  const sensor = page.locator('.signal[data-signal="sensor:mV:EMG massetere"]');
  await action(page, 'sensor:mV:EMG massetere', 'CSV del segnale intero');
  await sensor.locator('.export [role=status]').filter({hasText: 'Chrome o Edge'}).waitFor();
}));

test('le etichette lunghe dell\'asse restano dentro il grafico, segno compreso', () => withNights('browser', async page => {
  const cut = await page.evaluate(async () => {
    const {createPlot} = await import('/app/plot.js'), found = [], fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, max) {
      // A destra di x il testo si stringe fino a max: senza, esce a sinistra.
      if (this.textAlign === 'right' && Math.min(this.measureText(text).width, max ?? Infinity) > x) found.push(text);
      return fill.apply(this, arguments);
    };
    const plot = createPlot({});
    document.body.append(plot.element);
    plot.show({start: 0, end: 1000, events: [], notes: [], window: {lo: -1100, hi: 900.5, segments: []}});
    CanvasRenderingContext2D.prototype.fillText = fill;
    plot.element.remove();
    return found;
  });
  assert.deepEqual(cut, []);
}));

// Aspetta un pixel del canvas nel colore che ha ora l'elemento indicato.
const painted = (page, canvas, probe, property) => page.waitForFunction(([canvas, probe, property]) => {
  const c = document.querySelector(canvas), [r, g, b] = getComputedStyle(document.querySelector(probe))[property].match(/\d+/g).map(Number);
  const {data} = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < data.length; i += 4) if (data[i] === r && data[i + 1] === g && data[i + 2] === b && data[i + 3] === 255) return true;
  return false;
}, [canvas, probe, property], {timeout: 5000});

test('al cambio di tema i grafici della notte e dell\'andamento si ridisegnano', () => withNights('browser', async page => {
  await openNight(page, '2026-12-20');
  await page.evaluate(() => {
    const probe = document.createElement('i');
    probe.id = 'curve-colour';
    probe.style.color = 'var(--curve)';
    document.body.append(probe);
  });
  await page.emulateMedia({colorScheme: 'dark'});
  await painted(page, '.signal[data-signal="Flow.40ms"] canvas', '#curve-colour', 'color');
  await page.locator('#night-close').click();
  await page.locator('#chart canvas').first().scrollIntoViewIfNeeded();
  // Le ultime 14 notti, nel colore del tema nuovo.
  await page.evaluate(() => { document.getElementById('curve-colour').style.color = 'var(--accento)'; });
  await painted(page, '#chart canvas', '#curve-colour', 'color');
}));

test('pannello a destra con quattro schede, Glasgow sotto i grafici', () => withNights('browser', async page => {
  await page.setViewportSize({width: 1440, height: 900});
  await openNight(page, '2026-12-20');
  const panels = () => page.locator('[id^="panel-"]').evaluateAll(list => list.filter(e => !e.hidden).map(e => e.id));
  assert.deepEqual(await panels(), ['panel-eventi']);
  assert.deepEqual(await page.locator('#night-tabs button').allTextContents(), ['Eventi', 'Numeri', 'Regolazioni', 'Note']);
  assert.equal(new Set(await page.locator('#night-tabs button').evaluateAll(list => list.map(b => b.offsetTop))).size, 1);
  await page.locator('#night-tabs button[value="numeri"]').press('Enter');
  assert.deepEqual(await panels(), ['panel-numeri']);
  assert.deepEqual(await page.evaluate(() => [['stats', 'panel-numeri'], ['night-settings', 'panel-regolazioni'], ['night-polar', 'panel-regolazioni'],
    ['night-sensors', 'panel-regolazioni'], ['align', 'panel-regolazioni'], ['note-list', 'panel-note']]
    .filter(([id, panel]) => !document.getElementById(panel).contains(document.getElementById(id)))), []);
  const boxes = () => page.evaluate(() => Object.fromEntries(['.night-main', '.night-side', '#plots', '#night-glasgow'].map(q => [q, document.querySelector(q).getBoundingClientRect().toJSON()])));
  let b = await boxes();
  assert.ok(b['.night-side'].left >= b['.night-main'].right, 'pannello a destra');
  assert.ok(b['#night-glasgow'].top >= b['#plots'].bottom, 'Glasgow sotto i grafici');
  await page.setViewportSize({width: 800, height: 900});
  b = await boxes();
  assert.ok(b['.night-side'].top >= b['.night-main'].bottom, 'pannello sotto');
  // La scheda resta cambiando notte; di una notte solo riepilogo il pannello c'è.
  await page.locator('#night-previous').click();
  await page.waitForFunction(() => /4 h 00/.test(document.getElementById('night-summary').textContent));
  assert.deepEqual(await panels(), ['panel-numeri']);
  assert.equal(await page.locator('#stats-empty').textContent(), 'Nessuna statistica per questa notte.');
  assert.equal(await page.locator('.night-side').isVisible(), true);
  await tab(page, 'eventi');
  assert.equal(await text(page, 'events-note'), 'Eventi non disponibili.');
}));

both('filtri per tipo, evento precedente e successivo', async page => {
  await openNight(page, '2026-12-20');
  const count = () => text(page, 'event-count'), rows = page.locator('#events button');
  const filters = await page.locator('#event-filters button').allTextContents();
  assert.equal(filters[0], 'Tutti 10');
  assert.equal(filters.slice(1).reduce((sum, f) => sum + Number(f.split(' ').at(-1)), 0), 10);
  assert.equal(await count(), '10 eventi');
  assert.equal(await page.locator('#event-previous').isDisabled(), true);
  await page.locator('#event-next').click();
  await settle(page);
  assert.equal(await count(), 'Evento 1 di 10');
  assert.equal(await text(page, 'range'), 'Dalle 22:09:00 alle 22:11:00');
  assert.equal(await page.locator('#event-previous').isDisabled(), true);
  await rows.nth(5).press('Enter');
  await settle(page);
  assert.equal(await count(), 'Evento 6 di 10');
  assert.equal(await rows.nth(5).getAttribute('aria-current'), 'true');
  assert.equal(await page.locator('#events [aria-current]').count(), 1);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-current')), 'true');
  await page.locator('#event-previous').click();
  await settle(page);
  assert.equal(await count(), 'Evento 5 di 10');
  // Uno zoom a mano toglie la selezione.
  await page.locator('#later').click();
  await settle(page);
  assert.equal(await count(), '10 eventi');
  assert.equal(await page.locator('#events [aria-current]').count(), 0);
  // Un filtro riduce elenco e conteggio.
  const [name, total] = filters[1].split(' ');
  await page.locator('#event-filters button').nth(1).click();
  assert.equal(await rows.count(), Number(total), name);
  assert.equal(await count(), `${total} eventi`);
  assert.equal(await page.locator('#event-filters button').nth(1).getAttribute('aria-pressed'), 'true');
  // La notte di prima non ha eventi: niente filtri né comandi, e al ritorno il filtro è "Tutti".
  await page.locator('#night-previous').click();
  await page.waitForFunction(() => /4 h 00/.test(document.getElementById('night-summary').textContent));
  assert.equal(await page.locator('#event-filters').isVisible(), false);
  assert.equal(await page.locator('#event-next').isVisible(), false);
  await page.locator('#night-next').click();
  await settle(page);
  assert.equal(await rows.count(), 10);
});

both('durata a pulsanti; indietro, avanti e annulla solo da ingranditi', async page => {
  await openNight(page, '2026-12-20');
  assert.deepEqual(await page.locator('#span button').allTextContents(), ['Notte intera', '1 ora', '10 minuti', '5 minuti', '2 minuti', '30 secondi', '10 secondi']);
  const pressed = () => page.locator('#span [aria-pressed="true"]').allTextContents();
  const zoomed = () => Promise.all(['range', 'earlier', 'later', 'undo-zoom'].map(id => page.locator('#' + id).isVisible()));
  assert.deepEqual(await pressed(), ['Notte intera']);
  assert.deepEqual(await zoomed(), [false, false, false, false]);
  await page.locator('#span button[value="600"]').press('Enter');
  await settle(page);
  assert.deepEqual(await pressed(), ['10 minuti']);
  assert.deepEqual(await zoomed(), [true, true, true, true]);
  assert.equal(await text(page, 'range'), 'Dalle 22:00:00 alle 22:10:00');
  // Quattro minuti e mezzo: una durata che nessun pulsante ha.
  await drag(page, 'Flow.40ms', 0.2, 0.65);
  assert.deepEqual(await pressed(), []);
  // Il comando usato sparisce tornando alla notte intera: il fuoco resta sulla durata.
  await page.locator('#undo-zoom').click();
  await page.locator('#undo-zoom').press('Enter');
  await settle(page);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Notte intera');
});

// Posizioni della striscia, in percentuale della notte.
const percent = (page, selector, key = 'left') => page.locator('#strip ' + selector).evaluateAll((list, key) => list.map(e => Math.round(parseFloat(e.style[key]) * 100) / 100), key);

both('la striscia mostra tratti, eventi per tipo e la finestra visibile', async page => {
  await openNight(page, '2026-12-20');
  const labels = await page.locator('#strip .strip-label').allTextContents();
  assert.deepEqual(labels.slice(0, 2), ['Note', 'Tratti']);
  assert.match(labels[2], /^Apnee ostruttive \d+$/);
  assert.equal(labels.slice(2).reduce((sum, label) => sum + Number(label.split(' ').at(-1)), 0), 10);
  assert.equal(await page.locator('#strip .strip-mark').count(), 10);
  assert.equal(await page.locator('#strip .strip-mark:not([aria-hidden])').count(), 0);
  assert.equal(await page.locator('#strip .strip-interval').count(), 3);
  // La notte va dalle 22:00 all'1:30: il primo evento è a 600 s su 12.600.
  assert.equal((await percent(page, '.strip-mark'))[0], 4.76);
  assert.equal((await percent(page, '.strip-interval'))[0], 0);
  assert.equal(await page.locator('#strip .strip-window').isVisible(), false);
  await page.locator('#event-next').click();
  await settle(page);
  assert.equal(await page.locator('#strip .strip-window').isVisible(), true);
  assert.deepEqual([await percent(page, '.strip-window'), await percent(page, '.strip-window', 'width')], [[4.29], [0.95]]);
  // Il solo riepilogo non ha striscia.
  await page.locator('#night-previous').click();
  await page.waitForFunction(() => /4 h 00/.test(document.getElementById('night-summary').textContent));
  assert.equal(await page.locator('#strip').isVisible(), false);
});

// Cambia gli eventi della notte che il worker restituisce.
const withEvents = (page, events) => page.evaluate(events => {
  const Original = window.Worker;
  window.Worker = class extends Original {
    postMessage(message, ...rest) { if (message.method === 'getNight') (this.nights ??= new Set()).add(message.id); super.postMessage(message, ...rest); }
    set onmessage(handler) {
      super.onmessage = e => handler(this.nights?.has(e.data.id) && e.data.result ? {data: {...e.data, result: {...e.data.result, events}}} : e);
    }
  };
}, events);

test('due clic nello stesso punto avanzano di due eventi, e agli estremi il fuoco resta', () => withNights('browser', async page => {
  await page.setViewportSize({width: 1440, height: 900});
  await openNight(page, '2026-12-20');
  const box = await page.locator('#event-next').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
  for (const expected of ['Evento 1 di 10', 'Evento 2 di 10']) {
    await page.mouse.click(x, y);
    await settle(page);
    assert.equal(await text(page, 'event-count'), expected);
  }
  await page.locator('#events button').nth(8).click();
  await settle(page);
  await page.locator('#event-next').press('Enter');
  await settle(page);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'event-previous');
}));

for (const [what, events, label] of [['un tipo che si chiama come una proprietà', [{time: START + 600000, text: 'constructor'}], 'constructor 1'],
  ['nessun evento', [], 'Eventi']]) test(`la striscia con ${what}`, () => withNights('browser', async page => {
  await withEvents(page, events);
  await openNight(page, '2026-12-20');
  assert.equal(await page.locator('#strip .strip-label').nth(2).textContent(), label);
  if (!events.length) assert.equal(await page.locator('#strip .strip-text').textContent(), 'Nessun evento registrato.');
}));

const at = (seconds, text = 'Hypopnea') => ({time: START + seconds * 1000, text});
for (const [what, events, presses, count, focus] of [
  ['eventi pari in fondo, Invio arriva all\'ultimo', [at(600), at(900), at(900, 'RERA')], 3, 'Evento 3 di 3', 'event-previous'],
  ['un solo evento, il fuoco va sulla sua riga', [at(600)], 1, 'Evento 1 di 1', 'event-row']]) test(`tastiera: con ${what}`, () => withNights('browser', async page => {
  await withEvents(page, events);
  await openNight(page, '2026-12-20');
  await page.locator('#event-next').focus();
  for (let i = 0; i < presses; i++) { await page.keyboard.press('Enter'); await settle(page); }
  assert.equal(await text(page, 'event-count'), count);
  assert.equal(await page.evaluate(() => document.activeElement.id || document.activeElement.className), focus);
}));

test('le curve stanno in tre gruppi apribili; uno vuoto lo dice e propone come riempirlo', () => withNights('browser', async page => {
  await openNight(page, '2026-12-20');
  const head = name => page.locator(`#group-${name} .group-head`).innerText().then(t => t.replace(/\s+/g, ' ').trim());
  assert.equal(await head('respiro'), 'Respiro scheda SD, 5 curve di 12');
  assert.equal(await head('cuore'), 'Cuore nessun dato in questa notte Aggiungi dati Polar');
  assert.equal(await head('sensori'), 'Sensori nessun dato in questa notte Aggiungi un sensore');
  for (const name of ['Aggiungi dati Polar', 'Aggiungi un sensore']) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', {name}).click()]);
    assert.ok(chooser);
  }
  // Un gruppo chiuso non mostra curve e non le chiede.
  const toggle = page.locator('#group-respiro .group-toggle');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await toggle.press('Enter');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await settle(page);
  assert.deepEqual(await signals(page), []);
  const asked = () => page.evaluate(() => window.posted.filter(m => m.method === 'getSignalWindow').length);
  const before = await asked();
  await page.locator('#span button[value="600"]').click();
  await settle(page);
  assert.equal(await asked(), before);
  await toggle.press('Enter');
  await settle(page);
  assert.deepEqual(await signals(page), DEFAULTS);
  assert.ok(await curve(page, 'Press.2s', 0.5));
}));

test('il menu di una curva: sposta, togli e CSV; "Aggiungi una curva" elenca quelle spente per gruppo', () => withNights('browser', async page => {
  await openNight(page, '2026-12-20');
  const button = signal => page.locator(`.signal[data-signal="${signal}"] .handle button`);
  const items = signal => page.locator(`.signal[data-signal="${signal}"] .curve-menu button`).evaluateAll(list => list.map(b => b.textContent + (b.disabled ? ' (spento)' : '')));
  assert.equal(await button('Flow.40ms').getAttribute('aria-label'), 'Azioni: Flusso');
  assert.deepEqual(await items('Flow.40ms'), ['Sposta su (spento)', 'Sposta giù', 'Togli', 'CSV della finestra', 'CSV del segnale intero']);
  assert.deepEqual(await items('glasgow'), ['Sposta su', 'Sposta giù (spento)', 'Togli']);
  await menu(page, 'Leak.2s');
  await settle(page);
  const opened = page.locator('.signal[data-signal="Leak.2s"] .curve-menu');
  assert.ok(await opened.isVisible());
  // Il menu sta vicino al suo pulsante.
  const [near_, box] = [await button('Leak.2s').boundingBox(), await opened.boundingBox()];
  assert.ok(Math.abs(box.x - near_.x) < 20 && (Math.abs(box.y - near_.y - near_.height) < 20 || Math.abs(box.y + box.height - near_.y) < 20), JSON.stringify([near_, box]));
  await page.keyboard.press('Escape');
  assert.equal(await opened.isVisible(), false);
  assert.ok(await button('Leak.2s').evaluate(e => e === document.activeElement));
  await action(page, 'Leak.2s', 'Togli');
  assert.ok((await offered(page)).includes('MaskPress.2s'));
  assert.ok((await offered(page)).includes('Leak.2s'));
  assert.equal(await page.locator('#curve-menu small').first().textContent(), 'Respiro');
  for (const signal of await offered(page)) await add(page, signal);
  assert.ok(await page.locator('#curve-add').isDisabled());
  assert.equal((await signals(page)).length, 12);
}));

// Quanti pixel di un colore, in sei colonne attorno a un punto del grafico: il retino, o la riga dei campioni esclusi.
const ink = (page, signal, fraction, color) => plot(page, signal).evaluate((host, [fraction, color]) => {
  const canvas = host.querySelector('canvas'), dpr = devicePixelRatio, x = Math.round((60 + fraction * (host.clientWidth - 72)) * dpr);
  const probe = document.createElement('i');
  probe.style.color = `var(${color})`;
  host.append(probe);
  const [r, g, b] = getComputedStyle(probe).color.match(/\d+/g).map(Number);
  probe.remove();
  const {data} = canvas.getContext('2d').getImageData(x, 10 * dpr, 6, canvas.height - 40 * dpr);
  let count = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] && Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) < 24) count++;
  return count;
}, [fraction, color]);
const box = (page, signal) => page.locator(`.signal[data-signal="${signal}"] .curve-state`);

test('dove mancano i dati c\'è il retino; i campioni esclusi hanno la riga punteggiata', () => withNights('portatile', async (page, env) => {
  await page.evaluate(async ([module, files]) => {
    const archive = await (await import(module)).openArchive();
    await archive.importSensor(files.map(({path, data}) => new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], path)), {night: '2026-12-20'});
    archive.close();
  }, [env.module, encode(writeRegular({start: START, seconds: 2100, range: [0, 900]}))]);
  await openApp(page, env);
  await openNight(page, '2026-12-20');
  const sensor = 'sensor:mV:EMG massetere';
  // Il vuoto del flusso tra le 23:00 e le 23:15.
  assert.ok(await ink(page, 'Flow.40ms', 4000 / 12600, '--empty') > 20);
  assert.ok(await ink(page, 'Flow.40ms', 0.1, '--empty') < 5);
  // Il sensore va dalle 23:00 alle 23:35: prima è tutto retino, dentro c'è la riga degli esclusi.
  assert.ok(await ink(page, sensor, 0.1, '--empty') > 20);
  assert.ok(await ink(page, sensor, 0.35, '--testo-secondario') > 0);
  assert.equal(await ink(page, 'Press.2s', 0.35, '--testo-secondario'), 0);
}));

test('un segnale senza più il suo originale resta in elenco e lo dice; gli altri si leggono', () => withNights('portatile', async (page, env) => {
  const {DatabaseSync} = require('node:sqlite');
  const db = new DatabaseSync(path.join(env.server.dir, 'archive.sqlite'), {readOnly: true, timeout: 5000});
  for (const {sha256} of db.prepare("SELECT sha256 FROM sources WHERE path LIKE '%20261220%_BRP.EDF'").all()) fs.rmSync(path.join(env.server.dir, 'sources', sha256));
  db.close();
  await openNight(page, '2026-12-20');
  assert.ok((await signals(page)).includes('Flow.40ms'));
  assert.equal(await box(page, 'Flow.40ms').innerText(), 'Il file originale di questa curva non si legge. Il resto della notte è visibile.');
  assert.equal(await plot(page, 'Flow.40ms').isVisible(), false);
  assert.equal(await box(page, 'Press.2s').isVisible(), false);
  assert.ok(await curve(page, 'Press.2s', 0.5));
  assert.match((await hover(page, 'Press.2s', 0.5))['Press.2s'], /IPAP \/ EPAP 8 \/ 4/);
  assert.equal(await page.locator('.signal[data-signal="Flow.40ms"] .curve-menu button', {hasText: 'CSV della finestra'}).isDisabled(), true);
}));

test('oltre dieci minuti al posto dell\'ECG c\'è il pulsante che ci porta', () => withNights('browser', async (page, env) => {
  await storeBand(page, env.module);
  await openApp(page, env);
  await openNight(page, '2026-12-20');
  assert.match(await box(page, 'polar:ecg').innerText(), /^L'ECG si vede con una finestra di 10 minuti o meno\./);
  assert.equal(await plot(page, 'polar:ecg').isVisible(), false);
  await page.getByRole('button', {name: 'Passa a 10 minuti'}).click();
  await settle(page);
  assert.equal(await page.evaluate(() => document.querySelector('#span [aria-pressed="true"]').value), '600');
  assert.equal(await box(page, 'polar:ecg').isVisible(), false);
  assert.ok(await plot(page, 'polar:ecg').isVisible());
}));

test('nome e unità a sinistra di ogni curva; il cursore mette nome e valore sopra, l\'ora sotto', () => withNights('browser', async page => {
  await openNight(page, '2026-12-20');
  const title = signal => page.locator(`.signal[data-signal="${signal}"] h3`);
  assert.equal(await title('Flow.40ms').textContent(), 'Flusso L/min');
  assert.equal(await title('Press.2s').textContent(), 'Pressione cmH2O');
  const boxes = async () => [await title('Flow.40ms').boundingBox(), await plot(page, 'Flow.40ms').boundingBox()];
  let [name, graph] = await boxes();
  assert.ok(name.x + name.width <= graph.x, 'nome a sinistra');
  await hover(page, 'Flow.40ms', 0.1);
  const chips = await plot(page, 'Flow.40ms').locator('.cursor span').all();
  const [clock, value] = await Promise.all(chips.map(c => c.boundingBox()));
  assert.match(await chips[1].textContent(), /^Flusso -?\d+$/);
  assert.ok(value.y + value.height <= clock.y - 100, 'valore sopra, ora sotto');
  // Ai bordi le etichette restano dentro la finestra del grafico.
  for (const fraction of [0, 1]) {
    await hover(page, 'Flow.40ms', fraction);
    for (const chip of chips) { const b = await chip.boundingBox(), p = await plot(page, 'Flow.40ms').boundingBox(); assert.ok(b.x >= p.x - 1 && b.x + b.width <= p.x + p.width + 1, `bordo ${fraction}`); }
  }
  await page.setViewportSize({width: 800, height: 900});
  await settle(page);
  [name, graph] = await boxes();
  assert.ok(name.y + name.height <= graph.y, 'nome sopra');
}));

test('più di tre curve Glasgow salvate: restano le prime tre dell\'elenco', () => withNights('browser', async page => {
  await page.evaluate(() => localStorage.setItem('sleep-guardian:night', '{"shown":["glasgow"],"order":["glasgow"],"glasgow":{"mode":"curves","series":["noPause","overall","variableAmp","skew","spike"]}}'));
  await openApp(page, {origin: new URL(page.url()).origin});
  await glasgowDone(page);
  await openNight(page, '2026-12-21');
  assert.deepEqual(await page.locator('.signal[data-signal="glasgow"] .series input:checked').evaluateAll(list => list.map(e => e.value)), ['overall', 'skew', 'spike']);
}, {files: [brp(21, 1)]}));

test('a esportazione in corso i CSV di quella curva restano spenti, anche se le curve si spostano', () => withNights('browser', async page => {
  await openNight(page, '2026-12-20');
  await fakePicker(page);
  await page.evaluate(() => { window.hold = m => m.method === 'exportSignal'; });
  await action(page, 'Flow.40ms', 'CSV del segnale intero');
  await card(page).getByRole('button', {name: 'Annulla l\'esportazione: Flusso'}).waitFor();
  await action(page, 'Leak.2s', 'Sposta su');
  await settle(page);
  assert.ok(await page.locator('.signal[data-signal="Flow.40ms"] .curve-menu button', {hasText: 'CSV della finestra'}).isDisabled());
  await card(page).getByRole('button', {name: 'Annulla l\'esportazione: Flusso'}).click();
  await exportNote(page, /Esportazione annullata/);
  assert.equal(await page.locator('.signal[data-signal="Flow.40ms"] .curve-menu button', {hasText: 'CSV della finestra'}).isDisabled(), false);
}));

test('a 390 px un valore lungo sotto il cursore va a capo e non allarga la pagina', () => withNights('browser', async page => {
  await page.setViewportSize({width: 390, height: 800});
  const found = await page.evaluate(async () => {
    const {createPlot, settle} = await import('/app/plot.js'), plot = createPlot({onZoom() {}, onPan() {}, onCursor() {}, onNote() {}});
    document.querySelector('main').append(plot.element);
    plot.show({start: 0, end: 1000, window: {lo: 0, hi: 1, segments: []}, overlay: null, events: [], notes: []});
    settle([plot.cursor(500, 'HRV (RMSSD, candidato) 32 (escluso dal controllo di qualità)', '22:00:00')]);
    const chip = plot.element.querySelector('.cursor span:last-child').getBoundingClientRect(), box = plot.element.getBoundingClientRect();
    return {out: Math.max(box.left - chip.left, chip.right - box.right), page: document.documentElement.scrollWidth};
  });
  assert.ok(found.out <= 1 && found.page <= 390, JSON.stringify(found));
}));

test('con un originale della fascia perso il suo riquadro resta mentre la vista si sposta', () => withNights('portatile', async (page, env) => {
  await storeBand(page, env.module);
  const read = url => page.evaluate(u => fetch(u, {headers: {'X-Sleep-Guardian': '1'}}).then(r => r.json()), url);
  const hr = band.find(f => f.path.endsWith('000_hr.csv')), rows = await read('/api/polar'), sources = await read('/api/sources');
  const file = rows[0].files.find(f => f.name === path.basename(hr.path));
  fs.rmSync(path.join(env.server.dir, 'sources', sources.find(s => s.operation === file.operation && s.path.endsWith('/000_hr.csv')).sha256));
  await openApp(page, env);
  await openNight(page, '2026-12-20');
  await page.locator('#span button[value="600"]').click();
  await settle(page);
  assert.ok(await box(page, 'polar:hr').isVisible());
  await page.evaluate(() => { window.hold = m => m.method === 'getSignalWindow'; });
  await page.locator('#later').click();
  assert.ok(await box(page, 'polar:hr').isVisible(), 'il riquadro resta in attesa della risposta');
  await page.evaluate(() => { window.hold = null; window.held.splice(0).forEach(f => f()); });
  await settle(page);
  assert.ok(await box(page, 'polar:hr').isVisible());
  assert.ok(await curve(page, 'Press.2s', 0.5));
}));

test('senza orari e senza originali restano il riepilogo e la nota al mezzogiorno di quel giorno', () => withNights('portatile', async (page, env) => {
  const {DatabaseSync} = require('node:sqlite');
  const db = new DatabaseSync(path.join(env.server.dir, 'archive.sqlite'), {timeout: 5000});
  const {payload} = db.prepare("SELECT payload FROM catalog WHERE key = '2026-12-20'").get();
  db.prepare("UPDATE catalog SET payload = ? WHERE key = '2026-12-20'").run(JSON.stringify({...JSON.parse(payload), intervals: [], usage: 0}));
  for (const {sha256} of db.prepare("SELECT sha256 FROM sources WHERE path LIKE '%20261220%'").all()) fs.rmSync(path.join(env.server.dir, 'sources', sha256), {force: true});
  db.close();
  await openApp(page, env);
  await openNight(page, '2026-12-20');
  assert.equal(await page.locator('#night-body').isVisible(), false);
  await page.locator('#note-add').click();
  assert.match(await page.locator('#note-start').inputValue(), /^2026-12-20T12:00/);
}));

// Quaranta minuti di fascia con il battito che alterna 50 e 70 e finestre RMSSD che alternano 20 e 50.
const jumpy = writePolar({night: 0, start: Date.UTC(2026, 11, 20, 21), fragments: 8, fragmentSeconds: 300, timeZone: 'Europe/Rome',
  hr: i => i % 2 ? 70 : 50, rmssd: f => f % 2 ? 50 : 20});

both('la media mobile si sceglie dal menu di FC e RMSSD, e si ritrova alla riapertura', async (page, env) => {
  await page.evaluate(async ([module, files]) => {
    const archive = await (await import(module)).openArchive();
    await archive.importPolar(files.map(({path, data}) => new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], path)), {zone: 'Europe/Rome', night: '2026-12-20'});
    archive.close();
  }, [env.module, encode(jumpy)]);
  await openApp(page, env);
  await openNight(page, '2026-12-20');
  const choices = signal => page.locator(`.signal[data-signal="${signal}"] .curve-menu button[aria-pressed]`).allTextContents();
  assert.deepEqual(await choices('polar:hr'), ['Nessuna', '1 minuto', '5 minuti']);
  assert.deepEqual(await choices('polar:hrv'), ['Nessuna', '15 minuti', '25 minuti']);
  assert.deepEqual(await choices('polar:rr'), ['Nessuna', '1 minuto', '5 minuti']);
  for (const signal of ['polar:ecg', 'Press.2s']) assert.deepEqual(await choices(signal), [], signal);
  assert.ok(!(await legend(page)).includes('Media mobile'));
  // Il mezzo della scala da 50 a 70, dentro i 40 minuti registrati.
  const middle = () => curve(page, 'polar:hr', 0.1, '--testo', 40);
  assert.equal(await middle(), null);

  await action(page, 'polar:hr', '1 minuto');
  await action(page, 'polar:hrv', '15 minuti');
  await settle(page);
  near(await middle(), [80, 80], 'media sulla notte intera');
  assert.ok((await legend(page)).includes('Media mobile'));
  const check = async () => {
    await page.locator('#span button[value="600"]').click();
    await settle(page);
    const shown = await hover(page, 'polar:hr', 0.5);
    assert.match(shown['polar:hr'], /Frequenza cardiaca (50, media 59,8|70, media 60,2)$/);
    assert.match(shown['polar:hrv'], /\(RMSSD, candidato\) (20, media 40|50, media 30)$/);
    assert.match(shown['polar:rr'], /Intervalli R-R 1\.?000$/);
  };
  await check();

  await openApp(page, env);
  await openNight(page, '2026-12-20');
  assert.equal(await page.locator('.signal[data-signal="polar:hr"] .curve-menu [aria-pressed="true"]').textContent(), '1 minuto');
  await check();

  // Se non si legge solo la media, il resto si disegna e la legenda non la nomina.
  await page.evaluate(() => { window.broken = m => m.method === 'getSignalWindow' && m.args[1].includes('~'); });
  await page.locator('#span button[value="120"]').click();
  await settle(page);
  assert.ok(await curve(page, 'polar:ecg', 0.5));
  assert.ok(await curve(page, 'polar:hr', 0.5));
  assert.ok(!(await legend(page)).includes('Media mobile'));
  await page.evaluate(() => { window.broken = null; });

  await action(page, 'polar:hr', 'Nessuna');
  await settle(page);
  assert.match((await hover(page, 'polar:hr', 0.5))['polar:hr'], /Frequenza cardiaca (50|70)$/);
});

both('colonna "Ultima notte": la notte si legge senza aprirla, si cambia e ci si scrive una nota', async page => {
  const column = page.locator('#last-night-column');
  assert.equal(await column.locator('h3').textContent(), 'Lunedì 21 dicembre 2026');
  assert.equal(await column.locator('.ap-sezione').textContent(), 'Ultima notte');
  // Gli orari vengono dal catalogo; eventi e curve dagli originali, a richiesta.
  assert.equal(await column.locator('path').count(), 0);
  await column.getByRole('button', {name: 'Mostra eventi e curve'}).click();
  await column.locator('[data-metric="pressure"] path').waitFor({state: 'attached'});
  assert.equal(await column.locator('[data-metric="pressure"] .column-value').textContent(), '9,0 cmH2O');
  assert.ok(await column.getByRole('button', {name: 'Notte successiva'}).isDisabled());
  await column.getByRole('button', {name: 'Notte precedente'}).click();
  await column.locator('.ap-sezione', {hasText: 'Notte scelta'}).waitFor();
  await column.locator('[data-metric="events"] .event-symbol').first().waitFor();
  assert.equal(await column.locator('h3').textContent(), 'Domenica 20 dicembre 2026');
  assert.equal(await column.locator('.column-summary').textContent(), 'Dalle 22:00 alle 01:30, 3 h 00 di uso in tre tratti. Dati: PAP.');
  assert.ok((await text(page, 'readout')).startsWith('20 dicembre 2026'));
  await column.getByRole('button', {name: 'Scrivi una nota'}).click();
  await page.locator('#note-form').waitFor();
  assert.equal(await text(page, 'night-title'), 'Domenica 20 dicembre 2026');
});

both('"Ultima notte": cambiando notte in fretta non restano eventi e curve di un\'altra, e il fuoco non si perde', async page => {
  const column = page.locator('#last-night-column');
  await column.getByRole('button', {name: 'Mostra eventi e curve'}).click();
  await column.locator('[data-metric="pressure"] path').waitFor({state: 'attached'});
  // Due clic nello stesso istante: indietro e subito avanti.
  await page.evaluate(() => { document.getElementById('column-previous').click(); document.getElementById('column-next').click(); });
  await column.locator('[data-metric="pressure"] path').waitFor({state: 'attached'});
  await page.waitForTimeout(1500);
  assert.equal(await column.locator('h3').textContent(), 'Lunedì 21 dicembre 2026');
  assert.equal(await column.locator('.event-symbol').count(), 0);
  // Arrivati alla prima notte il fuoco passa all'altra freccia.
  await column.getByRole('button', {name: 'Notte precedente'}).focus();
  while (await column.getByRole('button', {name: 'Notte precedente'}).isEnabled()) await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'column-next');
});

test('con le notti sotto 4 ore nascoste si esclude l\'unica visibile senza errori', async () => {
  const start = START + 2 * 86400000, long = {path: `DATALOG/20261222/${stamp(start)}_PLD.edf`, data: therapyFile('PLD', 0, start, 5 * 3600, {'Press.2s': 9})};
  await withNights('browser', async page => {
    page.on('dialog', dialog => dialog.accept());
    await page.locator('#hide-short').evaluate(box => box.click());
    const column = page.locator('#last-night-column');
    await column.locator('h3', {hasText: '22 dicembre'}).waitFor();
    await column.getByRole('button', {name: 'Apri la notte'}).click();
    await page.locator('#night-exclude').click();
    await page.locator('#excluded button').first().waitFor();
    assert.match(await text(page, 'status'), /esclusa\.$/);
    await page.evaluate(() => { location.hash = 'recap'; });
    await column.locator('h3', {hasText: '21 dicembre'}).waitFor();
  }, {files: [...sample().filter(f => !f.path.endsWith('STR.edf')), other(), long]});
});

// Una cartella scelta dalla pagina, con una sottocartella per registrazione.
async function chooseFolder(page, recordings) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-polar-'));
  for (const [name, files] of Object.entries(recordings)) {
    fs.mkdirSync(path.join(root, name));
    for (const f of files) fs.writeFileSync(path.join(root, name, path.basename(f.path)), f.data);
  }
  await page.locator('#polar-folder').setInputFiles(root);
  return () => fs.rmSync(root, {recursive: true, force: true});
}
// Nove minuti dalle 22 sull'orologio di Roma, il giorno di dicembre scelto.
const session = day => writePolar({night: 0, start: Date.UTC(2026, 11, day, 21), fragments: 9, fragmentSeconds: 60, timeZone: 'Europe/Rome'});
const read = page => page.waitForFunction(() => document.getElementById('polar-preview').dataset.reading === 'false');
const linkedTo = page => page.evaluate(async () => {
  const archive = await (await import('/archive/open.js')).openArchive(), rows = await archive.getPolar();
  archive.close();
  return rows.map(r => r.night);
});

both('la cartella con più registrazioni si legge in un elenco', async (page, env) => {
  await storeBand(page, env.module);
  await openApp(page, env);
  const remove = await chooseFolder(page, {'polar-07': session(7), 'polar-20': band, 'polar-21': session(21), 'polar-21-copia': session(21), rotta: [session(21)[0]]});
  await read(page);
  assert.deepEqual(await polarRows(page), [
    ['polar-07', '22:00 - 22:09', 'Nessuna', '0 h 00', 'Non si importa: per quella notte non c\'è il PAP, o è esclusa dai calcoli'],
    ['polar-20', '22:00 - 22:09', '20 dic', '0 h 09', 'Già collegata: si aggiorna'],
    ['polar-21', '22:00 - 22:09', '21 dic', '0 h 09', 'Nuova'],
    ['polar-21-copia', '22:00 - 22:09', '21 dic', '0 h 09', 'Doppione di polar-21: non si importa'],
    ['rotta', '-', '-', '-', 'Registrazione Polar: manca il file ecg.']]);
  assert.deepEqual(await polarChecks(page), [[false, true], [true, false], [true, false], [false, true], [false, true]]);
  assert.equal(await text(page, 'polar-found'), 'Trovate 5 registrazioni. La notte PAP è proposta in base agli orari.');
  assert.equal(await text(page, 'polar-confirm'), 'Collega 2 registrazioni');
  // Con più registrazioni notte e scarto non si scrivono.
  assert.equal(await page.locator('#polar-offset').isVisible(), false);
  assert.equal(await page.locator('#polar-night').isVisible(), false);
  await page.getByRole('checkbox', {name: 'polar-20'}).uncheck();
  assert.equal(await text(page, 'polar-confirm'), 'Collega 1 registrazione');
  await page.locator('#polar-cancel').click();
  assert.equal(await page.locator('#polar-preview').isVisible(), false);
  remove();
});

both('una registrazione nascosta parte non selezionata', async (page, env) => {
  await storeBand(page, env.module);
  await page.evaluate(async module => {
    const archive = await (await import(module)).openArchive();
    await archive.hidePolar((await archive.getPolar())[0].id);
    archive.close();
  }, env.module);
  await openApp(page, env);
  const remove = await chooseFolder(page, {'polar-20': band, 'polar-21': session(21)});
  await read(page);
  assert.equal((await polarRows(page))[0][4], 'Nascosta: selezionala per rimetterla');
  assert.deepEqual(await polarChecks(page), [[false, false], [true, false]]);
  remove();
});

test('il cambio d\'ora si chiede nella sua riga', async () => {
  const autumn = Date.UTC(2026, 9, 25, 1);
  const pap = {path: `DATALOG/20261024/${stamp(autumn)}_PLD.edf`, data: therapyFile('PLD', 0, autumn, 7200, {'Press.2s': 9})};
  await withNights('browser', async page => {
    const remove = await chooseFolder(page, {autunno: dstSession(), dicembre: session(21)});
    await read(page);
    assert.deepEqual(await polarChecks(page), [[false, true], [true, false]]);
    const question = page.getByRole('combobox', {name: 'Orologio del ventilatore per autunno'});
    await question.focus();
    await question.selectOption('after');
    await read(page);
    assert.deepEqual(await polarChecks(page), [[true, false], [true, false]]);
    assert.equal(await focused(page), 'Orologio del ventilatore per autunno');
    assert.equal(await text(page, 'status'), 'Lettura finita: 2 registrazioni da collegare.');
    // Il fuoco resta sulla casella anche quando l'elenco si ridisegna per un'altra riga.
    await page.getByRole('checkbox', {name: 'dicembre'}).focus();
    await question.evaluate(e => { e.value = 'before'; e.dispatchEvent(new Event('change')); });
    await read(page);
    assert.equal(await focused(page), 'dicembre');
    remove();
  }, {files: [...sample(), other(), pap]});
});

test('annullare durante la lettura non lascia righe della scelta di prima', async () => {
  await withNights('browser', async page => {
    const remove = await chooseFolder(page, {a: session(20), b: session(21)});
    await page.locator('#polar-cancel').click();
    const again = await chooseFolder(page, {c: session(7)});
    await read(page);
    await page.waitForTimeout(500);
    assert.deepEqual((await polarRows(page)).map(r => r[0]), ['c']);
    remove(); again();
  });
});

// Una registrazione che l'anteprima accetta e l'import no: un valore illeggibile nella FC.
const unreadable = day => session(day).map(f => f.path === '000_hr.csv'
  ? {path: f.path, data: Buffer.from(f.data.toString().replace(',60,', ',x,'))} : f);
const outcomes = async page => (await polarRows(page)).map(r => r[4]);
const confirmImport = async (page, pattern) => {
  await page.locator('#polar-confirm:enabled').click();
  await page.waitForFunction(source => new RegExp(source).test(document.getElementById('status').textContent), pattern.source);
};
// Il PAP anche la sera del 22: tre notti per tre registrazioni.
const threeNights = [...sample(), other(), {path: `DATALOG/20261222/${stamp(START + 2 * 86400000)}_PLD.edf`, data: therapyFile('PLD', 0, START + 2 * 86400000, 600, {'Press.2s': 9})}];

both('le registrazioni selezionate si collegano insieme, e rifarlo non le duplica', async (page) => {
  const folder = {a: session(20), b: session(21), c: session(22)};
  const remove = await chooseFolder(page, folder);
  await read(page);
  await confirmImport(page, /^Collegate 3 registrazioni Polar\.$/);
  assert.equal(await page.locator('#polar-preview').isVisible(), false);
  assert.deepEqual(await linkedTo(page), ['2026-12-20', '2026-12-21', '2026-12-22']);
  remove();
  const again = await chooseFolder(page, folder);
  await read(page);
  assert.deepEqual(await outcomes(page), Array(3).fill('Già collegata: si aggiorna'));
  await confirmImport(page, /^Collegate 3 registrazioni Polar\.$/);
  assert.equal((await linkedTo(page)).length, 3);
  again();
}, {files: threeNights});

test('se una registrazione non si legge, le altre si collegano e la pagina lo dice', async () => {
  await withNights('browser', async page => {
    const remove = await chooseFolder(page, {a: session(20), b: unreadable(21), c: session(22)});
    await read(page);
    await confirmImport(page, /^Collegate 2 di 3 registrazioni/);
    assert.deepEqual(await outcomes(page), ['Collegata', 'Invalid Polar heart rate value', 'Collegata']);
    assert.deepEqual(await linkedTo(page), ['2026-12-20', '2026-12-22']);
    // Resta selezionata solo quella da riprovare.
    assert.deepEqual(await polarChecks(page), [[false, true], [true, false], [false, true]]);
    assert.ok(await page.locator('#polar-cancel').isEnabled());
    assert.equal(await focused(page), 'polar-title');
    // Con un altro fuso le righe si rileggono: anche quelle appena collegate si possono aggiornare.
    await page.locator('#polar-zone').fill('Europe/Paris');
    await page.locator('#polar-zone').blur();
    await read(page);
    assert.deepEqual(await polarChecks(page), [[true, false], [true, false], [true, false]]);
    remove();
  }, {files: threeNights});
});

test('a spazio finito le registrazioni che restano non si provano', async () => {
  await withNights('browser', async page => {
    const remove = await chooseFolder(page, {a: session(20), b: session(21), c: session(22)});
    await read(page);
    await page.evaluate(() => {
      const send = window.Worker.prototype.postMessage;
      window.Worker.prototype.postMessage = function (message, ...rest) {
        if (message.method !== 'importPolar') return send.call(this, message, ...rest);
        this.dispatchEvent(new MessageEvent('message', {data: {error: {code: 'NO_SPACE', message: 'Spazio insufficiente nel browser.'}}}));
      };
    });
    await confirmImport(page, /Spazio insufficiente/);
    assert.deepEqual(await outcomes(page), ['Spazio insufficiente nel browser.', 'Non provata', 'Non provata']);
    assert.deepEqual(await linkedTo(page), []);
    remove();
  }, {files: threeNights});
});

// Il nome di ciò che ha il fuoco: l'id, o l'etichetta del controllo nella riga.
const focused = page => page.evaluate(() => { const e = document.activeElement; return e.id || e.ariaLabel || e.parentElement.textContent; });

test('con una registrazione sola la notte proposta segue lo scarto', async () => {
  // Due notti a cavallo di mezzogiorno: 11:50-12:00 del 21 è ancora il 20, dalle 12:01 è il 21.
  const pld = (day, start) => ({path: `DATALOG/202612${day}/${stamp(start)}_PLD.edf`, data: therapyFile('PLD', 0, start, 600, {'Press.2s': 9})});
  const files = [pld(20, Date.UTC(2026, 11, 21, 11, 50)), pld(21, Date.UTC(2026, 11, 21, 12, 1))];
  await withNights('browser', async page => {
    const remove = await chooseFolder(page, {fascia: writePolar({night: 0, start: Date.UTC(2026, 11, 21, 10, 53), fragments: 9, fragmentSeconds: 60, timeZone: 'Europe/Rome'})});
    await read(page);
    assert.equal(await page.locator('#polar-night').inputValue(), '2026-12-20');
    await page.locator('#polar-offset').fill('240');
    await page.locator('#polar-offset').blur();
    await read(page);
    assert.equal(await page.locator('#polar-night').inputValue(), '2026-12-21');
    remove();
  }, {files});
});

test('server fermo a metà: ci si ferma e la pagina si sblocca', async () => {
  await withNights('portatile', async (page, env) => {
    const remove = await chooseFolder(page, {a: session(20), b: session(21), c: session(22)});
    await read(page);
    await page.exposeFunction('stopServer', () => env.server.stop('SIGKILL'));
    await page.evaluate(() => {
      const send = window.Worker.prototype.postMessage;
      let imports = 0;
      window.Worker.prototype.postMessage = function (message, ...rest) {
        if (message.method !== 'importPolar' || ++imports !== 2) return send.call(this, message, ...rest);
        window.stopServer().then(() => send.call(this, message, ...rest));
      };
    });
    await page.locator('#polar-confirm:enabled').click();
    await page.locator('#polar-cancel:enabled').waitFor();
    const found = await outcomes(page);
    assert.equal(found[0], 'Collegata');
    assert.equal(found[2], 'Non provata');
    assert.ok(await page.locator('#add').isEnabled());
    assert.doesNotMatch(await text(page, 'status'), /Tieni aperta/);
    remove();
  }, {files: threeNights});
});

both('la notte usa tutta la finestra, le altre viste restano a 1296 px', async page => {
  await page.setViewportSize({width: 1920, height: 900});
  await openNight(page, '2026-12-20');
  const widths = () => page.evaluate(() => ['main', '.ap-testata > div'].map(s => document.querySelector(s).clientWidth));
  assert.deepEqual(await widths(), [1920, 1920]);
  await page.evaluate(() => { location.hash = 'recap'; });
  await page.locator('#view-recap').waitFor();
  assert.deepEqual(await widths(), [1296, 1296]);
});

test('la durata di un evento è ombreggiata sulle curve', () => withNights('browser', async page => {
  await withEvents(page, [{time: START + 600000, duration: 600, text: 'Hypopnea'}]);
  await openNight(page, '2026-12-20');
  // Il colore esatto: la griglia è un grigio molto vicino.
  const shaded = fraction => plot(page, 'Flow.40ms').evaluate((host, fraction) => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--accento-tenue)';
    host.append(probe);
    const colour = getComputedStyle(probe).color.match(/\d+/g).slice(0, 3).map(Number);
    probe.remove();
    const canvas = host.querySelector('canvas'), x = Math.round((60 + fraction * (host.clientWidth - 72)) * devicePixelRatio);
    const {data} = canvas.getContext('2d').getImageData(x, 0, 1, canvas.height);
    return Array.from({length: canvas.height}, (_, y) => y).filter(y => colour.every((c, i) => Math.abs(data[4 * y + i] - c) < 3)).length;
  }, fraction);
  assert.ok(await shaded(900 / 12600) > 10);
  assert.equal(await shaded(300 / 12600), 0);
}));

// La fascia con un'annotazione alle 22:02 e rumore dalle 22:05 per 30 secondi.
async function attachAnnotated(page, {session = {}, rows = true, extra = []} = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-polar-'));
  const files = band.map(f => ({name: path.basename(f.path), data: f.data}));
  const meta = files.find(f => f.name === 'session.json'), read = JSON.parse(meta.data);
  meta.data = JSON.stringify({...read, ...session});
  const ns = s => String(BigInt(read.start_unix_ns) + BigInt(s) * 1000000000n);
  if (rows) files.push({name: 'annotations.csv', data: ['start_unix_ns,type,end_unix_ns,value,quality,segment',
    `${ns(120)},manual,,"alzato",manual,1`, `${ns(300)},noise,${ns(330)},"",automatic,1`,
    ...extra.map(([second, note]) => `${ns(second)},manual,,"${note}",manual,1`), ''].join('\n')});
  for (const f of files) fs.writeFileSync(path.join(dir, f.name), f.data);
  try {
    await page.locator('#polar-files').setInputFiles(files.map(f => path.join(dir, f.name)));
    await page.locator('#polar-confirm:enabled').click();
    await linked(page);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}
const marked = async (page, signal, fraction) => (await Promise.all([-2, -1, 0, 1, 2].map(px => curve(page, signal, fraction + px / 1100, '--event')))).some(Boolean);

test('annotazioni di PolarPAP: elenco e segni sulle sole curve Polar', async () => {
  await withNights('browser', async page => {
    await attachAnnotated(page);
    await openNight(page, '2026-12-20');
    const rows = page.locator('#annotation-list button');
    assert.deepEqual((await rows.allTextContents()).map(t => t.replace(/\s+/g, ' ').trim()), ['Annotazione · alzato 22:02:00', 'Rumore (automatico) 22:05:00 30 s']);
    // Da tastiera: i due minuti attorno.
    await rows.first().press('Enter');
    await settle(page);
    assert.equal(await text(page, 'range'), 'Dalle 22:01:00 alle 22:03:00');
    assert.ok(await marked(page, 'polar:hr', 0.5));
    assert.ok(!await marked(page, 'Flow.40ms', 0.5));
    const tip = async () => { await hover(page, 'polar:hr', 0.5); return page.locator('.signal[data-signal="polar:hr"] .plot').textContent(); };
    assert.match(await tip(), /22:02:00 · Annotazione/);
    // Il rumore non ha la linea di un evento.
    await rows.last().click();
    await settle(page);
    assert.equal(await text(page, 'range'), 'Dalle 22:04:00 alle 22:06:00');
    assert.ok(!await marked(page, 'polar:hr', 0.5));
    assert.match(await tip(), /Rumore \(automatico\) · 30 s/);
  });
});

test('senza annotazioni la scheda Eventi resta come prima', async () => {
  await withNights('browser', async page => {
    await attachAnnotated(page, {rows: false});
    await openNight(page, '2026-12-20');
    assert.equal(await page.locator('#annotations').isVisible(), false);
  });
});

test('le medie di PolarPAP si accendono aprendo la notte; un cambio a mano vale finché si resta lì', async () => {
  await withNights('browser', async page => {
    await attachAnnotated(page, {session: {moving_averages: [{signal: 'hr', window_seconds: 90}, {signal: 'rr', window_seconds: 60}]}, rows: false});
    const pressed = signal => page.locator(`.signal[data-signal="${signal}"] .curve-menu [aria-pressed="true"]`).textContent();
    const usual = () => page.evaluate(() => JSON.parse(localStorage.getItem('sleep-guardian:night') ?? '{}').average);
    const all = async () => [await pressed('polar:hr'), await pressed('polar:rr'), await pressed('polar:hrv')];
    await openNight(page, '2026-12-20');
    assert.deepEqual(await all(), ['90 secondi', '1 minuto', 'Nessuna']);
    assert.ok((await legend(page)).includes('Media mobile'));
    await action(page, 'polar:hr', '5 minuti');
    await action(page, 'polar:hrv', '15 minuti');
    await settle(page);
    assert.deepEqual(await all(), ['5 minuti', '1 minuto', '15 minuti']);
    // Si salva solo la scelta del segnale che il pacchetto non ha.
    assert.deepEqual(await usual(), {'polar:hr': 0, 'polar:rr': 0, 'polar:hrv': 900000});
    await page.locator('#night-close').click();
    await openNight(page, '2026-12-20');
    assert.deepEqual(await all(), ['90 secondi', '1 minuto', '15 minuti']);
    // Una notte senza pacchetto tiene la scelta abituale.
    await page.locator('#night-previous').click();
    await page.waitForFunction(() => /19 dicembre/.test(document.getElementById('night-title').textContent));
    await settle(page);
    await page.locator('#night-next').click();
    await page.waitForFunction(() => /20 dicembre/.test(document.getElementById('night-title').textContent));
    await settle(page);
    assert.deepEqual(await all(), ['90 secondi', '1 minuto', '15 minuti']);
  });
});

test('un\'annotazione fuori dall\'orario del ventilatore lo dice; una nota lunga non allarga l\'elenco', async () => {
  await withNights('browser', async page => {
    await attachAnnotated(page, {extra: [[-7200, 'x'.repeat(400)]]});
    await openNight(page, '2026-12-20');
    const range = await text(page, 'range');
    await page.locator('#annotation-list button').first().click();
    assert.equal(await text(page, 'range'), range);
    assert.match(await text(page, 'goto-note'), /non rientra in questa notte/);
    assert.ok(await page.locator('#annotation-list').evaluate(e => e.scrollWidth <= e.clientWidth));
  });
});

test('dopo un reimport senza medie il menu torna a comandare la curva', async () => {
  await withNights('browser', async page => {
    await attachAnnotated(page, {session: {moving_averages: [{signal: 'hr', window_seconds: 90}]}, rows: false});
    await openNight(page, '2026-12-20');
    await action(page, 'polar:hr', '5 minuti');
    await page.evaluate(() => { document.getElementById('status').textContent = ''; });
    await attachAnnotated(page, {rows: false});
    await settle(page);
    await page.evaluate(() => { window.posted = []; });
    await action(page, 'polar:hr', '1 minuto');
    await settle(page);
    const asked = await page.evaluate(() => window.posted.filter(m => m.method === 'getSignalWindow' && m.args[1].includes('~')).map(m => m.args[1]));
    assert.deepEqual([...new Set(asked)], ['polar:hr~60000']);
  });
});

const said = (page, signal) => plot(page, signal).getAttribute('aria-valuetext');
const tabbed = async (page, signal) => { await page.locator('#span button[aria-pressed="true"]').focus(); await page.keyboard.press('Tab');
  await plot(page, signal).evaluate(e => e.focus({focusVisible: true})); await settle(page); };
const press = async (page, key) => { await page.keyboard.press(key); await settle(page); };

both('da tastiera si legge il valore del grafico, e le frecce non spostano la vista', async page => {
  await openNight(page, '2026-12-20');
  await page.locator('#span button[value="10"]').click();
  await settle(page);
  assert.equal(await page.getByRole('slider', {name: 'Flusso', exact: true}).count(), 1);
  await tabbed(page, 'Flow.40ms');
  assert.equal(await said(page, 'Flow.40ms'), '22:00:00,000, Flusso 30');
  await press(page, 'ArrowRight');
  const first = await said(page, 'Flow.40ms');
  assert.match(first, /^22:00:00,\d{3}, Flusso 30$/);
  // Dieci colonne alla volta: su circa 610 px per 10 s, 14 passi superano i 2 s dell'onda.
  for (let i = 0; i < 14; i++) await press(page, 'Shift+ArrowRight');
  assert.match(await said(page, 'Flow.40ms'), /^22:00:0[23],\d{3}, Flusso -30$/);
  await press(page, 'End');
  assert.match(await said(page, 'Flow.40ms'), /^22:00:(09|10),\d{3}, /);
  await press(page, 'ArrowRight');
  await press(page, 'Home');
  assert.equal(await said(page, 'Flow.40ms'), '22:00:00,000, Flusso 30');
  assert.equal(await text(page, 'range'), 'Dalle 22:00:00 alle 22:00:10');
});

both('Invio fissa il punto, le frecce lo spostano, Esc lo toglie; in nota sceglie l\'intervallo', async page => {
  await openNight(page, '2026-12-20');
  await tabbed(page, 'Flow.40ms');
  await press(page, 'Enter');
  assert.equal(await text(page, 'pin-note'), 'Annota alle 22:00:00');
  for (let i = 0; i < 20; i++) await press(page, 'Shift+ArrowRight');
  const moved = await text(page, 'pin-note');
  assert.notEqual(moved, 'Annota alle 22:00:00');
  assert.ok((await said(page, 'Flow.40ms')).startsWith(moved.slice(-8, -3)));
  await press(page, 'Escape');
  assert.equal(await page.locator('#pin-note').isVisible(), false);

  await page.locator('#note-add').click();
  await tabbed(page, 'Flow.40ms');
  await press(page, 'Home');
  await press(page, 'Enter');
  for (let i = 0; i < 20; i++) await press(page, 'Shift+ArrowRight');
  await press(page, 'Enter');
  assert.match(await text(page, 'draft-note'), /^Nota in corso: 22:00:00 - 23:\d\d:\d\d$/);
});

test('solo il fuoco da tastiera accende il cursore', () => withNights('browser', async page => {
  await openNight(page, '2026-12-20');
  await plot(page, 'Flow.40ms').evaluate(e => e.focus({focusVisible: false}));
  await settle(page);
  assert.equal(await page.locator('.cursor:visible').count(), 0);
  await plot(page, 'Press.2s').evaluate(e => e.focus({focusVisible: true}));
  await settle(page);
  assert.ok(await page.locator('.cursor:visible').count() > 0);
}));

test('arrivare col fuoco su un grafico non sposta il punto fissato', () => withNights('browser', async page => {
  await openNight(page, '2026-12-20');
  await page.locator('#span button[value="3600"]').click();
  await settle(page);
  await tabbed(page, 'Flow.40ms');
  await press(page, 'Enter');
  const pinned = await text(page, 'pin-note');
  await page.locator('#later').click();
  await settle(page);
  await tabbed(page, 'Flow.40ms');
  assert.equal(await text(page, 'pin-note'), pinned);
}));

test('cambiata la notte, il grafico non dichiara il valore di quella di prima', () => withNights('browser', async page => {
  await openNight(page, '2026-12-20');
  await tabbed(page, 'Press.2s');
  await press(page, 'End');
  assert.ok(await said(page, 'Press.2s'));
  await page.locator('#night-next').click();
  await page.waitForFunction(() => document.getElementById('night-title').textContent.includes('21'));
  await settle(page);
  assert.equal(await said(page, 'Press.2s'), null);
  assert.equal(await plot(page, 'Press.2s').getAttribute('aria-valuenow'), '0');
}));

test('Esc sull\'ECG, che sparisce a notte intera, lascia il fuoco sulla sua curva', () => withNights('browser', async (page, env) => {
  await storeBand(page, env.module);
  await openApp(page, env);
  await openNight(page, '2026-12-20');
  await page.locator('#span button[value="120"]').click();
  await settle(page);
  await plot(page, 'polar:ecg').focus();
  await press(page, 'Escape');
  assert.equal(await plot(page, 'polar:ecg').isVisible(), false);
  assert.ok(await page.evaluate(() => document.activeElement.closest('.signal')?.dataset.signal === 'polar:ecg'));
}));

// Ogni ricalcolo dell'impaginazione costa: uno per grafico porterebbe il cursore oltre i 16 ms (#158).
both('una mossa del cursore ricalcola l\'impaginazione poche volte, quanti che siano i grafici', async (page, env) => {
  await openNight(page, '2026-12-20');
  assert.ok((await signals(page)).length >= 4);
  const session = await env.context.newCDPSession(page);
  await session.send('Performance.enable');
  const layouts = async () => (await session.send('Performance.getMetrics')).metrics.find(m => m.name === 'LayoutCount').value;
  await hover(page, 'Flow.40ms', .3);
  const before = await layouts();
  const seen = await hover(page, 'Flow.40ms', .6);
  assert.ok(Object.values(seen).filter(Boolean).length >= 4, JSON.stringify(seen));
  assert.ok(await layouts() - before <= 3, `${await layouts() - before} ricalcoli`);
});
