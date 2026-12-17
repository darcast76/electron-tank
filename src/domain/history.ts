import Papa from 'papaparse';
import { findChannel } from './channels';
import type { Channel, Charge, ChargeDraft, InvalidRow } from './types';
import { kWhToWh, parseDecimalIt, toIsoWithOffset } from './units';

/** Formato del file delle ricariche storiche (contracts/storico-csv.md). */
export const HISTORY_HEADERS = ['data', 'canale', 'kwh', 'costo_eur', 'note'] as const;

export interface ParsedCsv {
  rows: { line: number; values: Record<string, string> }[];
  formatError?: string;
}

/** Legge il testo del file: separatore `;`, prima riga = intestazioni esatte. */
export function parseHistoryCsv(text: string): ParsedCsv {
  const res = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ''), {
    header: true,
    delimiter: ';',
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim().toLowerCase(),
  });
  const fields = res.meta.fields ?? [];
  const missing = HISTORY_HEADERS.filter((h) => h !== 'note' && !fields.includes(h));
  if (missing.length) {
    return {
      rows: [],
      formatError: `Il file non ha le intestazioni attese: ${HISTORY_HEADERS.join(';')}`,
    };
  }
  return { rows: res.data.map((values, i) => ({ line: i + 2, values })) };
}

const dedupKey = (at: string, channelId: string, energyWh: number) =>
  `${Date.parse(at)}|${channelId}|${energyWh}`;

/**
 * Righe → bozze di ricariche storiche (FR-024): data-model.md Charge.kind = history,
 * Charge.odometerKm = null, Charge.levelPct = null; costo obbligatorio per i canali a prezzo
 * variabile e vuoto per casa; data ≤ punto zero; idempotenza su (data, canale, kWh).
 */
export function parseHistoryRows(
  rows: ParsedCsv['rows'],
  baselineDate: string | null,
  existing: Charge[],
  channels: Channel[],
): { charges: ChargeDraft[]; invalid: InvalidRow[]; alreadyImported: number } {
  const seen = new Set(
    existing
      .filter((c) => c.kind === 'history')
      .map((c) => dedupKey(c.at, c.channelId, c.energyWh)),
  );
  const charges: ChargeDraft[] = [];
  const invalid: InvalidRow[] = [];
  let alreadyImported = 0;
  const bad = (line: number, reason: string) => invalid.push({ line, reason });

  for (const { line, values } of rows) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec((values.data ?? '').trim());
    if (!m) {
      bad(line, 'data non valida (atteso AAAA-MM-GG HH:mm)');
      continue;
    }
    const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
    const date = new Date(y, mo - 1, d, h, mi);
    if (date.getMonth() !== mo - 1 || date.getDate() !== d) {
      bad(line, 'data non valida');
      continue;
    }
    if (baselineDate && `${m[1]}-${m[2]}-${m[3]}` > baselineDate) {
      bad(line, 'data successiva al punto zero');
      continue;
    }
    const channel = findChannel(channels, (values.canale ?? '').trim().toLowerCase());
    if (!channel) {
      bad(line, `canale sconosciuto "${values.canale ?? ''}"`);
      continue;
    }
    const kWh = parseDecimalIt(values.kwh ?? '');
    if (kWh === null || kWh <= 0 || kWh > 100) {
      bad(line, 'kWh non validi (tra 0 e 100)');
      continue;
    }
    const costText = (values.costo_eur ?? '').trim();
    const cost = costText === '' ? null : parseDecimalIt(costText);
    if (channel.priceType === 'variable' && (cost === null || cost < 0)) {
      bad(line, 'costo obbligatorio per questo canale');
      continue;
    }
    if (channel.priceType === 'home' && costText !== '') {
      bad(line, 'il costo di casa è calcolato dal prezzo del mese: lascia vuoto costo_eur');
      continue;
    }
    const at = toIsoWithOffset(date);
    const energyWh = kWhToWh(kWh);
    const key = dedupKey(at, channel.id, energyWh);
    if (seen.has(key)) {
      alreadyImported += 1;
      continue;
    }
    seen.add(key);
    charges.push({
      at,
      kind: 'history',
      odometerKm: null,
      energyWh,
      channelId: channel.id,
      levelPct: null,
      costCents: cost === null ? null : Math.round(cost * 100),
      notes: (values.note ?? '').trim().slice(0, 500),
    });
  }
  return { charges, invalid, alreadyImported };
}
