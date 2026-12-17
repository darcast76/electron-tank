# Tesla Consumi Constitution

## Core Principles

### I. Semplicità e Mobile-First
L'applicazione è una PWA installabile, progettata prima per smartphone Android in uso
con una mano. L'inserimento di una ricarica MUST richiedere solo: odometro, kWh, canale
(Casa / Supercharger / Electroverse), livello di carica target e costo. Ogni campo
aggiuntivo MUST essere facoltativo o precompilato. Si applica YAGNI: nessuna funzionalità,
dipendenza o astrazione senza un bisogno presente e documentato.
Motivazione: l'app viene usata a ogni ricarica; se non è immediata non verrà usata.

### II. Dati Affidabili e Sincronizzazione
Nessun dato inserito dall'utente MUST andare perso. La fonte di replica è un foglio Google
Sheet nella cartella Drive indicata dall'utente. La strategia (offline-first con coda di
sincronizzazione, oppure scrittura online diretta) MUST essere decisa in `/speckit-plan`
confrontando costo e complessità; se si sceglie offline-first, la sincronizzazione MUST
essere idempotente (nessun duplicato su retry) e i conflitti MUST avere una regola
deterministica documentata. Lo stato di sincronizzazione MUST essere visibile all'utente.
Motivazione: i dati storici hanno valore nel tempo e un duplicato o una perdita falsa le statistiche.

### III. Correttezza dei Calcoli (NON-NEGOZIABILE)
I consumi MUST essere confrontati solo tra ricariche a pari livello di carica (es. 65%→65%,
100%→100%). Un confronto tra livelli diversi è ammesso solo come stima esplicitamente
etichettata (interpolazione/media su periodo sufficientemente lungo). Le metriche
standard sono km/kWh, kWh/100 km e costo al km. Il costo del kWh domestico MUST poter essere
rettificato a fine mese con il valore reale da bolletta, con ricalcolo dei costi del mese.
Ogni formula MUST essere isolata in funzioni pure, documentata e coperta da test con casi
numerici verificati a mano. Il punto zero storico (import una tantum) MUST essere distinto
dai dati rilevati puntualmente.
Motivazione: un numero sbagliato ma plausibile è peggio di nessun numero.

### IV. Privacy e Minimo Privilegio
L'accesso a Google MUST usare OAuth con gli scope minimi necessari (accesso limitato ai
soli file creati/selezionati dall'app, non all'intero Drive). Nessun token, segreto o dato
personale MUST essere committato nel repository. Non sono ammessi tracker o analytics di
terze parti. I dati risiedono solo sul dispositivo dell'utente e nel suo Google Drive.
Motivazione: sono dati personali di un singolo utente; nessun server terzo deve vederli.

### V. Testabilità
La logica di dominio (calcoli, import CSV wallbox, parsing storico, sincronizzazione) MUST
essere separata dalla UI e testabile in modo automatico. Le funzionalità con calcoli o
sincronizzazione MUST avere test scritti prima o insieme al codice; i test MUST passare
prima di ogni merge. Gli import (CSV wallbox, storico Electroverse/Supercharger) MUST
essere validati con file di esempio reali anonimizzati.
Motivazione: la correttezza dei dati richiede regressioni rilevabili senza prove manuali.

## Vincoli Tecnici e di Dominio

- Piattaforma target: PWA con service worker e manifest, installabile su Android.
- Lingua dell'interfaccia e della documentazione: italiano; unità: km, kWh, valuta EUR.
- Canali di ricarica supportati inizialmente: Casa (wallbox), Supercharger, Electroverse;
  l'elenco MUST essere estendibile senza modificare la logica di calcolo.
- Gli import (CSV wallbox, storico) sono funzioni una tantum o occasionali e MUST rilevare
  i duplicati rispetto ai dati già presenti.
- Prestazioni: l'app MUST risultare utilizzabile su rete assente o scarsa per l'inserimento.

## Flusso di Sviluppo e Qualità

- Si segue il flusso Spec Kit: constitution → specify → (clarify) → plan → tasks →
  (analyze) → implement.
- Ogni modifica passa da un branch dedicato e da una review prima del merge su `main`.
- Le decisioni architetturali rilevanti (es. offline vs online, scelta librerie grafici)
  MUST essere registrate nel piano con alternative considerate.
- Le dipendenze nuove MUST essere giustificate; si preferisce la piattaforma web standard.

## Governance

Questa costituzione prevale sulle altre pratiche di progetto. Ogni emendamento MUST essere
documentato, con motivazione, e aggiornare versione e data. Versionamento semantico:
MAJOR per rimozioni o ridefinizioni incompatibili di principi, MINOR per nuovi principi o
estensioni sostanziali, PATCH per chiarimenti. Ogni piano (`/speckit-plan`) MUST includere
una verifica di conformità ai principi; le violazioni MUST essere giustificate esplicitamente
nella sezione di tracciamento della complessità.

**Version**: 1.0.0 | **Ratified**: 2026-12-17 | **Last Amended**: 2026-12-17
