// SPDX-License-Identifier: GPL-3.0-or-later
// Mesi di notti inventate da confrontare con le schermate (SG-64). Funzioni pure: stesso risultato a ogni esecuzione.
'use strict';
const {writeEDF, writeEVE} = require('./edf.js');
const {writePolar} = require('./polar.js');
const {writeRegular} = require('./sensor.js');
const {summaryFile, stamp} = require('./sample-night.js');
const {markers} = require('./media.js');
const {varied} = require('./waves.js');

const DAY = 86400000, DAYS = 120, LAST = Date.UTC(2026, 11, 25);
// Giorni contati a ritroso dall'ultimo.
const MISSING = [3, 9, 18, 26, 68, 82, 96, 110], EXCLUDED = [7, 61, 104], WORSE = [40, 53];
const TYPES = ['Obstructive apnea', 'Hypopnea', 'Central apnea', 'Hypopnea', 'Apnea'];
const BREATHS = 3600;
let breaths;

// Numero fra 0 e 1 fisso per la coppia.
function random(a, b = 0) {
  let x = Math.imul(a + 1, 2654435761) ^ Math.imul(b + 7, 1597334677);
  x = Math.imul(x ^ x >>> 15, 2246822519);
  return ((x ^ x >>> 13) >>> 0) / 2 ** 32;
}

const ago = key => (LAST - Date.parse(key)) / DAY;
const worseNight = key => ago(key) >= WORSE[0] && ago(key) <= WORSE[1];

// Tratti della notte sull'orologio del dispositivo, a minuti interi. seconds accorcia la notte.
function segments(key, seconds) {
  const n = ago(key), start = Date.parse(key) + 22 * 3600000 + Math.floor(random(n, 1) * 90 - 30) * 60000;
  const short = worseNight(key) ? 0.7 : 1;
  const total = seconds ?? 60 * Math.round((270 + random(n, 2) * 210) * short);
  if (n % 6 !== 2) return [{start, seconds: total}];
  const first = 60 * Math.round(total * 0.4 / 60);
  return [{start, seconds: first}, {start: start + (first + 900) * 1000, seconds: total - first}];
}

// Onda lenta intorno a base, diversa per notte e segnale.
const slow = (n, k, i, base, swing, period) =>
  base + swing * (random(n, k + 30) - 0.5 + Math.sin(2 * Math.PI * (i / period + random(n, k)))) + swing / 4 * Math.sin(i / 7 + k);

function therapy(kind, key, {start, seconds}) {
  const n = ago(key), bad = worseNight(key) ? 1 : 0, press = 7 + 2 * random(n, 3) + bad;
  const signal = (label, unit, rate, value) => ({label, unit, samples: rate * 60, values: Float64Array.from({length: seconds * rate}, (_, i) => value(i))});
  breaths ??= varied(BREATHS);
  const offset = Math.floor(random(n, 4) * breaths.length), depth = 0.8 + 0.4 * random(n, 5);
  const signals = kind === 'BRP'
    ? [signal('Flow.40ms', 'L/s', 25, i => depth * breaths[(offset + i) % breaths.length]),
      signal('Press.40ms', 'cmH2O', 25, i => press + 0.8 * Math.sign(breaths[(offset + i) % breaths.length]))]
    : [['MaskPress.2s', 'cmH2O', i => slow(n, 6, i, press + 0.2, 0.8, 900)],
      ['Press.2s', 'cmH2O', i => slow(n, 6, i, press, 0.8, 900)],
      ['EprPress.2s', 'cmH2O', i => slow(n, 6, i, press - 2, 0.8, 900)],
      ['Leak.2s', 'L/s', i => Math.max(0, slow(n, 7, i, 0.08 + 0.25 * bad, 0.1 + 0.15 * bad, 1300))],
      ['RespRate.2s', 'bpm', i => slow(n, 8, i, 15, 2, 600)],
      ['TidVol.2s', 'L', i => slow(n, 9, i, 0.48 * depth, 0.08, 500)],
      ['MinVent.2s', 'L/min', i => slow(n, 10, i, 7.2 * depth, 1.2, 700)],
      ['Snore.2s', '', i => Math.max(0, slow(n, 11, i, bad * 0.3, 0.4, 400))],
      ['FlowLim.2s', '', i => Math.max(0, slow(n, 12, i, 0.02 + 0.12 * bad, 0.1, 350))],
    ].map(([label, unit, value]) => signal(label, unit, 0.5, value));
  return writeEDF({start, recordSeconds: 60, signals});
}

// I file della scheda di una notte. Ogni notte ha il suo STR: uno solo avrebbe record anche per le notti mancanti.
function files(key, seconds) {
  const list = segments(key, seconds), folder = `DATALOG/${key.replaceAll('-', '')}`, n = ago(key), first = list[0].start;
  const out = list.flatMap(part => ['BRP', 'PLD'].map(kind => ({path: `${folder}/${stamp(part.start)}_${kind}.edf`, data: therapy(kind, key, part)})));
  const total = list.reduce((sum, part) => sum + part.seconds, 0);
  const perHour = worseNight(key) ? 9 + 5 * random(n, 13) : 1 + 3 * random(n, 13);
  const count = Math.max(4, Math.round(perHour * total / 3600));
  const events = Array.from({length: count}, (_, i) => {
    const part = list[i % list.length], duration = 10 + Math.floor(random(n, 100 + i) * 20);
    const at = Math.floor(random(n, 200 + i) * (part.seconds - duration));
    return {onset: (part.start - first) / 1000 + at, duration, text: TYPES[i % TYPES.length]};
  }).sort((a, b) => a.onset - b.onset);
  out.push({path: `${folder}/${stamp(first)}_EVE.edf`, data: writeEVE({start: first, events})});
  out.push({path: `STR(${key}).edf`, data: summaryFile(Date.parse(key) + DAY / 2, [total / 60])});
  return out;
}

const at = (key, seconds, part) => {
  const list = segments(key, seconds), total = list[0].seconds;
  return list[0].start + Math.round(total * part) * 1000;
};

function demoCard({nights = DAYS, seconds} = {}) {
  const all = Array.from({length: nights}, (_, i) => nights - 1 - i);
  const key = n => new Date(LAST - n * DAY).toISOString().slice(0, 10);
  const keys = all.filter(n => !MISSING.includes(n)).map(key);
  const excluded = EXCLUDED.filter(n => n < nights).reverse().map(key);
  const worse = all.filter(n => n >= WORSE[0] && n <= WORSE[1]).map(key);
  const note = (n, from, to, title, text, image) => ({night: key(n), start: at(key(n), seconds, from), end: at(key(n), seconds, to), title, text, ...(image && {image})});
  const notes = [
    note(0, 0.3, 0.3, 'Sveglia', 'Mi sono svegliato e ho bevuto.'),
    note(0, 0.5, 0.6, 'Maschera sistemata', 'Perdeva da un lato.'),
    note(0, 0.8, 0.8, 'Posizione', 'Sulla schiena.', markers()[0].media[0]),
    note(5, 0.2, 0.2, 'Cena tardi', 'Nota inventata.'),
    note(11, 0.1, 0.4, 'Raffreddore', 'Naso chiuso per tutta la sera.'),
  ].filter(x => keys.includes(x.night));
  return {keys, excluded, worse, notes, files: k => files(k, seconds)};
}

// La fascia Polar per tutta la notte, a frammenti di 5 minuti. 22:00 a Roma in dicembre sono le 21:00 UTC.
function demoBand(key, seconds) {
  const list = segments(key, seconds), last = list.at(-1), start = list[0].start;
  const fragmentSeconds = 300, fragments = Math.ceil((last.start + last.seconds * 1000 - start) / 1000 / fragmentSeconds);
  const hr = i => Math.round(slow(0, 20, i, 58, 6, 5400));
  return writePolar({night: 0, start: start - 3600000, fragments, fragmentSeconds, timeZone: 'Europe/Rome',
    hr, rr: i => Math.round(60000 / hr(i) + 40 * Math.sin(i / 4)), rmssd: f => Math.round(slow(0, 21, f, 35, 12, 18))});
}

// EMG del massetere a 100 Hz: fondo basso e una stretta di 3 s ogni 7 minuti.
function demoSensor(key, seconds) {
  const [first] = segments(key, seconds);
  return writeRegular({start: first.start - 3600000, seconds: first.seconds, rate: {num: 100, den: 1},
    value: i => Math.round((i % 42000 < 300 ? 900 : 60) * Math.sin(i / 3) * (0.5 + random(i)))});
}

module.exports = {demoCard, demoBand, demoSensor};
