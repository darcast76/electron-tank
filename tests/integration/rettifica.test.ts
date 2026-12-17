import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/data/db';
import { pendingEntries } from '../../src/data/outbox';
import { addCharge, HomePriceValidationError, setHomePrice } from '../../src/data/repositories';
import { updateSettings } from '../../src/data/settings';
import { createHttpClient } from '../../src/sync/http';
import { linkGoogle } from '../../src/sync/link';
import { createSyncEngine } from '../../src/sync/syncEngine';
import { FakeGoogle } from '../support/fakeGoogle';
import { fakeToken, setupGoogleServer } from '../support/mswGoogle';

const { server, state } = setupGoogleServer();
const auth = fakeToken();
const http = createHttpClient({ auth, sleep: async () => {} });
const NOW = new Date('2026-12-17T10:00:00+01:00');

async function charge(
  at: string,
  odometerKm: number,
  channelId = 'casa',
  costCents: number | null = null,
) {
  return addCharge(
    {
      at,
      kind: 'live',
      odometerKm,
      energyWh: 18000,
      channelId,
      levelPct: 65,
      costCents,
      notes: '',
    },
    { now: NOW },
  );
}

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());
afterEach(() => server.resetHandlers());
beforeEach(async () => {
  state.fake = new FakeGoogle();
  state.faults = [];
  await db.delete();
  await db.open();
});

describe('rettifica nel DB e sul foglio (FR-009)', () => {
  it('accoda le ricariche Casa del mese e dei mesi senza prezzo proprio, e la riga PrezziCasa', async () => {
    await updateSettings({ defaultHomePriceE4: 2500 });
    const n1 = await charge('2026-11-03T20:00:00+01:00', 11000);
    const n2 = await charge('2026-11-10T20:00:00+01:00', 11200);
    const sc = await charge('2026-11-12T20:00:00+01:00', 11300, 'supercharger', 990);
    const d1 = await charge('2026-12-05T20:00:00+01:00', 11500);
    const o1 = await charge('2026-10-20T20:00:00+02:00', 10800);
    await db.outbox.clear();

    const p = await setHomePrice('2026-11', 2800, { now: NOW });
    expect(p).toMatchObject({ month: '2026-11', priceE4: 2800, status: 'bill' });
    const keys = (await pendingEntries()).map((e) => e.key).sort();
    expect(keys).toEqual(
      [`charge:${d1.id}`, `charge:${n1.id}`, `charge:${n2.id}`, 'homePrice:2026-11'].sort(),
    );
    expect(keys).not.toContain(`charge:${sc.id}`);
    expect(keys).not.toContain(`charge:${o1.id}`);

    await expect(setHomePrice('2026-11', 0)).rejects.toBeInstanceOf(HomePriceValidationError);
  });

  it('il foglio mostra costo, prezzo e "Costo provvisorio = NO" dopo la rettifica', async () => {
    await linkGoogle({ http, auth });
    await updateSettings({ defaultHomePriceE4: 2500 });
    await charge('2026-11-03T20:00:00+01:00', 11000);
    const engine = createSyncEngine({ http, auth });
    await engine.run();
    expect(state.fake.dataRows('Ricariche')[0]?.slice(6, 9)).toEqual([4.5, 0.25, 'SÌ']);

    await setHomePrice('2026-11', 2800, { now: NOW });
    await engine.run();
    expect(state.fake.dataRows('Ricariche')[0]?.slice(6, 9)).toEqual([5.04, 0.28, 'NO']);
    expect(state.fake.dataRows('PrezziCasa')[0]?.slice(0, 4)).toEqual([
      '2026-11',
      'novembre 2026',
      0.28,
      'bolletta',
    ]);
    expect(await pendingEntries()).toEqual([]);
  });
});
