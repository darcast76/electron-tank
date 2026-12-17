import type { HttpClient } from './http';

/** Sheets API v4 (contracts/sync-protocol.md, "Endpoint usati"). */
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';

export type Cell = string | number;

export interface SheetProperties {
  sheetId: number;
  title: string;
}

export interface SheetsApi {
  getSheets(): Promise<SheetProperties[]>;
  /** Valori della colonna A dalla riga 2 (gli `id`); posizione i → riga i+2. */
  getIdColumn(sheet: string): Promise<string[]>;
  batchGet(ranges: string[]): Promise<Cell[][][]>;
  updateValues(data: { range: string; values: Cell[][] }[]): Promise<void>;
  append(sheet: string, rows: Cell[][]): Promise<void>;
  batchUpdate(requests: unknown[]): Promise<{ replies?: unknown[] }>;
}

const enc = encodeURIComponent;

export function createSheetsApi(http: HttpClient, spreadsheetId: string): SheetsApi {
  const base = `${SHEETS}/${enc(spreadsheetId)}`;
  return {
    async getSheets() {
      const res = await http.request<{ sheets?: { properties: SheetProperties }[] }>(
        'GET',
        `${base}?fields=${enc('sheets.properties(sheetId,title)')}`,
      );
      return (res?.sheets ?? []).map((s) => s.properties);
    },
    async getIdColumn(sheet) {
      const res = await http.request<{ values?: Cell[][] }>(
        'GET',
        `${base}/values/${enc(`${sheet}!A2:A`)}?majorDimension=ROWS`,
      );
      return (res?.values ?? []).map((r) => String(r[0] ?? ''));
    },
    async batchGet(ranges) {
      const q = ranges.map((r) => `ranges=${enc(r)}`).join('&');
      const res = await http.request<{ valueRanges?: { values?: Cell[][] }[] }>(
        'GET',
        `${base}/values:batchGet?${q}&valueRenderOption=UNFORMATTED_VALUE`,
      );
      return (res?.valueRanges ?? []).map((v) => v.values ?? []);
    },
    async updateValues(data) {
      await http.request('POST', `${base}/values:batchUpdate`, { valueInputOption: 'RAW', data });
    },
    async append(sheet, rows) {
      await http.request(
        'POST',
        `${base}/values/${enc(`${sheet}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
        { values: rows },
        { idempotent: false },
      );
    },
    async batchUpdate(requests) {
      // deleteDimension e addSheet non sono idempotenti: ripeterli cancellerebbe righe sbagliate.
      return (
        (await http.request<{ replies?: unknown[] }>(
          'POST',
          `${base}:batchUpdate`,
          { requests },
          { idempotent: false },
        )) ?? {}
      );
    },
  };
}

/** 1 → A, 15 → O, 27 → AA */
export function columnLetter(n: number): string {
  let s = '';
  let x = n;
  while (x > 0) {
    const m = (x - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
}
