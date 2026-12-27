// SPDX-License-Identifier: GPL-3.0-or-later
// Il server di prova: wrangler dev con D1 e R2 simulati in una cartella temporanea.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {wrangler, wranglerAsync} = require('../../tools/wrangler.js');
const {build} = require('../../tools/cloud-build.js');

const freePort = () => new Promise((resolve, reject) => {
  const server = net.createServer().on('error', reject).listen(0, () => {
    const {port} = server.address();
    server.close(() => resolve(port));
  });
});

// env: variabili del Worker (SETUP_CODE). Torna l'indirizzo, stop() e r2put(percorso, byte).
async function startCloud(env = {}) {
  build();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-cloud-'));
  const port = await freePort(), url = `http://localhost:${port}`;
  await wranglerAsync(['d1', 'execute', 'DB', '--local', '--persist-to', dir, '--file', 'schema.sql']);
  let server;
  const start = async env => { server = await serve(dir, port, {ORIGIN: url, RP_ID: 'localhost', ...env}); };
  const remove = () => fs.rmSync(dir, {recursive: true, force: true, maxRetries: 5});
  try { await start(env); } catch (error) { remove(); throw error; }
  return {url,
    async stop() { await server(); remove(); },
    // Come il proprietario che cambia il segreto: stessi dati, variabili nuove.
    async restart(env) { await server(); await start(env); },
    async sql(command) { await wranglerAsync(['d1', 'execute', 'DB', '--local', '--persist-to', dir, '--command', command]); },
    async r2put(name, bytes) {
      const file = path.join(dir, 'upload');
      fs.writeFileSync(file, bytes);
      await wranglerAsync(['r2', 'object', 'put', 'sleep-guardian/' + name, '--file', file, '--local', '--persist-to', dir]);
    }};
}

// Avvia wrangler dev e torna come fermarlo.
async function serve(dir, port, env) {
  const vars = Object.entries(env).flatMap(([name, value]) => ['--var', `${name}:${value}`]);
  const {args, options} = wrangler(['dev', '--port', String(port), '--persist-to', dir, '--inspector-port', '0', ...vars]);
  const child = spawn(process.execPath, args, {...options, detached: true});
  let output = '';
  const exited = new Promise(resolve => child.on('exit', resolve));
  const stop = async () => {
    if (child.exitCode === null) process.kill(-child.pid, 'SIGTERM');
    await exited;
  };
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('wrangler dev non è partito:\n' + output)), 60000);
      const read = data => { output += data; if (output.includes('Ready on')) { clearTimeout(timer); resolve(); } };
      child.stdout.on('data', read);
      child.stderr.on('data', read);
      child.on('exit', () => { clearTimeout(timer); reject(Error('wrangler dev si è chiuso:\n' + output)); });
    });
  } catch (error) { await stop(); throw error; }
  return stop;
}

module.exports = {startCloud};
