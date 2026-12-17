import { findChannel } from './channels';
import { chargeCost, type CostContext } from './costs';
import type { Baseline, Charge } from './types';
import { formatKm, toLocalDateValue } from './units';

/** Totali e consumo storico del punto zero (FR-011, data-model.md Baseline). */
export function baselineStats(b: Baseline): {
  totalWh: number;
  kmPerKwh: number;
  kWhPer100km: number;
} {
  const totalWh = Object.values(b.energyByChannelWh).reduce((a, x) => a + x, 0) + b.offChannelWh;
  const kWh = totalWh / 1000;
  return {
    totalWh,
    kmPerKwh: kWh > 0 ? b.odometerKm / kWh : 0,
    kWhPer100km: b.odometerKm > 0 ? (kWh / b.odometerKm) * 100 : 0,
  };
}

/** Somma per canale di kWh e spesa delle ricariche storiche, per precompilare il punto zero (FR-010). */
export function prefillFromHistory(
  charges: Charge[],
  ctx: CostContext,
): { energyByChannelWh: Record<string, number>; totalCostCents: number; count: number } {
  const energyByChannelWh: Record<string, number> = {};
  let totalCostCents = 0;
  let count = 0;
  for (const c of charges) {
    if (c.kind !== 'history') continue;
    count += 1;
    energyByChannelWh[c.channelId] = (energyByChannelWh[c.channelId] ?? 0) + c.energyWh;
    totalCostCents += chargeCost(
      c,
      findChannel(ctx.channels, c.channelId),
      ctx.homePrices,
      ctx.defaultHomePriceE4,
    ).cents;
  }
  return { energyByChannelWh, totalCostCents, count };
}

const isDate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00`));

/**
 * Vincoli di data-model.md Baseline.date (≤ prima ricarica `live`, ≥ ultima `history`),
 * Baseline.odometerKm (> 0, ≤ odometro della prima `live`), Baseline.energyByChannelWh e
 * Baseline.offChannelWh (≥ 0), Baseline.totalCostCents (≥ 0 o null).
 */
export function validateBaseline(b: Baseline, charges: Charge[]): string[] {
  const errors: string[] = [];
  if (!isDate(b.date)) errors.push('Data del punto zero non valida.');
  if (!Number.isInteger(b.odometerKm) || b.odometerKm <= 0)
    errors.push("Inserisci l'odometro del punto zero.");
  if (
    Object.values(b.energyByChannelWh).some((v) => !Number.isInteger(v) || v < 0) ||
    !Number.isInteger(b.offChannelWh) ||
    b.offChannelWh < 0
  )
    errors.push('I kWh non possono essere negativi.');
  if (b.totalCostCents !== null && (!Number.isInteger(b.totalCostCents) || b.totalCostCents < 0))
    errors.push('La spesa non può essere negativa.');
  if (errors.length) return errors;

  const byDate = (a: Charge, c: Charge) => Date.parse(a.at) - Date.parse(c.at);
  const firstLive = charges
    .filter((c) => c.kind === 'live' && c.odometerKm !== null)
    .sort(byDate)[0];
  const lastHistory = charges
    .filter((c) => c.kind === 'history')
    .sort(byDate)
    .at(-1);
  if (firstLive) {
    const d = toLocalDateValue(new Date(firstLive.at));
    if (b.date > d)
      errors.push(`La data non può essere successiva alla prima ricarica registrata (${d}).`);
    if (b.odometerKm > firstLive.odometerKm!)
      errors.push(
        `L'odometro non può superare quello della prima ricarica registrata (${formatKm(firstLive.odometerKm!)} km).`,
      );
  }
  if (lastHistory) {
    const d = toLocalDateValue(new Date(lastHistory.at));
    if (b.date < d) errors.push(`La data non può precedere l'ultima ricarica storica (${d}).`);
  }
  return errors;
}
