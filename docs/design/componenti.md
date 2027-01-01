# Componenti

Le classi sono in [`componenti.css`](componenti.css), gli esempi in [`catalogo.html`](catalogo.html).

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
| Principale | `ap-btn ap-btn--principale` | Una sola per app, in testata: l'azione da cui parte tutto |
| Di contesto | `ap-btn ap-btn--contesto` | La conferma dentro una scheda o una finestra, una per gruppo |
| Neutro | `ap-btn` | Tutto il resto, "Annulla" compreso |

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
