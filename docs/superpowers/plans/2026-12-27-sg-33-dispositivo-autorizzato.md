# SG-33 - Accedere con un dispositivo autorizzato

> **Per gli agenti:** eseguire con `executing-plans`, passo per passo, con `tdd` e `ponytail`. I passi usano caselle `- [ ]`.

## In parole semplici

È il primo pezzo del server. Si entra con una passkey (impronta o Face ID), si sblocca il catalogo cifrato con la chiave di recupero e si può togliere l'accesso a un dispositivo. Il server non vede mai i dati in chiaro.

**Obiettivo:** il criterio della [#50](https://github.com/vincenzojrs/SleepGuardian/issues/50): autenticarsi, sbloccare un catalogo cifrato, revocare il dispositivo, negare le letture successive.

**Architettura:** un Worker di Cloudflare in `cloud/` serve la pagina e legge da R2 i file della copia cifrata già definita (ADR 0001 e 0005). D1 tiene passkey e sessioni. Il client riusa `publishedBackend`.

**Riferimenti:** [ADR 0002](../../architecture/decisions/0002-chiavi-e-modello-di-minaccia.md), [ADR 0003](../../architecture/decisions/0003-server-su-cloudflare.md), [rischi](../../architecture/rischi-server.md).

## Scelte del proprietario, 27/12/2026

| Scelta | Risposta |
|---|---|
| Dove si parte | In locale, poi Cloudflare in un secondo tempo |
| Dominio | Indirizzo gratuito `workers.dev` di prova |
| Controllo delle passkey | Libreria SimpleWebAuthn |
| Primo accesso | Codice monouso creato dal proprietario |

## Scelte nuove, da approvare con questo piano

| In parole semplici | Proposta |
|---|---|
| Quanto resta aperto l'accesso | 12 ore, poi serve di nuovo la passkey |
| Come si aggiunge un secondo dispositivo | Con un altro codice monouso |
| Chi può revocare | Qualunque dispositivo autorizzato, anche se stesso |
| La pagina del server | Una pagina a parte, minima: entra, sblocca, elenco delle notti, dispositivi. L'app normale non cambia. Aprire una notte è SG-34 |
| Come arriva il catalogo sul server di prova | Uno script carica dati sintetici. Il caricamento dall'app è SG-34 |
| Dopo la revoca | Il dispositivo non legge più dal server. La chiave nel suo browser resta, come dice l'ADR 0002 |
| Due consegne | Questa PR fa la parte locale (`Refs #50`). La seconda, su Cloudflare, chiude il ticket |

## Vincoli

- Solo dati sintetici. Nessun account e nessuna spesa in questa PR.
- Dipendenze: `@simplewebauthn/server` 14.2.1 (produzione, solo nel Worker, MIT) e `wrangler` 4.177.0 (sviluppo), versioni esatte. Nessun'altra.
- Nessun cambiamento ad `app/` esistente, `archive/`, `engine/`, formato dei dati, `local/server.py`.
- Log persistenti di Workers disattivati (`observability.enabled: false`). Nessun segreto e nessuna data nell'URL.
- Database e bucket in giurisdizione `eu` (si fissa alla creazione, secondo tempo).
- Testi in italiano, trattino `-`, niente emoji. Licenza nei file: `SPDX-License-Identifier: GPL-3.0-or-later`.
- Le prove che richiedono pacchetti stanno in `tests/browser/`: in `verify.yml` le altre girano prima di `npm ci`. `verify.yml` non cambia.

## Casi da sottoporre a revisione mirata

1. **Stesso codice monouso usato due volte, anche insieme:** passa una sola registrazione.
2. **Risposta di passkey ripetuta o sfida scaduta:** rifiutata, la sfida vale una volta sola.
3. **Revoca con la pagina già aperta:** la richiesta successiva riceve 401 e la pagina toglie l'elenco delle notti.
4. **Percorso inventato o con `..`:** 404, nessuna lettura di altri oggetti di R2.
5. **Chiave di recupero sbagliata:** messaggio chiaro, nessun dato e la sessione resta.

## File

| File | Compito |
|---|---|
| `cloud/wrangler.jsonc` | Worker, D1 (`DB`), R2 (`BLOCKS`), file statici da `cloud/dist`, `RP_ID`, `ORIGIN` |
| `cloud/schema.sql` | Tabelle |
| `cloud/worker.js` | Instradamento, intestazioni di sicurezza, lettura dei file cifrati |
| `cloud/auth.js` | Codice monouso, passkey, sessioni, dispositivi e revoca |
| `app/remote.html`, `app/remote.js` | Pagina del server |
| `tools/cloud-build.js` | Copia `app/`, `archive/`, `engine/` in `cloud/dist` (ignorata da git) |
| `tools/cloud-seed.js` | Copia cifrata sintetica e caricamento in R2 |
| `tests/browser/cloud.test.js`, `cloud-helpers.js` | Prove con `wrangler dev` e l'autenticatore virtuale di Chromium |
| `docs/architecture/decisions/0010-accesso-al-server.md` | Passkey, sessioni, tabelle |

## Interfacce

Tabelle di D1:

```sql
CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY, public_key BLOB NOT NULL, counter INTEGER NOT NULL, name TEXT NOT NULL, created INTEGER NOT NULL, revoked INTEGER);
CREATE TABLE IF NOT EXISTS challenges(challenge TEXT PRIMARY KEY, purpose TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, device_id TEXT NOT NULL REFERENCES devices(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS used_codes(hash TEXT PRIMARY KEY, used INTEGER NOT NULL);
```

| Richiesta | Corpo | Risposta |
|---|---|---|
| `POST /api/register/options` | `{code, name}` | opzioni WebAuthn; 403 se il codice non vale |
| `POST /api/register/verify` | `{code, name, response}` | `{}` e cookie di sessione |
| `POST /api/login/options` | - | opzioni WebAuthn |
| `POST /api/login/verify` | `{response}` | `{}` e cookie di sessione |
| `POST /api/logout` | - | `{}` |
| `GET /api/devices` | - | `[{id, name, created, revoked, current}]` |
| `POST /api/devices/<id>/revoke` | - | `{}` |
| `GET /api/archive/<percorso>` | - | byte; 404 se manca |

- Senza sessione valida, `devices` e `archive` rispondono 401. La sessione vale solo se il dispositivo non è revocato: controllo nella stessa query.
- Percorsi ammessi: `^(archive\.json|latest|revisions/[0-9a-f]{64}|blocks/([0-9a-f]{2})/\2[0-9a-f]{62})$`.
- Ogni `POST` richiede `X-Sleep-Guardian: 1` e `Origin` uguale a `ORIGIN`.
- Cookie `sg`: 32 byte casuali, `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=43200`. In D1 solo il suo SHA-256.
- Passkey: `userVerification: 'required'`, `residentKey: 'required'`, attestazione `none`, sfida valida 5 minuti e cancellata al primo uso.
- Codice monouso: segreto `SETUP_CODE`, almeno 32 caratteri; il suo SHA-256 entra in `used_codes` nella stessa `batch` che crea il dispositivo, con chiave primaria contro il doppio uso. Senza segreto, registrazione chiusa.

## Passi

### 1. Scheletro e accesso negato

**Produce:** `startCloud(env) -> {url, stop(), r2put(percorso, byte)}` in `tests/browser/cloud-helpers.js`.

- [x] Prova `senza sessione non si legge`: `GET /api/archive/latest` e `GET /api/devices` rispondono 401; `GET /api/archive/../x` non risponde 200.
- [x] Vederla fallire: `node --test tests/browser/cloud.test.js`.
- [x] Dipendenze, `cloud/wrangler.jsonc`, `schema.sql`, `worker.js` minimo, `tools/cloud-build.js`, `.gitignore`, `THIRD_PARTY_NOTICES.md`.
- [x] Prova verde. Commit `feat: deny remote reads without a session (SG-33)`.

### 2. Passkey

**Produce:** `handleAuth(request, env) -> Response` e `session(request, env) -> {deviceId} | null` in `cloud/auth.js`.

- [x] Prove con l'autenticatore virtuale: registrazione con codice giusto apre la sessione; codice sbagliato 403; codice riusato 403, anche con due richieste insieme; login dopo logout; stessa risposta di login inviata due volte rifiutata; `Origin` estraneo 403.
- [x] Vederle fallire, implementare con `@simplewebauthn/server`; nel browser `PublicKeyCredential.parseCreationOptionsFromJSON`, `parseRequestOptionsFromJSON` e `toJSON()`, senza libreria.
- [x] Prove verdi. Commit `feat: sign in with a passkey (SG-33)`.

### 3. Sbloccare il catalogo

**Consuma:** `publishedBackend(source, master)` (`archive/published.js`), `askKey` (`app/keys.js`), `loadKey` (`archive/keys.js`).

- [x] Prova dalla pagina: entrare, scrivere la chiave di recupero, vedere le date della notte sintetica; chiave sbagliata dà il messaggio e nessuna data; dopo il ricaricamento la chiave non si richiede.
- [x] Prova: nessuna risposta del server contiene le date, i titoli delle note o la chiave.
- [x] Vederle fallire; `tools/cloud-seed.js`, lettura da R2 in `worker.js`, `app/remote.html` e `remote.js` con `source = {read: fetch di /api/archive/}`.
- [x] Prove verdi. Commit `feat: unlock the encrypted catalog from the server (SG-33)`.

### 4. Dispositivi e revoca

- [x] Prova con due dispositivi: B revoca A; la richiesta successiva di A riceve 401, la sua pagina toglie le notti; A non rientra con la stessa passkey; B continua a leggere. Un dispositivo può revocare se stesso.
- [x] Vederla fallire, implementare elenco e revoca (segna `revoked` e cancella le sessioni nella stessa `batch`).
- [x] Prove verdi. Commit `feat: revoke a device (SG-33)`.

### 5. Documenti e consegna

- [x] ADR 0010, README (come provare in locale), rischi: `POST /api/login/options` anonima scrive in D1 e può consumare il limite giornaliero.
- [x] `docs/superpowers/plans/` di questo ticket: passi del secondo tempo qui sotto, aggiornati se serve.
- [ ] Comandi di `verify.yml`, `verification-before-completion`, PR con `Refs #50`, revisore indipendente con `ponytail-review`, massimo tre cicli. Il merge spetta a Vincenzo.

## Secondo tempo: Cloudflare (PR separata)

Account, carta e comandi con spesa spettano a Vincenzo. Prima le verifiche del [registro dei rischi](../../architecture/rischi-server.md): contratto, giurisdizione `eu` di D1 (se non è accettata ci si ferma), carta per R2 e avvisi di spesa, limiti di CPU per le passkey, prezzi. Poi creazione di D1 e R2 con `--jurisdiction eu`, segreto `SETUP_CODE`, `RP_ID` e `ORIGIN` di `cloud/wrangler.jsonc` sull'indirizzo `workers.dev`, identificativo vero del database, distribuzione, dati sintetici (`node tools/cloud-seed.js --remote`), prova da Mac e da un secondo dispositivo, revoca.

## Limiti e ritorno

- La prova locale simula D1 e R2: non dimostra residenza, limiti di CPU o comportamento reale.
- L'autenticatore virtuale non è Touch ID: la prova con un dispositivo vero è nel secondo tempo.
- Se il server serve anche la pagina, un server alterato può leggere i dati sbloccati (ADR 0002): da risolvere prima dei dati reali.
- Le passkey su `workers.dev` si registrano di nuovo sul dominio definitivo.
- Ritorno: revert della PR. Nessun dato esistente cambia.
