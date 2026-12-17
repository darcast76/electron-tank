import type { Channel, Charge, HomePrice } from './types';
import { costPerKwhE4, homeCostCents, localMonthOf } from './units';

export interface ResolvedPrice {
  priceE4: number;
  provisional: boolean;
}

/**
 * Prezzo di casa per il mese M (data-model.md HomePrice, regola di risoluzione):
 * il prezzo di M se esiste; altrimenti l'ultimo precedente come provvisorio; altrimenti lo standard.
 */
export function resolveHomePrice(
  month: string,
  prices: HomePrice[],
  defaultE4: number,
): ResolvedPrice {
  let best: HomePrice | undefined;
  for (const p of prices) {
    if (p.month <= month && (!best || p.month > best.month)) best = p;
  }
  if (!best) return { priceE4: defaultE4, provisional: true };
  if (best.month === month) return { priceE4: best.priceE4, provisional: best.status !== 'bill' };
  return { priceE4: best.priceE4, provisional: true };
}

export interface ChargeCost {
  cents: number;
  priceE4: number;
  provisional: boolean;
}

/**
 * Costo di una ricarica: derivato dal prezzo del mese per i canali `home`
 * (data-model.md Charge.costCents = null), inserito dall'utente per quelli variabili.
 */
export function chargeCost(
  charge: Charge,
  channel: Channel | undefined,
  prices: HomePrice[],
  defaultE4: number,
): ChargeCost {
  if (channel?.priceType === 'home') {
    const p = resolveHomePrice(localMonthOf(charge.at), prices, defaultE4);
    return { cents: homeCostCents(charge.energyWh, p.priceE4), ...p };
  }
  const cents = charge.costCents ?? 0;
  return { cents, priceE4: costPerKwhE4(cents, charge.energyWh), provisional: false };
}

/** Ciò che serve per calcolare il costo di qualsiasi ricarica. */
export interface CostContext {
  channels: Channel[];
  homePrices: HomePrice[];
  defaultHomePriceE4: number;
}

/** Vincoli di data-model.md HomePrice.month (YYYY-MM) e HomePrice.priceE4 (intero, 0 < p < 2 €/kWh). */
export function validateHomePrice(month: string, priceE4: number): string[] {
  const errors: string[] = [];
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) errors.push('Mese non valido.');
  if (!Number.isInteger(priceE4) || priceE4 <= 0 || priceE4 >= 20000)
    errors.push('Il prezzo deve essere maggiore di 0 e minore di 2 €/kWh.');
  return errors;
}

/** Riepilogo delle ricariche di casa di un mese con i prezzi indicati (anteprima della rettifica). */
export function homeMonthSummary(
  charges: Charge[],
  month: string,
  prices: HomePrice[],
  ctx: CostContext,
): { count: number; energyWh: number; cents: number; priceE4: number; provisional: boolean } {
  const resolved = resolveHomePrice(month, prices, ctx.defaultHomePriceE4);
  let count = 0;
  let energyWh = 0;
  let cents = 0;
  for (const c of charges) {
    const ch = ctx.channels.find((x) => x.id === c.channelId);
    if (ch?.priceType !== 'home' || localMonthOf(c.at) !== month) continue;
    count += 1;
    energyWh += c.energyWh;
    cents += chargeCost(c, ch, prices, ctx.defaultHomePriceE4).cents;
  }
  return { count, energyWh, cents, ...resolved };
}

/**
 * Mesi il cui costo di casa cambia se si imposta il prezzo del mese M: M stesso e i mesi successivi
 * che non hanno un prezzo proprio (usano l'ultimo precedente come provvisorio), fino al primo che ce l'ha.
 */
export function monthsAffectedByPrice(
  month: string,
  months: string[],
  prices: HomePrice[],
): string[] {
  const own = new Set(prices.map((p) => p.month));
  const out: string[] = [];
  for (const m of [...new Set(months)].filter((x) => x >= month).sort()) {
    if (m !== month && own.has(m)) break;
    out.push(m);
  }
  if (!out.includes(month)) out.unshift(month);
  return out;
}
