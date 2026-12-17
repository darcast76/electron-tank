import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/data/db';
import { onLocalChange } from '../../src/data/changes';
import { pendingEntries } from '../../src/data/outbox';
import {
  addCharge,
  ChargeValidationError,
  deleteCharge,
  updateCharge,
} from '../../src/data/repositories';
import type { ChargeDraft } from '../../src/domain/types';

const NOW = new Date('2026-12-17T19:45:00+01:00');

const draft = (p: Partial<ChargeDraft> = {}): ChargeDraft => ({
  at: '2026-12-17T19:42:00+01:00',
  kind: 'live',
  odometerKm: 12940,
  energyWh: 22400,
  channelId: 'casa',
  levelPct: 65,
  costCents: null,
  notes: '',
  ...p,
});

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('repository delle ricariche (FR-007, FR-013)', () => {
  it('salva ricarica e voce di coda insieme e notifica il sync', async () => {
    const spy = vi.fn();
    const off = onLocalChange(spy);
    const c = await addCharge(draft(), { now: NOW });
    off();
    expect(c).toMatchObject({
      kind: 'live',
      energySource: 'manual',
      wallboxSessionKey: null,
      costCents: null,
    });
    expect(c.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(c.createdAt).toBe(c.updatedAt);
    expect(await db.charges.get(c.id)).toEqual(c);
    expect((await pendingEntries()).map((e) => [e.key, e.op])).toEqual([
      [`charge:${c.id}`, 'upsert'],
    ]);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('rifiuta una ricarica non valida senza scrivere nulla', async () => {
    await addCharge(draft(), { now: NOW });
    await expect(addCharge(draft({ odometerKm: 12000 }), { now: NOW })).rejects.toBeInstanceOf(
      ChargeValidationError,
    );
    expect(await db.charges.count()).toBe(1);
    expect(await db.outbox.count()).toBe(1);
  });

  it('con avvisi serve la conferma esplicita', async () => {
    await addCharge(draft(), { now: NOW });
    const same = draft({ at: '2026-12-17T19:44:00+01:00' }); // stesso odometro → avviso
    await expect(addCharge(same, { now: NOW })).rejects.toMatchObject({ warningsOnly: true });
    await expect(addCharge(same, { now: NOW, confirmWarnings: true })).resolves.toBeDefined();
  });

  it('la modifica aggiorna updatedAt e riaccoda', async () => {
    const c = await addCharge(draft(), { now: NOW });
    const later = new Date('2026-12-17T21:00:00+01:00');
    const u = await updateCharge(c.id, draft({ energyWh: 23000 }), { now: later });
    expect(u.energyWh).toBe(23000);
    expect(u.createdAt).toBe(c.createdAt);
    expect(u.updatedAt).not.toBe(c.updatedAt);
    const [e] = await pendingEntries();
    expect(e?.revision).toBe(2);
  });

  it('il costo dei canali di casa non si salva (derivato)', async () => {
    const c = await addCharge(
      draft({ channelId: 'supercharger', costCents: 1760, energyWh: 32000 }),
      { now: NOW },
    );
    expect(c.costCents).toBe(1760);
  });

  it("l'eliminazione accoda una delete", async () => {
    const c = await addCharge(draft(), { now: NOW });
    await deleteCharge(c.id, { now: NOW });
    expect(await db.charges.get(c.id)).toBeUndefined();
    expect((await pendingEntries()).map((e) => e.op)).toEqual(['delete']);
  });

  it('kWh modificati a mano su una ricarica corretta dalla wallbox: torna "manual"', async () => {
    const c = await addCharge(draft(), { now: NOW });
    await db.charges.update(c.id, { energySource: 'wallbox', wallboxSessionKey: 'k1' });
    const same = await updateCharge(c.id, draft({ notes: 'nota' }), { now: NOW });
    expect(same).toMatchObject({ energySource: 'wallbox', wallboxSessionKey: 'k1' });
    const edited = await updateCharge(c.id, draft({ energyWh: 15000 }), { now: NOW });
    expect(edited).toMatchObject({
      energyWh: 15000,
      energySource: 'manual',
      wallboxSessionKey: null,
    });
  });
});
