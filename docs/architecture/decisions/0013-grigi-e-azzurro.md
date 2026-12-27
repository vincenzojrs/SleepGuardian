# 0013. Stile "Grigi e azzurro", comune a SleepGuardian e PolarPAP

**Stato:** approvata
**Sostituisce:** [0009](0009-direzione-visiva.md)

## Contesto

Il proprietario vuole un aspetto di famiglia tra SleepGuardian e PolarPAP: essenziale, elegante, pulito, senza colori che spiccano. "Azzurro polvere" ha fondo avorio e cinque colori per i dati.

## Alternative

| Proposta | Esito |
|---|---|
| "Azzurro polvere" e varianti di tinta su schermate delle due app | Confrontate, non scelte |
| Grigi dei wireframe con altri accenti | Confrontati, non scelti |
| Grigi dei wireframe con accento azzurro | **Scelta** il 27 dicembre 2026, dopo la prova su 125 schermate delle due app |

## Scelta

- Grigi per fondi, testi, bordi e curve. Un solo accento, azzurro spento: azione principale, scelte, focus, annotazioni, ultime 14 notti.
- Gli eventi respiratori si distinguono per forma. Avvisi in ambra spenta, errori in rosso spento.
- Carattere, misure, componenti e nomi dei token restano quelli di 0009.
- Un solo file di valori, `app/tokens.css`. PolarPAP ne tiene una copia identica.

## Motivazione

Il colore resta raro, quindi si nota dove serve. Cambiando solo i valori, componenti e regole restano validi.

## Conseguenze

- Il colore non distingue più le famiglie di dati: servono nome, forma, tratteggio o un grafico a parte.
- Andamento con molte metriche e curve Glasgow usano ancora tinte spente provvisorie: da decidere in SG-43.
- Se si cambia un valore va ricopiato in PolarPAP.

## Test

Contrasti calcolati nei due temi: testo almeno 4,5:1, campi almeno 3:1. Pagine attuali guardate a 1280 e 390 px, in chiaro e scuro, con dati sintetici.

## Ritorno

Rimettere i valori di 0009 in `app/tokens.css`.
