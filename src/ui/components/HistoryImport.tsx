import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState } from 'react';
import { db } from '../../data/db';
import { importHistory } from '../../data/repositories';
import { findChannel } from '../../domain/channels';
import { parseHistoryCsv, parseHistoryRows } from '../../domain/history';
import type { ChargeDraft, InvalidRow } from '../../domain/types';
import { formatEuro, formatKWh } from '../../domain/units';
import { useSettings } from '../hooks/useData';
import { Button } from './Button';
import { Card } from './Card';

interface Preview {
  fileName: string;
  charges: ChargeDraft[];
  invalid: InvalidRow[];
  alreadyImported: number;
  formatError?: string;
}

/** Scelta del file storico, anteprima e conferma (contracts/storico-csv.md, FR-024). */
export function HistoryImport({ onImported }: { onImported?: (count: number) => void }) {
  const settings = useSettings();
  const baseline = useLiveQuery(() => db.baseline.get('baseline'), []);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputId = useId();

  async function choose(file: File | undefined) {
    if (!file) return;
    setDone(null);
    const text = await file.text();
    const parsed = parseHistoryCsv(text);
    if (parsed.formatError) {
      setPreview({
        fileName: file.name,
        charges: [],
        invalid: [],
        alreadyImported: 0,
        formatError: parsed.formatError,
      });
      return;
    }
    const existing = await db.charges.toArray();
    const r = parseHistoryRows(parsed.rows, baseline?.date ?? null, existing, settings.channels);
    setPreview({ fileName: file.name, ...r });
  }

  async function confirm() {
    if (!preview) return;
    setBusy(true);
    try {
      const n = await importHistory(preview.charges);
      setDone(`${n} ${n === 1 ? 'ricarica storica importata' : 'ricariche storiche importate'}.`);
      setPreview(null);
      onImported?.(n);
    } finally {
      setBusy(false);
    }
  }

  const byChannel = new Map<string, { wh: number; cents: number; n: number }>();
  for (const c of preview?.charges ?? []) {
    const t = byChannel.get(c.channelId) ?? { wh: 0, cents: 0, n: 0 };
    byChannel.set(c.channelId, {
      wh: t.wh + c.energyWh,
      cents: t.cents + (c.costCents ?? 0),
      n: t.n + 1,
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <label
        htmlFor={inputId}
        className="flex h-11 cursor-pointer items-center justify-center rounded-[14px] border border-border bg-surface px-4 text-sm font-semibold"
      >
        Scegli il file storico (.csv)
      </label>
      <input
        id={inputId}
        type="file"
        accept=".csv,text/csv"
        className="sr-only"
        aria-label="File delle ricariche storiche"
        onChange={(e) => void choose(e.target.files?.[0])}
      />

      {preview && (
        <Card tone="dashed" className="flex flex-col gap-2 text-sm" aria-live="polite">
          <span className="font-semibold">{preview.fileName}</span>
          {preview.formatError ? (
            <span className="text-danger">{preview.formatError}</span>
          ) : (
            <>
              <span>
                {preview.charges.length} da importare · {preview.alreadyImported} già importate ·{' '}
                {preview.invalid.length} non valide
              </span>
              {[...byChannel.entries()].map(([id, t]) => (
                <span key={id} className="text-xs text-muted">
                  {findChannel(settings.channels, id)?.name ?? id}: {t.n} · {formatKWh(t.wh)} kWh
                  {t.cents > 0 ? ` · ${formatEuro(t.cents)}` : ''}
                </span>
              ))}
              {preview.invalid.length > 0 && (
                <ul className="m-0 list-disc pl-5 text-xs text-danger">
                  {preview.invalid.slice(0, 10).map((i) => (
                    <li key={i.line}>
                      Riga {i.line}: {i.reason}
                    </li>
                  ))}
                </ul>
              )}
              <Button
                onClick={() => void confirm()}
                disabled={busy || preview.charges.length === 0}
              >
                Importa {preview.charges.length}{' '}
                {preview.charges.length === 1 ? 'ricarica' : 'ricariche'}
              </Button>
            </>
          )}
        </Card>
      )}
      {done && (
        <span role="status" className="text-xs font-semibold text-accent-text">
          {done}
        </span>
      )}
    </div>
  );
}
