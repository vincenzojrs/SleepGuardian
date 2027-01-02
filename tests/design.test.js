// SPDX-License-Identifier: GPL-3.0-or-later
// tools/design.js provato dalla riga di comando, su una repository finta in una cartella temporanea:
// il risultato non dipende da che cosa non è ancora salvato in questa.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const ORIGINALI = {
  'app/tokens.css': ':root {\n  --accento: blue;\n}\n',
  'app/componenti.css': '.ap-btn {\n  color: var(--accento);\n}\n',
  'app/fonts/OFL.txt': 'licenza\n',
  'app/fonts/prova.woff2': Buffer.from([119, 79, 70, 50, 13, 10, 0, 255]),
  'docs/design/comuni/ui/annota.js': 'module.exports = 1;\n',
  'docs/design/comuni/ui/annota.css': '.nota {\n}\n',
  'docs/design/comuni/ui-tests/annota.test.js': "require('../ui/annota.js');\n",
  '.agents/skills/modifica-interfaccia/SKILL.md': 'comune o locale\n',
};
const COPIE = ['ui/annota.css', 'ui/annota.js', 'ui/componenti.css', 'ui/fonts/OFL.txt', 'ui/fonts/prova.woff2',
  'ui/tokens.css', 'ui-tests/annota.test.js', 'ui-tests/design.test.js'];
// La skill sta nella radice della repository dell'app, sopra la cartella che contiene ui.
const SKILL = '../.agents/skills/modifica-interfaccia/SKILL.md';

const scrivi = (file, testo) => { fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, testo); };

function git(cartella, ...args) {
  const r = spawnSync('git', ['-c', 'user.name=prova', '-c', 'user.email=prova@example.invalid', '-c', 'commit.gpgsign=false',
    '-c', 'core.autocrlf=false', ...args], {cwd: cartella, encoding: 'utf8'});
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

// Sleep Guardian finta (con lo strumento e il test veri) e accanto la repository di un'app vuota.
function prepara(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-design-'));
  t.after(() => fs.rmSync(tmp, {recursive: true, force: true}));
  const sg = path.join(tmp, 'sg'), app = path.join(tmp, 'repo/app'), ui = path.join(app, 'ui');
  for (const [nome, testo] of Object.entries(ORIGINALI)) scrivi(path.join(sg, nome), testo);
  for (const nome of ['tools/design.js', 'docs/design/comuni/design.test.js'])
    scrivi(path.join(sg, nome), fs.readFileSync(path.join(ROOT, nome)));
  const salva = () => { git(sg, 'add', '-A'); git(sg, 'commit', '-qm', 'prova'); };
  git(sg, 'init', '-q');
  salva();
  fs.mkdirSync(ui, {recursive: true});
  const lancia = (...args) => spawnSync(process.execPath, [path.join(sg, 'tools/design.js'), ...args], {encoding: 'utf8'});
  // Il test che viaggia nell'app, eseguito davvero; senza questa variabile node --test annidato non segnala i fallimenti.
  const nellApp = () => {
    const {NODE_TEST_CONTEXT, ...env} = process.env;
    return spawnSync(process.execPath, ['--test', path.join(app, 'ui-tests/design.test.js')], {encoding: 'utf8', env});
  };
  const leggi = nome => fs.readFileSync(path.join(app, nome), 'utf8');
  return {sg, app, ui, salva, lancia, nellApp, leggi};
}

const esito = (r, codice) => { assert.equal(r.status, codice, r.stdout + r.stderr); return r.stdout + r.stderr; };

test('copia porta i file nell\'app con design.json, e confronta e design.test.js passano', t => {
  const {sg, app, ui, lancia, nellApp, leggi} = prepara(t);
  scrivi(path.join(ui, 'style.css'), 'mio\n');
  esito(lancia('copia', ui), 0);
  const {origine, file} = JSON.parse(leggi('ui-tests/design.json'));
  assert.equal(origine, git(sg, 'rev-parse', 'HEAD'));
  assert.deepEqual(Object.keys(file), [SKILL, ...COPIE].sort());
  assert.match(file['ui/tokens.css'], /^[0-9a-f]{64}$/);
  assert.deepEqual(fs.readFileSync(path.join(ui, 'fonts/prova.woff2')), ORIGINALI['app/fonts/prova.woff2']);
  assert.equal(leggi('ui/style.css'), 'mio\n');
  assert.deepEqual(fs.readdirSync(app, {recursive: true}).map(n => n.split(path.sep).join('/'))
    .filter(n => fs.statSync(path.join(app, n)).isFile()).sort(), [...COPIE, 'ui/style.css', 'ui-tests/design.json'].sort());
  assert.match(esito(lancia('confronta', ui), 0), /^Tutte le copie sono uguali all'originale\.$/m);
  esito(nellApp(), 0);
});

test('un carattere cambiato fa fallire confronta e design.test.js, rimesso passano', t => {
  const {app, ui, lancia, nellApp} = prepara(t);
  esito(lancia('copia', ui), 0);
  for (const nome of ['ui/tokens.css', 'ui/fonts/prova.woff2', 'ui-tests/design.test.js']) {
    const file = path.join(app, nome), prima = fs.readFileSync(file);
    fs.appendFileSync(file, '\n');
    assert.match(esito(lancia('confronta', ui), 1), new RegExp(`^${nome}: modificato nell'app$`, 'm'));
    const fallito = esito(nellApp(), 1);
    assert.ok(fallito.includes(`modificato nell'app: ${nome}`), fallito);
    assert.match(fallito, /si cambia in Sleep Guardian e si ricopia/);
    fs.writeFileSync(file, prima);
    esito(lancia('confronta', ui), 0);
    esito(nellApp(), 0);
  }
});

test('la skill arriva nella radice della repository e vale come le altre copie', t => {
  const {app, ui, lancia, nellApp, leggi} = prepara(t);
  esito(lancia('copia', ui), 0);
  assert.equal(leggi(SKILL), 'comune o locale\n');
  scrivi(path.join(app, SKILL), 'cambiata\n');
  assert.ok(esito(lancia('confronta', ui), 1).includes(`${SKILL}: modificato nell'app`));
  assert.ok(esito(nellApp(), 1).includes(`modificato nell'app: ${SKILL}`));
  assert.ok(esito(lancia('copia', ui), 1).includes(`  ${SKILL}`));
  assert.equal(leggi(SKILL), 'cambiata\n');
});

test('file mancante e copia più vecchia dell\'originale hanno ciascuno la sua riga', t => {
  const {sg, app, ui, salva, lancia, nellApp} = prepara(t);
  esito(lancia('copia', ui), 0);
  fs.rmSync(path.join(app, 'ui/annota.js'));
  scrivi(path.join(sg, 'app/tokens.css'), ':root {}\n');
  salva();
  const righe = esito(lancia('confronta', ui), 1).trim().split('\n');
  assert.deepEqual(righe, ['ui/annota.js: manca', "ui/tokens.css: più vecchio dell'originale"]);
  assert.match(esito(nellApp(), 1), /manca: ui\/annota\.js/);
});

// Tutti i file dell'app con il loro contenuto: per dire che non è stato scritto niente.
const fotografia = app => Object.fromEntries(fs.readdirSync(app, {recursive: true})
  .filter(n => fs.statSync(path.join(app, n)).isFile()).sort().map(n => [n, fs.readFileSync(path.join(app, n), 'hex')]));

test('una copia modificata a mano ferma la copia, salvo --sovrascrivi', t => {
  const {sg, app, ui, salva, lancia, leggi} = prepara(t);
  esito(lancia('copia', ui), 0);
  scrivi(path.join(ui, 'annota.js'), 'lavoro mio\n');
  scrivi(path.join(sg, 'app/tokens.css'), ':root {}\n');
  salva();
  const prima = fotografia(app);
  const detto = esito(lancia('copia', ui), 1);
  assert.match(detto, /^ {2}ui\/annota\.js$/m);
  assert.doesNotMatch(detto, /tokens/); // vecchio, non modificato: non è lavoro che si perde
  assert.deepEqual(fotografia(app), prima);
  esito(lancia('copia', ui, '--sovrascrivi'), 0);
  assert.equal(leggi('ui/annota.js'), 'module.exports = 1;\n');
  assert.equal(leggi('ui/tokens.css'), ':root {}\n');
});

test('alla prima copia un file diverso con lo stesso nome ferma tutto', t => {
  const {app, ui, lancia, leggi} = prepara(t);
  scrivi(path.join(app, 'ui-tests/annota.test.js'), 'mio\n');
  scrivi(path.join(ui, 'tokens.css'), ORIGINALI['app/tokens.css']);
  const prima = fotografia(app);
  assert.match(esito(lancia('copia', ui), 1), /^ {2}ui-tests\/annota\.test\.js$/m);
  assert.deepEqual(fotografia(app), prima);
  esito(lancia('copia', ui, '--sovrascrivi'), 0);
  assert.equal(leggi('ui-tests/annota.test.js'), "require('../ui/annota.js');\n");
});

test('un originale tolto viene segnalato e la sua copia resta', t => {
  const {sg, ui, salva, lancia, leggi} = prepara(t);
  esito(lancia('copia', ui), 0);
  fs.rmSync(path.join(sg, 'docs/design/comuni/ui/annota.css'));
  salva();
  assert.match(esito(lancia('copia', ui), 0), /^ui\/annota\.css: non è più tra gli originali, resta nell'app/m);
  assert.equal(leggi('ui/annota.css'), '.nota {\n}\n');
  assert.equal(JSON.parse(leggi('ui-tests/design.json')).file['ui/annota.css'], undefined);
});

test('originali non salvati in un commit: non copia nulla e dice quali', t => {
  const {sg, app, ui, lancia} = prepara(t);
  scrivi(path.join(sg, 'app/tokens.css'), 'cambiato\n'); // modificato
  scrivi(path.join(sg, 'docs/design/comuni/ui/nuovo.js'), '1\n'); // non tracciato
  fs.rmSync(path.join(sg, 'docs/design/comuni/ui/annota.css')); // tolto
  scrivi(path.join(sg, 'app/componenti.css'), 'x\n');
  git(sg, 'add', 'app/componenti.css'); // aggiunto ma senza commit
  scrivi(path.join(sg, 'docs/design/comuni/LEGGIMI.md'), 'non si copia\n');
  const detto = esito(lancia('copia', ui), 1);
  for (const nome of ['app/tokens.css', 'app/componenti.css', 'docs/design/comuni/ui/nuovo.js', 'docs/design/comuni/ui/annota.css'])
    assert.match(detto, new RegExp(`^ {2}${nome}$`, 'm'));
  assert.doesNotMatch(detto, /LEGGIMI/);
  assert.deepEqual(fotografia(app), {});
});

test('un originale ignorato da git è comunque non tracciato', t => {
  const {sg, app, ui, salva, lancia} = prepara(t);
  scrivi(path.join(sg, '.gitignore'), 'segreto.js\n');
  salva();
  scrivi(path.join(sg, 'docs/design/comuni/ui/segreto.js'), '1\n');
  assert.match(esito(lancia('copia', ui), 1), /^ {2}docs\/design\/comuni\/ui\/segreto\.js$/m);
  assert.deepEqual(fotografia(app), {});
});

test('con CRLF nell\'app le copie di testo restano uguali, i caratteri si contano in binario', t => {
  const {app, ui, lancia, nellApp, leggi} = prepara(t);
  esito(lancia('copia', ui), 0);
  for (const nome of Object.keys(JSON.parse(leggi('ui-tests/design.json')).file))
    if (!nome.endsWith('.woff2')) scrivi(path.join(app, nome), leggi(nome).replace(/\n/g, '\r\n'));
  esito(lancia('confronta', ui), 0);
  esito(nellApp(), 0);
  scrivi(path.join(ui, 'fonts/prova.woff2'), Buffer.from([119, 79, 70, 50, 10, 0, 255]));
  assert.match(esito(lancia('confronta', ui), 1), /prova\.woff2/);
  esito(nellApp(), 1);
});

test('argomenti sbagliati o cartella che non c\'è: messaggio breve ed esce con 2', t => {
  const {app, ui, lancia} = prepara(t);
  scrivi(path.join(app, 'un-file'), 'x');
  for (const args of [[], ['copia'], ['sposta', ui], ['confronta', path.join(app, 'non-esiste')], ['copia', path.join(app, 'un-file')],
    ['copia', ui, '--forza'], ['confronta', ui, '--sovrascrivi'], ['copia', ui, ui]]) {
    const r = lancia(...args);
    const detto = esito(r, 2);
    assert.match(detto, /Uso: node tools\/design\.js|Cartella non trovata/, args.join(' '));
    assert.ok(detto.split('\n').length < 6, detto);
  }
  assert.deepEqual(fs.readdirSync(ui), []);
});

test('un ostacolo nell\'app o un design.json rotto fermano la copia prima di scrivere', t => {
  const {app, ui, lancia} = prepara(t);
  scrivi(path.join(app, 'ui-tests'), 'un file al posto della cartella');
  let prima = fotografia(app);
  assert.doesNotMatch(esito(lancia('copia', ui), 2), /\n\s+at /);
  assert.deepEqual(fotografia(app), prima);
  fs.rmSync(path.join(app, 'ui-tests'));
  for (const rotto of ['<<<<<<< rotto', '{}', '{"file": null}', 'null']) {
    scrivi(path.join(app, 'ui-tests/design.json'), rotto);
    prima = fotografia(app);
    assert.match(esito(lancia('copia', ui), 2), /design\.json non si legge/, rotto);
    assert.match(esito(lancia('confronta', ui), 2), /design\.json non si legge/, rotto);
    assert.deepEqual(fotografia(app), prima);
  }
});

test('un file tolto dagli originali resta segnalato, anche dopo altre copie, finché è nell\'app', t => {
  const {sg, app, ui, salva, lancia, nellApp} = prepara(t);
  esito(lancia('copia', ui), 0);
  fs.rmSync(path.join(sg, 'docs/design/comuni/ui/annota.css'));
  salva();
  const riga = /^ui\/annota\.css: non è più tra gli originali/m;
  assert.match(esito(lancia('confronta', ui), 1), riga);
  for (let volta = 0; volta < 2; volta++) {
    assert.match(esito(lancia('copia', ui), 0), riga);
    assert.match(esito(lancia('confronta', ui), 1), riga);
  }
  esito(nellApp(), 0);
  fs.rmSync(path.join(app, 'ui/annota.css'));
  esito(lancia('confronta', ui), 0);
  assert.doesNotMatch(esito(lancia('copia', ui), 0), riga);
});

test('senza design.json confronta lo dice ed esce con 1', t => {
  const {app, ui, lancia} = prepara(t);
  esito(lancia('copia', ui), 0);
  fs.rmSync(path.join(app, 'ui-tests/design.json'));
  assert.match(esito(lancia('confronta', ui), 1), /^design\.json: manca.*copia/m);
});

test('rifiuta una cartella che non si chiama ui o che sta in Sleep Guardian', t => {
  const {sg, app, lancia} = prepara(t);
  const altra = path.join(app, 'interfaccia'), dentro = path.join(sg, 'app/ui'), giro = path.join(app, 'giro/ui');
  fs.mkdirSync(altra);
  fs.mkdirSync(dentro);
  fs.mkdirSync(path.dirname(giro));
  fs.symlinkSync(dentro, giro);
  for (const cartella of [altra, dentro, giro]) {
    for (const comando of ['copia', 'confronta']) {
      const detto = esito(lancia(comando, cartella), 2);
      assert.equal(detto.trim().split('\n').length, 1, detto);
    }
  }
  assert.deepEqual(fs.readdirSync(altra), []);
  assert.deepEqual(fs.readdirSync(dentro), []);
});

test('un collegamento simbolico al posto di una copia, anche rotto, blocca la copia senza scrivere dove punta', t => {
  const {app, ui, lancia} = prepara(t);
  esito(lancia('copia', ui), 0);
  const fuori = path.join(app, '../fuori');
  scrivi(path.join(fuori, 'uguale'), ORIGINALI['docs/design/comuni/ui/annota.js']);
  scrivi(path.join(fuori, 'altro'), 'mio\n');
  const collegati = {'ui/annota.js': 'uguale', 'ui/tokens.css': 'altro', 'ui/componenti.css': 'non-esiste', 'ui-tests/design.json': 'non-esiste-2'};
  for (const [nome, dove] of Object.entries(collegati)) {
    fs.rmSync(path.join(app, nome));
    fs.symlinkSync(path.join(fuori, dove), path.join(app, nome));
  }
  const detto = esito(lancia('copia', ui), 1);
  for (const nome of Object.keys(collegati)) assert.match(detto, new RegExp(`^ {2}${nome.replaceAll('.', '\\.')}$`, 'm'));
  const confronto = esito(lancia('confronta', ui), 1);
  assert.match(confronto, /^ui\/annota\.js: modificato nell'app$/m);
  assert.match(confronto, /^ui\/componenti\.css: modificato nell'app$/m);
  const intatti = () => {
    assert.deepEqual(fs.readdirSync(fuori).sort(), ['altro', 'uguale']);
    assert.equal(fs.readFileSync(path.join(fuori, 'altro'), 'utf8'), 'mio\n');
  };
  intatti();
  esito(lancia('copia', ui, '--sovrascrivi'), 0);
  intatti();
  for (const nome of Object.keys(collegati)) assert.ok(fs.lstatSync(path.join(app, nome)).isFile(), nome);
  esito(lancia('confronta', ui), 0);
});
