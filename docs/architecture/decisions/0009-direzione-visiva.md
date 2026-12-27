# 0009. Direzione visiva "Azzurro polvere"

**Stato:** sostituita da [0012](0012-grigi-e-azzurro.md)
**Sostituisce:** nessuna
**Modificata da:** [0011](0011-senza-server-telefono-e-link.md), per cui telefono e tablet sono fuori dalla 2.0

## Contesto

L'interfaccia della 2.0 è volutamente essenziale. SG-42 chiede al proprietario di scegliere la direzione visiva prima del restyling (SG-43), confrontando schermate con gli stessi dati sintetici. Il proprietario vuole usare la stessa identità anche per altre sue app.

## Alternative

| Proposta | Esito |
|---|---|
| Diario Calmo: verde, crema e giallo | Scartata |
| Sottile: bianco, filetti, caratteri leggeri | Piaciuta, tenuta da parte |
| Luminous Tech e Zen Essential | Confrontate, non scelte |
| Warm Wellness con accento viola | Preferita, ma il viola è troppo aggressivo |
| Warm Wellness con accento azzurro polvere | **Scelta** |

## Scelta

La direzione è descritta in [`docs/design/`](../../design/README.md): colori in tema chiaro e scuro, un solo carattere (Plus Jakarta Sans), componenti, regole per il telefono e per i testi. Le scelte valide solo per questa app sono in [`sleepguardian.md`](../../design/sleepguardian.md). In particolare:

- sul telefono si consulta e si annota, l'import si fa dal computer;
- il rosso pieno compare solo per ciò che si cancella per sempre.

## Motivazione

Il proprietario chiede un aspetto pulito, elegante, arioso e poco "bold". Fondo avorio, schede bianche e un solo accento lasciano il colore ai dati.

## Conseguenze

- Questa decisione non cambia l'app: l'applicazione resta a SG-43, che parte da un solo grafico e torna dal proprietario prima di estendersi.
- La scelta arriva prima dell'anteprima locale (SG-31), da cui SG-42 dipende. Se l'anteprima mostra problemi, si riapre.
- Il carattere andrà servito dall'app, non da siti esterni.
- Restano da decidere logo, tablet, comando per il tema e simboli di alcuni eventi: l'elenco è nei due documenti.

## Test

- Le schermate sono state confrontate sugli stessi due compiti: un cambiamento nell'andamento e due minuti attorno a un evento.
- `docs/design/catalogo.html` mostra i componenti nei due temi, anche a 390 px.
- Non provati: un telefono vero e i trascinamenti.

## Ritorno

Annullare la PR: nessun codice dell'app dipende da questi file.
