# SG-67: annotazioni e medie mobili di PolarPAP - piano

> **Per gli agenti:** eseguire con `executing-plans`, `tdd` e `ponytail`. Ticket [#94](https://github.com/vincenzojrs/SleepGuardian/issues/94).

## In parole semplici

I risvegli, i movimenti, il rumore e le anomalie segnati in PolarPAP compaiono sulle curve Polar e in un elenco. Aprendo la notte si accendono le medie mobili scelte in PolarPAP.

**Come:** il lettore Polar legge anche `annotations.csv` e il campo `moving_averages`; le annotazioni diventano `events` della registrazione, come per i sensori, così lo scarto orario le sposta con i segnali. Nessuna dipendenza nuova.

**Specifica:** la issue #94 con il commento del 29 dicembre 2026, e il [brief di PolarPAP, 4.3](https://github.com/vincenzojrs/ECG-Polar-Recording-System/blob/main/docs/design/brief.md).

## Il file

`annotations.csv`: `start_unix_ns,type,end_unix_ns,value,quality,segment`.

| `type` | Nome a video | `quality` |
|---|---|---|
| `awakening` | Risveglio | `manual` |
| `movement` | Movimento | `manual` |
| `manual` | Annotazione | `manual` |
| `noise` | Rumore (automatico) | `automatic` |
| `anomaly_hr` | Anomalia battito (confermata) | `confirmed` |
| `anomaly_rr` | Anomalia R-R (confermata) | `confirmed` |
| `anomaly_rmssd` | Anomalia HRV (confermata) | `confirmed` |

- `value` è il testo della nota e può essere vuoto, contenere virgole o andare a capo.
- `end_unix_ns` vuoto: istante. Con la fine: intervallo semiaperto.
- Un `type` sconosciuto si mostra con il suo nome, senza avviso.
- Una riga illeggibile (orario non intero, fine prima dell'inizio, colonne in numero sbagliato) produce un avviso con il suo numero; le altre si leggono. Se il file intero non si legge: un avviso, e i segnali entrano lo stesso.

## Decisioni già prese dal proprietario (29 dicembre 2026)

- Fasce sulle curve Polar (ECG, FC, R-R, HRV) e un elenco cliccabile nella scheda Eventi. Niente sulle curve del ventilatore né nella striscia.
- Si aggiunge la media mobile degli R-R, con lo stesso calcolo della FC.
- Le medie del pacchetto valgono all'apertura della notte; un cambio a mano vale finché si resta lì e non tocca la scelta abituale.

## Scelte proposte qui, da approvare

1. **Cosa si salva.** Il file `annotations.csv` resta tra gli originali della registrazione e la riga della registrazione guadagna il campo `events: [{time, end?, type, note}]` (orari dell'orologio PAP). È un'aggiunta al formato salvato, facoltativa: le versioni precedenti la ignorano.
2. **Reimport.** Vale l'ultimo pacchetto: se non contiene `annotations.csv`, le annotazioni di prima spariscono dalla vista.
3. **Registrazioni già importate.** Le annotazioni non erano state salvate: per vederle si reimporta.
4. **Due registrazioni nella stessa notte con medie diverse.** Per ogni segnale vale la prima in ordine di tempo.
5. **Aspetto.** Come gli eventi di oggi: fascia chiara per la durata, linea tratteggiata all'inizio, stesso simbolo per tutte le annotazioni PolarPAP. Il rumore non ha la linea, solo la fascia e una riga punteggiata alla base, così non sembra una scelta fatta a mano. Il nome si legge al passaggio del mouse e nell'elenco.
6. **File sconosciuto.** L'avviso vale solo per lo ZIP (`anomalies.csv` e i file di sistema si ignorano senza avviso). In una cartella si ignorano come oggi.

## Vincoli

- Senza `annotations.csv` e senza `moving_averages` tutto resta come oggi.
- Lo scarto già applicato da PolarPAP non si somma una seconda volta.
- Annotazioni e medie non entrano nelle statistiche, nel Recap né nei CSV esportati.
- Ampiezze accettate: `hr` e `rr` interi da 10 a 300 secondi; `hrv` 900, 1500, 2100 o 2700. Il resto produce un avviso e si ignora.
- Testi in italiano, senza emoji, solo colori dei token. Solo dati sintetici.

## Punti di test da confermare

1. `prepare` e la lettura delle annotazioni (`engine/polar.js`).
2. Import e `getNight` nei due archivi.
3. `movingAverage` sugli R-R.
4. La pagina della notte.

## Passi

Ogni passo: prova che fallisce, codice minimo, prova che passa, commit.

### 1. Lettore

- File: `engine/polar.js`, `tests/polar.test.js`, `tests/synthetic/polar.js`.
- `prepare` restituisce in più `events: [{ns, endNs?, type, note}]`, `averages: {hr?, rr?, hrv?}` in millisecondi e `warnings: string[]`; `annotations.csv` entra in `blobs`.
- Prove: senza file e senza campo; i sette tipi; istante e intervallo; nota con virgola e a capo; riga guasta tra due buone; file senza intestazione; ampiezze ai limiti e fuori; ZIP con un file sconosciuto e con `anomalies.csv`.

### 2. Import e lettura

- File: `archive/polar.js`, `archive/alignment.js` (solo se `aligned` non basta), `app/polar.js`, `tests/published.test.js` o `tests/browser/page.test.js`.
- La riga salva `events` in ore dell'orologio PAP con il fuso scelto; `getNight` li restituisce spostati dallo scarto. Gli avvisi compaiono nella riga dell'anteprima.
- Prove, nei due archivi: import dallo ZIP; reimport uguale senza doppioni; reimport senza annotazioni; scarto a mano; scarto già applicato; registrazione nascosta.

### 3. Curve ed elenco

- File: `app/night.js`, `app/plot.js`, `app/event-list.js`, `app/format.js`, `app/symbols.js`, `app/index.html`, `app/style.css`, `tests/browser/night.test.js`.
- `marksOf` dà le annotazioni alle curve `polar:*`. La scheda Eventi ha sotto gli eventi del ventilatore l'elenco "Annotazioni PolarPAP"; un clic porta ai due minuti attorno.
- Prove: fascia sulle curve Polar e non sul flusso; elenco e clic; notte senza annotazioni identica a oggi; rumore distinguibile da un'anomalia confermata; da tastiera.

### 4. Medie mobili

- File: `app/night.js`, `engine/window.js`, `engine/average.js`, `tests/average.test.js`, `tests/browser/night.test.js`.
- `AVERAGES` guadagna `polar:rr` (1 e 5 minuti); un'ampiezza del pacchetto fuori elenco compare nel menu. La media degli R-R si disegna come linea, gli originali restano punti.
- Prove: media R-R contro un calcolo indipendente, con un battito escluso e un'interruzione; accensione all'apertura; cambio a mano, uscita e rientro; la scelta abituale resta invariata.

### 5. Consegna

- Suite intera, schermate a 1440 px con dati inventati, revisione indipendente sul commit finale, PR che chiude la #94.
- Prova a mano del proprietario: un pacchetto sintetico creato da PolarPAP si importa.
