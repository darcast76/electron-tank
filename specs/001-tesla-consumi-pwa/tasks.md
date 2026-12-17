---

description: "Task list per il Registro consumi Tesla Model 3"
---

# Tasks: Registro consumi Tesla Model 3

**Input**: Design documents from `/specs/001-tesla-consumi-pwa/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: inclusi. La costituzione (principi III e V) richiede test automatici, scritti prima o
insieme al codice, per calcoli, sincronizzazione e import. Per questi task i test vanno scritti per
primi e devono fallire prima dell'implementazione.

**Organization**: task raggruppati per user story; ogni story è verificabile da sola.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: eseguibile in parallelo (file diversi, nessuna dipendenza da task incompleti)
- **[Story]**: user story di riferimento (US1…US6)
- Riferimenti: `data-model.md` (vincoli dei campi, citati come `Entità.campo`), `contracts/*.md`,
  `research.md` (R1…R16)

## Path Conventions

Progetto singolo alla radice del repository: `src/`, `tests/`, `public/`, `data/` (vedi plan.md).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: inizializzazione del progetto e strumenti

- [X] T001 Inizializzare il progetto Vite + React + TypeScript strict alla radice (`package.json`, `index.html`, `tsconfig.json`, `src/main.tsx`) con gli script `dev`, `build`, `preview`, `test`, `e2e`, `lint` usati in quickstart.md
- [X] T002 Installare le dipendenze runtime e di sviluppo elencate in research.md ("Dipendenze runtime" e "Sviluppo") in `package.json`
- [X] T003 [P] Configurare ESLint + Prettier in `eslint.config.js` e `.prettierrc`, con `no-restricted-imports` che vieta a `src/domain/**` di importare da `src/data`, `src/sync`, `src/ui`, `dexie`, `react` (plan.md, Structure Decision)
- [X] T004 [P] Configurare Vitest in `vitest.config.ts` (ambiente jsdom, setup `tests/setup.ts` con fake-indexeddb e MSW, soglia di copertura 90% su `src/domain/**` e `src/sync/**`, research R15)
- [X] T005 [P] Configurare Playwright in `playwright.config.ts` su `vite preview` (porta 4173), profilo mobile Pixel 7, e stub di Google Identity Services in `tests/e2e/support/gisStub.ts` con intercettazione delle API Google
- [X] T006 [P] Configurare Tailwind CSS 4 e i token dei temi chiaro/scuro dei mockup in `src/ui/theme/tokens.css` (variabili per bg, surface, surface2, text, muted, border, accent `#C8F135`, accentInk, accentText, okBg, warnBg, danger, colori canali casa/sc/ev) e i font @fontsource Inter e Space Grotesk in `src/ui/theme/fonts.ts` (research R13)
- [X] T007 [P] Configurare vite-plugin-pwa in `vite.config.ts` (manifest `display: standalone`, nome "Consumi Tesla", lingua `it`, `theme_color` chiaro/scuro, `registerType: 'prompt'`, precache dell'app shell) e generare le icone 192/512/maskable in `public/icons/` (research R3)
- [X] T008 [P] Creare `.env.example` con `VITE_GOOGLE_CLIENT_ID=` e la lettura tipizzata della variabile in `src/app/env.ts` (research R5)
- [X] T009 [P] Creare i workflow GitHub Actions `.github/workflows/ci.yml` (lint, test, build, e2e) e `.github/workflows/deploy-pages.yml` (build e deploy su GitHub Pages da `main`, `base` di Vite impostato sul nome del repository) (research R16)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: dominio di base, database locale, collegamento Google e sincronizzazione, app shell.
Servono a tutte le story (in particolare la replica sul foglio richiesta da US1).

**⚠️ CRITICAL**: nessuna user story può iniziare prima della fine di questa fase

- [X] T010 [P] Definire i tipi di dominio in `src/domain/types.ts` per tutte le entità e i valori derivati di data-model.md (Charge, Channel, HomePrice, Baseline, Settings, OutboxEntry, WallboxImport, ConsumptionInterval, PeriodStats, MonthlySeries, SeasonalSeries, WallboxMatchPreview), con i tipi letterali di data-model.md `Charge.kind`, `Charge.energySource`, `Channel.priceType`, `HomePrice.status`, `OutboxEntry.entity`, `OutboxEntry.op`, `WallboxImport.outcome`
- [X] T011 [P] Scrivere i test di `tests/unit/units.test.ts`: `kWhToWh(22.4) = 22400`, `formatKWh`, `formatEuro(582) = "€5,82"`, `formatPriceE4(2600) = "0,26 €/kWh"`, `homeCostCents(22400, 2600) = 582` (contracts/domain-api.md, research R8)
- [X] T012 [P] Implementare `src/domain/units.ts` (conversioni intere e formattazione `Intl.NumberFormat('it-IT')`) secondo contracts/domain-api.md
- [X] T013 Definire lo schema Dexie in `src/data/db.ts`: tabelle `charges`, `homePrices`, `baseline`, `settings`, `outbox`, `wallboxImports` con chiavi e indici di data-model.md (`Charge.id`, indici `Charge.at`, `Charge.odometerKm`, `Charge.channelId`, `Charge.wallboxSessionKey`, `Charge.kind`; `HomePrice.month`; `Baseline.id`; `OutboxEntry.key`; `WallboxImport.sessionKey`), versione 1 e richiesta `navigator.storage.persist()` (research R4)
- [X] T014 Implementare impostazioni e canali in `src/data/settings.ts`: valori predefiniti di data-model.md `Settings.batteryUsableWh`, `Settings.chargeEfficiency`, `Settings.defaultLevelPct`, `Settings.anomalyThresholdPct`, `Settings.theme` e data-model.md `Settings.defaultHomePriceE4`; canali predefiniti con data-model.md `Channel.id` (`casa`, `supercharger`, `electroverse`) e `Channel.color` (token del tema), e i vincoli di data-model.md `Channel.name`, `Channel.priceType` e `Channel.archived`
- [X] T015 Scrivere `tests/integration/outbox.test.ts`: fusione delle voci per data-model.md `OutboxEntry.key`, regole di data-model.md `OutboxEntry.op` (delete sostituisce upsert), incremento di `OutboxEntry.attempts`, conteggio "in attesa (n)"
- [X] T016 Implementare la coda in `src/data/outbox.ts` (accodamento dentro la transazione del chiamante, lettura ordinata per data-model.md `OutboxEntry.enqueuedAt`, aggiornamento di data-model.md `OutboxEntry.attempts` e `OutboxEntry.lastError` a ogni errore, conferma condizionata a `updatedAt` invariato come da contracts/sync-protocol.md passo 6)
- [X] T017 [P] Implementare `src/sync/googleAuth.ts`: caricamento on-demand di GIS, `initTokenClient` con scope `drive.file`, token solo in memoria, rinnovo `prompt: ''` e stato "da riconnettere" (research R5)
- [X] T018 [P] Scrivere `tests/unit/http.test.ts` e implementare `src/sync/http.ts`: header Bearer, 401 → rinnovo e un solo nuovo tentativo, 429/5xx/errori di rete → backoff 1-2-4-8-16 s con jitter, 400 → errore di mappatura (contracts/sync-protocol.md, "Errori")
- [X] T019 [P] Implementare `src/sync/driveApi.ts`: ricerca per `appProperties`, creazione della cartella e dello spreadsheet con `appProperties` (contracts/google-sheet.md, "Posizione"; contracts/sync-protocol.md, "Endpoint usati")
- [X] T020 [P] Implementare `src/sync/sheetsApi.ts`: lettura di range e `values:batchGet`, `values:batchUpdate` RAW, `append` con `INSERT_ROWS`, `batchUpdate` con `deleteDimension` e creazione di schede, intestazioni e blocco riga 1
- [X] T021 Scrivere `tests/unit/sheetMapping.test.ts` e implementare `src/sync/sheetMapping.ts`: conversione entità ↔ righe per le schede `Ricariche`, `PrezziCasa`, `PuntoZero`, `Impostazioni` con colonne, intestazioni e formati di contracts/google-sheet.md (inclusi Odometro e Livello vuoti per data-model.md `Charge.kind` = `history`)
- [X] T022 Scrivere `tests/integration/syncEngine.test.ts` con MSW: upsert di righe nuove ed esistenti, delete dal basso, risposta dell'`append` persa e ciclo ripetuto senza duplicati, 401 con rinnovo, 429 con backoff, 404 → "foglio non trovato", entità modificata durante il ciclo che resta in coda (contracts/sync-protocol.md; FR-013, SC-003)
- [X] T023 Implementare `src/sync/syncEngine.ts`: ciclo dei passi 1-7 di contracts/sync-protocol.md, attivatori (apertura, `online`, `visibilitychange`, salvataggio, tocco del chip), stato osservabile `allineato | in attesa (n) | errore` con ora dell'ultimo ciclo riuscito e il messaggio di data-model.md `OutboxEntry.lastError` (FR-014)
- [X] T024 Scrivere `tests/integration/link.test.ts` e implementare `src/sync/link.ts`: primo collegamento (ricerca, creazione cartella e foglio con 4 schede, accodamento di tutte le entità locali), salvataggio di data-model.md `Settings.google` (`folderId`, `spreadsheetId`, `sheetIds`, `linkedAt`) (contracts/sync-protocol.md, "Primo collegamento")
- [X] T025 Creare l'app shell in `src/app/App.tsx` e `src/app/router.tsx` (HashRouter con le rotte `/onboarding`, `/`, `/nuova`, `/ricariche`, `/ricariche/:id`, `/statistiche`, `/grafici`, `/impostazioni`, `/import/wallbox`, `/import/storico`) e il provider del tema Sistema/Chiaro/Scuro in `src/app/theme.tsx` (data-model.md `Settings.theme`)
- [X] T026 [P] Creare i componenti di base dei mockup in `src/ui/components/` (`Card.tsx`, `Chip.tsx`, `Segmented.tsx`, `NumberField.tsx`, `Button.tsx`, `BottomNav.tsx` con il pulsante "+" centrale, `ScreenHeader.tsx`, `ConfirmDialog.tsx`), touch target ≥ 44 px, `<button>`/`<label>` reali
- [X] T027 Creare `src/ui/components/SyncChip.tsx` collegato allo stato di `syncEngine`: "Allineato", "n in attesa", "Riconnetti Google", "Foglio non trovato" con azione di ricollegamento
- [X] T028 Creare `src/ui/screens/Impostazioni.tsx`: collegamento Google, tema, prezzo casa standard, capacità batteria, efficienza di ricarica, livello predefinito, soglia anomalie, gestione canali (campi e vincoli di data-model.md `Settings` e `Channel`)

**Checkpoint**: dati locali, collegamento Google e sync funzionanti; le story possono iniziare

---

## Phase 3: User Story 1 - Registrare una ricarica (Priority: P1) 🎯 MVP

**Goal**: inserire, modificare ed eliminare ricariche in pochi secondi, anche offline, con replica sul foglio

**Independent Test**: inserire tre ricariche di canali diversi e verificarle nell'elenco e come righe del foglio con i valori corretti (quickstart.md V2, V3)

### Tests for User Story 1 ⚠️

- [X] T029 [P] [US1] Scrivere `tests/unit/validation.test.ts`: odometro inferiore al precedente o superiore al successivo rifiutato, odometro uguale = avviso, kWh oltre la capacità e salto > 2.000 km = avviso con conferma, costo obbligatorio solo per canali a prezzo variabile, data futura oltre 5 minuti rifiutata, ricariche storiche (odometro nullo) ignorate nel controllo di monotonia dell'odometro (FR-006, research R14)
- [X] T030 [P] [US1] Scrivere `tests/unit/costs.test.ts`: costo Casa 22,4 kWh × 0,26 = €5,82 provvisorio, Supercharger 32 kWh / €17,60 → 0,55 €/kWh, risoluzione del prezzo del mese (mese presente, mese precedente, prezzo standard) (FR-008, research R10)
- [X] T031 [P] [US1] Scrivere `tests/integration/chargeRepository.test.ts`: salvataggio con voce di coda nella stessa transazione, modifica che aggiorna `updatedAt` e la voce di coda, eliminazione → voce `delete` (FR-007, FR-013)

### Implementation for User Story 1

- [X] T032 [P] [US1] Implementare `src/domain/validation.ts` (`validateCharge` e schema Zod del modulo; il confronto dell'odometro considera solo le ricariche con data-model.md `Charge.kind` = `live`) con le regole di data-model.md `Charge.at`, `Charge.odometerKm`, `Charge.energyWh`, `Charge.channelId`, `Charge.levelPct`, `Charge.costCents`, `Charge.notes`
- [X] T033 [P] [US1] Implementare `src/domain/costs.ts` (`resolveHomePrice`, `chargeCost`) con la regola di risoluzione di data-model.md `HomePrice` e il costo derivato per data-model.md `Charge.costCents` dei canali `home`
- [X] T034 [US1] Implementare il CRUD delle ricariche in `src/data/repositories.ts` (`Charge.id` UUID, `Charge.kind` = `live`, `Charge.energySource` = `manual`, `createdAt`/`updatedAt`, accodamento in `outbox` nella stessa transazione) e l'avvio del ciclo di sync dopo ogni scrittura
- [X] T035 [US1] Creare `src/ui/screens/NuovaRicarica.tsx` secondo il mockup: data/ora precompilata, odometro con "+N km dall'ultima ricarica", kWh, chip dei canali, chip dei livelli (default `Settings.defaultLevelPct`, "Altro" = sconosciuto), costo calcolato per Casa o campo costo con €/kWh per i canali variabili, avvisi con conferma, messaggio "salvata sul telefono, inviata al foglio appena c'è rete" (FR-005, FR-012, SC-001)
- [X] T036 [US1] Riutilizzare il modulo per la modifica e l'eliminazione con conferma in `src/ui/screens/ModificaRicarica.tsx` (FR-007)
- [X] T037 [US1] Creare `src/ui/screens/Ricariche.tsx` secondo il mockup: raggruppamento per mese con totali kWh e spesa, righe con canale, livello, odometro, kWh, costo, badge "in attesa", "wallbox", "storico", "provvisorio"; tocco → modifica
- [X] T038 [US1] Creare lo scheletro di `src/ui/screens/Home.tsx`: intestazione, `SyncChip`, "Ultime ricariche" (2) con link "Vedi tutte", `BottomNav` (le card statistiche arrivano con US2)
- [X] T039 [US1] Scrivere `tests/e2e/registrazione.spec.ts`: inserimento Casa, Supercharger ed Electroverse; modalità offline con chip "1 in attesa" e invio al ritorno della rete con una sola riga nel foglio simulato (quickstart.md V2, V3)

**Checkpoint**: MVP utilizzabile per registrare le ricariche con replica sul foglio

---

## Phase 4: User Story 2 - Statistiche di consumo a parità di carica (Priority: P1)

**Goal**: consumi km/kWh, kWh/100 km e costo al km per intervallo e per periodo, con stime marcate

**Independent Test**: caricare il dataset di verifica e confrontare tutte le metriche con i valori attesi al centesimo (quickstart.md V5, SC-002)

### Tests for User Story 2 ⚠️

- [X] T040 [P] [US2] Creare il dataset di verifica calcolato a mano in `tests/fixtures/dataset-verifica.ts` (ricariche e valori attesi), inclusi tutti i casi di contracts/domain-api.md "Casi di verifica obbligatori"
- [X] T041 [P] [US2] Scrivere `tests/unit/intervals.test.ts`: 10.000 → 10.150 km a 65% con 22,5 kWh = 150 km, 6,67 km/kWh, 15,0 kWh/100 km; 65% → 100% → 65% con energia sommata e `includesOtherLevels`; livello sconosciuto che non chiude intervalli; km = 0 escluso; ricariche `history` ignorate (research R9)
- [X] T042 [P] [US2] Scrivere `tests/unit/stats.test.ts`: media come rapporto dei totali (non media delle medie), periodi 30 g / 90 g / anno / tutto / personalizzato, filtro "Tutti" come intervallo esteso senza doppio conteggio, spesa per canale e costo medio al kWh (FR-017, FR-019)
- [X] T043 [P] [US2] Scrivere `tests/unit/estimate.test.ts`: correzione 100% → 65% con capacità 75 kWh ed efficienza 0,90, margine calcolato come da research R9, stima nascosta se il margine supera il 10% (FR-018)

### Implementation for User Story 2

- [X] T044 [US2] Implementare `buildIntervals` in `src/domain/intervals.ts` secondo research R9 e data-model.md `ConsumptionInterval` (escludere data-model.md `Charge.kind` = `history`; data-model.md `Charge.levelPct` = `null` conta solo per l'energia)
- [X] T045 [US2] Implementare `periodStats` in `src/domain/stats.ts` secondo data-model.md `PeriodStats`
- [X] T046 [US2] Implementare `estimateBetween` in `src/domain/estimate.ts` usando data-model.md `Settings.batteryUsableWh` e `Settings.chargeEfficiency`
- [X] T047 [US2] Creare l'hook `src/ui/hooks/useStats.ts` (ricariche, prezzi e impostazioni da `useLiveQuery`, calcolo memoizzato di intervalli e statistiche)
- [X] T048 [US2] Creare `src/ui/screens/Statistiche.tsx` secondo il mockup: periodo segmentato con in più "Personalizzato" (selettore di date da/a, FR-017), filtro di livello, tre KPI, riga dei totali, elenco degli intervalli con "1 ric. al 100%", stima con etichetta "stima ±X%", sezione "Spesa per canale" con totale e costo medio al kWh di ciascun canale nel periodo (FR-019), messaggio "servono più dati" sotto due ricariche allo stesso livello
- [X] T049 [US2] Completare `src/ui/screens/Home.tsx` con la card del consumo degli ultimi 30 giorni (con variazione sul mese precedente e mini-istogramma degli ultimi 12 intervalli), costo al km, spesa del mese con "provvisoria" e ultimo intervallo
- [X] T050 [US2] Scrivere `tests/unit/perf.test.ts`: intervalli e statistiche su 2.000 ricariche generate in meno di 100 ms (plan.md, Performance Goals)

**Checkpoint**: US1 e US2 funzionano insieme; l'app risponde alla domanda principale del brief

---

## Phase 5: User Story 3 - Primo avvio, punto zero e storico (Priority: P2)

**Goal**: configurazione guidata, ripristino su nuovo dispositivo, ricariche storiche e consumo storico di riferimento

**Independent Test**: dopo il primo avvio con lo storico Electroverse importato e il punto zero, Statistiche mostra il consumo storico separato e il foglio contiene i dati; cancellando i dati del sito e ricollegando lo stesso account tutto torna (quickstart.md V1, V9)

### Tests for User Story 3 ⚠️

- [X] T051 [P] [US3] Scrivere `tests/unit/baseline.test.ts`: 12.600 km e 2.050 kWh → 6,15 km/kWh e 16,3 kWh/100 km; precompilazione dei kWh e della spesa per canale dalla somma delle ricariche storiche (FR-010, FR-011)
- [X] T052 [P] [US3] Scrivere `tests/unit/history.test.ts` con la fixture anonima `tests/fixtures/storico/esempio.csv`: 8 ricariche, 173.560 Wh, 9.502 centesimi; reimport = 0 nuove; costo mancante per canale variabile e data successiva al punto zero rifiutati (contracts/storico-csv.md, "Casi di test")
- [X] T053 [P] [US3] Scrivere `tests/integration/restore.test.ts`: DB vuoto → import completo senza voci di coda; DB non vuoto → unione per `id` con vittoria di `aggiornato_il` più recente; righe non valide elencate e saltate (contracts/sync-protocol.md, "Ripristino")

### Implementation for User Story 3

- [X] T054 [P] [US3] Implementare `src/domain/baseline.ts` (`baselineStats` e precompilazione dallo storico) con i vincoli di data-model.md `Baseline.date`, `Baseline.odometerKm`, `Baseline.energyByChannelWh`, `Baseline.offChannelWh`, `Baseline.totalCostCents`
- [X] T055 [P] [US3] Implementare `parseHistoryRows` in `src/domain/history.ts` secondo contracts/storico-csv.md, producendo bozze con data-model.md `Charge.kind` = `history`, `Charge.odometerKm` = `null`, `Charge.levelPct` = `null`, `Charge.energySource` = `import` e chiave di idempotenza (`Charge.at`, `Charge.channelId`, `Charge.energyWh`)
- [X] T056 [US3] Implementare il ripristino in `src/sync/restore.ts` (lettura delle quattro schede, validazione Zod delle righe, unione) e collegarlo a `src/sync/link.ts` quando il foglio esiste già
- [X] T057 [US3] Aggiungere a `src/data/repositories.ts` il salvataggio del punto zero (record unico data-model.md `Baseline.id`) e l'import transazionale delle ricariche storiche con accodamento in `outbox`
- [X] T058 [US3] Creare `src/ui/screens/Onboarding.tsx` secondo il mockup: passo 1 collegamento Google, passo 2 cartella e foglio creati o ritrovati (ripristino), passo 3 punto zero con campi precompilati dallo storico e anteprima del consumo storico; reindirizzamento al primo avvio da `src/app/router.tsx`
- [X] T059 [US3] Creare `src/ui/screens/ImportStorico.tsx` (scelta del file, anteprima con valide, non valide, già importate e totali per canale, conferma) e la modalità "storico" di `src/ui/screens/NuovaRicarica.tsx` per le ricariche Supercharger passate (senza odometro né livello, data ≤ punto zero)
- [X] T060 [US3] Mostrare in `src/ui/screens/Statistiche.tsx` la card "Storico dal punto zero" (km, kWh, "dato aggregato", kWh/100 km) e in `src/ui/screens/Ricariche.tsx` le ricariche storiche con badge "storico"
- [X] T061 [US3] Scrivere `tests/e2e/primo-avvio.spec.ts`: configurazione completa con import di `tests/fixtures/storico/esempio.csv` e punto zero; cancellazione dei dati del sito e ripristino (quickstart.md V1, V9; SC-004)

**Checkpoint**: installazione nuova o ripristinata in meno di 2 minuti

---

## Phase 6: User Story 4 - Rettifica mensile del costo domestico (Priority: P2)

**Goal**: inserire il prezzo reale da bolletta e ricalcolare i costi del mese

**Independent Test**: ricariche Casa a novembre a 0,25 €/kWh, rettifica a 0,28 → costi, totali e costo al km aggiornati e righe del foglio con "Costo provvisorio" = NO (quickstart.md V6)

### Tests for User Story 4 ⚠️

- [X] T062 [P] [US4] Scrivere `tests/unit/rettifica.test.ts`: 10 ricariche Casa di novembre ricalcolate da 0,25 a 0,28 €/kWh; dicembre propone 0,28 come provvisorio; seconda rettifica dello stesso mese (FR-009)
- [X] T063 [P] [US4] Scrivere `tests/integration/rettifica.test.ts`: la rettifica accoda l'upsert di tutte le ricariche Casa del mese e della riga di `PrezziCasa`; le colonne Costo, Prezzo e Costo provvisorio del foglio simulato si aggiornano

### Implementation for User Story 4

- [X] T064 [US4] Aggiungere `setHomePrice` a `src/data/repositories.ts` con i vincoli di data-model.md `HomePrice.month`, `HomePrice.priceE4` e le transizioni di data-model.md `HomePrice.status`, accodando nella stessa transazione le ricariche Casa del mese
- [X] T065 [US4] Creare `src/ui/components/RettificaPrezzo.tsx` (prezzo da bolletta in €/kWh con 4 decimali, anteprima della differenza di spesa del mese) e collegarlo al banner "Prezzo casa: provvisorio · Rettifica" di `src/ui/screens/Ricariche.tsx` e alla riga "Prezzo casa da bolletta" dei mesi rettificati

**Checkpoint**: spesa accurata mese per mese

---

## Phase 7: User Story 5 - Grafici e anomalie (Priority: P3)

**Goal**: andamento dei consumi nel tempo e per stagione, spesa per canale, anomalie evidenziate

**Independent Test**: con un dataset di 6 mesi i grafici mostrano i valori attesi e l'intervallo a +20% è evidenziato (quickstart.md V7, SC-006)

### Tests for User Story 5 ⚠️

- [X] T066 [P] [US5] Scrivere `tests/unit/seasons.test.ts`: attribuzione dell'intervallo al mese della ricarica finale, costo al km mensile, dicembre nell'inverno dell'anno successivo, serie mensili con spesa per canale incluse le ricariche storiche (research R9, FR-020)
- [X] T067 [P] [US5] Scrivere `tests/unit/anomalies.test.ts`: riferimento dello stesso mese dell'anno prima con almeno 300 km, ripiego sui 90 giorni, nessun giudizio senza dati, +20% evidenziato e +10% no con soglia 15% (FR-021)

### Implementation for User Story 5

- [X] T068 [P] [US5] Implementare `src/domain/seasons.ts` (`seasonOf`, `monthlySeries`, `seasonalSeries`) secondo data-model.md `MonthlySeries` e `SeasonalSeries`
- [X] T069 [P] [US5] Implementare `markAnomalies` in `src/domain/anomalies.ts` con la soglia di data-model.md `Settings.anomalyThresholdPct`
- [X] T070 [US5] Creare `src/ui/charts/chartTheme.ts` (registrazione dei soli controller line e bar di Chart.js, colori dai token del tema corrente, aggiornamento al cambio di tema) (research R12)
- [X] T071 [US5] Creare `src/ui/screens/Grafici.tsx` secondo il mockup: consumo mensile anno corrente vs precedente, barre per stagione con il valore dell'anno prima, spesa mensile impilata per canale con legenda; in più (FR-020, non nei mockup) il grafico di kWh/100 km per singolo intervallo nel tempo con gli anomali evidenziati e il grafico del costo al km mensile; testo alternativo per ogni grafico
- [X] T072 [US5] Mostrare il badge di anomalia (+X%) e il valore evidenziato negli intervalli di `src/ui/screens/Statistiche.tsx` e nell'ultimo intervallo di `src/ui/screens/Home.tsx`

**Checkpoint**: monitoraggio nel tempo completo

---

## Phase 8: User Story 6 - Riconciliazione con il CSV della wallbox (Priority: P3)

**Goal**: importare il CSV della wallbox per correggere i kWh delle ricariche di casa e caricare lo storico casalingo

**Independent Test**: con `tests/fixtures/wallbox/rapporto-ricariche-esempio.csv` e alcune ricariche Casa inserite a mano, l'import corregge quelle abbinate, segnala le altre e, ripetuto, non cambia nulla (quickstart.md V8)

### Tests for User Story 6 ⚠️

- [X] T073 [P] [US6] Scrivere `tests/unit/wallbox.test.ts` con il file di esempio: tutti i casi di contracts/wallbox-csv.md "Casi di test dal file di esempio" (73 righe, 5 trascurabili, 64 episodi, 1.386.521 Wh, unioni del 29/09, 30/09 e 13/10/2023, sessioni del 16/10/2023 non unite, abbinamento della ricarica del 21/03/2024 alle 08:30, reimport idempotente) più episodi ambigui e righe non valide

### Implementation for User Story 6

- [X] T074 [US6] Implementare `src/domain/wallbox.ts`: adapter `wallbox-garage-v1`, `normalizeRows`, `sessionKey`, `buildEpisodes` (100 Wh, 120 minuti) e `matchSessions` secondo contracts/wallbox-csv.md e data-model.md `WallboxMatchPreview`
- [X] T075 [US6] Implementare l'applicazione transazionale delle voci confermate in `src/data/wallboxImport.ts`: aggiornamento di data-model.md `Charge.energyWh`, `Charge.energySource` = `wallbox`, `Charge.wallboxSessionKey`; record con data-model.md `WallboxImport.sessionKey`, `WallboxImport.outcome`, `WallboxImport.chargeId`, `WallboxImport.importedAt` e `WallboxImport.fileName`; accodamento in `outbox`; gli episodi precedenti al punto zero diventano ricariche con data-model.md `Charge.kind` = `history` (FR-023, FR-024)
- [X] T076 [US6] Creare `src/ui/screens/ImportCsv.tsx`: scelta del file, mappatura manuale delle colonne se le intestazioni non corrispondono, anteprima per sezioni (correzioni kWh manuali → wallbox, non abbinate con aggiunta o scarto, ambigue con scelta, unite, trascurabili, non valide, già importate, storico precedente al punto zero), conferma; collegato al pulsante "Importa CSV wallbox" di `src/ui/screens/Ricariche.tsx` (FR-022)
- [X] T077 [US6] Scrivere `tests/e2e/wallbox.spec.ts`: import del file di esempio, conferma, verifica dei kWh corretti con badge "wallbox", reimport senza modifiche (quickstart.md V8)

**Checkpoint**: tutte le user story funzionano in modo indipendente

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: qualità trasversale e rilascio

- [X] T078 [P] Creare `src/ui/components/UpdatePrompt.tsx` ("Nuova versione disponibile") collegato a vite-plugin-pwa e verificare l'apertura offline dell'app installata (quickstart.md V10)
- [X] T079 [P] Scrivere `tests/e2e/a11y.spec.ts` con @axe-core/playwright su tutte le schermate in tema chiaro e scuro: contrasto ≥ 4,5:1, etichette dei campi, `aria-label` dei pulsanti con sola icona (quickstart.md V11)
- [X] T080 [P] Scrivere `README.md`: scopo, configurazione del progetto Google Cloud e del client OAuth, comandi, deploy su GitHub Pages, nota sulla privacy: `data/` non versionato, fixture solo anonime
- [X] T081 Verificare la copertura ≥ 90% su `src/domain/` e `src/sync/` con `npm test -- --coverage` e colmare le lacune nei test esistenti
- [X] T082 [P] Scrivere `tests/e2e/performance.spec.ts`: apertura a freddo della build installabile < 2 s con CPU rallentata 4× via Chrome DevTools Protocol (profilo mobile) e inserimento di una ricarica Casa dalla Home al salvataggio con al massimo 3 campi digitati e < 20 s di interazione simulata (plan.md Performance Goals, SC-001)
- [ ] T083 Aprire la PR da `001-tesla-consumi-pwa` verso `main` con CI verde e review (anche `/code-review`) prima del merge (costituzione, Flusso di Sviluppo)
- [ ] T084 Eseguire gli scenari V1-V11 di `specs/001-tesla-consumi-pwa/quickstart.md` con un account Google di test e riportare l'esito
- [X] T085 [US2] Estendere `periodStats` in `src/domain/stats.ts` con kWh caricati per canale, totale caricato, spesa totale e costo medio al kWh del periodo, con test in `tests/unit/stats.test.ts` (FR-019)
- [X] T086 [US2] In `src/ui/screens/Statistiche.tsx` mostrare i dati aggregati (kWh/100 km, €/km, kWh caricati, €/kWh) in una griglia 2×2 e sostituire l'elenco "Spesa per canale" con un grafico a ciambella per canale, commutabile kWh/€, con legenda accessibile; aggiornare `tests/e2e/statistiche.spec.ts` (FR-019)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: nessuna dipendenza
- **Foundational (Phase 2)**: dipende dal Setup; blocca tutte le story
- **User Stories (Phase 3-8)**: dipendono dalla Phase 2
- **Polish (Phase 9)**: dopo le story che si vogliono rilasciare

### User Story Dependencies

- **US1 (P1)**: dopo la Phase 2; nessuna dipendenza da altre story
- **US2 (P1)**: logica di dominio indipendente (testata con fixture); le schermate usano i dati di US1 e completano `Home.tsx` (T049 dopo T038)
- **US3 (P2)**: dopo la Phase 2; T059 estende `NuovaRicarica.tsx` (dopo T035), T060 estende `Statistiche.tsx` e `Ricariche.tsx` (dopo T048 e T037)
- **US4 (P2)**: dipende da `costs.ts` (T033) e da `Ricariche.tsx` (T037)
- **US5 (P3)**: dipende dagli intervalli di US2 (T044)
- **US6 (P3)**: dipende dal repository delle ricariche (T034) e da `Ricariche.tsx` (T037); lo storico casalingo dal punto zero di US3 (T057)

### Within Each User Story

- Test prima dell'implementazione, e devono fallire
- Dominio puro → repository/sync → schermate → e2e
- Più task sullo stesso file (`repositories.ts`, `Home.tsx`, `Statistiche.tsx`, `Ricariche.tsx`) vanno in sequenza

### Parallel Opportunities

- Setup: T003-T009 in parallelo dopo T001-T002
- Foundational: T010-T012 e T017-T020 in parallelo; T026 in parallelo con il sync
- US1: T029-T031 insieme, poi T032 e T033 insieme
- US2: T040-T043 insieme
- US3: T051-T053 insieme, poi T054 e T055 insieme
- US5: T066-T067 insieme, poi T068 e T069 insieme
- Dopo la Phase 2, US3 (dominio e ripristino) può procedere in parallelo con US1

---

## Parallel Example: User Story 2

```bash
# Test e dataset insieme:
Task: "Creare il dataset di verifica in tests/fixtures/dataset-verifica.ts"
Task: "Scrivere tests/unit/intervals.test.ts"
Task: "Scrivere tests/unit/stats.test.ts"
Task: "Scrivere tests/unit/estimate.test.ts"
```

## Parallel Example: User Story 3

```bash
# Dominio dello storico e del punto zero insieme:
Task: "Implementare src/domain/baseline.ts"
Task: "Implementare parseHistoryRows in src/domain/history.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1)

1. Phase 1 Setup
2. Phase 2 Foundational (sync compreso)
3. Phase 3 US1
4. **STOP e verifica**: V2 e V3 di quickstart.md, poi deploy su GitHub Pages e installazione sul telefono

### Incremental Delivery

1. Setup + Foundational → base pronta
2. US1 → registrazione con replica (MVP, inizi subito a raccogliere dati)
3. US2 → statistiche a parità di carica
4. US3 → punto zero, storico Electroverse, ripristino
5. US4 → rettifica bolletta (prima della fine del mese)
6. US5 → grafici e anomalie
7. US6 → CSV wallbox e storico casalingo

---

## Notes

- [P] = file diversi, nessuna dipendenza
- Commit dopo ogni task o gruppo logico, sul branch `001-tesla-consumi-pwa`
- Ogni checkpoint è un punto in cui fermarsi e verificare la story
- `data/` è escluso da git e contiene solo i file reali da importare; in `tests/fixtures/` vanno solo dati anonimi (principio IV)
