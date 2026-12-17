/**
 * Finto Google Drive + Sheets in memoria, condiviso da MSW (integrazione) e Playwright (e2e).
 * Implementa solo gli endpoint di contracts/sync-protocol.md, "Endpoint usati".
 */

export type Cell = string | number;

interface FakeFile {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  appProperties: Record<string, string>;
}

interface FakeSheet {
  sheetId: number;
  title: string;
  frozenRows: number;
  rows: Cell[][];
}

export interface FakeRequest {
  method: string;
  url: string;
  body: unknown;
}

export interface FakeResponse {
  status: number;
  json: unknown;
}

const colIndex = (letters: string) =>
  letters.split('').reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0) - 1;

/** "Ricariche!A5:O5" → { sheet, row0, col0 } */
function parseRange(range: string): { sheet: string; row0: number; col0: number } {
  const [sheet, cells = 'A1'] = range.split('!') as [string, string?];
  const m = /^([A-Z]+)(\d+)?/.exec(cells);
  return { sheet, col0: colIndex(m?.[1] ?? 'A'), row0: m?.[2] ? Number(m[2]) - 1 : 0 };
}

export class FakeGoogle {
  files: FakeFile[] = [];
  spreadsheets = new Map<string, FakeSheet[]>();
  requests: FakeRequest[] = [];
  private seq = 0;

  private nextId(prefix: string) {
    this.seq += 1;
    return `${prefix}${this.seq}`;
  }

  /** Il foglio unico dell'app, se creato. */
  get spreadsheet(): FakeSheet[] | undefined {
    return [...this.spreadsheets.values()][0];
  }

  sheet(title: string): FakeSheet | undefined {
    return this.spreadsheet?.find((s) => s.title === title);
  }

  /** Righe dati (senza intestazione) di una scheda. */
  dataRows(title: string): Cell[][] {
    return (this.sheet(title)?.rows ?? []).slice(1).filter((r) => r.some((c) => c !== ''));
  }

  handle(method: string, rawUrl: string, body: unknown): FakeResponse {
    this.requests.push({ method, url: rawUrl, body });
    const url = new URL(rawUrl);
    const path = decodeURIComponent(url.pathname);

    if (url.hostname === 'www.googleapis.com' && path === '/drive/v3/files') {
      if (method === 'GET') {
        const q = url.searchParams.get('q') ?? '';
        const value = /value='(\w+)'/.exec(q)?.[1];
        const files = this.files.filter((f) => f.appProperties.consumiTesla === value);
        return { status: 200, json: { files } };
      }
      if (method === 'POST') {
        const b = body as Omit<FakeFile, 'id'>;
        const file: FakeFile = {
          id: this.nextId(b.mimeType.endsWith('folder') ? 'folder' : 'ss'),
          name: b.name,
          mimeType: b.mimeType,
          parents: b.parents ?? [],
          appProperties: b.appProperties ?? {},
        };
        this.files.push(file);
        if (file.mimeType.endsWith('spreadsheet')) {
          this.spreadsheets.set(file.id, [
            { sheetId: 0, title: 'Foglio1', frozenRows: 0, rows: [] },
          ]);
        }
        return { status: 200, json: { id: file.id, name: file.name } };
      }
    }

    const m = /^\/v4\/spreadsheets\/([^/:]+)(.*)$/.exec(path);
    if (url.hostname === 'sheets.googleapis.com' && m) {
      const [, id, rest] = m as unknown as [string, string, string];
      const sheets = this.spreadsheets.get(id);
      if (!sheets) return { status: 404, json: { error: { message: 'not found' } } };

      if (rest === '' && method === 'GET') {
        return {
          status: 200,
          json: {
            sheets: sheets.map((s) => ({ properties: { sheetId: s.sheetId, title: s.title } })),
          },
        };
      }
      if (rest === ':batchUpdate' && method === 'POST') {
        return this.batchUpdate(sheets, (body as { requests: Record<string, unknown>[] }).requests);
      }
      if (rest === '/values:batchUpdate' && method === 'POST') {
        for (const d of (body as { data: { range: string; values: Cell[][] }[] }).data) {
          this.write(sheets, d.range, d.values);
        }
        return { status: 200, json: {} };
      }
      if (rest === '/values:batchGet' && method === 'GET') {
        const valueRanges = url.searchParams
          .getAll('ranges')
          .map((r) => ({ values: this.read(sheets, r) }));
        return { status: 200, json: { valueRanges } };
      }
      const append = /^\/values\/(.+):append$/.exec(rest);
      if (append && method === 'POST') {
        const { sheet } = parseRange(append[1]!);
        const s = sheets.find((x) => x.title === sheet);
        if (!s) return { status: 400, json: { error: { message: `no sheet ${sheet}` } } };
        let last = s.rows.length;
        while (last > 0 && !s.rows[last - 1]!.some((c) => c !== '')) last -= 1;
        s.rows.splice(last, 0, ...(body as { values: Cell[][] }).values.map((r) => [...r]));
        return { status: 200, json: {} };
      }
      const get = /^\/values\/(.+)$/.exec(rest);
      if (get && method === 'GET') {
        return { status: 200, json: { values: this.read(sheets, get[1]!) } };
      }
    }
    return {
      status: 404,
      json: { error: { message: `endpoint non simulato: ${method} ${path}` } },
    };
  }

  private batchUpdate(sheets: FakeSheet[], requests: Record<string, unknown>[]): FakeResponse {
    const replies: unknown[] = [];
    for (const r of requests) {
      if (r.addSheet) {
        const p = (
          r.addSheet as {
            properties: { title: string; gridProperties?: { frozenRowCount?: number } };
          }
        ).properties;
        const sheetId = 1000 + sheets.length;
        sheets.push({
          sheetId,
          title: p.title,
          frozenRows: p.gridProperties?.frozenRowCount ?? 0,
          rows: [],
        });
        replies.push({ addSheet: { properties: { sheetId, title: p.title } } });
      } else if (r.updateSheetProperties) {
        const u = r.updateSheetProperties as {
          properties: {
            sheetId: number;
            title?: string;
            gridProperties?: { frozenRowCount?: number };
          };
        };
        const s = sheets.find((x) => x.sheetId === u.properties.sheetId);
        if (!s) return { status: 400, json: { error: { message: 'sheetId' } } };
        if (u.properties.title) s.title = u.properties.title;
        if (u.properties.gridProperties?.frozenRowCount !== undefined)
          s.frozenRows = u.properties.gridProperties.frozenRowCount;
        replies.push({});
      } else if (r.deleteDimension) {
        const d = r.deleteDimension as {
          range: { sheetId: number; startIndex: number; endIndex: number };
        };
        const s = sheets.find((x) => x.sheetId === d.range.sheetId);
        if (!s) return { status: 400, json: { error: { message: 'sheetId' } } };
        s.rows.splice(d.range.startIndex, d.range.endIndex - d.range.startIndex);
        replies.push({});
      } else {
        return {
          status: 400,
          json: { error: { message: `richiesta non simulata ${Object.keys(r)[0]}` } },
        };
      }
    }
    return { status: 200, json: { replies } };
  }

  private write(sheets: FakeSheet[], range: string, values: Cell[][]) {
    const { sheet, row0, col0 } = parseRange(range);
    const s = sheets.find((x) => x.title === sheet);
    if (!s) throw new Error(`scheda ${sheet} assente`);
    values.forEach((vals, i) => {
      const row = (s.rows[row0 + i] ??= []);
      vals.forEach((v, j) => {
        while (row.length < col0 + j) row.push('');
        row[col0 + j] = v;
      });
    });
    for (let i = 0; i < s.rows.length; i++) s.rows[i] ??= [];
  }

  private read(sheets: FakeSheet[], range: string): Cell[][] {
    const { sheet, row0 } = parseRange(range);
    const s = sheets.find((x) => x.title === sheet);
    if (!s) return [];
    const onlyA = /![A-Z]+\d*:A$/.test(range) || /!A\d+:A$/.test(range);
    const rows = s.rows.slice(row0).map((r) => (onlyA ? [r[0] ?? ''] : [...r]));
    while (rows.length && !rows[rows.length - 1]!.some((c) => c !== '')) rows.pop();
    return rows;
  }
}
