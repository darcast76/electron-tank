import type { ConsumptionInterval } from './types';
import { localMonthOf } from './units';

const MIN_REFERENCE_KM = 300;
const WINDOW_MS = 90 * 86400000;

function ratio(list: ConsumptionInterval[]): number | null {
  const km = list.reduce((a, i) => a + i.km, 0);
  const wh = list.reduce((a, i) => a + i.energyWh, 0);
  return km >= MIN_REFERENCE_KM && wh > 0 ? (wh / 1000 / km) * 100 : null;
}

/**
 * Anomalie (FR-021, research R9): riferimento = intervalli dello stesso mese dell'anno precedente
 * (almeno 300 km), altrimenti quelli terminati nei 90 giorni precedenti (almeno 300 km), altrimenti
 * nessun giudizio. Anomalo se kWh/100 km supera il riferimento di oltre la soglia
 * (data-model.md Settings.anomalyThresholdPct). Restituisce nuovi oggetti.
 */
export function markAnomalies(
  intervals: ConsumptionInterval[],
  thresholdPct: number,
): ConsumptionInterval[] {
  const byMonth = new Map<string, ConsumptionInterval[]>();
  for (const i of intervals) {
    const m = localMonthOf(i.endAt);
    byMonth.set(m, [...(byMonth.get(m) ?? []), i]);
  }
  return intervals.map((i) => {
    const [y, m] = localMonthOf(i.endAt).split('-');
    const end = Date.parse(i.endAt);
    const reference =
      ratio(byMonth.get(`${Number(y) - 1}-${m}`) ?? []) ??
      ratio(
        intervals.filter((o) => {
          const t = Date.parse(o.endAt);
          return o !== i && t < end && t >= end - WINDOW_MS;
        }),
      );
    if (reference === null) return { ...i, anomaly: null };
    const deltaPct = (i.kWhPer100km / reference - 1) * 100;
    return {
      ...i,
      anomaly: deltaPct > thresholdPct ? { referenceKWhPer100km: reference, deltaPct } : null,
    };
  });
}
