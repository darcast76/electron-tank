import { findChannel } from './channels';
import { chargeCost, type CostContext } from './costs';
import { estimateBetween } from './estimate';
import { liveChargesInOrder, sumBetween } from './intervals';
import type { Charge, ConsumptionInterval, Period, PeriodStats, Settings } from './types';
import { costPerKwhE4 } from './units';

const DAY = 86400000;

/** Estremi del periodo in millisecondi (fuso del dispositivo). */
export function periodRange(period: Period, now: Date): { from: number; to: number } {
  const to = now.getTime();
  switch (period.kind) {
    case '30d':
      return { from: to - 30 * DAY, to };
    case '90d':
      return { from: to - 90 * DAY, to };
    case 'year':
      return { from: new Date(now.getFullYear(), 0, 1).getTime(), to };
    case 'all':
      return { from: -Infinity, to: Infinity };
    case 'custom': {
      const [fy, fm, fd] = (period.from ?? '1970-01-01').split('-').map(Number) as [
        number,
        number,
        number,
      ];
      const [ty, tm, td] = (period.to ?? '9999-12-31').split('-').map(Number) as [
        number,
        number,
        number,
      ];
      return {
        from: new Date(fy, fm - 1, fd).getTime(),
        to: new Date(ty, tm - 1, td, 23, 59, 59, 999).getTime(),
      };
    }
  }
}

const inRange = (iso: string, r: { from: number; to: number }) => {
  const t = Date.parse(iso);
  return t >= r.from && t <= r.to;
};

/** Livelli che hanno almeno un intervallo valido (per il filtro). */
export function availableLevels(intervals: ConsumptionInterval[]): number[] {
  return [...new Set(intervals.map((i) => i.levelPct))].sort((a, b) => a - b);
}

/**
 * Statistiche di periodo (FR-017, FR-019; data-model.md PeriodStats).
 * - livello numerico: intervalli di quel livello che terminano nel periodo, rapporto dei totali;
 * - 'all': un solo intervallo esteso dalla prima all'ultima ricarica del periodo con il livello
 *   più frequente (nessun doppio conteggio); se non esiste, stima tra gli estremi (FR-018).
 * La spesa per canale comprende tutte le ricariche del periodo, storiche incluse.
 */
export function periodStats(
  intervals: ConsumptionInterval[],
  charges: Charge[],
  period: Period,
  levelFilter: number | 'all',
  ctx: CostContext,
  settings: Pick<Settings, 'batteryUsableWh' | 'chargeEfficiency'>,
  now: Date,
): PeriodStats {
  const range = periodRange(period, now);
  let km = 0;
  let energyWh = 0;
  let costCents = 0;
  let count = 0;
  let estimate: PeriodStats['estimate'];

  if (levelFilter !== 'all') {
    for (const i of intervals) {
      if (i.levelPct !== levelFilter || !inRange(i.endAt, range)) continue;
      km += i.km;
      energyWh += i.energyWh;
      costCents += i.costCents;
      count += 1;
    }
  } else {
    const list = liveChargesInOrder(charges);
    const idx = list.map((c, k) => (inRange(c.at, range) ? k : -1)).filter((k) => k >= 0);
    const freq = new Map<number, number>();
    for (const k of idx) {
      const l = list[k]!.levelPct;
      if (l !== null) freq.set(l, (freq.get(l) ?? 0) + 1);
    }
    const best = [...freq.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (best !== undefined) {
      const same = idx.filter((k) => list[k]!.levelPct === best);
      const a = same[0]!;
      const b = same[same.length - 1]!;
      const sum = sumBetween(list, a, b, ctx);
      km = list[b]!.odometerKm! - list[a]!.odometerKm!;
      energyWh = sum.energyWh;
      costCents = sum.costCents;
      count = intervals.filter((i) => i.levelPct === best && inRange(i.endAt, range)).length;
      if (km <= 0 || energyWh <= 0) km = energyWh = costCents = 0;
    } else {
      const known = idx.filter((k) => list[k]!.levelPct !== null);
      if (known.length >= 2) {
        const a = known[0]!;
        const b = known[known.length - 1]!;
        estimate = estimateBetween(list[a]!, list[b]!, list.slice(a + 1, b), settings) ?? undefined;
      }
    }
  }

  const spendByChannel: Record<string, number> = {};
  const whByChannel: Record<string, number> = {};
  for (const c of charges) {
    if (!inRange(c.at, range)) continue;
    const cost = chargeCost(
      c,
      findChannel(ctx.channels, c.channelId),
      ctx.homePrices,
      ctx.defaultHomePriceE4,
    );
    spendByChannel[c.channelId] = (spendByChannel[c.channelId] ?? 0) + cost.cents;
    whByChannel[c.channelId] = (whByChannel[c.channelId] ?? 0) + c.energyWh;
  }
  const avgPriceByChannelE4 = Object.fromEntries(
    Object.entries(spendByChannel).map(([id, cents]) => [
      id,
      costPerKwhE4(cents, whByChannel[id] ?? 0),
    ]),
  );

  const chargedWh = Object.values(whByChannel).reduce((a, x) => a + x, 0);
  const spendCents = Object.values(spendByChannel).reduce((a, x) => a + x, 0);

  const ok = km > 0 && energyWh > 0;
  return {
    period,
    levelFilter,
    km,
    energyWh,
    costCents,
    intervals: count,
    kmPerKwh: ok ? km / (energyWh / 1000) : null,
    kWhPer100km: ok ? (energyWh / 1000 / km) * 100 : null,
    costPerKmCents: ok ? costCents / km : null,
    spendByChannel,
    avgPriceByChannelE4,
    energyByChannelWh: whByChannel,
    chargedWh,
    spendCents,
    avgPriceE4: chargedWh > 0 ? costPerKwhE4(spendCents, chargedWh) : null,
    ...(estimate ? { estimate } : {}),
  };
}
