import { expect, type Page } from '@playwright/test';

/** Inserisce una ricarica dal modulo dell'app e attende il ritorno alla Home. */
export async function addCharge(
  page: Page,
  opts: {
    odometer: string;
    kwh: string;
    channel: 'Casa' | 'Supercharger' | 'Electroverse';
    level?: string;
    cost?: string;
  },
) {
  await page.getByRole('link', { name: 'Nuova ricarica' }).click();
  await expect(page.getByRole('heading', { name: 'Nuova ricarica' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Odometro' }).fill(opts.odometer);
  await page.getByRole('textbox', { name: 'Energia caricata' }).fill(opts.kwh);
  await page.getByRole('button', { name: opts.channel }).click();
  if (opts.level) await page.getByRole('button', { name: opts.level, exact: true }).click();
  if (opts.cost) await page.getByRole('textbox', { name: 'Costo totale' }).fill(opts.cost);
  await page.getByRole('button', { name: 'Salva ricarica' }).click();
  await expect(page.getByRole('heading', { name: 'Model 3' })).toBeVisible();
}

/** Apre l'app e salta la configurazione iniziale (primo avvio con DB vuoto). */
export async function openSkippingOnboarding(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Configurazione' })).toBeVisible();
  await page.getByRole('button', { name: 'Salta per ora' }).click();
  await expect(page.getByRole('heading', { name: 'Model 3' })).toBeVisible();
}
