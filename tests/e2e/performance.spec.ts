import { expect, test } from '@playwright/test';
import { openSkippingOnboarding } from './support/actions';
import { installFakeGoogle } from './support/gisStub';

/**
 * plan.md (Performance Goals) e SC-001: apertura a freddo < 2 s con CPU rallentata 4× (telefono
 * di fascia media) e inserimento di una ricarica di casa con al massimo 3 campi digitati.
 */
test('apertura a freddo sotto i 2 secondi con CPU rallentata 4×', async ({ page }) => {
  await installFakeGoogle(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t0 = Date.now();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Configurazione' })).toBeVisible();
  const ms = Date.now() - t0;
  console.log(`apertura a freddo: ${ms} ms`);
  expect(ms).toBeLessThan(2000);
});

test('ricarica di casa dalla Home al salvataggio: 2 campi digitati, sotto i 20 secondi', async ({
  page,
}) => {
  await installFakeGoogle(page);
  await openSkippingOnboarding(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  let typed = 0;
  const t0 = Date.now();
  await page.getByRole('link', { name: 'Nuova ricarica' }).click();
  await page.getByRole('textbox', { name: 'Odometro' }).fill('12700');
  typed++;
  await page.getByRole('textbox', { name: 'Energia caricata' }).fill('18,4');
  typed++;
  // canale Casa e livello 65% sono già selezionati, il costo è calcolato
  await page.getByRole('button', { name: 'Salva ricarica' }).click();
  await expect(page.getByRole('heading', { name: 'Model 3' })).toBeVisible();
  const ms = Date.now() - t0;
  console.log(`inserimento: ${ms} ms, ${typed} campi digitati`);
  expect(typed).toBeLessThanOrEqual(3);
  expect(ms).toBeLessThan(20000);
});
