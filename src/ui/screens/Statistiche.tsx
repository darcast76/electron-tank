import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { db } from '../../data/db';
import { baselineStats } from '../../domain/baseline';
import { findChannel } from '../../domain/channels';
import { availableLevels, periodRange } from '../../domain/stats';
import type { ConsumptionInterval, Period, PeriodKind } from '../../domain/types';
import {
  formatDecimal,
  formatEuro,
  formatEuroPerKm,
  formatKWh,
  formatKWh100,
  formatKm,
  formatKmPerKwh,
  formatPriceE4,
  formatShortDate,
  toLocalDateValue,
} from '../../domain/units';
import { AnomalyBadge } from '../components/AnomalyBadge';
import { Card } from '../components/Card';
import { Chip } from '../components/Chip';
import { ScreenHeader } from '../components/ScreenHeader';
import { Segmented } from '../components/Segmented';
import { CHANNEL_STYLE } from '../components/channelStyle';
import { useStats } from '../hooks/useStats';

const DAY = 86400000;
const MAX_ROWS = 20;

function IntervalRow({
  i,
  showLevel,
  last,
}: {
  i: ConsumptionInterval;
  showLevel: boolean;
  last: boolean;
}) {
  const extra = i.includesOtherLevels ? ' · con ricariche a livelli diversi' : '';
  return (
    <div
      className={`flex min-h-[60px] items-center gap-3 py-2 ${last ? '' : 'border-b border-border'}`}
    >
      <div className="flex min-w-0 grow flex-col gap-[3px]">
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          {formatShortDate(i.startAt)} → {formatShortDate(i.endAt)}
          {showLevel && (
            <span className="rounded-full bg-surface2 px-[7px] py-0.5 text-[10px] font-bold text-muted">
              {i.levelPct}%
            </span>
          )}
        </span>
        <span className="text-xs text-muted">
          {formatKm(i.km)} km · {formatKWh(i.energyWh)} kWh{extra}
        </span>
      </div>
      {i.anomaly && <AnomalyBadge anomaly={i.anomaly} />}
      <div className="flex w-[78px] shrink-0 flex-col items-end gap-0.5">
        <span className={`font-display text-lg font-semibold ${i.anomaly ? 'text-danger' : ''}`}>
          {formatKWh100(i.kWhPer100km)}
        </span>
        <span className="text-[11px] text-muted">kWh/100 km</span>
      </div>
    </div>
  );
}

/** Statistiche di consumo a parità di carica (US2, mockup "Statistiche"). */
export function Statistiche() {
  const { loaded, charges, settings, intervals, statsFor } = useStats();
  const baseline = useLiveQuery(() => db.baseline.get('baseline'), []);
  const historic = baseline ? baselineStats(baseline) : null;
  const [kind, setKind] = useState<PeriodKind>('90d');
  const now = useMemo(() => new Date(), []);
  const [from, setFrom] = useState(() => toLocalDateValue(new Date(now.getTime() - 30 * DAY)));
  const [to, setTo] = useState(() => toLocalDateValue(now));
  const levels = availableLevels(intervals);
  const [chosenLevel, setLevel] = useState<number | 'all' | null>(null);
  const level =
    chosenLevel ??
    (levels.includes(settings.defaultLevelPct) ? settings.defaultLevelPct : (levels[0] ?? 'all'));

  const period: Period = kind === 'custom' ? { kind, from, to } : { kind };
  const s = statsFor(period, level, now);
  const range = periodRange(period, now);
  const firstAt = charges.length
    ? Math.min(...charges.map((c) => Date.parse(c.at)))
    : now.getTime();
  const rangeLabel = `dal ${formatShortDate(new Date(Math.max(range.from, firstAt)).toISOString())} al ${formatShortDate(
    new Date(Math.min(range.to, now.getTime())).toISOString(),
  )}`;

  const rows = intervals
    .filter(
      (i) =>
        (level === 'all' || i.levelPct === level) &&
        Date.parse(i.endAt) >= range.from &&
        Date.parse(i.endAt) <= range.to,
    )
    .sort((a, b) => Date.parse(b.endAt) - Date.parse(a.endAt));

  const spend = Object.entries(s.spendByChannel).sort((a, b) => b[1] - a[1]);
  const spendTotal = spend.reduce((a, [, v]) => a + v, 0);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3.5 px-5 pb-32 pt-6">
      <ScreenHeader
        title="Statistiche"
        right={<span className="text-xs text-muted">{rangeLabel}</span>}
      />

      <Segmented<PeriodKind>
        label="Periodo"
        value={kind}
        onChange={setKind}
        options={[
          { value: '30d', label: '30 g' },
          { value: '90d', label: '90 g' },
          { value: 'year', label: 'Anno' },
          { value: 'all', label: 'Tutto' },
          { value: 'custom', label: 'Date' },
        ]}
      />
      {kind === 'custom' && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Dal
            <input
              type="date"
              value={from}
              max={to}
              onChange={(e) => setFrom(e.target.value)}
              className="h-11 rounded-[14px] border border-border bg-surface px-3 text-sm font-semibold text-text"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Al
            <input
              type="date"
              value={to}
              min={from}
              onChange={(e) => setTo(e.target.value)}
              className="h-11 rounded-[14px] border border-border bg-surface px-3 text-sm font-semibold text-text"
            />
          </label>
        </div>
      )}

      <div role="group" aria-label="Livello di carica" className="flex flex-wrap gap-2">
        {levels.map((l) => (
          <Chip
            key={l}
            look="inverse"
            selected={level === l}
            onClick={() => setLevel(l)}
            className="h-8 px-3 text-xs"
          >
            {`${l}% → ${l}%`}
          </Chip>
        ))}
        <Chip
          look="inverse"
          selected={level === 'all'}
          onClick={() => setLevel('all')}
          className="h-8 px-3 text-xs"
        >
          Tutti
        </Chip>
      </div>

      {s.kWhPer100km !== null ? (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Card tone="accent" className="flex flex-col gap-1 rounded-[20px] p-3.5">
              <span className="font-display text-[26px] font-semibold tracking-tight">
                {formatKWh100(s.kWhPer100km)}
              </span>
              <span className="text-[11px] font-semibold">kWh/100 km</span>
            </Card>
            <Card className="flex flex-col gap-1 rounded-[20px] p-3.5">
              <span className="font-display text-[26px] font-semibold tracking-tight">
                {formatKmPerKwh(s.kmPerKwh!)}
              </span>
              <span className="text-[11px] font-semibold text-muted">km/kWh</span>
            </Card>
            <Card className="flex flex-col gap-1 rounded-[20px] p-3.5">
              <span className="font-display text-[26px] font-semibold tracking-tight">
                {formatDecimal(s.costPerKmCents! / 100, 3)}
              </span>
              <span className="text-[11px] font-semibold text-muted">€/km</span>
            </Card>
          </div>
          <span className="text-xs text-muted">
            Su {formatKm(s.km)} km · {formatKWh(s.energyWh)} kWh · {s.intervals}{' '}
            {s.intervals === 1 ? 'intervallo valido' : 'intervalli validi'} ·{' '}
            {formatEuro(s.costCents)}
            {level === 'all' && ' · intervallo esteso'}
          </span>
        </>
      ) : s.estimate ? (
        <Card tone="dashed" className="flex items-center justify-between gap-3">
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold">Stima sul periodo</span>
            <span className="text-xs text-muted">
              Livelli diversi agli estremi · stima ±{formatDecimal(s.estimate.marginPct, 0)}%
            </span>
          </span>
          <span className="flex flex-col items-end">
            <span className="font-display text-xl font-semibold">
              {formatKWh100(s.estimate.kWhPer100km)}
            </span>
            <span className="text-[11px] text-muted">kWh/100 km</span>
          </span>
        </Card>
      ) : (
        loaded && (
          <Card tone="dashed" className="text-sm text-muted">
            Servono più dati: almeno due ricariche allo stesso livello nel periodo, con chilometri
            percorsi in mezzo.
          </Card>
        )
      )}

      {baseline && historic && historic.totalWh > 0 && (
        <Card
          tone="dashed"
          className="flex items-center justify-between gap-3 rounded-[20px] px-3.5 py-3"
        >
          <span className="flex flex-col gap-0.5">
            <span className="text-[13px] font-semibold">Storico dal punto zero</span>
            <span className="text-xs text-muted">
              {formatKm(baseline.odometerKm)} km · {formatKWh(historic.totalWh)} kWh · dato
              aggregato
            </span>
          </span>
          <span className="flex flex-col items-end gap-0.5">
            <span className="font-display text-lg font-semibold">
              {formatKWh100(historic.kWhPer100km)}
            </span>
            <span className="text-[11px] text-muted">kWh/100 km</span>
          </span>
        </Card>
      )}

      {spend.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Spesa per canale">
          <div className="flex items-baseline justify-between">
            <h2 className="m-0 text-sm font-semibold">Spesa per canale</h2>
            <span className="text-xs text-muted">{formatEuro(spendTotal)} nel periodo</span>
          </div>
          <Card className="flex flex-col gap-2.5">
            {spend.map(([id, cents]) => {
              const ch = findChannel(settings.channels, id);
              return (
                <div key={id} className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 rounded-full ${CHANNEL_STYLE[ch?.color ?? 'sc'].dot}`}
                  />
                  <span className="grow text-sm font-semibold">{ch?.name ?? id}</span>
                  <span className="text-xs text-muted">
                    {formatPriceE4(s.avgPriceByChannelE4[id] ?? 0)}
                  </span>
                  <span className="w-20 text-right text-sm font-semibold">{formatEuro(cents)}</span>
                </div>
              );
            })}
          </Card>
        </section>
      )}

      {rows.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Intervalli">
          <h2 className="m-0 text-sm font-semibold">
            {level === 'all' ? 'Intervalli' : `Intervalli ${level}% → ${level}%`}
          </h2>
          <Card className="flex flex-col py-1">
            {rows.slice(0, MAX_ROWS).map((i, n, arr) => (
              <IntervalRow
                key={i.startChargeId + i.endChargeId}
                i={i}
                showLevel={level === 'all'}
                last={n === arr.length - 1}
              />
            ))}
          </Card>
          {s.costPerKmCents !== null && (
            <span className="text-xs text-muted">
              Costo medio {formatEuroPerKm(s.costPerKmCents)}/km nel periodo.
            </span>
          )}
        </section>
      )}
    </main>
  );
}
