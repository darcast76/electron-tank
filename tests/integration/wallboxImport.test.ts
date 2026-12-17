import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/data/db';
import { pendingEntries } from '../../src/data/outbox';
import { addCharge, ChargeValidationError } from '../../src/data/repositories';
import { applyWallboxImport, importedSessionKeys } from '../../src/data/wallboxImport';
import {
  buildEpisodes,
  matchEpisodes,
  normalizeRows,
  parseWallboxCsv,
} from '../../src/domain/wallbox';
import type { WallboxEpisode } from '../../src/domain/types';

const FILE = readFileSync('tests/fixtures/wallbox/rapporto-ricariche-esempio.csv', 'utf-8');
const NOW = new Date('2024-03-22T10:00:00+01:00');
let episodes: WallboxEpisode[];

async function preview(baselineDate: string | null = null) {
  return matchEpisodes(episodes, await db.charges.toArray(), await importedSessionKeys(), {
    baselineDate,
    homeChannelIds: ['casa'],
  });
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  const parsed = parseWallboxCsv(FILE);
  ({ episodes } = await buildEpisodes(normalizeRows(parsed.rows, parsed.adapter!).sessions));
});

describe('applicazione dell’import wallbox (FR-022, FR-023)', () => {
  it('correzione dei kWh, marcatura "wallbox", coda e reimport idempotente', async () => {
    const c = await addCharge(
      {
        at: new Date(2024, 2, 21, 8, 30).toISOString(),
        kind: 'live',
        odometerKm: 9000,
        energyWh: 13000,
        channelId: 'casa',
        levelPct: 65,
        costCents: null,
        notes: '',
      },
      { now: NOW },
    );
    await db.outbox.clear();
    const p = await preview();
    expect(p.corrections).toHaveLength(1);

    const res = await applyWallboxImport(
      {
        fileName: 'r.csv',
        corrections: p.corrections,
        additions: [],
        history: [],
        discarded: [p.unmatched[0]!],
      },
      { now: NOW },
    );
    expect(res).toEqual({ corrected: 1, added: 0, history: 0, discarded: 1 });
    expect(await db.charges.get(c.id)).toMatchObject({
      energyWh: 13102,
      energySource: 'wallbox',
      wallboxSessionKey: p.corrections[0]!.episode.key,
    });
    expect((await pendingEntries()).map((e) => e.key)).toEqual([`charge:${c.id}`]);
    const rec = await db.wallboxImports.get(p.corrections[0]!.episode.key);
    expect(rec).toMatchObject({ outcome: 'corrected', chargeId: c.id, fileName: 'r.csv' });

    const again = await preview();
    expect(again.corrections).toEqual([]);
    expect(again.alreadyImported).toBe(2);
    expect(again.unmatched).toHaveLength(62);
  });

  it('storico casalingo: gli episodi fino al punto zero diventano ricariche storiche', async () => {
    const p = await preview('2024-12-31');
    expect(p.history).toHaveLength(64);
    await applyWallboxImport({
      fileName: 'r.csv',
      corrections: [],
      additions: [],
      history: p.history,
      discarded: [],
    });
    const all = await db.charges.toArray();
    expect(all).toHaveLength(64);
    expect(
      all.every(
        (c) => c.kind === 'history' && c.energySource === 'wallbox' && c.channelId === 'casa',
      ),
    ).toBe(true);
    expect(all.reduce((a, c) => a + c.energyWh, 0)).toBe(1386521);
    expect(all.find((c) => c.energyWh === 11446)?.notes).toBe('wallbox: 3 sessioni unite');
    expect((await preview('2024-12-31')).alreadyImported).toBe(64);
  });

  it('aggiunta di un episodio non abbinato come ricarica rilevata, con validazione', async () => {
    const p = await preview();
    const ep = p.unmatched[p.unmatched.length - 1]!;
    await applyWallboxImport(
      {
        fileName: 'r.csv',
        corrections: [],
        additions: [{ episode: ep, odometerKm: 12000, levelPct: 65 }],
        history: [],
        discarded: [],
      },
      { now: NOW },
    );
    expect(await db.charges.toArray()).toMatchObject([
      {
        kind: 'live',
        odometerKm: 12000,
        energyWh: ep.energyWh,
        energySource: 'wallbox',
        at: ep.end,
      },
    ]);
    await expect(
      applyWallboxImport({
        fileName: 'r.csv',
        corrections: [],
        additions: [{ episode: p.unmatched[0]!, odometerKm: 13000, levelPct: 65 }],
        history: [],
        discarded: [],
      }),
    ).rejects.toBeInstanceOf(ChargeValidationError);
  });
});
