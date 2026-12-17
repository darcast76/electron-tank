import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/data/db';
import {
  confirmSent,
  enqueue,
  markFailed,
  outboxKey,
  pendingCount,
  pendingEntries,
} from '../../src/data/outbox';

const T = (s: string) => new Date(`2026-12-17T${s}:00+01:00`);

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('coda di sincronizzazione (data-model.md OutboxEntry)', () => {
  it('una sola voce per entità, chiave entity:id', async () => {
    await db.transaction('rw', db.outbox, async () => {
      await enqueue('charge', 'a', 'upsert', T('10:00'));
      await enqueue('charge', 'a', 'upsert', T('10:05'));
      await enqueue('charge', 'b', 'upsert', T('10:01'));
    });
    const all = await pendingEntries();
    expect(all.map((e) => e.key)).toEqual(['charge:a', 'charge:b']);
    expect(all[0]?.revision).toBe(2);
    expect(await pendingCount()).toBe(2);
    expect(outboxKey('homePrice', '2026-11')).toBe('homePrice:2026-11');
  });

  it('una delete sostituisce un upsert precedente e non torna upsert', async () => {
    await db.transaction('rw', db.outbox, async () => {
      await enqueue('charge', 'a', 'upsert', T('10:00'));
      await enqueue('charge', 'a', 'delete', T('10:01'));
    });
    expect((await db.outbox.get('charge:a'))?.op).toBe('delete');
    await db.transaction('rw', db.outbox, () => enqueue('charge', 'a', 'upsert', T('10:02')));
    expect((await db.outbox.get('charge:a'))?.op).toBe('delete');
  });

  it("la conferma rimuove solo le voci non cambiate durante l'invio", async () => {
    await db.transaction('rw', db.outbox, async () => {
      await enqueue('charge', 'a', 'upsert', T('10:00'));
      await enqueue('charge', 'b', 'upsert', T('10:00'));
    });
    const snapshot = await pendingEntries();
    // modifica arrivata mentre il ciclo era in corso
    await db.transaction('rw', db.outbox, () => enqueue('charge', 'b', 'upsert', T('10:03')));
    await confirmSent(snapshot);
    const left = await pendingEntries();
    expect(left.map((e) => e.key)).toEqual(['charge:b']);
  });

  it('gli errori incrementano attempts e salvano lastError', async () => {
    await db.transaction('rw', db.outbox, () => enqueue('charge', 'a', 'upsert', T('10:00')));
    const snapshot = await pendingEntries();
    await markFailed(snapshot, 'rete assente');
    await markFailed(snapshot, 'rete assente');
    const e = await db.outbox.get('charge:a');
    expect(e?.attempts).toBe(2);
    expect(e?.lastError).toBe('rete assente');
  });
});
