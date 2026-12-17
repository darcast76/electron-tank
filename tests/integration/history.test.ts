import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/data/db';
import { pendingEntries } from '../../src/data/outbox';
import {
  addCharge,
  BaselineValidationError,
  ChargeValidationError,
  importHistory,
  saveBaseline,
} from '../../src/data/repositories';
import { getSettings } from '../../src/data/settings';
import { parseHistoryCsv, parseHistoryRows } from '../../src/domain/history';

const FILE = readFileSync('tests/fixtures/storico/esempio.csv', 'utf-8');

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('storico e punto zero nel DB (FR-010, FR-024)', () => {
  it('import della fixture: 8 ricariche storiche in coda, reimport senza duplicati', async () => {
    const { channels } = await getSettings();
    const first = parseHistoryRows(parseHistoryCsv(FILE).rows, null, [], channels);
    expect(await importHistory(first.charges)).toBe(8);
    const all = await db.charges.toArray();
    expect(
      all.every(
        (c) => c.kind === 'history' && c.energySource === 'import' && c.odometerKm === null,
      ),
    ).toBe(true);
    expect((await pendingEntries()).filter((e) => e.entity === 'charge')).toHaveLength(8);

    const again = parseHistoryRows(parseHistoryCsv(FILE).rows, null, all, channels);
    expect(again.alreadyImported).toBe(8);
    expect(await importHistory(again.charges)).toBe(0);
    expect(await db.charges.count()).toBe(8);
  });

  it('punto zero: salvato, accodato e validato rispetto alle ricariche', async () => {
    await addCharge(
      {
        at: '2026-12-17T19:42:00+01:00',
        kind: 'live',
        odometerKm: 12700,
        energyWh: 20000,
        channelId: 'casa',
        levelPct: 65,
        costCents: null,
        notes: '',
      },
      { now: new Date('2026-12-17T20:00:00+01:00') },
    );
    const input = {
      date: '2026-12-17',
      odometerKm: 12600,
      energyByChannelWh: { casa: 1420000 },
      offChannelWh: 55000,
      totalCostCents: null,
    };
    const b = await saveBaseline(input);
    expect(b.id).toBe('baseline');
    expect((await pendingEntries()).map((e) => e.key)).toContain('baseline:baseline');
    await expect(saveBaseline({ ...input, odometerKm: 13000 })).rejects.toBeInstanceOf(
      BaselineValidationError,
    );
  });

  it('ricarica storica manuale dopo il punto zero rifiutata', async () => {
    await saveBaseline({
      date: '2026-09-30',
      odometerKm: 12000,
      energyByChannelWh: {},
      offChannelWh: 0,
      totalCostCents: null,
    });
    const draft = {
      at: '2026-10-05T10:00:00+02:00',
      kind: 'history' as const,
      odometerKm: null,
      energyWh: 30000,
      channelId: 'supercharger',
      levelPct: null,
      costCents: 1650,
      notes: '',
    };
    await expect(
      addCharge(draft, { now: new Date('2026-12-17T10:00:00+01:00') }),
    ).rejects.toBeInstanceOf(ChargeValidationError);
    await expect(
      addCharge(
        { ...draft, at: '2026-09-20T10:00:00+02:00' },
        { now: new Date('2026-12-17T10:00:00+01:00') },
      ),
    ).resolves.toMatchObject({ kind: 'history', odometerKm: null });
  });
});
