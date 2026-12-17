import { z } from 'zod';
import { chargeCost } from '../domain/costs';
import { findChannel } from '../domain/channels';
import type { Baseline, Channel, Charge, HomePrice, SheetName, Settings } from '../domain/types';
import { formatRomeDateTime, monthLabel } from '../domain/units';
import type { Cell } from './sheetsApi';

/** Struttura del foglio, schema 1 (contracts/google-sheet.md). */
export const SHEET_NAMES: readonly SheetName[] = [
  'Ricariche',
  'PrezziCasa',
  'PuntoZero',
  'Impostazioni',
];

export const RICARICHE_HEADERS = [
  'id',
  'Data',
  'Odometro (km)',
  'Energia (kWh)',
  'Canale',
  'Livello (%)',
  'Costo (€)',
  'Prezzo (€/kWh)',
  'Costo provvisorio',
  'Origine kWh',
  'Note',
  'at_iso',
  'canale_id',
  'wallbox_sessione',
  'aggiornato_il',
] as const;

export const PREZZI_HEADERS = ['id', 'Mese', 'Prezzo (€/kWh)', 'Stato', 'aggiornato_il'] as const;
export const IMPOSTAZIONI_HEADERS = ['id', 'valore'] as const;

export function puntoZeroHeaders(channels: Channel[]): string[] {
  return [
    'id',
    'Data',
    'Odometro (km)',
    ...channels.map((c) => `kWh ${c.name}`),
    'kWh fuori canale',
    'kWh totali',
    'Spesa totale (€)',
    'km/kWh storico',
    'kWh/100 km storico',
    'canali_json',
    'aggiornato_il',
  ];
}

export function headersFor(sheet: SheetName, channels: Channel[]): string[] {
  switch (sheet) {
    case 'Ricariche':
      return [...RICARICHE_HEADERS];
    case 'PrezziCasa':
      return [...PREZZI_HEADERS];
    case 'PuntoZero':
      return puntoZeroHeaders(channels);
    case 'Impostazioni':
      return [...IMPOSTAZIONI_HEADERS];
  }
}

export interface MappingContext {
  channels: Channel[];
  homePrices: HomePrice[];
  defaultHomePriceE4: number;
}

const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits;
const ENERGY_SOURCE_LABEL = { manual: 'manuale', wallbox: 'wallbox', import: 'import' } as const;

export function chargeToRow(c: Charge, ctx: MappingContext): Cell[] {
  const channel = findChannel(ctx.channels, c.channelId);
  const cost = chargeCost(c, channel, ctx.homePrices, ctx.defaultHomePriceE4);
  return [
    c.id,
    formatRomeDateTime(c.at),
    c.odometerKm ?? '',
    c.energyWh / 1000,
    channel?.name ?? c.channelId,
    c.levelPct ?? '',
    cost.cents / 100,
    cost.priceE4 / 10000,
    cost.provisional ? 'SÌ' : 'NO',
    ENERGY_SOURCE_LABEL[c.energySource],
    c.notes,
    c.at,
    c.channelId,
    c.wallboxSessionKey ?? '',
    c.updatedAt,
  ];
}

export function homePriceToRow(p: HomePrice): Cell[] {
  return [
    p.month,
    monthLabel(p.month),
    p.priceE4 / 10000,
    p.status === 'bill' ? 'bolletta' : 'provvisorio',
    p.updatedAt,
  ];
}

export function baselineToRow(b: Baseline, channels: Channel[]): Cell[] {
  const totalWh = Object.values(b.energyByChannelWh).reduce((a, x) => a + x, 0) + b.offChannelWh;
  return [
    b.id,
    b.date,
    b.odometerKm,
    ...channels.map((c) => (b.energyByChannelWh[c.id] ?? 0) / 1000),
    b.offChannelWh / 1000,
    totalWh / 1000,
    b.totalCostCents === null ? '' : b.totalCostCents / 100,
    totalWh > 0 ? round(b.odometerKm / (totalWh / 1000), 2) : '',
    b.odometerKm > 0 ? round((totalWh / 1000 / b.odometerKm) * 100, 1) : '',
    JSON.stringify(b.energyByChannelWh),
    b.updatedAt,
  ];
}

/** Righe chiave/valore della scheda Impostazioni (tema e Google restano sul dispositivo). */
export function settingsToRows(s: Settings): Cell[][] {
  return [
    ['schema', '1'],
    ['batteria_utile_wh', s.batteryUsableWh],
    ['efficienza_ricarica', s.chargeEfficiency],
    ['livello_predefinito', s.defaultLevelPct],
    ['prezzo_casa_standard_e4', s.defaultHomePriceE4],
    ['soglia_anomalia_pct', s.anomalyThresholdPct],
    ['canali_json', JSON.stringify(s.channels)],
  ];
}

const toNumber = (v: unknown) => (typeof v === 'number' ? v : Number(String(v).replace(',', '.')));
const optNumber = (v: unknown) => (v === '' || v === null || v === undefined ? null : toNumber(v));

const chargeRowSchema = z.object({
  id: z.string().min(1),
  odometerKm: z.number().int().positive().nullable(),
  energyWh: z.number().int().positive(),
  levelPct: z.number().int().min(1).max(100).nullable(),
  costCents: z.number().int().min(0),
  energySource: z.enum(['manual', 'wallbox', 'import']),
  notes: z.string().max(500),
  at: z.string().min(10),
  channelId: z.string().min(1),
  wallboxSessionKey: z.string().nullable(),
  updatedAt: z.string(),
});

/** Riga della scheda Ricariche → ricarica (ripristino, contracts/sync-protocol.md). */
export function rowToCharge(row: Cell[], channels: Channel[]): Charge | null {
  const sourceByLabel: Record<string, Charge['energySource']> = {
    manuale: 'manual',
    wallbox: 'wallbox',
    import: 'import',
  };
  const parsed = chargeRowSchema.safeParse({
    id: String(row[0] ?? ''),
    odometerKm: optNumber(row[2]),
    energyWh: Math.round(toNumber(row[3]) * 1000),
    levelPct: optNumber(row[5]),
    costCents: Math.round(toNumber(row[6] ?? 0) * 100),
    energySource: sourceByLabel[String(row[9] ?? '')] ?? 'manual',
    notes: String(row[10] ?? ''),
    at: String(row[11] ?? ''),
    channelId: String(row[12] ?? ''),
    wallboxSessionKey: row[13] ? String(row[13]) : null,
    updatedAt: String(row[14] ?? ''),
  });
  if (!parsed.success) return null;
  const d = parsed.data;
  const channel = findChannel(channels, d.channelId);
  return {
    id: d.id,
    at: d.at,
    kind: d.odometerKm === null ? 'history' : 'live',
    odometerKm: d.odometerKm,
    energyWh: d.energyWh,
    channelId: d.channelId,
    levelPct: d.levelPct,
    costCents: channel?.priceType === 'home' ? null : d.costCents,
    energySource: d.energySource,
    wallboxSessionKey: d.wallboxSessionKey,
    notes: d.notes,
    createdAt: d.updatedAt,
    updatedAt: d.updatedAt,
  };
}
