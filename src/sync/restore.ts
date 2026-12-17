import { z } from 'zod';
import { db } from '../data/db';
import { getSettings } from '../data/settings';
import { validateSettings } from '../domain/channels';
import type { Baseline, Channel, HomePrice, SheetName, Settings } from '../domain/types';
import { toIsoWithOffset } from '../domain/units';
import type { HttpClient } from './http';
import { rowToCharge } from './sheetMapping';
import { createSheetsApi, type Cell } from './sheetsApi';

/** Ripristino da foglio (contracts/sync-protocol.md, "Ripristino"; SC-004). */

export interface RestoreResult {
  charges: number;
  homePrices: number;
  baseline: boolean;
  settings: boolean;
  invalid: { sheet: SheetName; line: number; reason: string }[];
}

const isEmpty = (row: Cell[]) => row.every((c) => c === '' || c === null || c === undefined);
const newer = (remote: string, local: string | undefined) =>
  local === undefined || Number.isNaN(Date.parse(local)) || Date.parse(remote) > Date.parse(local);
const num = (v: Cell | undefined) =>
  typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.'));

const channelSchema = z.array(
  z.object({
    id: z.string().min(1),
    name: z.string().min(1).max(30),
    priceType: z.enum(['home', 'variable']),
    color: z.enum(['casa', 'sc', 'ev']),
    archived: z.boolean(),
  }),
);

function parseSettings(rows: Cell[][], current: Settings): Settings | null {
  const kv = new Map(rows.map((r) => [String(r[0] ?? ''), r[1]]));
  if (kv.size === 0) return null;
  let channels: Channel[] = current.channels;
  try {
    const parsed = channelSchema.safeParse(JSON.parse(String(kv.get('canali_json') ?? '')));
    if (parsed.success) channels = parsed.data;
  } catch {
    /* canali assenti o illeggibili: restano quelli correnti */
  }
  const pick = (key: string, fallback: number) => {
    const v = num(kv.get(key));
    return Number.isFinite(v) && kv.get(key) !== '' && kv.get(key) !== undefined ? v : fallback;
  };
  const next: Settings = {
    ...current,
    batteryUsableWh: Math.round(pick('batteria_utile_wh', current.batteryUsableWh)),
    chargeEfficiency: pick('efficienza_ricarica', current.chargeEfficiency),
    defaultLevelPct: Math.round(pick('livello_predefinito', current.defaultLevelPct)),
    defaultHomePriceE4: Math.round(pick('prezzo_casa_standard_e4', current.defaultHomePriceE4)),
    anomalyThresholdPct: pick('soglia_anomalia_pct', current.anomalyThresholdPct),
    channels,
  };
  return validateSettings(next).length ? null : next;
}

function parseHomePrice(row: Cell[]): HomePrice | null {
  const month = String(row[0] ?? '');
  const price = num(row[2]);
  if (!/^\d{4}-\d{2}$/.test(month) || !(price > 0 && price < 2)) return null;
  return {
    month,
    priceE4: Math.round(price * 10000),
    status: String(row[3]) === 'bolletta' ? 'bill' : 'provisional',
    updatedAt: String(row[4] ?? ''),
  };
}

function parseBaseline(rows: Cell[][]): Baseline | null {
  const [header, row] = rows;
  if (!header || !row || String(row[0]) !== 'baseline') return null;
  const col = (name: string) => row[header.findIndex((h) => String(h) === name)];
  let energyByChannelWh: Record<string, number>;
  try {
    const parsed = z
      .record(z.string(), z.number().int().min(0))
      .safeParse(JSON.parse(String(col('canali_json') ?? '')));
    if (!parsed.success) return null;
    energyByChannelWh = parsed.data;
  } catch {
    return null;
  }
  const date = String(col('Data') ?? '');
  const odometerKm = Math.round(num(col('Odometro (km)')));
  const off = num(col('kWh fuori canale'));
  const cost = col('Spesa totale (€)');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(odometerKm > 0) || !(off >= 0)) return null;
  return {
    id: 'baseline',
    date,
    odometerKm,
    energyByChannelWh,
    offChannelWh: Math.round(off * 1000),
    totalCostCents: cost === '' || cost === undefined ? null : Math.round(num(cost) * 100),
    updatedAt: String(col('aggiornato_il') ?? ''),
  };
}

/**
 * Legge le quattro schede e le unisce al DB locale: nessuna voce di coda per i dati importati;
 * per gli id presenti in entrambi vince `aggiornato_il` più recente; le impostazioni del foglio
 * si applicano solo se il dispositivo non ne ha di proprie.
 */
export async function restoreFromSheet(
  http: HttpClient,
  spreadsheetId: string,
  now = new Date(),
): Promise<RestoreResult> {
  const sheets = createSheetsApi(http, spreadsheetId);
  const [ricariche = [], prezzi = [], puntoZero = [], impostazioni = []] = await sheets.batchGet([
    'Ricariche!A2:O',
    'PrezziCasa!A2:E',
    'PuntoZero!A1:Z2',
    'Impostazioni!A2:B',
  ]);
  const result: RestoreResult = {
    charges: 0,
    homePrices: 0,
    baseline: false,
    settings: false,
    invalid: [],
  };

  const hasOwnSettings = (await db.settings.get('settings')) !== undefined;
  const current = await getSettings();
  const remoteSettings = hasOwnSettings ? null : parseSettings(impostazioni, current);
  const channels = remoteSettings?.channels ?? current.channels;

  const charges = ricariche.flatMap((row, i) => {
    if (isEmpty(row)) return [];
    const c = rowToCharge(row, channels);
    if (!c) result.invalid.push({ sheet: 'Ricariche', line: i + 2, reason: 'riga non valida' });
    return c ? [c] : [];
  });
  const prices = prezzi.flatMap((row, i) => {
    if (isEmpty(row)) return [];
    const p = parseHomePrice(row);
    if (!p) result.invalid.push({ sheet: 'PrezziCasa', line: i + 2, reason: 'riga non valida' });
    return p ? [p] : [];
  });
  const baseline = puntoZero.length > 1 ? parseBaseline(puntoZero) : null;
  if (puntoZero.length > 1 && !baseline)
    result.invalid.push({ sheet: 'PuntoZero', line: 2, reason: 'riga non valida' });

  await db.transaction('rw', [db.charges, db.homePrices, db.baseline, db.settings], async () => {
    for (const c of charges) {
      const local = await db.charges.get(c.id);
      if (!local || newer(c.updatedAt, local.updatedAt))
        await db.charges.put(local ? { ...c, createdAt: local.createdAt } : c);
      result.charges += 1;
    }
    for (const p of prices) {
      const local = await db.homePrices.get(p.month);
      if (!local || newer(p.updatedAt, local.updatedAt)) await db.homePrices.put(p);
      result.homePrices += 1;
    }
    if (baseline) {
      const local = await db.baseline.get('baseline');
      if (!local || newer(baseline.updatedAt, local.updatedAt)) await db.baseline.put(baseline);
      result.baseline = true;
    }
    if (remoteSettings) {
      await db.settings.put({
        ...remoteSettings,
        google: current.google,
        updatedAt: toIsoWithOffset(now),
      });
      result.settings = true;
    }
  });
  return result;
}
