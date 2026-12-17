import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CHANNELS,
  defaultSettings,
  findChannel,
  validateChannels,
  validateSettings,
} from '../../src/domain/channels';

describe('canali e impostazioni (data-model.md Channel, Settings)', () => {
  it('predefiniti per la Model 3 Long Range', () => {
    const s = defaultSettings('u');
    expect(s.batteryUsableWh).toBe(75000);
    expect(s.defaultLevelPct).toBe(65);
    expect(s.channels.map((c) => c.id)).toEqual(['casa', 'supercharger', 'electroverse']);
    expect(validateSettings(s)).toEqual([]);
    expect(findChannel(s.channels, 'casa')?.priceType).toBe('home');
  });

  it('nome del canale univoco e di 1–30 caratteri', () => {
    const base = DEFAULT_CHANNELS.map((c) => ({ ...c }));
    expect(
      validateChannels([...base, { ...base[1]!, id: 'x', name: 'supercharger' }]),
    ).toHaveLength(1);
    expect(validateChannels([{ ...base[1]!, name: ' ' }])).toHaveLength(1);
    expect(validateChannels([{ ...base[1]!, name: 'x'.repeat(31) }])).toHaveLength(1);
  });

  it('al massimo un canale con prezzo di casa', () => {
    const base = DEFAULT_CHANNELS.map((c) => ({ ...c }));
    expect(validateChannels([...base, { ...base[0]!, id: 'casa2', name: 'Casa 2' }])).toEqual([
      'Può esserci un solo canale con il prezzo di casa.',
    ]);
  });

  it('valori numerici fuori intervallo', () => {
    const s = defaultSettings('u');
    expect(validateSettings({ ...s, batteryUsableWh: 10000 })).toHaveLength(1);
    expect(validateSettings({ ...s, chargeEfficiency: 1.2 })).toHaveLength(1);
    expect(validateSettings({ ...s, defaultLevelPct: 0 })).toHaveLength(1);
    expect(validateSettings({ ...s, defaultHomePriceE4: 0 })).toHaveLength(1);
    expect(validateSettings({ ...s, anomalyThresholdPct: 0 })).toHaveLength(1);
  });
});
