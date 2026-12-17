import { db } from '../data/db';
import { enqueue } from '../data/outbox';
import { getSettings, setGoogleLink } from '../data/settings';
import { notifyLocalChange } from '../data/changes';
import type { GoogleLink, SheetName } from '../domain/types';
import { toIsoWithOffset } from '../domain/units';
import { createDriveApi } from './driveApi';
import type { TokenProvider } from './googleAuth';
import type { HttpClient } from './http';
import { headersFor, SHEET_NAMES } from './sheetMapping';
import { columnLetter, createSheetsApi, type SheetsApi } from './sheetsApi';
import { restoreFromSheet, type RestoreResult } from './restore';

export interface LinkResult {
  /** true se cartella e foglio sono stati creati ora, false se ritrovati. */
  created: boolean;
  link: GoogleLink;
  /** Dati letti dal foglio esistente (ripristino su nuovo dispositivo). */
  restored?: RestoreResult;
}

/**
 * Primo collegamento (contracts/sync-protocol.md): cerca cartella e foglio dell'app, altrimenti li
 * crea con le 4 schede e le intestazioni; salva data-model.md Settings.google e accoda tutto.
 */
export async function linkGoogle(deps: {
  http: HttpClient;
  auth: TokenProvider;
  now?: () => Date;
}): Promise<LinkResult> {
  const now = deps.now ?? (() => new Date());
  await deps.auth.getToken({ interactive: true });
  const drive = createDriveApi(deps.http);
  const settings = await getSettings();

  let folder = await drive.findAppFile('folder');
  const existing = await drive.findAppFile('spreadsheet');
  let spreadsheetId: string;
  let created = false;
  if (existing) {
    spreadsheetId = existing.id;
  } else {
    folder ??= await drive.createFolder();
    spreadsheetId = (await drive.createSpreadsheet(folder.id)).id;
    created = true;
  }

  // Cosa esiste in locale PRIMA del ripristino: solo questo va (ri)scritto sul foglio.
  const local = {
    charges: await db.charges.toCollection().primaryKeys(),
    homePrices: await db.homePrices.toCollection().primaryKeys(),
    baseline: (await db.baseline.get('baseline')) !== undefined,
    settings: (await db.settings.get('settings')) !== undefined,
  };

  const sheets = createSheetsApi(deps.http, spreadsheetId);
  const sheetIds = await ensureTabs(sheets, settings.channels);
  const restored = existing ? await restoreFromSheet(deps.http, spreadsheetId, now()) : undefined;
  const link: GoogleLink = {
    folderId: folder?.id ?? '',
    spreadsheetId,
    sheetIds,
    linkedAt: toIsoWithOffset(now()),
  };
  await setGoogleLink(link);

  // I dati locali preesistenti vanno (ri)scritti (l'upsert per id evita duplicati); quelli appena
  // letti dal foglio no (contracts/sync-protocol.md, "Ripristino", punto 4).
  await db.transaction('rw', [db.outbox], async () => {
    const t = now();
    for (const id of local.charges) await enqueue('charge', id, 'upsert', t);
    for (const m of local.homePrices) await enqueue('homePrice', m, 'upsert', t);
    if (local.baseline) await enqueue('baseline', 'baseline', 'upsert', t);
    if (created || local.settings) await enqueue('settings', 'settings', 'upsert', t);
  });
  notifyLocalChange();
  return { created, link, ...(restored ? { restored } : {}) };
}

/** Crea le schede mancanti (rinomina il foglio vuoto iniziale), blocca la riga 1, scrive le intestazioni. */
export async function ensureTabs(
  sheets: SheetsApi,
  channels: Parameters<typeof headersFor>[1],
): Promise<Record<SheetName, number>> {
  const existing = await sheets.getSheets();
  const ids = new Map(existing.map((s) => [s.title, s.sheetId]));
  const missing = SHEET_NAMES.filter((n) => !ids.has(n));
  const requests: unknown[] = [];
  const order: (SheetName | null)[] = [];

  const strangers = existing.filter((s) => !(SHEET_NAMES as readonly string[]).includes(s.title));
  let renameTarget = existing.length === 1 && strangers.length === 1 ? strangers[0] : undefined;

  for (const name of missing) {
    if (renameTarget) {
      requests.push({
        updateSheetProperties: {
          properties: {
            sheetId: renameTarget.sheetId,
            title: name,
            gridProperties: { frozenRowCount: 1 },
          },
          fields: 'title,gridProperties.frozenRowCount',
        },
      });
      ids.set(name, renameTarget.sheetId);
      order.push(null);
      renameTarget = undefined;
    } else {
      requests.push({
        addSheet: { properties: { title: name, gridProperties: { frozenRowCount: 1 } } },
      });
      order.push(name);
    }
  }

  if (requests.length) {
    const res = await sheets.batchUpdate(requests);
    (res.replies ?? []).forEach((reply, i) => {
      const name = order[i];
      const props = (reply as { addSheet?: { properties?: { sheetId: number } } }).addSheet
        ?.properties;
      if (name && props) ids.set(name, props.sheetId);
    });
  }

  if (missing.length) {
    await sheets.updateValues(
      missing.map((name) => {
        const h = headersFor(name, channels);
        return { range: `${name}!A1:${columnLetter(h.length)}1`, values: [h] };
      }),
    );
  }

  const result = {} as Record<SheetName, number>;
  for (const n of SHEET_NAMES) {
    const id = ids.get(n);
    if (id === undefined) throw new Error(`Scheda ${n} non creata`);
    result[n] = id;
  }
  return result;
}
