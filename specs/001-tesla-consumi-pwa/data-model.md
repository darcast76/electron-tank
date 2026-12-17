# Data Model: Registro consumi Tesla Model 3

Unità interne (vedi [research.md](./research.md) R8): energia in **Wh** interi, denaro in
**centesimi** interi, prezzi al kWh in **decimillesimi di euro** (`e4`) interi, odometro in **km**
interi, livello in **%** intero. Date/ora salvate come stringa ISO 8601 con offset
(es. `2026-12-17T19:42:00+01:00`); il mese di riferimento è calcolato nel fuso `Europe/Rome`.
Identificativi: UUID v4 generati sul dispositivo (`crypto.randomUUID()`).

## Entità persistite (IndexedDB, tabelle Dexie)

### Charge (`charges`) — Ricarica

| Campo | Tipo | Regole |
|-------|------|--------|
| `id` | string (UUID) | chiave primaria, immutabile |
| `at` | string ISO | obbligatorio; default ora corrente; non nel futuro (+5 min di tolleranza) |
| `kind` | `'live'` \| `'history'` | `history` = ricarica storica precedente al punto zero (FR-024) |
| `odometerKm` | int \| null | `live`: obbligatorio, > 0, ≥ odometro della ricarica precedente per data e ≤ della successiva (FR-006); `history`: sempre `null` |
| `energyWh` | int | > 0; avviso con conferma se > capacità utile |
| `channelId` | string | riferimento a `Channel.id` esistente |
| `levelPct` | int \| null | 1–100, oppure `null` = sconosciuto (la ricarica conta per l'energia ma non apre né chiude intervalli) |
| `costCents` | int \| null | obbligatorio se il canale ha `priceType = 'variable'`; sempre `null` per `priceType = 'home'` (costo derivato, R10) |
| `energySource` | `'manual'` \| `'wallbox'` \| `'import'` | `'wallbox'` dopo una correzione da CSV (FR-023) |
| `wallboxSessionKey` | string \| null | chiave della sessione CSV abbinata |
| `notes` | string | facoltativo, ≤ 500 caratteri |
| `createdAt`, `updatedAt` | string ISO | gestiti dal repository |

Indici: `at`, `odometerKm`, `channelId`, `wallboxSessionKey`, `kind`.

Ricariche `history`: `at` ≤ data del punto zero, `levelPct = null`, `energySource` = `import`
(file storico) o `wallbox` (CSV); non entrano in `buildIntervals`, ma entrano in spesa, totali e
serie mensili di energia e spesa. Chiave di idempotenza dell'import: (`at`, `channelId`, `energyWh`).

### Channel (`settings.channels`, elenco nelle impostazioni)

| Campo | Tipo | Regole |
|-------|------|--------|
| `id` | string | `casa`, `supercharger`, `electroverse` predefiniti; nuovi con UUID |
| `name` | string | univoco, 1–30 caratteri |
| `priceType` | `'home'` \| `'variable'` | al massimo un canale `home` |
| `color` | token tema | `casa`, `sc`, `ev`, … |
| `archived` | boolean | i canali usati non si eliminano, si archiviano |

### HomePrice (`homePrices`) — Prezzo domestico mensile

| Campo | Tipo | Regole |
|-------|------|--------|
| `month` | string `YYYY-MM` | chiave primaria |
| `priceE4` | int | > 0 e < 20000 (2 €/kWh) |
| `status` | `'provisional'` \| `'bill'` | `bill` = rettificato da bolletta |
| `updatedAt` | string ISO | |

Regola di risoluzione del prezzo per un mese M (R10): `homePrices[M]` se esiste; altrimenti
l'ultimo `homePrices` precedente a M come provvisorio; altrimenti `settings.defaultHomePriceE4`
come provvisorio.

Transizioni: (assente) → `provisional` (impostato a mano) → `bill` (rettifica). Una rettifica può
essere corretta di nuovo (`bill` → `bill`). Ogni cambio accoda l'upsert delle ricariche Casa del mese.

### Baseline (`baseline`, record singolo) — Punto zero

| Campo | Tipo | Regole |
|-------|------|--------|
| `id` | `'baseline'` | record unico (FR-010) |
| `date` | string `YYYY-MM-DD` | ≤ data della prima ricarica con `kind = 'live'`; ≥ data dell'ultima ricarica `history` |
| `odometerKm` | int | > 0; ≤ odometro della prima ricarica con `kind = 'live'` |
| `energyByChannelWh` | `Record<channelId, int>` | ≥ 0 ciascuno |
| `offChannelWh` | int | ≥ 0 (kWh fuori dai canali, es. 55 kWh) |
| `totalCostCents` | int \| null | facoltativo |
| `updatedAt` | string ISO | |

Derivati: `totalWh = Σ energyByChannelWh + offChannelWh`; consumo storico = `odometerKm / totalWh`
(km/kWh) e `totalWh / odometerKm × 100` (kWh/100 km). Esempio della spec: 12.600 km e 2.050 kWh →
6,15 km/kWh, 16,3 kWh/100 km. Il punto zero non genera intervalli e non entra nelle medie di
periodo (FR-011).

### Settings (`settings`, record singolo)

`batteryUsableWh` (default 75000, Model 3 Long Range 2026), `chargeEfficiency` (default 0,90), `defaultLevelPct` (65),
`defaultHomePriceE4`, `anomalyThresholdPct` (15), `theme` (`system`|`light`|`dark`),
`channels: Channel[]`, `google: { folderId, spreadsheetId, sheetIds, linkedAt } | null`,
`updatedAt`.
Nessun token salvato (solo in memoria, R5).

### OutboxEntry (`outbox`) — Coda di sincronizzazione

| Campo | Tipo | Regole |
|-------|------|--------|
| `key` | string | `${entity}:${entityId}`, chiave primaria → al massimo una voce per entità |
| `entity` | `'charge'` \| `'homePrice'` \| `'baseline'` \| `'settings'` | |
| `entityId` | string | |
| `op` | `'upsert'` \| `'delete'` | una `delete` sostituisce un `upsert` precedente; un `upsert` dopo una `delete` non è possibile (ID immutabili) |
| `enqueuedAt` | string ISO | ordine di invio |
| `revision` | int | cresce a ogni nuovo accodamento della stessa entità; la conferma rimuove la voce solo se `revision` non è cambiata durante l'invio |
| `attempts` | int | incrementato a ogni errore |
| `lastError` | string \| null | mostrato nel dettaglio dello stato di sync |

La scrittura dell'entità e della sua voce di coda avviene nella **stessa transazione** Dexie.
Stato di sync mostrato all'utente (FR-014): `allineato` (coda vuota), `in attesa (n)`,
`errore` (ultimo ciclo fallito o token da rinnovare), con l'ora dell'ultimo ciclo riuscito.

### WallboxImport (`wallboxImports`)

`sessionKey` (chiave primaria, hash di inizio + Wh), `importedAt`, `fileName`, `outcome`
(`corrected` | `added` | `discarded` | `unchanged`), `chargeId | null`. Serve all'idempotenza
della reimportazione (FR-023).

## Valori derivati (calcolati da `src/domain/`, mai salvati)

### ConsumptionInterval — Intervallo di consumo

`{ startChargeId, endChargeId, levelPct, startAt, endAt, km, energyWh, costCents,
costProvisional, kmPerKwh, kWhPer100km, costPerKmCents, includesOtherLevels, anomaly }`

- costruzione e regole: research R9; un intervallo è **valido** se `km > 0`;
- `costCents` = somma dei costi delle ricariche dell'intervallo (Casa derivati dal prezzo del mese);
  `costProvisional` = vero se almeno una ricarica Casa usa un prezzo provvisorio;
- `includesOtherLevels` = vero se contiene ricariche a livello diverso o sconosciuto (in UI:
  "1 ric. al 100%");
- `anomaly`: `{ referenceKWhPer100km, deltaPct } | null` secondo R9.

Esempio della spec: A 65% a 10.000 km, B 65% a 10.150 km con 22,5 kWh → 150 km, 22.500 Wh,
6,67 km/kWh, 15,0 kWh/100 km.

### PeriodStats — Statistiche di periodo

`{ period, levelFilter, km, energyWh, costCents, intervals, kmPerKwh, kWhPer100km, costPerKmCents,
spendByChannel: Record<channelId, cents>, avgPriceByChannelE4, estimate? }` dove `estimate` è
`{ kWhPer100km, marginPct }` solo se applicabile (R9) e mostrato come "stima".

Periodi: ultimi 30 giorni, ultimi 90 giorni, anno solare, dall'inizio, intervallo personalizzato.

### MonthlySeries e SeasonalSeries

Per i grafici (FR-020): per ogni mese `YYYY-MM` → `{ kWhPer100km, km, energyWh,
spendByChannel }`; per ogni stagione e anno → `{ kWhPer100km }`, con confronto con lo stesso
periodo dell'anno precedente.

### WallboxEpisode e WallboxMatchPreview

Le sessioni del CSV vengono pulite (sotto 100 Wh escluse) e quelle a ≤ 2 ore di distanza unite in
un **episodio** `{ key, sessionKeys, start, end, energyWh, sessions, line }` (contracts/wallbox-csv.md).
Anteprima dell'import, prima della conferma (FR-022):
`{ corrections: [{ chargeId, fromWh, toWh, episode }], unmatched: [episode],
ambiguous: [{ episode, candidates: chargeId[] }], history: [episode], notFound: chargeId[],
invalidRows: [{ line, reason }], alreadyImported, negligible, merged }`. Gli episodi fino alla data
del punto zero (`history`) diventano ricariche storiche di casa (FR-024).

## Relazioni

```text
Channel 1 ── * Charge
HomePrice (per mese) ── * Charge del canale 'home' nello stesso mese (relazione derivata)
Charge * ── 0..1 WallboxImport (via wallboxSessionKey)
Charge, HomePrice, Baseline, Settings ── 0..1 OutboxEntry (modifica in attesa di sync)
Baseline: record singolo, indipendente dalle ricariche
```
