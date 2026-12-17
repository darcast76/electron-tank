import { db } from './db';
import { enqueue } from './outbox';
import { notifyLocalChange } from './changes';
import { defaultSettings, validateSettings } from '../domain/channels';
import type { GoogleLink, Settings } from '../domain/types';
import { toIsoWithOffset } from '../domain/units';

/** Impostazioni correnti, con i valori predefiniti se non ancora salvate. */
export async function getSettings(): Promise<Settings> {
  return (await db.settings.get('settings')) ?? defaultSettings(toIsoWithOffset(new Date()));
}

export class SettingsValidationError extends Error {
  constructor(public readonly errors: string[]) {
    super(errors.join(' '));
  }
}

/** Salva le impostazioni modificate dall'utente e le accoda per il foglio. */
export async function updateSettings(
  patch: Partial<Omit<Settings, 'id' | 'google' | 'updatedAt'>>,
  now: Date = new Date(),
): Promise<Settings> {
  const next = await db.transaction('rw', db.settings, db.outbox, async () => {
    const current = await getSettings();
    const updated: Settings = { ...current, ...patch, updatedAt: toIsoWithOffset(now) };
    const errors = validateSettings(updated);
    if (errors.length) throw new SettingsValidationError(errors);
    await db.settings.put(updated);
    await enqueue('settings', 'settings', 'upsert', now);
    return updated;
  });
  notifyLocalChange();
  return next;
}

/** Collegamento a Google (data-model.md Settings.google): resta solo sul dispositivo. */
export async function setGoogleLink(link: GoogleLink | null): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const current = await getSettings();
    await db.settings.put({ ...current, google: link });
  });
}
