// SPDX-License-Identifier: GPL-3.0-or-later
// Il server: passkey, catalogo cifrato e revoca (SG-33). Solo dati sintetici.
'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {randomBytes} = require('node:crypto');
const {chromium} = require('playwright');
const {startCloud} = require('./cloud-helpers.js');
const {seed, DATES, TITLE} = require('../../tools/cloud-seed.js');

const newCode = () => randomBytes(24).toString('base64url');
let SETUP_CODE = newCode(), cloud, browser;
before(async () => { cloud = await startCloud({SETUP_CODE}); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await cloud?.stop(); });

// Un dispositivo: profilo nuovo con un autenticatore virtuale che verifica chi lo usa.
async function device(path = '/app/style.css') {
  const context = await browser.newContext(), page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {options: {protocol: 'ctap2', transport: 'internal',
    hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true}});
  await page.goto(cloud.url + path);
  return page;
}
const post = (page, path, body, headers = {'X-Sleep-Guardian': '1'}) => page.evaluate(async ([path, body, headers]) => {
  const response = await fetch(path, {method: 'POST', headers, body: JSON.stringify(body)});
  const text = await response.text();
  return {status: response.status, body: text && JSON.parse(text)};
}, [path, body, headers]);
const status = (page, path) => page.evaluate(async path => (await fetch(path)).status, path);

// La risposta della passkey a una richiesta di opzioni, senza inviarla.
const attest = (page, options) => page.evaluate(async options =>
  (await navigator.credentials.create({publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options)})).toJSON(), options);
const asserted = (page, options) => page.evaluate(async options =>
  (await navigator.credentials.get({publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options)})).toJSON(), options);
async function prepare(page, code, name) {
  const {status, body} = await post(page, '/api/register/options', {code, name});
  assert.equal(status, 200);
  return {code, name, response: await attest(page, body)};
}
const register = async (page, name, code = SETUP_CODE) => post(page, '/api/register/verify', await prepare(page, code, name));

// Il percorso parte così com'è: fetch e URL risolverebbero i "..".
const raw = path => new Promise((resolve, reject) => {
  const {hostname, port} = new URL(cloud.url);
  http.get({hostname, port, path, agent: false}, response => {
    let body = '';
    response.on('data', data => { body += data; }).on('end', () => resolve({status: response.statusCode, body}));
  }).on('error', reject);
});

test('senza sessione non si legge', async () => {
  await cloud.r2put('latest', 'segnaposto');
  for (const path of ['/api/archive/latest', '/api/devices', '/api/archive/archive.json']) assert.equal((await raw(path)).status, 401, path);
  for (const path of ['/api/archive/../latest', '/api/archive/%2e%2e/latest', '/api/inesistente']) {
    const {status, body} = await raw(path);
    assert.notEqual(status, 200, path);
    assert.doesNotMatch(body, /segnaposto/);
  }
});

test('un codice monouso registra un solo dispositivo, anche con due richieste insieme', async () => {
  const [a, b] = [await device(), await device()];
  try {
    assert.equal((await post(a, '/api/register/options', {code: newCode(), name: 'A'})).status, 403);
    const requests = [await prepare(a, SETUP_CODE, 'A'), await prepare(b, SETUP_CODE, 'B')];
    const results = await Promise.all([a, b].map((page, i) => post(page, '/api/register/verify', requests[i])));
    assert.deepEqual(results.map(r => r.status).sort(), [200, 403]);
    const [inside, outside] = results[0].status === 200 ? [a, b] : [b, a];
    assert.equal(await status(inside, '/api/devices'), 200);
    assert.equal(await status(outside, '/api/devices'), 401);
    assert.equal((await post(outside, '/api/register/options', {code: SETUP_CODE, name: 'C'})).status, 403);
    const [cookie] = await inside.context().cookies();
    assert.deepEqual({name: cookie.name, httpOnly: cookie.httpOnly, secure: cookie.secure, sameSite: cookie.sameSite},
      {name: 'sg', httpOnly: true, secure: true, sameSite: 'Strict'});
  } finally {
    await a.context().close();
    await b.context().close();
  }
});

test('si rientra con la passkey, e ogni risposta vale una volta sola', async () => {
  await cloud.restart({SETUP_CODE: SETUP_CODE = newCode()});
  const page = await device();
  try {
    assert.equal((await register(page, 'Portatile')).status, 200);
    assert.equal((await post(page, '/api/logout', {})).status, 200);
    assert.equal(await status(page, '/api/devices'), 401);
    const {body} = await post(page, '/api/login/options', {});
    assert.equal(body.userVerification, 'required');
    const response = await asserted(page, body);
    assert.equal((await post(page, '/api/login/verify', {response})).status, 200);
    assert.equal(await status(page, '/api/devices'), 200);
    assert.equal((await post(page, '/api/login/verify', {response})).status, 403);
  } finally {
    await page.context().close();
  }
});

test('una richiesta di un altro sito, senza intestazione o malformata è rifiutata', async () => {
  const page = await device();
  try {
    assert.equal((await post(page, '/api/login/options', {}, {})).status, 403);
    const other = await fetch(cloud.url + '/api/login/options', {method: 'POST', headers: {'X-Sleep-Guardian': '1', Origin: 'https://altro.example'}});
    assert.equal(other.status, 403);
    for (const body of [null, {}, {response: {id: 'x'}}])
      assert.equal((await post(page, '/api/login/verify', body)).status, 403, JSON.stringify(body));
    assert.equal((await post(page, '/api/register/verify', {code: SETUP_CODE, name: 'x'})).status, 403);
  } finally {
    await page.context().close();
  }
});

test('senza segreto la registrazione è chiusa', async () => {
  await cloud.restart({});
  const page = await device();
  try {
    for (const code of ['', undefined, 'corto']) assert.equal((await post(page, '/api/register/options', {code, name: 'x'})).status, 403);
  } finally {
    await page.context().close();
  }
});

// Un dispositivo sulla pagina del server, registrato dai suoi campi.
async function enter(name) {
  const page = await device('/');
  await page.fill('#code', SETUP_CODE);
  await page.fill('#name', name);
  await page.click('#register');
  return page;
}
const unlockWith = async (page, recovery) => {
  await page.fill('#remote-key', recovery);
  await page.click('#actions button:text("Apri")');
};
const nights = page => page.locator('#nights li').allTextContents();

test('la pagina sblocca il catalogo, e al server non arriva nulla in chiaro', async () => {
  await cloud.restart({SETUP_CODE: SETUP_CODE = newCode()});
  const {recovery} = await seed((name, bytes) => cloud.r2put(name, bytes));
  const page = await device('/'), seen = [], sent = [];
  // Solo le richieste finite: il corpo di una interrotta dal ricaricamento non arriverebbe mai.
  page.on('requestfinished', request => { if (request.url().includes('/api/')) seen.push(request.response().then(r => r.body()).then(String, () => '')); });
  page.on('request', request => sent.push(request.url() + (request.postData() ?? '')));
  try {
    await page.fill('#code', SETUP_CODE);
    await page.fill('#name', 'Portatile');
    await page.click('#register');
    await unlockWith(page, recovery.replace(/^./, c => c === 'A' ? 'B' : 'A'));
    await page.waitForFunction(() => /chiave/i.test(document.querySelector('#status').textContent) && /non/i.test(document.querySelector('#status').textContent));
    assert.deepEqual(await nights(page), []);
    assert.equal(await status(page, '/api/devices'), 200);
    await unlockWith(page, recovery);
    await page.waitForSelector('#nights li');
    assert.deepEqual(await nights(page), DATES);
    assert.equal(await status(page, '/api/archive/latest'), 200);
    for (const path of ['/api/archive/upload', '/api/archive/blocks/aa/' + 'b'.repeat(62), '/api/archive/revisions/' + 'c'.repeat(64)])
      assert.equal(await status(page, path), 404, path);

    // Ricaricata la pagina, la chiave è già sul dispositivo.
    await page.reload();
    await page.waitForSelector('#nights li');
    assert.equal(await page.locator('#remote-key').count(), 0);

    const wire = (await Promise.all(seen)).concat(sent).join('\n');
    assert.ok(seen.length > 5);
    for (const secret of [...DATES, TITLE, recovery]) assert.equal(wire.includes(secret), false, secret);
  } finally {
    await page.context().close();
  }
});

test('un dispositivo revocato non legge più, con la stessa passkey non rientra, gli altri sì', async () => {
  await cloud.restart({SETUP_CODE: SETUP_CODE = newCode()});
  const {recovery} = await seed((name, bytes) => cloud.r2put(name, bytes));
  const a = await enter('Vecchio');
  let b;
  try {
    await unlockWith(a, recovery);
    await a.waitForSelector('#nights li');
    await cloud.restart({SETUP_CODE: SETUP_CODE = newCode()});
    b = await enter('Nuovo');
    await unlockWith(b, recovery);
    await b.waitForSelector('#nights li');
    b.on('dialog', dialog => dialog.accept());
    const row = name => b.locator('#devices li', {hasText: name});
    await row('Vecchio').locator('button').click();
    await b.waitForFunction(() => /revocato/.test(document.querySelector('#devices').textContent));

    assert.equal(await status(a, '/api/archive/latest'), 401);
    await a.click('#refresh');
    await a.waitForSelector('#login:not([hidden])');
    assert.equal(await a.locator('#nights li, #devices li').count(), 0);
    await a.click('#sign-in');
    await a.waitForFunction(() => document.querySelector('#status').textContent === 'Accesso rifiutato.');
    assert.equal(await status(a, '/api/devices'), 401);

    await b.click('#refresh');
    assert.equal(await status(b, '/api/archive/latest'), 200);
    assert.equal(await row('Vecchio').locator('button').count(), 0);

    // Anche se stesso.
    await row('Nuovo').filter({hasText: 'questo dispositivo'}).locator('button').click();
    await b.waitForSelector('#login:not([hidden])');
    assert.equal(await b.locator('#nights li, #devices li').count(), 0);
    assert.equal(await status(b, '/api/archive/latest'), 401);
  } finally {
    await a.context().close();
    await b?.context().close();
  }
});

test('non si revoca senza sessione, né un dispositivo che non c\'è', async () => {
  await cloud.restart({SETUP_CODE: SETUP_CODE = newCode()});
  const page = await device();
  try {
    assert.equal((await post(page, '/api/devices/x/revoke', {})).status, 401);
    assert.equal((await register(page, 'Solo')).status, 200);
    assert.equal((await post(page, '/api/devices/x/revoke', {})).status, 404);
  } finally {
    await page.context().close();
  }
});

test('una sfida scaduta è rifiutata', async () => {
  await cloud.restart({SETUP_CODE: SETUP_CODE = newCode()});
  const page = await device();
  try {
    assert.equal((await register(page, 'Lento')).status, 200);
    const response = await asserted(page, (await post(page, '/api/login/options', {})).body);
    await cloud.sql('UPDATE challenges SET expires=1');
    assert.equal((await post(page, '/api/login/verify', {response})).status, 403);
  } finally {
    await page.context().close();
  }
});

test('una lettura ancora in corso non riscrive la pagina di chi è uscito', async () => {
  await cloud.restart({SETUP_CODE: SETUP_CODE = newCode()});
  const {recovery} = await seed((name, bytes) => cloud.r2put(name, bytes));
  const page = await enter('Lontano');
  try {
    await unlockWith(page, recovery);
    await page.waitForSelector('#nights li');
    for (const held of ['**/api/archive/blocks/**', '**/api/devices']) {
      let release, arrived;
      const waiting = new Promise(resolve => { arrived = resolve; }), gate = new Promise(resolve => { release = resolve; });
      // La risposta è quella data quando la sessione c'era ancora: arriva solo dopo l'uscita.
      await page.route(held, async route => { const response = await route.fetch(); arrived(); await gate; await route.fulfill({response}); });
      await page.click('#refresh');
      await waiting;
      await page.click('#logout');
      await page.waitForSelector('#login:not([hidden])');
      release();
      await page.waitForTimeout(1000);
      assert.equal(await page.locator('#nights li, #devices li').count(), 0, held);
      await page.unroute(held);
      await page.click('#sign-in');
      await page.waitForSelector('#nights li');
    }
  } finally {
    await page.context().close();
  }
});

test('se il server non risponde la pagina lo dice e lascia i comandi', async () => {
  const page = await device();
  try {
    for (const answer of [route => route.abort(), route => route.fulfill({status: 500})]) {
      await page.route('**/api/devices', answer);
      await page.goto(cloud.url + '/');
      await page.waitForSelector('#login:not([hidden])');
      await page.waitForFunction(() => document.querySelector('#status').textContent === 'Il server non risponde: riprova.');
      await page.unroute('**/api/devices');
    }
  } finally {
    await page.context().close();
  }
});

test('un rifiuto arrivato tardi non vale per chi è uscito o è già rientrato', async () => {
  await cloud.restart({SETUP_CODE: SETUP_CODE = newCode()});
  const {recovery} = await seed((name, bytes) => cloud.r2put(name, bytes));
  const page = await enter('Rientrato');
  try {
    await unlockWith(page, recovery);
    await page.waitForSelector('#nights li');
    for (const back of [false, true]) {
      let release, arrived, ask, answered, first = true;
      const promise = set => new Promise(resolve => set(resolve));
      const waiting = promise(r => { arrived = r; }), out = promise(r => { ask = r; }),
        refused = promise(r => { answered = r; }), gate = promise(r => { release = r; });
      // La richiesta parte verso il server solo dopo l'uscita, quindi riceve 401; la pagina lo vede più tardi ancora.
      await page.route('**/api/archive/blocks/**', async route => {
        if (!first) return route.continue();
        first = false;
        arrived();
        await out;
        const response = await route.fetch();
        answered(response.status());
        await gate;
        await route.fulfill({response});
      });
      await page.click('#refresh');
      await waiting;
      await page.click('#logout');
      await page.waitForSelector('#login:not([hidden])');
      ask();
      assert.equal(await refused, 401);
      if (back) {
        await page.click('#sign-in');
        await page.waitForSelector('#nights li');
      }
      release();
      await page.waitForTimeout(1000);
      assert.equal(await page.locator('#status').textContent(), '', `rientrato: ${back}`);
      assert.equal(await page.locator('#nights li').count(), back ? DATES.length : 0);
      await page.unroute('**/api/archive/blocks/**');
      if (!back) {
        await page.click('#sign-in');
        await page.waitForSelector('#nights li');
      }
    }
  } finally {
    await page.context().close();
  }
});

test('aggiornare mentre una revoca è in corso non ne fa perdere l\'esito', async () => {
  await cloud.restart({SETUP_CODE: SETUP_CODE = newCode()});
  const page = await enter('Attesa');
  try {
    await page.waitForSelector('#devices li');
    page.on('dialog', dialog => dialog.accept());
    let release, arrived;
    const waiting = new Promise(resolve => { arrived = resolve; }), gate = new Promise(resolve => { release = resolve; });
    await page.route('**/api/devices/*/revoke', async route => { arrived(); await gate; await route.fulfill({status: 500}); });
    await page.locator('#devices li', {hasText: 'questo dispositivo'}).locator('button').click();
    await waiting;
    const refreshed = page.waitForResponse('**/api/archive/archive.json');
    await page.click('#refresh');
    await refreshed;
    release();
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'Il server non risponde: riprova.', null, {timeout: 5000});
  } finally {
    await page.context().close();
  }
});

// Trattiene la prima risposta a un indirizzo, presa subito dal server, finché non si chiama release().
async function hold(page, url) {
  let release, arrived, first = true;
  const waiting = new Promise(resolve => { arrived = resolve; }), gate = new Promise(resolve => { release = resolve; });
  await page.route(url, async route => {
    if (!first) return route.continue();
    first = false;
    const response = await route.fetch();
    arrived();
    await gate;
    await route.fulfill({response});
  });
  return {waiting, release};
}

test('un elenco vecchio dei dispositivi non copre quello nuovo', async () => {
  await cloud.restart({SETUP_CODE: SETUP_CODE = newCode()});
  const page = await enter('Ordine');
  try {
    await page.waitForSelector('#devices li');
    await cloud.sql("INSERT INTO devices(id,public_key,counter,name,created) VALUES('smarrito',x'00',0,'Smarrito',1)");
    await page.click('#refresh');
    const row = page.locator('#devices li', {hasText: 'Smarrito'});
    await row.waitFor();
    page.on('dialog', dialog => dialog.accept());
    const old = await hold(page, '**/api/devices');
    await page.click('#refresh');
    await old.waiting;
    await row.locator('button').click();
    await row.filter({hasText: 'revocato'}).waitFor();
    old.release();
    await page.waitForTimeout(1000);
    assert.match(await row.textContent(), /revocato/);
    assert.equal(await row.locator('button').count(), 0);
  } finally {
    await page.context().close();
  }
});

test('il messaggio di una revoca fallita resta quando l\'aggiornamento finisce dopo', async () => {
  await cloud.restart({SETUP_CODE: SETUP_CODE = newCode()});
  const {recovery} = await seed((name, bytes) => cloud.r2put(name, bytes));
  const page = await enter('Avviso');
  try {
    await unlockWith(page, recovery);
    await page.waitForSelector('#nights li');
    assert.equal(await page.locator('#status').textContent(), '');
    page.on('dialog', dialog => dialog.accept());
    await page.route('**/api/devices/*/revoke', route => route.fulfill({status: 500}));
    const reading = await hold(page, '**/api/archive/blocks/**');
    await page.click('#refresh');
    await reading.waiting;
    await page.locator('#devices li', {hasText: 'questo dispositivo'}).locator('button').click();
    await page.waitForFunction(() => document.querySelector('#status').textContent !== '');
    reading.release();
    await page.waitForTimeout(1000);
    assert.equal(await page.locator('#status').textContent(), 'Il server non risponde: riprova.');
  } finally {
    await page.context().close();
  }
});

test('premere Apri due volte durante lo sblocco non lascia un errore falso', async () => {
  await cloud.restart({SETUP_CODE: SETUP_CODE = newCode()});
  const {recovery} = await seed((name, bytes) => cloud.r2put(name, bytes));
  const page = await enter('Impaziente');
  try {
    const reading = await hold(page, '**/api/archive/blocks/**');
    await unlockWith(page, recovery);
    await reading.waiting;
    const again = page.locator('#actions button:text("Apri")');
    if (await again.count()) await again.click();
    reading.release();
    await page.waitForSelector('#nights li');
    await page.waitForTimeout(500);
    assert.equal(await page.locator('#status').textContent(), '');
  } finally {
    await page.context().close();
  }
});
