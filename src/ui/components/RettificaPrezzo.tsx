import { useEffect, useId, useRef, useState } from 'react';
import { HomePriceValidationError, setHomePrice } from '../../data/repositories';
import { homeMonthSummary, type CostContext } from '../../domain/costs';
import type { Charge, HomePrice } from '../../domain/types';
import { formatEuro, monthLabel, parseDecimalIt } from '../../domain/units';
import { Button } from './Button';

/**
 * Rettifica del prezzo di casa di un mese da bolletta (FR-009, US4): prezzo in €/kWh fino a
 * 4 decimali e anteprima della spesa di casa del mese prima e dopo.
 */
export function RettificaPrezzo({
  month,
  charges,
  ctx,
  onClose,
}: {
  month: string;
  charges: Charge[];
  ctx: CostContext;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const inputId = useId();
  const current = homeMonthSummary(charges, month, ctx.homePrices, ctx);
  const [value, setValue] = useState(() =>
    (current.priceE4 / 10000).toLocaleString('it-IT', {
      useGrouping: false,
      maximumFractionDigits: 4,
    }),
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    }
  }, []);

  const parsed = parseDecimalIt(value);
  const priceE4 = parsed === null ? null : Math.round(parsed * 10000);
  const proposed: HomePrice[] =
    priceE4 === null
      ? ctx.homePrices
      : [
          ...ctx.homePrices.filter((p) => p.month !== month),
          { month, priceE4, status: 'bill', updatedAt: '' },
        ];
  const after = homeMonthSummary(charges, month, proposed, ctx);
  const diff = after.cents - current.cents;
  const name = monthLabel(month);

  async function save() {
    if (priceE4 === null) {
      setError('Inserisci il prezzo in €/kWh, es. 0,2834.');
      return;
    }
    try {
      await setHomePrice(month, priceE4);
      onClose();
    } catch (e) {
      setError(e instanceof HomePriceValidationError ? e.errors.join(' ') : String(e));
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${inputId}-title`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(92vw,380px)] rounded-[24px] border border-border bg-surface p-5 text-text backdrop:bg-black/50"
    >
      <h2 id={`${inputId}-title`} className="m-0 mb-1 font-display text-xl font-bold">
        Prezzo casa di {name}
      </h2>
      <p className="m-0 mb-4 text-sm text-muted">Il costo medio del kWh indicato in bolletta.</p>
      <label htmlFor={inputId} className="text-xs font-semibold text-muted">
        Prezzo da bolletta (€/kWh)
      </label>
      <input
        id={inputId}
        inputMode="decimal"
        autoFocus
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setError(null);
        }}
        className="mb-3 mt-1 h-12 w-full rounded-[14px] border border-border bg-surface2 px-3 font-display text-2xl font-semibold text-text outline-none"
      />
      <div
        className="mb-4 flex flex-col gap-0.5 rounded-2xl bg-surface2 px-3.5 py-3 text-sm"
        aria-live="polite"
      >
        <span className="text-xs font-semibold text-muted">
          Spesa di casa di {name.split(' ')[0]} · {current.count}{' '}
          {current.count === 1 ? 'ricarica' : 'ricariche'}
        </span>
        <span className="font-semibold">
          {formatEuro(current.cents)} → {formatEuro(after.cents)}
          {diff !== 0 && (
            <span className={diff > 0 ? 'text-danger' : 'text-accent-text'}>
              {' '}
              ({diff > 0 ? '+' : ''}
              {formatEuro(diff)})
            </span>
          )}
        </span>
      </div>
      {error && (
        <p role="alert" className="m-0 mb-3 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Annulla
        </Button>
        <Button onClick={() => void save()}>Salva rettifica</Button>
      </div>
    </dialog>
  );
}
