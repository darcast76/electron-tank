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

export interface LinkResult {
  /** true se cartella e foglio sono stati creati ora, false se ritrovati. */
  created: boolean;
  link: GoogleLink;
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

  const sheets = createSheetsApi(deps.http, spreadsheetId);
  const sheetIds = await ensureTabs(sheets, settings.channels);
  const link: GoogleLink = {
    folderId: folder?.id ?? '',
    spreadsheetId,
    sheetIds,
    linkedAt: toIsoWithOffset(now()),
  };
  await setGoogleLink(link);

  // Tutto ciò che esiste in locale va (ri)scritto: l'upsert per id evita duplicati.
  await db.transaction('rw', [db.charges, db.homePrices, db.baseline, db.outbox], async () => {
    const t = now();
    for (const c of await db.charges.toArray()) await enqueue('charge', c.id, 'upsert', t);
    for (const p of await db.homePrices.toArray()) await enqueue('homePrice', p.month, 'upsert', t);
    if (await db.baseline.get('baseline')) await enqueue('baseline', 'baseline', 'upsert', t);
    await enqueue('settings', 'settings', 'upsert', t);
  });
  notifyLocalChange();
  return { created, link };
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
