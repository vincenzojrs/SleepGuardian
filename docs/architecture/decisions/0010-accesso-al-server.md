# 0010. Accesso al server

**Stato:** approvata
**Sostituisce:** nessuna

Server: [0003](0003-server-su-cloudflare.md). Chiavi e minacce: [0002](0002-chiavi-e-modello-di-minaccia.md). File pubblicati: [0005](0005-formato-pubblicato.md).

## Contesto

Il server ha un solo utente, il proprietario, con più dispositivi. Consegna la copia cifrata a chi è autorizzato e non vede mai i dati in chiaro. SG-33 doveva decidere come si verificano le passkey, con che strumento si distribuisce e su quale dominio.

## Alternative

| Scelta | Alternativa | Perché no |
|---|---|---|
| Libreria SimpleWebAuthn per le passkey | verifica scritta a mano | firme e formati binari: un errore si vede tardi |
| Sessione con cookie e riga in D1 | token firmato senza stato | la revoca non sarebbe immediata |
| Primo accesso con un codice monouso | registrazione aperta finché non c'è un dispositivo | chi arriva primo si prende l'archivio |

## Scelta

- **Passkey** con `@simplewebauthn/server` nel Worker; nel browser le funzioni native. Verifica dell'utente obbligatoria, attestazione `none`, sfida valida 5 minuti e usata una volta sola.
- **Codice monouso:** segreto `SETUP_CODE` di almeno 32 caratteri. D1 ricorda l'impronta dei codici usati. Senza segreto la registrazione è chiusa. Ogni nuovo dispositivo richiede un codice nuovo.
- **Sessione:** 12 ore, cookie `HttpOnly; Secure; SameSite=Strict`; in D1 solo l'impronta. Vale solo se il dispositivo non è revocato, controllo nella stessa lettura.
- **Revoca:** la può fare qualunque dispositivo autorizzato, anche su se stesso; chiude subito le sue sessioni.
- **Richieste che scrivono:** servono l'intestazione `X-Sleep-Guardian` e l'origine della pagina.
- **Distribuzione:** `wrangler`. In questa fase solo in locale. Il primo server di prova usa l'indirizzo gratuito `workers.dev`; il dominio definitivo si sceglie prima dei dati reali.
- **Pagina del server:** `app/remote.html`, separata dall'app.

Tabelle di D1: [`cloud/schema.sql`](../../../cloud/schema.sql).

## Motivazione

Poche parti, una sola dipendenza in produzione e una revoca che vale dalla richiesta successiva.

## Conseguenze

- Nel registro un "dispositivo" è una passkey. Una passkey sincronizzata (per esempio dal portachiavi iCloud) vale su più apparecchi: revocarla li esclude tutti.
- La revoca ferma le letture dal server. La chiave di recupero conservata nel browser e i dati già letti restano (0002).
- Revocati tutti i dispositivi, si rientra solo impostando un nuovo `SETUP_CODE`.
- Il Worker serve anche la pagina: se fosse alterato potrebbe leggere i dati sbloccati (0002). Da risolvere prima dei dati reali.
- Le passkey registrate su `workers.dev` si registrano di nuovo sul dominio definitivo.
- Le firme delle passkey non sono post-quantum: falsificarne una darebbe blocchi cifrati e la possibilità di revocare, non i dati in chiaro. In questa fase il server non scrive l'archivio; si rivede con SG-35.

## Test

`tests/browser/cloud.test.js`, con `wrangler dev` e l'autenticatore virtuale di Chromium: accesso negato senza sessione, codice usato una volta sola, risposta ripetuta rifiutata, sblocco del catalogo senza dati in chiaro nel traffico, revoca.

## Ritorno

Revert del codice. Sul server vero si cancellano Worker, database e bucket: l'archivio locale non cambia.
