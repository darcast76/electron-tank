# Contratto: file delle ricariche storiche

FR-024. Formato proprio dell'app per caricare una tantum le ricariche precedenti al punto zero,
senza odometro né livello. Pensato per essere scritto a mano o con un foglio di calcolo.

## Formato

- Codifica UTF-8, separatore `;`, virgola decimale (compatibile con Excel e Sheets in italiano).
- Riga 1 = intestazioni, esattamente:

| Colonna | Obbligatoria | Formato | Esempio |
|---------|--------------|---------|---------|
| `data` | sì | `AAAA-MM-GG HH:mm`, ora locale | `2026-07-02 18:37` |
| `canale` | sì | id del canale: `casa`, `supercharger`, `electroverse` | `electroverse` |
| `kwh` | sì | > 0 e ≤ 100 | `69,3` |
| `costo_eur` | sì per canali a prezzo variabile; vuoto per `casa` | ≥ 0, 2 decimali | `35,51` |
| `note` | no | testo libero (operatore, indirizzo, crediti) | `Operatore · Via Esempio, 1` |

## Regole di import

- Ogni riga diventa una `Charge` con `kind = 'history'`, `odometerKm = null`, `levelPct = null`,
  `energySource = 'import'` ([data-model.md](../data-model.md)).
- `data` deve essere ≤ data del punto zero (se già inserito); altrimenti la riga è rifiutata.
- Idempotenza: una riga con la stessa terna (`data`, `canale`, `kwh`) di una ricarica storica già
  presente è "già importata" e ignorata.
- Anteprima prima della conferma: righe valide, non valide (con motivo), già importate, totali
  per canale.
- Le sessioni piccole (es. 0,2 kWh a 0,10 €) si importano comunque: sono state pagate.

## File iniziale e fixture

- `data/storico/electroverse.csv`: file **reale** dell'utente (8 ricariche Electroverse di fine
  giugno - inizio settembre 2026, trascritte dagli screenshot, 173,56 kWh, €95,02; credito di
  2,68 € già scalato). Escluso dal versionamento (`.gitignore`, principio IV): l'utente lo
  importa dall'app.
- [`tests/fixtures/storico/esempio.csv`](../../../tests/fixtures/storico/esempio.csv): stessi
  kWh e costi con date spostate e note generiche (`Colonnina A`…), usato dai test.

## Casi di test

| Caso | Atteso |
|------|--------|
| Import di `tests/fixtures/storico/esempio.csv` | 8 ricariche storiche, 173.560 Wh, 9.502 centesimi |
| Reimport dello stesso file | 0 nuove, 8 già importate |
| Riga con `canale = electroverse` e `costo_eur` vuoto | non valida: costo obbligatorio |
| Riga con data successiva al punto zero | non valida |
