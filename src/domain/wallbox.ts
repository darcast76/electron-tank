import Papa from 'papaparse';
import type {
  Charge,
  InvalidRow,
  WallboxEpisode,
  WallboxMatchPreview,
  WallboxSession,
} from './types';
import { kWhToWh, parseDecimalIt, toIsoWithOffset, toLocalDateValue } from './units';

/** Import del CSV della wallbox (FR-022, FR-023; contracts/wallbox-csv.md). */

export interface WallboxAdapter {
  id: string;
  columns: { start: string; end: string; energy: string };
  /** Formato data: `dmy` = dd/MM/yyyy HH:mm[:ss], `iso` = yyyy-MM-dd HH:mm[:ss] o ISO. */
  dateFormat: 'dmy' | 'iso';
  energyUnit: 'kWh' | 'Wh';
}

export const WALLBOX_GARAGE_V1: WallboxAdapter = {
  id: 'wallbox-garage-v1',
  columns: { start: 'Inizio', end: 'Fine', energy: 'Energia erogata (kWh)' },
  dateFormat: 'dmy',
  energyUnit: 'kWh',
};

const KNOWN_ADAPTERS = [WALLBOX_GARAGE_V1];
const MIN_WH = 100;
const MERGE_GAP_MIN = 120;
const MATCH_WINDOW_MS = 36 * 3600 * 1000;
const MAX_WH = 100000;

export interface ParsedWallboxCsv {
  rows: { line: number; values: Record<string, string> }[];
  headers: string[];
  /** Adapter riconosciuto dalle intestazioni; null = serve la mappatura manuale. */
  adapter: WallboxAdapter | null;
}

export function parseWallboxCsv(text: string): ParsedWallboxCsv {
  const res = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ''), {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim(),
  });
  const headers = res.meta.fields ?? [];
  const adapter =
    KNOWN_ADAPTERS.find((a) => Object.values(a.columns).every((c) => headers.includes(c))) ?? null;
  return { rows: res.data.map((values, i) => ({ line: i + 2, values })), headers, adapter };
}

function parseDate(text: string, format: WallboxAdapter['dateFormat']): Date | null {
  const s = text.trim();
  const m =
    format === 'dmy'
      ? /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s)
      : /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(s);
  if (!m) return null;
  const n = m.slice(1).map((x) => Number(x ?? 0));
  const [d, mo, y] = format === 'dmy' ? [n[0]!, n[1]!, n[2]!] : [n[2]!, n[1]!, n[0]!];
  const date = new Date(y, mo - 1, d, n[3]!, n[4]!, n[5] ?? 0);
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d
    ? date
    : null;
}

/** Righe → sessioni normalizzate (ora locale del dispositivo), con le righe non valide e il motivo. */
export function normalizeRows(
  rows: ParsedWallboxCsv['rows'],
  adapter: WallboxAdapter,
): { sessions: WallboxSession[]; invalid: InvalidRow[] } {
  const sessions: WallboxSession[] = [];
  const invalid: InvalidRow[] = [];
  for (const { line, values } of rows) {
    const start = parseDate(values[adapter.columns.start] ?? '', adapter.dateFormat);
    const end = parseDate(values[adapter.columns.end] ?? '', adapter.dateFormat);
    if (!start || !end) {
      invalid.push({ line, reason: 'data non leggibile' });
      continue;
    }
    if (end < start) {
      invalid.push({ line, reason: 'la fine precede l’inizio' });
      continue;
    }
    const raw = parseDecimalIt(values[adapter.columns.energy] ?? '');
    const energyWh =
      raw === null ? null : adapter.energyUnit === 'kWh' ? kWhToWh(raw) : Math.round(raw);
    if (energyWh === null || energyWh < 0 || energyWh > MAX_WH) {
      invalid.push({ line, reason: 'energia mancante o fuori scala (0–100 kWh)' });
      continue;
    }
    sessions.push({ start: toIsoWithOffset(start), end: toIsoWithOffset(end), energyWh, line });
  }
  return { sessions, invalid };
}

/** SHA-256(inizio locale|Wh), primi 16 caratteri esadecimali (contracts/wallbox-csv.md). */
export async function sessionKey(s: WallboxSession): Promise<string> {
  // Ora locale del file (senza offset): la stessa chiave su dispositivi in fusi diversi.
  const data = new TextEncoder().encode(`${s.start.slice(0, 19)}|${s.energyWh}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return [...hash.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Pulizia: esclude le sessioni sotto `minWh` (cavo collegato senza carica), poi unisce le sessioni
 * consecutive a meno di `mergeGapMin` minuti in un episodio.
 */
export async function buildEpisodes(
  sessions: WallboxSession[],
  opts: { minWh?: number; mergeGapMin?: number } = {},
): Promise<{ episodes: WallboxEpisode[]; negligible: WallboxSession[] }> {
  const minWh = opts.minWh ?? MIN_WH;
  const gapMs = (opts.mergeGapMin ?? MERGE_GAP_MIN) * 60000;
  const sorted = [...sessions].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const negligible = sorted.filter((s) => s.energyWh < minWh);
  const episodes: WallboxEpisode[] = [];
  for (const s of sorted) {
    if (s.energyWh < minWh) continue;
    const key = await sessionKey(s);
    const last = episodes[episodes.length - 1];
    if (last && Date.parse(s.start) - Date.parse(last.end) <= gapMs) {
      last.end = Date.parse(s.end) > Date.parse(last.end) ? s.end : last.end;
      last.energyWh += s.energyWh;
      last.sessions += 1;
      last.sessionKeys.push(key);
    } else {
      episodes.push({
        key,
        sessionKeys: [key],
        start: s.start,
        end: s.end,
        energyWh: s.energyWh,
        sessions: 1,
        line: s.line,
      });
    }
  }
  return { episodes, negligible };
}

/**
 * Abbinamento episodi ↔ ricariche di casa (contracts/wallbox-csv.md, "Abbinamento"):
 * la ricarica all'orario X va all'episodio con start ≤ X < start del successivo ed entro 36 ore
 * dalla fine. Gli episodi fino alla data del punto zero diventano storico.
 */
export function matchEpisodes(
  episodes: WallboxEpisode[],
  charges: Charge[],
  imported: Set<string>,
  opts: { baselineDate: string | null; homeChannelIds: string[] },
): Omit<WallboxMatchPreview, 'invalidRows' | 'negligible'> {
  const sorted = [...episodes].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const home = charges.filter(
    (c) => c.kind === 'live' && opts.homeChannelIds.includes(c.channelId),
  );
  const byEpisode = new Map<string, Charge[]>();
  // Chiavi già usate da ricariche di qualsiasi tipo: sopravvivono al ripristino dal foglio,
  // a differenza della tabella locale wallboxImports.
  const keyed = new Set(charges.map((c) => c.wallboxSessionKey).filter((k): k is string => !!k));
  const notFound: string[] = [];
  const first = sorted[0] ? Date.parse(sorted[0].start) : Infinity;
  const last = sorted.length ? Math.max(...sorted.map((e) => Date.parse(e.end))) : -Infinity;

  for (const c of home) {
    const x = Date.parse(c.at);
    let idx = -1;
    for (let k = 0; k < sorted.length; k++) {
      if (Date.parse(sorted[k]!.start) <= x) idx = k;
      else break;
    }
    const ep = idx >= 0 ? sorted[idx]! : undefined;
    if (ep && x - Date.parse(ep.end) <= MATCH_WINDOW_MS) {
      byEpisode.set(ep.key, [...(byEpisode.get(ep.key) ?? []), c]);
    } else if (x >= first && x <= last + MATCH_WINDOW_MS) {
      notFound.push(c.id);
    }
  }

  const out: Omit<WallboxMatchPreview, 'invalidRows' | 'negligible'> = {
    corrections: [],
    unmatched: [],
    ambiguous: [],
    history: [],
    notFound,
    alreadyImported: 0,
    merged: sorted.filter((e) => e.sessions > 1).length,
  };
  for (const ep of sorted) {
    const matched = byEpisode.get(ep.key) ?? [];
    const done = ep.sessionKeys.every((k) => imported.has(k)) || keyed.has(ep.key);
    if (done) {
      out.alreadyImported += 1;
    } else if (matched.length > 1) {
      out.ambiguous.push({ episode: ep, candidates: matched.map((c) => c.id) });
    } else if (matched.length === 1) {
      const c = matched[0]!;
      out.corrections.push({ chargeId: c.id, fromWh: c.energyWh, toWh: ep.energyWh, episode: ep });
    } else if (opts.baselineDate && toLocalDateValue(new Date(ep.end)) <= opts.baselineDate) {
      out.history.push(ep);
    } else {
      out.unmatched.push(ep);
    }
  }
  return out;
}
