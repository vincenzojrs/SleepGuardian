// SPDX-License-Identifier: GPL-3.0-or-later
// Il catalogo del design system: le regole comuni (testo, contrasto, larghezza) e il comportamento dei componenti nuovi.
'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {ORIGIN, newContext} = require('./helpers.js');
const {faults} = require('./leggibile.js');

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function open(options, errors = []) {
  const context = await newContext(browser, options);
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(ORIGIN + '/docs/design/catalogo.html');
  await page.evaluate(() => document.fonts.ready);
  return {context, page};
}

for (const width of [1280, 900]) for (const colorScheme of ['light', 'dark']) {
  test(`catalogo a ${width} px, ${colorScheme}: senza errori, senza scorrimento di lato, testi leggibili`, async () => {
    const errors = [];
    const {context, page} = await open({viewport: {width, height: 760}, colorScheme}, errors);
    try {
      // Aperti, per controllare anche ciò che contengono.
      await page.evaluate(() => { for (const d of document.querySelectorAll('details')) d.open = true; });
      const {found, seen} = await faults(page);
      assert.ok(seen > 100, `solo ${seen} testi guardati`);
      assert.deepEqual(found, []);
      const [scroll, client] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      assert.ok(scroll <= client, `la pagina è larga ${scroll} su ${client}`);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
}

test('il menu a sinistra resta fermo mentre la pagina scorre', async () => {
  const {context, page} = await open({viewport: {width: 1120, height: 760}});
  try {
    const box = await page.evaluate(() => {
      const telaio = document.querySelector('.ap-telaio');
      const alto = document.createElement('div');
      alto.style.height = '2000px';
      telaio.lastElementChild.append(alto);
      document.body.replaceChildren(telaio);
      window.scrollTo(0, 900);
      const {top, height, width} = telaio.querySelector('.ap-fianco').getBoundingClientRect();
      return {scrolled: window.scrollY, top, height, width};
    });
    assert.deepEqual(box, {scrolled: 900, top: 0, height: 760, width: 200});
  } finally { await context.close(); }
});

const height = locator => locator.evaluate(el => el.getBoundingClientRect().height);

for (const [name, options, expected] of [['al computer', {}, 28], ['al tocco', {hasTouch: true, isMobile: true}, 44]]) {
  test(`il pulsante compatto è alto ${expected} px ${name}, tondo se ha solo l'icona`, async () => {
    const {context, page} = await open({viewport: {width: 900, height: 600}, ...options});
    try {
      assert.equal(await height(page.locator('.ap-btn--compatto:not(.ap-btn--icona)').first()), expected);
      const {width, height: high} = await page.locator('.ap-btn--compatto.ap-btn--icona').first().boundingBox();
      assert.deepEqual([width, high], [expected, expected]);
    } finally { await context.close(); }
  });
}

test('Dettagli: dati sempre visibili da 1000 px, sotto sono chiusi e si aprono', async () => {
  const {context, page} = await open({viewport: {width: 1280, height: 760}});
  try {
    const details = page.locator('.ap-dettagli').first();
    assert.equal(await details.locator('summary').isVisible(), false);
    assert.equal(await details.locator('dl').isVisible(), true);
    await page.setViewportSize({width: 900, height: 600});
    await details.locator('dl').waitFor({state: 'hidden'});
    await details.locator('summary').click();
    assert.equal(await details.locator('dl').isVisible(), true);
    await page.setViewportSize({width: 1280, height: 760});
    await details.locator('summary').waitFor({state: 'hidden'});
    assert.equal(await details.locator('dl').isVisible(), true);
  } finally { await context.close(); }
});

test('media mobile spenta: ampiezza e legenda non occupano posto', async () => {
  const {context, page} = await open({viewport: {width: 900, height: 600}});
  try {
    const card = page.locator('[aria-label="Media mobile, esempio"]');
    const width = card.locator('.ap-media-ampiezza'), legend = card.locator('.ap-media-legenda');
    assert.deepEqual([await width.isVisible(), await legend.isVisible()], [true, true]);
    await card.getByRole('checkbox', {name: 'Media mobile'}).uncheck();
    assert.deepEqual([await width.isVisible(), await legend.isVisible()], [false, false]);
  } finally { await context.close(); }
});

test('Esporta in una finestra bassa: i pulsanti restano a portata', async () => {
  const {context, page} = await open({viewport: {width: 900, height: 360}});
  try {
    await page.getByRole('button', {name: 'Apri la finestra'}).click();
    const dialog = page.locator('#finestra-prova');
    const {x, width} = await dialog.boundingBox();
    assert.deepEqual([x, width], [170, 560], 'al centro e larga 560 px');
    assert.ok(await dialog.evaluate(el => el.scrollHeight > el.clientHeight), 'la finestra bassa deve scorrere');
    const outer = await dialog.boundingBox(), button = await dialog.getByRole('button', {name: 'Esporta', exact: true}).boundingBox();
    assert.ok(button.y >= outer.y && button.y + button.height <= outer.y + outer.height, 'Esporta fuori dalla finestra');
    await page.keyboard.press('Escape');
    assert.equal(await dialog.isVisible(), false);
  } finally { await context.close(); }
});

test('media mobile: accendendola la casella non si sposta', async () => {
  for (const width of [1280, 900]) {
    const {context, page} = await open({viewport: {width, height: 760}});
    try {
      for (const name of ['Media mobile, esempio', 'Media mobile, titolo lungo']) {
        const box = page.locator(`[aria-label="${name}"]`).getByRole('checkbox');
        await box.scrollIntoViewIfNeeded();
        const on = await box.boundingBox();
        await box.uncheck();
        assert.deepEqual(await box.boundingBox(), on, `${name} a ${width} px`);
      }
    } finally { await context.close(); }
  }
});

test('nel menu a sinistra nome, voci e piede partono dalla stessa x', async () => {
  const {context, page} = await open({viewport: {width: 1120, height: 760}});
  try {
    const xs = await page.locator('.ap-fianco').first().evaluate(menu =>
      ['.ap-nome', '.ap-aree button:not([aria-current])', '.ap-aree [aria-current]', '.ap-fianco-sessione h2', '.ap-piede p'].map(selector => {
        const range = document.createRange();
        range.selectNodeContents(menu.querySelector(selector));
        return range.getBoundingClientRect().x - menu.getBoundingClientRect().x;
      }));
    assert.deepEqual(xs, xs.map(() => xs[0]));
  } finally { await context.close(); }
});

test('nelle app da computer l\'azione principale è alta quanto gli altri pulsanti', async () => {
  const {context, page} = await open({viewport: {width: 1280, height: 760}});
  try {
    assert.equal(await height(page.locator('.ap-finestra .ap-btn--principale').first()), 36);
  } finally { await context.close(); }
});
