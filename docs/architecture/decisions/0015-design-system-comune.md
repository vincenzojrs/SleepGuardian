# 0015. Un design system comune a Sleep Guardian, PolarPAP ed EMGPAP

**Stato:** approvata
**Aggiorna:** [0013](0013-grigi-e-azzurro.md)

## Contesto

Lo 0013 ha scelto l'aspetto comune, con l'originale qui e una copia dei valori in PolarPAP. Nel frattempo è nata EMGPAP e le due app per i sensori hanno costruito insieme altri pezzi: navigatore, finestra della nota, colonna degli avvenimenti. L'audit del 1 gennaio 2027 ha trovato gli stessi elementi scritti due volte, con misure e parole diverse, e copie tenute uguali solo a mano.

## Alternative

| Proposta | Esito |
|---|---|
| Una repository a parte per il design system | Scartata: una quarta repository da mantenere per tre app della stessa persona |
| Un pacchetto npm | Scartata: le app non hanno una fase di build per l'interfaccia né dipendenze in produzione |
| L'originale qui, copie identiche nelle app con impronta controllata | **Scelta** dal proprietario il 1 gennaio 2027 |

## Scelta

- L'originale di valori, componenti, grafici della notte, parole e regole sta in questa repository. I componenti dei grafici stanno in `docs/design/comuni/` finché Sleep Guardian non li usa.
- PolarPAP ed EMGPAP tengono copie identiche. Gli aggiustamenti di un'app stanno solo nel suo `style.css` e nella sua pagina in `docs/design/`.
- `tools/design.js` copia i file e ne scrive le impronte. Un test nell'app fallisce se una copia è stata modificata.
- Una differenza tra le app è ammessa solo se dipende dai dati, o se il proprietario la sceglie e la si scrive nella pagina dell'app.
- Gli avvenimenti sono blu in PolarPAP ed EMGPAP. In Sleep Guardian il colore per gruppo è nella issue 160.
- Regole nuove, in `docs/design/README.md`: misura compatta di 28 px, parole comuni, 5 secondi per ripristinare al posto della conferma, gesti e tasti comuni, disposizione della notte aperta.

## Motivazione

Le app sono pagine semplici: copiare un file è il modo più corto per condividerlo, e l'impronta toglie il rischio delle copie, cioè che qualcuno ne cambi una sola.

## Conseguenze

- Una modifica comune richiede una PR qui e una in ogni app. La skill `modifica-interfaccia`, copiata nelle app con lo stesso strumento, decide se una modifica è comune e la propaga.
- Il test dell'app scopre una copia modificata, non una copia vecchia: per quella c'è `node tools/design.js confronta`.
- Sleep Guardian non segue ancora tutte le regole: oggi chiede conferma prima di togliere una nota e i tasti sui grafici sono in parte diversi (tabella in `docs/design/sleepguardian.md`). Si adegua con i ticket della sua interfaccia.

## Test

`node --test tests/*.test.js` prova i componenti comuni, la copia e il controllo delle impronte. Le prove del browser dicono che le pagine attuali non sono cambiate.

## Ritorno

Si annulla la PR: le app continuano con le copie che hanno.
