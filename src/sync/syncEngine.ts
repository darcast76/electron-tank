import { db } from '../data/db';
import { confirmSent, markFailed, pendingEntries } from '../data/outbox';
import { getSettings } from '../data/settings';
import type { OutboxEntry, SheetName } from '../domain/types';
import { toIsoWithOffset } from '../domain/units';
import { AuthRequiredError, type TokenProvider } from './googleAuth';
import { HttpError, NetworkError, type HttpClient } from './http';
import {
  baselineToRow,
  chargeToRow,
  headersFor,
  homePriceToRow,
  settingsToRows,
  type MappingContext,
} from './sheetMapping';
import { columnLetter, createSheetsApi, type Cell } from './sheetsApi';

/** Ciclo di sincronizzazione (contracts/sync-protocol.md, passi 1-7). */

export type SyncErrorKind = 'auth' | 'notFound' | 'network' | 'mapping';

export interface SyncStatus {
  linked: boolean;
  running: boolean;
  lastSuccessAt: string | null;
  error: { kind: SyncErrorKind; message: string } | null;
}

export interface SyncEngine {
  /** Avvia un ciclo (se ne è in corso uno, ne programma un altro subito dopo). */
  run(): Promise<void>;
  /** Chiede un nuovo token con il consenso dell'utente e riparte. */
  reconnect(): Promise<void>;
  getStatus(): SyncStatus;
  subscribe(fn: (s: SyncStatus) => void): () => void;
}

export interface SyncEngineDeps {
  http: HttpClient;
  auth: TokenProvider;
  isOnline?: () => boolean;
  now?: () => Date;
}

const SHEET_OF: Record<OutboxEntry['entity'], SheetName> = {
  charge: 'Ricariche',
  homePrice: 'PrezziCasa',
  baseline: 'PuntoZero',
  settings: 'Impostazioni',
};

interface SheetBatch {
  entries: OutboxEntry[];
  upserts: Map<string, Cell[]>;
  deletes: Set<string>;
  writeHeader: boolean;
}

export function classifyError(e: unknown): { kind: SyncErrorKind; message: string } {
  if (e instanceof AuthRequiredError || (e instanceof HttpError && e.status === 401))
    return { kind: 'auth', message: 'Serve riconnettere Google' };
  if (e instanceof HttpError && (e.status === 403 || e.status === 404))
    return { kind: 'notFound', message: 'Foglio non trovato o non accessibile' };
  if (e instanceof HttpError && e.status === 400)
    return { kind: 'mapping', message: 'Dati non accettati dal foglio' };
  if (e instanceof NetworkError || e instanceof HttpError)
    return { kind: 'network', message: 'Google non raggiungibile, nuovo tentativo più tardi' };
  return { kind: 'network', message: e instanceof Error ? e.message : String(e) };
}

export function createSyncEngine(deps: SyncEngineDeps): SyncEngine {
  const now = deps.now ?? (() => new Date());
  const isOnline =
    deps.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const listeners = new Set<(s: SyncStatus) => void>();
  let status: SyncStatus = { linked: false, running: false, lastSuccessAt: null, error: null };
  let current: Promise<void> | null = null;
  let again = false;

  const setStatus = (patch: Partial<SyncStatus>) => {
    status = { ...status, ...patch };
    for (const fn of listeners) fn(status);
  };

  async function cycle(): Promise<void> {
    const settings = await getSettings();
    const link = settings.google;
    setStatus({ linked: link !== null });
    if (!link || !isOnline()) return;

    const entries = await pendingEntries();
    if (entries.length === 0) {
      setStatus({ error: null, lastSuccessAt: toIsoWithOffset(now()) });
      return;
    }

    try {
      await deps.auth.getToken();
    } catch (e) {
      setStatus({ error: classifyError(e) });
      return;
    }

    const ctx: MappingContext = {
      channels: settings.channels,
      homePrices: await db.homePrices.toArray(),
      defaultHomePriceE4: settings.defaultHomePriceE4,
    };

    // Prepara le righe per scheda leggendo lo stato corrente delle entità.
    const batches = new Map<SheetName, SheetBatch>();
    for (const entry of entries) {
      const sheet = SHEET_OF[entry.entity];
      const b: SheetBatch = batches.get(sheet) ?? {
        entries: [],
        upserts: new Map(),
        deletes: new Set(),
        writeHeader: false,
      };
      batches.set(sheet, b);
      b.entries.push(entry);
      if (entry.op === 'delete') {
        b.deletes.add(entry.entityId);
        continue;
      }
      switch (entry.entity) {
        case 'charge': {
          const c = await db.charges.get(entry.entityId);
          if (c) b.upserts.set(c.id, chargeToRow(c, ctx));
          else b.deletes.add(entry.entityId);
          break;
        }
        case 'homePrice': {
          const p = await db.homePrices.get(entry.entityId);
          if (p) b.upserts.set(p.month, homePriceToRow(p));
          else b.deletes.add(entry.entityId);
          break;
        }
        case 'baseline': {
          const bl = await db.baseline.get(entry.entityId);
          if (bl) {
            b.upserts.set(bl.id, baselineToRow(bl, settings.channels));
            b.writeHeader = true; // le colonne dipendono dai canali
          } else b.deletes.add(entry.entityId);
          break;
        }
        case 'settings':
          for (const row of settingsToRows(settings)) b.upserts.set(String(row[0]), row);
          break;
      }
    }

    const sheets = createSheetsApi(deps.http, link.spreadsheetId);
    let firstError: { kind: SyncErrorKind; message: string } | null = null;

    for (const [sheet, b] of batches) {
      try {
        const ids = await sheets.getIdColumn(sheet);
        const rowOf = new Map<string, number>();
        ids.forEach((id, i) => {
          if (id && !rowOf.has(id)) rowOf.set(id, i + 2);
        });

        const updates: { range: string; values: Cell[][] }[] = [];
        const appends: Cell[][] = [];
        for (const [id, row] of b.upserts) {
          if (b.deletes.has(id)) continue;
          const r = rowOf.get(id);
          if (r)
            updates.push({
              range: `${sheet}!A${r}:${columnLetter(row.length)}${r}`,
              values: [row],
            });
          else appends.push(row);
        }
        if (b.writeHeader) {
          const h = headersFor(sheet, settings.channels);
          updates.push({ range: `${sheet}!A1:${columnLetter(h.length)}1`, values: [h] });
        }
        if (updates.length) await sheets.updateValues(updates);
        if (appends.length) await sheets.append(sheet, appends);

        const rowsToDelete = [...b.deletes]
          .map((id) => rowOf.get(id))
          .filter((r): r is number => r !== undefined)
          .sort((x, y) => y - x);
        if (rowsToDelete.length) {
          await sheets.batchUpdate(
            rowsToDelete.map((r) => ({
              deleteDimension: {
                range: {
                  sheetId: link.sheetIds[sheet],
                  dimension: 'ROWS',
                  startIndex: r - 1,
                  endIndex: r,
                },
              },
            })),
          );
        }
        await confirmSent(b.entries);
      } catch (e) {
        const err = classifyError(e);
        firstError ??= err;
        await markFailed(b.entries, err.message);
        // Un errore di mappatura riguarda solo questa scheda; gli altri fermano il ciclo.
        if (err.kind !== 'mapping') break;
      }
    }

    setStatus(
      firstError ? { error: firstError } : { error: null, lastSuccessAt: toIsoWithOffset(now()) },
    );
  }

  async function loop(): Promise<void> {
    setStatus({ running: true });
    try {
      do {
        again = false;
        await cycle();
      } while (again && !status.error);
    } finally {
      current = null;
      setStatus({ running: false });
    }
  }

  return {
    run() {
      if (current) {
        again = true;
        return current;
      }
      current = loop();
      return current;
    },
    async reconnect() {
      try {
        await deps.auth.getToken({ interactive: true, forceRefresh: true });
        setStatus({ error: null });
      } catch (e) {
        setStatus({ error: classifyError(e) });
        return;
      }
      await this.run();
    },
    getStatus: () => status,
    subscribe(fn) {
      listeners.add(fn);
      fn(status);
      return () => listeners.delete(fn);
    },
  };
}
