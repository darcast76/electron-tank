# Contratto: Google Sheet "Consumi Tesla"

Interfaccia esterna verso l'utente (foglio leggibile, FR-015) e fonte di ripristino (SC-004).
Versione schema: **1**.

## Posizione

- Cartella Drive `Consumi Tesla` nella radice del Drive, creata dall'app
  (`appProperties.consumiTesla = "folder"`).
- Al suo interno lo spreadsheet `Consumi Tesla` (`appProperties.consumiTesla = "spreadsheet"`,
  `appProperties.schema = "1"`).
- Ricerca al ricollegamento: `files.list` con
  `q = "appProperties has { key='consumiTesla' and value='spreadsheet' } and trashed = false"`.
  Con lo scope `drive.file` sono visibili solo i file creati dall'app.

## Regole generali

- Riga 1 = intestazioni in italiano, bloccata; una riga per record da riga 2.
- Colonna A = `id` in tutte le schede: chiave per upsert e ripristino. L'utente non deve
  modificarla; le altre colonne sono rigenerate dall'app al primo aggiornamento del record.
- Valori scritti con `valueInputOption=RAW` in formato leggibile: numeri come numeri (non testo),
  date come `AAAA-MM-GG HH:mm` in ora locale, più la colonna ISO completa per il ripristino.
- Le modifiche manuali al foglio non vengono rilette dall'app, salvo il ripristino (assunzione
  della spec).

## Scheda `Ricariche`

| Col | Intestazione | Contenuto | Esempio |
|-----|--------------|-----------|---------|
| A | id | UUID | `3f2a…` |
| B | Data | data e ora locali | `2026-12-17 19:42` |
| C | Odometro (km) | int | `12940` |
| D | Energia (kWh) | numero, 3 decimali | `22.4` |
| E | Canale | nome del canale | `Casa` |
| F | Livello (%) | int o vuoto | `65` |
| G | Costo (€) | numero, 2 decimali | `5.82` |
| H | Prezzo (€/kWh) | numero, 4 decimali | `0.26` |
| I | Costo provvisorio | `SÌ` / `NO` | `SÌ` |
| J | Origine kWh | `manuale` / `wallbox` | `manuale` |
| K | Note | testo | |
| L | at_iso | ISO 8601 con offset | `2026-12-17T19:42:00+01:00` |
| M | canale_id | id del canale | `casa` |
| N | wallbox_sessione | chiave sessione o vuoto | |
| O | aggiornato_il | ISO 8601 | |

## Scheda `PrezziCasa`

| Col | Intestazione | Contenuto |
|-----|--------------|-----------|
| A | id | `YYYY-MM` |
| B | Mese | `dicembre 2026` |
| C | Prezzo (€/kWh) | numero, 4 decimali |
| D | Stato | `provvisorio` / `bolletta` |
| E | aggiornato_il | ISO 8601 |

## Scheda `PuntoZero`

Una sola riga dati: `id` (`baseline`), `Data`, `Odometro (km)`, una colonna `kWh <Canale>` per
canale, `kWh fuori canale`, `kWh totali`, `Spesa totale (€)`, `km/kWh storico`,
`kWh/100 km storico`, `canali_json` (mappa id → Wh per il ripristino), `aggiornato_il`.

## Scheda `Impostazioni`

Coppie chiave/valore (`id` = chiave): `schema`, `batteria_utile_wh`, `efficienza_ricarica`,
`livello_predefinito`, `prezzo_casa_standard_e4`, `soglia_anomalia_pct`, `canali_json`.
Il tema e i dati Google restano solo sul dispositivo.

## Evoluzione

Un cambio di schema incrementa `schema`; l'app aggiorna il foglio (nuove colonne in coda) al
primo sync dopo l'aggiornamento. Non si rinominano né si riordinano le colonne esistenti.
