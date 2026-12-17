import { describe, expect, it, vi } from 'vitest';
import { createHttpClient, HttpError, NetworkError } from '../../src/sync/http';
import type { TokenProvider } from '../../src/sync/googleAuth';

function fakeAuth(): TokenProvider & { invalidations: number; tokens: string[] } {
  let n = 0;
  const a = {
    invalidations: 0,
    tokens: [] as string[],
    async getToken() {
      const t = `tok${n}`;
      a.tokens.push(t);
      return t;
    },
    invalidate() {
      a.invalidations += 1;
      n += 1;
    },
    hasToken: () => true,
  };
  return a;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('client HTTP delle API Google', () => {
  it('aggiunge il token e restituisce il JSON', async () => {
    const auth = fakeAuth();
    const fetch = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok0');
      expect(init?.body).toBe('{"a":1}');
      return json(200, { ok: true });
    });
    const http = createHttpClient({ auth, fetch });
    await expect(http.request('POST', 'https://x', { a: 1 })).resolves.toEqual({ ok: true });
  });

  it('su 401 rinnova il token una sola volta', async () => {
    const auth = fakeAuth();
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json(401, {}))
      .mockResolvedValueOnce(json(200, { ok: 1 }));
    const http = createHttpClient({ auth, fetch });
    await expect(http.request('GET', 'https://x')).resolves.toEqual({ ok: 1 });
    expect(auth.invalidations).toBe(1);
    expect(auth.tokens).toEqual(['tok0', 'tok1']);

    const fetch2 = vi.fn().mockResolvedValue(json(401, { error: 'x' }));
    const http2 = createHttpClient({ auth: fakeAuth(), fetch: fetch2 });
    await expect(http2.request('GET', 'https://x')).rejects.toMatchObject({ status: 401 });
    expect(fetch2).toHaveBeenCalledTimes(2);
  });

  it('su 429/5xx ritenta con backoff 1-2-4-8-16 s con jitter', async () => {
    const sleeps: number[] = [];
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json(429, {}))
      .mockResolvedValueOnce(json(503, {}))
      .mockResolvedValueOnce(json(200, { ok: 1 }));
    const http = createHttpClient({
      auth: fakeAuth(),
      fetch,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      random: () => 0.5,
    });
    await expect(http.request('GET', 'https://x')).resolves.toEqual({ ok: 1 });
    expect(sleeps).toEqual([1000, 2000]);
  });

  it('dopo 5 nuovi tentativi si ferma', async () => {
    const fetch = vi.fn().mockResolvedValue(json(500, {}));
    const http = createHttpClient({ auth: fakeAuth(), fetch, sleep: async () => {} });
    await expect(http.request('GET', 'https://x')).rejects.toBeInstanceOf(HttpError);
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it('errori di rete → NetworkError dopo i tentativi', async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const http = createHttpClient({ auth: fakeAuth(), fetch, sleep: async () => {} });
    await expect(http.request('GET', 'https://x')).rejects.toBeInstanceOf(NetworkError);
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it('richieste non idempotenti: niente ripetizioni su rete o 5xx, sì su 429', async () => {
    const net = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const h1 = createHttpClient({ auth: fakeAuth(), fetch: net, sleep: async () => {} });
    await expect(h1.request('POST', 'https://x', {}, { idempotent: false })).rejects.toBeInstanceOf(
      NetworkError,
    );
    expect(net).toHaveBeenCalledTimes(1);

    const e5 = vi.fn().mockResolvedValue(json(503, {}));
    const h2 = createHttpClient({ auth: fakeAuth(), fetch: e5, sleep: async () => {} });
    await expect(h2.request('POST', 'https://x', {}, { idempotent: false })).rejects.toMatchObject({
      status: 503,
    });
    expect(e5).toHaveBeenCalledTimes(1);

    const r429 = vi
      .fn()
      .mockResolvedValueOnce(json(429, {}))
      .mockResolvedValueOnce(json(200, { ok: 1 }));
    const h3 = createHttpClient({ auth: fakeAuth(), fetch: r429, sleep: async () => {} });
    await expect(h3.request('POST', 'https://x', {}, { idempotent: false })).resolves.toEqual({
      ok: 1,
    });
  });

  it('400 non si ritenta (errore di mappatura)', async () => {
    const fetch = vi.fn().mockResolvedValue(json(400, { error: { message: 'bad' } }));
    const http = createHttpClient({ auth: fakeAuth(), fetch, sleep: async () => {} });
    await expect(http.request('GET', 'https://x')).rejects.toMatchObject({ status: 400 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('risposta vuota → null', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const http = createHttpClient({ auth: fakeAuth(), fetch });
    await expect(http.request('DELETE', 'https://x')).resolves.toBeNull();
  });
});
