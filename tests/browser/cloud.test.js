// SPDX-License-Identifier: GPL-3.0-or-later
// Il server: passkey, catalogo cifrato e revoca (SG-33). Solo dati sintetici.
'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {randomBytes} = require('node:crypto');
const {startCloud} = require('./cloud-helpers.js');

const SETUP_CODE = randomBytes(24).toString('base64url');
let cloud;
before(async () => { cloud = await startCloud({SETUP_CODE}); });
after(async () => { await cloud?.stop(); });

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
