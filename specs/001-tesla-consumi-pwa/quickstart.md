# Quickstart e validazione: Registro consumi Tesla Model 3

Guida per avviare l'app in locale e verificare end-to-end che la feature funzioni. Dettagli di
dati e interfacce: [data-model.md](./data-model.md), [contracts/](./contracts/).

## Prerequisiti

- Node.js 24 LTS e npm.
- Browser Chrome (desktop per lo sviluppo; telefono Android per la prova di installazione).
- Un progetto Google Cloud gratuito con:
  - API **Google Drive** e **Google Sheets** abilitate;
  - schermata di consenso OAuth "Esterno" con il proprio account tra gli utenti di test;
  - client OAuth "Applicazione web" con origini autorizzate `http://localhost:5173`,
    `http://localhost:4173` e l'URL di produzione.
- File `.env.local` (non versionato) con `VITE_GOOGLE_CLIENT_ID=<client id>`.

## Comandi

```bash
npm install
```

```bash
npm run dev          # sviluppo su http://localhost:5173
```

```bash
npm test             # Vitest: unit + integrazione (nessun accesso reale a Google)
```

```bash
npm run build && npm run preview   # build di produzione su http://localhost:4173
```

```bash
npm run e2e          # Playwright sulla build di produzione, API Google simulate
```

Esito atteso: tutti i test verdi; copertura ≥ 90% su `src/domain/` e `src/sync/`.

## Scenari di validazione

Ognuno corrisponde a una user story della [spec](./spec.md); i passi automatizzabili sono coperti
dagli e2e, gli altri si provano a mano con un account Google di test.

| # | Scenario | Passi | Esito atteso |
|---|----------|-------|--------------|
| V1 | Primo avvio (US3) | Aprire l'app, collegare Google, importare lo storico Electroverse, completare il punto zero con 12.600 km e 2.050 kWh totali | Nel Drive compare `Consumi Tesla/Consumi Tesla` con le 4 schede; Statistiche mostra lo storico 6,15 km/kWh separato |
| V2 | Registrazione (US1) | Inserire Casa 65%, 12.700 km, 18,4 kWh | Ricarica in elenco con costo provvisorio; riga in `Ricariche` entro 1 minuto; chip "Allineato" |
| V3 | Offline (FR-012) | DevTools → Offline, inserire una ricarica Supercharger 32 kWh / €17,60, tornare online | Salvataggio immediato, chip "1 in attesa", poi "Allineato"; una sola riga nel foglio con 0,55 €/kWh |
| V4 | Idempotenza (FR-013) | Test di integrazione con risposta all'`append` persa e nuovo ciclo | Nessuna riga duplicata |
| V5 | Statistiche (US2) | Caricare `tests/fixtures/dataset-verifica` | Valori identici alla tabella attesa del dataset (al centesimo) |
| V6 | Rettifica (US4) | Impostare novembre a 0,28 €/kWh | Costi Casa di novembre ricalcolati; colonna `Costo provvisorio` = NO; righe aggiornate nel foglio |
| V7 | Grafici e anomalie (US5) | Dataset di 6 mesi con un intervallo +20% | Grafici mensili/stagionali popolati; intervallo evidenziato |
| V8 | CSV wallbox (US6) | Importare il CSV di esempio, poi reimportarlo | Anteprima con correzioni; dopo la conferma kWh aggiornati e origine "wallbox"; il secondo import non cambia nulla |
| V9 | Ripristino (SC-004) | Cancellare i dati del sito, riaprire e ricollegare lo stesso account | Tutti i dati di nuovo presenti in meno di 2 minuti, nessuna voce in coda |
| V10 | Installazione (FR-001) | Da Chrome Android aprire l'URL di produzione, "Installa app" | Icona in home, apertura a schermo intero, funziona in modalità aereo |
| V11 | Tema | Cambiare tema di sistema, poi forzare Chiaro/Scuro dalle impostazioni | Colori coerenti con i mockup in entrambi i temi; testo con contrasto ≥ 4,5:1 |

## Prerequisiti aperti

- **CSV della wallbox**: fixture anonima in `tests/fixtures/wallbox/rapporto-ricariche-esempio.csv`;
  casi attesi in [contracts/wallbox-csv.md](./contracts/wallbox-csv.md).
- **Storico Electroverse**: fixture anonima in `tests/fixtures/storico/esempio.csv`; il file reale
  `data/storico/electroverse.csv` resta solo in locale e si importa dall'app (V1).
- **Dataset di verifica**: da preparare con valori calcolati a mano (includere i casi di
  [contracts/domain-api.md](./contracts/domain-api.md)).
