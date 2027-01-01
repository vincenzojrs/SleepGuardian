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
// [cartella degli originali, quali file, cartella di arrivo: la ui dell'app o i suoi test]
const ORIGINALI = [
  ['app', /^(tokens|componenti)\.css$/, 'ui'],
  ['app/fonts', /^[^.]/, 'ui/fonts'],
  ['docs/design/comuni/ui', /\.(js|css)$/, 'ui'],
  ['docs/design/comuni/ui-tests', /\.test\.js$/, 'ui-tests'],
  ['docs/design/comuni', /^design\.test\.js$/, 'ui-tests'],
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
        const nome = `${arrivo.replace(/^ui(?=\/|$)/, path.basename(ui))}/${f.name}`;
        return {da: path.join(ROOT, cartella, f.name), a: path.join(path.dirname(ui), nome), nome};
      }))
    .sort((a, b) => a.nome < b.nome ? -1 : 1);
}

const fileDesign = ui => path.join(path.dirname(ui), 'ui-tests/design.json');
// Le impronte dell'ultima copia; senza design.json non ce ne sono.
const precedenti = ui => {
  if (!fs.existsSync(fileDesign(ui))) return {};
  try {
    return {...JSON.parse(fs.readFileSync(fileDesign(ui), 'utf8')).file};
  } catch (errore) {
    throw Error(`${fileDesign(ui)} non si legge: ${errore.message}`);
  }
};

// Com'è la copia: 'uguale', 'manca', 'vecchio' (com'era all'ultima copia) o 'modificato'.
function stato({da, a, nome}, prima) {
  if (!fs.existsSync(a)) return 'manca';
  const ora = impronta(a);
  return ora === impronta(da) ? 'uguale' : ora === prima[nome] ? 'vecchio' : 'modificato';
}

const PAROLE = {manca: 'manca', vecchio: "più vecchio dell'originale", modificato: "modificato nell'app"};

function confronta(ui) {
  const prima = precedenti(ui);
  const righe = elenco(ui).map(f => [f.nome, stato(f, prima)]).filter(([, s]) => s !== 'uguale')
    .map(([nome, s]) => `${nome}: ${PAROLE[s]}`);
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
  const prima = precedenti(ui);
  const toccati = file.filter(f => stato(f, prima) === 'modificato').map(f => f.nome);
  if (toccati.length && !sovrascrivi) {
    console.error(`Non copio nulla. Queste copie sono state modificate nell'app:\n${rientrate(toccati)}\n`
      + 'Porta le modifiche in Sleep Guardian, oppure ripeti con --sovrascrivi per perderle.');
    return 1;
  }
  const origine = git('rev-parse', 'HEAD').trim();
  const impronte = Object.fromEntries(file.map(f => [f.nome, impronta(f.da)]));
  for (const {a} of file) fs.mkdirSync(path.dirname(a), {recursive: true}); // tutte le cartelle prima del primo file
  for (const {da, a} of file) fs.copyFileSync(da, a);
  fs.writeFileSync(fileDesign(ui), JSON.stringify({origine, file: impronte}, null, 2) + '\n');
  for (const nome of Object.keys(prima)) {
    if (!(nome in impronte) && fs.existsSync(path.join(path.dirname(ui), nome))) console.log(`${nome}: non è più tra gli originali, resta nell'app`);
  }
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
  return comando === 'copia' ? copia(ui, sovrascrivi) : confronta(ui);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (errore) {
  console.error(errore.message);
  process.exitCode = 2;
}
