// SPDX-License-Identifier: GPL-3.0-or-later
// keepFocus: il fuoco resta nel riquadro che si rifà, senza premere per nessuno e senza richiamare chi se n'è andato (SG-44).
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {ORIGIN, newContext} = require('./helpers.js');

test('il fuoco va sul riquadro, non su un comando comparso, e non insegue chi è uscito', async () => {
  const browser = await chromium.launch();
  try {
    const page = await (await newContext(browser)).newPage();
    await page.goto(ORIGIN + '/blank');
    await page.evaluate(async () => {
      document.body.innerHTML = '<p>fuori</p><fieldset id="box"><button>uno</button></fieldset>';
      (await import('/app/ui.js')).keepFocus(document.getElementById('box'));
      window.rebuild = name => { const b = document.createElement('button'); b.textContent = name; document.getElementById('box').replaceChildren(b); };
    });
    const active = () => page.evaluate(() => document.activeElement.id || document.activeElement.textContent.slice(0, 20));
    const rebuild = name => page.evaluate(name => window.rebuild(name), name);
    // Un Invio dato per il pulsante di prima non deve premere quello nuovo.
    await page.locator('button').focus();
    await rebuild('Togli');
    assert.equal(await active(), 'box');
    await page.keyboard.press('Tab');
    assert.equal(await active(), 'Togli');
    await page.locator('p').click();
    await rebuild('tre');
    assert.equal(await page.evaluate(() => document.activeElement === document.body), true);
  } finally { await browser.close(); }
});
