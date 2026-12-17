import { expect, test } from '@playwright/test';
import { addCharge, openSkippingOnboarding } from './support/actions';
import { installFakeGoogle } from './support/gisStub';

/** User Story 4 (quickstart.md V6): rettifica del prezzo di casa da bolletta. */
test('rettifica a 0,28 €/kWh: costo del mese ricalcolato e non più provvisorio', async ({
  page,
}) => {
  await installFakeGoogle(page);
  await openSkippingOnboarding(page);
  // prezzo standard 0,26 €/kWh: 18 kWh → €4,68 provvisorio
  await addCharge(page, { odometer: '12700', kwh: '18', channel: 'Casa' });

  await page.getByRole('link', { name: 'Ricariche' }).click();
  await expect(page.getByText('Provvisorio · in attesa della bolletta')).toBeVisible();
  await expect(page.getByText('€4,68 · provv.')).toBeVisible();

  await page.getByRole('button', { name: 'Rettifica' }).click();
  const input = page.getByLabel('Prezzo da bolletta (€/kWh)');
  await input.fill('0,28');
  await expect(page.getByText('€4,68 → €5,04')).toBeVisible();
  await page.getByRole('button', { name: 'Salva rettifica' }).click();

  await expect(page.getByText('Prezzo casa da bolletta: 0,28 €/kWh')).toBeVisible();
  await expect(page.getByText('€5,04', { exact: true })).toBeVisible();
  await expect(page.getByText('Provvisorio · in attesa della bolletta')).toHaveCount(0);
});
