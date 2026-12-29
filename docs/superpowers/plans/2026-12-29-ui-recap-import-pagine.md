# Interfaccia restante in una sola PR - piano

> **Per gli agenti:** esecuzione in sessione con `executing-plans`, `tdd` e `ponytail`; l'unico agente separato è il revisore finale.

## In parole semplici

Si completano le schermate che mancano: calendario e "Ultima notte" nel Recap, pagina per collegare un sensore, errori di import leggibili e le pagine Notti, Note e Impostazioni.

Spec: [piano dei wireframe](2026-12-27-wireframe.md), ticket SG-52, 53, 58, 65, 60, 61, 62 (parti della [#133](https://github.com/vincenzojrs/SleepGuardian/issues/133)) e [#105](https://github.com/vincenzojrs/SleepGuardian/issues/105).

## Deciso dal proprietario (29 dicembre 2026)

- Una sola PR per tutta la parte di interfaccia, al posto di una PR per parte. SG-59 (più notti Polar) è fuori: è una funzionalità.
- Notti: la tabella di oggi, dalla notte più recente, con sorgenti, note e notti escluse; da una riga si apre la notte.
- Note: elenco di tutte le note dalla più recente, con data, ora, titolo, inizio del testo, numero di allegati e "Apri la notte". Gli allegati non si scaricano.
- Impostazioni: Backup, Cartella sincronizzata, Dalla v1, Notti escluse, riordinati.
- "Ultima notte" mostra le metriche scelte per le medie in alto.
- Disposizione dai wireframe, colori e simboli da `docs/design/`.

## Emerso in esecuzione, da confermare

- Le mini curve di "Ultima notte" leggono gli originali, e il Recap si apre senza leggerli (otto prove lo controllano). Perciò eventi e curve arrivano con "Mostra eventi e curve"; il wireframe li mostra subito.
- La tabella Notti non mischia le escluse alle altre: stanno in una riga sotto. Sorgenti e note sono nella colonna "Dati".

## Vincoli

- Nessun framework né build, nessuna dipendenza nuova, nessun formato salvato nuovo o cambiato (la scelta Grafico/Calendario non si salva).
- Tastiera, chiaro e scuro, 390 px senza scorrimento laterale della pagina, stati vuoto, parziale ed errore.
- Assente non è zero. Testi in italiano, senza emoji né giudizi clinici.
- Restano i tempi massimi di apertura del Recap con cinque anni di notti.

## Punti di prova

- Funzioni pure in `engine/` (`tests/*.test.js`): settimane del calendario e media della settimana.
- La pagina in Chromium (`tests/browser/*.test.js`): ciò che si vede e si fa da tastiera, mai le funzioni interne.

## Task

Ramo `feat/ui-recap-import-pagine`. Ogni task: prova che fallisce, codice, prova che passa, commit.

- [x] 1. SG-52 calendario.
- [x] 2. SG-53 colonna "Ultima notte".
- [x] 3. SG-58 pagina del sensore.
- [x] 4. SG-65 e #105, errori e avanzamento dell'import.
- [x] 5. SG-60, 61, 62: Notti, Note, Impostazioni.
- [ ] 6. Suite intera, schermate a 1440 px in `docs/design/confronti/`, revisore indipendente, PR. Il merge spetta al proprietario.

**Ritorno:** revert della PR.
