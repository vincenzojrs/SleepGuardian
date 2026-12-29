# 0011. La 2.0 senza server, telefono e link

**Stato:** approvata
**Sostituisce:** [0003](0003-server-su-cloudflare.md)

**Aggiornamento del 29 dicembre 2026:** i report PDF e HTML (SG-38, SG-39) passano alla 2.1. La 2.0 si rilascia senza condivisione; il resto di questa decisione non cambia.

## Contesto

La 2.0 prevedeva un server in UE per consultare e annotare da telefono e tablet e per condividere report con un link a scadenza (SG-33, 34, 35, 36, 40). Il 27 dicembre 2026, con la parte locale di SG-33 già scritta, il proprietario ha detto che condividere un report può succedere, mentre telefono e tablet li esclude. L'unico utente è il proprietario.

## Alternative

| Proposta | Esito |
|---|---|
| Server, telefono e link nella 2.0 | Scartata: account, spesa e manutenzione per un solo utente, e il rilascio aspetterebbe M4 e M5 |
| Tenere solo il link a scadenza | Scartata: richiede comunque il server |
| Report in un file, PDF (SG-38) o HTML che funziona senza rete (SG-39) | **Scelta** |

## Scelta

- La 2.0 ha due archivi: browser e portatile. La cartella sincronizzata e i backup cifrati restano.
- Si condivide un file, PDF o HTML, che il proprietario invia con i propri mezzi.
- Escono dalla 2.0 SG-33, SG-34, SG-35, SG-36 e SG-40. Gli ID non si riusano.
- Il codice di SG-33 unito con la PR #106 si annulla con un revert. Con il codice esce l'ADR 0010 (accesso al server), che si legge al commit `1ae6871`; il numero non si riusa.
- Di 0003 resta valida la regola del backup indipendente: mensile, 12 copie, avviso dopo un mese.

## Motivazione

Il bisogno rimasto, condividere ogni tanto, si soddisfa senza un servizio da mantenere.

## Conseguenze

- Un file inviato non scade, non si revoca e non è cifrato dall'app: chi lo riceve lo tiene e lo può inoltrare.
- Restano valide le regole di minimizzazione dei report.
- Non servono account Cloudflare né passkey. Il [registro dei rischi del server](../rischi-server.md) e le schermate per telefono restano come riferimento.
- Il formato dei dati non cambia.

## Test

SG-38 e SG-39, con la prova di minimizzazione della [specifica](../../superpowers/specs/2026-12-22-sleep-guardian-2.md).

## Ritorno

Si riapre con un nuovo ADR. Il lavoro di SG-33 si recupera annullando il revert.
