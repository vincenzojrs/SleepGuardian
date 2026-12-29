# Portare l'app ai wireframe

> **Per gli agenti:** questo documento divide il lavoro in ticket. Ogni ticket ha poi il suo piano, approvato dal proprietario prima del codice.

## In parole semplici

L'app ha quasi tutte le funzioni, ma su una sola pagina lunga. I [wireframe](../../design/sleepguardian.md) hanno un menu, un Recap, una pagina per la notte e schermate di import. SG-43 cambia lo stile, non la disposizione: a questa servono i ticket qui sotto.

Riferimenti: i wireframe valgono per struttura, contenuti e stati. Colori, forme, simboli e misure si prendono da [`docs/design/`](../../design/README.md).

## Cosa manca, al 27 dicembre 2026

| Schermata | C'è già | Manca |
|---|---|---|
| Tutte | - | Testata con Recap, Notti, Note, Impostazioni, "Aggiungi altri dati", "Importa dati PAP" |
| Recap, in alto | Riquadro a 7 notti | Frase di apertura, medie a 14 notti, confronto "di solito" |
| Recap, grafico | Barre, metriche, media mobile | Un grafico per metrica con asse, 30 notti, 90 notti e 1 anno, barra di scorrimento, note sotto, massimo 5 metriche |
| Calendario e "Ultima notte" | - | Tutto |
| Notte | Curve, zoom, cursore, eventi, "Vai all'ora", riordino | Striscia riassuntiva, pannello laterale a schede, gruppi Respiro, Cuore e Sensori, media mobile del cuore |
| Import | Anteprime in un riquadro | Pagine dedicate; Polar con più notti insieme, che è una funzione nuova |
| Archivio vuoto | - | Schermata di partenza |
| Notti, Note, Impostazioni | - | Non hanno un wireframe |

## Decisioni del proprietario, 27 dicembre 2026

1. **Notti, Note e Impostazioni:** ogni ticket comincia con una bozza, approvata prima del codice.
2. **Funzioni senza posto nei wireframe** (filtri, soglie, Glasgow, CSV, backup, cartella sincronizzata, migrazione, notti escluse): il ticket che le incontra le elenca, si ferma e chiede. Nessuna sparisce senza un sì.
3. **Medie:** le 14 notti sostituiscono le 7 di SG-48. `latest()` e le sue prove restano, per la parità con la v1.
4. **Eventi per ora:** totale degli eventi diviso totale delle ore.
5. **"14 notti":** 14 giorni di calendario, come nei wireframe, con scritto quante hanno dati.

Fuori: telefono e tablet ([ADR 0011](../../architecture/decisions/0011-senza-server-telefono-e-link.md)), PDF (SG-38), annotazioni di PolarPAP "Dai file" ([#94](https://github.com/vincenzojrs/SleepGuardian/issues/94)).

## Vincoli di ogni ticket

- Nessun framework né fase di build. Solo dati sintetici.
- Valgono i tempi massimi del [metodo di lavoro](2026-12-22-engineering.md) con cinque anni di notti.
- Tastiera, tema chiaro e scuro, stati vuoto, parziale ed errore.
- Assente non è zero. Testi in italiano, senza emoji né giudizi clinici.
- La PR mostra lo screenshot a 1440 px accanto al riferimento ed elenca le differenze rimaste; il revisore lo controlla. Dove schermata e wireframe differiscono vale la schermata; i colori si prendono dalle regole.

## Secondo confronto e ordine di lavoro

Dopo SG-49 il proprietario ha chiesto un confronto completo con wireframe e schermate. Restavano scoperti: componenti, icone, date, assi e simboli comuni; dati di prova abbastanza ricchi per il confronto; errore e avanzamento dell'import. Il proprietario ha approvato tre ticket in più e la Notte prima del Recap:

49, 63, 64, poi Notte (54, 55, 57, 56), Recap (50, 51, 52, 53), import (58, 59, 65), pagine (60, 61, 62).

Dal 28 dicembre 2026 SG-50, 51, 52, 53, 54, 55, 57, 58, 60, 61, 62, 63 e 65 sono parti della [#133](https://github.com/vincenzojrs/SleepGuardian/issues/133), una PR per parte, senza chiuderla. SG-56, 59 e 64 restano issue separate. L'ordine qui sopra non cambia.

## Ticket

### SG-49 - Testata, viste e archivio vuoto

In parole semplici: Il menu e lo scheletro su cui si appoggiano le altre schermate.

Dipende da: -

- [ ] Testata su ogni vista con Recap, Notti, Note, Impostazioni, "Aggiungi altri dati" e "Importa dati PAP".
- [ ] Si passa da una vista all'altra da tastiera, con la vista attiva indicata anche senza colore.
- [ ] Con l'archivio vuoto si vede la schermata di partenza.
- [ ] Chiedere dove stanno intanto backup, cartella sincronizzata, migrazione dalla v1 e notti escluse: tutte restano raggiungibili.
- [ ] Si parte dopo il merge della PR #112.

Wireframe: [archivio-vuoto](../../design/wireframe/archivio-vuoto.png)

### SG-50 - Recap: medie a 14 notti e frase di apertura

In parole semplici: In cima si legge cosa è cambiato nelle ultime due settimane.

Dipende da: SG-49

- [ ] Medie di eventi per ora, perdite, uso e pressione, scelte dall'ingranaggio, con quante notti contano.
- [ ] Confronto con i 14 giorni prima e con il solito: l'intervallo in cui cadono 8 notti su 10 nei 90 giorni precedenti.
- [ ] Approvare nel piano: comportamento con poche notti e quale metrica apre la frase.
- [ ] Sostituisce il riquadro a 7 notti; `latest()` resta nel motore con le sue prove.

Wireframe: [recap-grafico](../../design/wireframe/recap-grafico.png), [recap-ingranaggio](../../design/wireframe/recap-ingranaggio.png)

### SG-51 - Recap: grafico

In parole semplici: Un grafico per ogni metrica, con il suo asse, per vedere quando è cambiato qualcosa.

Dipende da: SG-49

- [ ] Un grafico per metrica con asse e unità, al massimo 5, scelte dall'ingranaggio e riordinabili.
- [ ] 30 notti, 90 notti e 1 anno, prima e ultima notte, barra di scorrimento su tutto l'archivio.
- [ ] Ultime 14 notti evidenziate, media mobile, notti escluse, giorni senza dati e note sotto il grafico.
- [ ] Riusare `movingMean` e il disegno di `app/chart.js`.
- [ ] Elencare filtri e soglie di oggi e chiedere dove vanno.

Wireframe: [recap-grafico](../../design/wireframe/recap-grafico.png), [recap-ingranaggio](../../design/wireframe/recap-ingranaggio.png)

### SG-52 - Recap: calendario

In parole semplici: Le stesse metriche in forma di calendario, una casella per notte.

Dipende da: SG-51

- [ ] Settimane da lunedì a domenica con la media della settimana.
- [ ] Si distinguono notte esclusa, nessun dato, note e sorgenti (Polar, sensori).
- [ ] Metriche condivise con il grafico; si sceglie una notte da tastiera.

Wireframe: [recap-calendario](../../design/wireframe/recap-calendario.png)

### SG-53 - Recap: colonna "Ultima notte"

In parole semplici: A destra il riassunto di una notte, senza aprirla.

Dipende da: SG-50

- [ ] Data, orari, tratti, sorgenti, metriche scelte con mini curva e intervallo abituale, nota.
- [ ] Notte precedente e successiva, "Apri la notte", "Scrivi una nota".
- [ ] Restano i tempi massimi di apertura del Recap.

Wireframe: [recap-grafico](../../design/wireframe/recap-grafico.png)

### SG-54 - Notte: testata, striscia e pannello laterale

In parole semplici: La pagina della notte si riorganizza: riassunto in alto, grafici subito, dettagli a destra.

Dipende da: SG-49

- [ ] Data e orari in testata, notte precedente e successiva, "Annota", "Escludi dai calcoli".
- [ ] Striscia con note, tratti ed eventi per tipo, con la finestra visibile.
- [ ] Durata a pulsanti, evento precedente e successivo, "Vai all'ora".
- [ ] Pannello con Eventi (filtri per tipo), Numeri, Regolazioni e Note; elenco incompleto segnalato.
- [ ] Elencare Glasgow, statistiche e correzione dell'orario e chiedere dove vanno.

Wireframe: [notte](../../design/wireframe/notte.png), [notte-evento](../../design/wireframe/notte-evento.png)

### SG-55 - Notte: curve a gruppi e stati parziali

In parole semplici: Le curve stanno in tre gruppi e si spostano o tolgono una per una.

Dipende da: SG-54

- [ ] Gruppi Respiro, Cuore e Sensori, apribili, con "Aggiungi dati Polar" e "Aggiungi un sensore" se vuoti.
- [ ] Cursore comune con ora e valore; menu sposta e togli; "Aggiungi una curva".
- [ ] Si distinguono dati mancanti, file illeggibile, campioni esclusi ed ECG oltre 10 minuti.
- [ ] Elencare CSV e mappa Glasgow e chiedere dove vanno.

Wireframe: [notte-dati-parziali](../../design/wireframe/notte-dati-parziali.png), [notte-ordine-curve](../../design/wireframe/notte-ordine-curve.png), [notte-pap-polar-sensore](../../design/wireframe/notte-pap-polar-sensore.png)

### SG-56 - Notte: media mobile di FC e RMSSD

In parole semplici: Una linea più liscia per il cuore, con i dati originali sempre visibili.

Dipende da: SG-55

- [ ] Approvare nel piano finestre e comportamento sui buchi: è un calcolo nuovo.
- [ ] Solo frequenza cardiaca e RMSSD, mai i sensori; originali visibili sotto.
- [ ] La scelta si ritrova alla riapertura.

Wireframe: [notte-media-mobile](../../design/wireframe/notte-media-mobile.png)

### SG-57 - Notte: nota dal grafico

In parole semplici: Si annota dal punto che si sta guardando, e la nota si scrive a lato.

Dipende da: SG-55

- [ ] Nota su un istante o un intervallo, scritta nel pannello laterale, con allegati.
- [ ] Decidere nel piano il gesto: il wireframe usa il trascinamento per l'intervallo, oggi fa lo zoom.
- [ ] Stesso risultato da tastiera; nessuna modifica al formato salvato.

Wireframe: [notte-nota](../../design/wireframe/notte-nota.png)

### SG-58 - Import di un sensore

In parole semplici: Una pagina intera per collegare un sensore, con il confronto degli orari.

Dipende da: SG-49

- [ ] Notte proposta, fuso, scarto e strisce di ventilatore e sensore sullo stesso asse.
- [ ] Canali con nome, unità e contenuto; righe scartate consultabili.
- [ ] Senza ora di inizio il collegamento resta disattivato e dice perché.

Wireframe: [import-sensore](../../design/wireframe/import-sensore.png), [import-sensore-senza-ora](../../design/wireframe/import-sensore-senza-ora.png)

### SG-59 - Import Polar di più notti

In parole semplici: Si sceglie una cartella con più notti e si collegano insieme. Oggi se ne collega una.

Dipende da: SG-49

- [x] Approvare nel piano: notti senza PAP, registrazioni già collegate, cambio d'ora, errore a metà.
- [x] Elenco con cartella, orari, notte PAP, tempo in comune ed esito, con selezione.
- [x] Il reimport non duplica.

Wireframe: [import-polar](../../design/wireframe/import-polar.png)

### SG-60 - Pagina Notti

In parole semplici: La voce Notti del menu.

Dipende da: SG-49

- [ ] Il piano contiene una bozza fatta con i componenti esistenti, approvata prima del codice.

### SG-61 - Pagina Note

In parole semplici: Tutte le note in un posto.

Dipende da: SG-49

- [ ] Il piano contiene una bozza fatta con i componenti esistenti, approvata prima del codice.
- [ ] Leggere le note di tutte le notti senza cambiare il formato salvato e senza scaricare gli allegati.

### SG-62 - Pagina Impostazioni

In parole semplici: Il posto per ciò che non è un grafico.

Dipende da: SG-49

- [ ] Il piano contiene una bozza fatta con i componenti esistenti, approvata prima del codice.
- [ ] Elencare i pannelli di oggi senza posto e chiedere dove vanno.

### SG-63 - Componenti, date, simboli e assi comuni

In parole semplici: I mattoni che ogni schermata riusa, così non si rifanno pagina per pagina.

Dipende da: SG-49

- [ ] L'app usa i componenti di `docs/design/componenti.css` (selettore, scheda, pulsante con icona, menu), senza valori scritti a mano.
- [ ] Date leggibili ("Venerdì 25 dicembre 2026") e durate brevi ("7 h 02"), numeri all'italiana.
- [ ] Assi dei grafici con numeri tondi.
- [ ] Simboli per tipo di evento come in `docs/design/sleepguardian.md`, riconoscibili senza colore.
- [ ] Nessun cambiamento ai calcoli e ai file esportati.

### SG-64 - Dati di prova ricchi

In parole semplici: Mesi di notti inventate, per confrontare l'app con le schermate.

Dipende da: -

- [ ] Almeno 90 notti con valori che cambiano, un periodo peggiore, notti mancanti ed escluse.
- [ ] Eventi di tipi diversi, curve non piatte, una registrazione Polar, un sensore e alcune note.
- [ ] Si generano con un comando, senza file grandi nel repository; solo dati sintetici.

### SG-65 - Errore e avanzamento dell'import

In parole semplici: Quando un import va male si legge perché e cosa fare.

Dipende da: SG-49, SG-63

- [ ] Schermata "Import non riuscito" come `docs/design/schermate/import-errore.png`: motivo, cosa è rimasto intatto, cosa fare.
- [ ] Avanzamento e caricamento con i componenti del design system.
- [ ] Il messaggio su ciò che è intatto dice solo ciò che l'app sa davvero.
