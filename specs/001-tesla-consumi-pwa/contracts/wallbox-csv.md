# Contratto: import del CSV della wallbox

User Story 6, FR-022, FR-023. Formato definito sul file reale esportato dall'app della wallbox
(73 sessioni in circa sei mesi). Il file reale resta fuori dal repository; la fixture
anonima ha le date spostate di un numero fisso di giorni (multiplo di 7, senza cambi di ora
legale nel periodo), il numero di serie sostituito e le stesse energie e durate:
[`tests/fixtures/wallbox/rapporto-ricariche-esempio.csv`](../../../tests/fixtures/wallbox/rapporto-ricariche-esempio.csv).

## Formato del file (adapter `wallbox-garage-v1`)

- Nome tipico: `rapportoricariche_GG_MM_AAAA_hh_mm_ss.csv`.
- Codifica UTF-8 (togliere l'eventuale BOM), separatore di campo `,`, riga 1 = intestazioni.
- Righe in ordine dalla più recente alla più vecchia: il parser **non** deve contare sull'ordine.

| Colonna | Esempio | Uso |
|---------|---------|-----|
| `Inizio` | `20/03/2024 21:04:23` | **obbligatoria** → `start`; formato `dd/MM/yyyy HH:mm:ss`, ora locale senza fuso (interpretata nel fuso del dispositivo, `Europe/Rome`) |
| `Fine` | `21/03/2024 07:14:08` | **obbligatoria** → `end`, stesso formato; `end ≥ start` |
| `Nome caricatore` | `Garage` | informativa |
| `Seriale` | `SERIALE-TEST` | informativa; se in futuro ci sono più wallbox, filtro facoltativo |
| `Autenticazione` | `Avvio automatico` | ignorata |
| `Durata sessione` | `10:09:45`, `1.20:46:56` | ignorata (formato `[g.]hh:mm:ss`, ricavabile da Inizio/Fine) |
| `Tempo in carica` | `02:35:29` | ignorata |
| `Energia erogata (kWh)` | `"13,102"`, `0` | **obbligatoria** → `energyWh = round(valore × 1000)`; virgola decimale, valore tra virgolette tranne `0` |

Righe non valide (data non leggibile, `Fine` prima di `Inizio`, energia negativa o > 100 kWh,
colonne mancanti) → nell'anteprima con numero di riga e motivo, mai importate. Se le intestazioni
non corrispondono all'adapter, l'app propone la mappatura manuale delle tre colonne obbligatorie.

## Pulizia delle sessioni

Il file reale contiene casi da gestire prima dell'abbinamento:

1. **Sessioni trascurabili**: energia < 100 Wh (nel file: 5 sessioni da 0 a 17 Wh, es.
   `25/10/2023 17:29:06 → 0`). Escluse e contate come "trascurabili" nell'anteprima.
2. **Sessioni ravvicinate**: sessioni consecutive con intervallo tra `Fine` della prima e `Inizio`
   della successiva ≤ 2 ore vengono **unite in un episodio** (energia sommata, `start` della prima,
   `end` dell'ultima). Esempio dalla fixture: 29/09 17:06 (1,065), 19:01 (1,171), 19:56 (9,21) → un
   episodio da 11,446 kWh fino al 30/09 06:25.
3. **Sessioni lunghe**: possono durare più giorni (es. 14/10 09:06 → 16/10 05:53); sono sessioni
   normali e seguono le stesse regole (questa, a 1 minuto dalla precedente, viene unita).

Ordine: prima si escludono le trascurabili, poi si uniscono le ravvicinate.

## Chiave di sessione

`sessionKey = SHA-256(inizio locale "AAAA-MM-GGTHH:mm:ss" + "|" + energyWh)` troncato a 16 caratteri
esadecimali, calcolata per ogni sessione grezza; senza offset, così è uguale su dispositivi in fusi
diversi. Un episodio è già importato anche quando una ricarica (di qualsiasi tipo, quindi anche
ripristinata dal foglio) ne porta la chiave. Un episodio ha come chiave quella della sua prima sessione e registra in
`wallboxImports` le chiavi di tutte le sessioni che lo compongono. Una sessione con chiave già
presente è "già importata" e ignorata (reimportazione idempotente, FR-023).

## Abbinamento con le ricariche Casa

Le ricariche si inseriscono a mano a un orario X che può cadere durante la sessione, la mattina
dopo o più tardi nella giornata. Regola:

1. un episodio E è candidato per la ricarica Casa con orario X se
   `E.start ≤ X < start dell'episodio successivo` **e** `X − E.end ≤ 36 ore`;
2. con questa regola ogni ricarica ha al massimo un episodio candidato; un episodio può avere più
   ricariche candidate se l'utente ne ha inserite due per la stessa notte → **ambiguo**, scelta
   dell'utente;
3. una ricarica con `energySource = 'wallbox'` e la stessa chiave → "già importata";
4. un episodio senza ricarica → **non abbinato**: proposta di aggiunta (precompilati data =
   `end`, kWh, canale Casa; l'utente completa odometro e livello) oppure scarto;
5. una ricarica Casa senza episodio nel periodo coperto dal file → segnalata come "non trovata
   nel CSV" (solo informativa).

## Anteprima e conferma

L'anteprima ([WallboxMatchPreview](../data-model.md)) mostra: correzioni (`kWh manuali → kWh
wallbox`), episodi non abbinati, ambigui, uniti, trascurabili, righe non valide e già importate.
Solo le voci confermate vengono applicate, in una transazione: aggiornamento di `energyWh`,
`energySource = 'wallbox'`, `wallboxSessionKey`, record in `wallboxImports`, voci di coda per il
sync. Costi e statistiche si aggiornano da soli perché derivati.

## Casi di test dalla fixture (date della fixture)

| Caso | Atteso |
|------|--------|
| Parsing completo | 73 righe valide, 0 non valide; totale 1.386.569 Wh |
| Trascurabili | 5 sessioni escluse (02/03/2024, 25/12/2023, 10/12/2023, 25/10/2023, 13/10/2023), 48 Wh in tutto |
| Episodi | 68 sessioni utili → 64 episodi, 1.386.521 Wh |
| Unione 29/09/2023 | 3 sessioni → episodio 29/09 17:06 → 30/09 06:25, 11.446 Wh |
| Unione 30/09/2023 | 2 sessioni → episodio 30/09 14:27 → 01/10 03:36, 17.223 Wh |
| Unione con sessione di più giorni | 2 sessioni → episodio 13/10 14:27 → 16/10 05:53, 32.864 Wh |
| Non unite | 16/10 16:02 (2.972 Wh) e 16/10 22:01 (23.091 Wh), distanti 3 h 36 min |
| Ricarica inserita il 21/03/2024 alle 08:30 | candidato l'episodio 20/03 21:04, correzione a 13.102 Wh |
| Reimport dello stesso file | nessuna modifica, tutte "già importate" |
