import { useMemo, useState } from 'react';
import { chargeCost, homeMonthSummary, type CostContext } from '../../domain/costs';
import { findChannel } from '../../domain/channels';
import type { Charge } from '../../domain/types';
import { formatEuro, formatKWh, formatPriceE4, localMonthOf, monthLabel } from '../../domain/units';
import { outboxKey } from '../../data/outbox';
import { Card } from '../components/Card';
import { ChargeRow } from '../components/ChargeRow';
import { ScreenHeader } from '../components/ScreenHeader';
import { RettificaPrezzo } from '../components/RettificaPrezzo';
import { CheckIcon, UploadIcon } from '../components/icons';
import { Link } from 'react-router';
import { useCharges, useHomePrices, usePendingKeys, useSettings } from '../hooks/useData';

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Elenco delle ricariche raggruppate per mese (mockup "Ricariche"). */
export function Ricariche() {
  const charges = useCharges();
  const settings = useSettings();
  const prices = useHomePrices();
  const pending = usePendingKeys();
  const [editMonth, setEditMonth] = useState<string | null>(null);
  const ctx: CostContext = useMemo(
    () => ({
      channels: settings.channels,
      homePrices: prices,
      defaultHomePriceE4: settings.defaultHomePriceE4,
    }),
    [settings, prices],
  );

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
      <ScreenHeader
        title="Ricariche"
        right={
          <Link
            to="/import/wallbox"
            className="flex h-11 items-center gap-2 rounded-[14px] border border-border bg-surface px-3.5 text-[13px] font-semibold"
          >
            <UploadIcon size={18} />
            Importa CSV wallbox
          </Link>
        }
      />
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
          <HomePriceBanner
            month={g.month}
            charges={g.list}
            ctx={ctx}
            onEdit={() => setEditMonth(g.month)}
          />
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
      {editMonth && (
        <RettificaPrezzo
          month={editMonth}
          charges={charges ?? []}
          ctx={ctx}
          onClose={() => setEditMonth(null)}
        />
      )}
    </main>
  );
}

/** Stato del prezzo di casa del mese (mockup): provvisorio con "Rettifica", oppure da bolletta. */
function HomePriceBanner({
  month,
  charges,
  ctx,
  onEdit,
}: {
  month: string;
  charges: Charge[];
  ctx: CostContext;
  onEdit: () => void;
}) {
  const s = homeMonthSummary(charges, month, ctx.homePrices, ctx);
  if (s.count === 0) return null;
  if (!s.provisional) {
    return (
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-accent-text">
          <CheckIcon size={14} />
          Prezzo casa da bolletta: {formatPriceE4(s.priceE4)}
        </span>
        <button
          type="button"
          onClick={onEdit}
          className="min-h-11 px-1 text-xs font-semibold text-muted underline"
        >
          Modifica
        </button>
      </div>
    );
  }
  return (
    <Card
      tone="warn"
      className="flex items-center justify-between gap-3 rounded-[20px] py-3 pl-4 pr-3"
    >
      <span className="flex flex-col gap-0.5">
        <span className="text-[13px] font-semibold">Prezzo casa: {formatPriceE4(s.priceE4)}</span>
        <span className="text-xs font-semibold text-warn-text">
          Provvisorio · in attesa della bolletta
        </span>
      </span>
      <button
        type="button"
        onClick={onEdit}
        className="h-10 shrink-0 rounded-xl bg-text px-4 text-[13px] font-bold text-bg"
      >
        Rettifica
      </button>
    </Card>
  );
}
