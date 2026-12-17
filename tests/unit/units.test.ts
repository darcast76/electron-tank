import { describe, expect, it } from 'vitest';
import {
  costPerKwhE4,
  formatDecimal,
  formatEuro,
  formatKWh,
  formatKm,
  formatPriceE4,
  homeCostCents,
  kWhToWh,
  localMonthOf,
  monthLabel,
  parseDecimalIt,
  parseIntegerIt,
  toIsoWithOffset,
  toLocalInputValue,
  fromLocalInputValue,
} from '../../src/domain/units';

describe('conversioni intere', () => {
  it('kWh → Wh arrotondati', () => {
    expect(kWhToWh(22.4)).toBe(22400);
    expect(kWhToWh(18.63)).toBe(18630);
    expect(kWhToWh(0.017)).toBe(17);
  });

  it('costo casa in centesimi: 22,4 kWh × 0,26 €/kWh = 582', () => {
    expect(homeCostCents(22400, 2600)).toBe(582);
    expect(homeCostCents(17900, 2600)).toBe(465);
    expect(homeCostCents(0, 2600)).toBe(0);
  });

  it('prezzo al kWh da costo totale: €17,60 / 32 kWh = 0,55 €/kWh', () => {
    expect(costPerKwhE4(1760, 32000)).toBe(5500);
    expect(costPerKwhE4(1000, 0)).toBe(0);
  });
});

describe('formattazione it-IT', () => {
  it('energia', () => {
    expect(formatKWh(22400)).toBe('22,4');
    expect(formatKWh(18630)).toBe('18,63');
    expect(formatKWh(22000)).toBe('22,0');
  });

  it('euro con simbolo davanti', () => {
    expect(formatEuro(582)).toBe('€5,82');
    expect(formatEuro(1760)).toBe('€17,60');
    expect(formatEuro(123456)).toBe('€1.234,56');
    expect(formatEuro(-268)).toBe('−€2,68');
  });

  it('prezzo al kWh', () => {
    expect(formatPriceE4(2600)).toBe('0,26 €/kWh');
    expect(formatPriceE4(2634)).toBe('0,2634 €/kWh');
    expect(formatPriceE4(5500)).toBe('0,55 €/kWh');
  });

  it('km e decimali', () => {
    expect(formatKm(12940)).toBe('12.940');
    expect(formatDecimal(6.666, 2)).toBe('6,67');
  });
});

describe('parsing dei campi numerici', () => {
  it('decimali con virgola o punto', () => {
    expect(parseDecimalIt('22,4')).toBe(22.4);
    expect(parseDecimalIt('22.4')).toBe(22.4);
    expect(parseDecimalIt(' 1.234,5 ')).toBe(1234.5);
    expect(parseDecimalIt('')).toBeNull();
    expect(parseDecimalIt('abc')).toBeNull();
  });

  it('interi con separatore delle migliaia', () => {
    expect(parseIntegerIt('12.940')).toBe(12940);
    expect(parseIntegerIt('12940')).toBe(12940);
    expect(parseIntegerIt('12 940')).toBe(12940);
    expect(parseIntegerIt('12,5')).toBeNull();
    expect(parseIntegerIt('')).toBeNull();
  });
});

describe('date', () => {
  it('ISO con offset dal fuso del dispositivo', () => {
    const d = new Date(2026, 11, 17, 19, 42, 0);
    const iso = toIsoWithOffset(d);
    expect(iso).toMatch(/^2026-12-17T19:42:00[+-]\d{2}:\d{2}$/);
    expect(new Date(iso).getTime()).toBe(d.getTime());
  });

  it('valore per input datetime-local e ritorno', () => {
    const d = new Date(2026, 11, 17, 8, 5, 0);
    expect(toLocalInputValue(d)).toBe('2026-12-17T08:05');
    expect(new Date(fromLocalInputValue('2026-12-17T08:05')).getTime()).toBe(d.getTime());
  });

  it('mese locale Europe/Rome e etichetta', () => {
    expect(localMonthOf('2026-11-30T23:30:00Z')).toBe('2026-12');
    expect(localMonthOf('2026-12-17T19:42:00+01:00')).toBe('2026-12');
    expect(monthLabel('2026-12')).toBe('dicembre 2026');
  });
});
