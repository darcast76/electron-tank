import { z } from 'zod';
import { findChannel } from './channels';
import type { Charge, ChargeDraft, Settings } from './types';
import { formatKWh, formatKm, toLocalDateValue } from './units';

/**
 * Validazione di una ricarica (FR-006, research R14) con i vincoli di data-model.md
 * Charge.at, Charge.odometerKm, Charge.energyWh, Charge.channelId, Charge.levelPct,
 * Charge.costCents, Charge.notes. Il confronto dell'odometro usa solo le ricariche `live`.
 */

export type ChargeField =
  'at' | 'odometerKm' | 'energyWh' | 'channelId' | 'levelPct' | 'costCents' | 'notes';

export interface FieldIssue {
  field: ChargeField;
  message: string;
}

export interface ValidationResult {
  errors: FieldIssue[];
  warnings: FieldIssue[];
}

const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;
const MAX_JUMP_KM = 2000;

/** Forma minima di una bozza (tipi e interi). */
export const chargeDraftSchema = z.object({
  at: z.string(),
  kind: z.enum(['live', 'history']),
  odometerKm: z.number().int().nullable(),
  energyWh: z.number().int(),
  channelId: z.string(),
  levelPct: z.number().int().nullable(),
  costCents: z.number().int().nullable(),
  notes: z.string(),
});

export function validateCharge(
  draft: ChargeDraft,
  others: Charge[],
  settings: Settings,
  now: Date,
  selfId?: string,
  /** Data del punto zero (data-model.md Baseline.date): le ricariche storiche la precedono. */
  baselineDate?: string | null,
): ValidationResult {
  const errors: FieldIssue[] = [];
  const warnings: FieldIssue[] = [];
  const err = (field: ChargeField, message: string) => errors.push({ field, message });
  const warn = (field: ChargeField, message: string) => warnings.push({ field, message });

  // Charge.at
  const t = Date.parse(draft.at);
  if (Number.isNaN(t)) err('at', 'Data e ora non valide.');
  else if (t > now.getTime() + FUTURE_TOLERANCE_MS) err('at', 'La data non può essere nel futuro.');
  else if (draft.kind === 'history' && baselineDate && toLocalDateValue(new Date(t)) > baselineDate)
    err('at', `Le ricariche storiche devono precedere il punto zero (${baselineDate}).`);

  // Charge.odometerKm
  if (draft.kind === 'history') {
    if (draft.odometerKm !== null) err('odometerKm', 'Le ricariche storiche non hanno odometro.');
  } else if (
    draft.odometerKm === null ||
    !Number.isInteger(draft.odometerKm) ||
    draft.odometerKm <= 0
  ) {
    err('odometerKm', "Inserisci l'odometro in km.");
  } else if (!Number.isNaN(t)) {
    const live = others
      .filter((c) => c.id !== selfId && c.kind === 'live' && c.odometerKm !== null)
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const prev = [...live].reverse().find((c) => Date.parse(c.at) <= t);
    const next = live.find((c) => Date.parse(c.at) > t);
    const odo = draft.odometerKm;
    if (prev && odo < prev.odometerKm!) {
      err(
        'odometerKm',
        `L'odometro non può essere inferiore a quello della ricarica precedente (${formatKm(prev.odometerKm!)} km).`,
      );
    } else if (next && odo > next.odometerKm!) {
      err(
        'odometerKm',
        `L'odometro non può superare quello della ricarica successiva (${formatKm(next.odometerKm!)} km).`,
      );
    } else if (prev && odo === prev.odometerKm) {
      warn('odometerKm', 'Stesso odometro della ricarica precedente: nessun km percorso.');
    } else if (prev && odo - prev.odometerKm! > MAX_JUMP_KM) {
      warn(
        'odometerKm',
        `Più di ${formatKm(MAX_JUMP_KM)} km dalla ricarica precedente: controlla l'odometro.`,
      );
    }
  }

  // Charge.energyWh
  if (!Number.isInteger(draft.energyWh) || draft.energyWh <= 0) {
    err('energyWh', 'Inserisci i kWh caricati.');
  } else if (draft.energyWh > settings.batteryUsableWh) {
    warn(
      'energyWh',
      `Più della capacità utile della batteria (${formatKWh(settings.batteryUsableWh)} kWh).`,
    );
  }

  // Charge.channelId
  const channel = findChannel(settings.channels, draft.channelId);
  if (!channel) err('channelId', 'Scegli un canale.');

  // Charge.levelPct
  if (draft.kind === 'history') {
    if (draft.levelPct !== null) err('levelPct', 'Le ricariche storiche non hanno livello.');
  } else if (
    draft.levelPct !== null &&
    (!Number.isInteger(draft.levelPct) || draft.levelPct < 1 || draft.levelPct > 100)
  ) {
    err('levelPct', 'Il livello deve essere tra 1% e 100%.');
  }

  // Charge.costCents
  if (channel?.priceType === 'variable') {
    if (draft.costCents === null || !Number.isInteger(draft.costCents) || draft.costCents < 0) {
      err('costCents', 'Inserisci il costo totale della ricarica.');
    }
  } else if (channel?.priceType === 'home' && draft.costCents !== null) {
    err('costCents', 'Il costo di casa è calcolato dal prezzo del mese.');
  }

  // Charge.notes
  if (draft.notes.length > 500) err('notes', 'Le note possono avere al massimo 500 caratteri.');

  return { errors, warnings };
}
