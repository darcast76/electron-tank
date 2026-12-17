import { useMemo } from 'react';
import { chargeCost } from '../../domain/costs';
import { findChannel } from '../../domain/channels';
import type { Charge } from '../../domain/types';
import { formatEuro, formatKWh, localMonthOf, monthLabel } from '../../domain/units';
import { outboxKey } from '../../data/outbox';
import { Card } from '../components/Card';
import { ChargeRow } from '../components/ChargeRow';
import { ScreenHeader } from '../components/ScreenHeader';
import { useCharges, useHomePrices, usePendingKeys, useSettings } from '../hooks/useData';

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Elenco delle ricariche raggruppate per mese (mockup "Ricariche"). */
export function Ricariche() {
  const charges = useCharges();
  const settings = useSettings();
  const prices = useHomePrices();
  const pending = usePendingKeys();

  const months = useMemo(() => {
    const groups = new Map<string, Charge[]>();
    for (const c of [...(charges ?? [])].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
      const m = localMonthOf(c.at);
      groups.set(m, [...(groups.get(m) ?? []), c]);
    }
    return [...groups.entries()].map(([month, list]) => ({
      month,
      list,
      wh: list.reduce((a, c) => a + c.energyWh, 0),
      cents: list.reduce(
        (a, c) =>
          a +
          chargeCost(
            c,
            findChannel(settings.channels, c.channelId),
            prices,
            settings.defaultHomePriceE4,
          ).cents,
        0,
      ),
    }));
  }, [charges, settings, prices]);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3.5 px-5 pb-32 pt-6">
      <ScreenHeader title="Ricariche" />
      {charges && charges.length === 0 && (
        <Card tone="dashed" className="text-sm text-muted">
          Nessuna ricarica registrata. Tocca + per inserire la prima.
        </Card>
      )}
      {months.map((g) => (
        <section key={g.month} className="flex flex-col gap-2" aria-label={monthLabel(g.month)}>
          <div className="mt-1 flex items-baseline justify-between">
            <h2 className="m-0 text-base font-bold">{capitalize(monthLabel(g.month))}</h2>
            <span className="text-xs text-muted">
              {g.list.length} {g.list.length === 1 ? 'ricarica' : 'ricariche'} · {formatKWh(g.wh)}{' '}
              kWh · {formatEuro(g.cents)}
            </span>
          </div>
          <Card className="flex flex-col py-1">
            {g.list.map((c, i) => (
              <ChargeRow
                key={c.id}
                charge={c}
                settings={settings}
                prices={prices}
                pending={pending.has(outboxKey('charge', c.id))}
                last={i === g.list.length - 1}
              />
            ))}
          </Card>
        </section>
      ))}
    </main>
  );
}
