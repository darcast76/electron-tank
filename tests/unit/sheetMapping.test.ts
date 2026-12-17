import { describe, expect, it } from 'vitest';
import {
  baselineToRow,
  chargeToRow,
  headersFor,
  homePriceToRow,
  RICARICHE_HEADERS,
  rowToCharge,
  settingsToRows,
} from '../../src/sync/sheetMapping';
import { columnLetter } from '../../src/sync/sheetsApi';
import { DEFAULT_CHANNELS, defaultSettings } from '../../src/domain/channels';
import type { Charge } from '../../src/domain/types';

const channels = DEFAULT_CHANNELS.map((c) => ({ ...c }));
const ctx = { channels, homePrices: [], defaultHomePriceE4: 2600 };

const casa: Charge = {
  id: 'id-1',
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
  createdAt: '2026-12-17T19:43:00+01:00',
  updatedAt: '2026-12-17T19:43:00+01:00',
};

describe('scheda Ricariche (contracts/google-sheet.md)', () => {
  it('15 colonne con intestazioni in italiano', () => {
    expect(headersFor('Ricariche', channels)).toHaveLength(15);
    expect(RICARICHE_HEADERS[1]).toBe('Data');
    expect(columnLetter(15)).toBe('O');
    expect(columnLetter(27)).toBe('AA');
  });

  it('ricarica Casa → riga leggibile con costo derivato provvisorio', () => {
    expect(chargeToRow(casa, ctx)).toEqual([
      'id-1',
      '2026-12-17 19:42',
      12940,
      22.4,
      'Casa',
      65,
      5.82,
      0.26,
      'SÌ',
      'manuale',
      '',
      '2026-12-17T19:42:00+01:00',
      'casa',
      '',
      '2026-12-17T19:43:00+01:00',
    ]);
  });

  it('ricarica storica: odometro e livello vuoti', () => {
    const row = chargeToRow(
      {
        ...casa,
        kind: 'history',
        odometerKm: null,
        levelPct: null,
        channelId: 'electroverse',
        costCents: 3551,
        energyWh: 69300,
        energySource: 'import',
      },
      ctx,
    );
    expect(row[2]).toBe('');
    expect(row[5]).toBe('');
    expect(row[6]).toBe(35.51);
    expect(row[8]).toBe('NO');
    expect(row[9]).toBe('import');
  });

  it('andata e ritorno riga → ricarica', () => {
    const back = rowToCharge(chargeToRow(casa, ctx), channels);
    expect(back).toMatchObject({ ...casa, createdAt: casa.updatedAt });
    expect(rowToCharge(['', 'x'], channels)).toBeNull();
  });
});

describe('altre schede', () => {
  it('PrezziCasa', () => {
    expect(
      homePriceToRow({ month: '2026-11', priceE4: 2800, status: 'bill', updatedAt: 'u' }),
    ).toEqual(['2026-11', 'novembre 2026', 0.28, 'bolletta', 'u']);
  });

  it('PuntoZero con una colonna per canale e consumo storico', () => {
    const headers = headersFor('PuntoZero', channels);
    expect(headers.slice(3, 6)).toEqual(['kWh Casa', 'kWh Supercharger', 'kWh Electroverse']);
    const row = baselineToRow(
      {
        id: 'baseline',
        date: '2026-12-17',
        odometerKm: 12600,
        energyByChannelWh: { casa: 1420000, supercharger: 480000, electroverse: 95000 },
        offChannelWh: 55000,
        totalCostCents: 61200,
        updatedAt: 'u',
      },
      channels,
    );
    expect(row).toHaveLength(headers.length);
    expect(row.slice(6, 11)).toEqual([55, 2050, 612, 6.15, 16.3]);
  });

  it('Impostazioni come coppie chiave/valore', () => {
    const rows = settingsToRows(defaultSettings('u'));
    expect(rows[0]).toEqual(['schema', '1']);
    expect(rows.find((r) => r[0] === 'batteria_utile_wh')?.[1]).toBe(75000);
    expect(rows.some((r) => r[0] === 'tema')).toBe(false);
  });
});
