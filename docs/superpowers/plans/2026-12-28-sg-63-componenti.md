# SG-63: componenti, date, simboli e assi comuni - piano

> **Per gli agenti:** eseguire con `subagent-driven-development`, `tdd` e `ponytail`. Parte della issue [#133](https://github.com/vincenzojrs/SleepGuardian/issues/133) (la PR spunta i criteri di SG-63 e **non chiude** `#133`). Approvato dal proprietario il 2026-12-28.

**Obiettivo:** dotare l'app dei mattoni comuni del design system (`app/componenti.css`, selettore, scheda, pulsante con icona, menu), della formattazione italiana di date/durate/numeri, degli assi con numeri tondi e dei simboli per tipo di evento riconoscibili senza colore, senza modificare i calcoli ne i file esportati.

**Come:** quattro task incrementali con TDD: (1) formattazione italiana in `app/format.js` applicata all'app; (2) assi con numeri tondi in `app/axes.js` applicati a `plot.js`, `chart.js` e `glasgow-plot.js`; (3) simboli per tipo di evento in `app/symbols.js` (aggiornando `docs/design/sleepguardian.md` con le forme approvate) applicati a `plot.js` e `night.js`; (4) spostamento di `componenti.css` in `app/componenti.css`, costruttori UI comuni in `app/ui.js`, rimozione dei valori a mano da `app/style.css` e verifica screenshot a 1440 px su dati demo.

**Specifica:** criteri di `[SG-63]` nella issue #133, [piano dei wireframe](2026-12-27-wireframe.md), [docs/design/README.md](../../design/README.md), [docs/design/sleepguardian.md](../../design/sleepguardian.md), [docs/design/componenti.md](../../design/componenti.md).

## Global Constraints

- Nessun framework ne fase di build; nessuna dipendenza nuova.
- Solo dati sintetici; testi in italiano, con il trattino `-` e senza emoji.
- Nessun cambiamento ai calcoli del motore (`engine/`) ne ai file esportati (CSV in `engine/export.js`, nome file CSV `YYYY-MM-DD_...csv`, ZIP di backup, cartella sincronizzata, allegati delle note, valori ISO di `<input>` e `<option.value>`).
- Solo token e classi di `app/tokens.css` e `app/componenti.css`: nessun colore scritto a mano (tranne il blocco provvisorio `--series` e `--glasgow-0..9` fino a SG-51/SG-55), nessun raggio fuori da `--raggio-pillola` e `--raggio-scheda`, nessun testo sotto 14 px, comandi alti almeno 44 px, cifre con `tabular-nums`, tema chiaro e scuro, tastiera, zero scorrimento orizzontale a 390 px.
- Comandi di verifica: quelli di `.github/workflows/verify.yml`, eseguiti dalla radice del worktree.

## Review Focus

- Fusi orari nelle date (`dateTitle`, `dateLong`, `dateShort`): una chiave `2026-12-25` deve rendere sempre il 25 dicembre 2026 anche con `TZ=America/New_York` (sempre `timeZone: 'UTC'`).
- Separatore migliaia su 4 cifre in `it-IT`: `number(1825)` deve restituire `"1.825"` (`useGrouping: 'always'`), non `"1825"`.
- Valori tecnici preservati: `option.value`, `input[type="date"]`, nomi file CSV (`2026-12-20_Flusso_finestra.csv`) e chiavi archivio restano ISO `YYYY-MM-DD`.
- Simboli vuoti sul canvas: il triangolo vuoto, il cerchio vuoto, il quadrato vuoto e il rombo vuoto devono riempire l'interno con `--paper` prima del bordo, cosi la linea verticale tratteggiata dell'evento non li attraversa.
- `local/server.py` e `Dockerfile` non servono `docs/`: `app/componenti.css` deve vivere dentro `app/` ed essere importato anche da `docs/design/componenti.css` / `catalogo.html`.

---

### Task 1: date leggibili, durate brevi e numeri all'italiana

**Files:**
- Modify: `app/format.js`
- Modify: `app/night.js`, `app/latest.js`, `app/app.js`, `app/trend.js`, `app/glasgow.js`, `app/polar.js`, `app/sensors.js`, `app/migrate.js`, `app/backup.js`, `app/folder.js`
- Create: `tests/format.test.js`
- Modify: test browser esistenti che asserivano `"h XX min"` o `"Notte del YYYY-MM-DD"` (`tests/browser/page.test.js`, `tests/browser/night.test.js`, `tests/browser/trend.test.js`, `tests/browser/migrate.test.js`, `tests/browser/polar.test.js`, `tests/browser/sensors.test.js`, ecc. - solo dove cambia il formato visualizzato, senza allentare asserzioni).

**Interfaces:**
- Produces in `app/format.js`:
  - `number(v, maxFractionDigits = 2) -> string`: usa `it-IT` con `useGrouping: 'always'`, `maximumFractionDigits: maxFractionDigits`, `signDisplay: 'negative'`; non finiti -> `'-'`. Esempi: `1825 -> "1.825"`, `9.3 -> "9,3"`, `-1100 -> "-1.100"`.
  - `duration(hours) -> string`: `"7 h 02"`, `"6 h 54"`, `"0 h 04"` (senza `" min"`).
  - `clockAxis(time, stepMs) -> string`: `"HH:MM"` se `stepMs >= 60_000` e `time % 60_000 === 0`, `"HH:MM:SS"` se `stepMs >= 1_000` (o secondi non zero), `"HH:MM:SS,mmm"` sotto `1_000` ms. `clock(time, thousandths)` resta invariata.
  - `dateTitle(key) -> string`: `"Venerdì 25 dicembre 2026"` (calcolato in UTC su `key + 'T00:00:00Z'`, iniziale maiuscola). Se `key` non e ISO `YYYY-MM-DD`, restituisce `String(key)`.
  - `dateLong(key) -> string`: `"25 dicembre 2026"` (UTC).
  - `dateShort(key, withYear = false) -> string`: `"25 dic"` oppure `"25 dic 2026"` (UTC, senza punto dopo il mese).
- Applicazione in `app/`:
  - `#night-title` mostra `dateTitle(key)` (senza prefisso `"Notte del "`).
  - Date visibili in tabella `#nights`, `#latest h2`, `#readout`, `#excluded`, `#polar-night`/`#sensor-night`/`#align-night` (solo `.textContent`, mai `.value`!), messaggi di stato, report migrazione e lista notti non calcolate usano `dateLong(key)`.
  - Interi visibili potenzialmente >= 1000 (`rows.length` in `#latest`, `inspirations`, campioni/righe scartate in sensori e notte, MB in `backup.js`, conteggi in `migrate.js`) usano `number(...)`.
  - `engine/export.js`, nome file CSV (`wanted` ISO) e nomi file backup non cambiano.

- [ ] **Step 1 (Red):** scrivere `tests/format.test.js` che verifica `number` (inclusi `1825`, `-1100`, `9.3`, `NaN`), `duration` (`7 + 2/60 -> "7 h 02"`, `0.067 -> "0 h 04"`), `dateTitle`, `dateLong`, `dateShort` (con e senza anno, anche eseguendo il controllo con fuso diverso o verificando UTC), `clockAxis` (`stepMs` 3600000, 15000, 500).
- [ ] **Step 2:** eseguire `node --test tests/format.test.js` e verificare il fallimento atteso.
- [ ] **Step 3 (Green):** implementare `app/format.js` e aggiornare i punti di visualizzazione in `app/` e le relative stringhe attese nei test browser.
- [ ] **Step 4:** eseguire `node --test tests/format.test.js tests/*.test.js` (e i test browser toccati) e verificare 0 fallimenti.
- [ ] **Step 5:** commit `feat: Italian dates, short durations and grouped numbers (SG-63)`.

---

### Task 2: assi dei grafici con numeri tondi

**Files:**
- Create: `app/axes.js`
- Create: `tests/axes.test.js`
- Modify: `app/plot.js`, `app/chart.js`, `app/glasgow-plot.js`
- Modify: test browser che controllavano le coordinate Y dipendenti dal vecchio margine dell'8% o le vecchie etichette ISO dell'asse X (`tests/browser/night.test.js`, `tests/browser/trend.test.js`).

**Interfaces:**
- Consumes: `number`, `clockAxis`, `dateShort` da `app/format.js` (Task 1).
- Produces in `app/axes.js`:
  - `niceScale(lo, hi, maxTicks = 5) -> {min: number, max: number, step: number, ticks: number[]}`:
    - Sceglie `step` nella famiglia `1, 2, 2.5, 5 * 10^k` cosi che `min = floor(lo / step) * step` e `max = ceil(hi / step) * step` producano tra 2 e `maxTicks` tacche tonde esatte (pulendo errori floating-point), con `min <= lo` e `max >= hi`. Se `lo === hi`, costruisce comunque una scala tonda valida intorno a `lo` (es. `[0, 1]` o `[lo - step, lo + step]`).
  - `niceTimeTicks(start, end, maxTicks = 6) -> {step: number, ticks: number[]}`:
    - Sceglie il piu piccolo passo canonico in `[50, 100, 200, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000, 120_000, 300_000, 600_000, 900_000, 1_800_000, 3_600_000, 7_200_000, 10_800_000, 21_600_000]` che produce `<= maxTicks` multipli `k * step` in `[start, end]`, e restituisce quei multipli ordinati (se per un intervallo piccolissimo non cade alcun multiplo interno, restituisce `[start, end]`).
- Applicazione nei grafici:
  - `app/plot.js`: usa `niceScale(lo, hi, 5)` per `min`, `max`, linee di griglia ed etichette Y; usa `niceTimeTicks(start, end, width() < 400 ? 3 : 6)` con `clockAxis(t, step)` per l'asse X (clampando la X del testo per non tagliare ai bordi).
  - `app/chart.js`: formatta le date sull'asse X con `dateShort(keys[i], multiYear)` (dove `multiYear` e vero quando primo e ultimo `key` hanno anno diverso). Non aggiunge margine `LEFT` al grafico multi-metrica attuale (che resta di competenza di SG-51).
  - `app/glasgow-plot.js`: in modalita `curves`, usa 3 tacche tonde (`0, 4,5, 9` a sinistra e `0, 0,5, 1` a destra) al posto di `0, 0,33, 0,67, 1`.

- [ ] **Step 1 (Red):** scrivere `tests/axes.test.js` che verifica:
  - `niceScale(-30, 30, 5)` -> `min <= -30`, `max >= 30`, tacche tutte multipli esatti di `step` (es. `-40, -20, 0, 20, 40` o `-40, 0, 40`), nessuna cifra sporca;
  - `niceScale(4, 10, 5)` -> tacche tonde (es. `4, 6, 8, 10` o `0, 5, 10` / `4, 5, ...` con `min <= 4, max >= 10`);
  - `niceScale(5, 5, 5)` -> `min < max`, tacche tonde contenenti `5`;
  - `niceScale(0.05, 0.27, 5)` -> nessun artefatto `0.30000000000000004`;
  - `niceTimeTicks` su `23:12:00..06:29:00` (notte intera) produce multipli esatti di ora (`00:00`, `01:00`, ...) e su 2 minuti produce multipli esatti di 15/30 s (`00:07:45`, `00:08:00`, ...).
- [ ] **Step 2:** eseguire `node --test tests/axes.test.js` e verificare il fallimento atteso.
- [ ] **Step 3 (Green):** implementare `app/axes.js` e aggiornare `app/plot.js`, `app/chart.js`, `app/glasgow-plot.js` (piu eventuali asserzioni di coordinate/testo in `tests/browser/night.test.js` e `tests/browser/trend.test.js`).
- [ ] **Step 4:** eseguire `node --test tests/axes.test.js` e `node --test tests/browser/night.test.js tests/browser/trend.test.js` (con `BypassSandbox` se servono porte locali).
- [ ] **Step 5:** commit `feat: round chart axes and Italian time ticks (SG-63)`.

---

### Task 3: simboli per tipo di evento riconoscibili senza colore

**Files:**
- Create: `app/symbols.js`
- Create: `tests/symbols.test.js`
- Modify: `app/plot.js`, `app/night.js`, `docs/design/sleepguardian.md`
- Modify: `tests/browser/night.test.js` (aggiungere verifica dei simboli SVG in `#events` e dei simboli disegnati sul canvas).

**Interfaces:**
- Produces in `app/symbols.js`:
  - `eventStyle(type) -> {shape, filled, token}` con mappatura approvata dal proprietario:
    - `'Obstructive apnea'` -> `{shape: 'triangle-up', filled: true, token: '--testo'}`
    - `'Central apnea'` -> `{shape: 'triangle-up', filled: false, token: '--testo'}`
    - `'Hypopnea'` -> `{shape: 'square', filled: true, token: '--accento-medio'}`
    - `'RERA'` -> `{shape: 'diamond', filled: true, token: '--dato-azzurro'}`
    - `'Apnea'` (apnea non classificata) -> `{shape: 'triangle-down', filled: false, token: '--testo'}`
    - `'Clear airway apnea'` -> `{shape: 'circle', filled: false, token: '--testo'}`
    - `'Flow limitation'` -> `{shape: 'square', filled: false, token: '--accento-medio'}`
    - `'Vibratory snore'` -> `{shape: 'diamond', filled: false, token: '--dato-azzurro'}`
    - Altri tipi (`'Periodic breathing'`, `'Variable breathing'`, `'Large leak'`, `'Pressure pulse'`, eventi sensori esterni, sconosciuti) -> `{shape: 'circle', filled: true, token: '--dato-ardesia'}`
  - `drawEventSymbol(ctx, type, x, y, css, size = 8)`: disegna la forma centrata in `(x, y)` su Canvas; se `!filled`, riempie prima con `css.getPropertyValue('--paper')` e poi traccia con `lineWidth = 1.5` e `css.getPropertyValue(token)`.
  - `createEventSymbol(type, size = 10) -> SVGSVGElement`: crea `<svg class="event-symbol" width="size" height="size" viewBox="0 0 12 12" aria-hidden="true" data-shape="..." data-filled="true|false">` con il path/polygon/rect/circle corrispondente e `var(...)` del token.
- Aggiornamento `docs/design/sleepguardian.md`: completare la tabella "Simboli degli eventi" con le 4 forme approvate e rimuovere la riga "Da decidere".
- Applicazione in `app/plot.js` (simbolo in cima a ogni linea evento a `y = TOP + 5`, dopo aver tracciato i tratteggi) e in `app/night.js` (prepende `createEventSymbol(text)` nei bottoni di `#events` e `.sensor-events`).

- [ ] **Step 1 (Red):** scrivere `tests/symbols.test.js` che verifica `eventStyle` su tutti gli 8 tipi principali e sul fallback (controllando che nessuna coppia di questi tipi condivida la stessa coppia `(shape, filled)`, cosi restano riconoscibili anche in scala di grigi/senza colore!), e verifica `drawEventSymbol` con un contesto 2D mock (controllando `fill()` con `--paper` prima di `stroke()` per le forme vuote).
- [ ] **Step 2:** eseguire `node --test tests/symbols.test.js` e verificare il fallimento atteso.
- [ ] **Step 3 (Green):** implementare `app/symbols.js`, integrarlo in `app/plot.js` e `app/night.js`, aggiornare `docs/design/sleepguardian.md`, e aggiungere la prova browser in `tests/browser/night.test.js` (simboli SVG distinti in `#events` e pixel dei simboli sul canvas).
- [ ] **Step 4:** eseguire `node --test tests/symbols.test.js` e `node --test tests/browser/night.test.js`.
- [ ] **Step 5:** commit `feat: event type symbols on charts and lists (SG-63)`.

---

### Task 4: componenti CSS comuni (`app/componenti.css`, `app/ui.js`) e ripulitura `app/style.css`

**Files:**
- Create: `app/componenti.css` (spostato da `docs/design/componenti.css`)
- Modify: `docs/design/componenti.css` (re-import `@import "../../app/componenti.css";`)
- Modify: `docs/design/README.md` (aggiornare il link a `../../app/componenti.css` se necessario)
- Create: `app/ui.js`
- Modify: `app/index.html`, `app/style.css`, `app/latest.js`, `app/night.js`, `app/glasgow-plot.js`, `app/trend.js`, `app/keys.js`, `app/app.js`
- Modify: `tests/repo.test.js`, `tests/browser/page.test.js`, `tests/browser/trend.test.js`, `tests/browser/night.test.js`

**Interfaces:**
- Produces in `app/ui.js`:
  - `createSelector({label, options, value, onChange, id}) -> HTMLElement` (`.ap-selettore`, `role="group"`, `aria-label`, bottoni con `aria-pressed="true|false"`, getter/setter `.value` che aggiorna `aria-pressed`).
  - `iconSvg(name) -> SVGSVGElement`: icone a linea (`fill="none"`, `stroke="currentColor"`, `stroke-width="1.7"`, `stroke-linecap="round"`, `stroke-linejoin="round"`, `aria-hidden="true"`) per `'import'`, `'chevron-left'`, `'chevron-right'`, `'arrow-up'`, `'arrow-down'`.
- Adozione di `app/componenti.css` in `app/index.html`, `app/style.css` e moduli UI:
  - `app/style.css` importa `tokens.css` e `componenti.css` (`@import "tokens.css"; @import "componenti.css";`).
  - `body` ha `class="ap"`, `header` `.ap-testata`, `nav` `.ap-voci` + link `.ap-voce`, contenitore comandi `.ap-comandi`, `main` `.ap-pagina`, `#add-menu` `.ap-menu`.
  - Pulsanti: `.ap-btn` (piu `.ap-btn--principale` su `#import` e `#welcome-import`, `.ap-btn--contesto` su `#open-night`, `#note-add`, `#note-save`, `#polar-confirm`, `#sensor-confirm`, `#align-confirm`, `.ap-btn--icona` con `iconSvg(...)` e `aria-label` su `#earlier`, `#later`, `#night-previous`, `#night-next` e sui bottoni `Sposta su`/`Sposta giù` di `app/night.js`).
  - Schede: `.ap-scheda` sui contenitori di primo livello (`#welcome`, `#trend`, `#nights-list`, `#sensor-preview`, `#polar-preview`, pannelli di primo livello in `#night` e `#view-impostazioni`, senza mai annidare `.ap-scheda` dentro `.ap-scheda`); in `#latest`, ogni voce metrica e una `.ap-scheda.ap-metrica` con `.ap-valore`.
  - Tabelle `.ap-tabella`, campi `.ap-campo`, caselle `.ap-casella`, avvisi `.ap-avviso`, errori `.ap-errore`.
  - Selettori `.ap-selettore`: Tipo di grafico Glasgow (`Mappa | Curve` in `app/glasgow-plot.js`) e Media mobile (`Nessuna | 3 giorni | 7 giorni | 14 giorni` in `app/index.html` / `app/trend.js`). `#span` resta `<select>` fino a SG-54.
  - `app/style.css` elimina tutte le duplicazioni di `componenti.css` e tutti i colori, raggi (`3px` su `.swatch` -> `var(--raggio-pillola)` o `0`? Usa `var(--raggio-pillola)` o senza raggio, mai `3px`!), ombre e misure tipografiche scritte a mano (mantenendo solo le variabili provvisorie `--series` e `--glasgow-0..9` documentate fino a SG-51/SG-55 e le poche regole di posizionamento/canvas).

- [ ] **Step 1 (Red):** aggiungere prove in `tests/repo.test.js` (verifica che `app/componenti.css` esista, sia importato da `app/style.css` e `docs/design/componenti.css`, e che `app/style.css` non contenga colori hex/`rgb()`, raggi in `px` scritti a mano o `font-size` sotto `14px`) e in `tests/browser/page.test.js` (verifica `.ap-selettore` da tastiera con `aria-pressed`, `.ap-btn--icona` >= `44x44 px` con `aria-label`, `.ap-menu`, `.ap-scheda` in chiaro/scuro e 0 overflow orizzontale a `390 px`, e nessuna modifica al CSV esportato).
- [ ] **Step 2:** eseguire `node --test tests/repo.test.js` e `node --test tests/browser/page.test.js` e verificare i fallimenti attesi.
- [ ] **Step 3 (Green):** spostare `componenti.css` in `app/componenti.css`, scrivere `app/ui.js`, aggiornare `app/index.html`, `app/style.css` e i moduli UI, aggiornando nei test browser i soli selettori dei due controlli passati a `.ap-selettore` e della struttura `#latest` senza allentare asserzioni.
- [ ] **Step 4:** eseguire `node --test tests/repo.test.js` e tutti i `tests/browser/*.test.js`.
- [ ] **Step 5:** commit `feat: use shared design system components in the app (SG-63)`.

## Consegna

- [ ] Suite completa e controlli di `.github/workflows/verify.yml` dalla radice del worktree (`node --test tests/*.test.js`, `node tools/check-v1.js`, `caffeinate -dis node --test tests/browser/*.test.js`, `bash tools/check-docker.sh`).
- [ ] Generazione dati demo con `node tools/demo.js /tmp/sg-63-demo`, cattura screenshot a `1440x900` (chiaro e scuro) su Recap e Notte e confronto con `docs/design/schermate/recap.png`, `notte.png`, `scuro-notte.png` (elencando nella PR le differenze di layout che spettano a SG-50..62).
- [ ] Revisione indipendente sul commit finale con `ponytail-review`, poi PR collegata a `#133` (senza `Closes`).
