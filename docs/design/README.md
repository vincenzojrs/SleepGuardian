# Grigi e azzurro

Un'identità visiva calma e chiara per app personali che mostrano dati. È comune a Sleep Guardian, PolarPAP ed EMGPAP. L'originale sta in questa repository; le altre app ne tengono copie identiche e aggiungono solo i loro aggiustamenti.

**Stato: scelto dal proprietario il 27 dicembre 2026** ([ADR 0013](../architecture/decisions/0013-grigi-e-azzurro.md)), al posto di "Azzurro polvere". Le pagine attuali dell'app usano già colori, carattere e comandi; la disposizione delle schermate è ancora da fare (SG-43). Le parti non ancora decise sono in "Da decidere": non inventarle, chiedi.

## Come usarlo (per Claude)

1. Leggi questa pagina, poi [`tokens.css`](../../app/tokens.css): accanto a ogni variabile c'è quando si usa. Per ogni elemento che disegni leggi la sua voce in [`componenti.md`](componenti.md). Per vederli tutti apri [`catalogo.html`](catalogo.html) nel browser.
2. Usa le classi di [`componenti.css`](componenti.css) e le variabili con il nome del token, per esempio `var(--accento)`. Mai un colore o un raggio scritto a mano. Per i grafici di una notte usa i componenti di [`comuni/`](comuni/ui), descritti in [`componenti.md`](componenti.md).
3. Leggi la pagina dell'app: [`sleepguardian.md`](sleepguardian.md), [`polarpap.md`](polarpap.md) o [`emgpap.md`](emgpap.md). Per una nuova applica "Usarlo in un'altra app".
4. Se serve qualcosa che qui non c'è, componilo con ciò che esiste e segnalalo. Non aggiungere colori, ombre o misure.
5. Prima di consegnare passa la lista in fondo.

## Principi

| Principio | In pratica |
|---|---|
| Prima il risultato | Il titolo dice cosa è successo: "Nelle ultime 14 notti gli eventi sono passati da 2,0 a 3,7 l'ora", non "Dashboard" |
| Aria | 22 px tra le sezioni, 19 px dentro le schede grandi. Se una pagina è piena si toglie, non si stringe |
| Un solo accento | L'azzurro di `accento` va su azione principale, scelte, focus, annotazioni e ultime 14 notti. Tutto il resto è grigio |
| Mai solo colore | Ogni significato ha anche parola, forma o tratteggio |
| I dati mancanti si dicono | Si vede dove mancano e perché; niente valori inventati o curve unite |

## Colori

Fondo grigio chiarissimo (`fondo`), schede bianche (`superficie`), testo quasi nero (`testo`). L'azzurro pieno è raro: un pulsante per pagina, in `accento-pieno`. Le scelte usano `accento-tenue` con testo `accento-forte`.

I cinque `dato-*` sono grigi: i nomi (`dato-azzurro`, `dato-rosa` e gli altri) sono rimasti quelli di prima per non cambiare chi li usa. Si assegnano una volta per app. Poiché il colore non distingue più i dati, ogni curva ha il suo grafico e il suo nome; due curve insieme usano grigi lontani o un tratteggio. Non ci sono rosso e verde per "male" e "bene": il giudizio si scrive. L'ambra di `avviso-*` è solo per i dati mancanti e gli avvisi. Il rosso `errore` è solo per ciò che non è riuscito e per ciò che cancella per sempre.

## Tema scuro

Stessi nomi di token, altri valori: in `tokens.css` ogni colore ha un valore chiaro e uno scuro. Chi disegna non cambia niente, cambia solo il tema.

- Il fondo è un grigio quasi nero, non nero puro. Le schede sono un po' più chiare del fondo: qui la profondità la dà il colore, non l'ombra.
- `accento` diventa chiaro perché serve per linee, focus e dati. Il pulsante principale usa `accento-pieno`, che resta scuro abbastanza per il testo bianco. Non scambiarli.
- I dati sono grigi più chiari.
- Metti `color-scheme: dark` sulla pagina, così campi ora, caselle e barre di scorrimento seguono il tema.
- L'app parte dal tema del dispositivo. I grafici su canvas si ridisegnano quando cambia. `data-theme="scuro"` o `"chiaro"` sulla radice della pagina lo fissa a mano.

## Telefono

Sotto i 640 px. Le regole sono già in `componenti.css`.

| Cosa | Come cambia |
|---|---|
| Margini | 11 px ai lati, 11 px dentro le schede, 14 px tra le sezioni |
| Comandi | Alti 44 px, anche al tocco sugli schermi larghi |
| Titolo e valori | 22 px |
| Testata | Nome e "Altro"; sotto, le viste a tutta larghezza |
| Selettori | Una riga sola, parole più corte: "10 min" |
| Schede con un numero | Due per riga |
| Colonna laterale | Va sotto |
| Grafici | Nome e valore del punto scelto sopra la curva, non accanto; al massimo 4 orari sull'asse |
| Conferma | Sale dal basso |

La pagina non scorre mai di lato. Un comando che lì non si può usare si toglie, e in "Altro" si dice dove si fa.

## Caratteri

Solo Plus Jakarta Sans, in `app/fonts/` (licenza SIL OFL, `OFL.txt` nella stessa cartella). Va servito dall'app, non da siti esterni. Pesi: 400 per il testo, 500 per comandi e selettori, 600 per titoli e valori. Mai 700. Testo di base 14 px, titoli 26 px, mai sotto 12 px. Cifre con `tabular-nums` in tabelle, valori e assi.

## Forme e spazi

Due soli raggi: `raggio-pillola` per ciò che si preme, `raggio-scheda` per ciò che contiene. Due ombre leggere, per schede e finestre; `ombra-azione` è vuota. Contenuto largo al massimo 1296 px, con 16 px ai lati; la pagina della notte usa tutta la finestra. Due colonne: principale larga e laterale stretta, che va sotto quando non c'è spazio.

## Icone

A linea, senza riempimento, tratto 1,4-1,8 px con estremi tondi, 18-20 px, nel colore del testo. Un'icona senza testo ha un nome accessibile. Niente emoji.

## Testi

- Italiano semplice, frasi brevi, seconda persona ("puoi correggere l'orario dopo").
- Verbo e oggetto nei pulsanti: "Collega 4 registrazioni", "Scegli un'altra cartella".
- Confronti a parole: "più del solito", "come al solito".
- Numeri all'italiana: 9,3 L/min, 6 h 54, 1.825.
- Trattino `-`, niente emoji, niente punti esclamativi.

Le stesse parole in tutte le app. Valgono per ciò che si legge a schermo: i formati dei file non cambiano.

| Si scrive | Per dire | Non si scrive |
|---|---|---|
| Avvenimento | Tutto ciò che è segnato su un grafico | segnaposto, marcatore, voce, evento dell'app |
| Rilevati, Tuoi, Sospetto, Assente | Le quattro famiglie di avvenimenti | |
| Nota | Ciò che scrive la persona | annotazione |
| Shift temporale | Lo spostamento degli orari | scarto, offset |
| Elimina, Ripristina | Togliere, e ripensarci entro 5 secondi | rimuovi |
| Scarta il testo | Lasciare una nota scritta e non salvata | elimina |
| Recupera | Rimettere ciò che era già stato eliminato | |
| Notte tra il 15 e il 16 gennaio 2026 | Il titolo di una sessione iniziata di sera o di notte; l'ora di inizio sta accanto | la sola data |
| Sleep Guardian | Il nome dell'app, due parole | SleepGuardian |

In Sleep Guardian "evento" resta la parola per gli eventi respiratori.

Il titolo di una sessione si ricava dall'ora di inizio, nello stesso modo nell'elenco, in testata e nel menu:

| Inizio | Titolo |
|---|---|
| Dalle 18:00 alle 04:59 | La notte a cui appartiene. Il 15 gennaio alle 22:46 e il 16 gennaio alle 01:11 sono entrambe "Notte tra il 15 e il 16 gennaio 2026" |
| Dalle 05:00 alle 17:59 | Il giorno: "16 gennaio 2026" |

- L'ora di inizio non sta nel titolo ma accanto, tra i dati della sessione.
- A cavallo di un mese o di un anno: "Notte tra il 31 dicembre 2026 e il 1 gennaio 2027".
- Articolo davanti a ogni giorno, con l'apostrofo per 8 e 11: "Notte tra l'8 e il 9".

## Accessibilità

Testo 4,5:1, campi e contorno del focus 3:1. Comandi alti almeno 36 px al computer, 44 px su schermo stretto o al tocco. Nelle righe fitte di tabelle ed elenchi è ammessa la misura compatta, 28 px (`comando-compatto`), mai per un'azione principale. Tutto si fa da tastiera, focus sempre visibile. Nessuna informazione solo al passaggio del mouse. Se aggiungi animazioni, rispetta "riduci movimento".

## Eliminare

Chi elimina può ripensarci: la riga resta al suo posto, barrata, con "Ripristina" per 5 secondi. Poi una nota sparisce; un avvenimento rilevato resta tra gli eliminati, con "Recupera". Nessuna domanda prima.

- La Conferma resta solo per ciò che non si recupera in nessun modo o che fa perdere molto lavoro, e per una nota scritta e non salvata.
- Uscire, esportare o cambiare sessione non aspetta i 5 secondi: l'eliminazione si compie subito.
- Se non riesce, la voce torna com'era e un messaggio dice perché.
- Fermare una registrazione viene prima di tutto: parte al primo clic anche se un'eliminazione fallisce, e un avviso fisso dice che la nota è rimasta.

## Gesti sui grafici di una notte

La regola comune, in [`comuni/ui/gesti.js`](comuni/ui/gesti.js). Sleep Guardian la segue già con il mouse; i suoi tasti sono ancora diversi, vedi [`sleepguardian.md`](sleepguardian.md).

| Gesto | Senza nota aperta | Con la nota aperta |
|---|---|---|
| Clic | Fissa il punto | Sceglie l'istante |
| Trascinare | Ingrandisce | Sceglie l'intervallo |
| Doppio clic | Apre la nota su quell'istante | Come il clic |
| Maiusc e trascinare | Sposta la vista | Sposta la vista |

| Tasto | Cosa fa |
|---|---|
| Esc | Toglie il punto; senza punto torna alla notte intera |
| A | Apre la nota sul punto fissato |
| Invio, sul grafico | Come il clic: sul punto fissato se si vede, altrimenti al centro |
| Frecce | Spostano la vista; con Maiusc spostano il punto |
| Inizio, Fine, sul grafico | Portano il punto ai bordi della vista |
| Su e giù, nella colonna di destra | Scorrono gli avvenimenti |

## La notte aperta

- Il grafico si vede subito, senza scorrere, a 1120 x 760. Ciò che sta sopra resta basso: titolo e comandi, tre riquadri, la riga dello Shift.
- La barra di navigazione sta 48 px sopra il fondo della finestra.
- Il menu a sinistra non scorre con la pagina.
- Sotto i 1000 px la colonna di destra lascia il posto alla tabella, che ha i filtri per famiglia e, con "Rilevati", quelli per tipo, e i dettagli della sessione si chiudono in "Dettagli".
- "Avvenimenti della notte" parla come la colonna di destra: una sola dimensione di testo, l'ora come testo semplice, tutta la riga cliccabile, gli stessi tasti a icona. Niente collegamenti e niente pillole nelle righe.
- "Esporta" ha lo stesso ordine ovunque: scelte, Orari, Pacchetto, Salva in, pulsanti.
- Le spiegazioni lunghe stanno chiuse in "Come vengono trovati". A vista resta una riga.
- Un grafico senza nessun dato mostra solo "Nessun dato": niente avvenimenti, perché non ci sarebbe una curva a cui riferirli.

## Usarlo in un'altra app

| Resta uguale | Cambia |
|---|---|
| Carattere, colori di base, accento, raggi, ombre, spazi | Il nome dell'app in testata |
| Tutti i componenti, le parole e il tono dei testi | Le viste del menu e l'azione principale |
| Gesti, tasti e regole dei grafici | Numero e altezza dei grafici, filtri, contenuto dei riquadri |
| Regole per eliminare, avvisi ed errori | Cosa significa ogni colore `dato-*`, le schermate proprie |

Una differenza è ammessa solo se dipende dai dati, o se il proprietario l'ha voluta e sta scritta con il motivo nella pagina dell'app. Le altre sono errori, anche se piccole. Se una modifica è comune o di una sola app lo decide la skill [`modifica-interfaccia`](../../.agents/skills/modifica-interfaccia/SKILL.md).

Il menu può stare in alto (Sleep Guardian) o a sinistra (PolarPAP, EMGPAP): cambia la posizione, non lo stile.

L'originale è in questa repository. Le altre app ne tengono copie identiche, che non si modificano a mano: si cambia qui e si ricopia.

```
node tools/design.js copia <cartella ui dell'app>
node tools/design.js confronta <cartella ui dell'app>
```

Il primo comando copia i file e scrive `ui-tests/design.json`, con il commit di origine e le impronte. Se una copia è stata modificata nell'app si ferma e la elenca; `--sovrascrivi` la sostituisce. Il secondo dice quali copie sono cambiate o più vecchie dell'originale. Nell'app il test `design.test.js` fallisce se qualcuno ha modificato una copia. Gli aggiustamenti dell'app stanno solo nel suo `style.css`.

Per ogni app crea una pagina come `sleepguardian.md` con quattro cose: azione principale, viste, significato dei colori `dato-*`, simboli propri. Se l'app non ha grafici, i colori `dato-*` non si usano.

## Da decidere

Chiedi al proprietario prima di disegnare queste parti:

- come distinguere molte metriche insieme nell'andamento: per ora usano tinte spente fuori dai token, in `app/style.css`;
- logo o simbolo dell'app;
- tablet: per ora vale la versione per computer, con la colonna laterale sotto;
- un comando nell'app per scegliere il tema a mano.

## Lista prima di consegnare

1. Solo token e classi di questo sistema, nessun valore a mano.
2. Una sola azione principale nella pagina.
3. Il titolo dice il risultato o cosa fare.
4. Ogni numero ha nome, unità e, se serve, confronto.
5. Stati vuoto, parziale ed errore disegnati, non solo quello pieno.
6. Nessun testo sotto 12 px, nessun peso oltre 600, nessun testo tagliato, contrasti rispettati.
7. Provato da tastiera, in tema chiaro e scuro, e largo 390 px (900 x 600 nelle app da computer).
8. Le parole sono quelle della tabella in "Testi".
