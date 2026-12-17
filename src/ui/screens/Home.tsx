import { useMemo } from 'react';
import { Link } from 'react-router';
import { chargeCost } from '../../domain/costs';
import { findChannel } from '../../domain/channels';
import { formatEuro, formatKWh, localMonthOf, monthLabel } from '../../domain/units';
import { outboxKey } from '../../data/outbox';
import { Card } from '../components/Card';
import { ChargeRow } from '../components/ChargeRow';
import { SyncChip } from '../components/SyncChip';
import { SlidersIcon } from '../components/icons';
import { useCharges, useHomePrices, usePendingKeys, useSettings } from '../hooks/useData';

/** Home (mockup): intestazione, stato di sync, riepilogo del mese, ultime ricariche. */
export function Home() {
  const charges = useCharges();
  const settings = useSettings();
  const prices = useHomePrices();
  const pending = usePendingKeys();
  const now = new Date();
  const today = now.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });

  const recent = useMemo(
    () => [...(charges ?? [])].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 2),
    [charges],
  );

  const month = localMonthOf(now.toISOString());
  const summary = useMemo(() => {
    const list = (charges ?? []).filter((c) => localMonthOf(c.at) === month);
    let cents = 0;
    let provisional = false;
    for (const c of list) {
      const cost = chargeCost(
        c,
        findChannel(settings.channels, c.channelId),
        prices,
        settings.defaultHomePriceE4,
      );
      cents += cost.cents;
      provisional ||= cost.provisional;
    }
    return { count: list.length, wh: list.reduce((a, c) => a + c.energyWh, 0), cents, provisional };
  }, [charges, settings, prices, month]);

  const monthName = monthLabel(month).split(' ')[0];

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
        <span className="text-[13px] font-semibold">Spesa di {monthName}</span>
        <div className="flex items-baseline gap-2">
          <span className="font-display text-[56px] font-semibold leading-none tracking-tighter">
            {formatEuro(summary.cents)}
          </span>
          {summary.provisional && (
            <span className="rounded-full bg-black/10 px-2.5 py-1 text-xs font-bold">
              provvisoria
            </span>
          )}
        </div>
        <div className="flex gap-6">
          <span className="flex flex-col">
            <span className="font-display text-[22px] font-semibold">{summary.count}</span>
            <span className="text-xs font-medium">
              {summary.count === 1 ? 'ricarica' : 'ricariche'}
            </span>
          </span>
          <span className="flex flex-col">
            <span className="font-display text-[22px] font-semibold">{formatKWh(summary.wh)}</span>
            <span className="text-xs font-medium">kWh caricati</span>
          </span>
        </div>
      </Card>

      <Card tone="dashed" className="text-sm text-muted">
        Consumi a parità di carica e costo al km arrivano con le statistiche (prossimo passo).
      </Card>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="m-0 text-sm font-semibold">Ultime ricariche</h2>
          <Link to="/ricariche" className="text-[13px] font-semibold text-accent-text">
            Vedi tutte
          </Link>
        </div>
        {charges && recent.length === 0 ? (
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
