// SPDX-License-Identifier: GPL-3.0-or-later
// Il server: passkey, catalogo cifrato e revoca (SG-33). Solo dati sintetici.
'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {randomBytes} = require('node:crypto');
const {chromium} = require('playwright');
const {startCloud} = require('./cloud-helpers.js');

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
