# 0014. Eliminare per sempre una notte

**Stato:** approvata
**Sostituisce:** nessuna. Completa [0001](0001-contratto-e-formato-di-archivio.md) e [0005](0005-formato-pubblicato.md)

## Contesto

"Escludi la notte" (SG-20) nasconde e conserva. La [specifica](../../superpowers/specs/2026-12-22-sleep-guardian-2.md) chiede anche una rimozione definitiva separata, con anteprima. Alcuni originali servono a più notti: lo `STR.edf` e i file Philips a cavallo di mezzogiorno.

## Alternative

- Riscrivere i file condivisi senza la notte: modifica gli originali.
- Cancellare in automatico le versioni nella cartella sincronizzata e nei backup: può distruggere il lavoro di un secondo Mac o l'unico backup buono.
- Rimandare la funzione alla 2.1: scartato dal proprietario il 29 dicembre 2026.

## Scelta

- Si elimina solo una notte già esclusa, dopo un'anteprima.
- Spariscono riepilogo, Glasgow, note, allegati, registrazioni Polar e sensori della notte, e gli originali della scheda che servono solo a lei. `STR.edf`, `PROP.*` e i file condivisi restano.
- L'archivio ricorda le notti eliminate: un import non le ricostruisce. Il proprietario può consentire di reimportarle; tornano solo i dati del ventilatore.
- Le copie già fatte (cartella sincronizzata, backup, ZIP) non si toccano. Per toglierla anche da lì si rifanno da zero in una cartella vuota.
- Restano anche la cartella della v1 e i file conservati dalla migrazione.
- L'archivio passa allo schema 10 nel browser e 11 nel portatile. Il manifesto ha in più la tabella `removed`, con il solo gruppo `all`; se manca vale vuota.

## Motivazione

La cancellazione non torna indietro: si cancella solo ciò che è certamente di quella notte, e solo sul posto.

## Conseguenze

- Il riassunto giornaliero della notte eliminata resta nello `STR.edf`.
- "Per sempre" vale per l'archivio di lavoro, non per le copie finché non si rifanno.
- Il codice precedente non apre gli archivi convertiti, ma legge le copie nuove ignorando `removed`: tutti i Mac vanno aggiornati prima di eliminare.
- I file conservati dalla migrazione dalla v1 restano interi, note comprese: l'anteprima lo dice.
- Disco SSD e Time Machine possono conservare i byte: protegge FileVault.

## Test

Quelli del [piano di SG-41](../../superpowers/plans/2026-12-29-sg-41-cancellazione-definitiva.md).

## Ritorno

Una notte eliminata si recupera solo da una copia precedente o dalla scheda SD.
