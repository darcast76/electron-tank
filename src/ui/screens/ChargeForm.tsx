import { useMemo, useState } from 'react';
import { resolveHomePrice } from '../../domain/costs';
import { findChannel } from '../../domain/channels';
import type { Charge, ChargeDraft, ChargeKind } from '../../domain/types';
import {
  costPerKwhE4,
  formatEuro,
  formatKWh,
  formatKm,
  formatPriceE4,
  fromLocalInputValue,
  homeCostCents,
  kWhToWh,
  localMonthOf,
  monthLabel,
  parseDecimalIt,
  parseIntegerIt,
  toLocalInputValue,
} from '../../domain/units';
import type { ChargeField, FieldIssue } from '../../domain/validation';
import { addCharge, ChargeValidationError, updateCharge } from '../../data/repositories';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Chip } from '../components/Chip';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { NumberField } from '../components/NumberField';
import { CHANNEL_STYLE } from '../components/channelStyle';
import { CheckIcon, CloudIcon } from '../components/icons';
import { useCharges, useHomePrices, useSettings } from '../hooks/useData';

const fmtInput = (n: number, digits: number) =>
  n.toLocaleString('it-IT', { maximumFractionDigits: digits, useGrouping: false });

/** Modulo di inserimento e modifica di una ricarica (FR-005, mockup "Nuova ricarica"). */
export function ChargeForm({
  initial,
  onSaved,
  kind: newKind = 'live',
}: {
  initial?: Charge;
  onSaved: (c: Charge) => void;
  /** Per una nuova ricarica: `history` = storica, senza odometro né livello (FR-024). */
  kind?: ChargeKind;
}) {
  const settings = useSettings();
  const prices = useHomePrices();
  const loaded = useCharges();
  const charges = useMemo(() => loaded ?? [], [loaded]);
  const channels = settings.channels.filter((c) => !c.archived || c.id === initial?.channelId);
  const homeChannel = channels.find((c) => c.priceType === 'home');

  const [at, setAt] = useState(() =>
    toLocalInputValue(initial ? new Date(initial.at) : new Date()),
  );
  const [odometer, setOdometer] = useState(initial?.odometerKm ? String(initial.odometerKm) : '');
  const [kwh, setKwh] = useState(initial ? fmtInput(initial.energyWh / 1000, 3) : '');
  const [channelId, setChannelId] = useState(
    initial?.channelId ?? homeChannel?.id ?? channels[0]?.id ?? '',
  );
  const [level, setLevel] = useState<number | null>(
    initial ? initial.levelPct : settings.defaultLevelPct,
  );
  const [cost, setCost] = useState(
    initial?.costCents != null ? fmtInput(initial.costCents / 100, 2) : '',
  );
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [errors, setErrors] = useState<Partial<Record<ChargeField, string>>>({});
  const [warnings, setWarnings] = useState<FieldIssue[] | null>(null);
  const [saving, setSaving] = useState(false);

  const kind = initial?.kind ?? newKind;
  const channel = findChannel(settings.channels, channelId);
  const atIso = fromLocalInputValue(at);
  const energyWh = (() => {
    const v = parseDecimalIt(kwh);
    return v === null ? 0 : kWhToWh(v);
  })();

  const levels = useMemo(
    () => [...new Set([settings.defaultLevelPct, 80, 90, 100])].sort((a, b) => a - b).slice(0, 4),
    [settings.defaultLevelPct],
  );

  const previous = useMemo(() => {
    const t = Date.parse(atIso);
    return charges
      .filter(
        (c) =>
          c.kind === 'live' &&
          c.odometerKm !== null &&
          c.id !== initial?.id &&
          Date.parse(c.at) < t,
      )
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  }, [charges, atIso, initial?.id]);

  const odoValue = parseIntegerIt(odometer);
  const delta = previous && odoValue !== null ? odoValue - previous.odometerKm! : null;
  const month = atIso ? localMonthOf(atIso) : localMonthOf(new Date().toISOString());
  const homePrice = resolveHomePrice(month, prices, settings.defaultHomePriceE4);
  const costCents = (() => {
    const v = parseDecimalIt(cost);
    return v === null ? null : Math.round(v * 100);
  })();

  function buildDraft(): ChargeDraft {
    return {
      at: atIso,
      kind,
      odometerKm: kind === 'history' ? null : odoValue,
      energyWh,
      channelId,
      levelPct: kind === 'history' ? null : level,
      costCents: channel?.priceType === 'variable' ? costCents : null,
      notes,
    };
  }

  async function save(confirmWarnings = false) {
    setSaving(true);
    try {
      const draft = buildDraft();
      const saved = initial
        ? await updateCharge(initial.id, draft, { confirmWarnings })
        : await addCharge(draft, { confirmWarnings });
      setWarnings(null);
      onSaved(saved);
    } catch (e) {
      if (e instanceof ChargeValidationError) {
        setErrors(Object.fromEntries(e.errors.map((i) => [i.field, i.message])));
        if (e.warningsOnly) setWarnings(e.warnings);
      } else {
        setErrors({ notes: e instanceof Error ? e.message : String(e) });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor="cf-at" className="text-xs font-semibold text-muted">
          Data e ora
        </label>
        <input
          id="cf-at"
          type="datetime-local"
          value={at}
          onChange={(e) => setAt(e.target.value)}
          aria-invalid={errors.at ? true : undefined}
          className="h-11 rounded-[14px] border border-border bg-surface px-3 text-sm font-semibold"
        />
        {errors.at && <span className="text-xs font-semibold text-danger">{errors.at}</span>}
      </div>

      {kind === 'live' && (
        <NumberField
          label="Odometro"
          value={odometer}
          onChange={setOdometer}
          inputMode="numeric"
          suffix="km"
          placeholder={previous ? formatKm(previous.odometerKm!) : ''}
          error={errors.odometerKm}
          hint={
            delta !== null && delta >= 0
              ? `+${formatKm(delta)} km dall'ultima ricarica`
              : previous
                ? `Ultima ricarica: ${formatKm(previous.odometerKm!)} km`
                : undefined
          }
        />
      )}

      <NumberField
        label="Energia caricata"
        value={kwh}
        onChange={setKwh}
        suffix="kWh"
        error={errors.energyWh}
      />

      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 p-0 text-xs font-semibold text-muted">Canale</legend>
        <div className="grid grid-cols-3 gap-2">
          {channels.map((c) => (
            <Chip
              key={c.id}
              selected={c.id === channelId}
              onClick={() => setChannelId(c.id)}
              dot={CHANNEL_STYLE[c.color].dot}
              className="text-[12px]"
            >
              {c.name}
            </Chip>
          ))}
        </div>
        {errors.channelId && (
          <span className="text-xs font-semibold text-danger">{errors.channelId}</span>
        )}
      </fieldset>

      {kind === 'live' && (
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-2 p-0 text-xs font-semibold text-muted">Livello raggiunto</legend>
          <div className="grid grid-cols-5 gap-2">
            {levels.map((l) => (
              <Chip
                key={l}
                look="inverse"
                selected={level === l}
                onClick={() => setLevel(l)}
                className="text-sm font-bold"
              >
                {`${l}%`}
              </Chip>
            ))}
            <Chip
              look="inverse"
              selected={level === null}
              onClick={() => setLevel(null)}
              className="text-sm font-bold"
            >
              Altro
            </Chip>
          </div>
          {level === null && (
            <span className="text-xs text-muted">
              Livello sconosciuto: la ricarica conta per l'energia ma non chiude un intervallo.
            </span>
          )}
          {level !== null && !levels.includes(level) && (
            <span className="text-xs text-muted">Livello registrato: {level}%</span>
          )}
          {errors.levelPct && (
            <span className="text-xs font-semibold text-danger">{errors.levelPct}</span>
          )}
        </fieldset>
      )}

      {channel?.priceType === 'home' ? (
        <Card tone="ok" className="flex items-center justify-between gap-3">
          <span className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-accent-text">Costo calcolato</span>
            <span className="text-xs text-muted">
              {formatKWh(energyWh)} kWh × {formatPriceE4(homePrice.priceE4)}
              {homePrice.provisional
                ? ` · prezzo provvisorio di ${monthLabel(month).split(' ')[0]}`
                : ' · da bolletta'}
            </span>
          </span>
          <span className="font-display text-2xl font-semibold">
            {formatEuro(homeCostCents(energyWh, homePrice.priceE4))}
          </span>
        </Card>
      ) : (
        <NumberField
          label="Costo totale"
          value={cost}
          onChange={setCost}
          prefix="€"
          size="md"
          error={errors.costCents}
          hint={
            costCents !== null && energyWh > 0
              ? `= ${formatPriceE4(costPerKwhE4(costCents, energyWh))}`
              : undefined
          }
        />
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor="cf-notes" className="text-xs font-semibold text-muted">
          Note (facoltative)
        </label>
        <input
          id="cf-notes"
          value={notes}
          maxLength={500}
          onChange={(e) => setNotes(e.target.value)}
          className="h-11 rounded-[14px] border border-border bg-surface px-3 text-sm"
        />
        {errors.notes && <span className="text-xs font-semibold text-danger">{errors.notes}</span>}
      </div>

      <div className="sticky bottom-0 -mx-5 flex flex-col gap-2.5 bg-bg px-5 pb-6 pt-3">
        <Button type="submit" size="lg" disabled={saving}>
          <CheckIcon size={20} />
          {initial ? 'Salva modifiche' : 'Salva ricarica'}
        </Button>
        <span className="flex items-center justify-center gap-1.5 text-xs text-muted">
          <CloudIcon size={14} />
          Salvata sul telefono, inviata al foglio appena c'è rete
        </span>
      </div>

      <ConfirmDialog
        open={warnings !== null}
        title="Controlla i valori"
        confirmLabel="Salva comunque"
        cancelLabel="Correggi"
        onCancel={() => setWarnings(null)}
        onConfirm={() => void save(true)}
      >
        <ul className="m-0 list-disc pl-5">
          {(warnings ?? []).map((w) => (
            <li key={w.message}>{w.message}</li>
          ))}
        </ul>
      </ConfirmDialog>
    </form>
  );
}
