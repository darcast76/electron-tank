import type { Charge, Settings } from './types';

const LEVEL_READ_ERROR = 0.01; // ±1 punto di lettura del livello a ciascun estremo
const CAPACITY_ERROR = 0.05; // ±5% sulla capacità utile
const MAX_MARGIN_PCT = 10;

/**
 * Stima del consumo tra due ricariche a livelli diversi (FR-018, research R9):
 * E_guida = ΣWh − (Lb − La)/100 × C / η, margine = (2×1%×C + 5%×|Lb−La|/100×C) / η.
 * Usa data-model.md Settings.batteryUsableWh (C) e Settings.chargeEfficiency (η).
 * Restituisce null se non calcolabile o se il margine supera il 10%.
 */
export function estimateBetween(
  start: Charge,
  end: Charge,
  between: Charge[],
  settings: Pick<Settings, 'batteryUsableWh' | 'chargeEfficiency'>,
): { kWhPer100km: number; marginPct: number } | null {
  if (start.levelPct === null || end.levelPct === null) return null;
  if (start.odometerKm === null || end.odometerKm === null) return null;
  const km = end.odometerKm - start.odometerKm;
  if (km <= 0) return null;
  const C = settings.batteryUsableWh;
  const eta = settings.chargeEfficiency;
  const added = between.reduce((a, c) => a + c.energyWh, 0) + end.energyWh;
  const delta = (end.levelPct - start.levelPct) / 100;
  const driveWh = added - (delta * C) / eta;
  if (driveWh <= 0) return null;
  const marginWh = (2 * LEVEL_READ_ERROR * C + CAPACITY_ERROR * Math.abs(delta) * C) / eta;
  const marginPct = (marginWh / driveWh) * 100;
  if (marginPct >= MAX_MARGIN_PCT) return null;
  return { kWhPer100km: (driveWh / 1000 / km) * 100, marginPct };
}
