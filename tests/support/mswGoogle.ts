import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { FakeGoogle } from './fakeGoogle';

export interface Fault {
  /** Quale richiesta colpire. */
  match: (method: string, url: string) => boolean;
  /** 'drop' = la richiesta arriva a Google ma la risposta si perde (errore di rete). */
  kind: 'drop' | 'network' | number;
  times: number;
}

/** Server MSW che inoltra le chiamate Google al finto Google, con guasti programmabili. */
export function setupGoogleServer() {
  const state = { fake: new FakeGoogle(), faults: [] as Fault[] };

  const handler = async ({ request }: { request: Request }) => {
    const text = await request.text();
    const body = text ? JSON.parse(text) : undefined;
    const fault = state.faults.find((f) => f.times > 0 && f.match(request.method, request.url));
    if (fault) {
      fault.times -= 1;
      if (fault.kind === 'network') return HttpResponse.error();
      if (fault.kind === 'drop') {
        state.fake.handle(request.method, request.url, body);
        return HttpResponse.error();
      }
      return HttpResponse.json({ error: { code: fault.kind } }, { status: fault.kind });
    }
    const res = state.fake.handle(request.method, request.url, body);
    return HttpResponse.json(res.json as Record<string, unknown>, { status: res.status });
  };

  const server = setupServer(
    http.all('https://www.googleapis.com/*', handler),
    http.all('https://sheets.googleapis.com/*', handler),
  );
  return { server, state };
}

export const fakeToken = () => ({
  async getToken() {
    return 'token-test';
  },
  invalidate() {},
  hasToken: () => true,
});
