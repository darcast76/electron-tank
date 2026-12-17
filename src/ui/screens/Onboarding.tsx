import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { connectGoogle } from '../../app/services';
import { db } from '../../data/db';
import { BaselineValidationError, saveBaseline } from '../../data/repositories';
import { updateSettings } from '../../data/settings';
import { baselineStats, prefillFromHistory } from '../../domain/baseline';
import type { Baseline } from '../../domain/types';
import {
  formatKWh100,
  formatKmPerKwh,
  kWhToWh,
  parseDecimalIt,
  parseIntegerIt,
  toLocalDateValue,
} from '../../domain/units';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { HistoryImport } from '../components/HistoryImport';
import { BoltIcon, CheckIcon } from '../components/icons';
import { useStats } from '../hooks/useStats';

const fieldBase =
  'w-full min-w-0 rounded-[14px] border-0 bg-surface2 px-3 pb-2 pt-6 font-display font-semibold text-text outline-none';
const field = `${fieldBase} text-lg`;
// La data (con l'icona del calendario) non sta a 18 px in mezza colonna sul telefono.
const dateField = `${fieldBase} h-[60px] text-sm`;

// Valori per i campi senza separatore delle migliaia: "1.420" verrebbe letto come 1,42.
const plain = (v: number, digits: number) =>
  v.toLocaleString('it-IT', { useGrouping: false, maximumFractionDigits: digits });
const kwhText = (wh: number) => (wh ? plain(wh / 1000, 3) : '');
const euroText = (cents: number | null) => (cents ? plain(cents / 100, 2) : '');

interface Form {
  date: string;
  odometer: string;
  byChannel: Record<string, string>;
  off: string;
  cost: string;
  price: string;
}

function StepDone({ title, text }: { title: string; text: string }) {
  return (
    <Card className="flex items-center gap-3 rounded-[20px] px-3.5 py-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink">
        <CheckIcon size={16} />
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-xs text-muted">{text}</span>
      </span>
    </Card>
  );
}

/** Primo avvio (US3, mockup "Primo avvio"): Google, storico, punto zero. */
export function Onboarding() {
  const navigate = useNavigate();
  const { charges, settings, ctx } = useStats();
  const baseline = useLiveQuery(() => db.baseline.get('baseline'), [], null);
  const [linkState, setLinkState] = useState<'idle' | 'busy' | 'error' | 'skipped'>('idle');
  const [linkMsg, setLinkMsg] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [form, setForm] = useState<Form | null>(null);

  const channels = settings.channels.filter((c) => !c.archived);
  const history = useMemo(() => prefillFromHistory(charges, ctx), [charges, ctx]);

  const fromHistory = (b?: Baseline | null): Form => ({
    date: b?.date ?? toLocalDateValue(new Date()),
    odometer: b ? String(b.odometerKm) : '',
    byChannel: Object.fromEntries(
      channels.map((c) => [
        c.id,
        kwhText(b ? (b.energyByChannelWh[c.id] ?? 0) : (history.energyByChannelWh[c.id] ?? 0)),
      ]),
    ),
    off: b ? kwhText(b.offChannelWh) : '',
    cost: euroText(b ? b.totalCostCents : history.totalCostCents),
    price: plain(settings.defaultHomePriceE4 / 10000, 4),
  });
  // Il modulo si inizializza quando il punto zero è stato letto (null = in caricamento).
  const current = form ?? (baseline === null ? null : fromHistory(baseline));
  const set = (patch: Partial<Form>) => current && setForm({ ...current, ...patch });

  const preview = (() => {
    if (!current) return null;
    const odo = parseIntegerIt(current.odometer);
    const byCh = Object.fromEntries(
      Object.entries(current.byChannel).map(([id, v]) => [id, kWhToWh(parseDecimalIt(v) ?? 0)]),
    );
    const b: Baseline = {
      id: 'baseline',
      date: current.date,
      odometerKm: odo ?? 0,
      energyByChannelWh: byCh,
      offChannelWh: kWhToWh(parseDecimalIt(current.off) ?? 0),
      totalCostCents: (() => {
        const v = parseDecimalIt(current.cost);
        return v === null ? null : Math.round(v * 100);
      })(),
      updatedAt: '',
    };
    return { b, s: baselineStats(b) };
  })();

  async function link() {
    setLinkState('busy');
    try {
      const r = await connectGoogle();
      setLinkState('idle');
      setLinkMsg(
        r.created
          ? 'Cartella e foglio "Consumi Tesla" creati.'
          : `Foglio ritrovato: ${r.restored?.charges ?? 0} ricariche${r.restored?.baseline ? ' e il punto zero' : ''} recuperate.`,
      );
      setForm(null);
    } catch (e) {
      setLinkState('error');
      setLinkMsg(e instanceof Error ? e.message : String(e));
    }
  }

  async function complete() {
    if (!preview || !current) return;
    const price = parseDecimalIt(current.price);
    if (price === null || price <= 0) {
      setErrors(['Inserisci il prezzo del kWh di casa.']);
      return;
    }
    try {
      const b = preview.b;
      await saveBaseline({
        date: b.date,
        odometerKm: b.odometerKm,
        energyByChannelWh: b.energyByChannelWh,
        offChannelWh: b.offChannelWh,
        totalCostCents: b.totalCostCents,
      });
      await updateSettings({ defaultHomePriceE4: Math.round(price * 10000) });
      navigate('/', { replace: true });
    } catch (e) {
      setErrors(e instanceof BaselineValidationError ? e.errors : [String(e)]);
    }
  }

  async function skip() {
    await updateSettings({});
    navigate('/', { replace: true });
  }

  const linked = settings.google !== null;
  const steps = [linked || linkState === 'skipped', history.count > 0, baseline != null];

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3.5 px-5 pb-10 pt-6">
      <header className="flex h-12 items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-accent text-accent-ink">
          <BoltIcon size={22} />
        </span>
        <span className="flex flex-col gap-0.5">
          <h1 className="m-0 font-display text-2xl font-bold tracking-tight">Configurazione</h1>
          <span className="text-xs text-muted">Google, storico e punto zero</span>
        </span>
      </header>
      <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
        {steps.map((ok, i) => (
          <span
            key={i}
            className={`h-1.5 rounded-full ${ok ? 'bg-text dark:bg-accent' : 'bg-surface2'}`}
          />
        ))}
      </div>

      {linked ? (
        <StepDone
          title="Account Google collegato"
          text={linkMsg || "Accesso solo ai file creati dall'app"}
        />
      ) : (
        <Card className="flex flex-col gap-3">
          <h2 className="m-0 text-base font-bold">1 · Collega Google</h2>
          <p className="m-0 text-sm text-muted">
            L'app crea nel tuo Drive la cartella «Consumi Tesla» con il foglio dei dati, oppure
            ritrova quello che hai già e recupera i dati.
          </p>
          <Button onClick={() => void link()} disabled={linkState === 'busy'}>
            {linkState === 'busy' ? 'Collegamento…' : 'Collega Google'}
          </Button>
          {linkState !== 'skipped' && (
            <Button variant="ghost" onClick={() => setLinkState('skipped')}>
              Più tardi
            </Button>
          )}
          {linkMsg && (
            <p
              role="status"
              className={`m-0 text-xs font-semibold ${linkState === 'error' ? 'text-danger' : 'text-accent-text'}`}
            >
              {linkMsg}
            </p>
          )}
        </Card>
      )}

      <Card className="flex flex-col gap-3">
        <h2 className="m-0 text-base font-bold">2 · Ricariche storiche</h2>
        <p className="m-0 text-sm text-muted">
          {history.count > 0
            ? `${history.count} ricariche storiche registrate.`
            : 'Facoltativo: importa il file delle ricariche passate (es. Electroverse) o aggiungile a mano.'}
        </p>
        <HistoryImport onImported={() => setForm(null)} />
        <Link to="/nuova?storico=1" className="text-center text-sm font-semibold text-accent-text">
          Aggiungi una ricarica storica a mano
        </Link>
      </Card>

      {current && preview && (
        <Card className="flex flex-col gap-3 rounded-[24px]">
          <div className="flex flex-col gap-1">
            <h2 className="m-0 text-base font-bold">3 · Punto zero</h2>
            <span className="text-xs text-muted">
              I totali dall'acquisto a oggi: diventano il consumo storico di riferimento.
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="relative">
              <span className="absolute left-3 top-2 text-[11px] font-semibold text-muted">
                Data
              </span>
              <input
                type="date"
                className={dateField}
                value={current.date}
                onChange={(e) => set({ date: e.target.value })}
              />
            </label>
            <label className="relative">
              <span className="absolute left-3 top-2 text-[11px] font-semibold text-muted">
                Odometro (km)
              </span>
              <input
                inputMode="numeric"
                className={field}
                value={current.odometer}
                onChange={(e) => set({ odometer: e.target.value })}
              />
            </label>
            {channels.map((c) => (
              <label key={c.id} className="relative">
                <span className="absolute left-3 top-2 text-[11px] font-semibold text-muted">
                  kWh {c.name}
                </span>
                <input
                  inputMode="decimal"
                  className={field}
                  value={current.byChannel[c.id] ?? ''}
                  onChange={(e) =>
                    set({ byChannel: { ...current.byChannel, [c.id]: e.target.value } })
                  }
                />
              </label>
            ))}
            <label className="relative">
              <span className="absolute left-3 top-2 text-[11px] font-semibold text-muted">
                kWh fuori canale
              </span>
              <input
                inputMode="decimal"
                className={field}
                value={current.off}
                onChange={(e) => set({ off: e.target.value })}
              />
            </label>
            <label className="relative">
              <span className="absolute left-3 top-2 text-[11px] font-semibold text-muted">
                Spesa totale (€)
              </span>
              <input
                inputMode="decimal"
                className={field}
                value={current.cost}
                onChange={(e) => set({ cost: e.target.value })}
              />
            </label>
            <label className="relative">
              <span className="absolute left-3 top-2 text-[11px] font-semibold text-muted">
                Prezzo kWh casa (€)
              </span>
              <input
                inputMode="decimal"
                className={field}
                value={current.price}
                onChange={(e) => set({ price: e.target.value })}
              />
            </label>
          </div>
          {history.count > 0 && (
            <button
              type="button"
              className="self-start text-xs font-semibold text-accent-text"
              onClick={() => {
                const h = fromHistory(null);
                set({ byChannel: h.byChannel, cost: h.cost });
              }}
            >
              Ricalcola kWh e spesa dallo storico
            </button>
          )}
          <Card tone="ok" className="flex flex-col gap-1 rounded-2xl px-3.5 py-3">
            <span className="text-xs font-semibold text-accent-text">Consumo storico</span>
            <span className="font-display text-base font-semibold">
              {preview.s.totalWh > 0 && preview.b.odometerKm > 0
                ? `${formatKmPerKwh(preview.s.kmPerKwh)} km/kWh · ${formatKWh100(preview.s.kWhPer100km)} kWh/100 km`
                : 'Inserisci odometro e kWh'}
            </span>
          </Card>
          {errors.length > 0 && (
            <div role="alert" className="text-sm font-semibold text-danger">
              {errors.map((e) => (
                <p key={e} className="m-0">
                  {e}
                </p>
              ))}
            </div>
          )}
        </Card>
      )}

      <Button size="lg" onClick={() => void complete()}>
        Completa configurazione
      </Button>
      {!baseline && (
        <Button variant="ghost" onClick={() => void skip()}>
          Salta per ora
        </Button>
      )}
    </main>
  );
}
