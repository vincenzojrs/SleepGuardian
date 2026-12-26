# SleepGuardian

Le scelte valide solo per SleepGuardian. Tutto il resto viene da `README.md`.

- **Azione principale:** "Importa dati PAP", in testata su ogni pagina.
- **Viste:** Recap, Notti, Note. A destra Impostazioni e "Aggiungi altri dati" (Polar, sensori).
- **Telefono:** si consulta e si annota. L'import si fa dal computer, quindi "Importa dati PAP" non c'è e "Altro" lo spiega.
- **Cancellazione:** solo le note e i loro allegati si rimuovono. Una registrazione Polar o di un sensore si nasconde, una notte si esclude: i file originali restano sempre.
- **Riferimento visivo:** le schermate del canvas "SleepGuardian, Azzurro polvere", nel progetto Claude del proprietario (computer, errori, telefono, tema scuro; dati sintetici). Chiedile al proprietario prima di SG-43.

## Colori dei dati

| Dato | Token |
|---|---|
| Flusso, frequenza del respiro, volume, ventilazione, russamento, limitazione | `dato-azzurro` |
| Pressione IPAP; EPAP tratteggiata in `testo-secondario` | `accento-forte` |
| Perdite | `dato-ambra` |
| Frequenza cardiaca, RMSSD, R-R, ECG | `dato-rosa` |
| Sensori esterni, per esempio EMG | `dato-verde` |
| Indice Glasgow | `dato-ardesia` |

## Simboli degli eventi

| Evento | Forma | Colore |
|---|---|---|
| Apnea ostruttiva | triangolo pieno | `accento` |
| Apnea centrale | triangolo vuoto | `accento` |
| Ipopnea | quadrato pieno | `accento-medio` |
| RERA | rombo pieno | `dato-rosa` |

Da decidere: apnea non classificata, apnea a vie aperte, limitazione di flusso, russamento. Da confermare anche il rosa della RERA: è lo stesso dei dati del cuore, e a distinguerli è solo la forma.

## Regole della notte

- Curve in tre gruppi: Respiro, Cuore, Sensori. Nella notte non c'è un limite al numero di curve; nel recap il massimo è 5.
- Media mobile solo per frequenza cardiaca e RMSSD, con i dati originali visibili dietro. Mai per i sensori.
- Le annotazioni scritte dalla persona hanno contorno continuo; quelle lette dai file ("Dai file") contorno tratteggiato e non si modificano.
- Una notte con solo dati PAP è normale: non è un avviso.
- L'app descrive i dati e non dà diagnosi.
