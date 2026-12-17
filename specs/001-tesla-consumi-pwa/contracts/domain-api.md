# Contratto: API del dominio (`src/domain/`)

Funzioni **pure**: nessun accesso a DB, rete, orologio di sistema o `Math.random`. L'ora corrente
e le impostazioni sono sempre parametri. Tipi in [../data-model.md](../data-model.md). Ogni
funzione ha test unitari con valori calcolati a mano (principio III).

```ts
// units.ts
kWhToWh(kWh: number): number                       // 22.4 → 22400 (arrotondato)
formatKWh(wh: number): string                      // 22400 → "22,4"
formatEuro(cents: number): string                  // 582 → "€5,82"
formatPriceE4(e4: number): string                  // 2600 → "0,26 €/kWh"
homeCostCents(wh: number, priceE4: number): number // round(wh × e4 / 100000)

// validation.ts
validateCharge(draft: ChargeDraft, others: Charge[], settings: Settings):
  { errors: FieldError[]; warnings: FieldWarning[] } // FR-006, avvisi fuori scala

// costs.ts
resolveHomePrice(month: string, prices: HomePrice[], defaultE4: number):
  { priceE4: number; provisional: boolean }
chargeCost(charge: Charge, channel: Channel, prices: HomePrice[], defaultE4: number):
  { cents: number; priceE4: number; provisional: boolean }

// intervals.ts
buildIntervals(charges: Charge[], ctx: CostContext): ConsumptionInterval[]   // FR-016

// stats.ts
periodStats(intervals: ConsumptionInterval[], charges: Charge[], period: Period,
  levelFilter: number | 'all', ctx: CostContext, now: Date): PeriodStats      // FR-017, FR-019

// estimate.ts
estimateBetween(start: Charge, end: Charge, between: Charge[], settings: Settings):
  { kWhPer100km: number; marginPct: number } | null                           // FR-018

// anomalies.ts
markAnomalies(intervals: ConsumptionInterval[], thresholdPct: number):
  ConsumptionInterval[]                                                        // FR-021

// seasons.ts
seasonOf(month: string): { season: 'inverno' | 'primavera' | 'estate' | 'autunno'; year: number }
monthlySeries(intervals: ConsumptionInterval[], charges: Charge[], ctx: CostContext): MonthlySeries
seasonalSeries(intervals: ConsumptionInterval[]): SeasonalSeries               // FR-020

// history.ts
parseHistoryRows(rows: Record<string, string>[], baselineDate: string | null,
  existing: Charge[]): { charges: ChargeDraft[]; invalid: InvalidRow[]; alreadyImported: number }  // FR-024

// baseline.ts
baselineStats(b: Baseline): { totalWh: number; kmPerKwh: number; kWhPer100km: number }

// wallbox.ts
normalizeRows(rows: Record<string, string>[], adapter: WallboxAdapter):
  { sessions: WallboxSession[]; invalid: InvalidRow[] }
sessionKey(s: WallboxSession): Promise<string>        // unica funzione async (Web Crypto)
buildEpisodes(sessions: WallboxSession[], opts?: { minWh?: number; mergeGapMin?: number }):
  { episodes: WallboxEpisode[]; negligible: WallboxSession[] }  // default 100 Wh, 120 min
matchSessions(episodes: WallboxEpisode[], charges: Charge[], imported: Set<string>):
  WallboxMatchPreview                                                          // FR-022
```

## Casi di verifica obbligatori (dalla spec)

| Caso | Atteso |
|------|--------|
| 10.000 → 10.150 km a 65%, 22,5 kWh | 150 km, 6,67 km/kWh, 15,0 kWh/100 km |
| 65% → 100% → 65% | un intervallo 65→65 con l'energia di entrambe le ricariche successive |
| Supercharger 32 kWh, €17,60 | 0,55 €/kWh |
| 10 ricariche Casa a nov, 0,25 → 0,28 €/kWh | costi ricalcolati a 0,28; mese `bill` |
| Punto zero 12.600 km, 2.050 kWh | 6,15 km/kWh, 16,3 kWh/100 km |
| Intervallo +20% sul riferimento, soglia 15% | `anomaly` valorizzata |
| CSV 3 nov 18,63 kWh su ricarica 18 kWh | correzione 18.000 → 18.630 Wh |
| Reimport dello stesso CSV | nessuna modifica |
| CSV reale di esempio | casi della tabella in [wallbox-csv.md](./wallbox-csv.md) (64 episodi, 1.386.521 Wh) |
