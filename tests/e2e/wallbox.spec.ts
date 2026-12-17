import { expect, test } from '@playwright/test';
import { openSkippingOnboarding } from './support/actions';
import { installFakeGoogle } from './support/gisStub';

const FIXTURE = 'tests/fixtures/wallbox/rapporto-ricariche-esempio.csv';

/** User Story 6 (quickstart.md V8): correzione dei kWh di casa dal CSV della wallbox. */
test('import del CSV: correzione 13,0 → 13,1 kWh, badge wallbox, reimport senza modifiche', async ({
  page,
}) => {
  await installFakeGoogle(page);
  await openSkippingOnboarding(page);

  // ricarica di casa inserita a mano la mattina dopo la sessione del 20/03/2024
  await page.getByRole('link', { name: 'Nuova ricarica' }).click();
  await page.getByLabel('Data e ora').fill('2024-03-21T08:30');
  await page.getByRole('textbox', { name: 'Odometro' }).fill('9000');
  await page.getByRole('textbox', { name: 'Energia caricata' }).fill('13');
  await page.getByRole('button', { name: 'Salva ricarica' }).click();
  await expect(page.getByRole('heading', { name: 'Model 3' })).toBeVisible();

  await page.getByRole('link', { name: 'Ricariche', exact: true }).click();
  await page.getByRole('link', { name: 'Importa CSV wallbox' }).click();
  await page.getByLabel('File CSV della wallbox').setInputFiles(FIXTURE);
  await expect(
    page.getByText(
      '73 righe · 5 trascurabili · 3 ricariche unite · 0 già importate · 0 non valide',
    ),
  ).toBeVisible();
  await expect(page.getByText('13,0 → 13,1 kWh')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Senza ricarica corrispondente (63)' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Applica' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Import completato: 1 corrette, 0 aggiunte, 0 storiche, 0 scartate.',
  );

  await page.getByRole('link', { name: 'Indietro' }).click();
  await expect(page.getByText('13,1 kWh', { exact: true })).toBeVisible();
  await expect(page.getByText('wallbox', { exact: true })).toBeVisible();

  // reimport: niente da correggere
  await page.getByRole('link', { name: 'Importa CSV wallbox' }).click();
  await page.getByLabel('File CSV della wallbox').setInputFiles(FIXTURE);
  await expect(page.getByText(/1 già importate/)).toBeVisible();
  await expect(page.getByText('Correzioni dei kWh')).toHaveCount(0);
});
