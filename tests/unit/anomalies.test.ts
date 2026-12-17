import { describe, expect, it } from 'vitest';
import { markAnomalies } from '../../src/domain/anomalies';
import type { ConsumptionInterval } from '../../src/domain/types';

const iv = (id: string, endAt: string, km: number, kWhPer100km: number): ConsumptionInterval => ({
  startChargeId: `${id}-s`,
  endChargeId: id,
  levelPct: 65,
  startAt: endAt,
  endAt,
  km,
  energyWh: Math.round(km * kWhPer100km * 10),
  costCents: 0,
  costProvisional: false,
  kmPerKwh: 100 / kWhPer100km,
  kWhPer100km,
  costPerKmCents: 0,
  includesOtherLevels: false,
  anomaly: null,
});

const byId = (list: ConsumptionInterval[], id: string) => list.find((i) => i.endChargeId === id)!;

describe('anomalie (FR-021, research R9)', () => {
  it('riferimento: stesso mese dell’anno prima con almeno 300 km; +20% evidenziato, +10% no', () => {
    const lastYear = [
      iv('ly1', '2025-11-05T20:00:00+01:00', 200, 15),
      iv('ly2', '2025-11-20T20:00:00+01:00', 200, 15),
    ];
    const now = [
      iv('hi', '2026-11-10T20:00:00+01:00', 150, 18),
      iv('ok', '2026-11-12T20:00:00+01:00', 150, 16.5),
    ];
    const out = markAnomalies([...lastYear, ...now], 15);
    expect(byId(out, 'hi').anomaly).toEqual({
      referenceKWhPer100km: 15,
      deltaPct: expect.closeTo(20, 5),
    });
    expect(byId(out, 'ok').anomaly).toBeNull();
  });

  it('senza lo stesso mese dell’anno prima: media dei 90 giorni precedenti (≥ 300 km)', () => {
    const list = [
      iv('a', '2026-09-01T20:00:00+02:00', 200, 15),
      iv('b', '2026-10-01T20:00:00+02:00', 200, 15),
      iv('hi', '2026-11-10T20:00:00+01:00', 150, 18.1),
    ];
    const out = markAnomalies(list, 15);
    expect(byId(out, 'hi').anomaly?.referenceKWhPer100km).toBeCloseTo(15, 5);
    expect(byId(out, 'hi').anomaly?.deltaPct).toBeCloseTo(20.67, 1);
  });

  it('dati insufficienti (< 300 km di riferimento): nessun giudizio', () => {
    const list = [
      iv('a', '2026-10-01T20:00:00+02:00', 250, 15),
      iv('hi', '2026-11-10T20:00:00+01:00', 150, 25),
    ];
    expect(byId(markAnomalies(list, 15), 'hi').anomaly).toBeNull();
  });

  it('la soglia è configurabile e l’intervallo non fa da riferimento a sé stesso', () => {
    const list = [
      iv('a', '2026-09-01T20:00:00+02:00', 300, 15),
      iv('mid', '2026-11-10T20:00:00+01:00', 150, 16.8), // +12%
    ];
    expect(byId(markAnomalies(list, 15), 'mid').anomaly).toBeNull();
    expect(byId(markAnomalies(list, 10), 'mid').anomaly?.deltaPct).toBeCloseTo(12, 5);
  });

  it('non modifica l’input', () => {
    const list = [
      iv('a', '2026-09-01T20:00:00+02:00', 300, 15),
      iv('b', '2026-11-10T20:00:00+01:00', 150, 30),
    ];
    markAnomalies(list, 15);
    expect(list[1]!.anomaly).toBeNull();
  });

  it('stessi risultati della definizione diretta su dati generati (finestra a 90 giorni)', () => {
    const list: ConsumptionInterval[] = [];
    const t0 = Date.parse('2026-01-01T20:00:00+01:00');
    for (let n = 0; n < 200; n++) {
      // meno di un anno (200 × 1,7 giorni): vale solo la finestra dei 90 giorni
      const end = new Date(t0 + n * 1.7 * 86400000 + ((n * 7919) % 13) * 3600000).toISOString();
      list.push(iv(`g${n}`, end, 60 + ((n * 37) % 90), 13 + ((n * 53) % 90) / 10));
    }
    const naive = list.map((i) => {
      const end = Date.parse(i.endAt);
      const win = list.filter(
        (o) => o !== i && Date.parse(o.endAt) < end && Date.parse(o.endAt) >= end - 90 * 86400000,
      );
      const km = win.reduce((a, o) => a + o.km, 0);
      const wh = win.reduce((a, o) => a + o.energyWh, 0);
      return km >= 300 ? (wh / 1000 / km) * 100 : null;
    });
    const out = markAnomalies(list, 0);
    out.forEach((o, n) => {
      // con soglia 0 ogni intervallo sopra il riferimento è marcato: il riferimento deve coincidere
      if (o.anomaly) expect(o.anomaly.referenceKWhPer100km).toBeCloseTo(naive[n]!, 9);
      else if (naive[n] !== null)
        expect(list[n]!.kWhPer100km).toBeLessThanOrEqual(naive[n]! + 1e-9);
    });
    expect(out.filter((o) => o.anomaly).length).toBeGreaterThan(30);
  });
});
