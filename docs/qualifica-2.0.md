# Qualifica delle due modalità (SG-44)

Browser e portatile provati sulla stessa storia, con dati sintetici. Misure in [benchmarks/2026-12-v2.md](benchmarks/2026-12-v2.md).

Le prove stanno in `tests/browser/`. Dove non è detto altro, ciascuna gira in entrambe le modalità.

## Matrice

| Comportamento | Browser | Portatile | Prova |
|---|---|---|---|
| Stessi risultati dopo ogni azione: import, reimport, file aggiornato, Polar, sensore, scarto, Glasgow, note, esclusione, eliminazione, riapertura, backup e ripristino | sì | sì | `parity.test.js` |
| Import ripetuto, aggiornato, illeggibile, di un altro apparecchio | sì | sì | `archive.test.js` |
| Import interrotto e ripreso | sì | sì | `archive.test.js`, `parity.test.js` |
| Server chiuso a forza a metà import | non si applica | sì | `archive.test.js` |
| Notte, statistiche, eventi, Glasgow, Philips | sì | sì | `archive.test.js`, `night.test.js` |
| Note e allegati, anche in conflitto | sì | sì | `notes.test.js`, `archive.test.js` |
| Polar, sensori, scarto, esportazione CSV | sì | sì | `sensors.test.js`, `archive.test.js` |
| Esclusione ed eliminazione definitiva | sì | sì | `archive.test.js`, `keyboard.test.js` |
| Backup e ripristino, file mancante o alterato, spazio finito, annullamento | sì | sì | `backup.test.js` |
| Cartella sincronizzata | non c'è | sì | `folder.test.js` |
| Passaggio da browser a Mac e ritorno con il backup | sì | sì | `backup.test.js` |
| Il fuoco resta al suo posto quando un riquadro o un grafico si rifà | sì | sì | `focus.test.js`, `night.test.js` |
| Uso da sola tastiera: import, Recap, calendario, notte, note, curve, CSV, Glasgow, Polar, sensore, pagine, esclusione, eliminazione, backup | sì | sì, anche la cartella sincronizzata | `keyboard.test.js` |
| Valore di un punto della curva da tastiera | sì | sì | `night.test.js`, `keyboard.test.js` |
| Nome dei grafici e dei comandi per un lettore di schermo | sì | sì | `night.test.js`, `keyboard.test.js` |
| Cinque anni di dati | sì | sì, dopo la correzione qui sotto | `tools/bench.js`, a mano |
| Confronto numerico con la v1 | motore comune | motore comune | `tools/check-v1.js`, in CI |

## Corretto durante la qualifica

- Il cursore nel portatile superava la soglia P95 ([#158](https://github.com/vincenzojrs/SleepGuardian/issues/158)): il disegno faceva ricalcolare l'impaginazione a ogni grafico. Ora è sotto soglia ([misure](benchmarks/2026-12-v2.md)).
- Nel portatile la pagina cadeva importando cinque anni di scheda in una volta: teneva in memoria una copia di ogni file mandato al server (`archive/portable.js`).
- Nei riquadri Backup, Cartella sincronizzata e Migrazione il fuoco si perdeva quando i pulsanti cambiavano.
- I grafici della notte non avevano nome e il valore si leggeva solo col mouse.

## Limiti e cose non coperte

- Lettore di schermo vero non provato: controllati solo nomi, ruoli e valori esposti dalla pagina.
- Da sola tastiera non sono provati la migrazione dalla v1 e il ripristino di un backup.
- Con cinque anni di dati non sono provati la cartella sincronizzata e il ripristino; il backup solo nel portatile, verso una cartella.
- Le prove automatiche e le misure usano Chromium. Safari e Firefox non sono coperti.
- Dati sintetici: la prova su dati veri resta quella di SG-31.
