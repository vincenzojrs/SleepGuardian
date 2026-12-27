# 0008. Migrazione dell'archivio portatile v1

**Stato:** approvata
**Sostituisce:** nessuna. Completa [0001](0001-contratto-e-formato-di-archivio.md) e [0007](0007-backup-e-ripristino.md)

## Contesto

I dati della v1 portatile stanno nella cartella sincronizzata, in tre schemi di pubblicazione: database SQLite (1), oggetti compressi (2) ed ECG compresso (3). Dopo la cancellazione di una notte la v1 sostituisce i file condivisi con altre notti con JSON già interpretati (`_retained_`), e gli originali non ci sono più.

## Alternative

- Leggere anche la cartella di lavoro della v1: serve il suo database, solo sul Mac, per modifiche che basta pubblicare prima.
- Migrare sopra dati esistenti: richiede regole per doppioni e conflitti.
- Scrivere direttamente nell'archivio finale: la conversione usa più operazioni, e un'interruzione lascerebbe metà dati.
- Leggere lo schema 1 dal server Python: funzionerebbe solo sul Mac.
- Una tabella nuova per i dati senza posto: cambia il formato dei tre archivi.

## Scelta

- **Sorgente:** l'ultima pubblicazione della cartella sincronizzata (`latest.json`), solo letta. Ogni file si verifica con la sua impronta. Un file mancante o alterato, o uno schema sconosciuto, ferma tutto.
- **File di backup** (SG-30): in alternativa alla cartella si sceglie lo ZIP v4, il JSON v3 o il backup del browser (`pap-local-v2`). Si converte come la pubblicazione. ZIP e JSON v3 si verificano con le loro impronte; il backup del browser non ne ha una: si controllano struttura e impronte degli originali, e l'anteprima lo dice.
- **Destinazione:** solo un archivio vuoto, con la transazione unica del ripristino (0007). La conversione avviene prima in un archivio IndexedDB temporaneo, con lo stesso codice dell'import: l'anteprima mostra il risultato vero.
- **Schema 1:** lettore minimo di SQLite, sola lettura, senza librerie.
- **Derivati `_retained_`:** un file per ogni originale, JSON `{"sleepGuardianV1":1,"parts":[...]}` con le parti della v1. Il lettore lo riconosce dal contenuto, qualunque sia il nome.
- **Dati senza posto:** originali con percorso `V1/...`: `analysis.json`, `preferences.json`, `tombstones.json`, `markers.json`, `external.json` (i record della v1 così come sono), `files/...` per i file non convertiti e `blobs/...` per gli allegati che i record non convertiti citano. Non contano per notti e import; entrano in backup e cartella sincronizzata.
- **Scarto e deriva** dei canali non Polar: applicati ai tempi come nella v1 (`alignChannel`). Il record originale resta in `V1/external.json`.
- **Polar:** `session.json` si riscrive dal contenuto conservato dalla v1; i byte originali non esistono più.

## Motivazione

Un solo percorso di import, quindi gli stessi numeri. Nessun formato degli archivi cambia, salvo i due nuovi tipi di originale.

## Conseguenze

- Serve spazio temporaneo nel browser pari all'archivio, anche con il server sul Mac.
- Un elemento leggibile ma non convertibile non ferma la migrazione: l'anteprima lo elenca e resta in `V1/`.
- Gli originali `V1/` e i derivati non si tolgono.
- Cartella e backup non si uniscono: la destinazione è un archivio vuoto.
- Un backup del browser non elenca le notti cancellate: non restano escluse.
- Un JSON oltre il limite di stringa del browser (in Chromium circa 512 MiB) si legge solo in un altro browser, per esempio Firefox. La v1 in Chromium non riesce a esportare un file così grande: per quegli archivi il backup del browser non esiste.
- Lo ZIP si legge anche in formato ZIP64.
- L'anteprima elenca ogni file della scheda non importato e parte dalle analisi salvate dalla v1, quindi vede anche una notte mancante.

## Test

- Pubblicazioni fatte dalla v1 vera (schema 2 e 3) con dati sintetici; schema 1 costruito con `sqlite3`.
- Oggetto o blob mancante o alterato, schema sconosciuto, archivio non vuoto, annullamento: archivio invariato.
- Backup fatti dalla v1 portatile e dalla v1 browser vere; JSON v3 ricostruito dagli stessi dati. File alterati, troncati o di versione sconosciuta: archivio invariato.
- La sorgente resta identica.

## Ritorno

La v1 resta com'era. Per rifare la migrazione si elimina il nuovo archivio.
