import type { Page } from '@playwright/test';
import { FakeGoogle } from '../../support/fakeGoogle';

/**
 * Sostituisce Google Identity Services con uno stub (nessuna finestra di login) e instrada le
 * chiamate a Drive/Sheets verso il finto Google in memoria.
 */
export async function installFakeGoogle(page: Page): Promise<FakeGoogle> {
  const fake = new FakeGoogle();

  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.google = {
      accounts: {
        oauth2: {
          initTokenClient: (cfg: { callback: (r: unknown) => void }) => ({
            requestAccessToken: () =>
              setTimeout(() => cfg.callback({ access_token: 'e2e-token', expires_in: 3600 }), 0),
          }),
        },
      },
    };
  });

  for (const host of ['https://www.googleapis.com/**', 'https://sheets.googleapis.com/**']) {
    await page.route(host, async (route) => {
      const req = route.request();
      const raw = req.postData();
      const res = fake.handle(req.method(), req.url(), raw ? JSON.parse(raw) : undefined);
      await route.fulfill({
        status: res.status,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify(res.json),
      });
    });
  }
  // Nessuna altra richiesta verso Google (es. lo script GIS reale).
  await page.route('https://accounts.google.com/**', (route) => route.abort());
  return fake;
}
