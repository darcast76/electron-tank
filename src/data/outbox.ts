import { db } from './db';
import type { OutboxEntity, OutboxEntry, OutboxOp } from '../domain/types';
import { toIsoWithOffset } from '../domain/units';

/** Chiave della coda: al massimo una voce per entità (data-model.md OutboxEntry.key). */
export const outboxKey = (entity: OutboxEntity, entityId: string): string =>
  `${entity}:${entityId}`;

/**
 * Accoda una modifica. Va chiamata DENTRO la transazione che scrive l'entità
 * (la transazione deve includere `db.outbox`), così entità e voce si salvano insieme (FR-013).
 */
export async function enqueue(
  entity: OutboxEntity,
  entityId: string,
  op: OutboxOp,
  now: Date = new Date(),
): Promise<void> {
  const key = outboxKey(entity, entityId);
  const existing = await db.outbox.get(key);
  // OutboxEntry.op: una delete sostituisce un upsert; dopo una delete non si torna a upsert.
  const nextOp: OutboxOp = op === 'delete' || existing?.op === 'delete' ? 'delete' : 'upsert';
  const entry: OutboxEntry = {
    key,
    entity,
    entityId,
    op: nextOp,
    enqueuedAt: existing?.enqueuedAt ?? toIsoWithOffset(now),
    revision: (existing?.revision ?? 0) + 1,
    attempts: existing?.attempts ?? 0,
    lastError: existing?.lastError ?? null,
  };
  await db.outbox.put(entry);
}

/** Voci in attesa in ordine di accodamento (OutboxEntry.enqueuedAt). */
export async function pendingEntries(): Promise<OutboxEntry[]> {
  return db.outbox.orderBy('enqueuedAt').toArray();
}

export const pendingCount = (): Promise<number> => db.outbox.count();

/** Rimuove le voci inviate con successo, se non sono state riaccodate nel frattempo. */
export async function confirmSent(sent: OutboxEntry[]): Promise<void> {
  await db.transaction('rw', db.outbox, async () => {
    for (const s of sent) {
      const current = await db.outbox.get(s.key);
      if (current && current.revision === s.revision) await db.outbox.delete(s.key);
    }
  });
}

/** Registra un errore di invio (OutboxEntry.attempts, OutboxEntry.lastError). */
export async function markFailed(entries: OutboxEntry[], error: string): Promise<void> {
  await db.transaction('rw', db.outbox, async () => {
    for (const s of entries) {
      const current = await db.outbox.get(s.key);
      if (current) {
        await db.outbox.put({ ...current, attempts: current.attempts + 1, lastError: error });
      }
    }
  });
}
