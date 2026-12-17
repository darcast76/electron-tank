import { findChannel } from './channels';
import { chargeCost, type CostContext } from './costs';
import type {
  Charge,
  ConsumptionInterval,
  MonthlySeries,
  MonthPoint,
  SeasonalSeries,
  SeasonName,
} from './types';
import { localMonthOf } from './units';

const SEASON_ORDER: SeasonName[] = ['inverno', 'primavera', 'estate', 'autunno'];

/** Stagioni meteorologiche; dicembre conta per l'inverno dell'anno successivo (research R9). */
export function seasonOf(month: string): { season: SeasonName; year: number } {
  const [y, m] = month.split('-').map(Number) as [number, number];
  if (m === 12) return { season: 'inverno', year: y + 1 };
  if (m <= 2) return { season: 'inverno', year: y };
  if (m <= 5) return { season: 'primavera', year: y };
  if (m <= 8) return { season: 'estate', year: y };
  return { season: 'autunno', year: y };
}

function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

/**
 * Serie mensile (FR-020; data-model.md MonthlySeries): consumi e costo al km dagli intervalli che
 * terminano nel mese (rapporto dei totali), spesa per canale da tutte le ricariche del mese,
 * storiche incluse. Mesi senza dati intermedi presenti con valori vuoti.
 */
export function monthlySeries(
  intervals: ConsumptionInterval[],
  charges: Charge[],
  ctx: CostContext,
): MonthlySeries {
  const points = new Map<string, MonthPoint>();
  const point = (month: string) => {
    let p = points.get(month);
    if (!p) {
      p = {
        month,
        kWhPer100km: null,
        km: 0,
        energyWh: 0,
        costCents: 0,
        costPerKmCents: null,
        spendByChannel: {},
      };
      points.set(month, p);
    }
    return p;
  };
  for (const i of intervals) {
    const p = point(localMonthOf(i.endAt));
    p.km += i.km;
    p.energyWh += i.energyWh;
    p.costCents += i.costCents;
  }
  for (const c of charges) {
    const p = point(localMonthOf(c.at));
    const cost = chargeCost(
      c,
      findChannel(ctx.channels, c.channelId),
      ctx.homePrices,
      ctx.defaultHomePriceE4,
    );
    p.spendByChannel[c.channelId] = (p.spendByChannel[c.channelId] ?? 0) + cost.cents;
  }
  const months = [...points.keys()].sort();
  if (months.length === 0) return [];
  const out: MonthPoint[] = [];
  for (let m = months[0]!; m <= months[months.length - 1]!; m = nextMonth(m)) {
    const p = point(m);
    if (p.km > 0 && p.energyWh > 0) {
      p.kWhPer100km = (p.energyWh / 1000 / p.km) * 100;
      p.costPerKmCents = p.costCents / p.km;
    }
    out.push(p);
  }
  return out;
}

/** Consumo per stagione e anno come rapporto dei totali (FR-020; data-model.md SeasonalSeries). */
export function seasonalSeries(intervals: ConsumptionInterval[]): SeasonalSeries {
  const acc = new Map<string, { season: SeasonName; year: number; km: number; wh: number }>();
  for (const i of intervals) {
    const s = seasonOf(localMonthOf(i.endAt));
    const key = `${s.year}-${SEASON_ORDER.indexOf(s.season)}`;
    const a = acc.get(key) ?? { ...s, km: 0, wh: 0 };
    a.km += i.km;
    a.wh += i.energyWh;
    acc.set(key, a);
  }
  return [...acc.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, a]) => ({
      season: a.season,
      year: a.year,
      kWhPer100km: a.km > 0 ? (a.wh / 1000 / a.km) * 100 : null,
    }));
}
