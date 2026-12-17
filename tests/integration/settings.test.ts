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
});
