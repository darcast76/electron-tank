import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHART_COLORS } from '../../src/ui/charts/chartTheme';

/** I colori dei grafici devono restare uguali ai token del tema (src/ui/theme/tokens.css). */
describe('colori dei grafici', () => {
  const css = readFileSync('src/ui/theme/tokens.css', 'utf-8');
  const block = (selector: string) =>
    css.slice(css.indexOf(`${selector} {`), css.indexOf('}', css.indexOf(`${selector} {`)));
  const token = (b: string, name: string) =>
    new RegExp(`--c-${name}:\\s*(#[0-9a-f]{6})`).exec(b)?.[1];

  for (const [theme, selector] of [
    ['light', ':root'],
    ['dark', '.dark'],
  ] as const) {
    it(`tema ${theme}`, () => {
      const b = block(selector);
      for (const [key, value] of Object.entries(CHART_COLORS[theme])) {
        expect(value, key).toBe(token(b, key));
      }
    });
  }
});
