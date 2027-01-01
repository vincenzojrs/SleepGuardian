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

// Le tre zone confrontate con le app vere: Shift temporale, tabella ed Esporta.
const APPS = ['polarpap', 'emgpap'];
const LOOK = ['font-size', 'font-weight', 'color', 'background-color', 'border-top-left-radius', 'border-top-color'];
// Lo stile calcolato del primo elemento di ogni selettore; l'altezza solo per i comandi, le righe dipendono dal testo.
const looks = (page, parts) => page.evaluate(([parts, LOOK]) => Object.fromEntries(parts.map(selector => {
  const el = document.querySelector(selector);
  if (!el) return [selector, 'manca'];
  const style = getComputedStyle(el);
  const found = LOOK.map(name => style.getPropertyValue(name));
  if (el.matches('input,select,button')) found.push(`${el.getBoundingClientRect().height}px`);
  return [selector, found.join('; ')];
})), [parts, LOOK]);
const openAll = page => page.evaluate(() => { for (const d of document.querySelectorAll('details')) d.open = true; });
const SHIFT = ['#shift label', '#shift select', '#shift input', '#shift-nota', '#shift-orari th:nth-child(2)', '#shift-orari tbody th', '#shift-orari td', '#shift-resta', '#shift-riassunto'];
const TABLE = ['#famiglie button', '#famiglie button[aria-pressed="true"]', '#tutti thead th', '#righe .voce-riga', '#righe td:nth-child(3)', '#righe td:nth-child(4)', '#righe .avv-vuota', '#righe .avv-tasto', '#tutti-nota', '#tutti-come summary', '#tutti-come p'];
const EXPORT = ['#esporta h2', '#esporta-testo', '#esporta .ap-scelta strong', '#esporta .ap-scelta .ap-nota', '#esporta dt', '#esporta-orari', '#esporta-nome', '#esporta-cartella', '#esporta-cambia', '#esporta-annulla', '#esporta-avvia'];

const compare = async (engine, t) => {
  const found = {};
  for (const app of APPS) await night(app, {engine}, async page => {
    await openAll(page);
    const shift = await looks(page, SHIFT);
    const table = await looks(page, TABLE);
    await page.locator('#esporta-apri').click();
    found[app] = {...shift, ...table, ...await looks(page, EXPORT)};
  });
  assert.deepEqual(Object.entries(found.polarpap).filter(([, v]) => v === 'manca'), []);
  assert.deepEqual(found.emgpap, found.polarpap);
};
test('Shift, tabella ed Esporta hanno gli stessi stili calcolati nelle due varianti', () => compare(browser));
test('in WebKit: stessi stili nelle due varianti', async t => {
  let engine;
  try { engine = await webkit.launch(); } catch { return t.skip('WebKit non installato'); }
  try { await compare(engine); } finally { await engine.close(); }
});

for (const app of APPS) {
  test(`${app}: Shift temporale, note, tabella e riassunto`, () => night(app, {}, async page => {
    await openAll(page);
    const summary = page.locator('#shift-riassunto');
    const shifted = () => page.locator('#shift-orari tbody tr').evaluateAll(rows => rows.map(r => [...r.children].map(c => c.textContent)));
    assert.equal(await page.locator('#shift-nota').textContent(), '+ : l\'orologio del PAP è avanti, gli orari esportati si spostano in avanti');
    assert.equal(await page.locator('#shift-resta').textContent(), 'Lo shift si applica a tutto ciò che esporti e resta ricordato per questa sessione. Gli originali non cambiano.');
    assert.deepEqual(await page.locator('#shift-orari thead th').allTextContents(), ['Estremo', 'Originale', 'Con lo shift']);
    assert.equal(await summary.textContent(), 'Nessuno');
    await page.getByLabel('Ore', {exact: true}).fill('1');
    await page.getByLabel('Minuti', {exact: true}).fill('2');
    assert.equal(await summary.textContent(), '+1 h 2 min');
    assert.deepEqual(await shifted(), [['Inizio', '22:46:00', '23:48:00'], ['Fine', '05:40:00', '06:42:00']]);
    await page.locator('#shift select').selectOption('-');
    assert.equal(await summary.textContent(), '-1 h 2 min');
    assert.deepEqual((await shifted())[0], ['Inizio', '22:46:00', '21:44:00']);
    const error = page.locator('#shift-errore');
    assert.equal(await error.isVisible(), false);
    await page.getByLabel('Minuti', {exact: true}).fill('75');
    assert.equal(await error.isVisible(), true);
    assert.equal(await summary.textContent(), 'Non valido');
    assert.deepEqual((await shifted())[0], ['Inizio', '22:46:00', '-']);
    const [field, shown] = await Promise.all([page.locator('#shift').boundingBox(), error.boundingBox()]);
    assert.ok(shown.y >= field.y + field.height, 'l\'errore sta sotto i campi');
  }));

  for (const width of [1120, 900]) {
    test(`${app} a ${width}: la tabella ha un solo testo, senza collegamenti né pillole`, () => night(app, {width}, async page => {
      await openAll(page);
      const styles = await page.locator('#righe td, #righe .voce-riga').evaluateAll(cells => [...new Set(cells.map(c => `${getComputedStyle(c).fontSize} ${getComputedStyle(c).fontWeight}`))]);
      assert.deepEqual(styles, ['13px 400']);
      const heads = await page.locator('#tutti thead th').evaluateAll(cells => [...new Set(cells.map(c => `${getComputedStyle(c).fontSize} ${getComputedStyle(c).fontWeight}`))]);
      assert.deepEqual(heads, ['12px 400']);
      assert.deepEqual(await page.locator('#tutti thead th').allTextContents(), ['Inizio', 'Fine', 'Avvenimento', 'Dettaglio', 'Comandi']);
      assert.equal(await page.locator('#righe a').count(), 0);
      const time = await page.locator('#righe .voce-riga').first().evaluate(b => [getComputedStyle(b).borderTopWidth, getComputedStyle(b).backgroundColor, getComputedStyle(b).textDecorationLine, getComputedStyle(b).paddingLeft]);
      assert.deepEqual(time, ['0px', 'rgba(0, 0, 0, 0)', 'none', '0px']);
      // Nessun comando scritto: solo tondi a icona da 28 px.
      const commands = await page.locator('#righe .avv-comandi button').evaluateAll(list => [...new Set(list.map(b => `${b.textContent}|${b.getBoundingClientRect().width}x${b.getBoundingClientRect().height}|${getComputedStyle(b).borderRadius}`))]);
      assert.deepEqual(commands, ['|28x28|50%']);
      const [scroll, client] = await page.locator('#tutti .ap-scorre').evaluate(el => [el.scrollWidth, el.clientWidth]);
      assert.ok(scroll <= client, `la tabella è larga ${scroll} su ${client}`);
    }));
  }

  test(`${app}: filtri con il conteggio, tipo dei rilevati e riga eliminata`, () => night(app, {}, async page => {
    await page.clock.install();
    await page.reload();
    await page.locator('body[data-pronta]').waitFor();
    await openAll(page);
    const filters = page.locator('#famiglie button');
    assert.deepEqual((await filters.allTextContents()).map(s => s.replace(/ \d+$/, '')), ['Tutto', 'Rilevati', 'Tuoi', 'Sospetto', 'Assente', 'Eliminati']);
    const kind = page.locator('#tipo');
    assert.equal(await kind.isVisible(), false);
    await page.getByRole('button', {name: /^Rilevati/}).click();
    assert.equal(await kind.isVisible(), true);
    assert.deepEqual(await kind.evaluate(el => [el.getBoundingClientRect().height, getComputedStyle(el).appearance]), [36, 'none']);
    assert.deepEqual(await kind.locator('option').allTextContents(), app === 'polarpap' ? ['Tutti', 'Battito', 'R-R', 'HRV'] : ['Tutti', 'Lunghe', 'Brevi', 'Punte']);
    const all = await page.locator('#righe tr').count();
    await kind.selectOption({index: 1});
    assert.ok(await page.locator('#righe tr').count() < all);
    await kind.selectOption({index: 0});
    await page.getByRole('button', {name: /^Eliminati/}).click();
    const gone = page.locator('#righe tr').first();
    const lines = await gone.locator('td:nth-child(-n+4)').evaluateAll(cells => cells.map(c => getComputedStyle(c).textDecorationLine));
    assert.deepEqual(lines, Array(4).fill('line-through'));
    assert.equal(await gone.locator('.voce-riga').evaluate(b => getComputedStyle(b).textDecorationLine), 'line-through');
    assert.equal(await gone.getByRole('button', {name: /^Recupera/}).count(), 1);
  }));

  test(`${app}: nella tabella un clic sceglie la riga, un comando no, e le frecce si muovono`, () => night(app, {}, async page => {
    await openAll(page);
    const zoom = async () => view(page);
    const before = await zoom();
    const chosen = () => page.locator('#righe tr:has([aria-current])').evaluateAll(rows => rows.map(r => r.dataset.chiave));
    const third = page.locator('#righe tr').nth(2);
    await third.locator('td').nth(3).click();
    assert.deepEqual(await chosen(), [await third.getAttribute('data-chiave')]);
    assert.match(await point(page), /^Punto alle /);
    assert.equal(await zoom(), before);
    assert.notEqual(await third.evaluate(tr => getComputedStyle(tr).backgroundColor), 'rgba(0, 0, 0, 0)');
    await page.locator('#righe tr').nth(1).getByRole('button', {name: /^Elimina/}).click();
    assert.deepEqual(await chosen(), [await third.getAttribute('data-chiave')]);
    // Un solo fermo del Tab: la riga scelta.
    const stops = await page.locator('#righe button').evaluateAll(list => [...new Set(list.filter(b => b.tabIndex === 0).map(b => b.closest('tr').dataset.chiave))]);
    assert.equal(stops.length, 1);
    await third.locator('.voce-riga').focus();
    const here = () => page.evaluate(() => [...document.querySelectorAll('#righe tr')].indexOf(document.activeElement.closest('tr')));
    await page.keyboard.press('ArrowDown');
    assert.equal(await here(), 3);
    assert.deepEqual(await chosen(), [await page.locator('#righe tr').nth(3).getAttribute('data-chiave')]);
    await page.keyboard.press('ArrowUp');
    assert.equal(await here(), 2);
    assert.equal(await zoom(), before);
  }));

  test(`${app}: Esporta si apre, ha sempre lo stesso ordine, avanza e riesce`, () => night(app, {}, async page => {
    await page.clock.install();
    await page.reload();
    await page.locator('body[data-pronta]').waitFor();
    const dialog = page.locator('#esporta');
    const open = async () => page.locator('#esporta-apri').click();
    await open();
    assert.equal(await dialog.locator('h2').textContent(), 'Esporta per Sleep Guardian');
    assert.equal(await page.locator('#esporta-testo').textContent(),
      `Sleep Guardian riceve un solo file con tutti i dati. Scegli che cosa aggiungere ${app === 'polarpap' ? 'ai segnali originali' : 'al segnale originale'}: la sessione resta invariata.`);
    assert.deepEqual(await dialog.locator('.ap-scelta strong').allTextContents(), app === 'polarpap'
      ? ['Segnali originali', 'Note e avvenimenti', 'Medie mobili', 'Escludi gli R-R che tornano indietro nel tempo']
      : ['Segnale originale', 'Note e avvenimenti', 'Medie mobili']);
    const first = dialog.getByRole('checkbox').first();
    assert.deepEqual([await first.isChecked(), await first.isDisabled()], [true, true]);
    assert.deepEqual(await dialog.locator('dt:visible').allTextContents(), ['Orari', 'Pacchetto', 'Salva in']);
    const gaps = await dialog.locator('.ap-destinazione dl > div:visible').evaluateAll(list => list.slice(1).map((el, i) => el.getBoundingClientRect().top - list[i].getBoundingClientRect().bottom));
    assert.equal(gaps.length, 2);
    assert.equal(gaps[0], gaps[1]);
    await page.keyboard.press('Escape');
    assert.equal(await dialog.isVisible(), false);
    await open();
    await page.locator('#esporta-annulla').click();
    assert.equal(await dialog.isVisible(), false);
    await open();
    await page.locator('#esporta-avvia').click();
    assert.equal(await dialog.locator('h2').textContent(), 'Esportazione in corso...');
    assert.equal(await page.locator('#esporta-cambia').isVisible(), false);
    await page.clock.runFor(500);
    assert.match(await dialog.locator('output').textContent(), /^\d+%$/);
    await page.clock.runFor(2000);
    assert.equal(await dialog.locator('h2').textContent(), 'Esportazione riuscita');
    assert.deepEqual(await dialog.locator('dt:visible').allTextContents(), ['Pacchetto', 'Contenuto']);
    await page.locator('#esporta-annulla').click();
    assert.equal(await dialog.isVisible(), false);
    // Dopo aver chiuso durante l'avanzamento, riaprendo si riparte dalle scelte.
    await open();
    await page.locator('#esporta-avvia').click();
    await page.keyboard.press('Escape');
    await open();
    await page.clock.runFor(3000);
    assert.equal(await dialog.locator('h2').textContent(), 'Esporta per Sleep Guardian');
    assert.equal(await page.locator('#esporta-avvia').textContent(), 'Esporta');
  }));

  test(`${app}: Esporta fallita offre Riprova e si può cambiare cartella`, () => night(app, {}, async page => {
    await page.goto(`${ORIGIN}/docs/design/notte.html?app=${app}&esporta=errore`);
    await page.locator('body[data-pronta]').waitFor();
    await page.clock.install();
    await page.locator('#esporta-apri').click();
    await page.locator('#esporta-avvia').click();
    await page.clock.runFor(2500);
    assert.equal(await page.locator('#esporta h2').textContent(), 'Esportazione non riuscita');
    assert.equal(await page.locator('#esporta .ap-errore').isVisible(), true);
    assert.equal(await page.locator('#esporta-avvia').textContent(), 'Riprova');
    const folder = page.locator('#esporta-cartella');
    const was = await folder.textContent();
    await page.locator('#esporta-cambia').click();
    assert.notEqual(await folder.textContent(), was);
  }));

  test(`${app} sotto i 1000 px: legenda equidistante da Shift e primo grafico`, () => night(app, {width: 900}, async page => {
    const gaps = await page.evaluate(() => {
      const box = s => document.querySelector(s).getBoundingClientRect();
      const legend = box('#legenda-riga');
      return [legend.top - document.getElementById('shift').closest('details').getBoundingClientRect().bottom, box('.ap-grafici').top - legend.bottom];
    });
    assert.deepEqual(gaps, [6, 6]);
  }));
}

// Valori esatti: il confronto fra le due varianti da solo non vede un difetto comune.
const type = (page, selector) => page.locator(selector).evaluateAll(list => [...new Set(list.map(el => `${getComputedStyle(el).fontSize} ${getComputedStyle(el).fontWeight}`))].join(', ') || 'manca');
const types = async (page, wanted) => {
  const found = {};
  for (const selector of Object.keys(wanted)) found[selector] = await type(page, selector);
  assert.deepEqual(found, wanted);
};
const write = async (page, sign, h, m = 0, s = 0) => {
  await page.locator('#shift select').selectOption(sign);
  for (const [i, value] of [h, m, s].entries()) await page.locator('#shift input').nth(i).fill(String(value));
};
const ready = async page => {
  await page.clock.install();
  await page.reload();
  await page.locator('body[data-pronta]').waitFor();
};
const cells = page => page.locator('#shift-orari tbody td:last-child').allTextContents();

for (const [app, found, names] of [
  ['polarpap', 7, ['Segnali originali: ECG, battito, R-R e HRV', 'Note e avvenimenti: 2 note, 7 anomalie']],
  ['emgpap', 11, ['Segnale originale: EMG in mV', 'Note e avvenimenti: 2 note, 11 rilevati']],
]) {
  test(`${app}: misure e pesi di Shift ed Esporta`, () => night(app, {}, async page => {
    await openAll(page);
    await types(page, {'#shift label': '12px 400', '#shift select, #shift input': '14px 400', '#shift-nota, #shift-resta': '12px 400',
      '#shift-orari thead th': '12px 400', '#shift-orari tbody th, #shift-orari td': '13px 400', '#shift-riassunto': '13px 400'});
    await page.locator('#esporta-apri').click();
    await types(page, {'#esporta h2': '18px 600', '#esporta-testo': '14px 400', '#esporta .ap-scelta strong': '14px 600', '#esporta .ap-scelta .ap-nota': '12px 400',
      '#esporta dt': '12px 400', '#esporta-orari, #esporta-nome, #esporta-cartella': '14px 400'});
  }));

  test(`${app}: conteggi dei filtri`, () => night(app, {}, async page => {
    await openAll(page);
    assert.deepEqual(await page.locator('#famiglie button').allTextContents(),
      [`Tutto ${found + 4}`, `Rilevati ${found}`, 'Tuoi 2', 'Sospetto 1', 'Assente 1', 'Eliminati 1']);
  }));

  test(`${app}: Esporta dice lo shift, il contenuto, e non parte se lo shift non vale`, () => night(app, {}, async page => {
    await ready(page);
    await openAll(page);
    const run = page.locator('#esporta-avvia');
    await write(page, '-', 1, 2);
    await page.locator('#esporta-apri').click();
    assert.equal(await page.locator('#esporta-orari').textContent(), 'Shift temporale di -1 h 2 min: si applica a tutto il pacchetto.');
    await run.click();
    await page.clock.runFor(2000);
    assert.deepEqual(await page.locator('#esporta-contenuto li').allTextContents(), [...names, 'Shift temporale: -1 h 2 min']);
    await types(page, {'#esporta-contenuto li': '14px 400'});
    await page.keyboard.press('Escape');
    await write(page, '+', 0, 75);
    await page.locator('#esporta-apri').click();
    assert.equal(await run.isDisabled(), true);
    assert.equal(await page.locator('#esporta-orari').isVisible(), false);
    assert.equal(await page.locator('#esporta-errore').textContent(), 'Shift temporale non valido: correggilo prima di esportare.');
  }));

  test(`${app}: Esporta fallita dice che Riprova usa le stesse scelte`, () => night(app, {}, async page => {
    await page.goto(`${ORIGIN}/docs/design/notte.html?app=${app}&esporta=errore`);
    await page.locator('body[data-pronta]').waitFor();
    await ready(page);
    await page.locator('#esporta-apri').click();
    await page.locator('#esporta-avvia').click();
    await page.clock.runFor(2500);
    assert.equal(await page.locator('#esporta-errore').textContent(), 'Nel disco non c\'è spazio. La sessione è invariata e non è rimasto nessun file incompleto. Riprova usa le stesse scelte.');
  }));

  test(`${app}: lo shift che cambia giorno lo dice accanto a ogni orario`, () => night(app, {}, async page => {
    await openAll(page);
    await write(page, '+', 24);
    assert.deepEqual(await cells(page), ['22:46:00 giorno dopo', '05:40:00 giorno dopo']);
    await types(page, {'#shift-orari td .ap-nota': '12px 400'});
    await write(page, '-', 23);
    assert.deepEqual(await cells(page), ['23:46:00 giorno prima', '06:40:00 giorno prima']);
    await write(page, '+', 1, 2);
    assert.deepEqual(await cells(page), ['23:48:00', '06:42:00']);
    // La fine è già del giorno dopo l'inizio: ognuno si confronta col proprio.
    await write(page, '+', 2);
    assert.deepEqual(await cells(page), ['00:46:00 giorno dopo', '07:40:00']);
  }));

  test(`${app}: doppio clic su Recupera recupera una voce sola`, () => night(app, {}, async page => {
    await ready(page);
    await openAll(page);
    // Un secondo rilevato tra gli eliminati.
    await page.locator('#righe tr').first().getByRole('button', {name: /^Elimina/}).click();
    await page.clock.runFor(5100);
    await page.getByRole('button', {name: /^Eliminati/}).click();
    assert.equal(await page.locator('#righe tr').count(), 2);
    // Spazio sotto la tabella: togliendo una riga la pagina non scorre, e il secondo clic cade sulla riga che sale.
    await page.addStyleTag({content: '.ap-principale{padding-bottom:900px}'});
    const recover = page.locator('#righe tr').first().getByRole('button', {name: /^Recupera/});
    await recover.evaluate(el => el.scrollIntoView({block: 'center'}));
    await recover.dblclick();
    assert.equal(await page.locator('#righe tr').count(), 1);
  }));

  test(`${app}: doppio clic su Recupera nella colonna non rimette in eliminazione`, () => night(app, {}, async page => {
    const gone = page.locator('#colonna-righe li.avv-riga--eliminata');
    await gone.getByRole('button', {name: /^Recupera/}).dblclick();
    assert.equal(await page.locator('#colonna-righe').getByRole('button', {name: /^Ripristina/}).count(), 0);
  }));

  test(`${app}: dalla tabella, clic su una cella, frecce, poi Esc toglie la scelta`, () => night(app, {}, async page => {
    await openAll(page);
    const chosen = () => page.locator('#righe tr:has([aria-current])').count();
    const here = () => page.evaluate(() => [...document.querySelectorAll('#righe tr')].indexOf(document.activeElement.closest('tr')));
    await page.locator('#righe tr').nth(2).locator('td').nth(3).click();
    assert.equal(await here(), 2);
    assert.equal(await page.evaluate(() => document.activeElement.className), 'voce-riga');
    await page.keyboard.press('ArrowDown');
    assert.equal(await here(), 3);
    assert.equal(await chosen(), 1);
    await page.keyboard.press('Escape');
    assert.equal(await point(page), '');
    assert.equal(await chosen(), 0);
  }));
}

test('dati d\'esempio: le anomalie HRV superano la soglia spiegata e le migliaia si scrivono in un modo solo', () => night('polarpap', {}, async page => {
  await openAll(page);
  const details = await page.locator('#righe tr td:nth-child(4)').allTextContents();
  assert.deepEqual(details.filter(d => /\d\.\d{3}/.test(d)), []);
  assert.ok(details.some(d => /\b1\d{3} ms/.test(d)) || details.some(d => /mediana 1030 ms/.test(d)));
  const hrv = await page.locator('#righe tr', {hasText: 'Anomalia HRV'}).locator('td:nth-child(4)').allTextContents();
  assert.equal(hrv.length, 2);
  for (const text of hrv) {
    const [value, median] = text.match(/\d+/g).map(Number);
    assert.ok(Math.abs(value - median) / median >= 0.5, text);
  }
}));
