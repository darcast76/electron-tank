import { Link } from 'react-router';
import { Card } from '../components/Card';
import { HistoryImport } from '../components/HistoryImport';
import { ScreenHeader } from '../components/ScreenHeader';

/** Import delle ricariche storiche da file (FR-024, contracts/storico-csv.md). */
export function ImportStorico() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-5 pb-10 pt-6">
      <ScreenHeader title="Import storico" backTo="/impostazioni" />
      <Card className="flex flex-col gap-3">
        <p className="m-0 text-sm text-muted">
          File CSV con separatore <code>;</code> e intestazioni{' '}
          <code>data;canale;kwh;costo_eur;note</code>. Data nel formato{' '}
          <code>AAAA-MM-GG HH:mm</code>, canale <code>casa</code>, <code>supercharger</code> o{' '}
          <code>electroverse</code>. Le ricariche già importate vengono riconosciute e saltate.
        </p>
        <HistoryImport />
      </Card>
      <Link
        to="/nuova?storico=1&da=%2Fimport%2Fstorico"
        className="text-center text-sm font-semibold text-accent-text"
      >
        Aggiungi una ricarica storica a mano
      </Link>
    </main>
  );
}
