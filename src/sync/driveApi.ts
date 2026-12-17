import type { HttpClient } from './http';

/** Drive API v3 (contracts/google-sheet.md "Posizione", contracts/sync-protocol.md). */
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
export const APP_FOLDER_NAME = 'Consumi Tesla';
export const APP_SPREADSHEET_NAME = 'Consumi Tesla';
export const SCHEMA_VERSION = '1';

export interface DriveFile {
  id: string;
  name: string;
  appProperties?: Record<string, string>;
}

export interface DriveApi {
  findAppFile(kind: 'folder' | 'spreadsheet'): Promise<DriveFile | null>;
  createFolder(): Promise<DriveFile>;
  createSpreadsheet(parentId: string): Promise<DriveFile>;
}

export function createDriveApi(http: HttpClient): DriveApi {
  return {
    async findAppFile(kind) {
      const q = `appProperties has { key='consumiTesla' and value='${kind}' } and trashed = false`;
      const url =
        `${DRIVE}?q=${encodeURIComponent(q)}` +
        `&fields=${encodeURIComponent('files(id,name,appProperties)')}&spaces=drive`;
      const res = await http.request<{ files?: DriveFile[] }>('GET', url);
      return res?.files?.[0] ?? null;
    },
    createFolder() {
      return http.request<DriveFile>(
        'POST',
        `${DRIVE}?fields=id,name`,
        {
          name: APP_FOLDER_NAME,
          mimeType: 'application/vnd.google-apps.folder',
          appProperties: { consumiTesla: 'folder' },
        },
        { idempotent: false },
      );
    },
    createSpreadsheet(parentId) {
      return http.request<DriveFile>(
        'POST',
        `${DRIVE}?fields=id,name`,
        {
          name: APP_SPREADSHEET_NAME,
          mimeType: 'application/vnd.google-apps.spreadsheet',
          parents: [parentId],
          appProperties: { consumiTesla: 'spreadsheet', schema: SCHEMA_VERSION },
        },
        { idempotent: false },
      );
    },
  };
}
