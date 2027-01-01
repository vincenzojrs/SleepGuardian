// SPDX-License-Identifier: GPL-3.0-or-later
// La notte d'esempio del design system (docs/design/notte.html): le misure, i gesti, la colonna e le regole comuni.
'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {chromium, webkit} = require('playwright');
const {ORIGIN, newContext} = require('./helpers.js');
const {faults} = require('./leggibile.js');

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function night(app, {width = 1120, height = 760, engine = browser, ...options} = {}, use) {
  const context = await newContext(engine, {viewport: {width, height}, ...options});
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(`${ORIGIN}/docs/design/notte.html?app=${app}`);
    await page.locator('body[data-pronta]').waitFor();
    await use(page);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

// Quanti px del primo grafico si vedono senza scorrere, sopra il navigatore.
const seen = page => page.evaluate(() => {
  const chart = document.getElementById('grafico-0').getBoundingClientRect();
  const bar = document.querySelector('.navigatore');
  return {visible: Math.round(Math.min(chart.bottom, bar.getBoundingClientRect().top) - chart.top), high: chart.height, bar: getComputedStyle(bar).visibility};
});

for (const [app, high, least] of [['polarpap', 200, 200], ['emgpap', 312, 229]]) {
  for (const [width, height, wanted] of [[1120, 760, least], [900, 600, 100]]) {
    test(`${app} a ${width}x${height}: del grafico si vedono almeno ${wanted} px`, t => night(app, {width, height}, async page => {
      const found = await seen(page);
      t.diagnostic(`${app} ${width}x${height}: ${found.visible} px su ${found.high}`);
      assert.equal(found.high, high);
      assert.equal(found.bar, 'visible');
      assert.ok(found.visible >= wanted, `si vedono ${found.visible} px`);
    }));
  }
}

const rows = page => page.locator('#colonna-righe li');
const focused = page => page.evaluate(() => document.activeElement.closest('li')?.dataset.chiave);
// Il tratto mostrato e il punto fissato, come li legge chi usa il lettore di schermo.
const view = page => page.locator('.navigatore-finestra').getAttribute('aria-valuetext');
const point = page => page.locator('#punto').textContent();
const WHOLE = 'dalle 22:46:00 alle 05:40:00';

for (const app of ['polarpap', 'emgpap']) {
  test(`${app}: mouse e tasti sul grafico`, () => night(app, {}, async page => {
    const chart = page.locator('#grafico-0');
    const {x, y, width} = await chart.boundingBox();
    const at = share => [x + 44 + share * (width - 52), y + 90];
    await page.mouse.click(...at(0.5));
    assert.match(await point(page), /^Punto alle 02:1/);
    await page.keyboard.press('Escape');
    assert.equal(await point(page), '');
    await page.mouse.move(...at(0.25));
    await page.mouse.down();
    await page.mouse.move(...at(0.5), {steps: 4});
    await page.mouse.up();
    const zoomed = await view(page);
    assert.match(zoomed, /^dalle 00:2\d:\d\d alle 02:1\d:\d\d$/);
    await page.keyboard.press('ArrowRight');
    assert.notEqual(await view(page), zoomed);
    await page.keyboard.press('Escape');
    assert.equal(await view(page), WHOLE);
    await page.locator('.chart').first().focus();
    await page.keyboard.press('Home');
    assert.equal(await point(page), 'Punto alle 22:46:00');
    await page.keyboard.press('End');
    assert.equal(await point(page), 'Punto alle 05:40:00');
    await page.keyboard.press('Escape');
    await page.mouse.dblclick(...at(0.5));
    const note = page.locator('.annota');
    assert.equal(await note.isVisible(), true);
    await page.keyboard.type('Prova');
    await page.keyboard.press('Enter');
    assert.equal(await note.isVisible(), false);
    assert.equal(await page.locator('#colonna-righe .avv-testo', {hasText: 'Prova'}).count(), 1);
    await page.keyboard.press('a');
    assert.equal(await note.isVisible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await note.isVisible(), false);
  }));

  test(`${app}: nella colonna si scorre con le frecce, si elimina e si ripristina`, () => night(app, {}, async page => {
    await page.clock.install();
    await page.reload();
    await page.locator('body[data-pronta]').waitFor();
    assert.equal(await page.locator('#colonna-righe button[tabindex="0"].voce-riga').count(), 1);
    await rows(page).first().locator('.voce-riga').focus();
    const first = await focused(page);
    await page.keyboard.press('ArrowDown');
    assert.notEqual(await focused(page), first);
    await page.keyboard.press('ArrowUp');
    assert.equal(await focused(page), first);
    const count = () => page.locator('#colonna-conta').textContent();
    const before = await count();
    const row = rows(page).first();
    await row.getByRole('button', {name: /^Elimina/}).click();
    assert.notEqual(await count(), before);
    await row.getByRole('button', {name: /^Ripristina/}).click();
    assert.equal(await count(), before);
    await row.getByRole('button', {name: /^Elimina/}).click();
    await page.clock.runFor(5100);
    await row.getByRole('button', {name: /^Recupera/}).waitFor();
  }));

  test(`${app}: la legenda sta nelle sue quattro colonne`, () => night(app, {}, async page => {
    const cut = await page.locator('#avv-legenda .avv-voce').evaluateAll(list => list.filter(v => v.scrollWidth > v.clientWidth).map(v => v.textContent));
    assert.deepEqual(cut, []);
  }));

  for (const width of [1120, 900]) for (const colorScheme of ['light', 'dark']) {
    test(`${app} a ${width} px, ${colorScheme}: senza scorrimento di lato, testi leggibili`, () => night(app, {width, colorScheme}, async page => {
      await page.mouse.dblclick(400, width === 900 ? 380 : 420);
      await page.evaluate(() => { for (const d of document.querySelectorAll('details')) d.open = true; });
      const {found, seen: texts} = await faults(page);
      assert.ok(texts > 60, `solo ${texts} testi guardati`);
      assert.deepEqual(found, []);
      const [scroll, client] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      assert.ok(scroll <= client, `la pagina è larga ${scroll} su ${client}`);
    }));
  }
}

for (const app of ['polarpap', 'emgpap']) {
  test(`${app}: a 1120 accendere la media non va a capo e il grafico non scende`, t => night(app, {}, async page => {
    const card = page.locator('.ap-media').first();
    const box = card.getByRole('checkbox');
    const top = () => page.locator('#grafico-0').evaluate(el => el.getBoundingClientRect().top + window.scrollY);
    const before = {top: await top(), box: await box.boundingBox()};
    await box.check();
    const after = {top: await top(), box: await box.boundingBox()};
    t.diagnostic(`${app}: il grafico scende di ${after.top - before.top} px`);
    assert.deepEqual(after.box, before.box);
    const cursor = await card.getByRole('slider').boundingBox();
    assert.equal(cursor.y + cursor.height / 2, after.box.y + after.box.height / 2, 'l\'ampiezza è andata a capo');
    assert.ok(after.top - before.top <= 2, `il grafico scende di ${after.top - before.top} px`);
    assert.equal(await card.locator('.ap-media-legenda').isVisible(), true);
  }));
}

// Senza la pagina d'esempio e senza un suo stile: ciò che serve sta nei CSS comuni.
test('i CSS comuni bastano da soli: segnaposto, testo per lettori, nascosti, legenda in riga', async () => {
  const context = await newContext(browser, {viewport: {width: 900, height: 600}, colorScheme: 'dark'});
  try {
    const page = await context.newPage();
    await page.goto(ORIGIN + '/blank');
    const sheets = ['/app/tokens.css', '/docs/design/componenti.css', '/docs/design/comuni/ui/avvenimenti.css', '/docs/design/comuni/ui/annota.css'];
    await page.setContent(`${sheets.map(href => `<link rel="stylesheet" href="${href}">`).join('')}
      <div class="annota"><textarea placeholder="Scrivi"></textarea></div>
      <span class="solo-lettori">eliminato</span>
      <div class="avv-menu"><div class="ap-errore" hidden>nel menu</div><p class="avv-nota" hidden>nel menu</p></div>
      <div class="ap-errore" hidden>fuori</div>
      <div class="avv-legenda avv-legenda--riga"><span class="avv-voce"><span class="avv-nome">Sospetto</span><span class="avv-conta">1</span></span></div>`);
    const found = await page.evaluate(() => ({
      placeholder: getComputedStyle(document.querySelector('textarea'), '::placeholder').color,
      reader: document.querySelector('.solo-lettori').getBoundingClientRect().width,
      shown: [...document.querySelectorAll('[hidden]')].filter(el => el.getClientRects().length).map(el => el.textContent),
      oneLine: document.querySelector('.avv-voce').getBoundingClientRect().height <= 30,
    }));
    assert.deepEqual(found, {placeholder: 'rgb(171, 171, 171)', reader: 1, shown: [], oneLine: true});
  } finally { await context.close(); }
});

// I select delle app da computer: disegnati dal sistema, in WebKit sono più bassi dei campi accanto.
const fields = async page => {
  await page.evaluate(() => { for (const d of document.querySelectorAll('details')) d.open = true; });
  return page.locator('#shift').evaluate(shift => {
    const [select, input] = [shift.querySelector('select'), shift.querySelector('input')];
    const style = getComputedStyle(select);
    return {select: select.getBoundingClientRect().height, input: input.getBoundingClientRect().height,
      appearance: style.appearance, radius: style.borderRadius, arrow: style.backgroundImage.includes('gradient'), room: parseFloat(style.paddingRight) >= 30};
  });
};
const DRAWN = {select: 36, input: 36, appearance: 'none', radius: '12px', arrow: true, room: true};

test('Shift: il select è alto come i campi, con la sua freccia, anche spento', () => night('polarpap', {}, async page => {
  assert.deepEqual(await fields(page), DRAWN);
  await page.locator('#shift').evaluate(shift => { shift.disabled = true; });
  assert.deepEqual(await fields(page), DRAWN);
}));

// La CI ha solo Chromium: dove WebKit è installato si ripetono le misure essenziali.
test('in WebKit: select di 36 px, grafico in vista, niente scorrimento di lato', async t => {
  let engine;
  try { engine = await webkit.launch(); } catch { return t.skip('WebKit non installato'); }
  try {
    for (const [app, least] of [['polarpap', 200], ['emgpap', 229]]) {
      for (const [width, height, wanted] of [[1120, 760, least], [900, 600, 100]]) {
        await night(app, {width, height, engine}, async page => {
          const {visible} = await seen(page);
          const [scroll, client] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
          const found = await fields(page);
          t.diagnostic(`WebKit ${app} ${width}x${height}: ${visible} px di grafico, select ${found.select} px`);
          assert.ok(visible >= wanted, `${app} ${width}x${height}: si vedono ${visible} px`);
          assert.ok(scroll <= client, `la pagina è larga ${scroll} su ${client}`);
          assert.deepEqual(found, DRAWN);
        });
      }
    }
  } finally { await engine.close(); }
});

test('Invio tenuto premuto su Elimina non ripristina da solo', () => night('polarpap', {}, async page => {
  const count = page.locator('#colonna-conta');
  const before = await count.textContent();
  await page.locator('#colonna-righe').getByRole('button', {name: /^Elimina/}).first().focus();
  for (let i = 0; i < 4; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  assert.notEqual(await count.textContent(), before);
}));

// Il focus era su "Ripristina": passati i 5 secondi va alla riga vicina, o al titolo della colonna, senza scorrere.
for (const [where, list, after] of [['colonna', '#colonna-righe', '#colonna-titolo'], ['tabella', '#righe', '#tutti > summary']]) {
  test(`${where}: quando la riga eliminata sparisce il focus resta vicino`, () => night('polarpap', {}, async page => {
    await page.clock.install();
    await page.reload();
    await page.locator('body[data-pronta]').waitFor();
    if (where === 'tabella') await page.locator('#tutti > summary').click();
    const notes = page.locator(`${list} [data-chiave]`, {hasText: /Bagno|ventilatore/});
    const remove = async () => {
      const row = notes.first();
      await row.getByRole('button', {name: /^Elimina/}).focus();
      await page.keyboard.press('Enter');
      await row.getByRole('button', {name: /^Ripristina/}).focus();
      const scrolled = await page.evaluate(() => window.scrollY);
      await page.clock.runFor(5100);
      assert.equal(await page.evaluate(() => window.scrollY), scrolled);
    };
    const focused = () => page.evaluate(selector => document.activeElement.closest(`${selector} [data-chiave]`)?.textContent ?? null, list);
    await remove();
    assert.equal(await notes.count(), 1);
    assert.match(await focused(), /00:23:00/);
    // Rimasta sola nel tratto: il focus va al titolo.
    if (where === 'colonna') {
      const chart = await page.locator('#grafico-0').boundingBox();
      const at = share => chart.x + 44 + share * (chart.width - 52);
      await page.mouse.move(at(0.62), chart.y + 90);
      await page.mouse.down();
      await page.mouse.move(at(0.66), chart.y + 90, {steps: 3});
      await page.mouse.up();
      assert.equal(await page.locator(`${list} [data-chiave]`).count(), 1);
      await remove();
      assert.equal(await page.evaluate(selector => document.activeElement.matches(selector), after), true);
    }
  }));
}
