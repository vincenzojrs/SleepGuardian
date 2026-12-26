// SPDX-License-Identifier: GPL-3.0-or-later
// Confronta v1 e motore nuovo su una copia privata dei dati (SG-31): node tools/private-compare.js --sd <cartella> [--polar <cartella>]... --report <file>
// A schermo solo conteggi. Date, percorsi e valori stanno nel file di dettaglio, che resta sul computer.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {parseArgs} = require('node:util');
const {differences} = require('./compare.js');
const {extractV1} = require('./v1.js');

const root = path.resolve(__dirname, '..');
const DAYS = [1, 3, 7, 14];
const ZEROS = /^(RespRate|TidVol|MinVent)/;
const NO_CONTACT = 'fascia senza contatto (SG-08)', REPEATED = 'ora ripetuta tra due file Polar (SG-08)', NO_SUMMARY = 'sessione Philips senza riepilogo (SG-17)';
const problem = (code, message) => Object.assign(Error(message), {code});

// Le due versioni con la stessa forma. count(night, files): apnee e ipopnee, null se non si sanno.
function side({core, philips, decrypt, stats, episodes, glasgow, movingMean, polar, count, one}) {
  const encrypted = name => /\.b0[125]$/i.test(name);
  return {
    accepts: file => !philips.ignored(file) && (/\.edf$/i.test(file) || philips.isData(path.posix.basename(file))),
    async read(name, bytes) {
      if (!philips.isData(name)) return core.readEDF(bytes, name);
      return philips.parse(encrypted(name) ? await decrypt(bytes) : bytes, name);
    },
    // Le notti che un file tocca, secondo questa versione.
    keys: parsed => core.buildNights([{imported: 0, parsed}]).nights.map(n => n.key),
    night: one, count, stats, episodes, glasgow, movingMean, polar,
  };
}

function loadEngine() {
  const core = {...require('../engine/edf.js'), ...require('../engine/nights.js')}, stats = require('../engine/stats.js');
  const catalog = require('../engine/catalog.js'), Polar = require('../engine/polar.js');
  return side({core, philips: require('../engine/philips.js'), decrypt: require('../engine/dreamstation2.js').createDecoder().decrypt,
    stats: stats.stats, episodes: stats.episodes, movingMean: stats.movingMean, glasgow: require('../engine/glasgow.js').analyzeChannel,
    one: catalog.buildNight, count: catalog.eventCounts,
    async polar(files) {
      const {session, info, blobs} = await Polar.prepare(files);
      // Il cambio d'ora è un'informazione in più della 2.0.
      const {change, ...shared} = info;
      return {session, info: shared, channels: await Polar.channels({blobs, zone: info.zone})};
    }});
}

function loadV1(dir) {
  const load = name => require(path.join(dir, 'web', name)), core = load('core.js'), Glasgow = load('glasgow.js'), Polar = load('polar.js');
  const line = fs.readFileSync(path.join(dir, 'web/app.js'), 'utf8').split('\n').find(l => l.startsWith('function count('));
  if (!line) throw problem('V1', 'La v1 non ha il conteggio degli eventi atteso.');
  const counter = new vm.Script(line + ';({apnea: count(night, "apnea"), hypopnea: count(night, "hypopnea")})');
  return side({core, philips: load('philips.js'), decrypt: load('dreamstation2.js').createDecoder().decrypt,
    stats: core.stats, episodes: core.episodes, movingMean: Glasgow.movingMean, glasgow: Glasgow.analyzeChannel,
    one: (key, files) => core.buildNights(files).nights.find(n => n.key === key) ?? null,
    count(night, files) {
      const {apnea, hypopnea} = counter.runInNewContext({night, files, nightKey: core.nightKey});
      return apnea === null ? null : {apnea, hypopnea};
    },
    async polar(files) {
      const {session, info, blobs} = await Polar.prepare(files, load('import-files.js').zipEntries);
      return {session, info, channels: await Polar.channels({blobs, zone: info.zone})};
    }});
}

// Esegue lo stesso passo nelle due versioni: {value} oppure {error}.
const attempt = async run => { try { return {value: await run()}; } catch (error) { return {error}; } };
const both = async run => ({now: await attempt(() => run('engine')), old: await attempt(() => run('v1'))});

// files: [{path, read(): Promise<ArrayBuffer>}] della scheda; recordings: un elenco di File per ogni registrazione Polar.
async function compareFolder({files, recordings = [], v1, engine, onProgress = () => {}}) {
  const sides = {v1, engine}, compared = {}, found = [], expected = {};
  const add = (area, night, text) => found.push({area, night, text});
  const known = name => { expected[name] = (expected[name] ?? 0) + 1; };
  const tally = area => { compared[area] = (compared[area] ?? 0) + 1; };
  function same(area, night, actual, wanted, what = '') {
    const lines = differences(actual, wanted, what);
    // Il comparatore dà il nome; l'ultima parola resta a deepStrictEqual.
    if (!lines.length) try { assert.deepStrictEqual(actual, wanted); } catch (error) { lines.push(error.message); }
    for (const text of lines) add(area, night, text);
  }

  // Primo giro: chi legge cosa, e quali notti tocca. In memoria restano solo i riepiloghi STR.
  const usable = [];
  let unreadable = 0, empty = 0, seen = 0;
  for (const [i, file] of [...files].sort((a, b) => a.path < b.path ? -1 : 1).entries()) {
    onProgress('file', i + 1, files.length);
    const accepted = {v1: v1.accepts(file.path), engine: engine.accepts(file.path)};
    if (!accepted.v1 && !accepted.engine) continue;
    seen++;
    if (accepted.v1 !== accepted.engine) { add('file', null, `${file.path}: riconosciuto solo ${accepted.v1 ? 'dalla v1' : 'dal motore'}`); continue; }
    const name = path.posix.basename(file.path), source = await attempt(file.read);
    if (source.error) { unreadable++; add('file', null, `${file.path}: non si legge dal disco`); continue; }
    const {now, old} = await both(which => sides[which].read(name, source.value.slice(0)));
    tally('file');
    if (now.error || old.error) {
      if (!now.error || !old.error || now.error.code !== old.error.code)
        add('file', null, `${file.path}: v1 ${old.error?.message ?? 'letto'}, motore ${now.error?.message ?? 'letto'}`);
      if (now.error?.code === 'EDF_NO_DATA' && old.error?.code === 'EDF_NO_DATA') empty++; else unreadable++;
      continue;
    }
    usable.push({path: file.path, name, read: file.read, keys: {v1: new Set(v1.keys(old.value)), engine: new Set(engine.keys(now.value))},
      ...(old.value.summary && {parsed: {v1: old.value, engine: now.value}})});
  }

  const nights = [...new Set(usable.flatMap(f => [...f.keys.v1, ...f.keys.engine]))].sort();
  if (!nights.length && !recordings.length) throw problem('NOTHING_TO_COMPARE', 'Nessuna notte leggibile: controlla la cartella scelta.');

  const trend = {v1: {usage: [], glasgow: []}, engine: {usage: [], glasgow: []}};
  for (const [i, key] of nights.entries()) {
    onProgress('notte', i + 1, nights.length);
    const own = {v1: [], engine: []};
    let lost = false;
    for (const [n, file] of usable.entries()) {
      if (!file.keys.v1.has(key) && !file.keys.engine.has(key)) continue;
      const bytes = !file.parsed && await attempt(file.read);
      if (bytes.error) { lost = true; continue; }
      for (const which of ['v1', 'engine']) {
        const parsed = file.parsed?.[which] ?? await sides[which].read(file.name, bytes.value.slice(0));
        if (file.keys[which].has(key)) own[which].push({path: file.path, name: file.name, imported: n, parsed});
      }
    }
    if (lost) { add('file', key, 'un file non si legge più: notte non confrontata'); continue; }
    const now = engine.night(key, own.engine), old = v1.night(key, own.v1);
    tally('notti');
    if (!now || !old) { add('notti', key, `manca ${now ? 'nella v1' : 'nel motore'}`); continue; }
    for (const area of ['segnali', 'eventi', 'statistiche']) tally(area);
    const split = ({channels, events, ...rest}) => ({channels, events, rest}), a = split(now), b = split(old);
    same('notti', key, a.rest, b.rest);
    same('segnali', key, a.channels, b.channels, 'channels');
    same('eventi', key, a.events, b.events, 'events');
    const counts = {engine: engine.count(now, own.engine), v1: v1.count(old, own.v1)};
    // Differenza voluta: la 2.0 non conta gli eventi di una sessione Philips senza riepilogo.
    if (!counts.engine && counts.v1 && old.vendor === 'Philips' && old.events.some(e => !old.sessionSettings.some(s => s.id === e.sessionId))) known(NO_SUMMARY);
    else same('eventi', key, counts.engine, counts.v1, 'conteggio');
    const measures = (lib, {channels}) => Object.fromEntries(Object.entries(channels).map(([label, ch]) =>
      [label, {all: lib.stats(ch), ...(ZEROS.test(label) && {withoutZeros: lib.stats(ch, true)}), ...(/^(Snore|FlowLim)/.test(label) && {episodes: lib.episodes(ch)})}]));
    same('statistiche', key, measures(engine, now), measures(v1, old));
    const glasgow = {v1: null, engine: null};
    if (now.channels['Flow.40ms'] && old.channels['Flow.40ms']) {
      glasgow.engine = engine.glasgow(now.channels['Flow.40ms']);
      glasgow.v1 = v1.glasgow(old.channels['Flow.40ms']);
      tally('glasgow');
      same('glasgow', key, glasgow.engine, glasgow.v1);
    }
    for (const [which, night] of [['v1', old], ['engine', now]]) {
      trend[which].usage.push({key, value: night.usage});
      trend[which].glasgow.push({key, value: glasgow[which]?.status === 'ok' ? glasgow[which].overall : null});
    }
  }
  if (trend.v1.usage.length) for (const metric of ['usage', 'glasgow']) for (const days of DAYS) {
    tally('medie mobili');
    same('medie mobili', null, engine.movingMean(trend.engine[metric], 'value', days), v1.movingMean(trend.v1[metric], 'value', days), `${metric}, ${days} giorni`);
  }

  for (const [i, recording] of recordings.entries()) {
    onProgress('registrazione Polar', i + 1, recordings.length);
    const what = `registrazione ${i + 1}`, {now, old} = await both(which => sides[which].polar(recording));
    tally('polar');
    if (now.error || old.error) {
      if (now.error && old.error) unreadable++;
      else if (now.error && /not monotonic/.test(now.error.message)) known(REPEATED);
      else add('polar', null, `${what}: v1 ${old.error?.message ?? 'letta'}, motore ${now.error?.message ?? 'letta'}`);
      continue;
    }
    // Differenza voluta: senza contatto la qualità è 0 e non 1. Tolta quella, il resto deve coincidere.
    let loose = false;
    for (const [s, segment] of (now.value.channels.hr?.segments ?? []).entries()) {
      const before = old.value.channels.hr?.segments[s]?.quality;
      if (before?.length === segment.quality.length) segment.quality.forEach((q, n) => { if (q === 0 && before[n] === 1) { before[n] = 0; loose = true; } });
    }
    if (loose) known(NO_CONTACT);
    same('polar', null, now.value, old.value, what);
  }
  return {nights: nights.length, files: seen, unreadable, empty, recordings: recordings.length, compared, found, expected};
}

// Testo da condividere: solo conteggi e nomi delle aree.
function summary({nights, files, unreadable, empty, recordings, compared, found, expected}) {
  const areas = Object.keys({...compared, ...Object.fromEntries(found.map(f => [f.area, 0]))});
  return [`Notti confrontate: ${nights}. File: ${files}, illeggibili ${unreadable}, senza registrazioni ${empty}. Registrazioni Polar: ${recordings}.`,
    ...areas.map(area => {
      const own = found.filter(f => f.area === area), where = new Set(own.map(f => f.night).filter(Boolean)).size;
      return `- ${area}: ${compared[area] ?? 0} confronti, ${own.length} differenze${where ? ` in ${where} notti` : ''}`;
    }),
    ...Object.entries(expected).map(([name, count]) => `- voluta, ${name}: ${count}`),
    found.length ? `Differenze da spiegare: ${found.length}. Il dettaglio è nel file indicato con --report.` : 'Nessuna differenza da spiegare.'].join('\n');
}

const inside = (file, folder) => file === folder || file.startsWith(folder + path.sep);

// Senza seguire i collegamenti simbolici.
function walk(folder, base = '') {
  return fs.readdirSync(path.join(folder, base), {withFileTypes: true}).flatMap(entry => {
    const name = path.posix.join(base, entry.name);
    return entry.isDirectory() ? walk(folder, name) : entry.isFile() ? [name] : [];
  });
}
// Ogni cartella con session.json è una registrazione, e così ogni ZIP.
async function polarRecordings(folder) {
  const names = walk(folder), open = async name => new File([await fs.openAsBlob(path.join(folder, name))], path.posix.basename(name)), result = [];
  for (const name of names) {
    if (/\.zip$/i.test(name) && !path.posix.basename(name).startsWith('.')) result.push([await open(name)]);
    if (path.posix.basename(name).toLowerCase() === 'session.json')
      result.push(await Promise.all(names.filter(n => path.posix.dirname(n) === path.posix.dirname(name)).map(open)));
  }
  return result;
}

function options(args) {
  const usage = 'Uso: node tools/private-compare.js --sd <cartella> [--polar <cartella>]... --report <file>';
  let values;
  try { ({values} = parseArgs({args, options: {sd: {type: 'string'}, polar: {type: 'string', multiple: true, default: []}, report: {type: 'string'}}})); } catch { throw problem('USAGE', usage); }
  if (!values.sd || !values.report) throw problem('USAGE', usage);
  const real = (name, what) => { try { return fs.realpathSync(name); } catch { throw problem('USAGE', `${what} non esiste.`); } };
  const folder = name => { const found = real(name, 'Una delle cartelle dei dati'); if (!fs.statSync(found).isDirectory()) throw problem('USAGE', '--sd e --polar vogliono una cartella.'); return found; };
  const sd = folder(values.sd), polar = values.polar.map(folder);
  const report = path.join(real(path.dirname(path.resolve(values.report)), 'La cartella del dettaglio'), path.basename(values.report));
  if (inside(report, fs.realpathSync(root))) throw problem('USAGE', 'Il dettaglio contiene dati personali: non può stare nella repository.');
  if ([sd, ...polar].some(data => inside(report, data))) throw problem('USAGE', 'Il dettaglio non può stare nella cartella dei dati.');
  if (/\/Library\/(Mobile Documents|CloudStorage)\/|\/Dropbox/i.test(report)) throw problem('USAGE', 'Il dettaglio non può stare in una cartella sincronizzata con il cloud.');
  return {sd, polar, report};
}

async function main(args) {
  const {sd, polar, report} = options(args);
  let out;
  try { out = fs.openSync(report, 'wx', 0o600); } catch (error) { throw problem('USAGE', error.code === 'EEXIST' ? 'Il file del dettaglio esiste già: scegli un altro nome.' : 'Il file del dettaglio non si può creare.'); }
  let dir;
  try {
    dir = extractV1(['web']);
    const files = walk(sd).map(name => ({path: name, async read() {
      const bytes = await fs.promises.readFile(path.join(sd, name));
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    }}));
    const recordings = (await Promise.all(polar.map(polarRecordings))).flat();
    if (polar.length && !recordings.length) throw problem('NOTHING_TO_COMPARE', 'Nessuna registrazione Polar nella cartella scelta.');
    const result = await compareFolder({files, recordings, v1: loadV1(dir), engine: loadEngine(),
      onProgress: (what, done, total) => process.stderr.write(`\r${what} ${done} di ${total}   `)});
    process.stderr.write('\n');
    if (!result.nights) throw problem('NOTHING_TO_COMPARE', 'Nessuna notte leggibile: controlla la cartella scelta.');
    const text = summary(result);
    fs.writeSync(out, [text, '', ...result.found.map(f => `${f.area}${f.night ? `, ${f.night}` : ''}: ${f.text}`), ''].join('\n'));
    console.log(text);
    process.exitCode = result.found.length ? 1 : 0;
  } catch (error) {
    // Un messaggio imprevisto può contenere un percorso: va solo nel dettaglio.
    fs.writeSync(out, error.stack + '\n');
    throw error.code === 'NOTHING_TO_COMPARE' ? error : problem('FAILED', 'Confronto interrotto da un errore: è scritto nel file del dettaglio.');
  } finally {
    fs.closeSync(out);
    if (dir) fs.rmSync(dir, {recursive: true, force: true});
  }
}

module.exports = {compareFolder, summary, loadEngine, loadV1};

if (require.main === module) main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 2; });
