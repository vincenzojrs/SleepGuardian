# SG-48 - Medie delle ultime 7 notti

> **Per gli agenti:** eseguire con `executing-plans` o `subagent-driven-development`, secondo la scelta del proprietario. I passi usano caselle `- [ ]`.

## In parole semplici

In cima alla pagina iniziale torna il riquadro della v1: cinque numeri che riassumono le ultime 7 notti, senza aprire il grafico. Accanto a ogni media si legge quante notti contiene, così una media fatta su 2 notti non sembra fatta su 7.

**Obiettivo:** gli stessi cinque valori della v1, calcolati nello stesso modo.

**Come:** una funzione pura in `engine/stats.js` e un piccolo modulo della pagina, `app/latest.js`. I dati sono quelli che la pagina legge già dal catalogo: nessun originale riletto. Archivio, server e formato dei dati restano invariati. Nessuna dipendenza nuova.

**Riferimenti:** `renderOverview()` in `web/glasgow-ui.js` della v1, "At a glance" nel suo README. [Specifica](../specs/2026-12-22-sleep-guardian-2.md). Prerequisiti: SG-15 e SG-18, già su `main`. Da fare prima di SG-31.

## I cinque valori

| Nel riquadro | In parole semplici | Calcolo, uguale alla v1 |
|---|---|---|
| Apnee e ipopnee per ora d'uso | Quanti eventi ha segnato l'apparecchio per ogni ora | Totale degli eventi diviso totale delle ore. Contano solo le notti con uso maggiore di zero ed elenco degli eventi completo |
| Limitazione di flusso media | Quanto il respiro è stato limitato | Media delle medie notturne di `FlowLim.2s` |
| Uso medio | Quanto a lungo hai usato l'apparecchio | Media delle ore per notte |
| Glasgow medio | Forma del flusso, indice sperimentale | Media dei totali notturni già calcolati |
| Notti in archivio | Quante notti hai | Tutte le notti, escluse quelle che hai tolto |

## I wireframe in corso

Il recap prevede già il posto: la fascia "Medie delle ultime 14 notti", sopra il grafico. Non è però lo stesso riquadro.

| Cosa | v1 e questo piano | Wireframe |
|---|---|---|
| **Periodo** | Ultime 7 notti presenti in archivio | Ultimi 14 giorni di calendario |
| **Valori** | Cinque, fissi | Eventi per ora, perdite, uso, pressione; si cambiano dall'ingranaggio |
| **Confronto** | Nessuno | Con i 14 giorni prima e con il solito |
| **Eventi per ora** | Totale eventi diviso totale ore | Media dei valori delle singole notti |

La proposta è recuperare ora il riquadro della v1, nello stesso posto. Il numero di notti è un parametro della funzione, quindi passare a 14 non chiede di riscriverla. Scelta dei valori, confronto e aspetto restano a SG-42 e SG-43.

## Scelte da approvare con questo piano

| # | In parole semplici | Proposta |
|---|---|---|
| 1 | Quante notti | 7, come nella v1. I 14 giorni dei wireframe si decidono in SG-42 |
| 2 | Quali notti, se ci sono giorni vuoti | Le ultime 7 presenti in archivio, come nella v1, anche se non sono di fila. In più della v1 il titolo dice le date: "Ultime 7 notti in archivio, dal 2026-12-14 al 2026-12-20" |
| 3 | Quante notti contano in ogni media | Scritto sotto il numero, per esempio "su 4 notti di 7". Nella v1 si vedeva solo fermando il mouse |
| 4 | Il nome degli eventi per ora | "Apnee e ipopnee per ora d'uso", con sotto "non è un AHI clinico". La v1 scriveva "Annotated AHI" |
| 5 | Filtri dell'andamento | Non cambiano il riquadro, come nella v1 |
| 6 | Glasgow ancora in calcolo | La media usa le notti pronte e lo dice: "su 5 notti di 7, 2 in calcolo" |
| 7 | Numero del ticket | SG-48, libero al 26/12/2026. La riga si aggiunge alla roadmap in questa PR, con SG-31 che dipende da SG-48 |

## Vincoli

- Testi in italiano, senza emoji né giudizi clinici. Solo dati sintetici.
- Aspetto essenziale con i colori e gli spazi già in `app/style.css`: nessuna direzione grafica nuova.
- Il merge spetta al proprietario.

## Casi da non sbagliare

1. **Assente non è zero:** senza valori si legge "-" e "su 0 notti di 7", mai 0.
2. **Eventi per ora:** è un rapporto tra totali. La media dei rapporti notturni dà un numero diverso.
3. **Notte con uso zero:** esclusa dagli eventi per ora, compresa nell'uso medio.
4. **Philips:** limitazione di flusso e Glasgow non ci sono e restano "-". Le notti con eventi incompleti non contano.
5. **Meno di 7 notti:** "su 2 notti di 2". Con una notte sola il titolo riporta una data.
6. **Archivio vuoto:** il riquadro non si vede.
7. **Glasgow con errore:** la notte non conta e non resta "in calcolo".
8. **Import, esclusione e ripristino:** il riquadro si aggiorna insieme alla tabella.

## Interfacce

```js
// engine/stats.js
// Riepilogo delle ultime notti, come nella v1. rows in ordine di data; un valore assente non è finito.
// rows: {key, usage, apnea, hypopnea, flow, glasgow}
export function latest(rows, count = 7)
// -> {nights, events, flow, usage, glasgow}; nights: notti considerate; ogni altro campo {value: numero | null, nights: quante contano}

// app/latest.js
export function createLatest({glasgow})   // glasgow(key), come in app/glasgow.js
// -> {load(rows), update()}: load riceve le righe di getTrend, update ridisegna quando arrivano risultati Glasgow
```

## File

| File | Modifica |
|---|---|
| `engine/stats.js` | `latest` |
| `app/latest.js` | Nuovo: il riquadro |
| `app/index.html` | `<section id="latest" hidden>` in `#home`, subito prima di `#trend` |
| `app/app.js` | `latest.load(rows)` in `show()` dopo `glasgow.load`; `latest.update()` in `onChange` di Glasgow |
| `app/style.css` | Cinque valori affiancati, che vanno a capo sugli schermi stretti |
| `tests/stats.test.js`, `tests/browser/trend.test.js`, `tests/browser/page.test.js` | Prove |
| `tools/check-v1.js` | Confronto con la v1 |
| `README.md`, roadmap, questo piano | Documenti |

## Passi

### 1. Il calcolo

- [ ] Ramo `feat/sg-48-ultime-sette-notti` da `origin/main` aggiornato, con questo piano in `docs/superpowers/plans/`. Prima ricontrollare che SG-48 sia libero e che nessuna PR tocchi il riquadro. Commit `docs: plan the latest nights summary (SG-48)`.
- [ ] Scrivere le prove. I valori attesi vengono dalla `renderOverview` della v1, eseguita su queste otto notti il 26/12/2026.

| Notte | Uso (h) | Apnee | Ipopnee | Flusso | Glasgow |
|---|---|---|---|---|---|
| 1 | 100 | 900 | 0 | 9 | 9 |
| 2 | 8 | 4 | 4 | 0,1 | 1 |
| 3 | 2 | 6 | 0 | assente | assente |
| 4 | 0 | 5 | 5 | 0,3 | assente |
| 5 | 6 | assente | assente | assente | 2 |
| 6 | assente | 1 | 1 | assente | assente |
| 7 | 4 | 0 | 0 | assente | assente |
| 8 | 4 | 1 | 3 | assente | assente |

Attesi: eventi per ora 1 su 4 notti (la media dei rapporti darebbe 1,25), flusso 0,2 su 2, uso 4 su 6, Glasgow 1,5 su 2. La notte 1 resta fuori. Senza righe: tutti `null` su 0 notti.

- [ ] `node --test tests/stats.test.js`: le prove nuove devono fallire perché `latest` non esiste.
- [ ] Implementare `latest` e ripetere: verde.
- [ ] In `tools/check-v1.js` eseguire la `renderOverview` della v1 con le stesse righe, fornendole notti, conteggi e un contenitore finto al posto della pagina. Confrontare i valori e il numero di notti che la v1 scrive nel suggerimento. Casi: la tabella sopra, nessuna notte, due notti. Commit `feat: summarize the latest nights (SG-48)`.

### 2. Il riquadro

- [ ] Scrivere le prove della pagina con `withCatalog`:
  1. otto notti, le prime con valori fuori scala: cinque valori, notti contate e date del titolo corretti;
  2. filtri "Dal", "Al" e "Nascondi le notti sotto 4 ore": il riquadro non cambia;
  3. Glasgow in calcolo: "in calcolo" compare, poi la media definitiva; con un originale illeggibile la notte non conta e "in calcolo" sparisce;
  4. scheda Philips: "-" per limitazione di flusso e Glasgow;
  5. archivio vuoto: riquadro nascosto;
  6. a 390 px la pagina non scorre in orizzontale per colpa del riquadro.
- [ ] In `page.test.js`, sui due archivi: il riquadro si aggiorna dopo import, esclusione e ripristino. La prova esistente sulla riapertura deve continuare a dire che non si leggono originali.
- [ ] Eseguirle e vederle fallire, poi implementare `app/latest.js`, HTML, stile e collegamenti in `app.js`. Ripetere: verde. Commit `feat: show the latest nights summary (SG-48)`.

### 3. Documenti e consegna

- [ ] README: una frase sul riquadro e `latest.js` nell'elenco dei moduli. Roadmap: riga 48 e dipendenza di SG-31. Commit `docs: describe the latest nights summary (SG-48)`.
- [ ] Prova di sensibilità in locale: media dei rapporti al posto del rapporto tra totali, poi assente contato come zero. Le prove devono fallire.
- [ ] Eseguire i comandi di `verify.yml` dalla radice, poi `verification-before-completion`.
- [ ] PR con schermata sintetica. Revisore indipendente con `ponytail-review` sul commit finale, massimo tre cicli.

## Fuori perimetro

Periodo a scelta, valori a scelta, confronto con le notti precedenti e frase di apertura dei wireframe (SG-42 e SG-43). Medie di Polar e sensori.

## Ritorno

Revert della PR. Nessun dato salvato cambia.
