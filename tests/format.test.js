// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test, before} = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

let fmt;
before(async () => { fmt = await import('../app/format.js'); });

test('number raggruppa le migliaia da 4 cifre e gestisce segni, decimali e non finiti', () => {
  assert.equal(fmt.number(1825), '1.825');
  assert.equal(fmt.number(-1100), '-1.100');
  assert.equal(fmt.number(9.3), '9,3');
  assert.equal(fmt.number(1234.567, 3), '1.234,567');
  assert.equal(fmt.number(0), '0');
  assert.equal(fmt.number(-0), '0');
  assert.equal(fmt.number(NaN), '-');
  assert.equal(fmt.number(Infinity), '-');
  assert.equal(fmt.number(null), '-');
  assert.equal(fmt.number(undefined), '-');
});

test('duration usa il formato breve senza min', () => {
  assert.equal(fmt.duration(7 + 2 / 60), '7 h 02');
  assert.equal(fmt.duration(6 + 54 / 60), '6 h 54');
  assert.equal(fmt.duration(0.067), '0 h 04');
  assert.equal(fmt.duration(0), '0 h 00');
});

test('dateTitle, dateLong e dateShort formattano in italiano UTC senza punto sul mese', () => {
  assert.equal(fmt.dateTitle('2026-12-25'), 'Venerdì 25 dicembre 2026');
  assert.equal(fmt.dateTitle('2026-01-01'), 'Giovedì 1 gennaio 2026');
  assert.equal(fmt.dateLong('2026-12-25'), '25 dicembre 2026');
  assert.equal(fmt.dateShort('2026-12-25'), '25 dic');
  assert.equal(fmt.dateShort('2026-12-25', true), '25 dic 2026');

  for (let month = 1; month <= 12; month++) {
    const key = `2026-${String(month).padStart(2, '0')}-05`;
    assert.equal(fmt.dateShort(key).includes('.'), false, `nessun punto su ${key}`);
  }

  for (const bad of ['non-valida', '2026-02-30', '2026-13-01', '']) {
    assert.equal(fmt.dateTitle(bad), bad);
    assert.equal(fmt.dateLong(bad), bad);
    assert.equal(fmt.dateShort(bad), bad);
    assert.equal(fmt.dateShort(bad, true), bad);
  }
});

test('le date restano uguali con un fuso orario occidentale o orientale', () => {
  const url = pathToFileURL(path.resolve(__dirname, '../app/format.js')).href;
  for (const tz of ['America/New_York', 'Asia/Tokyo']) {
    const out = execFileSync(process.execPath, [
      '--input-type=module',
      '-e',
      `import * as f from ${JSON.stringify(url)}; console.log(JSON.stringify([f.dateTitle('2026-12-25'), f.dateLong('2026-12-25'), f.dateShort('2026-12-25'), f.dateShort('2026-12-25', true)]));`
    ], {env: {...process.env, TZ: tz}, encoding: 'utf8'});
    assert.deepEqual(JSON.parse(out), [
      'Venerdì 25 dicembre 2026',
      '25 dicembre 2026',
      '25 dic',
      '25 dic 2026',
    ], `TZ=${tz}`);
  }
});

test('clockAxis adatta la precisione al passo dell\'asse e lascia invariata clock', () => {
  const base = Date.UTC(2026, 11, 20, 22, 0, 0);
  assert.equal(fmt.clockAxis(base, 3600000), '22:00');
  assert.equal(fmt.clockAxis(base + 30000, 3600000), '22:00:30');
  assert.equal(fmt.clockAxis(base, 15000), '22:00:00');
  assert.equal(fmt.clockAxis(base + 15000, 15000), '22:00:15');
  assert.equal(fmt.clockAxis(base + 500, 500), '22:00:00,500');
  assert.equal(fmt.clockAxis(base, 500), '22:00:00,000');

  assert.equal(fmt.clock(base), '22:00:00');
  assert.equal(fmt.clock(Date.UTC(2026, 11, 20, 22, 5, 3)), '22:05:03');
  assert.equal(fmt.clock(Date.UTC(2026, 11, 20, 22, 5, 3, 40), true), '22:05:03,040');
});

test('davanti a 8 e 11 la preposizione si apostrofa', () => {
  assert.equal(fmt.datePrep('del', '2026-12-08'), "dell'8 dicembre 2026");
  assert.equal(fmt.datePrep('dal', '2026-12-11'), "dall'11 dicembre 2026");
  assert.equal(fmt.datePrep('al', '2026-12-08'), "all'8 dicembre 2026");
  assert.equal(fmt.datePrep('del', '2026-12-18'), 'del 18 dicembre 2026');
  assert.equal(fmt.datePrep('al', '2026-12-01'), 'al 1 dicembre 2026');
});

test('i campi grezzi non perdono i decimali negli elenchi', async () => {
  const {rawRows} = await import('../app/settings.js');
  const text = values => JSON.stringify(rawRows({vendor: 'ResMed', summary: {X: values}}));
  assert.match(text([10.55, 1000.25, 0.5]), /10,55, 1\.000,25, 0,5/);
  assert.doesNotThrow(() => text(Array.from({length: 200}, () => 1.5)));
});

test('nightSummary dice orari, uso, tratti e sorgenti della notte', () => {
  const origin = Date.UTC(2026, 11, 25, 23, 12), end = Date.UTC(2026, 11, 26, 6, 29, 40);
  const night = {usage: 7 + 2 / 60, origin, end, intervals: [[0, 1], [2, 3]], polar: [], sensors: []};
  const of = change => fmt.nightSummary({...night, ...change});
  assert.equal(of({}), 'Dalle 23:12 alle 06:29, 7 h 02 di uso in due tratti. Dati: PAP.');
  assert.equal(of({intervals: [[0, 1]]}), 'Dalle 23:12 alle 06:29, 7 h 02 di uso in un tratto. Dati: PAP.');
  assert.equal(of({intervals: Array(10).fill([0, 1])}), 'Dalle 23:12 alle 06:29, 7 h 02 di uso in 10 tratti. Dati: PAP.');
  assert.equal(of({intervals: [], origin: null, end: null}), '7 h 02 di uso. Dati: PAP.');
  assert.equal(of({estimated: true}), 'Dalle 23:12 alle 06:29, 7 h 02 registrate, riepilogo assente in due tratti. Dati: PAP.');
  assert.equal(of({polar: [{}], sensors: [{}]}), 'Dalle 23:12 alle 06:29, 7 h 02 di uso in due tratti. Dati: PAP, Polar, sensori.');
});

test('una nota e un evento si descrivono con ora e natura', () => {
  const at = Date.UTC(2026, 11, 20, 23);
  assert.equal(fmt.noteTip({start: at, end: at, title: '', text: '', media: []}), '23:00:00 · testo');
  assert.equal(fmt.noteTip({start: at, end: at + 60000, title: 'Tosse', text: 'x', media: [{type: 'audio/wav'}, {type: 'image/jpeg'}]}), '23:00:00 - 23:01:00 · testo, audio, foto · Tosse');
  assert.equal(fmt.eventTip({time: at, text: 'Central apnea', duration: 24}), '23:00:00 · Apnea centrale · 24 s');
  assert.equal(fmt.eventTip({time: at, text: 'Large leak', duration: 0}), '23:00:00 · Perdita elevata');
  assert.equal(fmt.eventTip({time: at, type: 'marcatore'}), '23:00:00 · Marcatore');
  assert.equal(fmt.eventTip({time: at, type: 'wifi_spento', end: at + 30000}), '23:00:00 · Wi-Fi spento · 30 s');
  // Le note di EMGPAP: nome, durata e testo.
  assert.equal(fmt.eventTip({time: at, type: 'nota', end: at + 20000, value: 'Sveglio; bevo acqua'}), '23:00:00 · Nota · 20 s · Sveglio; bevo acqua');
  assert.equal(fmt.eventTip({time: at, type: 'contrazione', value: ''}), '23:00:00 · Contrazione');
  assert.equal(fmt.eventTip({time: at, type: 'difetto'}), '23:00:00 · Difetto');
  // I tre tipi di contrazione che EMGPAP scrive, secondo la durata.
  assert.deepEqual(['punta', 'breve', 'lunga'].map(type => fmt.eventTip({time: at, type})),
    ['23:00:00 · Contrazione punta', '23:00:00 · Contrazione breve', '23:00:00 · Contrazione lunga']);
  // Un valore solo numerico, come nel CSV del logger, non si legge come testo.
  assert.equal(fmt.eventTip({time: at, type: 'marcatore', value: '1766268000000'}), '23:00:00 · Marcatore');
});
