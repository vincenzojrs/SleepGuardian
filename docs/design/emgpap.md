# EMGPAP

Le scelte valide solo per EMGPAP. Tutto il resto viene da [`README.md`](README.md).

- **Azione principale:** "Importa file EMG..." nell'elenco delle sessioni, "Crea sessioni" nella proposta, "Esporta" nella notte aperta.
- **Viste:** una sola, Consultazione, nel menu a sinistra.
- **Finestra:** si apre a 1120 x 760, minimo 900 x 600. Niente telefono.
- **In fondo al menu:** "Non è per diagnosi". L'avviso "Su Windows non ancora provata" compare solo su Windows.

## Schermate proprie

Importazione: "Controlla la proposta", "A che ora è iniziata?", "Sessioni create".

## Grafici della notte

Uno, il segnale (mV, 100 Hz), alto 312 px, con il nome del sensore che si può cambiare. Salvare il nome è un'azione di contesto, `ap-btn--contesto`. Filtri della colonna di destra: Tutte, Lunghe, Brevi, Punte.

| Dato | Token |
|---|---|
| Curva del segnale | `testo-secondario` |
| Curva originale sotto la media mobile | `accento-medio` |
| Media mobile | `accento`, 2,5 px |
| Soglia | `testo`, continua, con un alone `superficie` che la stacca dalla curva |
| Riposo | `testo`, tratteggiata |

## Testi e contenuti

- Riquadri della notte: Durata, Avvenimenti, Segnale non usabile.
- Dettagli della sessione: Difetti, Origine dell'ora, Fuso orario, File originali, Cartella.
- Scelte rapide della nota, con l'etichetta "Testo rapido": la parola entra nel testo. "Risveglio", non "Sveglia".
- Esporta: il pacchetto per Sleep Guardian. "Segnale originale": "Sempre incluso: EMG in mV a 100 Hz, compresi i tratti difettosi."; poi note e avvenimenti e medie mobili.
- Tabella degli avvenimenti: tipi Lunga, Breve, Punta (più Saturazione e Marcatore); dettaglio come "1,5 s, +98 mV, forza 147". In "Come vengono trovati": "I rilevati sono trovati in automatico, almeno 5 mV sopra il riposo per almeno 50 ms: punte sotto 0,25 s, brevi fino a 2 s, lunghe oltre. La forza è in mV per secondi. Quelli che non servono si eliminano; per correggerne uno, eliminalo e crea una nota."
