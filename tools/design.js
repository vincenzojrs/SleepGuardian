// SPDX-License-Identifier: GPL-3.0-or-later
// Copia il design system comune in un'app e dice se le copie sono ancora uguali agli originali:
//   node tools/design.js copia <cartella ui dell'app> [--sovrascrivi]
//   node tools/design.js confronta <cartella ui dell'app>
'use strict';
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
// [cartella degli originali, quali file, cartella di arrivo: la ui dell'app, i suoi test o la radice della sua repository]
const ORIGINALI = [
  ['app', /^(tokens|componenti)\.css$/, 'ui'],
  ['app/fonts', /^[^.]/, 'ui/fonts'],
  ['docs/design/comuni/ui', /\.(js|css)$/, 'ui'],
  ['docs/design/comuni/ui-tests', /\.test\.js$/, 'ui-tests'],
  ['docs/design/comuni', /^design\.test\.js$/, 'ui-tests'],
  ['.agents/skills/modifica-interfaccia', /^SKILL\.md$/, '../.agents/skills/modifica-interfaccia'],
];

// Nei file di testo CRLF conta come LF (git può convertirli su Windows). Lo stesso calcolo è in design.test.js.
const impronta = file => {
  let dati = fs.readFileSync(file);
  if (!file.endsWith('.woff2')) dati = Buffer.from(dati.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
  return createHash('sha256').update(dati).digest('hex');
};
const git = (...args) => execFileSync('git', args, {cwd: ROOT, encoding: 'utf8'});

// {da: l'originale, a: la copia, nome: come sta in design.json, relativo a chi contiene ui e ui-tests}
function elenco(ui) {
  return ORIGINALI.flatMap(([cartella, quali, arrivo]) =>
    fs.readdirSync(path.join(ROOT, cartella), {withFileTypes: true})
      .filter(f => f.isFile() && quali.test(f.name))
      .map(f => {
        const nome = `${arrivo}/${f.name}`;
        return {da: path.join(ROOT, cartella, f.name), a: path.join(path.dirname(ui), nome), nome};
      }))
    .sort((a, b) => a.nome < b.nome ? -1 : 1);
}

const fileDesign = ui => path.join(path.dirname(ui), 'ui-tests/design.json');
// Quello che ha scritto l'ultima copia: le impronte in `file` e, in `tolti`, le copie rimaste di originali tolti.
// Senza design.json è null.
const precedente = ui => {
  if (!fs.existsSync(fileDesign(ui))) return null;
  try {
    const letto = JSON.parse(fs.readFileSync(fileDesign(ui), 'utf8'));
    if (!letto?.file) throw Error('mancano le impronte');
    return letto;
  } catch (errore) {
    throw Error(`${fileDesign(ui)} non si legge: ${errore.message}`);
  }
};

const cosaCe = file => fs.lstatSync(file, {throwIfNoEntry: false}); // non segue i collegamenti
const collegamento = file => cosaCe(file)?.isSymbolicLink();

// I nomi che non sono più originali ma stanno ancora nell'app.
const orfani = (ui, file, prima) => [...new Set([...Object.keys(prima?.file ?? {}), ...(prima?.tolti ?? [])])]
  .filter(nome => !file.some(f => f.nome === nome) && cosaCe(path.join(path.dirname(ui), nome)))
  .sort();
const ORFANO = "non è più tra gli originali, resta nell'app (cancellalo a mano)";

// Com'è la copia: 'uguale', 'manca', 'vecchio' (com'era all'ultima copia) o 'modificato'.
function stato({da, a, nome}, prima) {
  if (!cosaCe(a)) return 'manca';
  if (collegamento(a)) return 'modificato';
  const ora = impronta(a);
  return ora === impronta(da) ? 'uguale' : ora === prima?.file[nome] ? 'vecchio' : 'modificato';
}

const PAROLE = {manca: 'manca', vecchio: "più vecchio dell'originale", modificato: "modificato nell'app"};

function confronta(ui) {
  const file = elenco(ui), prima = precedente(ui);
  const righe = file.map(f => [f.nome, stato(f, prima)]).filter(([, s]) => s !== 'uguale')
    .map(([nome, s]) => `${nome}: ${PAROLE[s]}`)
    .concat(orfani(ui, file, prima).map(nome => `${nome}: ${ORFANO}`));
  if (!prima) righe.push('design.json: manca, ripeti la copia (node tools/design.js copia <cartella ui>)');
  console.log(righe.join('\n') || "Tutte le copie sono uguali all'originale.");
  return righe.length ? 1 : 0;
}

// Gli originali modificati, tolti o non tracciati: la copia deve corrispondere a un commit.
function nonSalvati(file) {
  const nomi = (...args) => git(...args, '-z', '--', ...ORIGINALI.map(([cartella]) => cartella)).split('\0').filter(Boolean);
  const tracciati = new Set(nomi('ls-files'));
  return [...new Set([
    ...nomi('diff', 'HEAD', '--name-only', '--no-renames')
      .filter(n => ORIGINALI.some(([cartella, quali]) => path.posix.dirname(n) === cartella && quali.test(path.posix.basename(n)))),
    ...file.map(f => path.relative(ROOT, f.da).split(path.sep).join('/')).filter(n => !tracciati.has(n)),
  ])].sort();
}

const rientrate = righe => righe.map(r => `  ${r}`).join('\n');

function copia(ui, sovrascrivi) {
  const file = elenco(ui);
  const sporchi = nonSalvati(file);
  if (sporchi.length) {
    console.error(`Non copio nulla. Questi originali non sono salvati in un commit:\n${rientrate(sporchi)}`);
    return 1;
  }
  // Un collegamento al posto di design.json vale come una copia modificata.
  const design = {a: fileDesign(ui), nome: 'ui-tests/design.json'};
  const prima = collegamento(design.a) ? null : precedente(ui);
  const toccati = file.filter(f => stato(f, prima) === 'modificato').concat(collegamento(design.a) ? design : []).map(f => f.nome);
  if (toccati.length && !sovrascrivi) {
    console.error(`Non copio nulla. Queste copie sono state modificate nell'app:\n${rientrate(toccati)}\n`
      + 'Porta le modifiche in Sleep Guardian, oppure ripeti con --sovrascrivi per perderle.');
    return 1;
  }
  const origine = git('rev-parse', 'HEAD').trim();
  const impronte = Object.fromEntries(file.map(f => [f.nome, impronta(f.da)]));
  const tolti = orfani(ui, file, prima);
  for (const {a} of file) fs.mkdirSync(path.dirname(a), {recursive: true}); // tutte le cartelle prima del primo file
  for (const {a} of [...file, design]) if (collegamento(a)) fs.unlinkSync(a); // mai scrivere dove punta
  for (const {da, a} of file) fs.copyFileSync(da, a);
  fs.writeFileSync(design.a, JSON.stringify({origine, file: impronte, ...(tolti.length && {tolti})}, null, 2) + '\n');
  for (const nome of tolti) console.log(`${nome}: ${ORFANO}`);
  console.log(`Copiati ${file.length} file dal commit ${origine.slice(0, 7)}.`);
  return 0;
}

const USO = 'Uso: node tools/design.js copia <cartella ui dell\'app> [--sovrascrivi]\n     node tools/design.js confronta <cartella ui dell\'app>';

function main([comando, cartella, ...altro]) {
  const sovrascrivi = comando === 'copia' && altro[0] === '--sovrascrivi';
  if (!['copia', 'confronta'].includes(comando) || !cartella || altro.length > Number(sovrascrivi)) {
    console.error(USO);
    return 2;
  }
  const ui = path.resolve(cartella);
  if (!fs.statSync(ui, {throwIfNoEntry: false})?.isDirectory()) {
    console.error(`Cartella non trovata: ${ui}`);
    return 2;
  }
  const daRadice = path.relative(fs.realpathSync.native(ROOT), fs.realpathSync.native(ui));
  const inSleepGuardian = !path.isAbsolute(daRadice) && daRadice.split(path.sep)[0] !== '..';
  if (path.basename(ui) !== 'ui' || inSleepGuardian) {
    console.error(`Serve la cartella "ui" di un'app, fuori da Sleep Guardian: ${ui}`);
    return 2;
  }
  return comando === 'copia' ? copia(ui, sovrascrivi) : confronta(ui);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (errore) {
  console.error(errore.message);
  process.exitCode = 2;
}
