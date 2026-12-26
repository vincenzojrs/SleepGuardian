# SG-29 - Migrare gli archivi portatili della v1

## Context

In parole semplici: le tue notti, note e registrazioni Polar stanno ancora nella cartella sincronizzata della v1. Con questo ticket la scegli in Sleep Guardian, vedi un'anteprima e, se confermi, i dati vengono copiati in un archivio vuoto. La cartella della v1 viene solo letta, mai modificata.

Issue #46, ticket grande. Prerequisiti (SG-19, 20, 23, 28) già su `main`. Ramo `feat/sg-29-migrazione` da `origin/main`.

## Scelte già prese da te (2026-12-26)

| Tema | Scelta |
|---|---|
| Sorgente | Solo la cartella sincronizzata (ultima pubblicazione, `latest.json`) |
| Destinazione | Solo archivio vuoto: anteprima, poi tutto o niente |
| Dati senza posto | File dentro l'archivio, non mostrati |
| Scarto e deriva | Applicati alla conversione, record originale conservato |

## Da approvare con questo piano

1. **Archivio di prova temporaneo.** La conversione avviene in un archivio IndexedDB a parte, con lo stesso codice dell'import normale. L'anteprima mostra quindi il risultato vero. Alla conferma passa nell'archivio finale con la stessa transazione unica del ripristino backup. Serve spazio temporaneo nel browser pari all'archivio, anche sul Mac.
2. **Nuovo formato persistente: notti "trattenute".** Quando nella v1 hai cancellato una notte, i file condivisi con altre notti sono stati sostituiti da JSON già interpretati (`_retained_`). Li salvo riuniti, uno per file originale, con un'intestazione `sleepGuardianV1` che il lettore riconosce dal contenuto. Senza questo si perderebbero le altre notti.
3. **File `V1/` nell'archivio.** Conservo stima del sonno, preferenze, analisi, esclusioni, note e registrazioni originali della v1, e tutto ciò che non si converte. Sono esclusi dalla logica degli import, ma entrano in backup e cartella sincronizzata.
4. **Vecchia pubblicazione v1 (SQLite).** Il browser non legge SQLite: scrivo un lettore minimo, sola lettura, senza librerie. L'alternativa (passare dal server) funzionerebbe solo sul Mac.
5. **Cosa blocca e cosa no.** Un file mancante o alterato, o una versione sconosciuta, blocca tutto. Un elemento leggibile ma non convertibile (per esempio una registrazione senza sovrapposizione) è elencato nell'anteprima e conservato in `V1/`: decidi tu se confermare.
6. **ADR 0008** con i punti sopra.

Nessuna dipendenza nuova.

## Come si converte

| v1 | Sleep Guardian |
|---|---|
| `files` (originali) | `importSources`, con impronta verificata contro l'id della v1 |
| `files` derivati `_retained_` | Lettore nuovo (punto 2). Per lo STR i giorni mancanti restano vuoti (`Duration` assente) |
| `markers` | `saveAnnotation`: inizio = fine = `time`, `note` diventa il testo, media con impronta |
| `external` Polar | `importPolar`: ricostruisco i CSV (anche ECG compresso, verificando `source_sha256`), riscrivo `session.json`, `clock:'follow'` come la v1 |
| `external` altri | `importSensor` da CSV con tempi già corretti (formula `alignChannel` della v1), fuso `+00:00`, frequenza dal passo |
| `tombstones` | Notti escluse, scritte direttamente nelle tabelle finali (la notte può non avere più dati) |
| `analysis`, `preferences` | `V1/`. Glasgow e riepiloghi si ricalcolano e si confrontano con quelli salvati |

**Anteprima:** notti, originali, note e allegati, registrazioni, esclusioni, risultati del sonno conservati, elementi non convertiti, differenze di Glasgow e medie rispetto ai valori salvati dalla v1.

**Ritorno alla sorgente:** la v1 resta com'era. Per rifare la migrazione si elimina il nuovo archivio.

## File

| File | Modifica |
|---|---|
| `archive/v1.js` (nuovo) | Legge la pubblicazione (puntatore, manifesto, oggetti, blob, blocchi compressi) e verifica le impronte |
| `engine/sqlite.js` (nuovo) | Lettore minimo della tabella `records` per lo schema 1 |
| `engine/v1-retained.js` (nuovo), `archive/reader.js` | Lettore dei derivati |
| `archive/migrate.js` (nuovo) | Conversione nell'archivio di prova, rapporto, trasferimento |
| `archive/archive.js` | `papSources` ignora `V1/`; operazione di migrazione col lucchetto `writing` |
| `local/server.py` | `adopt` di un ripristino accetta intestazione delle chiavi assente |
| `app/migrate.js`, `app/migrate-worker.js` (nuovi), `app/index.html`, `app/app.js` | Riquadro visibile solo con archivio vuoto: cartella, anteprima, Conferma e Annulla |
| `tests/v1.test.js`, `tests/browser/migrate.test.js` (nuovi), `tests/server.test.js` | Prove |
| ADR 0008, indice, `README.md`, `docs/superpowers/plans/2026-12-26-sg-29-migrazione.md` | Documenti |

Si riusano: `fill` (`archive/folder.js`), `openArchive(nome)` (`archive/browser.js`), `adopt`, `importSources`, `importPolar`, `importSensor`, `saveAnnotation`, `analyzeGlasgow`, `through`/`hex` (`engine/polar-blocks.js`), `extractV1` (`tools/v1.js`).

## Passi (tdd: prova rossa, codice minimo, verde, commit)

1. Ramo, piano e ADR 0008.
2. **Pubblicazioni di prova autentiche:** avvio la v1 vera (tag `v1-portable`, via `extractV1`) con dati sintetici e creo note con immagine e video, Polar in chiaro e compresso, una notte cancellata con STR condiviso. Schema 1 e canale con `offset`/`ppm` si costruiscono nella prova, perché l'app v1 di oggi non li produce.
3. Lettura della pubblicazione v2 e v3. Casi negativi: oggetto o blob mancante o alterato, schema 4, puntatore e manifesto discordanti.
4. Schema 1 (SQLite), provato contro file creati da `sqlite3`, con pagine di overflow.
5. Lettore dei derivati: le altre notti hanno gli stessi numeri della v1.
6. Conversione: originali, esclusioni, note, Polar, sensori, `V1/`.
7. Trasferimento in browser e portatile. Annullamento, quota esaurita e archivio non vuoto lasciano tutto com'era; l'archivio di prova si elimina.
8. Pagina e anteprima in Chromium.
9. README: chiudere la v1 con "Save and close", migrare, tornare indietro, limiti.
10. Suite intera, PR con `Closes #46`, revisore indipendente con `ponytail-review` (massimo tre cicli). Il merge resta a te.

Durante lo sviluppo lancio solo le prove toccate, la suite intera prima della consegna, e uso `caffeinate -dis` nei lavori lunghi (tue regole in memoria).

## Verifica

- Dalla radice: `node --test tests/*.test.js`, `node tools/check-v1.js`, `node --test tests/browser/*.test.js`, `bash tools/check-docker.sh`. CI verde sul commit finale.
- Confronto con la v1 sugli stessi dati sintetici: notti, impronte, note, media, esclusioni, statistiche, Glasgow, allineamento Polar e sensori.
- Cartella sorgente identica byte per byte dopo la migrazione.

## Rischi e limiti

- **Dati veri non provati.** In parole semplici: provo solo con dati inventati. Il collaudo sul tuo archivio è SG-31.
- **Spazio.** In parole semplici: serve posto nel browser per una seconda copia temporanea. Se manca, si ferma senza cambiare nulla.
- **`session.json` ricostruito.** In parole semplici: la v1 non conserva il file originale di Polar, solo il suo contenuto. Il dato è lo stesso, i byte no.
- **Ticket grande.** In parole semplici: se la modifica diventa troppo difficile da rivedere, mi fermo e ti propongo di dividerla.
