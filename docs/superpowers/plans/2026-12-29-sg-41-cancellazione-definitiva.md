# SG-41 - Eliminare per sempre una notte, e cosa fare in caso di incidente

> **Per gli agenti:** eseguire con `executing-plans` un task alla volta, con `tdd` e `ponytail`, poi un revisore indipendente sul commit finale. I passi usano le caselle `- [ ]`.

## In parole semplici

Oggi "Escludi la notte" la nasconde ma tiene tutto. Con questo ticket una notte esclusa si può anche eliminare per sempre: prima si vede cosa sparisce e cosa resta, poi si conferma. In più si scrive una guida per quando qualcosa va storto.

Issue [#58](https://github.com/vincenzojrs/SleepGuardian/issues/58). Prerequisito SG-37, già chiuso. Il 29 dicembre 2026 il proprietario ha scelto di costruire la cancellazione definitiva nella 2.0.

**Specifica:** [invariante 6](../specs/2026-12-22-sleep-guardian-2.md): "Spiegare cosa rimane nelle versioni e nei backup e prevedere rimozione definitiva separata con anteprima."

## Scelte da approvare con questo piano

1. **Due passi.** In parole semplici: prima si esclude, poi si elimina. Il pulsante "Elimina per sempre" sta in Impostazioni, accanto a "Ripristina": non si può premere per sbaglio guardando una notte.
2. **I file condivisi restano.** In parole semplici: alcuni file della scheda SD servono a più notti. Lo `STR.edf` contiene il riassunto giornaliero e le impostazioni di tutte; un file Philips può stare a cavallo di mezzogiorno. Restano intatti, quindi quel riassunto resta sul disco, e l'anteprima lo dice. Riscriverli vorrebbe dire modificare gli originali: scartato.
3. **Non torna rileggendo la scheda SD.** In parole semplici: l'app si ricorda che l'hai eliminata. In Impostazioni c'è "Consenti di reimportarla": da lì, al prossimo import della SD, tornano i dati del ventilatore. Note, Polar e sensori eliminati non tornano.
4. **Le copie non si toccano.** In parole semplici: cartella sincronizzata, backup e ZIP già fatti contengono ancora la notte. L'anteprima lo dice e la guida spiega come rifare le copie da zero in una cartella vuota. Cancellarle in automatico può distruggere il lavoro di un secondo Mac o l'unico backup buono.
5. **Restano anche** la cartella della v1 e, dopo una migrazione, i file conservati così com'erano (`files/`, `markers.json` e simili). L'anteprima lo dice.
6. **Formato dell'archivio: browser 10, portatile 11.** In parole semplici: serve un elenco delle notti eliminate. Gli archivi di oggi si convertono da soli; dopo, il codice precedente non li apre più. L'elenco entra anche nelle copie cifrate; le copie fatte prima si leggono come prima.

## Global Constraints

- Solo dati sintetici. Nessuna dipendenza nuova.
- Testi in italiano, trattino `-`, niente emoji.
- Ogni scrittura è atomica e parte da una revisione attesa (ADR 0001).
- Nel dubbio non si cancella (ADR 0012).
- Parole dell'interfaccia: "Elimina per sempre", "Notti eliminate", "Consenti di reimportarla".

## Punti di test

Da confermare con il piano: le funzioni pubbliche dell'archivio (con `tests/memory-backend.js`), il server locale via HTTP, la pagina in Chromium.

## Review Focus

1. **Reimport della stessa SD dopo l'eliminazione:** la notte non ricompare e i suoi file non tornano sul disco (Task 3).
2. **File condiviso con la notte accanto:** la notte accanto ha gli stessi numeri e le stesse curve di prima (Task 1 e 2).
3. **Nota aggiunta tra anteprima e conferma, anche da un'altra scheda:** conflitto, non si elimina niente (Task 2).
4. **Notte di solo riepilogo, riconsentita:** torna anche se lo `STR.edf` non è cambiato (Task 3).
5. **Versione di un secondo Mac o backup precedente, caricati dopo:** la notte torna, e l'interfaccia lo aveva detto (Task 5).

## File

| File | Compito |
|---|---|
| `archive/removal.js` (nuovo) | Decidere cosa si elimina e cosa resta. Funzioni pure |
| `archive/archive.js` | Anteprima, eliminazione, riconsenso; l'import salta le eliminate |
| `archive/browser.js`, `archive/portable.js`, `local/server.py` | Elenco delle eliminate e cancellazione in una sola transazione |
| `archive/published.js`, `archive/folder.js`, `archive/backup.js` | L'elenco nelle copie cifrate |
| `app/app.js`, `app/index.html` | Pulsanti, anteprima e conferma in Impostazioni |
| `docs/incidenti.md` (nuovo) | La guida |

## Task 0: preparazione

- [ ] ADR `docs/architecture/decisions/0014-eliminazione-definitiva.md` con le scelte approvate, e il suo richiamo in ADR 0001 e 0005.
- [ ] Riga 41 del piano dei ticket e testo della issue #58: aggiungere la cancellazione definitiva ai criteri.
- [ ] Commit `docs: plan definitive removal of a night (SG-41)`.

## Task 1: decidere cosa si elimina

**Files:** Create `archive/removal.js`, `tests/removal.test.js`.

**Produces:** `plan(key, {sources, polar, annotations, removed}) -> {sources:[{operation,path,size}], kept:[path], polar:[id], notes:[id], media:number, bytes:number}`

Regole:
- originali della scheda: si guardano tutte le versioni di un percorso insieme. Si eliminano solo se l'unione dei loro `keys` non è vuota e sta in `removed` più `key`. `STR.edf` e `PROP.*` non si eliminano mai;
- registrazioni Polar e sensori con `night === key`, anche nascoste, con gli originali sotto `POLAR/<id>/` o `SENSOR/<id>/`;
- note con `night === key`.

- [ ] Test rossi: `file della sola notte` (eliminato), `file Philips su due notti` (in `kept`; eliminato quando l'altra notte è già in `removed`), `versione vecchia che serve a un'altra notte` (restano tutte), `STR e PROP` (mai), `Polar e sensore della notte, anche nascosti`, `file della migrazione senza keys` (in `kept`).
- [ ] Implementare, `node --test tests/removal.test.js` verde, commit `feat: plan what a definitive removal deletes (SG-41)`.

## Task 2: eliminare, nei due archivi

**Files:** Modify `archive/archive.js`, `archive/browser.js`, `archive/portable.js`, `local/server.py`, `tests/memory-backend.js`; test in `tests/removal.test.js`, `tests/server.test.js`, `tests/browser/archive.test.js`.

**Consumes:** `plan` del Task 1.

**Produces:**
- backend: `removed() -> [key]`; `removeNight(expected, key, {sources, polar, notes})`; `allowNight(expected, key)`
- server: `GET /api/removed`, `POST /api/removed` con `{expected, key, sources, polar, notes}` o `{expected, key, allow: true}`
- archivio: `previewRemoval(key) -> {...plan, revision, folder:boolean, backup:boolean}`; `removeNight(key, shown)`; `getRemoved()`; `allowNight(key)`

Comportamento:
- si elimina solo una notte già esclusa, altrimenti errore `NOT_EXCLUDED`;
- `removeNight` usa lo stesso blocco degli import, rifà il piano e, se è diverso da `shown`, dà `CONFLICT`;
- una sola transazione toglie riga del catalogo, Glasgow, note, registrazioni e originali, aggiunge la chiave alle eliminate e aumenta la revisione. La chiave resta tra le escluse;
- allegati e file si cancellano solo a transazione conclusa e solo se nessun'altra riga li usa;
- sul portatile, dopo, `VACUUM`: le righe cancellate non restano nel file del database;
- `getExcluded` non elenca le eliminate; `restoreNight` su un'eliminata dà errore;
- con la cartella bloccata da una versione più recente di un altro Mac, errore `NOT_EDITOR`.

- [ ] Test rossi: `dopo l'eliminazione non restano catalogo, Glasgow, note, allegati, registrazioni e originali della notte`, `la notte accanto è identica` (catalogo e campioni), `notte non esclusa rifiutata`, `nota aggiunta dopo l'anteprima: CONFLICT, niente cambia`, `allegato usato anche da un'altra notte resta`, `arresto prima della conclusione: tutto resta`. Sul server anche: `il testo della nota non è più nei byte di archive.sqlite`.
- [ ] Implementare, prove verdi, commit `feat: delete an excluded night for good (SG-41)`.

## Task 3: import e riconsenso

**Files:** Modify `archive/archive.js` (`newFiles`, `store`); test in `tests/removal.test.js`.

Comportamento:
- un file nuovo i cui `keys` stanno tutti tra le eliminate non si salva;
- una notte eliminata non si ricostruisce, neanche da un file condiviso;
- l'esito dell'import ha `removed: number`, e il messaggio dice "N eliminate, non reimportate";
- ogni notte non eliminata che ha originali salvati e nessuna riga di catalogo si ricostruisce. Serve al riconsenso di una notte di solo riepilogo.

- [ ] Test rossi: Review Focus 1, 2 e 4, più `dopo il riconsenso il reimport riporta la notte, senza note`.
- [ ] Implementare, prove verdi, commit `feat: keep removed nights out of later imports (SG-41)`.

## Task 4: pagina

**Files:** Modify `app/app.js`, `app/index.html`; test in `tests/browser/page.test.js`.

- In Impostazioni, ogni notte esclusa ha "Ripristina" ed "Elimina per sempre".
- "Elimina per sempre" apre l'anteprima: quante note, allegati, registrazioni e file spariscono e quanto spazio; quali file condivisi restano e perché; dove restano copie (cartella sincronizzata, backup, ZIP, cartella della v1). Poi "Elimina" o "Annulla".
- Elenco "Notti eliminate", ognuna con "Consenti di reimportarla".

- [ ] Test rossi: `annullare non cambia niente`, `eliminare sposta la notte tra le eliminate`, `riconsentire e reimportare la riporta`, `errore del server mostrato`, `comandi disattivati durante una scrittura`, `raggiungibile da tastiera`.
- [ ] Implementare, prove verdi, schermate sintetiche per la PR, commit `feat: delete a night from the settings (SG-41)`.

## Task 5: copie

**Files:** Modify `archive/published.js`, `archive/folder.js`, `archive/backup.js` se serve; test in `tests/published.test.js`, `tests/folder.test.js`, `tests/backup.test.js`.

- L'elenco delle eliminate è una tabella `removed` del manifesto; se manca (copie precedenti) vale vuota.
- Caricare o ripristinare una versione porta con sé il suo elenco.

- [ ] Test rossi: `la versione nuova non nomina più i blocchi degli originali eliminati`, `un secondo Mac che la carica perde gli stessi file`, `ripristino da un backup nuovo: la notte non c'è`, `ripristino da un backup precedente: la notte c'è`, `cartella nuova e vuota più "Ripubblica": la notte non è in nessun blocco`, `backup in una cartella nuova: lo stesso`.
- [ ] Se "Ripubblica" o il backup in una cartella vuota non bastano a rifare una copia pulita, fermarsi e chiedere.
- [ ] Implementare, prove verdi, commit `feat: carry removed nights into encrypted copies (SG-41)`.

## Task 6: incidenti

**Files:** Create `docs/incidenti.md`; Modify `README.md`.

Per ogni caso: cosa è successo, cosa è al sicuro, cosa fare passo per passo.

1. Mac perso o rubato.
2. Chiave di recupero persa.
3. Account cloud violato.
4. Cartella sincronizzata o archivio rovinati.
5. Dato sanitario finito per errore in GitHub.
6. Una notte da far sparire anche dalle copie.

- [ ] Provare i casi 1, 4 e 6 su dati sintetici (ripristino in un archivio vuoto, copia alterata, copie rifatte) e scriverne l'esito nella PR.
- [ ] Per il caso 3 verificare se l'app permette di ripartire con una chiave nuova (ADR 0002). Se non lo permette, fermarsi e chiedere.
- [ ] README: uso di "Elimina per sempre" e collegamento alla guida. Commit `docs: describe removal and incidents (SG-41)`.

## Task 7: consegna

- [ ] Tutti i comandi di `.github/workflows/verify.yml`, dalla radice.
- [ ] Sensibilità, in locale: rompere un punto alla volta e vedere fallire le prove (regola dei file condivisi, controllo dell'anteprima, filtro dell'import, `VACUUM`).
- [ ] Revisione indipendente con `ponytail-review`, al massimo tre cicli. PR con "Closes #58".

## Fuori

- Cancellare in automatico versioni e blocchi nella cartella sincronizzata o nel backup.
- Modificare `STR.edf` e gli altri file condivisi.
- Cancellazione sicura del disco: su un disco SSD e in Time Machine i byte possono restare. Protegge FileVault.
- Eliminare una singola registrazione Polar o un singolo sensore.
