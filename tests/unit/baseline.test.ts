import { describe, expect, it } from 'vitest';
import { baselineStats, prefillFromHistory, validateBaseline } from '../../src/domain/baseline';
import type { Baseline, Charge } from '../../src/domain/types';
import { CHARGES, CTX } from '../fixtures/dataset-verifica';

const baseline = (p: Partial<Baseline> = {}): Baseline => ({
  id: 'baseline',
  date: '2026-09-30',
  odometerKm: 12600,
  energyByChannelWh: { casa: 1420000, supercharger: 480000, electroverse: 95000 },
  offChannelWh: 55000,
  totalCostCents: 61200,
  updatedAt: '',
  ...p,
});

const history = (
  id: string,
  channelId: string,
  kWh: number,
  costCents: number | null,
  day = '2026-07-02',
): Charge => ({
  ...CHARGES[0]!,
  id,
  at: `${day}T18:37:00+02:00`,
  kind: 'history',
  odometerKm: null,
  levelPct: null,
  channelId,
  energyWh: Math.round(kWh * 1000),
  costCents,
  energySource: 'import',
});

describe('punto zero (FR-010, FR-011, data-model.md Baseline)', () => {
  it('esempio della spec: 12.600 km e 2.050 kWh → 6,15 km/kWh e 16,3 kWh/100 km', () => {
    const s = baselineStats(baseline());
    expect(s.totalWh).toBe(2050000);
    expect(s.kmPerKwh).toBeCloseTo(6.146, 3);
    expect(s.kWhPer100km).toBeCloseTo(16.27, 2);
  });

  it('precompilazione da ricariche storiche: somma per canale di kWh e spesa', () => {
    const h = [
      history('h1', 'electroverse', 69.3, 3551),
      history('h2', 'electroverse', 20.3, 1040),
      history('h3', 'supercharger', 32, 1760),
      history('h4', 'casa', 10, null), // costo derivato: 10 × 0,25 = 250 cent
    ];
    expect(prefillFromHistory([...h, ...CHARGES.slice(0, 2)], CTX)).toEqual({
      energyByChannelWh: { electroverse: 89600, supercharger: 32000, casa: 10000 },
      totalCostCents: 3551 + 1040 + 1760 + 250,
      count: 4,
    });
    expect(prefillFromHistory([], CTX)).toEqual({
      energyByChannelWh: {},
      totalCostCents: 0,
      count: 0,
    });
  });

  it('vincoli: data e odometro rispetto alle ricariche rilevate e storiche', () => {
    const live = CHARGES.filter((c) => c.kind === 'live'); // dal 2026-10-01, 10.000 km
    const h = [history('h1', 'electroverse', 69.3, 3551, '2026-07-02')];
    expect(validateBaseline(baseline({ odometerKm: 9000 }), [...live, ...h])).toEqual([]);
    expect(validateBaseline(baseline({ odometerKm: 9000, date: '2026-10-05' }), live)).toHaveLength(
      1,
    );
    expect(validateBaseline(baseline({ odometerKm: 12600 }), live)).toHaveLength(1);
    expect(validateBaseline(baseline({ odometerKm: 9000, date: '2026-06-30' }), h)).toHaveLength(1);
    expect(validateBaseline(baseline({ odometerKm: 0 }), [])).toHaveLength(1);
    expect(validateBaseline(baseline({ offChannelWh: -1 }), [])).toHaveLength(1);
    expect(validateBaseline(baseline({ date: '2026-13-40' }), [])).toHaveLength(1);
  });
});
