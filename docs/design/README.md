# Grigi e azzurro

Un'identità visiva calma e chiara per app personali che mostrano dati. È comune a SleepGuardian e PolarPAP e si può usare uguale in altre app.

**Stato: scelto dal proprietario il 27 dicembre 2026** ([ADR 0013](../architecture/decisions/0013-grigi-e-azzurro.md)), al posto di "Azzurro polvere". Le pagine attuali dell'app usano già colori, carattere e comandi; la disposizione delle schermate è ancora da fare (SG-43). Le parti non ancora decise sono in "Da decidere": non inventarle, chiedi.

## Come usarlo (per Claude)

1. Leggi questa pagina, poi [`tokens.css`](../../app/tokens.css): accanto a ogni variabile c'è quando si usa. Per ogni elemento che disegni leggi la sua voce in [`componenti.md`](componenti.md). Per vederli tutti apri [`catalogo.html`](catalogo.html) nel browser.
2. Usa le classi di [`componenti.css`](componenti.css) e le variabili con il nome del token, per esempio `var(--accento)`. Mai un colore o un raggio scritto a mano.
3. Se l'app è SleepGuardian leggi anche [`sleepguardian.md`](sleepguardian.md), con le schermate di riferimento. Per un'altra app applica "Usarlo in un'altra app".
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

## Accessibilità

Testo 4,5:1, campi e contorno del focus 3:1. Comandi alti almeno 36 px al computer, 44 px su schermo stretto o al tocco. Tutto si fa da tastiera, focus sempre visibile. Nessuna informazione solo al passaggio del mouse. Se aggiungi animazioni, rispetta "riduci movimento".

## Usarlo in un'altra app

| Resta uguale | Cambia |
|---|---|
| Carattere, colori di base, accento, raggi, ombre, spazi | Il nome dell'app in testata |
| Tutti i componenti e il tono dei testi | Le viste del menu e l'azione principale |
| Regole dei grafici | Cosa significa ogni colore `dato-*` |

Il menu può stare in alto (SleepGuardian) o a sinistra (PolarPAP): cambia la posizione, non lo stile.

`app/tokens.css` di questa repository è l'originale. Un'altra app ne tiene una copia identica, con la cartella `fonts/`: i valori si cambiano qui e poi si ricopiano.

Per ogni app crea una pagina come `sleepguardian.md` con quattro cose: azione principale, viste, significato dei colori `dato-*`, simboli propri. Se l'app non ha grafici, i colori `dato-*` non si usano.

## Da decidere

Chiedi al proprietario prima di disegnare queste parti:

- come distinguere molte metriche insieme nell'andamento: per ora usano tinte spente fuori dai token, in `app/style.css`;
- logo o simbolo dell'app;
- gesti sui grafici (cursore, zoom, trascinamenti) come regola comune a tutte le app: in SleepGuardian valgono quelli di [`sleepguardian.md`](sleepguardian.md);
- tablet: per ora vale la versione per computer, con la colonna laterale sotto;
- un comando nell'app per scegliere il tema a mano.

## Lista prima di consegnare

1. Solo token e classi di questo sistema, nessun valore a mano.
2. Una sola azione principale nella pagina.
3. Il titolo dice il risultato o cosa fare.
4. Ogni numero ha nome, unità e, se serve, confronto.
5. Stati vuoto, parziale ed errore disegnati, non solo quello pieno.
6. Nessun testo sotto 12 px, nessun testo tagliato, contrasti rispettati.
7. Provato da tastiera, in tema chiaro e scuro, e largo 390 px.
