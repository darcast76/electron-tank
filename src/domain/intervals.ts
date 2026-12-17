import { findChannel } from './channels';
import { chargeCost, type CostContext } from './costs';
import type { Charge, ConsumptionInterval } from './types';

/** Ricariche rilevate con odometro, in ordine di odometro e poi di data. */
export function liveChargesInOrder(charges: Charge[]): Charge[] {
  return charges
    .filter((c) => c.kind === 'live' && c.odometerKm !== null)
    .sort((a, b) => a.odometerKm! - b.odometerKm! || Date.parse(a.at) - Date.parse(b.at));
}

/** Energia e costo delle ricariche successive a `from` fino a `to` inclusa (indici in `list`). */
export function sumBetween(
  list: Charge[],
  from: number,
  to: number,
  ctx: CostContext,
): { energyWh: number; costCents: number; costProvisional: boolean } {
  let energyWh = 0;
  let costCents = 0;
  let costProvisional = false;
  for (let k = from + 1; k <= to; k++) {
    const c = list[k]!;
    const cost = chargeCost(
      c,
      findChannel(ctx.channels, c.channelId),
      ctx.homePrices,
      ctx.defaultHomePriceE4,
    );
    energyWh += c.energyWh;
    costCents += cost.cents;
    costProvisional ||= cost.provisional;
  }
  return { energyWh, costCents, costProvisional };
}

/**
 * Intervalli validi tra una ricarica e la successiva allo stesso livello (FR-016, research R9).
 * Energia = somma dei Wh delle ricariche dopo l'inizio fino alla fine inclusa; validi se km > 0.
 * Le ricariche storiche (data-model.md Charge.kind = history) sono escluse; quelle con livello
 * sconosciuto (Charge.levelPct = null) contano solo per l'energia.
 */
export function buildIntervals(charges: Charge[], ctx: CostContext): ConsumptionInterval[] {
  const list = liveChargesInOrder(charges);
  const out: ConsumptionInterval[] = [];
  for (let i = 0; i < list.length; i++) {
    const start = list[i]!;
    if (start.levelPct === null) continue;
    let j = i + 1;
    while (j < list.length && list[j]!.levelPct !== start.levelPct) j++;
    if (j >= list.length) continue;
    const end = list[j]!;
    const km = end.odometerKm! - start.odometerKm!;
    if (km <= 0) continue;
    const sum = sumBetween(list, i, j, ctx);
    if (sum.energyWh <= 0) continue;
    const kWh = sum.energyWh / 1000;
    out.push({
      startChargeId: start.id,
      endChargeId: end.id,
      levelPct: start.levelPct,
      startAt: start.at,
      endAt: end.at,
      km,
      energyWh: sum.energyWh,
      costCents: sum.costCents,
      costProvisional: sum.costProvisional,
      kmPerKwh: km / kWh,
      kWhPer100km: (kWh / km) * 100,
      costPerKmCents: sum.costCents / km,
      includesOtherLevels: j > i + 1,
      anomaly: null,
    });
  }
  return out;
}
