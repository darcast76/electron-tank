import { expect, test } from '@playwright/test';
import { installFakeGoogle } from './support/gisStub';

/** User Story 3 (quickstart.md V1, V9; SC-004): configurazione, storico, punto zero, ripristino. */
test('primo avvio con storico e punto zero, poi ripristino su un nuovo dispositivo', async ({
  page,
}) => {
  const fake = await installFakeGoogle(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Configurazione' })).toBeVisible();

  // 1. Google
  await page.getByRole('button', { name: 'Collega Google' }).click();
  await expect(page.getByText('Cartella e foglio "Consumi Tesla" creati.')).toBeVisible();

  // 2. Storico da file
  await page
    .getByLabel('File delle ricariche storiche')
    .setInputFiles('tests/fixtures/storico/esempio.csv');
  await expect(page.getByText('8 da importare · 0 già importate · 0 non valide')).toBeVisible();
  await page.getByRole('button', { name: 'Importa 8 ricariche' }).click();
  await expect(page.getByText('8 ricariche storiche importate.')).toBeVisible();

  // 3. Punto zero: Electroverse precompilato dallo storico (173,56 kWh)
  await expect(page.getByLabel('kWh Electroverse')).toHaveValue('173,56');
  await page.getByLabel('Odometro (km)').fill('12600');
  await page.getByLabel('kWh Casa', { exact: true }).fill('1321,44');
  await page.getByLabel('kWh Supercharger').fill('500');
  await page.getByLabel('kWh fuori canale').fill('55');
  // 12.600 km / 2.050 kWh (esempio della spec)
  await expect(page.getByText('6,15 km/kWh · 16,3 kWh/100 km')).toBeVisible();
  await page.getByRole('button', { name: 'Completa configurazione' }).click();
  await expect(page.getByRole('heading', { name: 'Model 3' })).toBeVisible();

  await page.getByRole('link', { name: 'Statistiche' }).click();
  await expect(page.getByText('Storico dal punto zero')).toBeVisible();
  await expect(page.getByText('12.600 km · 2.050,0 kWh · dato aggregato')).toBeVisible();

  await expect.poll(() => fake.dataRows('Ricariche').length).toBe(8);
  await expect.poll(() => fake.dataRows('PuntoZero').length).toBe(1);

  // Nuovo dispositivo: dati del sito cancellati
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const req = indexedDB.deleteDatabase('consumi-tesla');
        req.onsuccess = req.onerror = req.onblocked = () => resolve(null);
      }),
  );
  await page.goto('/?nuovo=1#/');
  await expect(page.getByRole('heading', { name: 'Configurazione' })).toBeVisible();
  await page.getByRole('button', { name: 'Collega Google' }).click();
  await expect(
    page.getByText('Foglio ritrovato: 8 ricariche e il punto zero recuperate.'),
  ).toBeVisible();
  await expect(page.getByLabel('Odometro (km)')).toHaveValue('12600');
  expect(fake.files).toHaveLength(2); // nessun nuovo foglio

  await page.goto('/?nuovo=1#/ricariche');
  await expect(page.getByText('storico', { exact: true })).toHaveCount(8);
});
