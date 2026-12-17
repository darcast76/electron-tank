import type { ConsumptionInterval } from './types';
import { localMonthOf } from './units';

const MIN_REFERENCE_KM = 300;
const WINDOW_MS = 90 * 86400000;

const ratio = (km: number, wh: number): number | null =>
  km >= MIN_REFERENCE_KM && wh > 0 ? (wh / 1000 / km) * 100 : null;

/** Primo indice di `sorted` con valore ≥ x (ricerca binaria). */
function lowerBound(sorted: number[], x: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Anomalie (FR-021, research R9): riferimento = intervalli dello stesso mese dell'anno precedente
 * (almeno 300 km), altrimenti quelli terminati nei 90 giorni precedenti (almeno 300 km), altrimenti
 * nessun giudizio. Anomalo se kWh/100 km supera il riferimento di oltre la soglia
 * (data-model.md Settings.anomalyThresholdPct). Restituisce nuovi oggetti.
 *
 * Totali per mese e somme cumulative sulla finestra di 90 giorni: O(n log n), così resta veloce
 * anche con anni di ricariche (plan.md, Performance Goals).
 */
export function markAnomalies(
  intervals: ConsumptionInterval[],
  thresholdPct: number,
): ConsumptionInterval[] {
  const months = intervals.map((i) => localMonthOf(i.endAt));
  const ends = intervals.map((i) => Date.parse(i.endAt));

  const byMonth = new Map<string, { km: number; wh: number }>();
  intervals.forEach((i, n) => {
    const t = byMonth.get(months[n]!) ?? { km: 0, wh: 0 };
    t.km += i.km;
    t.wh += i.energyWh;
    byMonth.set(months[n]!, t);
  });

  const order = intervals.map((_, n) => n).sort((a, b) => ends[a]! - ends[b]!);
  const sortedEnds = order.map((n) => ends[n]!);
  const kmSum = [0];
  const whSum = [0];
  for (const n of order) {
    kmSum.push(kmSum[kmSum.length - 1]! + intervals[n]!.km);
    whSum.push(whSum[whSum.length - 1]! + intervals[n]!.energyWh);
  }

  return intervals.map((i, n) => {
    const [y, m] = months[n]!.split('-');
    const prev = byMonth.get(`${Number(y) - 1}-${m}`);
    let reference = prev ? ratio(prev.km, prev.wh) : null;
    if (reference === null) {
      // intervalli terminati in [fine − 90 giorni, fine), l'intervallo stesso escluso
      const lo = lowerBound(sortedEnds, ends[n]! - WINDOW_MS);
      const hi = lowerBound(sortedEnds, ends[n]!);
      reference = ratio(kmSum[hi]! - kmSum[lo]!, whSum[hi]! - whSum[lo]!);
    }
    if (reference === null) return { ...i, anomaly: null };
    const deltaPct = (i.kWhPer100km / reference - 1) * 100;
    return {
      ...i,
      anomaly: deltaPct > thresholdPct ? { referenceKWhPer100km: reference, deltaPct } : null,
    };
  });
}
