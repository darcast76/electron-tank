import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { addCharge, openSkippingOnboarding } from './support/actions';
import { installFakeGoogle } from './support/gisStub';

/** quickstart.md V11: WCAG 2.1 AA (contrasto, etichette, nomi dei pulsanti) in tema chiaro e scuro. */
const SCREENS = [
  '/#/',
  '/#/nuova',
  '/#/nuova?storico=1',
  '/#/ricariche',
  '/#/statistiche',
  '/#/grafici',
  '/#/impostazioni',
  '/#/onboarding',
  '/#/import/storico',
  '/#/import/wallbox',
];

for (const colorScheme of ['light', 'dark'] as const) {
  test(`accessibilità in tema ${colorScheme === 'light' ? 'chiaro' : 'scuro'}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await installFakeGoogle(page);
    await openSkippingOnboarding(page);
    await addCharge(page, { odometer: '10000', kwh: '20', channel: 'Casa' });
    await addCharge(page, { odometer: '10150', kwh: '22,5', channel: 'Casa' });
    await addCharge(page, {
      odometer: '10300',
      kwh: '32',
      channel: 'Supercharger',
      level: '100%',
      cost: '17,60',
    });

    const problems: string[] = [];
    for (const url of SCREENS) {
      await page.goto(url);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(300); // animazioni dei grafici
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      for (const v of violations) {
        problems.push(
          `${url} · ${v.id}: ${v.nodes
            .map((n) => n.target.join(' '))
            .slice(0, 4)
            .join(' | ')}`,
        );
      }
    }
    expect(problems).toEqual([]);
  });
}
