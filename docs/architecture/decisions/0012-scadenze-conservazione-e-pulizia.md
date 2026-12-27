# 0012. Scadenze, conservazione e pulizia del backup

**Stato:** approvata
**Sostituisce:** nessuna. Completa [0007](0007-backup-e-ripristino.md)

## Contesto

Il backup di 0007 si fa solo su richiesta: l'app non sa quando è stato fatto l'ultimo e la cartella cresce per sempre. La [specifica](../../superpowers/specs/2026-12-22-sleep-guardian-2.md) chiede un backup mensile, 12 copie, un avviso dopo un mese e una prova di ripristino ogni tre mesi.

## Alternative

- Avvio automatico alla scadenza: blocca import e modifiche quando non lo si è chiesto.
- Pulire anche la cartella sincronizzata: un altro Mac può usare ciò che si cancella. Resta fuori.
- Considerare valido uno ZIP appena scaricato: l'app non sa se il file è arrivato intero.
- Prova di ripristino in un archivio provvisorio: richiede lo spazio di tutto l'archivio.

## Scelta

- **Scadenza:** un mese di calendario dall'ultimo backup valido. Una data nel futuro vale come scaduta. L'app avvisa e offre un clic sulla cartella ricordata: niente parte da solo.
- **Valido:** riletto. Su cartella ogni blocco della versione si rilegge e si autentica prima di dichiarare riuscito il backup. Lo ZIP conta solo dopo che l'app lo ha riletto per intero; la data è quella della copia.
- **Cartella ricordata:** quella dell'ultima copia scritta per intero, non l'ultima scelta nella finestra. Si scrive solo se contiene già l'intestazione di questo archivio. Per iniziarne una nuova si sceglie a mano.
- **Conservazione:** per ognuno degli ultimi 12 mesi che hanno un backup, la versione integra più recente; resta sempre anche l'ultima. Una versione incompleta non conta tra le 12 e non si tocca. Resta anche, oltre le 12, la copia più recente che ha ancora un file che una conservata elenca ma non contiene più.
- **Pulizia:** solo nella cartella del backup, sempre dopo un'anteprima e una conferma. Il client calcola i blocchi usati con la chiave. Se manca l'ultima versione, se un elenco non si legge o se di una versione non si conoscono i file, non si cancella niente. Si cancella solo nella cartella mostrata nell'anteprima. Prima i manifesti, poi i blocchi.
- **Prova:** ogni tre mesi (dal primo backup valido, se mai fatta) si riscrive la chiave e l'app rilegge ogni file dell'ultima versione, confrontandolo con `sha256`. Non scrive nell'archivio.
- **Stato:** cartella, ultimo backup valido, ultimo esito e ultima prova restano sul dispositivo, fuori dalla copia cifrata. La versione degli archivi non cambia.

## Motivazione

Ciò che si dichiara valido è stato letto. La cancellazione è l'unica azione che non torna indietro, quindi nel dubbio non avviene.

## Conseguenze

- Il primo backup su cartella legge una volta in più ciò che ha scritto. Il disco può rispondere dalla memoria del Mac: si trovano gli errori di scrittura, non tutti i guasti, che emergono al backup dopo.
- L'anteprima della pulizia rilegge tutta la cartella.
- Le 12 copie condividono i blocchi: proteggono dagli errori, non dalla rottura del disco.
- Gli ZIP scaricati li conserva e li toglie il proprietario.
- Due browser diversi sullo stesso server non si vedono: la pulizia in uno e un backup nell'altro possono scontrarsi.
- La pulizia della cartella sincronizzata, rimandata da 0006, non è decisa qui.

## Test

- Dopo la pulizia ogni versione conservata si ripristina; interrotta dopo una qualsiasi cancellazione, lo stesso.
- Manifesto illeggibile o backup nuovo tra anteprima e conferma: nessuna cancellazione.
- Blocco scritto guasto, disco staccato, cartella vuota, arresto: l'ultimo backup valido non cambia.

## Ritorno

Il formato non cambia: il codice precedente legge archivi e backup e ignora lo stato. Le versioni già tolte non tornano.
