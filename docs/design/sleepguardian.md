# Sleep Guardian

Le scelte valide solo per Sleep Guardian. Tutto il resto viene da `README.md`.

- **Azione principale:** "Importa dati PAP", in testata su ogni pagina.
- **Viste:** Recap, Notti, Note. A destra Impostazioni e "Aggiungi altri dati" (Polar, sensori).
- **Telefono e tablet:** fuori dalla 2.0 ([ADR 0011](../architecture/decisions/0011-senza-server-telefono-e-link.md)). Le schermate per telefono restano come riferimento e la riga "Telefono" qui sotto non si realizza.
- **Telefono:** si consulta e si annota. L'import si fa dal computer, quindi "Importa dati PAP" non c'è e "Altro" lo spiega. "Escludi dai calcoli" compare nella schermata del telefono ma non è in SG-35: da confermare, chiedi prima di farlo.
- **Cancellazione:** solo le note e i loro allegati si rimuovono. Una registrazione Polar o di un sensore si nasconde, una notte si esclude: i file originali restano sempre. Oggi per una nota c'è la Conferma: la regola comune sono i 5 secondi di "Ripristina", da adottare con i ticket dell'interfaccia.

## Schermate di riferimento

Mostrano come i pezzi stanno insieme: ordine, spazi, colonne. Guardale prima di disegnare una pagina e confrontale con il risultato. Le immagini mostrano ancora i colori di "Azzurro polvere", lo stile precedente: valgono per la disposizione. Colori, misure e testi si prendono dalle regole. I dati sono inventati.

| Schermata | Computer | Telefono | Tema scuro |
|---|---|---|---|
| Recap | [recap](schermate/recap.png) | [recap](schermate/telefono-recap.png) | |
| Notte intera | [notte](schermate/notte.png) | [notte](schermate/telefono-notte.png) | [notte](schermate/scuro-notte.png) |
| Due minuti attorno a un evento | [evento](schermate/notte-evento.png) | | |
| Nota in scrittura | [nota](schermate/notte-nota.png) | | |
| Import non riuscito | [errore](schermate/import-errore.png) | | |

Le altre schermate sono nel progetto Claude del proprietario: se ne serve una, chiedila.

## Wireframe senza stile

Le schermate per computer prima dell'identità visiva, del 26 dicembre 2026. Servono per struttura, contenuti e stati che non hanno ancora una schermata con lo stile. Non usarle per colori, forme e simboli: valgono le regole e le schermate di riferimento qui sopra, anche dove il contenuto è diverso. I dati sono inventati.

| Schermata | Wireframe |
|---|---|
| Recap, vista grafico | [recap-grafico](wireframe/recap-grafico.png) |
| Recap, vista calendario | [recap-calendario](wireframe/recap-calendario.png) |
| Recap, scelta delle metriche | [recap-ingranaggio](wireframe/recap-ingranaggio.png) |
| Notte intera | [notte](wireframe/notte.png) |
| Due minuti attorno a un evento | [notte-evento](wireframe/notte-evento.png) |
| Notte con dati parziali | [notte-dati-parziali](wireframe/notte-dati-parziali.png) |
| Nota in scrittura | [notte-nota](wireframe/notte-nota.png) |
| Spostare o togliere una curva | [notte-ordine-curve](wireframe/notte-ordine-curve.png) |
| Notte con PAP, Polar e sensore | [notte-pap-polar-sensore](wireframe/notte-pap-polar-sensore.png) |
| Media mobile della frequenza cardiaca | [notte-media-mobile](wireframe/notte-media-mobile.png) |
| Archivio vuoto | [archivio-vuoto](wireframe/archivio-vuoto.png) |
| Collegare più notti Polar | [import-polar](wireframe/import-polar.png) |
| Collegare un sensore, CSV del logger | [import-sensore](wireframe/import-sensore.png) |
| Sensore senza ora di inizio | [import-sensore-senza-ora](wireframe/import-sensore-senza-ora.png) |

## Colori dei dati

I `dato-*` sono tutti grigi: qui conta quale grigio, non la tinta.

| Dato | Token |
|---|---|
| Flusso, frequenza del respiro, volume, ventilazione, russamento, limitazione | `dato-azzurro` |
| Pressione IPAP; EPAP in `accento-medio` | `testo` |
| Perdite | `dato-ambra` |
| Frequenza cardiaca, RMSSD, R-R, ECG | `dato-rosa` |
| Sensori esterni, per esempio EMG | `dato-verde` |
| Indice Glasgow | `dato-ardesia` |

Curve Glasgow: al massimo 3 insieme, in `testo`, distinte dal tratto (continuo, tratteggiato, punteggiato).

## Gesti sui grafici della notte

Scelti dal proprietario il 29 dicembre 2026. Con il mouse sono quelli di `README.md`. Con la tastiera oggi sono diversi:

| Tasto | Oggi in Sleep Guardian | Regola comune |
|---|---|---|
| Frecce, sul grafico | Muovono il cursore, con Maiusc dieci volte tanto | Spostano la vista, come già fanno fuori dal grafico; con Maiusc spostano il punto |
| A | Nessun effetto | Apre la nota sul punto fissato |
| Invio, senza un punto fissato | Vale dove sta il cursore, o all'inizio della vista | Vale al centro della vista |
| Invio una seconda volta, con la nota aperta | Chiude l'intervallo della nota | Non previsto: le ore si scrivono nella nota |

Si allineano con i ticket dell'interfaccia. Prima va chiesto al proprietario se l'intervallo con due Invio resta, e in tal caso se vale per tutte le app. Ciò che si legge al passaggio del mouse sta anche nelle schede Eventi e Note.

## Simboli degli eventi

| Evento | Forma | Colore |
|---|---|---|
| Apnea ostruttiva | triangolo pieno | `testo` |
| Apnea centrale | triangolo vuoto | `testo` |
| Ipopnea | quadrato pieno | `accento-medio` |
| RERA | rombo pieno | `dato-azzurro` |
| Apnea non classificata | triangolo vuoto rovesciato | `testo` |
| Apnea a vie aperte | cerchio vuoto | `testo` |
| Limitazione di flusso | quadrato vuoto | `accento-medio` |
| Russamento vibratorio | rombo vuoto | `dato-azzurro` |
| Contrazione (sensore) | triangolo pieno rovesciato | `dato-verde` |
| Difetto (sensore) | croce a X | `dato-verde` |
| Nota (sensore) | rettangolo basso pieno | `dato-verde` |
| Altri eventi | cerchio pieno | `dato-ardesia` |

Di un evento di sensore si leggono ora, nome, durata e il testo, se non è solo un numero; se ha una fine, il suo intervallo è colorato.

## Regole della notte

- Curve in tre gruppi: Respiro, Cuore, Sensori. Nella notte non c'è un limite al numero di curve; nel recap il massimo è 5.
- Media mobile solo per frequenza cardiaca e RMSSD, con i dati originali visibili dietro. Mai per i sensori.
- Le annotazioni scritte dalla persona hanno contorno continuo; quelle lette dai file ("Dai file") contorno tratteggiato e non si modificano.
- Una notte con solo dati PAP è normale: non è un avviso.
- L'app descrive i dati e non dà diagnosi.
