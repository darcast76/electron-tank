import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/data/db';
import { enqueue, pendingEntries } from '../../src/data/outbox';
import { getSettings, updateSettings } from '../../src/data/settings';
import type { Charge } from '../../src/domain/types';
import { createHttpClient } from '../../src/sync/http';
import { linkGoogle } from '../../src/sync/link';
import { createSyncEngine } from '../../src/sync/syncEngine';
import { FakeGoogle } from '../support/fakeGoogle';
import { fakeToken, setupGoogleServer } from '../support/mswGoogle';

const { server, state } = setupGoogleServer();
const auth = fakeToken();
const http = createHttpClient({ auth, sleep: async () => {} });

const charge = (id: string, p: Partial<Charge> = {}): Charge => ({
  id,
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
  createdAt: '2026-12-17T19:42:00+01:00',
  updatedAt: '2026-12-17T19:42:00+01:00',
  ...p,
});

async function save(c: Charge) {
  await db.transaction('rw', db.charges, db.outbox, async () => {
    await db.charges.put(c);
    await enqueue('charge', c.id, 'upsert');
  });
}

/** Primo dispositivo: dati completi già sul foglio. */
async function seedSheet() {
  await linkGoogle({ http, auth });
  await updateSettings({ defaultHomePriceE4: 2800, batteryUsableWh: 60000 });
  await save(charge('a'));
  await save(
    charge('h', {
      kind: 'history',
      odometerKm: null,
      levelPct: null,
      channelId: 'electroverse',
      costCents: 3551,
      energyWh: 69300,
      energySource: 'import',
      at: '2026-07-02T18:37:00+02:00',
    }),
  );
  await db.transaction('rw', db.homePrices, db.baseline, db.outbox, async () => {
    await db.homePrices.put({
      month: '2026-11',
      priceE4: 2800,
      status: 'bill',
      updatedAt: '2026-12-01T10:00:00+01:00',
    });
    await db.baseline.put({
      id: 'baseline',
      date: '2026-12-17',
      odometerKm: 12600,
      energyByChannelWh: { casa: 1420000, supercharger: 480000, electroverse: 95000 },
      offChannelWh: 55000,
      totalCostCents: 61200,
      updatedAt: '2026-12-17T10:00:00+01:00',
    });
    await enqueue('homePrice', '2026-11', 'upsert');
    await enqueue('baseline', 'baseline', 'upsert');
  });
  await createSyncEngine({ http, auth }).run();
  expect(await pendingEntries()).toEqual([]);
}

async function wipeDevice() {
  await db.delete();
  await db.open();
}

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());
afterEach(() => server.resetHandlers());
beforeEach(async () => {
  state.fake = new FakeGoogle();
  state.faults = [];
  await wipeDevice();
});

describe('ripristino dal foglio (contracts/sync-protocol.md, SC-004)', () => {
  it('nuovo dispositivo: importa tutto senza creare voci di coda', async () => {
    await seedSheet();
    await wipeDevice();
    const res = await linkGoogle({ http, auth });
    expect(res.created).toBe(false);
    expect(res.restored).toMatchObject({
      charges: 2,
      homePrices: 1,
      baseline: true,
      settings: true,
      invalid: [],
    });

    expect(await db.charges.get('a')).toMatchObject({
      odometerKm: 12940,
      energyWh: 22400,
      kind: 'live',
    });
    expect(await db.charges.get('h')).toMatchObject({
      kind: 'history',
      odometerKm: null,
      costCents: 3551,
    });
    expect(await db.homePrices.get('2026-11')).toMatchObject({ priceE4: 2800, status: 'bill' });
    expect(await db.baseline.get('baseline')).toMatchObject({
      odometerKm: 12600,
      offChannelWh: 55000,
      totalCostCents: 61200,
      energyByChannelWh: { casa: 1420000, supercharger: 480000, electroverse: 95000 },
    });
    const s = await getSettings();
    expect(s.defaultHomePriceE4).toBe(2800);
    expect(s.batteryUsableWh).toBe(60000);
    expect(s.google).not.toBeNull();
    expect(await pendingEntries()).toEqual([]);
  });

  it('dispositivo con dati: unione per id, vince aggiornato_il più recente, gli id solo locali vanno in coda', async () => {
    await seedSheet();
    await wipeDevice();
    // dati locali creati prima del collegamento
    await save(charge('a', { energyWh: 99000, updatedAt: '2026-12-01T00:00:00+01:00' })); // più vecchio del foglio
    await save(charge('solo-locale', { odometerKm: 13000 }));
    const res = await linkGoogle({ http, auth });
    expect(res.restored?.charges).toBe(2);
    expect((await db.charges.get('a'))?.energyWh).toBe(22400);
    expect(await db.charges.get('solo-locale')).toBeDefined();
    expect((await pendingEntries()).map((e) => e.key)).toContain('charge:solo-locale');
  });

  it('righe non valide elencate e saltate', async () => {
    await seedSheet();
    state.fake.sheet('Ricariche')!.rows.push(['rotta', 'x', 'y']);
    await wipeDevice();
    const res = await linkGoogle({ http, auth });
    expect(res.restored?.charges).toBe(2);
    expect(res.restored?.invalid).toEqual([
      { sheet: 'Ricariche', line: 4, reason: 'riga non valida' },
    ]);
  });
});
