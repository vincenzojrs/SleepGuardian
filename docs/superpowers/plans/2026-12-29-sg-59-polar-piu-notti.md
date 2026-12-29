# SG-59 Import Polar di più notti - piano

> **Per gli agenti:** eseguire con `executing-plans` o `subagent-driven-development`, con `tdd` e `ponytail`. Passi con caselle (`- [x]`).

## In parole semplici

Si sceglie una cartella con più registrazioni Polar e si collegano tutte insieme, da una pagina con un elenco. Oggi se ne collega una per volta.

**Spec:** [piano dei wireframe](2026-12-27-wireframe.md), ticket SG-59, issue [#123](https://github.com/vincenzojrs/SleepGuardian/issues/123), [wireframe](../../design/wireframe/import-polar.png).

**Architettura:** la pagina raggruppa i file in registrazioni e chiama per ognuna `previewPolar` e poi `importPolar`, che ci sono già. Ogni registrazione resta una scrittura a sé. Nessun formato salvato nuovo o cambiato.

## Decisioni da approvare

1. **Notte senza PAP.** La riga si vede, non si seleziona e dice "Non si importa: per quella notte non c'è il PAP, o è esclusa dai calcoli".
2. **Registrazione già collegata.** Selezionata, "Già collegata: si aggiorna". Restano la notte scelta e lo scarto scritto a mano (se i tempi di partenza cambiano, lo scarto si azzera e la riga lo dice, come oggi). Se era stata nascosta, parte **non** selezionata: "Nascosta: selezionala per rimetterla".
3. **Cambio d'ora.** La domanda sta nella riga, nella colonna Esito. Finché non si risponde, quella riga non si seleziona. Le altre vanno avanti.
4. **Errore a metà.** Le registrazioni già collegate restano. Si continua con le successive, tranne se lo spazio è finito o il server non risponde. La pagina resta aperta e ogni riga dice com'è andata.
5. **Scarto e notte a mano.** Il wireframe li toglie. Con più registrazioni si segue il wireframe: la notte è quella con più tempo in comune e l'orario si corregge dopo, nella pagina della notte. Con **una sola** registrazione restano i due campi di oggi: senza, una registrazione con l'orologio molto sbagliato non si potrebbe più collegare.
6. **Una sola registrazione.** Usa la stessa pagina, con una riga. Il riquadro di oggi sparisce.

Fuori: le annotazioni ([#94](https://github.com/vincenzojrs/SleepGuardian/issues/94)), compresa la scritta "1 annotazione" del wireframe.

## Vincoli

- Nessun framework né build, nessuna dipendenza nuova, solo dati sintetici.
- Assente non è zero. Testi in italiano, trattino `-`, senza emoji né giudizi clinici.
- Tastiera, chiaro e scuro, 390 px senza scorrimento laterale della pagina, stati vuoto, parziale ed errore.
- Colori e simboli da `docs/design/`. Gli originali non cambiano.
- Comandi di prova: quelli di `.github/workflows/verify.yml`.

## Punti di prova

- Funzione pura in `engine/polar.js` (`tests/polar.test.js`).
- La pagina in Chromium (`tests/browser/night.test.js`), sui due archivi: ciò che si vede e si fa, mai le funzioni interne.

## Attenzione in revisione

1. Cartella che contiene sia una sessione sia il suo ZIP: una riga sola si importa, l'altra dice "Doppione di ...".
2. Una cartella illeggibile tra quelle buone: la sua riga dice perché, le altre si importano.
3. "Scegli un'altra cartella" o "Annulla" mentre l'anteprima legge: nessuna riga della scelta precedente compare dopo.
4. Due registrazioni sulla stessa notte: si collegano entrambe.
5. Trenta registrazioni con ECG: l'anteprima legge una cartella per volta e mostra le righe man mano, senza tenerle tutte in memoria.

## Task

Ramo `docs/sg-59-piano` rinominato in `feat/sg-59-polar-piu-notti`. Ogni task: prova che fallisce, codice, prova che passa, commit.

### Task 1: raggruppare i file

**File:** `engine/polar.js`, `tests/polar.test.js`.

**Produce:** `groupRecordings(entries: {path: string, file}[]) -> {label: string, files: []}[]`, in ordine di `label`. `path` è `webkitRelativePath`, o il nome se vuoto.

- [x] Prove: due cartelle con `session.json` danno due gruppi con il nome della cartella; ogni `.zip` è un gruppo con il nome del file senza estensione; file sciolti senza percorso danno un gruppo "File scelti"; i file di una cartella senza `session.json` non formano un gruppo; se non c'è nessun `session.json` né ZIP resta un solo gruppo con tutto, così esce l'errore di oggi.
- [x] Implementare e verificare con `node --test tests/polar.test.js`.

### Task 2: l'elenco

**File:** `app/index.html` (`#polar-preview`), `app/polar.js`, `app/style.css`, `archive/polar.js`, `tests/browser/night.test.js`.

**Usa:** `groupRecordings`.
**Produce:** `previewPolar` restituisce anche `id: string` e `hidden: boolean` (della riga già salvata).

- Pagina intera come quella del sensore (classe `linking`): titolo "Collega le registrazioni Polar", sottotitolo "Trovate N notti nella cartella scelta. La notte PAP è proposta in base agli orari.", pulsante "Scegli un'altra cartella".
- Tabella `#polar-list-preview`: casella con Cartella, Orologio del ventilatore, Notte PAP, In comune, Esito.
- Il fuso vale per tutte le righe; cambiandolo si rilegge l'elenco. Il cambio d'ora rilegge solo la sua riga (`#polar-clock` diventa un campo per riga).
- Con una riga sola restano `#polar-offset` e `#polar-night`.
- [x] Prove: cartella con tre notti (una senza PAP, una già collegata, una nuova) con testi, caselle e pulsante "Collega 2 registrazioni"; riga nascosta non selezionata; riga con cambio d'ora che si sblocca dopo la risposta; doppione; cartella illeggibile; "Annulla" durante la lettura.
- [x] Adeguare le prove di oggi su `#polar-times` e sul riquadro.
- [x] Implementare e verificare con `node --test tests/browser/night.test.js tests/browser/page.test.js`.

### Task 3: collegare le selezionate

**File:** `app/polar.js`, `tests/browser/night.test.js`.

- Un `importPolar` per riga selezionata, in ordine. Avanzamento "Registrazione i di N: file j di k. Tieni aperta la pagina." Controlli spenti durante l'import.
- Tutto riuscito: la pagina si chiude, "Collegate N registrazioni Polar." (con una: il testo di oggi).
- Qualcosa fallito: la pagina resta, Esito dice "Collegata" o il motivo, per quelle non tentate "Non provata".
- `NO_SPACE` e `SERVER_GONE` fermano il ciclo.
- [x] Prove: tutte riuscite; la seconda di tre fallisce e le altre due sono collegate; spazio finito ferma il ciclo; reimport della stessa cartella non aggiunge righe in `getPolar`.
- [x] Implementare e verificare.

### Task 4: confronto e consegna

- [x] Schermata a 1440 px in `docs/design/confronti/`, con le differenze dal wireframe.
- [ ] Spuntare SG-59 nel piano, suite intera, revisore indipendente con `ponytail-review`, PR che chiude #123. Il merge spetta al proprietario.

**Ritorno:** revert della PR.

## Differenze dal wireframe

- Il titolo sta dentro una scheda, come nella pagina del sensore.
- La data è breve ("13 dic") e il sottotitolo conta le registrazioni, non le notti.
- Manca "1 annotazione": arriva con la #94.
- Con una sola registrazione ci sono anche scarto e notte (decisione 5).
