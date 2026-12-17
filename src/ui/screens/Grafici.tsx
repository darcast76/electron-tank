import { useMemo, type ReactNode } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import { findChannel } from '../../domain/channels';
import { monthlySeries, seasonalSeries } from '../../domain/seasons';
import type { SeasonName } from '../../domain/types';
import {
  formatDecimal,
  formatEuro,
  formatKWh100,
  formatShortDate,
  monthLabel,
} from '../../domain/units';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { CHANNEL_STYLE } from '../components/channelStyle';
import { baseOptions, channelColor, useChartColors } from '../charts/chartTheme';
import { useStats } from '../hooks/useStats';

const MONTH_INITIALS = ['G', 'F', 'M', 'A', 'M', 'G', 'L', 'A', 'S', 'O', 'N', 'D'];
const SEASON_LABEL: Record<SeasonName, string> = {
  inverno: 'Inverno',
  primavera: 'Primavera',
  estate: 'Estate',
  autunno: 'Autunno',
};
const shortMonth = (m: string) => {
  const name = monthLabel(m).split(' ')[0]!;
  return name.charAt(0).toUpperCase() + name.slice(1, 3);
};

function ChartCard({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-sm font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </Card>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="m-0 py-4 text-sm text-muted">{children}</p>;
}

/** Grafici (US5, FR-020, mockup "Grafici"). */
export function Grafici() {
  const { loaded, charges, ctx, intervals, settings } = useStats();
  const c = useChartColors();
  const monthly = useMemo(() => monthlySeries(intervals, charges, ctx), [intervals, charges, ctx]);
  const seasons = useMemo(() => seasonalSeries(intervals), [intervals]);

  // 1. Consumo mensile: ultimo anno con dati e anno precedente
  const withKwh = monthly.filter((p) => p.kWhPer100km !== null);
  const year = withKwh.length ? Number(withKwh[withKwh.length - 1]!.month.slice(0, 4)) : null;
  const valueFor = (y: number) =>
    MONTH_INITIALS.map(
      (_, i) =>
        monthly.find((p) => p.month === `${y}-${String(i + 1).padStart(2, '0')}`)?.kWhPer100km ??
        null,
    );
  const current = year ? valueFor(year) : [];
  const previous = year ? valueFor(year - 1) : [];
  const hasPrevious = previous.some((v) => v !== null);

  // 2. Stagioni: ultime quattro con il valore dello stesso periodo dell'anno prima
  const lastSeasons = seasons.slice(-4).map((s) => ({
    ...s,
    prev: seasons.find((o) => o.season === s.season && o.year === s.year - 1)?.kWhPer100km ?? null,
  }));
  const seasonMax = Math.max(20, ...lastSeasons.map((s) => s.kWhPer100km ?? 0));

  // 3. Spesa mensile per canale: ultimi 6 mesi
  const spendMonths = monthly.slice(-6);
  const spendChannels = settings.channels.filter((ch) =>
    spendMonths.some((p) => (p.spendByChannel[ch.id] ?? 0) > 0),
  );

  // 4. Consumo per intervallo: ultimi 30, anomalie evidenziate
  const lastIntervals = [...intervals]
    .sort((a, b) => Date.parse(a.endAt) - Date.parse(b.endAt))
    .slice(-30);
  const anomalies = lastIntervals.filter((i) => i.anomaly).length;

  // 5. Costo al km mensile: ultimi 12 mesi
  const costMonths = monthly.slice(-12);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3.5 px-5 pb-32 pt-6">
      <ScreenHeader
        title="Grafici"
        right={
          year ? (
            <span className="flex h-8 items-center rounded-full bg-surface2 px-3 text-xs font-semibold">
              {hasPrevious ? `${year} vs ${year - 1}` : year}
            </span>
          ) : undefined
        }
      />

      {loaded && intervals.length === 0 && charges.length === 0 && (
        <Card tone="dashed" className="text-sm text-muted">
          I grafici si riempiono man mano che registri le ricariche.
        </Card>
      )}

      <ChartCard
        title="Consumo mensile · kWh/100 km"
        aside={
          year && (
            <span className="flex gap-2.5 text-[11px] text-muted">
              <span className="flex items-center gap-1">
                <span className="h-[3px] w-3 rounded bg-casa" />
                {year}
              </span>
              {hasPrevious && (
                <span className="flex items-center gap-1">
                  <span className="w-3 border-t-2 border-dashed border-muted" />
                  {year - 1}
                </span>
              )}
            </span>
          )
        }
      >
        {year ? (
          <figure
            className="m-0 h-[130px]"
            role="img"
            aria-label={`Consumo mensile ${year}${hasPrevious ? ` confrontato con il ${year - 1}` : ''}: ${current
              .map((v, i) => (v === null ? null : `${MONTH_INITIALS[i]} ${formatKWh100(v)}`))
              .filter(Boolean)
              .join(', ')}`}
          >
            <Line
              aria-hidden="true"
              data={{
                labels: MONTH_INITIALS,
                datasets: [
                  {
                    label: String(year),
                    data: current,
                    borderColor: c.casa,
                    backgroundColor: c.casa,
                    borderWidth: 3,
                    pointRadius: 2,
                    spanGaps: true,
                    tension: 0.3,
                  },
                  ...(hasPrevious
                    ? [
                        {
                          label: String(year - 1),
                          data: previous,
                          borderColor: c.muted,
                          backgroundColor: c.muted,
                          borderDash: [4, 4],
                          borderWidth: 2,
                          pointRadius: 0,
                          spanGaps: true,
                          tension: 0.3,
                        },
                      ]
                    : []),
                ],
              }}
              options={baseOptions<'line'>(c)}
            />
          </figure>
        ) : (
          <Empty>Servono almeno due ricariche allo stesso livello.</Empty>
        )}
      </ChartCard>

      <ChartCard title="Per stagione">
        {lastSeasons.length ? (
          <div className="flex flex-col gap-2.5">
            {lastSeasons.map((s) => (
              <div key={`${s.season}-${s.year}`} className="flex h-[22px] items-center gap-2.5">
                <span className="w-[82px] shrink-0 whitespace-nowrap text-xs font-semibold">
                  {SEASON_LABEL[s.season]} {String(s.year).slice(2)}
                </span>
                <span
                  className="h-2.5 grow overflow-hidden rounded-full bg-surface2"
                  aria-hidden="true"
                >
                  <span
                    className="block h-full rounded-full bg-casa"
                    style={{ width: `${((s.kWhPer100km ?? 0) / seasonMax) * 100}%` }}
                  />
                </span>
                <span className="w-9 text-right text-[13px] font-bold">
                  {s.kWhPer100km === null ? '—' : formatKWh100(s.kWhPer100km)}
                </span>
                <span className="w-[52px] whitespace-nowrap text-right text-[11px] text-muted">
                  {s.prev === null ? '' : `’${String(s.year - 1).slice(2)} ${formatKWh100(s.prev)}`}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <Empty>Nessun intervallo ancora.</Empty>
        )}
      </ChartCard>

      <ChartCard
        title="Spesa mensile per canale"
        aside={<span className="text-xs text-muted">€ · ultimi 6 mesi</span>}
      >
        {spendChannels.length ? (
          <>
            <figure
              className="m-0 h-[140px]"
              role="img"
              aria-label={`Spesa mensile: ${spendMonths
                .map(
                  (p) =>
                    `${shortMonth(p.month)} ${formatEuro(Object.values(p.spendByChannel).reduce((a, x) => a + x, 0))}`,
                )
                .join(', ')}`}
            >
              <Bar
                aria-hidden="true"
                data={{
                  labels: spendMonths.map((p) => shortMonth(p.month)),
                  datasets: spendChannels.map((ch) => ({
                    label: ch.name,
                    data: spendMonths.map((p) => (p.spendByChannel[ch.id] ?? 0) / 100),
                    backgroundColor: channelColor(c, ch.color),
                    borderRadius: 4,
                    borderSkipped: false,
                  })),
                }}
                options={baseOptions<'bar'>(c, { stacked: true })}
              />
            </figure>
            <div className="flex flex-wrap gap-3.5 text-[11px] text-muted">
              {spendChannels.map((ch) => (
                <span key={ch.id} className="flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-sm ${CHANNEL_STYLE[ch.color].dot}`} />
                  {findChannel(settings.channels, ch.id)?.name}
                </span>
              ))}
            </div>
          </>
        ) : (
          <Empty>Nessuna spesa registrata.</Empty>
        )}
      </ChartCard>

      <ChartCard
        title="Consumo per intervallo"
        aside={
          anomalies > 0 && (
            <span className="flex items-center gap-1.5 text-[11px] text-muted">
              <span className="h-2 w-2 rounded-sm bg-danger" />
              {anomalies} {anomalies === 1 ? 'anomalia' : 'anomalie'}
            </span>
          )
        }
      >
        {lastIntervals.length ? (
          <figure
            className="m-0 h-[130px]"
            role="img"
            aria-label={`Ultimi ${lastIntervals.length} intervalli in kWh/100 km${
              anomalies ? `, ${anomalies} con consumo anomalo` : ''
            }`}
          >
            <Bar
              aria-hidden="true"
              data={{
                labels: lastIntervals.map((i) => formatShortDate(i.endAt)),
                datasets: [
                  {
                    label: 'kWh/100 km',
                    data: lastIntervals.map((i) => Number(i.kWhPer100km.toFixed(1))),
                    backgroundColor: lastIntervals.map((i) => (i.anomaly ? c.danger : c.casa)),
                    borderRadius: 3,
                  },
                ],
              }}
              options={baseOptions<'bar'>(c)}
            />
          </figure>
        ) : (
          <Empty>Nessun intervallo ancora.</Empty>
        )}
      </ChartCard>

      <ChartCard
        title="Costo al km mensile"
        aside={<span className="text-xs text-muted">€/km</span>}
      >
        {costMonths.some((p) => p.costPerKmCents !== null) ? (
          <figure
            className="m-0 h-[120px]"
            role="img"
            aria-label={`Costo al km: ${costMonths
              .filter((p) => p.costPerKmCents !== null)
              .map(
                (p) => `${shortMonth(p.month)} ${formatDecimal(p.costPerKmCents! / 100, 3)} euro`,
              )
              .join(', ')}`}
          >
            <Line
              aria-hidden="true"
              data={{
                labels: costMonths.map((p) => shortMonth(p.month)),
                datasets: [
                  {
                    label: '€/km',
                    data: costMonths.map((p) =>
                      p.costPerKmCents === null ? null : p.costPerKmCents / 100,
                    ),
                    borderColor: c.sc,
                    backgroundColor: c.sc,
                    borderWidth: 2.5,
                    pointRadius: 2,
                    spanGaps: true,
                    tension: 0.3,
                  },
                ],
              }}
              options={baseOptions<'line'>(c)}
            />
          </figure>
        ) : (
          <Empty>Serve almeno un intervallo con costo.</Empty>
        )}
      </ChartCard>
    </main>
  );
}
