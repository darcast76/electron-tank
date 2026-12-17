import { describe, expect, it } from 'vitest';
import { estimateBetween } from '../../src/domain/estimate';
import type { Charge } from '../../src/domain/types';
import { CHARGES, SETTINGS } from '../fixtures/dataset-verifica';

const mk = (odometerKm: number, kWh: number, levelPct: number): Charge => ({
  ...CHARGES[0]!,
  odometerKm,
  energyWh: Math.round(kWh * 1000),
  levelPct,
});

/**
 * Calcoli a mano (research R9), C = 75 kWh, η = 0,90:
 *  100% → 65%, 300 km, 15 kWh caricati in mezzo:
 *   correzione = (65−100)/100 × 75000 / 0,9 = −29.166,7 Wh → E_guida = 44.166,7 Wh
 *   kWh/100 km = 44,1667 / 300 × 100 = 14,722
 *   margine = (2×1%×75000 + 5%×35%×75000) / 0,9 = (1500 + 1312,5) / 0,9 = 3125 Wh → 7,075%
 *  100% → 90%, 60 km, 2 kWh: E = 10.333 Wh, margine (1500+375)/0,9 = 2083 Wh → 20% > 10% → nessuna stima
 */
describe('stima tra livelli diversi (FR-018)', () => {
  it('margine sotto il 10%: stima mostrata', () => {
    const e = estimateBetween(mk(10000, 20, 100), mk(10300, 15, 65), [], SETTINGS);
    expect(e?.kWhPer100km).toBeCloseTo(14.722, 3);
    expect(e?.marginPct).toBeCloseTo(7.075, 3);
  });

  it('le ricariche intermedie entrano nell’energia', () => {
    const e = estimateBetween(mk(10000, 20, 100), mk(10300, 10, 65), [mk(10150, 5, 80)], SETTINGS);
    expect(e?.kWhPer100km).toBeCloseTo(14.722, 3);
  });

  it('margine sopra il 10%: nessuna stima', () => {
    expect(estimateBetween(mk(10000, 20, 100), mk(10060, 2, 90), [], SETTINGS)).toBeNull();
  });

  it('casi non calcolabili', () => {
    expect(estimateBetween(mk(10000, 20, 100), mk(10000, 2, 90), [], SETTINGS)).toBeNull();
    expect(estimateBetween(mk(10000, 20, 65), mk(10010, 1, 100), [], SETTINGS)).toBeNull();
    expect(
      estimateBetween({ ...mk(10000, 20, 100), levelPct: null }, mk(10300, 15, 65), [], SETTINGS),
    ).toBeNull();
  });
});
