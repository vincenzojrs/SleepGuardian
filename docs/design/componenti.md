# Componenti

Le classi sono in [`componenti.css`](componenti.css), gli esempi in [`catalogo.html`](catalogo.html). Come stanno insieme si vede nella [notte d'esempio](notte.html).

## Testata

La fascia in alto, uguale in ogni pagina: nome dell'app, viste, azioni.

- A sinistra il nome in testo (nessun logo), poi al massimo 5 viste.
- La vista attiva ha `aria-current="page"`: testo più scuro e filo `accento` di 2 px.
- A destra l'azione principale dell'app, sempre visibile e sempre la stessa.
- Sul telefono: nome e "Altro" nella prima riga, le viste a tutta larghezza nella seconda. L'azione principale resta solo se lì si può fare.

Classi: `ap-testata`, `ap-nome`, `ap-voci`, `ap-voce`, `ap-comandi`.

## Scheda

Il contenitore bianco di ogni gruppo di contenuti, anche per un singolo numero.

- `ap-scheda` per i gruppi grandi (rientro 19 px); aggiungi `ap-metrica` per un numero con il suo confronto.
- Un numero ha sempre nome, unità e confronto a parole ("più del solito"): mai solo un colore o una freccia.
- Non mettere una scheda con ombra dentro un'altra: dentro si usano filetti o `superficie-quieta`.

## StatoVuoto

La prima schermata, quando non c'è ancora nulla da mostrare.

- Un titolo, una frase, un'azione: la stessa della Testata, che qui si toglie dall'alto per non ripeterla.
- Dice cosa succede ai file della persona.
- Nessuna illustrazione.

## Pulsante

Tre livelli di pulsante, sempre a pillola e alti almeno 36 px al computer, 44 px su schermo stretto o al tocco.

| Livello | Classe | Quando |
|---|---|---|
| Principale | `ap-btn ap-btn--principale` | Una sola per app, in testata: l'azione da cui parte tutto. Anche la conferma della finestra Esporta |
| Di contesto | `ap-btn ap-btn--contesto` | La conferma dentro una scheda o un'altra finestra, una per gruppo |
| Neutro | `ap-btn` | Tutto il resto, "Annulla" compreso |

- Nelle app da computer (`ap-telaio`, `ap-finestra`) il Principale è alto come gli altri, 36 px.
- Il testo dice cosa succede: "Collega 4 registrazioni", non "OK".
- Se è disattivato, il testo dice cosa manca: "Manca l'ora di inizio".
- Solo icona: `ap-btn--icona` con `aria-label`.
- Il rosso (`ap-btn ap-btn--elimina`) esiste solo dentro la Conferma, e solo se non si torna indietro.

## Selettore

Sceglie una vista tra 2-5 alternative sempre visibili.

- `aria-pressed="true"` sulla voce scelta: fondo `accento-tenue`, testo `accento-forte`.
- Oltre 5 voci usa un campo a scelta.
- Non serve per navigare tra pagine: quello lo fa la Testata.

Classe: `ap-selettore` su un contenitore con `role="group"` e `aria-label`.

## Menu

Un elenco di azioni che si apre da un pulsante e copre la pagina.

- Ogni voce ha al massimo una riga di spiegazione sotto.
- Si chiude con Esc e con un clic fuori; il focus torna al pulsante.
- Usa `ombra-finestra`: è l'unica ombra forte del sistema.

Classe: `ap-menu`.

## Campo

Un campo da compilare con l'etichetta sempre visibile sopra.

- Contorno `bordo-campo`, più scuro di quello dei pulsanti: si capisce che lì si scrive.
- Il segnaposto non sostituisce mai l'etichetta.
- L'errore sta sotto il campo o sopra "Salva", con `ap-errore`, e dice come rimediare. Ciò che la persona ha scritto resta.

Classe: `ap-campo` sul `<label>` che contiene `input`, `select` o `textarea`.

## Tabella

Righe confrontabili separate da filetti, dentro una scheda.

- Nessuna riga colorata a strisce e nessun bordo verticale.
- Numeri con `tabular-nums` (già nella classe).
- Una riga non disponibile resta visibile in `testo-secondario` e spiega perché.
- Sul telefono una tabella larga diventa un elenco: una voce per riga, il resto sotto.

Classi: `ap-tabella`, `ap-casella`.

## Grafico

Le regole comuni a ogni grafico: poche linee, colori con un significato fisso.

- Griglia in `filetto`, solo orizzontale; testo degli assi in `testo-secondario`; nessuna cornice.
- Curve da 1,5-1,7 px con estremi arrotondati. Un grafico per grandezza, incolonnati sullo stesso asse, mai due scale verticali insieme.
- Periodo di interesse (ultime 14 notti) in `accento`, periodo precedente in `dato-passato`.
- Le curve sono grigie: le distinguono nome, grafico, forma o tratteggio. L'accento è per il periodo di interesse e per le annotazioni.
- Dove i dati mancano si interrompe la curva e si mette il retino con "Nessun dato". Mai unire i due estremi.
- Una media è una linea più scura; i dati originali restano visibili dietro, più chiari.

## Avviso

Segnala dati mancanti o illeggibili, vicino al punto a cui si riferisce.

- Dice cosa manca e cosa resta valido: "Il resto della notte è visibile".
- `ap-badge` è la versione breve; `ap-avviso` quella con la spiegazione.
- È per i dati, non per dare giudizi sulla persona o sulla sua salute.

## Errore

Qualcosa non è riuscito. Dice sempre tre cose, in quest'ordine: che cosa è successo, che cosa è salvo, che cosa fare.

| Dove | Forma |
|---|---|
| Un campo o un modulo | `ap-errore` sopra i pulsanti; "Salva" diventa "Riprova" se riprovare serve |
| Una parte della pagina | Una scheda al posto di quella parte, con icona `errore`, titolo e "Riprova". Il resto della pagina funziona |
| Un'operazione intera, per esempio un import | Scheda larga 720 px con titolo, la frase su cosa è salvo e i passi numerati |

- `role="alert"`, così viene letto subito.
- Dati mancanti o parziali non sono un errore: per quelli c'è l'Avviso, giallo.
- Mai codici tecnici da soli, mai "Ops".

## Conferma

La domanda prima di perdere qualcosa che non si recupera. Per eliminare una nota o un avvenimento non si usa: valgono i 5 secondi di "Ripristina" (vedi "Eliminare" in `README.md`).

| Caso | Pulsante di conferma |
|---|---|
| Non si torna indietro e si perde molto | `ap-btn--elimina`, rosso |
| Una nota scritta e non salvata | `ap-btn`, neutro: "Scarta il testo", accanto a "Continua a scrivere" |
| Si torna indietro (nascondere, escludere) | `ap-btn--contesto`, e il testo dice come tornare indietro |

- Il titolo è la domanda; il testo dice che cosa sparisce e che cosa resta, citando la voce.
- Il pulsante ripete l'azione: "Scarta il testo", mai "OK" o "Sì".
- All'apertura il focus è su "Annulla". Esc annulla. Dopo, il focus torna da dove si era partiti e un messaggio breve dice che cosa è successo.
- Sul telefono sale dal basso, a tutta larghezza.

Classi: `ap-velo` attorno, `ap-conferma` dentro.

## Avanzamento

Un'operazione lunga di cui si conosce il totale.

- Nome della fase e "19 di 30", mai solo una percentuale.
- Se le fasi sono più di una si elencano sotto: fatta con il segno di spunta, in corso in 600, da fare con il cerchio vuoto.
- Dice se bisogna tenere aperta la pagina e che cosa succede chiudendola.
- I comandi che non si possono usare intanto sono disattivati.

Classi: `ap-riga`, `ap-barra`.

## Caricamento

Un'attesa breve, di cui non si conosce la durata.

- Il titolo vero c'è subito, con sotto una frase in `role="status"`: "Lettura della notte".
- Le sagome hanno la forma e il posto di ciò che arriva, così la pagina non salta. Sono `aria-hidden`.
- Con "riduci movimento" restano ferme.
- Se l'attesa ha un totale noto usa Avanzamento.

Classe: `ap-scheletro`.

## Pulsante compatto

La misura piccola del Pulsante, per le righe fitte di tabelle ed elenchi.

- Alto `comando-compatto`: 28 px al computer, 44 px su schermo stretto o al tocco. Testo 12 px.
- Solo per comandi di riga come "Ripristina" o "Recupera". Mai per un'azione principale.
- Con la sola icona è tondo, con `aria-label` che dice a quale riga si riferisce.

Classi: `ap-btn ap-btn--compatto`, con `ap-btn--icona` per la sola icona.

## Menu a sinistra

Il menu delle app da computer: nome dell'app, aree, sessione aperta e avvertenza.

- Largo 200 px. Nome, aree e avvertenza partono dalla stessa x. Resta fermo mentre la pagina scorre; se non ci sta in altezza, scorre da solo.
- L'area attiva ha `aria-current="page"`: fondo `accento-tenue`, testo `accento-forte` in 600.
- Il riquadro "Sessione aperta" ha "Chiudi sessione" largo quanto il riquadro. Senza sessione dice "Nessuna sessione aperta".
- In fondo "Non è per diagnosi".

Classi: `ap-telaio` sul contenitore del menu e del contenuto, `ap-fianco`, `ap-aree` sul `nav`, `ap-scheda ap-fianco-sessione`, `ap-piede`.

## Testata della notte

La scheda bassa in cima alla sessione aperta.

- Una riga: "Elenco" con la freccia a sinistra, il titolo (`h1`), i comandi a destra.
- Sotto, i dati della sessione in coppie nome e valore. Un valore lungo va a capo.
- Da 1000 px in su i dati si vedono sempre. Sotto stanno in "Dettagli", chiuso. Sotto i 1000 px i comandi passano nella riga di "Dettagli", così il titolo ha la sua.
- I dati sono scritti una volta sola. L'app apre e chiude il `<details>` quando cambia la larghezza; nell'HTML parte con `open`, così senza script i dati si vedono:

```js
const largo = matchMedia('(min-width: 1000px)');
const apri = () => { dettagli.open = largo.matches; };
largo.addEventListener('change', apri);
apri();
```

Classi: `ap-scheda ap-notte`, `ap-notte-riga` (con `ap-titolo` e `ap-comandi`), `ap-dettagli` sul `<details>`, `ap-dati` sul `<dl>`, con un `div` per coppia.

## Riquadri di sintesi

I tre valori della notte, in una riga sopra i grafici.

- Nome sopra, valore grande con il suo dettaglio accanto. Se non ci sta, il dettaglio scende sotto.
- Sempre tre riquadri, anche senza valori: si scrive "Nessun dato".

Classi: `ap-sintesi` sul `<dl>`, con un `div` per riquadro; il dettaglio in `small`.

## Richiudibile

Una scheda che si apre e si chiude, per ciò che non serve sempre.

- Nel titolo: nome a sinistra, riassunto e freccia a destra. La freccia si gira quando è aperta.
- Il riassunto dice lo stato senza aprire: "25 in elenco, 3 eliminati".
- Parte chiusa.

Classi: `ap-scheda ap-richiudibile` sul `<details>`, `ap-sezione`, `ap-riassunto`, `ap-freccia` sull'icona; il contenuto sta in un `div`.

## Shift temporale

I campi per spostare gli orari e ciò che ne segue. Uguale nelle due app.

Sta in un Richiudibile. Nel riassunto, chiuso: "Nessuno", oppure il valore col segno ("+1 h 2 min"; le parti a zero non si scrivono), "Non valido", o "Non disponibile".

In quest'ordine:

1. Quattro campi in quattro colonne, Verso, Ore, Minuti, Secondi: alti 36 px, stesso raggio (`raggio-scheda`), stesso carattere (14 px); il Verso ha la freccia disegnata.
2. Se il valore non vale, `ap-errore` sotto i campi, a tutta larghezza: "Shift temporale non valido: scrivi numeri interi senza segno, con minuti e secondi da 0 a 59, al massimo 24 ore." Ciò che è scritto resta.
3. Nota 12 px: "+ : l'orologio del PAP è avanti, gli orari esportati si spostano in avanti".
4. Tabella piccola (al massimo 420 px): righe Inizio e Fine, colonne "Originale" e "Con lo shift". Tutto a peso 400, 13 px; intestazioni 12 px grigie. Con un valore non valido "Con lo shift" mostra "-". Quando la data cambia, accanto all'ora c'è "giorno dopo" o "giorno prima" (`ap-nota`, 12 px): ogni orario si confronta con la data del proprio originale.
5. Nota 12 px: "Lo shift si applica a tutto ciò che esporti e resta ricordato per questa sessione. Gli originali non cambiano."

Stati:

- Già applicato (copia con shift): `ap-avviso` prima dell'ultima nota: "Shift già applicato. Questa sessione è già una copia con shift X. Un nuovo shift si somma a quello. Sleep Guardian legge lo shift dalla sessione e non lo applica una seconda volta. In totale Y."
- Non disponibile: al posto di tutto, una nota con il motivo.
- Avviso sugli orari della sessione (per esempio il fuso): `ap-avviso` sopra i campi.
- Per spegnere tutto usa `disabled` sul `fieldset`. Un errore di salvataggio segue le regole di "Errore".

Classi: `ap-shift` sul `fieldset` con `ap-campo`, `ap-nota`, `ap-tabella ap-shift-orari`.

## Tabella degli avvenimenti

Tutti gli avvenimenti della notte, in un Richiudibile "Avvenimenti della notte". Parla la lingua della colonna di destra, con un solo testo.

In quest'ordine:

1. Avvisi, se servono: errore di un comando, note bloccate, dati incompleti.
2. Filtri per famiglia con il conteggio: Tutto, Rilevati, Tuoi, Sospetto, Assente, Eliminati (`ap-selettore`, 13 px, peso 500; vanno a capo se non ci stanno). Se un conteggio non si sa, "-". "Tutto" lascia fuori gli eliminati. Il numero è sempre quello delle righe che il filtro mostra: nei 5 secondi per ripristinare, una nota resta in "Tutto" e "Tuoi", barrata, e solo il riassunto la conta tra gli eliminati.
3. Con "Rilevati" scelto, accanto, un select per tipo: Tutti, Lunghe, Brevi, Punte in EMGPAP; Tutti, Battito, R-R, HRV in PolarPAP. È lo stesso filtro della colonna, e la sostituisce quando la colonna non c'è.
4. Colonne: Inizio, Fine, Avvenimento, Dettaglio, comandi (intestazione solo per i lettori di schermo). Celle 13 px, peso 400, colore del testo, cifre tabulari; intestazioni 12 px, peso 400, grigie; Fine o Dettaglio senza valore "-" in grigio; senza comandi la cella resta vuota. Il testo di una nota va a capo in Dettaglio.
5. "Non ci sono avvenimenti.", o "Le note non si possono leggere.", se la tabella è vuota.
6. Oltre 500 righe si mostrano le prime 500 e sotto "Altri N: restringi con i filtri".
7. Nota: "Un clic su una riga fissa lì il punto, senza cambiare la durata. Non è una diagnosi."
8. `<details>` "Come vengono trovati", chiuso, 12 px: la spiegazione di ciascuna app.

Righe:

- L'ora è testo semplice, né collegamento né pillola. Tutta la riga si clicca e fissa il punto senza cambiare la durata della vista. Al passaggio fondo `superficie-quieta`, scelta `accento-tenue`.
- Comandi: i tasti tondi a icona della colonna, 28 px (modifica, elimina, recupera). Scritto resta solo "Ripristina". Un comando non sceglie la riga; il secondo clic di un doppio clic non conta. Esc toglie la scelta anche dalla tabella.
- Riga eliminata o in attesa: ora, avvenimento e dettaglio barrati e grigi.
- Tastiera: l'ora è un pulsante senza ornamenti, con nome per esteso (ora, avvenimento, dettaglio, "eliminato"); un solo fermo del Tab per la tabella, frecce su e giù. Un clic sulla riga porta il focus su quel pulsante.

Classi e funzioni: `avv-tabella-filtri`, `ap-tabella` dentro `ap-scorre`, `avv-come` sul `<details>`. Le righe le crea `avvenimenti.rigaTabella`, il limite `avvenimenti.taglia`, la tastiera `avvenimenti.giro` e `avvenimenti.frecce` sul `tbody`; i tasti `avvenimenti.tasto` e `avvenimenti.ripristino`.

## Media mobile

I comandi della media, accanto al nome del grafico.

- Cursore "Ampiezza" con il suo valore e, dopo, la casella "Media mobile", a destra: accendendola la casella non si sposta.
- La legenda sta sotto il nome: originale sottile in `accento-medio`, media più spessa in `accento`. Nome e legenda sono alti quanto i comandi, così accendendo la media il grafico non scende.
- I comandi stanno sempre sulla riga del nome. Se il cursore non ci sta va sotto la casella, che resta in alto a destra.
- A media spenta ampiezza e legenda spariscono e non occupano posto. Lo fa il CSS, guardando la casella.

Classi: `ap-media` con `ap-media-nome` (`ap-sezione` e `ap-media-legenda`, con `ap-tratto` e `ap-tratto--media`) e `ap-media-comandi` (prima `ap-media-ampiezza`, poi `ap-casella`).

## Esporta

La finestra per esportare una sessione. Una sola, uguale nelle due app: `<dialog>` aperto con `showModal()`, largo 560 px; Esc e "Annulla" la chiudono. Se è bassa i pulsanti restano a portata.

La scelta, in quest'ordine:

1. Titolo 18 px, 600: "Esporta per Sleep Guardian".
2. Testo 14 px: "Sleep Guardian riceve un solo file con tutti i dati. Scegli che cosa aggiungere ai segnali originali: la sessione resta invariata." (EMGPAP: "al segnale originale").
3. Avvisi ed errori: fuso orario, sessione che non si può esportare, shift non valido (allora "Orari" sparisce ed "Esporta" è spento).
4. Scelte, ognuna con la casella, titolo 14 px 600 e spiegazione 12 px: "Segnali originali" o "Segnale originale" (spuntata e spenta), "Note e avvenimenti", "Medie mobili" (spenta se nessuna è accesa, e lo dice), e in PolarPAP per ultima "Escludi gli R-R che tornano indietro nel tempo".
5. Orari, Pacchetto, Salva in con "Cambia...": etichette 12 px grigie, valori 14 px peso 400, la stessa distanza fra le tre coppie.
6. "Annulla" ed "Esporta".

"Orari": "Come registrati: nessuno shift temporale.", oppure "Shift temporale di X: si applica a tutto il pacchetto."; su una copia già spostata, "Già spostata di X: nessun nuovo shift temporale.", oppure "Già spostata di X, nuovo shift temporale di Y: si applica a tutto il pacchetto."

Gli altri stati:

- In corso, "Esportazione in corso...": "Preparo il pacchetto. La sessione di partenza resta invariata.", barra, percentuale, "Annulla esportazione".
- Riuscito, "Esportazione riuscita": "La sessione di partenza è invariata. Importa questo file in Sleep Guardian. Se esporti e importi di nuovo, la registrazione si aggiorna senza doppioni.", Pacchetto, Contenuto (elenco di ciò che c'è dentro, shift compreso), "Chiudi" e "Mostra nella cartella".
- Errore, "Esportazione non riuscita": il motivo in `ap-errore`, "La sessione è invariata e non è rimasto nessun file incompleto. Riprova usa le stesse scelte.", "Pacchetto non creato", "Salva in" con "Cambia...", "Chiudi" e "Riprova".

Classi: `ap-finestra`, `ap-scelta`, `ap-destinazione` (un `dl` con un `div` per coppia, poi il pulsante), `ap-avanzamento` (con `ap-barra`), `ap-comandi ap-finestra-azioni`.

## Pagina della sessione

La disposizione della sessione aperta nelle app da computer.

- In colonna: testata, sintesi, Shift temporale, grafici, tabella, navigatore.
- Da 1000 px la colonna degli avvenimenti, 320 px, sta a destra dei grafici; non decide l'altezza della riga.
- Sotto i 1000 px la colonna sparisce e gli spazi si stringono.
- In fondo resta lo spazio per il navigatore.

Classi: `ap-principale`, `ap-grafici` con `ap-fogli` e `ap-colonna`; `chart ap-tela` attorno al canvas di un grafico; `ap-scorre` attorno a una tabella larga.

## Navigatore

La barra in basso con la notte in piccolo e il riquadro del tratto mostrato. Sta in [`comuni/`](comuni/ui), in `navigatore.js` e `navigatore.css`.

- Il riquadro si sposta e si allarga dai bordi; "+" e "-" ingrandiscono attorno al punto fissato.
- Sotto, le ore in 12 px. "Annota" apre la Finestra della nota; le frecce vanno all'Avvenimento precedente e successivo; "Notte intera" torna indietro.
- Sta 48 px sopra il fondo della finestra.
- Quando è nascosto tiene il suo posto, così la pagina non salta.

Classi: `navigatore-posto` sul contenitore, le altre le crea il componente.

## Finestra della nota

La finestrella accanto al punto scelto sul grafico, per scrivere una Nota. Sta in [`comuni/`](comuni/ui), in `annota.js` e `annota.css`.

- Si mette dove non copre il punto o il tratto scelto.
- Nessun tipo suggerito in partenza; premere di nuovo il tipo scelto lo toglie. Le scelte rapide hanno un'etichetta: "Tipo" o "Testo rapido".
- Titolo in 600, pulsanti compatti. L'etichetta delle scelte si passa con `etichettaScelte`.
- Se un'ora compare due volte chiede quale. Se il salvataggio non riesce il pulsante diventa "Riprova" e il testo resta.
- Una nota scritta e non salvata non si perde senza una Conferma.

Classi: le crea il componente.

## Colonna degli avvenimenti

A destra dei grafici, il "Riepilogo avvenimenti" della notte. Sta in [`comuni/`](comuni/ui), in `avvenimenti.js` e `avvenimenti.css`.

- Conta le righe attive e gli eliminati a parte: "25 in elenco, 3 eliminati".
- Ogni riga mostra il testo della nota, o il tipo se il testo manca, a sinistra su una riga con i puntini. Il testo intero è nel `title` e nella finestra della nota.
- Con Tab si entra in una sola riga; su e giù scorrono le altre.
- Il tratto "Assente" ha due bordi di 1 px in `bordo-campo`, nel grafico e nel segno della legenda.
- Un'eliminazione segue le regole di "Eliminare" in `README.md`.
- Sotto i 1000 px lascia il posto alla tabella, con gli stessi filtri.

Classi: le crea il componente.

## Etichette

I nomi e i numeri sopra un grafico. Stanno in [`comuni/`](comuni/ui), in `etichette.js` e `etichette.css`.

- In alto i trattini, sotto le scritte, poi il segnale.
- Le scritte che si toccherebbero diventano un gruppo con il numero; l'elenco compare sul numero.
- Mai testo sotto 12 px.

Classi: `chip-elenco` per l'elenco di un gruppo.

## Gesti

Mouse e tastiera dei grafici, uguali in tutte le app, in [`gesti.js`](comuni/ui/gesti.js).

- Clic, trascina, doppio clic, Maiusc e trascina; Esc, A, Invio, frecce, Inizio e Fine.
- Invio, sul grafico, vale come il clic: sul punto fissato se si vede, altrimenti al centro.
- L'app passa al modulo le sue operazioni (`gesti({grafici, ...})`) e chiama `annulla()` quando cambia sessione.
- Cosa fa ogni gesto è nella tabella "Gesti sui grafici di una notte" di `README.md`.
- Ciò che si fa con il mouse si fa anche da tastiera o con i comandi del Navigatore.
