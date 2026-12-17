# Feature Specification: Registro consumi Tesla Model 3

**Feature Branch**: `001-tesla-consumi-pwa`

**Created**: 2026-12-17

**Status**: Draft

**Input**: User description: "PWA installabile (Android) per registrare e analizzare i consumi di una
Tesla Model 3. Dati replicati su Google Sheet in una cartella Drive scelta dall'utente; a ogni
ricarica si inseriscono odometro, kWh, canale (casa, Supercharger, Electroverse), livello di carica
e costo; punto zero dallo storico; statistiche a parità di livello di carica; grafici nel tempo e
per stagione, anomalie e spesa." (brief completo: trascrizione audio del 17 dicembre)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Registrare una ricarica (Priority: P1)

Dopo aver ricaricato l'auto, l'utente apre l'app dal telefono e inserisce in pochi secondi:
odometro attuale, kWh caricati, canale (Casa, Supercharger, Electroverse), livello di carica
raggiunto (precompilato al 65%) e, per i canali a pagamento variabile, il costo totale. Per le
ricariche di casa il costo è calcolato in automatico con il prezzo del kWh domestico corrente.
La ricarica viene salvata e replicata nel foglio Google Sheet della cartella Drive scelta.

**Why this priority**: senza la registrazione delle ricariche non esistono dati né statistiche;
da sola sostituisce già un foglio tenuto a mano.

**Independent Test**: si inseriscono tre ricariche di canali diversi e si verifica che compaiano
nell'elenco dell'app e come righe nel foglio Google Sheet con i valori corretti.

**Acceptance Scenarios**:

1. **Given** l'utente ha collegato l'account Google e scelto la cartella, **When** inserisce
   odometro 12.700, 18,4 kWh, canale Casa, livello 65%, **Then** la ricarica è salvata con data e
   ora correnti, costo calcolato con il prezzo domestico vigente e compare nel foglio.
2. **Given** l'utente inserisce una ricarica Supercharger, **When** indica 32 kWh e 17,60 €,
   **Then** la ricarica è salvata con quel costo e un costo al kWh di 0,55 €.
3. **Given** l'ultima ricarica ha odometro 12.700, **When** l'utente inserisce un odometro
   inferiore, **Then** l'app segnala l'errore e non salva finché non viene corretto.
4. **Given** una ricarica salvata per errore, **When** l'utente la modifica o la elimina,
   **Then** la modifica si riflette nell'elenco, nelle statistiche e nel foglio.

---

### User Story 2 - Statistiche di consumo a parità di carica (Priority: P1)

L'utente consulta il consumo medio dell'auto. L'app calcola il consumo su ogni intervallo
compreso tra due ricariche allo stesso livello (es. 65%→65%): km percorsi = differenza di odometro,
energia = somma dei kWh caricati dopo la prima ricarica fino alla seconda inclusa. Mostra km/kWh,
kWh/100 km e costo al km, per singolo intervallo e come media su periodi scelti (ultimo mese,
ultimi 3 mesi, anno, dall'inizio). Quando i livelli differiscono, su periodi lunghi l'app mostra
una stima etichettata come tale, con l'indicazione dell'incertezza.

**Why this priority**: è lo scopo principale dell'app dichiarato nel brief.

**Independent Test**: si carica un insieme di ricariche di esempio con valori calcolati a mano e
si verifica che le metriche mostrate coincidano (al centesimo) con quelle attese.

**Acceptance Scenarios**:

1. **Given** ricarica A a 65% con odometro 10.000 e ricarica B a 65% con odometro 10.150 e 22,5 kWh,
   **When** l'utente apre le statistiche, **Then** l'intervallo A→B mostra 150 km, 22,5 kWh,
   6,67 km/kWh, 15,0 kWh/100 km.
2. **Given** tra due ricariche al 65% c'è una ricarica intermedia al 100%, **When** si calcola
   l'intervallo 65%→65%, **Then** l'energia include i kWh di tutte le ricariche dell'intervallo e
   l'intervallo è considerato valido.
3. **Given** un periodo in cui i livelli di inizio e fine differiscono, **When** l'utente chiede
   la media del periodo, **Then** il valore è marcato come "stima" e mostra il margine di errore
   dovuto alla differenza di livello.
4. **Given** il prezzo domestico di un mese è rettificato, **When** l'utente riapre le statistiche,
   **Then** il costo al km degli intervalli di quel mese è ricalcolato.

---

### User Story 3 - Primo avvio e punto zero storico (Priority: P2)

Al primo avvio l'utente collega il proprio account Google, autorizza l'app a creare (o ritrovare) la
cartella Drive "Consumi Tesla" in cui scriverà il foglio, imposta il prezzo standard del kWh domestico e la capacità
utile della batteria, e inserisce un "punto zero": odometro attuale (circa 12.600 km), kWh totali
caricati dall'acquisto per ciascun canale, kWh stimati fuori canale (50-60 kWh), costo totale noto
e data. Il punto zero fornisce il consumo medio storico aggregato e la base per i totali.

**Why this priority**: dà subito un riferimento storico; l'app resta comunque utile senza.

**Independent Test**: dopo il primo avvio con punto zero, l'app mostra il consumo medio storico
(km totali / kWh totali) e i totali di spesa, e il foglio contiene i dati del punto zero.

**Acceptance Scenarios**:

1. **Given** un'installazione nuova, **When** l'utente completa la configurazione, **Then** l'app
   crea nella cartella scelta un foglio con la struttura dei dati e lo conferma all'utente.
2. **Given** punto zero di 12.600 km e 2.050 kWh totali, **When** l'utente apre le statistiche,
   **Then** vede un consumo storico di 6,15 km/kWh distinto dalle statistiche rilevate.
3. **Given** il foglio esiste già nella cartella (reinstallazione o nuovo telefono), **When**
   l'utente collega lo stesso account e la stessa cartella, **Then** l'app recupera i dati
   esistenti invece di crearne di nuovi.

---

### User Story 4 - Rettifica mensile del costo domestico (Priority: P2)

A fine mese, ricevuta la bolletta, l'utente inserisce il costo medio reale del kWh di quel mese.
Tutte le ricariche di casa del mese vengono ricalcolate con quel prezzo; il prezzo diventa anche
quello predefinito per le ricariche di casa successive fino alla prossima rettifica.

**Why this priority**: rende accurata la spesa, ma la registrazione funziona anche senza.

**Independent Test**: si inseriscono ricariche di casa in un mese, si rettifica il prezzo e si
verifica che costi del mese, totali e costo al km cambino coerentemente.

**Acceptance Scenarios**:

1. **Given** 10 ricariche di casa a novembre al prezzo provvisorio di 0,25 €/kWh, **When** l'utente
   imposta il prezzo reale di novembre a 0,28 €/kWh, **Then** i costi delle 10 ricariche sono
   ricalcolati a 0,28 €/kWh e la rettifica è indicata come "da bolletta".
2. **Given** il mese è stato rettificato, **When** l'utente inserisce una ricarica di casa nel mese
   successivo, **Then** il prezzo proposto è 0,28 €/kWh, marcato come provvisorio.

---

### User Story 5 - Grafici e anomalie (Priority: P3)

L'utente visualizza grafici di: consumo (kWh/100 km) nel tempo per intervallo valido; consumo
medio per mese e per stagione con confronto tra anni; spesa mensile per canale e costo al km.
L'app evidenzia gli intervalli o i mesi con consumo anomalo rispetto al riferimento.

**Why this priority**: valore di monitoraggio nel tempo, utile solo dopo aver accumulato dati.

**Independent Test**: con un dataset di esempio di 6 mesi, i grafici mostrano i valori attesi per
ogni mese e l'intervallo con consumo volutamente alto viene evidenziato come anomalo.

**Acceptance Scenarios**:

1. **Given** almeno due mesi di dati, **When** l'utente apre i grafici, **Then** vede l'andamento
   mensile di kWh/100 km e della spesa, con i canali distinguibili.
2. **Given** un intervallo con consumo superiore di oltre il 15% alla media dello stesso mese
   dell'anno precedente (o, in assenza, alla media mobile degli ultimi 90 giorni), **When** l'utente
   apre i grafici, **Then** l'intervallo è evidenziato come anomalo.

---

### User Story 6 - Riconciliazione con il CSV della wallbox (Priority: P3)

L'utente inserisce a mano i kWh delle ricariche di casa letti dalla colonnina (valore
approssimato). Di tanto in tanto esporta dall'app della wallbox il CSV con tutte le ricariche e lo
importa: l'app abbina ogni sessione del CSV alla ricarica di casa corrispondente per data e
sostituisce i kWh inseriti a mano con quelli precisi, ricalcolando costi e statistiche. Le sessioni
del CSV senza una ricarica corrispondente vengono proposte per l'aggiunta (l'utente completa
odometro e livello, oppure le scarta).

**Why this priority**: migliora la precisione dei kWh di casa, ma la registrazione manuale funziona
già da sola; il formato del file va analizzato su un esempio reale.

**Independent Test**: con un CSV di esempio anonimizzato e un insieme di ricariche di casa inserite
a mano, l'import corregge i kWh delle ricariche abbinate, segnala le sessioni non abbinate e,
se ripetuto, non modifica nulla.

**Acceptance Scenarios**:

1. **Given** una ricarica di casa del 3 novembre inserita con 18 kWh, **When** l'utente importa un
   CSV con una sessione del 3 novembre da 18,63 kWh, **Then** l'anteprima mostra la correzione
   18 → 18,63 kWh e, alla conferma, kWh, costo e statistiche vengono aggiornati.
2. **Given** il CSV contiene una sessione senza ricarica corrispondente, **When** l'utente importa,
   **Then** l'app la propone come ricarica da completare o scartare.
3. **Given** un CSV già importato, **When** l'utente lo reimporta, **Then** nessuna ricarica viene
   duplicata o modificata.
4. **Given** due sessioni del CSV nello stesso giorno o abbinamento ambiguo, **When** l'utente
   importa, **Then** l'app chiede all'utente quale abbinamento applicare.
5. **Given** il CSV contiene sessioni quasi vuote (< 0,1 kWh) e una ricarica spezzata in più
   sessioni a breve distanza, **When** l'utente importa, **Then** le sessioni quasi vuote sono
   ignorate e quelle ravvicinate sono trattate come un'unica ricarica.

---

### Edge Cases

- Ricarica interrotta prima del livello voluto: l'utente indica il livello effettivamente
  raggiunto; se non lo conosce, la ricarica conta per l'energia ma non chiude un intervallo.
- Odometro uguale a quello precedente (ricarica senza spostamenti): ammesso, segnalato come avviso.
- Valori fuori scala (es. kWh oltre la capacità della batteria, oltre 2.000 km da una ricarica):
  avviso con richiesta di conferma prima del salvataggio.
- Inserimento di una ricarica con data passata (dimenticata): gli intervalli e le statistiche
  vengono ricalcolati nell'ordine corretto di data e odometro.
- Connessione assente durante l'inserimento: comportamento definito in FR-012.
- Permesso Google revocato o cartella eliminata/spostata: l'app lo segnala e guida al ricollegamento
  senza perdere i dati non ancora replicati.
- Il foglio viene modificato a mano dall'utente: vedi Assumptions.
- Meno di due ricariche allo stesso livello: le statistiche indicano che servono più dati invece di
  mostrare valori.
- Mese con ricariche di casa ma senza rettifica: i costi restano provvisori e sono marcati tali.

## Requirements *(mandatory)*

### Functional Requirements

**Configurazione e account**

- **FR-001**: L'app MUST essere installabile sulla schermata home di un telefono Android e aprirsi
  a schermo intero come un'app.
- **FR-002**: L'app MUST chiedere il collegamento di un account Google e l'autorizzazione ad
  accedere solo ai file creati o scelti dall'app, non all'intero Drive.
- **FR-003**: L'app MUST creare nel Drive dell'utente la cartella "Consumi Tesla" con un foglio
  Google Sheet dei dati, oppure ritrovare e riutilizzare quelli creati in precedenza dall'app
  (anche da un altro dispositivo). La scelta di una cartella esistente è fuori ambito.
- **FR-004**: L'utente MUST poter impostare: prezzo standard del kWh domestico, capacità utile della
  batteria (default 75 kWh), livello di carica predefinito (default 65%), elenco dei canali.

**Registrazione ricariche**

- **FR-005**: L'utente MUST poter registrare una ricarica con: data e ora (default: ora), odometro
  (km), kWh caricati, canale, livello di carica raggiunto (%, oppure "sconosciuto"), costo totale
  (obbligatorio per canali a prezzo variabile, calcolato per Casa), note facoltative.
- **FR-006**: L'app MUST rifiutare un odometro inferiore a quello di una ricarica precedente in data
  o superiore a quello di una successiva, e MUST chiedere conferma per i valori fuori scala.
- **FR-007**: L'utente MUST poter consultare, modificare ed eliminare le ricariche; ogni modifica
  MUST riflettersi su statistiche e foglio.
- **FR-008**: Per le ricariche di casa il costo MUST essere calcolato come kWh × prezzo domestico
  del mese; finché il mese non è rettificato il costo MUST essere marcato come provvisorio.
- **FR-009**: L'utente MUST poter inserire il prezzo reale del kWh domestico di un mese; l'app MUST
  ricalcolare i costi di tutte le ricariche di casa di quel mese e usarlo come prezzo proposto per
  i mesi successivi.

**Punto zero**

- **FR-010**: L'utente MUST poter inserire una sola volta (con possibilità di correzione) un punto
  zero con: data, odometro, kWh totali per canale, kWh fuori canale, spesa totale nota. Se esistono
  ricariche storiche (FR-024), kWh e spesa per canale MUST essere precompilati come loro somma.
- **FR-011**: Il punto zero MUST essere usato per i totali e per un consumo medio storico mostrato
  separatamente dalle statistiche rilevate, e MUST essere riconoscibile anche nel foglio.

**Dati e sincronizzazione**

- **FR-012**: Senza connessione l'utente MUST poter inserire nuove ricariche: vengono salvate sul
  telefono in una coda e inviate automaticamente al foglio appena torna la rete, senza azioni
  dell'utente. Consultazione, modifica, statistiche e grafici possono richiedere la connessione;
  in sua assenza l'app MUST indicarlo chiaramente invece di mostrare dati incompleti.
- **FR-013**: Nessuna ricarica confermata dall'utente MUST andare persa o essere duplicata nel
  foglio, anche in caso di errori di rete e nuovi tentativi.
- **FR-014**: L'app MUST mostrare lo stato di allineamento con il foglio (allineato, in attesa,
  errore) e l'ora dell'ultima replica riuscita.
- **FR-015**: Il foglio MUST contenere tutte le ricariche, il punto zero e i prezzi domestici mensili
  in forma leggibile da una persona (una riga per ricarica, intestazioni in italiano).

**Statistiche**

- **FR-016**: L'app MUST individuare gli intervalli validi tra una ricarica e la successiva ricarica
  allo stesso livello di carica (le ricariche intermedie a livelli diversi sono incluse) e calcolare per ciascuno: km, kWh (somma dei kWh caricati dopo la ricarica
  iniziale fino a quella finale inclusa), km/kWh, kWh/100 km, costo totale e costo al km.
- **FR-017**: L'app MUST calcolare medie su periodi (ultimi 30 giorni, ultimi 90 giorni, anno
  solare, dall'inizio, intervallo di date personalizzato) aggregando gli intervalli validi come
  rapporto dei totali (km totali / kWh totali), non come media delle medie.
- **FR-018**: Per periodi i cui estremi hanno livelli diversi, l'app MUST fornire una stima
  marcata come tale, correggendo l'energia della differenza di livello × capacità utile, e
  mostrare il margine di errore; la stima MUST essere mostrata solo se il margine è inferiore al
  10% del valore.
- **FR-019**: L'app MUST mostrare la spesa totale e per canale per mese e per periodo, e il costo
  medio al kWh per canale. Per il periodo scelto MUST mostrare come dati aggregati il consumo in
  kWh/100 km, il costo medio al km, i kWh totali caricati e il costo medio al kWh (spesa totale /
  kWh caricati, ricariche storiche incluse), e un grafico a torta della ripartizione per canale,
  in kWh o in euro.

**Grafici e anomalie**

- **FR-020**: L'app MUST mostrare grafici di: kWh/100 km per intervallo nel tempo; media mensile e
  per stagione con confronto tra anni; spesa mensile per canale; costo al km nel tempo.
- **FR-021**: L'app MUST evidenziare come anomali gli intervalli con kWh/100 km superiore di oltre
  il 15% al riferimento (media dello stesso mese dell'anno precedente, o in assenza media degli
  intervalli validi degli ultimi 90 giorni); la soglia MUST essere configurabile. Il riferimento vale solo se copre almeno 300 km; in
  mancanza di dati sufficienti l'intervallo non viene giudicato.

**Import**

- **FR-022**: L'utente MUST poter importare il CSV esportato dall'app della wallbox; l'app MUST
  abbinare le sessioni alle ricariche di casa per data/ora, mostrare un'anteprima delle correzioni
  di kWh, delle sessioni non abbinate e delle righe non valide, e applicare solo ciò che l'utente
  conferma.
- **FR-023**: Una ricarica i cui kWh sono stati corretti da CSV MUST essere marcata come tale
  (origine "wallbox") e la reimportazione dello stesso file MUST essere idempotente.
- **FR-024**: L'utente MUST poter caricare una tantum le **ricariche storiche** precedenti al punto
  zero: data, canale, kWh, costo e note, senza odometro né livello. Fonti: file nel formato storico
  dell'app ([contracts/storico-csv.md](./contracts/storico-csv.md)) per Electroverse, CSV della wallbox
  per Casa, inserimento manuale in modalità "storico" per Supercharger. Le ricariche storiche contano
  per totali, spesa e grafici di energia e spesa, ma non per gli intervalli di consumo; l'import
  mostra un'anteprima ed è idempotente.

### Key Entities

- **Ricarica**: evento di ricarica. Data/ora, odometro, kWh, canale, livello raggiunto, costo,
  costo provvisorio sì/no, origine dei kWh (manuale, wallbox, import), tipo (rilevata oppure
  storica senza odometro né livello), note, identificativo univoco.
- **Canale**: luogo/fornitore della ricarica (Casa, Supercharger, Electroverse, estendibile). Tipo
  di prezzo: domestico mensile oppure variabile per ricarica.
- **Prezzo domestico mensile**: mese, prezzo €/kWh, stato (provvisorio o da bolletta).
- **Punto zero**: baseline storica aggregata. Data, odometro, kWh per canale, kWh fuori canale,
  spesa totale.
- **Intervallo di consumo**: valore derivato tra due ricariche allo stesso livello. Ricariche di
  inizio e fine, km, kWh, costo, metriche, flag anomalia.
- **Impostazioni**: account e cartella collegati, capacità batteria, livello predefinito, soglia
  anomalie, prezzo domestico standard.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: L'utente registra una ricarica di casa in meno di 20 secondi dall'apertura dell'app,
  usando al massimo 3 campi da digitare.
- **SC-002**: Su un dataset di verifica calcolato a mano, il 100% delle metriche di consumo e costo
  coincide con i valori attesi arrotondati al centesimo.
- **SC-003**: Il 100% delle ricariche confermate è presente nel foglio Google Sheet, senza duplicati,
  entro 1 minuto dall'apertura (o dal ritorno in primo piano) dell'app con connessione disponibile.
- **SC-004**: Dopo la reinstallazione dell'app, ricollegando lo stesso account e cartella, l'utente
  ritrova il 100% dei dati in meno di 2 minuti.
- **SC-005**: Dopo 3 mesi di uso, l'utente può rispondere a "quanto consumo in media e quanto spendo
  al km questo mese rispetto al mese scorso" con non più di 2 tocchi.
- **SC-006**: Un intervallo con consumo superiore del 20% al riferimento viene sempre evidenziato.

## Assumptions

- Utente unico (il proprietario) e un'unica auto; nessuna condivisione o multi-veicolo.
- I kWh inseriti sono quelli erogati dalla colonnina/app (energia "alla presa", perdite incluse);
  i consumi calcolati sono quindi consumi alla presa, non quelli mostrati dal computer di bordo.
- Il "livello di carica" è il livello raggiunto al termine della ricarica; il metodo a parità di
  livello presuppone che l'auto lo raggiunga effettivamente.
- Il foglio Google Sheet è una replica leggibile e di backup; le modifiche manuali al foglio non sono
  ricaricate automaticamente nell'app, salvo il recupero completo dopo una reinstallazione.
- Capacità utile della batteria configurabile (default 75 kWh, Model 3 Long Range 2026); serve solo per le
  stime tra livelli diversi.
- Stagioni meteorologiche: inverno dic-feb, primavera mar-mag, estate giu-ago, autunno set-nov.
- Valuta EUR, unità km e kWh, interfaccia in italiano.
- Prezzi delle ricariche di Supercharger ed Electroverse inseriti dall'utente come costo totale;
  nessuna integrazione diretta con le app Tesla, Electroverse o della wallbox.
- Il CSV della wallbox (esempio reale ricevuto il 2026-12-17) contiene per ogni sessione inizio,
  fine ed energia erogata; include micro-sessioni senza energia e ricariche spezzate in più
  sessioni, che l'import deve ripulire prima dell'abbinamento.
- Storico Electroverse (8 ricariche dal 30/06 al 09/09/2026) trascritto dagli screenshot dell'app in
  un file locale non versionato (`data/storico/electroverse.csv`); i costi sono quelli pagati,
  crediti già scalati. I test usano solo copie anonime in `tests/fixtures/`.

## Clarifications

### Session 2026-12-17

- Q: Comportamento senza connessione? → A: coda di inserimento offline con invio automatico al
  ritorno della rete; il resto può richiedere connessione (FR-012).
- Q: Ruolo del CSV della wallbox? → A: import occasionale di riconciliazione che corregge i kWh
  delle ricariche di casa inserite a mano (User Story 6, FR-022, FR-023).
- Q: Import storico dettagliato Supercharger/Electroverse? → A: ~~dopo la prima versione~~
  rivisto: import iniziale una tantum delle ricariche storiche senza odometro (Electroverse da
  file, Casa dal CSV della wallbox, Supercharger a mano), con punto zero precompilato (FR-024,
  FR-010).
- Q: Versione dell'auto? → A: Model 3 Long Range 2026, capacità utile default 75 kWh.
- Q: Credito Electroverse del 02/09 (+2,68 €)? → A: già scalato dal costo della ricarica del 07/09
  (3,48 €); non si registra a parte.
