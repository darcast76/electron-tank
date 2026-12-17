import { describe, expect, it } from 'vitest';
import { buildIntervals } from '../../src/domain/intervals';
import { monthlySeries, seasonalSeries, seasonOf } from '../../src/domain/seasons';
import type { Charge } from '../../src/domain/types';
import { CHARGES, CTX } from '../fixtures/dataset-verifica';

const mk = (id: string, at: string, odometerKm: number, kWh: number): Charge => ({
  ...CHARGES[0]!,
  id,
  at,
  odometerKm,
  energyWh: kWh * 1000,
});

describe('stagioni (research R9)', () => {
  it('stagioni meteorologiche, dicembre nell’inverno dell’anno successivo', () => {
    expect(seasonOf('2026-12')).toEqual({ season: 'inverno', year: 2027 });
    expect(seasonOf('2027-01')).toEqual({ season: 'inverno', year: 2027 });
    expect(seasonOf('2027-02')).toEqual({ season: 'inverno', year: 2027 });
    expect(seasonOf('2026-03')).toEqual({ season: 'primavera', year: 2026 });
    expect(seasonOf('2026-08')).toEqual({ season: 'estate', year: 2026 });
    expect(seasonOf('2026-11')).toEqual({ season: 'autunno', year: 2026 });
  });
});

describe('serie mensili (FR-020)', () => {
  it('l’intervallo va nel mese della ricarica finale; spesa per canale incluse le storiche', () => {
    // a 30/09 → b 02/10: 150 km, 22,5 kWh → va a ottobre
    const list = [
      mk('a', '2026-09-30T20:00:00+02:00', 10000, 20),
      mk('b', '2026-10-02T20:00:00+02:00', 10150, 22.5),
    ];
    const series = monthlySeries(buildIntervals(list, CTX), [...list, CHARGES[6]!], CTX);
    expect(series.map((p) => p.month)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10']);
    const oct = series.find((p) => p.month === '2026-10')!;
    expect(oct.km).toBe(150);
    expect(oct.energyWh).toBe(22500);
    expect(oct.kWhPer100km).toBeCloseTo(15, 5);
    expect(oct.costPerKmCents).toBeCloseTo(563 / 150, 5); // 22,5 × 0,25 = 5,625 → 563 cent
    expect(oct.spendByChannel).toEqual({ casa: 563 });
    const sep = series.find((p) => p.month === '2026-09')!;
    expect(sep.kWhPer100km).toBeNull();
    expect(sep.spendByChannel).toEqual({ casa: 500 });
    // ricarica storica Electroverse di luglio: solo spesa
    expect(series[0]).toMatchObject({
      month: '2026-07',
      km: 0,
      kWhPer100km: null,
      spendByChannel: { electroverse: 3551 },
    });
    expect(series[1]).toMatchObject({ month: '2026-08', km: 0, spendByChannel: {} });
  });

  it('dataset di verifica: ottobre come rapporto dei totali', () => {
    const series = monthlySeries(buildIntervals(CHARGES, CTX), CHARGES, CTX);
    const oct = series.find((p) => p.month === '2026-10')!;
    expect(oct.km).toBe(760);
    expect(oct.kWhPer100km).toBeCloseTo(15.0132, 3);
    expect(oct.spendByChannel).toEqual({ casa: 2553, supercharger: 1760 });
  });

  it('serie stagionale con rapporto dei totali per stagione e anno', () => {
    const list = [
      mk('a', '2026-11-25T20:00:00+01:00', 10000, 20),
      mk('b', '2026-12-05T20:00:00+01:00', 10100, 18), // inverno 2027
      mk('c', '2027-01-05T20:00:00+01:00', 10200, 20), // inverno 2027
      mk('d', '2027-03-05T20:00:00+01:00', 10400, 30), // primavera 2027
    ];
    expect(seasonalSeries(buildIntervals(list, CTX))).toEqual([
      { season: 'inverno', year: 2027, kWhPer100km: 19 },
      { season: 'primavera', year: 2027, kWhPer100km: 15 },
    ]);
  });
});
