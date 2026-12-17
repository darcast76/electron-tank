/**
 * Tipi di dominio (specs/001-tesla-consumi-pwa/data-model.md).
 * Unità interne: energia in Wh, denaro in centesimi, prezzi al kWh in decimillesimi di euro (e4),
 * odometro in km, livello in % — tutti interi.
 */

export type ChargeKind = 'live' | 'history';
export type EnergySource = 'manual' | 'wallbox' | 'import';

export interface Charge {
  id: string;
  /** ISO 8601 con offset, es. 2026-12-17T19:42:00+01:00 */
  at: string;
  kind: ChargeKind;
  /** Obbligatorio per `live`, sempre null per `history`. */
  odometerKm: number | null;
  energyWh: number;
  channelId: string;
  /** 1–100, oppure null = sconosciuto. */
  levelPct: number | null;
  /** Solo per canali a prezzo variabile; null per i canali `home` (costo derivato). */
  costCents: number | null;
  energySource: EnergySource;
  wallboxSessionKey: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

/** Campi inseriti dall'utente, prima del salvataggio. */
export interface ChargeDraft {
  at: string;
  kind: ChargeKind;
  odometerKm: number | null;
  energyWh: number;
  channelId: string;
  levelPct: number | null;
  costCents: number | null;
  notes: string;
}

export type PriceType = 'home' | 'variable';
export type ChannelColor = 'casa' | 'sc' | 'ev';

export interface Channel {
  id: string;
  name: string;
  priceType: PriceType;
  color: ChannelColor;
  archived: boolean;
}

export type HomePriceStatus = 'provisional' | 'bill';

export interface HomePrice {
  /** YYYY-MM */
  month: string;
  priceE4: number;
  status: HomePriceStatus;
  updatedAt: string;
}

export interface Baseline {
  id: 'baseline';
  /** YYYY-MM-DD */
  date: string;
  odometerKm: number;
  energyByChannelWh: Record<string, number>;
  offChannelWh: number;
  totalCostCents: number | null;
  updatedAt: string;
}

export type SheetName = 'Ricariche' | 'PrezziCasa' | 'PuntoZero' | 'Impostazioni';

export interface GoogleLink {
  folderId: string;
  spreadsheetId: string;
  sheetIds: Record<SheetName, number>;
  linkedAt: string;
}

export type ThemePreference = 'system' | 'light' | 'dark';

export interface Settings {
  id: 'settings';
  batteryUsableWh: number;
  chargeEfficiency: number;
  defaultLevelPct: number;
  defaultHomePriceE4: number;
  anomalyThresholdPct: number;
  theme: ThemePreference;
  channels: Channel[];
  google: GoogleLink | null;
  updatedAt: string;
}

export type OutboxEntity = 'charge' | 'homePrice' | 'baseline' | 'settings';
export type OutboxOp = 'upsert' | 'delete';

export interface OutboxEntry {
  /** `${entity}:${entityId}` */
  key: string;
  entity: OutboxEntity;
  entityId: string;
  op: OutboxOp;
  enqueuedAt: string;
  /** Cresce a ogni nuovo accodamento: la conferma rimuove la voce solo se non è cambiata. */
  revision: number;
  attempts: number;
  lastError: string | null;
}

export type WallboxOutcome = 'corrected' | 'added' | 'discarded' | 'unchanged';

export interface WallboxImport {
  sessionKey: string;
  importedAt: string;
  fileName: string;
  outcome: WallboxOutcome;
  chargeId: string | null;
}

// ---- Valori derivati (mai salvati) ----

export interface AnomalyInfo {
  referenceKWhPer100km: number;
  deltaPct: number;
}

export interface ConsumptionInterval {
  startChargeId: string;
  endChargeId: string;
  levelPct: number;
  startAt: string;
  endAt: string;
  km: number;
  energyWh: number;
  costCents: number;
  costProvisional: boolean;
  kmPerKwh: number;
  kWhPer100km: number;
  costPerKmCents: number;
  includesOtherLevels: boolean;
  anomaly: AnomalyInfo | null;
}

export type PeriodKind = '30d' | '90d' | 'year' | 'all' | 'custom';

export interface Period {
  kind: PeriodKind;
  /** Solo per `custom`, YYYY-MM-DD inclusi. */
  from?: string;
  to?: string;
}

export interface PeriodStats {
  period: Period;
  levelFilter: number | 'all';
  km: number;
  energyWh: number;
  costCents: number;
  intervals: number;
  kmPerKwh: number | null;
  kWhPer100km: number | null;
  costPerKmCents: number | null;
  spendByChannel: Record<string, number>;
  avgPriceByChannelE4: Record<string, number>;
  /** kWh caricati per canale nel periodo (tutte le ricariche, storiche incluse). */
  energyByChannelWh: Record<string, number>;
  /** Totale caricato e speso nel periodo, e costo medio al kWh (null senza energia). */
  chargedWh: number;
  spendCents: number;
  avgPriceE4: number | null;
  estimate?: { kWhPer100km: number; marginPct: number };
}

export interface MonthPoint {
  month: string;
  kWhPer100km: number | null;
  km: number;
  energyWh: number;
  /** Costo degli intervalli del mese (per il costo al km). */
  costCents: number;
  costPerKmCents: number | null;
  spendByChannel: Record<string, number>;
}

export type MonthlySeries = MonthPoint[];

export type SeasonName = 'inverno' | 'primavera' | 'estate' | 'autunno';

export interface SeasonPoint {
  season: SeasonName;
  year: number;
  kWhPer100km: number | null;
}

export type SeasonalSeries = SeasonPoint[];

export interface WallboxSession {
  /** ISO con offset */
  start: string;
  end: string;
  energyWh: number;
  /** Riga del file (1 = intestazioni). */
  line: number;
}

/** Sessioni ravvicinate unite in un'unica ricarica (contracts/wallbox-csv.md, "Pulizia"). */
export interface WallboxEpisode {
  /** Chiave della prima sessione. */
  key: string;
  sessionKeys: string[];
  start: string;
  end: string;
  energyWh: number;
  sessions: number;
  line: number;
}

export interface InvalidRow {
  line: number;
  reason: string;
}

/** Anteprima dell'import del CSV della wallbox (FR-022). */
export interface WallboxMatchPreview {
  corrections: { chargeId: string; fromWh: number; toWh: number; episode: WallboxEpisode }[];
  /** Episodi senza ricarica dopo il punto zero: da aggiungere o scartare. */
  unmatched: WallboxEpisode[];
  ambiguous: { episode: WallboxEpisode; candidates: string[] }[];
  /** Episodi fino alla data del punto zero: diventano ricariche storiche (FR-024). */
  history: WallboxEpisode[];
  /** Ricariche di casa nel periodo del file senza episodio (solo informativo). */
  notFound: string[];
  invalidRows: InvalidRow[];
  alreadyImported: number;
  negligible: number;
  merged: number;
}
