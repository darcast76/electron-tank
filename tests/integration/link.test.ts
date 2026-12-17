import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/data/db';
import { getSettings } from '../../src/data/settings';
import { pendingEntries } from '../../src/data/outbox';
import { createHttpClient } from '../../src/sync/http';
import { linkGoogle } from '../../src/sync/link';
import { RICARICHE_HEADERS } from '../../src/sync/sheetMapping';
import { FakeGoogle } from '../support/fakeGoogle';
import { fakeToken, setupGoogleServer } from '../support/mswGoogle';

const { server, state } = setupGoogleServer();
const auth = fakeToken();
const http = createHttpClient({ auth, sleep: async () => {} });

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());
afterEach(() => server.resetHandlers());
beforeEach(async () => {
  state.fake = new FakeGoogle();
  state.faults = [];
  await db.delete();
  await db.open();
});

describe('primo collegamento a Google (contracts/sync-protocol.md)', () => {
  it('crea cartella e foglio con 4 schede, intestazioni e riga 1 bloccata', async () => {
    const res = await linkGoogle({ http, auth });
    expect(res.created).toBe(true);

    const fake = state.fake;
    expect(fake.files.map((f) => [f.name, f.appProperties.consumiTesla])).toEqual([
      ['Consumi Tesla', 'folder'],
      ['Consumi Tesla', 'spreadsheet'],
    ]);
    expect(fake.files[1]?.parents).toEqual([fake.files[0]?.id]);
    expect(fake.spreadsheet?.map((s) => s.title)).toEqual([
      'Ricariche',
      'PrezziCasa',
      'PuntoZero',
      'Impostazioni',
    ]);
    expect(fake.spreadsheet?.every((s) => s.frozenRows === 1)).toBe(true);
    expect(fake.sheet('Ricariche')?.rows[0]).toEqual([...RICARICHE_HEADERS]);

    const google = (await getSettings()).google;
    expect(google?.spreadsheetId).toBe(fake.files[1]?.id);
    expect(google?.sheetIds.Ricariche).toBe(0);
    expect(new Set(Object.values(google!.sheetIds)).size).toBe(4);
    // le impostazioni sono accodate per la scheda Impostazioni
    expect((await pendingEntries()).map((e) => e.key)).toEqual(['settings:settings']);
  });

  it('se il foglio esiste già (altro dispositivo) lo riusa senza crearne un altro', async () => {
    await linkGoogle({ http, auth });
    await db.delete();
    await db.open();
    const res = await linkGoogle({ http, auth });
    expect(res.created).toBe(false);
    expect(state.fake.files).toHaveLength(2);
    expect(state.fake.spreadsheet).toHaveLength(4);
  });
});
