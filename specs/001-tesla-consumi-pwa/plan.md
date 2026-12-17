# Implementation Plan: Registro consumi Tesla Model 3

**Branch**: `001-tesla-consumi-pwa` | **Date**: 2026-12-17 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-tesla-consumi-pwa/spec.md`

## Summary

PWA installabile su Android per registrare le ricariche della Tesla Model 3 e calcolare i consumi a
parità di livello di carica, con costi (prezzo domestico rettificabile a fine mese), punto zero
storico, grafici, anomalie e riconciliazione con il CSV della wallbox. Approccio: **app solo
client, nessun backend**. I dati vivono in IndexedDB sul telefono (cache completa + coda delle
operazioni da sincronizzare) e sono replicati su un Google Sheet in una cartella Drive creata
dall'app, tramite chiamate REST dirette con scope `drive.file`. Tutta la logica di calcolo è in
funzioni pure TypeScript testate con casi calcolati a mano. UI secondo i mockup approvati
([canvas](https://claude.ai/artifact/E3f42tk1YzqZzVjwDNjdWH)).

## Technical Context

**Language/Version**: TypeScript 5.x in modalità `strict`, runtime browser (ES2022); Node.js 24 LTS
solo per build e test

**Primary Dependencies**: React 19, Vite, vite-plugin-pwa (Workbox), Tailwind CSS 4, React Router
(HashRouter), Dexie.js + dexie-react-hooks, Zod, date-fns, Chart.js + react-chartjs-2, Papa Parse,
@fontsource/inter e @fontsource/space-grotesk (font self-hosted). Servizi esterni: Google Identity
Services (token model), Google Drive API v3, Google Sheets API v4. Dettagli e alternative in
[research.md](./research.md)

**Storage**: IndexedDB tramite Dexie (fonte di lavoro locale + coda di sync); Google Sheet come
replica leggibile e fonte di ripristino ([contracts/google-sheet.md](./contracts/google-sheet.md))

**Testing**: Vitest (unit dominio + integrazione con fake-indexeddb e mock di `fetch` via MSW),
Playwright (e2e su build di produzione con API Google intercettate), Testing Library per i
componenti critici

**Target Platform**: Chrome per Android (installazione PWA); compatibilità di base con browser
desktop moderni per sviluppo e consultazione

**Project Type**: Applicazione web single-page (PWA), progetto singolo senza backend

**Performance Goals**: apertura a freddo dell'app installata < 2 s (profilo mobile con
rallentamento CPU 4×, tests/e2e/performance.spec.ts); salvataggio
di una ricarica percepito come istantaneo (< 100 ms, scrittura locale); ricalcolo completo delle
statistiche < 100 ms su 2.000 ricariche

**Constraints**: inserimento disponibile senza rete (FR-012); nessun dato perso o duplicato
(FR-013); scope OAuth `drive.file`; nessun server, tracker o CDN di terze parti a runtime oltre alle
API Google; costi in centesimi interi, energia in Wh interi; interfaccia in italiano

**Scale/Scope**: 1 utente, 1 veicolo; ~150-250 ricariche/anno (≤ 2.000 in 10 anni); 6 schermate dei
mockup + Impostazioni + Import CSV

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Verifica | Esito |
|-----------|----------|-------|
| I. Semplicità e Mobile-First | Nessun backend; form di inserimento con 3 campi digitati (odometro, kWh, costo solo se variabile), canale e livello a tocco, livello precompilato. Ogni dipendenza ha una motivazione in research.md; nessuna libreria di state management (Dexie live query + stato React) | ✅ |
| II. Dati Affidabili e Sincronizzazione | Strategia decisa: coda locale (outbox) + upsert per ID univoco, idempotente; regola di conflitto deterministica (vince `updatedAt` più recente, il dispositivo è la fonte); stato di sync sempre visibile (chip in Home) | ✅ |
| III. Correttezza dei Calcoli | Modulo `src/domain/` di sole funzioni pure; algoritmi documentati in research.md e data-model.md; test con dataset calcolati a mano (esempi della spec inclusi); stime tra livelli diversi marcate e con margine; punto zero separato dalle statistiche rilevate | ✅ |
| IV. Privacy e Minimo Privilegio | Scope `drive.file`; token solo in memoria; nessun analytics; font self-hosted (niente Google Fonts a runtime); il client ID OAuth è pubblico per natura e non è un segreto; nessun dato reale nel repository: `data/` è escluso da git e le fixture sono anonime (date spostate, seriale e luoghi sostituiti) | ✅ |
| V. Testabilità | Dominio, sync e parser CSV separati dalla UI e testati in automatico; test prima/insieme al codice per calcoli e sync; CSV reale della wallbox disponibile come fixture con il seriale sostituito | ✅ |
| Vincoli: canali estendibili | Canale come entità con `tipoPrezzo`; la logica di calcolo non dipende dai nomi dei canali | ✅ |
| Flusso: branch dedicato e review | Sviluppo sul branch `001-tesla-consumi-pwa`; merge su `main` solo tramite PR con review (T083) | ✅ |

Nessuna violazione da giustificare. Nota: Google Identity Services non è open source ma è gratuito
e inevitabile per l'accesso a Google; è un vincolo esterno del brief, non una scelta del progetto.

**Re-check post Phase 1**: confermato. Il data model usa interi per energia e denaro, il contratto
del foglio è leggibile da una persona (FR-015), il protocollo di sync è idempotente (FR-013) e
l'import CSV passa da un'anteprima confermata dall'utente (FR-022).

## Project Structure

### Documentation (this feature)

```text
specs/001-tesla-consumi-pwa/
├── plan.md              # Questo file
├── research.md          # Phase 0: decisioni tecniche
├── data-model.md        # Phase 1: entità, regole, algoritmi
├── quickstart.md        # Phase 1: guida di validazione
├── contracts/
│   ├── google-sheet.md  # Struttura del foglio (interfaccia verso l'utente e il ripristino)
│   ├── sync-protocol.md # Coda, upsert idempotente, chiamate Google usate
│   ├── wallbox-csv.md   # Formato atteso e regole di abbinamento del CSV
│   ├── storico-csv.md   # File delle ricariche storiche (import iniziale)
│   └── domain-api.md    # Firme delle funzioni pure di dominio
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
index.html
vite.config.ts            # Vite + vite-plugin-pwa (manifest, service worker)
src/
├── main.tsx
├── app/                  # App shell, router (HashRouter), tema, provider
├── domain/               # SOLO funzioni pure, nessun import da data/sync/ui
│   ├── types.ts
│   ├── units.ts          # Wh, centesimi, prezzi, formattazione it-IT
│   ├── validation.ts     # regole FR-006 + schemi Zod dell'input
│   ├── intervals.ts      # intervalli a pari livello (FR-016)
│   ├── stats.ts          # medie di periodo, rapporto dei totali (FR-017, FR-019)
│   ├── estimate.ts       # stima tra livelli diversi + margine (FR-018)
│   ├── anomalies.ts      # riferimento e soglia (FR-021)
│   ├── costs.ts          # costo casa da prezzi mensili, rettifica (FR-008, FR-009)
│   ├── baseline.ts       # punto zero (FR-010, FR-011)
│   ├── seasons.ts        # mesi, stagioni, aggregazioni per grafici (FR-020)
│   ├── wallbox.ts        # parsing normalizzato e abbinamento CSV (FR-022, FR-023)
│   └── history.ts        # import delle ricariche storiche (FR-024)
├── data/
│   ├── db.ts             # schema Dexie e migrazioni
│   ├── settings.ts       # impostazioni e canali
│   ├── repositories.ts   # CRUD ricariche/prezzi/punto zero + accodamento outbox
│   ├── outbox.ts
│   └── wallboxImport.ts  # applicazione delle correzioni da CSV
├── sync/
│   ├── googleAuth.ts     # GIS token client, rinnovo silenzioso
│   ├── http.ts           # fetch con token, retry e backoff
│   ├── link.ts           # primo collegamento: cartella, foglio, schede
│   ├── driveApi.ts       # cartella e file (fetch REST)
│   ├── sheetsApi.ts      # lettura/scrittura valori (fetch REST)
│   ├── sheetMapping.ts   # entità ↔ righe del foglio
│   ├── restore.ts        # ripristino da foglio su nuovo dispositivo
│   └── syncEngine.ts     # svuotamento coda, retry con backoff, stato
└── ui/
    ├── theme/            # token colore chiaro/scuro (dai mockup), font
    ├── components/       # Card, Chip, Segmented, NumberField, BottomNav, SyncChip, …
    ├── hooks/            # useStats e altri hook di lettura
    ├── charts/           # tema e registrazione Chart.js
    └── screens/          # Onboarding, Home, NuovaRicarica, ModificaRicarica, Ricariche,
                          # Statistiche, Grafici, Impostazioni, ImportCsv, ImportStorico
public/                   # icone PWA
data/storico/             # file reali dell'utente da importare, ESCLUSI da git (.gitignore)
tests/
├── unit/                 # dominio (dataset calcolati a mano in tests/fixtures/)
├── integration/          # data + sync con fake-indexeddb e MSW
├── e2e/                  # Playwright (stub GIS in e2e/support/)
└── fixtures/             # dataset di verifica, CSV wallbox e storico anonimi
.github/workflows/        # test + deploy GitHub Pages
```

**Structure Decision**: progetto singolo frontend. Il confine `src/domain/` (puro) →
`src/data/` + `src/sync/` (I/O) → `src/ui/` (presentazione) è il punto chiave per i principi III e
V: il dominio non importa nulla dagli altri strati, ed è verificabile con una regola di lint
(`no-restricted-imports`).

## Complexity Tracking

Nessuna violazione della costituzione da giustificare.
