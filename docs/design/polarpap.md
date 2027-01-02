# PolarPAP

Le scelte valide solo per PolarPAP. Tutto il resto viene da [`README.md`](README.md).

- **Azione principale:** "Avvia registrazione" in Registrazione, "Apri cartella..." nell'elenco delle sessioni, "Esporta" nella notte aperta.
- **Viste:** Registrazione e Consultazione, nel menu a sinistra. Mentre registra, la voce dice "(in corso)".
- **Finestra:** si apre a 1120 x 760, minimo 900 x 600. Niente telefono.
- **Registrazione viene prima:** niente la ritarda o la copre. "Ferma registrazione" parte al primo clic.
- **In fondo al menu:** "Non è per diagnosi".

## Schermate proprie

Registrazione: stato della registrazione, nota, fascia, cartella, shift temporale, valori e tracciato dal vivo. In Consultazione, la tabella "Finestre HRV".

## Grafici della notte

Quattro: Battito (bpm), R-R (ms), HRV - RMSSD (ms), ECG (mV), alti 200 px. Filtri della colonna di destra: Tutte, Battito, R-R, HRV.

| Dato | Token |
|---|---|
| Curva di ogni grafico | `testo-secondario` |
| Curva originale sotto la media mobile | `accento-medio` |
| Media mobile | `accento`, 2,5 px |

## Testi e contenuti

- Riquadri della notte: Durata, Battito medio, Interruzioni.
- Dettagli della sessione: Stato se non è "Completata", Fascia, Fuso orario, Cartella.
- Scelte rapide della nota, con l'etichetta "Tipo": Risveglio, Movimento. Nessuna è scelta in partenza.
- Shift temporale: si ricorda in `polarpap.json`, accanto alla registrazione. In una sessione aperta da ZIP i campi restano, ma lo Shift non si ricorda e un testo lo dice: non vale "Non disponibile". Se `polarpap.json` non si legge, o viene da una versione più recente, un `ap-avviso` lo dice, lo Shift parte da zero e il file resta com'è; l'esportazione non si blocca.
- Esporta: "Segnali originali": "Sempre inclusi: ECG, battito, R-R e HRV con i valori registrati."; note e avvenimenti, medie mobili (la HRV vale solo per RMSSD su R-R filtrati, e se resta fuori lo si dice) e per ultima "Escludi gli R-R che tornano indietro nel tempo" (non sta più nello Shift temporale).
- Tabella degli avvenimenti: Anomalia battito, Anomalia R-R, Anomalia HRV, Interruzione, Nota; dettaglio come "82 bpm, mediana 60 bpm". In "Come vengono trovati": le soglie per battito, R-R e HRV, la regola della mediana, "Valori di partenza, non validati.", la barretta sopra i grafici, "Quelle non eliminate entrano nell'esportazione come confermate", "HRV: battiti NN non verificati. Non per diagnosi."
