import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Doughnut } from 'react-chartjs-2';
import { db } from '../../data/db';
import { baselineStats } from '../../domain/baseline';
import { findChannel } from '../../domain/channels';
import { availableLevels, periodRange } from '../../domain/stats';
import type { ConsumptionInterval, Period, PeriodKind } from '../../domain/types';
import {
  formatDecimal,
  formatEuro,
  formatKWh,
  formatKWh100,
  formatKm,
  formatKmPerKwh,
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
import { channelColor, useChartColors } from '../charts/chartTheme';

const DAY = 86400000;

type ShareBy = 'kwh' | 'eur';

function Kpi({
  value,
  unit,
  sub,
  accent,
}: {
  value: string;
  unit: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <Card tone={accent ? 'accent' : undefined} className="flex flex-col gap-1 rounded-[20px] p-3.5">
      <span className="font-display text-[26px] font-semibold tracking-tight">{value}</span>
      <span className={`text-[11px] font-semibold ${accent ? '' : 'text-muted'}`}>{unit}</span>
      {sub && <span className={`text-[11px] ${accent ? '' : 'text-muted'}`}>{sub}</span>}
    </Card>
  );
}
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
  const [shareBy, setShareBy] = useState<ShareBy>('kwh');
  const c = useChartColors();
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

  // Canali con energia o spesa nel periodo, ordinati per la grandezza scelta.
  const shareOf = (id: string) =>
    shareBy === 'kwh' ? (s.energyByChannelWh[id] ?? 0) : (s.spendByChannel[id] ?? 0);
  const shareTotal = shareBy === 'kwh' ? s.chargedWh : s.spendCents;
  const channels = [
    ...new Set([...Object.keys(s.energyByChannelWh), ...Object.keys(s.spendByChannel)]),
  ]
    .map((id) => {
      const ch = findChannel(settings.channels, id);
      return { id, name: ch?.name ?? id, color: ch?.color ?? ('sc' as const) };
    })
    .sort((a, b) => shareOf(b.id) - shareOf(a.id));
  const pct = (id: string) => (shareTotal > 0 ? (shareOf(id) / shareTotal) * 100 : 0);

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

      {(s.kWhPer100km !== null || s.chargedWh > 0) && (
        <section className="flex flex-col gap-2" aria-label="Dati aggregati">
          <div className="grid grid-cols-2 gap-2">
            <Kpi
              accent
              value={s.kWhPer100km !== null ? formatKWh100(s.kWhPer100km) : '—'}
              unit="kWh/100 km"
              sub={s.kmPerKwh !== null ? `${formatKmPerKwh(s.kmPerKwh)} km/kWh` : undefined}
            />
            <Kpi
              value={s.costPerKmCents !== null ? formatDecimal(s.costPerKmCents / 100, 3) : '—'}
              unit="€/km medio"
            />
            <Kpi
              value={formatKWh(s.chargedWh)}
              unit="kWh caricati"
              sub={formatEuro(s.spendCents)}
            />
            <Kpi
              value={s.avgPriceE4 !== null ? formatDecimal(s.avgPriceE4 / 10000, 3) : '—'}
              unit="€/kWh medio"
            />
          </div>
          {s.kWhPer100km !== null && (
            <span className="text-xs text-muted">
              Consumo su {formatKm(s.km)} km · {formatKWh(s.energyWh)} kWh · {s.intervals}{' '}
              {s.intervals === 1 ? 'intervallo valido' : 'intervalli validi'} ·{' '}
              {formatEuro(s.costCents)}
              {level === 'all' && ' · intervallo esteso'}
            </span>
          )}
        </section>
      )}

      {s.kWhPer100km !== null ? null : s.estimate ? (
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

      {channels.length > 0 && shareTotal > 0 && (
        <section className="flex flex-col gap-2" aria-label="Ricariche per canale">
          <div className="flex items-center justify-between gap-3">
            <h2 className="m-0 text-sm font-semibold">Per canale</h2>
            <Segmented<ShareBy>
              label="Ripartizione per"
              value={shareBy}
              onChange={setShareBy}
              options={[
                { value: 'kwh', label: 'kWh' },
                { value: 'eur', label: '€' },
              ]}
            />
          </div>
          <Card className="flex items-center gap-4">
            <figure
              className="relative m-0 h-[120px] w-[120px] shrink-0"
              role="img"
              aria-label={`${shareBy === 'kwh' ? 'Energia' : 'Spesa'} per canale: ${channels
                .map((ch) => `${ch.name} ${formatDecimal(pct(ch.id), 0)}%`)
                .join(', ')}`}
            >
              <Doughnut
                aria-hidden="true"
                data={{
                  labels: channels.map((ch) => ch.name),
                  datasets: [
                    {
                      data: channels.map((ch) =>
                        shareBy === 'kwh' ? shareOf(ch.id) / 1000 : shareOf(ch.id) / 100,
                      ),
                      backgroundColor: channels.map((ch) => channelColor(c, ch.color)),
                      borderColor: c.surface,
                      borderWidth: 2,
                    },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  cutout: '62%',
                  animation: false,
                  plugins: {
                    legend: { display: false },
                    tooltip: { enabled: false },
                  },
                }}
              />
              <figcaption className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-sm font-semibold">
                  {shareBy === 'kwh' ? formatKWh(s.chargedWh) : formatEuro(s.spendCents)}
                </span>
                <span className="text-[10px] text-muted">
                  {shareBy === 'kwh' ? 'kWh' : 'totale'}
                </span>
              </figcaption>
            </figure>
            <ul className="m-0 flex min-w-0 grow list-none flex-col gap-2 p-0">
              {channels.map((ch) => (
                <li key={ch.id} className="flex flex-col gap-0.5">
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${CHANNEL_STYLE[ch.color].dot}`}
                    />
                    <span className="grow truncate text-sm font-semibold">{ch.name}</span>
                    <span className="text-sm font-semibold">{formatDecimal(pct(ch.id), 0)}%</span>
                  </span>
                  <span className="pl-[18px] text-[11px] text-muted">
                    {formatKWh(s.energyByChannelWh[ch.id] ?? 0)} kWh ·{' '}
                    {formatEuro(s.spendByChannel[ch.id] ?? 0)}
                  </span>
                  <span className="pl-[18px] text-[11px] text-muted">
                    {formatDecimal((s.avgPriceByChannelE4[ch.id] ?? 0) / 10000, 3)} €/kWh
                  </span>
                </li>
              ))}
            </ul>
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
        </section>
      )}
    </main>
  );
}
