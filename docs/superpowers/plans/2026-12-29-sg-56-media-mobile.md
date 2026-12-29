# SG-56: media mobile di FC e RMSSD - piano

## Context

**In parole semplici:** nella notte si potrà sovrapporre a frequenza cardiaca e RMSSD una linea più liscia, per vedere l'andamento senza il saliscendi. I dati originali restano visibili dietro, più chiari. È un calcolo nuovo: le regole qui sotto vanno approvate prima del codice.

Chiude la #120. Riferimento: `docs/design/wireframe/notte-media-mobile.png`.

## Il calcolo, da approvare

| Voce | Proposta |
|---|---|
| Curve | Solo `polar:hr` e `polar:hrv`. Non R-R, non ECG, non sensori, non il polso dell'ossimetro |
| Finestre FC | Nessuna, 1 minuto, 5 minuti |
| Finestre RMSSD | Nessuna, 15 minuti (3 valori), 25 minuti (5 valori) |
| Scelta iniziale | Nessuna |
| Forma | Media semplice, centrata: metà finestra prima e metà dopo |
| Campioni usati | Solo gli originali validi: FC senza contatto e finestre RMSSD non utilizzabili non entrano |
| Buchi | La media non attraversa mai un'interruzione oltre 5 secondi: ai bordi usa solo il lato che c'è |
| Dati scarsi | La linea c'è solo se i campioni validi coprono almeno metà della finestra, altrimenti si interrompe |

- L'RMSSD è un valore per finestra di 5 minuti (`engine/polar.js`, e i dati di prova della v1): con 1 o 5 minuti la media sarebbe uguale all'originale. Per questo le sue finestre differiscono dal wireframe.
- Per l'RMSSD contano le finestre con il centro entro metà ampiezza; servono almeno 2 valide su 3, o 3 su 5.
- La media si calcola al disegno e non si salva. Originali, CSV, scheda "Numeri" e scala del grafico non cambiano.

## Pagina

- Nel menu della curva, sotto "Togli" e i CSV, una sezione "Media mobile" con le tre voci; quella attiva è evidenziata.
- Originali più chiari, media scura sopra. In legenda "Media mobile".
- Cursore: "Frequenza cardiaca 56, media 58"; dove la media non c'è, solo il valore.
- La scelta, una per curva, vale per tutte le notti e si salva nel browser dentro `sleep-guardian:night` (campo nuovo `average`). Un valore sconosciuto vale "Nessuna".

## File

| File | Modifica |
|---|---|
| `engine/average.js` (nuovo) | `movingAverage(channel, ms)`: stesso canale con i valori mediati; una passata sola |
| `archive/archive.js` | Finestra e campione mediati su richiesta, leggendo mezza finestra in più per lato |
| `app/night.js` | Voci nel menu, scelta salvata, testo del cursore, legenda |
| `app/plot.js`, `app/style.css` | Disegno della media sopra gli originali |

## Task

Ognuno con `tdd` e `ponytail`: prova che fallisce, codice, prova che passa, commit. Durante il lavoro solo le prove toccate.

1. **Calcolo** (`tests/average.test.js`): valori noti calcolati a mano; buco oltre 5 s; campioni esclusi; copertura sotto e sopra metà; bordo di un tratto; due frammenti contigui; finestre RMSSD 2 su 3 e 3 su 5.
2. **Archivio**: la media ai bordi della vista è uguale a quella calcolata sulla notte intera, con cursore compreso.
3. **Pagina** (`tests/browser/night.test.js`): menu solo su FC e RMSSD, linea disegnata, cursore, legenda, scelta ritrovata alla riapertura.

## Verifica e consegna

1. `node tools/demo.js <cartella>` e prova a mano; schermata a 1440 px in `docs/design/confronti/sg-56/`, accanto al wireframe, con le differenze nella PR.
2. Suite intera una volta prima della PR, con `caffeinate -dis`: comandi di `.github/workflows/verify.yml`.
3. Restano i tempi massimi: primo grafico sotto 500 ms, cursore sotto 16 ms.
4. Revisore indipendente con contesto pulito e `ponytail-review`, massimo tre giri, poi PR. Il merge spetta al proprietario.

**Esecuzione:** in questa sessione con `executing-plans`.

**Ritorno:** revert della PR; il campo `average` in più viene ignorato.
