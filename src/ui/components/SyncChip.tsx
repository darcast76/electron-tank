import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router';
import { db } from '../../data/db';
import { syncEngine } from '../../app/services';
import { useSyncStatus } from '../hooks/useData';
import { formatRomeDateTime } from '../../domain/units';
import { AlertIcon, CheckIcon, ClockIcon } from './icons';

const base = 'flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold';

/** Stato di allineamento con il foglio (FR-014). */
export function SyncChip() {
  const status = useSyncStatus();
  const pending = useLiveQuery(() => db.outbox.count(), []) ?? 0;
  const linked = useLiveQuery(async () => (await db.settings.get('settings'))?.google != null, []);
  const last = status.lastSuccessAt
    ? `Ultimo invio ${formatRomeDateTime(status.lastSuccessAt).slice(11)}`
    : undefined;

  if (linked === false) {
    return (
      <Link to="/impostazioni" className={`${base} bg-warn-bg text-warn-text`}>
        <AlertIcon size={14} />
        Collega Google
      </Link>
    );
  }
  if (status.error?.kind === 'auth') {
    return (
      <button
        type="button"
        onClick={() => void syncEngine.reconnect()}
        className={`${base} bg-warn-bg text-warn-text`}
      >
        <AlertIcon size={14} />
        Riconnetti Google
      </button>
    );
  }
  if (status.error?.kind === 'notFound') {
    return (
      <Link to="/impostazioni" className={`${base} bg-danger-bg text-danger`}>
        <AlertIcon size={14} />
        Foglio non trovato
      </Link>
    );
  }
  if (pending > 0) {
    return (
      <button
        type="button"
        onClick={() => void syncEngine.run()}
        title={status.error?.message}
        className={`${base} bg-surface2 text-text`}
      >
        <ClockIcon size={14} />
        {pending} in attesa
      </button>
    );
  }
  return (
    <span className={`${base} bg-ok-bg text-accent-text`} title={last}>
      <CheckIcon size={14} />
      Allineato
    </span>
  );
}
