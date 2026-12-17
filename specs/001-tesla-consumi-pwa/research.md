# Research: Registro consumi Tesla Model 3

Decisioni tecniche della Phase 0. Ogni voce: decisione, motivazione, alternative considerate.
Vincolo del brief: solo librerie open source e gratuite; nessun costo di esercizio.

## R1. Architettura: solo client, senza backend

- **Decisione**: SPA statica (PWA) che parla direttamente con le API Google dal browser.
- **Motivazione**: nessun costo né manutenzione di server; i dati non transitano da terzi
  (principio IV); per un singolo utente un backend non aggiunge valore.
- **Alternative**: backend serverless (Cloudflare Workers) per tenere un refresh token e
  sincronizzare in background. Scartato: più complessità e un luogo in più dove stanno token e
  dati, per un beneficio piccolo (vedi R5).

## R2. Stack UI e build

- **Decisione**: TypeScript strict, React 19, Vite, Tailwind CSS 4, React Router con HashRouter.
- **Motivazione**: ecosistema più diffuso (affidabile anche per il codice generato con l'AI);
  Vite è lo standard per SPA; Tailwind rende veloce replicare i token dei mockup; HashRouter
  funziona su hosting statico senza regole di rewrite (GitHub Pages).
- **Alternative**: Svelte/SvelteKit (bundle più piccolo, ecosistema minore); Preact (compatibile
  ma con attriti su alcune librerie); routing a stato interno (meno codice ma niente deep link né
  tasto indietro di Android).

## R3. PWA e funzionamento offline

- **Decisione**: vite-plugin-pwa con Workbox, strategia `generateSW`, precache di tutto l'app
  shell, `registerType: 'prompt'` per mostrare "Nuova versione disponibile". Manifest con
  `display: standalone`, icone 192/512 e maskable, `theme_color` per tema chiaro/scuro.
- **Motivazione**: installabilità su Android e apertura offline (necessaria per FR-012); l'aggiornamento
  su richiesta evita di cambiare versione mentre l'utente sta inserendo.
- **Alternative**: service worker scritto a mano (più rischi, nessun vantaggio).
- **Nota**: anche se la spec consente di richiedere la rete per la consultazione, con la cache
  locale completa (R4) elenco, statistiche e grafici funzionano offline senza costi aggiuntivi.

## R4. Archiviazione locale

- **Decisione**: Dexie.js su IndexedDB come fonte di lavoro dell'app: tabelle `charges`,
  `homePrices`, `baseline`, `settings`, `outbox`, `wallboxImports`. Lettura reattiva con
  `useLiveQuery` di dexie-react-hooks; nessuno store globale aggiuntivo.
- **Motivazione**: transazioni atomiche (ricarica + voce della coda nella stessa transazione =
  nessuna perdita, FR-013); query reattive semplici; ottimo supporto ai test con fake-indexeddb.
- **Alternative**: localStorage (sincrono, senza transazioni, limiti di spazio); idb (più basso
  livello); RxDB/PouchDB (sync integrata ma pensata per CouchDB, troppo pesante).
- **Persistenza**: richiesta di `navigator.storage.persist()` al primo avvio per ridurre il rischio
  che Android liberi lo spazio; il foglio resta comunque la copia di ripristino.

## R5. Autenticazione Google

- **Decisione**: Google Identity Services, *token model* (`google.accounts.oauth2.initTokenClient`),
  scope unico `https://www.googleapis.com/auth/drive.file`. Token di accesso solo in memoria;
  rinnovo con `requestAccessToken({ prompt: '' })` quando scade (~1 h) o riceve 401.
- **Motivazione**: è l'unico flusso supportato da Google per app solo browser; `drive.file` dà
  accesso solo ai file creati o aperti dall'app (anche da altri dispositivi con lo stesso account),
  è uno scope non sensibile e non richiede la verifica dell'app da parte di Google.
- **Limiti accettati**: niente refresh token, quindi niente sync con l'app chiusa. La coda si svuota
  all'apertura dell'app, al ritorno della rete (`online`), quando l'app torna in primo piano
  (`visibilitychange`) e dopo ogni salvataggio. Il rinnovo può raramente chiedere un tocco
  all'utente: l'app mostra "Riconnetti Google" nel chip di sync, senza bloccare l'inserimento.
- **Alternative**: scope `drive` o `spreadsheets` (accesso a tutto il Drive o a tutti i fogli:
  contrario al principio IV); Google Picker per scegliere una cartella esistente (scartato per la
  prima versione: l'app crea la cartella, più semplice e coerente con `drive.file`).
- **Licenza**: la libreria GIS è gratuita ma non open source; è un vincolo esterno inevitabile.
  Viene caricata solo al momento del collegamento/rinnovo, da `accounts.google.com`.
- **Configurazione**: progetto Google Cloud gratuito, schermata di consenso "Esterno" in stato di
  test o pubblicata (scope non sensibile), client OAuth "Applicazione web" con origini JavaScript
  autorizzate: URL di produzione e `http://localhost:5173`. Il client ID va in
  `VITE_GOOGLE_CLIENT_ID` (non è un segreto, ma resta fuori dal repository per comodità).

## R6. Chiamate alle API Google

- **Decisione**: `fetch` diretto verso Drive API v3 e Sheets API v4, con un piccolo wrapper che
  aggiunge il token, gestisce 401 (rinnovo + un nuovo tentativo) e 429/5xx (backoff esponenziale
  con jitter, massimo 5 tentativi per ciclo).
- **Motivazione**: evita `gapi` (pesante, legacy, non necessario); poche chiamate, tutte documentate
  in [contracts/sync-protocol.md](./contracts/sync-protocol.md); facilmente simulabili con MSW nei test.
- **Quote**: le quote gratuite di Sheets (centinaia di richieste al minuto per utente) superano di
  ordini di grandezza l'uso previsto (pochi cicli di sync al giorno).

## R7. Strategia di sincronizzazione e idempotenza

- **Decisione**: il dispositivo è la fonte di verità; il foglio è una replica. Ogni modifica locale
  scrive nella stessa transazione la voce della coda `outbox` `{entity, entityId, op, updatedAt}`
  (con fusione delle voci successive sulla stessa entità). Il ciclo di sync legge la colonna `id`
  di ogni scheda, costruisce la mappa `id → riga`, poi: aggiorna le righe esistenti
  (`values:batchUpdate`), aggiunge le nuove (`values:append`), elimina le righe cancellate
  (`batchUpdate` con `deleteDimension`, dalla riga più in basso). Una voce esce dalla coda solo dopo
  la conferma di Google.
- **Motivazione**: un nuovo tentativo dopo un errore di rete ritrova l'ID già presente e aggiorna
  invece di duplicare (FR-013, SC-003). La rilettura degli ID a ogni ciclo rende l'algoritmo
  robusto anche se l'utente riordina o filtra le righe nel foglio.
- **Conflitti**: utente singolo, quasi sempre un solo dispositivo. Regola deterministica: in sync
  vince sempre lo stato locale; nel ripristino (nuovo dispositivo, DB vuoto) vince il foglio. Se il
  DB locale non è vuoto e il foglio contiene ID sconosciuti (secondo dispositivo), l'app li importa
  e, per ID presenti in entrambi, tiene la versione con `aggiornatoIl` più recente.
- **Alternative**: scrittura online diretta senza coda (scartata nella clarification Q1); soft
  delete con colonna "eliminata" (più semplice ma sporca il foglio leggibile).

## R8. Rappresentazione numerica

- **Decisione**: energia in **Wh interi** (22,4 kWh → 22400), denaro in **centesimi interi**,
  prezzi al kWh in **decimillesimi di euro interi** (0,2634 €/kWh → 2634), odometro in km interi,
  livello in % intero o `null` ("sconosciuto"). Arrotondamento solo in visualizzazione, con
  `Intl.NumberFormat('it-IT')`. Costo casa = `round(Wh × prezzo_e4 / 100000)` centesimi.
- **Motivazione**: niente errori di virgola mobile su somme e confronti (principio III); i test
  possono verificare uguaglianze esatte.

## R9. Algoritmi di consumo

- **Intervallo valido (FR-016)**: ricariche ordinate per (odometro, data/ora). Per ogni ricarica A
  con livello noto L, l'intervallo termina alla prima ricarica successiva B con lo stesso livello
  L. Energia = somma dei Wh delle ricariche successive ad A fino a B inclusa; km = odometro(B) −
  odometro(A). Intervalli con km = 0 sono esclusi dalle medie.
- **Media di periodo (FR-017)**: dato il filtro di livello, si prendono gli intervalli che
  **terminano** nel periodo; media = Σkm / ΣWh (rapporto dei totali). Filtro "Tutti": un unico
  intervallo esteso dalla prima all'ultima ricarica del periodo con lo stesso livello (il livello
  più frequente del periodo), così non si conta due volte l'energia degli intervalli sovrapposti.
- **Stima tra livelli diversi (FR-018)**: per estremi A (livello La) e B (livello Lb):
  `E_guida = ΣWh − (Lb − La)/100 × C / η`, con C = capacità utile (default 75 kWh, Model 3 Long Range) e η = efficienza
  di ricarica (default 0,90, configurabile). Margine = `(2 × 1% × C + 5% × |Lb − La|/100 × C) / η`,
  cioè ±1 punto di lettura del livello a ciascun estremo e ±5% sulla capacità. La stima si mostra
  solo se `margine / E_guida < 10%`, etichettata "stima ±X%".
- **Anomalia (FR-021)**: riferimento = rapporto dei totali degli intervalli dello stesso mese
  dell'anno precedente, se coprono almeno 300 km; altrimenti degli intervalli terminati nei 90
  giorni precedenti l'intervallo (almeno 300 km); altrimenti nessun giudizio. Anomalo se
  kWh/100 km > riferimento × (1 + soglia), soglia default 15%.
- **Attribuzione mensile e stagionale (FR-020)**: un intervallo appartiene al mese della ricarica
  finale. Stagioni meteorologiche (dic-feb, mar-mag, giu-ago, set-nov); dicembre conta per
  l'inverno dell'anno successivo.

## R10. Costi e rettifica del prezzo domestico

- **Decisione**: il costo delle ricariche Casa non è salvato ma **derivato** dal prezzo del mese
  (`homePrices`); se il mese non ha un prezzo, si usa l'ultimo prezzo noto precedente come
  provvisorio, altrimenti il prezzo standard delle impostazioni. La rettifica salva il prezzo del
  mese con stato `bolletta` e accoda l'upsert di tutte le ricariche Casa di quel mese, così il
  foglio riporta i costi aggiornati.
- **Motivazione**: una sola fonte per il prezzo, nessun costo "stantio" da ricalcolare (FR-009).
- **Canali a prezzo variabile**: costo totale inserito dall'utente, salvato in centesimi; €/kWh
  derivato.

## R11. CSV della wallbox

- **Decisione**: Papa Parse con intestazioni e un *adapter* (`wallbox-garage-v1`) definito sul
  file reale: colonne `Inizio`, `Fine`, `Energia erogata (kWh)`, date `dd/MM/yyyy HH:mm:ss` in ora
  locale, virgola decimale. Pulizia: esclusione delle sessioni < 100 Wh e unione delle sessioni a
  ≤ 2 ore di distanza in un episodio. Abbinamento: la ricarica Casa inserita all'orario X va
  all'episodio con `start ≤ X <` inizio dell'episodio successivo ed entro 36 ore dalla fine; casi
  ambigui → scelta dell'utente. Chiave di sessione = hash di (inizio, Wh) per l'idempotenza
  (FR-023). Dettagli e casi di test in [contracts/wallbox-csv.md](./contracts/wallbox-csv.md).
- **Motivazione**: il file reale mostra micro-sessioni da 0-17 Wh (cavo collegato senza carica),
  ricariche spezzate in più sessioni la stessa sera e sessioni di più giorni; senza pulizia
  l'abbinamento produrrebbe falsi "non abbinati".
- **Alternative**: abbinamento per data di calendario (fallisce con le sessioni notturne che
  finiscono il giorno dopo); finestra fissa di ±12 ore (ambigua con ricariche a giorni alterni).

## R12. Grafici

- **Decisione**: Chart.js con react-chartjs-2, registrando solo i controller usati (line, bar);
  colori presi dai token del tema corrente.
- **Motivazione**: leggero, MIT, copre linee, barre impilate e confronti anno su anno.
- **Alternative**: Apache ECharts (più ricco ma molto più pesante); Recharts (SVG, più lento su
  mobile con molti punti); uPlot (velocissimo ma solo serie temporali).

## R13. Tema, font e design

- **Decisione**: token CSS (variabili) per tema chiaro e scuro presi dai mockup (accento lime
  `#C8F135`, fondo `#F3F4EF` / `#0A0C0A`, colori dei canali); Tailwind con variante `dark` basata
  su classe; impostazione Sistema / Chiaro / Scuro (default Sistema). Font Space Grotesk (titoli e
  numeri) e Inter (testo) via @fontsource, inclusi nel bundle.
- **Motivazione**: font disponibili offline e nessuna richiesta a Google Fonts (privacy).

## R14. Validazione input

- **Decisione**: Zod per gli schemi di input (form, righe del foglio nel ripristino, righe del CSV);
  le regole di coerenza (odometro monotono, valori fuori scala) sono funzioni pure in
  `domain/validation.ts`. Avvisi con conferma: kWh > capacità utile, salto > 2.000 km, odometro
  uguale al precedente.

## R15. Test

- **Decisione**: Vitest per unit (dominio, con dataset di verifica in `tests/fixtures/` calcolati
  a mano, inclusi gli esempi numerici della spec) e integrazione (Dexie con fake-indexeddb, API
  Google simulate con MSW: errori di rete, 401, 429, risposte duplicate); Playwright per gli e2e su
  `vite preview` con le richieste a Google intercettate e GIS sostituito da uno stub.
- **Soglia**: copertura ≥ 90% delle righe in `src/domain/` e `src/sync/`.

## R16. Hosting e rilascio

- **Decisione**: GitHub Pages con workflow GitHub Actions (lint, test, build, deploy su push in
  `main`). In alternativa Cloudflare Pages, equivalente.
- **Motivazione**: gratuito, HTTPS incluso (necessario per PWA e OAuth), nessun server da gestire.

## Dipendenze runtime (tutte open source, gratuite)

| Pacchetto | Licenza | Uso |
|-----------|---------|-----|
| react, react-dom | MIT | UI |
| react-router | MIT | navigazione |
| dexie, dexie-react-hooks | Apache-2.0 | DB locale e query reattive |
| zod | MIT | validazione |
| date-fns | MIT | date, mesi, stagioni |
| chart.js, react-chartjs-2 | MIT | grafici |
| papaparse | MIT | CSV wallbox |
| @fontsource/inter, @fontsource/space-grotesk | OFL-1.1 | font self-hosted |

Sviluppo: typescript, vite, vite-plugin-pwa, tailwindcss, vitest, fake-indexeddb, msw,
@testing-library/react, playwright, eslint, prettier (tutte MIT/Apache-2.0).
