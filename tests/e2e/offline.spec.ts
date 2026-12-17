import { expect, test } from '@playwright/test';
import { openSkippingOnboarding } from './support/actions';
import { installFakeGoogle } from './support/gisStub';

// Qui serve il service worker reale.
test.use({ serviceWorkers: 'allow' });

/** FR-001, FR-012, quickstart.md V10: l'app installata si apre e registra ricariche senza rete. */
test('dopo la prima visita l’app si apre offline e salva una ricarica', async ({
  page,
  context,
}) => {
  await installFakeGoogle(page);
  await openSkippingOnboarding(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);

  const manifest = await page.evaluate(async () => {
    const href = document.querySelector('link[rel="manifest"]')?.getAttribute('href');
    return href ? (await fetch(href)).json() : null;
  });
  expect(manifest).toMatchObject({ name: 'Consumi Tesla', display: 'standalone', lang: 'it' });

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Model 3' })).toBeVisible();
  await page.getByRole('link', { name: 'Nuova ricarica' }).click();
  await page.getByRole('textbox', { name: 'Odometro' }).fill('12700');
  await page.getByRole('textbox', { name: 'Energia caricata' }).fill('18');
  await page.getByRole('button', { name: 'Salva ricarica' }).click();
  await expect(page.getByText('18,0 kWh')).toBeVisible();
  await context.setOffline(false);
});
