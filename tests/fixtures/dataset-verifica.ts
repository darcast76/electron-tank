/**
 * Dataset di verifica con valori calcolati a mano (costituzione, principio III; SC-002).
 * Prezzo di casa standard 0,25 €/kWh, nessun prezzo mensile salvato.
 *
 *  #  data        odometro  kWh   canale        livello
 *  c1 2026-10-01  10.000    20,0  casa          65%
 *  c2 2026-10-03  10.150    22,5  casa          65%   → I1 = c1→c2
 *  c3 2026-10-06  10.300    32,0  supercharger  100%  (€17,60)
 *  c4 2026-10-08  10.483    18,0  casa          65%   → I2 = c2→c4 (include c3)
 *  c5 2026-10-10  10.620    20,6  casa          ?     (livello sconosciuto)
 *  c6 2026-10-12  10.760    21,0  casa          65%   → I3 = c4→c6 (include c5)
 *  h1 2026-07-02  —         69,3  electroverse  —     storico (€35,51): non entra negli intervalli
 *
 * Calcoli a mano:
 *  I1: 150 km, 22,5 kWh → 6,6667 km/kWh, 15,000 kWh/100 km; costo 22,5×0,25 = 5,625 → 563 cent.
 *  I2: 333 km, 32,0+18,0 = 50,0 kWh → 6,6600 km/kWh, 15,015 kWh/100 km; costo 1760+450 = 2210 cent.
 *  I3: 277 km, 20,6+21,0 = 41,6 kWh → 6,6587 km/kWh, 15,018 kWh/100 km; costo 515+525 = 1040 cent.
 *  Totale 65%: 760 km, 114,1 kWh → 6,6608 km/kWh, 15,013 kWh/100 km; 3813 cent → 5,017 cent/km.
 *  Spesa per canale (tutto): casa 500+563+450+515+525 = 2553; supercharger 1760; electroverse 3551.
 */
import type { Charge } from '../../src/domain/types';
import { defaultSettings } from '../../src/domain/channels';

export const SETTINGS = { ...defaultSettings('u'), defaultHomePriceE4: 2500 };

export const CTX = {
  channels: SETTINGS.channels,
  homePrices: [],
  defaultHomePriceE4: 2500,
};

const base = {
  kind: 'live' as const,
  costCents: null,
  energySource: 'manual' as const,
  wallboxSessionKey: null,
  notes: '',
  createdAt: '',
  updatedAt: '',
};

const c = (
  id: string,
  day: string,
  odometerKm: number | null,
  kWh: number,
  channelId: string,
  levelPct: number | null,
  costCents: number | null = null,
  kind: Charge['kind'] = 'live',
): Charge => ({
  ...base,
  id,
  at: `${day}T20:00:00+02:00`,
  odometerKm,
  energyWh: Math.round(kWh * 1000),
  channelId,
  levelPct,
  costCents,
  kind,
});

export const CHARGES: Charge[] = [
  c('c1', '2026-10-01', 10000, 20.0, 'casa', 65),
  c('c2', '2026-10-03', 10150, 22.5, 'casa', 65),
  c('c3', '2026-10-06', 10300, 32.0, 'supercharger', 100, 1760),
  c('c4', '2026-10-08', 10483, 18.0, 'casa', 65),
  c('c5', '2026-10-10', 10620, 20.6, 'casa', null),
  c('c6', '2026-10-12', 10760, 21.0, 'casa', 65),
  c('h1', '2026-07-02', null, 69.3, 'electroverse', null, 3551, 'history'),
];

export const EXPECTED_INTERVALS = [
  { start: 'c1', end: 'c2', km: 150, energyWh: 22500, kmPerKwh: 6.6667, kWhPer100km: 15.0, costCents: 563, includesOtherLevels: false },
  { start: 'c2', end: 'c4', km: 333, energyWh: 50000, kmPerKwh: 6.66, kWhPer100km: 15.015, costCents: 2210, includesOtherLevels: true },
  { start: 'c4', end: 'c6', km: 277, energyWh: 41600, kmPerKwh: 6.6587, kWhPer100km: 15.0181, costCents: 1040, includesOtherLevels: true },
];

export const EXPECTED_TOTAL_65 = {
  km: 760,
  energyWh: 114100,
  kmPerKwh: 6.6608,
  kWhPer100km: 15.0132,
  costCents: 3813,
  costPerKmCents: 5.0171,
};

export const NOW = new Date('2026-10-20T12:00:00+02:00');
