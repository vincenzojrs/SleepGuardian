// SPDX-License-Identifier: GPL-3.0-or-later
// Riproduzione su WebKit/Chromium della migrazione dalla v1 con archivio grande (Issue #104).
// Uso: node tools/repro-104.js <cartella-tmp> [--gb=3] [--nights=N] [--media-mb=N] [--polar=N] [--browser=webkit|chromium]
import {execFileSync, spawn} from 'node:child_process';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {writeLargeV1} from '../tests/synthetic/v1-large.js';

const require = createRequire(import.meta.url);
const {startServer} = require('../tests/server-helpers.js');
const {emptyOutside} = require('./generate.js');

const mb = bytes => (bytes / 1048576).toFixed(1);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function parseArgs(argv) {
  const flags = {gb: 3, mediaMb: 64, polar: 4, browser: 'webkit', timeoutMin: 30};
  let dir = null;
  for (const arg of argv) {
    if (!arg.startsWith('--')) {
      if (dir) throw Error('Troppi argomenti posizionali.');
      dir = arg;
      continue;
    }
    const [rawKey, rawVal] = arg.slice(2).split('=');
    const val = rawVal ?? '';
    if (rawKey === 'gb') flags.gb = Number(val);
    else if (rawKey === 'nights') flags.nights = Number(val);
    else if (rawKey === 'media-mb') flags.mediaMb = Number(val);
    else if (rawKey === 'polar') flags.polar = Number(val);
    else if (rawKey === 'browser') flags.browser = val;
    else if (rawKey === 'timeout-min') flags.timeoutMin = Number(val);
    else throw Error(`Opzione sconosciuta: ${arg}`);
  }
  if (!dir) throw Error('Uso: node tools/repro-104.js <cartella-tmp> [--gb=3] [--nights=N] [--media-mb=N] [--polar=N] [--browser=webkit|chromium]');
  if (!['webkit', 'chromium'].includes(flags.browser)) throw Error(`Browser non supportato: ${flags.browser}`);
  return {dir, flags};
}

function psRows() {
  return execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,comm='], {encoding: 'utf8'}).trim().split('\n')
    .filter(Boolean).map(line => line.trim().split(/\s+/));
}

function sampleMemory(beforePids) {
  const rows = psRows();
  const mine = new Set([String(process.pid)]);
  for (let added = true; added;) {
    added = false;
    for (const [pid, ppid] of rows) if (mine.has(ppid) && !mine.has(pid)) { mine.add(pid); added = true; }
  }
  let server = 0, browser = 0;
  for (const [pid, , rss, ...rest] of rows) {
    const comm = rest.join(' ');
    const isWebKitXpc = !beforePids.has(pid) && /ms-playwright\/webkit-.*com\.apple\.WebKit\./.test(comm);
    if ((!mine.has(pid) && !isWebKitXpc) || pid === String(process.pid) || /\b(ps|caffeinate)$/.test(comm)) continue;
    const bytes = Number(rss) * 1024;
    if (/python/i.test(comm)) server += bytes;
    else browser += bytes;
  }
  return {server, browser, total: server + browser};
}

async function main() {
  const {dir, flags} = parseArgs(process.argv.slice(2));
  const out = emptyOutside(dir);
  if (process.platform === 'darwin')
    spawn('caffeinate', ['-dis', '-w', String(process.pid)], {stdio: 'ignore'}).unref();

  const nights = flags.nights ?? Math.max(1, Math.round(flags.gb * 120));
  const v1Dir = path.join(out, 'v1');
  const archiveDir = path.join(out, 'archivio');
  const profileDir = path.join(out, 'profilo');
  fs.mkdirSync(archiveDir, {recursive: true});
  fs.mkdirSync(profileDir, {recursive: true});

  const genStart = Date.now();
  const generated = await writeLargeV1(v1Dir, {
    nights,
    polarNights: Math.min(flags.polar, nights),
    mediaBytes: flags.mediaMb * 1048576,
  });
  const genSec = ((Date.now() - genStart) / 1000).toFixed(1);
  console.log(`Archivio v1 generato in ${genSec} s: ${generated.nights} notti, ${generated.files} file, ${mb(generated.bytes)} MB.`);

  const playwright = require('playwright');
  const engine = playwright[flags.browser];
  const peak = {server: 0, browser: 0, total: 0};
  const errors = [];
  let crashed = false, phase = 'avvio', outcome = 'in corso';
  let context, server, sampler;
  const runStart = Date.now();

  try {
    const beforePids = new Set(psRows().map(([pid]) => pid));
    server = await startServer({dir: archiveDir});
    context = await engine.launchPersistentContext(profileDir);
    const page = context.pages()[0] || await context.newPage();
    page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
    page.on('crash', () => { crashed = true; errors.push('crash: processo della pagina terminato'); });
    page.on('console', msg => { if (msg.type() === 'error') errors.push(`console: ${msg.text()}`); });

    sampler = setInterval(() => {
      try {
        const now = sampleMemory(beforePids);
        for (const k of Object.keys(peak)) peak[k] = Math.max(peak[k], now[k]);
      } catch {}
    }, 250);

    await page.goto(server.origin + '/app/index.html#impostazioni');
    await page.locator('#migrate').waitFor();
    phase = 'selezione cartella';
    await page.locator('#migrate-folder').setInputFiles(v1Dir);

    const deadline = Date.now() + flags.timeoutMin * 60000;
    let confirmed = false;
    while (Date.now() < deadline) {
      if (crashed) { outcome = 'crash'; break; }
      const state = await page.evaluate(() => ({
        status: document.getElementById('status')?.textContent ?? '',
        migrateStatus: document.getElementById('migrate-status')?.textContent ?? '',
        confirm: [...document.querySelectorAll('#migrate-actions button')].some(b => /Conferma la migrazione/.test(b.textContent)),
        folderDisabled: document.getElementById('migrate-folder')?.disabled ?? false,
      })).catch(() => null);

      if (!state) {
        if (crashed) { outcome = 'crash'; break; }
        await sleep(250);
        continue;
      }
      if (state.migrateStatus) phase = state.migrateStatus;
      if (/Migrazione completata\./.test(state.status)) {
        outcome = 'completata';
        phase = state.status;
        break;
      }
      if (state.confirm && !confirmed) {
        confirmed = true;
        phase = 'conferma migrazione';
        await page.getByRole('button', {name: 'Conferma la migrazione'}).click();
      } else if (!state.folderDisabled && state.migrateStatus && !state.confirm && !/Tieni aperta la pagina/.test(state.migrateStatus)) {
        outcome = 'errore';
        break;
      }
      await sleep(250);
    }
    if (outcome === 'in corso') outcome = 'timeout';
  } catch (err) {
    outcome = crashed ? 'crash' : 'errore';
    errors.push(err.message);
  } finally {
    if (sampler) clearInterval(sampler);
    await context?.close().catch(() => {});
    await server?.stop().catch(() => {});
  }

  const elapsedSec = ((Date.now() - runStart) / 1000).toFixed(1);
  console.log('\n--- Riepilogo riproduzione #104 ---');
  console.log(`Browser: ${flags.browser}`);
  console.log(`Archivio: ${generated.nights} notti, ${mb(generated.bytes)} MB`);
  console.log(`Fase raggiunta: ${phase}`);
  console.log(`Esito: ${outcome}`);
  console.log(`Tempo migrazione: ${elapsedSec} s`);
  console.log(`Picco RSS browser: ${mb(peak.browser)} MB`);
  console.log(`Picco RSS server: ${mb(peak.server)} MB`);
  console.log(`Picco RSS totale: ${mb(peak.total)} MB`);
  if (errors.length) console.log(`Errori (${errors.length}):\n- ${errors.join('\n- ')}`);
  if (outcome !== 'completata') process.exitCode = 1;
}

main().catch(err => {
  console.error(err.message);
  process.exitCode = 1;
});
