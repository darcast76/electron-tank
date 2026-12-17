import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/data/db';
import { enqueue, pendingEntries } from '../../src/data/outbox';
import type { Charge } from '../../src/domain/types';
import { AuthRequiredError } from '../../src/sync/googleAuth';
import { createHttpClient } from '../../src/sync/http';
import { linkGoogle } from '../../src/sync/link';
import { createSyncEngine } from '../../src/sync/syncEngine';
import { FakeGoogle } from '../support/fakeGoogle';
import { fakeToken, setupGoogleServer } from '../support/mswGoogle';

const { server, state } = setupGoogleServer();
const auth = fakeToken();
const http = createHttpClient({ auth, sleep: async () => {} });

const charge = (id: string, odometerKm: number, energyWh = 20000): Charge => ({
  id,
  at: '2026-12-17T19:42:00+01:00',
  kind: 'live',
  odometerKm,
  energyWh,
  channelId: 'casa',
  levelPct: 65,
  costCents: null,
  energySource: 'manual',
  wallboxSessionKey: null,
  notes: '',
  createdAt: '2026-12-17T19:42:00+01:00',
  updatedAt: '2026-12-17T19:42:00+01:00',
});

async function save(c: Charge) {
  await db.transaction('rw', db.charges, db.outbox, async () => {
    await db.charges.put(c);
    await enqueue('charge', c.id, 'upsert');
  });
}

async function remove(id: string) {
  await db.transaction('rw', db.charges, db.outbox, async () => {
    await db.charges.delete(id);
    await enqueue('charge', id, 'delete');
  });
}

const ids = () => state.fake.dataRows('Ricariche').map((r) => r[0]);

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());
afterEach(() => server.resetHandlers());
beforeEach(async () => {
  state.fake = new FakeGoogle();
  state.faults = [];
  await db.delete();
  await db.open();
  await linkGoogle({ http, auth });
});

describe('motore di sincronizzazione (FR-013, SC-003)', () => {
  it('aggiunge righe nuove e aggiorna quelle esistenti per id', async () => {
    const engine = createSyncEngine({ http, auth });
    await save(charge('a', 12700));
    await save(charge('b', 12800));
    await engine.run();
    expect(ids()).toEqual(['a', 'b']);
    expect(await pendingEntries()).toEqual([]);
    expect(engine.getStatus()).toMatchObject({ linked: true, error: null });
    expect(engine.getStatus().lastSuccessAt).not.toBeNull();

    await save({ ...charge('a', 12700, 25000), updatedAt: '2026-12-17T20:00:00+01:00' });
    await engine.run();
    const rows = state.fake.dataRows('Ricariche');
    expect(rows).toHaveLength(2);
    expect(rows[0]?.[3]).toBe(25);
    // le impostazioni sono finite nella loro scheda
    expect(state.fake.dataRows('Impostazioni')[0]).toEqual(['schema', '1']);
  });

  it('elimina le righe dal basso verso l’alto', async () => {
    const engine = createSyncEngine({ http, auth });
    for (const [i, id] of ['a', 'b', 'c', 'd'].entries()) await save(charge(id, 12700 + i));
    await engine.run();
    await remove('b');
    await remove('d');
    await engine.run();
    expect(ids()).toEqual(['a', 'c']);
    // eliminare di nuovo un id già assente non è un errore
    await db.transaction('rw', db.outbox, () => enqueue('charge', 'b', 'delete'));
    await engine.run();
    expect(engine.getStatus().error).toBeNull();
    expect(ids()).toEqual(['a', 'c']);
  });

  it('risposta dell’append persa: il ciclo successivo non duplica', async () => {
    const engine = createSyncEngine({ http, auth });
    await save(charge('a', 12700));
    state.faults.push({
      match: (m, u) => m === 'POST' && u.includes('Ricariche') && u.includes(':append'),
      kind: 'drop',
      times: 6,
    });
    await engine.run();
    expect(engine.getStatus().error?.kind).toBe('network');
    expect(ids()).toEqual(['a']); // la riga è arrivata comunque
    expect((await pendingEntries())[0]?.attempts).toBe(1);

    state.faults = [];
    await engine.run();
    expect(ids()).toEqual(['a']);
    expect(await pendingEntries()).toEqual([]);
    expect(engine.getStatus().error).toBeNull();
  });

  it('risposta della delete persa: nessuna riga sbagliata eliminata', async () => {
    const engine = createSyncEngine({ http, auth });
    for (const [i, id] of ['a', 'b', 'c'].entries()) await save(charge(id, 12700 + i));
    await engine.run();
    await remove('a');
    state.faults.push({
      match: (m, u) => m === 'POST' && u.endsWith(':batchUpdate'),
      kind: 'drop',
      times: 1,
    });
    await engine.run();
    expect(ids()).toEqual(['b', 'c']);
    await engine.run();
    expect(ids()).toEqual(['b', 'c']);
    expect(await pendingEntries()).toEqual([]);
  });

  it('rete instabile: dopo i tentativi la voce resta in coda', async () => {
    const engine = createSyncEngine({ http, auth });
    await save(charge('a', 12700));
    state.faults.push({ match: () => true, kind: 'network', times: 100 });
    await engine.run();
    expect(engine.getStatus().error?.kind).toBe('network');
    expect((await pendingEntries()).map((e) => e.key)).toContain('charge:a');
    expect(ids()).toEqual([]);
  });

  it('429 viene superato con il backoff', async () => {
    const engine = createSyncEngine({ http, auth });
    await save(charge('a', 12700));
    state.faults.push({ match: (m) => m === 'GET', kind: 429, times: 2 });
    await engine.run();
    expect(engine.getStatus().error).toBeNull();
    expect(ids()).toEqual(['a']);
  });

  it('token non rinnovabile → stato "riconnetti", coda intatta', async () => {
    const noToken = {
      getToken: async () => {
        throw new AuthRequiredError('consenso');
      },
      invalidate() {},
      hasToken: () => false,
    };
    const engine = createSyncEngine({ http: createHttpClient({ auth: noToken }), auth: noToken });
    await save(charge('a', 12700));
    await engine.run();
    expect(engine.getStatus().error?.kind).toBe('auth');
    expect(await pendingEntries()).toHaveLength(2);
  });

  it('401 ripetuto → stato "riconnetti"', async () => {
    const engine = createSyncEngine({ http, auth });
    await save(charge('a', 12700));
    state.faults.push({ match: () => true, kind: 401, times: 2 });
    await engine.run();
    expect(engine.getStatus().error?.kind).toBe('auth');
  });

  it('foglio eliminato (404) → stato "foglio non trovato"', async () => {
    const engine = createSyncEngine({ http, auth });
    await save(charge('a', 12700));
    state.fake.spreadsheets.clear();
    await engine.run();
    expect(engine.getStatus().error?.kind).toBe('notFound');
    expect(await pendingEntries()).toHaveLength(2);
  });

  it('entità modificata durante il ciclo resta in coda per il successivo', async () => {
    const engine = createSyncEngine({ http, auth });
    await save(charge('a', 12700));
    let edited = false;
    state.faults.push({
      match: (m, u) => {
        if (!edited && m === 'POST' && u.includes(':append')) {
          edited = true;
          void save({ ...charge('a', 12700, 30000), updatedAt: '2026-12-17T21:00:00+01:00' });
        }
        return false;
      },
      kind: 'network',
      times: 1,
    });
    await engine.run();
    await new Promise((r) => setTimeout(r, 20));
    expect((await pendingEntries()).map((e) => e.key)).toContain('charge:a');
    await engine.run();
    expect(state.fake.dataRows('Ricariche')[0]?.[3]).toBe(30);
    expect(await pendingEntries()).toEqual([]);
  });

  it('offline o non collegato: nessuna chiamata', async () => {
    await save(charge('a', 12700));
    const before = state.fake.requests.length;
    await createSyncEngine({ http, auth, isOnline: () => false }).run();
    expect(state.fake.requests.length).toBe(before);
  });

  it('richieste concorrenti vengono accodate in un unico ciclo successivo', async () => {
    const engine = createSyncEngine({ http, auth });
    await save(charge('a', 12700));
    const p1 = engine.run();
    await save(charge('b', 12800));
    const p2 = engine.run();
    await Promise.all([p1, p2]);
    expect(ids().sort()).toEqual(['a', 'b']);
  });

  it('prezzi di casa e punto zero finiscono nelle loro schede (con intestazione per canale)', async () => {
    const engine = createSyncEngine({ http, auth });
    await db.transaction('rw', db.homePrices, db.baseline, db.outbox, async () => {
      await db.homePrices.put({ month: '2026-11', priceE4: 2800, status: 'bill', updatedAt: 'u' });
      await db.baseline.put({
        id: 'baseline',
        date: '2026-12-17',
        odometerKm: 12600,
        energyByChannelWh: { casa: 1420000, supercharger: 480000, electroverse: 95000 },
        offChannelWh: 55000,
        totalCostCents: null,
        updatedAt: 'u',
      });
      await enqueue('homePrice', '2026-11', 'upsert');
      await enqueue('baseline', 'baseline', 'upsert');
    });
    await engine.run();
    expect(state.fake.dataRows('PrezziCasa')[0]?.slice(0, 4)).toEqual([
      '2026-11',
      'novembre 2026',
      0.28,
      'bolletta',
    ]);
    expect(state.fake.sheet('PuntoZero')?.rows[0]?.[3]).toBe('kWh Casa');
    expect(state.fake.dataRows('PuntoZero')[0]?.[2]).toBe(12600);

    // entità sparite dal DB → righe eliminate
    await db.transaction('rw', db.homePrices, db.outbox, async () => {
      await db.homePrices.delete('2026-11');
      await enqueue('homePrice', '2026-11', 'upsert');
    });
    await engine.run();
    expect(state.fake.dataRows('PrezziCasa')).toEqual([]);
  });

  it('errore di mappatura (400) su una scheda non blocca le altre', async () => {
    const engine = createSyncEngine({ http, auth });
    await save(charge('a', 12700));
    state.faults.push({
      match: (m, u) => m === 'GET' && u.includes('Ricariche'),
      kind: 400,
      times: 1,
    });
    await engine.run();
    expect(engine.getStatus().error?.kind).toBe('mapping');
    expect(state.fake.dataRows('Impostazioni').length).toBeGreaterThan(0);
    expect((await pendingEntries()).map((e) => e.key)).toEqual(['charge:a']);
    expect((await pendingEntries())[0]?.lastError).toBe('Dati non accettati dal foglio');
  });

  it('non collegato: stato linked=false; reconnect chiede il consenso e riparte', async () => {
    await db.settings.update('settings', { google: null });
    const engine = createSyncEngine({ http, auth });
    const seen: boolean[] = [];
    const off = engine.subscribe((s) => seen.push(s.linked));
    await engine.run();
    expect(engine.getStatus().linked).toBe(false);
    off();
    expect(seen).toContain(false);

    let interactive = false;
    const a2 = {
      ...auth,
      getToken: async (o?: { interactive?: boolean }) => ((interactive ||= !!o?.interactive), 't'),
    };
    const e2 = createSyncEngine({ http, auth: a2 });
    await e2.reconnect();
    expect(interactive).toBe(true);

    const failing = {
      ...auth,
      getToken: async () => {
        throw new AuthRequiredError('negato');
      },
    };
    const e3 = createSyncEngine({ http, auth: failing });
    await e3.reconnect();
    expect(e3.getStatus().error?.kind).toBe('auth');
  });
});
