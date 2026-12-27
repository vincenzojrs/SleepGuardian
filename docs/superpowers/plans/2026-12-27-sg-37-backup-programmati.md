# SG-37 - Verificare backup programmati e recupero

> **Per chi esegue:** `executing-plans` in questa sessione, con `tdd` e `ponytail`; poi un revisore indipendente.

## Context

In parole semplici: oggi il backup si fa solo se te ne ricordi, l'app non sa quando hai fatto l'ultimo e la cartella cresce per sempre. Con questo ticket l'app avvisa dopo un mese, dice qual è l'ultimo backup davvero valido, tiene 12 copie mensili, fa vedere cosa toglierebbe prima di toglierlo e ogni tre mesi ti guida a provare che il recupero funziona.

Issue #54. Prerequisiti SG-27 e SG-28 su `main`. Sblocca SG-41, SG-43 e SG-44 (che hanno anche altri prerequisiti). Regola di partenza: [ADR 0011](docs/architecture/decisions/0011-senza-server-telefono-e-link.md) (mensile, 12 copie, avviso dopo un mese) e la specifica.

## Decisioni già prese da te (2026-12-27)

| Tema | Scelta |
|---|---|
| Scadenza | Avviso e un clic, sulla cartella ricordata. Niente parte da solo |
| Pulizia | Solo la cartella del backup |
| ZIP (browser e Docker) | Vale solo dopo che l'app lo ha riletto per intero |
| Prova trimestrale | Guidata: riscrivi la chiave, l'app rilegge ogni file. Non scrive nell'archivio |

## Da approvare con questo piano

1. **Quali copie restano.** Per ognuno degli ultimi 12 mesi che hanno un backup, la versione integra più recente. Se fai tre backup a dicembre, la pulizia propone di togliere i primi due. L'ultima versione resta sempre.
2. **Una versione incompleta non conta tra le 12 e non si tocca**: potrebbe ripararsi al backup successivo. Se di una versione non si riesce a leggere nemmeno l'elenco dei file, la pulizia si ferma e lo dice: non può sapere quali blocchi usa.
3. **La pulizia si conferma ogni volta**, dopo l'anteprima. Mai automatica.
4. **"Valido" vuol dire riletto.** Oggi i blocchi appena scritti non si rileggono: ora sì, prima di dichiarare riuscito il backup. Il primo costa una lettura in più, i successivi quasi nulla. Lo stesso controllo passa sulle versioni conservate.
5. **Cosa si salva in più**: cartella, ultimo backup valido, ultimo esito, ultima prova. Sul Mac una tabella nuova, nel browser una voce in `meta`. La versione degli archivi non cambia: il codice precedente ignora queste voci. Non entrano nella copia cifrata.
6. **Senza nessun backup** e con dati presenti l'avviso compare subito, non dopo un mese.
7. **Gli ZIP vecchi li togli tu**: l'app non può cancellare file scaricati. Il README dice di tenerne 12.

I punti finiscono in un nuovo ADR (0012, o il primo numero libero) che completa 0007. Nessuna dipendenza nuova; formato cifrato invariato.

## Come funziona

**Avviso**, in alto nella pagina iniziale, e dettaglio nel riquadro "Backup":

| Situazione | Cosa si vede |
|---|---|
| Entro un mese | Solo nel riquadro: data dell'ultimo valido e della prossima scadenza |
| Mai, o oltre un mese (anche dopo mesi a Mac spento) | Avviso con l'ultimo valido e "Fai il backup ora" |
| Ultimo tentativo fallito o interrotto | In più, quando e perché. La data dell'ultimo valido non cambia |
| Disco non collegato | "Collega il disco" e "Scegli un'altra cartella". Nessuna scrittura |
| ZIP scaricato ma non riletto | "Seleziona il file scaricato per controllarlo" |
| Tre mesi senza prova | "Prova il recupero" |

La scadenza è un mese di calendario (31 gennaio -> 28 febbraio). Una data nel futuro, per un orologio sbagliato, vale come scaduta. L'avviso si aggiorna anche se la pagina resta aperta per giorni.

**Cartella ricordata.** Prima di scrivere, la cartella deve contenere `archive.json` di questo archivio. Una cartella vuota al posto del disco staccato non riceve un primo backup per sbaglio: per iniziarne uno nuovo si sceglie la cartella a mano.

**ZIP.** Si accetta solo se è di questo archivio e ogni file torna con la sua impronta. Conta la data in cui la copia è stata fatta, non quella del controllo, e uno ZIP più vecchio non fa tornare indietro l'ultimo valido.

**Pulizia** (solo cartella sul Mac).

1. L'app legge tutte le versioni con la chiave e calcola i blocchi usati da quelle che restano.
2. Anteprima: versioni che restano, versioni da togliere, blocchi non usati, spazio liberato.
3. Alla conferma ricalcola tutto; se è cambiato qualcosa si ferma e rimostra l'anteprima.
4. Toglie prima i manifesti, poi i blocchi. Interrotta a metà, le versioni conservate sono integre e la pulizia dopo finisce il lavoro.

**Prova di recupero.** Chiave riscritta a mano, anche se il dispositivo la conosce già; poi ogni originale e allegato si decifra e si confronta con `sha256`, un file per volta, con "Annulla". Sul Mac legge la cartella ricordata, altrove lo ZIP scelto.

## File

| File | Modifica |
|---|---|
| `archive/schedule.js` (nuovo) | Funzioni pure: scadenza a un mese e a tre, versioni da conservare |
| `archive/backup.js` | Rilettura dopo la scrittura in `createBackup`; `verify`, `cleanupPreview`, `cleanup` |
| `archive/archive.js` | Le operazioni nuove sotto `backup`, con il lucchetto `writing`; esito salvato prima, a fine lavoro e in caso di errore |
| `archive/portable.js`, `archive/browser.js` | Leggere e salvare lo stato del backup; sul portatile anche elenco e cancellazione |
| `local/server.py` | Tabella dello stato; cartella ricordata e ricontrollata a ogni uso contro dati e cartella sincronizzata; `GET /api/backup/list`, `DELETE /api/backup/file` solo per `blocks/` e `revisions/` |
| `app/backup.js`, `app/backup-worker.js`, `app/app.js`, `app/index.html` | Avviso, "Fai il backup ora", controllo dello ZIP, anteprima della pulizia, prova |
| `tests/schedule.test.js` (nuovo), `tests/backup.test.js`, `tests/server.test.js`, `tests/browser/backup.test.js` | Prove |
| ADR nuovo, rimando nello 0007 e nello 0006, indice, `README.md`, questo piano in `docs/superpowers/plans/2026-12-27-sg-37-backup-programmati.md` | Documenti |

Si riusano `contents`, `summary` (`archive/folder.js`), `folderTarget`, `openSource`, `versions` (`archive/backup.js`), `publishedBackend`, `openSeal`, `askKey` (`app/keys.js`), `folder_path`, `folder_list` e `pick` del server, `PICKER` e i dati di `tests/synthetic/`.

## Review Focus

1. **Mai cancellare un blocco usato** da una versione conservata o incompleta; nel dubbio non si cancella nulla.
2. **Una copia guasta non prende il posto di una integra** nello stesso mese.
3. **Disco staccato:** nessuna scrittura nella cartella vuota rimasta al suo posto.
4. **Ultimo valido:** cambia solo dopo la rilettura. Errore, chiusura della pagina o arresto del server non lo spostano.
5. **Cancellazione sul server:** solo file del formato, mai `archive.json` o `latest`, mai collegamenti simbolici.
6. **Stato di un altro archivio:** dopo un ripristino o un cambio di chiave non si mostra come proprio.

## Passi

Per ogni passo: prova che fallisce, codice minimo, prova verde, commit. Durante lo sviluppo solo le prove toccate, suite intera prima della consegna e `caffeinate -dis` nei lavori lunghi (tue regole in memoria).

- [ ] **0. Avvio.** `git fetch`, ramo `feat/sg-37-backup-programmati` da `origin/main` in un worktree separato, così SG-38 e la cartella attuale restano come sono. Piano nella repository. `docs: plan scheduled backups and cleanup (SG-37)`
- [ ] **1. ADR.** `docs: decide backup schedule, retention and cleanup (SG-37)`
- [ ] **2. Scadenze e conservazione.** `feat: decide when a backup is due and which copies stay (SG-37)`
  - mai fatto, un giorno prima, il giorno stesso, mesi dopo, fine mese, data futura;
  - più copie in un mese, mesi saltati, 13 mesi, copia più recente del mese incompleta.
- [ ] **3. Backup riletto e stato.** `feat: record the last valid backup (SG-37)`
  - blocco scritto ma alterato dal disco: il backup non risulta valido;
  - guasto della destinazione, annullamento, SIGKILL del server: ultimo valido invariato, esito detto alla riapertura;
  - riavvio del server: cartella ricordata; cartella vuota, altro archivio o divenuta sincronizzata: rifiutata senza scrivere.
- [ ] **4. Pulizia.** `feat: preview and remove unused backup blocks (SG-37)`
  - dopo la pulizia ogni versione conservata si ripristina per intero;
  - blocco condiviso tra una versione tolta e una conservata: resta;
  - resti di un backup interrotto: tolti;
  - manifesto illeggibile: nessuna cancellazione;
  - interruzione dopo ogni cancellazione: versioni conservate integre, poi si riprende;
  - backup nuovo tra anteprima e conferma: si ferma.
- [ ] **5. Controllo dello ZIP e prova di recupero.** `feat: verify a backup by reading it back (SG-37)`. ZIP troncato, alterato, di un altro archivio, più vecchio; chiave errata; annullamento. In ogni caso archivio invariato.
- [ ] **6. Pagina.** `feat: remind, clean up and test backups from the page (SG-37)`. In Chromium, con l'orologio simulato:
  - Mac: backup, un mese dopo avviso, un clic, avviso sparito;
  - disco tolto: avviso, poi ricollegato;
  - browser: ZIP scaricato, non ancora valido, riselezionato, valido;
  - anteprima, conferma e ripristino della copia più vecchia rimasta in un Mac vuoto;
  - prova trimestrale con chiave giusta ed errata.
- [ ] **7. Disco simulato, in locale.** Immagine `hdiutil` nella cartella temporanea della sessione, dati sintetici: disco staccato e ricollegato, disco pieno, 13 mesi di copie, pulizia, ripristino dal solo disco.
- [ ] **8. Documenti.** README: promemoria, 12 copie, pulizia, controllo dello ZIP, prova trimestrale; via la frase che li dava per mancanti. `docs: describe scheduled backups (SG-37)`
- [ ] **9. Sensibilità, in locale.** Rompere un punto alla volta e vedere fallire le prove: blocchi cancellati prima dei manifesti, versione incompleta contata, rilettura saltata, cartella vuota accettata, conferma senza ricalcolo.
- [ ] **10. Consegna.** `verification-before-completion`, push, PR con `Closes #54`. Revisore indipendente di fascia alta, contesto pulito, `ponytail-review` sul commit finale; massimo tre cicli. Il merge resta a te.

## Verifica

- Dalla radice: `node --test tests/*.test.js`, `node tools/check-v1.js`, `node --test tests/browser/*.test.js`, `bash tools/check-docker.sh` (se Docker è spento lo esegue la CI). CI verde sul commit finale.
- Nella PR, su dati sintetici: tempo del backup con e senza la rilettura, tempo dell'anteprima con 13 versioni, spazio liberato.

## Fuori perimetro

- **Pulizia della cartella sincronizzata.** L'ADR 0006 la rimandava qui: il rimando si aggiorna e propongo un ticket nuovo. La issue la creo solo con il tuo ok.
- Backup automatici senza clic e avvisi ad app chiusa.
- Rimozione definitiva di dati cancellati anche dai backup: SG-41.
- Aspetto finale: SG-43. Qui solo comandi essenziali nel riquadro esistente e una riga di avviso.

## Rischi e ritorno

- **La pulizia cancella file per davvero.** È il punto più delicato: anteprima, ricalcolo e prove di ripristino dopo ogni caso.
- **Le 12 copie condividono i blocchi:** su un solo disco proteggono dagli errori, non dalla rottura del disco.
- **Due browser aperti sullo stesso server** non si vedono tra loro: un backup in uno e una pulizia nell'altro potrebbero scontrarsi. Il README dice di usarne uno solo.
- **Rileggere subito dopo la scrittura** può leggere dalla memoria del Mac e non dal disco: trova errori di scrittura, non tutti i difetti del disco. Li trova il backup del mese dopo.
- **SG-38 in parallelo** può toccare `app/app.js`, `app/index.html` e il README: conflitti piccoli.
- **Ritorno:** revert della PR. Backup e archivi restano leggibili. Le versioni già tolte con la pulizia non tornano.
