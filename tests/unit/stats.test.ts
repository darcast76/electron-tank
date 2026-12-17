import { describe, expect, it } from 'vitest';
import { buildIntervals } from '../../src/domain/intervals';
import { periodRange, periodStats, availableLevels } from '../../src/domain/stats';
import type { Charge } from '../../src/domain/types';
import { CHARGES, CTX, EXPECTED_TOTAL_65, NOW, SETTINGS } from '../fixtures/dataset-verifica';

const intervals = buildIntervals(CHARGES, CTX);
const stats = (
  period: Parameters<typeof periodStats>[2],
  level: number | 'all' = 65,
  charges = CHARGES,
) => periodStats(buildIntervals(charges, CTX), charges, period, level, CTX, SETTINGS, NOW);

describe('statistiche di periodo (FR-017, FR-019)', () => {
  it('media come rapporto dei totali, non media delle medie', () => {
    const s = stats({ kind: 'all' });
    expect(s.km).toBe(EXPECTED_TOTAL_65.km);
    expect(s.energyWh).toBe(EXPECTED_TOTAL_65.energyWh);
    expect(s.costCents).toBe(EXPECTED_TOTAL_65.costCents);
    expect(s.intervals).toBe(3);
    expect(s.kmPerKwh).toBeCloseTo(EXPECTED_TOTAL_65.kmPerKwh, 3);
    expect(s.kWhPer100km).toBeCloseTo(EXPECTED_TOTAL_65.kWhPer100km, 3);
    expect(s.costPerKmCents).toBeCloseTo(EXPECTED_TOTAL_65.costPerKmCents, 3);
    // la media delle medie sarebbe diversa
    const avgOfAvgs = intervals.reduce((a, i) => a + i.kWhPer100km, 0) / intervals.length;
    expect(Math.abs(avgOfAvgs - s.kWhPer100km!)).toBeGreaterThan(0.0001);
  });

  it('periodi: contano gli intervalli che terminano nel periodo', () => {
    expect(stats({ kind: '30d' }).intervals).toBe(3);
    expect(stats({ kind: '90d' }).intervals).toBe(3);
    expect(stats({ kind: 'year' }).intervals).toBe(3);
    const custom = stats({ kind: 'custom', from: '2026-10-04', to: '2026-10-31' });
    expect(custom.intervals).toBe(2);
    expect(custom.km).toBe(333 + 277);
    expect(stats({ kind: 'custom', from: '2026-11-01', to: '2026-11-30' })).toMatchObject({
      intervals: 0,
      km: 0,
      kmPerKwh: null,
      kWhPer100km: null,
      costPerKmCents: null,
    });
  });

  it('intervallo dei periodi', () => {
    const r30 = periodRange({ kind: '30d' }, NOW);
    expect(NOW.getTime() - r30.from).toBe(30 * 86400000);
    const year = periodRange({ kind: 'year' }, NOW);
    expect(new Date(year.from).toISOString()).toBe('2025-12-31T23:00:00.000Z');
    expect(periodRange({ kind: 'all' }, NOW).from).toBe(-Infinity);
    const c = periodRange({ kind: 'custom', from: '2026-10-04', to: '2026-10-31' }, NOW);
    expect(new Date(c.to).toISOString()).toBe('2026-10-31T22:59:59.999Z');
  });

  it('filtro 100%: nessun intervallo (una sola ricarica al 100%)', () => {
    expect(stats({ kind: 'all' }, 100).intervals).toBe(0);
  });

  it('filtro "Tutti": un intervallo esteso senza doppio conteggio', () => {
    const s = stats({ kind: 'all' }, 'all');
    expect(s.km).toBe(760);
    expect(s.energyWh).toBe(114100);
    expect(s.costCents).toBe(3813);
  });

  it('spesa e prezzo medio per canale, incluse le ricariche storiche', () => {
    const s = stats({ kind: 'all' });
    expect(s.spendByChannel).toEqual({ casa: 2553, supercharger: 1760, electroverse: 3551 });
    expect(s.avgPriceByChannelE4).toEqual({ casa: 2500, supercharger: 5500, electroverse: 5124 });
  });

  it('livelli disponibili per il filtro', () => {
    expect(availableLevels(intervals)).toEqual([65]);
  });

  it('stima quando non c’è un intervallo esatto e i livelli agli estremi differiscono (FR-018)', () => {
    const at = (d: string) => `${d}T20:00:00+02:00`;
    const mk = (id: string, d: string, odo: number, kWh: number, level: number): Charge => ({
      ...CHARGES[0]!,
      id,
      at: at(d),
      odometerKm: odo,
      energyWh: kWh * 1000,
      levelPct: level,
    });
    const list = [mk('a', '2026-10-01', 10000, 20, 100), mk('b', '2026-10-05', 10300, 15, 65)];
    const s = stats({ kind: 'all' }, 'all', list);
    expect(s.kWhPer100km).toBeNull();
    expect(s.estimate?.kWhPer100km).toBeCloseTo(14.722, 2);
    expect(s.estimate?.marginPct).toBeCloseTo(7.075, 2);
  });

  it('dati aggregati del periodo: kWh caricati per canale, totale, spesa e costo medio al kWh', () => {
    // 20+22,5+18+20,6+21 = 102,1 kWh casa; 32 supercharger; 69,3 electroverse (storica)
    const s = stats({ kind: 'all' });
    expect(s.energyByChannelWh).toEqual({ casa: 102100, supercharger: 32000, electroverse: 69300 });
    expect(s.chargedWh).toBe(203400);
    expect(s.spendCents).toBe(2553 + 1760 + 3551);
    expect(s.avgPriceE4).toBe(3866); // 78,64 € / 203,4 kWh = 0,3866 €/kWh
    const empty = stats({ kind: 'custom', from: '2026-11-01', to: '2026-11-30' });
    expect(empty).toMatchObject({
      chargedWh: 0,
      spendCents: 0,
      avgPriceE4: null,
      energyByChannelWh: {},
    });
  });
});
