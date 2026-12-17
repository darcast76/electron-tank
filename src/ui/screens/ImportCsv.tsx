import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState } from 'react';
import { db } from '../../data/db';
import { ChargeValidationError } from '../../data/repositories';
import { applyWallboxImport, importedSessionKeys } from '../../data/wallboxImport';
import type { Charge, InvalidRow, WallboxEpisode, WallboxMatchPreview } from '../../domain/types';
import { formatKWh, formatShortDate, parseIntegerIt } from '../../domain/units';
import {
  buildEpisodes,
  matchEpisodes,
  normalizeRows,
  parseWallboxCsv,
  type ParsedWallboxCsv,
  type WallboxAdapter,
} from '../../domain/wallbox';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ScreenHeader } from '../components/ScreenHeader';
import { useSettings } from '../hooks/useData';

type Action = 'skip' | 'discard' | 'add';

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const epLabel = (e: WallboxEpisode) =>
  `${formatShortDate(e.start)} ${time(e.start)} → ${formatShortDate(e.end)} ${time(e.end)}`;
const select =
  'h-9 rounded-xl border border-border bg-surface2 px-2 text-xs font-semibold text-text';

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  if (count === 0) return null;
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <h2 className="m-0 text-sm font-semibold">
        {title} <span className="text-muted">({count})</span>
      </h2>
      {children}
    </section>
  );
}

/** Import del CSV della wallbox con anteprima e conferma (US6, FR-022, contracts/wallbox-csv.md). */
export function ImportCsv() {
  const settings = useSettings();
  const baseline = useLiveQuery(() => db.baseline.get('baseline'), []);
  const inputId = useId();
  const [file, setFile] = useState<{ name: string; parsed: ParsedWallboxCsv } | null>(null);
  const [mapping, setMapping] = useState({
    start: '',
    end: '',
    energy: '',
    dateFormat: 'dmy',
    energyUnit: 'kWh',
  });
  const [preview, setPreview] = useState<(WallboxMatchPreview & { charges: Charge[] }) | null>(
    null,
  );
  const [skipCorrection, setSkipCorrection] = useState<Set<string>>(new Set());
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [withHistory, setWithHistory] = useState(true);
  const [actions, setActions] = useState<Record<string, Action>>({});
  const [additions, setAdditions] = useState<Record<string, { odo: string; level: string }>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function analyze(name: string, parsed: ParsedWallboxCsv, adapter: WallboxAdapter) {
    const { sessions, invalid } = normalizeRows(parsed.rows, adapter);
    const { episodes, negligible } = await buildEpisodes(sessions);
    const charges = await db.charges.toArray();
    const homeChannelIds = settings.channels.filter((c) => c.priceType === 'home').map((c) => c.id);
    const m = matchEpisodes(episodes, charges, await importedSessionKeys(), {
      baselineDate: baseline?.date ?? null,
      homeChannelIds,
    });
    setPreview({
      ...m,
      invalidRows: invalid as InvalidRow[],
      negligible: negligible.length,
      charges,
    });
    setFile({ name, parsed });
    setSkipCorrection(new Set());
    setChoice({});
    setActions({});
    setAdditions({});
  }

  async function choose(f: File | undefined) {
    if (!f) return;
    setMessage(null);
    setPreview(null);
    const parsed = parseWallboxCsv(await f.text());
    setFile({ name: f.name, parsed });
    if (parsed.adapter) await analyze(f.name, parsed, parsed.adapter);
  }

  async function confirm() {
    if (!preview || !file) return;
    setBusy(true);
    setMessage(null);
    try {
      const corrections = [
        ...preview.corrections.filter((c) => !skipCorrection.has(c.episode.key)),
        ...preview.ambiguous
          .filter((a) => choice[a.episode.key])
          .map((a) => ({ chargeId: choice[a.episode.key]!, episode: a.episode })),
      ];
      const adds = preview.unmatched
        .filter((e) => actions[e.key] === 'add')
        .map((e) => {
          const odo = parseIntegerIt(additions[e.key]?.odo ?? '');
          if (odo === null)
            throw new Error(`Inserisci l'odometro per la ricarica del ${epLabel(e)}.`);
          const lvl = additions[e.key]?.level;
          return { episode: e, odometerKm: odo, levelPct: lvl ? Number(lvl) : null };
        });
      const r = await applyWallboxImport({
        fileName: file.name,
        corrections,
        additions: adds,
        history: withHistory ? preview.history : [],
        discarded: preview.unmatched.filter((e) => actions[e.key] === 'discard'),
      });
      setMessage({
        ok: true,
        text: `Import completato: ${r.corrected} corrette, ${r.added} aggiunte, ${r.history} storiche, ${r.discarded} scartate.`,
      });
      setPreview(null);
      setFile(null);
    } catch (e) {
      setMessage({
        ok: false,
        text:
          e instanceof ChargeValidationError
            ? e.errors.map((i) => i.message).join(' ')
            : e instanceof Error
              ? e.message
              : String(e),
      });
    } finally {
      setBusy(false);
    }
  }

  const chargeLabel = (id: string) => {
    const c = preview?.charges.find((x) => x.id === id);
    return c ? `${formatShortDate(c.at)} ${time(c.at)} · ${formatKWh(c.energyWh)} kWh` : id;
  };
  const histWh = preview?.history.reduce((a, e) => a + e.energyWh, 0) ?? 0;

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-5 pb-16 pt-6">
      <ScreenHeader title="Import CSV wallbox" backTo="/ricariche" />
      <Card className="flex flex-col gap-3">
        <p className="m-0 text-sm text-muted">
          Esporta dall'app della wallbox il rapporto delle ricariche (CSV). L'app corregge i kWh
          delle ricariche di casa con quelli misurati, unisce le sessioni spezzate e ignora quelle
          quasi vuote. Reimportare lo stesso file non cambia nulla.
        </p>
        <label
          htmlFor={inputId}
          className="flex h-11 cursor-pointer items-center justify-center rounded-[14px] border border-border bg-surface px-4 text-sm font-semibold"
        >
          Scegli il file CSV
        </label>
        <input
          id={inputId}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          aria-label="File CSV della wallbox"
          onChange={(e) => void choose(e.target.files?.[0])}
        />
      </Card>

      {file && !file.parsed.adapter && !preview && (
        <Card tone="dashed" className="flex flex-col gap-3 text-sm">
          <span className="font-semibold">Formato non riconosciuto: indica le colonne</span>
          {(['start', 'end', 'energy'] as const).map((k) => (
            <label
              key={k}
              className="flex items-center justify-between gap-2 text-xs font-semibold text-muted"
            >
              {{ start: 'Inizio', end: 'Fine', energy: 'Energia' }[k]}
              <select
                className={select}
                value={mapping[k]}
                onChange={(e) => setMapping({ ...mapping, [k]: e.target.value })}
              >
                <option value="">—</option>
                {file.parsed.headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label className="flex items-center justify-between gap-2 text-xs font-semibold text-muted">
            Formato data
            <select
              className={select}
              value={mapping.dateFormat}
              onChange={(e) => setMapping({ ...mapping, dateFormat: e.target.value })}
            >
              <option value="dmy">gg/mm/aaaa hh:mm</option>
              <option value="iso">aaaa-mm-gg hh:mm</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 text-xs font-semibold text-muted">
            Unità energia
            <select
              className={select}
              value={mapping.energyUnit}
              onChange={(e) => setMapping({ ...mapping, energyUnit: e.target.value })}
            >
              <option value="kWh">kWh</option>
              <option value="Wh">Wh</option>
            </select>
          </label>
          <Button
            disabled={!mapping.start || !mapping.end || !mapping.energy}
            onClick={() =>
              void analyze(file.name, file.parsed, {
                id: 'manuale',
                columns: { start: mapping.start, end: mapping.end, energy: mapping.energy },
                dateFormat: mapping.dateFormat as 'dmy' | 'iso',
                energyUnit: mapping.energyUnit as 'kWh' | 'Wh',
              })
            }
          >
            Analizza
          </Button>
        </Card>
      )}

      {preview && file && (
        <>
          <Card tone="dashed" className="text-sm" aria-live="polite">
            <span className="font-semibold">{file.name}</span>
            <br />
            {file.parsed.rows.length} righe · {preview.negligible} trascurabili · {preview.merged}{' '}
            ricariche unite · {preview.alreadyImported} già importate · {preview.invalidRows.length}{' '}
            non valide
          </Card>

          <Section title="Correzioni dei kWh" count={preview.corrections.length}>
            <Card className="flex flex-col gap-2 py-3">
              {preview.corrections.map((c) => (
                <label key={c.episode.key} className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-[var(--c-accent-text)]"
                    checked={!skipCorrection.has(c.episode.key)}
                    onChange={(e) => {
                      const next = new Set(skipCorrection);
                      if (e.target.checked) next.delete(c.episode.key);
                      else next.add(c.episode.key);
                      setSkipCorrection(next);
                    }}
                  />
                  <span className="flex grow flex-col">
                    <span className="font-semibold">
                      {formatKWh(c.fromWh)} → {formatKWh(c.toWh)} kWh
                    </span>
                    <span className="text-xs text-muted">{epLabel(c.episode)}</span>
                  </span>
                </label>
              ))}
            </Card>
          </Section>

          <Section title="Da scegliere" count={preview.ambiguous.length}>
            {preview.ambiguous.map((a) => (
              <Card key={a.episode.key} className="flex flex-col gap-2 text-sm">
                <span>
                  {epLabel(a.episode)} · <b>{formatKWh(a.episode.energyWh)} kWh</b>
                </span>
                <select
                  className={select}
                  aria-label={`Ricarica da correggere per ${epLabel(a.episode)}`}
                  value={choice[a.episode.key] ?? ''}
                  onChange={(e) => setChoice({ ...choice, [a.episode.key]: e.target.value })}
                >
                  <option value="">Nessuna</option>
                  {a.candidates.map((id) => (
                    <option key={id} value={id}>
                      {chargeLabel(id)}
                    </option>
                  ))}
                </select>
              </Card>
            ))}
          </Section>

          <Section title="Prima del punto zero" count={preview.history.length}>
            <Card className="py-3">
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={withHistory}
                  onChange={(e) => setWithHistory(e.target.checked)}
                />
                <span>
                  Importa come storico di casa: {preview.history.length} ricariche ·{' '}
                  {formatKWh(histWh)} kWh
                </span>
              </label>
            </Card>
          </Section>

          <Section title="Senza ricarica corrispondente" count={preview.unmatched.length}>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() =>
                  setActions(
                    Object.fromEntries(preview.unmatched.map((e) => [e.key, 'discard' as Action])),
                  )
                }
              >
                Scarta tutte
              </Button>
              <Button variant="ghost" onClick={() => setActions({})}>
                Lascia in sospeso
              </Button>
            </div>
            <Card className="flex max-h-[420px] flex-col gap-2 overflow-y-auto py-3">
              {preview.unmatched.map((e) => (
                <div
                  key={e.key}
                  className="flex flex-col gap-1.5 border-b border-border pb-2 text-sm last:border-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex flex-col">
                      <span className="font-semibold">
                        {formatKWh(e.energyWh)} kWh
                        {e.sessions > 1 ? ` · ${e.sessions} sessioni` : ''}
                      </span>
                      <span className="text-xs text-muted">{epLabel(e)}</span>
                    </span>
                    <select
                      className={select}
                      aria-label={`Azione per ${epLabel(e)}`}
                      value={actions[e.key] ?? 'skip'}
                      onChange={(ev) =>
                        setActions({ ...actions, [e.key]: ev.target.value as Action })
                      }
                    >
                      <option value="skip">In sospeso</option>
                      <option value="add">Aggiungi</option>
                      <option value="discard">Scarta</option>
                    </select>
                  </div>
                  {actions[e.key] === 'add' && (
                    <div className="flex gap-2">
                      <input
                        inputMode="numeric"
                        placeholder="Odometro km"
                        aria-label={`Odometro per ${epLabel(e)}`}
                        className={`${select} w-32`}
                        value={additions[e.key]?.odo ?? ''}
                        onChange={(ev) =>
                          setAdditions({
                            ...additions,
                            [e.key]: { level: '', ...additions[e.key], odo: ev.target.value },
                          })
                        }
                      />
                      <select
                        className={select}
                        aria-label={`Livello per ${epLabel(e)}`}
                        value={additions[e.key]?.level ?? String(settings.defaultLevelPct)}
                        onChange={(ev) =>
                          setAdditions({
                            ...additions,
                            [e.key]: { odo: '', ...additions[e.key], level: ev.target.value },
                          })
                        }
                      >
                        {[settings.defaultLevelPct, 80, 90, 100].map((l) => (
                          <option key={l} value={l}>
                            {l}%
                          </option>
                        ))}
                        <option value="">Sconosciuto</option>
                      </select>
                    </div>
                  )}
                </div>
              ))}
            </Card>
          </Section>

          <Section title="Ricariche di casa non trovate nel CSV" count={preview.notFound.length}>
            <Card className="flex flex-col gap-1 text-xs text-muted">
              {preview.notFound.map((id) => (
                <span key={id}>{chargeLabel(id)}</span>
              ))}
            </Card>
          </Section>

          <Section title="Righe non valide" count={preview.invalidRows.length}>
            <ul className="m-0 list-disc pl-5 text-xs text-danger">
              {preview.invalidRows.slice(0, 20).map((i) => (
                <li key={i.line}>
                  Riga {i.line}: {i.reason}
                </li>
              ))}
            </ul>
          </Section>

          <Button size="lg" onClick={() => void confirm()} disabled={busy}>
            Applica
          </Button>
        </>
      )}

      {message && (
        <p
          role={message.ok ? 'status' : 'alert'}
          className={`m-0 text-sm font-semibold ${message.ok ? 'text-accent-text' : 'text-danger'}`}
        >
          {message.text}
        </p>
      )}
    </main>
  );
}
