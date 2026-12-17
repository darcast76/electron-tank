import { expect, test } from '@playwright/test';
import { addCharge, openSkippingOnboarding } from './support/actions';
import { installFakeGoogle } from './support/gisStub';

/** User Story 2 (quickstart.md V5): consumi a parità di carica, esempio della spec. */
test('due ricariche al 65%: 150 km e 22,5 kWh → 15,0 kWh/100 km e 6,67 km/kWh', async ({
  page,
}) => {
  await installFakeGoogle(page);
  await openSkippingOnboarding(page);
  await expect(page.getByText('Servono almeno due ricariche')).toBeVisible();

  await addCharge(page, { odometer: '10000', kwh: '20', channel: 'Casa' });
  await addCharge(page, { odometer: '10150', kwh: '22,5', channel: 'Casa' });

  // Home: consumo degli ultimi 30 giorni e ultimo intervallo
  await expect(page.getByText('15,0', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('6,67', { exact: true })).toBeVisible();
  await expect(page.getByText('Ultimo intervallo')).toBeVisible();

  await page.getByRole('link', { name: 'Statistiche' }).click();
  await expect(page.getByRole('heading', { name: 'Statistiche' })).toBeVisible();
  await expect(page.getByRole('button', { name: '65% → 65%' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByText(/Consumo su 150 km · 22,5 kWh · 1 intervallo valido/)).toBeVisible();
  const kpi = page.getByRole('region', { name: 'Dati aggregati' });
  await expect(kpi.getByText('6,67 km/kWh')).toBeVisible();
  await expect(kpi.getByText('kWh caricati')).toBeVisible();
  await expect(kpi.getByText('€/kWh medio')).toBeVisible();

  // ripartizione per canale: tutto su Casa
  const perCanale = page.getByRole('region', { name: 'Ricariche per canale' });
  await expect(perCanale.getByRole('img', { name: /Energia per canale: Casa 100%/ })).toBeVisible();
  await perCanale.getByRole('button', { name: '€' }).click();
  await expect(perCanale.getByRole('img', { name: /Spesa per canale: Casa 100%/ })).toBeVisible();

  // periodo personalizzato senza dati
  await page.getByRole('button', { name: 'Date' }).click();
  await page.getByLabel('Dal', { exact: true }).fill('2020-01-01');
  await page.getByLabel('Al', { exact: true }).fill('2020-01-31');
  await expect(page.getByText('Servono più dati')).toBeVisible();
});
