import { useState } from 'react';
import { Link } from 'react-router';
import { connectGoogle } from '../../app/services';
import { isGoogleConfigured } from '../../app/env';
import { SettingsValidationError, updateSettings } from '../../data/settings';
import type { Channel, Settings, ThemePreference } from '../../domain/types';
import {
  formatDecimal,
  formatRomeDateTime,
  parseDecimalIt,
  parseIntegerIt,
} from '../../domain/units';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { Segmented } from '../components/Segmented';
import { useSettings, useSyncStatus } from '../hooks/useData';

const inputCls =
  'h-11 w-full rounded-[14px] border border-border bg-surface2 px-3 text-[15px] font-semibold text-text outline-none';

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-semibold text-muted">
        {label}
      </label>
      {children}
    </div>
  );
}

interface Form {
  price: string;
  battery: string;
  efficiency: string;
  level: string;
  threshold: string;
  channels: Channel[];
}

const toForm = (s: Settings): Form => ({
  price: formatDecimal(s.defaultHomePriceE4 / 10000, 4).replace(/0{1,2}$/, ''),
  battery: formatDecimal(s.batteryUsableWh / 1000, 1),
  efficiency: String(Math.round(s.chargeEfficiency * 100)),
  level: String(s.defaultLevelPct),
  threshold: String(s.anomalyThresholdPct),
  channels: s.channels.map((c) => ({ ...c })),
});

/** Impostazioni (data-model.md Settings e Channel) e collegamento a Google. */
export function Impostazioni() {
  const settings = useSettings();
  const status = useSyncStatus();
  const [form, setForm] = useState<Form>(() => toForm(settings));
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [linking, setLinking] = useState<'idle' | 'busy' | 'error'>('idle');
  const [linkMessage, setLinkMessage] = useState('');

  // allinea il modulo quando le impostazioni salvate cambiano (stato derivato, senza effect)
  const [syncedAt, setSyncedAt] = useState(settings.updatedAt);
  if (settings.updatedAt !== syncedAt) {
    setSyncedAt(settings.updatedAt);
    setForm(toForm(settings));
  }

  const set = (patch: Partial<Form>) => {
    setSaved(false);
    setForm((f) => ({ ...f, ...patch }));
  };

  async function save() {
    const price = parseDecimalIt(form.price);
    const battery = parseDecimalIt(form.battery);
    const eff = parseIntegerIt(form.efficiency);
    const level = parseIntegerIt(form.level);
    const threshold = parseIntegerIt(form.threshold);
    if ([price, battery, eff, level, threshold].some((v) => v === null)) {
      setErrors(['Controlla i valori numerici.']);
      return;
    }
    try {
      await updateSettings({
        defaultHomePriceE4: Math.round(price! * 10000),
        batteryUsableWh: Math.round(battery! * 1000),
        chargeEfficiency: eff! / 100,
        defaultLevelPct: level!,
        anomalyThresholdPct: threshold!,
        channels: form.channels.map((c) => ({ ...c, name: c.name.trim() })),
      });
      setErrors([]);
      setSaved(true);
    } catch (e) {
      setErrors(e instanceof SettingsValidationError ? e.errors : [String(e)]);
    }
  }

  async function link() {
    setLinking('busy');
    try {
      const r = await connectGoogle();
      setLinking('idle');
      setLinkMessage(
        r.created
          ? 'Cartella e foglio "Consumi Tesla" creati.'
          : 'Foglio "Consumi Tesla" ritrovato.',
      );
    } catch (e) {
      setLinking('error');
      setLinkMessage(e instanceof Error ? e.message : String(e));
    }
  }

  const addChannel = () =>
    set({
      channels: [
        ...form.channels,
        { id: crypto.randomUUID(), name: '', priceType: 'variable', color: 'sc', archived: false },
      ],
    });

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-5 pb-32 pt-6">
      <ScreenHeader title="Impostazioni" backTo="/" />

      <Card className="flex flex-col gap-3">
        <h2 className="m-0 text-sm font-bold">Google Drive</h2>
        {settings.google ? (
          <p className="m-0 text-sm text-muted">
            Collegato al foglio «Consumi Tesla» dal{' '}
            {formatRomeDateTime(settings.google.linkedAt).slice(0, 10)}.
            {status.lastSuccessAt && ` Ultimo invio: ${formatRomeDateTime(status.lastSuccessAt)}.`}
          </p>
        ) : (
          <p className="m-0 text-sm text-muted">
            L'app crea nel tuo Drive la cartella «Consumi Tesla» con un foglio dei dati, oppure
            ritrova quello esistente. Ha accesso solo ai file che crea.
          </p>
        )}
        {!isGoogleConfigured() && (
          <p className="m-0 text-xs font-semibold text-warn-text">
            Client ID Google non configurato (VITE_GOOGLE_CLIENT_ID).
          </p>
        )}
        <Button
          variant={settings.google ? 'secondary' : 'primary'}
          onClick={link}
          disabled={linking === 'busy'}
        >
          {linking === 'busy'
            ? 'Collegamento…'
            : settings.google
              ? 'Ricollega Google'
              : 'Collega Google'}
        </Button>
        {linkMessage && (
          <p
            role="status"
            className={`m-0 text-xs font-semibold ${linking === 'error' ? 'text-danger' : 'text-accent-text'}`}
          >
            {linkMessage}
          </p>
        )}
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="m-0 text-sm font-bold">Storico e punto zero</h2>
        <p className="m-0 text-sm text-muted">
          Ricariche precedenti al punto zero (senza odometro) e totali dall'acquisto.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Link
            to="/import/wallbox"
            className="col-span-2 flex h-11 items-center justify-center rounded-[14px] border border-border bg-surface text-sm font-semibold"
          >
            Importa CSV wallbox
          </Link>
          <Link
            to="/import/storico"
            className="flex h-11 items-center justify-center rounded-[14px] border border-border bg-surface text-sm font-semibold"
          >
            Importa storico
          </Link>
          <Link
            to="/onboarding"
            className="flex h-11 items-center justify-center rounded-[14px] border border-border bg-surface text-sm font-semibold"
          >
            Punto zero
          </Link>
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="m-0 text-sm font-bold">Tema</h2>
        <Segmented<ThemePreference>
          label="Tema"
          value={settings.theme}
          onChange={(theme) => void updateSettings({ theme })}
          options={[
            { value: 'system', label: 'Sistema' },
            { value: 'light', label: 'Chiaro' },
            { value: 'dark', label: 'Scuro' },
          ]}
        />
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="m-0 text-sm font-bold">Auto e ricariche</h2>
        <div className="grid grid-cols-2 gap-3">
          <Field id="s-price" label="Prezzo casa standard (€/kWh)">
            <input
              id="s-price"
              inputMode="decimal"
              className={inputCls}
              value={form.price}
              onChange={(e) => set({ price: e.target.value })}
            />
          </Field>
          <Field id="s-battery" label="Capacità utile (kWh)">
            <input
              id="s-battery"
              inputMode="decimal"
              className={inputCls}
              value={form.battery}
              onChange={(e) => set({ battery: e.target.value })}
            />
          </Field>
          <Field id="s-eff" label="Efficienza ricarica (%)">
            <input
              id="s-eff"
              inputMode="numeric"
              className={inputCls}
              value={form.efficiency}
              onChange={(e) => set({ efficiency: e.target.value })}
            />
          </Field>
          <Field id="s-level" label="Livello predefinito (%)">
            <input
              id="s-level"
              inputMode="numeric"
              className={inputCls}
              value={form.level}
              onChange={(e) => set({ level: e.target.value })}
            />
          </Field>
          <Field id="s-thr" label="Soglia anomalie (%)">
            <input
              id="s-thr"
              inputMode="numeric"
              className={inputCls}
              value={form.threshold}
              onChange={(e) => set({ threshold: e.target.value })}
            />
          </Field>
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="m-0 text-sm font-bold">Canali di ricarica</h2>
        {form.channels.map((c, i) => (
          <div key={c.id} className="flex items-end gap-2">
            <Field
              id={`ch-${c.id}`}
              label={c.priceType === 'home' ? 'Nome (prezzo di casa)' : 'Nome (prezzo variabile)'}
            >
              <input
                id={`ch-${c.id}`}
                className={inputCls}
                value={c.name}
                maxLength={30}
                onChange={(e) =>
                  set({
                    channels: form.channels.map((x, j) =>
                      j === i ? { ...x, name: e.target.value } : x,
                    ),
                  })
                }
              />
            </Field>
            <Button
              variant={c.archived ? 'secondary' : 'ghost'}
              aria-pressed={c.archived}
              onClick={() =>
                set({
                  channels: form.channels.map((x, j) =>
                    j === i ? { ...x, archived: !x.archived } : x,
                  ),
                })
              }
            >
              {c.archived ? 'Archiviato' : 'Archivia'}
            </Button>
          </div>
        ))}
        <Button variant="secondary" onClick={addChannel}>
          Aggiungi canale
        </Button>
      </Card>

      {errors.length > 0 && (
        <Card tone="danger" role="alert" className="text-sm font-semibold text-danger">
          {errors.map((e) => (
            <p key={e} className="m-0">
              {e}
            </p>
          ))}
        </Card>
      )}
      <Button size="lg" onClick={save}>
        {saved ? 'Salvato' : 'Salva impostazioni'}
      </Button>
    </main>
  );
}
