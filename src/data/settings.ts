import { db } from './db';
import { enqueue } from './outbox';
import { notifyLocalChange } from './changes';
import { defaultSettings, validateSettings } from '../domain/channels';
import type { GoogleLink, Settings } from '../domain/types';
import { localMonthOf, toIsoWithOffset } from '../domain/units';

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
  const next = await db.transaction(
    'rw',
    [db.settings, db.outbox, db.charges, db.homePrices],
    async () => {
      const current = await getSettings();
      const updated: Settings = { ...current, ...patch, updatedAt: toIsoWithOffset(now) };
      const errors = validateSettings(updated);
      if (errors.length) throw new SettingsValidationError(errors);
      await db.settings.put(updated);
      await enqueue('settings', 'settings', 'upsert', now);
      // Le righe del foglio mostrano costi e nomi dei canali: vanno riscritte quando cambiano.
      for (const id of await chargesAffectedBySettings(current, updated)) {
        await enqueue('charge', id, 'upsert', now);
      }
      return updated;
    },
  );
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

/**
 * Ricariche la cui riga sul foglio cambia con le nuove impostazioni: quelle di casa nei mesi senza un
 * prezzo proprio (costo dal prezzo standard) e quelle dei canali rinominati o cambiati di tipo.
 */
async function chargesAffectedBySettings(before: Settings, after: Settings): Promise<string[]> {
  const changedChannels = new Set(
    after.channels
      .filter((c) => {
        const old = before.channels.find((o) => o.id === c.id);
        return !old || old.name !== c.name || old.priceType !== c.priceType;
      })
      .map((c) => c.id),
  );
  const priceChanged = before.defaultHomePriceE4 !== after.defaultHomePriceE4;
  if (!priceChanged && changedChannels.size === 0) return [];
  const homeIds = new Set(after.channels.filter((c) => c.priceType === 'home').map((c) => c.id));
  const priced = new Set(await db.homePrices.toCollection().primaryKeys());
  return (await db.charges.toArray())
    .filter((c) => {
      if (changedChannels.has(c.channelId)) return true;
      if (!priceChanged || !homeIds.has(c.channelId)) return false;
      // senza prezzo nel mese né in mesi precedenti il costo viene dal prezzo standard
      const month = localMonthOf(c.at);
      return ![...priced].some((m) => m <= month);
    })
    .map((c) => c.id);
}
