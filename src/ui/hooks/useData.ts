import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db } from '../../data/db';
import { defaultSettings } from '../../domain/channels';
import type { Charge, HomePrice, Settings } from '../../domain/types';
import { syncEngine } from '../../app/services';
import type { SyncStatus } from '../../sync/syncEngine';

const FALLBACK = defaultSettings('');

/** Impostazioni correnti (reattive). */
export function useSettings(): Settings {
  return useLiveQuery(() => db.settings.get('settings'), []) ?? FALLBACK;
}

/** Tutte le ricariche in ordine cronologico (reattive); undefined durante il caricamento. */
export function useCharges(): Charge[] | undefined {
  return useLiveQuery(() => db.charges.orderBy('at').toArray(), []);
}

export function useHomePrices(): HomePrice[] {
  return useLiveQuery(() => db.homePrices.toArray(), []) ?? [];
}

/** Chiavi delle voci in coda (per il badge "in attesa"). */
export function usePendingKeys(): Set<string> {
  const keys = useLiveQuery(() => db.outbox.toCollection().primaryKeys(), []);
  return new Set(keys ?? []);
}

export function useSyncStatus(): SyncStatus {
  const [status, setStatus] = useState(syncEngine.getStatus());
  useEffect(() => syncEngine.subscribe(setStatus), []);
  return status;
}
