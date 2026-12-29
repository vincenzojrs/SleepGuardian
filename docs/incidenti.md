# Cosa fare quando qualcosa va storto

La regola che vale sempre: prima di cancellare o spostare qualcosa, fai una copia della cartella così com'è. La scheda SD del ventilatore resta la fonte di partenza.

## 1. Mac perso o rubato

**Al sicuro:** il disco è protetto da FileVault; cartella sincronizzata e backup sono cifrati.

1. Sul Mac nuovo avvia Sleep Guardian.
2. In Impostazioni ripristina dal backup (cartella o ZIP) con la chiave di recupero. In alternativa scegli la cartella sincronizzata, scrivi la chiave e carica la versione.
3. Se la chiave di recupero era conservata solo sul Mac perso, i dati cifrati non si aprono: reimporta la scheda SD. Note e allegati si recuperano solo dalle copie.
4. Se pensi che qualcuno possa sbloccare il Mac, cambia la password del cloud e rifai le copie con una chiave nuova (caso 3).

## 2. Chiave di recupero persa

**Al sicuro:** il Mac che già usi legge ancora i dati.

L'app non può mostrare di nuovo la chiave. Rifai le copie con una chiave nuova:

1. In Impostazioni, "Cambia cartella" e scegli una cartella vuota.
2. Conserva la chiave nuova nel gestore di password o su carta e riscrivila per conferma.
3. Fai un backup in un'altra cartella vuota.
4. Solo quando le copie nuove sono complete, elimina quelle vecchie: senza la chiave non servono più.

## 3. Account cloud violato

**Al sicuro:** chi entra nell'account vede file cifrati. Non legge senza la chiave. Può però cancellarli: per questo serve il backup indipendente.

1. Cambia la password del cloud e chiudi le sessioni aperte.
2. Controlla che il backup indipendente si apra ("Prova di ripristino").
3. Se anche la chiave di recupero può essere uscita (per esempio era nello stesso account), rifai le copie con una chiave nuova, come nel caso 2. Ciò che è già stato scaricato resta leggibile con la chiave vecchia.

## 4. Cartella sincronizzata o archivio rovinati

**Cartella arrivata a metà o tornata indietro:** l'app lo dice e non pubblica. Aspetta che il cloud finisca e premi "Ricontrolla". Se il file non arriva, "Ripubblica da questo Mac": il lavoro di un altro Mac resta una versione da scegliere.

**Archivio sul Mac che non si apre:** chiudi Sleep Guardian, sposta altrove la cartella dei dati (non cancellarla), riavvia e ripristina dal backup o carica dalla cartella sincronizzata.

**Backup con un file guasto:** il backup successivo nella stessa cartella riscrive i blocchi che non si rileggono.

## 5. Un dato sanitario finito per errore in GitHub

1. Non fare altri commit sopra senza pensarci: il file resta nella cronologia.
2. Annota commit, file e ora.
3. Decide il proprietario se riscrivere la cronologia: di regola la repository non si riscrive, questo è il caso da valutare a parte.
4. Chiedi a GitHub Support di rimuovere le copie in cache. Considera il dato come già visto.

## 6. Far sparire una notte anche dalle copie

"Elimina per sempre" toglie la notte dall'archivio di lavoro, non dalle copie già fatte ([ADR 0014](architecture/decisions/0014-eliminazione-definitiva.md)).

1. Escludi la notte, poi in Impostazioni "Elimina per sempre".
2. Con un secondo Mac: pubblica, aspetta il cloud e sul secondo carica la versione, prima di continuare.
3. "Cambia cartella" verso una cartella vuota: l'app crea una chiave nuova e pubblica solo ciò che c'è adesso. Il secondo Mac va ricollegato alla cartella nuova con la chiave nuova.
4. Fai un backup in un'altra cartella vuota.
5. Elimina la vecchia cartella sincronizzata, i vecchi backup e gli ZIP, e svuota il cestino del Mac e del cloud.
6. Restano: il riassunto giornaliero nello `STR.edf` (anche sulla scheda SD), la cartella della v1, le copie di Time Machine e le versioni precedenti che il fornitore del cloud conserva.
