import Dexie, { type Table } from 'dexie';
import type {
  Baseline,
  Charge,
  HomePrice,
  OutboxEntry,
  Settings,
  WallboxImport,
} from '../domain/types';

/**
 * Database locale (research R4). Chiavi e indici da data-model.md:
 * Charge.id + indici at, odometerKm, channelId, wallboxSessionKey, kind;
 * HomePrice.month; Baseline.id; Settings.id; OutboxEntry.key; WallboxImport.sessionKey.
 */
export class AppDB extends Dexie {
  charges!: Table<Charge, string>;
  homePrices!: Table<HomePrice, string>;
  baseline!: Table<Baseline, string>;
  settings!: Table<Settings, string>;
  outbox!: Table<OutboxEntry, string>;
  wallboxImports!: Table<WallboxImport, string>;

  constructor(name = 'consumi-tesla') {
    super(name);
    this.version(1).stores({
      charges: 'id, at, odometerKm, channelId, wallboxSessionKey, kind',
      homePrices: 'month',
      baseline: 'id',
      settings: 'id',
      outbox: 'key, enqueuedAt',
      wallboxImports: 'sessionKey',
    });
  }
}

export const db = new AppDB();

/** Chiede al browser di non liberare lo spazio dell'app (Android). */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
