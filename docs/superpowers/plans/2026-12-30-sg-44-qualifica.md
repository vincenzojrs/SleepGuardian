# SG-44: qualificare le due modalità sulla stessa storia - Piano

> Per chi esegue: skill `subagent-driven-development` oppure `executing-plans`, con `tdd` e `ponytail`. Passi a caselle.

**Obiettivo:** dimostrare che browser e portatile si equivalgono, restano usabili con cinque anni di dati e si usano tutti da tastiera. Issue [#61](https://github.com/vincenzojrs/SleepGuardian/issues/61).

**Architettura:** una sola modifica al prodotto (cursore da tastiera e nome dei grafici della notte). Il resto sono prove, uno strumento di misura e il rapporto.

**Riferimenti:** [specifica](docs/superpowers/specs/2026-12-22-sleep-guardian-2.md), [metodo, tabella dei P95](docs/superpowers/plans/2026-12-22-engineering.md), [misure v1](docs/benchmarks/2026-12-v1.md).

## Vincoli

- Testi in italiano, con `-`, senza emoji. Solo dati sintetici. Nessuna dipendenza nuova.
- Prove mirate a ogni passo, suite intera (comandi di `verify.yml`) solo prima della consegna.
- Misure sul Mac di riferimento `Mac16,11`, sotto `caffeinate -dis`, controllando `pmset -g log` alla fine.
- Una soglia P95 mancata non si corregge qui: si riporta nel rapporto con la causa se nota, si apre un ticket e la deroga la decide il proprietario.

## Casi da non perdere

1. Le frecce su un grafico non devono spostare anche la vista (task 1).
2. Un clic del mouse sul grafico non deve far saltare il cursore quando il grafico prende il fuoco (task 1).
3. Con un punto fissato, le frecce devono continuare a leggere valori (task 1).
4. Il fuoco non deve perdersi quando un comando sparisce, per esempio "Ripristina" o "Annulla zoom" (task 2).
5. Una misura su un grafico vuoto o non ancora disegnato non vale come tempo buono (task 4).

---

### Task 1: valori da tastiera e nome dei grafici della notte

**File:** `app/plot.js`, `app/night.js`, `app/glasgow-plot.js`; prove in `tests/browser/night.test.js`.

**Comportamento (da approvare):**
- Ogni grafico della notte si raggiunge con Tab. Ha `role="slider"` e come nome il nome della curva.
- Freccia sinistra/destra: il cursore si sposta di una colonna di pixel; con Maiusc di dieci. Inizio/Fine: estremi della vista. Il cursore si ferma ai bordi, la vista non si muove.
- `aria-valuetext` è `"<ora>, <nome> <valore>"`, lo stesso testo mostrato sopra la linea; con dati assenti `"nessun dato"`.
- Invio equivale al clic: fissa il punto ("Annota alle ..."); col modulo nota aperto sceglie inizio e poi fine dell'intervallo.
- A punto fissato le frecce spostano il punto. Esc lo toglie, come oggi.
- Fuori dai grafici le frecce spostano la vista, come oggi.

**Interfaccia:** `createPlot` riceve in più `name: string` e `onStep(time: number)`. `createGlasgowPlot` li inoltra. In `night.js`, `onStep` fissa di nuovo il punto se ce n'è uno, altrimenti muove il cursore.

- [ ] Prova `'da tastiera si legge il valore del grafico, e le frecce non spostano la vista'`: nei due archivi, fuoco su Flusso, Freccia destra; `aria-valuetext` contiene l'ora e `Flusso 30` o `Flusso -30`, il testo di `#range` non cambia, il nome accessibile è `Flusso`.
- [ ] Prova `'Invio fissa il punto, le frecce lo spostano, Esc lo toglie'`: `#pin-note` mostra `Annota alle <ora>`; col modulo aperto due Invio danno lo stesso intervallo di due clic.
- [ ] Prova `'il clic sul grafico non sposta il cursore per il fuoco'`.
- [ ] `node --test tests/browser/night.test.js`: le nuove falliscono.
- [ ] Implementare. Il fuoco accende il cursore solo se `:focus-visible`; il tasto chiama `preventDefault`, che il gestore di `night.js` già rispetta.
- [ ] Stesso comando: passa. Commit.

### Task 2: percorso intero da sola tastiera

**File:** creare `tests/browser/keyboard.test.js`; correzioni nei file di `app/` che la prova indica.

Percorso, nei due archivi, usando solo `page.keyboard` (la scelta dei file con l'evento `filechooser`): import della scheda dalla schermata di partenza, Recap con frecce e calendario, apertura della notte, eventi, durata, "Vai all'ora", lettura di un valore, nota su intervallo con salvataggio e rimozione, menu di una curva (sposta, togli, riaggiungi), CSV, Glasgow, import Polar e sensore con conferma, pagine Notti, Note, Impostazioni, esclusione e ripristino, eliminazione definitiva, backup.

- [ ] Scrivere la prova: a ogni passo il comando si raggiunge con al massimo N Tab (aiutante `tabTo(locator)`, che fallisce se non ci arriva), e dopo ogni azione `document.activeElement` non è `body`.
- [ ] Eseguirla. Per ogni fallimento: correzione minima, prima rossa poi verde.
- [ ] Se un passo richiede una scelta di interfaccia nuova, fermarsi e chiedere.
- [ ] Controllo dei nomi: ogni `canvas` e ogni comando visibile ha un nome accessibile, oppure è `aria-hidden`. Commit.

### Task 3: equivalenza delle due modalità

**File:** creare `tests/browser/parity.test.js`.

Una sola sequenza di azioni sul contratto dell'archivio, eseguita su `browser` e `portatile`, con `snapshot(page)` dopo ogni passo: `listNights`, `getTrend` (tutte le metriche), `getNight`, `getSignalWindow` e `getSamples` delle notti toccate, note, escluse, eliminate. Confronto con `assert.deepStrictEqual`; si ignorano solo identificativi e date generati dall'archivio.

Passi: import; stesso import; file aggiornato; import interrotto e ripreso; Polar; sensore e scarto; nota con allegato, modifica, rimozione; esclusione e ripristino; eliminazione definitiva; ricarica; backup ZIP e ripristino su archivio vuoto.

- [ ] Scrivere la prova; `node --test tests/browser/parity.test.js`.
- [ ] Controprova: alterare a mano un valore dello snapshot di un solo archivio, la prova deve fallire indicando il passo; togliere l'alterazione.
- [ ] Ogni differenza vera: `systematic-debugging`, correzione con prova rossa. Se cambia il significato di un dato, chiedere. Commit.

### Task 4: strumento di misura

**File:** creare `tools/bench.js`; riusare `tools/generate.js` e `tools/measure.js`; prova breve in `tests/browser/`.

`node tools/bench.js <cartella dati> <risultati.json> [ripetizioni=30]`, per le due modalità, stessa forma del JSON di `bench-v1.js`: mediana, P95, richieste, byte, memoria di picco, grafici disegnati.

| Scenario | Fine del tempo | Soglia P95 |
|---|---|---:|
| Avvio fino ai trend (cache vuota e calda) | grafici del Recap disegnati | 2000 ms |
| Cambio notte | primo grafico PAP disegnato | 500 ms |
| Due minuti di ECG; due minuti di EMG | curva disegnata | 500 ms |
| Aggiornamento del trend | fine del ridisegno | 200 ms |
| Movimento del cursore | testo del cursore aggiornato | 16 ms |
| Salvataggio di un testo | stato salvato | 100 ms |

Letture: nel portatile richieste e byte al server; nel browser un modulo di conteggio, servito solo dallo strumento, importato per primo nei worker, che conta letture IndexedDB e byte dei Blob.

- [ ] Prova `'bench: due notti, una ripetizione, tutti gli scenari nelle due modalità'`: ogni riga ha `n === 1` e nessun `limite`; un grafico vuoto fa fallire lo scenario.
- [ ] Rossa, implementare, verde. Commit.

### Task 5: misure, rapporto, consegna

**File:** creare `docs/benchmarks/2026-12-v2.md` e `.json`, `docs/qualifica-2.0.md`.

- [ ] Generare 1825 notti fuori dalla repository (archivio vero, non simulato: 71 GB liberi) e misurare le due modalità. Se il browser non lo regge (quota o tempo), registrare il limite e il massimo raggiunto.
- [ ] Rapporto misure: stesse sezioni di quello della v1, con colonna soglia ed esito; letture con lo storico di cinque anni. Primo import, reimport invariato e picco di RAM.
- [ ] `docs/qualifica-2.0.md`: matrice comportamento / browser / portatile / prova che lo copre; limiti; ciò che non è coperto (lettore di schermo vero: provato solo l'albero di accessibilità).
- [ ] Suite intera e `node tools/check-v1.js`: nessuna regressione numerica.
- [ ] Revisione indipendente con `ponytail-review` sul commit finale, poi PR `Closes #61`.
