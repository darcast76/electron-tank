/**
 * Google Identity Services, token model (research R5). Il token vive solo in memoria.
 * Scope unico `drive.file`: l'app vede solo i file che ha creato lei.
 */

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
}

interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void;
}

interface GoogleOAuth2 {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    callback: (r: TokenResponse) => void;
    error_callback?: (e: { type?: string; message?: string }) => void;
  }): TokenClient;
  revoke?(token: string, done?: () => void): void;
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOAuth2 } };
  }
}

/** Serve un'azione dell'utente (tocco su "Collega" o "Riconnetti Google"). */
export class AuthRequiredError extends Error {
  constructor(reason: string) {
    super(`Autorizzazione Google necessaria (${reason})`);
    this.name = 'AuthRequiredError';
  }
}

export interface TokenProvider {
  /** Token valido; senza `interactive` non mostra mai finestre di consenso. */
  getToken(opts?: { interactive?: boolean; forceRefresh?: boolean }): Promise<string>;
  /** Scarta il token corrente (es. dopo un 401). */
  invalidate(): void;
  hasToken(): boolean;
}

export interface GoogleAuthOptions {
  clientId: string;
  loadScript?: () => Promise<GoogleOAuth2>;
  now?: () => number;
}

function defaultLoadScript(): Promise<GoogleOAuth2> {
  const ready = window.google?.accounts?.oauth2;
  if (ready) return Promise.resolve(ready);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => {
      const oauth2 = window.google?.accounts?.oauth2;
      if (oauth2) resolve(oauth2);
      else reject(new AuthRequiredError('libreria Google non disponibile'));
    };
    script.onerror = () => reject(new AuthRequiredError('libreria Google non raggiungibile'));
    document.head.appendChild(script);
  });
}

export function createGoogleAuth(options: GoogleAuthOptions): TokenProvider {
  const now = options.now ?? (() => Date.now());
  const load = options.loadScript ?? defaultLoadScript;
  let current: { token: string; expiresAt: number } | null = null;
  let pending: Promise<string> | null = null;

  const request = async (prompt: string): Promise<string> => {
    if (!options.clientId) throw new AuthRequiredError('client ID non configurato');
    const oauth2 = await load();
    return new Promise<string>((resolve, reject) => {
      const client = oauth2.initTokenClient({
        client_id: options.clientId,
        scope: DRIVE_FILE_SCOPE,
        callback: (r) => {
          if (r.error || !r.access_token) {
            reject(new AuthRequiredError(r.error ?? 'token assente'));
            return;
          }
          const ttl = Number(r.expires_in ?? 3600);
          // margine di un minuto sulla scadenza
          current = { token: r.access_token, expiresAt: now() + Math.max(ttl - 60, 30) * 1000 };
          resolve(r.access_token);
        },
        error_callback: (e) => reject(new AuthRequiredError(e.type ?? 'errore')),
      });
      client.requestAccessToken({ prompt });
    });
  };

  return {
    async getToken(opts = {}) {
      if (!opts.forceRefresh && current && current.expiresAt > now()) return current.token;
      // Una richiesta silenziosa in corso si riusa solo per un'altra silenziosa: il tocco
      // dell'utente ("Collega", "Riconnetti") deve aprire il consenso.
      if (pending && !opts.interactive && !opts.forceRefresh) return pending;
      const p: Promise<string> = request(opts.interactive ? '' : 'none').finally(() => {
        if (pending === p) pending = null;
      });
      pending = p;
      return p;
    },
    invalidate() {
      current = null;
    },
    hasToken() {
      return current !== null && current.expiresAt > now();
    },
  };
}
