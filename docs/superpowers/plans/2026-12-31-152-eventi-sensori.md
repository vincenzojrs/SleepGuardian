# #152: eventi dei sensori - Piano

In parole semplici: collegando un pacchetto di EMGPAP, il testo delle note si legge e un evento lungo si vede lungo. Issue [#152](https://github.com/vincenzojrs/SleepGuardian/issues/152).

Scelta del proprietario del 2026-12-31: testo, nomi, fascia colorata e un simbolo per tipo.

## Comportamento

- Testo (`value`) in elenco e al passaggio del mouse; un valore solo numerico non si mostra.
- Nomi: Contrazione punta, breve e lunga (i tipi che EMGPAP scrive dal 2026-12-30), Contrazione, Difetto, Nota. Un tipo sconosciuto resta com'è scritto.
- Un evento con fine colora il suo intervallo sui grafici del sensore.
- Una nota lunga va a capo dentro l'elenco.
- Forme nel colore `dato-verde`: triangolo rovesciato, croce a X, rettangolo basso. Fuori da `EVENT_TYPES`.

Nessun cambio ai dati salvati.

## Prove

`tests/format.test.js`, `tests/symbols.test.js`, `tests/browser/sensors.test.js` (nota di 20 s, nei due archivi).
