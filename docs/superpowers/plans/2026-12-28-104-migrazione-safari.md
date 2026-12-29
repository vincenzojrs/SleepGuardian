# #104: migrazione dalla v1 in Safari con archivio grande - piano

> **Per gli agenti:** eseguire con `subagent-driven-development`, `tdd` e `ponytail`. Issue [#104](https://github.com/vincenzojrs/SleepGuardian/issues/104). Approvato dal proprietario il 2026-12-28.

**Obiettivo:** riprodurre su dati sintetici l'interruzione della migrazione dalla v1 in Safari con archivi grandi (~3 GB) e ridurre la memoria usata fino a completare la migrazione; se WebKit mostrasse un limite nativo nella scrittura IndexedDB multi-GB nonostante la memoria JS bassa, aggiungere un avviso preventivo nel riquadro `#migrate` su Safari.

**Come:** prima costruire un generatore sintetico v1 grande (`tests/synthetic/v1-large.js`) e uno script di riproduzione WebKit (`tools/repro-104.js`) per misurare il picco RSS e riprodurre il problema; poi eliminare le sei ritenzioni di memoria in `archive/v1.js`, `archive/migrate.js`, `engine/sqlite.js`, `engine/polar-blocks.js`, `app/migrate.js` e `app/migrate-worker.js`; infine rieseguire la prova da ~3 GB in WebKit e applicare l'eventuale avviso preventivo se emerge un limite intrinseco di IndexedDB/WebKit.

**Specifica:** criteri della issue #104, [specifica](../specs/2026-12-22-sleep-guardian-2.md) e [ADR 0008](../../architecture/decisions/0008-migrazione-dalla-v1.md).

## Global Constraints

- Solo dati sintetici: nessun dato reale in codice, test, log o PR; cartelle temporanee fuori dalla repository.
- Nessuna dipendenza nuova; nessuna modifica al formato persistente della 2.0, a `local/server.py` o all'ADR 0008.
- I file della v1 sono solo letti; ogni impronta SHA-256 richiesta resta verificata prima di accettare i dati (`DAMAGED`, `MISSING`, `UNKNOWN_FORMAT`).
- L'attivazione nell'archivio attivo resta atomica a operazione conclusa (`adopt`).
- Testi dell'interfaccia e dei documenti in italiano, con il trattino `-` e senza emoji.
- Comandi di verifica: quelli di `.github/workflows/verify.yml`, eseguiti dalla radice del worktree.

## Review Focus

- File corrotti o mancanti nella cartella v1: `readPublication` e `originals` continuano a rifiutare (`DAMAGED`/`MISSING`) anche dopo aver reso `publication.blob()` disk-backed senza rileggere 5 volte.
- Backup browser non verificati (`publication.unverified`, SG-30): `originals()` verifica ancora lo SHA-256 presente in `record.id` leggendo i byte quando la pubblicazione non proviene da `blobs/<sha>` verificati.
- Cartelle v1 con file di vecchie pubblicazioni (`versions/`, `objects/`, `blobs/` orfani): ignorati e rilasciati subito da `held` senza segnalare falsi errori.
- Conversione a lotti in `card()`: `PROP` Philips (`shared` e `loose`) e versioni multiple dello stesso percorso restano ordinati e coerenti con la v1.
- Riuso del worker o annullamento a meta migrazione: azzerare `input.value` presto non impedisce di riselezionare la stessa cartella dopo `Annulla` o errore.

---

### Task 1: generatore sintetico v1 grande e script di riproduzione WebKit

**Files:**
- Create: `tests/synthetic/v1-large.js`
- Create: `tests/v1-large.test.js`
- Create: `tools/repro-104.js`

**Interfaces:**
- Consumes: `tests/synthetic/sample-night.js` (`sampleNight`), `tests/synthetic/polar.js` (`polarSession`), `tests/synthetic/edf.js` / `engine/edf.js`, `archive/v1.js` (`readPublication`), `archive/migrate.js` (`convert`), `tests/server-helpers.js` (`startServer`).
- Produces:
  - `writeLargeV1(dir, options = {}) -> Promise<{dir, nights, files, bytes, expectedNights, orphans}>` in `tests/synthetic/v1-large.js` (CommonJS o ESM coerente con `tests/synthetic/demo.js` - usa ESM `export async function writeLargeV1`, importabile da Node 22). Opzioni: `{nights = 360, seconds = 28800, polarNights = 4, polarSeconds = 28800, mediaCount = 4, mediaBytes = 64 * 1024 * 1024, withParsed = true, orphans = 20}`. Scrive `latest.json`, `versions/<id>.json` (schema 3, `format: 'bpg-portable'`), `objects/<sha256>` (zlib deflate JSON, includendo nei record `files` un campo `parsed` sintetico realistico quando `withParsed: true`), `blobs/<sha256>`, piu `orphans` file orfani in `versions/` e `blobs/` non referenziati da `latest.json`. Rifiuta cartelle dentro la repository o non vuote.
  - CLI `node tools/repro-104.js <cartella-tmp> [--gb=3]` che genera l'archivio v1 grande (~3 GB di default, o parametri da flag `--nights`, `--media-mb`, `--polar`), apre il server locale con Playwright `webkit` (e opzionalmente `--browser=chromium`), avvia la migrazione tramite `#migrate-folder`, campiona ogni 250 ms l'RSS dei processi figli (`ps -axo pid=,ppid=,rss=,comm=`), registra `pageerror`/`crash`, e stampa un riepilogo leggibile con fase raggiunta, esito, tempo e picco RSS in MB.

- [ ] **Step 1 (Red):** scrivere `tests/v1-large.test.js` che verifica:
  1. `writeLargeV1(tmp, {nights: 3, seconds: 600, polarNights: 1, polarSeconds: 120, mediaCount: 1, mediaBytes: 64 * 1024, withParsed: true, orphans: 5})` crea una cartella v1 valida con `orphans: 5`, `expectedNights: 3`, file `objects/` contenenti `parsed` e `blobs/` coerenti.
  2. Leggendo i file scritti con `readPublication` e convertendoli in un archivio di prova (usando il backend in memoria / `tests/v1.test.js` pattern) le 3 notti, 1 registrazione Polar e 1 nota con allegato sono convertite senza errori e con `differences.length === 0`.
  3. Rifiuta una cartella non vuota o dentro la repository.
- [ ] **Step 2:** eseguire `node --test tests/v1-large.test.js` e verificare il fallimento atteso (`ERR_MODULE_NOT_FOUND`).
- [ ] **Step 3 (Green):** implementare `tests/synthetic/v1-large.js` e `tools/repro-104.js` (deterministico, niente `Math.random`, buffer template per velocita cosi ~3 GB si scrivono in < 40 s).
- [ ] **Step 4:** eseguire `node --test tests/v1-large.test.js` (deve passare) e lanciare una misura breve di `tools/repro-104.js` per confermare che lo script misura RSS e riproduce l'accumulo di memoria prima del fix.
- [ ] **Step 5:** commit `test: add large synthetic v1 generator and WebKit reproducer (#104)`.

---

### Task 2: eliminare la ritenzione multi-GB nella lettura e conversione v1

**Files:**
- Modify: `engine/polar-blocks.js`
- Modify: `engine/sqlite.js`
- Modify: `archive/v1.js`
- Modify: `archive/migrate.js`
- Modify: `app/migrate.js`
- Modify: `app/migrate-worker.js`
- Modify: `tests/v1.test.js`
- Modify: `tests/browser/migrate.test.js`

**Interfaces:**
- Consumes: `tests/synthetic/v1-large.js` dal Task 1.
- Produces:
  - `through(bytes, stream)` in `engine/polar-blocks.js`: evita `new Blob([bytes])` quando `bytes` e un `Uint8Array`/`ArrayBuffer` (alimenta direttamente `stream.writable` o `ReadableStream` senza passare dal `BlobRegistry`).
  - `iterateTable(bytes, table)` in `engine/sqlite.js`: generatore che produce una riga alla volta (`readTable` resta come wrapper `[...iterateTable(bytes, table)]`).
  - `readPublication(files, {onProgress})` in `archive/v1.js`:
    1. rilascia da `held` tutti i file non referenziati dal manifesto attivo subito dopo aver letto `versions/<id>.json` (o `.sqlite`);
    2. usa `iterateTable` per schema 1 con `onProgress({phase: 'records', ...})`;
    3. cede un macrotask (`setTimeout(0)`) periodicamente nei cicli `records` e `blobs` (es. ogni 32 record o ogni 32 MiB letti);
    4. dopo la verifica SHA-256 una tantum dei `blobs/<key>`, restituisce da `publication.blob({__ref: key, type})` direttamente il `File` disk-backed `file.slice(0, file.size, type ?? '')` (senza riallocare `Uint8Array` in RAM) ed espone `verifiedBlobs: Set<string>` sulla pubblicazione (usato solo da `archive/migrate.js`).
    5. su `__deflateChunks`, verifica `source_sha256` senza duplicare l'intero ECG in un secondo `ArrayBuffer` se possibile o rilasciando subito i buffer intermedi.
  - `originals(publication)` e `convert(scratch, publication, {onProgress})` in `archive/migrate.js`:
    1. evita riletture/SHA-256 ridondanti quando `record.blob.__ref` e gia in `publication.verifiedBlobs` e corrisponde allo `sha256` di `record.id` (mantenendo il controllo byte-per-byte su `publication.unverified` o quando `__ref !== sha256`, dove fallisce con `DAMAGED`!);
    2. conserva `sha256` nota su ciascun `entry` per evitare la rilettura a fine `card()`;
    3. in `card()`, importa a lotti ragionevoli (es. fino a ~32 MiB o 16 file per chiamata a `importSources`, portando sempre `shared` e `loose` per i `PROP` Philips e mantenendo esatti i round per percorsi ripetuti) e cede un macrotask tra lotti;
    4. in `recordings()`, inserisce nel `Set` `channels` l'impronta SHA-256 di `text` anziche l'intera stringa CSV `text`; cede un macrotask dopo ogni sessione Polar/sensore e dopo ogni nota con allegati.
  - `app/migrate.js` e `app/migrate-worker.js`:
    1. svuota `input.value = ''` subito dopo `worker.postMessage(message)` (mantenendo la riabilitazione in `end()`);
    2. limita la frequenza di `postMessage({progress})` nel worker (primo, ultimo e al massimo ogni 100 ms).

- [ ] **Step 1 (Red):** aggiungere test in `tests/v1.test.js` che verifichino:
  1. `readPublication` rilascia i file orfani, legge ciascun blob solo una volta durante la verifica (contando le chiamate `arrayBuffer()` su un `File` stub) e restituisce comunque da `publication.blob()` un `Blob` leggibile con gli stessi byte; un blob alterato continua a lanciare `DAMAGED` e un record con `record.id` SHA diverso da `record.blob.__ref` continua a lanciare `DAMAGED` in `originals()`.
  2. Schema 1 chiama `onProgress` durante la lettura dei record via `iterateTable`.
  3. `convert` su molti file PAP (inclusi `PROP` Philips, doppie versioni e due canali sensore identici) rispetta round, `unconverted`, `extras` e deduplica canali.
- [ ] **Step 2:** eseguire `node --test tests/v1.test.js` e verificare il fallimento atteso sui nuovi test.
- [ ] **Step 3 (Green):** implementare le modifiche in `engine/polar-blocks.js`, `engine/sqlite.js`, `archive/v1.js`, `archive/migrate.js`, `app/migrate.js`, `app/migrate-worker.js`.
- [ ] **Step 4:** eseguire `node --test tests/v1.test.js tests/v1-large.test.js tests/polar.test.js` e `node --test tests/browser/migrate.test.js`.
- [ ] **Step 5:** commit `fix: stop retaining v1 migration files and buffers in memory (#104)`.

---

### Task 3: verifica WebKit su ~3 GB ed eventuale avviso preventivo su Safari

**Files:**
- Modify (solo se WebKit fallisce oltre una soglia nonostante il Task 2): `app/migrate.js`, `tests/browser/migrate.test.js`

**Interfaces:**
- Consumes: `tools/repro-104.js` (Task 1) e il percorso ottimizzato (Task 2).
- Produces: evidenza misurata (tempo, picco RSS `WebKitWebContent` + `WebKitNetwork` prima vs dopo su ~3 GB sintetici) e, solo se WebKit mostra un limite nativo nella scrittura IndexedDB multi-GB, l'avviso preventivo nel riquadro `#migrate` su Safari (che consiglia Chrome o Firefox per la migrazione e spiega che con il server locale su Mac si torna poi subito a Safari), coperto da un test browser in `tests/browser/migrate.test.js`.

- [ ] **Step 1:** eseguire `caffeinate -dis node tools/repro-104.js /tmp/sg-104-repro --gb=3` in WebKit (sia `portatile` sia `browser` se applicabile) e raccogliere picco RSS, fase raggiunta ed esito completo.
- [ ] **Step 2:**
  - Se WebKit completa anteprima e conferma senza crash e con RSS contenuto: aggiungere un test veloce WebKit (o verifica mirata di picco/non-crash) e pulire `/tmp/sg-104-repro`.
  - Se WebKit fallisce o supera la soglia sicura su IndexedDB nonostante la RAM JS bassa: scrivere prima il test che fallisce in `tests/browser/migrate.test.js` per l'avviso preventivo su Safari in `#migrate`, implementarlo in `app/migrate.js` con italiano chiaro (trattino `-`, senza emoji), verificare che passi e committare `feat: warn Safari users before large v1 migration (#104)`.

## Consegna

- [ ] Tutti i comandi di `.github/workflows/verify.yml` verdi dalla radice del worktree (`node --test tests/*.test.js`, `node tools/check-v1.js`, `caffeinate -dis node --test tests/browser/*.test.js`, `bash tools/check-docker.sh`).
- [ ] Misure prima/dopo su ~3 GB in WebKit registrate nella PR.
- [ ] Revisione indipendente sul commit finale con `ponytail-review`, poi PR collegata a `#104`, senza `Closes` finché manca la prova in Safari vero.

## Misure e scelte del 2026-12-29

Archivio sintetico di 360 notti e 2.819 MB, WebKit di Playwright, una sorgente a cartella sincronizzata.

| Codice | Picco RSS del browser | Tempo | Esito |
|---|---:|---:|---|
| Prima (`f3ea694`), due misure | 5.313 e 5.546 MB | 65 e 66 s | completata |
| Con import a lotti | 5.649 MB | 71 s | completata |
| Senza lotti | 3.927 MB | 60 s | completata |
| Finale (senza lotti) | 3.924 MB | 61 s | completata |
| Dopo la correzione della revisione | 4.294 MB | 62 s | completata |

- **Lotti tolti** (approvato dal proprietario come regola di scelta): peggioravano il picco e potevano cambiare il risultato. `card()` resta com'era.
- **Guasto non riprodotto:** anche il codice di prima completa in WebKit di Playwright, che non è Safari. Nessun avviso nel riquadro (Task 3).
- **Manca:** una prova in Safari vero con la cartella sintetica. Fino ad allora la PR non chiude la issue #104.

- **Correzione dalla revisione:** contro il Task 2, punto 4, `publication.blob()` rilegge e ricontrolla come prima; solo `publication.file()` resta sul disco, per gli originali della scheda, e i file non importati si rileggono e confrontano. Senza, un file cambiato dal cloud dopo la verifica non fermava più la migrazione.
