// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {execFileSync} = require('node:child_process');

// data: pixel RGBA. Un canvas perso o troppo largo torna tutto dello stesso colore.
function isDrawn(data) {
  for (let i = 4; i < data.length; i++) if (data[i] !== data[i % 4]) return true;
  return false;
}

const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(p * values.length) - 1)];

// Un grafico resta segnato vuoto se lo è stato in almeno una ripetizione.
function mergeCharts(seen, now) {
  const all = new Map(seen.map(c => [c.grafico, c]));
  for (const c of now) {
    const old = all.get(c.grafico);
    all.set(c.grafico, old ? {...c, inizio: old.inizio && c.inizio, fine: old.fine && c.fine} : c);
  }
  return [...all.values()];
}

// Memoria residente, in byte, di server e browser: tutti i discendenti di questo processo.
function memory() {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,comm='], {encoding: 'utf8'}).trim().split('\n')
    .map(line => line.trim().split(/\s+/));
  const mine = new Set([String(process.pid)]);
  for (let added = true; added;) {
    added = false;
    for (const [pid, ppid] of rows) if (mine.has(ppid) && !mine.has(pid)) { mine.add(pid); added = true; }
  }
  const total = {server: 0, browser: 0};
  for (const [pid, , rss, ...comm] of rows) {
    if (!mine.has(pid) || pid === String(process.pid) || /\b(ps|caffeinate)$/.test(comm.join(' '))) continue;
    total[/python/i.test(comm.join(' ')) ? 'server' : 'browser'] += Number(rss) * 1024;
  }
  return total;
}

module.exports = {isDrawn, percentile, mergeCharts, memory};
