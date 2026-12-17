import { useMemo } from 'react';
import type { CostContext } from '../../domain/costs';
import { buildIntervals } from '../../domain/intervals';
import { markAnomalies } from '../../domain/anomalies';
import { periodStats } from '../../domain/stats';
import type {
  Charge,
  ConsumptionInterval,
  Period,
  PeriodStats,
  Settings,
} from '../../domain/types';
import { useCharges, useHomePrices, useSettings } from './useData';

export interface StatsData {
  loaded: boolean;
  charges: Charge[];
  settings: Settings;
  ctx: CostContext;
  intervals: ConsumptionInterval[];
  /** Calcola le statistiche di un periodo (memoizzato sui dati, non sui parametri). */
  statsFor: (period: Period, level: number | 'all', now?: Date) => PeriodStats;
}

/** Ricariche, prezzi e impostazioni dal DB, con intervalli calcolati una volta per modifica. */
export function useStats(): StatsData {
  const loaded = useCharges();
  const settings = useSettings();
  const homePrices = useHomePrices();

  return useMemo(() => {
    const charges = loaded ?? [];
    const ctx: CostContext = {
      channels: settings.channels,
      homePrices,
      defaultHomePriceE4: settings.defaultHomePriceE4,
    };
    // Intervalli con il giudizio di anomalia (FR-021) già calcolato.
    const intervals = markAnomalies(buildIntervals(charges, ctx), settings.anomalyThresholdPct);
    return {
      loaded: loaded !== undefined,
      charges,
      settings,
      ctx,
      intervals,
      statsFor: (period, level, now = new Date()) =>
        periodStats(intervals, charges, period, level, ctx, settings, now),
    };
  }, [loaded, settings, homePrices]);
}
