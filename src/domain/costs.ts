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
