import { describe, expect, it } from 'vitest';
import { buildIntervals } from '../../src/domain/intervals';
import type { Charge } from '../../src/domain/types';
import { CHARGES, CTX, EXPECTED_INTERVALS } from '../fixtures/dataset-verifica';

describe('intervalli a pari livello (FR-016, research R9)', () => {
  it('esempio della spec: 10.000 → 10.150 km a 65% con 22,5 kWh', () => {
    const [i] = buildIntervals(CHARGES.slice(0, 2), CTX);
    expect(i).toMatchObject({
      startChargeId: 'c1',
      endChargeId: 'c2',
      levelPct: 65,
      km: 150,
      energyWh: 22500,
    });
    expect(i!.kmPerKwh).toBeCloseTo(6.67, 2);
    expect(i!.kWhPer100km).toBeCloseTo(15.0, 2);
  });

  it('dataset di verifica: tutti gli intervalli coincidono con i calcoli a mano', () => {
    const got = buildIntervals(CHARGES, CTX);
    expect(got).toHaveLength(EXPECTED_INTERVALS.length);
    got.forEach((i, n) => {
      const e = EXPECTED_INTERVALS[n]!;
      expect(i.startChargeId).toBe(e.start);
      expect(i.endChargeId).toBe(e.end);
      expect(i.km).toBe(e.km);
      expect(i.energyWh).toBe(e.energyWh);
      expect(i.costCents).toBe(e.costCents);
      expect(i.includesOtherLevels).toBe(e.includesOtherLevels);
      expect(i.kmPerKwh).toBeCloseTo(e.kmPerKwh, 3);
      expect(i.kWhPer100km).toBeCloseTo(e.kWhPer100km, 3);
      expect(i.costPerKmCents).toBeCloseTo(e.costCents / e.km, 6);
      expect(i.costProvisional).toBe(true); // prezzo di casa standard = provvisorio
      expect(i.anomaly).toBeNull();
    });
  });

  it('65% → 100% → 65%: un solo intervallo 65→65 con l’energia di entrambe le ricariche', () => {
    const got = buildIntervals(CHARGES.slice(1, 4), CTX);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ startChargeId: 'c2', endChargeId: 'c4', energyWh: 50000 });
  });

  it('livello sconosciuto: conta per l’energia ma non apre né chiude intervalli', () => {
    const got = buildIntervals(CHARGES, CTX);
    expect(got.some((i) => i.startChargeId === 'c5' || i.endChargeId === 'c5')).toBe(false);
  });

  it('le ricariche storiche sono ignorate', () => {
    const got = buildIntervals(CHARGES, CTX);
    expect(got.some((i) => i.startChargeId === 'h1' || i.endChargeId === 'h1')).toBe(false);
  });

  it('km = 0 (stesso odometro) escluso; ordine per odometro anche se inserite in disordine', () => {
    const same: Charge = { ...CHARGES[1]!, id: 'dup', at: '2026-10-03T21:00:00+02:00' };
    const shuffled = [CHARGES[3]!, same, CHARGES[0]!, CHARGES[1]!, CHARGES[2]!];
    const got = buildIntervals(shuffled, CTX);
    expect(got.every((i) => i.km > 0)).toBe(true);
    expect(got.map((i) => i.endChargeId)).toEqual(['c2', 'c4']);
  });
});
