import type { AnomalyInfo } from '../../domain/types';
import { formatDecimal, formatKWh100 } from '../../domain/units';

/** Badge "+X%" per un intervallo con consumo anomalo (FR-021). */
export function AnomalyBadge({ anomaly }: { anomaly: AnomalyInfo }) {
  return (
    <span
      title={`Riferimento ${formatKWh100(anomaly.referenceKWhPer100km)} kWh/100 km`}
      aria-label={`Consumo anomalo: ${formatDecimal(anomaly.deltaPct, 0)}% sopra il riferimento`}
      className="inline-flex items-center gap-1 rounded-full bg-danger-bg px-2 py-0.5 text-[11px] font-bold text-danger"
    >
      <svg
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 19V5M5 12l7-7 7 7" />
      </svg>
      +{formatDecimal(anomaly.deltaPct, 0)}%
    </span>
  );
}
