# SG-66: notte a tutta larghezza e rifiniture - piano

> **Per gli agenti:** eseguire con `executing-plans`, `tdd` e `ponytail`. Ticket [#146](https://github.com/vincenzojrs/SleepGuardian/issues/146).

## In parole semplici

La pagina della notte usa tutta la finestra, così i grafici sono molto più larghi. In più si correggono cinque difetti visti confrontando l'app con i wireframe.

**Come:** solo `app/`, quasi tutto CSS. Nessuna dipendenza, nessun cambio a calcoli, motore, formato salvato o file esportati.

**Specifica:** richiesta del proprietario del 29 dicembre 2026 ("pagina intera"), [wireframe](../../design/sleepguardian.md), [SG-17](2026-12-25-sg-17-pressioni-perdite-eventi.md) per il significato di ora e durata degli eventi.

## Vincoli

- La larghezza cambia solo nella pagina della notte. Recap, Notti, Note, Impostazioni e le anteprime di import restano a 1296 px.
- La testata si allarga insieme alla pagina, e il menu "Aggiungi altri dati" resta sotto il suo pulsante.
- Il pannello laterale resta di 320 px.
- L'inizio dell'evento è `time`; la durata si disegna solo se il file la dichiara (SG-17). Nessuna durata ricavata.
- Testi in italiano, senza emoji. Solo colori dei token.

## Fuori

Affollamento della notte (righe degli eventi su ogni curva, "Torna all'andamento", istruzioni, durate, riquadro Glasgow), menu dell'ingranaggio, import del sensore: restano da decidere.

## Punti di test da confermare

1. La pagina: larghezza della notte e delle altre viste.
2. `niceScale` di un segnale fermo a zero.
3. La pagina: banda della durata, notte evidenziata nel calendario.

Spazi, nome del canale e scritte Glasgow sono solo aspetto: si controllano con le schermate.

## Attenzioni per la revisione

- Passando dalla notte al Recap, o aprendo un import dalla notte, la larghezza torna 1296 px.
- Ridimensionando la finestra le curve si ridisegnano alla nuova larghezza.
- Un evento che inizia prima della finestra e finisce dentro mostra la parte visibile.
- Philips: apnee e ipopnee non hanno durata, quindi nessuna banda.
- Calendario con l'ultima notte esclusa: si evidenzia l'ultima con dati, la stessa della colonna.

## Task 1: notte a tutta larghezza

**File:** `app/style.css`, `docs/design/README.md` (riga sulla larghezza), `tests/browser/night.test.js`.

- [ ] Prova che fallisce, con `both` e `openNight(page, '2026-12-20')` a 1920 x 900:

```js
const widths = () => page.evaluate(() => ['main', '.ap-testata > div'].map(s => document.querySelector(s).clientWidth));
assert.deepEqual(await widths(), [1920, 1920]);
await page.evaluate(() => { location.hash = 'recap'; });
await page.locator('#view-recap').waitFor();
assert.deepEqual(await widths(), [1296, 1296]);
```

- [ ] `node --test tests/browser/night.test.js`: fallisce, la notte è 1296.
- [ ] In `app/style.css`: `body:has(#view-notti:not([hidden]) #night:not([hidden])):not(:has(.linking)) { --larghezza-pagina: 100%; }`. La variabile governa già pagina, testata, piè di pagina e `#add-menu`.
- [ ] In `docs/design/README.md`: "Contenuto largo al massimo 1296 px, con 24 px ai lati. La pagina della notte usa tutta la finestra."
- [ ] La prova passa. Commit `feat: the night page uses the full window width (SG-66)`.

## Task 2: durata degli eventi sulle curve

**File:** `app/plot.js` (in `show`), `tests/browser/night.test.js`.

**Produce:** per ogni evento con `duration > 0` che tocca la finestra, un rettangolo da `time` a `time + duration * 1000`, ritagliato alla finestra, in `--accento-tenue`, disegnato prima di `paint` così la curva resta sopra.

- [ ] Prova che fallisce: nella notte di prova si apre un evento con durata dall'elenco e si legge con `getImageData` del canvas della Pressione: a metà durata, fuori da curve e griglia, il pixel ha il colore di `--accento-tenue`; prima dell'inizio no.
- [ ] La prova fallisce.
- [ ] Implementare.
- [ ] La prova passa. Commit `feat: shade how long each event lasted (SG-66)`.

## Task 3: scritte Glasgow leggibili

**File:** `app/plot.js`, `app/glasgow-plot.js`.

**Interfaccia:** `paint(ctx, space)` può restituire una funzione senza argomenti; `show` la chiama dopo le linee e i simboli degli eventi. `map` restituisce così le scritte, ognuna su un fondo `--paper` largo `ctx.measureText(label).width + 6`. Le curve dei segnali non restituiscono nulla.

- [ ] Implementare.
- [ ] `node --test tests/browser/night.test.js`: passa.
- [ ] Schermata della mappa a notte intera: i dieci nomi si leggono interi. Commit `fix: event lines no longer cross the Glasgow labels (SG-66)`.

## Task 4: calendario, notte evidenziata

**File:** `app/trend.js`, `tests/browser/trend.test.js`.

**Produce:** senza una scelta, `month.show` e `month.select` ricevono la chiave dell'ultima notte con dati e non esclusa, la stessa della colonna "Ultima notte".

- [ ] Prova che fallisce: aperto il Calendario senza cliccare nulla, `button.day[aria-pressed="true"]` è uno solo e il suo `data-night` è l'ultima notte.
- [ ] `node --test tests/browser/trend.test.js`: fallisce.
- [ ] Implementare.
- [ ] La prova passa. Commit `fix: the calendar marks the night shown beside it (SG-66)`.

## Task 5: asse di un segnale fermo a zero

**File:** `app/axes.js`, `tests/axes.test.js`.

- [ ] Prova che fallisce: nella tabella di `niceScale copre l'intervallo con tacche tonde` aggiungere `[0, 0, [0, 0.25, 0.5, 0.75, 1]]`. La riga `[5, 5, ...]` non cambia.
- [ ] `node --test tests/axes.test.js`: fallisce, parte da -1.
- [ ] In `niceScale`, con `lo === hi === 0` l'intervallo è da 0 a 1.
- [ ] La prova passa. Commit `fix: a signal flat at zero has no negative axis (SG-66)`.

## Task 6: elementi appiccicati o tagliati

**File:** `app/style.css`.

- [ ] Voci di `#excluded li` distanziate di `--spazio-2`.
- [ ] In `#backup-reminder`, `--spazio-2` tra testo e pulsante.
- [ ] Campo del nome del canale (`#sensor-channels td:nth-child(2) input`) largo `min(20rem, 100%)`.
- [ ] Schermate delle tre zone: nulla si tocca, "EMG massetere - logger sintetico" si legge intero. Commit `fix: spacing in settings, backup reminder and sensor names (SG-66)`.

## Consegna

- [ ] Suite intera con `caffeinate -dis`, dalla radice: `node --test tests/*.test.js`, `node tools/check-v1.js`, `node --test tests/browser/*.test.js`, `bash tools/check-docker.sh`.
- [ ] Schermate della notte a 1440 e 1920 px accanto al wireframe, con le differenze rimaste nella PR.
- [ ] Revisione indipendente con `ponytail-review` sul commit finale, poi PR.
