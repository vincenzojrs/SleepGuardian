# SG-64: dati di prova ricchi - piano

> **Per gli agenti:** eseguire con `executing-plans`, `tdd` e `ponytail`. Ticket [#130](https://github.com/vincenzojrs/SleepGuardian/issues/130).

**Obiettivo:** un comando crea un archivio di mesi di notti inventate, da aprire nell'app e confrontare con le schermate.

**Come:** un generatore puro scrive scheda ResMed, registrazione Polar e sensore EMG; poi Chromium (Playwright, già tra le dipendenze di sviluppo) apre il server locale su un archivio vuoto e chiama le funzioni di `archive/archive.js`: import, note, esclusioni. Niente clic sull'interfaccia, che i ticket 54-62 cambieranno, e niente scrittura diretta del formato salvato.

**Specifica:** criteri della issue #130 e [piano dei wireframe](2026-12-27-wireframe.md).

## Uso

```
node tools/demo.js <cartella>
python3 local/server.py --data-dir <cartella>/archivio
```

Serve una volta `npm ci && npx playwright install chromium`.

## Vincoli

- Solo dati sintetici; la cartella sta fuori dalla repository ed è vuota, come in `tools/generate.js`.
- Nessuna dipendenza nuova, nessuna modifica all'app, al motore o al formato.
- `tests/synthetic/signals.js` e `sample-night.js` non cambiano comportamento: i risultati attesi dipendono da loro.
- Stessa esecuzione, stessi dati: nessun `Math.random`, date fisse.

## I dati

| Cosa | Valore |
|---|---|
| Periodo | 120 giorni di calendario, ultimo 2026-12-25 |
| Notti mancanti | 8, di cui 2 negli ultimi 14 giorni |
| Notti escluse | 3, di cui 1 negli ultimi 14 giorni |
| Durata | da 4 h 30 a 8 h, una notte su 6 con una pausa (due tratti) |
| Periodo peggiore | 14 notti di fila, circa 40 giorni prima della fine: più eventi, più perdite, meno uso |
| Eventi | apnea ostruttiva, centrale, non classificata, ipopnea |
| Curve | respiri da `waves.js` (`varied`), pressione, perdite, frequenza, volume, limitazione e russamento che cambiano nel tempo |
| Polar e EMG | una registrazione ciascuno, sull'ultima notte, con battito e RMSSD non piatti |
| Note | 5, di cui una su un istante, una su un intervallo, una con un'immagine |

Stima dello spazio: circa 600 MB tra file sorgente e archivio. Il tempo di esecuzione si misura e si scrive nella PR.

## Punti di test da confermare

1. `demoCard({nights, seconds})`: conteggi, date, periodo peggiore, curve non piatte.
2. Il comando intero, con poche notti corte: cosa contiene l'archivio.

## Attenzioni per la revisione

- Cartella non vuota o dentro la repository: si rifiuta prima di scrivere.
- Chromium non installato: il messaggio dice il comando da lanciare.
- Errore a metà: il server si chiude e l'uscita è diversa da zero.
- File rifiutati dall'import (`importSources` li restituisce in `errors`): il comando fallisce, non li ignora.
- Ripetizione: due esecuzioni danno gli stessi file.

## Task 1: il generatore

**File:** creare `tests/synthetic/demo.js` e `tests/demo.test.js`; modificare `tests/synthetic/polar.js` (parametri facoltativi `hr(i)` e `rr(i)`, di default i valori di oggi).

**Produce:**
- `demoCard({nights = 120, seconds} = {}) -> {keys: string[], excluded: string[], worse: string[], notes: {night, start, end, title, text, image?}[], files(key): {path, data}[], summary: {path, data}}`; `seconds` accorcia le notti nelle prove.
- `demoBand(key) -> {path, data}[]` (Polar) e `demoSensor(key) -> {path, data}[]` (con `writeRegular`).

- [ ] Prove che falliscono: con 120 giorni `keys.length` è 112, l'ultima è `2026-12-25`, `excluded` ha 3 date in `keys`, `worse` ne ha 14 di fila; gli eventi per ora in `worse` sono almeno il doppio della media delle altre; in ogni notte i BRP, PLD hanno più di un valore per canale; nei file EVE compaiono i 4 tipi; due chiamate danno byte uguali.
- [ ] `node --test tests/demo.test.js`: fallisce perché il modulo non c'è.
- [ ] Implementare.
- [ ] `node --test tests/demo.test.js tests/synthetic.test.js tests/polar.test.js`: passa.
- [ ] Commit `test: rich synthetic data for screen comparison (SG-64)`.

## Task 2: il comando

**File:** creare `tools/demo.js` e `tests/browser/demo.test.js`; aggiungere a `README.md`, in "Provare la 2.0", due righe con i comandi.

**Usa:** il Task 1; `startServer` da `tests/server-helpers.js`; `importSources`, `importPolar`, `importSensor`, `saveAnnotation`, `excludeNight` da `archive/open.js`.

**Produce:** `demo(dir, options) -> Promise<void>`, con `options` passate a `demoCard`. Scrive `dir/scheda`, `dir/polar`, `dir/sensore`, `dir/archivio`.

La pagina legge i file con `fetch` da un indirizzo intercettato da Playwright, una notte alla volta, per non tenere tutto in memoria.

- [ ] Prova che fallisce: `demo(tmp, {nights: 20, seconds: 600})`, poi su `archivio` avviato con `startServer`: notti di `listNights` uguali a `keys` meno `excluded`, `getExcluded()` uguale a `excluded`, una registrazione Polar e un sensore nell'ultima notte, 5 note, un allegato. Una seconda chiamata sulla stessa cartella è rifiutata.
- [ ] `node --test tests/browser/demo.test.js`: fallisce.
- [ ] Implementare.
- [ ] La stessa prova passa.
- [ ] Commit `feat: one command builds a demo archive (SG-64)`.

## Consegna

- [ ] Suite intera e confronto con la v1 (comandi di `verify.yml`), con `caffeinate -dis`.
- [ ] Generazione completa di 120 giorni, aperta nell'app: tempo, spazio e screenshot del Recap e di una notte nella PR.
- [ ] Revisione indipendente con `ponytail-review`, poi PR con `Closes #130`.
