import { expect, test, type Page } from '@playwright/test';
import { installFakeGoogle } from './support/gisStub';

/** User Story 1 (quickstart.md V2, V3): registrazione con replica sul foglio, anche offline. */

async function linkGoogle(page: Page) {
  await page.goto('/#/impostazioni');
  await page.getByRole('button', { name: 'Collega Google' }).click();
  await expect(page.getByRole('status')).toContainText('creati');
}

async function addCharge(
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

test('tre ricariche di canali diversi arrivano nel foglio con i valori giusti', async ({
  page,
}) => {
  const fake = await installFakeGoogle(page);
  await linkGoogle(page);
  await page.getByRole('link', { name: 'Indietro' }).click();

  await addCharge(page, { odometer: '12700', kwh: '18,4', channel: 'Casa' });
  await addCharge(page, {
    odometer: '12850',
    kwh: '32',
    channel: 'Supercharger',
    level: '100%',
    cost: '17,60',
  });
  await addCharge(page, {
    odometer: '12990',
    kwh: '24,5',
    channel: 'Electroverse',
    level: '80%',
    cost: '15,44',
  });

  await expect(page.getByText('Allineato')).toBeVisible();
  await expect.poll(() => fake.dataRows('Ricariche').length).toBe(3);

  const rows = fake.dataRows('Ricariche');
  // Casa: costo derivato provvisorio, 18,4 kWh × 0,26 = €4,78
  expect(rows[0]?.slice(2, 10)).toEqual([12700, 18.4, 'Casa', 65, 4.78, 0.26, 'SÌ', 'manuale']);
  // Supercharger: 0,55 €/kWh
  expect(rows[1]?.slice(2, 9)).toEqual([12850, 32, 'Supercharger', 100, 17.6, 0.55, 'NO']);
  expect(rows[2]?.slice(4, 8)).toEqual(['Electroverse', 80, 15.44, 0.6302]);

  await page.getByRole('link', { name: 'Ricariche' }).click();
  await expect(page.getByText('3 ricariche · 74,9 kWh')).toBeVisible();
});

test('odometro inferiore al precedente viene rifiutato', async ({ page }) => {
  await installFakeGoogle(page);
  await page.goto('/');
  await addCharge(page, { odometer: '12700', kwh: '18', channel: 'Casa' });
  await page.getByRole('link', { name: 'Nuova ricarica' }).click();
  await page.getByRole('textbox', { name: 'Odometro' }).fill('12600');
  await page.getByRole('textbox', { name: 'Energia caricata' }).fill('10');
  await page.getByRole('button', { name: 'Salva ricarica' }).click();
  await expect(page.getByText("L'odometro non può essere inferiore")).toBeVisible();
});

test('offline: la ricarica resta in coda e parte al ritorno della rete', async ({
  page,
  context,
}) => {
  const fake = await installFakeGoogle(page);
  await linkGoogle(page);
  await page.goto('/');
  await expect(page.getByText('Allineato')).toBeVisible();

  await context.setOffline(true);
  await addCharge(page, {
    odometer: '12800',
    kwh: '32',
    channel: 'Supercharger',
    level: '100%',
    cost: '17,60',
  });
  await expect(page.getByText('1 in attesa')).toBeVisible();
  await expect(page.getByText('in attesa', { exact: true })).toBeVisible();
  expect(fake.dataRows('Ricariche')).toHaveLength(0);

  await context.setOffline(false);
  await expect(page.getByText('Allineato')).toBeVisible();
  await expect.poll(() => fake.dataRows('Ricariche').length).toBe(1);
  expect(fake.dataRows('Ricariche')[0]?.[7]).toBe(0.55);
});

test('modifica ed eliminazione si riflettono sul foglio', async ({ page }) => {
  const fake = await installFakeGoogle(page);
  await linkGoogle(page);
  await page.goto('/');
  await addCharge(page, { odometer: '12700', kwh: '18', channel: 'Casa' });
  await expect.poll(() => fake.dataRows('Ricariche').length).toBe(1);

  await page.getByRole('link', { name: /Casa · 65%/ }).click();
  await page.getByRole('textbox', { name: 'Energia caricata' }).fill('19');
  await page.getByRole('button', { name: 'Salva modifiche' }).click();
  await expect.poll(() => fake.dataRows('Ricariche')[0]?.[3]).toBe(19);

  await page.getByRole('link', { name: /Casa · 65%/ }).click();
  await page.getByRole('button', { name: 'Elimina ricarica' }).click();
  await page.getByRole('button', { name: 'Elimina', exact: true }).click();
  await expect(page.getByText('Nessuna ricarica registrata')).toBeVisible();
  await expect.poll(() => fake.dataRows('Ricariche').length).toBe(0);
});
