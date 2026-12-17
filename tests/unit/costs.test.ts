import { describe, expect, it } from 'vitest';
import { chargeCost, resolveHomePrice } from '../../src/domain/costs';
import { DEFAULT_CHANNELS } from '../../src/domain/channels';
import type { Charge, HomePrice } from '../../src/domain/types';

const casa = DEFAULT_CHANNELS[0]!;
const sc = DEFAULT_CHANNELS[1]!;

const charge = (p: Partial<Charge>): Charge => ({
  id: 'c',
  at: '2026-12-17T19:42:00+01:00',
  kind: 'live',
  odometerKm: 12940,
  energyWh: 22400,
  channelId: 'casa',
  levelPct: 65,
  costCents: null,
  energySource: 'manual',
  wallboxSessionKey: null,
  notes: '',
  createdAt: '',
  updatedAt: '',
  ...p,
});

const price = (month: string, priceE4: number, status: HomePrice['status']): HomePrice => ({
  month,
  priceE4,
  status,
  updatedAt: '',
});

describe('prezzo di casa del mese (data-model.md HomePrice)', () => {
  const prices = [price('2026-10', 2500, 'bill'), price('2026-11', 2800, 'bill')];

  it('mese con prezzo da bolletta → definitivo', () => {
    expect(resolveHomePrice('2026-11', prices, 2600)).toEqual({
      priceE4: 2800,
      provisional: false,
    });
  });

  it('mese senza prezzo → ultimo prezzo precedente, provvisorio', () => {
    expect(resolveHomePrice('2026-12', prices, 2600)).toEqual({ priceE4: 2800, provisional: true });
  });

  it('nessun prezzo precedente → prezzo standard, provvisorio', () => {
    expect(resolveHomePrice('2026-09', prices, 2600)).toEqual({ priceE4: 2600, provisional: true });
  });

  it('prezzo del mese inserito come provvisorio resta provvisorio', () => {
    expect(resolveHomePrice('2026-12', [price('2026-12', 2700, 'provisional')], 2600)).toEqual({
      priceE4: 2700,
      provisional: true,
    });
  });
});

describe('costo di una ricarica', () => {
  it('Casa 22,4 kWh × 0,26 €/kWh = €5,82 provvisorio (FR-008)', () => {
    expect(chargeCost(charge({}), casa, [], 2600)).toEqual({
      cents: 582,
      priceE4: 2600,
      provisional: true,
    });
  });

  it('Supercharger 32 kWh e €17,60 → 0,55 €/kWh', () => {
    expect(
      chargeCost(
        charge({ channelId: 'supercharger', energyWh: 32000, costCents: 1760 }),
        sc,
        [],
        2600,
      ),
    ).toEqual({ cents: 1760, priceE4: 5500, provisional: false });
  });

  it('Casa con prezzo rettificato nel mese', () => {
    const c = charge({ at: '2026-11-15T20:00:00+01:00', energyWh: 18000 });
    expect(chargeCost(c, casa, [price('2026-11', 2800, 'bill')], 2600)).toEqual({
      cents: 504,
      priceE4: 2800,
      provisional: false,
    });
  });
});
