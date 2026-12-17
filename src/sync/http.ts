import type { TokenProvider } from './googleAuth';

/** Risposta HTTP non riuscita di un'API Google. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(`Errore HTTP ${status}`);
    this.name = 'HttpError';
  }
}

/** Rete assente o non raggiungibile dopo tutti i tentativi. */
export class NetworkError extends Error {
  constructor(cause: unknown) {
    super('Rete non disponibile');
    this.name = 'NetworkError';
    this.cause = cause;
  }
}

export interface RequestOptions {
  /**
   * false per le richieste NON idempotenti (append): su errore di rete o 5xx non si sa se Google
   * le ha eseguite, quindi non si ripetono qui; il ciclo successivo rilegge gli id (FR-013).
   * Il 429 si ritenta sempre: la richiesta è stata rifiutata senza essere eseguita.
   */
  idempotent?: boolean;
}

export interface HttpClient {
  request<T = unknown>(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    url: string,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<T>;
}

export interface HttpClientDeps {
  auth: TokenProvider;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  /** Attese tra i tentativi su 429/5xx/rete (contracts/sync-protocol.md, "Errori"). */
  delays?: number[];
}

const DEFAULT_DELAYS = [1000, 2000, 4000, 8000, 16000];

export function createHttpClient(deps: HttpClientDeps): HttpClient {
  const doFetch = deps.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const random = deps.random ?? Math.random;
  const delays = deps.delays ?? DEFAULT_DELAYS;

  return {
    async request<T>(
      method: string,
      url: string,
      body?: unknown,
      options: RequestOptions = {},
    ): Promise<T> {
      const idempotent = options.idempotent ?? true;
      let retries = 0;
      let authRetried = false;
      const backoff = async (err: unknown, safe = idempotent): Promise<void> => {
        const base = delays[retries];
        if (base === undefined || !safe) throw err;
        retries += 1;
        await sleep(base * (0.5 + random()));
      };

      for (;;) {
        const token = await deps.auth.getToken();
        let res: Response;
        try {
          res = await doFetch(url, {
            method,
            headers: {
              Authorization: `Bearer ${token}`,
              ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
          });
        } catch (e) {
          await backoff(new NetworkError(e));
          continue;
        }

        if (res.status === 401 && !authRetried) {
          authRetried = true;
          deps.auth.invalidate();
          continue;
        }
        if (res.status === 429 || res.status >= 500) {
          await backoff(
            new HttpError(res.status, await readBody(res)),
            res.status === 429 || idempotent,
          );
          continue;
        }
        if (!res.ok) throw new HttpError(res.status, await readBody(res));
        const text = await res.text();
        return (text ? JSON.parse(text) : null) as T;
      }
    },
  };
}

async function readBody(res: Response): Promise<unknown> {
  try {
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}
