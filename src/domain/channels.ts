import type { Channel, Settings } from './types';

/** Canali predefiniti (data-model.md Channel.id, Channel.color). */
export const DEFAULT_CHANNELS: readonly Channel[] = [
  { id: 'casa', name: 'Casa', priceType: 'home', color: 'casa', archived: false },
  { id: 'supercharger', name: 'Supercharger', priceType: 'variable', color: 'sc', archived: false },
  { id: 'electroverse', name: 'Electroverse', priceType: 'variable', color: 'ev', archived: false },
];

/** Valori predefiniti di data-model.md Settings (Model 3 Long Range 2026). */
export function defaultSettings(updatedAt: string): Settings {
  return {
    id: 'settings',
    batteryUsableWh: 75000,
    chargeEfficiency: 0.9,
    defaultLevelPct: 65,
    defaultHomePriceE4: 2600,
    anomalyThresholdPct: 15,
    theme: 'system',
    channels: DEFAULT_CHANNELS.map((c) => ({ ...c })),
    google: null,
    updatedAt,
  };
}

/**
 * Vincoli di data-model.md: Channel.name univoco di 1–30 caratteri, al massimo un canale con
 * Channel.priceType = 'home'.
 */
export function validateChannels(channels: Channel[]): string[] {
  const errors: string[] = [];
  const names = new Set<string>();
  for (const c of channels) {
    const name = c.name.trim();
    if (name.length < 1 || name.length > 30) {
      errors.push(`Il nome del canale deve avere da 1 a 30 caratteri.`);
    }
    const k = name.toLocaleLowerCase('it');
    if (names.has(k)) errors.push(`Il canale "${name}" esiste già.`);
    names.add(k);
  }
  if (channels.filter((c) => c.priceType === 'home').length > 1) {
    errors.push('Può esserci un solo canale con il prezzo di casa.');
  }
  return errors;
}

/** Vincoli numerici delle impostazioni. */
export function validateSettings(s: Settings): string[] {
  const errors = validateChannels(s.channels);
  if (
    !Number.isInteger(s.batteryUsableWh) ||
    s.batteryUsableWh < 20000 ||
    s.batteryUsableWh > 150000
  )
    errors.push('La capacità utile deve essere tra 20 e 150 kWh.');
  if (!(s.chargeEfficiency >= 0.5 && s.chargeEfficiency <= 1))
    errors.push("L'efficienza di ricarica deve essere tra 50% e 100%.");
  if (!Number.isInteger(s.defaultLevelPct) || s.defaultLevelPct < 1 || s.defaultLevelPct > 100)
    errors.push('Il livello predefinito deve essere tra 1% e 100%.');
  if (
    !Number.isInteger(s.defaultHomePriceE4) ||
    s.defaultHomePriceE4 <= 0 ||
    s.defaultHomePriceE4 >= 20000
  )
    errors.push('Il prezzo di casa deve essere maggiore di 0 e minore di 2 €/kWh.');
  if (!(s.anomalyThresholdPct >= 1 && s.anomalyThresholdPct <= 100))
    errors.push('La soglia delle anomalie deve essere tra 1% e 100%.');
  return errors;
}

export const findChannel = (channels: Channel[], id: string): Channel | undefined =>
  channels.find((c) => c.id === id);
