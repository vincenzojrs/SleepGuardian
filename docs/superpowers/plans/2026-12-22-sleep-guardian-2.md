# Sleep Guardian 2.0 · Piano di implementazione

> **Per gli agenti:** applicare Superpowers Subagent-Driven Development per i ticket assegnati. Usare Executing Plans solo per l'esecuzione individuale concordata. L'avanzamento, dopo la pubblicazione, si segue su GitHub Issues.

**Obiettivo:** consultare cinque anni di dati PAP e sensori con tempi prevedibili, mantenere gli originali e trasferire l'archivio in sicurezza.

**Architettura:** codebase nuova su `main`, con un motore dati portato dalla v1 e due archivi dietro un unico contratto. La v1 (BreathPAPGuardian) resta conservata e utilizzabile fino al rilascio.

**Documenti da leggere insieme:** [specifica e invarianti](../specs/2026-12-22-sleep-guardian-2.md) · [metodo di lavoro, test e rilascio](2026-12-22-engineering.md) · [issue della versione 2](https://github.com/vincenzojrs/SleepGuardian/issues?q=is%3Aissue%20SG-)

## Decisioni del proprietario

| Tema | Scelta |
|---|---|
| Nome | Sleep Guardian. Cambiano nome visibile e repository (`SleepGuardian`), non gli identificativi interni della v1 |
| Codebase | Nuova, su `main`. Versioni attuali conservate con tag e rami `legacy/` |
| Motore dati | Lettori ResMed, Philips, Polar e Glasgow portati con i loro test. Il resto è nuovo |
| Interfaccia | JavaScript senza framework né fase di build, a moduli piccoli |
| Perimetro 2.0 | Browser e portatile ([ADR 0011](../../architecture/decisions/0011-senza-server-telefono-e-link.md), 27 dicembre 2026). La condivisione con report PDF e HTML arriva nella 2.1 (29 dicembre 2026) |
| Design | Alla fine, sopra un'interfaccia essenziale funzionante |

## Vincoli comuni

- Gli ID `SG-01` … `SG-45` sono stabili. I numeri GitHub verranno assegnati alla pubblicazione, dopo il merge di questo piano.
- Una PR per modifica, revisione indipendente sul commit finale, merge e rilascio manuali del proprietario. Fermarsi davanti a dubbi sostanziali, cambi di architettura, sicurezza, formato persistente o semantica dei dati. Registrare la decisione prima di implementarla.
- Usare solo dati sintetici in GitHub, CI e contesti degli agenti. I dati reali entrano solo da SG-31, su copia e con autorizzazione. Conservare attribuzioni e licenze.
- Ogni riga descrive un risultato dimostrabile. Implementare insieme i livelli necessari per quel risultato.

## Casi da sottoporre a revisione mirata

| Caso | Esito necessario | ID |
|---|---|---|
| Secondo ripristino interrotto dopo un primo ripristino riuscito | Nessuna promozione, anche dopo riavvio | 01 |
| STR condiviso, cancellazione e successiva rilettura della SD | Altre notti integre e cancellazione rispettata | 20 |
| Ora locale ripetuta o scarto già applicato | Nessuna associazione silenziosa e nessun doppio scarto | 23 |
| Risposta tardiva per una notte precedente | La vista attiva non cambia | 16 |

## Ordine di lavoro

Decisioni del 29 dicembre 2026:

- SG-38 e SG-39 (PDF e report HTML) passano alla 2.1: la 2.0 si rilascia senza report. Fino ad allora il PDF si fa con la v1. SG-41 e SG-44 non dipendono più da SG-39.
- La lettura da tastiera dei valori sulle curve e il nome dei grafici, rimasti aperti nella #78, passano a SG-44.
- Per chiudere la 2.0 restano SG-41 e SG-44, poi SG-45. La [#102](https://github.com/vincenzojrs/SleepGuardian/issues/102) resta in attesa di un file vero e non blocca il rilascio.

La colonna **Dipende da** contiene i prerequisiti diretti. Un trattino indica lavoro avviabile appena approvato. Alla fine di M3 esiste un'anteprima locale completa. Fino al rilascio la v1 portatile resta la versione di riferimento.

Decisioni del 28 dicembre 2026:

- Report ed esportazioni (SG-38, SG-39) si fanno dopo funzionalità e design: solo allora il proprietario decide come esportare.
- SG-50, 51, 52, 53, 54, 55, 57, 58, 60, 61, 62, 63 e 65 stanno in una sola issue, la [#133](https://github.com/vincenzojrs/SleepGuardian/issues/133). Ogni parte vale come un ticket, con la sua PR.
- Fuori sequenza: la [#104](https://github.com/vincenzojrs/SleepGuardian/issues/104) (migrazione in Safari) subito; la [#105](https://github.com/vincenzojrs/SleepGuardian/issues/105) con SG-65; le scelte della [#78](https://github.com/vincenzojrs/SleepGuardian/issues/78) prima della Notte; la [#94](https://github.com/vincenzojrs/SleepGuardian/issues/94) (SG-67) dopo la Notte; la [#102](https://github.com/vincenzojrs/SleepGuardian/issues/102) quando c'è un file vero.

### M0 · Fondamenta

| ID | Ticket proposto | Dipende da | Consegna e prove di accettazione |
|---|---|---|---|
| 01 | Correggere il ripristino nel portatile | - | Dopo un ripristino valido, interrompere il successivo e riaprire l'anteprima. Il server rifiuta l’attivazione anche dopo lo scarto e la riapertura da una copia di recupero. Nessun backup completo da un’anteprima parziale. Vale anche dopo un backup ZIP valido. PR verso `feature/portable-archive`: [#14](https://github.com/vincenzojrs/SleepGuardian/pull/14). Il ramo `main` riceve solo un avviso nel README. |
| 02 | Conservare la v1 e cambiare nome | 01 | Tag `v1-browser` (sul commit `d525b2f`, senza i file degli agenti) e `v1-portable`, rami `legacy/browser` e `legacy/portable`, release che spiega quale usare. Rinominare la repository in `SleepGuardian`. Nessun force push e nessun ramo cancellato. La v1 portatile si avvia dal ramo conservato con dati sintetici. |
| 03 | Aprire la nuova codebase con verifiche obbligatorie | 02 | Una PR toglie la vecchia app da `main` e crea lo scheletro, mantenendo cronologia, `LICENSE`, `THIRD_PARTY_NOTICES.md` e la documentazione delle parti portate. Verificare ed estendere `AGENTS.md`, le skill e il modello ADR. CI riproducibile con un controllo fallito dimostrato. Proteggere `main` e verificare con un’identità agente che solo il proprietario possa fare merge. |
| 04 | Decidere contratto di archivio, formato e chiavi | 02 | ADR su contratto comune ai tre archivi, formato persistente, gestione delle chiavi e modello di minaccia. Valutare che la pubblicazione cifrata richiede l’app aperta. Il proprietario approva prima dell’implementazione. |
| 05 | Preparare la notte sintetica e i carichi | 03 | Generare la notte campione con segmenti, eventi, media, riferimenti e risultati attesi calcolati in modo indipendente, compreso un caso con un frammento mancante. Ripetere i quattro carichi sintetici con e senza cache. Registrare tempi, letture, memoria e grafici effettivamente disegnati. Sulla v1 le stesse misure fanno da riferimento. |

### M1 · Motore

| ID | Ticket proposto | Dipende da | Consegna e prove di accettazione |
|---|---|---|---|
| 06 | Leggere ResMed EDF e costruire le notti | 05 | Portare il lettore con i suoi test. Stessi segmenti, unità, riepiloghi STR e confini del giorno terapeutico della v1, inclusi i file con sola intestazione. |
| 07 | Leggere Philips DreamStation 1 e 2 | 05 | Portare i lettori con i loro test. Stessi eventi, coperture e unità della v1. Dati corrotti e AHI mancante restano segnalati. |
| 08 | Leggere PolarPAP | 05 | Cartella e ZIP, ordine e qualità dei segmenti, orari interi, scarto già applicato non sommato due volte, annullamento del caricamento. |
| 09 | Calcolare Glasgow | 06 | Le nove componenti e il totale coincidono con la v1 sui flussi ResMed a 25 Hz. Nessun Glasgow da flusso Philips a 5 Hz. |
| 10 | Confrontare in automatico i numeri con la v1 | 07, 08, 09 | Gli stessi dati sintetici passano nella v1 e nel motore nuovo. La CI fallisce e indica la grandezza che diverge. |
| 11 | Calcolare statistiche e medie mobili a costo lineare | 06 | Medie per giorni di calendario identiche con buchi e valori assenti. Il conteggio delle operazioni cresce linearmente anche senza smoothing. |

### M2 · Archivi locali e interfaccia essenziale

| ID | Ticket proposto | Dipende da | Consegna e prove di accettazione |
|---|---|---|---|
| 12 | Riaprire i trend PAP nel browser | 04, 06 | Dopo un import, riaprire da IndexedDB usando solo il catalogo. Confrontare date, copertura e riepiloghi con la lettura precedente. |
| 13 | Riaprire i trend PAP dall’archivio portatile | 12 | Medesima vista da SQLite senza scaricare originali, media o vettori PAP. Avviare l’app su Mac e con Docker. |
| 14 | Aggiungere una notte dalla SD e riprendere dopo errore | 13 | SD ripetuta senza duplicati. Un file aggiornato rigenera solo le notti coinvolte. Ripresa dopo interruzione con le fonti precedenti disponibili. |
| 15 | Scorrere cinque anni di trend | 11, 12 | Canvas entro l'area visibile, prima e ultima barra selezionabili. Test a densità 1× e 2× con cambio delle metriche. Con 90 risultati in cache evitare 91 disegni completi. Un nuovo risultato compare senza ridisegnare una vista nascosta. Conservare i filtri delle viste della v1. |
| 16 | Esplorare la notte selezionata | 13, 15 | Dal trend aprire il flusso a risoluzione adatta ai pixel in entrambi gli archivi. Conservare picchi, lacune e campioni esatti allo zoom. Annullare la richiesta in corso e ignorare risposte obsolete. Navigando su 30 notti la cache resta entro il limite in byte. Il valore sotto il cursore corrisponde al campione. Il movimento lascia invariata la curva di base e preserva tooltip e indicatori negli spazi vuoti. Aprire la notte campione e confrontare segmenti, eventi e riferimenti con i risultati attesi. Un frammento mancante produce un errore localizzato. Scegliere, riordinare per trascinamento e filtrare i segnali, ritrovando la scelta alla riapertura. |
| 17 | Consultare pressioni, perdite ed eventi | 07, 16 | Preservare overlay EPAP, unità, STR e intervalli Philips inclusi quelli a cavallo del mezzogiorno. Parità di statistiche con gli esempi verificati. |
| 18 | Riutilizzare Glasgow alla riapertura | 09, 16 | In entrambi gli archivi riaprire il trend senza rileggere il flusso invariato. Un cambio di algoritmo o flusso aggiorna solo i risultati interessati. |
| 19 | Consultare HR, RR, HRV ed ECG Polar | 08, 16 | Leggere sia cartella sia ZIP, mantenere ordine e qualità dei segmenti. I trend usano i riepiloghi senza aprire ECG. Mostrare due minuti di ECG a finestre, con blocchi compressi e confini di blocco uguali al file ricomposto. |
| 20 | Eliminare una notte senza danneggiare le adiacenti | 14 | Escludere la notte anche dopo reimport di uno STR comune. Verificare riabilitazione esplicita e conservazione delle altre date. |
| 21 | Annotare con testo, immagini, video e audio | 16, 20 | Creare, modificare, rivedere e rimuovere una nota sincronizzata nei grafici. Dopo riavvio testo, titolo e intervallo coincidono. Aggiungere e riprodurre i tre tipi, conservando i JPEG storici. Aprire la notte senza scaricare i media e segnalare l'allegato indisponibile senza bloccare i segnali. Una nota non invalida le statistiche. Le note sopravvivono al reimport, alla ripresa e all’eliminazione di altre notti. Segnalare i marcatori rimasti fuori intervallo. |
| 22 | Importare sensori esterni e CSV | 13, 16 | Approvare il contratto di scambio. Un produttore valida il manifest e un CSV sintetico, l'utente li importa e vede i punti originali sulla notte scelta. Mappare colonne e unità, mostrare righe problematiche, confermare i canali validi. Il reimport non duplica le serie. |
| 23 | Confermare e annullare lo scarto di un sensore | 19, 22 | Anteprima comune con fuso, sovrapposizione e scarto residuo. Verificare shift Polar già applicato, cambio d'ora e ripristino dei tempi iniziali senza modificare gli originali. |
| 24 | Confrontare EMG a 1 kHz e flusso PAP | 22 | Validare un tratto regolare binario di otto ore. Aprire panorama e dettaglio, rispettare la frequenza e distinguere una pausa da un confine di blocco. |
| 25 | Esportare un segnale a piena risoluzione | 17 | Scaricare CSV della finestra o del segnale intero anche se il grafico usa un'anteprima. Confrontare valori, tempi, unità e durata senza materializzare l'intero export in memoria. |
| 46 | Raggiungere un orario della notte scrivendolo | 16 | Da un campo "Vai all'ora", come nella v1, tutti i grafici si spostano sull'orario scritto. Fuori dalla notte la vista resta ferma e lo dice. |
| 47 | Vedere Glasgow durante la notte | 16, 18 | Mappa delle componenti e curve scelte sullo stesso asse dei segnali, con zoom e cursore condivisi. Statistiche per respiro. Colonne uguali alla v1. Una pausa non sembra un valore zero. |
| 48 | Riassumere le ultime 7 notti | 15, 18 | Sopra l'andamento, i cinque valori del riquadro della v1 con gli stessi numeri. Ogni media dice quante notti conta. Un valore assente non sembra zero. |

### M3 · Recupero e migrazione

| ID | Ticket proposto | Dipende da | Consegna e prove di accettazione |
|---|---|---|---|
| 26 | Cifrare l’archivio e recuperarlo su un secondo dispositivo | 04, 13 | Approvare modello di minaccia e gestione chiavi. Provare sblocco offline di un archivio sintetico nuovo con chiave di recupero. Chiave errata o blocco alterato non espongono dati parziali. |
| 27 | Pubblicare nella cartella sincronizzata e cambiare Mac | 21, 26 | Su una nuova destinazione cifrata sincronizzare una revisione e leggerla da una seconda copia. Salvare testo senza rileggere gli allegati storici. Nessun SQLite attivo nella cartella. Confermare l'editor, mantenere l'ultima versione valida se mancano blocchi, preservare le due versioni divergenti. Verifica delle cartelle locali dei tre provider. |
| 28 | Recuperare un backup indipendente | 21, 26 | Esportare a blocchi una revisione coerente e ripristinarla in una copia vuota. Provare allegati condivisi, spazio insufficiente, file mancante e annullamento senza sovrascrittura. Mostrare quota e spazio richiesto. Esportare e reimportare esplicitamente senza unire archivi diversi. In caso di quota esaurita il catalogo attivo resta coerente. |
| 29 | Migrare gli archivi portatili v1-v3 | 19, 20, 23, 28 | Importare su copia pubblicazioni v1-v3 incluse quelle con ECG compresso. Confrontare inventario, impronte, marcatori, esclusioni e analisi. Anteprima e ritorno alla sorgente. Conservare i risultati salvati della stima del sonno, che non viene più mostrata. I canali esterni non Polar con scarto e correzione dell’orologio (`offset`, `ppm`) restano allineati come nella v1. |
| 30 | Leggere i backup JSON e ZIP della v1 | 19, 20, 23, 28 | Aprire backup browser v2, JSON v3 e ZIP v4 su copie isolate. Verificare i controlli disponibili e bloccare l'attivazione di ripristini incompleti o sconosciuti. È il percorso per portare i dati dal browser della v1. I canali esterni non Polar con scarto e correzione dell’orologio (`offset`, `ppm`) restano allineati come nella v1. |
| 31 | Provare la parità con la v1 su una copia privata | 10, 14, 17, 18, 23, 24, 25, 27, 29, 30, 46, 47, 48 | Con autorizzazione del proprietario, confrontare su una copia conteggi, notti, statistiche, note e media. Nessuna differenza numerica irrisolta. È l’anteprima locale completa. Verificare una per una le funzioni elencate nella sezione Features del README della v1, esclusi i report PDF, verificati in SG-38. In due tempi: prima i numeri, dalla stessa scheda SD, poi note, media e notti tolte, dopo la migrazione. |

### M4 · Backup

| ID | Ticket proposto | Dipende da | Consegna e prove di accettazione |
|---|---|---|---|
| 37 | Verificare backup programmati e recupero | 27, 28 | Verificare anche il percorso guidato del browser. Simulare scadenze, dispositivo spento e guasto della destinazione. Visualizzare ultimo backup valido, applicare la retention e ripristinare da storage indipendente. Pulire i blocchi non più usati, calcolati dal client con la chiave, mostrando un'anteprima e senza toccare quelli di versioni conservate. |

### M5 · Condivisione

SG-38 e SG-39 sono nella 2.1. SG-41 resta nella 2.0.

| ID | Ticket proposto | Dipende da | Consegna e prove di accettazione |
|---|---|---|---|
| 38 | Esportare un PDF con selezione esplicita | 17, 18, 21, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65 | Anteprima delle sole notti, finestre e serie scelte. Rispettare ordine e modalità Glasgow. Controllare anche titoli, indicatori disegnati e riepiloghi dell’intera notte con la prova di minimizzazione descritta nella specifica. |
| 39 | Aprire un report HTML offline | 38 | Riutilizzare la selezione, mostrare zoom e cursore senza rete o accesso all'archivio. Una nota con markup viene resa come testo. Verificare le esclusioni anche nei dati incorporati. Il report usa lo stile di `docs/design/` (da SG-43). Provare su dati sintetici che cosa resta di un report già inviato quando i dati vengono cancellati, e dirlo all'utente. |
| 41 | Verificare cancellazione e gestione incidenti | 37 | Eliminare per sempre una notte esclusa, con anteprima ([ADR 0014](../../architecture/decisions/0014-eliminazione-definitiva.md)). Provare cancellazione, gestione di copia storica e risposta a un incidente su dati sintetici. [Piano](2026-12-29-sg-41-cancellazione-definitiva.md). |

### M6 · Design e rilascio

| ID | Ticket proposto | Dipende da | Consegna e prove di accettazione |
|---|---|---|---|
| 42 | Scegliere la direzione visiva | 31 | In una sessione dedicata confrontare prototipi con gli stessi compiti e dati. Registrare scelta e motivazioni del proprietario prima del restyling. Chiusa il 27 dicembre 2026 ([ADR 0013](../../architecture/decisions/0013-grigi-e-azzurro.md)). |
| 43 | Applicare design system e restyling | 37, 39, 42 | Mostrare un grafico sincronizzato in un catalogo con token approvati. Verificare tastiera, contrasto, gesture, lacune, errori e screenshot. Sottoporre al proprietario prima di estendere il sistema. Dopo l’approvazione, estendere il sistema alle schermate esistenti. Chiusa il 27 dicembre 2026 con la #112, prima di SG-39; i punti rimasti sono in SG-39, 44, 51, 55, 57 e 65. |
| 44 | Qualificare le due modalità sulla stessa storia | 31, 37, 43, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65 | Stessi dati, azioni e recuperi producono risultati equivalenti. Pubblicare matrice dei test, P95 e letture con lo storico di cinque anni. Nessuna regressione numerica irrisolta. Provare l'uso completo da tastiera, dall'inizio alla fine (da SG-43). Da tastiera si legge il valore di un punto della curva, e un lettore di schermo sa che grafico incontra (da #78). |
| 45 | Qualificare il rilascio e il ritorno alla v1 | 03, 41, 44 | Simulare aggiornamento, ripristino e rollback su una copia. Consegnare rapporto, istruzioni, limiti e changelog al proprietario per la decisione di rilascio. Verificare l’avvio nel browser, su Mac e con Docker. |
| 49 | Testata, viste e archivio vuoto | - | Il menu e lo scheletro su cui si appoggiano le altre schermate. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). Si parte dopo il merge della PR #112. |
| 50 | Recap: medie a 14 notti e frase di apertura | 49, 63 | In cima si legge cosa è cambiato nelle ultime due settimane. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). |
| 51 | Recap: grafico | 49, 63 | Un grafico per ogni metrica, con il suo asse, per vedere quando è cambiato qualcosa. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). Con un grafico per metrica non restano colori provvisori fuori dai token (da SG-43). |
| 52 | Recap: calendario | 51 | Le stesse metriche in forma di calendario, una casella per notte. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). |
| 53 | Recap: colonna "Ultima notte" | 50 | A destra il riassunto di una notte, senza aprirla. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). |
| 54 | Notte: testata, striscia e pannello laterale | 49, 63, 64 | La pagina della notte si riorganizza: riassunto in alto, grafici subito, dettagli a destra. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). |
| 55 | Notte: curve a gruppi e stati parziali | 54 | Le curve stanno in tre gruppi e si spostano o tolgono una per una. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). Le curve Glasgow non usano più colori provvisori fuori dai token (da SG-43). |
| 56 | Notte: media mobile di FC e RMSSD | 55 | Una linea più liscia per il cuore, con i dati originali sempre visibili. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). |
| 57 | Notte: nota dal grafico | 55 | Si annota dal punto che si sta guardando, e la nota si scrive a lato. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). Decidere e verificare i gesti sui grafici, trascinare e ingrandire (da SG-43). |
| 58 | Import di un sensore | 49, 63 | Una pagina intera per collegare un sensore, con il confronto degli orari. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). |
| 59 | Import Polar di più notti | 49, 63 | Si sceglie una cartella con più notti e si collegano insieme. Oggi se ne collega una. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). |
| 60 | Pagina Notti | 49, 63 | La voce Notti del menu. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). |
| 61 | Pagina Note | 49, 63 | Tutte le note in un posto. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). |
| 62 | Pagina Impostazioni | 49, 63 | Il posto per ciò che non è un grafico. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). |
| 63 | Componenti, date, simboli e assi comuni | 49 | I mattoni che ogni schermata riusa, così non si rifanno pagina per pagina. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). |
| 64 | Dati di prova ricchi | - | Mesi di notti inventate, per confrontare l'app con le schermate. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). |
| 65 | Errore e avanzamento dell'import | 49, 63 | Quando un import va male si legge perché e cosa fare. Criteri nel [piano dei wireframe](2026-12-27-wireframe.md). Le schermate di errore usano lo stile nuovo (da SG-43). |
| 67 | Annotazioni e medie mobili di PolarPAP | 55, 56, 59 | Le annotazioni compaiono sulle curve Polar e in elenco, le medie del pacchetto si accendono aprendo la notte. [Piano](2026-12-29-sg-67-annotazioni-polarpap.md), [#94](https://github.com/vincenzojrs/SleepGuardian/issues/94). |

## Fuori dalla 2.0

Tolti il 27 dicembre 2026 ([ADR 0011](../../architecture/decisions/0011-senza-server-telefono-e-link.md)). Gli ID non si riusano.

| ID | Ticket | Nota |
|---|---|---|
| 32 | Approvare fornitore, infrastruttura e rischi | Fatto (documenti). La decisione è superata da 0011. |
| 33 | Accedere con un dispositivo autorizzato | Parte locale unita con la PR #106 e annullata con un revert. |
| 34 | Aprire una notte cifrata dal server | Non iniziato. |
| 35 | Consultare e annotare dal telefono | Non iniziato. |
| 36 | Cambiare destinazione principale | Non iniziato. |
| 40 | Condividere e revocare un report | Non iniziato. |

## Rischi da conoscere

- Il design alla fine comporta rilavorazione. Per limitarla, colori, spazi e testi stanno fin da subito in un solo punto.

## Come leggere la proposta

La chiusura di SG-45 indica che le evidenze sono pronte. Solo il proprietario autorizza il rilascio. Un ticket chiuso senza consegna o riaperto richiede di riesaminare i suoi dipendenti.
