# Design system comune alle tre app

**In parole semplici:** PolarPAP ed EMGPAP si somigliano, ma hanno stili e parole scritti due volte. Qui il design system "Grigi e azzurro" riceve i pezzi che mancano, così le app copiano gli stessi file e Sleep Guardian trova pronti i componenti per la sua interfaccia. Le pagine di Sleep Guardian non cambiano.

Base: audit del 1 gennaio 2027 su PolarPAP `f41ac80` ed EMGPAP `5e7e71e`, con le scelte del proprietario.

## Scelte del proprietario

| Tema | Regola comune |
|---|---|
| Misure | Testo minimo 12 px, peso massimo 600, misura compatta 28 px nelle righe fitte |
| Parole | "Avvenimento" per ciò che è segnato sui grafici, "Nota" per ciò che scrive la persona, "Shift temporale", "Elimina", "Sleep Guardian" |
| Eliminare | 5 secondi per ripristinare. Conferma solo per ciò che non si recupera o fa perdere molto lavoro |
| Colori | Avvenimenti blu nelle due app. Un colore per gruppo solo in Sleep Guardian (#160) |
| Barra di navigazione | 48 px dal fondo della finestra |
| Parte alta della notte | "Elenco" accanto al titolo, riga dello Shift bassa, "Media mobile" accanto al nome del grafico |
| Finestra stretta | Sotto i 1000 px i dettagli della sessione stanno in "Dettagli", chiuso |
| Menu a sinistra | Resta fermo mentre la pagina scorre |
| Colonna di destra | Mostra il testo della nota, allineato a sinistra; conta le righe attive, gli eliminati a parte |
| Nota nuova | Nessun tipo suggerito. Le scelte rapide hanno un'etichetta: "Tipo" o "Testo rapido" |
| Assente | Il tratto ha due bordi visibili, 3:1 |
| Grafico senza dati | Solo "Nessun dato", senza avvenimenti |
| Differenze ammesse | Solo ciò che dipende dai dati: nome, aree del menu, azione principale, numero e altezza dei grafici, filtri, contenuto dei riquadri, schermate proprie |

## Vincoli

- `app/componenti.css` è già usato: si aggiunge in fondo, non si cambia nessuna regola esistente. Le prove del browser devono restare verdi.
- `app/tokens.css`: una sola aggiunta, `--comando-compatto` (28 px; 44 px su schermo stretto o al tocco).
- Nessun colore, raggio o ombra scritto a mano.
- I componenti dei grafici stanno in `docs/design/comuni/`, fuori da `app/`: la 2.0 non li serve e non cambia.
- Solo dati sintetici.

## Compito 1: componenti dei grafici

`docs/design/comuni/ui/` e `docs/design/comuni/ui-tests/`. Si parte dai file identici delle due app. `tests/design-comuni.test.js` li esegue nella CI che c'è già.

- `avvenimenti.js`: "Riepilogo avvenimenti"; `menu().conta(n, eliminati)` scrive "25 in elenco, 3 eliminati"; `riga({..., testo})` mostra `testo`, oppure `tipo` se manca, su una riga con i puntini e il testo intero nel `title`; `giro(ul, chiave)` lascia nel giro del Tab una riga sola; frecce su e giù con `frecce(ul, scegli)`; "Assente" con due bordi `bordo-campo`.
- `avvenimenti.css`: 12 px, 600, tasti a `--comando-compatto`, righe a sinistra. I riquadri `box-sintetici` passano a `componenti.css` come `ap-sintesi`.
- `navigatore`: ore a 12 px, tasti e testi con "Avvenimento", classe `navigatore-posto` per la barra a 48 px dal fondo.
- `annota`: titolo a 600, `etichettaScelte`, pulsanti compatti.
- `gesti.js`: mouse e tastiera dei grafici in un modulo solo, da `gesti.js` di EMGPAP: clic, trascina, doppio clic, Maiusc e trascina, Esc, A, Invio, frecce, Inizio e Fine.

## Compito 2: componenti di base e catalogo

`app/componenti.css`, in fondo: `ap-btn--compatto`, `ap-telaio` e `ap-fianco` (menu a sinistra fermo), `ap-aree`, `ap-notte` (testata della sessione) con `ap-dati` e `ap-dettagli`, `ap-sintesi`, `ap-richiudibile`, `ap-finestra` con `ap-scelta` e `ap-avanzamento` (Esporta), `ap-media`, `ap-shift`. Il catalogo mostra ogni componente in tutti gli stati, chiaro e scuro, e una notte d'esempio con i componenti del compito 1.

## Compito 3: copia e controllo

`tools/design.js`, senza dipendenze:

- `node tools/design.js copia <app/ui>` copia token, componenti, caratteri e comuni nell'app, i test in `ui-tests` accanto, e scrive `design.json` con il commit di origine e l'impronta di ogni file;
- `node tools/design.js confronta <app/ui>` elenca i file che nell'app sono cambiati, mancano o sono più vecchi dell'originale; esce con 1 se ce ne sono.

Tra i test copiati c'è `design.test.js`, che nell'app ricalcola le impronte: se una copia è stata modificata, la CI dell'app fallisce.

## Regole scritte

`docs/design/README.md`, `componenti.md`, `polarpap.md`, `emgpap.md` e l'ADR 0015, che aggiorna lo 0013.

## Prove

1. Ogni novità dei componenti ha un test che prima fallisce.
2. Modificando un carattere in una copia, `design.test.js` fallisce; rimettendolo, passa.
3. `node --test tests/*.test.js` e `node --test tests/browser/*.test.js`.
4. Ricerca: nessun colore fuori dai token, nessun testo sotto 12 px, nessun peso oltre 600, nessun "segnapost" o "scarto" nei testi.
5. Catalogo guardato a 1280 e 900 px, chiaro e scuro; contrasti calcolati.

## Ritorno

Si annulla la PR: nessuna pagina dell'app usa le classi nuove.
