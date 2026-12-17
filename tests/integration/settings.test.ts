import { beforeEach, describe, expect, it } from 'vitest';
import { db, requestPersistentStorage } from '../../src/data/db';
import { pendingEntries } from '../../src/data/outbox';
import {
  getSettings,
  setGoogleLink,
  SettingsValidationError,
  updateSettings,
} from '../../src/data/settings';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('impostazioni', () => {
  it('valori predefiniti finché non si salva', async () => {
    expect((await getSettings()).batteryUsableWh).toBe(75000);
    expect(await db.settings.count()).toBe(0);
  });

  it('salva, accoda per il foglio e rifiuta valori non validi', async () => {
    const s = await updateSettings(
      { defaultHomePriceE4: 2800 },
      new Date('2026-12-17T10:00:00+01:00'),
    );
    expect(s.defaultHomePriceE4).toBe(2800);
    expect((await getSettings()).defaultHomePriceE4).toBe(2800);
    expect((await pendingEntries()).map((e) => e.key)).toEqual(['settings:settings']);
    await expect(updateSettings({ defaultLevelPct: 0 })).rejects.toBeInstanceOf(
      SettingsValidationError,
    );
    expect((await getSettings()).defaultLevelPct).toBe(65);
  });

  it('il collegamento Google resta solo sul dispositivo', async () => {
    await setGoogleLink({
      folderId: 'f',
      spreadsheetId: 's',
      sheetIds: { Ricariche: 0, PrezziCasa: 1, PuntoZero: 2, Impostazioni: 3 },
      linkedAt: 'x',
    });
    expect((await getSettings()).google?.spreadsheetId).toBe('s');
    expect(await pendingEntries()).toEqual([]);
  });

  it('persistenza dello spazio: nessun errore se il browser non la supporta', async () => {
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });

  it('cambio del prezzo standard o del nome di un canale: riaccoda le ricariche interessate', async () => {
    const put = (id: string, at: string, channelId: string) =>
      db.charges.put({
        id,
        at,
        kind: 'live',
        odometerKm: 10000,
        energyWh: 20000,
        channelId,
        levelPct: 65,
        costCents: channelId === 'casa' ? null : 1000,
        energySource: 'manual',
        wallboxSessionKey: null,
        notes: '',
        createdAt: at,
        updatedAt: at,
      });
    await put('oct', '2026-10-05T20:00:00+02:00', 'casa'); // nessun prezzo: usa lo standard
    await put('dec', '2026-12-05T20:00:00+01:00', 'casa'); // eredita il prezzo di novembre
    await put('sc', '2026-10-06T20:00:00+02:00', 'supercharger');
    await db.homePrices.put({ month: '2026-11', priceE4: 2800, status: 'bill', updatedAt: 'u' });

    await updateSettings({ defaultHomePriceE4: 2500 });
    expect((await pendingEntries()).map((e) => e.key).sort()).toEqual([
      'charge:oct',
      'settings:settings',
    ]);

    await db.outbox.clear();
    const s = await getSettings();
    await updateSettings({
      channels: s.channels.map((c) => (c.id === 'supercharger' ? { ...c, name: 'Tesla SC' } : c)),
    });
    expect((await pendingEntries()).map((e) => e.key).sort()).toEqual([
      'charge:sc',
      'settings:settings',
    ]);

    await db.outbox.clear();
    await updateSettings({ theme: 'dark' });
    expect((await pendingEntries()).map((e) => e.key)).toEqual(['settings:settings']);
  });
});
