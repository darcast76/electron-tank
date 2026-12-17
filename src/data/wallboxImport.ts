import { db } from './db';
import { enqueue } from './outbox';
import { getSettings } from './settings';
import { notifyLocalChange } from './changes';
import type { Charge, WallboxEpisode, WallboxImport, WallboxOutcome } from '../domain/types';
import { toIsoWithOffset } from '../domain/units';
import { validateCharge } from '../domain/validation';
import { ChargeValidationError } from './repositories';

export interface WallboxDecisions {
  fileName: string;
  /** Correzioni confermate (anche quelle scelte tra le ambigue). */
  corrections: { chargeId: string; episode: WallboxEpisode }[];
  /** Episodi senza ricarica da aggiungere come ricariche rilevate. */
  additions: { episode: WallboxEpisode; odometerKm: number; levelPct: number | null }[];
  /** Episodi fino al punto zero da registrare come storico. */
  history: WallboxEpisode[];
  /** Episodi scartati: non verranno più proposti. */
  discarded: WallboxEpisode[];
}

/**
 * Applica in una transazione le voci confermate (FR-022, FR-023): data-model.md Charge.energyWh,
 * Charge.energySource = wallbox, Charge.wallboxSessionKey; un record WallboxImport per sessione
 * (WallboxImport.sessionKey, outcome, chargeId, importedAt, fileName); voci di coda per il sync.
 */
export async function applyWallboxImport(
  d: WallboxDecisions,
  opts: { now?: Date } = {},
): Promise<{ corrected: number; added: number; history: number; discarded: number }> {
  const now = opts.now ?? new Date();
  const stamp = toIsoWithOffset(now);
  const settings = await getSettings();
  const homeId = settings.channels.find((c) => c.priceType === 'home')?.id ?? 'casa';

  const record = async (ep: WallboxEpisode, outcome: WallboxOutcome, chargeId: string | null) => {
    const rows: WallboxImport[] = ep.sessionKeys.map((sessionKey) => ({
      sessionKey,
      importedAt: stamp,
      fileName: d.fileName,
      outcome,
      chargeId,
    }));
    await db.wallboxImports.bulkPut(rows);
  };

  // Le nuove ricariche rilevate vanno validate come quelle inserite a mano (FR-006).
  const additions: Charge[] = d.additions.map(({ episode, odometerKm, levelPct }) => ({
    id: crypto.randomUUID(),
    at: episode.end,
    kind: 'live',
    odometerKm,
    energyWh: episode.energyWh,
    channelId: homeId,
    levelPct,
    costCents: null,
    energySource: 'wallbox',
    wallboxSessionKey: episode.key,
    notes: episode.sessions > 1 ? `wallbox: ${episode.sessions} sessioni unite` : '',
    createdAt: stamp,
    updatedAt: stamp,
  }));
  const existing = await db.charges.toArray();
  for (const c of additions) {
    const { errors } = validateCharge(
      c,
      [...existing, ...additions.filter((o) => o !== c)],
      settings,
      now,
    );
    if (errors.length) throw new ChargeValidationError(errors, []);
  }

  await db.transaction('rw', [db.charges, db.wallboxImports, db.outbox], async () => {
    for (const { chargeId, episode } of d.corrections) {
      const c = await db.charges.get(chargeId);
      if (!c) continue;
      await db.charges.put({
        ...c,
        energyWh: episode.energyWh,
        energySource: 'wallbox',
        wallboxSessionKey: episode.key,
        updatedAt: stamp,
      });
      await record(episode, 'corrected', chargeId);
      await enqueue('charge', chargeId, 'upsert', now);
    }
    for (const c of additions) {
      await db.charges.add(c);
      await record(
        d.additions.find((a) => a.episode.key === c.wallboxSessionKey)!.episode,
        'added',
        c.id,
      );
      await enqueue('charge', c.id, 'upsert', now);
    }
    for (const episode of d.history) {
      const c: Charge = {
        id: crypto.randomUUID(),
        at: episode.end,
        kind: 'history',
        odometerKm: null,
        energyWh: episode.energyWh,
        channelId: homeId,
        levelPct: null,
        costCents: null,
        energySource: 'wallbox',
        wallboxSessionKey: episode.key,
        notes: episode.sessions > 1 ? `wallbox: ${episode.sessions} sessioni unite` : '',
        createdAt: stamp,
        updatedAt: stamp,
      };
      await db.charges.add(c);
      await record(episode, 'added', c.id);
      await enqueue('charge', c.id, 'upsert', now);
    }
    for (const episode of d.discarded) await record(episode, 'discarded', null);
  });
  notifyLocalChange();
  return {
    corrected: d.corrections.length,
    added: additions.length,
    history: d.history.length,
    discarded: d.discarded.length,
  };
}

/** Chiavi delle sessioni già importate (per l'idempotenza della reimportazione). */
export async function importedSessionKeys(): Promise<Set<string>> {
  return new Set(await db.wallboxImports.toCollection().primaryKeys());
}
