import { db } from './db';
import { enqueue } from './outbox';
import { getSettings } from './settings';
import { notifyLocalChange } from './changes';
import type { Baseline, Charge, ChargeDraft, HomePrice, HomePriceStatus } from '../domain/types';
import { monthsAffectedByPrice, validateHomePrice } from '../domain/costs';
import { validateBaseline } from '../domain/baseline';
import { localMonthOf, toIsoWithOffset } from '../domain/units';
import { validateCharge, type FieldIssue } from '../domain/validation';

/** La bozza ha errori, oppure solo avvisi non ancora confermati dall'utente. */
export class ChargeValidationError extends Error {
  readonly warningsOnly: boolean;
  constructor(
    public readonly errors: FieldIssue[],
    public readonly warnings: FieldIssue[],
  ) {
    super([...errors, ...warnings].map((i) => i.message).join(' '));
    this.name = 'ChargeValidationError';
    this.warningsOnly = errors.length === 0;
  }
}

export interface WriteOptions {
  now?: Date;
  /** L'utente ha confermato gli avvisi (valori fuori scala). */
  confirmWarnings?: boolean;
}

async function checked(draft: ChargeDraft, opts: WriteOptions, selfId?: string): Promise<void> {
  const settings = await getSettings();
  const others = await db.charges.toArray();
  const baseline = await db.baseline.get('baseline');
  const { errors, warnings } = validateCharge(
    draft,
    others,
    settings,
    opts.now ?? new Date(),
    selfId,
    baseline?.date ?? null,
  );
  if (errors.length || (warnings.length && !opts.confirmWarnings)) {
    throw new ChargeValidationError(errors, warnings);
  }
}

/** Normalizza i campi derivati (data-model.md Charge.costCents è null per i canali `home`). */
async function normalize(draft: ChargeDraft): Promise<ChargeDraft> {
  const settings = await getSettings();
  const channel = settings.channels.find((c) => c.id === draft.channelId);
  return {
    ...draft,
    costCents: channel?.priceType === 'home' ? null : draft.costCents,
    notes: draft.notes.trim(),
  };
}

/** Nuova ricarica (data-model.md Charge.id UUID, Charge.kind dal modulo, Charge.energySource = manual). */
export async function addCharge(input: ChargeDraft, opts: WriteOptions = {}): Promise<Charge> {
  const now = opts.now ?? new Date();
  const draft = await normalize(input);
  await checked(draft, opts);
  const stamp = toIsoWithOffset(now);
  const charge: Charge = {
    ...draft,
    id: crypto.randomUUID(),
    energySource: 'manual',
    wallboxSessionKey: null,
    createdAt: stamp,
    updatedAt: stamp,
  };
  await db.transaction('rw', db.charges, db.outbox, async () => {
    await db.charges.add(charge);
    await enqueue('charge', charge.id, 'upsert', now);
  });
  notifyLocalChange();
  return charge;
}

export async function updateCharge(
  id: string,
  input: ChargeDraft,
  opts: WriteOptions = {},
): Promise<Charge> {
  const now = opts.now ?? new Date();
  const current = await db.charges.get(id);
  if (!current) throw new Error('Ricarica non trovata');
  const draft = await normalize(input);
  await checked(draft, opts, id);
  const manualEnergy = draft.energyWh !== current.energyWh;
  const updated: Charge = {
    ...current,
    ...draft,
    ...(manualEnergy ? { energySource: 'manual' as const, wallboxSessionKey: null } : {}),
    updatedAt: toIsoWithOffset(now),
  };
  await db.transaction('rw', db.charges, db.outbox, async () => {
    await db.charges.put(updated);
    await enqueue('charge', id, 'upsert', now);
  });
  notifyLocalChange();
  return updated;
}

export async function deleteCharge(id: string, opts: { now?: Date } = {}): Promise<void> {
  await db.transaction('rw', db.charges, db.outbox, async () => {
    await db.charges.delete(id);
    await enqueue('charge', id, 'delete', opts.now ?? new Date());
  });
  notifyLocalChange();
}

/** Ultima ricarica con odometro (per il suggerimento "+N km"). */
export async function lastLiveCharge(before?: string): Promise<Charge | undefined> {
  const limit = before ? Date.parse(before) : Infinity;
  const all = (await db.charges.toArray()).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return all.find((c) => c.kind === 'live' && c.odometerKm !== null && Date.parse(c.at) < limit);
}

export class BaselineValidationError extends Error {
  constructor(public readonly errors: string[]) {
    super(errors.join(' '));
    this.name = 'BaselineValidationError';
  }
}

/** Salva il punto zero (record unico data-model.md Baseline.id) e lo accoda per il foglio. */
export async function saveBaseline(
  input: Omit<Baseline, 'id' | 'updatedAt'>,
  opts: { now?: Date } = {},
): Promise<Baseline> {
  const now = opts.now ?? new Date();
  const baseline: Baseline = { ...input, id: 'baseline', updatedAt: toIsoWithOffset(now) };
  const errors = validateBaseline(baseline, await db.charges.toArray());
  if (errors.length) throw new BaselineValidationError(errors);
  await db.transaction('rw', db.baseline, db.outbox, async () => {
    await db.baseline.put(baseline);
    await enqueue('baseline', 'baseline', 'upsert', now);
  });
  notifyLocalChange();
  return baseline;
}

/**
 * Import transazionale delle ricariche storiche già validate (FR-024): data-model.md
 * Charge.kind = history, Charge.energySource = import, una voce di coda per ricarica.
 */
export async function importHistory(
  drafts: ChargeDraft[],
  opts: { now?: Date } = {},
): Promise<number> {
  const now = opts.now ?? new Date();
  const stamp = toIsoWithOffset(now);
  const charges: Charge[] = drafts.map((d) => ({
    ...d,
    kind: 'history',
    odometerKm: null,
    levelPct: null,
    id: crypto.randomUUID(),
    energySource: 'import',
    wallboxSessionKey: null,
    createdAt: stamp,
    updatedAt: stamp,
  }));
  await db.transaction('rw', db.charges, db.outbox, async () => {
    await db.charges.bulkAdd(charges);
    for (const c of charges) await enqueue('charge', c.id, 'upsert', now);
  });
  if (charges.length) notifyLocalChange();
  return charges.length;
}

export class HomePriceValidationError extends Error {
  constructor(public readonly errors: string[]) {
    super(errors.join(' '));
    this.name = 'HomePriceValidationError';
  }
}

/**
 * Imposta il prezzo di casa di un mese (FR-009): vincoli di data-model.md HomePrice.month e
 * HomePrice.priceE4, transizione di HomePrice.status (default `bill` = da bolletta). Nella stessa
 * transazione accoda la riga PrezziCasa e tutte le ricariche di casa il cui costo cambia.
 */
export async function setHomePrice(
  month: string,
  priceE4: number,
  opts: { now?: Date; status?: HomePriceStatus } = {},
): Promise<HomePrice> {
  const now = opts.now ?? new Date();
  const errors = validateHomePrice(month, priceE4);
  if (errors.length) throw new HomePriceValidationError(errors);
  const price: HomePrice = {
    month,
    priceE4,
    status: opts.status ?? 'bill',
    updatedAt: toIsoWithOffset(now),
  };
  const settings = await getSettings();
  const homeIds = new Set(settings.channels.filter((c) => c.priceType === 'home').map((c) => c.id));

  await db.transaction('rw', db.homePrices, db.charges, db.outbox, async () => {
    const prices = await db.homePrices.toArray();
    const home = (await db.charges.toArray()).filter((c) => homeIds.has(c.channelId));
    const affected = new Set(
      monthsAffectedByPrice(
        month,
        home.map((c) => localMonthOf(c.at)),
        prices,
      ),
    );
    await db.homePrices.put(price);
    await enqueue('homePrice', month, 'upsert', now);
    for (const c of home)
      if (affected.has(localMonthOf(c.at))) await enqueue('charge', c.id, 'upsert', now);
  });
  notifyLocalChange();
  return price;
}
