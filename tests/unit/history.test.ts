import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseHistoryCsv, parseHistoryRows } from '../../src/domain/history';
import type { Charge } from '../../src/domain/types';
import { SETTINGS } from '../fixtures/dataset-verifica';

const FILE = readFileSync('tests/fixtures/storico/esempio.csv', 'utf-8');
const channels = SETTINGS.channels;

const asCharges = (drafts: ReturnType<typeof parseHistoryRows>['charges']): Charge[] =>
  drafts.map((d, i) => ({
    ...d,
    id: `x${i}`,
    energySource: 'import',
    wallboxSessionKey: null,
    createdAt: '',
    updatedAt: '',
  }));

describe('import delle ricariche storiche (FR-024, contracts/storico-csv.md)', () => {
  it('fixture: 8 ricariche storiche, 173.560 Wh, 9.502 centesimi', () => {
    const r = parseHistoryRows(parseHistoryCsv(FILE).rows, null, [], channels);
    expect(r.invalid).toEqual([]);
    expect(r.alreadyImported).toBe(0);
    expect(r.charges).toHaveLength(8);
    expect(r.charges.reduce((a, c) => a + c.energyWh, 0)).toBe(173560);
    expect(r.charges.reduce((a, c) => a + (c.costCents ?? 0), 0)).toBe(9502);
    expect(r.charges[0]).toMatchObject({
      kind: 'history',
      odometerKm: null,
      levelPct: null,
      channelId: 'electroverse',
      energyWh: 200,
      costCents: 10,
      notes: 'Colonnina A',
    });
    expect(new Date(r.charges[0]!.at).getTime()).toBe(new Date(2023, 9, 3, 8, 32).getTime());
  });

  it('reimport dello stesso file: 0 nuove, 8 già importate', () => {
    const first = parseHistoryRows(parseHistoryCsv(FILE).rows, null, [], channels);
    const again = parseHistoryRows(
      parseHistoryCsv(FILE).rows,
      null,
      asCharges(first.charges),
      channels,
    );
    expect(again.charges).toEqual([]);
    expect(again.alreadyImported).toBe(8);
  });

  it('righe non valide con numero di riga e motivo', () => {
    const csv = [
      'data;canale;kwh;costo_eur;note',
      '2023-10-03 08:32;electroverse;20,3;;senza costo',
      '2023-10-04 08:32;boh;20,3;10,00;',
      '2023-10-05 08:32;supercharger;0;10,00;',
      '2023-10-06 08:32;supercharger;101;10,00;',
      '03/10/2023;supercharger;10;5,00;',
      '2023-10-07 08:32;casa;10;3,00;',
      '2023-10-08 08:32;casa;10;;ok',
    ].join('\n');
    const r = parseHistoryRows(parseHistoryCsv(csv).rows, null, [], channels);
    expect(r.invalid.map((i) => i.line)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(r.invalid[0]?.reason).toContain('costo');
    expect(r.charges).toHaveLength(1);
    expect(r.charges[0]).toMatchObject({ channelId: 'casa', costCents: null, energyWh: 10000 });
  });

  it('data successiva al punto zero rifiutata', () => {
    const r = parseHistoryRows(parseHistoryCsv(FILE).rows, '2023-11-10', [], channels);
    expect(r.charges).toHaveLength(5);
    expect(r.invalid).toHaveLength(3);
    expect(r.invalid[0]?.reason).toContain('punto zero');
  });

  it('intestazioni sbagliate → errore di formato', () => {
    const r = parseHistoryCsv('Data,Canale\n1,2');
    expect(r.formatError).toContain('intestazioni');
  });
});
