# Consumi Tesla

PWA installabile su Android per registrare le ricariche di una Tesla Model 3 e analizzarne i
consumi a parità di livello di carica, con i costi per canale (casa, Supercharger, Electroverse) e
una copia dei dati su un Google Sheet nel proprio Drive.

- Funziona offline: le ricariche si salvano sul telefono e vanno al foglio appena torna la rete.
- Nessun server: i dati stanno solo sul telefono e nel tuo Google Drive.
- Documentazione di progetto (Spec Kit): [`specs/001-tesla-consumi-pwa/`](specs/001-tesla-consumi-pwa/).

## Funzioni

| Schermata      | Cosa fa                                                                                 |
| -------------- | --------------------------------------------------------------------------------------- |
| Configurazione | Collega Google, importa le ricariche storiche, imposta il punto zero                    |
| Home           | Consumo degli ultimi 30 giorni, costo al km, spesa del mese, ultimo intervallo          |
| Nuova ricarica | Odometro, kWh, canale, livello; costo di casa calcolato dal prezzo del mese             |
| Ricariche      | Elenco per mese, rettifica del prezzo di casa da bolletta, import del CSV della wallbox |
| Statistiche    | Consumi per periodo e livello, spesa per canale, intervalli con anomalie                |
| Grafici        | Consumo mensile anno su anno, stagioni, spesa per canale, intervalli, costo al km       |
| Impostazioni   | Google, tema, batteria, prezzi, canali, storico e punto zero                            |

## Requisiti

- Node.js 24 LTS e npm.
- Per gli e2e: Google Chrome installato (Playwright usa il canale `chrome`).
- Un progetto Google Cloud gratuito (vedi sotto).

## Configurazione di Google

1. Crea un progetto su [Google Cloud Console](https://console.cloud.google.com/).
2. Abilita **Google Drive API** e **Google Sheets API**.
3. In _Google Auth Platform_: pubblico **Esterno**, stato **Test**, aggiungi il tuo account tra gli
   utenti di test. Lo scope usato è solo `drive.file` (accesso ai soli file creati dall'app).
4. Crea un client OAuth di tipo **Applicazione web** con origini JavaScript autorizzate
   `http://localhost:5173`, `http://localhost:4173` e l'URL di produzione (es.
   `https://<utente>.github.io`). Il _client secret_ non serve.
5. Copia `.env.example` in `.env.local` e inserisci il client ID:

   ```bash
   cp .env.example .env.local
   ```

Il client ID non è un segreto, ma `.env.local` resta fuori da git.

## Comandi

```bash
npm install
```

```bash
npm run dev          # sviluppo su http://localhost:5173
```

```bash
npm test             # test unitari e di integrazione (Vitest); con -- --coverage la copertura
```

```bash
npm run e2e          # test end-to-end (Playwright) sulla build di produzione, Google simulato
```

```bash
npm run build && npm run preview   # build di produzione su http://localhost:4173
```

`npm run lint` e `npm run typecheck` completano i controlli eseguiti dalla CI.

## Deploy su GitHub Pages

Il workflow [`deploy-pages.yml`](.github/workflows/deploy-pages.yml) pubblica `main` su GitHub
Pages. Nel repository imposta la variabile `GOOGLE_CLIENT_ID` (Settings → Secrets and variables →
Actions → Variables) e abilita Pages con sorgente _GitHub Actions_. GitHub Pages per repository
privati richiede un piano a pagamento.

## Import di dati

- **Ricariche storiche** (Electroverse, Supercharger, …): CSV con separatore `;` e intestazioni
  `data;canale;kwh;costo_eur;note` ([formato](specs/001-tesla-consumi-pwa/contracts/storico-csv.md)).
- **CSV della wallbox**: il rapporto esportato dall'app della wallbox
  ([formato e regole](specs/001-tesla-consumi-pwa/contracts/wallbox-csv.md)).

Reimportare lo stesso file non crea doppioni.

## Privacy dei dati

- La cartella `data/` è esclusa da git: tieni lì i tuoi file reali da importare.
- In `tests/fixtures/` vanno solo dati **anonimi** (date spostate, seriali e luoghi sostituiti).
- Nessun tracker, nessun server di terze parti; i font sono inclusi nell'app.

## Struttura

```text
src/domain/   funzioni pure: calcoli, validazioni, import (nessun I/O)
src/data/     database locale (Dexie) e coda di sincronizzazione
src/sync/     Google: autenticazione, Drive, Sheets, sync, ripristino
src/ui/       componenti, schermate, grafici, tema
tests/        unit, integration, e2e, fixtures
```
