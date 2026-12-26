// SPDX-License-Identifier: GPL-3.0-or-later
// Il confronto privato con la v1 (SG-31): trova le differenze e non ne mostra il contenuto a schermo.
'use strict';
const {test, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {extractV1} = require('../tools/v1.js');
const {compareFolder, summary, loadEngine, loadV1} = require('../tools/private-compare.js');
const {sampleNight} = require('./synthetic/sample-night.js');
const {philipsCard, later, events} = require('./synthetic/philips-card.js');
const {writeEVE} = require('./synthetic/edf.js');
const {writePolar} = require('./synthetic/polar.js');
const {start} = require('./synthetic/philips.js');

const dir = extractV1(['web']), temp = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-private-'));
after(() => { for (const d of [dir, temp]) fs.rmSync(d, {recursive: true, force: true}); });
const v1 = loadV1(dir), engine = loadEngine();

const bufferOf = data => new Uint8Array(data).slice().buffer;
const asFiles = list => list.map(({path, data}) => ({path, read: async () => bufferOf(data)}));
const card = options => sampleNight(options).filter(f => !f.path.startsWith('polar/'));
const polar = change => sampleNight().filter(f => f.path.startsWith('polar/')).map(f => new File([change?.(f) || f.data], path.basename(f.path)));
const run = (files, more = {}) => compareFolder({files: asFiles(files), v1, engine, ...more});

test('notte campione: tutto confrontato, nessuna differenza', async () => {
  const result = await run(card(), {recordings: [polar()]});
  assert.deepEqual(result.found, []);
  assert.deepEqual(result.expected, {});
  assert.equal(result.nights, 2);
  // 11 file; la prima notte è il solo riepilogo, senza flusso.
  assert.deepEqual(result.compared, {file: 11, notti: 2, segnali: 1, eventi: 1, statistiche: 1, glasgow: 1, 'medie mobili': 8, polar: 1});
});

test('un campione spostato: notte, segnale e posizione', async () => {
  const wrong = {...engine, night(key, files) {
    const night = engine.night(key, files), flow = night?.channels['Flow.40ms'];
    if (flow) { flow.segments[0] = {...flow.segments[0], values: flow.segments[0].values.slice()}; flow.segments[0].values[7] += 0.1; }
    return night;
  }};
  const {found} = await run(card(), {engine: wrong}), signals = found.filter(f => f.area === 'segnali');
  assert.equal(signals.length, 1);
  assert.equal(signals[0].night, '2026-12-20');
  assert.match(signals[0].text, /^channels\.Flow\.40ms\.segments\[0\]\.values\[7\]/);
});

test('una notte o un conteggio che cambiano si vedono', async () => {
  const missing = await run(card(), {engine: {...engine, night: (key, files) => key === '2026-12-19' ? null : engine.night(key, files)}});
  assert.deepEqual(missing.found.filter(f => f.area === 'notti'), [{area: 'notti', night: '2026-12-19', text: 'manca nel motore'}]);
  // La notte che il motore non vede proprio arriva dall'elenco della v1.
  const blind = await run(card(), {engine: {...engine, keys: p => engine.keys(p).filter(k => k !== '2026-12-19')}});
  assert.equal(blind.nights, 2);
  assert.ok(blind.found.some(f => f.area === 'notti' && f.night === '2026-12-19'));
  const counted = await run(card(), {engine: {...engine, count: () => ({apnea: 3, hypopnea: 6})}});
  assert.ok(counted.found.some(f => f.area === 'eventi' && /conteggio\.apnea: v1 4, motore 3/.test(f.text)));
});

test('file illeggibile: si prosegue; se lo rifiuta una sola versione è una differenza', async () => {
  const files = card().map(f => /_SAD/.test(f.path) && f.path.includes('220000') ? {...f, data: Buffer.from(f.data).subarray(0, 5000)} : f);
  const result = await run(files);
  assert.equal(result.unreadable, 1);
  assert.deepEqual(result.found, []);
  assert.equal(result.nights, 2);
  const picky = await run(card(), {engine: {...engine, read(name, bytes) { if (/EVE/.test(name)) throw Error('no'); return engine.read(name, bytes); }}});
  assert.equal(picky.found.filter(f => f.area === 'file').length, 1);
});

test('Philips e DreamStation 2: uguali, senza Glasgow', async () => {
  for (const ds2 of [false, true]) {
    const result = await run(philipsCard({ds2}));
    assert.deepEqual(result.found, []);
    assert.equal(result.nights, 1);
    assert.equal(result.compared.glasgow, undefined);
  }
});

test('differenze già decise: contate a parte', async () => {
  const loose = polar(f => f.path.endsWith('_hr.csv') && Buffer.from(f.data).toString().replace(/true/, 'false'));
  const result = await run(card(), {recordings: [loose]});
  assert.equal(result.broken, 0);
  assert.deepEqual(result.found, []);
  assert.deepEqual(Object.values(result.expected), [1]);
  // Eventi di una sessione di cui manca il riepilogo, cinque secondi dopo quelli buoni.
  const orphan = await run(philipsCard({more: [['0000002B', '002', events({id: later.id, start: start + 5})]]}));
  assert.deepEqual(orphan.found, []);
  assert.deepEqual(orphan.expected, {'sessione Philips senza riepilogo (SG-17)': 1});
});

test('una notte con zero eventi non è una notte senza eventi noti', async () => {
  const quiet = card().map(f => /_EVE/.test(f.path) ? {...f, data: writeEVE({start: Date.UTC(2026, 11, 20, 22), events: [{onset: 0, duration: 0, text: 'Recording starts'}]})} : f);
  const seen = [], spy = lib => ({...lib, count: (night, files) => { const value = lib.count(night, files); if (night.key === '2026-12-20') seen.push(value); return value; }});
  assert.deepEqual((await run(quiet, {v1: spy(v1), engine: spy(engine)})).found, []);
  assert.deepEqual(seen, [{apnea: 0, hypopnea: 0}, {apnea: 0, hypopnea: 0}]);
  const wrong = await run(quiet, {engine: {...engine, count: (night, files) => night.events.length ? engine.count(night, files) : null}});
  assert.equal(wrong.found.filter(f => f.area === 'eventi').length, 1);
});

test('le differenze decise non coprono un difetto della stessa forma', async () => {
  const quality = {...engine, async polar(files) { const read = await engine.polar(files); for (const s of read.channels.hr.segments) s.quality.fill(0); return read; }};
  const clock = {...engine, async polar() { throw Error('Polar timeline is not monotonic on the PAP clock'); }};
  const change = {at: 0, before: '+05:00', after: '+06:00', choice: null, zone: 'Europe/Rome'};
  const invented = {...engine, async polar(files) { const read = await engine.polar(files); return {...read, info: {...read.info, start: read.info.start + 1, change}, plain: read.info}; }};
  for (const wrong of [quality, clock, invented]) {
    const result = await run(card(), {engine: wrong, recordings: [polar()]});
    assert.ok(result.found.some(f => f.area === 'polar'));
    assert.deepEqual(result.expected, {});
  }
});

const recording = options => writePolar({night: 0, fragments: 1, fragmentSeconds: 60, timeZone: 'Europe/Rome', ...options}).map(f => new File([f.data], path.basename(f.path)));
test('cambio d\'ora: vicino nessuna differenza, ora ripetuta tra due file contata a parte', async () => {
  const near = [Date.UTC(2026, 2, 29, 6), Date.UTC(2026, 9, 25, 6)].map(start => recording({start}));
  near.push(recording({start: Date.UTC(2026, 2, 29, 0, 59), fragments: 2}));
  const result = await run(card(), {recordings: near});
  assert.deepEqual(result.found, []);
  assert.equal(result.compared.polar, 3);
  assert.deepEqual(Object.values(result.expected), [3]);
  const blind = {...engine, async polar(files) { const {plain, ...read} = await engine.polar(files); return {...read, info: plain}; }};
  assert.equal((await run(card(), {engine: blind, recordings: near.slice(0, 1)})).found.length, 1);
  const repeated = await run(card(), {recordings: [recording({start: Date.UTC(2026, 9, 25, 0, 59), fragments: 2}), polar()]});
  await assert.rejects(run(card(), {recordings: [recording({start: Date.UTC(2026, 9, 25, 0, 59), fragments: 2})]}), {code: 'NOTHING_TO_COMPARE'});
  assert.deepEqual(repeated.found, []);
  assert.equal(repeated.compared.polar, 1);
  assert.deepEqual(Object.values(repeated.expected), [1]);
});

test('confronto vuoto: rifiuto invece di "nessuna differenza"', async () => {
  await assert.rejects(run(card().filter(f => f.path === 'STR.edf')), {code: 'NOTHING_TO_COMPARE'});
  await assert.rejects(run(card(), {recordings: [polar().filter(f => !f.name.endsWith('_ecg.csv'))]}), {code: 'NOTHING_TO_COMPARE'});
});

test('niente da confrontare: rifiuto', async () => {
  await assert.rejects(run([{path: 'foto.jpg', data: Buffer.of(1)}]), {code: 'NOTHING_TO_COMPARE'});
});

test('il riassunto non riporta date, percorsi o valori', () => {
  const text = summary({nights: 1, files: 1, unreadable: 0, empty: 0, recordings: 0, broken: 0, compared: {segnali: 1}, expected: {},
    found: [{area: 'segnali', night: '2026-12-20', text: 'segreto 42.5'}, {area: 'file', night: null, text: 'DATALOG/20261220/a.edf'}]});
  assert.doesNotMatch(text, /2026|segreto|42\.5|DATALOG|\.edf/);
  assert.match(text, /segnali: 1 confronti, 1 differenze in 1 notti/);
});

const write = (name, files) => {
  for (const f of files) { const to = path.join(temp, name, f.path); fs.mkdirSync(path.dirname(to), {recursive: true}); fs.writeFileSync(to, f.data); }
  return path.join(temp, name);
};
const command = (...args) => spawnSync(process.execPath, [path.resolve(__dirname, '../tools/private-compare.js'), ...args], {encoding: 'utf8'});
const listing = folder => fs.readdirSync(folder, {recursive: true}).sort().map(n => { const s = fs.statSync(path.join(folder, n)); return [n, s.size, s.mtimeMs]; });

test('comando: codici, dettaglio privato e dati intatti', () => {
  const sample = sampleNight(), sd = write('sd', card()), band = write('band', sample.filter(f => f.path.startsWith('polar/')));
  const before = listing(sd), report = path.join(temp, 'esito.txt'), good = command('--sd', sd, '--polar', band, '--report', report);
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /Registrazioni Polar: 1, illeggibili 0\.[^]*Nessuna differenza da spiegare/);
  assert.equal(fs.statSync(report).mode & 0o777, 0o600);
  assert.deepEqual(listing(sd), before);

  // Mai sopra un file esistente, né nella repository, nei dati o senza --report.
  fs.writeFileSync(report, 'mio');
  assert.equal(command('--sd', sd, '--report', report).status, 2);
  assert.equal(fs.readFileSync(report, 'utf8'), 'mio');
  for (const bad of [path.resolve(__dirname, '../esito-privato.txt'), path.join(sd, 'esito.txt')]) {
    assert.equal(command('--sd', sd, '--report', bad).status, 2);
    assert.equal(fs.existsSync(bad), false);
  }
  assert.equal(command('--sd', sd).status, 2);
  const linked = write('collegata', card().filter(f => f.path === 'STR.edf'));
  fs.symlinkSync(path.join(sd, 'DATALOG'), path.join(linked, 'DATALOG'));
  assert.match(command('--sd', linked, '--report', path.join(temp, 'collegata.txt')).stderr, /collegamenti simbolici/);
  const nothing = command('--sd', write('vuota', [{path: 'a.jpg', data: 'x'}]), '--report', path.join(temp, 'vuota.txt'));
  assert.equal(nothing.status, 2);
  assert.match(nothing.stderr, /Nessuna notte con segnali leggibili/);
});

test('comando con differenze: a schermo solo conteggi, nel dettaglio la notte', () => {
  // Un file che si trova ma non si apre: vale per entrambe le versioni, ma va spiegato.
  const sd = write('chiusa', card()), locked = path.join(sd, 'DATALOG/20261220/20261220_220000_SAD.edf');
  const preload = path.join(temp, 'rotto.js');
  fs.writeFileSync(preload, `const fs=require('node:fs'),read=fs.promises.readFile;fs.promises.readFile=(p,...a)=>p===${JSON.stringify(fs.realpathSync(locked))}?Promise.reject(Error('EIO '+p)):read(p,...a);`);
  const report = path.join(temp, 'chiusa.txt');
  const result = spawnSync(process.execPath, ['-r', preload, path.resolve(__dirname, '../tools/private-compare.js'), '--sd', sd, '--report', report], {encoding: 'utf8'});
  assert.equal(result.status, 1, result.stderr);
  const screen = result.stdout + result.stderr;
  assert.doesNotMatch(screen, /2026|DATALOG|SAD/);
  assert.equal(screen.includes(temp), false);
  assert.match(fs.readFileSync(report, 'utf8'), /DATALOG\/20261220\/20261220_220000_SAD\.edf/);
});
