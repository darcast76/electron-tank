import { useMemo } from 'react';
import { Link } from 'react-router';
import { chargeCost } from '../../domain/costs';
import { findChannel } from '../../domain/channels';
import {
  formatDecimal,
  formatEuro,
  formatEuroPerKm,
  formatKWh,
  formatKWh100,
  formatKm,
  formatKmPerKwh,
  formatShortDate,
  localMonthOf,
  monthLabel,
  toLocalDateValue,
} from '../../domain/units';
import { outboxKey } from '../../data/outbox';
import { AnomalyBadge } from '../components/AnomalyBadge';
import { Card } from '../components/Card';
import { ChargeRow } from '../components/ChargeRow';
import { SyncChip } from '../components/SyncChip';
import { SlidersIcon } from '../components/icons';
import { useHomePrices, usePendingKeys } from '../hooks/useData';
import { useStats } from '../hooks/useStats';

const DAY = 86400000;

/** Home (mockup): consumo degli ultimi 30 giorni, costo al km, spesa del mese, ultimo intervallo. */
export function Home() {
  const { loaded, charges, settings, intervals, statsFor } = useStats();
  const prices = useHomePrices();
  const pending = usePendingKeys();
  const now = useMemo(() => new Date(), []);
  const today = now.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });

  const last30 = statsFor({ kind: '30d' }, 'all', now);
  const prev30 = statsFor(
    {
      kind: 'custom',
      from: toLocalDateValue(new Date(now.getTime() - 60 * DAY)),
      to: toLocalDateValue(new Date(now.getTime() - 31 * DAY)),
    },
    'all',
    now,
  );
  const delta =
    last30.kWhPer100km !== null && prev30.kWhPer100km !== null
      ? ((last30.kWhPer100km - prev30.kWhPer100km) / prev30.kWhPer100km) * 100
      : null;

  const ordered = useMemo(
    () => [...intervals].sort((a, b) => Date.parse(a.endAt) - Date.parse(b.endAt)),
    [intervals],
  );
  const spark = ordered.slice(-12);
  const lastInterval = ordered[ordered.length - 1];
  const sparkMin = Math.min(...spark.map((i) => i.kWhPer100km));
  const sparkMax = Math.max(...spark.map((i) => i.kWhPer100km));

  const recent = useMemo(
    () => [...charges].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 2),
    [charges],
  );

  const month = localMonthOf(now.toISOString());
  const monthSpend = useMemo(() => {
    let cents = 0;
    let provisional = false;
    for (const c of charges) {
      if (localMonthOf(c.at) !== month) continue;
      const cost = chargeCost(
        c,
        findChannel(settings.channels, c.channelId),
        prices,
        settings.defaultHomePriceE4,
      );
      cents += cost.cents;
      provisional ||= cost.provisional;
    }
    return { cents, provisional };
  }, [charges, settings, prices, month]);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3.5 px-5 pb-32 pt-6">
      <header className="flex h-12 items-center justify-between">
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] text-muted">Ciao, oggi {today}</span>
          <h1 className="m-0 font-display text-[26px] font-bold tracking-tight">Model 3</h1>
        </div>
        <div className="flex items-center gap-2">
          <SyncChip />
          <Link
            to="/impostazioni"
            aria-label="Impostazioni"
            className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-border bg-surface"
          >
            <SlidersIcon size={20} />
          </Link>
        </div>
      </header>

      <Card tone="accent" className="flex flex-col gap-3.5 rounded-[28px] p-5">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-semibold">Consumo · ultimi 30 giorni</span>
          {delta !== null && (
            <span className="rounded-full bg-black/10 px-2.5 py-1 text-xs font-bold">
              {delta <= 0 ? '−' : '+'}
              {formatDecimal(Math.abs(delta), 0)}% vs 30 gg prima
            </span>
          )}
        </div>
        {last30.kWhPer100km !== null ? (
          <>
            <div className="flex items-baseline gap-2">
              <span className="font-display text-[64px] font-semibold leading-none tracking-tighter">
                {formatKWh100(last30.kWhPer100km)}
              </span>
              <span className="text-[15px] font-semibold">kWh/100 km</span>
            </div>
            <div className="flex items-end justify-between gap-4">
              <span className="flex flex-col gap-0.5">
                <span className="font-display text-[22px] font-semibold">
                  {formatKmPerKwh(last30.kmPerKwh!)}
                </span>
                <span className="text-xs font-medium">km/kWh</span>
              </span>
              <div className="flex h-11 items-end gap-1" aria-hidden="true">
                {spark.map((i, n) => {
                  const span = sparkMax - sparkMin || 1;
                  const h = 8 + ((i.kWhPer100km - sparkMin) / span) * 36;
                  return (
                    <span
                      key={i.startChargeId + i.endChargeId}
                      className={`w-2.5 rounded-[3px] ${n === spark.length - 1 ? 'bg-accent-ink' : 'bg-accent-ink/25'}`}
                      style={{ height: `${h}px` }}
                    />
                  );
                })}
              </div>
            </div>
          </>
        ) : (
          <p className="m-0 text-sm font-medium">
            {loaded
              ? 'Servono almeno due ricariche allo stesso livello negli ultimi 30 giorni per calcolare il consumo.'
              : '…'}
          </p>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Card className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted">Costo al km</span>
          <span className="font-display text-[26px] font-semibold tracking-tight">
            {last30.costPerKmCents !== null ? formatEuroPerKm(last30.costPerKmCents) : '—'}
          </span>
          <span className="text-xs text-muted">media 30 giorni</span>
        </Card>
        <Card className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted">
            Spesa {monthLabel(month).split(' ')[0]}
          </span>
          <span className="font-display text-[26px] font-semibold tracking-tight">
            {formatEuro(monthSpend.cents)}
          </span>
          {monthSpend.provisional ? (
            <span className="self-start rounded-full bg-surface2 px-2 py-0.5 text-[11px] font-semibold text-muted">
              provvisoria
            </span>
          ) : (
            <span className="text-xs text-muted">da bolletta</span>
          )}
        </Card>
      </div>

      {lastInterval && (
        <Card className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="m-0 text-sm font-semibold">Ultimo intervallo</h2>
            <span className="flex items-center gap-1.5">
              {lastInterval.anomaly && <AnomalyBadge anomaly={lastInterval.anomaly} />}
              <span className="rounded-full bg-ok-bg px-2.5 py-1 text-xs font-bold text-accent-text">
                {lastInterval.levelPct}% → {lastInterval.levelPct}%
              </span>
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <span className="flex flex-col gap-0.5">
              <span className="font-display text-xl font-semibold">
                {formatKm(lastInterval.km)}
              </span>
              <span className="text-xs text-muted">km</span>
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="font-display text-xl font-semibold">
                {formatKWh(lastInterval.energyWh)}
              </span>
              <span className="text-xs text-muted">kWh</span>
            </span>
            <span className="flex flex-col gap-0.5">
              <span
                className={`font-display text-xl font-semibold ${lastInterval.anomaly ? 'text-danger' : ''}`}
              >
                {formatKWh100(lastInterval.kWhPer100km)}
              </span>
              <span className="text-xs text-muted">kWh/100 km</span>
            </span>
          </div>
          <span className="text-xs text-muted">
            {formatShortDate(lastInterval.startAt)} → {formatShortDate(lastInterval.endAt)}
          </span>
        </Card>
      )}

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="m-0 text-sm font-semibold">Ultime ricariche</h2>
          <Link to="/ricariche" className="text-[13px] font-semibold text-accent-text">
            Vedi tutte
          </Link>
        </div>
        {loaded && recent.length === 0 ? (
          <Card tone="dashed" className="text-sm text-muted">
            Nessuna ricarica ancora. Tocca + per registrare la prima.
          </Card>
        ) : (
          <Card className="flex flex-col py-1">
            {recent.map((c, i) => (
              <ChargeRow
                key={c.id}
                charge={c}
                settings={settings}
                prices={prices}
                pending={pending.has(outboxKey('charge', c.id))}
                last={i === recent.length - 1}
              />
            ))}
          </Card>
        )}
      </section>
    </main>
  );
}
