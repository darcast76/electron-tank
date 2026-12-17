import { describe, expect, it } from 'vitest';
import { buildIntervals } from '../../src/domain/intervals';
import { periodStats } from '../../src/domain/stats';
import { markAnomalies } from '../../src/domain/anomalies';
import { monthlySeries, seasonalSeries } from '../../src/domain/seasons';
import type { Charge } from '../../src/domain/types';
import { CTX, SETTINGS } from '../fixtures/dataset-verifica';

/** 2.000 ricariche (10 anni di uso): intervalli e statistiche in meno di 100 ms (plan.md). */
function generate(n: number): Charge[] {
  const out: Charge[] = [];
  let odo = 1000;
  const t0 = Date.parse('2020-01-01T20:00:00+01:00');
  const levels = [65, 65, 65, 80, 100, 65, 65, null];
  for (let i = 0; i < n; i++) {
    odo += 80 + ((i * 37) % 120);
    const sc = i % 9 === 0;
    out.push({
      id: `g${i}`,
      at: new Date(t0 + i * 1.8 * 86400000).toISOString(),
      kind: 'live',
      odometerKm: odo,
      energyWh: 12000 + ((i * 53) % 15000),
      channelId: sc ? 'supercharger' : 'casa',
      levelPct: levels[i % levels.length]!,
      costCents: sc ? 1500 + (i % 700) : null,
      energySource: 'manual',
      wallboxSessionKey: null,
      notes: '',
      createdAt: '',
      updatedAt: '',
    });
  }
  return out;
}

describe('prestazioni', () => {
  it('2.000 ricariche: intervalli, anomalie, serie e statistiche < 100 ms', () => {
    const charges = generate(2000);
    const now = new Date(Date.parse(charges[charges.length - 1]!.at) + 86400000);
    // riscaldamento JIT
    buildIntervals(charges, CTX);
    const t = performance.now();
    const intervals = markAnomalies(buildIntervals(charges, CTX), 15);
    monthlySeries(intervals, charges, CTX);
    seasonalSeries(intervals);
    for (const kind of ['30d', '90d', 'year', 'all'] as const) {
      periodStats(intervals, charges, { kind }, 65, CTX, SETTINGS, now);
      periodStats(intervals, charges, { kind }, 'all', CTX, SETTINGS, now);
    }
    const ms = performance.now() - t;
    expect(intervals.length).toBeGreaterThan(1000);
    expect(ms).toBeLessThan(100);
  });
});
