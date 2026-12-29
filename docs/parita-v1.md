# Provare la parità con la v1

In parole semplici: qui si controlla, sui dati veri e solo sul proprio computer, che la 2.0 dia gli stessi numeri della prima versione (v1). Piano: [SG-31](superpowers/plans/2026-12-26-sg-31-parita-v1.md).

**I dati non escono dal computer.** In issue e in chat si riportano solo conteggi ed esiti. Il file del dettaglio (sezione 1) e l'anteprima della migrazione (sezione 4) contengono date, e l'anteprima anche i titoli delle note: non si condividono, non si incollano e non si fotografano, nemmeno per un agente.

## 1. Confrontare i numeri

Servono Node 22 e la repository con la sua cronologia (`git fetch --tags` se manca).

1. Fai un backup dalla v1 e conservalo a parte.
2. Copia la scheda SD in una cartella locale, fuori dal cloud e dalla repository.
3. Dalla radice della repository:

```sh
caffeinate -dis node tools/private-compare.js --sd ~/copia-sd --polar ~/copia-polar --report ~/parita-dettaglio.txt
```

`--polar` è facoltativo e si può ripetere: va bene una registrazione o una cartella che ne contiene molte. Gli ZIP Philips vanno prima estratti. La cartella deve contenere una sola copia della scheda. I dati si leggono soltanto.

| Esito | Che cosa vuol dire |
|---|---|
| "Nessuna differenza da spiegare" (codice 0) | Le due versioni danno gli stessi numeri. Controlla che notti e file contati siano quelli che ti aspetti |
| "Differenze da spiegare" (codice 1) | Incolla il riassunto, non il dettaglio. Si apre un ticket con un caso sintetico che riproduce il problema |
| Un messaggio di errore (codice 2) | Il confronto non è valido: correggi e ripeti, con un altro nome per il dettaglio |

I file "illeggibili" sono rifiutati da entrambe le versioni e non si confrontano: se ce ne sono, controlla la copia; "senza registrazioni" sono quelli che l'apparecchio non ha mai chiuso.

Il confronto non copre le medie di battito e RMSSD, il file `.tgt`, le statistiche Glasgow per respiro, il riquadro delle ultime 7 notti, la scelta dei file all'import e ciò che si vede nella pagina: per questo c'è la prova seguente.

## 2. Provare le funzioni

La 2.0 si avvia con un archivio separato, che a prova finita si può eliminare. Serve FileVault attivo.

```sh
python3 local/server.py --data-dir ~/SleepGuardian-parita
```

Importa la copia della scheda e tieni le due versioni affiancate: v1 su `http://127.0.0.1:8765`, 2.0 su `http://localhost:8766/app/`.

| Funzione del README della v1 | Che cosa guardare | Primo tempo |
|---|---|---|
| Importare EDF, ZIP Philips o cartella SD e scorrere le notti | Stesse notti e stesse ore d'uso | Sì, da cartella |
| Grafici sincronizzati, EPAP sulla pressione, impostazioni, statistiche | Una notte normale e una con interruzioni, stesso zoom | Sì |
| Marcatori con note, immagini e video | Crearne uno, riaprire, rivederlo | Sì, nuovi. Quelli vecchi nel secondo tempo |
| Esportare CSV | Stessi valori per due minuti di flusso | Sì |
| Report PDF | - | No, SG-38 (nella 2.1) |
| Backup e ripristino con allegati | Backup della 2.0 ripristinato in un archivio vuoto | Sì |
| Glasgow e nove componenti a 25 Hz | Stesso totale su tre notti; Philips "non disponibile" | Sì |
| Barre colorate con metriche a scelta, Glasgow compreso | Stesse barre su un mese | Sì |
| Cinque valori delle ultime 7 notti | Stessi numeri | Sì |
| Mappa o curve Glasgow, ordine dei segnali trascinabile | Scelta ritrovata alla riapertura | Sì |
| Statistiche Glasgow accanto a quelle dei segnali | Stessi valori per respiro | Sì |
| Fascia Polar (non è nel README della v1) | Stesse FC media e RMSSD media su due notti | Sì |

## 3. Differenze dalla v1

### Approvate con il piano

| In parole semplici | v1 | 2.0 | Proposta |
|---|---|---|---|
| Come si sceglie la scheda SD | Cartella, file EDF sciolti o ZIP Philips | Solo cartella; lo ZIP va prima estratto | Differenza voluta: Vincenzo ha confermato il 27/12/2026 di scegliere la cartella della scheda |
| Minuti in comune tra Polar e ventilatore | Anche come barra nell'andamento | Solo dentro la notte e nell'anteprima | Differenza voluta |
| Elenco delle notti all'apertura | Chiuso | Aperto | Decidere in SG-42 con la pagina iniziale |

### Già note

- Fascia senza contatto: la 2.0 segna il battito come non buono, la v1 no (SG-08).
- Ora ripetuta tra due file Polar: la 2.0 chiede cosa fare, la v1 accettava in silenzio (SG-08, SG-23).
- Registrazione Polar vicina a un cambio d'ora: finché non si sceglie come si è comportato l'orologio, la 2.0 mostra gli orari con l'ora di prima (SG-23). I campioni coincidono.
- Sessione Philips con eventi ma senza riepilogo: conteggio "non disponibile" (SG-17).
- Mappa Glasgow: colonne mai sotto i 10 secondi (SG-47).
- Ultima cifra mostrata: può cambiare di 0,01 su rari valori a metà. Il calcolo è uguale.
- Report PDF: esclusi, si verificano in SG-38. Stima del sonno: non portata, per scelta.

Il comando conta a parte le differenze volute su fascia senza contatto, ora ripetuta, cambio d'ora e Philips senza riepilogo.

## 4. Note, media e notti tolte

Secondo tempo: si migra una copia dell'archivio della v1 portatile in un archivio 2.0 vuoto.

1. **Contare nella v1**, mentre è aperta. Se la v1 è in sola lettura, premi "Proton Drive is synchronized · enable editing" e aspetta che finisca: solo così salva Glasgow e medie, e più avanti "Save and close" si può premere. La riga di stato dice quante notti ci sono. Il resto si conta con questo comando, che a schermo stampa solo numeri e scrive le date delle notti cancellate in `~/v1-notti-cancellate.txt`, da non condividere:

```sh
python3 - <<'PY'
import json, os, urllib.request
def read(store):
    request = urllib.request.Request('http://127.0.0.1:8765/api/records/' + store, headers={'X-BPG-Local': '1'})
    return json.load(urllib.request.urlopen(request))
notes, external, deleted = read('markers'), read('external'), read('tombstones')
polar = sum(1 for r in external if r.get('polar'))
print('Note:', len(notes), '- allegati:', sum(len(n.get('media') or []) for n in notes))
print('Registrazioni Polar:', polar, '- altri canali:', len(external) - polar)
print('Notti cancellate:', len(deleted))
with open(os.path.expanduser('~/v1-notti-cancellate.txt'), 'w') as out:
    out.writelines(sorted(r['id'] + '\n' for r in deleted))
PY
```

2. Nella v1 premi "Save and close" e aspetta che il cloud finisca. Fino al passo 6 non usare più la v1. Non premere "Allow reimport" in "Manage deleted nights": un clic toglie il blocco senza chiedere conferma.
3. Copia la cartella sincronizzata (quella con `latest.json`) in `~/copia-v1`. Poi calcola le impronte dell'originale, mettendo il suo percorso al posto di quello tra virgolette:

```sh
(cd "percorso della cartella sincronizzata" && find . -type f ! -name .DS_Store -exec shasum -a 256 {} + | sort > ~/v1-prima.txt)
wc -l < ~/v1-prima.txt
```

Il numero deve essere maggiore di zero e il comando non deve mostrare errori: altrimenti i file non sono stati letti (per esempio non ancora scaricati dal cloud) e il controllo del passo 6 non vale.

4. Chiudi il server della 2.0 e avviane uno con un archivio **vuoto**, poi apri `http://localhost:8766/app/` e scegli `~/copia-v1` come cartella sincronizzata della v1:

```sh
python3 local/server.py --data-dir ~/SleepGuardian-migrazione
```

5. Leggi l'anteprima. Se tutto torna, "Conferma la migrazione"; se no, premi "Annulla" senza chiudere la scheda, altrimenti la copia temporanea resta nel browser.

| Controllo nell'anteprima | Riuscito se |
|---|---|
| Notti, note, allegati, registrazioni Polar, altri canali | Stessi numeri del passo 1 |
| Notti cancellate | Le stesse di `~/v1-notti-cancellate.txt` |
| "Non convertito" | Nessuna riga, o ogni riga spiegata |
| "Notti confrontate con Glasgow e medie salvate dalla v1" | All'incirca le notti con segnali. Se sono poche, o compare "nessun confronto", la riga seguente non prova niente |
| "Diverso dalla v1", o una notte che non c'è | Nessuna riga |

Dopo la conferma l'anteprima non dice tutto: apri a mano tre note con allegato (titolo, testo, orario, file che si apre), la notte più vecchia, la più recente e una registrazione Polar con il suo scarto. Una notte cancellata non deve comparire.

6. Controlla che i file della v1 non siano cambiati, poi riapri la v1:

```sh
(cd "percorso della cartella sincronizzata" && find . -type f ! -name .DS_Store -exec shasum -a 256 {} + | sort > ~/v1-dopo.txt)
diff ~/v1-prima.txt ~/v1-dopo.txt && echo "Nessun cambiamento"
```

7. Riporta solo i conteggi e l'esito dei controlli. A prova finita puoi eliminare `~/copia-sd`, `~/copia-polar`, `~/copia-v1`, `~/SleepGuardian-parita`, `~/SleepGuardian-migrazione`, `~/v1-prima.txt`, `~/v1-dopo.txt`, `~/v1-notti-cancellate.txt`, il file del dettaglio, i CSV esportati e il backup e l'archivio ripristinato della sezione 2: contengono dati sanitari. Il backup della v1 si conserva.
