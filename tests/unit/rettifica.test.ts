import { describe, expect, it } from 'vitest';
import {
  chargeCost,
  homeMonthSummary,
  monthsAffectedByPrice,
  resolveHomePrice,
  validateHomePrice,
} from '../../src/domain/costs';
import type { Charge, HomePrice } from '../../src/domain/types';
import { CHARGES, CTX } from '../fixtures/dataset-verifica';

const casa = CTX.channels[0]!;

/** 10 ricariche Casa a novembre da 18 kWh, prezzo standard provvisorio 0,25 €/kWh. */
const november: Charge[] = Array.from({ length: 10 }, (_, i) => ({
  ...CHARGES[0]!,
  id: `n${i}`,
  at: `2026-11-${String(i * 2 + 1).padStart(2, '0')}T20:00:00+01:00`,
  odometerKm: 11000 + i * 120,
  energyWh: 18000,
}));
const december: Charge = {
  ...november[0]!,
  id: 'd1',
  at: '2026-12-05T20:00:00+01:00',
  odometerKm: 12500,
};

const bill = (month: string, priceE4: number): HomePrice => ({
  month,
  priceE4,
  status: 'bill',
  updatedAt: 'u',
});

/**
 * Calcoli a mano: 18 kWh × 0,25 = €4,50 → 10 ricariche = €45,00, provvisorio.
 * Rettifica a 0,28: 18 × 0,28 = €5,04 → €50,40, da bolletta. Dicembre propone 0,28 provvisorio.
 */
describe('rettifica del prezzo di casa (FR-009, US4)', () => {
  it('novembre ricalcolato da 0,25 a 0,28 €/kWh', () => {
    const before = homeMonthSummary(november, '2026-11', [], CTX);
    expect(before).toEqual({
      count: 10,
      energyWh: 180000,
      cents: 4500,
      priceE4: 2500,
      provisional: true,
    });
    const after = homeMonthSummary(november, '2026-11', [bill('2026-11', 2800)], CTX);
    expect(after).toEqual({
      count: 10,
      energyWh: 180000,
      cents: 5040,
      priceE4: 2800,
      provisional: false,
    });
    expect(chargeCost(november[0]!, casa, [bill('2026-11', 2800)], 2500)).toEqual({
      cents: 504,
      priceE4: 2800,
      provisional: false,
    });
  });

  it('il mese successivo propone il prezzo rettificato come provvisorio', () => {
    expect(resolveHomePrice('2026-12', [bill('2026-11', 2800)], 2500)).toEqual({
      priceE4: 2800,
      provisional: true,
    });
    expect(chargeCost(december, casa, [bill('2026-11', 2800)], 2500).cents).toBe(504);
  });

  it('seconda rettifica dello stesso mese', () => {
    const after = homeMonthSummary(november, '2026-11', [bill('2026-11', 2650)], CTX);
    expect(after.cents).toBe(4770); // 18 × 0,265 = 4,77 → ×10
  });

  it('mesi interessati: il mese stesso e i successivi senza prezzo proprio', () => {
    const prices = [bill('2026-09', 2400), bill('2027-01', 2700)];
    const months = ['2026-08', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02'];
    expect(monthsAffectedByPrice('2026-10', months, prices)).toEqual([
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    expect(monthsAffectedByPrice('2027-02', months, prices)).toEqual(['2027-02']);
  });

  it('vincoli di data-model.md HomePrice.month e HomePrice.priceE4', () => {
    expect(validateHomePrice('2026-11', 2800)).toEqual([]);
    expect(validateHomePrice('2026-13', 2800)).toHaveLength(1);
    expect(validateHomePrice('2026-11', 0)).toHaveLength(1);
    expect(validateHomePrice('2026-11', 20000)).toHaveLength(1);
    expect(validateHomePrice('2026-11', 2800.5)).toHaveLength(1);
  });
});
